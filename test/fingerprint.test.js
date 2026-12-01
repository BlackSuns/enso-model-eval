import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepare, parseNumbers, analyze } from '../src/main/fingerprint/analysis.js';
import { detector, revision, pickChallenges, CHALLENGE_COUNT } from '../src/main/fingerprint/detector.js';

test('parseNumbers 保留最长的范围内整数连续段，字母切断', () => {
  assert.deepEqual(parseNumbers('生成 300 个：1, 22, 355, 0, 356, 99。完成 4'), [1, 22, 355, 99]);
});

test('prepare 的最少数量为 max(80, ceil(expected*0.55))', () => {
  assert.equal(prepare('42,'.repeat(164), 300).valid, false);
  assert.equal(prepare('42,'.repeat(165), 300).valid, true);
  assert.equal(prepare('1,2,3', 10).minimum, 80);
});

test('检测器参考库解码与版本', () => {
  assert.match(revision, /^sha256:[0-9a-f]{64}$/);
  assert.ok(detector.models.length > 10);
  assert.ok(detector.calibration.tau > 0);
  const picked = pickChallenges();
  assert.equal(picked.length, CHALLENGE_COUNT);
  assert.equal(new Set(picked.map((c) => c.prompt)).size, CHALLENGE_COUNT);
});

function closeTo(got, want, label) {
  assert.equal(got == null, want == null, label + ' nullability');
  if (got != null) assert.ok(Math.abs(got - want) <= 1e-9, `${label}: ${got} != ${want}`);
}

test('与上游 lm-detector 的归因 parity 夹具', () => {
  const cases = JSON.parse(readFileSync(new URL('./fixtures/analyze.json', import.meta.url), 'utf8'));
  assert.ok(cases.length > 0);
  for (const tc of cases) {
    const replies = tc.outputs.map((o) => prepare(o.text, o.expected_count));
    const got = analyze(replies, detector, CHALLENGE_COUNT);
    const want = tc.expected;
    assert.ok(got, tc.Name + ': got null');
    assert.equal(got.decision || '', want.decision || '', tc.Name + ' decision');
    assert.equal(got.prediction, want.prediction, tc.Name + ' prediction');
    assert.equal(got.prediction_name || '', want.prediction_name || '', tc.Name + ' prediction_name');
    assert.equal(got.family_prediction_name, want.family_prediction_name, tc.Name + ' family');
    assert.equal(got.used_outputs, want.used_outputs, tc.Name + ' used');
    assert.deepEqual(got.diagnostics, want.diagnostics, tc.Name + ' diagnostics');
    const wantResults = want.results || [];
    assert.equal(got.results.length, wantResults.length, tc.Name + ' results length');
    if (want.sequence) {
      assert.ok(got.sequence, tc.Name + ' sequence');
      assert.equal(got.sequence.model_like, want.sequence.model_like, tc.Name + ' model_like');
      closeTo(got.sequence.autocorrelation, want.sequence.autocorrelation, tc.Name + ' autocorrelation');
      closeTo(got.sequence.small_step_share, want.sequence.small_step_share, tc.Name + ' small_step');
    }
    closeTo(got.probability, want.probability, tc.Name + ' top probability');
    got.results.forEach((candidate, i) => {
      const expected = wantResults[i];
      assert.equal(candidate.model, expected.model, `${tc.Name} rank ${i} model`);
      assert.equal(candidate.display_name, expected.display_name, `${tc.Name} rank ${i} name`);
      assert.equal(candidate.family, expected.family, `${tc.Name} rank ${i} family`);
      assert.equal(candidate.family_name, expected.family_name, `${tc.Name} rank ${i} family_name`);
      closeTo(candidate.probability, expected.probability, `${tc.Name} rank ${i} probability`);
      closeTo(candidate.score, expected.score, `${tc.Name} rank ${i} score`);
    });
  }
});
