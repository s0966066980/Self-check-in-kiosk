import { mockConfirmationCode } from "../mockData";
import type { IdentityDocument } from "../flowTypes";
import { FLOW_ERROR_MESSAGES, FlowError } from "./errors";
import type { CheckInService } from "./types";

export type MockCheckInServiceOptions = {
  delayMs?: number;
  shouldFail?: boolean | (() => boolean);
  confirmationCode?: string;
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function createMockCheckInService(
  options: MockCheckInServiceOptions = {},
): CheckInService {
  const {
    /** Hold submitting state long enough for voice-hint TTS to finish. */
    delayMs = 5_000,
    shouldFail = false,
    confirmationCode = mockConfirmationCode,
  } = options;

  return {
    async submit(_identity: IdentityDocument) {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        throw new FlowError("OFFLINE", FLOW_ERROR_MESSAGES.OFFLINE);
      }

      await delay(delayMs);

      const fail = typeof shouldFail === "function" ? shouldFail() : shouldFail;
      if (fail) {
        throw new FlowError("SUBMIT_FAILED", FLOW_ERROR_MESSAGES.SUBMIT_FAILED);
      }

      return { confirmationCode };
    },
  };
}

export const defaultCheckInService = createMockCheckInService();
