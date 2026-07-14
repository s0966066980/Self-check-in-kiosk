import type { AccessibilitySettings } from "../check-in/flowTypes";
import type { Locale } from "../../i18n/types";
import { SUPPORTED_LOCALES } from "../../i18n";
import { initialAccessibility } from "../check-in/flowReducer";

export const PREFERENCES_STORAGE_KEY = "self-check-in-kiosk.preferences";

export type UserPreferences = {
  locale: Locale;
  accessibility: AccessibilitySettings;
};

export type PreferenceStorage = {
  load: () => UserPreferences | null;
  save: (prefs: UserPreferences) => void;
  clear: () => void;
};

function isLocale(value: unknown): value is Locale {
  return (
    typeof value === "string" &&
    (SUPPORTED_LOCALES as string[]).includes(value)
  );
}

function normalizePreferences(raw: unknown): UserPreferences | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const data = raw as Partial<UserPreferences>;
  if (!isLocale(data.locale)) {
    return null;
  }

  const accessibility = data.accessibility ?? initialAccessibility;
  return {
    locale: data.locale,
    accessibility: {
      highContrast: Boolean(accessibility.highContrast),
      largeText: Boolean(accessibility.largeText),
      voiceHints: Boolean(accessibility.voiceHints),
    },
  };
}

export function createLocalStoragePreferences(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = localStorage,
): PreferenceStorage {
  return {
    load() {
      try {
        const raw = storage.getItem(PREFERENCES_STORAGE_KEY);
        if (!raw) {
          return null;
        }
        return normalizePreferences(JSON.parse(raw) as unknown);
      } catch {
        return null;
      }
    },
    save(prefs) {
      try {
        storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(prefs));
      } catch {
        /* private mode / quota — ignore */
      }
    },
    clear() {
      try {
        storage.removeItem(PREFERENCES_STORAGE_KEY);
      } catch {
        /* ignore */
      }
    },
  };
}

export function createMemoryPreferences(
  initial: UserPreferences | null = null,
): PreferenceStorage {
  let current = initial;
  return {
    load: () => current,
    save: (prefs) => {
      current = prefs;
    },
    clear: () => {
      current = null;
    },
  };
}

export const defaultPreferenceStorage = createLocalStoragePreferences();
