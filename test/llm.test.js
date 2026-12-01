import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRequest, extractAnswer, askModel, LlmError } from '../src/main/llm.js';

const provider = { api: 'openai-completions', baseUrl: 'https://x.example/v1/', apiKey: 'k' };

test('completions 请求构造与推理强度', () => {
  const { url, body } = buildRequest({ provider, modelId: 'm', system: 's', prompt: 'p', effort: 'low' });
  assert.equal(url, 'https://x.example/v1/chat/completions');
  assert.deepEqual(body.messages, [{ role: 'system', content: 's' }, { role: 'user', content: 'p' }]);
  assert.equal(body.reasoning_effort, 'low');
  const none = buildRequest({ provider, modelId: 'm', prompt: 'p', effort: 'none' });
  assert.equal(none.body.reasoning_effort, undefined);
  assert.equal(none.body.messages.length, 1);
});

test('responses 请求构造', () => {
  const { url, body } = buildRequest({ provider: { ...provider, api: 'openai-responses' }, modelId: 'm', prompt: 'p', effort: 'high' });
  assert.equal(url, 'https://x.example/v1/responses');
  assert.deepEqual(body.input, [{ role: 'user', content: 'p' }]);
  assert.deepEqual(body.reasoning, { effort: 'high' });
  assert.equal(body.stream, false);
});

test('答案提取：字符串、分段与 responses output', () => {
  assert.equal(extractAnswer({ choices: [{ message: { content: '21' } }] }, false), '21');
  assert.equal(extractAnswer({ choices: [{ message: { content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] } }] }, false), 'ab');
  assert.equal(extractAnswer({ output: [{ type: 'message', content: [{ type: 'output_text', text: '21' }] }, { type: 'reasoning' }] }, true), '21');
});

function jsonResponse(data, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(data) };
}

test('askModel 重试无效回答并累加用量', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) return jsonResponse({ choices: [{ message: { content: '' } }], usage: { prompt_tokens: 5, completion_tokens: 0 } });
    return jsonResponse({ choices: [{ message: { content: '答案是 21' } }], usage: { prompt_tokens: 5, completion_tokens: 3 } });
  };
  try {
    const out = await askModel({ provider, modelId: 'm', prompt: 'p', limitMs: 5000 });
    assert.equal(out.attempts, 2);
    assert.equal(out.answer, '答案是 21');
    assert.deepEqual(out.usage, { input_tokens: 10, output_tokens: 3, reasoning_tokens: 0 });
  } finally {
    globalThis.fetch = original;
  }
});

test('askModel 对 400 不重试', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return jsonResponse({ error: { message: 'bad model' } }, 400);
  };
  try {
    await assert.rejects(() => askModel({ provider, modelId: 'm', prompt: 'p', limitMs: 5000 }), LlmError);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = original;
  }
});
