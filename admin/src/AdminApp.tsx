import {
  BrainCircuit,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Save,
  ScanLine,
  Server,
  Sparkles,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  fetchHealth,
  fetchOllamaModels,
  fetchOcrStatus,
  fetchSettings,
  formatBytes,
  saveSettings,
  testInterpret,
  type AssistantSettings,
  type HealthResult,
  type InterpretResult,
  type OllamaModelInfo,
  type OcrStatus,
} from "./api";

const PAGES = [
  "welcome",
  "scan",
  "review",
  "confirm",
  "complete",
  "language",
  "help",
  "accessibility",
] as const;

const LOCALES = [
  { value: "zh-Hant", label: "繁體中文" },
  { value: "en", label: "English" },
  { value: "ja", label: "日本語" },
] as const;

type FormState = Omit<AssistantSettings, "updatedAt">;

function toForm(settings: AssistantSettings): FormState {
  return {
    enabled: settings.enabled,
    ollamaBaseUrl: settings.ollamaBaseUrl,
    model: settings.model,
    temperature: settings.temperature,
    numPredict: settings.numPredict,
    systemPrompt: settings.systemPrompt,
  };
}

function isLikelyEmbedModel(name: string): boolean {
  return /embed|nomic-embed|bge-|e5-|minilm/i.test(name);
}

function formFingerprint(form: FormState): string {
  return JSON.stringify({
    enabled: form.enabled,
    ollamaBaseUrl: form.ollamaBaseUrl,
    model: form.model,
    temperature: form.temperature,
    numPredict: form.numPredict,
    systemPrompt: form.systemPrompt,
  });
}

export function AdminApp() {
  const [form, setForm] = useState<FormState | null>(null);
  const [savedForm, setSavedForm] = useState<FormState | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthResult | null>(null);
  const [ocrStatus, setOcrStatus] = useState<OcrStatus | null>(null);
  const [models, setModels] = useState<OllamaModelInfo[]>([]);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [testText, setTestText] = useState("開始報到");
  const [testLocale, setTestLocale] = useState("zh-Hant");
  const [testPage, setTestPage] = useState("welcome");
  const [testResult, setTestResult] = useState<InterpretResult | null>(null);
  const [testing, setTesting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [settings, healthResult, ocrStatusResult] = await Promise.all([
        fetchSettings(),
        fetchHealth().catch(() => null),
        fetchOcrStatus().catch(() => null),
      ]);
      const nextForm = toForm(settings);
      setForm(nextForm);
      setSavedForm(nextForm);
      setSavedAt(settings.updatedAt);
      setHealth(healthResult);
      setOcrStatus(ocrStatusResult);

      try {
        const listed = await fetchOllamaModels(settings.ollamaBaseUrl);
        setModels(listed.models);
        setModelsError(null);
      } catch (e) {
        setModels([]);
        setModelsError(e instanceof Error ? e.message : String(e));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const refreshModels = async () => {
    if (!form) return;
    setRefreshing(true);
    setModelsError(null);
    try {
      const [listed, healthResult, ocrStatusResult] = await Promise.all([
        fetchOllamaModels(form.ollamaBaseUrl),
        fetchHealth().catch(() => null),
        fetchOcrStatus().catch(() => null),
      ]);
      setModels(listed.models);
      setHealth(healthResult);
      setOcrStatus(ocrStatusResult);
      setMessage(`已重新載入 ${listed.models.length} 個模型`);
    } catch (e) {
      setModels([]);
      setModelsError(e instanceof Error ? e.message : String(e));
    } finally {
      setRefreshing(false);
    }
  };

  const handleSave = async () => {
    if (!form) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const saved = await saveSettings(form);
      const nextForm = toForm(saved);
      setForm(nextForm);
      setSavedForm(nextForm);
      setSavedAt(saved.updatedAt);
      setMessage(
        `設定已儲存（模型：${saved.model}）。Kiosk 下次 interpret 會使用此模型。`,
      );
      const healthResult = await fetchHealth().catch(() => null);
      setHealth(healthResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!form) return;
    setTesting(true);
    setTestResult(null);
    setError(null);
    try {
      // Use form draft so switching model + Test works without Save first.
      // Kiosk still only reads persisted settings until you click Save.
      const result = await testInterpret({
        transcript: testText,
        locale: testLocale,
        page: testPage,
        settings: {
          enabled: form.enabled,
          ollamaBaseUrl: form.ollamaBaseUrl,
          model: form.model,
          temperature: form.temperature,
          numPredict: form.numPredict,
          systemPrompt: form.systemPrompt,
        },
      });
      setTestResult(result);
      if (result.source === "fallback" && result.error) {
        setMessage(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setTesting(false);
    }
  };

  if (loading || !form) {
    return (
      <div className="admin-shell admin-centered">
        <Loader2 className="spin" size={28} />
        <p>載入管理後台…</p>
        {error ? <p className="error-text">{error}</p> : null}
      </div>
    );
  }

  const modelInList = models.some((m) => m.name === form.model);
  const dirty =
    savedForm !== null && formFingerprint(form) !== formFingerprint(savedForm);
  const embedWarning = isLikelyEmbedModel(form.model);
  const savedModel = savedForm?.model ?? health?.model ?? "—";

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Self Check-in · Admin</p>
          <h1>
            <BrainCircuit size={28} aria-hidden="true" />
            Ollama 語音協助設定
          </h1>
          <p className="subtitle">
            此後台與 Kiosk 前端分離。調整模型後會寫入 server，Kiosk 透過 API 取得並解讀語音指令。
          </p>
        </div>
        <div className="status-cards">
          <div className={`status-card ${health?.ok ? "ok" : "bad"}`}>
            <Server size={18} />
            <div>
              <strong>API Server</strong>
              <span>{health?.ok ? "連線正常" : "無法連線"}</span>
            </div>
          </div>
          <div className={`status-card ${health?.ollamaReachable ? "ok" : "bad"}`}>
            {health?.ollamaReachable ? <Wifi size={18} /> : <WifiOff size={18} />}
            <div>
              <strong>Ollama</strong>
              <span>{health?.ollamaReachable ? "可達" : "離線／無法連線"}</span>
            </div>
          </div>
          <div className={`status-card ${ocrStatus?.ready ? "ok" : "bad"}`}>
            <ScanLine size={18} />
            <div>
              <strong>PaddleOCR</strong>
              <span>{ocrStatus?.ready ? "模型就緒" : "未就緒／無法連線"}</span>
              <span className="status-sub">
                {ocrStatus?.modelProfile ?? health?.ocrModel ?? "—"}
                {ocrStatus?.device ? ` · ${ocrStatus.device}` : ""}
              </span>
            </div>
          </div>
          <div className={`status-card ${form.enabled ? "ok" : "muted"}`}>
            <Sparkles size={18} />
            <div>
              <strong>助理</strong>
              <span>
                {form.enabled
                  ? `表單：${form.model}${dirty ? "（未儲存）" : ""}`
                  : "已停用（僅關鍵字 fallback）"}
              </span>
              <span className="status-sub">Kiosk 實際：{savedModel}</span>
            </div>
          </div>
        </div>
      </header>

      {dirty ? (
        <div className="banner warn" role="status">
          表單有未儲存變更。右側「測試」會用表單草稿；Kiosk 仍使用已儲存模型「
          {savedModel}」。請按「儲存設定」才會套用到 Kiosk。
        </div>
      ) : null}
      {message ? (
        <div className="banner success" role="status">
          <CheckCircle2 size={18} />
          {message}
        </div>
      ) : null}
      {error ? (
        <div className="banner error" role="alert">
          {error}
        </div>
      ) : null}
      {embedWarning ? (
        <div className="banner error" role="alert">
          「{form.model}」看起來是 embedding 模型，無法做聊天解讀，會一律 fallback。
          請改選 chat 模型（例如 qwen3.5:4b）。
        </div>
      ) : null}

      <section className="panel ocr-operations" aria-labelledby="ocr-operations-title">
        <header className="panel-header">
          <h2 id="ocr-operations-title">OCR 營運狀態</h2>
          <span className={`ocr-readiness ${ocrStatus?.ready ? "ok" : "bad"}`}>
            {ocrStatus?.ready ? "READY" : "UNAVAILABLE"}
          </span>
        </header>
        <div className="ocr-metrics-grid">
          <div>
            <span>Pipeline</span>
            <strong>{ocrStatus?.pipelineVersion ?? "—"}</strong>
          </div>
          <div>
            <span>模型 profile</span>
            <strong>{ocrStatus?.modelProfile ?? "—"}</strong>
          </div>
          <div>
            <span>Device</span>
            <strong>{ocrStatus?.device ?? "—"}</strong>
          </div>
          <div>
            <span>Queue</span>
            <strong>
              {ocrStatus?.queue
                ? `${ocrStatus.queue.active} active · ${ocrStatus.queue.waiting}/${ocrStatus.queue.maxQueue} waiting`
                : "—"}
            </strong>
          </div>
          <div>
            <span>Latency</span>
            <strong>
              {ocrStatus?.latency
                ? `p50 ${ocrStatus.latency.p50Ms} ms · p95 ${ocrStatus.latency.p95Ms} ms`
                : "—"}
            </strong>
          </div>
          <div>
            <span>Outcomes</span>
            <strong>
              {ocrStatus?.outcomes
                ? `接受 ${ocrStatus.outcomes.accepted} · 複核 ${ocrStatus.outcomes.needsReview} · 拒絕 ${ocrStatus.outcomes.rejected}`
                : "—"}
            </strong>
          </div>
          <div className="ocr-metric-wide">
            <span>模型 checksum</span>
            <strong>{ocrStatus?.modelChecksum ?? "未設定"}</strong>
          </div>
          <div className="ocr-metric-wide">
            <span>錯誤摘要</span>
            <strong>
              {ocrStatus?.errors && Object.keys(ocrStatus.errors).length > 0
                ? Object.entries(ocrStatus.errors)
                    .map(([code, count]) => `${code}: ${count}`)
                    .join(" · ")
                : "無"}
            </strong>
          </div>
        </div>
      </section>

      <div className="admin-grid">
        <section className="panel">
          <header className="panel-header">
            <h2>模型與連線</h2>
            <button
              type="button"
              className="btn ghost"
              onClick={() => void refreshModels()}
              disabled={refreshing}
            >
              {refreshing ? <Loader2 className="spin" size={16} /> : <RefreshCw size={16} />}
              重新整理模型
            </button>
          </header>

          <label className="field checkbox">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
            />
            <span>啟用 Ollama 語意解讀（關閉時僅使用關鍵字 fallback）</span>
          </label>

          <label className="field">
            <span>Ollama Base URL</span>
            <input
              type="url"
              value={form.ollamaBaseUrl}
              onChange={(e) => setForm({ ...form, ollamaBaseUrl: e.target.value })}
              placeholder="http://127.0.0.1:11434"
            />
          </label>

          <label className="field">
            <span>使用模型</span>
            <select
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
            >
              {!modelInList && form.model ? (
                <option value={form.model}>{form.model}（目前設定，未在列表中）</option>
              ) : null}
              {models.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                  {m.parameterSize ? ` · ${m.parameterSize}` : ""}
                  {m.size ? ` · ${formatBytes(m.size)}` : ""}
                </option>
              ))}
            </select>
            {modelsError ? (
              <small className="hint error-text">
                無法取得模型列表：{modelsError}。仍可手動輸入模型名稱。
              </small>
            ) : (
              <small className="hint">從 Ollama `/api/tags` 讀取本機已下載模型。</small>
            )}
          </label>

          <label className="field">
            <span>或手動輸入模型名稱</span>
            <input
              type="text"
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
              placeholder="qwen3.5:4b"
            />
          </label>

          <div className="field-row">
            <label className="field">
              <span>Temperature（{form.temperature.toFixed(2)}）</span>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={form.temperature}
                onChange={(e) =>
                  setForm({ ...form, temperature: Number(e.target.value) })
                }
              />
            </label>
            <label className="field">
              <span>Max tokens（num_predict）</span>
              <input
                type="number"
                min={32}
                max={2048}
                value={form.numPredict}
                onChange={(e) =>
                  setForm({ ...form, numPredict: Number(e.target.value) || 256 })
                }
              />
            </label>
          </div>

          <label className="field">
            <span>System Prompt</span>
            <textarea
              rows={12}
              value={form.systemPrompt}
              onChange={(e) => setForm({ ...form, systemPrompt: e.target.value })}
            />
            <small className="hint">
              建議要求模型只輸出 JSON：{"{"}"command","reply"{"}"}，以利 kiosk 執行指令並朗讀回覆。
            </small>
          </label>

          <footer className="panel-footer">
            <div className="meta">
              {savedAt ? `上次儲存：${new Date(savedAt).toLocaleString()}` : null}
            </div>
            <button
              type="button"
              className="btn primary"
              onClick={() => void handleSave()}
              disabled={saving}
            >
              {saving ? <Loader2 className="spin" size={16} /> : <Save size={16} />}
              儲存設定
            </button>
          </footer>
        </section>

        <section className="panel">
          <header className="panel-header">
            <h2>測試解讀</h2>
          </header>
          <p className="panel-lead">
            模擬 kiosk 送出語音轉文字結果。測試會使用<strong>左側表單草稿</strong>
            （不必先儲存）；要讓 Kiosk 旅客端生效仍需「儲存設定」。
            若 source 顯示 fallback，代表 Ollama 失敗，回覆是關鍵字模板，不是模型輸出。
          </p>

          <label className="field">
            <span>旅客說的話</span>
            <input
              type="text"
              value={testText}
              onChange={(e) => setTestText(e.target.value)}
              placeholder="例如：我想開始報到"
            />
          </label>

          <div className="field-row">
            <label className="field">
              <span>語系</span>
              <select value={testLocale} onChange={(e) => setTestLocale(e.target.value)}>
                {LOCALES.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>目前頁面</span>
              <select value={testPage} onChange={(e) => setTestPage(e.target.value)}>
                {PAGES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button
            type="button"
            className="btn primary full"
            onClick={() => void handleTest()}
            disabled={testing || !testText.trim()}
          >
            {testing ? <Loader2 className="spin" size={16} /> : <Sparkles size={16} />}
            送出測試
          </button>

          {testResult ? (
            <div
              className={`test-result ${
                testResult.source === "fallback" ? "test-result-fallback" : ""
              }`}
            >
              <div className="result-row">
                <span>command</span>
                <code>{testResult.command}</code>
              </div>
              <div className="result-row">
                <span>source</span>
                <code>
                  {testResult.source}
                  {testResult.source === "ollama" ? " ← 真的打到 Ollama" : " ← 關鍵字備援"}
                </code>
              </div>
              <div className="result-row">
                <span>requested</span>
                <code>{testResult.requestedModel ?? form.model}</code>
              </div>
              <div className="result-row">
                <span>used model</span>
                <code>{testResult.model ?? "—（fallback 無模型）"}</code>
              </div>
              {testResult.error ? (
                <div className="result-row error-text">
                  <span>error</span>
                  <code>{testResult.error}</code>
                </div>
              ) : null}
              <div className="result-reply">
                <span>reply（朗讀）</span>
                <p>{testResult.reply}</p>
              </div>
            </div>
          ) : null}

          <div className="model-list">
            <h3>本機模型</h3>
            {models.length === 0 ? (
              <p className="hint">尚無模型列表。請確認 Ollama 已啟動並已 pull 模型。</p>
            ) : (
              <ul>
                {models.map((m) => (
                  <li key={m.name} className={m.name === form.model ? "active" : undefined}>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, model: m.name })}
                    >
                      <strong>
                        {m.name}
                        {isLikelyEmbedModel(m.name) ? " · embed（不可用）" : ""}
                      </strong>
                      <span>
                        {m.parameterSize ?? m.family ?? "model"} · {formatBytes(m.size)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
