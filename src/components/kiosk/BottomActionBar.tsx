import { Accessibility, CircleHelp, Languages } from "lucide-react";
import { useI18n } from "../../i18n/I18nContext";

type BottomActionBarProps = {
  onLanguage: () => void;
  onHelp: () => void;
  onAccessibility: () => void;
};

export function BottomActionBar({
  onLanguage,
  onHelp,
  onAccessibility,
}: BottomActionBarProps) {
  const { messages } = useI18n();

  return (
    <div className="bottom-actions" aria-label={messages.welcome.accessibility}>
      <button type="button" onClick={onLanguage}>
        <Languages aria-hidden="true" size={26} />
        <span>{messages.welcome.language}</span>
      </button>
      <button type="button" onClick={onHelp}>
        <CircleHelp aria-hidden="true" size={26} />
        <span>{messages.welcome.help}</span>
      </button>
      <button type="button" onClick={onAccessibility}>
        <Accessibility aria-hidden="true" size={26} />
        <span>{messages.welcome.accessibility}</span>
      </button>
    </div>
  );
}
