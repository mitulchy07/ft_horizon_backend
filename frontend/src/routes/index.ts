export const pages = ["home", "login", "dashboard", "profile", "register", "verify-email", "forgot-password", "reset-password", "privacy", "terms"] as const;
export type Page = typeof pages[number];

export function readPage(): Page {
  const route = location.hash.slice(1).split("?", 1)[0];
  return pages.find(page => page === route) ?? "home";
}
