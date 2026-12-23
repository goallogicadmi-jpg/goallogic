const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyFixture } = require('../utils/analystPickFixtureService');
const {
  canViewPrivatePickContent,
  serializePick,
  assertNoPrivateLeak,
} = require('../utils/analystPickSerializer');
const {
  getConfiguredBookmaker,
  findConfiguredBookmaker,
  assertObservedOddsSnapshot,
} = require('../utils/analystPickOddsService');
const { isLabMongoUri, isStripeLiveKey } = require('../utils/labSafety');

const samplePick = {
  _id: 'pick1',
  analystId: 'analyst1',
  fixtureId: 9000001,
  leagueId: 39,
  homeTeam: 'Lab Local',
  awayTeam: 'Lab Visitante',
  market: '1X2',
  marketLine: null,
  selection: 'home',
  oddsSnapshot: {
    value: 1.9,
    source: 'lab',
    bookmakerName: 'LabBook',
    oddsType: 'observed',
    capturedAt: new Date('2026-12-24T12:00:00.000Z'),
  },
  explanation: 'Explicación privada',
  status: 'pending',
  publishedAt: new Date('2026-12-23T12:00:00.000Z'),
  kickoffAt: new Date('2026-12-25T12:00:00.000Z'),
  originalHash: 'abc',
  voidedAt: null,
};

test('lab mongo uri only accepts local goallogic_test', () => {
  assert.equal(isLabMongoUri('mongodb://127.0.0.1:27017/goallogic_test'), true);
  assert.equal(isLabMongoUri('mongodb://localhost:27017/goallogic_test'), true);
  assert.equal(isLabMongoUri('mongodb+srv://cluster/futbol_analytics'), false);
  assert.equal(isStripeLiveKey('sk_live_example'), true);
  assert.equal(isStripeLiveKey('sk_test_example'), false);
});

test('fixture classifier rejects live, finished and started matches', () => {
  const future = {
    fixture: { id: 1, status: { short: 'NS' }, date: '2026-12-30T18:00:00.000Z' },
    league: { id: 39 },
    teams: { home: { name: 'A' }, away: { name: 'B' } },
  };
  assert.equal(classifyFixture(future, new Date('2026-12-23T00:00:00.000Z')).ok, true);
  assert.equal(classifyFixture({ ...future, fixture: { ...future.fixture, status: { short: '1H' } } }).code, 'fixture_live');
  assert.equal(classifyFixture({ ...future, fixture: { ...future.fixture, status: { short: 'FT' } } }).code, 'fixture_finished');
  assert.equal(classifyFixture(null).code, 'fixture_not_found');
});

test('public serializer never includes selection, odds or explanation', () => {
  const locked = serializePick(samplePick, false);
  assert.equal(locked.locked, true);
  assert.equal(Object.prototype.hasOwnProperty.call(locked, 'selection'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(locked, 'oddsSnapshot'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(locked, 'explanation'), false);
  assertNoPrivateLeak(locked);

  const open = serializePick(samplePick, true);
  assert.equal(open.selection, 'home');
  assert.equal(open.oddsSnapshot.value, 1.9);
});

test('private access is limited to subscriber, owner or admin', () => {
  assert.equal(canViewPrivatePickContent({ viewer: { id: 'u1' }, analystId: 'a1', subscribed: false, isAdmin: false }), false);
  assert.equal(canViewPrivatePickContent({ viewer: { id: 'u1' }, analystId: 'a1', subscribed: true, isAdmin: false }), true);
  assert.equal(canViewPrivatePickContent({ viewer: { id: 'a1' }, analystId: 'a1', subscribed: false, isAdmin: false }), true);
  assert.equal(canViewPrivatePickContent({ viewer: { id: 'admin' }, analystId: 'a1', subscribed: false, isAdmin: true }), true);
});

test('professional odds do not default to the first bookmaker', () => {
  const previous = process.env.ANALYST_PICK_REFERENCE_BOOKMAKER;
  delete process.env.ANALYST_PICK_REFERENCE_BOOKMAKER;
  assert.equal(getConfiguredBookmaker(), null);
  process.env.ANALYST_PICK_REFERENCE_BOOKMAKER = '11';
  assert.deepEqual(getConfiguredBookmaker(), { id: 11, name: null });
  if (previous != null) process.env.ANALYST_PICK_REFERENCE_BOOKMAKER = previous;
  else delete process.env.ANALYST_PICK_REFERENCE_BOOKMAKER;
});

test('configured bookmaker lookup never falls back to bookmakers[0]', () => {
  const rows = [
    {
      bookmakers: [
        { id: 7, name: 'William Hill', bets: [] },
        { id: 11, name: '1xBet', bets: [] },
      ],
    },
  ];
  assert.equal(findConfiguredBookmaker(rows, { id: 11, name: null }).name, '1xBet');
  assert.equal(findConfiguredBookmaker(rows, { id: 8, name: 'Bet365' }), null);
  assert.equal(findConfiguredBookmaker(rows, null), null);
});

test('declared odds snapshots are rejected as unverified', () => {
  assert.throws(
    () =>
      assertObservedOddsSnapshot({
        value: 1.9,
        source: 'analyst',
        bookmakerName: 'Declarada',
        oddsType: 'declared',
        capturedAt: new Date(),
      }),
    /declaradas/
  );
  const observed = assertObservedOddsSnapshot({
    value: 1.91,
    source: 'lab-simulated-test',
    bookmakerId: 11,
    bookmakerName: 'LabSimulatedBook',
    oddsType: 'observed',
    capturedAt: new Date(),
  });
  assert.equal(observed.oddsType, 'observed');
  assert.equal(observed.source, 'lab-simulated-test');
});
