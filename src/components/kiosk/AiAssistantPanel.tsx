import { Loader2, Mic, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AssistantService } from "../../features/assistant/types";
import type { AssistantCommand } from "../../features/assistant/types";
import {
  isSpeechRecognitionSupported,
  listenOnce,
  speakText,
  stopSpeaking,
  type ListenErrorReason,
} from "../../features/assistant/speech";
import { useI18n } from "../../i18n/I18nContext";
import type { AssistantHudState } from "./AssistantTopBanner";

type AiAssistantPanelProps = {
  open: boolean;
  onClose: () => void;
  onCommand: (command: AssistantCommand, reply?: string) => void;
  helpText: string;
  page: string;
  assistantService: AssistantService;
  onHudChange: (state: AssistantHudState) => void;
};

export function AiAssistantPanel({
  open,
  onClose,
  onCommand,
  helpText,
  page,
  assistantService,
  onHudChange,
}: AiAssistantPanelProps) {
  const { locale, messages } = useI18n();
  const t = messages.assistant;
  const [listening, setListening] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [modelLabel, setModelLabel] = useState<string | null>(null);
  const speechSupported = isSpeechRecognitionSupported();
  const stopListenRef = useRef<(() => void) | null>(null);
  const sessionIdRef = useRef(0);
  const openRef = useRef(open);
  const onHudChangeRef = useRef(onHudChange);
  const localeRef = useRef(locale);
  const pageRef = useRef(page);
  const tRef = useRef(t);
  const assistantServiceRef = useRef(assistantService);
  const onCommandRef = useRef(onCommand);
  const startListeningRef = useRef<() => void>(() => undefined);

  openRef.current = open;
  onHudChangeRef.current = onHudChange;
  localeRef.current = locale;
  pageRef.current = page;
  tRef.current = t;
  assistantServiceRef.current = assistantService;
  onCommandRef.current = onCommand;

  const messageForListenError = useCallback((reason: ListenErrorReason): string => {
    const m = tRef.current;
    switch (reason) {
      case "not-allowed":
        return m.micDenied;
      case "no-speech":
        return m.noSpeech;
      case "network":
        return m.networkError;
      case "unsupported":
        return m.unsupported;
      default:
        return m.unknownCommand;
    }
  }, []);

  const processTranscript = useCallback(async (transcript: string) => {
    const messagesT = tRef.current;
    setThinking(true);
    setStatus(messagesT.thinking);
    setReply(null);
    onHudChangeRef.current({ phase: "thinking" });

    try {
      const result = await assistantServiceRef.current.interpret({
        transcript,
        locale: localeRef.current,
        page: pageRef.current,
      });

      setStatus(messagesT.heard(transcript));
      if (result.reply) {
        setReply(result.reply);
        speakText(result.reply, localeRef.current);
        onHudChangeRef.current({ phase: "reply", text: result.reply });
      } else {
        onHudChangeRef.current({ phase: "idle" });
      }

      if (result.model) {
        setModelLabel(
          result.source === "ollama"
            ? messagesT.modelOnline(result.model)
            : messagesT.modelOffline(result.model),
        );
      }

      if (result.command === "unknown") {
        if (!result.reply) {
          setStatus(messagesT.unknownCommand);
        }
        return;
      }

      onCommandRef.current(result.command, result.reply);
    } catch {
      setStatus(messagesT.unknownCommand);
      onHudChangeRef.current({ phase: "idle" });
    } finally {
      setThinking(false);
    }
  }, []);

  const startListening = useCallback(() => {
    if (!isSpeechRecognitionSupported()) {
      setStatus(tRef.current.unsupported);
      return;
    }

    stopListenRef.current?.();
    const sessionId = ++sessionIdRef.current;

    setListening(true);
    setStatus(tRef.current.listening);
    setReply(null);
    onHudChangeRef.current({ phase: "listening" });

    const stop = listenOnce(
      localeRef.current,
      (transcript) => {
        if (sessionId !== sessionIdRef.current) return;
        setListening(false);
        stopListenRef.current = null;
        void processTranscript(transcript);
      },
      (reason) => {
        if (sessionId !== sessionIdRef.current) return;
        if (reason === "aborted") {
          return;
        }
        setListening(false);
        stopListenRef.current = null;
        if (!openRef.current) return;
        setStatus(messageForListenError(reason));
        onHudChangeRef.current({ phase: "idle" });
      },
    );

    if (!stop) {
      setListening(false);
      setStatus(tRef.current.unsupported);
      onHudChangeRef.current({ phase: "idle" });
      return;
    }

    stopListenRef.current = stop;
  }, [messageForListenError, processTranscript]);

  startListeningRef.current = startListening;

  useEffect(() => {
    if (!open) {
      sessionIdRef.current += 1;
      stopListenRef.current?.();
      stopListenRef.current = null;
      setListening(false);
      setThinking(false);
      setStatus(null);
      setReply(null);
      // Always clear top HUD when the panel is closed.
      onHudChangeRef.current({ phase: "idle" });
      return;
    }

    let cancelled = false;
    void assistantService.getRuntimeConfig?.().then((config) => {
      if (cancelled || !config) return;
      if (config.enabled && config.model) {
        setModelLabel(
          config.ollamaReachable
            ? t.modelOnline(config.model)
            : t.modelOffline(config.model),
        );
      } else {
        setModelLabel(t.modelLocal);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [open, assistantService, t]);

  // Auto-start listen only when the panel opens (stable deps — avoid re-abort loops).
  useEffect(() => {
    if (!open) {
      return;
    }

    onHudChangeRef.current({ phase: "listening" });
    setStatus(speechSupported ? tRef.current.listening : tRef.current.unsupported);
    setListening(speechSupported);

    if (!speechSupported) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (openRef.current) {
        startListeningRef.current();
      }
    }, 120);

    return () => {
      window.clearTimeout(timer);
      sessionIdRef.current += 1;
      stopListenRef.current?.();
      stopListenRef.current = null;
    };
  }, [open, speechSupported]);

  if (!open) {
    return null;
  }

  const handleSpeak = () => {
    const ok = speakText(helpText, locale);
    if (!ok) {
      setStatus(messages.common.aiAssistantUnavailable);
    }
  };

  const commandButtons: Array<{ command: AssistantCommand; label: string }> = [
    { command: "start", label: t.commands.start },
    { command: "scan", label: t.commands.scan },
    { command: "language", label: t.commands.language },
    { command: "help", label: t.commands.help },
    { command: "home", label: t.commands.home },
  ];

  return (
    <div className="assistant-overlay" role="dialog" aria-modal="true" aria-label={t.title}>
      <div className="assistant-panel">
        <header className="assistant-header">
          <div>
            <p className="eyebrow">{messages.common.aiAssistant}</p>
            <h2>{t.title}</h2>
            {modelLabel ? <p className="assistant-model">{modelLabel}</p> : null}
          </div>
          <button
            type="button"
            className="assistant-close"
            onClick={() => {
              sessionIdRef.current += 1;
              stopListenRef.current?.();
              stopListenRef.current = null;
              stopSpeaking();
              onHudChange({ phase: "idle" });
              onClose();
            }}
            aria-label={messages.common.close}
          >
            <X size={22} />
          </button>
        </header>

        <p className="assistant-description">{t.description}</p>
        {!speechSupported ? (
          <p className="assistant-status">{t.unsupported}</p>
        ) : null}
        {status ? (
          <p className="assistant-status" aria-live="polite">
            {status}
          </p>
        ) : null}
        {reply ? (
          <p className="assistant-reply" aria-live="polite">
            {reply}
          </p>
        ) : null}

        <div className="assistant-actions">
          <button type="button" className="secondary-action" onClick={handleSpeak}>
            <Volume2 size={22} aria-hidden="true" />
            {t.speakHelp}
          </button>
          <button
            type="button"
            className="secondary-action"
            onClick={startListening}
            disabled={listening || thinking}
          >
            {thinking ? (
              <Loader2 size={22} aria-hidden="true" className="assistant-spin" />
            ) : (
              <Mic size={22} aria-hidden="true" />
            )}
            {thinking ? t.thinking : listening ? t.listening : t.listen}
          </button>
        </div>

        <ul className="assistant-commands">
          {commandButtons.map((item) => (
            <li key={item.command}>
              <button
                type="button"
                className="utility-option"
                disabled={thinking}
                onClick={() => onCommand(item.command)}
              >
                <span className="utility-option-copy">
                  <strong>{item.label}</strong>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
