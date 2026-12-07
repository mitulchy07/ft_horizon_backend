import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Session } from "../types/api";
import type { Language, Messages } from "../locales";
import { Student } from "../features/profile/Student";
import { deleteAccount, getAccountProfile, updateAccountProfile } from "../services/api";
import { useRequest } from "../hooks/useRequest";
import { Button, Card, Field, Heading, SearchIcon, Input, Notice } from "../components/ui";

function ProfileSettings({ copy }: { copy: Messages }) {
  const loadProfile = useCallback((signal: AbortSignal) => getAccountProfile(signal), []);
  const profile = useRequest(loadProfile);
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "error" | null>(null);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (profile.status === "ready") {
      setAddress(profile.data.address ?? "");
      setPhone(profile.data.phone ?? "");
    }
  }, [profile]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setSaveState(null);
    try {
      await updateAccountProfile({ address, phone });
      setSaveState("saved");
    } catch {
      setSaveState("error");
    } finally {
      setSaving(false);
    }
  }

  async function removeAccount() {
    if (!window.confirm(copy.deleteAccountConfirm)) return;
    setDeleting(true);
    setDeleteFailed(false);
    try {
      await deleteAccount();
      window.location.replace("#login");
    } catch { setDeleteFailed(true); }
    finally { setDeleting(false); }
  }

  return (
    <Card>
      <h2 className="text-section font-medium">{copy.contactDetails}</h2>
      {profile.status === "loading" && <Notice>{copy.loading}</Notice>}
      {profile.status === "error" && <Notice error>{copy.loadError}</Notice>}
      {profile.status === "ready" && (
        <form className="grid max-w-xl gap-4" onSubmit={save}>
          <p className="text-label text-muted"><bdi dir="ltr">{profile.data.username}</bdi> · <bdi dir="ltr">{profile.data.email ?? ""}</bdi></p>
          <Field label={copy.profileAddress}>
            <Input autoComplete="street-address" maxLength={300} value={address}
              onChange={event => setAddress(event.currentTarget.value)} />
          </Field>
          <Field label={copy.profilePhone}>
            <Input type="tel" autoComplete="tel" maxLength={40} pattern={"[+0-9\\(\\). \\-]*"}
              value={phone} onChange={event => setPhone(event.currentTarget.value)} dir="ltr" />
          </Field>
          {saveState === "saved" && <Notice>{copy.profileSaved}</Notice>}
          {saveState === "error" && <Notice error>{copy.profileSaveError}</Notice>}
          <Button type="submit" disabled={saving}>{saving ? copy.loading : copy.saveProfile}</Button>
        </form>
      )}
      <div className="space-y-3 border-t border-line/35 pt-4">
        {deleteFailed && <Notice error>{copy.deleteAccountError}</Notice>}
        <Button type="button" disabled={deleting} onClick={() => void removeAccount()}>
          {deleting ? copy.loading : copy.deleteAccount}
        </Button>
      </div>
    </Card>
  );
}

export function Account({ copy, language, profile, user }: { copy: Messages; language: Language; profile: boolean; user: Session }) {
  const [login, setLogin] = useState("");
  const [query, setQuery] = useState("");
  const [invalid, setInvalid] = useState(false);
  const own42Login = user.accountId === undefined ? user.login : user.intraLogin ?? "";
  const selectedLogin = profile ? own42Login : query;

  return (
    <div className="space-y-6">
      <Card>
        <Heading>{profile ? copy.profile : copy.dashboard}</Heading>
        {!profile && <p className="text-muted"><bdi>{user.name}</bdi></p>}
        {!profile && (
          <form
            noValidate
            className="grid items-end gap-3 sm:grid-cols-[minmax(0,20rem)_auto] sm:justify-start"
            onSubmit={event => {
              event.preventDefault();
              const value = login.trim();
              const valid = /^[a-zA-Z0-9_-]{1,50}$/.test(value);
              setInvalid(!valid);
              if (valid) setQuery(value);
            }}
          >
            <Field label={copy.studentLogin}>
              <Input value={login} dir="ltr" maxLength={50} required
                aria-invalid={invalid} aria-describedby={invalid ? "login-error" : undefined}
                onChange={event => { setLogin(event.currentTarget.value); setInvalid(false); }} />
            </Field>
            <Button><span className="inline-flex items-center gap-2"><SearchIcon />{copy.search}</span></Button>
            {invalid && <div id="login-error" className="sm:col-span-2"><Notice error>{copy.invalid}</Notice></div>}
          </form>
        )}
      </Card>
      {profile && <ProfileSettings copy={copy} />}
      {profile && !own42Login && <Notice>{copy.noLinked42Profile}</Notice>}
      {selectedLogin && <Student login={selectedLogin} ownLogin={own42Login} copy={copy} language={language} />}
    </div>
  );
}
