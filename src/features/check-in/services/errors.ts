import type { FlowErrorCode } from "../flowTypes";

export class FlowError extends Error {
  readonly code: FlowErrorCode;

  constructor(code: FlowErrorCode, message: string) {
    super(message);
    this.name = "FlowError";
    this.code = code;
  }
}

export function isFlowError(error: unknown): error is FlowError {
  return error instanceof FlowError;
}

export function toFlowError(
  error: unknown,
  fallbackCode: FlowErrorCode,
  fallbackMessage: string,
): FlowError {
  if (isFlowError(error)) {
    return error;
  }

  if (error instanceof Error && error.message) {
    return new FlowError(fallbackCode, error.message);
  }

  return new FlowError(fallbackCode, fallbackMessage);
}

export const FLOW_ERROR_MESSAGES: Record<FlowErrorCode, string> = {
  SCAN_FAILED: "無法讀取證件，請調整位置後再試一次。",
  SCAN_TIMEOUT: "掃描逾時，請確認證件放置後重試。",
  SUBMIT_FAILED: "報到送出失敗，請稍後再試或洽服務人員。",
  OFFLINE: "目前離線，請確認網路連線後再繼續。",
};
