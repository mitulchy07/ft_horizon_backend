import "dotenv/config";
import { createApp } from "./app";
import { createRedisClient, type Redis } from "./services/redis";
import { readEnvironment } from "./config/environment";
import { createDatabase } from "./services/database";
import { createAccountStore, migrateAccounts, reapplyAccountDeletionTombstones } from "./services/accounts";

async function start() {
  const { redisUrl, databaseUrl, databaseUrlUnpooled } = readEnvironment();
  let redis: Redis | undefined;
  let database: ReturnType<typeof createDatabase> | undefined;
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

  let accounts: ReturnType<typeof createAccountStore> | undefined;
  if (databaseUrl) {
    let migrationDatabase: ReturnType<typeof createDatabase> | undefined =
      createDatabase(databaseUrlUnpooled || databaseUrl);
    try {
      await migrationDatabase.query("SELECT 1");
      await migrateAccounts(migrationDatabase);
      await reapplyAccountDeletionTombstones(migrationDatabase);
      await migrationDatabase.end();
      migrationDatabase = undefined;
      database = createDatabase(databaseUrl);
      await database.query("SELECT 1");
      accounts = createAccountStore(database);
    } catch {
      if (migrationDatabase) await migrationDatabase.end();
      if (database) await database.end();
      database = undefined;
      if (redis?.isOpen) redis.destroy();
      throw new Error("Unable to initialize account database");
    }
  }

  let app;
  try {
    app = await createApp({ redis, accounts });
  } catch (error) {
    if (redis?.isOpen) redis.destroy();
    if (database) await database.end();
    throw error;
  }
  const server = app.listen(Number(process.env.PORT || 3000));
  server.on("error", () => {
    if (redis?.isOpen) redis.destroy();
    if (database) void database.end();
    console.error("Unable to start the API listener");
    process.exitCode = 1;
  });
  const shutdown = () => server.close(() => {
    if (redis?.isOpen) redis.destroy();
    if (database) void database.end();
  });
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

void start().catch(error => {
  const safeMessages = [
    "SESSION_SECRET is missing", "REDIS_URL is required in production",
    "SESSION_SECRET must contain at least 32 bytes in production",
    "DATABASE_URL is required in production", "TRUST_PROXY=1 is required in production",
    "Unable to initialize account database",
    "Unable to connect to Redis", "FRONTEND_URL must be an HTTPS origin without a trailing slash"
  ];
  console.error(error instanceof Error && safeMessages.includes(error.message)
    ? error.message
    : "Unable to start the API. Check its environment configuration.");
  process.exitCode = 1;
});
