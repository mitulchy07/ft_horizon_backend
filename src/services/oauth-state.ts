import { compareAndDelete, redisCommand, type Redis } from "./redis";

const lifetimeMs = 5 * 60 * 1000;

export function createOAuthState(redis: Redis | undefined, now: () => number) {
  const pending = new Map<string, { state: string; expires: number }>();
  const key = (sessionId: string) => `horizon:oauth:${sessionId}`;

  return {
    async issue(sessionId: string, state: string) {
      if (redis) {
        await redisCommand(() => redis.set(key(sessionId), state, { PX: lifetimeMs }));
        return true;
      }
      const time = now();
      for (const [id, entry] of pending) {
        if (entry.expires <= time) pending.delete(id);
      }
      if (pending.size >= 4096 && !pending.has(sessionId)) return false;
      pending.set(sessionId, { state, expires: time + lifetimeMs });
      return true;
    },

    async consume(sessionId: string, state: string) {
      if (redis) {
        return await redisCommand(() => redis.eval(compareAndDelete, {
          keys: [key(sessionId)], arguments: [state]
        })) === 1;
      }
      const entry = pending.get(sessionId);
      if (entry?.state !== state) return false;
      pending.delete(sessionId);
      return entry.expires > now();
    }
  };
}
