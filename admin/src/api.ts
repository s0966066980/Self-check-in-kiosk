export type AssistantSettings = {
  enabled: boolean;
  ollamaBaseUrl: string;
  model: string;
  temperature: number;
  numPredict: number;
  systemPrompt: string;
  updatedAt: string;
};

export type OllamaModelInfo = {
  name: string;
  size: number;
  modifiedAt: string;
  family?: string;
  parameterSize?: string;
};

export type InterpretResult = {
  command: string;
  reply: string;
  source: "ollama" | "fallback";
  model: string | null;
  requestedModel?: string | null;
  error?: string | null;
};

export type HealthResult = {
  ok: boolean;
  service: string;
  ollamaReachable: boolean;
  model: string;
  assistantEnabled: boolean;
  ocrReady: boolean;
  ocrVersion: string | null;
  ocrModel: string | null;
};

export type OcrStatus = {
  ready: boolean;
  pipelineVersion?: string;
  modelProfile?: string;
  modelChecksum?: string | null;
  device?: string;
  queue?: {
    active: number;
    waiting: number;
    maxConcurrency: number;
    maxQueue: number;
  };
  latency?: { p50Ms: number; p95Ms: number };
  outcomes?: { accepted: number; needsReview: number; rejected: number };
  errors?: Record<string, number>;
};

async function parseJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export async function fetchHealth(): Promise<HealthResult> {
  return parseJson(await fetch("/health"));
}

export async function fetchOcrStatus(): Promise<OcrStatus> {
  return parseJson(await fetch("/api/admin/ocr/status"));
}

export async function fetchSettings(): Promise<AssistantSettings> {
  return parseJson(await fetch("/api/admin/settings"));
}

export async function saveSettings(
  patch: Partial<AssistantSettings>,
): Promise<AssistantSettings> {
  return parseJson(
    await fetch("/api/admin/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }),
  );
}

export async function fetchOllamaModels(
  baseUrl?: string,
): Promise<{ baseUrl: string; models: OllamaModelInfo[] }> {
  const qs = baseUrl ? `?baseUrl=${encodeURIComponent(baseUrl)}` : "";
  return parseJson(await fetch(`/api/admin/ollama/models${qs}`));
}

export async function fetchOllamaStatus(
  baseUrl?: string,
): Promise<{ baseUrl: string; reachable: boolean; configuredModel: string }> {
  const qs = baseUrl ? `?baseUrl=${encodeURIComponent(baseUrl)}` : "";
  return parseJson(await fetch(`/api/admin/ollama/status${qs}`));
}

export async function testInterpret(input: {
  transcript: string;
  locale: string;
  page: string;
  /** Draft form settings (not persisted); server merges over saved settings. */
  settings?: Partial<
    Pick<
      AssistantSettings,
      | "enabled"
      | "ollamaBaseUrl"
      | "model"
      | "temperature"
      | "numPredict"
      | "systemPrompt"
    >
  >;
}): Promise<InterpretResult> {
  return parseJson(
    await fetch("/api/admin/assistant/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

export function formatBytes(size: number): string {
  if (!size) return "—";
  const gb = size / 1024 ** 3;
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = size / 1024 ** 2;
  return `${mb.toFixed(0)} MB`;
}
