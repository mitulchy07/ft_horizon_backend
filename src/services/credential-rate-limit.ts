import { createHash } from "node:crypto";
import { ApiError } from "../middleware/errors";
import { redisCommand, type Redis } from "./redis";

const windowSeconds = 15 * 60;
const maximumPairAttempts = 10;
const maximumAddressAttempts = 20;
const maximumIpAttempts = 60;
const increment = `
  local counts = {}
  for i, key in ipairs(KEYS) do
    local count = redis.call('INCR', key)
    if count == 1 then redis.call('EXPIRE', key, ARGV[1]) end
    counts[i] = count
  end
  return counts
`;

export function createCredentialRateLimit(redis?: Redis) {
  const local = new Map<string, { count: number; expires: number }>();

  return async (ip: string, identifier: string) => {
    const addressHash = createHash("sha256").update(identifier).digest("hex");
    const ipHash = createHash("sha256").update(ip).digest("hex");
    const pairHash = createHash("sha256").update(`${ip}\0${identifier}`).digest("hex");
    const keys = [
      `horizon:auth:limit:pair:${pairHash}`,
      `horizon:auth:limit:address:${addressHash}`,
      `horizon:auth:limit:ip:${ipHash}`
    ];
    let counts: number[];
    if (redis) {
      const result = await redisCommand(() => redis.eval(increment, {
        keys,
        arguments: [String(windowSeconds)]
      }));
      counts = Array.isArray(result) ? result.map(Number) : [];
    } else {
      const now = Date.now();
      for (const [key, entry] of local) if (entry.expires <= now) local.delete(key);
      counts = keys.map(key => {
        const entry = local.get(key) ?? { count: 0, expires: now + windowSeconds * 1000 };
        local.set(key, entry);
        return ++entry.count;
      });
    }
    if (counts.length !== 3 || counts[0] > maximumPairAttempts ||
        counts[1] > maximumAddressAttempts || counts[2] > maximumIpAttempts) {
      throw new ApiError(429, "Too many authentication attempts", windowSeconds);
    }
  };
}
