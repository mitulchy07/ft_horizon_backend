const assert = require("node:assert/strict");
const { randomBytes, scryptSync } = require("node:crypto");
const { once } = require("node:events");
const { test } = require("node:test");
const { createApp } = require("../dist/app.js");
const { createAccountStore, migrateAccounts } = require("../dist/services/accounts.js");
const { createDatabase } = require("../dist/services/database.js");
const { createCredentialRateLimit } = require("../dist/services/credential-rate-limit.js");
const { createRedisClient } = require("../dist/services/redis.js");
const { createMockEmailTransport } = require("../dist/services/email.js");

const databaseUrl = process.env.DATABASE_TEST_URL;
const redisUrl = process.env.REDIS_TEST_URL;

test("PostgreSQL account auth, migration, persistence, and Redis sessions", {
  skip: !databaseUrl || !redisUrl ? "Set DATABASE_TEST_URL and REDIS_TEST_URL to disposable services" : false,
  timeout: 60_000
}, async t => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    PASSWORD_AUTH_ENABLED: "1",
    EMAIL_PROVIDER: "mock",
    TRUST_PROXY: "1",
    SESSION_SECRET: "disposable-account-test-session-secret",
    FRONTEND_URL: "https://frontend.test",
    REDIS_URL: redisUrl,
    DATABASE_URL: databaseUrl,
    INTRA42_CLIENT_ID: "test-client",
    INTRA42_CLIENT_SECRET: "disposable-test-secret",
    INTRA42_REDIRECT_URI: "https://api.test/api/v1/auth/42/callback"
  });
  const pool = createDatabase(databaseUrl);
  const accountRedisUrl = new URL(redisUrl);
  accountRedisUrl.pathname = "/1";
  const redis = createRedisClient(accountRedisUrl.href);
  let server;
  const servers = [];
  redis.on("error", () => {});
  await Promise.all([redis.connect(), pool.query("SELECT 1")]);
  t.after(async () => {
    for (const activeServer of servers) {
      if (activeServer.listening) {
        activeServer.closeAllConnections();
        activeServer.close();
        activeServer.unref();
      }
    }
    if (redis.isOpen) redis.destroy();
    await pool.end();
  });

  await migrateAccounts(pool);
  await migrateAccounts(pool);
  assert.deepEqual((await pool.query("SELECT version FROM schema_migrations ORDER BY version")).rows,
    [{ version: 1 }, { version: 2 }]);
  await pool.query("TRUNCATE accounts RESTART IDENTITY CASCADE");
  const staleLimitKeys = await redis.keys("horizon:auth:limit:*");
  const staleActionKeys = await redis.keys("horizon:account-action:*");
  const staleKeys = [...staleLimitKeys, ...staleActionKeys];
  if (staleKeys.length) await redis.del(staleKeys);
  const store = createAccountStore(pool);
  const emailTransport = createMockEmailTransport();
  const limitsA = createCredentialRateLimit(redis);
  const limitsB = createCredentialRateLimit(redis);
  const limitEmail = `limit-${process.pid}@example.test`;
  await Promise.all(Array.from({ length: 20 }, (_, i) =>
    (i % 2 ? limitsA : limitsB)(`198.51.100.${i + 1}`, limitEmail)
  ));
  await assert.rejects(limitsB("198.51.100.21", limitEmail), { status: 429 });

  async function start() {
    const app = await createApp({ accounts: store, redis, emailTransport });
    server = app.listen(0, "127.0.0.1");
    servers.push(server);
    await once(server, "listening");
    return `http://127.0.0.1:${server.address().port}`;
  }
  const fetcher = globalThis.fetch;
  const headers = (cookie = "", origin = "https://frontend.test", ip) => ({
    origin,
    connection: "close",
    "x-forwarded-proto": "https",
    ...(ip ? { "x-forwarded-for": ip } : {}),
    ...(cookie ? { cookie } : {})
  });
  const post = (base, route, body, cookie = "", origin = "https://frontend.test", ip) =>
    fetcher(base + route, {
      method: "POST", headers: { ...headers(cookie, origin, ip), "content-type": "application/json" },
      body: JSON.stringify(body)
    });
  const registration = {
    username: "verified_handle",
    email: "verified@example.test",
    password: "a sufficiently long password"
  };
  const registrationBody = { ...registration, username: "Verified_Handle" };

  let base = await start();
  const created = await post(base, "/api/v1/auth/register", registrationBody);
  assert.equal(created.status, 202);
  assert.deepEqual(await created.json(), { message: "Registration request received" });
  assert.equal(created.headers.get("set-cookie"), null);
  const duplicate = await post(base, "/api/v1/auth/register", registration);
  assert.equal(duplicate.status, 202);
  assert.deepEqual(await duplicate.json(), { message: "Registration request received" });

  const registered = await store.findByEmail(registration.email);
  assert.ok(registered);
  assert.match(registered.passwordHash.toString(), /^\$argon2id\$/);
  assert.notEqual(registered.passwordHash.toString(), registration.password);
  assert.equal(JSON.stringify(registered).includes(registration.password), false);
  assert.equal(registered.emailVerifiedAt, null);
  const initialVerification = emailTransport.messages.find(mail => mail.subject.includes("Verify"));
  assert.ok(initialVerification);
  assert.match(initialVerification.text, /^Open 42 Horizon/);
  const initialLink = initialVerification.text.split("\n").at(-1);
  assert.match(initialLink, /^https:\/\/frontend\.test\/#verify-email\?token=/);
  const tokenFromLink = link => new URL(link).hash.split("?token=")[1];
  const initialToken = tokenFromLink(initialLink);
  assert.equal((await post(base, "/api/v1/auth/login", registration)).status, 401);
  const resendVerification = await post(base, "/api/v1/auth/verification/resend", { email: registration.email });
  assert.equal(resendVerification.status, 202);
  const verificationLinks = emailTransport.messages.filter(mail => mail.subject.includes("Verify"));
  const freshVerificationToken = tokenFromLink(verificationLinks.at(-1).text.split("\n").at(-1));
  assert.notEqual(freshVerificationToken, initialToken);
  assert.equal((await post(base, "/api/v1/auth/verification/confirm", { token: initialToken })).status, 400);
  // GET-based mail scanners do not consume the token.
  await fetcher(base + "/api/v1/auth/verification/confirm?token=" + freshVerificationToken);
  const verified = await post(base, "/api/v1/auth/verification/confirm", { token: freshVerificationToken });
  assert.equal(verified.status, 200);
  assert.equal((await post(base, "/api/v1/auth/verification/confirm", { token: freshVerificationToken })).status, 400);
  assert.ok((await store.findByEmail(registration.email)).emailVerifiedAt);

  await assert.rejects(pool.query(
    `INSERT INTO accounts (username, email, display_name) VALUES ($1, $2, $3)`,
    ["another_handle", registration.email, "Other"]
  ), { code: "23505" });
  await assert.rejects(pool.query(
    `INSERT INTO accounts (username, email, display_name) VALUES ($1, $2, $3)`,
    [registration.username, "another@example.test", "Other"]
  ), { code: "23505" });

  const concurrent = await Promise.all([
    post(base, "/api/v1/auth/register", {
      username: "race_handle", email: "race@example.test", password: "another sufficiently long password"
    }),
    post(base, "/api/v1/auth/register", {
      username: "RACE_HANDLE", email: "race@example.test", password: "another sufficiently long password"
    })
  ]);
  assert.deepEqual(concurrent.map(response => response.status), [202, 202]);
  assert.equal((await pool.query("SELECT count(*)::int AS count FROM accounts WHERE lower(email) = $1", ["race@example.test"])).rows[0].count, 1);
  await store.createPasswordAccount({
    username: "shared_login", email: "handle-owner@example.test",
    passwordSalt: Buffer.alloc(16), passwordHash: Buffer.from("test-only")
  });
  const sameLogin42Accounts = await Promise.all([600001, 600001].map(id =>
    store.create42Account({ id, login: "shared_login", name: "42 Account" })
  ));
  assert.equal(sameLogin42Accounts[0].username, sameLogin42Accounts[1].username);
  assert.equal(sameLogin42Accounts[0].intraId, sameLogin42Accounts[1].intraId);

  const unknownLogin = await post(base, "/api/v1/auth/login", {
    email: "unknown@example.test", password: registration.password
  });
  const wrongPassword = await post(base, "/api/v1/auth/login", {
    email: registration.email, password: "incorrect but sufficiently long"
  });
  assert.equal(unknownLogin.status, 401);
  assert.equal(wrongPassword.status, 401);
  assert.deepEqual(await unknownLogin.json(), await wrongPassword.json());

  assert.equal((await fetcher(base + "/api/v1/auth/profile", { headers: headers() })).status, 401);
  const unauthenticatedWrite = await fetcher(base + "/api/v1/auth/profile", {
    method: "PATCH", headers: { ...headers(), "content-type": "application/json" },
    body: JSON.stringify({ address: "attacker", phone: "123" })
  });
  assert.equal(unauthenticatedWrite.status, 401);
  const rejectedOrigin = await post(base, "/api/v1/auth/login", {
    email: registration.email, password: registration.password
  }, "", "https://attacker.test");
  assert.equal(rejectedOrigin.status, 403);

  const preLogin = await fetcher(base + "/api/v1/auth/42", { headers: headers() });
  const preLoginCookie = preLogin.headers.get("set-cookie").split(";")[0];
  const preLoginValue = decodeURIComponent(preLoginCookie.slice("connect.sid=".length));
  const preLoginId = preLoginValue.slice(2, preLoginValue.lastIndexOf("."));
  const login = await post(base, "/api/v1/auth/login", {
    email: registration.email, password: registration.password
  }, preLoginCookie);
  assert.equal(login.status, 200);
  assert.match(login.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=Lax/);
  let cookie = login.headers.get("set-cookie").split(";")[0];
  assert.notEqual(cookie, preLoginCookie);
  await redis.del(`horizon:oauth:${preLoginId}`);
  const sessionBody = await login.json();
  assert.equal(sessionBody.identityProvider, "local");
  assert.equal("passwordHash" in sessionBody, false);
  assert.equal("passwordSalt" in sessionBody, false);

  const realFetch = globalThis.fetch;
  const mockedPaths = [];
  globalThis.fetch = async input => {
    const url = new URL(input);
    mockedPaths.push(url.pathname);
    if (url.pathname === "/oauth/token") return Response.json({ access_token: "disposable-oauth-token" });
    if (url.pathname === "/v2/me") return Response.json({
      id: 424242, login: "verifiedstudent", displayname: "Verified Student",
      "staff?": false, cursus_users: [{ cursus_id: 21 }]
    });
    throw new Error("Unexpected OAuth test request");
  };
  try {
    const oauthStart = await fetcher(base + "/api/v1/auth/42", { redirect: "manual", headers: headers() });
    assert.equal(oauthStart.status, 302, await oauthStart.text());
    const oauthCookie = oauthStart.headers.get("set-cookie").split(";")[0];
    const oauthState = new URL(oauthStart.headers.get("location")).searchParams.get("state");
    const oauthCallback = await fetcher(
      `${base}/api/v1/auth/42/callback?code=disposable&state=${oauthState}`,
      { redirect: "manual", headers: headers(oauthCookie) }
    );
    assert.equal(oauthCallback.status, 302, `${oauthCallback.status}: ${await oauthCallback.text()} (${mockedPaths.join(", ")})`);
    const oauthSessionCookie = oauthCallback.headers.get("set-cookie").split(";")[0];
    const verifiedSession = await (await fetcher(base + "/api/v1/auth/me", {
      headers: headers(oauthSessionCookie)
    })).json();
    assert.equal(verifiedSession.identityProvider, "42");
    assert.equal(verifiedSession.intraLogin, "verifiedstudent");
    assert.equal(verifiedSession.username, "verifiedstudent");
    assert.equal(verifiedSession.verified42Role, "student");
    assert.equal("passwordHash" in verifiedSession, false);
    const persisted42 = await store.findByIntraId(424242);
    assert.equal(persisted42.intraLogin, "verifiedstudent");
    assert.equal(persisted42.passwordHash, null);
  } finally {
    globalThis.fetch = realFetch;
  }

  const deniedProfileWrite = await fetcher(base + "/api/v1/auth/profile", {
    method: "PATCH", headers: { ...headers(cookie, "https://attacker.test"), "content-type": "application/json" },
    body: JSON.stringify({ address: "attacker", phone: "123" })
  });
  assert.equal(deniedProfileWrite.status, 403);
  const maliciousLookingAddress = "O'Hara'); SELECT pg_sleep(0); --";
  const update = await fetcher(base + "/api/v1/auth/profile", {
    method: "PATCH", headers: { ...headers(cookie), "content-type": "application/json" },
    body: JSON.stringify({ address: maliciousLookingAddress, phone: "+33 1 23 45 67 89" })
  });
  assert.equal(update.status, 200);
  const profile = await (await fetcher(base + "/api/v1/auth/profile", { headers: headers(cookie) })).json();
  assert.equal(profile.address, maliciousLookingAddress);
  assert.equal("passwordHash" in profile, false);
  const stored = await pool.query("SELECT address, phone, password_hash FROM accounts WHERE id = $1", [sessionBody.accountId]);
  assert.equal(stored.rows[0].address, maliciousLookingAddress);
  assert.match(stored.rows[0].password_hash.toString(), /^\$argon2id\$/);

  const forgot = await post(base, "/api/v1/auth/password/forgot", { email: registration.email });
  assert.equal(forgot.status, 202);
  const firstReset = emailTransport.messages.filter(mail => mail.subject.includes("Reset" )).at(-1);
  const firstResetToken = tokenFromLink(firstReset.text.split("\n").at(-1));
  await post(base, "/api/v1/auth/password/forgot", { email: registration.email });
  const resetMessages = emailTransport.messages.filter(mail => mail.subject.includes("Reset"));
  const currentResetToken = tokenFromLink(resetMessages.at(-1).text.split("\n").at(-1));
  assert.notEqual(firstResetToken, currentResetToken);
  assert.equal((await post(base, "/api/v1/auth/password/reset", {
    token: firstResetToken, password: "replacement password for account"
  })).status, 400);
  assert.equal((await post(base, "/api/v1/auth/password/reset", {
    token: currentResetToken, password: "replacement password for account"
  })).status, 200);
  assert.equal((await fetcher(base + "/api/v1/auth/profile", { headers: headers(cookie) })).status, 401);
  assert.equal((await post(base, "/api/v1/auth/password/reset", {
    token: currentResetToken, password: "another replacement password"
  })).status, 400);
  registration.password = "replacement password for account";
  const relogin = await post(base, "/api/v1/auth/login", registration);
  assert.equal(relogin.status, 200);
  cookie = relogin.headers.get("set-cookie").split(";")[0];

  const legacySalt = randomBytes(16);
  await store.createPasswordAccount({
    username: "legacy_handle", email: "legacy@example.test", passwordSalt: legacySalt,
    passwordHash: scryptSync("legacy password", legacySalt, 64, {
      N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024
    })
  });
  await pool.query("UPDATE accounts SET email_verified_at = now() WHERE lower(email) = $1", ["legacy@example.test"]);
  const legacyLogin = await post(base, "/api/v1/auth/login", {
    email: "legacy@example.test", password: "legacy password"
  });
  assert.equal(legacyLogin.status, 200);
  const upgraded = await store.findByEmail("legacy@example.test");
  assert.match(upgraded.passwordHash.toString(), /^\$argon2id\$/);

  const sessionValue = decodeURIComponent(cookie.slice("connect.sid=".length));
  const sessionId = sessionValue.slice(2, sessionValue.lastIndexOf("."));
  const sessionKey = `horizon:session:${sessionId}`;
  const sessionTtl = await redis.pTTL(sessionKey);
  assert.ok(sessionTtl > 23 * 60 * 60 * 1000 && sessionTtl <= 24 * 60 * 60 * 1000);
  server.closeAllConnections();
  server.close();
  server.unref();
  server = undefined;
  base = await start();
  assert.equal((await fetcher(base + "/api/v1/auth/profile", { headers: headers(cookie) })).status, 200);
  await redis.pExpire(sessionKey, 1);
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal((await fetcher(base + "/api/v1/auth/profile", { headers: headers(cookie) })).status, 401);

  const cleanLogin = await post(base, "/api/v1/auth/login", {
    email: registration.email, password: registration.password
  });
  const cleanCookie = cleanLogin.headers.get("set-cookie").split(";")[0];
  assert.equal((await post(base, "/api/v1/auth/logout", {}, cleanCookie, "")).status, 403);
  const logout = await post(base, "/api/v1/auth/logout", {}, cleanCookie, "https://frontend.test");
  assert.equal(logout.status, 200);
  assert.equal((await fetcher(base + "/api/v1/auth/profile", { headers: headers(cleanCookie) })).status, 401);

  const restartedPool = createDatabase(databaseUrl);
  const restartedStore = createAccountStore(restartedPool);
  const persisted = await restartedStore.findByEmail(registration.email);
  assert.ok(persisted);
  assert.equal(persisted.username, registration.username);
  const deletionLogin = await post(base, "/api/v1/auth/login", registration);
  const deletionCookie = deletionLogin.headers.get("set-cookie").split(";")[0];
  const deletionSessionValue = decodeURIComponent(deletionCookie.slice("connect.sid=".length));
  const deletionSessionId = deletionSessionValue.slice(2, deletionSessionValue.lastIndexOf("."));
  const deletionSessionKey = `horizon:session:${deletionSessionId}`;
  const oldSession = JSON.parse(await redis.get(deletionSessionKey));
  oldSession.user.authenticatedAt = Date.now() - 6 * 60_000;
  await redis.set(deletionSessionKey, JSON.stringify(oldSession));
  assert.equal((await fetcher(base + "/api/v1/auth/account", {
    method: "DELETE", headers: headers(deletionCookie)
  })).status, 401);
  const recentDeletionLogin = await post(base, "/api/v1/auth/login", registration);
  const recentDeletionCookie = recentDeletionLogin.headers.get("set-cookie").split(";")[0];
  assert.equal((await fetcher(base + "/api/v1/auth/account", {
    method: "DELETE", headers: headers(recentDeletionCookie)
  })).status, 204);
  assert.equal(await restartedStore.findByEmail(registration.email), undefined);
  assert.equal((await fetcher(base + "/api/v1/auth/me", { headers: headers(recentDeletionCookie) })).status, 401);

  const expiredAccount = await restartedStore.createPasswordAccount({
    username: "expired_handle", email: "expired@example.test",
    passwordSalt: randomBytes(16), passwordHash: Buffer.from("test-only")
  });
  await pool.query("UPDATE accounts SET email_verified_at = now() WHERE id = $1", [expiredAccount.id]);
  const expiredToken = randomBytes(32).toString("hex");
  await restartedStore.replaceActionToken(
    expiredAccount.id, "reset_password", require("node:crypto").createHash("sha256").update(expiredToken).digest(),
    new Date(Date.now() - 1000)
  );
  assert.equal((await post(base, "/api/v1/auth/password/reset", {
    token: expiredToken, password: "expired reset password"
  })).status, 400);

  const unknownRecovery = await post(base, "/api/v1/auth/password/forgot", { email: "absent@example.test" });
  const existingRecovery = await post(base, "/api/v1/auth/password/forgot", { email: "expired@example.test" });
  assert.equal(unknownRecovery.status, 202);
  assert.equal(existingRecovery.status, 202);
  assert.deepEqual(await unknownRecovery.json(), await existingRecovery.json());

  const limitedRequests = await Promise.all(Array.from({ length: 21 }, (_, index) => post(
    base, "/api/v1/auth/password/forgot", { email: "limited@example.test" }, "",
    "https://frontend.test", `198.51.100.${index + 1}`
  ).then(response => response.status)));
  assert.equal(limitedRequests.filter(status => status === 429).length, 1);

  process.env.NODE_ENV = "production";
  process.env.PASSWORD_AUTH_ENABLED = "0";
  base = await start();
  const disabledAuth = await post(base, "/api/v1/auth/register", {
    username: "disabled_auth", email: "disabled@example.test", password: "a sufficiently long password"
  });
  assert.equal(disabledAuth.status, 503);
  assert.equal((await post(base, "/api/v1/auth/login", registration)).status, 503);

  const disabledAuthFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const path = new URL(input).pathname;
    if (path === "/oauth/token") return Response.json({ access_token: "disposable-oauth-token" });
    if (path === "/v2/me") return Response.json({
      id: 424243, login: "disabledflagstudent", displayname: "Verified Student",
      "staff?": false, cursus_users: [{ cursus_id: 21 }]
    });
    throw new Error("Unexpected disabled-auth OAuth request");
  };
  try {
    const oauthStart = await fetcher(base + "/api/v1/auth/42", {
      redirect: "manual", headers: headers()
    });
    assert.equal(oauthStart.status, 302);
    const oauthCookie = oauthStart.headers.get("set-cookie").split(";")[0];
    const oauthState = new URL(oauthStart.headers.get("location")).searchParams.get("state");
    const callback = await fetcher(
      `${base}/api/v1/auth/42/callback?code=disposable&state=${oauthState}`,
      { redirect: "manual", headers: headers(oauthCookie) }
    );
    assert.equal(callback.status, 302);
    const oauthSession = await fetcher(base + "/api/v1/auth/me", {
      headers: headers(callback.headers.get("set-cookie").split(";")[0])
    });
    assert.equal(oauthSession.status, 200);
    assert.equal((await oauthSession.json()).identityProvider, "42");
  } finally {
    globalThis.fetch = disabledAuthFetch;
  }
  process.env.NODE_ENV = "test";
  await restartedPool.end();
});
