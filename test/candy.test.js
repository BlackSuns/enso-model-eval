import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasStandalone21 } from '../src/main/tests/candy.js';

test('独立的 21 判定', () => {
  assert.equal(hasStandalone21('21'), true);
  assert.equal(hasStandalone21('答案是21。'), true);
  assert.equal(hasStandalone21('x21y'), true);
  assert.equal(hasStandalone21('121'), false);
  assert.equal(hasStandalone21('210'), false);
  assert.equal(hasStandalone21('2 1'), false);
  assert.equal(hasStandalone21(''), false);
  assert.equal(hasStandalone21('最少取出 21 个糖果'), true);
});
