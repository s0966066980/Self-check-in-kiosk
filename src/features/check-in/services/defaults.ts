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
import { defaultDocumentScanner } from "./httpDocumentScanner";
import type { CheckInDependencies } from "./types";

/** 正式預設：真實 OCR 掃描；報到送出仍為 mock。 */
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
      scan: async (input) => ({
        ...mockIdentityDocument,
        documentType: input.documentType,
      }),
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
