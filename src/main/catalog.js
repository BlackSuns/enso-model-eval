// 从 EnsoCode 的 settings.json 读取 provider/模型目录。
// 密钥只在 Main 进程内用于发请求；视图侧拿到的目录不含密钥与地址。
import { readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { SUPPORTED_APIS } from '../shared/constants.js';

// dataDir 形如 <appData>/extension-plugins/data/<pluginId>。
export function settingsPathFromDataDir(dataDir) {
  return join(resolve(dataDir, '../../..'), 'settings.json');
}

function findProviders(node, depth = 0, out = []) {
  if (depth > 6 || !node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const value of node) findProviders(value, depth + 1, out);
    return out;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === 'providers' && Array.isArray(value)) {
      for (const p of value) {
        if (p && typeof p === 'object' && typeof p.name === 'string' && typeof p.baseUrl === 'string' && Array.isArray(p.models)) {
          out.push(p);
        }
      }
    }
    findProviders(value, depth + 1, out);
  }
  return out;
}

export function parseCatalog(settings) {
  const models = [];
  const seen = new Set();
  for (const p of findProviders(settings)) {
    const providerId = String(p.id || p.name);
    const api = String(p.api || '');
    for (const m of p.models) {
      const modelId = String(m?.id || '').trim();
      if (!modelId || m.enabled === false || /image/i.test(modelId)) continue;
      const key = providerId + '::' + modelId;
      if (seen.has(key)) continue;
      seen.add(key);
      models.push({
        key,
        providerId,
        providerName: p.name,
        modelId,
        api,
        baseUrl: String(p.baseUrl || '').trim(),
        apiKey: String(p.apiKey || ''),
        supported: SUPPORTED_APIS.includes(api),
        reasoning: m.reasoning === 'on',
      });
    }
  }
  return models;
}

export function loadCatalog(path) {
  const stat = statSync(path);
  const settings = JSON.parse(readFileSync(path, 'utf8'));
  return { models: parseCatalog(settings), mtimeMs: stat.mtimeMs };
}

// 视图侧目录：不含密钥与地址。
export function publicModel(m) {
  return {
    key: m.key, providerId: m.providerId, providerName: m.providerName,
    modelId: m.modelId, api: m.api, supported: m.supported, reasoning: m.reasoning,
  };
}

export function selectedItems(items, keys, all) {
  const wanted = new Set(keys || []);
  return items.filter((item) => all || wanted.has(item.key));
}
