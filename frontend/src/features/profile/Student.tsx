import { useCallback, useState } from "react";
import { getProjects, getStudent } from "../../services/api";
import type { Language, Messages } from "../../locales";
import { Badge, Button, Card, Link, Notice } from "../../components/ui";
import { Avatar } from "../../components/ui/Avatar";
import { useRequest } from "../../hooks/useRequest";

export function Student({ login, ownLogin, copy, language }: { login: string; ownLogin: string; copy: Messages; language: Language }) {
  const [visibleProjectCount, setVisibleProjectCount] = useState(5);
  const profile = useRequest(useCallback(signal => getStudent(login, signal), [login]));
  const projects = useRequest(useCallback(signal => getProjects(login, signal), [login]));
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" });
  const skills = profile.status === "ready" ? profile.data?.skills ?? [] : [];
  const cursus = profile.status === "ready" ? profile.data?.cursus ?? [] : [];
  const recentProjects = projects.status === "ready"
    ? [...(projects.data?.projects ?? [])].sort((a, b) => {
      const dateA = Date.parse(a.marked_at ?? a.created_at ?? "");
      const dateB = Date.parse(b.marked_at ?? b.created_at ?? "");
      return (Number.isNaN(dateB) ? 0 : dateB) - (Number.isNaN(dateA) ? 0 : dateA);
    })
    : [];
  const visibleProjects = recentProjects.slice(0, visibleProjectCount);

  return (
    <div className="space-y-10 sm:space-y-12">
      {profile.status === "loading" && <Notice>{copy.loading}</Notice>}
      {profile.status === "error" && <Notice error>{copy.loadError}</Notice>}
      {profile.status === "ready" && profile.data && (
        <>
          <section aria-labelledby="profile-name" className="grid items-center gap-8 sm:grid-cols-[minmax(0,1fr)_13rem] lg:gap-12">
            <div className="space-y-3">
              <p className="text-label font-medium tracking-widest text-link uppercase">
                {copy.profileEyebrow} · <bdi>{profile.data.campus?.[0]?.name ?? copy.campuses}</bdi>
              </p>
              <h1 id="profile-name" className="wrap-anywhere text-page font-medium leading-tight sm:text-display">
                <bdi>{profile.data.name || profile.data.login}</bdi>
              </h1>
              <p className="text-section font-medium">{copy.profileSummary}</p>
              <p className="wrap-anywhere text-muted"><bdi dir="ltr">{profile.data.login}</bdi></p>
              <ul className="flex flex-wrap gap-2 pt-2">
                <li><Badge>{copy.level} {profile.data.level == null ? copy.unknown : number.format(profile.data.level)}</Badge></li>
                {profile.data.status && <li><Badge>{copy.grade} <bdi>{profile.data.status}</bdi></Badge></li>}
              </ul>
            </div>
            <div className="grid justify-items-center rounded-feature bg-surface p-6 sm:min-h-48 sm:content-center">
              <Avatar login={profile.data.login === ownLogin ? ownLogin : undefined}
                name={profile.data.name || profile.data.login} language={language} />
              <p className="mt-3 text-label text-muted"><bdi>{profile.data.campus?.[0]?.name ?? copy.campuses}</bdi></p>
            </div>
          </section>

          <nav aria-label={copy.profileSections} className="flex flex-wrap gap-3 border-b border-line/35 pb-2">
            <Link href="#profile-projects" primary>{copy.profileProjectsTab}</Link>
            <Link href="#profile-journey">{copy.profileJourneyTab}</Link>
            <Link href="#profile-publications">{copy.profilePublicationsTab}</Link>
          </nav>

          <section id="profile-projects" aria-labelledby="profile-projects-title" className="scroll-mt-6 space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 id="profile-projects-title" className="text-section font-medium">{copy.profileProjectsHeading}</h2>
              <p className="text-label text-muted">{copy.profileProjectsNote}</p>
            </div>
            {projects.status === "loading" && <Notice>{copy.loading}</Notice>}
            {projects.status === "error" && <Notice error>{copy.loadError}</Notice>}
            {projects.status === "ready" && (
              recentProjects.length ? (
                <ul className="grid gap-5 md:grid-cols-2">
                  {visibleProjects.map(project => {
                    const marked = project.marked_at ? Date.parse(project.marked_at) : NaN;
                    return (
                      <li key={project.id} className="min-w-0 space-y-3">
                        <div className="grid min-h-32 content-center rounded-feature bg-surface px-6 py-5 sm:min-h-36">
                          <p className="text-label font-medium tracking-widest text-link uppercase">{copy.profileProject}</p>
                          <h3 className="wrap-anywhere text-section font-medium"><bdi>{project.name || copy.unknown}</bdi></h3>
                        </div>
                        <p className="text-label font-medium tracking-widest text-link uppercase">
                          {copy.profileProjectStatus} · {project.validated == null ? copy.unknown : project.validated ? copy.passed : copy.failed}
                        </p>
                        <p className="text-muted">{copy.score}: {project.score == null ? copy.unknown : number.format(project.score)}</p>
                        {Number.isFinite(marked) && (
                          <p className="text-label text-muted">{copy.markedOn} <time dateTime={project.marked_at ?? undefined}>{date.format(marked)}</time></p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : <Notice>{copy.empty}</Notice>
            )}
            {projects.status === "ready" && visibleProjectCount < recentProjects.length && (
              <Button type="button" onClick={() => setVisibleProjectCount(count => count + 5)}>
                {copy.seeMore}
              </Button>
            )}
          </section>

          <section id="profile-journey" aria-labelledby="profile-journey-title" className="scroll-mt-6 space-y-5 rounded-feature bg-surface p-5 sm:p-7">
            <h2 id="profile-journey-title" className="text-section font-medium">{copy.profileJourneyHeading}</h2>
            {cursus.length ? (
              <ol className="grid gap-6 md:grid-cols-3">
                {cursus.map((item, index) => {
                  const begin = item.begin_at ? Date.parse(item.begin_at) : NaN;
                  return (
                    <li key={`${item.id}-${index}`} className="min-w-0 space-y-2">
                      <p className="text-label font-medium tracking-widest text-link uppercase">
                        {String(index + 1).padStart(2, "0")} / <bdi>{item.name || copy.profileCursus}</bdi>
                      </p>
                      <h3 className="wrap-anywhere font-medium"><bdi>{item.grade || item.name || copy.profileCursus}</bdi></h3>
                      {item.level != null && <p className="text-muted">{copy.level} {number.format(item.level)}</p>}
                      {Number.isFinite(begin) && <p className="text-label text-muted"><time dateTime={item.begin_at ?? undefined}>{date.format(begin)}</time></p>}
                    </li>
                  );
                })}
              </ol>
            ) : <p className="text-muted">{copy.profileNoCursus}</p>}
            {profile.data.campus?.length ? (
              <p className="border-t border-line/20 pt-4 text-label text-muted">
                {copy.profileCampus}: {profile.data.campus.map(campus => campus.name).join(" · ")}
              </p>
            ) : null}
          </section>

          {skills.length > 0 && (
            <Card>
              <h2 className="text-section font-medium">{copy.skills}</h2>
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {skills.map(skill => (
                  <div key={skill.id} className="flex flex-wrap justify-between gap-2 rounded-card bg-surface p-3">
                    <dt className="wrap-anywhere"><bdi>{skill.name}</bdi></dt>
                    <dd>{number.format(skill.level)}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          )}

          <section id="profile-publications" aria-labelledby="profile-publications-title" className="scroll-mt-6 space-y-4">
            <h2 id="profile-publications-title" className="text-section font-medium">{copy.profilePublicationsHeading}</h2>
            <Notice>{copy.profilePublicationsUnavailable}</Notice>
          </section>
        </>
      )}
    </div>
  );
}
