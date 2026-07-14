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

export type IdentityDocument = {
  fullName: string;
  documentType: "護照" | "身分證";
  documentNumber: string;
  nationality: string;
  birthDate: string;
  expiresAt: string;
};

export type FlowErrorCode =
  | "SCAN_FAILED"
  | "SCAN_TIMEOUT"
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
