import type { Locale } from "../../i18n/types";
import type { AssistantCommand } from "./types";

export type { AssistantCommand } from "./types";

export function localeToSpeechLang(locale: Locale): string {
  if (locale === "en") return "en-US";
  if (locale === "ja") return "ja-JP";
  return "zh-TW";
}

export function speakText(text: string, locale: Locale): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = localeToSpeechLang(locale);
  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeaking(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export type ListenErrorReason =
  | "aborted"
  | "no-speech"
  | "not-allowed"
  | "network"
  | "unsupported"
  | "other";

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult:
    | ((event: {
        results: ArrayLike<ArrayLike<{ transcript: string }>>;
      }) => void)
    | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

function mapRecognitionError(code: string | undefined): ListenErrorReason {
  switch (code) {
    case "aborted":
      return "aborted";
    case "no-speech":
      return "no-speech";
    case "not-allowed":
    case "service-not-allowed":
      return "not-allowed";
    case "network":
      return "network";
    default:
      return "other";
  }
}

/**
 * Start a one-shot speech recognition session.
 * Returns a stop function. Calling stop() marks the session aborted and must
 * not surface as a user-facing failure (React Strict Mode / unmount cleanup).
 */
export function listenOnce(
  locale: Locale,
  onResult: (transcript: string) => void,
  onError?: (reason: ListenErrorReason) => void,
): (() => void) | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    onError?.("unsupported");
    return null;
  }

  const recognition = new Ctor();
  recognition.lang = localeToSpeechLang(locale);
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  let settled = false;
  let intentionallyStopped = false;
  let gotResult = false;

  const finishError = (reason: ListenErrorReason) => {
    if (settled) return;
    settled = true;
    onError?.(reason);
  };

  recognition.onresult = (event) => {
    const transcript = event.results[0]?.[0]?.transcript?.trim() ?? "";
    if (!transcript) {
      return;
    }
    gotResult = true;
    if (settled) return;
    settled = true;
    onResult(transcript);
  };

  recognition.onerror = (event) => {
    if (intentionallyStopped) {
      finishError("aborted");
      return;
    }
    finishError(mapRecognitionError(event?.error));
  };

  recognition.onend = () => {
    if (settled || intentionallyStopped) {
      return;
    }
    finishError(gotResult ? "other" : "no-speech");
  };

  try {
    recognition.start();
  } catch {
    finishError("other");
    return null;
  }

  return () => {
    intentionallyStopped = true;
    try {
      if (typeof recognition.abort === "function") {
        recognition.abort();
      } else {
        recognition.stop();
      }
    } catch {
      /* ignore */
    }
  };
}

const COMMAND_PATTERNS: Array<{ command: AssistantCommand; patterns: RegExp[] }> = [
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
    patterns: [/資料正確/, /确认资料/, /details correct/i, /確認/],
  },
  {
    command: "submit",
    patterns: [/確認報到/, /确认报到/, /confirm check/i, /送信/, /提出/],
  },
];

export function parseAssistantCommand(transcript: string): AssistantCommand {
  const text = transcript.trim();
  if (!text) {
    return "unknown";
  }

  for (const entry of COMMAND_PATTERNS) {
    if (entry.patterns.some((pattern) => pattern.test(text))) {
      return entry.command;
    }
  }
  return "unknown";
}
