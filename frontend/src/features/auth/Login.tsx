import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, Field, Heading, Input, Link, Notice, focusRing } from "../../components/ui";
import type { Messages } from "../../locales";
import { loginAccount, loginUrl, registerAccount, resendVerification, sessionUrl } from "../../services/api";

export function Login({ copy, registering, onAuthenticated }: {
  copy: Messages;
  registering: boolean;
  onAuthenticated: () => void;
}) {
  const [leaving, setLeaving] = useState(false);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [failure, setFailure] = useState(false);
  const [registrationReceived, setRegistrationReceived] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendDone, setResendDone] = useState(false);
  useEffect(() => {
    const reset = () => setLeaving(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFailure(false);
    setRegistrationReceived(false);
    try {
      if (registering) {
        await registerAccount({ username, email, password });
        setPassword("");
        setRegistrationReceived(true);
        return;
      }
      await loginAccount({ email, password });
      onAuthenticated();
    } catch {
      setFailure(true);
    } finally {
      setSubmitting(false);
    }
  }

  async function resend() {
    setResending(true);
    try { await resendVerification(email); setResendDone(true); } catch { setFailure(true); }
    finally { setResending(false); }
  }

  return (
    <div className="mx-auto max-w-xl sm:py-8">
      <Card>
        <div className="space-y-3">
          <p className="text-label font-medium tracking-widest text-link uppercase"><bdi dir="ltr">{copy.title}</bdi></p>
          <Heading>{registering ? copy.register : copy.login}</Heading>
          <p className="max-w-prose text-muted">{registering ? copy.registerIntro : copy.loginIntro}</p>
        </div>
        <form className="grid gap-4" onSubmit={submit}>
          {registering && (
            <Field label={copy.username}>
              <Input value={username} onChange={event => setUsername(event.currentTarget.value)}
                autoComplete="username" minLength={1} maxLength={50} pattern={"[A-Za-z0-9_\\-]+"}
                required dir="ltr" />
            </Field>
          )}
          <Field label={copy.email}>
            <Input type="email" value={email} onChange={event => setEmail(event.currentTarget.value)}
              autoComplete="email" maxLength={254} required dir="ltr" />
          </Field>
          <Field label={copy.password}>
            <Input type="password" value={password} onChange={event => setPassword(event.currentTarget.value)}
              autoComplete={registering ? "new-password" : "current-password"}
              minLength={registering ? 12 : undefined} maxLength={128} required dir="ltr" />
          </Field>
          {registering && <p className="-mt-3 text-label text-muted">{copy.passwordHint}</p>}
          {failure && <Notice error>{copy.authError}</Notice>}
          {registrationReceived && <Notice>{copy.registrationReceived}</Notice>}
          {registrationReceived && <Button type="button" disabled={resending || !email}
            onClick={() => void resend()}>{resending ? copy.loading : copy.resendVerification}</Button>}
          {resendDone && <Notice>{copy.verificationSent}</Notice>}
          <Button type="submit" disabled={submitting}>{submitting ? copy.loading : registering ? copy.register : copy.login}</Button>
        </form>
        {!registering && <Link href="#forgot-password">{copy.forgotPassword}</Link>}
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
