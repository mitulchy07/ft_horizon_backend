import "dotenv/config";
import { createApp } from "./app";
import { createRedisClient, type Redis } from "./services/redis";
import { readEnvironment } from "./config/environment";

async function start() {
  const { redisUrl } = readEnvironment();
  let redis: Redis | undefined;
  if (redisUrl) {
    redis = createRedisClient(redisUrl);
    const client = redis;
    client.on("error", () => {});
    const startupTimeout = setTimeout(() => { if (client.isOpen) client.destroy(); }, 5000);
    try {
      await client.connect();
      await client.ping();
    } catch {
      if (client.isOpen) client.destroy();
      throw new Error("Unable to connect to Redis");
    } finally {
      clearTimeout(startupTimeout);
    }
  }

  let app;
  try {
    app = await createApp({ redis });
  } catch (error) {
    if (redis?.isOpen) redis.destroy();
    throw error;
  }
  const server = app.listen(Number(process.env.PORT || 3000));
  server.on("error", () => {
    if (redis?.isOpen) redis.destroy();
    console.error("Unable to start the API listener");
    process.exitCode = 1;
  });
  const shutdown = () => server.close(() => {
    if (redis?.isOpen) redis.destroy();
  });
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

void start().catch(error => {
  const safeMessages = [
    "SESSION_SECRET is missing", "REDIS_URL is required in production",
    "Unable to connect to Redis", "FRONTEND_URL must be an HTTPS origin without a trailing slash",
    "The frontend build is missing"
  ];
  console.error(error instanceof Error && safeMessages.includes(error.message)
    ? error.message
    : "Unable to start the API. Check its environment configuration.");
  process.exitCode = 1;
});
