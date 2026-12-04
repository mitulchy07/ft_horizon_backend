import { useLayoutEffect, useState } from "react";
import { readPreference, writePreference } from "../utils/preferences";

export const themes = ["light", "dark", "system"] as const;
export type Theme = typeof themes[number];
const key = "horizon-theme-v1";

export function isTheme(value: string | null): value is Theme {
  return themes.some(theme => theme === value);
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = readPreference(key);
    return isTheme(saved) ? saved : "light";
  });

  useLayoutEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme = theme === "system"
        ? (media.matches ? "dark" : "light")
        : theme;
    };
    apply();
    writePreference(key, theme);
    if (theme !== "system") return;
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  return [theme, setTheme] as const;
}
