import type { KioskConfig } from "../../config/kioskConfig";
import type { FlowErrorCode, KioskPage } from "../check-in/flowTypes";

export type AuditEventType =
  | "SESSION_START"
  | "CHECK_IN_STARTED"
  | "SCAN_STARTED"
  | "SCAN_SUCCEEDED"
  | "SCAN_FAILED"
  | "IDENTITY_EDITED"
  | "IDENTITY_CONFIRMED"
  | "SUBMIT_STARTED"
  | "CHECK_IN_COMPLETED"
  | "SUBMIT_FAILED"
  | "RESCAN"
  | "BACK_HOME"
  | "LOCALE_CHANGED"
  | "ACCESSIBILITY_CHANGED"
  | "AI_ASSISTANT_OPENED"
  | "AI_COMMAND"
  | "HELP_TOPIC_OPENED"
  | "STAFF_ASSIST_REQUESTED";

export type AuditEvent = {
  id: string;
  type: AuditEventType;
  timestamp: string;
  machineId: string;
  channelCode: string;
  page?: KioskPage;
  /** 不得包含姓名、證件號等個資 */
  meta?: Record<string, string | number | boolean | null | undefined>;
};

export type AuditLog = {
  append: (
    type: AuditEventType,
    details?: {
      page?: KioskPage;
      meta?: AuditEvent["meta"];
      errorCode?: FlowErrorCode;
    },
  ) => AuditEvent;
  list: () => readonly AuditEvent[];
  clear: () => void;
};

let seq = 0;

function createId(): string {
  seq += 1;
  return `evt-${Date.now()}-${seq}`;
}

export function createAuditLog(config: Pick<KioskConfig, "machineId" | "channelCode">): AuditLog {
  const events: AuditEvent[] = [];

  return {
    append(type, details = {}) {
      const event: AuditEvent = {
        id: createId(),
        type,
        timestamp: new Date().toISOString(),
        machineId: config.machineId,
        channelCode: config.channelCode,
        page: details.page,
        meta: {
          ...details.meta,
          ...(details.errorCode ? { errorCode: details.errorCode } : {}),
        },
      };
      events.push(event);
      if (import.meta.env.DEV && import.meta.env.MODE !== "test") {
        // 開發模式可觀測漏斗，不含個資
        console.info("[audit]", event.type, event.meta ?? {});
      }
      return event;
    },
    list: () => events,
    clear: () => {
      events.length = 0;
    },
  };
}
