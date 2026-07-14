import { useI18n } from "../../i18n/I18nContext";

export type AssistantHudPhase = "idle" | "listening" | "thinking" | "reply";

export type AssistantHudState =
  | { phase: "idle" }
  | { phase: "listening" }
  | { phase: "thinking" }
  | { phase: "reply"; text: string };

type AssistantTopBannerProps = {
  state: AssistantHudState;
};

export function AssistantTopBanner({ state }: AssistantTopBannerProps) {
  const { messages } = useI18n();
  const t = messages.assistant;

  if (state.phase === "idle") {
    return null;
  }

  const label =
    state.phase === "listening"
      ? t.listening
      : state.phase === "thinking"
        ? t.thinking
        : t.replyLabel;

  return (
    <div
      className="assistant-top-banner"
      data-phase={state.phase}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      {state.phase === "listening" || state.phase === "thinking" ? (
        <div className="assistant-top-listening">
          <span className="assistant-top-mic-ring" aria-hidden="true">
            <span className="assistant-top-mic-core" />
          </span>
          <div className="assistant-top-wave" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          <p className="assistant-top-label">
            {state.phase === "listening" ? t.listening : t.thinking}
          </p>
        </div>
      ) : (
        <div className="assistant-top-reply">
          <p className="assistant-top-label">{t.replyLabel}</p>
          <p className="assistant-top-reply-text">{state.text}</p>
        </div>
      )}
    </div>
  );
}
