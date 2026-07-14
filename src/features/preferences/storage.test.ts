import { describe, expect, it } from "vitest";
import {
  createLocalStoragePreferences,
  createMemoryPreferences,
  PREFERENCES_STORAGE_KEY,
} from "./storage";

describe("preference storage", () => {
  it("saves and loads preferences from memory", () => {
    const storage = createMemoryPreferences();
    storage.save({
      locale: "en",
      accessibility: {
        highContrast: true,
        largeText: false,
        voiceHints: true,
      },
    });

    expect(storage.load()).toEqual({
      locale: "en",
      accessibility: {
        highContrast: true,
        largeText: false,
        voiceHints: true,
      },
    });
  });

  it("round-trips through a Storage-like adapter", () => {
    const map = new Map<string, string>();
    const fakeStorage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
      removeItem: (key: string) => {
        map.delete(key);
      },
    };

    const storage = createLocalStoragePreferences(fakeStorage);
    storage.save({
      locale: "ja",
      accessibility: {
        highContrast: false,
        largeText: true,
        voiceHints: false,
      },
    });

    expect(map.get(PREFERENCES_STORAGE_KEY)).toContain("ja");
    expect(storage.load()?.locale).toBe("ja");
    storage.clear();
    expect(storage.load()).toBeNull();
  });

  it("rejects invalid payloads", () => {
    const map = new Map<string, string>([
      [PREFERENCES_STORAGE_KEY, JSON.stringify({ locale: "fr" })],
    ]);
    const storage = createLocalStoragePreferences({
      getItem: (key) => map.get(key) ?? null,
      setItem: () => undefined,
      removeItem: () => undefined,
    });
    expect(storage.load()).toBeNull();
  });
});
