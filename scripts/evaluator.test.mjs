import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePrediction, normalizeMarket } from './evaluator.mjs';

test('1X2 markets evaluate correctly', () => {
  assert.equal(evaluatePrediction('1', 2, 1), 'hit');
  assert.equal(evaluatePrediction('1', 1, 1), 'miss');
  assert.equal(evaluatePrediction('X', 0, 0), 'hit');
  assert.equal(evaluatePrediction('X', 2, 1), 'miss');
  assert.equal(evaluatePrediction('2', 0, 3), 'hit');
  assert.equal(evaluatePrediction('2', 1, 0), 'miss');
});

test('Double chance markets evaluate correctly', () => {
  assert.equal(evaluatePrediction('1X', 1, 1), 'hit');
  assert.equal(evaluatePrediction('1X', 2, 0), 'hit');
  assert.equal(evaluatePrediction('1X', 0, 1), 'miss');
  assert.equal(evaluatePrediction('X2', 1, 1), 'hit');
  assert.equal(evaluatePrediction('X2', 1, 2), 'hit');
  assert.equal(evaluatePrediction('X2', 2, 0), 'miss');
  assert.equal(evaluatePrediction('12', 1, 0), 'hit');
  assert.equal(evaluatePrediction('12', 1, 1), 'miss');
});

test('BTTS and Totals 2.5 evaluate correctly', () => {
  assert.equal(evaluatePrediction('BTTS_YES', 2, 1), 'hit');
  assert.equal(evaluatePrediction('BTTS_YES', 2, 0), 'miss');
  assert.equal(evaluatePrediction('BTTS_NO', 1, 0), 'hit');
  assert.equal(evaluatePrediction('BTTS_NO', 1, 1), 'miss');
  assert.equal(evaluatePrediction('OVER_2_5', 2, 1), 'hit');
  assert.equal(evaluatePrediction('OVER_2_5', 1, 1), 'miss');
  assert.equal(evaluatePrediction('UNDER_2_5', 1, 1), 'hit');
  assert.equal(evaluatePrediction('UNDER_2_5', 3, 0), 'miss');
});

test('Non-finished statuses return void or pending', () => {
  assert.equal(evaluatePrediction('1', 0, 0, 'postponed'), 'void');
  assert.equal(evaluatePrediction('1', 0, 0, 'cancelled'), 'void');
  assert.equal(evaluatePrediction('1', 1, 0, 'scheduled'), 'pending');
});

test('normalizeMarket falls back safely', () => {
  assert.equal(normalizeMarket('over_2_5'), 'OVER_2_5');
  assert.equal(normalizeMarket('unknown'), '1X');
});
