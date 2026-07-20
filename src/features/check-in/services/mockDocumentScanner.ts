import { mockIdentityDocument } from "../mockData";
import type { IdentityDocument } from "../flowTypes";
import { FLOW_ERROR_MESSAGES, FlowError } from "./errors";
import type { DocumentScanner } from "./types";

export type MockDocumentScannerOptions = {
  delayMs?: number;
  timeoutMs?: number;
  /** 設為 true 或回傳 true 時模擬掃描失敗 */
  shouldFail?: boolean | (() => boolean);
  document?: IdentityDocument;
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
): Promise<T> {
  if (timeoutMs <= 0) {
    return promise;
  }

  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new FlowError("SCAN_TIMEOUT", FLOW_ERROR_MESSAGES.SCAN_TIMEOUT));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error: unknown) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

export function createMockDocumentScanner(
  options: MockDocumentScannerOptions = {},
): DocumentScanner {
  const {
    /** Hold scanning state long enough for voice-hint TTS to finish. */
    delayMs = 5_000,
    timeoutMs = 10_000,
    shouldFail = false,
    document = mockIdentityDocument,
  } = options;

  return {
    async scan(input) {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        throw new FlowError("OFFLINE", FLOW_ERROR_MESSAGES.OFFLINE);
      }

      const work = (async () => {
        await delay(delayMs);
        const fail =
          typeof shouldFail === "function" ? shouldFail() : shouldFail;
        if (fail) {
          throw new FlowError("SCAN_FAILED", FLOW_ERROR_MESSAGES.SCAN_FAILED);
        }
        return {
          ...document,
          documentType: input?.documentType ?? document.documentType,
        };
      })();

      return withTimeout(work, timeoutMs);
    },
  };
}

export const defaultDocumentScanner = createMockDocumentScanner();
