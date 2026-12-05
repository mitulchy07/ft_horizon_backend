const assert = require("node:assert/strict");
const { once } = require("node:events");
const { test } = require("node:test");
const { createApp } = require("../dist/app.js");

test("versioned API and legacy compatibility with simulated 42 upstream", async t => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    SESSION_SECRET: "test-only-session-key",
    FRONTEND_URL: "https://frontend.test",
    INTRA42_CLIENT_ID: "test-client",
    INTRA42_CLIENT_SECRET: "test-only-client-key",
    INTRA42_REDIRECT_URI: "https://api.test/api/v1/auth/42/callback"
  });
  const studentImage = {
    link: "https://cdn.example.test/photo.jpg",
    versions: {
      micro: null,
      small: "https://cdn.example.test/small.jpg",
      medium: "https://cdn.example.test/medium.jpg",
      large: "https://cdn.example.test/large.jpg",
      extra: "https://cdn.example.test/extra.jpg"
    }
  };
  const cdn = "https://cdn.intra.42.fr";
  const jpeg = Buffer.from([255, 216, 255, 224, 255, 217]);
  let avatarImage;
  let avatarReply = () => new Response(jpeg, { headers: { "Content-Type": "image/jpeg" } });
  const imagePaths = [];
  let now = Date.now();
  let exchanges = 0;
  let campusFetches = 0;
  let projectFetches = 0;
  const localFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (input, options) => {
    const url = new URL(input);
    if (url.origin === cdn) {
      assert.equal(options.redirect, "manual");
      assert.equal(new Headers(options.headers).get("Authorization"), "Bearer mock-token");
      assert.equal(options.signal instanceof AbortSignal, true);
      imagePaths.push(url.pathname);
      return avatarReply();
    }
    assert.equal(url.origin, "https://api.intra.42.fr");
    switch (url.pathname) {
      case "/oauth/token":
        if (options.body.get("grant_type") === "authorization_code") {
          exchanges++;
          assert.equal(options.body.get("redirect_uri"), process.env.INTRA42_REDIRECT_URI);
        }
        return Response.json({ access_token: "mock-token", expires_in: 3600 });
      case "/v2/me":
        return Response.json({ id: 1, login: "student", displayname: "Test Student" });
      case "/v2/campus":
        campusFetches++;
        return Response.json([{ id: 1, name: "Test Campus" }]);
      case "/v2/users/student":
        return Response.json({ id: 1, login: "student", displayname: "Test Student", image: avatarImage === undefined ? studentImage : avatarImage });
      case "/v2/users/without-photo":
        return Response.json({ id: 2, login: "without-photo", displayname: "No Photo" });
      case "/v2/users/missing":
        return new Response(null, { status: 404 });
      case "/v2/users/slow":
        throw new DOMException("timeout", "TimeoutError");
      case "/v2/users/broken":
        return new Response("invalid JSON");
      case "/v2/users/busy":
        return new Response(null, { status: 429, headers: { "Retry-After": "45" } });
      case "/v2/users/1/projects_users":
        projectFetches++;
        return Response.json(url.searchParams.get("page[number]") === "1"
          ? Array.from({ length: 100 }, (_, id) => ({ id }))
          : [{ id: 100 }]);
      default:
        assert.fail(`Unexpected upstream path: ${url.pathname}`);
    }
  });

  async function start(options) {
    const server = (await createApp(options)).listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => new Promise(resolve => server.close(resolve)));
    return `http://127.0.0.1:${server.address().port}`;
  }
  const base = await start({ now: () => now });
  const call = (path, init = {}) => localFetch(base + path, { redirect: "manual", ...init });
  const headers = cookie => ({ cookie, origin: "https://frontend.test" });
  const cookie = response => response.headers.get("set-cookie").split(";")[0];

  await t.test("health, status, Swagger, campuses, student and projects", async () => {
    assert.equal((await call("/api")).status, 200);
    assert.equal((await call("/api/docs/")).status, 200);
    for (const prefix of ["/api", "/api/v1"]) {
      const health = await call(prefix + "/health", { headers: headers("") });
      assert.equal(health.status, 200);
      assert.equal(health.headers.get("access-control-allow-origin"), "https://frontend.test");
      assert.deepEqual(await health.json(), { status: "ok", application: "42 Horizon" });
      const campuses = await call(prefix + "/campuses");
      assert.equal(campuses.status, 200);
      assert.deepEqual(await campuses.json(), { total: 1, campuses: [
        { id: 1, name: "Test Campus", city: null, country: null }
      ] });
      const student = await call(prefix + "/students/student");
      assert.equal(student.status, 200);
      const studentBody = await student.json();
      assert.equal(studentBody.login, "student");
      assert.equal(studentBody.image, studentImage.link);
      assert.deepEqual(studentBody.imageDetails, prefix === "/api/v1" ? studentImage : undefined);
      const projects = await call(prefix + "/students/student/projects");
      assert.equal(projects.status, 200);
      const projectBody = await projects.json();
      assert.equal(projectBody.student, "student");
      assert.equal(projectBody.total, 101);
      assert.equal(projectBody.projects.at(-1).id, 100);
    }
    const noPhoto = await call("/api/v1/students/without-photo");
    assert.equal(noPhoto.status, 200);
    const noPhotoBody = await noPhoto.json();
    assert.equal(Object.hasOwn(noPhotoBody, "image"), false);
    assert.equal(Object.hasOwn(noPhotoBody, "imageDetails"), false);
    assert.equal(campusFetches, 1);
    assert.equal(projectFetches, 4);
    assert.equal((await call("/api/v1/students")).status, 404);
    assert.equal((await call("/api/v1/students/bad%20login")).status, 400);
    assert.equal((await call("/api/v1/students/%zz")).status, 400);
    assert.equal((await call("/api/v1/students/missing")).status, 404);
    assert.equal((await call("/api/v1/students/slow")).status, 504);
    assert.equal((await call("/api/v1/students/broken")).status, 502);
  });

  await t.test("legal language validation, unpublished content and multilingual fixtures", async () => {
    const documents = {
      "privacy-policy": { fr: ["Test FR"], en: ["Test EN"], ar: ["Test AR"] },
      "terms-of-service": { fr: ["Fixture FR"], en: ["Fixture EN"], ar: ["Fixture AR"] }
    };
    const fixtures = await start({ legalDocuments: documents });
    for (const name of Object.keys(documents)) {
      const path = "/api/v1/legal/" + name;
      assert.equal((await call(path + "?lang=de")).status, 400);
      assert.equal((await call(path + "?lang=fr&lang=en")).status, 400);
      const unavailable = await call(path);
      assert.equal(unavailable.status, 503);
      assert.equal(unavailable.headers.get("cache-control"), "no-store");
      for (const lang of ["fr", "en", "ar"]) {
        const response = await localFetch(fixtures + path + "?lang=" + lang);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("content-language"), lang);
        assert.deepEqual(await response.json(), { paragraphs: documents[name][lang] });
      }
    }
  });

  async function signIn(prefix) {
    const response = await call(prefix + "/auth/42");
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(response.headers.get("set-cookie"), /HttpOnly; SameSite=Lax/);
    const redirect = new URL(response.headers.get("location"));
    assert.equal(redirect.origin, "https://api.intra.42.fr");
    assert.equal(redirect.searchParams.get("redirect_uri"), process.env.INTRA42_REDIRECT_URI);
    return { state: redirect.searchParams.get("state"), cookie: cookie(response) };
  }

  await t.test("avatar enforces ownership, size, upstream validation and rate limits", async () => {
    const path = "/api/v1/students/student/avatar";
    const anonymous = await call(path);
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.headers.get("cache-control"), "no-store");
    assert.equal((await call("/api/students/student/avatar")).status, 404);

    const pending = await signIn("/api/v1");
    const callback = await call("/api/v1/auth/42/callback?code=mock&state=" + pending.state, {
      headers: headers(pending.cookie)
    });
    assert.equal(callback.status, 302);
    const authenticated = { headers: headers(cookie(callback)) };
    assert.equal((await call("/api/v1/students/someone/avatar", authenticated)).status, 403);
    assert.equal((await call(path + "?size=giant", authenticated)).status, 400);
    assert.equal((await call(path + "?size=micro&size=small", authenticated)).status, 400);
    assert.equal(imagePaths.length, 0);

    avatarImage = { link: cdn + "/original.jpg", versions: { micro: cdn + "/micro.jpg", medium: cdn + "/medium.jpg" } };
    const image = await call(path, authenticated);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get("content-type"), "image/jpeg");
    assert.equal(image.headers.get("cache-control"), "no-store");
    assert.equal(image.headers.get("x-content-type-options"), "nosniff");
    assert.equal(image.headers.get("cross-origin-resource-policy"), "same-site");
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), jpeg);
    assert.equal((await call(path + "?size=micro", authenticated)).status, 200);
    assert.equal((await call(path + "?size=large", authenticated)).status, 200);
    assert.deepEqual(imagePaths, ["/medium.jpg", "/micro.jpg", "/original.jpg"]);

    avatarImage = { link: "https://cdn.intra.42.fr.attacker.test/photo.jpg" };
    assert.equal((await call(path, authenticated)).status, 502);
    assert.equal(imagePaths.length, 3);

    avatarImage = { link: cdn + "/original.jpg" };
    avatarReply = () => Response.redirect("https://attacker.test/photo.jpg", 302);
    const redirect = await call(path, authenticated);
    assert.equal(redirect.status, 502);
    assert.equal(redirect.headers.has("location"), false);

    avatarReply = () => new Response(jpeg, { headers: { "Content-Type": "image/jpeg", "Content-Length": "2097153" } });
    assert.equal((await call(path, authenticated)).status, 502);
    avatarReply = () => new Response(Buffer.alloc(2 * 1024 * 1024 + 1), { headers: { "Content-Type": "image/jpeg" } });
    assert.equal((await call(path, authenticated)).status, 502);
    avatarReply = () => new Response("not a jpeg", { headers: { "Content-Type": "image/jpeg" } });
    assert.equal((await call(path, authenticated)).status, 502);
    avatarReply = () => new Response(jpeg, { headers: { "Content-Type": "text/html" } });
    assert.equal((await call(path, authenticated)).status, 502);
    avatarReply = () => new Response(null, { status: 503 });
    assert.equal((await call(path, authenticated)).status, 503);
    avatarReply = () => new Response(null, { status: 403 });
    assert.equal((await call(path, authenticated)).status, 502);
    avatarImage = null;
    assert.equal((await call(path, authenticated)).status, 404);
    const limited = await call(path, authenticated);
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get("retry-after"), "60");

    const logout = await call("/api/v1/auth/logout", { ...authenticated, method: "POST" });
    assert.equal(logout.status, 200);
    assert.equal((await call(path, authenticated)).status, 401);
    avatarImage = undefined;
    exchanges = 0;
  });

  await t.test("OAuth state expiry, session binding, concurrent replay and logout", async () => {
    const expired = await signIn("/api/v1");
    now += 5 * 60 * 1000;
    const callback = session => "/api/v1/auth/42/callback?code=mock&state=" + session.state;
    const reject = await call(callback(expired), { headers: headers(expired.cookie) });
    assert.equal(reject.status, 400);
    assert.equal(reject.headers.get("cache-control"), "no-store");

    const pending = await signIn("/api");
    const other = await signIn("/api/v1");
    assert.equal((await call(callback(pending), { headers: headers(other.cookie) })).status, 400);
    const results = await Promise.all([0, 1].map(() =>
      call(callback(pending), { headers: headers(pending.cookie) })
    ));
    assert.deepEqual(results.map(result => result.status).sort(), [302, 400]);
    assert.equal(exchanges, 1);
    const success = results.find(result => result.status === 302);
    assert.equal(success.headers.get("location"), "https://frontend.test/#dashboard");
    const session = cookie(success);
    assert.notEqual(session, pending.cookie);
    assert.equal((await call("/api/v1/auth/me", { headers: headers(pending.cookie) })).status, 401);

    for (const prefix of ["/api", "/api/v1"]) {
      const me = await call(prefix + "/auth/me", { headers: headers(session) });
      assert.equal(me.status, 200);
      assert.equal(me.headers.get("cache-control"), "no-store");
      assert.deepEqual(await me.json(), { id: 1, login: "student", name: "Test Student" });
    }
    const blocked = await call("/api/v1/auth/logout", {
      method: "POST", headers: { cookie: session, origin: "https://other.test" }
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.headers.get("cache-control"), "no-store");
    const logout = await call("/api/auth/logout", { method: "POST", headers: headers(session) });
    assert.equal(logout.status, 200);
    assert.deepEqual(await logout.json(), { message: "Successfully logged out" });
    const unauthenticated = await call("/api/v1/auth/me", { headers: headers(session) });
    assert.equal(unauthenticated.status, 401);
    assert.equal(unauthenticated.headers.get("cache-control"), "no-store");
  });

  await t.test("legacy callback, versioned logout and CORS preflight", async () => {
    const pending = await signIn("/api");
    const legacy = await call("/api/auth/42/callback?code=mock&state=" + pending.state, {
      headers: headers(pending.cookie)
    });
    assert.equal(legacy.status, 302);
    const logout = await call("/api/v1/auth/logout", {
      method: "POST", headers: headers(cookie(legacy))
    });
    assert.equal(logout.status, 200);
    assert.match(logout.headers.get("set-cookie"), /Expires=Thu, 01 Jan 1970/);

    const preflight = await call("/api/v1/auth/logout", {
      method: "OPTIONS",
      headers: {
        origin: "https://frontend.test",
        "access-control-request-method": "POST"
      }
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-credentials"), "true");


  });

  await t.test("42 rate limits surface as a retryable failure and stop upstream requests", async () => {
    const busy = await call("/api/v1/students/busy");
    assert.equal(busy.status, 503);
    assert.equal(busy.headers.get("retry-after"), "45");
    assert.equal((await call("/api/v1/students/student")).status, 503);
    assert.equal((await call("/api/v1/health")).status, 200);
  });
});
