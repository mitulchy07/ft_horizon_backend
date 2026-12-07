import type { Redis } from "./redis";

const lifetimeSeconds = 24 * 60 * 60;
const indexKey = (accountId: number) => `horizon:account:sessions:${accountId}`;
const sessionKey = (id: string) => `horizon:session:${id}`;

export async function trackAccountSession(redis: Redis | undefined, accountId: number, sessionId: string) {
  if (!redis) return;
  await redis.sAdd(indexKey(accountId), sessionId);
  await redis.expire(indexKey(accountId), lifetimeSeconds);
}

export async function revokeAccountSessions(redis: Redis | undefined, accountId: number) {
  if (!redis) return;
  const key = indexKey(accountId);
  const ids = await redis.sMembers(key);
  if (ids.length) await redis.del([...ids.map(sessionKey), key]);
  else await redis.del(key);
}

export async function untrackAccountSession(redis: Redis | undefined, accountId: number | undefined, sessionId: string) {
  if (redis && accountId !== undefined) await redis.sRem(indexKey(accountId), sessionId);
}
