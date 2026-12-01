// 视图组件：图标、提示、遮罩层、Markdown/数学渲染、SVG 安全预览、格式化。
import MarkdownIt from 'markdown-it';
import temml from 'temml';

export const $ = (id) => document.getElementById(id);

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const PATHS = {
  candy: '<path d="M9 9h6v6H9z" transform="rotate(45 12 12)"/><path d="M7.5 7.5 4 5l1 3.5L4 12l3.5-1z" fill="currentColor" stroke="none" opacity=".55"/><path d="M16.5 16.5 20 19l-1-3.5L20 12l-3.5 1z" fill="currentColor" stroke="none" opacity=".55"/>',
  play: '<polygon points="6 4 20 12 6 20 6 4"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  'trash-2': '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>',
  'rotate-cw': '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/>',
  'chevron-right': '<polyline points="9 18 15 12 9 6"/>',
  'circle-check': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  'circle-x': '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  'circle-alert': '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
  ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  'eye-off': '<path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 8 10 8a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3.5 8 10 8a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
};

export function icon(name, cls = '') {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || ''}</svg>`;
}

export function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    el.innerHTML = icon(el.dataset.icon, el.dataset.class || '');
  });
}

export function rowNode(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content.firstElementChild;
}

//  keyed DOM patch：保留焦点、勾选状态与已加载的预览。
export function patch(node, next) {
  if (node.isEqualNode(next)) return node;
  if (node.nodeName !== next.nodeName) {
    node.replaceWith(next);
    return next;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    node.nodeValue = next.nodeValue;
    return node;
  }
  for (const { name } of [...node.attributes]) if (!next.hasAttribute(name)) node.removeAttribute(name);
  for (const { name, value } of next.attributes) if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  if (node instanceof HTMLInputElement) node.checked = next.checked;
  const children = [...node.childNodes];
  const updates = [...next.childNodes];
  updates.forEach((update, i) => (children[i] ? patch(children[i], update) : node.append(update)));
  for (const child of children.slice(updates.length)) child.remove();
  return node;
}

/* 提示条 */
const flashTimers = new Map();
export function setNotice(id, message, tone = 'info') {
  const host = $('notices');
  if (!host) return;
  let el = $(id);
  if (!message) {
    el?.remove();
    return;
  }
  if (!el) {
    el = rowNode(`<div id="${esc(id)}" class="notice ${tone}" role="alert"><span class="notice-message"></span><button class="notice-close icon-button" type="button" aria-label="隐藏提示">${icon('x')}</button></div>`);
    el.querySelector('.notice-close').addEventListener('click', () => el.remove());
    host.append(el);
  }
  el.className = 'notice ' + tone;
  el.querySelector('.notice-message').textContent = message;
}

export function flash(message, tone = 'info', ttl = 6000) {
  setNotice('flash', message, tone);
  clearTimeout(flashTimers.get('flash'));
  if (ttl > 0) flashTimers.set('flash', setTimeout(() => setNotice('flash', ''), ttl));
}

/* 气泡提示 */
export function initTips() {
  const tip = $('tip');
  let current = null;
  function show(target) {
    const text = target.getAttribute('data-tip') || target.getAttribute('aria-label');
    if (!text || target.disabled) return hide();
    current = target;
    tip.textContent = text;
    tip.hidden = false;
    const rect = target.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(6, Math.min(left, innerWidth - tipRect.width - 6));
    let top = rect.top - tipRect.height - 6;
    if (top < 6) top = rect.bottom + 6;
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  }
  function hide() {
    current = null;
    tip.hidden = true;
  }
  document.addEventListener('mouseover', (e) => {
    const target = e.target.closest?.('[data-tip]');
    if (target && target !== current) show(target);
    else if (!target && current) hide();
  });
  document.addEventListener('mouseout', (e) => {
    if (current && !current.contains(e.relatedTarget)) hide();
  });
  document.addEventListener('focusin', (e) => {
    const target = e.target.closest?.('[data-tip]');
    if (target) show(target);
  });
  document.addEventListener('focusout', hide);
  addEventListener('scroll', hide, true);
}

/* 遮罩层（沙箱 iframe 无原生模态） */
export function openOverlay({ title, body, actions = [], wide = false }) {
  const root = $('overlay-root');
  const overlay = rowNode(`<div class="overlay" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="overlay-card${wide ? ' wide' : ''}">
      <div class="overlay-head"><h2>${esc(title)}</h2><button class="icon-button overlay-close" type="button" aria-label="关闭">${icon('x')}</button></div>
      <div class="overlay-body"></div>
      ${actions.length ? '<div class="overlay-actions"></div>' : ''}
    </div>
  </div>`);
  const bodyHost = overlay.querySelector('.overlay-body');
  if (typeof body === 'string') bodyHost.innerHTML = body;
  else if (body) bodyHost.append(body);
  const actionsHost = overlay.querySelector('.overlay-actions');
  function close() {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  }
  for (const action of actions) {
    const btn = rowNode(`<button class="btn ${action.cls || ''}" type="button">${esc(action.label)}</button>`);
    btn.addEventListener('click', () => {
      if (action.onClick?.() !== false) close();
    });
    actionsHost?.append(btn);
  }
  overlay.querySelector('.overlay-close').addEventListener('click', close);
  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) close();
  });
  function onKey(e) {
    if (e.key === 'Escape') close();
  }
  document.addEventListener('keydown', onKey);
  root.append(overlay);
  overlay.querySelector('.overlay-close').focus();
  return { close, body: bodyHost, el: overlay };
}

export function confirmOverlay({ title, message, confirmLabel = '确认', danger = false }) {
  return new Promise((resolve) => {
    let decided = false;
    const overlay = openOverlay({
      title,
      body: `<p>${esc(message)}</p>`,
      actions: [
        { label: '取消', cls: 'ghost', onClick: () => { decided = true; resolve(false); } },
        { label: confirmLabel, cls: danger ? 'danger' : 'primary', onClick: () => { decided = true; resolve(true); } },
      ],
    });
    const observer = new MutationObserver(() => {
      if (!overlay.el.isConnected) {
        observer.disconnect();
        if (!decided) resolve(false);
      }
    });
    observer.observe($('overlay-root'), { childList: true });
  });
}

/* Markdown + 数学渲染（html:false，模型回答按不可信文本处理） */
const md = new MarkdownIt({ html: false, linkify: true, breaks: true });
const MATH = /\$\$([\s\S]+?)\$\$|\$([^\s$][^$\n]*?[^\s$]|[^\s$])\$/g;

function mathNode(tex, displayMode) {
  const span = document.createElement(displayMode ? 'div' : 'span');
  try {
    span.innerHTML = temml.renderToString(tex, { throwOnError: false, displayMode });
  } catch {
    span.textContent = displayMode ? `$$${tex}$$` : `$${tex}$`;
  }
  return span;
}

export function renderAnswer(text) {
  const fragment = document.createDocumentFragment();
  const source = String(text ?? '');
  let end = 0;
  for (const match of source.matchAll(MATH)) {
    if (match.index > end) {
      const wrap = document.createElement('div');
      wrap.innerHTML = md.render(source.slice(end, match.index));
      fragment.append(...wrap.childNodes);
    }
    fragment.append(mathNode(match[1] ?? match[2], match[1] != null));
    end = match.index + match[0].length;
  }
  if (end < source.length) {
    const wrap = document.createElement('div');
    wrap.innerHTML = md.render(source.slice(end));
    fragment.append(...wrap.childNodes);
  }
  fragment.querySelectorAll?.('a[href]').forEach((a) => {
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  });
  return fragment;
}

/* SVG 安全预览：Shadow DOM 隔离样式，剥离脚本与外部资源 */
export function mountPreview(host, html) {
  const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
  shadow.innerHTML = '';
  let doc;
  try {
    doc = new DOMParser().parseFromString(String(html), 'text/html');
  } catch {
    return false;
  }
  const styles = [...doc.querySelectorAll('style')].map((s) => s.textContent).join('\n');
  doc.querySelectorAll('script,iframe,object,embed,link,meta,base,form,input,button,textarea,select').forEach((n) => n.remove());
  for (const el of doc.querySelectorAll('*')) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      const value = attr.value || '';
      if (name.startsWith('on')) el.removeAttribute(attr.name);
      else if ((name === 'href' || name === 'xlink:href' || name === 'src') && /^\s*(javascript:|data:text\/html|https?:)/i.test(value)) el.removeAttribute(attr.name);
      else if (name === 'style' && /url\s*\(|expression|@import/i.test(value)) el.removeAttribute(attr.name);
    }
  }
  const svgs = [...doc.querySelectorAll('svg')];
  const style = document.createElement('style');
  style.textContent = 'svg{width:100%;height:100%;display:block}\n' + styles;
  shadow.append(style);
  if (!svgs.length) return false;
  for (const svg of svgs) shadow.append(svg.cloneNode(true));
  return true;
}

/* 格式化 */
export function timeAgo(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const diff = Date.now() - t;
  if (diff < 45000) return '刚刚';
  if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
  if (diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前';
  if (diff < 7 * 86400000) return Math.floor(diff / 86400000) + ' 天前';
  return fmtDate(iso);
}

export function fmtDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(+d)) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  if (ms < 1000) return ms + ' ms';
  if (ms < 60000) return (ms / 1000).toFixed(1) + ' s';
  return Math.floor(ms / 60000) + ' 分 ' + Math.round((ms % 60000) / 1000) + ' 秒';
}

export function fmtTokens(record) {
  const input = record.input_tokens || 0;
  const output = record.output_tokens || 0;
  if (!input && !output) return '';
  const reasoning = record.reasoning_tokens || 0;
  return `${input} / ${output}${reasoning ? '（推理 ' + reasoning + '）' : ''}`;
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.cssText = 'position:fixed;opacity:0';
    document.body.append(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    area.remove();
    return ok;
  }
}

// 模型排序：gpt 系按代际与档位降序，其余按名称。
export function compareModels(a, b) {
  const name = (id) => id.toLowerCase().split('/').pop();
  const group = (id) => (id.startsWith('gpt-') ? 0 : id.split('(')[0] === 'codex-auto-review' ? 1 : id.startsWith('claude-') ? 2 : 3);
  const left = name(a);
  const right = name(b);
  const family = group(left) - group(right);
  const lexical = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  if (family) return family;
  if (group(left) === 0) {
    const generation = /^gpt-(\d+(?:\.\d+)*)(?:-(astra|sol|terra|luna))?(?=[-(]|$)/;
    const l = left.match(generation);
    const r = right.match(generation);
    if (l && r) {
      const lv = l[1].split('.').map(Number);
      const rv = r[1].split('.').map(Number);
      for (let i = 0; i < Math.max(lv.length, rv.length); i++) {
        const version = (rv[i] || 0) - (lv[i] || 0);
        if (version) return version;
      }
      const tiers = ['astra', 'sol', 'terra', 'luna'];
      const rank = (tier) => (tier ? tiers.indexOf(tier) : tiers.length);
      const tier = rank(l[2]) - rank(r[2]);
      if (tier) return tier;
    }
  }
  return (group(left) < 3 ? lexical(right, left) : lexical(left, right)) || lexical(a, b);
}
