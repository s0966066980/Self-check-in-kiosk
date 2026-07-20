import type { CheckInAction, CheckInState } from "./flowTypes";

export const initialAccessibility = {
  highContrast: false,
  largeText: false,
  voiceHints: false,
};

export const initialCheckInState: CheckInState = {
  page: "welcome",
  activeStep: "welcome",
  identity: null,
  confirmationCode: null,
  scanStatus: "idle",
  submitStatus: "idle",
  errorCode: null,
  errorMessage: null,
  locale: "zh-Hant",
  accessibility: initialAccessibility,
};

function clearOperation(): Pick<
  CheckInState,
  "scanStatus" | "submitStatus" | "errorCode" | "errorMessage"
> {
  return {
    scanStatus: "idle",
    submitStatus: "idle",
    errorCode: null,
    errorMessage: null,
  };
}

function clearFlow(state: CheckInState): CheckInState {
  return {
    ...initialCheckInState,
    locale: state.locale,
    accessibility: state.accessibility,
  };
}

export function checkInReducer(
  state: CheckInState,
  action: CheckInAction,
): CheckInState {
  switch (action.type) {
    case "START_CHECK_IN":
      return {
        ...state,
        page: "scan",
        activeStep: "scan",
        identity: null,
        confirmationCode: null,
        ...clearOperation(),
      };
    case "SCAN_STARTED":
      if (state.page !== "scan") {
        return state;
      }
      return {
        ...state,
        scanStatus: "scanning",
        submitStatus: "idle",
        errorCode: null,
        errorMessage: null,
      };
    case "SCAN_COMPLETED":
      return {
        ...state,
        page: "review",
        activeStep: "review",
        identity: action.identity,
        scanStatus: "idle",
        submitStatus: "idle",
        errorCode: null,
        errorMessage: null,
      };
    case "UPDATE_IDENTITY":
      if (state.page !== "review" || !state.identity) {
        return state;
      }
      return {
        ...state,
        identity: action.identity,
        errorCode: null,
        errorMessage: null,
      };
    case "SCAN_FAILED":
      if (state.page !== "scan") {
        return state;
      }
      return {
        ...state,
        scanStatus: "error",
        errorCode: action.errorCode,
        errorMessage: action.errorMessage,
      };
    case "CONFIRM_IDENTITY":
      if (!state.identity) {
        return state;
      }
      return {
        ...state,
        page: "confirm",
        activeStep: "review",
        submitStatus: "idle",
        errorCode: null,
        errorMessage: null,
      };
    case "SUBMIT_STARTED":
      if (state.page !== "confirm" || !state.identity) {
        return state;
      }
      return {
        ...state,
        submitStatus: "submitting",
        errorCode: null,
        errorMessage: null,
      };
    case "COMPLETE_CHECK_IN":
      if (!state.identity) {
        return state;
      }
      return {
        ...state,
        page: "complete",
        activeStep: "complete",
        confirmationCode: action.confirmationCode,
        submitStatus: "idle",
        errorCode: null,
        errorMessage: null,
      };
    case "SUBMIT_FAILED":
      if (state.page !== "confirm") {
        return state;
      }
      return {
        ...state,
        submitStatus: "error",
        errorCode: action.errorCode,
        errorMessage: action.errorMessage,
      };
    case "OPEN_LANGUAGE":
      return { ...state, page: "language" };
    case "OPEN_HELP":
      return { ...state, page: "help" };
    case "OPEN_ACCESSIBILITY":
      return { ...state, page: "accessibility" };
    case "SET_LOCALE":
      return { ...state, locale: action.locale };
    case "SET_ACCESSIBILITY":
      return {
        ...state,
        accessibility: {
          ...state.accessibility,
          ...action.patch,
        },
      };
    case "RESCAN":
      return {
        ...state,
        page: "scan",
        activeStep: "scan",
        identity: null,
        confirmationCode: null,
        ...clearOperation(),
      };
    case "BACK_HOME":
      return clearFlow(state);
    default:
      return state;
  }
}
