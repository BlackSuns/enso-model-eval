// 糖果题：答案含独立的 21 即正确；答错是结果不重试，只重试失败请求。
import { askModel } from '../llm.js';
import { newRecord } from '../store.js';
import { ANSWER_TIMEOUT_MS, CANDY_PROMPT, truncate } from '../../shared/constants.js';

export function hasStandalone21(text) {
  const isDigit = (i) => i >= 0 && i < text.length && text[i] >= '0' && text[i] <= '9';
  for (let i = 0; i + 1 < text.length; i++) {
    if (text[i] === '2' && text[i + 1] === '1' && !isDigit(i - 1) && !isDigit(i + 2)) return true;
  }
  return false;
}

export async function evaluateCandy({ model, effort, signal }) {
  const started = Date.now();
  const record = newRecord(model.modelId, { effort, status: 'failed' });
  try {
    const out = await askModel({ provider: model, modelId: model.modelId, prompt: CANDY_PROMPT, effort, limitMs: ANSWER_TIMEOUT_MS, signal });
    record.duration_ms = Date.now() - started;
    record.attempts = out.attempts;
    Object.assign(record, out.usage);
    record.status = hasStandalone21(out.answer) ? 'correct' : 'wrong';
    record.answer = truncate(out.answer, 4000);
  } catch (err) {
    record.duration_ms = Date.now() - started;
    record.attempts = err.attempts || undefined;
    if (err.usage) Object.assign(record, err.usage);
    record.status = 'failed';
    record.error = truncate(err.message, 500);
  }
  return record;
}
