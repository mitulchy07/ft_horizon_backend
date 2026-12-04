import { useEffect, useLayoutEffect, useState } from "react";
import { Account } from "./pages/Account";
import { Login } from "./features/auth/Login";
import { SiteLayout } from "./layouts/SiteLayout";
import { Home } from "./pages/Home";
import { applyLanguage, messages, readLanguage } from "./locales";
import { Legal } from "./pages/Legal";
import { readPage } from "./routes";
import { useAuth } from "./hooks/useAuth";
import { Button, Notice } from "./components/ui";

export function App() {
  const [language, setLanguage] = useState(readLanguage);
  const [page, setPage] = useState(readPage);
  const copy = messages[language];
  const { session, retry, signOut, signingOut, signOutFailed } = useAuth(page);
  const user = session.status === "ready" ? session.data : null;
  const privatePage = page === "dashboard" || page === "profile";
  const entryPage = page === "login" || page === "register";
  const destination = session.status === "ready" && !signingOut
    ? privatePage && !user ? "#login" : entryPage && user ? "#dashboard" : null
    : null;

  useEffect(() => {
    const navigate = () => setPage(readPage());
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);

  useEffect(() => {
    if (destination) window.location.replace(destination);
  }, [destination]);

  useLayoutEffect(() => {
    applyLanguage(language);
    document.title = `${copy[page]} · ${copy.title}`;
  }, [copy, language, page]);

  return (
    <SiteLayout page={page} language={language} setLanguage={setLanguage}
      user={user} signOut={signOut} signingOut={signingOut}>
      {signOutFailed && <Notice error>{copy.signOutError}</Notice>}
      {page === "home" && <Home copy={copy} language={language} />}
      {(entryPage || privatePage) && (destination || signingOut || session.status === "loading") && (
        <Notice>{copy.loading}</Notice>
      )}
      {(entryPage || privatePage) && session.status === "error" && (
        <div className="space-y-3">
          <Notice error>{copy.sessionError}</Notice>
          <Button type="button" onClick={retry}>{copy.checkSession}</Button>
        </div>
      )}
      {entryPage && !destination && !signingOut && session.status !== "loading" && (
        <Login key={page} copy={copy} registering={page === "register"} />
      )}
      {privatePage && user && !signingOut && (
        <Account key={page} copy={copy} language={language} profile={page === "profile"} user={user} />
      )}
      {(page === "privacy" || page === "terms") && (
        <Legal kind={page} copy={copy} language={language} />
      )}
    </SiteLayout>
  );
}
