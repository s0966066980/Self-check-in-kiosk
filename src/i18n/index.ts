import { en } from "./en";
import { ja } from "./ja";
import type { Locale, Messages } from "./types";
import { zhHant } from "./zh-Hant";

export type { Locale, Messages } from "./types";

export const SUPPORTED_LOCALES: Locale[] = ["zh-Hant", "en", "ja"];

const catalog: Record<Locale, Messages> = {
  "zh-Hant": zhHant,
  en,
  ja,
};

export function getMessages(locale: Locale): Messages {
  return catalog[locale] ?? zhHant;
}

export function toHtmlLang(locale: Locale): string {
  if (locale === "en") return "en";
  if (locale === "ja") return "ja";
  return "zh-Hant";
}
