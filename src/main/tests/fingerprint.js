// 指纹检测运行器：每模型并发采集 3 道挑战，全局并发闸 6。
import { askModel } from '../llm.js';
import { newRecord } from '../store.js';
import { prepare, analyze } from '../fingerprint/analysis.js';
import { detector, revision, pickChallenges, CHALLENGE_COUNT } from '../fingerprint/detector.js';
import { CHALLENGE_TIMEOUT_MS, truncate } from '../../shared/constants.js';

const MAX_TEXT = 64000;

async function collectSample({ model, challenge, signal, slots }) {
  const empty = prepare('', challenge.expected_count);
  let reply = empty;
  let attempts = 0;
  let usage = { input_tokens: 0, output_tokens: 0, reasoning_tokens: 0 };
  let error = '';
  await slots.acquire(signal);
  try {
    const out = await askModel({
      provider: model, modelId: model.modelId, system: challenge.instructions, prompt: challenge.prompt,
      effort: '', limitMs: CHALLENGE_TIMEOUT_MS, signal,
      accept: (answer) => {
        if (answer.length > MAX_TEXT) {
          reply = empty;
          throw new Error('回答过长');
        }
        reply = prepare(answer, challenge.expected_count);
        if (!reply.valid) throw new Error('有效数字不足');
      },
    });
    attempts = out.attempts;
    usage = out.usage;
  } catch (err) {
    if (signal?.aborted) throw err;
    attempts = err.attempts || 1;
    if (err.usage) usage = err.usage;
    error = truncate(err.message, 500);
  } finally {
    slots.release();
  }
  return {
    sample: {
      instructions: challenge.instructions || undefined,
      prompt: challenge.prompt,
      expected_count: challenge.expected_count,
      attempts: attempts || undefined,
      text: reply.text || undefined,
      error: error || undefined,
      parsed_numbers: reply.count,
      accepted: reply.valid,
    },
    reply,
    usage,
  };
}

export async function runFingerprint({ model, concurrency, signal, slots, manager, store, onChange }) {
  const started = Date.now();
  const record = newRecord(model.modelId, { status: 'completed', detector_revision: revision, concurrency });
  const challenges = pickChallenges();
  const collected = new Array(challenges.length);
  try {
    let next = 0;
    const worker = async () => {
      while (next < challenges.length) {
        const i = next++;
        if (signal?.aborted) return;
        collected[i] = await collectSample({ model, challenge: challenges[i], signal, slots });
        manager.bump(model.key);
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, challenges.length)) }, worker));
    const replies = [];
    record.samples = [];
    for (const result of collected) {
      if (!result || !result.sample.attempts) continue;
      record.samples.push(result.sample);
      replies.push(result.reply);
      record.input_tokens += result.usage.input_tokens;
      record.output_tokens += result.usage.output_tokens;
      record.reasoning_tokens += result.usage.reasoning_tokens;
    }
    record.attribution = analyze(replies, detector, CHALLENGE_COUNT);
    if (!record.attribution) {
      record.status = 'failed';
      record.error = '未采集到有效数字序列';
      const last = record.samples[record.samples.length - 1];
      if (last?.error) record.error = last.error;
    } else if (record.attribution.used_outputs < CHALLENGE_COUNT) {
      record.status = 'partial';
    }
  } catch (err) {
    record.status = 'failed';
    record.error = truncate(err.message, 500);
  }
  if (signal?.aborted) {
    const done = manager.running.get(model.key)?.done ?? 0;
    if (done < CHALLENGE_COUNT) record.status = 'cancelled';
  }
  record.duration_ms = Date.now() - started;
  store.add('fingerprint', model.key, record);
  store.save();
  onChange({ key: model.key, test: 'fingerprint' });
  return record;
}
