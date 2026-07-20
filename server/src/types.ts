/** Shared settings between admin UI and kiosk runtime. */
export type AssistantSettings = {
  /** Master switch for Ollama-backed assistant. */
  enabled: boolean;
  /** Ollama HTTP base URL, e.g. http://127.0.0.1:11434 */
  ollamaBaseUrl: string;
  /** Model tag as reported by Ollama, e.g. qwen3.5:4b */
  model: string;
  temperature: number;
  /** Generation budget for chat replies. */
  numPredict: number;
  /**
   * System prompt guiding intent extraction + spoken reply.
   * Admin may edit; server still enforces structured JSON output.
   */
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

export type AssistantCommand =
  | "start"
  | "home"
  | "language"
  | "help"
  | "accessibility"
  | "scan"
  | "confirm"
  | "submit"
  | "none";

export type InterpretRequest = {
  transcript: string;
  locale: string;
  page: string;
};

export type InterpretResponse = {
  command: AssistantCommand;
  reply: string;
  source: "ollama" | "fallback";
  /** Model actually used by Ollama (null when fallback / disabled). */
  model: string | null;
  /** Model name from settings that was requested for this call. */
  requestedModel?: string | null;
  /** Present when source is fallback because Ollama failed or was skipped. */
  error?: string | null;
};

export type PublicRuntimeConfig = {
  enabled: boolean;
  model: string;
  ollamaReachable: boolean;
};
