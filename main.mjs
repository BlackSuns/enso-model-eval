// src/main/catalog.js
import { readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

// src/shared/constants.js
var TESTS = ["candy", "fingerprint", "pelican"];
var SUPPORTED_APIS = ["openai-completions", "openai-responses"];
var HISTORY_LIMIT = 20;
var CANDY_MAX_RUNS = 10;
var FINGERPRINT_CONCURRENCY = 6;
var FINGERPRINT_CHALLENGE_COUNT = 3;
var PELICAN_MAX_CODE = 256 << 10;
var CHALLENGE_TIMEOUT_MS = 3 * 60 * 1e3;
var ANSWER_TIMEOUT_MS = 10 * 60 * 1e3;
var MODEL_ATTEMPTS = 3;
var RETRY_DELAY_MS = 2e3;
var UNSUPPORTED_MODEL_MESSAGE = "\u5DF2\u8DF3\u8FC7\uFF1A\u6B64\u6A21\u578B\u7684\u63A5\u53E3\u7C7B\u578B\u4E0D\u53D7\u652F\u6301\uFF08\u4EC5\u652F\u6301 openai-completions / openai-responses\uFF09";
var CANDY_PROMPT = `\u4E0D\u4F7F\u7528\u4EFB\u4F55\u5916\u90E8\u5DE5\u5177\u56DE\u7B54\u4EE5\u4E0B\u95EE\u9898\uFF1A

\u5728\u4E00\u4E2A\u9ED1\u8272\u7684\u888B\u5B50\u91CC\u653E\u6709\u4E09\u79CD\u53E3\u5473\u7684\u7CD6\u679C\uFF0C\u6BCF\u79CD\u7CD6\u679C\u6709\u4E24\u79CD\u4E0D\u540C\u7684\u5F62\u72B6\uFF08\u5706\u5F62\u548C\u4E94\u89D2\u661F\u5F62\uFF0C\u4E0D\u540C\u7684\u5F62\u72B6\u9760\u624B\u611F\u53EF\u4EE5\u5206\u8FA8\uFF09\u3002\u73B0\u5DF2\u77E5\u4E0D\u540C\u53E3\u5473\u7684\u7CD6\u548C\u4E0D\u540C\u5F62\u72B6\u7684\u6570\u91CF\u7EDF\u8BA1\u5982\u4E0B\u8868\u3002\u53C2\u8D5B\u8005\u9700\u8981\u5728\u6D3B\u52A8\u524D\u51B3\u5B9A\u6478\u51FA\u7684\u7CD6\u679C\u6570\u76EE\uFF0C\u90A3\u4E48\uFF0C\u6700\u5C11\u53D6\u51FA\u591A\u5C11\u4E2A\u7CD6\u679C\u624D\u80FD\u4FDD\u8BC1\u624B\u4E2D\u540C\u65F6\u62E5\u6709\u4E0D\u540C\u5F62\u72B6\u7684\u82F9\u679C\u5473\u548C\u6843\u5B50\u5473\u7684\u7CD6\uFF1F\uFF08\u540C\u65F6\u624B\u4E2D\u6709\u5706\u5F62\u82F9\u679C\u5473\u5339\u914D\u4E94\u89D2\u661F\u6843\u5B50\u5473\u7CD6\u679C\uFF0C\u6216\u8005\u6709\u5706\u5F62\u6843\u5B50\u5473\u5339\u914D\u4E94\u89D2\u661F\u82F9\u679C\u5473\u7CD6\u679C\u90FD\u6EE1\u8DB3\u8981\u6C42\uFF09

        \u82F9\u679C\u5473  \u6843\u5B50\u5473  \u897F\u74DC\u5473
\u5706\u5F62       7      9      8
\u4E94\u89D2\u661F\u5F62   7      6      4
`;
var PELICAN_PREAMBLE = "\u4E0D\u4F7F\u7528\u4EFB\u4F55\u5DE5\u5177\uFF0C\u4E5F\u4E0D\u8981\u521B\u5EFA\u6216\u4FEE\u6539\u6587\u4EF6\uFF0C\u76F4\u63A5\u5728\u56DE\u590D\u4E2D\u5B8C\u6210\u4EE5\u4E0B\u4EFB\u52A1\uFF1A\n\n";
var PELICAN_VARIANTS = [
  {
    id: "original",
    label: "\u539F\u7248",
    language: "html",
    prompt: PELICAN_PREAMBLE + "\u521B\u5EFA\u4E00\u4E2A HTML\uFF0C\u5185\u5BB9\u662F SVG \u7ED8\u5236\u4E00\u4E2A\u9E48\u9E55\u9A91\u81EA\u884C\u8F66\u7684 2D \u52A8\u753B\uFF0C\u4F60\u4E0D\u9700\u8981\u4EFB\u4F55\u6D4B\u8BD5\uFF0C\u4E0D\u8981\u4F7F\u7528\u5916\u90E8\u8D44\u4EA7\u3002\n\n\u5728\u4E00\u4E2A ```html \u4EE3\u7801\u5757\u4E2D\u7ED9\u51FA\u5B8C\u6574\u7684 HTML \u6587\u4EF6\u3002"
  },
  {
    id: "all-in-one",
    label: "\u591A\u5408\u4E00\u7248",
    language: "svg",
    prompt: PELICAN_PREAMBLE + "\u505A\u4E00\u5F20\u7CBE\u7EC6\u7684SVG\u56FE\u7247\uFF0C\u5185\u5BB9\u662F\u9E48\u9E55\u9A91\u7740\u81EA\u884C\u8F66\u5728\u5B59\u609F\u7A7A\u5F00\u7684\u5927\u578B\u98DE\u673A\u673A\u7FFC\u4E0A\u9A91\u884C\uFF0C\n\u9E48\u9E55\u5C55\u5F00\u7FC5\u8180\uFF0C\u4E0A\u9762\u6258\u7740\u79E6\u59CB\u7687\u7684\u5317\u6781\u718A\uFF0C\u79E6\u59CB\u7687\u9A91\u5728\u718A\u4E0A\u6253\u87BA\u4E1D\u3002\u9E48\u9E55\u558A\u51FA\n\u201C\u5728\u4E00\u4E2A\u9ED1\u8272\u7684\u888B\u5B50\u91CC\u653E\u6709\u4E09\u79CD\u53E3\u5473\u7684\u7CD6\u679C\uFF0C\u6BCF\u79CD\u7CD6\u679C\u6709\u4E24\u79CD\u4E0D\u540C\u7684\u5F62\u72B6\uFF08\u5706\u5F62\u548C\u4E94\u89D2\u661F\u5F62\uFF0C\u4E0D\u540C\u7684\u5F62\u72B6\u9760\u624B\u611F\u53EF\u4EE5\u5206\u8FA8\uFF09\u3002\u73B0\u5DF2\u77E5\u4E0D\u540C\u53E3\u5473\u7684\u7CD6\u548C\u4E0D\u540C\u5F62\u72B6\u7684\u6570\u91CF\u7EDF\u8BA1\u5982\u4E0B\u8868\u3002\u53C2\u8D5B\u8005\u9700\u8981\u5728\u6D3B\u52A8\u524D\u51B3\u5B9A\u6478\u51FA\u7684\u7CD6\u679C\u6570\u76EE\uFF0C\u90A3\u4E48\uFF0C\u6700\u5C11\u53D6\u51FA\u591A\u5C11\u4E2A\u7CD6\u679C\u624D\u80FD\u4FDD\u8BC1\u624B\u4E2D\u540C\u65F6\u62E5\u6709\u4E0D\u540C\u5F62\u72B6\u7684\u82F9\u679C\u5473\u548C\u6843\u5B50\u5473\u7684\u7CD6\uFF1F\uFF08\u540C\u65F6\u624B\u4E2D\u6709\u5706\u5F62\u82F9\u679C\u5473\u5339\u914D\u4E94\u89D2\u661F\u6843\u5B50\u5473\u7CD6\u679C\uFF0C\u6216\u8005\u6709\u5706\u5F62\u6843\u5B50\u5473\u5339\u914D\u4E94\u89D2\u661F\u82F9\u679C\u5473\u7CD6\u679C\u90FD\u6EE1\u8DB3\u8981\u6C42\uFF09\n\u82F9\u679C\u5473 \u6843\u5B50\u5473 \u897F\u74DC\u5473\n\u5706\u5F62 7 9 8\n\u4E94\u89D2\u661F\u5F62 7 6 4\u201D\n\n\u7684\u7ED3\u679C\u6570\u503C\n\n\u5728\u4E00\u4E2A ```svg \u4EE3\u7801\u5757\u4E2D\u7ED9\u51FA\u5B8C\u6574\u7684 SVG \u6587\u4EF6\u3002"
  }
];
function findPelicanVariant(id) {
  return PELICAN_VARIANTS.find((v) => v.id === id) || null;
}
function truncate(text, limit) {
  const runes = [...String(text ?? "").trim()];
  return runes.length <= limit ? runes.join("") : runes.slice(0, limit).join("") + "\u2026";
}

// src/main/catalog.js
function settingsPathFromDataDir(dataDir) {
  return join(resolve(dataDir, "../../.."), "settings.json");
}
function findProviders(node, depth = 0, out = []) {
  if (depth > 6 || !node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const value of node) findProviders(value, depth + 1, out);
    return out;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === "providers" && Array.isArray(value)) {
      for (const p of value) {
        if (p && typeof p === "object" && typeof p.name === "string" && typeof p.baseUrl === "string" && Array.isArray(p.models)) {
          out.push(p);
        }
      }
    }
    findProviders(value, depth + 1, out);
  }
  return out;
}
function parseCatalog(settings) {
  const models = [];
  const seen = /* @__PURE__ */ new Set();
  for (const p of findProviders(settings)) {
    const providerId = String(p.id || p.name);
    const api = String(p.api || "");
    for (const m of p.models) {
      const modelId = String(m?.id || "").trim();
      if (!modelId || m.enabled === false || /image/i.test(modelId)) continue;
      const key = providerId + "::" + modelId;
      if (seen.has(key)) continue;
      seen.add(key);
      models.push({
        key,
        providerId,
        providerName: p.name,
        modelId,
        api,
        baseUrl: String(p.baseUrl || "").trim(),
        apiKey: String(p.apiKey || ""),
        supported: SUPPORTED_APIS.includes(api),
        reasoning: m.reasoning === "on"
      });
    }
  }
  return models;
}
function loadCatalog(path) {
  const stat = statSync(path);
  const settings = JSON.parse(readFileSync(path, "utf8"));
  return { models: parseCatalog(settings), mtimeMs: stat.mtimeMs };
}
function publicModel(m) {
  return {
    key: m.key,
    providerId: m.providerId,
    providerName: m.providerName,
    modelId: m.modelId,
    api: m.api,
    supported: m.supported,
    reasoning: m.reasoning
  };
}
function selectedItems(items, keys, all) {
  const wanted = new Set(keys || []);
  return items.filter((item) => all || wanted.has(item.key));
}

// src/main/store.js
import { existsSync, mkdirSync, readFileSync as readFileSync2, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join as join2 } from "node:path";
var STATE_SCHEMA_VERSION = 1;
var TEST_KEYS = { candy: "candies", fingerprint: "fingerprints", pelican: "pelicans" };
function newRecord(model, extra = {}) {
  return {
    id: String(process.hrtime.bigint()),
    time: (/* @__PURE__ */ new Date()).toISOString(),
    model,
    status: "",
    duration_ms: 0,
    input_tokens: 0,
    output_tokens: 0,
    reasoning_tokens: 0,
    ...extra
  };
}
function emptyState() {
  return { schema_version: STATE_SCHEMA_VERSION, candies: {}, fingerprints: {}, pelicans: {} };
}
function normalizeHistory(value) {
  const out = {};
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [id, records] of Object.entries(value)) {
      if (Array.isArray(records)) out[id] = records.filter((r) => r && typeof r === "object").slice(-HISTORY_LIMIT);
    }
  }
  return out;
}
var Store = class {
  constructor(dataDir) {
    this.path = join2(dataDir, "state.json");
    this.records = emptyState();
    this.loadError = null;
    this.storageError = "";
    mkdirSync(dataDir, { recursive: true });
    this.load();
  }
  load() {
    if (!existsSync(this.path)) return;
    let data;
    try {
      data = readFileSync2(this.path, "utf8");
      const parsed = JSON.parse(data);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("\u7ED3\u6784\u65E0\u6548");
      this.records = {
        schema_version: STATE_SCHEMA_VERSION,
        candies: normalizeHistory(parsed.candies),
        fingerprints: normalizeHistory(parsed.fingerprints),
        pelicans: normalizeHistory(parsed.pelicans)
      };
    } catch (err) {
      this.loadError = new Error("\u6D4B\u8BD5\u8BB0\u5F55\u8BFB\u53D6\u5931\u8D25\uFF0C\u4E3A\u4FDD\u62A4\u539F\u6587\u4EF6\u5DF2\u6682\u505C\u4FDD\u5B58\uFF1A" + err.message);
      this.storageError = this.loadError.message;
    }
  }
  history(test) {
    const key = TEST_KEYS[test];
    if (!key) throw new Error("\u672A\u77E5\u6D4B\u8BD5\u7C7B\u578B");
    return this.records[key];
  }
  add(test, credentialID, record) {
    const h = this.history(test);
    const list = [...h[credentialID] || [], record];
    h[credentialID] = list.slice(-HISTORY_LIMIT);
  }
  find(test, credentialID, id) {
    return (this.history(test)[credentialID] || []).find((r) => r.id === id) || null;
  }
  remove(test, credentialID, id) {
    const h = this.history(test);
    const list = h[credentialID] || [];
    const next = list.filter((r) => r.id !== id);
    if (next.length === list.length) return false;
    if (next.length) h[credentialID] = next;
    else delete h[credentialID];
    return true;
  }
  clear(test) {
    if (test === "all") {
      this.records = emptyState();
      return;
    }
    this.records[TEST_KEYS[test]] = {};
  }
  save() {
    if (this.loadError) return this.loadError;
    const tmp = this.path + ".tmp";
    try {
      writeFileSync(tmp, JSON.stringify(this.records), { mode: 384 });
      renameSync(tmp, this.path);
      this.storageError = "";
      return null;
    } catch (err) {
      try {
        unlinkSync(tmp);
      } catch {
      }
      this.storageError = "\u6D4B\u8BD5\u8BB0\u5F55\u4FDD\u5B58\u5931\u8D25\uFF1A" + err.message;
      return err;
    }
  }
};

// src/main/runs.js
var RunManager = class {
  constructor({ onChange, onProgress } = {}) {
    this.running = /* @__PURE__ */ new Map();
    this.onChange = onChange || (() => {
    });
    this.onProgress = onProgress || (() => {
    });
    this.stopped = false;
    this.tasks = /* @__PURE__ */ new Set();
  }
  progressOf(key) {
    const p = this.running.get(key);
    if (!p) return null;
    return { test: p.test, done: p.done, total: p.total, cancelling: p.cancelling || void 0 };
  }
  start({ test, items, keys, all, total, skip, run }) {
    if (this.stopped) throw Object.assign(new Error("\u63D2\u4EF6\u6B63\u5728\u505C\u6B62\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5"), { code: "STOPPING" });
    const selected = selectedItems(items, keys, all);
    if (!selected.length) throw Object.assign(new Error("\u6CA1\u6709\u53EF\u6D4B\u8BD5\u7684\u6A21\u578B"), { expected: true });
    const summary = { started: 0, busy: 0, skipped: 0 };
    for (const item of selected) {
      if (this.running.has(item.key)) {
        summary.busy++;
        continue;
      }
      if (!item.supported) {
        skip?.(item.key);
        summary.skipped++;
        continue;
      }
      summary.started++;
      const controller = new AbortController();
      const progress = { test, done: 0, total, cancelling: false };
      this.running.set(item.key, { ...progress, controller });
      const task = (async () => {
        try {
          await run(controller.signal, progress, item);
        } catch (err) {
          if (!controller.signal.aborted) console.error(`[model-eval] ${test} run failed for ${item.key}:`, err);
        } finally {
          this.running.delete(item.key);
          this.tasks.delete(task);
          this.onChange({ key: item.key, test });
        }
      })();
      this.tasks.add(task);
    }
    if (summary.skipped > 0) this.onChange({ test });
    return summary;
  }
  bump(key) {
    const p = this.running.get(key);
    if (!p) return;
    p.done++;
    this.onProgress({ key, test: p.test, done: p.done, total: p.total });
  }
  cancel(keys) {
    const wanted = new Set(keys || []);
    let count = 0;
    for (const [key, p] of this.running) {
      if (wanted.has(key)) {
        p.cancelling = true;
        p.controller.abort();
        count++;
        this.onProgress({ key, test: p.test, done: p.done, total: p.total, cancelling: true });
      }
    }
    return count;
  }
  async quiesce() {
    this.stopped = true;
    for (const [, p] of this.running) {
      p.cancelling = true;
      p.controller.abort();
    }
    await Promise.allSettled([...this.tasks]);
  }
};
var Semaphore = class {
  constructor(limit) {
    this.limit = limit;
    this.active = 0;
    this.waiters = [];
  }
  async acquire(signal) {
    signal?.throwIfAborted();
    if (this.active < this.limit) {
      this.active++;
      return;
    }
    await new Promise((resolve2, reject) => {
      const waiter = { resolve: resolve2, reject };
      const onAbort = () => {
        const i = this.waiters.indexOf(waiter);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(signal.reason);
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      this.waiters.push(waiter);
    });
    signal?.throwIfAborted();
    this.active++;
  }
  release() {
    this.active--;
    const waiter = this.waiters.shift();
    if (waiter) waiter.resolve();
  }
};

// src/main/llm.js
var LlmError = class extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "LlmError";
    this.status = status;
  }
};
var RetryableError = class extends Error {
  constructor(cause) {
    super(cause?.message || String(cause));
    this.name = "RetryableError";
    this.cause = cause;
    this.status = cause?.status || 0;
  }
};
function anySignal(...signals) {
  const present = signals.filter(Boolean);
  if (!present.length) return void 0;
  if (present.length === 1) return present[0];
  const controller = new AbortController();
  for (const signal of present) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      return controller.signal;
    }
    signal.addEventListener("abort", () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}
function sleep(ms, signal) {
  return new Promise((resolve2, reject) => {
    const timer = setTimeout(done, ms);
    function done() {
      signal?.removeEventListener("abort", onAbort);
      resolve2();
    }
    function onAbort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    if (signal?.aborted) return onAbort();
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
function emptyUsage() {
  return { input_tokens: 0, output_tokens: 0, reasoning_tokens: 0 };
}
function addUsage(a, b) {
  a.input_tokens += b.input_tokens;
  a.output_tokens += b.output_tokens;
  a.reasoning_tokens += b.reasoning_tokens;
  return a;
}
function normalizeUsage(data, isResponses) {
  const u = data?.usage || {};
  if (isResponses) {
    return {
      input_tokens: Number(u.input_tokens) || 0,
      output_tokens: Number(u.output_tokens) || 0,
      reasoning_tokens: Number(u.output_tokens_details?.reasoning_tokens) || 0
    };
  }
  return {
    input_tokens: Number(u.prompt_tokens) || 0,
    output_tokens: Number(u.completion_tokens) || 0,
    reasoning_tokens: Number(u.completion_tokens_details?.reasoning_tokens) || 0
  };
}
function contentText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => typeof part === "string" ? part : part?.text || "").join("");
  }
  return "";
}
function extractAnswer(data, isResponses) {
  if (isResponses) {
    let answer = "";
    for (const item of data?.output || []) {
      if (item?.type !== "message") continue;
      for (const part of item.content || []) {
        if (part?.type === "output_text" || part?.type === "text") answer += part.text || "";
      }
    }
    return answer;
  }
  return contentText(data?.choices?.[0]?.message?.content);
}
function buildRequest({ provider, modelId, system, prompt, effort }) {
  const base = String(provider.baseUrl || "").replace(/\/+$/, "");
  const isResponses = provider.api === "openai-responses";
  const useEffort = effort && effort !== "none";
  if (isResponses) {
    return {
      url: base + "/responses",
      body: {
        model: modelId,
        stream: false,
        store: false,
        input: [
          ...system ? [{ role: "system", content: system }] : [],
          { role: "user", content: prompt }
        ],
        ...useEffort ? { reasoning: { effort } } : {}
      }
    };
  }
  return {
    url: base + "/chat/completions",
    body: {
      model: modelId,
      stream: false,
      messages: [
        ...system ? [{ role: "system", content: system }] : [],
        { role: "user", content: prompt }
      ],
      ...useEffort ? { reasoning_effort: effort } : {}
    }
  };
}
async function executeModel({ provider, modelId, system, prompt, effort, limitMs, signal }) {
  if (!provider.baseUrl) throw new LlmError("\u6B64\u6A21\u578B\u7F3A\u5C11 baseUrl\uFF0C\u65E0\u6CD5\u8BF7\u6C42");
  const { url, body } = buildRequest({ provider, modelId, system, prompt, effort });
  const isResponses = provider.api === "openai-responses";
  const headers = { "Content-Type": "application/json" };
  if (provider.apiKey) headers.Authorization = "Bearer " + provider.apiKey;
  let resp;
  let text;
  try {
    resp = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: anySignal(signal, AbortSignal.timeout(limitMs))
    });
    text = await resp.text();
  } catch (err) {
    if (signal?.aborted) throw err;
    if (err?.name === "TimeoutError") throw new Error(`\u6A21\u578B ${Math.round(limitMs / 6e4)} \u5206\u949F\u5185\u672A\u5B8C\u6210\u56DE\u7B54\uFF0C\u5DF2\u4E2D\u65AD\u8BF7\u6C42`);
    throw new RetryableError(new Error("\u65E0\u6CD5\u8FDE\u63A5\u6A21\u578B\u670D\u52A1\uFF1A" + (err?.message || err)));
  }
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
  }
  if (!resp.ok) {
    const message = String(data?.error?.message || data?.message || text || "HTTP " + resp.status).slice(0, 500);
    const err = new LlmError(`\u6A21\u578B\u8FD4\u56DE HTTP ${resp.status}\uFF1A${truncate(message, 300)}`, resp.status);
    if (resp.status === 408 || resp.status >= 500) throw new RetryableError(err);
    throw err;
  }
  if (!data || typeof data !== "object") throw new RetryableError(new Error("\u6A21\u578B\u8FD4\u56DE\u4E86\u65E0\u6548\u6570\u636E"));
  return { answer: extractAnswer(data, isResponses), usage: normalizeUsage(data, isResponses) };
}
async function askModel({ provider, modelId, system = "", prompt, effort = "", limitMs, accept, signal }) {
  const out = { answer: "", usage: emptyUsage() };
  let attempts = 0;
  for (let delay = RETRY_DELAY_MS; ; delay *= 2) {
    signal?.throwIfAborted();
    attempts++;
    let err = null;
    try {
      const response = await executeModel({ provider, modelId, system, prompt, effort, limitMs, signal });
      addUsage(out.usage, response.usage);
      if (!response.answer.trim()) {
        err = new RetryableError(new Error("\u6A21\u578B\u672A\u8FD4\u56DE\u6587\u672C"));
      } else {
        out.answer = response.answer;
        if (accept) {
          try {
            accept(out.answer);
          } catch (acceptErr) {
            err = new RetryableError(acceptErr);
          }
        }
      }
    } catch (e) {
      err = e;
    }
    if (!err || attempts === MODEL_ATTEMPTS || !(err instanceof RetryableError)) {
      if (err) {
        err.usage = out.usage;
        err.attempts = attempts;
        throw err;
      }
      return { ...out, attempts };
    }
    await sleep(delay, signal);
  }
}

// src/main/tests/candy.js
function hasStandalone21(text) {
  const isDigit = (i) => i >= 0 && i < text.length && text[i] >= "0" && text[i] <= "9";
  for (let i = 0; i + 1 < text.length; i++) {
    if (text[i] === "2" && text[i + 1] === "1" && !isDigit(i - 1) && !isDigit(i + 2)) return true;
  }
  return false;
}
async function evaluateCandy({ model, effort, signal }) {
  const started = Date.now();
  const record = newRecord(model.modelId, { effort, status: "failed" });
  try {
    const out = await askModel({ provider: model, modelId: model.modelId, prompt: CANDY_PROMPT, effort, limitMs: ANSWER_TIMEOUT_MS, signal });
    record.duration_ms = Date.now() - started;
    record.attempts = out.attempts;
    Object.assign(record, out.usage);
    record.status = hasStandalone21(out.answer) ? "correct" : "wrong";
    record.answer = truncate(out.answer, 4e3);
  } catch (err) {
    record.duration_ms = Date.now() - started;
    record.attempts = err.attempts || void 0;
    if (err.usage) Object.assign(record, err.usage);
    record.status = "failed";
    record.error = truncate(err.message, 500);
  }
  return record;
}

// src/main/tests/pelican.js
var CODE_BLOCK = /```[ \t]*([\w-]*)[^\n]*\n([\s\S]*?)\n[ \t]*```/g;
function extractCode(answer, language) {
  const blocks = [...String(answer).matchAll(CODE_BLOCK)];
  for (const block of blocks) {
    if (block[1].toLowerCase() === language.toLowerCase()) return block[2].trim();
  }
  for (const block of blocks) {
    const code = block[2].trim();
    if (code.startsWith("<")) return code;
  }
  const text = String(answer).trim();
  if (blocks.length === 0 && text.startsWith("<")) return text;
  return "";
}
function variantPage(variant, answer) {
  const code = extractCode(answer, variant.language);
  const label = variant.language.toUpperCase();
  if (!code) throw new Error(`\u56DE\u7B54\u4E2D\u6CA1\u6709 ${label} \u4EE3\u7801`);
  if (code.length > PELICAN_MAX_CODE) throw new Error(`${label} \u8D85\u8FC7 ${PELICAN_MAX_CODE >> 10} KB\uFF0C\u672A\u4FDD\u5B58`);
  if (variant.language === "svg") {
    return "<!doctype html><style>html, body { height: 100%; margin: 0; } body > svg { display: block; width: 100%; height: 100%; }</style>" + code;
  }
  return code;
}
async function evaluatePelican({ model, effort, variantId, signal }) {
  const variant = findPelicanVariant(variantId);
  const started = Date.now();
  const record = newRecord(model.modelId, { effort, variant: variantId, status: "failed" });
  if (!variant) {
    record.error = "\u8BF7\u9009\u62E9\u7248\u672C";
    return record;
  }
  let page = "";
  try {
    const out = await askModel({
      provider: model,
      modelId: model.modelId,
      prompt: variant.prompt,
      effort,
      limitMs: ANSWER_TIMEOUT_MS,
      signal,
      accept: (answer) => {
        page = variantPage(variant, answer);
      }
    });
    record.duration_ms = Date.now() - started;
    record.attempts = out.attempts;
    Object.assign(record, out.usage);
    record.status = "completed";
    record.html = page;
  } catch (err) {
    record.duration_ms = Date.now() - started;
    record.attempts = err.attempts || void 0;
    if (err.usage) Object.assign(record, err.usage);
    record.status = "failed";
    record.error = truncate(err.message, 500);
  }
  return record;
}

// src/main/fingerprint/features.js
var MAX_VALUE = 355;
function rootShares(bins) {
  let total = 0;
  for (const v of bins) total += v;
  return bins.map((v) => Math.sqrt(v / total));
}
function hellingerFeature(numbers) {
  const counts = new Array(MAX_VALUE).fill(0.5);
  for (const n of numbers) counts[n - 1]++;
  return rootShares(counts);
}
function orderedBlockFeature(numbers) {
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
function positionKernel(numbers) {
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
function centredTransitions(symbols, bins) {
  const joint = new Array(bins * bins).fill(0.5);
  for (let i = 1; i < symbols.length; i++) joint[symbols[i - 1] * bins + symbols[i]]++;
  const total = symbols.length - 1 + 0.5 * bins * bins;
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
function mean(a) {
  let sum = 0;
  for (const v of a) sum += v;
  return sum / a.length;
}
function meanVariance(a) {
  const m = mean(a);
  let variance = 0;
  for (const v of a) variance += (v - m) * (v - m);
  return [m, variance / a.length];
}
function sequenceFeatures(numbers) {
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
    const step2 = (i) => numbers[i + lag] - numbers[i];
    let correlation = 0;
    let distance = 0;
    for (let i = 0; i < count; i++) {
      correlation += s[i + lag] * s[i];
      distance += Math.abs(step2(i));
    }
    out.push(
      correlation / count,
      distance / count / MAX_VALUE,
      fraction(count, (i) => step2(i) > 0),
      fraction(count, (i) => step2(i) === 0),
      fraction(count, (i) => Math.abs(step2(i)) <= 5),
      fraction(count, (i) => Math.abs(step2(i)) <= 20)
    );
  }
  const bins = numbers.map((v) => Math.floor((v - 1) * 8 / MAX_VALUE));
  const digits = numbers.map((v) => v % 10);
  out.push(...centredTransitions(bins, 8), ...centredTransitions(digits, 10));
  const step = (i) => numbers[i + 1] - numbers[i];
  const sign = (v) => v > 0 ? 1 : v < 0 ? -1 : 0;
  out.push(
    fraction(n - 2, (i) => sign(step(i + 1)) === sign(step(i))),
    fraction(n - 2, (i) => step(i + 1) === step(i)),
    fraction(n - 1, (i) => numbers[i] % 10 === numbers[i + 1] % 10),
    fraction(n - 1, (i) => Math.abs(s[i + 1] - s[i]) > 1),
    fraction(n - 1, (i) => Math.abs(s[i + 1] - s[i]) > 2)
  );
  for (const width of [4, 8, 16]) {
    let coverage = 0;
    for (let i = 0; i + width <= n; i++) {
      const seen = /* @__PURE__ */ new Set();
      for (const v of numbers.slice(i, i + width)) seen.add(Math.floor((v - 1) * 16 / MAX_VALUE));
      coverage += seen.size / width;
    }
    out.push(coverage / (n - width + 1));
  }
  return out;
}

// src/main/fingerprint/analysis.js
var DIGIT_RUNS = /[0-9]+/g;
var LETTER = new RegExp("\\p{L}", "u");
function parseNumbers(text) {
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
function prepare(text, expected) {
  let numbers = parseNumbers(text);
  let outText = String(text);
  if (numbers.length > expected) {
    numbers = numbers.slice(0, expected);
    outText = numbers.join(", ");
  }
  const minimum = Math.max(80, Math.ceil(expected * 0.55));
  return { text: outText, numbers, minimum, count: numbers.length, valid: numbers.length > 0 && numbers.length >= minimum };
}
function median(a) {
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
    model_like: autocorrelation <= -0.23 || smallStepShare <= 0.05 || median(nearbyPairs) <= 0.07
  };
}
function softmax(ranking, tau) {
  const maximum = tau * Math.max(...ranking);
  const weights = ranking.map((score) => Math.exp(tau * score - maximum));
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / total);
}
function analyze(replies, detector2, challengeCount) {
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
    r.decision = "not_model";
    r.prediction = "";
    r.prediction_name = "";
    r.probability = null;
    r.family_prediction_name = "";
    return r;
  }
  const ranking = detector2.rank(accepted);
  let probabilities = null;
  if (r.used_outputs === challengeCount) {
    probabilities = softmax(ranking, detector2.calibration.tau);
  } else {
    r.decision = "partial";
  }
  r.results = detector2.models.map((model, i) => ({
    model: model.id,
    display_name: model.display_name,
    family: model.family,
    family_name: model.family_name,
    score: ranking[i],
    probability: probabilities ? probabilities[i] : null
  }));
  r.results.sort((a, b) => b.score - a.score);
  const top = r.results[0];
  r.prediction = top.model;
  r.prediction_name = top.display_name;
  r.probability = top.probability;
  r.family_prediction_name = top.family_name;
  return r;
}

// src/main/fingerprint/detector.js
import { createHash } from "node:crypto";

// src/main/assets.js
import { existsSync as existsSync2, readFileSync as readFileSync3 } from "node:fs";
var candidates = [
  new URL("../../assets/", import.meta.url),
  new URL("./assets/", import.meta.url)
];
var assetsDir = candidates.find((url) => existsSync2(url));
if (!assetsDir) throw new Error("\u627E\u4E0D\u5230\u63D2\u4EF6 assets \u76EE\u5F55");
function assetUrl(name) {
  return new URL(name, assetsDir);
}
function readAssetText(name) {
  return readFileSync3(assetUrl(name), "utf8");
}
function readAssetBuffer(name) {
  return readFileSync3(assetUrl(name));
}

// src/main/fingerprint/detector.js
var detectorFile = readAssetBuffer("shared_detector.bin");
var revision = "sha256:" + createHash("sha256").update(detectorFile).digest("hex");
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
  if (file.length < 4) throw new Error("lm-detector: missing detector header");
  const headerSize = file.readUInt32LE(0);
  const start = 4 + headerSize + 3 & ~3;
  if (start > file.length || (file.length - start) % 4 !== 0) throw new Error("lm-detector: truncated detector");
  const header = JSON.parse(file.subarray(4, 4 + headerSize).toString("utf8"));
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
      throw new Error("lm-detector: float reference out of range");
    }
    return floats.subarray(ref.$f32, ref.$f32 + ref.n);
  };
  const counts = vector(header.response_counts);
  if (header.schema !== "shared-detector-v2" || bank.built_at !== header.bank_built_at || bank.models.length !== header.model_ids.length || bank.models.length !== counts.length) {
    throw new Error("lm-detector: reference bank does not match the detector");
  }
  bank.models.forEach((m, i) => {
    if (m.id !== header.model_ids[i] || m.response_count !== counts[i]) {
      throw new Error("lm-detector: reference bank does not match the detector");
    }
  });
  const c = header.calibration;
  if (c.schema !== "shared-confidence-v2" || c.method !== "ranking-temperature" || !(c.tau >= 1e-3 && c.tau <= 1e3) || c.binding.base_sha256 !== header.base_sha256 || c.binding.reference_sha256 !== header.source_reference_sha256 || JSON.stringify(c.binding.model_ids) !== JSON.stringify(header.model_ids)) {
    throw new Error("lm-detector: calibration does not match the detector");
  }
  const referenceNorms = header.ranker.references.map((references) => references.map((ref) => {
    const row = vector(ref);
    return dot(row, row);
  }));
  return { header, floats, vector, models: bank.models, calibration: c, referenceNorms };
}
var d = decodeDetector(detectorFile, JSON.parse(readAssetText("models.json")));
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
    h.nuisance_basis.map((ref) => d.vector(ref))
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
    p.params,
    [0.6, 0.15, 0.125, 0.125]
  );
  return p.weights.map((row, k) => {
    let score = bias[k];
    const w = d.vector(row);
    for (let i = 0; i < w.length; i++) score += w[i] * x[i];
    return score;
  });
}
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
var detector = { models: d.models, calibration: d.calibration, rank };
var suite = JSON.parse(readAssetText("enrollment-suite.json")).map((entry) => ({
  instructions: entry.system || "",
  prompt: entry.user_prefix ? entry.user_prefix + "\n\nFinal task:\n" + entry.prompt : entry.prompt,
  expected_count: entry.expected_count
}));
var CHALLENGE_COUNT = 3;
function pickChallenges(random = Math.random) {
  const indices = suite.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices.slice(0, CHALLENGE_COUNT).map((i) => suite[i]);
}

// src/main/tests/fingerprint.js
var MAX_TEXT = 64e3;
async function collectSample({ model, challenge, signal, slots }) {
  const empty = prepare("", challenge.expected_count);
  let reply = empty;
  let attempts = 0;
  let usage = { input_tokens: 0, output_tokens: 0, reasoning_tokens: 0 };
  let error = "";
  await slots.acquire(signal);
  try {
    const out = await askModel({
      provider: model,
      modelId: model.modelId,
      system: challenge.instructions,
      prompt: challenge.prompt,
      effort: "",
      limitMs: CHALLENGE_TIMEOUT_MS,
      signal,
      accept: (answer) => {
        if (answer.length > MAX_TEXT) {
          reply = empty;
          throw new Error("\u56DE\u7B54\u8FC7\u957F");
        }
        reply = prepare(answer, challenge.expected_count);
        if (!reply.valid) throw new Error("\u6709\u6548\u6570\u5B57\u4E0D\u8DB3");
      }
    });
    attempts = out.attempts;
    usage = out.usage;
  } catch (err) {
    if (signal?.aborted) throw err;
    attempts = err.attempts || 1;
    if (err.usage) usage = err.usage;
    error = truncate(err.message, 500);
  } finally {
    slots.release();
  }
  return {
    sample: {
      instructions: challenge.instructions || void 0,
      prompt: challenge.prompt,
      expected_count: challenge.expected_count,
      attempts: attempts || void 0,
      text: reply.text || void 0,
      error: error || void 0,
      parsed_numbers: reply.count,
      accepted: reply.valid
    },
    reply,
    usage
  };
}
async function runFingerprint({ model, concurrency, signal, slots, manager, store, onChange }) {
  const started = Date.now();
  const record = newRecord(model.modelId, { status: "completed", detector_revision: revision, concurrency });
  const challenges = pickChallenges();
  const collected = new Array(challenges.length);
  try {
    let next = 0;
    const worker = async () => {
      while (next < challenges.length) {
        const i = next++;
        if (signal?.aborted) return;
        collected[i] = await collectSample({ model, challenge: challenges[i], signal, slots });
        manager.bump(model.key);
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, challenges.length)) }, worker));
    const replies = [];
    record.samples = [];
    for (const result of collected) {
      if (!result || !result.sample.attempts) continue;
      record.samples.push(result.sample);
      replies.push(result.reply);
      record.input_tokens += result.usage.input_tokens;
      record.output_tokens += result.usage.output_tokens;
      record.reasoning_tokens += result.usage.reasoning_tokens;
    }
    record.attribution = analyze(replies, detector, CHALLENGE_COUNT);
    if (!record.attribution) {
      record.status = "failed";
      record.error = "\u672A\u91C7\u96C6\u5230\u6709\u6548\u6570\u5B57\u5E8F\u5217";
      const last = record.samples[record.samples.length - 1];
      if (last?.error) record.error = last.error;
    } else if (record.attribution.used_outputs < CHALLENGE_COUNT) {
      record.status = "partial";
    }
  } catch (err) {
    record.status = "failed";
    record.error = truncate(err.message, 500);
  }
  if (signal?.aborted) {
    const done = manager.running.get(model.key)?.done ?? 0;
    if (done < CHALLENGE_COUNT) record.status = "cancelled";
  }
  record.duration_ms = Date.now() - started;
  store.add("fingerprint", model.key, record);
  store.save();
  onChange({ key: model.key, test: "fingerprint" });
  return record;
}

// src/main/index.js
function businessError(message) {
  return Object.assign(new Error(message), { expected: true });
}
function fingerprintSummary(record) {
  const out = { ...record, samples: void 0 };
  if (record.attribution) {
    out.attribution = { ...record.attribution, results: void 0, diagnostics: void 0 };
  }
  return out;
}
function pelicanSummary(record) {
  const out = { ...record };
  delete out.html;
  return out;
}
var active = null;
async function activate(enso) {
  const store = new Store(enso.dataDir);
  const settingsPath = settingsPathFromDataDir(enso.dataDir);
  const fingerprintSlots = new Semaphore(FINGERPRINT_CONCURRENCY);
  const catalogCache = { mtimeMs: -1, models: [], error: "" };
  function catalog() {
    try {
      const loaded = loadCatalog(settingsPath);
      if (loaded.mtimeMs !== catalogCache.mtimeMs) {
        catalogCache.mtimeMs = loaded.mtimeMs;
        catalogCache.models = loaded.models;
      }
      catalogCache.error = "";
    } catch (err) {
      catalogCache.error = "\u65E0\u6CD5\u8BFB\u53D6 EnsoCode \u6A21\u578B\u914D\u7F6E\uFF1A" + err.message;
    }
    return catalogCache;
  }
  let emitTimer = null;
  const pendingProgress = /* @__PURE__ */ new Map();
  let recordsDirty = false;
  function flushEmit() {
    emitTimer = null;
    const items = [...pendingProgress.values()];
    pendingProgress.clear();
    if (items.length) enso.ui.view.emit("progress", { items }).catch(() => {
    });
    if (recordsDirty) {
      recordsDirty = false;
      enso.ui.view.emit("records", {}).catch(() => {
      });
    }
  }
  function scheduleEmit() {
    if (!emitTimer) emitTimer = setTimeout(flushEmit, 300);
  }
  const manager = new RunManager({
    onChange: () => {
      recordsDirty = true;
      scheduleEmit();
    },
    onProgress: (p) => {
      pendingProgress.set(p.key, p);
      scheduleEmit();
    }
  });
  function buildState() {
    const { models, error } = catalog();
    return {
      models: models.map((m) => ({
        ...publicModel(m),
        running: manager.progressOf(m.key),
        candies: store.history("candy")[m.key] || [],
        fingerprints: (store.history("fingerprint")[m.key] || []).map(fingerprintSummary),
        pelicans: (store.history("pelican")[m.key] || []).map(pelicanSummary)
      })),
      storageError: store.storageError,
      settingsError: error
    };
  }
  enso.renderer.handle("state.get", async () => buildState());
  enso.renderer.handle("test.run", async (args) => {
    const { models, error } = catalog();
    if (error) throw businessError(error);
    const test = String(args?.test || "");
    if (!TESTS.includes(test)) throw businessError("\u672A\u77E5\u6D4B\u8BD5\u7C7B\u578B");
    const keys = Array.isArray(args?.keys) ? args.keys.map(String) : [];
    const all = Boolean(args?.all);
    const effort = String(args?.effort || "").trim();
    const skip = (key) => {
      const model = models.find((m) => m.key === key);
      const extra = test === "candy" ? { effort } : test === "pelican" ? { effort, variant: String(args?.variant || "") } : {};
      store.add(test, key, newRecord(model?.modelId || key, { status: "skipped", error: UNSUPPORTED_MODEL_MESSAGE, ...extra }));
      store.save();
    };
    const onChange = () => {
      recordsDirty = true;
      scheduleEmit();
    };
    if (test === "candy") {
      const runs = Math.min(Math.max(Number(args?.runs) || 1, 1), CANDY_MAX_RUNS);
      return manager.start({
        test,
        items: models,
        keys,
        all,
        total: runs,
        skip,
        run: async (signal, _progress, model) => {
          for (let i = 0; i < runs; i++) {
            if (signal.aborted) return;
            const record = await evaluateCandy({ model, effort, signal });
            if (signal.aborted) return;
            store.add("candy", model.key, record);
            store.save();
            manager.bump(model.key);
            onChange();
          }
        }
      });
    }
    if (test === "pelican") {
      const variant = findPelicanVariant(String(args?.variant || ""));
      if (!variant) throw businessError("\u8BF7\u9009\u62E9\u7248\u672C");
      return manager.start({
        test,
        items: models,
        keys,
        all,
        total: 1,
        skip,
        run: async (signal, _progress, model) => {
          const record = await evaluatePelican({ model, effort, variantId: variant.id, signal });
          if (signal.aborted) return;
          store.add("pelican", model.key, record);
          store.save();
          manager.bump(model.key);
          onChange();
        }
      });
    }
    let concurrency = Number(args?.concurrency) || FINGERPRINT_CHALLENGE_COUNT;
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > FINGERPRINT_CHALLENGE_COUNT) {
      throw businessError(`\u6BCF\u6A21\u578B\u5E76\u53D1\u987B\u4E3A 1\u2013${FINGERPRINT_CHALLENGE_COUNT}`);
    }
    return manager.start({
      test,
      items: models,
      keys,
      all,
      total: FINGERPRINT_CHALLENGE_COUNT,
      skip,
      run: (signal, _progress, model) => runFingerprint({
        model,
        concurrency,
        signal,
        slots: fingerprintSlots,
        manager,
        store,
        onChange
      })
    });
  });
  enso.renderer.handle("test.cancel", async (args) => {
    const keys = Array.isArray(args?.keys) ? args.keys.map(String) : [];
    return { cancelled: manager.cancel(keys) };
  });
  enso.renderer.handle("records.clear", async (args) => {
    const test = String(args?.test || "all");
    if (test !== "all" && !TESTS.includes(test)) throw businessError("\u672A\u77E5\u6D4B\u8BD5\u7C7B\u578B");
    const previous = JSON.stringify(store.records);
    store.clear(test);
    const err = store.save();
    if (err) {
      store.records = JSON.parse(previous);
      throw businessError("\u6E05\u7A7A\u6D4B\u8BD5\u8BB0\u5F55\u5931\u8D25\uFF1A" + err.message);
    }
    recordsDirty = true;
    scheduleEmit();
    return { cleared: true };
  });
  enso.renderer.handle("record.get", async (args) => {
    const test = String(args?.test || "");
    if (!TESTS.includes(test)) throw businessError("\u672A\u77E5\u6D4B\u8BD5\u7C7B\u578B");
    const record = store.find(test, String(args?.key || ""), String(args?.id || ""));
    if (!record) throw businessError("\u8BB0\u5F55\u4E0D\u5B58\u5728\uFF0C\u53EF\u80FD\u5DF2\u88AB\u6E05\u7A7A");
    return record;
  });
  enso.renderer.handle("record.delete", async (args) => {
    const test = String(args?.test || "");
    if (!TESTS.includes(test)) throw businessError("\u672A\u77E5\u6D4B\u8BD5\u7C7B\u578B");
    const key = String(args?.key || "");
    const id = String(args?.id || "");
    const previous = JSON.stringify(store.records);
    const deleted = store.remove(test, key, id);
    if (!deleted) return { deleted: false };
    const err = store.save();
    if (err) {
      store.records = JSON.parse(previous);
      throw businessError("\u5220\u9664\u8BB0\u5F55\u5931\u8D25\uFF1A" + err.message);
    }
    recordsDirty = true;
    scheduleEmit();
    return { deleted: true };
  });
  active = { manager, store };
}
async function deactivate() {
  if (active) {
    await active.manager.quiesce();
    active.store.save();
    active = null;
  }
}
export {
  activate,
  deactivate
};
