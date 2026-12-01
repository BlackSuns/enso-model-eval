// 共享检测器：解码 shared_detector.bin（小端头长 + JSON 头 + 4 字节平面 float32），
// 并移植 ranker.go 的频率 / 位置 / 序列混合排名。
import { createHash } from 'node:crypto';
import { readAssetBuffer, readAssetText } from '../assets.js';
import { hellingerFeature, orderedBlockFeature, positionKernel, sequenceFeatures, mean, meanVariance } from './features.js';
import { median } from './analysis.js';

const detectorFile = readAssetBuffer('shared_detector.bin');
export const revision = 'sha256:' + createHash('sha256').update(detectorFile).digest('hex');

function dot(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

function standardize(v, center, scale) {
  const out = new Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = (v[i] - center[i]) / scale[i];
  return out;
}

function unitVector(a) {
  const scale = Math.max(Math.sqrt(dot(a, a)), 1e-12);
  return a.map((v) => v / scale);
}

function subtractBasis(v, basisRows) {
  const projection = new Array(v.length).fill(0);
  for (const row of basisRows) {
    const coefficient = dot(v, row);
    for (let i = 0; i < row.length; i++) projection[i] += coefficient * row[i];
  }
  return v.map((x, i) => x - projection[i]);
}

function zscores(a) {
  const [m, variance] = meanVariance(a);
  const scale = Math.max(Math.sqrt(variance), 1e-12);
  return a.map((v) => (v - m) / scale);
}

function columnMean(rows) {
  const out = new Array(rows[0].length).fill(0);
  for (const row of rows) {
    for (let i = 0; i < out.length; i++) out[i] += row[i];
  }
  return out.map((v) => v / rows.length);
}

function decodeDetector(file, bank) {
  if (file.length < 4) throw new Error('lm-detector: missing detector header');
  const headerSize = file.readUInt32LE(0);
  const start = (4 + headerSize + 3) & ~3;
  if (start > file.length || (file.length - start) % 4 !== 0) throw new Error('lm-detector: truncated detector');
  const header = JSON.parse(file.subarray(4, 4 + headerSize).toString('utf8'));
  const planes = file.subarray(start);
  const count = planes.length / 4;
  const floats = new Float64Array(count);
  const tmp = Buffer.alloc(4);
  for (let i = 0; i < count; i++) {
    tmp[0] = planes[i];
    tmp[1] = planes[count + i];
    tmp[2] = planes[2 * count + i];
    tmp[3] = planes[3 * count + i];
    floats[i] = tmp.readFloatLE(0);
  }
  const vector = (ref) => {
    if (!ref || ref.$f32 < 0 || ref.$f32 > floats.length || ref.n < 0 || ref.n > floats.length - ref.$f32) {
      throw new Error('lm-detector: float reference out of range');
    }
    return floats.subarray(ref.$f32, ref.$f32 + ref.n);
  };
  const counts = vector(header.response_counts);
  if (header.schema !== 'shared-detector-v2' || bank.built_at !== header.bank_built_at ||
    bank.models.length !== header.model_ids.length || bank.models.length !== counts.length) {
    throw new Error('lm-detector: reference bank does not match the detector');
  }
  bank.models.forEach((m, i) => {
    if (m.id !== header.model_ids[i] || m.response_count !== counts[i]) {
      throw new Error('lm-detector: reference bank does not match the detector');
    }
  });
  const c = header.calibration;
  if (c.schema !== 'shared-confidence-v2' || c.method !== 'ranking-temperature' || !(c.tau >= 0.001 && c.tau <= 1000) ||
    c.binding.base_sha256 !== header.base_sha256 || c.binding.reference_sha256 !== header.source_reference_sha256 ||
    JSON.stringify(c.binding.model_ids) !== JSON.stringify(header.model_ids)) {
    throw new Error('lm-detector: calibration does not match the detector');
  }
  const referenceNorms = header.ranker.references.map((references) => references.map((ref) => {
    const row = vector(ref);
    return dot(row, row);
  }));
  return { header, floats, vector, models: bank.models, calibration: c, referenceNorms };
}

const d = decodeDetector(detectorFile, JSON.parse(readAssetText('models.json')));

function joinBlocks(blocks, params, shares) {
  const out = [];
  blocks.forEach((block, j) => {
    const weight = Math.sqrt(shares[j]);
    const scaled = unitVector(standardize(block, d.vector(params[j].mean), d.vector(params[j].scale)));
    for (const v of scaled) out.push(v * weight);
  });
  return out;
}

function nearestDistance(x, references, norms) {
  const xx = dot(x, x);
  const distances = references.map((ref, i) => Math.max(0, xx + norms[i] - 2 * dot(x, d.vector(ref))));
  distances.sort((a, b) => a - b);
  return mean(distances.slice(0, Math.min(7, distances.length)));
}

function baseline(hellinger, orderedBlocks) {
  const h = d.header.ranker.bank.hellinger;
  const o = d.header.ranker.bank.ordered_blocks;
  const hUnit = unitVector(subtractBasis(
    standardize(hellinger, d.vector(h.feature_mean), d.vector(h.feature_scale)),
    h.nuisance_basis.map((ref) => d.vector(ref)),
  ));
  const marginal = h.centroids.map((row) => dot(hUnit, d.vector(row)));
  const centered = standardize(orderedBlocks, d.vector(o.feature_mean), d.vector(o.feature_scale));
  const raw = unitVector(centered);
  const projected = unitVector(subtractBasis(centered, o.nuisance_basis.map((ref) => d.vector(ref))));
  const templates = o.centroids.map((row, i) => {
    let best = -Infinity;
    for (const environment of o.environment_centroids) best = Math.max(best, dot(raw, d.vector(environment[i])));
    return best;
  });
  const nuisance = o.centroids.map((row) => dot(projected, d.vector(row)));
  const tz = zscores(templates);
  const nz = zscores(nuisance);
  const ordered = zscores(tz.map((v, i) => 0.5 * v + 0.5 * nz[i]));
  const mz = zscores(marginal);
  return mz.map((v, i) => 0.5 * v + 0.5 * ordered[i]);
}

function positionalScores(numbers, hellinger, ordered) {
  const p = d.header.ranker.positional;
  const bias = d.vector(p.bias);
  const x = joinBlocks(
    [hellinger, ordered, positionKernel(numbers), sequenceFeatures(numbers)],
    p.params, [0.6, 0.15, 0.125, 0.125],
  );
  return p.weights.map((row, k) => {
    let score = bias[k];
    const w = d.vector(row);
    for (let i = 0; i < w.length; i++) score += w[i] * x[i];
    return score;
  });
}

// rank 混合 LDA 频率排名、最近参考距离、 nuisance 校正基线与位置/序列判别。
function rank(answers) {
  const a = d.header.ranker;
  const bias = d.vector(a.lda_bias);
  const prepared = answers.map((numbers) => {
    const hellinger = hellingerFeature(numbers);
    const ordered = orderedBlockFeature(numbers);
    return { numbers, hellinger, ordered, full: joinBlocks([hellinger, ordered], a.full_params, [0.75, 0.25]) };
  });
  const lda = [];
  const base = [];
  const positional = [];
  for (const { numbers, hellinger, ordered } of prepared) {
    const head = numbers.slice(0, Math.min(128, numbers.length));
    const x = joinBlocks([hellingerFeature(head), orderedBlockFeature(head)], a.head_params, [0.75, 0.25]);
    const scores = a.lda_weights.map((row, i) => dot(d.vector(row), x) + bias[i]);
    lda.push(zscores(scores));
    base.push(baseline(hellinger, ordered));
    positional.push(zscores(positionalScores(numbers, hellinger, ordered)));
  }
  const near = a.references.map((references, m) => median(prepared.map(({ full }) => -nearestDistance(full, references, d.referenceNorms[m]))));
  const ldaScores = zscores(columnMean(lda));
  const nearestScores = zscores(near);
  const baselineScores = zscores(columnMean(base));
  const frequency = zscores(ldaScores.map((v, i) => 0.5 * v + 0.25 * nearestScores[i] + 0.25 * baselineScores[i]));
  const sequential = zscores(columnMean(positional));
  return frequency.map((v, i) => a.blend.frequency * v + a.blend.positional * sequential[i]);
}

export const detector = { models: d.models, calibration: d.calibration, rank };

const suite = JSON.parse(readAssetText('enrollment-suite.json')).map((entry) => ({
  instructions: entry.system || '',
  prompt: entry.user_prefix ? entry.user_prefix + '\n\nFinal task:\n' + entry.prompt : entry.prompt,
  expected_count: entry.expected_count,
}));

export const CHALLENGE_COUNT = 3;

// 从 36 道采样挑战中随机抽 3 道。
export function pickChallenges(random = Math.random) {
  const indices = suite.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices.slice(0, CHALLENGE_COUNT).map((i) => suite[i]);
}
