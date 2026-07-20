import {
  BadgeCheck,
  BellRing,
  BookOpen,
  CheckCircle2,
  Lightbulb,
  RefreshCcw,
  ScanLine,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { GlassPanel } from "../../components/kiosk/GlassPanel";
import { PrimaryActionButton } from "../../components/kiosk/PrimaryActionButton";
import type { IdentityDocument } from "../../features/check-in/flowTypes";
import { useI18n } from "../../i18n/I18nContext";

type ReviewIdentityPageProps = {
  identity: IdentityDocument | null;
  onConfirm: () => void;
  onRescan: () => void;
  /** How many times「資料不正確」has already been pressed this session. */
  dataIncorrectCount: number;
  onDataIncorrect: () => void;
  onStaffAssist?: () => void;
  /** After staff is notified, return to welcome. */
  onHome?: () => void;
  onVoiceHint?: (message: string) => void;
};

/** After this many「資料不正確」presses, next press opens help modal. */
export const DATA_INCORRECT_HELP_THRESHOLD = 3;

function localizeDocumentType(
  documentType: IdentityDocument["documentType"],
  passport: string,
  idCard: string,
): string {
  return documentType === "護照" ? passport : idCard;
}

export function ReviewIdentityPage({
  identity,
  onConfirm,
  onRescan,
  dataIncorrectCount,
  onDataIncorrect,
  onStaffAssist,
  onHome,
  onVoiceHint,
}: ReviewIdentityPageProps) {
  const { messages } = useI18n();
  const t = messages.review;
  const [helpOpen, setHelpOpen] = useState(false);
  const [staffNotified, setStaffNotified] = useState(false);

  useEffect(() => {
    if (!staffNotified) {
      return;
    }
    const timer = window.setTimeout(() => {
      setStaffNotified(false);
      setHelpOpen(false);
      onHome?.();
    }, 2_000);
    return () => window.clearTimeout(timer);
  }, [staffNotified, onHome]);

  const handleDataIncorrect = () => {
    // After 3 previous presses, offer help instead of silently rescanning again.
    if (dataIncorrectCount >= DATA_INCORRECT_HELP_THRESHOLD) {
      onVoiceHint?.(
        `${t.needHelpTitle}. ${t.needHelpBody}. ${t.placementTitle}. ${t.placementSubtitle}. ${t.placementSteps.flat}. ${t.placementSteps.light}. ${t.placementSteps.still}`,
      );
      setHelpOpen(true);
      setStaffNotified(false);
      return;
    }
    onDataIncorrect();
    onRescan();
  };

  const handleNotifyStaff = () => {
    onStaffAssist?.();
    onVoiceHint?.(
      `${t.staffNotifiedTitle}. ${t.staffNotifiedBody}. ${t.staffNotifiedHint}`,
    );
    setStaffNotified(true);
  };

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

      <GlassPanel className="identity-panel" ariaLabel={t.title}>
        <div className="identity-avatar">
          <BadgeCheck aria-hidden="true" size={36} strokeWidth={1.8} />
        </div>
        <dl className="identity-list">
          <div>
            <dt>{t.fields.fullName}</dt>
            <dd>{identity.fullName}</dd>
          </div>
          <div>
            <dt>{t.fields.documentType}</dt>
            <dd>
              {localizeDocumentType(
                identity.documentType,
                t.documentTypes.passport,
                t.documentTypes.idCard,
              )}
            </dd>
          </div>
          <div>
            <dt>{t.fields.documentNumber}</dt>
            <dd>{identity.documentNumber}</dd>
          </div>
          <div>
            <dt>{t.fields.nationality}</dt>
            <dd>{identity.nationality}</dd>
          </div>
          <div>
            <dt>{t.fields.birthDate}</dt>
            <dd>{identity.birthDate}</dd>
          </div>
          <div>
            <dt>{t.fields.expiresAt}</dt>
            <dd>{identity.expiresAt}</dd>
          </div>
        </dl>
      </GlassPanel>

      <div className="action-stack">
        <PrimaryActionButton onClick={onConfirm}>{t.confirm}</PrimaryActionButton>
        <button
          className="secondary-action"
          type="button"
          onClick={handleDataIncorrect}
        >
          <RefreshCcw aria-hidden="true" size={24} />
          {t.dataIncorrect}
        </button>
      </div>

      {helpOpen ? (
        <div
          className="help-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-help-title"
        >
          <div className="help-modal-panel">
            {staffNotified ? (
              <div className="help-modal-staff">
                <span className="help-modal-staff-icon" aria-hidden="true">
                  <BellRing size={36} strokeWidth={1.8} />
                  <CheckCircle2 className="help-modal-staff-check" size={22} />
                </span>
                <h2 id="review-help-title">{t.staffNotifiedTitle}</h2>
                <p className="help-modal-body">{t.staffNotifiedBody}</p>
                <p className="help-modal-countdown" aria-live="polite">
                  {t.staffNotifiedHint}
                </p>
              </div>
            ) : (
              <>
                <header className="help-modal-header">
                  <div>
                    <p className="eyebrow">{t.needHelpEyebrow}</p>
                    <h2 id="review-help-title">{t.needHelpTitle}</h2>
                  </div>
                  <button
                    type="button"
                    className="assistant-close"
                    onClick={() => setHelpOpen(false)}
                    aria-label={messages.common.close}
                  >
                    <X size={22} />
                  </button>
                </header>
                <p className="help-modal-body">{t.needHelpBody}</p>
                <section
                  className="passport-placement passport-placement-in-modal"
                  aria-label={t.placementTitle}
                >
                  <header className="passport-placement-header">
                    <BookOpen size={22} aria-hidden="true" strokeWidth={2} />
                    <div>
                      <strong>{t.placementTitle}</strong>
                      <span>{t.placementSubtitle}</span>
                    </div>
                  </header>
                  <ol className="passport-placement-steps">
                    <li>
                      <ScanLine size={18} aria-hidden="true" />
                      <span>{t.placementSteps.flat}</span>
                    </li>
                    <li>
                      <Lightbulb size={18} aria-hidden="true" />
                      <span>{t.placementSteps.light}</span>
                    </li>
                    <li>
                      <CheckCircle2 size={18} aria-hidden="true" />
                      <span>{t.placementSteps.still}</span>
                    </li>
                  </ol>
                </section>
                <div className="help-modal-actions">
                  <button
                    type="button"
                    className="primary-action help-modal-action"
                    onClick={handleNotifyStaff}
                  >
                    <span>{t.notifyStaff}</span>
                  </button>
                  <button
                    type="button"
                    className="secondary-action"
                    onClick={() => {
                      setHelpOpen(false);
                      onDataIncorrect();
                      onRescan();
                    }}
                  >
                    <RefreshCcw aria-hidden="true" size={22} />
                    {t.tryRescanAgain}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
