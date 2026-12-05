import { createHash, randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { create42Quota, quotaError } from "./42-quota";
import { compareAndDelete, redisCommand, type Redis } from "./redis";
import { avatarSizes, fetchAvatarImage, type AvatarSize } from "./avatar-image";
import { ApiError } from "../middleware/errors";


const API_URL = "https://api.intra.42.fr";

const REQUEST_TIMEOUT_MS = 10_000;

export class UpstreamError extends ApiError {}

const retryableStatuses = new Set([429, 502, 503, 504]);

function retryAfter(response: Response) {
  const header = response.headers.get("Retry-After");
  if (header && /^\d+$/.test(header)) {
    const seconds = Number(header);
    if (Number.isSafeInteger(seconds) && seconds <= Math.floor(Number.MAX_SAFE_INTEGER / 1000)) {
      return Math.max(1, seconds);
    }
  }
  const seconds = Math.ceil((Date.parse(header ?? "") - Date.now()) / 1000);
  return Number.isFinite(seconds) ? Math.max(1, seconds) : 30;
}

function coalesce<K, T>(pending: Map<K, Promise<T>>, key: K, load: () => Promise<T>) {
  const current = pending.get(key);
  if (current) return current;
  const result = load().finally(() => pending.delete(key));
  pending.set(key, result);
  return result;
}

export function create42Client(redis?: Redis) {
  const credential = createHash("sha256").update(process.env.INTRA42_CLIENT_ID ?? "").digest("hex");
  const namespace = `horizon:{42-${credential}}`;
  const quota = create42Quota(redis, namespace);

  async function fetch42(path: string, options?: RequestInit, resourceDeadline = Infinity): Promise<Response> {
    const deadline = Math.min(resourceDeadline, performance.now() + 15_000);
    const mayRetry = (options?.method ?? "GET") === "GET";
    for (let attempt = 0; ; attempt++) {
      await quota.wait(deadline);
      const remaining = Math.floor(deadline - performance.now());
      if (remaining <= 0) throw new UpstreamError(504, "42 API request timed out");

      let response: Response;
      try {
        response = await fetch(`${API_URL}${path}`, {
          ...options,
          signal: AbortSignal.timeout(Math.min(remaining, REQUEST_TIMEOUT_MS))
        });
      } catch (error) {
        if (mayRetry && attempt === 0 && performance.now() + 250 < deadline) {
          await sleep(250);
          continue;
        }
        if (error instanceof Error && error.name === "TimeoutError") {
          throw new UpstreamError(504, "42 API request timed out");
        }
        throw new UpstreamError(502, "Failed to reach 42 API");
      }

      const limited = response.status === 429;
      const backoff = limited || response.headers.has("Retry-After") ? retryAfter(response) : undefined;
      const sharedBackoff = limited || (response.status === 503 && backoff !== undefined);
      if (sharedBackoff) await quota.cooldown(backoff ?? 30);
      const wait = backoff === undefined ? 250 : backoff * 1000;
      if (mayRetry && attempt === 0 && retryableStatuses.has(response.status) &&
          wait <= 2000 && performance.now() + wait < deadline) {
        await response.body?.cancel();
        if (!sharedBackoff) await sleep(wait);
        continue;
      }
      if (sharedBackoff) {
        await response.body?.cancel();
        throw new UpstreamError(503, "42 API temporarily unavailable", backoff);
      }
      return response;
    }
  }

  let cachedToken: { value: string; expiresAt: number } | undefined;
  let pendingToken: Promise<string> | undefined;

  function getAccessToken(): Promise<string> {
    if (cachedToken && Date.now() < cachedToken.expiresAt) {
      return Promise.resolve(cachedToken.value);
    }

    return pendingToken ??= requestAccessToken().finally(() => {
      pendingToken = undefined;
    });
  }

  async function requestAccessToken(): Promise<string> {
    const clientId = process.env.INTRA42_CLIENT_ID;
    const clientSecret = process.env.INTRA42_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
      throw new Error("Missing 42 API credentials");
    }

    const response = await fetch42("/oauth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: clientId,
        client_secret: clientSecret
      })
    });

    if (!response.ok) {
      throw new Error(`42 OAuth error: ${response.status}`);
    }

    const data = await response.json() as {
      access_token?: unknown;
      expires_in?: unknown;
    } | null;

    if (typeof data?.access_token !== "string" || !data.access_token ||
        typeof data.expires_in !== "number" || !Number.isFinite(data.expires_in) ||
        data.expires_in <= 0) {
      throw new Error("Invalid 42 client credentials token response");
    }

    cachedToken = {
      value: data.access_token,
      expiresAt: Date.now() + Math.max(0, data.expires_in - 60) * 1000
    };

    return cachedToken.value;
  }

  async function intra42Get<T>(path: string, studentLookup = false, deadline = Infinity): Promise<T> {
    const token = await getAccessToken();

    const response = await fetch42(path, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }, deadline);

    if (response.status === 404 && studentLookup) throw new UpstreamError(404, "Student not found");
    if (!response.ok) {
      throw new Error(`42 API error: ${response.status}`);
    }

    return response.json() as Promise<T>;
  }

  type Student42 = {
    id: number;
    login: string;
    first_name: string;
    last_name: string;
    displayname: string;
    image?: {
      link?: string | null;
      versions?: Record<string, string | null> | null;
    } | null;
    campus?: Array<{
      id: number;
      name: string;
      country?: string;
    }>;
    cursus_users?: Array<{
      grade: string | null;
      level: number;
      begin_at: string | null;
      end_at: string | null;
      cursus_id: number;
      skills: Array<{
        id: number;
        name: string;
        level: number;
      }>;
      cursus?: {
        name: string;
      };
    }>;
  };

  type Project42 = {
    id: number;
    status: string;
    final_mark: number | null;
    "validated?": boolean | null;
    created_at: string;
    marked_at: string | null;
    cursus_ids: number[];
    project: {
      id: number;
      name: string;
      slug?: string;
    } | null;
  };

  const pendingStudents = new Map<string, Promise<Student42>>();
  function get42Student(login: string) {
    return coalesce(pendingStudents, login, () =>
      intra42Get<Student42>(`/v2/users/${encodeURIComponent(login)}`, true));
  }

  async function get42StudentAvatar(login: string, userId: number, size: AvatarSize) {
    const student = await get42Student(login).catch(error => {
      if (error instanceof ApiError) throw error;
      throw new ApiError(502, "Failed to retrieve student for avatar");
    });
    if (student.id !== userId) throw new ApiError(403, "Avatar is available only to its owner");
    const image = student.image;
    const url = image?.versions?.[size] || image?.link ||
      avatarSizes.map(variant => image?.versions?.[variant]).find(Boolean);
    if (!url) throw new ApiError(404, "Avatar not found");
    return fetchAvatarImage(url, getAccessToken);
  }

  type Campus42 = {
    id: number;
    name: string;
    city?: string | null;
    country?: string | null;
  };

  async function get42Pages<T>(path: string, deadline = Infinity) {
    const items: T[] = [];
    const pageSize = 100;

    for (let page = 1; page <= 100; page++) {
      const params = new URLSearchParams({
        "page[size]": String(pageSize),
        "page[number]": String(page)
      });

      const pageItems = await intra42Get<T[]>(`${path}?${params}`, false, deadline);

      items.push(...pageItems);

      if (pageItems.length < pageSize) {
        return items;
      }
    }

    throw new UpstreamError(502, "42 API pagination limit reached");
  }

  const pendingProjects = new Map<number, Promise<Project42[]>>();
  function get42StudentProjects(userId: number) {
    return coalesce(pendingProjects, userId, () =>
      get42Pages<Project42>(`/v2/users/${userId}/projects_users`));
  }

  const campusCacheKey = `${namespace}:campuses`;
  const campusLockKey = `${namespace}:campuses-loading`;
  let localCampuses: { items: Campus42[]; expiresAt: number } | undefined;
  const pendingCampuses = new Map<string, Promise<Campus42[]>>();

  async function loadCampuses() {
    const items = await get42Pages<Campus42>("/v2/campus", performance.now() + 40_000);
    return items.map(({ id, name, city, country }) => ({ id, name, city, country }));
  }

  async function getSharedCampuses(client: Redis) {
    const deadline = performance.now() + 4000;
    const owner = randomUUID();
    do {
      const cached = await redisCommand(() => client.get(campusCacheKey));
      if (cached) return JSON.parse(cached) as Campus42[];
      const locked = await redisCommand(() => client.set(campusLockKey, owner, { NX: true, PX: 60_000 }));
      if (locked) {
        try {
          const existing = await redisCommand(() => client.get(campusCacheKey));
          if (existing) return JSON.parse(existing) as Campus42[];
          const items = await loadCampuses();
          await redisCommand(() => client.eval(`
            if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
            return redis.call('SET', KEYS[2], ARGV[2], 'EX', 300)
          `, { keys: [campusLockKey, campusCacheKey], arguments: [owner, JSON.stringify(items)] }));
          return items;
        } finally {
          await redisCommand(() => client.eval(compareAndDelete, {
            keys: [campusLockKey], arguments: [owner]
          }));
        }
      }
      await sleep(100);
    } while (performance.now() < deadline);
    throw quotaError(1000);
  }

  function get42Campuses() {
    return coalesce(pendingCampuses, "campuses", async () => {
      if (redis) return getSharedCampuses(redis);
      if (localCampuses && localCampuses.expiresAt > Date.now()) return localCampuses.items;
      const items = await loadCampuses();
      localCampuses = { items, expiresAt: Date.now() + 5 * 60 * 1000 };
      return items;
    });
  }

  return { fetch42, get42Campuses, get42Student, get42StudentAvatar, get42StudentProjects };
}

export type Client42 = ReturnType<typeof create42Client>;
