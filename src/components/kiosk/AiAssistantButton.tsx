import { Mic } from "lucide-react";
import { useI18n } from "../../i18n/I18nContext";

type AiAssistantButtonProps = {
  onOpen: () => void;
};

export function AiAssistantButton({ onOpen }: AiAssistantButtonProps) {
  const { messages } = useI18n();

  return (
    <button
      className="ai-assistant-button"
      type="button"
      onClick={onOpen}
      aria-label={messages.common.aiAssistant}
    >
      <span className="ai-assistant-icon">
        <Mic aria-hidden="true" size={24} strokeWidth={2.2} />
      </span>
      <span className="ai-assistant-label">{messages.common.aiAssistant}</span>
    </button>
  );
}
