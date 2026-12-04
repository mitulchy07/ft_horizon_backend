export const pages = ["home", "login", "dashboard", "profile", "register", "privacy", "terms"] as const;
export type Page = typeof pages[number];

export function readPage(): Page {
  return pages.find(page => location.hash === `#${page}`) ?? "home";
}
