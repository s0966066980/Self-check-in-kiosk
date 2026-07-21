import type { Locale } from "../../i18n/types";

export type KioskPage =
  | "welcome"
  | "scan"
  | "review"
  | "confirm"
  | "complete"
  | "language"
  | "help"
  | "accessibility";

export type FlowStep = "welcome" | "scan" | "review" | "complete";

export type DocumentType = "passport" | "national_id";

export type IdentityFieldResult = {
  value: string | null;
  confidence: number | null;
  source: "mrz" | "visual" | "derived" | "manual";
  validation: "valid" | "invalid" | "not_applicable" | "not_checked";
};

export type IdentityDocument = {
  fullName: string;
  documentType: DocumentType;
  documentNumber: string;
  nationality: string;
  birthDate: string;
  expiresAt: string | null;
  /** ROC national ID issue date (發證日期). Passport leaves this null. */
  issuedAt?: string | null;
  /** ROC national ID issue kind: 初發 / 補發 / 換發. */
  issueType?: string | null;
  /** ROC national ID issuing place, e.g. 北市. */
  issuePlace?: string | null;
  verificationStatus?: "accepted" | "needs_review";
  scanId?: string;
  fields?: Record<string, IdentityFieldResult>;
  qualityIssues?: string[];
  modelProfile?: string;
};

export type FlowErrorCode =
  | "SCAN_FAILED"
  | "SCAN_TIMEOUT"
  | "INVALID_IMAGE"
  | "IMAGE_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "LOW_RESOLUTION"
  | "DOCUMENT_CROPPED"
  | "BLUR_DETECTED"
  | "GLARE_DETECTED"
  | "WRONG_DOCUMENT_TYPE"
  | "WRONG_DOCUMENT_SIDE"
  | "UNSUPPORTED_DOCUMENT_LAYOUT"
  | "MULTIPLE_DOCUMENTS"
  | "OCR_LOW_CONFIDENCE"
  | "MRZ_NOT_FOUND"
  | "MRZ_CHECKSUM_FAILED"
  | "DOCUMENT_EXPIRED"
  | "OCR_UNAVAILABLE"
  | "OCR_BUSY"
  | "SUBMIT_FAILED"
  | "OFFLINE";

export type ScanStatus = "idle" | "scanning" | "error";
export type SubmitStatus = "idle" | "submitting" | "error";

export type AccessibilitySettings = {
  highContrast: boolean;
  largeText: boolean;
  voiceHints: boolean;
};

export type CheckInState = {
  page: KioskPage;
  activeStep: FlowStep;
  identity: IdentityDocument | null;
  confirmationCode: string | null;
  scanStatus: ScanStatus;
  submitStatus: SubmitStatus;
  errorCode: FlowErrorCode | null;
  errorMessage: string | null;
  locale: Locale;
  accessibility: AccessibilitySettings;
};

export type CheckInAction =
  | { type: "START_CHECK_IN" }
  | { type: "SCAN_STARTED" }
  | { type: "SCAN_COMPLETED"; identity: IdentityDocument }
  | { type: "UPDATE_IDENTITY"; identity: IdentityDocument }
  | {
      type: "SCAN_FAILED";
      errorCode: FlowErrorCode;
      errorMessage: string;
    }
  | { type: "CONFIRM_IDENTITY" }
  | { type: "SUBMIT_STARTED" }
  | { type: "COMPLETE_CHECK_IN"; confirmationCode: string }
  | {
      type: "SUBMIT_FAILED";
      errorCode: FlowErrorCode;
      errorMessage: string;
    }
  | { type: "OPEN_LANGUAGE" }
  | { type: "OPEN_HELP" }
  | { type: "OPEN_ACCESSIBILITY" }
  | { type: "SET_LOCALE"; locale: Locale }
  | {
      type: "SET_ACCESSIBILITY";
      patch: Partial<AccessibilitySettings>;
    }
  | { type: "BACK_HOME" }
  | { type: "RESCAN" };
