import { createContext, useContext, type ReactNode } from "react";
import { getMessages } from "./index";
import type { Locale, Messages } from "./types";

type I18nContextValue = {
  locale: Locale;
  messages: Messages;
};

const I18nContext = createContext<I18nContextValue>({
  locale: "zh-Hant",
  messages: getMessages("zh-Hant"),
});

export function I18nProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  return (
    <I18nContext.Provider value={{ locale, messages: getMessages(locale) }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
