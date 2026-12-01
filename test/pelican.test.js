import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractCode, variantPage } from '../src/main/tests/pelican.js';
import { findPelicanVariant } from '../src/shared/constants.js';

test('extractCode 优先匹配语言标记', () => {
  const answer = '前言\n```html\n<p>wrong</p>\n```\n```svg\n<svg>right</svg>\n```\n';
  assert.equal(extractCode(answer, 'svg'), '<svg>right</svg>');
  assert.equal(extractCode(answer, 'html'), '<p>wrong</p>');
});

test('extractCode 回退到首个 markup 代码块或裸 markup', () => {
  assert.equal(extractCode('```js\n1\n```\n```\n<svg>x</svg>\n```', 'svg'), '<svg>x</svg>');
  assert.equal(extractCode('<svg>bare</svg>', 'svg'), '<svg>bare</svg>');
  assert.equal(extractCode('没有代码', 'svg'), '');
});

test('variantPage 包装 SVG 与拒绝空回答', () => {
  const svg = findPelicanVariant('all-in-one');
  const page = variantPage(svg, '```svg\n<svg viewBox="0 0 1 1"></svg>\n```');
  assert.match(page, /^<!doctype html>/);
  assert.match(page, /<svg viewBox/);
  assert.throws(() => variantPage(svg, '没有代码'), /没有 SVG 代码/);
  const html = findPelicanVariant('original');
  assert.equal(variantPage(html, '```html\n<!doctype html><p>x</p>\n```'), '<!doctype html><p>x</p>');
});
