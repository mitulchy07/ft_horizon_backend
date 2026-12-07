import { apiUrl } from "../constants/api";
import type { AccountProfile, Campus, Project, Session, Student } from "../types/api";

export const loginUrl = apiUrl("/auth/42").href;
export const sessionUrl = apiUrl("/auth/me").href;

async function request<T>(path: string, signal?: AbortSignal, method = "GET", session = false, body?: unknown) {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(apiUrl(path), {
    method,
    signal,
    credentials: session ? "include" : "omit",
    cache: session ? "no-store" : "default",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (session && path === "/auth/me" && response.status === 401) return null as T;
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}

export const getSession = (signal: AbortSignal) =>
  request<Session | null>("/auth/me", signal, "GET", true);
export const logout = () => request("/auth/logout", undefined, "POST", true);
export const registerAccount = (input: { username: string; email: string; password: string }) =>
  request<{ message: string }>("/auth/register", undefined, "POST", true, input);
export const loginAccount = (input: { email: string; password: string }) =>
  request<Session>("/auth/login", undefined, "POST", true, input);
export const getAccountProfile = (signal: AbortSignal) =>
  request<AccountProfile>("/auth/profile", signal, "GET", true);
export const updateAccountProfile = (input: { address: string; phone: string }) =>
  request<{ address: string | null; phone: string | null }>("/auth/profile", undefined, "PATCH", true, input);
export const resendVerification = (email: string) =>
  request<{ message: string }>("/auth/verification/resend", undefined, "POST", true, { email });
export const confirmEmail = (token: string) =>
  request<{ message: string }>("/auth/verification/confirm", undefined, "POST", true, { token });
export const requestPasswordReset = (email: string) =>
  request<{ message: string }>("/auth/password/forgot", undefined, "POST", true, { email });
export const resetPassword = (token: string, password: string) =>
  request<{ message: string }>("/auth/password/reset", undefined, "POST", true, { token, password });
export const deleteAccount = () =>
  request<void>("/auth/account", undefined, "DELETE", true);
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
