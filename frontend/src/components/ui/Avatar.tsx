import { useState } from "react";
import type { Language } from "../../locales";

function initials(name: string, language: Language) {
  return name.trim().split(/\s+/u).slice(0, 2)
    .map(word => Array.from(word)[0] ?? "").join("").toLocaleUpperCase(language);
}

export function Avatar({ image, name, language, compact = false }: { image?: string | null; name: string; language: Language; compact?: boolean }) {
  const [unavailable, setUnavailable] = useState(false);
  return (
    <div aria-hidden="true" className={`grid aspect-square shrink-0 place-items-center overflow-hidden bg-surface font-medium text-link ${compact ? "size-8 rounded-pill text-label" : "w-24 rounded-feature text-section sm:w-40 sm:text-page"}`}>
      {image?.startsWith("https://") && !unavailable ? (
        <img src={image} alt="" referrerPolicy="no-referrer" className="size-full object-cover"
          onError={() => setUnavailable(true)} />
      ) : <bdi>{initials(name, language)}</bdi>}
    </div>
  );
}
