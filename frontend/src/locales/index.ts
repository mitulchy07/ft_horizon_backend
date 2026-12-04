import { readPreference, writePreference } from "../utils/preferences";
import ar from "./ar.json";
import en from "./en.json";
import fr from "./fr.json";

export const languages = {
  fr: { label: "Français", direction: "ltr" },
  en: { label: "English", direction: "ltr" },
  ar: { label: "العربية", direction: "rtl" },
} as const;

export type Language = keyof typeof languages;

export type Messages = typeof fr;
export const messages = { fr, en, ar } satisfies Record<Language, Messages>;

const storageKey = "horizon-language-v1";

export function isLanguage(value: string | null): value is Language {
  return value !== null && Object.hasOwn(languages, value);
}

export function readLanguage(): Language {
  const saved = readPreference(storageKey);
  return isLanguage(saved) ? saved : "fr";
}

export function applyLanguage(language: Language) {
  document.documentElement.lang = language;
  document.documentElement.dir = languages[language].direction;
  writePreference(storageKey, language);
}
