// 运行管理：每模型同时只跑一个测试，可取消；全局并发闸。
import { selectedItems } from './catalog.js';

export class RunManager {
  constructor({ onChange, onProgress } = {}) {
    this.running = new Map();
    this.onChange = onChange || (() => {});
    this.onProgress = onProgress || (() => {});
    this.stopped = false;
    this.tasks = new Set();
  }

  progressOf(key) {
    const p = this.running.get(key);
    if (!p) return null;
    return { test: p.test, done: p.done, total: p.total, cancelling: p.cancelling || undefined };
  }

  start({ test, items, keys, all, total, skip, run }) {
    if (this.stopped) throw Object.assign(new Error('插件正在停止，请稍后重试'), { code: 'STOPPING' });
    const selected = selectedItems(items, keys, all);
    if (!selected.length) throw Object.assign(new Error('没有可测试的模型'), { expected: true });
    const summary = { started: 0, busy: 0, skipped: 0 };
    for (const item of selected) {
      if (this.running.has(item.key)) {
        summary.busy++;
        continue;
      }
      if (!item.supported) {
        skip?.(item.key);
        summary.skipped++;
        continue;
      }
      summary.started++;
      const controller = new AbortController();
      const progress = { test, done: 0, total, cancelling: false };
      this.running.set(item.key, { ...progress, controller });
      const task = (async () => {
        try {
          await run(controller.signal, progress, item);
        } catch (err) {
          if (!controller.signal.aborted) console.error(`[model-eval] ${test} run failed for ${item.key}:`, err);
        } finally {
          this.running.delete(item.key);
          this.tasks.delete(task);
          this.onChange({ key: item.key, test });
        }
      })();
      this.tasks.add(task);
    }
    if (summary.skipped > 0) this.onChange({ test });
    return summary;
  }

  bump(key) {
    const p = this.running.get(key);
    if (!p) return;
    p.done++;
    this.onProgress({ key, test: p.test, done: p.done, total: p.total });
  }

  cancel(keys) {
    const wanted = new Set(keys || []);
    let count = 0;
    for (const [key, p] of this.running) {
      if (wanted.has(key)) {
        p.cancelling = true;
        p.controller.abort();
        count++;
        this.onProgress({ key, test: p.test, done: p.done, total: p.total, cancelling: true });
      }
    }
    return count;
  }

  async quiesce() {
    this.stopped = true;
    for (const [, p] of this.running) {
      p.cancelling = true;
      p.controller.abort();
    }
    await Promise.allSettled([...this.tasks]);
  }
}

export class Semaphore {
  constructor(limit) {
    this.limit = limit;
    this.active = 0;
    this.waiters = [];
  }

  async acquire(signal) {
    signal?.throwIfAborted();
    if (this.active < this.limit) {
      this.active++;
      return;
    }
    await new Promise((resolve, reject) => {
      const waiter = { resolve, reject };
      const onAbort = () => {
        const i = this.waiters.indexOf(waiter);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(signal.reason);
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.waiters.push(waiter);
    });
    signal?.throwIfAborted();
    this.active++;
  }

  release() {
    this.active--;
    const waiter = this.waiters.shift();
    if (waiter) waiter.resolve();
  }
}
