const { createApp } = require("../../dist/app.js");
const { createRedisClient } = require("../../dist/services/redis.js");

async function start() {
  const redis = createRedisClient(process.env.REDIS_TEST_URL);
  redis.on("error", () => {});
  await redis.connect();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, options) => {
    const url = new URL(input);
    if (url.origin !== "https://api.intra.42.fr" && url.origin !== "https://cdn.intra.42.fr") {
      throw new Error("Unexpected upstream origin");
    }
    return originalFetch(new URL(url.pathname + url.search, process.env.MOCK_42_URL), options);
  };

  const app = await createApp({ redis });
  const server = app.listen(0, "127.0.0.1", () => {
    process.send({ url: `http://127.0.0.1:${server.address().port}` });
  });
  process.on("message", request => {
    if (request === "disconnect-redis") {
      redis.destroy();
      process.send("disconnected");
    }
  });
  process.on("disconnect", () => {
    server.close();
    if (redis.isOpen) redis.destroy();
  });
}

void start().catch(() => {
  process.exitCode = 1;
  process.disconnect();
});
