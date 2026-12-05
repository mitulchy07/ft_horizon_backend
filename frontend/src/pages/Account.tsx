import { useState } from "react";
import type { Session } from "../types/api";
import type { Language, Messages } from "../locales";
import { Student } from "../features/profile/Student";
import { Button, Card, Field, Heading, SearchIcon, Input, Notice } from "../components/ui";

export function Account({ copy, language, profile, user }: { copy: Messages; language: Language; profile: boolean; user: Session }) {
  const [login, setLogin] = useState("");
  const [query, setQuery] = useState("");
  const [invalid, setInvalid] = useState(false);
  const selectedLogin = profile ? user.login : query;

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
      {selectedLogin && <Student key={selectedLogin} login={selectedLogin} ownLogin={user.login} copy={copy} language={language} />}
    </div>
  );
}
