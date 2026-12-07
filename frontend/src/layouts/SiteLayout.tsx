import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Button, Container, Field, Link, Select, focusRing } from "../components/ui";
import { isTheme, themes, useTheme } from "../hooks/useTheme";
import { isLanguage, languages, messages } from "../locales";
import type { Language } from "../locales";
import { Avatar } from "../components/ui/Avatar";
import type { Session } from "../types/api";
import type { Page } from "../routes";

type NavigationPage = Exclude<Page, "verify-email" | "forgot-password" | "reset-password">;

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

  function navLink(target: NavigationPage, label = copy[target]) {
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
            <Link href="#home"><bdi dir="ltr" className="text-xl font-medium uppercase sm:text-2xl">{copy.title}</bdi></Link>
            <nav aria-label={copy.navigation} className="flex flex-wrap items-center gap-x-3 text-label text-muted">
              {page === "home" ? (
                <><span>{copy.world}</span><span aria-hidden="true">/</span><span>{copy.allCampuses}</span></>
              ) : navLink("home")}
            </nav>
            <div className="flex min-w-0 flex-wrap items-center justify-start gap-3 sm:justify-end">
              <details ref={settings} className="relative min-w-0 max-w-full" onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
              }} onKeyDown={event => {
                if (event.key === "Escape" && event.currentTarget.open) {
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector("summary")?.focus();
                }
              }}>
                <summary className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-pill px-4 text-label font-medium text-link hover:underline ${focusRing}`}>
                  {user ? (
                    <><Avatar compact login={user.intraLogin ?? (user.accountId === undefined ? user.login : undefined)} name={user.name} language={language} /><bdi className="wrap-anywhere">{user.name}</bdi></>
                  ) : copy.accountSettings}
                </summary>
                <div className="absolute start-0 z-10 sm:start-auto sm:end-0 mt-2 grid w-56 max-w-[calc(100vw-2rem)] gap-3 rounded-card border border-line bg-panel p-4">
                  {user && (
                    <div className="grid border-b border-line/35 pb-2">
                      {navLink("dashboard", copy.myDashboard)}
                      {navLink("profile", copy.myProfile)}
                    </div>
                  )}
                  <Field label={copy.languageLabel}>
                    <Select value={language} onChange={event => {
                      const value = event.currentTarget.value;
                      if (isLanguage(value)) setLanguage(value);
                    }}>
                      {Object.entries(languages).map(([code, { label, direction }]) => (
                        <option key={code} value={code} lang={code} dir={direction}>{label}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={copy.theme}>
                    <Select value={theme} onChange={event => {
                      const value = event.currentTarget.value;
                      if (isTheme(value)) setTheme(value);
                    }}>
                      {themes.map(value => <option key={value} value={value}>{copy[value]}</option>)}
                    </Select>
                  </Field>
                  <div className="grid border-t border-line/35 pt-2">{navLink("privacy")}{navLink("terms")}</div>
                  {user && <Button type="button" aria-disabled={signingOut} onClick={signOut}>{copy.logout}</Button>}
                </div>
              </details>
              {!user && navLink("login")}
            </div>
          </div>
        </Container>
      </header>
      <main className="flex-1 py-8 sm:py-12">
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
