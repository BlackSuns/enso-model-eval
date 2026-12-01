// 直连 provider 的 OpenAI 兼容接口（completions / responses），与 EnsoCode 调用模型同路径。
import { MODEL_ATTEMPTS, RETRY_DELAY_MS, truncate } from '../shared/constants.js';

export class LlmError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'LlmError';
    this.status = status;
  }
}

export class RetryableError extends Error {
  constructor(cause) {
    super(cause?.message || String(cause));
    this.name = 'RetryableError';
    this.cause = cause;
    this.status = cause?.status || 0;
  }
}

export function anySignal(...signals) {
  const present = signals.filter(Boolean);
  if (!present.length) return undefined;
  if (present.length === 1) return present[0];
  const controller = new AbortController();
  for (const signal of present) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      return controller.signal;
    }
    signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(done, ms);
    function done() {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }
    function onAbort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    if (signal?.aborted) return onAbort();
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function emptyUsage() {
  return { input_tokens: 0, output_tokens: 0, reasoning_tokens: 0 };
}

export function addUsage(a, b) {
  a.input_tokens += b.input_tokens;
  a.output_tokens += b.output_tokens;
  a.reasoning_tokens += b.reasoning_tokens;
  return a;
}

function normalizeUsage(data, isResponses) {
  const u = data?.usage || {};
  if (isResponses) {
    return {
      input_tokens: Number(u.input_tokens) || 0,
      output_tokens: Number(u.output_tokens) || 0,
      reasoning_tokens: Number(u.output_tokens_details?.reasoning_tokens) || 0,
    };
  }
  return {
    input_tokens: Number(u.prompt_tokens) || 0,
    output_tokens: Number(u.completion_tokens) || 0,
    reasoning_tokens: Number(u.completion_tokens_details?.reasoning_tokens) || 0,
  };
}

function contentText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  }
  return '';
}

export function extractAnswer(data, isResponses) {
  if (isResponses) {
    let answer = '';
    for (const item of data?.output || []) {
      if (item?.type !== 'message') continue;
      for (const part of item.content || []) {
        if (part?.type === 'output_text' || part?.type === 'text') answer += part.text || '';
      }
    }
    return answer;
  }
  return contentText(data?.choices?.[0]?.message?.content);
}

export function buildRequest({ provider, modelId, system, prompt, effort }) {
  const base = String(provider.baseUrl || '').replace(/\/+$/, '');
  const isResponses = provider.api === 'openai-responses';
  const useEffort = effort && effort !== 'none';
  if (isResponses) {
    return {
      url: base + '/responses',
      body: {
        model: modelId,
        stream: false,
        store: false,
        input: [
          ...(system ? [{ role: 'system', content: system }] : []),
          { role: 'user', content: prompt },
        ],
        ...(useEffort ? { reasoning: { effort } } : {}),
      },
    };
  }
  return {
    url: base + '/chat/completions',
    body: {
      model: modelId,
      stream: false,
      messages: [
        ...(system ? [{ role: 'system', content: system }] : []),
        { role: 'user', content: prompt },
      ],
      ...(useEffort ? { reasoning_effort: effort } : {}),
    },
  };
}

export async function executeModel({ provider, modelId, system, prompt, effort, limitMs, signal }) {
  if (!provider.baseUrl) throw new LlmError('此模型缺少 baseUrl，无法请求');
  const { url, body } = buildRequest({ provider, modelId, system, prompt, effort });
  const isResponses = provider.api === 'openai-responses';
  const headers = { 'Content-Type': 'application/json' };
  if (provider.apiKey) headers.Authorization = 'Bearer ' + provider.apiKey;
  let resp;
  let text;
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: anySignal(signal, AbortSignal.timeout(limitMs)),
    });
    text = await resp.text();
  } catch (err) {
    if (signal?.aborted) throw err;
    if (err?.name === 'TimeoutError') throw new Error(`模型 ${Math.round(limitMs / 60000)} 分钟内未完成回答，已中断请求`);
    throw new RetryableError(new Error('无法连接模型服务：' + (err?.message || err)));
  }
  let data = null;
  try { data = JSON.parse(text); } catch { /* 非 JSON */ }
  if (!resp.ok) {
    const message = String(data?.error?.message || data?.message || text || 'HTTP ' + resp.status).slice(0, 500);
    const err = new LlmError(`模型返回 HTTP ${resp.status}：${truncate(message, 300)}`, resp.status);
    if (resp.status === 408 || resp.status >= 500) throw new RetryableError(err);
    throw err;
  }
  if (!data || typeof data !== 'object') throw new RetryableError(new Error('模型返回了无效数据'));
  // 空回答也带回用量，由 askModel 判定重试（与参考插件一致：失败尝试的用量也累加）。
  return { answer: extractAnswer(data, isResponses), usage: normalizeUsage(data, isResponses) };
}

// askModel：瞬时失败与无效回答最多重试 3 次，退避 2s/4s；用量跨尝试累加。
export async function askModel({ provider, modelId, system = '', prompt, effort = '', limitMs, accept, signal }) {
  const out = { answer: '', usage: emptyUsage() };
  let attempts = 0;
  for (let delay = RETRY_DELAY_MS; ; delay *= 2) {
    signal?.throwIfAborted();
    attempts++;
    let err = null;
    try {
      const response = await executeModel({ provider, modelId, system, prompt, effort, limitMs, signal });
      addUsage(out.usage, response.usage);
      if (!response.answer.trim()) {
        err = new RetryableError(new Error('模型未返回文本'));
      } else {
        out.answer = response.answer;
        if (accept) {
          try { accept(out.answer); } catch (acceptErr) { err = new RetryableError(acceptErr); }
        }
      }
    } catch (e) {
      err = e;
    }
    if (!err || attempts === MODEL_ATTEMPTS || !(err instanceof RetryableError)) {
      if (err) {
        err.usage = out.usage;
        err.attempts = attempts;
        throw err;
      }
      return { ...out, attempts };
    }
    await sleep(delay, signal);
  }
}
