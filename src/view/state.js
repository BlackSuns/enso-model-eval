// 视图状态：数据加载、偏好持久化、筛选与选择。
import { TESTS, DEFAULT_EFFORT } from '../shared/constants.js';
import { compareModels } from './components.js';

export const enso = window.enso;

const listeners = new Set();
export function onUpdate(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notify() {
  for (const fn of listeners) fn();
}

export function pref(key, fallback) {
  try {
    const raw = enso.storage.get('pref.' + key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}
export function savePref(key, value) {
  try { enso.storage.set('pref.' + key, JSON.stringify(value)); } catch { /* 忽略 */ }
}

export const state = {
  data: null,
  settingsError: '',
  storageError: '',
  tab: pref('tab', 'candy'),
  masked: pref('masked', false),
  provider: pref('filter.provider', 'all'),
  search: '',
  selections: Object.fromEntries(TESTS.map((t) => [t, new Set()])),
  expanded: Object.fromEntries(TESTS.map((t) => [t, new Set()])),
  pelicanCache: new Map(),
  fpCache: new Map(),
  toolbar: {
    candy: { effort: pref('candy-effort', DEFAULT_EFFORT), runs: pref('candy-runs', 1) },
    fingerprint: { concurrency: pref('fingerprint-concurrency', 3) },
    pelican: { effort: pref('pelican-effort', DEFAULT_EFFORT), variant: pref('pelican-variant', 'original') },
  },
};
if (!TESTS.includes(state.tab)) state.tab = 'candy';

export const models = () => state.data?.models || [];

export function providerChoices() {
  const byId = new Map();
  for (const m of models()) {
    if (!byId.has(m.providerId)) byId.set(m.providerId, m.providerName);
  }
  return [...byId.entries()].sort((a, b) => a[1].localeCompare(b[1]));
}

export function visibleModels() {
  const q = state.search.trim().toLowerCase();
  return models()
    .filter((m) => state.provider === 'all' || m.providerId === state.provider)
    .filter((m) => !q || m.modelId.toLowerCase().includes(q) || m.providerName.toLowerCase().includes(q))
    .sort((a, b) => a.providerName.localeCompare(b.providerName) || compareModels(a.modelId, b.modelId));
}

export function modelBlocker(m) {
  if (!m.supported) return '接口类型不受支持：' + m.api;
  if (m.running) return '测试进行中，结束后才能开始新测试';
  return '';
}
export const availableModel = (m) => !modelBlocker(m);

export function batchModels(test) {
  const visible = visibleModels();
  const selected = visible.filter((m) => state.selections[test].has(m.key));
  return (selected.length ? selected : visible).filter(availableModel);
}

function prune() {
  const keys = new Set(models().map((m) => m.key));
  const usable = new Set(models().filter((m) => m.supported).map((m) => m.key));
  for (const test of TESTS) {
    for (const key of state.expanded[test]) if (!keys.has(key)) state.expanded[test].delete(key);
    for (const key of state.selections[test]) if (!usable.has(key)) state.selections[test].delete(key);
  }
  // 缓存键形如 `<providerId>::<modelId>:<recordId>`，模型键本身含 ::。
  for (const cache of [state.pelicanCache, state.fpCache]) {
    for (const cacheKey of [...cache.keys()]) {
      const modelKey = cacheKey.slice(0, cacheKey.lastIndexOf(':'));
      if (!keys.has(modelKey)) cache.delete(cacheKey);
    }
  }
}

export async function reload() {
  try {
    const data = await enso.call('state.get');
    state.data = data;
    state.settingsError = data.settingsError || '';
    state.storageError = data.storageError || '';
    prune();
  } catch (err) {
    state.settingsError = err?.message || String(err);
  }
  notify();
}

export function applyProgress(items) {
  if (!state.data) return;
  let changed = false;
  for (const item of items || []) {
    const model = models().find((m) => m.key === item.key);
    if (!model) continue;
    model.running = { test: item.test, done: item.done, total: item.total, cancelling: item.cancelling || undefined };
    changed = true;
  }
  if (changed) notify();
}

export { notify };
