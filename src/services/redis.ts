import { createClient } from "redis";
import { ApiError } from "../middleware/errors";

export const redisUnavailable = () => new ApiError(503, "Shared storage temporarily unavailable");

export function createRedisClient(url: string) {
  const client = createClient({
    url,
    disableOfflineQueue: true,
    commandsQueueMaxLength: 128,
    commandOptions: { timeout: 1500, rejectInFlight: true },
    socket: {
      connectTimeout: 2500,
      reconnectStrategy: retries => Math.min(250 * (retries + 1), 2000)
    }
  });
  client.on("error", () => {});
  return client;
}

export type Redis = ReturnType<typeof createRedisClient>;

export async function redisCommand<T>(command: () => Promise<T>): Promise<T> {
  try {
    return await command();
  } catch {
    throw redisUnavailable();
  }
}

export const compareAndDelete = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
  return redis.call('DEL', KEYS[1])
`;
