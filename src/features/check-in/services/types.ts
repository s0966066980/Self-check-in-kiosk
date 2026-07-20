import type { KioskConfig } from "../../../config/kioskConfig";
import type { AssistantService } from "../../assistant/types";
import type { AuditLog } from "../../audit/auditLog";
import type { PreferenceStorage } from "../../preferences/storage";
import type { DocumentType, IdentityDocument } from "../flowTypes";

export type DocumentScanInput = {
  documentType: DocumentType;
  captureSide: "bio_page" | "front" | "back";
  image: File;
  signal?: AbortSignal;
};

export type DocumentScanner = {
  scan: (input: DocumentScanInput) => Promise<IdentityDocument>;
};

export type RealtimeScanResult =
  | { status: "detected" }
  | { status: "retry"; message: string };

export type CheckInService = {
  submit: (
    identity: IdentityDocument,
  ) => Promise<{ confirmationCode: string }>;
};

export type CheckInDependencies = {
  scanner: DocumentScanner;
  checkInService: CheckInService;
  /** 閒置多久後自動回首頁；0 表示停用 */
  idleTimeoutMs: number;
  /** 完成頁倒數秒數；0 表示不自動返回 */
  completeCountdownSeconds: number;
  kioskConfig: KioskConfig;
  preferencesStorage: PreferenceStorage;
  auditLog: AuditLog;
  /** Ollama-backed voice assistant (HTTP) or local fallback */
  assistantService: AssistantService;
};
