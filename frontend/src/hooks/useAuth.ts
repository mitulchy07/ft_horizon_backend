import { useCallback, useEffect, useRef, useState } from "react";
import type { Page } from "../routes";
import { getSession, logout } from "../services/api";
import { useRequest } from "./useRequest";

export function useAuth(page: Page) {
  const [revision, setRevision] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const pending = useRef(false);
  const retry = useCallback(() => setRevision(value => value + 1), []);
  const loadSession = useCallback((signal: AbortSignal) => {
    if (pending.current) return Promise.resolve(null);
    return getSession(signal);
  }, [page, revision]);
  const session = useRequest(loadSession);

  useEffect(() => {
    function refreshVisibleSession() {
      if (document.visibilityState === "visible" && !pending.current) retry();
    }
    function refreshRestoredSession(event: PageTransitionEvent) {
      if (event.persisted) refreshVisibleSession();
    }
    document.addEventListener("visibilitychange", refreshVisibleSession);
    window.addEventListener("pageshow", refreshRestoredSession);
    return () => {
      document.removeEventListener("visibilitychange", refreshVisibleSession);
      window.removeEventListener("pageshow", refreshRestoredSession);
    };
  }, [retry]);

  async function signOut() {
    if (pending.current) return;
    pending.current = true;
    setSigningOut(true);
    setSignOutFailed(false);
    try {
      await logout();
      window.location.replace("#login");
      retry();
    } catch {
      setSignOutFailed(true);
    } finally {
      pending.current = false;
      setSigningOut(false);
    }
  }

  return { session, retry, signOut, signingOut, signOutFailed };
}
