import type { OllamaModelInfo } from "./types.js";

export type OllamaChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type OllamaChatOptions = {
  baseUrl: string;
  model: string;
  messages: OllamaChatMessage[];
  temperature?: number;
  numPredict?: number;
  timeoutMs?: number;
};

export type OllamaChatResult = {
  content: string;
  model: string;
};

type OllamaTagsResponse = {
  models?: Array<{
    name: string;
    size?: number;
    modified_at?: string;
    details?: {
      family?: string;
      parameter_size?: string;
    };
  }>;
};

type OllamaChatResponse = {
  model?: string;
  message?: { content?: string; thinking?: string };
  error?: string;
};

function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/$/, "")}${path}`;
}

export async function checkOllamaHealth(
  baseUrl: string,
  timeoutMs = 3000,
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(joinUrl(baseUrl, "/api/tags"), {
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function listOllamaModels(
  baseUrl: string,
  timeoutMs = 8000,
): Promise<OllamaModelInfo[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(joinUrl(baseUrl, "/api/tags"), {
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Ollama tags failed: HTTP ${res.status}`);
    }
    const data = (await res.json()) as OllamaTagsResponse;
    return (data.models ?? []).map((m) => ({
      name: m.name,
      size: m.size ?? 0,
      modifiedAt: m.modified_at ?? "",
      family: m.details?.family,
      parameterSize: m.details?.parameter_size,
    }));
  } finally {
    clearTimeout(timer);
  }
}

export async function chatWithOllama(
  options: OllamaChatOptions,
): Promise<OllamaChatResult> {
  const {
    baseUrl,
    model,
    messages,
    temperature = 0.2,
    numPredict = 256,
    timeoutMs = 45_000,
  } = options;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(joinUrl(baseUrl, "/api/chat"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        format: "json",
        // Qwen3 / similar "thinking" models otherwise spend tokens on chain-of-thought
        // and may return empty content when num_predict is modest.
        think: false,
        options: {
          temperature,
          num_predict: numPredict,
        },
        messages,
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Ollama chat failed: HTTP ${res.status}${text ? ` — ${text}` : ""}`,
      );
    }

    const data = (await res.json()) as OllamaChatResponse;
    if (data.error) {
      throw new Error(data.error);
    }

    const content =
      data.message?.content?.trim() ||
      data.message?.thinking?.trim() ||
      "";

    if (!content) {
      throw new Error("Ollama returned empty message content");
    }

    return {
      content,
      model: data.model ?? model,
    };
  } finally {
    clearTimeout(timer);
  }
}
