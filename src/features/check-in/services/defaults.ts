import { defaultKioskConfig } from "../../../config/kioskConfig";
import {
  createLocalAssistantService,
  defaultAssistantService,
} from "../../assistant/assistantService";
import { createAuditLog } from "../../audit/auditLog";
import {
  createMemoryPreferences,
  defaultPreferenceStorage,
} from "../../preferences/storage";
import { mockConfirmationCode, mockIdentityDocument } from "../mockData";
import { defaultCheckInService } from "./mockCheckInService";
import { defaultDocumentScanner } from "./mockDocumentScanner";
import type { CheckInDependencies } from "./types";

/** 正式 mock 預設：掃描／送出約 5s，讓語音提示有時間唸完 */
export const defaultCheckInDependencies: CheckInDependencies = {
  scanner: defaultDocumentScanner,
  checkInService: defaultCheckInService,
  idleTimeoutMs: 90_000,
  completeCountdownSeconds: 5,
  kioskConfig: defaultKioskConfig,
  preferencesStorage: defaultPreferenceStorage,
  auditLog: createAuditLog(defaultKioskConfig),
  assistantService: defaultAssistantService,
};

/** 測試用：即時成功、關閉 idle／完成倒數、記憶體偏好 */
export function createTestCheckInDependencies(
  overrides: Partial<CheckInDependencies> = {},
): CheckInDependencies {
  const kioskConfig = overrides.kioskConfig ?? defaultKioskConfig;
  return {
    scanner: {
      scan: async () => mockIdentityDocument,
    },
    checkInService: {
      submit: async () => ({ confirmationCode: mockConfirmationCode }),
    },
    idleTimeoutMs: 0,
    completeCountdownSeconds: 0,
    kioskConfig,
    preferencesStorage: createMemoryPreferences(),
    auditLog: createAuditLog(kioskConfig),
    assistantService: createLocalAssistantService(),
    ...overrides,
  };
}
