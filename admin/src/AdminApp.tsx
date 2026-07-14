import {
  BrainCircuit,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Save,
  Server,
  Sparkles,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  fetchHealth,
  fetchOllamaModels,
  fetchSettings,
  formatBytes,
  saveSettings,
  testInterpret,
  type AssistantSettings,
  type HealthResult,
  type InterpretResult,
  type OllamaModelInfo,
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

export function AdminApp() {
  const [form, setForm] = useState<FormState | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthResult | null>(null);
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
      const [settings, healthResult] = await Promise.all([
        fetchSettings(),
        fetchHealth().catch(() => null),
      ]);
      setForm(toForm(settings));
      setSavedAt(settings.updatedAt);
      setHealth(healthResult);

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
      const listed = await fetchOllamaModels(form.ollamaBaseUrl);
      setModels(listed.models);
      const healthResult = await fetchHealth().catch(() => null);
      setHealth(healthResult);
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
      setForm(toForm(saved));
      setSavedAt(saved.updatedAt);
      setMessage("設定已儲存。Kiosk 下次請求會使用新模型。");
      const healthResult = await fetchHealth().catch(() => null);
      setHealth(healthResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    setError(null);
    try {
      const result = await testInterpret({
        transcript: testText,
        locale: testLocale,
        page: testPage,
      });
      setTestResult(result);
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
          <div className={`status-card ${form.enabled ? "ok" : "muted"}`}>
            <Sparkles size={18} />
            <div>
              <strong>助理</strong>
              <span>{form.enabled ? `啟用 · ${form.model}` : "已停用（僅關鍵字 fallback）"}</span>
            </div>
          </div>
        </div>
      </header>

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
            模擬 kiosk 送出語音轉文字結果，驗證目前設定下的 command 與朗讀回覆。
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
            <div className="test-result">
              <div className="result-row">
                <span>command</span>
                <code>{testResult.command}</code>
              </div>
              <div className="result-row">
                <span>source</span>
                <code>{testResult.source}</code>
              </div>
              <div className="result-row">
                <span>model</span>
                <code>{testResult.model ?? "—"}</code>
              </div>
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
                      <strong>{m.name}</strong>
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
