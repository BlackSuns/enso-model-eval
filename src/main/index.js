// 插件入口：读取 EnsoCode 模型目录，注册渲染层方法，管理测试运行与历史。
import { loadCatalog, settingsPathFromDataDir, publicModel } from './catalog.js';
import { Store, newRecord } from './store.js';
import { RunManager, Semaphore } from './runs.js';
import { evaluateCandy } from './tests/candy.js';
import { evaluatePelican } from './tests/pelican.js';
import { runFingerprint } from './tests/fingerprint.js';
import {
  TESTS, CANDY_MAX_RUNS, FINGERPRINT_CONCURRENCY, FINGERPRINT_CHALLENGE_COUNT,
  findPelicanVariant, UNSUPPORTED_MODEL_MESSAGE,
} from '../shared/constants.js';

function businessError(message) {
  return Object.assign(new Error(message), { expected: true });
}

function fingerprintSummary(record) {
  const out = { ...record, samples: undefined };
  if (record.attribution) {
    out.attribution = { ...record.attribution, results: undefined, diagnostics: undefined };
  }
  return out;
}

function pelicanSummary(record) {
  const out = { ...record };
  delete out.html;
  return out;
}

let active = null;

export async function activate(enso) {
  const store = new Store(enso.dataDir);
  const settingsPath = settingsPathFromDataDir(enso.dataDir);
  const fingerprintSlots = new Semaphore(FINGERPRINT_CONCURRENCY);
  const catalogCache = { mtimeMs: -1, models: [], error: '' };

  function catalog() {
    try {
      const loaded = loadCatalog(settingsPath);
      if (loaded.mtimeMs !== catalogCache.mtimeMs) {
        catalogCache.mtimeMs = loaded.mtimeMs;
        catalogCache.models = loaded.models;
      }
      catalogCache.error = '';
    } catch (err) {
      catalogCache.error = '无法读取 EnsoCode 模型配置：' + err.message;
    }
    return catalogCache;
  }

  let emitTimer = null;
  const pendingProgress = new Map();
  let recordsDirty = false;
  function flushEmit() {
    emitTimer = null;
    const items = [...pendingProgress.values()];
    pendingProgress.clear();
    if (items.length) enso.ui.view.emit('progress', { items }).catch(() => {});
    if (recordsDirty) {
      recordsDirty = false;
      enso.ui.view.emit('records', {}).catch(() => {});
    }
  }
  function scheduleEmit() {
    if (!emitTimer) emitTimer = setTimeout(flushEmit, 300);
  }

  const manager = new RunManager({
    onChange: () => { recordsDirty = true; scheduleEmit(); },
    onProgress: (p) => { pendingProgress.set(p.key, p); scheduleEmit(); },
  });

  function buildState() {
    const { models, error } = catalog();
    return {
      models: models.map((m) => ({
        ...publicModel(m),
        running: manager.progressOf(m.key),
        candies: store.history('candy')[m.key] || [],
        fingerprints: (store.history('fingerprint')[m.key] || []).map(fingerprintSummary),
        pelicans: (store.history('pelican')[m.key] || []).map(pelicanSummary),
      })),
      storageError: store.storageError,
      settingsError: error,
    };
  }

  enso.renderer.handle('state.get', async () => buildState());

  enso.renderer.handle('test.run', async (args) => {
    const { models, error } = catalog();
    if (error) throw businessError(error);
    const test = String(args?.test || '');
    if (!TESTS.includes(test)) throw businessError('未知测试类型');
    const keys = Array.isArray(args?.keys) ? args.keys.map(String) : [];
    const all = Boolean(args?.all);
    const effort = String(args?.effort || '').trim();
    const skip = (key) => {
      const model = models.find((m) => m.key === key);
      const extra = test === 'candy' ? { effort } : test === 'pelican' ? { effort, variant: String(args?.variant || '') } : {};
      store.add(test, key, newRecord(model?.modelId || key, { status: 'skipped', error: UNSUPPORTED_MODEL_MESSAGE, ...extra }));
      store.save();
    };
    const onChange = () => { recordsDirty = true; scheduleEmit(); };

    if (test === 'candy') {
      const runs = Math.min(Math.max(Number(args?.runs) || 1, 1), CANDY_MAX_RUNS);
      return manager.start({
        test, items: models, keys, all, total: runs, skip,
        run: async (signal, _progress, model) => {
          for (let i = 0; i < runs; i++) {
            if (signal.aborted) return;
            const record = await evaluateCandy({ model, effort, signal });
            if (signal.aborted) return;
            store.add('candy', model.key, record);
            store.save();
            manager.bump(model.key);
            onChange();
          }
        },
      });
    }
    if (test === 'pelican') {
      const variant = findPelicanVariant(String(args?.variant || ''));
      if (!variant) throw businessError('请选择版本');
      return manager.start({
        test, items: models, keys, all, total: 1, skip,
        run: async (signal, _progress, model) => {
          const record = await evaluatePelican({ model, effort, variantId: variant.id, signal });
          if (signal.aborted) return;
          store.add('pelican', model.key, record);
          store.save();
          manager.bump(model.key);
          onChange();
        },
      });
    }
    let concurrency = Number(args?.concurrency) || FINGERPRINT_CHALLENGE_COUNT;
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > FINGERPRINT_CHALLENGE_COUNT) {
      throw businessError(`每模型并发须为 1–${FINGERPRINT_CHALLENGE_COUNT}`);
    }
    return manager.start({
      test, items: models, keys, all, total: FINGERPRINT_CHALLENGE_COUNT, skip,
      run: (signal, _progress, model) => runFingerprint({
        model, concurrency, signal, slots: fingerprintSlots, manager, store, onChange,
      }),
    });
  });

  enso.renderer.handle('test.cancel', async (args) => {
    const keys = Array.isArray(args?.keys) ? args.keys.map(String) : [];
    return { cancelled: manager.cancel(keys) };
  });

  enso.renderer.handle('records.clear', async (args) => {
    const test = String(args?.test || 'all');
    if (test !== 'all' && !TESTS.includes(test)) throw businessError('未知测试类型');
    const previous = JSON.stringify(store.records);
    store.clear(test);
    const err = store.save();
    if (err) {
      store.records = JSON.parse(previous);
      throw businessError('清空测试记录失败：' + err.message);
    }
    recordsDirty = true;
    scheduleEmit();
    return { cleared: true };
  });

  enso.renderer.handle('record.get', async (args) => {
    const test = String(args?.test || '');
    if (!TESTS.includes(test)) throw businessError('未知测试类型');
    const record = store.find(test, String(args?.key || ''), String(args?.id || ''));
    if (!record) throw businessError('记录不存在，可能已被清空');
    return record;
  });

  enso.renderer.handle('record.delete', async (args) => {
    const test = String(args?.test || '');
    if (!TESTS.includes(test)) throw businessError('未知测试类型');
    const key = String(args?.key || '');
    const id = String(args?.id || '');
    const previous = JSON.stringify(store.records);
    const deleted = store.remove(test, key, id);
    if (!deleted) return { deleted: false };
    const err = store.save();
    if (err) {
      store.records = JSON.parse(previous);
      throw businessError('删除记录失败：' + err.message);
    }
    recordsDirty = true;
    scheduleEmit();
    return { deleted: true };
  });

  active = { manager, store };
}

export async function deactivate() {
  if (active) {
    await active.manager.quiesce();
    active.store.save();
    active = null;
  }
}
