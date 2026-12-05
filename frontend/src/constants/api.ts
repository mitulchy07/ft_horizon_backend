const origin = new URL(import.meta.env.VITE_API_ORIGIN || window.location.origin);
const localDevelopment = import.meta.env.DEV && origin.protocol === "http:" &&
  ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);

if ((origin.protocol !== "https:" && !localDevelopment) || origin.username || origin.password ||
    origin.pathname !== "/" || origin.search || origin.hash) {
  throw new Error("An HTTPS API origin is required.");
}

export function apiUrl(path: string) {
  return new URL(`/api/v1${path}`, origin);
}
