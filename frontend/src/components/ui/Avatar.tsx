import { useState } from "react";
import type { Language } from "../../locales";

function initials(name: string, language: Language) {
  return name.trim().split(/\s+/u).slice(0, 2)
    .map(word => Array.from(word)[0] ?? "").join("").toLocaleUpperCase(language);
}

function photoUrl(image?: string | null) {
  if (!image) return null;
  try {
    const url = new URL(image);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function Avatar({ image, name, language, compact = false }: { image?: string | null; name: string; language: Language; compact?: boolean }) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const photo = photoUrl(image);
  const label = initials(name, language);

  return (
    <div aria-hidden="true" className={`relative grid shrink-0 place-items-center overflow-hidden bg-surface font-medium text-link ${compact ? "size-8 rounded-pill text-label" : "size-24 rounded-feature text-section sm:size-40 sm:text-page"}`}>
      {label ? <bdi>{label}</bdi> : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="size-1/2">
          <circle cx="12" cy="8" r="3" />
          <path d="M5 21v-2a7 7 0 0 1 14 0v2" strokeLinecap="round" />
        </svg>
      )}
      {photo && photo !== failedPhoto && (
        <img src={photo} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover"
          onError={() => setFailedPhoto(photo)} />
      )}
    </div>
  );
}
