import { useEffect, useState } from "react";
import { Card, Heading, Link, Notice, focusRing } from "../../components/ui";
import type { Messages } from "../../locales";
import { loginUrl, sessionUrl } from "../../services/api";

export function Login({ copy, registering }: { copy: Messages; registering: boolean }) {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const reset = () => setLeaving(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  return (
    <div className="mx-auto max-w-xl sm:py-8">
      <Card>
        <div className="space-y-3">
          <p className="text-label font-medium tracking-widest text-link uppercase"><bdi dir="ltr">{copy.title}</bdi></p>
          <Heading>{registering ? copy.register : copy.login}</Heading>
          <p className="max-w-prose text-muted">{registering ? copy.registerIntro : copy.loginIntro}</p>
        </div>
        <Link primary href={loginUrl} onClick={event => {
          if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) setLeaving(true);
        }}>
          {registering ? copy.continueWith42 : copy.oauth}
        </Link>
        {leaving && <Notice>{copy.opening42}</Notice>}
        <div className="flex flex-wrap items-center gap-x-2 border-t border-line/35 pt-3">
          <span className="text-label text-muted">{registering ? copy.alreadyUsing : copy.newToHorizon}</span>
          <Link href={registering ? "#login" : "#register"}>{registering ? copy.login : copy.register}</Link>
        </div>
        {registering && (
          <nav aria-label={copy.legalNavigation} className="flex flex-wrap gap-x-4">
            <Link href="#privacy">{copy.privacy}</Link>
            <Link href="#terms">{copy.terms}</Link>
          </nav>
        )}
        <details className="rounded-card bg-surface px-4 text-label">
          <summary className={`flex min-h-11 cursor-pointer items-center font-medium ${focusRing}`}>{copy.checkSession}</summary>
          <p className="max-w-prose text-muted">{copy.sessionHelp}</p>
          <div className="flex flex-wrap gap-x-4">

            <Link href={sessionUrl}>{copy.openSession}</Link>
          </div>
        </details>
      </Card>
    </div>
  );
}
