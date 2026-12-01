import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RunManager } from '../src/main/runs.js';

const model = (key, supported = true) => ({ key, modelId: key.split('::')[1], supported });

test('start 汇总 busy/skipped 并每模型单任务', async () => {
  const manager = new RunManager({});
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const skipped = [];
  const summary = manager.start({
    test: 'candy',
    items: [model('p::a'), model('p::b'), model('p::c', false)],
    keys: ['p::a', 'p::b', 'p::c'], all: false, total: 1,
    skip: (key) => skipped.push(key),
    run: () => gate,
  });
  assert.deepEqual(summary, { started: 2, busy: 0, skipped: 1 });
  assert.deepEqual(skipped, ['p::c']);
  const again = manager.start({
    test: 'candy', items: [model('p::a')], keys: ['p::a'], all: false, total: 1, run: () => gate,
  });
  assert.equal(again.busy, 1);
  assert.equal(manager.cancel(['p::a']), 1);
  release();
  await manager.quiesce();
  assert.equal(manager.running.size, 0);
});

test('没有可测试模型时报业务错误', () => {
  const manager = new RunManager({});
  assert.throws(() => manager.start({
    test: 'candy', items: [model('p::a')], keys: ['p::zz'], all: false, total: 1, run: async () => {},
  }), /没有可测试的模型/);
});
