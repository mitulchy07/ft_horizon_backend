export const pages = ["home", "login", "dashboard", "profile", "register", "privacy", "terms"] as const;
export type Page = typeof pages[number];

export function readPage(): Page {
  const hash = location.hash.slice(1);
  return pages.find(page => hash === page) ?? (hash.startsWith("profile-") ? "profile" : "home");
}
