import { useCallback } from "react";
import { getProjects, getStudent } from "../../services/api";
import type { Language, Messages } from "../../locales";
import { Badge, Card, Notice } from "../../components/ui";
import { Avatar } from "../../components/ui/Avatar";
import { useRequest } from "../../hooks/useRequest";

export function Student({ login, ownLogin, copy, language }: { login: string; ownLogin: string; copy: Messages; language: Language }) {
  const profile = useRequest(useCallback(signal => getStudent(login, signal), [login]));
  const projects = useRequest(useCallback(signal => getProjects(login, signal), [login]));
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" });
  const skills = profile.status === "ready" ? profile.data?.skills ?? [] : [];

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        {profile.status !== "ready" && <h2 className="text-section font-medium">{copy.profile}</h2>}
        {profile.status === "loading" && <Notice>{copy.loading}</Notice>}
        {profile.status === "error" && <Notice error>{copy.loadError}</Notice>}
        {profile.status === "ready" && profile.data && (
          <div className="grid items-start gap-6 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div className="space-y-3">
              <p className="text-label font-medium text-link">{copy.profile}</p>
              <h2 className="wrap-anywhere text-section font-medium sm:text-page lg:text-display"><bdi>{profile.data.name}</bdi></h2>
              <p className="text-muted"><bdi>{profile.data.login}</bdi></p>
              <ul className="flex flex-wrap gap-2">
                <li><Badge>{copy.level} {profile.data.level == null ? copy.unknown : number.format(profile.data.level)}</Badge></li>
                {profile.data.status && <li><Badge>{copy.grade} <bdi>{profile.data.status}</bdi></Badge></li>}
                {profile.data.campus?.map(campus => <li key={campus.id}><Badge><bdi>{campus.name}</bdi></Badge></li>)}
              </ul>
            </div>
            <div className="order-first sm:order-none">
              <Avatar login={profile.data.login === ownLogin ? ownLogin : undefined} name={profile.data.name || profile.data.login} language={language} />
            </div>
          </div>
        )}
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
      <Card>
        <h2 className="text-section font-medium">{copy.projects}</h2>
        {projects.status === "loading" && <Notice>{copy.loading}</Notice>}
        {projects.status === "error" && <Notice error>{copy.loadError}</Notice>}
        {projects.status === "ready" && (
          projects.data?.projects.length ? (
            <ul className="grid gap-3 sm:grid-cols-2">
              {projects.data.projects.map(project => {
                const marked = project.marked_at ? Date.parse(project.marked_at) : NaN;
                return (
                  <li key={project.id} className="wrap-anywhere space-y-2 rounded-card border border-line/45 bg-canvas p-4">
                    <h3 className="font-semibold"><bdi>{project.name || copy.unknown}</bdi></h3>
                    <p>{copy.score} {project.score == null ? copy.unknown : number.format(project.score)}</p>
                    {Number.isFinite(marked) && (
                      <p className="text-label text-muted">{copy.markedOn} <time dateTime={project.marked_at ?? undefined}>{date.format(marked)}</time></p>
                    )}
                    <Badge>{project.validated == null ? copy.unknown : project.validated ? copy.passed : copy.failed}</Badge>
                  </li>
                );
              })}
            </ul>
          ) : <Notice>{copy.empty}</Notice>
        )}
      </Card>
    </div>
  );
}
