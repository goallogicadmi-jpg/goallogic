/**
 * Tests de Integración para el Motor de Predicciones
 *
 * Por defecto solo ejecuta el motor con fixtures locales.
 * Las llamadas HTTP reales requieren PREDICTION_LIVE_HTTP=true y API_KEY.
 */

const axios = require('axios');
const { predictionEngine } = require('../engine/predictionEngine');
const { getProfileConfig } = require('../engine/predictionConfig');
const predictionCache = require('../engine/cache');

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3000';
const API_KEY = process.env.API_KEY;
const LIVE_HTTP = String(process.env.PREDICTION_LIVE_HTTP || '').trim() === 'true';

const failures = [];

function check(ok, passMessage, failMessage) {
  if (ok) {
    console.log(`  ✅ ${passMessage}`);
    return;
  }
  console.log(`  ❌ ${failMessage}`);
  failures.push(failMessage);
}

async function testFullFlowWithCache() {
  console.log('🧪 Test: Flujo completo con cache');

  if (!LIVE_HTTP) {
    console.log('  ⚠️ HTTP real omitido. Define PREDICTION_LIVE_HTTP=true para autorizar esa prueba.');
    console.log('');
    return;
  }

  if (!API_KEY) {
    check(false, '', 'API_KEY no configurada para la prueba HTTP autorizada');
    console.log('');
    return;
  }

  try {
    predictionCache.clear();
    const fixtureId = '1035092';

    const start1 = Date.now();
    const response1 = await axios.get(`${BASE_URL}/api/predictions`, {
      params: { fixtureId, profile: 'balanceado' },
    });
    const time1 = Date.now() - start1;

    check(
      response1.status === 200 && response1.data.prediction,
      `Test 1 pasado: Respuesta exitosa (${time1}ms)`,
      'Test 1 falló: Respuesta inválida'
    );
    if (!(response1.status === 200 && response1.data.prediction)) {
      console.log('');
      return;
    }

    const start2 = Date.now();
    const response2 = await axios.get(`${BASE_URL}/api/predictions`, {
      params: { fixtureId, profile: 'balanceado' },
    });
    const time2 = Date.now() - start2;

    check(
      response2.status === 200 && response2.data.prediction,
      `Test 2 pasado: Respuesta con cache (${time2}ms)`,
      'Test 2 falló: Respuesta inválida con cache'
    );

    if (time2 < time1) {
      console.log(`  ✅ Test 3 pasado: Cache mejora rendimiento (${(((time1 - time2) / time1) * 100).toFixed(1)}% más rápido)`);
    } else {
      console.log('  ⚠️ Test 3: Cache no mejoró rendimiento (puede ser normal en primera ejecución)');
    }

    const requiredFields = ['prob_local', 'prob_empate', 'prob_visita', 'goles_local', 'goles_visita', 'recomendacion'];
    check(
      requiredFields.every((field) => response1.data.prediction[field] !== undefined),
      'Test 4 pasado: Estructura de respuesta correcta',
      'Test 4 falló: Faltan campos en la respuesta'
    );

    const sum =
      response1.data.prediction.prob_local +
      response1.data.prediction.prob_empate +
      response1.data.prediction.prob_visita;
    check(Math.abs(sum - 1.0) < 0.01, 'Test 5 pasado: Probabilidades suman ~1.0', `Test 5 falló: Probabilidades suman ${sum}`);
  } catch (error) {
    check(false, '', `Test falló: ${error.message}`);
    if (error.response) {
      console.log(`     Status: ${error.response.status}`);
    }
  }

  console.log('');
}

async function testEngineWithoutCache() {
  console.log('🧪 Test: Motor sin cache');

  const homeStats = {
    fixtures: { wins: { total: 15 }, draws: { total: 5 }, played: { total: 30 } },
    goals: {
      for: { average: { total: 1.8 }, expected: { total: 1.75 } },
      against: { average: { total: 1.2 }, expected: { total: 1.15 } },
    },
  };

  const awayStats = {
    fixtures: { wins: { total: 12 }, draws: { total: 8 }, played: { total: 30 } },
    goals: {
      for: { average: { total: 1.5 }, expected: { total: 1.45 } },
      against: { average: { total: 1.4 }, expected: { total: 1.35 } },
    },
  };

  const metricas = {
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
    xgSource: {
      xG_local: 'api',
      xGA_local: 'api',
      xG_visita: 'api',
      xGA_visita: 'api',
    },
  };

  const profileConfig = getProfileConfig('balanceado');

  try {
    const result = predictionEngine({
      homeStats,
      awayStats,
      metricas,
      weights: profileConfig.weights,
      config: profileConfig,
      leagueAverages: { goalsFor: 1.65, goalsAgainst: 1.3 },
      usePoisson: true,
    });

    check(
      Boolean(result.prob_local && result.prob_empate && result.prob_visita),
      'Test 1 pasado: Motor retorna estructura correcta',
      'Test 1 falló: Estructura incorrecta'
    );

    const sum = result.prob_local + result.prob_empate + result.prob_visita;
    check(Math.abs(sum - 1.0) < 0.01, 'Test 2 pasado: Probabilidades suman ~1.0', `Test 2 falló: Probabilidades suman ${sum}`);
    check(
      typeof result.goles_local === 'number' && typeof result.goles_visita === 'number',
      'Test 3 pasado: Goles esperados son números válidos',
      'Test 3 falló: Goles esperados inválidos'
    );

    if (result.poisson_used === true) {
      console.log('  ✅ Test 4 pasado: Modelo Poisson aplicado');
    } else {
      console.log('  ⚠️ Test 4: Modelo Poisson no aplicado (puede ser normal)');
    }
  } catch (error) {
    check(false, '', `Test falló: ${error.message}`);
  }

  console.log('');
}

async function runIntegrationTests() {
  failures.length = 0;
  console.log('='.repeat(60));
  console.log('🧪 EJECUTANDO TESTS DE INTEGRACIÓN');
  console.log('='.repeat(60));
  console.log('');

  await testEngineWithoutCache();
  await testFullFlowWithCache();

  console.log('='.repeat(60));
  if (failures.length) {
    console.log(`❌ Tests de integración fallidos: ${failures.length}`);
    failures.forEach((failure) => console.log(`   - ${failure}`));
    console.log('='.repeat(60));
    return { passed: false, failures: [...failures] };
  }

  console.log('✅ Tests de integración completados');
  console.log('='.repeat(60));
  return { passed: true, failures: [] };
}

if (require.main === module) {
  runIntegrationTests()
    .then((result) => process.exit(result.passed ? 0 : 1))
    .catch((error) => {
      console.error('❌ Error en tests:', error);
      process.exit(1);
    });
}

module.exports = {
  testFullFlowWithCache,
  testEngineWithoutCache,
  runIntegrationTests,
};
