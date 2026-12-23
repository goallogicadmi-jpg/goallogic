const AnalystPick = require('../models/AnalystPick');
const AnalystPickVoidRequest = require('../models/AnalystPickVoidRequest');
const AnalystPickVoidUsage = require('../models/AnalystPickVoidUsage');
const SystemSetting = require('../models/SystemSetting');
const { VOID_QUOTA_SETTING_KEY, VOID_QUOTA_TIMEZONE } = require('./analystPickConstants');
const { logAnalystAudit } = require('./analystAudit');

function httpError(message, status, code) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

async function getConfiguredMonthlyVoidQuota() {
  const row = await SystemSetting.findOne({ key: VOID_QUOTA_SETTING_KEY }).lean();
  if (!row || row.value == null || row.value === '') {
    return { configured: false, quota: null, timeZone: VOID_QUOTA_TIMEZONE };
  }
  const quota = Number(row.value);
  if (!Number.isFinite(quota) || quota < 0) {
    return { configured: false, quota: null, timeZone: VOID_QUOTA_TIMEZONE };
  }
  return { configured: true, quota, timeZone: VOID_QUOTA_TIMEZONE };
}

async function setConfiguredMonthlyVoidQuota({ quota, actorId }) {
  if (quota == null || quota === '') {
    await SystemSetting.deleteOne({ key: VOID_QUOTA_SETTING_KEY });
    return { configured: false, quota: null, timeZone: VOID_QUOTA_TIMEZONE };
  }
  const parsed = Number(quota);
  if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
    throw httpError('El cupo mensual debe ser un entero mayor o igual a 0.', 400, 'invalid_void_quota');
  }

  await SystemSetting.findOneAndUpdate(
    { key: VOID_QUOTA_SETTING_KEY },
    {
      key: VOID_QUOTA_SETTING_KEY,
      value: parsed,
      type: 'number',
      category: 'analysts',
      label: 'Cupo mensual de anulaciones profesionales',
      description: 'Número configurable de solicitudes de anulación por analista y mes. Sin valor, las anulaciones quedan bloqueadas.',
      updatedBy: actorId || null,
    },
    { upsert: true, new: true }
  );

  return { configured: true, quota: parsed, timeZone: VOID_QUOTA_TIMEZONE };
}

function monthRange(now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { start, end, timeZone: VOID_QUOTA_TIMEZONE };
}

async function countMonthlyVoidUsage(analystId, now = new Date()) {
  const { start, end } = monthRange(now);
  return AnalystPickVoidRequest.countDocuments({
    analystId,
    status: { $in: ['pending', 'approved'] },
    requestedAt: { $gte: start, $lt: end },
  });
}

function monthKey(now = new Date()) {
  return {
    year: now.getUTCFullYear(),
    month: now.getUTCMonth() + 1,
    timeZone: VOID_QUOTA_TIMEZONE,
  };
}

async function ensureMonthlyVoidUsage(analystId, now = new Date()) {
  const { year, month } = monthKey(now);
  const used = await countMonthlyVoidUsage(analystId, now);
  try {
    await AnalystPickVoidUsage.updateOne(
      { analystId, year, month },
      { $setOnInsert: { analystId, year, month, used } },
      { upsert: true }
    );
  } catch (err) {
    if (err?.code !== 11000) throw err;
  }
  return AnalystPickVoidUsage.findOne({ analystId, year, month });
}

async function reserveMonthlyVoidSlot(analystId, quota, now = new Date()) {
  await ensureMonthlyVoidUsage(analystId, now);
  const { year, month } = monthKey(now);
  const reserved = await AnalystPickVoidUsage.findOneAndUpdate(
    { analystId, year, month, used: { $lt: quota } },
    { $inc: { used: 1 } },
    { new: true }
  );
  if (!reserved) {
    throw httpError('Se alcanzó el cupo mensual de anulaciones.', 409, 'void_quota_exceeded');
  }
  return reserved;
}

async function releaseMonthlyVoidSlot(analystId, now = new Date()) {
  const { year, month } = monthKey(now);
  await AnalystPickVoidUsage.updateOne(
    { analystId, year, month, used: { $gt: 0 } },
    { $inc: { used: -1 } }
  );
}

async function requestPickVoid({ pickId, analystId, reason, ip }) {
  const trimmed = String(reason || '').trim();
  if (!trimmed) {
    throw httpError('El motivo de anulación es obligatorio.', 400, 'void_reason_required');
  }

  const pick = await AnalystPick.findById(pickId);
  if (!pick) throw httpError('Pronóstico no encontrado.', 404, 'pick_not_found');
  if (String(pick.analystId) !== String(analystId)) {
    throw httpError('Solo el analista titular puede solicitar la anulación.', 403, 'analyst_forbidden');
  }
  if (pick.status !== 'pending') {
    throw httpError('Solo se pueden anular pronósticos pendientes.', 400, 'pick_not_pending');
  }
  if (new Date(pick.kickoffAt).getTime() <= Date.now()) {
    throw httpError('No se permiten anulaciones después del inicio del partido.', 400, 'void_after_kickoff');
  }

  const quotaInfo = await getConfiguredMonthlyVoidQuota();
  if (!quotaInfo.configured) {
    throw httpError(
      'El cupo mensual de anulaciones aún no está configurado. La solicitud queda bloqueada.',
      409,
      'void_quota_unconfigured'
    );
  }

  await reserveMonthlyVoidSlot(analystId, quotaInfo.quota);

  try {
    const request = await AnalystPickVoidRequest.create({
      pickId: pick._id,
      analystId,
      reason: trimmed,
      status: 'pending',
      requestedAt: new Date(),
    });

    await logAnalystAudit({
      action: 'analyst_pick_void_requested',
      analystId,
      actorId: analystId,
      details: {
        pickId: String(pick._id),
        requestId: String(request._id),
        reason: trimmed,
        originalHash: pick.originalHash,
      },
      ip,
    });

    return request.toObject();
  } catch (err) {
    await releaseMonthlyVoidSlot(analystId);
    if (err?.code === 11000) {
      throw httpError('Ya existe una solicitud de anulación pendiente para este pronóstico.', 409, 'void_already_pending');
    }
    throw err;
  }
}

async function listVoidRequests({ status } = {}) {
  const filter = {};
  if (status) filter.status = status;
  return AnalystPickVoidRequest.find(filter).sort({ requestedAt: -1 }).lean();
}

async function reviewVoidRequest({ requestId, reviewerId, decision, reviewNote, ip }) {
  if (!['approved', 'rejected'].includes(decision)) {
    throw httpError('La decisión debe ser approved o rejected.', 400, 'invalid_void_decision');
  }

  const request = await AnalystPickVoidRequest.findById(requestId);
  if (!request) throw httpError('Solicitud no encontrada.', 404, 'void_request_not_found');
  if (request.status !== 'pending') {
    throw httpError('La solicitud ya fue revisada.', 409, 'void_already_reviewed');
  }

  const pick = await AnalystPick.findById(request.pickId);
  if (!pick) throw httpError('Pronóstico no encontrado.', 404, 'pick_not_found');

  const originalHash = pick.originalHash;
  const originalSelection = pick.selection;
  const originalMarket = pick.market;
  const originalFixture = pick.fixtureId;
  const originalOdds = pick.oddsSnapshot?.value;

  if (decision === 'approved') {
    if (new Date(pick.kickoffAt).getTime() <= Date.now()) {
      throw httpError('No se puede aprobar una anulación después del inicio.', 400, 'void_after_kickoff');
    }
    pick.status = 'voided';
    pick.voidedAt = new Date();
    await pick.save();
  }

  request.status = decision;
  request.reviewedAt = new Date();
  request.reviewerId = reviewerId;
  request.reviewNote = String(reviewNote || '').trim();
  await request.save();

  if (decision === 'rejected') {
    await releaseMonthlyVoidSlot(pick.analystId, request.requestedAt);
  }

  const reloaded = await AnalystPick.findById(pick._id).lean();
  if (
    reloaded.originalHash !== originalHash ||
    reloaded.selection !== originalSelection ||
    reloaded.market !== originalMarket ||
    reloaded.fixtureId !== originalFixture ||
    reloaded.oddsSnapshot?.value !== originalOdds
  ) {
    throw httpError('La revisión alteró el contenido original del pick.', 500, 'void_mutated_pick');
  }

  await logAnalystAudit({
    action: decision === 'approved' ? 'analyst_pick_void_approved' : 'analyst_pick_void_rejected',
    analystId: pick.analystId,
    actorId: reviewerId,
    details: {
      pickId: String(pick._id),
      requestId: String(request._id),
      reason: request.reason,
      reviewNote: request.reviewNote,
      originalHash,
      decision,
    },
    ip,
  });

  return { request: request.toObject(), pick: reloaded };
}

module.exports = {
  getConfiguredMonthlyVoidQuota,
  setConfiguredMonthlyVoidQuota,
  countMonthlyVoidUsage,
  monthRange,
  monthKey,
  requestPickVoid,
  listVoidRequests,
  reviewVoidRequest,
};
