
const API_URL = "https://api.intra.42.fr";

const REQUEST_TIMEOUT_MS = 10_000;

export function fetch42(path: string, options?: RequestInit): Promise<Response> {
  return fetch(`${API_URL}${path}`, {
    ...options,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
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

async function intra42Get<T>(path: string): Promise<T> {
  const token = await getAccessToken();

  const response = await fetch42(path, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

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
    link?: string;
  };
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

export async function get42Student(login: string) {
  return intra42Get<Student42>(
    `/v2/users/${encodeURIComponent(login)}`
  );
}

type Campus42 = {
  id: number;
  name: string;
  city?: string | null;
  country?: string | null;
};

async function get42Pages<T>(path: string) {
  const items: T[] = [];
  const pageSize = 100;

  for (let page = 1; ; page++) {
    const params = new URLSearchParams({
      "page[size]": String(pageSize),
      "page[number]": String(page)
    });

    const pageItems = await intra42Get<T[]>(`${path}?${params}`);

    items.push(...pageItems);

    if (pageItems.length < pageSize) {
      break;
    }
  }

  return items;
}

export async function get42StudentProjects(userId: number) {
  return get42Pages<Project42>(`/v2/users/${userId}/projects_users`);
}

export async function get42Campuses() {
  return get42Pages<Campus42>("/v2/campus");
}
