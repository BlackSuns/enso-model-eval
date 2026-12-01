// 糖果题：最近一次、按当前推理强度的正确率、最近 20 次与历史答案。
import { esc, icon, fmtDate, fmtDuration, fmtTokens, timeAgo } from './components.js';
import { statusMark } from './marks.js';
import { state } from './state.js';

const matches = (r) => (r.effort || '') === (state.toolbar.candy.effort || '');

export function summaryHTML(a) {
  const records = a.candies || [];
  const latest = records[records.length - 1];
  const scoped = records.filter((r) => matches(r) && (r.status === 'correct' || r.status === 'wrong'));
  const correct = scoped.filter((r) => r.status === 'correct').length;
  const rate = scoped.length ? Math.round((correct / scoped.length) * 100) + '%' : '—';
  const strip = records.slice(-20).map((r) => statusMark('candy', r.status, !matches(r))).join('');
  return `
    <span class="summary-item">${latest ? statusMark('candy', latest.status) : '<i class="mark neutral"></i>'}
      <span class="label">最近</span>${latest ? `<span class="mono">${esc(timeAgo(latest.time))}</span>` : '—'}</span>
    <span class="summary-item rate"><span class="label">正确率</span><b>${rate}</b>${scoped.length ? `<span class="mono">(${correct}/${scoped.length})</span>` : ''}</span>
    <span class="summary-item"><span class="label">最近 20 次</span><span class="strip">${strip || '—'}</span></span>`;
}

export function historyHTML(a) {
  const records = [...(a.candies || [])].reverse();
  if (!records.length) return '<div class="empty">暂无记录</div>';
  return records.map((r) => `
    <div class="history-item">
      <div class="history-head">
        ${statusMark('candy', r.status, !matches(r))}
        <span class="time mono">${esc(fmtDate(r.time))}</span>
        <span class="meta mono">${esc(r.effort || '默认强度')}</span>
        <span class="grow"></span>
        ${r.duration_ms ? `<span class="meta mono">${esc(fmtDuration(r.duration_ms))}</span>` : ''}
        ${fmtTokens(r) ? `<span class="meta mono" data-tip="输入 / 输出 Token">${esc(fmtTokens(r))}</span>` : ''}
        ${r.attempts > 1 ? `<span class="meta">重试 ${r.attempts - 1} 次</span>` : ''}
        <button class="icon-button record-delete" type="button" data-delete="${esc(r.id)}" data-key="${esc(a.key)}" aria-label="删除这条记录" data-tip="删除这条记录">${icon('trash-2')}</button>
      </div>
      <div class="history-body">
        ${r.status === 'failed' || r.status === 'skipped'
          ? `<div class="error-text">${esc(r.error || '请求失败')}</div>`
          : `<div class="answer-md" data-answer="${esc(r.id)}"></div>`}
      </div>
    </div>`).join('');
}
