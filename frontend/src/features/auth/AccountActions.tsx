import { useState, type FormEvent } from "react";
import { Button, Card, Field, Heading, Input, Link, Notice } from "../../components/ui";
import type { Messages } from "../../locales";
import { confirmEmail, requestPasswordReset, resetPassword } from "../../services/api";

type ActionPage = "verify-email" | "forgot-password" | "reset-password";

function actionToken() {
  const query = location.hash.indexOf("?");
  return query < 0 ? "" : new URLSearchParams(location.hash.slice(query + 1)).get("token") ?? "";
}

export function AccountActions({ page, copy }: { page: ActionPage; copy: Messages }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const token = actionToken();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFailed(false);
    try {
      if (page === "verify-email") await confirmEmail(token);
      else if (page === "forgot-password") await requestPasswordReset(email);
      else await resetPassword(token, password);
      if (page !== "forgot-password") window.history.replaceState(null, "", `#${page}`);
      setDone(true);
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }

  const heading = page === "verify-email" ? copy.verifyEmail
    : page === "forgot-password" ? copy.forgotPassword : copy.resetPassword;
  const complete = page === "forgot-password" ? copy.recoveryRequested : copy.actionComplete;

  return (
    <div className="mx-auto max-w-xl sm:py-8">
      <Card>
        <Heading>{heading}</Heading>
        {page === "verify-email" && <p className="text-muted">{copy.verifyEmailIntro}</p>}
        {page === "forgot-password" && <p className="text-muted">{copy.forgotPasswordIntro}</p>}
        {page === "reset-password" && <p className="text-muted">{copy.resetPasswordIntro}</p>}
        {page === "forgot-password" && !done && (
          <form className="grid gap-4" onSubmit={event => void submit(event)}>
            <Field label={copy.email}><Input type="email" autoComplete="email" maxLength={254}
              dir="ltr" required value={email} onChange={event => setEmail(event.currentTarget.value)} /></Field>
            {failed && <Notice error>{copy.actionError}</Notice>}
            <Button disabled={busy}>{busy ? copy.loading : copy.sendInstructions}</Button>
          </form>
        )}
        {page === "verify-email" && !done && (
          <form onSubmit={event => void submit(event)} className="grid gap-4">
            {!token && <Notice error>{copy.missingActionToken}</Notice>}
            {failed && <Notice error>{copy.actionError}</Notice>}
            <Button disabled={busy || !token}>{busy ? copy.loading : copy.verifyEmail}</Button>
          </form>
        )}
        {page === "reset-password" && !done && (
          <form className="grid gap-4" onSubmit={event => void submit(event)}>
            {!token && <Notice error>{copy.missingActionToken}</Notice>}
            <Field label={copy.password}><Input type="password" autoComplete="new-password"
              minLength={12} maxLength={128} required value={password}
              onChange={event => setPassword(event.currentTarget.value)} /></Field>
            {failed && <Notice error>{copy.actionError}</Notice>}
            <Button disabled={busy || !token}>{busy ? copy.loading : copy.resetPassword}</Button>
          </form>
        )}
        {done && <Notice>{complete}</Notice>}
        <Link href="#login">{copy.login}</Link>
      </Card>
    </div>
  );
}
