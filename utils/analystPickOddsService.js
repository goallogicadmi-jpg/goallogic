const axios = require('axios');

let oddsProvider = null;

function setOddsProvider(provider) {
  oddsProvider = provider;
}

function resetOddsProvider() {
  oddsProvider = null;
}

function getConfiguredBookmaker() {
  const raw = String(process.env.ANALYST_PICK_REFERENCE_BOOKMAKER || '').trim();
  if (!raw) return null;
  const asNumber = Number(raw);
  if (Number.isFinite(asNumber) && asNumber > 0) {
    return { id: asNumber, name: null };
  }
  return { id: null, name: raw };
}

function marketBetName(market) {
  if (market === '1X2') return 'Match Winner';
  if (market === 'OU_GOALS') return 'Goals Over/Under';
  if (market === 'BTTS') return 'Both Teams Score';
  return null;
}

function selectionOddValue(market, selection, marketLine, values) {
  if (!Array.isArray(values)) return null;
  if (market === '1X2') {
    const map = { home: 'Home', draw: 'Draw', away: 'Away' };
    const found = values.find((row) => String(row.value) === map[selection]);
    return found ? Number(found.odd) : null;
  }
  if (market === 'OU_GOALS') {
    const label = `${selection === 'over' ? 'Over' : 'Under'} ${marketLine}`;
    const found = values.find((row) => String(row.value) === label);
    return found ? Number(found.odd) : null;
  }
  if (market === 'BTTS') {
    const label = selection === 'yes' ? 'Yes' : 'No';
    const found = values.find((row) => String(row.value) === label);
    return found ? Number(found.odd) : null;
  }
  return null;
}

async function fetchOddsFromApi(fixtureId) {
  const apiKey = String(process.env.API_KEY || '').trim();
  if (!apiKey) return [];
  const response = await axios.get('https://v3.football.api-sports.io/odds', {
    headers: { 'x-apisports-key': apiKey },
    params: { fixture: fixtureId },
    timeout: 10000,
  });
  return response.data?.response || [];
}

function findConfiguredBookmaker(oddsRows, configured) {
  if (!configured) return null;
  for (const row of oddsRows || []) {
    for (const bookmaker of row.bookmakers || []) {
      if (configured.id && Number(bookmaker.id) === configured.id) return bookmaker;
      if (configured.name && String(bookmaker.name).toLowerCase() === configured.name.toLowerCase()) {
        return bookmaker;
      }
    }
  }
  return null;
}

function assertObservedOddsSnapshot(snapshot) {
  const value = Number(snapshot?.value);
  const bookmakerName = String(snapshot?.bookmakerName || '').trim();
  const source = String(snapshot?.source || '').trim();
  const capturedAt = snapshot?.capturedAt ? new Date(snapshot.capturedAt) : null;
  const oddsType = String(snapshot?.oddsType || '').trim();

  if (oddsType !== 'observed') {
    const err = new Error('Solo se admiten cuotas observadas. Las cuotas declaradas no se consideran verificadas.');
    err.status = 409;
    err.code = 'declared_odds_forbidden';
    throw err;
  }
  if (!bookmakerName || !source || !capturedAt || Number.isNaN(capturedAt.getTime())) {
    const err = new Error('La cuota observada debe registrar casa, mercado, selección, valor y fecha de captura.');
    err.status = 409;
    err.code = 'odds_snapshot_incomplete';
    throw err;
  }
  if (!Number.isFinite(value) || value <= 1) {
    const err = new Error('La casa de referencia no ofrece una cuota observada para esa selección.');
    err.status = 409;
    err.code = 'odds_unavailable';
    throw err;
  }

  return {
    value,
    source,
    bookmakerId: snapshot.bookmakerId == null ? null : Number(snapshot.bookmakerId),
    bookmakerName,
    oddsType: 'observed',
    capturedAt,
  };
}

async function captureObservedOddsSnapshot({ fixtureId, market, selection, marketLine }) {
  if (typeof oddsProvider === 'function') {
    const provided = await oddsProvider({ fixtureId, market, selection, marketLine });
    if (!provided) {
      const err = new Error('No hay una cuota observada fiable. La publicación queda bloqueada.');
      err.status = 409;
      err.code = 'odds_unavailable';
      throw err;
    }
    return assertObservedOddsSnapshot(provided);
  }

  const configured = getConfiguredBookmaker();
  if (!configured) {
    const err = new Error(
      'La publicación está bloqueada: no hay casa de referencia aprobada y no se admite cuota declarada todavía.'
    );
    err.status = 409;
    err.code = 'odds_reference_pending';
    throw err;
  }

  const oddsRows = await fetchOddsFromApi(fixtureId);
  const bookmaker = findConfiguredBookmaker(oddsRows, configured);
  if (!bookmaker) {
    const err = new Error('No hay una cuota observada fiable de la casa de referencia. La publicación queda bloqueada.');
    err.status = 409;
    err.code = 'odds_unavailable';
    throw err;
  }

  const betName = marketBetName(market);
  const bet = (bookmaker.bets || []).find((row) => row.name === betName);
  const value = selectionOddValue(market, selection, marketLine, bet?.values);
  if (!Number.isFinite(value) || value <= 1) {
    const err = new Error('La casa de referencia no ofrece una cuota observada para esa selección.');
    err.status = 409;
    err.code = 'odds_unavailable';
    throw err;
  }

  return assertObservedOddsSnapshot({
    value,
    source: 'api-sports',
    bookmakerId: bookmaker.id || null,
    bookmakerName: bookmaker.name,
    oddsType: 'observed',
    capturedAt: new Date(),
  });
}

module.exports = {
  setOddsProvider,
  resetOddsProvider,
  getConfiguredBookmaker,
  findConfiguredBookmaker,
  assertObservedOddsSnapshot,
  captureObservedOddsSnapshot,
};
