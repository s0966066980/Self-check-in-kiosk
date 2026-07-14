import { BottomActionBar } from "../../components/kiosk/BottomActionBar";
import { PrimaryActionButton } from "../../components/kiosk/PrimaryActionButton";
import { useI18n } from "../../i18n/I18nContext";

type WelcomePageProps = {
  onStart: () => void;
  onLanguage: () => void;
  onHelp: () => void;
  onAccessibility: () => void;
};

export function WelcomePage({
  onStart,
  onLanguage,
  onHelp,
  onAccessibility,
}: WelcomePageProps) {
  const { messages } = useI18n();

  return (
    <div className="page welcome-page">
      <header className="page-hero">
        <h1>{messages.welcome.title}</h1>
        <p>{messages.welcome.subtitle}</p>
      </header>

      <PrimaryActionButton onClick={onStart}>
        {messages.welcome.start}
      </PrimaryActionButton>

      <BottomActionBar
        onAccessibility={onAccessibility}
        onHelp={onHelp}
        onLanguage={onLanguage}
      />
    </div>
  );
}
