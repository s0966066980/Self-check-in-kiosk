export type AssistantCommand =
  | "start"
  | "home"
  | "language"
  | "help"
  | "accessibility"
  | "scan"
  | "confirm"
  | "submit"
  | "unknown";

export type AssistantInterpretResult = {
  command: AssistantCommand;
  reply: string;
  source: "ollama" | "fallback" | "local";
  model: string | null;
};

export type AssistantInterpretInput = {
  transcript: string;
  locale: string;
  page: string;
};

export type AssistantRuntimeConfig = {
  enabled: boolean;
  model: string;
  ollamaReachable: boolean;
};

export type AssistantService = {
  interpret: (input: AssistantInterpretInput) => Promise<AssistantInterpretResult>;
  getRuntimeConfig?: () => Promise<AssistantRuntimeConfig | null>;
};
