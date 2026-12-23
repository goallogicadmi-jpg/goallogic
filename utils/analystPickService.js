const User = require('../models/User');
const AnalystPick = require('../models/AnalystPick');
const AnalystSubscription = require('../models/AnalystSubscription');
const {
  PICK_MARKETS,
  MARKET_SELECTIONS,
  OU_LINES,
  STAKE_UNITS,
} = require('./analystPickConstants');
const { assertPublishableFixture } = require('./analystPickFixtureService');
const { captureObservedOddsSnapshot } = require('./analystPickOddsService');
const { buildOriginalPickHash } = require('./analystPickHash');
const { canViewPrivatePickContent, serializePick, assertNoPrivateLeak } = require('./analystPickSerializer');
const { logAnalystAudit } = require('./analystAudit');
const { isSportsAnalyst } = require('./analystStats');

const ACTIVE_SUB_STATUSES = ['active', 'trialing', 'past_due'];

function httpError(message, status, code) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

function normalizeMarketLine(market, marketLine) {
  if (market !== 'OU_GOALS') return null;
  const line = Number(marketLine);
  if (!OU_LINES.includes(line)) {
    throw httpError('La línea Over/Under debe ser 1.5, 2.5 o 3.5.', 400, 'invalid_market_line');
  }
  return line;
}

function validatePickInput({ fixtureId, market, selection, marketLine }) {
  if (!PICK_MARKETS.includes(market)) {
    throw httpError('Mercado no permitido en esta fase.', 400, 'invalid_market');
  }
  if (!MARKET_SELECTIONS[market].includes(selection)) {
    throw httpError('Selección no válida para el mercado.', 400, 'invalid_selection');
  }
  return {
    fixtureId: Number(fixtureId),
    market,
    selection,
    marketLine: normalizeMarketLine(market, marketLine),
  };
}

async function loadActiveAnalyst(analystId) {
  const analyst = await User.findById(analystId).lean();
  if (!analyst || !isSportsAnalyst(analyst)) {
    throw httpError('Solo un analista puede publicar pronósticos profesionales.', 403, 'analyst_required');
  }
  if (analyst.analystStatus !== 'active') {
    throw httpError('El analista no está activo para publicar.', 403, 'analyst_not_active');
  }
  return analyst;
}

async function isSubscribed(subscriberId, analystId) {
  if (!subscriberId) return false;
  const row = await AnalystSubscription.findOne({
    subscriberId,
    analystId,
    status: { $in: ACTIVE_SUB_STATUSES },
  }).lean();
  return Boolean(row);
}

async function publishAnalystPick({ analystId, actorId, payload, ip }) {
  if (String(analystId) !== String(actorId)) {
    throw httpError('Solo el analista titular puede publicar.', 403, 'analyst_forbidden');
  }

  await loadActiveAnalyst(analystId);
  if (
    payload &&
    (payload.odds != null ||
      payload.declaredOdds != null ||
      payload.oddsSnapshot != null ||
      payload.oddsValue != null)
  ) {
    throw httpError(
      'No se admiten cuotas declaradas. La cuota se captura en el servidor desde una fuente observada.',
      400,
      'declared_odds_forbidden'
    );
  }
  const input = validatePickInput(payload || {});
  const fixture = await assertPublishableFixture(input.fixtureId);
  const oddsSnapshot = await captureObservedOddsSnapshot(input);

  const publishedAt = new Date();
  const draft = {
    analystId,
    fixtureId: fixture.fixtureId,
    leagueId: fixture.leagueId,
    homeTeam: fixture.homeTeam,
    awayTeam: fixture.awayTeam,
    market: input.market,
    marketLine: input.marketLine,
    selection: input.selection,
    oddsSnapshot,
    explanation: String(payload.explanation || '').trim(),
    stakeUnits: STAKE_UNITS,
    status: 'pending',
    publishedAt,
    kickoffAt: fixture.kickoffAt,
  };
  draft.originalHash = buildOriginalPickHash(draft);

  try {
    const pick = await AnalystPick.create(draft);
    await logAnalystAudit({
      action: 'analyst_pick_published',
      analystId,
      actorId,
      details: {
        pickId: String(pick._id),
        fixtureId: pick.fixtureId,
        market: pick.market,
        originalHash: pick.originalHash,
      },
      ip,
    });
    return pick.toObject();
  } catch (err) {
    if (err?.code === 11000) {
      throw httpError(
        'Ya existe un pronóstico de este analista para el mismo partido y mercado.',
        409,
        'duplicate_pick'
      );
    }
    throw err;
  }
}

async function listAnalystPicks({ analystId, viewer, isAdmin }) {
  const picks = await AnalystPick.find({ analystId }).sort({ publishedAt: -1 }).lean();
  const subscribed = viewer ? await isSubscribed(viewer.id, analystId) : false;
  const access = canViewPrivatePickContent({
    viewer,
    analystId,
    subscribed,
    isAdmin,
  });
  const data = picks.map((pick) => serializePick(pick, access));
  if (!access) assertNoPrivateLeak(data);
  return data;
}

async function getAnalystPick({ pickId, viewer, isAdmin }) {
  const pick = await AnalystPick.findById(pickId).lean();
  if (!pick) throw httpError('Pronóstico no encontrado.', 404, 'pick_not_found');
  const subscribed = viewer ? await isSubscribed(viewer.id, pick.analystId) : false;
  const access = canViewPrivatePickContent({
    viewer,
    analystId: pick.analystId,
    subscribed,
    isAdmin,
  });
  const data = serializePick(pick, access);
  if (!access) assertNoPrivateLeak(data);
  return data;
}

function forbidPickMutation() {
  throw httpError(
    'Un pronóstico publicado es inmutable. No se puede editar selección, mercado, partido ni cuota.',
    405,
    'pick_immutable'
  );
}

function forbidSilentDelete() {
  throw httpError(
    'No se permite borrar un pronóstico publicado. Usa el flujo de anulación.',
    405,
    'pick_delete_forbidden'
  );
}

module.exports = {
  publishAnalystPick,
  listAnalystPicks,
  getAnalystPick,
  forbidPickMutation,
  forbidSilentDelete,
  validatePickInput,
  isSubscribed,
};
