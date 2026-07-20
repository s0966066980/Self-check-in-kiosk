import { chatWithOllama } from "./ollamaClient.js";
import type {
  AssistantCommand,
  AssistantSettings,
  InterpretRequest,
  InterpretResponse,
} from "./types.js";

const COMMANDS: AssistantCommand[] = [
  "start",
  "home",
  "language",
  "help",
  "accessibility",
  "scan",
  "confirm",
  "submit",
  "none",
];

const FALLBACK_PATTERNS: Array<{ command: AssistantCommand; patterns: RegExp[] }> = [
  {
    command: "start",
    patterns: [/開始報到/, /开始报到/, /start/i, /check\s*in/i, /スタート/, /チェックイン/],
  },
  {
    command: "home",
    patterns: [/返回首頁/, /回首頁/, /首页/, /home/i, /ホーム/, /戻る/],
  },
  {
    command: "language",
    patterns: [/語言/, /语言/, /language/i, /言語/],
  },
  {
    command: "help",
    patterns: [/協助/, /帮助/, /help/i, /ヘルプ/, /助け/],
  },
  {
    command: "accessibility",
    patterns: [/無障礙/, /无障碍/, /accessibility/i, /アクセシビリティ/],
  },
  {
    command: "scan",
    patterns: [/掃描/, /扫描/, /scan/i, /スキャン/],
  },
  {
    command: "confirm",
    patterns: [/資料正確/, /确认资料/, /details correct/i, /確認資料/],
  },
  {
    command: "submit",
    patterns: [/確認報到/, /确认报到/, /confirm check/i, /送信/, /提出/],
  },
];

function isCommand(value: unknown): value is AssistantCommand {
  return typeof value === "string" && (COMMANDS as string[]).includes(value);
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error("Model did not return JSON");
  }
}

export function fallbackInterpret(
  request: InterpretRequest,
  extras: {
    requestedModel?: string | null;
    error?: string | null;
  } = {},
): InterpretResponse {
  const text = request.transcript.trim();
  const base = {
    source: "fallback" as const,
    model: null,
    requestedModel: extras.requestedModel ?? null,
    error: extras.error ?? null,
  };

  if (!text) {
    return {
      ...base,
      command: "none",
      reply: "我沒有聽清楚，請再說一次，或點選畫面上的指令。",
    };
  }

  for (const entry of FALLBACK_PATTERNS) {
    if (entry.patterns.some((p) => p.test(text))) {
      return {
        ...base,
        command: entry.command,
        reply: replyForCommand(entry.command, request.locale),
      };
    }
  }

  return {
    ...base,
    command: "none",
    reply: "目前無法辨識這個指令。您可以說「開始報到」、「掃描」或「返回首頁」。",
  };
}

function replyForCommand(command: AssistantCommand, locale: string): string {
  const zh = locale.startsWith("zh");
  const ja = locale.startsWith("ja");
  switch (command) {
    case "start":
      return zh ? "好的，開始報到。" : ja ? "チェックインを開始します。" : "Starting check-in.";
    case "scan":
      return zh ? "開始掃描證件。" : ja ? "スキャンを開始します。" : "Starting document scan.";
    case "confirm":
      return zh ? "已確認資料。" : ja ? "情報を確認しました。" : "Details confirmed.";
    case "submit":
      return zh ? "正在送出報到。" : ja ? "チェックインを送信します。" : "Submitting check-in.";
    case "home":
      return zh ? "返回首頁。" : ja ? "ホームに戻ります。" : "Going home.";
    case "language":
      return zh ? "開啟語言選單。" : ja ? "言語メニューを開きます。" : "Opening language menu.";
    case "help":
      return zh ? "開啟協助中心。" : ja ? "ヘルプを開きます。" : "Opening help.";
    case "accessibility":
      return zh ? "開啟無障礙設定。" : ja ? "アクセシビリティ設定を開きます。" : "Opening accessibility.";
    default:
      return zh
        ? "無法辨識指令，請再試一次。"
        : ja
          ? "コマンドを認識できませんでした。"
          : "Command not recognized.";
  }
}

export async function interpretWithOllama(
  settings: AssistantSettings,
  request: InterpretRequest,
): Promise<InterpretResponse> {
  const requestedModel = settings.model;

  if (!settings.enabled) {
    return fallbackInterpret(request, {
      requestedModel,
      error: "assistant_disabled",
    });
  }

  const userContent = [
    `locale: ${request.locale}`,
    `current_page: ${request.page}`,
    `user_said: ${request.transcript}`,
  ].join("\n");

  try {
    const result = await chatWithOllama({
      baseUrl: settings.ollamaBaseUrl,
      model: settings.model,
      temperature: settings.temperature,
      numPredict: settings.numPredict,
      messages: [
        { role: "system", content: settings.systemPrompt },
        { role: "user", content: userContent },
      ],
    });

    const parsed = extractJsonObject(result.content) as {
      command?: unknown;
      reply?: unknown;
    };

    const command = isCommand(parsed.command) ? parsed.command : "none";
    const reply =
      typeof parsed.reply === "string" && parsed.reply.trim()
        ? parsed.reply.trim()
        : replyForCommand(command, request.locale);

    return {
      command,
      reply,
      source: "ollama",
      model: result.model,
      requestedModel,
      error: null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(
      `[interpret] Ollama failed model=${requestedModel}: ${message}`,
    );
    return fallbackInterpret(request, {
      requestedModel,
      error: message,
    });
  }
}
