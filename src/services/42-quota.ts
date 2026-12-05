import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { ApiError } from "../middleware/errors";
import { redisCommand, type Redis } from "./redis";

const shortWindow = 1050;
const hour = 3_600_000;
const hourlyBudget = 1190;
const maxWait = 4000;
const maxQueued = 32;

// One reservation log and clock are shared by all instances using this credential.
const reserveScript = `
  local clock = redis.call('TIME')
  local now = clock[1] * 1000 + math.floor(clock[2] / 1000)
  local cooldown = redis.call('PTTL', KEYS[2])
  if cooldown > 0 then return cooldown end
  redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - ARGV[2])
  local wait = 0
  local recent = redis.call('ZRANGEBYSCORE', KEYS[1], '(' .. (now - ARGV[1]), '+inf',
    'WITHSCORES', 'LIMIT', 0, 1)
  if #recent > 0 and redis.call('ZCOUNT', KEYS[1], '(' .. (now - ARGV[1]), '+inf') >= 2 then
    wait = recent[2] + ARGV[1] - now
  end
  if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then
    local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
    wait = math.max(wait, oldest[2] + ARGV[2] - now)
  end
  if wait > 0 then return wait end
  redis.call('ZADD', KEYS[1], now, ARGV[4])
  redis.call('PEXPIRE', KEYS[1], ARGV[2])
  return 0
`;

const cooldownScript = `
  if redis.call('PTTL', KEYS[1]) < tonumber(ARGV[1]) then
    redis.call('SET', KEYS[1], '1', 'PX', ARGV[1])
  end
  return 1
`;

export function retryDelay(value: string | null) {
  const seconds = value && /^\d+$/.test(value)
    ? Number(value)
    : Math.ceil((Date.parse(value ?? "") - Date.now()) / 1000);
  return Number.isFinite(seconds) ? Math.min(2_147_483, Math.max(1, seconds)) : 30;
}

export function quotaError(ms: number) {
  return new ApiError(503, "42 API temporarily unavailable", Math.max(1, Math.ceil(ms / 1000)));
}

export function create42Quota(redis: Redis | undefined, namespace: string) {
  const requestKey = `${namespace}:requests`;
  const cooldownKey = `${namespace}:cooldown`;
  let local: number[] = [];
  let cooldownUntil = 0;
  let last = Promise.resolve();
  let queued = 0;

  async function reserve() {
    if (redis) {
      const result = await redisCommand(() => redis.eval(reserveScript, {
        keys: [requestKey, cooldownKey],
        arguments: [String(shortWindow), String(hour), String(hourlyBudget), randomUUID()]
      }));
      return Number(result);
    }

    const now = Date.now();
    local = local.filter(time => time > now - hour);
    const recent = local.filter(time => time > now - shortWindow);
    const wait = Math.max(0, cooldownUntil - now,
      recent.length >= 2 ? recent[0] + shortWindow - now : 0,
      local.length >= hourlyBudget ? local[0] + hour - now : 0);
    if (!wait) local.push(now);
    return wait;
  }

  return {
    async wait(deadline: number) {
      if (queued >= maxQueued) throw quotaError(1000);
      const expires = Math.min(deadline, performance.now() + maxWait);
      queued++;
      const turn = last.then(async () => {
        while (performance.now() < expires) {
          const wait = await reserve();
          if (!wait) return;
          if (performance.now() + wait >= expires) throw quotaError(wait);
          await sleep(wait);
        }
        throw quotaError(1000);
      });
      last = turn.catch(() => {});
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([turn, new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(quotaError(1000)), Math.max(0, expires - performance.now()));
        })]);
      } finally {
        clearTimeout(timer);
        // Keep timed-out entries in the count until the queue has removed them.
        void turn.then(() => queued--, () => queued--);
      }
    },

    async cooldown(seconds: number) {
      if (redis) {
        await redisCommand(() => redis.eval(cooldownScript, {
          keys: [cooldownKey], arguments: [String(seconds * 1000)]
        }));
      } else {
        cooldownUntil = Math.max(cooldownUntil, Date.now() + seconds * 1000);
      }
    }
  };
}
