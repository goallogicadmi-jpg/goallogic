function canViewPrivatePickContent({ viewer, analystId, subscribed, isAdmin }) {
  if (!viewer) return false;
  if (isAdmin) return true;
  if (String(viewer.id) === String(analystId)) return true;
  return Boolean(subscribed);
}

function serializePick(pick, access) {
  const base = {
    id: String(pick._id),
    analystId: String(pick.analystId),
    fixtureId: pick.fixtureId,
    leagueId: pick.leagueId,
    homeTeam: pick.homeTeam,
    awayTeam: pick.awayTeam,
    market: pick.market,
    marketLine: pick.marketLine,
    status: pick.status,
    publishedAt: pick.publishedAt,
    kickoffAt: pick.kickoffAt,
    stakeUnits: 1,
    locked: !access,
  };

  if (!access) {
    return base;
  }

  return {
    ...base,
    selection: pick.selection,
    oddsSnapshot: pick.oddsSnapshot,
    explanation: pick.explanation || '',
    originalHash: pick.originalHash,
    voidedAt: pick.voidedAt,
  };
}

function assertNoPrivateLeak(payload) {
  const rows = Array.isArray(payload) ? payload : [payload];
  for (const row of rows) {
    if (!row || row.locked !== true) continue;
    if (
      Object.prototype.hasOwnProperty.call(row, 'selection') ||
      Object.prototype.hasOwnProperty.call(row, 'oddsSnapshot') ||
      Object.prototype.hasOwnProperty.call(row, 'explanation')
    ) {
      const err = new Error('Fuga de contenido privado en serializer público.');
      err.code = 'pick_privacy_leak';
      throw err;
    }
  }
}

module.exports = {
  canViewPrivatePickContent,
  serializePick,
  assertNoPrivateLeak,
};
