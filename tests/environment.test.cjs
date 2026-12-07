const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const test = require("node:test");

const backendDirectory = path.resolve(__dirname, "..");

function readProductionEnvironment(frontendUrl) {
  return spawnSync(process.execPath, [
    "-e",
    'require("./dist/config/environment").readEnvironment()'
  ], {
    cwd: backendDirectory,
    encoding: "utf8",
    env: {
      ...process.env,
      NODE_ENV: "production",
      SESSION_SECRET: "test-only-production-session-secret-32-bytes",
      REDIS_URL: "redis://127.0.0.1:6379",
      DATABASE_URL: "postgresql://test:test@127.0.0.1/test",
      DATABASE_URL_UNPOOLED: "postgresql://test:test@127.0.0.1/test",
      TRUST_PROXY: "1",
      PASSWORD_AUTH_ENABLED: "0",
      FRONTEND_URL: frontendUrl
    }
  });
}

test("production rejects the local HTTP frontend origin", () => {
  const result = readProductionEnvironment("http://localhost:5173");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /FRONTEND_URL must be an HTTPS origin/);
});

test("production accepts the configured HTTPS frontend origin", () => {
  const result = readProductionEnvironment("https://ft-horizon-backend.onrender.com");
  assert.equal(result.status, 0, result.stderr);
});
