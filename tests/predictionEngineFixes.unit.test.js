const test = require('node:test');
const assert = require('node:assert/strict');
const {
  poissonProbability,
  calculateGoalDistribution,
  calculateScoreMatrix,
  calculateExpectedGoalsPoisson,
  predictionEngine,
} = require('../engine/predictionEngine');
const { getProfileConfig } = require('../engine/predictionConfig');

const FIXTURE = {
  homeStats: {
    fixtures: { wins: { total: 15 }, draws: { total: 5 }, played: { total: 30 } },
    goals: { for: { average: { total: 1.8 } }, against: { average: { total: 1.2 } } },
  },
  awayStats: {
    fixtures: { wins: { total: 12 }, draws: { total: 8 }, played: { total: 30 } },
    goals: { for: { average: { total: 1.5 } }, against: { average: { total: 1.4 } } },
  },
  metricas: {
    xG_local: 1.75,
    xGA_local: 1.15,
    xG_visita: 1.45,
    xGA_visita: 1.35,
    forma_local: 'WWDLW',
    forma_visita: 'LDWDL',
    racha_local: 3,
    racha_visita: 1,
    rendimiento_local: 68.5,
    rendimiento_visita: 52.3,
  },
  leagueAverages: { goalsFor: 1.65, goalsAgainst: 1.3 },
};

function runEngine(usePoisson) {
  const profile = getProfileConfig('balanceado');
  return predictionEngine({
    ...FIXTURE,
    weights: { ...profile.weights },
    config: profile,
    usePoisson,
  });
}

test('poissonProbability keeps normal values and fixes the lambda=0 boundary', () => {
  assert.ok(Math.abs(poissonProbability(1.5, 0) - Math.exp(-1.5)) < 1e-12);
  assert.ok(Math.abs(poissonProbability(2.0, 1) - 2.0 * Math.exp(-2.0)) < 1e-12);
  assert.equal(poissonProbability(0, 0), 1);
  assert.equal(poissonProbability(0, 1), 0);
  assert.equal(poissonProbability(0, 3), 0);
  assert.equal(poissonProbability(-1, 0), 0);
  assert.equal(poissonProbability(1.5, -1), 0);
});

test('poisson helpers stay finite for normal and boundary inputs', () => {
  const values = [
    poissonProbability(1.5, 0),
    poissonProbability(0, 0),
    poissonProbability(0.1, 5),
    ...Object.values(calculateGoalDistribution(1.5, 5)),
    ...Object.values(calculateGoalDistribution(0, 5)),
  ];
  for (const value of values) {
    assert.equal(Number.isFinite(value), true);
  }

  const matrix = calculateScoreMatrix(1.5, 1.2);
  for (const value of [matrix.probHomeWin, matrix.probDraw, matrix.probAwayWin, ...Object.values(matrix.matrix)]) {
    assert.equal(Number.isFinite(value), true);
  }
});

test('lambda=0 distribution and score matrix put all mass on zero goals', () => {
  const distribution = calculateGoalDistribution(0, 5);
  assert.equal(distribution.prob0, 1);
  assert.equal(distribution.prob1, 0);
  assert.equal(distribution.prob5Plus, 0);

  const matrix = calculateScoreMatrix(0, 0);
  assert.equal(matrix.matrix['0-0'], 1);
  assert.equal(matrix.probDraw, 1);
  assert.equal(matrix.probHomeWin, 0);
  assert.equal(matrix.probAwayWin, 0);
});

test('normal score matrix and expected goals stay unchanged', () => {
  const matrix = calculateScoreMatrix(1.5, 1.2);
  assert.equal(matrix.probHomeWin, 0.44143614917075086);
  assert.equal(matrix.probDraw, 0.2548678997930313);
  assert.equal(matrix.probAwayWin, 0.3036959510362177);
  assert.equal(matrix.matrix['0-0'], 0.06720551273974976);

  const expected = calculateExpectedGoalsPoisson(1.8, 1.2);
  assert.equal(expected.lambda, 1.5);
  assert.equal(expected.distribution.prob0, 0.22313016014842982);
});

test('predictionEngine with Poisson no longer throws and returns a public contract', () => {
  const result = runEngine(true);
  assert.equal(result.poisson_used, true);
  assert.equal(Number.isFinite(result.prob_local), true);
  assert.equal(Number.isFinite(result.prob_empate), true);
  assert.equal(Number.isFinite(result.prob_visita), true);
  assert.ok(Math.abs(result.prob_local + result.prob_empate + result.prob_visita - 1) < 1e-12);
  assert.equal(result.goles_local, 1.58);
  assert.equal(result.goles_visita, 1.37);
  assert.equal(result.recomendacion, 'Victoria Local');
  assert.ok(result.poisson_probabilities);
});

test('predictionEngine without Poisson keeps the previous numeric result', () => {
  const result = runEngine(false);
  assert.equal(result.poisson_used, false);
  assert.equal(result.prob_local, 0.3912806256332978);
  assert.equal(result.prob_empate, 0.34295513003715344);
  assert.equal(result.prob_visita, 0.2657642443295487);
  assert.equal(result.goles_local, 1.6);
  assert.equal(result.goles_visita, 1.4);
  assert.equal(result.recomendacion, 'Victoria Local');
});
