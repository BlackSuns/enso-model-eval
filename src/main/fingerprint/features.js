// 数字序列特征，移植自 lm-detector features.go（经参考插件 internal/fingerprint）。

export const MAX_VALUE = 355;

export function rootShares(bins) {
  let total = 0;
  for (const v of bins) total += v;
  return bins.map((v) => Math.sqrt(v / total));
}

export function hellingerFeature(numbers) {
  const counts = new Array(MAX_VALUE).fill(0.5);
  for (const n of numbers) counts[n - 1]++;
  return rootShares(counts);
}

export function orderedBlockFeature(numbers) {
  const out = [];
  let start = 0;
  for (let i = 0; i < 4; i++) {
    let size = Math.floor(numbers.length / 4);
    if (i < numbers.length % 4) size++;
    const bins = new Array(16).fill(0.5);
    for (const n of numbers.slice(start, start + size)) bins[Math.floor((n - 1) * 16 / MAX_VALUE)]++;
    out.push(...rootShares(bins));
    start += size;
  }
  const digits = new Array(10).fill(0.5);
  for (const n of numbers) digits[n % 10]++;
  out.push(...rootShares(digits));
  return out;
}

export function positionKernel(numbers) {
  const n = numbers.length;
  const out = new Array(34 * 3).fill(0);
  numbers.forEach((value, position) => {
    const t = (position + 0.5) * 2 / n - 1;
    const basis = [t, 0.5 * (3 * t * t - 1), 0.5 * (5 * t * t * t - 3 * t)];
    for (let k = 0; k < 34; k++) {
      let weight = 0;
      if (k < 24) {
        const distance = (value - (1 + k * (MAX_VALUE - 1) / 23)) / 20;
        weight = Math.exp(-0.5 * distance * distance);
      } else if (k - 24 === value % 10) {
        weight = 1;
      }
      for (let j = 0; j < 3; j++) out[k * 3 + j] += weight * basis[j] / n;
    }
  });
  return out;
}

export function centredTransitions(symbols, bins) {
  const joint = new Array(bins * bins).fill(0.5);
  for (let i = 1; i < symbols.length; i++) joint[symbols[i - 1] * bins + symbols[i]]++;
  const total = (symbols.length - 1) + 0.5 * bins * bins;
  for (let i = 0; i < joint.length; i++) joint[i] /= total;
  const rows = new Array(bins).fill(0);
  const columns = new Array(bins).fill(0);
  for (let i = 0; i < joint.length; i++) rows[Math.floor(i / bins)] += joint[i];
  for (let b = 0; b < bins; b++) {
    for (let a = 0; a < bins; a++) columns[b] += joint[a * bins + b];
  }
  for (let i = 0; i < joint.length; i++) joint[i] -= rows[Math.floor(i / bins)] * columns[i % bins];
  return joint;
}

export function mean(a) {
  let sum = 0;
  for (const v of a) sum += v;
  return sum / a.length;
}

export function meanVariance(a) {
  const m = mean(a);
  let variance = 0;
  for (const v of a) variance += (v - m) * (v - m);
  return [m, variance / a.length];
}

export function sequenceFeatures(numbers) {
  const n = numbers.length;
  const x = numbers.map(Number);
  const [m, variance] = meanVariance(x);
  const sd = Math.max(Math.sqrt(variance), 1);
  const s = x.map((v) => (v - m) / sd);
  const fraction = (count, test) => {
    let hits = 0;
    for (let i = 0; i < count; i++) if (test(i)) hits++;
    return hits / count;
  };
  const out = [];
  for (const lag of [1, 2, 3, 5, 8, 13, 21, 34]) {
    const count = n - lag;
    const step = (i) => numbers[i + lag] - numbers[i];
    let correlation = 0;
    let distance = 0;
    for (let i = 0; i < count; i++) {
      correlation += s[i + lag] * s[i];
      distance += Math.abs(step(i));
    }
    out.push(
      correlation / count,
      distance / count / MAX_VALUE,
      fraction(count, (i) => step(i) > 0),
      fraction(count, (i) => step(i) === 0),
      fraction(count, (i) => Math.abs(step(i)) <= 5),
      fraction(count, (i) => Math.abs(step(i)) <= 20),
    );
  }
  const bins = numbers.map((v) => Math.floor((v - 1) * 8 / MAX_VALUE));
  const digits = numbers.map((v) => v % 10);
  out.push(...centredTransitions(bins, 8), ...centredTransitions(digits, 10));
  const step = (i) => numbers[i + 1] - numbers[i];
  const sign = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
  out.push(
    fraction(n - 2, (i) => sign(step(i + 1)) === sign(step(i))),
    fraction(n - 2, (i) => step(i + 1) === step(i)),
    fraction(n - 1, (i) => numbers[i] % 10 === numbers[i + 1] % 10),
    fraction(n - 1, (i) => Math.abs(s[i + 1] - s[i]) > 1),
    fraction(n - 1, (i) => Math.abs(s[i + 1] - s[i]) > 2),
  );
  for (const width of [4, 8, 16]) {
    let coverage = 0;
    for (let i = 0; i + width <= n; i++) {
      const seen = new Set();
      for (const v of numbers.slice(i, i + width)) seen.add(Math.floor((v - 1) * 16 / MAX_VALUE));
      coverage += seen.size / width;
    }
    out.push(coverage / (n - width + 1));
  }
  return out;
}
