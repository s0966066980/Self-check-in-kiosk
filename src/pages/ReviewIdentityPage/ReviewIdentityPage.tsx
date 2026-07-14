import { BadgeCheck, RefreshCcw } from "lucide-react";
import { GlassPanel } from "../../components/kiosk/GlassPanel";
import { PrimaryActionButton } from "../../components/kiosk/PrimaryActionButton";
import type { IdentityDocument } from "../../features/check-in/flowTypes";
import { useI18n } from "../../i18n/I18nContext";

type ReviewIdentityPageProps = {
  identity: IdentityDocument | null;
  onConfirm: () => void;
  onRescan: () => void;
};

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
}: ReviewIdentityPageProps) {
  const { messages } = useI18n();
  const t = messages.review;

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
        <button className="secondary-action" type="button" onClick={onRescan}>
          <RefreshCcw aria-hidden="true" size={24} />
          {t.rescan}
        </button>
      </div>
    </div>
  );
}
