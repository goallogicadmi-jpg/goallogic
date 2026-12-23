const axios = require('axios');

const FINISHED_STATUSES = new Set(['FT', 'AET', 'PEN', 'CANC', 'ABD', 'AWD', 'WO']);
const LIVE_STATUSES = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE']);
const PUBLISHABLE_STATUSES = new Set(['NS', 'TBD']);

let fixtureProvider = null;

function setFixtureProvider(provider) {
  fixtureProvider = provider;
}

function resetFixtureProvider() {
  fixtureProvider = null;
}

async function fetchFixtureFromApi(fixtureId) {
  const apiKey = String(process.env.API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('No hay fuente de fixtures disponible para validar el partido.');
    err.status = 503;
    err.code = 'fixture_source_unavailable';
    throw err;
  }

  const response = await axios.get('https://v3.football.api-sports.io/fixtures', {
    headers: { 'x-apisports-key': apiKey },
    params: { id: fixtureId },
    timeout: 10000,
  });
  return response.data?.response?.[0] || null;
}

async function loadFixture(fixtureId) {
  if (typeof fixtureProvider === 'function') {
    return fixtureProvider(fixtureId);
  }
  return fetchFixtureFromApi(fixtureId);
}

function classifyFixture(fixture, now = new Date()) {
  if (!fixture?.fixture?.id) {
    return { ok: false, code: 'fixture_not_found', message: 'El partido no existe.' };
  }

  const status = fixture.fixture?.status?.short || null;
  const kickoffAt = fixture.fixture?.date ? new Date(fixture.fixture.date) : null;

  if (!status || FINISHED_STATUSES.has(status)) {
    return { ok: false, code: 'fixture_finished', message: 'No se pueden publicar picks de partidos finalizados.' };
  }
  if (LIVE_STATUSES.has(status)) {
    return { ok: false, code: 'fixture_live', message: 'No se pueden publicar picks de partidos en vivo.' };
  }
  if (!PUBLISHABLE_STATUSES.has(status)) {
    return { ok: false, code: 'fixture_not_publishable', message: 'El partido no está disponible para publicación.' };
  }
  if (!kickoffAt || Number.isNaN(kickoffAt.getTime()) || kickoffAt.getTime() <= now.getTime()) {
    return { ok: false, code: 'fixture_started', message: 'Solo se admiten partidos futuros que aún no han comenzado.' };
  }

  return {
    ok: true,
    fixtureId: Number(fixture.fixture.id),
    status,
    kickoffAt,
    leagueId: fixture.league?.id || null,
    homeTeam: fixture.teams?.home?.name || 'Local',
    awayTeam: fixture.teams?.away?.name || 'Visitante',
  };
}

async function assertPublishableFixture(fixtureId, now = new Date()) {
  const id = Number(fixtureId);
  if (!Number.isFinite(id) || id <= 0) {
    const err = new Error('fixtureId inválido.');
    err.status = 400;
    err.code = 'fixture_invalid';
    throw err;
  }

  const fixture = await loadFixture(id);
  const classified = classifyFixture(fixture, now);
  if (!classified.ok) {
    const err = new Error(classified.message);
    err.status = classified.code === 'fixture_not_found' ? 404 : 400;
    err.code = classified.code;
    throw err;
  }
  return classified;
}

module.exports = {
  FINISHED_STATUSES,
  LIVE_STATUSES,
  PUBLISHABLE_STATUSES,
  setFixtureProvider,
  resetFixtureProvider,
  classifyFixture,
  assertPublishableFixture,
};
