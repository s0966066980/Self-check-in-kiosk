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
  INVALID_IMAGE: "圖片無法讀取，請重新拍攝或選擇其他圖片。",
  IMAGE_TOO_LARGE: "圖片檔案過大，請降低解析度後重試。",
  UNSUPPORTED_MEDIA_TYPE: "僅支援 JPEG 或 PNG 證件圖片。",
  LOW_RESOLUTION: "圖片解析度不足，請靠近證件重新拍攝。",
  DOCUMENT_CROPPED: "證件邊緣未完整拍入，請將整張證件置於畫面中。",
  BLUR_DETECTED: "圖片模糊，請保持證件與相機穩定後重試。",
  GLARE_DETECTED: "圖片反光過強，請調整光源或角度後重試。",
  WRONG_DOCUMENT_TYPE: "圖片與所選證件類型不符，請重新選擇。",
  WRONG_DOCUMENT_SIDE: "證件頁面不符，請依指示拍攝正確頁面。",
  UNSUPPORTED_DOCUMENT_LAYOUT: "目前不支援這個證件版型，請洽服務人員。",
  MULTIPLE_DOCUMENTS: "一次只能掃描一張證件，請移除其他證件後重試。",
  OCR_LOW_CONFIDENCE: "部分資料無法可靠辨識，請重新掃描。",
  MRZ_NOT_FOUND: "找不到護照機讀區，請完整拍攝護照資料頁。",
  MRZ_CHECKSUM_FAILED: "護照資料校驗失敗，請重新掃描。",
  DOCUMENT_EXPIRED: "證件可能已過期，請確認資料或洽服務人員。",
  OCR_UNAVAILABLE: "證件辨識服務暫時無法使用，請稍後重試。",
  OCR_BUSY: "目前掃描人數較多，請稍候再試。",
  SUBMIT_FAILED: "報到送出失敗，請稍後再試或洽服務人員。",
  OFFLINE: "目前離線，請確認網路連線後再繼續。",
};
