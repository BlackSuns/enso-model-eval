// 侧栏页面入口：主题、标签页、工具栏、事件订阅与轮询。
import './temml-local.css';
import './style.css';
import { $, esc, icon, hydrateIcons, initTips, flash, copyText } from './components.js';
import {
  enso, state, savePref, reload, onUpdate, notify, models, applyProgress,
  visibleModels, availableModel,
} from './state.js';
import { render } from './render.js';
import { runTest, runBatch, cancelTest, clearRecords, deleteRecord } from './actions.js';
import { openDetail } from './fingerprint.js';
import { openPreview } from './pelican.js';
import { TESTS, CANDY_PROMPT, PELICAN_VARIANTS, findPelicanVariant } from '../shared/constants.js';

/* 主题 */
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
}
applyTheme(enso.theme);
enso.onTheme(applyTheme);

/* 静态内容 */
hydrateIcons();
initTips();
$('candy-prompt').textContent = CANDY_PROMPT;
const promptVariant = $('pelican-prompt-variant');
promptVariant.innerHTML = PELICAN_VARIANTS.map((v) => `<option value="${esc(v.id)}">${esc(v.label)}</option>`).join('');
function fillPelicanPrompt() {
  $('pelican-prompt').textContent = findPelicanVariant(promptVariant.value)?.prompt || '';
}
promptVariant.value = PELICAN_VARIANTS[0].id;
fillPelicanPrompt();
promptVariant.addEventListener('change', fillPelicanPrompt);

for (const id of ['clear-all', 'refresh', 'mask']) {
  $(id).innerHTML = icon(id === 'clear-all' ? 'trash-2' : id === 'refresh' ? 'rotate-cw' : 'eye-off');
}
for (const test of TESTS) {
  $(test + '-clear').innerHTML = icon('trash-2');
}
document.querySelectorAll('.copy-btn').forEach((button) => { button.innerHTML = icon('copy'); });

/* 脱敏 */
function applyMask() {
  document.body.classList.toggle('masked', state.masked);
  const button = $('mask');
  button.setAttribute('aria-pressed', String(state.masked));
  button.innerHTML = icon(state.masked ? 'eye' : 'eye-off');
  button.dataset.tip = state.masked ? '取消脱敏' : '脱敏';
}
applyMask();
$('mask').addEventListener('click', () => {
  state.masked = !state.masked;
  savePref('masked', state.masked);
  applyMask();
});

/* 标签页 */
function switchTab(name) {
  state.tab = name;
  savePref('tab', name);
  notify();
}
for (const name of TESTS) {
  $('tab-' + name).addEventListener('click', () => switchTab(name));
  $('tab-' + name).addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === 'Home' ? TESTS[0] : e.key === 'End' ? TESTS[TESTS.length - 1]
      : TESTS[(TESTS.indexOf(name) + (e.key === 'ArrowRight' ? 1 : -1) + TESTS.length) % TESTS.length];
    switchTab(next);
    $('tab-' + next).focus();
  });
}

/* 工具栏与筛选 */
const TOOLBAR_FIELDS = {
  'candy-effort': ['candy', 'effort'], 'candy-runs': ['candy', 'runs'],
  'fingerprint-concurrency': ['fingerprint', 'concurrency'],
  'pelican-effort': ['pelican', 'effort'], 'pelican-variant': ['pelican', 'variant'],
};

document.addEventListener('change', (e) => {
  const t = e.target;
  const test = t.closest?.('.credentials')?.dataset.test;
  if (t.dataset?.select && test) {
    if (t.checked) state.selections[test].add(t.dataset.select);
    else state.selections[test].delete(t.dataset.select);
    notify();
    return;
  }
  if (t.id?.endsWith('-select-all') && test) {
    for (const m of visibleModels()) {
      if (!t.checked) state.selections[test].delete(m.key);
      else if (availableModel(m)) state.selections[test].add(m.key);
    }
    notify();
    return;
  }
  if (t.id?.endsWith('-provider')) {
    state.provider = t.value;
    savePref('filter.provider', t.value);
    notify();
    return;
  }
  const field = TOOLBAR_FIELDS[t.id];
  if (field) {
    const [testName, key] = field;
    const value = t.type === 'number' ? t.valueAsNumber : t.value;
    state.toolbar[testName][key] = value;
    savePref(t.id, value);
    notify();
  }
});

/* 模型搜索：逐键实时过滤 */
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id?.endsWith('-search')) {
    state.search = t.value;
    notify();
  }
});

/* 行内操作 */
document.addEventListener('click', (e) => {
  const t = e.target;
  const test = t.closest?.('.credentials')?.dataset.test;
  const run = t.closest?.('[data-run]');
  if (run && test) return runTest(test, [run.dataset.run]);
  const cancel = t.closest?.('[data-cancel]');
  if (cancel) return cancelTest([cancel.dataset.cancel]);
  const expand = t.closest?.('[data-expand]');
  if (expand && test) {
    const key = expand.dataset.expand;
    if (state.expanded[test].has(key)) state.expanded[test].delete(key);
    else state.expanded[test].add(key);
    notify();
    return;
  }
  const pelicanOpen = t.closest?.('[data-pelican-open]');
  if (pelicanOpen) return openPreview(pelicanOpen.dataset.key, pelicanOpen.dataset.pelicanOpen);
  const del = t.closest?.('[data-delete]');
  if (del && test) return deleteRecord(test, del.dataset.key, del.dataset.delete);
  const fpDetail = t.closest?.('[data-fp-detail]');
  if (fpDetail) return openDetail(fpDetail.dataset.key, fpDetail.dataset.fpDetail);
  const copy = t.closest?.('[data-copy]');
  if (copy) {
    copyText($(copy.dataset.copy)?.textContent || '').then((ok) => flash(ok ? '已复制到剪贴板' : '复制失败', ok ? 'success' : 'error', 2500));
  }
});

/* 批量与清空 */
for (const test of TESTS) {
  $(test + '-toolbar').addEventListener('submit', (e) => {
    e.preventDefault();
    runBatch(test);
  });
  $(test + '-clear').addEventListener('click', () => clearRecords(test));
}
$('clear-all').addEventListener('click', () => clearRecords('all'));

/* 刷新与重试 */
$('refresh').addEventListener('click', async () => {
  const button = $('refresh');
  button.setAttribute('aria-busy', 'true');
  button.disabled = true;
  try {
    await reload();
  } finally {
    button.setAttribute('aria-busy', 'false');
    button.disabled = false;
  }
});
$('connection-retry').addEventListener('click', () => reload());

/* 事件与轮询 */
enso.on('progress', (data) => applyProgress(data?.items));
let recordsTimer = 0;
enso.on('records', () => {
  clearTimeout(recordsTimer);
  recordsTimer = setTimeout(reload, 250);
});

let pollTimer = 0;
function schedulePoll() {
  clearTimeout(pollTimer);
  const busy = models().some((m) => m.running);
  pollTimer = setTimeout(async () => {
    await reload();
    schedulePoll();
  }, busy ? 2500 : 20000);
}

onUpdate(render);
render();
reload().then(schedulePoll);
