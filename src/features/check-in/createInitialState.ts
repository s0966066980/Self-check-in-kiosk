import type { PreferenceStorage } from "../preferences/storage";
import { initialCheckInState } from "./flowReducer";
import type { CheckInState } from "./flowTypes";

export function createInitialState(
  preferencesStorage?: PreferenceStorage,
): CheckInState {
  const prefs = preferencesStorage?.load() ?? null;
  if (!prefs) {
    return initialCheckInState;
  }

  return {
    ...initialCheckInState,
    locale: prefs.locale,
    accessibility: prefs.accessibility,
  };
}
