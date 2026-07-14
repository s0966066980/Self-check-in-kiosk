import type { KioskConfig } from "../../../config/kioskConfig";
import type { AssistantService } from "../../assistant/types";
import type { AuditLog } from "../../audit/auditLog";
import type { PreferenceStorage } from "../../preferences/storage";
import type { IdentityDocument } from "../flowTypes";

export type DocumentScanner = {
  scan: () => Promise<IdentityDocument>;
};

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
