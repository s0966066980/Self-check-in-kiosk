import {
  AlertTriangle,
  BadgeCheck,
  BellRing,
  BookOpen,
  CheckCircle2,
  Lightbulb,
  Pencil,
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
  onUpdateIdentity: (identity: IdentityDocument) => void;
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
  return documentType === "passport" ? passport : idCard;
}

export function ReviewIdentityPage({
  identity,
  onConfirm,
  onUpdateIdentity,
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
  const [isEditing, setIsEditing] = useState(false);
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [savedMessage, setSavedMessage] = useState(false);
  const isNationalId = identity?.documentType === "national_id";
  const [draft, setDraft] = useState(() => ({
    fullName: identity?.fullName ?? "",
    documentNumber: identity?.documentNumber ?? "",
    nationality: identity?.nationality ?? "",
    birthDate: identity?.birthDate ?? "",
    expiresAt: identity?.expiresAt ?? "",
    issuedAt: identity?.issuedAt ?? "",
    issueType: identity?.issueType ?? "",
    issuePlace: identity?.issuePlace ?? "",
  }));

  useEffect(() => {
    if (!identity || isEditing) return;
    setDraft({
      fullName: identity.fullName,
      documentNumber: identity.documentNumber,
      nationality: identity.nationality,
      birthDate: identity.birthDate,
      expiresAt: identity.expiresAt ?? "",
      issuedAt: identity.issuedAt ?? "",
      issueType: identity.issueType ?? "",
      issuePlace: identity.issuePlace ?? "",
    });
  }, [identity, isEditing]);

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

  const beginEditing = () => {
    if (!identity) return;
    setDraft({
      fullName: identity.fullName,
      documentNumber: identity.documentNumber,
      nationality: identity.nationality,
      birthDate: identity.birthDate,
      expiresAt: identity.expiresAt ?? "",
      issuedAt: identity.issuedAt ?? "",
      issueType: identity.issueType ?? "",
      issuePlace: identity.issuePlace ?? "",
    });
    setEditErrors({});
    setSavedMessage(false);
    setIsEditing(true);
  };

  const saveEdits = () => {
    if (!identity) return;
    const required = [
      "fullName",
      "documentNumber",
      "nationality",
      "birthDate",
      ...(identity.documentType === "national_id"
        ? (["issuedAt", "issueType", "issuePlace"] as const)
        : []),
    ] as const;
    const errors = Object.fromEntries(
      required
        .filter((field) => !draft[field].trim())
        .map((field) => [field, t.requiredField]),
    );
    if (Object.keys(errors).length > 0) {
      setEditErrors(errors);
      return;
    }
    const values = {
      fullName: draft.fullName.trim(),
      documentNumber: draft.documentNumber.trim().toUpperCase(),
      nationality: draft.nationality.trim().toUpperCase(),
      birthDate: draft.birthDate,
      expiresAt:
        identity.documentType === "national_id" ? null : draft.expiresAt || null,
      issuedAt:
        identity.documentType === "national_id" ? draft.issuedAt || null : null,
      issueType:
        identity.documentType === "national_id"
          ? draft.issueType.trim() || null
          : null,
      issuePlace:
        identity.documentType === "national_id"
          ? draft.issuePlace.trim() || null
          : null,
    };
    const manualField = (value: string | null, optional = false) => ({
      value,
      confidence: null,
      source: "manual" as const,
      validation: value ? "valid" as const : optional ? "not_applicable" as const : "invalid" as const,
    });
    onUpdateIdentity({
      ...identity,
      ...values,
      fields: {
        ...identity.fields,
        fullName: manualField(values.fullName),
        documentNumber: manualField(values.documentNumber),
        nationality: manualField(values.nationality),
        birthDate: manualField(values.birthDate),
        expiresAt: manualField(values.expiresAt, true),
        issuedAt: manualField(
          values.issuedAt,
          identity.documentType !== "national_id",
        ),
        issueType: manualField(
          values.issueType,
          identity.documentType !== "national_id",
        ),
        issuePlace: manualField(
          values.issuePlace,
          identity.documentType !== "national_id",
        ),
      },
    });
    setEditErrors({});
    setIsEditing(false);
    setSavedMessage(true);
    onVoiceHint?.(t.changesSaved);
  };

  if (!identity) {
    return (
      <div className="page flow-page review-page">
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

  const renderIdentityValue = (fieldName: string, value: string | null) => {
    const field = identity.fields?.[fieldName];
    const needsReview =
      field?.validation === "invalid" ||
      (field?.confidence !== null &&
        field?.confidence !== undefined &&
        field.confidence < 0.85);

    return (
      <dd>
        <span className="identity-field-value">{value ?? t.notApplicable}</span>
        {field?.confidence !== null && field?.confidence !== undefined ? (
          <span
            className={`identity-field-meta${needsReview ? " is-warning" : ""}`}
          >
            {Math.round(field.confidence * 100)}% ·{" "}
            {needsReview ? t.confidenceNeedsReview : t.confidenceValid}
          </span>
        ) : null}
      </dd>
    );
  };

  return (
    <div className="page flow-page review-page">
      <header className="page-header">
        <p className="eyebrow">{t.eyebrow}</p>
        <h1>{t.title}</h1>
        <p>{t.description}</p>
      </header>

      {identity.verificationStatus === "needs_review" ? (
        <div className="recognition-review-banner" role="alert">
          <AlertTriangle aria-hidden="true" size={22} />
          <span>{t.verificationNeedsReview}</span>
        </div>
      ) : null}

      {savedMessage ? <div className="identity-save-message" role="status"><CheckCircle2 aria-hidden="true" size={20} />{t.changesSaved}</div> : null}

      <GlassPanel className="identity-panel" ariaLabel={t.title}>
        <div className="identity-avatar">
          <BadgeCheck aria-hidden="true" size={36} strokeWidth={1.8} />
        </div>
        {isEditing ? (
          <div className="identity-edit-form">
            <p>{t.editDescription}</p>
            {(
              (
                [
                  ["fullName", t.fields.fullName, "text", true],
                  ["documentNumber", t.fields.documentNumber, "text", true],
                  ["nationality", t.fields.nationality, "text", true],
                  ["birthDate", t.fields.birthDate, "date", true],
                  ...(isNationalId
                    ? ([
                        ["issuedAt", t.fields.issuedAt, "date", true],
                        ["issueType", t.fields.issueType, "text", true],
                        ["issuePlace", t.fields.issuePlace, "text", true],
                      ] as const)
                    : ([["expiresAt", t.fields.expiresAt, "date", false]] as const)),
                ] as const
              )
            ).map(([field, label, type, required]) => (
              <label className={`identity-edit-field${editErrors[field] ? " has-error" : ""}`} key={field}>
                <span>{label}{required ? " *" : ""}</span>
                <input
                  aria-invalid={Boolean(editErrors[field])}
                  autoComplete="off"
                  onChange={(event) => {
                    setDraft((current) => ({ ...current, [field]: event.target.value }));
                    if (editErrors[field]) setEditErrors((current) => ({ ...current, [field]: "" }));
                  }}
                  type={type}
                  value={draft[field]}
                />
                {editErrors[field] ? <small role="alert">{editErrors[field]}</small> : null}
              </label>
            ))}
          </div>
        ) : <dl className="identity-list">
          <div>
            <dt>{t.fields.fullName}</dt>
            {renderIdentityValue("fullName", identity.fullName)}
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
            {renderIdentityValue("documentNumber", identity.documentNumber)}
          </div>
          <div>
            <dt>{t.fields.nationality}</dt>
            {renderIdentityValue("nationality", identity.nationality)}
          </div>
          <div>
            <dt>{t.fields.birthDate}</dt>
            {renderIdentityValue("birthDate", identity.birthDate)}
          </div>
          {isNationalId ? (
            <>
              <div>
                <dt>{t.fields.issuedAt}</dt>
                {renderIdentityValue("issuedAt", identity.issuedAt ?? null)}
              </div>
              <div>
                <dt>{t.fields.issueType}</dt>
                {renderIdentityValue("issueType", identity.issueType ?? null)}
              </div>
              <div>
                <dt>{t.fields.issuePlace}</dt>
                {renderIdentityValue("issuePlace", identity.issuePlace ?? null)}
              </div>
            </>
          ) : (
            <div>
              <dt>{t.fields.expiresAt}</dt>
              {renderIdentityValue("expiresAt", identity.expiresAt)}
            </div>
          )}
        </dl>}
      </GlassPanel>

      <div className="action-stack">
        {isEditing ? (
          <>
            <PrimaryActionButton onClick={saveEdits}>{t.saveChanges}</PrimaryActionButton>
            <button className="secondary-action" type="button" onClick={() => { setIsEditing(false); setEditErrors({}); }}><X aria-hidden="true" size={22} />{t.cancelEdit}</button>
          </>
        ) : (
          <>
            <PrimaryActionButton onClick={onConfirm}>{t.confirm}</PrimaryActionButton>
            <button className="secondary-action" type="button" onClick={beginEditing}><Pencil aria-hidden="true" size={22} />{t.edit}</button>
            <button
              className="secondary-action"
              type="button"
              onClick={handleDataIncorrect}
            >
              <RefreshCcw aria-hidden="true" size={24} />
              {t.dataIncorrect}
            </button>
          </>
        )}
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
