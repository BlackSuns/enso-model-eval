// 画鹈鹕：提取代码块并包成可预览页面；移植自参考插件 pelican.go。
import { askModel } from '../llm.js';
import { newRecord } from '../store.js';
import { ANSWER_TIMEOUT_MS, PELICAN_MAX_CODE, findPelicanVariant, truncate } from '../../shared/constants.js';

const CODE_BLOCK = /```[ \t]*([\w-]*)[^\n]*\n([\s\S]*?)\n[ \t]*```/g;

export function extractCode(answer, language) {
  const blocks = [...String(answer).matchAll(CODE_BLOCK)];
  for (const block of blocks) {
    if (block[1].toLowerCase() === language.toLowerCase()) return block[2].trim();
  }
  for (const block of blocks) {
    const code = block[2].trim();
    if (code.startsWith('<')) return code;
  }
  const text = String(answer).trim();
  if (blocks.length === 0 && text.startsWith('<')) return text;
  return '';
}

export function variantPage(variant, answer) {
  const code = extractCode(answer, variant.language);
  const label = variant.language.toUpperCase();
  if (!code) throw new Error(`回答中没有 ${label} 代码`);
  if (code.length > PELICAN_MAX_CODE) throw new Error(`${label} 超过 ${PELICAN_MAX_CODE >> 10} KB，未保存`);
  if (variant.language === 'svg') {
    return '<!doctype html><style>html, body { height: 100%; margin: 0; } body > svg { display: block; width: 100%; height: 100%; }</style>' + code;
  }
  return code;
}

export async function evaluatePelican({ model, effort, variantId, signal }) {
  const variant = findPelicanVariant(variantId);
  const started = Date.now();
  const record = newRecord(model.modelId, { effort, variant: variantId, status: 'failed' });
  if (!variant) {
    record.error = '请选择版本';
    return record;
  }
  let page = '';
  try {
    const out = await askModel({
      provider: model, modelId: model.modelId, prompt: variant.prompt, effort, limitMs: ANSWER_TIMEOUT_MS, signal,
      accept: (answer) => { page = variantPage(variant, answer); },
    });
    record.duration_ms = Date.now() - started;
    record.attempts = out.attempts;
    Object.assign(record, out.usage);
    record.status = 'completed';
    record.html = page;
  } catch (err) {
    record.duration_ms = Date.now() - started;
    record.attempts = err.attempts || undefined;
    if (err.usage) Object.assign(record, err.usage);
    record.status = 'failed';
    record.error = truncate(err.message, 500);
  }
  return record;
}
