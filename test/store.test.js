import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store, newRecord } from '../src/main/store.js';

function tmpStore() {
  return new Store(mkdtempSync(join(tmpdir(), 'candy-eval-test-')));
}

test('每凭证保留最近 20 条', () => {
  const store = tmpStore();
  for (let i = 0; i < 25; i++) store.add('candy', 'a', newRecord('m', { status: 'correct', answer: String(i) }));
  const list = store.history('candy').a;
  assert.equal(list.length, 20);
  assert.equal(list[0].answer, '5');
  assert.equal(list[19].answer, '24');
});

test('原子保存与重新读取', () => {
  const dir = mkdtempSync(join(tmpdir(), 'candy-eval-test-'));
  const store = new Store(dir);
  store.add('pelican', 'a', newRecord('m', { status: 'completed' }));
  assert.equal(store.save(), null);
  const reloaded = new Store(dir);
  assert.equal(reloaded.history('pelican').a.length, 1);
  assert.equal(reloaded.storageError, '');
});

test('读坏的文件暂停保存以保护原文件', () => {
  const dir = mkdtempSync(join(tmpdir(), 'candy-eval-test-'));
  writeFileSync(join(dir, 'state.json'), '{bad json');
  const store = new Store(dir);
  assert.ok(store.loadError);
  store.add('candy', 'a', newRecord('m'));
  assert.ok(store.save());
  assert.equal(readFileSync(join(dir, 'state.json'), 'utf8'), '{bad json');
});

test('清空与查找', () => {
  const store = tmpStore();
  const record = newRecord('m', { status: 'correct' });
  store.add('candy', 'a', record);
  store.add('pelican', 'a', newRecord('m'));
  assert.equal(store.find('candy', 'a', record.id).id, record.id);
  store.clear('candy');
  assert.equal(store.history('candy').a, undefined);
  assert.equal(store.history('pelican').a.length, 1);
  store.clear('all');
  assert.equal(store.history('pelican').a, undefined);
});

test('单条删除与持久化', () => {
  const dir = mkdtempSync(join(tmpdir(), 'candy-eval-test-'));
  const store = new Store(dir);
  const a = newRecord('m', { status: 'correct' });
  const b = newRecord('m', { status: 'wrong' });
  store.add('candy', 'k', a);
  store.add('candy', 'k', b);
  assert.equal(store.remove('candy', 'k', 'nope'), false);
  assert.equal(store.remove('candy', 'k', a.id), true);
  assert.equal(store.history('candy').k.length, 1);
  assert.equal(store.save(), null);
  const reloaded = new Store(dir);
  assert.equal(reloaded.find('candy', 'k', a.id), null);
  assert.equal(reloaded.find('candy', 'k', b.id).id, b.id);
  assert.equal(reloaded.remove('candy', 'k', b.id), true);
  assert.equal(reloaded.history('candy').k, undefined);
});
