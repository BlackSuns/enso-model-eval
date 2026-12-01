// 测试历史持久化，移植自参考插件 state.go：每凭证每测试最近 20 条，原子写入，读坏则暂停保存。
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HISTORY_LIMIT } from '../shared/constants.js';

export const STATE_SCHEMA_VERSION = 1;
const TEST_KEYS = { candy: 'candies', fingerprint: 'fingerprints', pelican: 'pelicans' };

export function newRecord(model, extra = {}) {
  return {
    id: String(process.hrtime.bigint()),
    time: new Date().toISOString(),
    model,
    status: '',
    duration_ms: 0,
    input_tokens: 0,
    output_tokens: 0,
    reasoning_tokens: 0,
    ...extra,
  };
}

function emptyState() {
  return { schema_version: STATE_SCHEMA_VERSION, candies: {}, fingerprints: {}, pelicans: {} };
}

function normalizeHistory(value) {
  const out = {};
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [id, records] of Object.entries(value)) {
      if (Array.isArray(records)) out[id] = records.filter((r) => r && typeof r === 'object').slice(-HISTORY_LIMIT);
    }
  }
  return out;
}

export class Store {
  constructor(dataDir) {
    this.path = join(dataDir, 'state.json');
    this.records = emptyState();
    this.loadError = null;
    this.storageError = '';
    mkdirSync(dataDir, { recursive: true });
    this.load();
  }

  load() {
    if (!existsSync(this.path)) return;
    let data;
    try {
      data = readFileSync(this.path, 'utf8');
      const parsed = JSON.parse(data);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('结构无效');
      this.records = {
        schema_version: STATE_SCHEMA_VERSION,
        candies: normalizeHistory(parsed.candies),
        fingerprints: normalizeHistory(parsed.fingerprints),
        pelicans: normalizeHistory(parsed.pelicans),
      };
    } catch (err) {
      this.loadError = new Error('测试记录读取失败，为保护原文件已暂停保存：' + err.message);
      this.storageError = this.loadError.message;
    }
  }

  history(test) {
    const key = TEST_KEYS[test];
    if (!key) throw new Error('未知测试类型');
    return this.records[key];
  }

  add(test, credentialID, record) {
    const h = this.history(test);
    const list = [...(h[credentialID] || []), record];
    h[credentialID] = list.slice(-HISTORY_LIMIT);
  }

  find(test, credentialID, id) {
    return (this.history(test)[credentialID] || []).find((r) => r.id === id) || null;
  }

  remove(test, credentialID, id) {
    const h = this.history(test);
    const list = h[credentialID] || [];
    const next = list.filter((r) => r.id !== id);
    if (next.length === list.length) return false;
    if (next.length) h[credentialID] = next;
    else delete h[credentialID];
    return true;
  }

  clear(test) {
    if (test === 'all') {
      this.records = emptyState();
      return;
    }
    this.records[TEST_KEYS[test]] = {};
  }

  save() {
    if (this.loadError) return this.loadError;
    const tmp = this.path + '.tmp';
    try {
      writeFileSync(tmp, JSON.stringify(this.records), { mode: 0o600 });
      renameSync(tmp, this.path);
      this.storageError = '';
      return null;
    } catch (err) {
      try { unlinkSync(tmp); } catch { /* 忽略 */ }
      this.storageError = '测试记录保存失败：' + err.message;
      return err;
    }
  }
}
