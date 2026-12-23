const User = require('../models/User');
const AnalystSubscription = require('../models/AnalystSubscription');
const AnalystPaymentRecord = require('../models/AnalystPaymentRecord');
const CommunityPost = require('../models/CommunityPost');

const ACTIVE_SUB_STATUSES = ['active', 'trialing', 'past_due'];

const RANKING_CATEGORIES = {
  subscribers: { field: 'subscribers', label: 'Top suscriptores' },
  revenue: { field: 'revenueCents', label: 'Top ingresos' },
  monthly: { field: 'monthlyRevenueCents', label: 'Top mensual' },
};

const DEFAULT_RANKING_CATEGORY = 'subscribers';

function getMonthStart() {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d;
}

async function resolveGoalLogicAuthorId() {
  const admin =
    (await User.findOne({ isMainAdmin: true }).select('_id').lean()) ||
    (await User.findOne({ role: 'admin' }).select('_id').lean());
  return admin?._id || null;
}

async function buildAnalystRankingRows() {
  const analysts = await User.find({
    role: 'analista',
    analystStatus: { $nin: ['suspended', 'rejected', 'pending'] },
  })
    .select('nombre publicId foto_perfil_url analystVerifiedAt')
    .lean();

  if (!analysts.length) return [];

  const analystIds = analysts.map((a) => a._id);
  const monthStart = getMonthStart();

  const [subscriberCounts, revenueTotals, monthlyTotals] = await Promise.all([
    AnalystSubscription.aggregate([
      {
        $match: {
          analystId: { $in: analystIds },
          status: { $in: ACTIVE_SUB_STATUSES },
        },
      },
      { $group: { _id: '$analystId', count: { $sum: 1 } } },
    ]),
    AnalystPaymentRecord.aggregate([
      { $match: { analystId: { $in: analystIds }, status: 'paid' } },
      { $group: { _id: '$analystId', total: { $sum: '$amountCents' } } },
    ]),
    AnalystPaymentRecord.aggregate([
      {
        $match: {
          analystId: { $in: analystIds },
          status: 'paid',
          paidAt: { $gte: monthStart },
        },
      },
      { $group: { _id: '$analystId', total: { $sum: '$amountCents' } } },
    ]),
  ]);

  const subsMap = new Map(subscriberCounts.map((r) => [String(r._id), r.count]));
  const revMap = new Map(revenueTotals.map((r) => [String(r._id), r.total]));
  const monthlyMap = new Map(monthlyTotals.map((r) => [String(r._id), r.total]));

  return analysts.map((analyst) => {
    const id = String(analyst._id);
    return {
      id: analyst._id,
      nombre: analyst.nombre,
      publicId: analyst.publicId || null,
      foto_perfil_url: analyst.foto_perfil_url || null,
      verified: Boolean(analyst.analystVerifiedAt),
      subscribers: subsMap.get(id) || 0,
      revenueCents: revMap.get(id) || 0,
      monthlyRevenueCents: monthlyMap.get(id) || 0,
    };
  });
}

function sortRankingRows(rows, category = DEFAULT_RANKING_CATEGORY) {
  const meta = RANKING_CATEGORIES[category] || RANKING_CATEGORIES[DEFAULT_RANKING_CATEGORY];
  const field = meta.field;
  return [...rows]
    .sort((a, b) => (b[field] ?? 0) - (a[field] ?? 0))
    .map((row, index) => ({ ...row, position: index + 1 }));
}

async function getAnalystRanking(category = DEFAULT_RANKING_CATEGORY) {
  const rows = await buildAnalystRankingRows();
  const ranked = sortRankingRows(rows, category);

  const tops = {};
  for (const key of Object.keys(RANKING_CATEGORIES)) {
    tops[key] = sortRankingRows(rows, key).slice(0, 10);
  }

  return {
    category,
    categoryLabel: RANKING_CATEGORIES[category]?.label || RANKING_CATEGORIES[DEFAULT_RANKING_CATEGORY].label,
    rankings: ranked,
    tops,
    totalAnalysts: rows.length,
    rankingKind: 'provisional',
    rankingNotice:
      'Clasificación provisional. El orden por suscriptores muestra el número de suscriptores activos y no mide rentabilidad, precisión ni rendimiento deportivo.',
  };
}

function formatMoneyCents(cents) {
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
  }).format(Number(cents || 0) / 100);
}

function formatRankingLine(row, category = DEFAULT_RANKING_CATEGORY) {
  const verified = row.verified ? ' · Cuenta de analista' : '';
  if (category === 'revenue') {
    return `${row.position}. ${row.nombre}${verified} — Ingresos ${formatMoneyCents(row.revenueCents)} · Suscriptores ${row.subscribers}`;
  }
  if (category === 'monthly') {
    return `${row.position}. ${row.nombre}${verified} — Ingresos del mes ${formatMoneyCents(row.monthlyRevenueCents)} · Suscriptores ${row.subscribers}`;
  }
  return `${row.position}. ${row.nombre}${verified} — Suscriptores ${row.subscribers}`;
}

function buildCommunityRankingPostText(topRows, categoryLabel, category = DEFAULT_RANKING_CATEGORY) {
  const dateStr = new Date().toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const lines = topRows.map((row) => formatRankingLine(row, category));

  return [
    '🏆 RANKING GOAL_LOGIC',
    `Clasificación provisional de analistas — ${categoryLabel}`,
    `Actualizado: ${dateStr}`,
    'Esta clasificación no mide rentabilidad, precisión ni rendimiento deportivo verificado.',
    '',
    ...lines,
    '',
    '— Publicado por GOAL_LOGIC · Cuentas de analista',
  ].join('\n');
}

async function previewCommunityRankingPost(category = DEFAULT_RANKING_CATEGORY, limit = 10) {
  const rows = await buildAnalystRankingRows();
  const ranked = sortRankingRows(rows, category).slice(0, limit);
  const categoryLabel = RANKING_CATEGORIES[category]?.label || RANKING_CATEGORIES[DEFAULT_RANKING_CATEGORY].label;

  return {
    category,
    categoryLabel,
    topCount: ranked.length,
    text: buildCommunityRankingPostText(ranked, categoryLabel, category),
    analysts: ranked,
  };
}

async function publishCommunityRankingPost({ category = DEFAULT_RANKING_CATEGORY, actorId, limit = 10 }) {
  const preview = await previewCommunityRankingPost(category, limit);
  if (!preview.analysts.length) {
    const err = new Error('No hay analistas activos para publicar el ranking.');
    err.status = 400;
    throw err;
  }

  const authorId = (await resolveGoalLogicAuthorId()) || actorId;
  if (!authorId) {
    const err = new Error('No se encontró cuenta oficial GOAL_LOGIC para publicar.');
    err.status = 500;
    throw err;
  }

  const post = await CommunityPost.create({
    user: authorId,
    publicationType: 'Ranking Analistas',
    matchId: '',
    matchInfo: {},
    text: preview.text,
    statsUsed: [],
    probability: '',
  });

  return {
    postId: post._id,
    preview,
  };
}

module.exports = {
  RANKING_CATEGORIES,
  DEFAULT_RANKING_CATEGORY,
  getAnalystRanking,
  previewCommunityRankingPost,
  publishCommunityRankingPost,
  buildAnalystRankingRows,
  sortRankingRows,
};
