import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RANKING_CATEGORIES,
  DEFAULT_RANKING_CATEGORY,
  sortRankingRows,
} from '../utils/analystRankingService.js';

test('professional ranking no longer includes Bet performance categories', () => {
  assert.equal(RANKING_CATEGORIES.roi, undefined);
  assert.equal(RANKING_CATEGORIES.winRate, undefined);
  assert.equal(RANKING_CATEGORIES.streak, undefined);
  assert.equal(DEFAULT_RANKING_CATEGORY, 'subscribers');
  assert.ok(RANKING_CATEGORIES.subscribers);
  assert.ok(RANKING_CATEGORIES.revenue);
  assert.ok(RANKING_CATEGORIES.monthly);
});

test('subscriber ranking sorts by subscriber count', () => {
  const ranked = sortRankingRows(
    [
      { id: 'a', nombre: 'A', subscribers: 1, revenueCents: 900, monthlyRevenueCents: 100 },
      { id: 'b', nombre: 'B', subscribers: 4, revenueCents: 100, monthlyRevenueCents: 50 },
    ],
    'subscribers'
  );

  assert.equal(ranked[0].id, 'b');
  assert.equal(ranked[0].position, 1);
  assert.equal(ranked[1].id, 'a');
});
