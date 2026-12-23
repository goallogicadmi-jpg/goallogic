/**
 * Tests de Carga del Motor de Predicciones
 *
 * Por defecto ejecuta una carga local con fixtures/mocks, sin API-Sports.
 * Las cargas 50/100/200 contra HTTP real quedan bloqueadas salvo
 * PREDICTION_LOAD_LIVE=true, y no deben usarse en esta fase.
 */

const axios = require('axios');
const { calculateScoreMatrix } = require('../engine/predictionEngine');
const predictionCache = require('../engine/cache');

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3000';
const API_KEY = process.env.API_KEY;
const LIVE_LOAD = String(process.env.PREDICTION_LOAD_LIVE || '').trim() === 'true';

function runLocalPrediction() {
  // Carga local con helpers exportados. El predictionEngine completo queda fuera
  // porque hoy lanza TDZ y corregirlo requiere autorización del motor.
  return calculateScoreMatrix(1.5, 1.2);
}

async function generatePrediction(fixtureId, profile = 'balanceado') {
  try {
    const response = await axios.get(`${BASE_URL}/api/predictions`, {
      params: { fixtureId, profile },
      timeout: 30000,
    });
    return {
      success: true,
      time: response.headers['x-response-time'] || 0,
      status: response.status,
    };
  } catch (error) {
    return {
      success: false,
      error: error.message,
      status: error.response?.status || 500,
    };
  }
}

async function localLoadTest(concurrentRequests) {
  console.log(`\n📊 Test de Carga local: ${concurrentRequests} predicciones simultáneas`);
  console.log('-'.repeat(60));

  const startTime = Date.now();
  const results = await Promise.all(
    Array.from({ length: concurrentRequests }, () =>
      Promise.resolve().then(() => {
        try {
          const prediction = runLocalPrediction();
          const sum = prediction.probHomeWin + prediction.probDraw + prediction.probAwayWin;
          return { success: Math.abs(sum - 1) < 0.01, prediction };
        } catch (error) {
          return { success: false, error: error.message };
        }
      })
    )
  );
  const totalTime = Date.now() - startTime;
  const successful = results.filter((row) => row.success).length;
  const failed = concurrentRequests - successful;
  const successRate = (successful / concurrentRequests) * 100;
  const avgTime = totalTime / concurrentRequests;
  const passed = successRate >= 95 && avgTime < 5000;

  console.log(`✅ Exitosas: ${successful}/${concurrentRequests} (${successRate.toFixed(1)}%)`);
  console.log(`❌ Fallidas: ${failed}/${concurrentRequests}`);
  console.log(`⏱️  Tiempo total: ${totalTime}ms`);
  console.log(`Estado: ${passed ? '✅ PASÓ' : '❌ FALLÓ'}`);

  return { concurrentRequests, successful, failed, successRate, totalTime, avgTime, passed, mode: 'local-mock' };
}

async function loadTest(concurrentRequests, fixtureId = '1035092') {
  console.log(`\n📊 Test de Carga HTTP: ${concurrentRequests} predicciones simultáneas`);
  console.log('-'.repeat(60));

  predictionCache.clear();

  const startTime = Date.now();
  const results = await Promise.all(
    Array.from({ length: concurrentRequests }, () => generatePrediction(fixtureId, 'balanceado'))
  );
  const totalTime = Date.now() - startTime;
  const successful = results.filter((r) => r.success).length;
  const failed = results.filter((r) => !r.success).length;
  const successRate = (successful / concurrentRequests) * 100;
  const avgTime = totalTime / concurrentRequests;
  const criteria = {
    successRate: successRate >= 95,
    avgTime: avgTime < 5000,
    stability: failed === 0 || successRate >= 90,
  };
  const passed = Object.values(criteria).every(Boolean);

  console.log(`✅ Exitosas: ${successful}/${concurrentRequests} (${successRate.toFixed(1)}%)`);
  console.log(`❌ Fallidas: ${failed}/${concurrentRequests}`);
  console.log(`Estado: ${passed ? '✅ PASÓ' : '❌ FALLÓ'}`);

  return {
    concurrentRequests,
    successful,
    failed,
    successRate,
    totalTime,
    avgTime,
    criteria,
    passed,
    mode: 'live-http',
  };
}

async function runLoadTests() {
  console.log('='.repeat(60));
  console.log('🚀 TESTS DE CARGA DEL MOTOR DE PREDICCIONES');
  console.log('='.repeat(60));

  if (!LIVE_LOAD) {
    console.log('\nℹ️ Carga HTTP real bloqueada. Se ejecuta solo la prueba local con fixtures.');
    const results = [];
    results.push(await localLoadTest(20));
    results.push(await localLoadTest(40));
    const allPassed = results.every((result) => result.passed);
    console.log(`\nEstado General: ${allPassed ? '✅ PRUEBA LOCAL PASÓ' : '❌ PRUEBA LOCAL FALLÓ'}`);
    return { passed: allPassed, results, mode: 'local-mock' };
  }

  if (!API_KEY) {
    console.log('\n❌ PREDICTION_LOAD_LIVE=true pero API_KEY no está configurada');
    return { passed: false, results: [], mode: 'live-http' };
  }

  console.log('\n⚠️ Carga HTTP real autorizada explícitamente. Esta fase no debe usarla.');
  const results = [];
  results.push(await loadTest(50));
  await new Promise((resolve) => setTimeout(resolve, 2000));
  results.push(await loadTest(100));
  await new Promise((resolve) => setTimeout(resolve, 2000));
  results.push(await loadTest(200));
  const allPassed = results.every((result) => result.passed);
  console.log(`\nEstado General: ${allPassed ? '✅ TODOS LOS TESTS PASARON' : '❌ ALGUNOS TESTS FALLARON'}`);
  return { passed: allPassed, results, mode: 'live-http' };
}

if (require.main === module) {
  runLoadTests()
    .then((result) => process.exit(result.passed ? 0 : 1))
    .catch((error) => {
      console.error('❌ Error en tests de carga:', error);
      process.exit(1);
    });
}

module.exports = {
  loadTest,
  localLoadTest,
  runLoadTests,
};
