// 指纹检测：归因摘要、一致性判定与详情（采样、排名、概率、序列诊断）。
import { esc, fmtDate, fmtDuration, fmtTokens, timeAgo, openOverlay, icon, flash } from './components.js';
import { statusMark, FP_DECISIONS } from './marks.js';
import { state, enso } from './state.js';
import { fingerprintModelID } from '../shared/constants.js';

function verdict(a, r) {
  if (!r) return '<span class="summary-item">—</span>';
  if (r.status === 'failed' || r.status === 'skipped' || r.status === 'cancelled') {
    return `<span class="summary-item">${esc(r.error || FP_DECISIONS[r.status] || r.status)}</span>`;
  }
  const att = r.attribution;
  if (!att) return '<span class="summary-item">—</span>';
  if (att.decision === 'not_model') return `<span class="summary-item"><span class="tag warn">${esc(FP_DECISIONS.not_model)}</span></span>`;
  const consistent = att.prediction && fingerprintModelID(a.modelId) === fingerprintModelID(att.prediction);
  const prob = att.probability != null ? `<span class="tag info">${(att.probability * 100).toFixed(1)}%</span>` : '';
  return `<span class="summary-item"><b>${esc(att.prediction_name || att.prediction)}</b>${prob}
    ${consistent ? '<span class="tag ok">与所测一致</span>' : ''}
    ${att.decision === 'partial' ? `<span class="tag warn">${esc(FP_DECISIONS.partial)}</span>` : ''}</span>`;
}

export function summaryHTML(a) {
  const records = a.fingerprints || [];
  const latest = records[records.length - 1];
  return `
    ${latest ? statusMark('fingerprint', latest.status) : '<i class="mark neutral"></i>'}
    ${verdict(a, latest)}
    ${latest ? `<span class="summary-item"><span class="label">时间</span><span class="mono">${esc(timeAgo(latest.time))}</span></span>` : ''}`;
}

export function historyHTML(a) {
  const records = [...(a.fingerprints || [])].reverse();
  if (!records.length) return '<div class="empty">暂无记录</div>';
  return records.map((r) => `
    <div class="history-item">
      <div class="history-head">
        ${statusMark('fingerprint', r.status)}
        <span class="time mono">${esc(fmtDate(r.time))}</span>
        ${r.attribution?.prediction ? `<span class="meta">${esc(r.attribution.prediction_name || r.attribution.prediction)}</span>` : ''}
        <span class="grow"></span>
        ${r.duration_ms ? `<span class="meta mono">${esc(fmtDuration(r.duration_ms))}</span>` : ''}
        <button class="btn ghost" type="button" data-fp-detail="${esc(r.id)}" data-key="${esc(a.key)}">详情</button>
        <button class="icon-button record-delete" type="button" data-delete="${esc(r.id)}" data-key="${esc(a.key)}" aria-label="删除这条记录" data-tip="删除这条记录">${icon('trash-2')}</button>
      </div>
      ${r.error ? `<div class="history-body"><div class="error-text">${esc(r.error)}</div></div>` : ''}
    </div>`).join('');
}

function pct(value) {
  return value == null ? '' : (value * 100).toFixed(1) + '%';
}

export async function openDetail(key, id) {
  let record = state.fpCache.get(key + ':' + id);
  if (!record) {
    try {
      record = await enso.call('record.get', { test: 'fingerprint', key, id });
      state.fpCache.set(key + ':' + id, record);
    } catch (err) {
      flash('读取指纹详情失败：' + err.message, 'error');
      return;
    }
  }
  const att = record.attribution;
  const body = document.createElement('div');
  body.className = 'fp-summary';
  const top = att?.results?.[0];
  body.innerHTML = `
    <div class="fp-verdict">
      ${statusMark('fingerprint', record.status)}
      ${att?.decision === 'not_model'
        ? `<span class="tag warn">${esc(FP_DECISIONS.not_model)}</span><span>相邻数字的变化方式不像语言模型，未生成排名。</span>`
        : top ? `<b>${esc(top.display_name || top.model)}</b>
          ${att.probability != null ? `<span class="tag info">${pct(att.probability)}</span>` : ''}
          <span class="meta">${esc(att.family_prediction_name || '')}</span>
          ${att.decision === 'partial' ? `<span class="tag warn">部分有效（${att.used_outputs}/3）</span>` : ''}`
        : `<span>${esc(record.error || '无归因结果')}</span>`}
    </div>
    <div class="fp-diag mono">${esc(record.model)} · ${esc(fmtDate(record.time))} · ${esc(fmtDuration(record.duration_ms))}
      ${fmtTokens(record) ? ' · Token ' + esc(fmtTokens(record)) : ''} · 参考库 ${esc((record.detector_revision || '').slice(0, 19))}</div>
    ${att?.results?.length ? `<table class="fp-table"><thead><tr><th>模型</th><th>家族</th><th>得分</th><th>归因概率</th></tr></thead><tbody>
      ${att.results.slice(0, 12).map((c) => `<tr>
        <td>${esc(c.display_name || c.model)}</td>
        <td>${esc(c.family_name || c.family)}</td>
        <td class="mono">${c.score.toFixed(3)}</td>
        <td class="fp-bar"><span class="bar" style="width:${c.probability != null ? Math.max(2, c.probability * 100) : 0}%"></span><span class="val">${pct(c.probability) || '—'}</span></td>
      </tr>`).join('')}
    </tbody></table>` : ''}
    ${att?.sequence ? `<div class="fp-diag">序列诊断：lag-1 自相关 ${att.sequence.autocorrelation.toFixed(3)} · 小步长占比 ${(att.sequence.small_step_share * 100).toFixed(1)}% · ${att.sequence.model_like ? '似模型' : '不像模型'}</div>` : ''}
    ${(record.samples || []).map((s, i) => `<details class="fp-sample">
      <summary>${icon('chevron-right')} 挑战 ${i + 1} · 解析 ${s.parsed_numbers} 个数字 · ${s.accepted ? '有效' : '无效'}${s.attempts > 1 ? ` · 重试 ${s.attempts - 1} 次` : ''}</summary>
      <div class="sample-body">
        ${s.error ? `<div class="error-text">${esc(s.error)}</div>` : ''}
        <pre class="mono">${esc(s.text || '（无回答）')}</pre>
      </div>
    </details>`).join('')}`;
  openOverlay({ title: '指纹检测详情', body, wide: true });
}
