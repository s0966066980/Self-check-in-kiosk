import { CalendarCheck, MapPin, RefreshCcw, ShieldCheck } from "lucide-react";
import { useMemo } from "react";
import { GlassPanel } from "../../components/kiosk/GlassPanel";
import { PrimaryActionButton } from "../../components/kiosk/PrimaryActionButton";
import type {
  IdentityDocument,
  SubmitStatus,
} from "../../features/check-in/flowTypes";
import { useI18n } from "../../i18n/I18nContext";

type ConfirmCheckInPageProps = {
  identity: IdentityDocument | null;
  submitStatus: SubmitStatus;
  errorMessage: string | null;
  isOnline: boolean;
  channelCode: string;
  onComplete: () => void;
  onRescan: () => void;
};

function formatCheckInDateTime(date: Date, locale: string): string {
  const tag = locale === "en" ? "en-US" : locale === "ja" ? "ja-JP" : "zh-TW";
  return date.toLocaleString(tag, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function ConfirmCheckInPage({
  identity,
  submitStatus,
  errorMessage,
  isOnline,
  channelCode,
  onComplete,
  onRescan,
}: ConfirmCheckInPageProps) {
  const { locale, messages } = useI18n();
  const t = messages.confirm;
  const checkInAt = useMemo(
    () => formatCheckInDateTime(new Date(), locale),
    [locale],
  );
  const isSubmitting = submitStatus === "submitting";
  const hasError = submitStatus === "error";
  const canSubmit = Boolean(identity) && isOnline && !isSubmitting;

  if (!identity) {
    return (
      <div className="page flow-page">
        <header className="page-header">
          <h1>{t.title}</h1>
          <p>{t.missing}</p>
        </header>
        <button className="secondary-action" type="button" onClick={onRescan}>
          <RefreshCcw aria-hidden="true" size={24} />
          {t.rescan}
        </button>
      </div>
    );
  }

  return (
    <div className="page flow-page">
      <header className="page-header">
        <p className="eyebrow">{t.eyebrow}</p>
        <h1>{t.title}</h1>
        <p>{t.description}</p>
      </header>

      <GlassPanel className="confirmation-panel" ariaLabel={t.summaryLabel}>
        <div className="summary-row">
          <ShieldCheck aria-hidden="true" size={30} />
          <div>
            <strong>{identity.fullName}</strong>
            <span>{identity.documentNumber}</span>
          </div>
        </div>
        <div className="summary-row">
          <CalendarCheck aria-hidden="true" size={30} />
          <div>
            <strong>{checkInAt}</strong>
            <span>{t.timeSynced}</span>
          </div>
        </div>
        <div className="summary-row">
          <MapPin aria-hidden="true" size={30} />
          <div>
            <strong>{t.channel(channelCode)}</strong>
            <span>{t.channelHint}</span>
          </div>
        </div>
      </GlassPanel>

      <div className="status-copy confirm-status" aria-live="polite">
        {!isOnline ? (
          <>
            <strong>{messages.common.offline}</strong>
            <span>{messages.common.offlineHint}</span>
          </>
        ) : hasError && errorMessage ? (
          <>
            <strong>{t.failed}</strong>
            <span>{errorMessage}</span>
          </>
        ) : isSubmitting ? (
          <>
            <strong>{t.submitting.replace("…", "")}</strong>
            <span>{t.submittingHint}</span>
          </>
        ) : null}
      </div>

      <div className="action-stack">
        <PrimaryActionButton
          disabled={!canSubmit}
          onClick={onComplete}
          aria-busy={isSubmitting}
        >
          {isSubmitting ? t.submitting : hasError ? t.retry : t.submit}
        </PrimaryActionButton>
        <button
          className="secondary-action"
          type="button"
          onClick={onRescan}
          disabled={isSubmitting}
        >
          {t.rescan}
        </button>
      </div>
    </div>
  );
}
