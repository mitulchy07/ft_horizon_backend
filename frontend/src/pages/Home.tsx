import { useState } from "react";
import { getCampuses } from "../services/api";
import type { Messages } from "../locales";
import { Button, Field, Notice, Select, focusRing } from "../components/ui";
import { useRequest } from "../hooks/useRequest";

const sections = ["explore", "homeProjects", "journeys", "journal"] as const;
type HomeSection = typeof sections[number];

const stories = [
  { section: "homeProjects", label: "demoProjectLabel", title: "demoProjectTitle", description: "demoProjectDescription", action: "demoProjectAction" },
  { section: "journeys", label: "demoJourneyLabel", title: "demoJourneyTitle", description: "demoJourneyDescription", action: "discoverJourneys" },
  { section: "journal", label: "demoJournalLabel", title: "demoJournalTitle", description: "demoJournalDescription", action: "demoJournalAction" },
] as const;

function GlobeIllustration({ zoom }: { zoom: number }) {
  const scale = zoom === 0 ? "scale-95" : zoom === 2 ? "scale-105" : "scale-100";

  return (
    <svg aria-hidden="true" viewBox="0 0 640 640" className={`absolute inset-0 size-full overflow-visible ${scale}`}>
      <defs>
        <clipPath id="horizon-globe-clip"><circle cx="320" cy="320" r="310" /></clipPath>
        <radialGradient id="horizon-globe-shade" cx="38%" cy="35%" r="72%">
          <stop offset="0" stopColor="var(--h42-panel)" />
          <stop offset="0.72" stopColor="var(--h42-panel)" />
          <stop offset="1" stopColor="var(--h42-canvas)" />
        </radialGradient>
      </defs>
      <circle cx="320" cy="320" r="310" fill="url(#horizon-globe-shade)" stroke="var(--h42-globe-grid)" strokeOpacity=".65" />
      <g clipPath="url(#horizon-globe-clip)" fill="none" stroke="var(--h42-globe-grid)" strokeOpacity=".6" strokeWidth="1">
        <ellipse cx="320" cy="320" rx="115" ry="310" />
        <ellipse cx="320" cy="320" rx="225" ry="310" />
        <ellipse cx="320" cy="320" rx="310" ry="90" />
        <ellipse cx="320" cy="320" rx="310" ry="190" />
        <path d="M10 320h620M22 220c175 82 421 82 596 0M22 420c175-82 421-82 596 0" />
        <path d="M110 82c75 110 75 366 0 476M530 82c-75 110-75 366 0 476" />
      </g>
      <g clipPath="url(#horizon-globe-clip)" fill="var(--h42-globe-land)" stroke="var(--h42-globe-grid)" strokeWidth="1.4">
        <path d="m74 168 19-19 18-6 12-19 19-3 15-18 22 5 17-8 17 8 19-2 17 11 7 16 20 4 11 13-12 12-20-4-14 14-5 19-16 7-5 18-15 8-7 20-17 10-5 19-16 8-7 21-14 7-15-11 3-17-11-12 1-17-13-10 6-15-16-10 5-13-14-9 6-14-17-6Z" />
        <path d="m216 104 8-17 15-12 20 2 15 12 13 2 5 14-7 16-16 4-10 12-15-7-14 4-11-12Z" />
        <path d="m203 330 14-5 14 8 8 15 14 5 11 17-5 18 8 19-7 21-8 20-5 25-10 20-4 23-13 25-10 25-11-8 2-28-10-25 3-25-10-21 4-23-11-17 3-20-12-17 6-20-8-18 8-17-9-17 8-17Z" />
        <path d="m283 178 14-20 18-7 13-13 21 7 12-11 19 9 12-12 21 7 14-10 25 7 13-9 28 11 11 14 23 1 16 11 24 5 15 17-11 13-22 3-12 15-20-3-15 13-22-6-15 12-22-7-16 10-21-7-13 11-18-5-14 12-18-8-14 7-14-13-16 2-11-14-19 2-11-14-17-3-7-15 14-12-4-14Z" />
        <path d="m342 268 16-8 19 6 13-5 20 12 9 19-7 16 11 16-5 20 8 18-9 20-17 12-5 25-14 19-6 26-13 26-11-9-2-24-9-21 2-24-8-19 7-23-9-19 9-17-6-20 11-16-7-17Z" />
        <path d="m480 446 16-8 18 6 14-4 19 11 10 17-9 17-19 5-14-9-18 3-15-13Z" />
        <path d="m526 250 10 5 7 14-6 13-9-5-5-13Z" />
      </g>
    </svg>
  );
}

export function Home({ copy }: { copy: Messages }) {
  const [activeSection, setActiveSection] = useState<HomeSection>("explore");
  const [zoom, setZoom] = useState(1);
  const [campusId, setCampusId] = useState("");
  const campuses = useRequest(getCampuses);
  const items = campuses.status === "ready" ? campuses.data?.campuses ?? [] : [];
  const selectedCampus = items.find(campus => String(campus.id) === campusId);
  const locationOne = selectedCampus?.country ?? copy.globeLocationOne;
  const locationTwo = selectedCampus?.city ?? copy.globeLocationTwo;

  function focusSection(section: HomeSection) {
    setActiveSection(section);
    document.getElementById(section === "explore" ? "home-globe" : `home-${section}`)?.focus();
  }

  return (
    <div className="space-y-4">
      <section className="grid items-center gap-8 lg:min-h-[32rem] lg:grid-cols-[minmax(19rem,0.82fr)_minmax(0,1.18fr)] lg:gap-6">
        <div className="min-w-0 space-y-4 sm:pt-4">
          <p className="text-label font-medium tracking-widest text-link uppercase">{copy.homeEyebrow}</p>
          <h1 className="text-page font-medium leading-none sm:text-[3.5rem]">
            <span className="block">{copy.homeTitleStart}</span>
            <span className="block">{copy.homeTitleEnd}</span>
          </h1>
          <p className="max-w-sm text-label text-muted">{copy.homeIntro}</p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Button type="button" onClick={() => focusSection("explore")}>{copy.exploreCampuses}</Button>
            <button type="button" className={`min-h-11 rounded-control text-label font-medium text-link hover:underline ${focusRing}`} onClick={() => focusSection("journeys")}>
              {copy.discoverJourneys}
            </button>
          </div>

          <nav aria-label={copy.navigation} className="grid max-w-52 gap-1 pt-6 sm:pt-8">
            {sections.map(section => (
              <button key={section} type="button" onClick={() => focusSection(section)}
                aria-current={section === activeSection ? "location" : undefined}
                className={`min-h-10 border-s-2 border-transparent ps-3 text-start text-body font-medium text-muted hover:text-ink aria-[current=location]:border-action aria-[current=location]:text-ink ${focusRing}`}>
                {copy[section]}
              </button>
            ))}
          </nav>
          <p className="pt-2 text-label text-muted sm:pt-4">{copy.homeFootnote}</p>
        </div>

        <div id="home-globe" tabIndex={-1} aria-label={copy.globeIllustration}
          className={`relative mx-auto aspect-square w-full max-w-[34rem] rounded-feature lg:-translate-y-6 ${focusRing}`}>
          <GlobeIllustration zoom={zoom} />
          <span className="absolute start-[56%] top-[25%] rounded-pill border border-line/35 bg-panel px-4 py-2 text-label shadow-sm">
            <span className="me-2 inline-block size-2 rounded-full bg-accent" aria-hidden="true" /><bdi>{locationOne}</bdi>
          </span>
          <span className="absolute start-[12%] bottom-[20%] rounded-pill border border-line/35 bg-panel px-4 py-2 text-label shadow-sm">
            <span className="me-2 inline-block size-2 rounded-full bg-accent" aria-hidden="true" /><bdi>{locationTwo}</bdi>
          </span>
          <article className="absolute end-0 bottom-[18%] z-10 w-[min(82%,19rem)] space-y-2 rounded-feature border border-line/35 bg-panel p-4 shadow-lg sm:p-5">
            <p className="text-xs font-medium tracking-widest text-link uppercase">{copy.featuredJourney}</p>
            <h2 className="text-2xl font-medium leading-tight">{copy.featuredTitle}</h2>
            <p className="text-label text-muted">{copy.featuredDescription}</p>
            <button type="button" className={`min-h-11 text-start text-label font-medium hover:underline ${focusRing}`} onClick={() => focusSection("journeys")}>
              {copy.discoverJourneys} <span aria-hidden="true">→</span>
            </button>
          </article>
          <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-end gap-3 text-label text-muted">
            <div className="flex items-center gap-2">
              <details className="relative">
                <summary className={`grid min-h-11 cursor-pointer place-items-center rounded-pill border border-line/25 bg-surface px-5 text-ink ${focusRing}`}>
                  {copy.worldView}
                </summary>
                <div className="absolute bottom-full end-0 z-20 mb-2 w-64 rounded-card border border-line/35 bg-panel p-4 shadow-lg">
                  {campuses.status === "loading" && <Notice>{copy.loading}</Notice>}
                  {campuses.status === "error" && <Notice error>{copy.loadError}</Notice>}
                  {campuses.status === "ready" && (
                    <Field label={copy.allCampuses}>
                      <Select value={campusId} onChange={event => setCampusId(event.currentTarget.value)}>
                        <option value="">{copy.allCampuses}</option>
                        {items.map(campus => <option key={campus.id} value={campus.id}>{campus.name}</option>)}
                      </Select>
                    </Field>
                  )}
                </div>
              </details>
              <button type="button" aria-label={copy.zoomOut} disabled={zoom === 0} onClick={() => setZoom(value => Math.max(0, value - 1))}
                className={`grid size-11 place-items-center rounded-pill border border-line/25 bg-surface text-ink disabled:opacity-50 ${focusRing}`}>−</button>
              <button type="button" aria-label={copy.zoomIn} disabled={zoom === 2} onClick={() => setZoom(value => Math.min(2, value + 1))}
                className={`grid size-11 place-items-center rounded-pill border border-line/25 bg-surface text-ink disabled:opacity-50 ${focusRing}`}>+</button>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="home-network-title" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="home-network-title" className="text-2xl font-medium">{copy.acrossNetwork}</h2>
          <p className="text-label text-muted">{copy.featuredSelection} · {copy.demoContent}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
          {stories.map(item => (
            <article key={item.section} id={`home-${item.section}`} tabIndex={-1}
              className={`min-w-0 space-y-1.5 rounded-feature border border-line/35 bg-panel p-4 ${focusRing}`}>
              <p className="text-label font-medium tracking-widest text-link uppercase">{copy[item.label]}</p>
              <h3 className="text-xl font-medium leading-tight">{copy[item.title]}</h3>
              <p className="text-label text-muted">{copy[item.description]}</p>
              <button type="button" className={`min-h-11 text-start text-label font-medium hover:underline ${focusRing}`} onClick={() => focusSection(item.section)}>
                {copy[item.action]} <span aria-hidden="true">→</span>
              </button>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
