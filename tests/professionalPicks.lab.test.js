const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const http = require('http');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

require('dotenv').config({
  path: path.resolve('C:/Users/stive/proyecto/.env.development.local'),
});

const { assertSafeLabWriteEnvironment, isLabMongoUri } = require('../utils/labSafety');
const User = require('../models/User');
const Bet = require('../models/Bet');
const AnalystSubscription = require('../models/AnalystSubscription');
const AnalystPick = require('../models/AnalystPick');
const AnalystPickVoidRequest = require('../models/AnalystPickVoidRequest');
const AnalystPickVoidUsage = require('../models/AnalystPickVoidUsage');
const AnalystSubscriberNotice = require('../models/AnalystSubscriberNotice');
const AnalystAuditLog = require('../models/AnalystAuditLog');
const Message = require('../models/Message');
const SystemSetting = require('../models/SystemSetting');
const {
  previewOfficialNotice,
  prepareOfficialNotice,
  deliverOfficialNoticeInLab,
  T03_NOTICE_KEY,
  T03_NOTICE_CONTENT,
} = require('../utils/analystSubscriberNoticeService');
const { setFixtureProvider, resetFixtureProvider } = require('../utils/analystPickFixtureService');
const { setOddsProvider, resetOddsProvider } = require('../utils/analystPickOddsService');
const {
  publishAnalystPick,
  listAnalystPicks,
  getAnalystPick,
} = require('../utils/analystPickService');
const {
  requestPickVoid,
  reviewVoidRequest,
  setConfiguredMonthlyVoidQuota,
} = require('../utils/analystPickVoidService');
const { VOID_QUOTA_SETTING_KEY } = require('../utils/analystPickConstants');

const FIXTURE_ID = 9000001;
const SECOND_FIXTURE_ID = 9000002;
const EXTRA_FIXTURE_IDS = [9000005, 9000006, 9000007, 9000008, 9000009];
const LAB_ODDS_SOURCE = 'lab-simulated-test';

function futureFixture(id, status = 'NS') {
  return {
    fixture: {
      id,
      status: { short: status },
      date: new Date(Date.now() + 36 * 60 * 60 * 1000).toISOString(),
    },
    league: { id: 39 },
    teams: { home: { name: 'Lab Local' }, away: { name: 'Lab Visitante' } },
  };
}

function signUser(user) {
  return jwt.sign(
    {
      user_id: String(user._id),
      role: user.role,
      isMainAdmin: user.isMainAdmin || false,
      tv: user.tokenVersion ?? 0,
    },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
}

async function jsonRequest(server, { method, url, token, body }) {
  const { port } = server.address();
  const res = await fetch(`http://127.0.0.1:${port}${url}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, cache: res.headers.get('cache-control') };
}

function startTestServer() {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', require('../routes/auth'));
  app.use('/api/analysts', require('../routes/analysts'));
  app.use('/api/community', require('../routes/community'));
  app.use('/api/bets', require('../routes/bets'));
  app.use('/api/analyst-picks', require('../routes/analystPicks'));
  app.use('/api/admin', require('../routes/analystNoticeAdmin'));
  app.use('/api/admin', require('../routes/analystPickAdmin'));
  return http.createServer(app).listen(0);
}

async function cleanupLabArtifacts(ids) {
  await AnalystPick.deleteMany({
    fixtureId: { $in: [FIXTURE_ID, SECOND_FIXTURE_ID, 9000003, 9000004, ...EXTRA_FIXTURE_IDS] },
  });
  await AnalystPickVoidRequest.deleteMany({ analystId: ids.analystId });
  await AnalystPickVoidUsage.deleteMany({ analystId: ids.analystId });
  await AnalystSubscriberNotice.deleteMany({ noticeKey: T03_NOTICE_KEY });
  await Message.deleteMany({ titulo: 'Actualización del historial profesional en GoalLogic' });
  await AnalystSubscription.deleteMany({
    subscriberId: { $in: ids.tempSubscriberIds },
  });
  await User.deleteOne({ email: 'usuario.nosub.lab@goallogic.test' });
  await AnalystAuditLog.deleteMany({
    action: {
      $in: [
        't03_notice_previewed',
        't03_notice_delivered_lab',
        'analyst_pick_published',
        'analyst_pick_void_requested',
        'analyst_pick_void_approved',
        'analyst_pick_void_rejected',
      ],
    },
    createdAt: { $gte: ids.startedAt },
  });
}

test('professional plan lab suite', async (t) => {
  assertSafeLabWriteEnvironment();
  assert.equal(isLabMongoUri(), true);
  assert.equal(process.env.STRIPE_DISABLED, 'true');
  assert.equal(String(process.env.STRIPE_SECRET_KEY || '').startsWith('sk_live_'), false);

  await mongoose.connect(process.env.MONGO_URI);

  const admin = await User.findOne({ email: 'admin.lab@goallogic.test' });
  const analyst = await User.findOne({ email: 'analista.lab@goallogic.test' });
  const user = await User.findOne({ email: 'usuario.lab@goallogic.test' });
  const otherAnalyst = await User.findOne({ email: 'analista.noid.lab@goallogic.test' });
  assert.ok(admin && analyst && user && otherAnalyst);

  const startedAt = new Date();
  const tempSubscriberIds = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
  const ids = {
    analystId: analyst._id,
    tempSubscriberIds,
    startedAt,
  };

  const betCountBefore = await Bet.countDocuments();
  const quotaBefore = await SystemSetting.findOne({ key: VOID_QUOTA_SETTING_KEY }).lean();

  t.after(async () => {
    resetFixtureProvider();
    resetOddsProvider();
    await cleanupLabArtifacts(ids);
    if (quotaBefore) {
      await setConfiguredMonthlyVoidQuota({ quota: quotaBefore.value, actorId: admin._id });
    } else {
      await setConfiguredMonthlyVoidQuota({ quota: null, actorId: admin._id });
    }
    await mongoose.disconnect();
  });

  await cleanupLabArtifacts(ids);

  const normalUser = await User.create({
    nombre: 'Usuario',
    apellido: 'Normal',
    telefono: '0000000099',
    email: 'usuario.nosub.lab@goallogic.test',
    password_hash: user.password_hash,
    role: 'usuario',
    plan: user.plan,
    trialActive: user.trialActive,
    trialEndsAt: user.trialEndsAt,
  });

  await AnalystSubscription.create([
    { subscriberId: tempSubscriberIds[0], analystId: analyst._id, status: 'trialing' },
    { subscriberId: tempSubscriberIds[1], analystId: analyst._id, status: 'past_due' },
    { subscriberId: tempSubscriberIds[2], analystId: analyst._id, status: 'canceled' },
  ]);

  const preview = await previewOfficialNotice();
  assert.equal(preview.noticeKey, T03_NOTICE_KEY);
  assert.match(preview.content, /manual/i);
  assert.match(preview.content, /no estaban verificados automáticamente/i);
  assert.match(preview.content, /llegará de forma progresiva/i);
  assert.match(preview.content, /no cancela ni modifica las suscripciones existentes/i);
  assert.equal(preview.content, T03_NOTICE_CONTENT);
  assert.ok(preview.recipientUserIds.includes(String(user._id)));
  assert.ok(preview.recipientUserIds.includes(String(tempSubscriberIds[0])));
  assert.ok(preview.recipientUserIds.includes(String(tempSubscriberIds[1])));
  assert.equal(preview.recipientUserIds.includes(String(tempSubscriberIds[2])), false);
  assert.ok(preview.recipientCount >= 3);

  const prepared = await prepareOfficialNotice({ actorId: admin._id });
  assert.equal(prepared.status, 'previewed');
  const delivered = await deliverOfficialNoticeInLab({ actorId: admin._id });
  assert.equal(delivered.status, 'delivered_lab');
  const inboxCount = await Message.countDocuments({
    titulo: delivered.title,
    user_id: user._id,
  });
  assert.equal(inboxCount, 1);
  await assert.rejects(() => deliverOfficialNoticeInLab({ actorId: admin._id }), /duplicados/);

  setFixtureProvider(async (fixtureId) => {
    if (fixtureId === 9000003) return futureFixture(fixtureId, '1H');
    if (fixtureId === 9000004) return futureFixture(fixtureId, 'FT');
    if (
      fixtureId === FIXTURE_ID ||
      fixtureId === SECOND_FIXTURE_ID ||
      EXTRA_FIXTURE_IDS.includes(fixtureId)
    ) {
      return futureFixture(fixtureId, 'NS');
    }
    return null;
  });
  setOddsProvider(async ({ selection }) => ({
    value: selection === 'home' ? 1.91 : 2.05,
    source: LAB_ODDS_SOURCE,
    bookmakerId: 11,
    bookmakerName: 'LabSimulatedBook',
    oddsType: 'observed',
    capturedAt: new Date(),
  }));

  await assert.rejects(
    () =>
      publishAnalystPick({
        analystId: analyst._id,
        actorId: analyst._id,
        payload: { fixtureId: 9000003, market: '1X2', selection: 'home' },
      }),
    /en vivo/
  );
  await assert.rejects(
    () =>
      publishAnalystPick({
        analystId: analyst._id,
        actorId: analyst._id,
        payload: { fixtureId: 9000004, market: '1X2', selection: 'home' },
      }),
    /finalizados/
  );
  await assert.rejects(
    () =>
      publishAnalystPick({
        analystId: analyst._id,
        actorId: analyst._id,
        payload: { fixtureId: 9011111, market: '1X2', selection: 'home' },
      }),
    /no existe/
  );
  await assert.rejects(
    () =>
      publishAnalystPick({
        analystId: user._id,
        actorId: user._id,
        payload: { fixtureId: FIXTURE_ID, market: '1X2', selection: 'home' },
      }),
    /Solo un analista/
  );
  await assert.rejects(
    () =>
      publishAnalystPick({
        analystId: analyst._id,
        actorId: analyst._id,
        payload: {
          fixtureId: FIXTURE_ID,
          market: '1X2',
          selection: 'home',
          declaredOdds: 1.5,
        },
      }),
    /cuotas declaradas/
  );

  resetOddsProvider();
  await assert.rejects(
    () =>
      publishAnalystPick({
        analystId: analyst._id,
        actorId: analyst._id,
        payload: { fixtureId: FIXTURE_ID, market: '1X2', selection: 'home' },
      }),
    /bloqueada|cuota observada/
  );
  setOddsProvider(async () => ({
    value: 1.91,
    source: LAB_ODDS_SOURCE,
    bookmakerId: 11,
    bookmakerName: 'LabSimulatedBook',
    oddsType: 'observed',
    capturedAt: new Date(),
  }));

  const published = await publishAnalystPick({
    analystId: analyst._id,
    actorId: analyst._id,
    payload: {
      fixtureId: FIXTURE_ID,
      market: '1X2',
      selection: 'home',
      explanation: 'Pick de laboratorio',
    },
  });
  assert.equal(published.status, 'pending');
  assert.equal(published.stakeUnits, 1);
  assert.ok(published.originalHash);
  assert.equal(published.oddsSnapshot.oddsType, 'observed');
  assert.equal(published.oddsSnapshot.source, LAB_ODDS_SOURCE);
  assert.equal(published.selection, 'home');

  await assert.rejects(
    () =>
      publishAnalystPick({
        analystId: analyst._id,
        actorId: analyst._id,
        payload: { fixtureId: FIXTURE_ID, market: '1X2', selection: 'away' },
      }),
    /mismo partido y mercado/
  );

  const publicList = await listAnalystPicks({
    analystId: analyst._id,
    viewer: { id: String(otherAnalyst._id), role: 'analista' },
    isAdmin: false,
  });
  const publicPick = publicList.find((row) => row.fixtureId === FIXTURE_ID);
  assert.equal(publicPick.locked, true);
  assert.equal(Object.prototype.hasOwnProperty.call(publicPick, 'selection'), false);
  assert.equal(JSON.stringify(publicPick).includes('Pick de laboratorio'), false);

  const subscriberView = await getAnalystPick({
    pickId: published._id,
    viewer: { id: String(user._id), role: 'usuario' },
    isAdmin: false,
  });
  assert.equal(subscriberView.locked, false);
  assert.equal(subscriberView.selection, 'home');

  const ownerView = await getAnalystPick({
    pickId: published._id,
    viewer: { id: String(analyst._id), role: 'analista' },
    isAdmin: false,
  });
  assert.equal(ownerView.selection, 'home');

  await setConfiguredMonthlyVoidQuota({ quota: null, actorId: admin._id });
  await assert.rejects(
    () => requestPickVoid({ pickId: published._id, analystId: analyst._id, reason: 'Error de laboratorio' }),
    /cupo mensual/
  );

  await setConfiguredMonthlyVoidQuota({ quota: 2, actorId: admin._id });
  await assert.rejects(
    () => requestPickVoid({ pickId: published._id, analystId: analyst._id, reason: '   ' }),
    /motivo/
  );
  const voidRequest = await requestPickVoid({
    pickId: published._id,
    analystId: analyst._id,
    reason: 'Cambio de información previa al inicio',
  });
  assert.equal(voidRequest.status, 'pending');

  const reviewed = await reviewVoidRequest({
    requestId: voidRequest._id,
    reviewerId: admin._id,
    decision: 'approved',
    reviewNote: 'Aprobado en laboratorio',
  });
  assert.equal(reviewed.pick.status, 'voided');
  assert.equal(reviewed.pick.selection, 'home');
  assert.equal(reviewed.pick.originalHash, published.originalHash);
  assert.equal(reviewed.pick.oddsSnapshot.value, published.oddsSnapshot.value);

  await assert.rejects(
    () =>
      publishAnalystPick({
        analystId: analyst._id,
        actorId: analyst._id,
        payload: { fixtureId: FIXTURE_ID, market: '1X2', selection: 'home' },
      }),
    /mismo partido y mercado/
  );

  const second = await publishAnalystPick({
    analystId: analyst._id,
    actorId: analyst._id,
    payload: { fixtureId: SECOND_FIXTURE_ID, market: 'BTTS', selection: 'yes' },
  });
  const pendingVoid = await requestPickVoid({
    pickId: second._id,
    analystId: analyst._id,
    reason: 'Solicitud a rechazar',
  });
  const rejected = await reviewVoidRequest({
    requestId: pendingVoid._id,
    reviewerId: admin._id,
    decision: 'rejected',
    reviewNote: 'Se mantiene publicado',
  });
  assert.equal(rejected.pick.status, 'pending');
  assert.equal(rejected.pick.selection, 'yes');

  const { countMonthlyVoidUsage } = require('../utils/analystPickVoidService');
  assert.equal(await countMonthlyVoidUsage(analyst._id), 1);

  const nowUtc = new Date();
  const lastMonth = new Date(Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth() - 1, 15, 12, 0, 0));
  await AnalystPickVoidRequest.create({
    pickId: published._id,
    analystId: analyst._id,
    reason: 'Solicitud del mes anterior',
    status: 'approved',
    requestedAt: lastMonth,
    reviewedAt: lastMonth,
    reviewerId: admin._id,
  });
  assert.equal(await countMonthlyVoidUsage(analyst._id), 1);

  const duplicateVoid = await Promise.allSettled([
    requestPickVoid({ pickId: second._id, analystId: analyst._id, reason: 'Duplicado A' }),
    requestPickVoid({ pickId: second._id, analystId: analyst._id, reason: 'Duplicado B' }),
  ]);
  assert.equal(duplicateVoid.filter((row) => row.status === 'fulfilled').length, 1);
  assert.equal(duplicateVoid.filter((row) => row.status === 'rejected').length, 1);
  assert.equal(await countMonthlyVoidUsage(analyst._id), 2);

  const third = await publishAnalystPick({
    analystId: analyst._id,
    actorId: analyst._id,
    payload: { fixtureId: 9000005, market: '1X2', selection: 'draw' },
  });
  const fourth = await publishAnalystPick({
    analystId: analyst._id,
    actorId: analyst._id,
    payload: { fixtureId: 9000006, market: '1X2', selection: 'away' },
  });
  const fifth = await publishAnalystPick({
    analystId: analyst._id,
    actorId: analyst._id,
    payload: { fixtureId: 9000007, market: 'OU_GOALS', selection: 'over', marketLine: 2.5 },
  });

  await setConfiguredMonthlyVoidQuota({ quota: 4, actorId: admin._id });
  const concurrentVoids = await Promise.allSettled([
    requestPickVoid({ pickId: third._id, analystId: analyst._id, reason: 'Carrera cupo A' }),
    requestPickVoid({ pickId: fourth._id, analystId: analyst._id, reason: 'Carrera cupo B' }),
    requestPickVoid({ pickId: fifth._id, analystId: analyst._id, reason: 'Carrera cupo C' }),
  ]);
  assert.equal(concurrentVoids.filter((row) => row.status === 'fulfilled').length, 2);
  assert.equal(concurrentVoids.filter((row) => row.status === 'rejected').length, 1);
  assert.equal(await countMonthlyVoidUsage(analyst._id), 4);
  await setConfiguredMonthlyVoidQuota({ quota: 2, actorId: admin._id });

  const concurrentPublish = await Promise.allSettled([
    publishAnalystPick({
      analystId: analyst._id,
      actorId: analyst._id,
      payload: { fixtureId: 9000009, market: 'BTTS', selection: 'no' },
    }),
    publishAnalystPick({
      analystId: analyst._id,
      actorId: analyst._id,
      payload: { fixtureId: 9000009, market: 'BTTS', selection: 'yes' },
    }),
  ]);
  assert.equal(concurrentPublish.filter((row) => row.status === 'fulfilled').length, 1);
  assert.equal(concurrentPublish.filter((row) => row.status === 'rejected').length, 1);
  assert.equal(
    await AnalystPick.countDocuments({ analystId: analyst._id, fixtureId: 9000009, market: 'BTTS' }),
    1
  );

  const server = startTestServer();
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(() => resolve());
      })
  );

  const adminToken = signUser(admin);
  const analystToken = signUser(analyst);
  const userToken = signUser(user);
  const otherAnalystToken = signUser(otherAnalyst);
  const normalUserToken = signUser(normalUser);

  const unauth = await jsonRequest(server, { method: 'GET', url: `/api/analyst-picks/analyst/${analyst._id}` });
  assert.equal(unauth.status, 401);
  const unauthPublish = await jsonRequest(server, {
    method: 'POST',
    url: '/api/analyst-picks',
    body: { fixtureId: FIXTURE_ID, market: '1X2', selection: 'home' },
  });
  assert.equal(unauthPublish.status, 401);

  const lockedHttp = await jsonRequest(server, {
    method: 'GET',
    url: `/api/analyst-picks/analyst/${analyst._id}`,
    token: otherAnalystToken,
  });
  assert.equal(lockedHttp.status, 200);
  assert.equal(lockedHttp.cache, 'no-store');
  const leaked = JSON.stringify(lockedHttp.data);
  assert.equal(leaked.includes('"selection"'), false);
  assert.equal(leaked.includes('oddsSnapshot'), false);
  assert.equal(leaked.includes('Pick de laboratorio'), false);

  const userLockedHttp = await jsonRequest(server, {
    method: 'GET',
    url: `/api/analyst-picks/analyst/${analyst._id}`,
    token: normalUserToken,
  });
  assert.equal(userLockedHttp.status, 200);
  const normalLeak = JSON.stringify(userLockedHttp.data);
  assert.equal(normalLeak.includes('"selection"'), false);
  assert.equal(normalLeak.includes('oddsSnapshot'), false);
  assert.equal(normalLeak.includes('Pick de laboratorio'), false);

  const subscriberHttp = await jsonRequest(server, {
    method: 'GET',
    url: `/api/analyst-picks/${published._id}`,
    token: userToken,
  });
  assert.equal(subscriberHttp.status, 200);
  assert.equal(subscriberHttp.data.data.selection, 'home');

  const ownerHttp = await jsonRequest(server, {
    method: 'GET',
    url: '/api/analyst-picks/mine',
    token: analystToken,
  });
  assert.equal(ownerHttp.status, 200);
  assert.equal(ownerHttp.data.data.some((row) => row.selection === 'home'), true);

  const adminHttp = await jsonRequest(server, {
    method: 'GET',
    url: `/api/admin/analyst-picks/${analyst._id}`,
    token: adminToken,
  });
  assert.equal(adminHttp.status, 200);
  assert.equal(adminHttp.data.data.some((row) => row.selection === 'home'), true);

  const userPublish = await jsonRequest(server, {
    method: 'POST',
    url: '/api/analyst-picks',
    token: userToken,
    body: { fixtureId: 9000008, market: '1X2', selection: 'home' },
  });
  assert.equal(userPublish.status, 403);

  const mutate = await jsonRequest(server, {
    method: 'PUT',
    url: `/api/analyst-picks/${published._id}`,
    token: analystToken,
    body: { selection: 'away' },
  });
  assert.equal(mutate.status, 405);

  const silentDelete = await jsonRequest(server, {
    method: 'DELETE',
    url: `/api/analyst-picks/${published._id}`,
    token: analystToken,
  });
  assert.equal(silentDelete.status, 405);

  const userAdmin = await jsonRequest(server, {
    method: 'GET',
    url: '/api/admin/analyst-picks/void-requests',
    token: userToken,
  });
  assert.equal(userAdmin.status, 403);

  const analystAdmin = await jsonRequest(server, {
    method: 'GET',
    url: '/api/admin/analyst-picks/void-requests',
    token: analystToken,
  });
  assert.equal(analystAdmin.status, 403);

  const adminList = await jsonRequest(server, {
    method: 'GET',
    url: '/api/admin/analyst-picks/void-requests?status=approved',
    token: adminToken,
  });
  assert.equal(adminList.status, 200);

  const noticePreviewHttp = await jsonRequest(server, {
    method: 'GET',
    url: '/api/admin/analyst-notices/t03/preview',
    token: userToken,
  });
  assert.equal(noticePreviewHttp.status, 403);

  const profile = await jsonRequest(server, {
    method: 'GET',
    url: `/api/analysts/${analyst._id}`,
    token: otherAnalystToken,
  });
  assert.equal(profile.status, 200);
  const profileJson = JSON.stringify(profile.data);
  assert.equal(profileJson.includes('Pick de laboratorio'), false);
  assert.equal(profileJson.includes('"selection":"home"'), false);

  const history = await jsonRequest(server, {
    method: 'GET',
    url: `/api/analysts/${analyst._id}/history`,
    token: userToken,
  });
  assert.equal(history.status, 200);
  assert.equal(JSON.stringify(history.data).includes('Pick de laboratorio'), false);

  const community = await jsonRequest(server, {
    method: 'GET',
    url: '/api/community/posts',
    token: userToken,
  });
  if (community.status === 200) {
    const communityJson = JSON.stringify(community.data);
    assert.equal(communityJson.includes('Pick de laboratorio'), false);
    assert.equal(communityJson.includes('oddsSnapshot'), false);
  }

  const bets = await jsonRequest(server, {
    method: 'GET',
    url: '/api/bets',
    token: userToken,
  });
  assert.ok([200, 403, 404].includes(bets.status));

  const betCountAfter = await Bet.countDocuments();
  assert.equal(betCountAfter, betCountBefore);

  const settledLike = await AnalystPick.countDocuments({
    fixtureId: { $in: [FIXTURE_ID, SECOND_FIXTURE_ID] },
    status: { $nin: ['pending', 'voided'] },
  });
  assert.equal(settledLike, 0);
});
