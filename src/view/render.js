// 渲染编排：连接状态、工具栏、筛选、模型行（keyed patch 保留焦点与预览）。
import { $, esc, icon, patch, rowNode, setNotice, renderAnswer } from './components.js';
import {
  state, models, visibleModels, availableModel, batchModels, modelBlocker, providerChoices,
} from './state.js';
import { TESTS, TEST_LABELS, EFFORTS, PELICAN_VARIANTS } from '../shared/constants.js';
import * as candy from './candy.js';
import * as fingerprint from './fingerprint.js';
import * as pelican from './pelican.js';

const MODULES = { candy, fingerprint, pelican };
const RECORD_KEY = { candy: 'candies', fingerprint: 'fingerprints', pelican: 'pelicans' };
const renderedLists = new Map();

function fillSelect(el, options, value) {
  if (!el) return;
  const key = options.map((o) => o[0]).join('\u0000');
  if (el.dataset.key !== key) {
    el.dataset.key = key;
    el.innerHTML = options.map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join('');
  }
  if (value != null && [...el.options].some((o) => o.value === value)) el.value = value;
}

function fillToolbar(test) {
  if (test === 'candy' || test === 'pelican') {
    fillSelect($(test + '-effort'), EFFORTS.map((e) => [e, e === 'none' ? 'none（不发送）' : e]), state.toolbar[test].effort);
  }
  if (test === 'candy') {
    const input = $('candy-runs');
    if (input.value !== String(state.toolbar.candy.runs)) input.value = state.toolbar.candy.runs;
  }
  if (test === 'fingerprint') {
    const input = $('fingerprint-concurrency');
    if (input.value !== String(state.toolbar.fingerprint.concurrency)) input.value = state.toolbar.fingerprint.concurrency;
  }
  if (test === 'pelican') {
    fillSelect($('pelican-variant'), PELICAN_VARIANTS.map((v) => [v.id, v.label]), state.toolbar.pelican.variant);
  }
}

function renderFilters(test) {
  const choices = providerChoices();
  if (!choices.some(([id]) => id === state.provider)) state.provider = 'all';
  fillSelect($(test + '-provider'), [['all', '全部 Provider'], ...choices], state.provider);
  const search = $(test + '-search');
  if (search && search.value !== state.search) search.value = state.search;
}

function rowHTML(test, a) {
  const expanded = state.expanded[test].has(a.key);
  const selected = state.selections[test].has(a.key);
  const blocker = modelBlocker(a);
  const running = a.running;
  const records = a[RECORD_KEY[test]] || [];
  const apiLabel = a.api === 'openai-responses' ? 'responses' : a.api === 'openai-completions' ? 'completions' : a.api;
  const tags = `<span class="tag">${esc(apiLabel)}</span>` +
    (a.supported ? '' : '<span class="tag warn">不支持</span>');
  const actionButton = running
    ? `<button class="icon-button" type="button" data-cancel="${esc(a.key)}" aria-label="取消测试" data-tip="取消测试">${icon('stop')}</button>`
    : `<button class="icon-button" type="button" data-run="${esc(a.key)}" aria-label="测试此模型" data-tip="${esc(blocker || '测试此模型')}" ${blocker ? 'disabled' : ''}>${icon('play')}</button>`;
  const summary = running
    ? `<span class="progress-note"><span class="spinner"></span>${esc(TEST_LABELS[running.test] || running.test)} ${running.done}/${running.total}${running.cancelling ? ' · 正在取消' : ''}</span>`
    : MODULES[test].summaryHTML(a);
  return `<div class="row${expanded ? ' expanded' : ''}" data-row="${esc(a.key)}">
    <div class="row-main">
      <input type="checkbox" data-select="${esc(a.key)}" aria-label="选择模型 ${esc(a.modelId)}" ${selected ? 'checked' : ''} ${availableModel(a) ? '' : 'disabled'}>
      <div class="cred-id">
        <div class="cred-line"><span class="cred-name masked-target">${esc(a.modelId)}</span>${tags}</div>
        <div class="cred-sub masked-target">${esc(a.providerName)}</div>
      </div>
      <div class="row-actions">
        ${actionButton}
        <button class="icon-button expand-btn" type="button" data-expand="${esc(a.key)}" aria-label="展开历史" ${records.length || running ? '' : 'disabled'}>${icon('chevron-right')}</button>
      </div>
    </div>
    <div class="row-summary">${summary}</div>
    ${expanded ? `<div class="history">${MODULES[test].historyHTML(a)}</div>` : ''}
  </div>`;
}

function hydrate(test, list) {
  if (test === 'candy') {
    const answers = new Map(models().flatMap((m) => m.candies || []).map((r) => [r.id, r]));
    list.querySelectorAll('[data-answer]').forEach((host) => {
      if (host.childElementCount) return;
      const record = answers.get(host.dataset.answer);
      if (record?.answer) host.append(renderAnswer(record.answer));
    });
  }
  if (test === 'pelican') pelican.hydratePreviews(list);
}

function renderRows(test) {
  const list = $(test + '-rows');
  const visible = visibleModels();
  const previous = renderedLists.get(list) || { rows: new Map(), empty: '' };
  if (!visible.length) {
    const message = state.settingsError ? state.settingsError
      : !state.data ? '正在读取模型列表…'
      : '没有符合筛选条件的模型，请在 EnsoCode 设置里配置 provider 与模型。';
    const empty = `<div class="empty">${esc(message)}</div>`;
    if (previous.empty !== empty) list.innerHTML = empty;
    renderedLists.set(list, { rows: new Map(), empty });
    return;
  }
  const rows = new Map(visible.map((a) => {
    const html = rowHTML(test, a);
    const row = previous.rows.get(a.key);
    if (row?.html === html) return [a.key, row];
    return [a.key, { html, node: row ? patch(row.node, rowNode(html)) : rowNode(html) }];
  }));
  renderedLists.set(list, { rows, empty: '' });
  const kept = new Set([...rows.values()].map((row) => row.node));
  let cursor = list.firstChild;
  const dropStale = () => {
    while (cursor && !kept.has(cursor)) {
      const next = cursor.nextSibling;
      cursor.remove();
      cursor = next;
    }
  };
  for (const { node } of rows.values()) {
    dropStale();
    if (node === cursor) cursor = cursor.nextSibling;
    else list.insertBefore(node, cursor);
  }
  dropStale();
  hydrate(test, list);
}

function renderBatch(test) {
  const targets = batchModels(test);
  const visible = visibleModels();
  const selected = visible.filter((m) => state.selections[test].has(m.key));
  const button = $(test + '-run-batch');
  button.innerHTML = `${icon('play')}测试${selected.length ? '所选' : '全部'} (${targets.length})`;
  const blocker = targets.length ? '' : selected.length ? '所选模型均不可测试' : '当前列表没有可测试的模型';
  button.disabled = Boolean(blocker);
  button.dataset.tip = blocker;
  const checkbox = $(test + '-select-all');
  const available = visible.filter(availableModel);
  checkbox.checked = available.length > 0 && available.every((m) => state.selections[test].has(m.key));
  checkbox.indeterminate = selected.length > 0 && !checkbox.checked;
  checkbox.disabled = !available.length && !selected.length;
}

export function render() {
  const connection = $('connection');
  const app = $('app');
  if (state.settingsError) {
    connection.hidden = false;
    $('connection-body').textContent = '插件从 EnsoCode 的 settings.json 读取 provider 与模型目录。请确认应用数据目录可读后重试。';
    $('connection-error').hidden = false;
    $('connection-error').textContent = state.settingsError;
    app.hidden = true;
    return;
  }
  connection.hidden = true;
  app.hidden = false;

  setNotice('storage-error', state.storageError, 'error');
  $('clear-all').disabled = !models().some((m) => TESTS.some((t) => (m[RECORD_KEY[t]] || []).length));

  for (const test of TESTS) {
    const active = state.tab === test;
    $('tab-' + test).setAttribute('aria-selected', String(active));
    $('tab-' + test).tabIndex = active ? 0 : -1;
    $(test + '-panel').hidden = !active;
    fillToolbar(test);
    renderFilters(test);
    renderRows(test);
    renderBatch(test);
  }
}
