const crypto = require('crypto');

function buildOriginalPickHash(pick) {
  const canonical = {
    analystId: String(pick.analystId),
    fixtureId: Number(pick.fixtureId),
    market: pick.market,
    marketLine: pick.marketLine == null ? null : Number(pick.marketLine),
    selection: pick.selection,
    oddsValue: Number(pick.oddsSnapshot?.value),
    oddsType: pick.oddsSnapshot?.oddsType,
    bookmakerName: pick.oddsSnapshot?.bookmakerName,
    capturedAt: new Date(pick.oddsSnapshot?.capturedAt).toISOString(),
    kickoffAt: new Date(pick.kickoffAt).toISOString(),
    publishedAt: new Date(pick.publishedAt).toISOString(),
    stakeUnits: 1,
  };
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

module.exports = { buildOriginalPickHash };
