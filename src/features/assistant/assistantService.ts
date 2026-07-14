import { parseAssistantCommand } from "./speech";
import type {
  AssistantCommand,
  AssistantInterpretInput,
  AssistantInterpretResult,
  AssistantRuntimeConfig,
  AssistantService,
} from "./types";

function readApiBaseUrl(): string {
  const value = import.meta.env.VITE_API_BASE_URL;
  if (typeof value === "string" && value.trim()) {
    return value.trim().replace(/\/$/, "");
  }
  return "";
}

function mapServerCommand(raw: string | undefined): AssistantCommand {
  switch (raw) {
    case "start":
    case "home":
    case "language":
    case "help":
    case "accessibility":
    case "scan":
    case "confirm":
    case "submit":
      return raw;
    case "none":
    default:
      return "unknown";
  }
}

function localInterpret(input: AssistantInterpretInput): AssistantInterpretResult {
  const command = parseAssistantCommand(input.transcript);
  const reply =
    command === "unknown"
      ? "目前無法辨識這個指令。您可以說「開始報到」、「掃描」或「返回首頁」。"
      : "";
  return {
    command,
    reply,
    source: "local",
    model: null,
  };
}

/**
 * HTTP-backed assistant that talks to the shared server (Ollama + fallback).
 * Falls back to local regex when the API is unreachable.
 */
export function createHttpAssistantService(
  baseUrl: string = readApiBaseUrl(),
): AssistantService {
  const prefix = baseUrl;

  return {
    async interpret(input) {
      try {
        const res = await fetch(`${prefix}/api/assistant/interpret`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        if (!res.ok) {
          return localInterpret(input);
        }
        const data = (await res.json()) as {
          command?: string;
          reply?: string;
          source?: "ollama" | "fallback";
          model?: string | null;
        };
        return {
          command: mapServerCommand(data.command),
          reply: typeof data.reply === "string" ? data.reply : "",
          source: data.source === "ollama" || data.source === "fallback" ? data.source : "fallback",
          model: data.model ?? null,
        };
      } catch {
        return localInterpret(input);
      }
    },

    async getRuntimeConfig() {
      try {
        const res = await fetch(`${prefix}/api/runtime-config`);
        if (!res.ok) return null;
        return (await res.json()) as AssistantRuntimeConfig;
      } catch {
        return null;
      }
    },
  };
}

/** Pure local regex service for unit tests / offline demos. */
export function createLocalAssistantService(): AssistantService {
  return {
    interpret: async (input) => localInterpret(input),
    getRuntimeConfig: async () => ({
      enabled: false,
      model: "local",
      ollamaReachable: false,
    }),
  };
}

export const defaultAssistantService: AssistantService = createHttpAssistantService();
