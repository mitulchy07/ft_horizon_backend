import { useRef, useState } from "react";
import { getCampuses } from "../services/api";
import type { Language, Messages } from "../locales";
import { Button, Field, Heading, Notice, Select, focusRing } from "../components/ui";
import { useRequest } from "../hooks/useRequest";

export function Home({ copy, language }: { copy: Messages; language: Language }) {
  const campuses = useRequest(getCampuses);
  const explorer = useRef<HTMLElement>(null);
  const [country, setCountry] = useState("");
  const items = campuses.status === "ready" ? campuses.data?.campuses ?? [] : [];
  const countries = [...new Set(items.flatMap(item => item.country ? [item.country] : []))]
    .sort((a, b) => a.localeCompare(b, language));
  const visible = items.filter(item => !country || item.country === country);

  return (
    <div className="space-y-12 lg:space-y-16">
      <section className="max-w-xl space-y-4 pt-4 sm:pt-8">
        <p className="text-label font-medium tracking-widest text-link uppercase">{copy.homeEyebrow}</p>
        <Heading display>
          <span className="block">{copy.homeTitleStart}</span>{" "}
          <span className="block">{copy.homeTitleEnd}</span>
        </Heading>
        <p className="max-w-sm text-body text-muted">{copy.homeIntro}</p>
        <Button type="button" onClick={() => explorer.current?.focus()}>{copy.exploreCampuses}</Button>
      </section>
      <section ref={explorer} tabIndex={-1} aria-labelledby="campus-explorer-title"
        className={`space-y-6 rounded-control ${focusRing}`}>
        <h2 id="campus-explorer-title" className="border-s-2 border-action ps-3 text-section font-medium">
          {copy.campuses}
        </h2>
        {campuses.status === "loading" && <Notice>{copy.loading}</Notice>}
        {campuses.status === "error" && <Notice error>{copy.loadError}</Notice>}
        {campuses.status === "ready" && (
          <>
            <div className="max-w-sm">
              <Field label={copy.country}>
                <Select value={country} onChange={event => setCountry(event.currentTarget.value)}>
                  <option value="">{copy.allCountries}</option>
                  {countries.map(name => <option key={name}>{name}</option>)}
                </Select>
              </Field>
            </div>
            {visible.length ? (
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {visible.map(campus => (
                  <li key={campus.id} className="wrap-anywhere rounded-card border border-line/45 bg-panel p-4">
                    <h2 className="font-medium"><bdi>{campus.name}</bdi></h2>
                    <p className="text-label text-muted"><bdi>{[campus.city, campus.country].filter(Boolean).join(" · ")}</bdi></p>
                  </li>
                ))}
              </ul>
            ) : <Notice>{copy.empty}</Notice>}
          </>
        )}
      </section>
    </div>
  );
}
