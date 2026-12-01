// 状态标记的统一渲染。
import { icon } from './components.js';

const STATUS_MARKS = {
  candy: { correct: ['ok', 'circle-check'], wrong: ['bad', 'circle-x'], failed: ['err', 'circle-alert'], skipped: ['err', 'ban'], cancelled: ['neutral', 'ban'] },
  fingerprint: { completed: ['ok', 'circle-check'], partial: ['err', 'circle-alert'], failed: ['err', 'circle-alert'], skipped: ['err', 'ban'], cancelled: ['neutral', 'ban'] },
  pelican: { completed: ['ok', 'circle-check'], failed: ['err', 'circle-alert'], skipped: ['err', 'ban'], cancelled: ['neutral', 'ban'] },
};

export function statusMark(test, status, dim = false) {
  const [tone, name] = STATUS_MARKS[test]?.[status] || ['neutral', 'circle-alert'];
  return `<i class="mark ${tone}${dim ? ' dim' : ''}">${icon(name)}</i>`;
}

export const FP_DECISIONS = { not_model: '不像模型输出', partial: '部分有效', cancelled: '已取消', failed: '失败', skipped: '已跳过' };
