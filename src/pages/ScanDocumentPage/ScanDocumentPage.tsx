import { AlertCircle, FileScan, LoaderCircle, RotateCcw } from "lucide-react";
import { GlassPanel } from "../../components/kiosk/GlassPanel";
import { PrimaryActionButton } from "../../components/kiosk/PrimaryActionButton";
import type { ScanStatus } from "../../features/check-in/flowTypes";
import { useI18n } from "../../i18n/I18nContext";

type ScanDocumentPageProps = {
  scanStatus: ScanStatus;
  errorMessage: string | null;
  isOnline: boolean;
  onScan: () => void;
  onCancel: () => void;
};

export function ScanDocumentPage({
  scanStatus,
  errorMessage,
  isOnline,
  onScan,
  onCancel,
}: ScanDocumentPageProps) {
  const { messages } = useI18n();
  const t = messages.scan;
  const isScanning = scanStatus === "scanning";
  const hasError = scanStatus === "error";
  const canScan = !isScanning && isOnline;

  const statusTitle = !isOnline
    ? messages.common.offline
    : isScanning
      ? t.scanning
      : hasError
        ? t.failed
        : t.waiting;

  const statusDetail = !isOnline
    ? messages.common.offlineHint
    : isScanning
      ? t.scanningHint
      : hasError && errorMessage
        ? errorMessage
        : t.waitingHint;

  return (
    <div className="page flow-page">
      <header className="page-header">
        <p className="eyebrow">{t.eyebrow}</p>
        <h1>{t.title}</h1>
        <p>{t.description}</p>
      </header>

      <GlassPanel className="scanner-panel" ariaLabel={t.title}>
        <div
          className={`scanner-frame ${isScanning ? "is-scanning" : ""} ${
            hasError ? "is-error" : ""
          }`}
        >
          {isScanning ? (
            <LoaderCircle
              aria-hidden="true"
              className="spin-icon"
              size={56}
              strokeWidth={1.7}
            />
          ) : hasError ? (
            <AlertCircle aria-hidden="true" size={56} strokeWidth={1.7} />
          ) : (
            <FileScan aria-hidden="true" size={56} strokeWidth={1.7} />
          )}
          {!isScanning && !hasError ? <span className="scanner-line" /> : null}
        </div>
        <div className="status-copy" aria-live="polite">
          <strong>{statusTitle}</strong>
          <span>{statusDetail}</span>
        </div>
      </GlassPanel>

      <div className="action-stack">
        <PrimaryActionButton
          disabled={!canScan}
          onClick={onScan}
          aria-busy={isScanning}
        >
          {isScanning ? t.scanningAction : hasError ? t.retry : t.scan}
        </PrimaryActionButton>
        <button
          className="secondary-action"
          type="button"
          onClick={onCancel}
          disabled={isScanning}
        >
          <RotateCcw aria-hidden="true" size={24} />
          {t.cancel}
        </button>
      </div>
    </div>
  );
}
