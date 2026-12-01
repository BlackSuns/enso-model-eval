// 用户操作：开始/取消测试、清空记录。
import { enso, state, reload, batchModels } from './state.js';
import { flash, confirmOverlay } from './components.js';
import { TEST_LABELS } from '../shared/constants.js';

export async function runTest(test, keys) {
  const options = state.toolbar[test];
  const body = { test, keys };
  if (test === 'candy') {
    body.effort = options.effort;
    body.runs = Number(options.runs) || 1;
  }
  if (test === 'pelican') {
    body.effort = options.effort;
    body.variant = options.variant;
  }
  if (test === 'fingerprint') body.concurrency = Number(options.concurrency) || 3;
  try {
    const r = await enso.call('test.run', body);
    const messages = [`已为 ${r.started || 0} 个模型开始${TEST_LABELS[test]}`];
    if (r.skipped) messages.push(`${r.skipped} 个模型接口不受支持，已跳过`);
    if (r.busy) messages.push(`${r.busy} 个模型正在测试，已跳过`);
    flash(messages.join('；'), r.skipped ? 'warning' : 'info');
    reload();
  } catch (err) {
    flash('开始测试失败：' + err.message, 'error');
  }
}

export async function runBatch(test) {
  const keys = batchModels(test).map((m) => m.key);
  if (!keys.length) return flash('没有可测试的模型', 'warning');
  await runTest(test, keys);
}

export async function cancelTest(keys) {
  try {
    await enso.call('test.cancel', { keys });
  } catch (err) {
    flash('取消失败：' + err.message, 'error');
  }
}

export async function clearRecords(test) {
  const ok = await confirmOverlay({
    title: test === 'all' ? '清空全部测试记录？' : `清空${TEST_LABELS[test]}记录？`,
    message: '此操作对所有模型生效，删除后无法恢复。正在进行的测试不受影响，完成后仍会保存结果。',
    confirmLabel: '清空记录',
    danger: true,
  });
  if (!ok) return;
  try {
    await enso.call('records.clear', { test });
    flash('已清空记录', 'success');
    reload();
  } catch (err) {
    flash('清空测试记录失败：' + err.message, 'error');
  }
}

export async function deleteRecord(test, key, id) {
  const ok = await confirmOverlay({
    title: '删除这条记录？',
    message: '删除后无法恢复。正在进行的测试不受影响。',
    confirmLabel: '删除',
    danger: true,
  });
  if (!ok) return;
  try {
    const r = await enso.call('record.delete', { test, key, id });
    state.pelicanCache.delete(key + ':' + id);
    state.fpCache.delete(key + ':' + id);
    if (r?.deleted === false) flash('记录不存在，可能已被删除', 'warning');
    else flash('已删除记录', 'success');
    reload();
  } catch (err) {
    flash('删除记录失败：' + err.message, 'error');
  }
}
