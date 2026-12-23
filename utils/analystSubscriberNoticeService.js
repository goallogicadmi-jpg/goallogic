const AnalystSubscription = require('../models/AnalystSubscription');
const AnalystSubscriberNotice = require('../models/AnalystSubscriberNotice');
const Message = require('../models/Message');
const User = require('../models/User');
const { logAnalystAudit } = require('./analystAudit');
const { canDeliverLabNotices, assertSafeLabWriteEnvironment } = require('./labSafety');

const ACTIVE_SUB_STATUSES = ['active', 'trialing', 'past_due'];

const T03_NOTICE_KEY = 't0.3-legacy-history-v1';

const T03_NOTICE_TITLE = 'Actualización del historial profesional en GoalLogic';

const T03_NOTICE_CONTENT = [
  'GoalLogic informa a los suscriptores de analistas sobre un cambio en la presentación del historial.',
  'El historial anterior era manual: los resultados fueron registrados por el usuario y no estaban verificados automáticamente por GoalLogic.',
  'El nuevo registro profesional llegará de forma progresiva.',
  'Este cambio no cancela ni modifica las suscripciones existentes.',
  'El acceso ya pagado y el historial conservado se mantienen.',
  'Hasta que ese registro profesional esté disponible, no uses el ROI, el acierto o la racha antiguos como resultado profesional verificado.',
].join(' ');

async function listActiveAnalystSubscriberIds() {
  const rows = await AnalystSubscription.find({
    status: { $in: ACTIVE_SUB_STATUSES },
  })
    .select('subscriberId analystId status')
    .lean();

  const subscriberIds = [
    ...new Set(rows.map((row) => String(row.subscriberId)).filter(Boolean)),
  ];

  return {
    statuses: ACTIVE_SUB_STATUSES,
    subscriptionCount: rows.length,
    recipientUserIds: subscriberIds,
    recipientCount: subscriberIds.length,
  };
}

function buildOfficialNoticePreview() {
  return {
    noticeKey: T03_NOTICE_KEY,
    title: T03_NOTICE_TITLE,
    content: T03_NOTICE_CONTENT,
    subscriptionsUnchanged: true,
    sendRequiresApproval: true,
  };
}

async function previewOfficialNotice() {
  const recipients = await listActiveAnalystSubscriberIds();
  return {
    ...buildOfficialNoticePreview(),
    ...recipients,
  };
}

async function prepareOfficialNotice({ actorId }) {
  assertSafeLabWriteEnvironment();
  const preview = await previewOfficialNotice();
  const existing = await AnalystSubscriberNotice.findOne({ noticeKey: T03_NOTICE_KEY });

  if (existing?.status === 'delivered_lab') {
    const err = new Error('Este aviso ya fue entregado en laboratorio. No se permiten duplicados.');
    err.status = 409;
    err.code = 'notice_already_delivered';
    throw err;
  }

  const payload = {
    noticeKey: T03_NOTICE_KEY,
    title: preview.title,
    content: preview.content,
    recipientUserIds: preview.recipientUserIds,
    recipientCount: preview.recipientCount,
    subscriptionCount: preview.subscriptionCount,
    status: 'previewed',
    createdBy: actorId,
    previewedAt: new Date(),
    deliveryMode: 'none',
    blockedReason: null,
  };

  const notice = existing
    ? await AnalystSubscriberNotice.findOneAndUpdate(
        { noticeKey: T03_NOTICE_KEY },
        payload,
        { new: true }
      )
    : await AnalystSubscriberNotice.create(payload);

  await logAnalystAudit({
    action: 't03_notice_previewed',
    actorId,
    details: {
      noticeKey: T03_NOTICE_KEY,
      recipientCount: preview.recipientCount,
      subscriptionCount: preview.subscriptionCount,
    },
  });

  return notice.toObject();
}

async function deliverOfficialNoticeInLab({ actorId }) {
  if (!canDeliverLabNotices()) {
    const err = new Error(
      'El envío real está bloqueado. El texto y la entrega en producción requieren aprobación posterior.'
    );
    err.status = 403;
    err.code = 'notice_send_blocked';
    throw err;
  }

  assertSafeLabWriteEnvironment();

  const notice = await AnalystSubscriberNotice.findOne({ noticeKey: T03_NOTICE_KEY });
  if (!notice) {
    const err = new Error('Primero hay que previsualizar y preparar el aviso.');
    err.status = 400;
    err.code = 'notice_not_prepared';
    throw err;
  }
  if (notice.status === 'delivered_lab') {
    const err = new Error('Este aviso ya fue entregado en laboratorio. No se permiten duplicados.');
    err.status = 409;
    err.code = 'notice_already_delivered';
    throw err;
  }

  const preview = await previewOfficialNotice();
  const recipientIds = preview.recipientUserIds;
  const admin = await User.findById(actorId).select('_id').lean();
  if (!admin) {
    const err = new Error('Administrador no encontrado.');
    err.status = 403;
    throw err;
  }

  if (recipientIds.length) {
    await Message.insertMany(
      recipientIds.map((userId) => ({
        user_id: userId,
        admin_id: actorId,
        titulo: notice.title,
        contenido: notice.content,
      }))
    );
  }

  notice.recipientUserIds = recipientIds;
  notice.recipientCount = recipientIds.length;
  notice.subscriptionCount = preview.subscriptionCount;
  notice.status = 'delivered_lab';
  notice.deliveryMode = 'lab_inbox';
  notice.deliveredAt = new Date();
  await notice.save();

  await logAnalystAudit({
    action: 't03_notice_delivered_lab',
    actorId,
    details: {
      noticeKey: T03_NOTICE_KEY,
      recipientCount: recipientIds.length,
    },
  });

  return notice.toObject();
}

module.exports = {
  ACTIVE_SUB_STATUSES,
  T03_NOTICE_KEY,
  T03_NOTICE_TITLE,
  T03_NOTICE_CONTENT,
  listActiveAnalystSubscriberIds,
  buildOfficialNoticePreview,
  previewOfficialNotice,
  prepareOfficialNotice,
  deliverOfficialNoticeInLab,
};
