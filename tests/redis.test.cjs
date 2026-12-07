const assert = require("node:assert/strict");
const { execFile, fork } = require("node:child_process");
const { createHash } = require("node:crypto");
const { once } = require("node:events");
const { createServer } = require("node:http");
const { join } = require("node:path");
const { test } = require("node:test");
const { promisify } = require("node:util");
const { createRedisClient } = require("../dist/services/redis.js");
const { create42Quota } = require("../dist/services/42-quota.js");

const redisUrl = process.env.REDIS_TEST_URL;
const startProcess = promisify(execFile);

test("production refuses startup without working Redis", async () => {
  const env = {
    ...process.env,
    NODE_ENV: "production",
    SESSION_SECRET: "test-only-production-signing-key-with-32-bytes",
    DATABASE_URL: "postgresql://test:test@127.0.0.1:1/test",
    FRONTEND_URL: "https://frontend.test",
    TRUST_PROXY: "1"
  };
  await assert.rejects(startProcess(process.execPath, ["dist/server.js"], {
    env: { ...env, REDIS_URL: "" }, timeout: 8000
  }), { stderr: /REDIS_URL is required in production/ });
  await assert.rejects(startProcess(process.execPath, ["dist/server.js"], {
    env: { ...env, REDIS_URL: "redis://127.0.0.1:1" }, timeout: 8000
  }), error => {
    assert.match(error.stderr, /Unable to connect to Redis/);
    assert.doesNotMatch(error.stderr, /redis:\/\//);
    return error.code === 1;
  });
});

test("two API instances share Redis", { skip: !redisUrl && "Set REDIS_TEST_URL to a disposable local Redis instance" }, async t => {
  const credential = "test-client-" + process.pid;
  Object.assign(process.env, {
    NODE_ENV: "production",
    TRUST_PROXY: "1",
    REDIS_URL: redisUrl,
    SESSION_SECRET: "test-only-production-signing-key-with-32-bytes",
    DATABASE_URL: "postgresql://test:test@127.0.0.1:1/test",
    FRONTEND_URL: "https://frontend.test",
    INTRA42_CLIENT_ID: credential,
    INTRA42_CLIENT_SECRET: "test-only-client-key",
    INTRA42_REDIRECT_URI: "https://api.test/api/v1/auth/42/callback"
  });
  const a = createRedisClient(redisUrl);
  const b = createRedisClient(redisUrl);
  for (const client of [a, b]) client.on("error", () => {});
  t.after(() => {
    for (const client of [a, b]) if (client.isOpen) client.destroy();
  });
  await Promise.all([a.connect(), b.connect()]);

  const redisKeys = `horizon:{42-${createHash("sha256").update(credential).digest("hex")}}`;
  const localFetch = globalThis.fetch;
  let campusFetches = 0;
  let campusProblems = 1;
  let exchanges = 0;
  let avatarFetches = 0;
  const observed = [];
  async function mock42(request) {
    const url = new URL(request.url, "http://localhost");
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const form = new URLSearchParams(Buffer.concat(chunks).toString());
    observed.push(performance.now());
    if (url.pathname === "/oauth/token") {
      if (form.get("grant_type") === "authorization_code") {
        exchanges++;
        if (form.get("code") === "reject") return new Response(null, { status: 503 });
      }
      return Response.json({ access_token: "mock-token", expires_in: 3600 });
    }
    if (url.pathname === "/v2/me") {
      return Response.json({ id: 1, login: "student", displayname: "Test Student" });
    }
    if (url.pathname === "/v2/campus") {
      campusFetches++;
      if (campusProblems-- > 0) return new Response(null, { status: 503 });
      return Response.json([{ id: 1, name: "Test Campus", secret: "excluded" }]);
    }
    if (url.pathname === "/v2/users/student") {
      return Response.json({
        id: 1, login: "student", displayname: "Test Student",
        image: { versions: { micro: "https://cdn.intra.42.fr/fixture-micro.jpg" } }
      });
    }
    if (url.pathname === "/fixture-micro.jpg") {
      assert.equal(request.headers.authorization, "Bearer mock-token");
      avatarFetches++;
      return new Response(new Uint8Array([255, 216, 255, 224, 255, 217]), {
        headers: { "Content-Type": "image/jpeg" }
      });
    }
    if (url.pathname === "/v2/users/busy") {
      return new Response(null, { status: 429, headers: { "Retry-After": "45" } });
    }
    assert.fail(`Unexpected upstream path: ${url.pathname}`);
  }

  const mock = createServer((request, response) => {
    void mock42(request).then(async upstream => {
      response.writeHead(upstream.status, Object.fromEntries(upstream.headers));
      response.end(Buffer.from(await upstream.arrayBuffer()));
    }).catch(() => response.writeHead(500).end());
  });
  mock.listen(0, "127.0.0.1");
  await once(mock, "listening");
  t.after(() => new Promise(resolve => mock.close(resolve)));

  async function start(avatarDelivery = true) {
    const child = fork(join(__dirname, "fixtures/redis-api.cjs"), {
      env: { ...process.env, ENABLE_42_AVATARS: avatarDelivery ? "1" : "", MOCK_42_URL: `http://127.0.0.1:${mock.address().port}` }
    });
    t.after(() => {
      if (child.connected) child.disconnect();
    });
    const details = await Promise.race([
      once(child, "message").then(([message]) => message),
      once(child, "exit").then(() => { throw new Error("Redis test backend exited before startup"); })
    ]);
    return { child, url: details.url };
  }
  const [instanceA, instanceB] = await Promise.all([start(), start()]);
  const first = instanceA.url;
  const second = instanceB.url;
  const call = (base, route, { cookie = "", method = "GET" } = {}) => localFetch(base + route, {
    method, redirect: "manual", headers: {
      "x-forwarded-proto": "https", origin: "https://frontend.test", cookie
    }
  });
  const cookie = (response) => response.headers.get("set-cookie").split(";")[0];

  async function initiate(base) {
    const response = await call(base, "/api/v1/auth/42");
    assert.equal(response.status, 302);
    assert.match(response.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=Lax/);
    const state = new URL(response.headers.get("location")).searchParams.get("state");
    return { state, cookie: cookie(response) };
  }
  const callback = ({ state }, code = "ok") => "/api/v1/auth/42/callback?state=" + state + "&code=" + code;

  await t.test("shared campus cache and deduplication, bounded GET retry, proactive 2/s", async () => {
    const results = await Promise.all([
      call(first, "/api/v1/campuses"), call(second, "/api/campuses")
    ]);
    for (const result of results) {
      assert.equal(result.status, 200);
      assert.equal((await result.json()).campuses[0].name, "Test Campus");
    }
    assert.equal(campusFetches, 2);
    assert.equal(observed.length, 3);
    assert.ok(observed[2] - observed[0] >= 1000);
    const stored = await a.get(redisKeys + ":campuses");
    assert.doesNotMatch(stored, /secret|mock-token/);
    assert.equal((await call(second, "/api/v1/campuses")).status, 200);
    assert.equal(campusFetches, 2);
  });

  await t.test("Redis OAuth TTL, cross-instance replay, session visibility and logout", async () => {
    const expired = await initiate(first);
    const entries = await a.keys("horizon:oauth:*");
    const matching = [];
    for (const key of entries) if (await a.get(key) === expired.state) matching.push(key);
    assert.equal(matching.length, 1);
    const ttl = await a.pTTL(matching[0]);
    assert.ok(ttl > 295_000 && ttl <= 300_000);
    await a.pExpire(matching[0], 1);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal((await call(second, callback(expired), expired)).status, 400);

    const flow = await initiate(first);
    const other = await initiate(second);
    assert.equal((await call(second, callback(flow), other)).status, 400);
    const outcomes = await Promise.all([call(first, callback(flow), flow), call(second, callback(flow), flow)]);
    assert.deepEqual(outcomes.map(result => result.status).sort(), [302, 400]);
    assert.equal(exchanges, 1);
    const authenticated = { cookie: cookie(outcomes.find(result => result.status === 302)) };
    assert.notEqual(authenticated.cookie, flow.cookie);
    const me = await call(second, "/api/v1/auth/me", authenticated);
    assert.deepEqual(await me.json(), { id: 1, login: "student", name: "Test Student" });
    assert.equal((await call(first, "/api/auth/me", authenticated)).status, 200);
    assert.equal((await call(second, "/api/v1/auth/logout", { ...authenticated, method: "POST" })).status, 200);
    assert.equal((await call(first, "/api/v1/auth/me", authenticated)).status, 401);

    const failed = await initiate(second);
    assert.equal((await call(first, callback(failed, "reject"), failed)).status, 502);
    assert.equal(exchanges, 2);
    assert.equal((await call(second, callback(failed, "reject"), failed)).status, 400);
  });

  await t.test("avatar rate limit and expiry are shared across API instances", async () => {
    const flow = await initiate(first);
    const loggedIn = await call(second, callback(flow), flow);
    assert.equal(loggedIn.status, 302);
    const session = { cookie: cookie(loggedIn) };
    const avatar = "/api/v1/students/student/avatar?size=micro";
    const key = "horizon:avatar:limit:1";
    await a.del(key);
    const disabled = await start(false);
    assert.equal((await call(disabled.url, avatar, session)).status, 404);
    assert.equal(avatarFetches, 0);
    disabled.child.disconnect();

    for (let i = 0; i < 12; i++) {
      const result = await call(i % 2 ? first : second, avatar, session);
      assert.equal(result.status, 200);
      assert.equal(result.headers.get("cache-control"), "no-store");
      assert.deepEqual([...new Uint8Array(await result.arrayBuffer())], [255, 216, 255, 224, 255, 217]);
    }
    const blocked = await Promise.all([call(first, avatar, session), call(second, avatar, session)]);
    for (const result of blocked) {
      assert.equal(result.status, 429);
      assert.equal(result.headers.get("retry-after"), "60");
    }
    assert.equal(avatarFetches, 12);
    assert.equal(await a.get(key), "14");
    const ttl = await a.pTTL(key);
    assert.ok(ttl > 0 && ttl <= 60_000);

    await a.pExpire(key, 1);
    await new Promise(resolve => setTimeout(resolve, 20));
    const reset = await call(second, avatar, session);
    assert.equal(reset.status, 200);
    await reset.arrayBuffer();
    assert.equal(await a.get(key), "1");
    assert.equal(avatarFetches, 13);
    assert.equal((await call(first, "/api/v1/auth/logout", { ...session, method: "POST" })).status, 200);
    assert.equal((await call(second, avatar, session)).status, 401);
  });

  await t.test("hourly ceiling, shared Retry-After, and fail-closed Redis errors", async () => {
    const keys = [redisKeys + ":requests", redisKeys + ":cooldown"];
    await a.del(keys);
    const now = Date.now() - 1500;
    await a.zAdd(keys[0], Array.from({ length: 1190 }, (_, i) => ({ score: now, value: String(i) })));
    const limited = await call(second, "/api/v1/students/busy");
    assert.equal(limited.status, 503);
    assert.ok(Number(limited.headers.get("retry-after")) > 3500);
    await a.del(keys);

    const busy = await call(first, "/api/v1/students/busy");
    assert.equal(busy.status, 503);
    assert.equal(busy.headers.get("retry-after"), "45");
    const count = observed.length;
    const shared = await call(second, "/api/v1/students/busy");
    assert.equal(shared.status, 503);
    assert.equal(shared.headers.get("retry-after"), "45");
    assert.equal(observed.length, count);

    await a.sendCommand(["CLIENT", "PAUSE", "2000", "ALL"]);
    const stalled = await call(first, "/api/v1/students/busy");
    assert.equal(stalled.status, 503);
    assert.deepEqual(await stalled.json(), { error: "Shared storage temporarily unavailable" });
    assert.equal(observed.length, count);
    await a.ping();

    const disconnected = once(instanceA.child, "message");
    instanceA.child.send("disconnect-redis");
    const [acknowledgment] = await disconnected;
    assert.equal(acknowledgment, "disconnected");
    const auth = await call(first, "/api/v1/auth/me");
    assert.equal(auth.status, 503);
    assert.equal(auth.headers.get("cache-control"), "no-store");
    assert.equal((await call(first, "/api/v1/students/busy")).status, 503);
    assert.equal((await call(first, "/api/v1/health")).status, 200);
    assert.equal(observed.length, count);
  });

  await t.test("queue rejects overflow and caps waiting", async () => {
    const quota = create42Quota(b, redisKeys + ":queue-test");
    await Promise.all([quota.wait(Infinity), quota.wait(Infinity)]);
    const deadline = performance.now() + 800;
    const requests = Array.from({ length: 33 }, () => quota.wait(deadline));
    await assert.rejects(requests[32], { status: 503 });
    const results = await Promise.allSettled(requests);
    assert.ok(results.every(result => result.status === "rejected" && result.reason.status === 503));
    assert.ok(performance.now() <= deadline + 750);
  });
});
