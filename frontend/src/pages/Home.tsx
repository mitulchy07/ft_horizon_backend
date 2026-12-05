import { useState } from "react";
import { getCampuses } from "../services/api";
import type { Language, Messages } from "../locales";
import { Badge, Button, Field, Heading, Notice, Select, focusRing } from "../components/ui";
import { useRequest } from "../hooks/useRequest";

const sections = ["explore", "homeProjects", "journeys", "journal"] as const;
type HomeSection = typeof sections[number];

function focusSection(section: HomeSection) {
  document.getElementById(`home-${section}`)?.focus();
}

export function Home({ copy, language }: { copy: Messages; language: Language }) {
  const campuses = useRequest(getCampuses);
  const [country, setCountry] = useState("");
  const items = campuses.status === "ready" ? campuses.data?.campuses ?? [] : [];
  const countries = [...new Set(items.flatMap(item => item.country ? [item.country] : []))]
    .sort((a, b) => a.localeCompare(b, language));
  const visible = items.filter(item => !country || item.country === country);
  const editorial = [
    { section: "homeProjects", label: copy.demoProjectLabel, title: copy.demoProjectTitle, description: copy.demoProjectDescription },
    { section: "journeys", label: copy.demoJourneyLabel, title: copy.demoJourneyTitle, description: copy.demoJourneyDescription },
    { section: "journal", label: copy.demoJournalLabel, title: copy.demoJournalTitle, description: copy.demoJournalDescription },
  ] as const;
  const textButton = `min-h-11 rounded-control text-start font-medium hover:underline ${focusRing}`;

  return (
    <div className="space-y-12 lg:space-y-16">
      <div className="grid items-end gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
        <section className="min-w-0 space-y-4 sm:pt-8">
          <p className="text-label font-medium tracking-widest text-link uppercase">{copy.homeEyebrow}</p>
          <Heading display>
            <span className="block">{copy.homeTitleStart}</span>{" "}
            <span className="block">{copy.homeTitleEnd}</span>
          </Heading>
          <p className="max-w-sm text-body text-muted">{copy.homeIntro}</p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Button type="button" onClick={() => focusSection("explore")}>{copy.exploreCampuses}</Button>
            <button type="button" className={`${textButton} text-label text-link`} onClick={() => focusSection("journeys")}>
              {copy.discoverJourneys}
            </button>
          </div>
          <nav aria-label={copy.campuses} className="grid justify-items-start gap-1 pt-6 sm:pt-10">
            {sections.map(section => (
              <button key={section} type="button" onClick={() => focusSection(section)}
                className={`${textButton} border-s-2 ps-4 ${section === "explore" ? "border-action" : "border-transparent text-muted"}`}>
                {copy[section]}
              </button>
            ))}
          </nav>
          <p className="pt-4 text-label text-muted sm:pt-8">{copy.homeFootnote}</p>
        </section>

        <div className="grid lg:min-h-[30rem] lg:items-end lg:justify-items-end lg:pb-12">
          <article className="w-full max-w-sm space-y-3 rounded-feature border border-line/35 bg-panel p-6">
            <Badge>{copy.demoContent}</Badge>
            <p className="text-label font-medium tracking-wider text-link uppercase">{copy.featuredJourney}</p>
            <h2 className="text-section font-medium">{copy.featuredTitle}</h2>
            <p className="text-muted">{copy.featuredDescription}</p>
            <button type="button" className={`${textButton} text-label`} onClick={() => focusSection("journeys")}>
              {copy.discoverJourneys}
            </button>
          </article>
        </div>
      </div>

      <section aria-labelledby="home-network-title" className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="home-network-title" className="text-section font-medium">{copy.acrossNetwork}</h2>
          <p className="text-label text-muted">{copy.featuredSelection}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
          {editorial.map(item => (
            <article key={item.section} id={`home-${item.section}`} tabIndex={-1}
              className={`min-w-0 space-y-3 rounded-feature border border-line/35 bg-panel p-6 ${focusRing}`}>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-label font-medium tracking-wider text-link uppercase">{item.label}</p>
                <Badge>{copy.demoContent}</Badge>
              </div>
              <h3 className="text-section font-medium">{item.title}</h3>
              <p className="text-muted">{item.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="home-explore" tabIndex={-1} aria-labelledby="campus-explorer-title"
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
                    <h3 className="font-medium"><bdi>{campus.name}</bdi></h3>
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
