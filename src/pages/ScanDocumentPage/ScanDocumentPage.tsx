import {
  AlertCircle,
  Camera,
  Check,
  ChevronLeft,
  LoaderCircle,
  RotateCcw,
  ScanSearch,
  Upload,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GlassPanel } from "../../components/kiosk/GlassPanel";
import { PrimaryActionButton } from "../../components/kiosk/PrimaryActionButton";
import type {
  ScanStatus,
} from "../../features/check-in/flowTypes";
import type {
  DocumentScanInput,
  RealtimeScanResult,
} from "../../features/check-in/services/types";
import { useI18n } from "../../i18n/I18nContext";

type DocumentChoice = "id-card" | "passport";
type CaptureMode = "choose" | "camera";
type CameraStatus = "idle" | "opening" | "ready" | "error";
type DetectionStatus = "waiting" | "analyzing" | "retrying" | "detected";
const PLACEMENT_GUIDANCE_DELAY_MS = 1_000;
const AUTO_SCAN_INITIAL_DELAY_MS = 700;
const AUTO_SCAN_RETRY_DELAY_MS = 1_200;

type ScanDocumentPageProps = {
  scanStatus: ScanStatus;
  errorMessage: string | null;
  isOnline: boolean;
  onScan: (input: DocumentScanInput) => void;
  onDetectFrame: (input: DocumentScanInput) => Promise<RealtimeScanResult>;
  onCancel: () => void;
  onVoiceHint?: (message: string) => void;
};

function DocumentTypeIcon({ type }: { type: DocumentChoice }) {
  if (type === "id-card") {
    return (
      <svg aria-hidden="true" className="document-artwork" viewBox="0 0 240 150">
        <rect x="5" y="5" width="230" height="140" rx="12" fill="#fffaf1" stroke="#b78d56" strokeWidth="3" />
        <path d="M5 35h230" stroke="#d84b3e" strokeWidth="3" />
        <rect x="19" y="52" width="61" height="73" rx="5" fill="#dce8e0" />
        <circle cx="49.5" cy="75" r="13" fill="#8ca79a" />
        <path d="M28 116c3-19 12-28 22-28s19 9 22 28" fill="#8ca79a" />
        <text x="120" y="25" textAnchor="middle" fill="#a52f2a" fontSize="14" fontWeight="800">中華民國國民身分證</text>
        <circle cx="218" cy="22" r="9" fill="#234f91" />
        <path d="m218 15 2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="white" />
      </svg>
    );
  }

  return (
    <svg aria-hidden="true" className="document-artwork document-artwork-passport" viewBox="0 0 180 240">
      <rect x="5" y="5" width="170" height="230" rx="12" fill="#1a3a5c" stroke="#d7bd77" strokeWidth="3" />
      <text x="90" y="40" textAnchor="middle" fill="#f1dfa7" fontSize="11" fontWeight="700">PASSPORT</text>
      <circle cx="90" cy="115" r="34" fill="none" stroke="#f1dfa7" strokeWidth="3" />
      <path d="M90 80v70M55 115h70M66 91c14 12 34 12 48 0M66 139c14-12 34-12 48 0M90 81c-22 23-22 45 0 68M90 81c22 23 22 45 0 68" fill="none" stroke="#f1dfa7" strokeWidth="2" />
      <rect x="58" y="168" width="64" height="10" rx="2" fill="#c9a84c" opacity=".85" />
      <text x="90" y="205" textAnchor="middle" fill="#f1dfa7" fontSize="16" fontWeight="800">PASSPORT</text>
      <text x="90" y="222" textAnchor="middle" fill="#f1dfa7" fontSize="9">SAMPLE</text>
    </svg>
  );
}

function IdCardArtwork({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="document-artwork"
      viewBox="0 0 240 150"
    >
      <rect x="5" y="5" width="230" height="140" rx="10" fill="#fffdf6" stroke="#9b7250" strokeWidth="3" />
      <rect x="7" y="7" width="226" height="29" rx="8" fill="#f6e5dc" />
      <path d="M7 36h226" stroke="#b7302a" strokeWidth="3" />
      <text x="120" y="27" textAnchor="middle" fill="#9d2523" fontSize="15" fontWeight="900">中華民國國民身分證</text>
      <rect x="18" y="48" width="64" height="80" rx="4" fill="#e8e0d2" stroke="#92785d" strokeWidth="1.5" />
      <circle cx="50" cy="73" r="14" fill="#806c5b" />
      <path d="M27 119c3-21 13-31 23-31s20 10 23 31" fill="#806c5b" />
      <text x="146" y="56" textAnchor="middle" fill="#7d2928" fontSize="10" fontWeight="900">國 民 身 分 證</text>
      <text x="96" y="76" fill="#63564a" fontSize="8" fontWeight="800">姓名</text>
      <rect x="121" y="69" width="82" height="8" rx="2" fill="#6f6257" opacity=".66" />
      <text x="96" y="96" fill="#63564a" fontSize="8" fontWeight="800">統一編號</text>
      <text x="145" y="96" fill="#463d35" fontSize="10" fontWeight="900">A123456789</text>
      {!compact ? <>
        <text x="96" y="116" fill="#63564a" fontSize="8" fontWeight="800">出生日期</text>
        <rect x="139" y="109" width="64" height="7" rx="2" fill="#6f6257" opacity=".5" />
        <path d="M95 128h109" stroke="#c9b7a3" strokeWidth="2" />
      </> : null}
      <circle cx="218" cy="21" r="10" fill="#214c8d" />
      <path d="m218 13 2.2 5.4 5.8 2.2-5.8 2.2-2.2 5.4-2.2-5.4-5.8-2.2 5.8-2.2z" fill="white" />
    </svg>
  );
}

function PassportArtwork({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="document-artwork document-artwork-passport"
      viewBox="0 0 320 190"
    >
      <path d="M10 18c47-10 98-7 148 6v155c-49-12-99-15-148-5z" fill="#f8f2df" stroke="#1a3a5c" strokeWidth="4" />
      <path d="M310 18c-47-10-98-7-148 6v155c49-12 99-15 148-5z" fill="#fffaf0" stroke="#1a3a5c" strokeWidth="4" />
      <path d="M158 24c2 51 2 103 2 155M162 24c-2 51-2 103-2 155" stroke="#9b8b6e" strokeWidth="2" />
      <path d="M20 31c42-7 84-4 128 6" fill="none" stroke="#d6c8a9" strokeWidth="2" />
      <path d="M300 31c-42-7-84-4-128 6" fill="none" stroke="#d6c8a9" strokeWidth="2" />
      <text x="84" y="48" textAnchor="middle" fill="#1a3a5c" fontSize="10" fontWeight="900">PASSPORT</text>
      <text x="84" y="61" textAnchor="middle" fill="#1a3a5c" fontSize="6.5" fontWeight="700">SAMPLE PASSPORT</text>
      <rect x="27" y="71" width="48" height="62" rx="3" fill="#d8d3c7" stroke="#807665" />
      <circle cx="51" cy="89" r="10" fill="#776f64" />
      <path d="M33 126c2-17 9-25 18-25s16 8 18 25" fill="#776f64" />
      <text x="85" y="78" fill="#665c4d" fontSize="6" fontWeight="800">NAME</text>
      <rect x="85" y="83" width="60" height="6" rx="2" fill="#655e54" opacity=".58" />
      <text x="85" y="101" fill="#665c4d" fontSize="6" fontWeight="800">PASSPORT NO.</text>
      <text x="85" y="112" fill="#39342e" fontSize="8" fontWeight="900">P00000000</text>
      {!compact ? <>
        <text x="85" y="128" fill="#665c4d" fontSize="6" fontWeight="800">NATIONALITY</text>
        <text x="85" y="139" fill="#39342e" fontSize="8" fontWeight="900">XXX</text>
      </> : null}
      <circle cx="233" cy="91" r="29" fill="none" stroke="#b7aa8c" strokeWidth="2" />
      <path d="M233 62v58M204 91h58M213 71c12 10 28 10 40 0M213 111c12-10 28-10 40 0M233 63c-18 19-18 37 0 56M233 63c18 19 18 37 0 56" fill="none" stroke="#b7aa8c" strokeWidth="1.5" />
      <text x="235" y="139" textAnchor="middle" fill="#1a3a5c" fontSize="7" fontWeight="900">PERSONAL DATA PAGE</text>
      <path d="M178 151h108M178 158h108M178 165h108" stroke="#4a443b" strokeWidth="3" strokeDasharray="3 2" />
      <rect x="11" y="164" width="298" height="13" rx="4" fill="#1a3a5c" opacity=".1" />
    </svg>
  );
}

function DocumentArtwork({ type, compact = false }: { type: DocumentChoice; compact?: boolean }) {
  return type === "id-card" ? <IdCardArtwork compact={compact} /> : <PassportArtwork compact={compact} />;
}

export function ScanDocumentPage({
  scanStatus,
  errorMessage,
  isOnline,
  onScan,
  onDetectFrame,
  onCancel,
  onVoiceHint,
}: ScanDocumentPageProps) {
  const { messages } = useI18n();
  const t = messages.scan;
  const [documentType, setDocumentType] = useState<DocumentChoice>("id-card");
  const [isPreparing, setIsPreparing] = useState(false);
  const [showPlacement, setShowPlacement] = useState(false);
  const [captureMode, setCaptureMode] = useState<CaptureMode>("choose");
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>("idle");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectionStatus, setDetectionStatus] = useState<DetectionStatus>("waiting");
  const [detectionMessage, setDetectionMessage] = useState<string | null>(null);
  const uploadButtonRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraRequestRef = useRef(0);
  const detectionSessionRef = useRef(0);
  const detectionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isScanning = scanStatus === "scanning";
  const hasError = scanStatus === "error";
  const isBusy = isPreparing || isScanning;
  const canStart = !isBusy && isOnline;

  const stopCamera = () => {
    cameraRequestRef.current += 1;
    detectionSessionRef.current += 1;
    if (detectionTimerRef.current) clearTimeout(detectionTimerRef.current);
    detectionTimerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraStatus("idle");
    setDetectionStatus("waiting");
    setDetectionMessage(null);
  };

  const closePlacement = () => {
    stopCamera();
    setCaptureMode("choose");
    setCameraError(null);
    setShowPlacement(false);
  };

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (detectionTimerRef.current) clearTimeout(detectionTimerRef.current);
    detectionSessionRef.current += 1;
    cameraRequestRef.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    if (!showPlacement) return;
    if (captureMode === "choose") uploadButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePlacement();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [captureMode, showPlacement]);

  useEffect(() => {
    if (cameraStatus !== "ready" || !videoRef.current || !streamRef.current) return;
    videoRef.current.srcObject = streamRef.current;
    void videoRef.current.play().catch(() => {
      stopCamera();
      setCameraStatus("error");
      setCameraError(t.cameraUnavailable);
    });
  }, [cameraStatus, t.cameraUnavailable]);

  const captureVideoFrame = useCallback((): Promise<File | null> => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      return Promise.resolve(null);
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) return Promise.resolve(null);
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        resolve(blob
          ? new File([blob], `live-document-${Date.now()}.jpg`, { type: "image/jpeg" })
          : null);
      }, "image/jpeg", 0.92);
    });
  }, []);

  useEffect(() => {
    if (captureMode !== "camera" || cameraStatus !== "ready") return;
    const sessionId = detectionSessionRef.current + 1;
    detectionSessionRef.current = sessionId;
    let cancelled = false;

    const schedule = (delay: number) => {
      if (cancelled || detectionSessionRef.current !== sessionId) return;
      detectionTimerRef.current = setTimeout(() => void analyzeFrame(), delay);
    };

    const analyzeFrame = async () => {
      if (cancelled || detectionSessionRef.current !== sessionId) return;
      const image = await captureVideoFrame();
      if (!image) {
        setDetectionStatus("waiting");
        setDetectionMessage(t.cameraNotReady);
        schedule(AUTO_SCAN_RETRY_DELAY_MS);
        return;
      }

      setDetectionStatus("analyzing");
      setDetectionMessage(t.autoAnalyzingHint);
      const result = await onDetectFrame({
        documentType: documentType === "id-card" ? "national_id" : "passport",
        captureSide: documentType === "id-card" ? "front" : "bio_page",
        image,
      });
      if (cancelled || detectionSessionRef.current !== sessionId) return;
      if (result.status === "detected") {
        setDetectionStatus("detected");
        setDetectionMessage(t.autoDetectedHint);
        return;
      }
      setDetectionStatus("retrying");
      setDetectionMessage(result.message);
      schedule(AUTO_SCAN_RETRY_DELAY_MS);
    };

    setDetectionStatus("waiting");
    setDetectionMessage(t.autoDetectingHint);
    schedule(AUTO_SCAN_INITIAL_DELAY_MS);
    return () => {
      cancelled = true;
      if (detectionTimerRef.current) clearTimeout(detectionTimerRef.current);
      detectionTimerRef.current = null;
    };
  }, [cameraStatus, captureMode, captureVideoFrame, documentType, onDetectFrame, t]);

  const scanFile = (file: File | null) => {
    if (!file) return;
    onVoiceHint?.(`${t.selectedFile}: ${file.name}. ${t.scanningHint}`);
    closePlacement();
    onScan({
      documentType: documentType === "id-card" ? "national_id" : "passport",
      captureSide: documentType === "id-card" ? "front" : "bio_page",
      image: file,
    });
  };

  const openCamera = async () => {
    setCaptureMode("camera");
    stopCamera();
    setCameraStatus("opening");
    setCameraError(null);
    const requestId = cameraRequestRef.current + 1;
    cameraRequestRef.current = requestId;

    if (window.isSecureContext === false) {
      setCameraStatus("error");
      setCameraError(t.cameraSecureContextRequired);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus("error");
      setCameraError(t.cameraUnavailable);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          height: { ideal: 1080 },
          width: { ideal: 1920 },
        },
      });
      if (cameraRequestRef.current !== requestId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setCameraStatus("ready");
      setDetectionStatus("waiting");
      setDetectionMessage(t.autoDetectingHint);
      onVoiceHint?.(t.cameraReady);
    } catch (error) {
      if (cameraRequestRef.current !== requestId) return;
      setCameraStatus("error");
      setCameraError(
        error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError")
          ? t.cameraPermissionDenied
          : t.cameraUnavailable,
      );
    }
  };

  const captureCameraImage = async () => {
    const image = await captureVideoFrame();
    if (!image) {
      setCameraStatus("error");
      setCameraError(t.cameraNotReady);
      return;
    }
    scanFile(image);
  };

  const startPreparation = () => {
    if (!canStart) return;
    setIsPreparing(true);
    onVoiceHint?.(`${t.preparing}. ${t.preparingHint}`);
    timerRef.current = setTimeout(() => {
      setIsPreparing(false);
      setShowPlacement(true);
      onVoiceHint?.(
        `${t.placementTitle}. ${
          documentType === "id-card"
            ? t.idPlacementDescription
            : t.passportPlacementDescription
        }. ${
          documentType === "id-card"
            ? t.idPlacementInstruction
            : t.passportPlacementInstruction
        }`,
      );
      timerRef.current = null;
    }, PLACEMENT_GUIDANCE_DELAY_MS);
  };

  const statusTitle = !isOnline
    ? messages.common.offline
    : isPreparing
      ? t.preparing
      : isScanning
        ? t.scanning
        : hasError
          ? t.failed
          : t.waiting;

  const statusDetail = !isOnline
    ? messages.common.offlineHint
    : isPreparing
      ? t.preparingHint
      : isScanning
        ? t.scanningHint
        : hasError && errorMessage
          ? errorMessage
          : t.waitingHint;

  return (
    <div className="page flow-page scan-upload-page">
      <header className="page-header">
        <p className="eyebrow">{t.eyebrow}</p>
        <h1>{t.title}</h1>
        <p>{t.description}</p>
      </header>

      <GlassPanel className="scanner-panel upload-scanner-panel" ariaLabel={t.title}>
        <fieldset className="document-type-fieldset" disabled={isBusy}>
          <legend>{t.documentTypeLabel}</legend>
          <div className="document-type-options">
            {(["id-card", "passport"] as const).map((type) => (
              <label className={`document-type-option ${documentType === type ? "is-selected" : ""}`} key={type}>
                <input
                  checked={documentType === type}
                  name="document-type"
                  onChange={() => setDocumentType(type)}
                  type="radio"
                  value={type}
                />
                <span className="document-type-thumb"><DocumentTypeIcon type={type} /></span>
                <span>{type === "id-card" ? t.idCard : t.passport}</span>
                {documentType === type ? <Check aria-hidden="true" size={18} /> : null}
              </label>
            ))}
          </div>
        </fieldset>

        <div className={`scan-upload-status ${hasError ? "is-error" : ""}`} aria-live="polite">
          {isBusy ? <LoaderCircle aria-hidden="true" className="spin-icon" size={28} /> : null}
          {hasError ? <AlertCircle aria-hidden="true" size={28} /> : null}
          <div className="status-copy">
            <strong>{statusTitle}</strong>
            <span>{statusDetail}</span>
          </div>
        </div>
      </GlassPanel>

      <div className="action-stack">
        <PrimaryActionButton disabled={!canStart} onClick={startPreparation} aria-busy={isBusy}>
          {isBusy ? t.scanningAction : hasError ? t.retry : t.startScan}
        </PrimaryActionButton>
        <button className="secondary-action" type="button" onClick={onCancel} disabled={isBusy}>
          <RotateCcw aria-hidden="true" size={24} />
          {t.cancel}
        </button>
      </div>

      {showPlacement ? (
        <div className="placement-overlay" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closePlacement();
        }}>
          <section aria-describedby="placement-description" aria-labelledby="placement-title" aria-modal="true" className="placement-dialog" role="dialog">
            <button aria-label={t.closePlacement} className="placement-close" onClick={closePlacement} type="button">
              <X aria-hidden="true" size={24} />
            </button>
            <header>
              <span className="placement-kicker">{documentType === "id-card" ? t.idCard : t.passport}</span>
              <h2 id="placement-title">{t.placementTitle}</h2>
              <p id="placement-description">
                {documentType === "id-card"
                  ? t.idPlacementDescription
                  : t.passportPlacementDescription}
              </p>
            </header>
            {captureMode === "choose" ? (
              <>
                <div className="placement-visual">
                  <div className={`placement-document placement-document-${documentType}`}>
                    <DocumentArtwork type={documentType} />
                  </div>
                  <div className="placement-arrow" aria-hidden="true"><span>↓</span></div>
                  <div className="scanner-bed">
                    <span>{t.placementSurface}</span>
                    <div className="scanner-alignment-mark" aria-hidden="true" />
                    <div className={`scanner-bed-document scanner-bed-document-${documentType}`}>
                      <DocumentArtwork type={documentType} compact />
                    </div>
                  </div>
                </div>
                <p className="placement-instruction">
                  <Check aria-hidden="true" size={20} />
                  {documentType === "id-card"
                    ? t.idPlacementInstruction
                    : t.passportPlacementInstruction}
                </p>
                <div className="capture-method-section">
                  <strong>{t.chooseCaptureMethod}</strong>
                  <div className="capture-method-options">
                    <button className="capture-method" onClick={() => fileInputRef.current?.click()} ref={uploadButtonRef} type="button">
                      <Upload aria-hidden="true" size={26} />
                      <span><strong>{t.uploadMethod}</strong><small>{t.uploadMethodHint}</small></span>
                    </button>
                    <input
                      accept="image/jpeg,image/png,image/webp"
                      className="capture-file-input"
                      onChange={(event) => {
                        scanFile(event.target.files?.[0] ?? null);
                        event.target.value = "";
                      }}
                      ref={fileInputRef}
                      type="file"
                    />
                    <button className="capture-method" onClick={() => void openCamera()} type="button">
                      <Camera aria-hidden="true" size={26} />
                      <span><strong>{t.cameraMethod}</strong><small>{t.cameraMethodHint}</small></span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="camera-capture">
                <div className={`camera-preview ${cameraStatus === "error" ? "is-error" : ""}`}>
                  <video aria-label={t.cameraPreviewLabel} autoPlay muted playsInline ref={videoRef} />
                  {cameraStatus === "ready" ? <div aria-hidden="true" className={`camera-frame camera-frame-${documentType}`} /> : null}
                  {cameraStatus === "opening" ? <div className="camera-message"><LoaderCircle aria-hidden="true" className="spin-icon" /><span>{t.cameraOpening}</span></div> : null}
                  {cameraStatus === "error" ? <div className="camera-message" role="alert"><AlertCircle aria-hidden="true" /><span>{cameraError}</span></div> : null}
                </div>
                {cameraStatus === "ready" ? (
                  <div className={`auto-detection-status is-${detectionStatus}`} aria-live="polite">
                    {detectionStatus === "analyzing" ? <LoaderCircle aria-hidden="true" className="spin-icon" size={22} /> : <ScanSearch aria-hidden="true" size={22} />}
                    <span>
                      <strong>{detectionStatus === "analyzing" ? t.autoAnalyzing : detectionStatus === "detected" ? t.autoDetected : t.autoDetecting}</strong>
                      <small>{detectionMessage ?? t.autoDetectingHint}</small>
                    </span>
                  </div>
                ) : null}
                <p className="camera-hint">{t.cameraHint}</p>
                <div className="placement-actions camera-actions">
                  <button className="secondary-action" onClick={() => {
                    stopCamera();
                    setCaptureMode("choose");
                    setCameraError(null);
                  }} type="button"><ChevronLeft aria-hidden="true" size={20} />{t.backToMethods}</button>
                  {cameraStatus === "error" ? (
                    <button className="placement-confirm" onClick={() => void openCamera()} type="button"><span>{t.retryCamera}</span><Camera aria-hidden="true" size={22} /></button>
                  ) : (
                    <button className="placement-confirm" disabled={cameraStatus !== "ready" || detectionStatus === "detected"} onClick={() => void captureCameraImage()} type="button"><span>{t.capturePhoto}</span><Camera aria-hidden="true" size={22} /></button>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
