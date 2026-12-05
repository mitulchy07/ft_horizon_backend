import { apiUrl } from "../constants/api";
import type { Campus, Project, Session, Student } from "../types/api";

export const loginUrl = apiUrl("/auth/42").href;
export const sessionUrl = apiUrl("/auth/me").href;

async function request<T>(path: string, signal?: AbortSignal, method = "GET", session = false) {
  const response = await fetch(apiUrl(path), {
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
  request<Session>("/auth/me", signal, "GET", true);
export const logout = () => request("/auth/logout", undefined, "POST", true);
export const getCampuses = (signal: AbortSignal) =>
  request<{ campuses: Campus[] }>("/campuses", signal);
export const getStudent = (login: string, signal: AbortSignal) =>
  request<Student>(`/students/${encodeURIComponent(login)}`, signal);
export const getProjects = (login: string, signal: AbortSignal) =>
  request<{ projects: Project[] }>(`/students/${encodeURIComponent(login)}/projects`, signal);

export async function getLegalDocument(kind: "privacy" | "terms", language: string, signal: AbortSignal) {
  const params = new URLSearchParams({ lang: language });
  const endpoint = kind === "privacy" ? "privacy-policy" : "terms-of-service";
  const document = await request<{ paragraphs?: unknown }>(`/legal/${endpoint}?${params}`, signal);
  const paragraphs = document?.paragraphs;
  if (!Array.isArray(paragraphs) || !paragraphs.every((item): item is string => typeof item === "string")) {
    throw new Error("Invalid legal document");
  }
  return paragraphs;
}
