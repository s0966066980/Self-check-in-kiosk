import { CheckCircle2, Home } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GlassPanel } from "../../components/kiosk/GlassPanel";
import { useI18n } from "../../i18n/I18nContext";

type CompletePageProps = {
  confirmationCode: string | null;
  onHome: () => void;
  countdownSeconds?: number;
};

export function CompletePage({
  confirmationCode,
  onHome,
  countdownSeconds = 0,
}: CompletePageProps) {
  const { messages } = useI18n();
  const t = messages.complete;
  const [remaining, setRemaining] = useState(countdownSeconds);
  const finishedRef = useRef(false);

  useEffect(() => {
    finishedRef.current = false;
    setRemaining(countdownSeconds);
  }, [countdownSeconds]);

  useEffect(() => {
    if (countdownSeconds <= 0 || finishedRef.current) {
      return;
    }

    if (remaining <= 0) {
      finishedRef.current = true;
      onHome();
      return;
    }

    const timer = window.setTimeout(() => {
      setRemaining((value) => value - 1);
    }, 1_000);

    return () => window.clearTimeout(timer);
  }, [countdownSeconds, onHome, remaining]);

  return (
    <div className="page flow-page complete-page">
      <GlassPanel className="complete-panel" ariaLabel={t.panelLabel}>
        <CheckCircle2 aria-hidden="true" size={64} strokeWidth={1.5} />
        <header>
          <p className="eyebrow">{t.eyebrow}</p>
          <h1>{t.title}</h1>
          <p>
            {t.codePrefix} {confirmationCode ?? "KIOSK-20260708"}
          </p>
          {countdownSeconds > 0 ? (
            <p className="countdown-copy" aria-live="polite">
              {t.countdown(Math.max(remaining, 0))}
            </p>
          ) : null}
        </header>
      </GlassPanel>

      <button className="secondary-action" type="button" onClick={onHome}>
        <Home aria-hidden="true" size={24} />
        {t.backHome}
      </button>
    </div>
  );
}
