import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Button, Container, Link, focusRing } from "../components/ui";
import { isTheme, themes, useTheme } from "../hooks/useTheme";
import { isLanguage, languages, messages } from "../locales";
import type { Language } from "../locales";
import { Avatar } from "../components/ui/Avatar";
import type { Session } from "../types/api";
import type { Page } from "../routes";

export function SiteLayout({ children, page, language, setLanguage, user, signOut, signingOut }: {
  children: ReactNode;
  page: Page;
  language: Language;
  setLanguage: (language: Language) => void;
  user: Session | null;
  signOut: () => Promise<void>;
  signingOut: boolean;
}) {
  const copy = messages[language];
  const [theme, setTheme] = useTheme();
  const settings = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (settings.current) settings.current.open = false;
  }, [page]);

  function navLink(target: Page, label = copy[target]) {
    return (
      <Link key={target} href={`#${target}`} primary={target === "login"}
        aria-current={page === target ? "page" : undefined}>
        {label}
      </Link>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-line/35 bg-canvas">
        <Container>
          <div className="grid items-center gap-x-6 gap-y-2 py-4 sm:grid-cols-[1fr_auto_1fr] sm:py-6">
            <Link href="#home"><bdi dir="ltr" className="text-xl font-medium uppercase tracking-wide sm:text-2xl">{copy.title}</bdi></Link>
            <nav aria-label={copy.navigation} className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-label text-muted">
              {page === "home" ? (
                <><span>{copy.world}</span><span aria-hidden="true">/</span><span>{copy.allCampuses}</span></>
              ) : navLink("home")}
              <label className="sr-only" htmlFor="navigation-language">{copy.languageLabel}</label>
              <select id="navigation-language" aria-label={copy.languageLabel} value={language}
                onChange={event => {
                  const value = event.currentTarget.value;
                  if (isLanguage(value)) setLanguage(value);
                }}
                className={`min-h-11 max-w-28 cursor-pointer rounded-control border border-transparent bg-transparent px-2 text-label text-link ${focusRing}`}>
                {Object.entries(languages).map(([code, { label, direction }]) => (
                  <option key={code} value={code} lang={code} dir={direction}>{label}</option>
                ))}
              </select>
              <label className="sr-only" htmlFor="navigation-theme">{copy.theme}</label>
              <select id="navigation-theme" aria-label={copy.theme} value={theme}
                onChange={event => {
                  const value = event.currentTarget.value;
                  if (isTheme(value)) setTheme(value);
                }}
                className={`min-h-11 max-w-28 cursor-pointer rounded-control border border-transparent bg-transparent px-2 text-label text-link ${focusRing}`}>
                {themes.map(value => <option key={value} value={value}>{copy[value]}</option>)}
              </select>
              {navLink("privacy", copy.privacy)}
              {navLink("terms", copy.terms)}
            </nav>
            <div className="flex min-w-0 flex-wrap items-center justify-start gap-3 sm:justify-end">
              {user && <details ref={settings} className="relative min-w-0 max-w-full" onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
              }} onKeyDown={event => {
                if (event.key === "Escape" && event.currentTarget.open) {
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector("summary")?.focus();
                }
              }}>
                <summary className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-pill px-4 text-label font-medium text-link hover:underline ${focusRing}`}>
                  <Avatar compact login={user.login} name={user.name} language={language} /><bdi className="wrap-anywhere">{user.name}</bdi>
                </summary>
                <div className="absolute start-0 z-10 sm:start-auto sm:end-0 mt-2 grid w-56 max-w-[calc(100vw-2rem)] gap-3 rounded-card border border-line bg-panel p-4">
                  <div className="grid border-b border-line/35 pb-2">{navLink("profile", copy.myProfile)}</div>
                  <Button type="button" aria-disabled={signingOut} onClick={signOut}>{copy.logout}</Button>
                </div>
              </details>}
              {!user && navLink("login", page === "home" ? copy.homeSignIn : copy.login)}
            </div>
          </div>
        </Container>
      </header>
      <main className={`flex-1 ${page === "home" ? "py-4 sm:py-6" : "py-8 sm:py-12"}`}>
        <Container>
          {children}
        </Container>
      </main>
      <footer className="border-t border-line/35 bg-canvas">
        <Container>
          <nav aria-label={copy.legalNavigation} className="flex flex-wrap gap-x-5 py-2">
            {navLink("privacy")}{navLink("terms")}
          </nav>
        </Container>
      </footer>
    </div>
  );
}
