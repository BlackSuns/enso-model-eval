// 回答解析与归因入口，移植自 lm-detector analysis.go。
import { MAX_VALUE, mean, meanVariance } from './features.js';

const DIGIT_RUNS = /[0-9]+/g;
const LETTER = /\p{L}/u;

// 保留最长的InRange整数连续段；字母会切断连续段。
export function parseNumbers(text) {
  let best = [];
  let current = [];
  let end = 0;
  for (const match of String(text).matchAll(DIGIT_RUNS)) {
    if (LETTER.test(String(text).slice(end, match.index))) {
      if (current.length > best.length) best = current;
      current = [];
    }
    const n = Number(match[0]);
    if (Number.isInteger(n) && n >= 1 && n <= MAX_VALUE) current.push(n);
    end = match.index + match[0].length;
  }
  if (current.length > best.length) best = current;
  return best;
}

export function prepare(text, expected) {
  let numbers = parseNumbers(text);
  let outText = String(text);
  if (numbers.length > expected) {
    numbers = numbers.slice(0, expected);
    outText = numbers.join(', ');
  }
  const minimum = Math.max(80, Math.ceil(expected * 0.55));
  return { text: outText, numbers, minimum, count: numbers.length, valid: numbers.length > 0 && numbers.length >= minimum };
}

export function median(a) {
  const v = [...a].sort((x, y) => x - y);
  const i = Math.floor(v.length / 2);
  return v.length % 2 === 1 ? v[i] : (v[i - 1] + v[i]) / 2;
}

function sequenceShape(answers) {
  const autocorrelations = [];
  const smallSteps = [];
  const nearbyPairs = [];
  for (const numbers of answers) {
    const x = numbers.map(Number);
    const [m, variance] = meanVariance(x);
    let lagged = 0;
    for (let i = 1; i < x.length; i++) lagged += (x[i] - m) * (x[i - 1] - m);
    autocorrelations.push(variance !== 0 ? lagged / (x.length - 1) / variance : 1);
    let closePairs = 0;
    let pairs = 0;
    for (let lag = 1; lag <= 3; lag++) {
      pairs += numbers.length - lag;
      for (let i = lag; i < numbers.length; i++) {
        if (Math.abs(numbers[i] - numbers[i - lag]) <= 20) closePairs++;
      }
      if (lag === 1) smallSteps.push(closePairs / pairs);
    }
    nearbyPairs.push(closePairs / pairs);
  }
  const autocorrelation = median(autocorrelations);
  const smallStepShare = median(smallSteps);
  return {
    autocorrelation,
    small_step_share: smallStepShare,
    model_like: autocorrelation <= -0.23 || smallStepShare <= 0.05 || median(nearbyPairs) <= 0.07,
  };
}

function softmax(ranking, tau) {
  const maximum = tau * Math.max(...ranking);
  const weights = ranking.map((score) => Math.exp(tau * score - maximum));
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / total);
}

// analyze 返回 null 表示没有任何回答包含足够有效数字。
export function analyze(replies, detector, challengeCount) {
  const r = { diagnostics: [], results: [] };
  const accepted = [];
  replies.forEach((reply, index) => {
    r.diagnostics.push({ index, parsed_numbers: reply.count, minimum_numbers: reply.minimum, accepted: reply.valid });
    if (reply.valid) accepted.push(reply.numbers);
  });
  r.used_outputs = accepted.length;
  if (r.used_outputs === 0) return null;
  r.sequence = sequenceShape(accepted);
  if (!r.sequence.model_like) {
    r.decision = 'not_model';
    r.prediction = '';
    r.prediction_name = '';
    r.probability = null;
    r.family_prediction_name = '';
    return r;
  }
  const ranking = detector.rank(accepted);
  let probabilities = null;
  if (r.used_outputs === challengeCount) {
    probabilities = softmax(ranking, detector.calibration.tau);
  } else {
    r.decision = 'partial';
  }
  r.results = detector.models.map((model, i) => ({
    model: model.id,
    display_name: model.display_name,
    family: model.family,
    family_name: model.family_name,
    score: ranking[i],
    probability: probabilities ? probabilities[i] : null,
  }));
  r.results.sort((a, b) => b.score - a.score);
  const top = r.results[0];
  r.prediction = top.model;
  r.prediction_name = top.display_name;
  r.probability = top.probability;
  r.family_prediction_name = top.family_name;
  return r;
}
