// 画鹈鹕：缩略画面与放大预览（Shadow DOM 安全渲染），历史元数据。
import { esc, icon, fmtDate, fmtDuration, fmtTokens, timeAgo, openOverlay, mountPreview } from './components.js';
import { statusMark } from './marks.js';
import { state, enso, notify } from './state.js';
import { findPelicanVariant } from '../shared/constants.js';

const variantLabel = (id) => findPelicanVariant(id)?.label || id || '';

export async function ensurePage(key, id) {
  const cacheKey = key + ':' + id;
  if (state.pelicanCache.has(cacheKey)) return state.pelicanCache.get(cacheKey);
  try {
    const record = await enso.call('record.get', { test: 'pelican', key, id });
    state.pelicanCache.set(cacheKey, record.html || '');
  } catch (err) {
    state.pelicanCache.set(cacheKey, new Error(err.message));
  }
  notify();
  return state.pelicanCache.get(cacheKey);
}

function thumbHTML(a, r) {
  if (r.status !== 'completed') return '';
  const cacheKey = a.key + ':' + r.id;
  return `<button class="pelican-thumb" type="button" data-pelican-open="${esc(r.id)}" data-key="${esc(a.key)}" aria-label="放大画面" data-tip="点击放大">
    <div class="thumb-host" data-preview="${esc(cacheKey)}"></div>
  </button>`;
}

export function summaryHTML(a) {
  const records = a.pelicans || [];
  const latest = records[records.length - 1];
  return `
    ${latest ? statusMark('pelican', latest.status) : '<i class="mark neutral"></i>'}
    <span class="summary-item"><span class="label">最近</span>${latest ? `<span class="mono">${esc(timeAgo(latest.time))}</span> · ${esc(variantLabel(latest.variant))}` : '—'}</span>
    ${latest ? thumbHTML(a, latest) : ''}`;
}

export function historyHTML(a) {
  const records = [...(a.pelicans || [])].reverse();
  if (!records.length) return '<div class="empty">暂无记录</div>';
  return records.map((r) => `
    <div class="history-item">
      <div class="history-head">
        ${statusMark('pelican', r.status)}
        <span class="time mono">${esc(fmtDate(r.time))}</span>
        <span class="meta mono">${esc(r.effort || '默认强度')} · ${esc(variantLabel(r.variant))}</span>
        <span class="grow"></span>
        ${r.duration_ms ? `<span class="meta mono">${esc(fmtDuration(r.duration_ms))}</span>` : ''}
        ${fmtTokens(r) ? `<span class="meta mono">${esc(fmtTokens(r))}</span>` : ''}
        ${r.status === 'completed' ? `<button class="btn ghost" type="button" data-pelican-open="${esc(r.id)}" data-key="${esc(a.key)}">放大</button>` : ''}
        <button class="icon-button record-delete" type="button" data-delete="${esc(r.id)}" data-key="${esc(a.key)}" aria-label="删除这条记录" data-tip="删除这条记录">${icon('trash-2')}</button>
      </div>
      ${r.error ? `<div class="history-body"><div class="error-text">${esc(r.error)}</div></div>` : ''}
      ${r.status === 'completed' ? `<div class="history-body">${thumbHTML(a, r)}</div>` : ''}
    </div>`).join('');
}

export function hydratePreviews(root) {
  root.querySelectorAll('[data-preview]').forEach((host) => {
    const cached = state.pelicanCache.get(host.dataset.preview);
    if (typeof cached === 'string' && cached && !host.shadowRoot?.childElementCount) {
      if (!mountPreview(host, cached)) {
        host.innerHTML = '<div class="preview-fallback">画面不含 SVG</div>';
      }
    }
  });
}

export async function openPreview(key, id) {
  const page = await ensurePage(key, id);
  const body = document.createElement('div');
  if (page instanceof Error) {
    body.innerHTML = `<div class="preview-fallback">读取画面失败：${esc(page.message)}</div>`;
  } else if (!page) {
    body.innerHTML = '<div class="preview-fallback">记录中没有画面</div>';
  } else {
    const host = document.createElement('div');
    host.className = 'pelican-preview';
    const inner = document.createElement('div');
    inner.className = 'preview-host';
    host.append(inner);
    body.append(host);
    if (!mountPreview(inner, page)) {
      host.remove();
      const fallback = document.createElement('div');
      fallback.className = 'preview-fallback';
      fallback.innerHTML = '<p>回答的页面不含可静态渲染的 SVG（可能依赖脚本动画）。沙箱内不执行脚本，以下为原始代码：</p>';
      const pre = document.createElement('pre');
      pre.className = 'mono';
      pre.textContent = page.slice(0, 20000);
      fallback.append(pre);
      body.append(fallback);
    }
  }
  openOverlay({ title: '鹈鹕画面', body, wide: true });
}
