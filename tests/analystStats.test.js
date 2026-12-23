import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBetStatsFromList,
  computeCurrentWinStreak,
  isSportsAnalyst,
  buildLegacyManualHistoryPayload,
  LEGACY_MANUAL_HISTORY_NOTICE,
} from '../utils/analystStats.js';

test('isSportsAnalyst detects analista role', () => {
  assert.equal(isSportsAnalyst({ role: 'analista' }), true);
  assert.equal(isSportsAnalyst({ role: 'usuario' }), false);
});

test('computeBetStatsFromList calculates ROI and win rate', () => {
  const stats = computeBetStatsFromList([
    { stake: 10, cuota: 2, resultado: 'ganada', created_at: new Date('2026-01-02') },
    { stake: 10, cuota: 1.5, resultado: 'perdida', created_at: new Date('2026-01-01') },
  ]);

  assert.equal(stats.totalGanadas, 1);
  assert.equal(stats.totalPerdidas, 1);
  assert.equal(stats.winRate, 50);
  assert.equal(stats.roi, 0);
});

test('computeCurrentWinStreak counts consecutive wins from latest', () => {
  const streak = computeCurrentWinStreak([
    { resultado: 'ganada', created_at: new Date('2026-01-03') },
    { resultado: 'ganada', created_at: new Date('2026-01-02') },
    { resultado: 'perdida', created_at: new Date('2026-01-01') },
  ]);
  assert.equal(streak, 2);
});

test('legacy manual history payload omits official-looking performance metrics', () => {
  const payload = buildLegacyManualHistoryPayload([
    { _id: '1', stake: 10, cuota: 2, resultado: 'ganada', created_at: new Date('2026-01-02'), partido: 'A vs B', mercado: '1X2', seleccion: 'A' },
    { _id: '2', stake: 10, cuota: 1.5, resultado: 'perdida', created_at: new Date('2026-01-01'), partido: 'C vs D', mercado: '1X2', seleccion: 'C' },
  ]);

  assert.equal(payload.source, 'legacy_manual_unverified');
  assert.equal(payload.verifiedAutomatically, false);
  assert.equal(payload.notice, LEGACY_MANUAL_HISTORY_NOTICE);
  assert.equal(payload.summary.totalGanadas, 1);
  assert.equal(payload.summary.totalPerdidas, 1);
  assert.equal(payload.roi, undefined);
  assert.equal(payload.winRate, undefined);
  assert.equal(payload.currentStreak, undefined);
  assert.equal(payload.performanceTimeline, undefined);
});
