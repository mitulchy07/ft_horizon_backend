import { createHash } from "node:crypto";
import { ApiError } from "../middleware/errors";
import { redisCommand, type Redis } from "./redis";

const increment = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
  return count
`;

export function createAccountActionRateLimit(redis?: Redis) {
  const local = new Map<string, { count: number; expires: number }>();
  return async (kind: "verify" | "reset", ip: string, address: string) => {
    const now = Date.now();
    const addressHash = createHash("sha256").update(address).digest("hex");
    const ipHash = createHash("sha256").update(ip).digest("hex");
    const maximum = kind === "verify" ? 20 : 20;
    const windowSeconds = 60 * 60;
    const keys = [
      `horizon:account-action:${kind}:address:${addressHash}`,
      `horizon:account-action:${kind}:ip:${ipHash}`
    ];
    let counts: number[];
    if (redis) {
      counts = await Promise.all(keys.map(key => redisCommand(() =>
        redis.eval(increment, { keys: [key], arguments: [String(windowSeconds)] })
      ).then(Number)));
    } else {
      for (const [key, value] of local) if (value.expires <= now) local.delete(key);
      counts = keys.map(key => {
        const value = local.get(key) ?? { count: 0, expires: now + windowSeconds * 1000 };
        local.set(key, value);
        return ++value.count;
      });
    }
    if (counts.some(count => count > maximum)) {
      throw new ApiError(429, "Too many account recovery requests", windowSeconds);
    }
  };
}
