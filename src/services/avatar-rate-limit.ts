import { ApiError } from "../middleware/errors";
import { redisCommand, type Redis } from "./redis";

const windowSeconds = 60;
const maxRequests = 12;

const increment = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
  return count
`;

export function createAvatarRateLimit(redis?: Redis) {
  const local = new Map<number, { count: number; expires: number }>();

  return async (id: number) => {
    let count: number;
    if (redis) {
      count = Number(await redisCommand(() => redis.eval(increment, {
        keys: [`horizon:avatar:limit:${id}`],
        arguments: [String(windowSeconds)]
      })));
    } else {
      const now = Date.now();
      for (const [user, entry] of local) {
        if (entry.expires <= now) local.delete(user);
      }
      const entry = local.get(id) ?? { count: 0, expires: now + windowSeconds * 1000 };
      count = ++entry.count;
      local.set(id, entry);
    }
    if (count > maxRequests) throw new ApiError(429, "Too many avatar requests", windowSeconds);
  };
}
