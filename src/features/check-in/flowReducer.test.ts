import { describe, expect, it } from "vitest";
import { checkInReducer, initialCheckInState } from "./flowReducer";
import { mockConfirmationCode, mockIdentityDocument } from "./mockData";

const idleFields = {
  scanStatus: "idle" as const,
  submitStatus: "idle" as const,
  errorCode: null,
  errorMessage: null,
};

describe("checkInReducer", () => {
  it("starts check-in from welcome", () => {
    const next = checkInReducer(initialCheckInState, { type: "START_CHECK_IN" });
    expect(next).toEqual({
      ...initialCheckInState,
      page: "scan",
      activeStep: "scan",
      identity: null,
      confirmationCode: null,
      ...idleFields,
    });
  });

  it("tracks scan pending and failure states", () => {
    const scanning = checkInReducer(
      { ...initialCheckInState, page: "scan", activeStep: "scan" },
      { type: "SCAN_STARTED" },
    );
    expect(scanning.scanStatus).toBe("scanning");
    expect(scanning.errorMessage).toBeNull();

    const failed = checkInReducer(scanning, {
      type: "SCAN_FAILED",
      errorCode: "SCAN_FAILED",
      errorMessage: "無法讀取證件",
    });
    expect(failed).toMatchObject({
      page: "scan",
      scanStatus: "error",
      errorCode: "SCAN_FAILED",
      errorMessage: "無法讀取證件",
    });
  });

  it("moves through scan, review, confirm, and complete when identity exists", () => {
    let state = checkInReducer(initialCheckInState, { type: "START_CHECK_IN" });
    state = checkInReducer(state, { type: "SCAN_STARTED" });
    state = checkInReducer(state, {
      type: "SCAN_COMPLETED",
      identity: mockIdentityDocument,
    });
    expect(state.page).toBe("review");
    expect(state.identity).toEqual(mockIdentityDocument);
    expect(state.scanStatus).toBe("idle");

    state = checkInReducer(state, { type: "CONFIRM_IDENTITY" });
    expect(state).toMatchObject({ page: "confirm", activeStep: "review" });

    state = checkInReducer(state, { type: "SUBMIT_STARTED" });
    expect(state.submitStatus).toBe("submitting");

    state = checkInReducer(state, {
      type: "COMPLETE_CHECK_IN",
      confirmationCode: mockConfirmationCode,
    });
    expect(state).toMatchObject({
      page: "complete",
      activeStep: "complete",
      identity: mockIdentityDocument,
      confirmationCode: mockConfirmationCode,
      ...idleFields,
    });
  });

  it("records submit failure without leaving confirm page", () => {
    const confirmState = {
      ...initialCheckInState,
      page: "confirm" as const,
      activeStep: "review" as const,
      identity: mockIdentityDocument,
    };

    const submitting = checkInReducer(confirmState, { type: "SUBMIT_STARTED" });
    const failed = checkInReducer(submitting, {
      type: "SUBMIT_FAILED",
      errorCode: "OFFLINE",
      errorMessage: "目前離線",
    });

    expect(failed).toMatchObject({
      page: "confirm",
      submitStatus: "error",
      errorCode: "OFFLINE",
      errorMessage: "目前離線",
      identity: mockIdentityDocument,
    });
  });

  it("updates manually corrected identity while staying on review", () => {
    const reviewState = {
      ...initialCheckInState,
      page: "review" as const,
      activeStep: "review" as const,
      identity: mockIdentityDocument,
    };
    const corrected = { ...mockIdentityDocument, fullName: "王小明" };

    const next = checkInReducer(reviewState, {
      type: "UPDATE_IDENTITY",
      identity: corrected,
    });

    expect(next.page).toBe("review");
    expect(next.identity).toEqual(corrected);
  });

  it("ignores CONFIRM_IDENTITY and COMPLETE_CHECK_IN without identity", () => {
    const scanState = checkInReducer(initialCheckInState, { type: "START_CHECK_IN" });

    expect(checkInReducer(scanState, { type: "CONFIRM_IDENTITY" })).toEqual(scanState);
    expect(
      checkInReducer(scanState, {
        type: "COMPLETE_CHECK_IN",
        confirmationCode: mockConfirmationCode,
      }),
    ).toEqual(scanState);
  });

  it("clears identity and operation state on rescan", () => {
    const reviewed = checkInReducer(
      {
        ...initialCheckInState,
        page: "review",
        activeStep: "review",
        identity: mockIdentityDocument,
        confirmationCode: null,
        submitStatus: "error",
        errorCode: "SUBMIT_FAILED",
        errorMessage: "失敗",
      },
      { type: "RESCAN" },
    );

    expect(reviewed).toMatchObject({
      page: "scan",
      activeStep: "scan",
      identity: null,
      confirmationCode: null,
      ...idleFields,
    });
  });

  it("preserves locale and accessibility on BACK_HOME", () => {
    const configured = {
      ...initialCheckInState,
      page: "complete" as const,
      activeStep: "complete" as const,
      identity: mockIdentityDocument,
      confirmationCode: mockConfirmationCode,
      locale: "en" as const,
      accessibility: {
        highContrast: true,
        largeText: true,
        voiceHints: true,
      },
    };

    const home = checkInReducer(configured, { type: "BACK_HOME" });
    expect(home).toEqual({
      ...initialCheckInState,
      locale: "en",
      accessibility: {
        highContrast: true,
        largeText: true,
        voiceHints: true,
      },
    });
  });

  it("updates locale and accessibility settings", () => {
    const withLocale = checkInReducer(initialCheckInState, {
      type: "SET_LOCALE",
      locale: "en",
    });
    expect(withLocale.locale).toBe("en");

    const withA11y = checkInReducer(withLocale, {
      type: "SET_ACCESSIBILITY",
      patch: { highContrast: true, largeText: true },
    });
    expect(withA11y.accessibility).toEqual({
      highContrast: true,
      largeText: true,
      voiceHints: false,
    });
  });
});
