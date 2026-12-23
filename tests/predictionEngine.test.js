/**
 * Tests Unitarios para el Motor de Predicciones
 *
 * Ejecutar con: npm test o node tests/predictionEngine.test.js
 * Las aserciones fallidas terminan con código distinto de 0.
 */

const {
  calculateExpectedGoalsPoisson,
  calculateGoalDistribution,
  poissonProbability,
  normalizeXGByLeague,
  calculateScoreMatrix,
} = require('../engine/predictionEngine');

const failures = [];

function check(ok, passMessage, failMessage) {
  if (ok) {
    console.log(`  ✅ ${passMessage}`);
    return;
  }
  console.log(`  ❌ ${failMessage}`);
  failures.push(failMessage);
}

function testPoissonProbability() {
  console.log('🧪 Test: poissonProbability');

  const prob1 = poissonProbability(1.5, 0);
  const expected1 = Math.exp(-1.5);
  check(
    Math.abs(prob1 - expected1) < 0.0001,
    'Test 1 pasado: P(0; 1.5)',
    `Test 1 falló: esperado ${expected1}, obtenido ${prob1}`
  );

  const prob2 = poissonProbability(2.0, 1);
  const expected2 = 2.0 * Math.exp(-2.0);
  check(
    Math.abs(prob2 - expected2) < 0.0001,
    'Test 2 pasado: P(1; 2.0)',
    `Test 2 falló: esperado ${expected2}, obtenido ${prob2}`
  );

  const prob3 = poissonProbability(0, 0);
  check(prob3 === 1, 'Test 3 pasado: P(0; 0) = 1', `Test 3 falló: esperado 1, obtenido ${prob3}`);

  console.log('');
}

function testCalculateGoalDistribution() {
  console.log('🧪 Test: calculateGoalDistribution');

  const distribution = calculateGoalDistribution(1.5, 5);
  const sum =
    distribution.prob0 +
    distribution.prob1 +
    distribution.prob2 +
    distribution.prob3 +
    distribution.prob4 +
    distribution.prob5Plus;
  check(Math.abs(sum - 1.0) < 0.01, 'Test 1 pasado: Probabilidades suman ~1.0', `Test 1 falló: suma = ${sum}, esperado ~1.0`);
  check(
    Object.values(distribution).every((p) => p >= 0),
    'Test 2 pasado: Todas las probabilidades >= 0',
    'Test 2 falló: Algunas probabilidades son negativas'
  );

  console.log('');
}

function testNormalizeXGByLeague() {
  console.log('🧪 Test: normalizeXGByLeague');

  const xG = 1.8;
  const leagueAvg = 1.5;
  const normalized = normalizeXGByLeague(xG, leagueAvg);
  check(
    normalized > 0.5 && normalized <= 1.0,
    'Test 1 pasado: Normalización con promedio de liga',
    `Test 1 falló: valor normalizado = ${normalized}`
  );

  const normalized2 = normalizeXGByLeague(leagueAvg, leagueAvg);
  check(
    normalized2 > 0.4 && normalized2 < 0.6,
    'Test 2 pasado: xG igual al promedio',
    `Test 2 falló: valor normalizado = ${normalized2}`
  );

  const normalized3 = normalizeXGByLeague(xG, null);
  check(
    normalized3 >= 0 && normalized3 <= 1,
    'Test 3 pasado: Fallback sin promedio de liga',
    `Test 3 falló: valor normalizado = ${normalized3}`
  );

  console.log('');
}

function testCalculateExpectedGoalsPoisson() {
  console.log('🧪 Test: calculateExpectedGoalsPoisson');

  const result = calculateExpectedGoalsPoisson(1.8, 1.2);
  check(
    Boolean(result.expected && result.lambda && result.distribution),
    'Test 1 pasado: Estructura correcta',
    'Test 1 falló: Estructura incorrecta'
  );
  check(
    result.lambda >= 0.1 && result.lambda <= 5.0,
    'Test 2 pasado: Lambda en rango razonable',
    `Test 2 falló: lambda = ${result.lambda}`
  );
  check(
    Math.abs(result.expected - result.lambda) < 0.01,
    'Test 3 pasado: Expected ≈ Lambda',
    `Test 3 falló: expected = ${result.expected}, lambda = ${result.lambda}`
  );

  console.log('');
}

function testCalculateScoreMatrix() {
  console.log('🧪 Test: calculateScoreMatrix');

  const result = calculateScoreMatrix(1.5, 1.2);
  check(
    Boolean(
      result.matrix &&
        result.probHomeWin !== undefined &&
        result.probDraw !== undefined &&
        result.probAwayWin !== undefined
    ),
    'Test 1 pasado: Estructura correcta',
    'Test 1 falló: Estructura incorrecta'
  );

  const sum = result.probHomeWin + result.probDraw + result.probAwayWin;
  check(Math.abs(sum - 1.0) < 0.01, 'Test 2 pasado: Probabilidades suman ~1.0', `Test 2 falló: suma = ${sum}`);
  check(
    result.probHomeWin >= 0 && result.probDraw >= 0 && result.probAwayWin >= 0,
    'Test 3 pasado: Todas las probabilidades >= 0',
    'Test 3 falló: Algunas probabilidades son negativas'
  );

  console.log('');
}

function runAllTests() {
  failures.length = 0;
  console.log('='.repeat(60));
  console.log('🧪 EJECUTANDO TESTS UNITARIOS DEL MOTOR DE PREDICCIONES');
  console.log('='.repeat(60));
  console.log('');

  testPoissonProbability();
  testCalculateGoalDistribution();
  testNormalizeXGByLeague();
  testCalculateExpectedGoalsPoisson();
  testCalculateScoreMatrix();

  console.log('='.repeat(60));
  if (failures.length) {
    console.log(`❌ Tests fallidos: ${failures.length}`);
    failures.forEach((failure) => console.log(`   - ${failure}`));
    console.log('='.repeat(60));
    return { passed: false, failures: [...failures] };
  }

  console.log('✅ Tests completados');
  console.log('='.repeat(60));
  return { passed: true, failures: [] };
}

if (require.main === module) {
  const result = runAllTests();
  process.exit(result.passed ? 0 : 1);
}

module.exports = {
  testPoissonProbability,
  testCalculateGoalDistribution,
  testNormalizeXGByLeague,
  testCalculateExpectedGoalsPoisson,
  testCalculateScoreMatrix,
  runAllTests,
};
