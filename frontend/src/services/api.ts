import { defaultApiOrigin } from "../constants/api";
import type { Campus, Project, Session, Student } from "../types/api";

const origin = new URL(import.meta.env.VITE_API_ORIGIN || defaultApiOrigin);
if (origin.protocol !== "https:") throw new Error("An HTTPS API origin is required.");

export const loginUrl = new URL("/api/auth/42", origin).href;
export const sessionUrl = new URL("/api/auth/me", origin).href;

async function request<T>(path: string, signal?: AbortSignal, method = "GET", session = false) {
  const response = await fetch(new URL(path, origin), {
    method,
    signal,
    credentials: session ? "include" : "omit",
    cache: session ? "no-store" : "default",
    headers: { Accept: "application/json" },
  });
  if (session && response.status === 401 && method === "GET") return null;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return await response.json() as T;
}

export const getSession = (signal: AbortSignal) =>
  request<Session>("/api/auth/me", signal, "GET", true);
export const logout = () => request("/api/auth/logout", undefined, "POST", true);
export const getCampuses = (signal: AbortSignal) =>
  request<{ campuses: Campus[] }>("/api/campuses", signal);
export const getStudent = (login: string, signal: AbortSignal) =>
  request<Student>(`/api/students/${encodeURIComponent(login)}`, signal);
export const getProjects = (login: string, signal: AbortSignal) =>
  request<{ projects: Project[] }>(`/api/students/${encodeURIComponent(login)}/projects`, signal);

export async function getLegalDocument(kind: "privacy" | "terms", language: string, signal: AbortSignal) {
  const params = new URLSearchParams({ lang: language });
  const document = await request<{ paragraphs?: unknown }>(`/api/legal/${kind}?${params}`, signal);
  const paragraphs = document?.paragraphs;
  if (!Array.isArray(paragraphs) || !paragraphs.every((item): item is string => typeof item === "string")) {
    throw new Error("Invalid legal document");
  }
  return paragraphs;
}
