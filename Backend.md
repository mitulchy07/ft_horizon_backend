# 42 Horizon — Backend

Backend API for **42 Horizon**, a platform showcasing 42 students, their portfolios, projects, and learning journeys.

The backend currently focuses on retrieving permitted student information from the **42 Intranet API**. Portfolios, local database persistence, and other product modules are being developed separately.

## Access the hosted API

The team can use the Render deployment without installing the backend locally.

| What you need | URL |
|---|---|
| API status | [https://ft-horizon-backend.onrender.com/api](https://ft-horizon-backend.onrender.com/api) |
| Health check | [https://ft-horizon-backend.onrender.com/api/v1/health](https://ft-horizon-backend.onrender.com/api/v1/health) |
| Swagger UI | [https://ft-horizon-backend.onrender.com/api/docs/](https://ft-horizon-backend.onrender.com/api/docs/) |

Open Swagger UI, expand **GET /api/v1/health**, and select **Try it out** followed by **Execute**. A healthy API returns HTTP `200` with `"status": "ok"`. To try the student profile or project history endpoint, enter a 42 login you are authorized to look up.

To check the hosted API from a terminal:

```bash
curl -fsS https://ft-horizon-backend.onrender.com/api/v1/health
```

## Requirements

- **Node.js** (LTS recommended, Node 20+ for built-in `fetch`)
- **npm**
- Access to the project's `.env` configuration, shared privately by the team on Discord

Check your installation:

```bash
node -v
npm -v
```

## Getting started

1. Clone the team's backend repository (replace the URL with the actual repository link):

   ```bash
   git clone <BACKEND_REPOSITORY_URL>
   cd <BACKEND_REPOSITORY_FOLDER>
   ```

   If this backend is in a monorepo, enter its `backend/` folder instead.

2. Install the dependencies:

   ```bash
   npm ci
   ```

3. Get the **`.env`** file from the designated private channel on our Discord server. Save it in the **backend root**, next to `package.json` (not in `src/`). Do **not** commit or repost it.

   Required settings for the 42 API integration:

   ```dotenv
   PORT=3000
   FRONTEND_URL=http://localhost:5173
   INTRA42_CLIENT_ID=<provided privately>
   INTRA42_CLIENT_SECRET=<provided privately>
   ```

   OAuth login uses the redirect URI below. The server requires `SESSION_SECRET` at startup.

   ```dotenv
   INTRA42_REDIRECT_URI=http://localhost:3000/api/v1/auth/42/callback
   SESSION_SECRET=<provided privately>
   ```

   **Never put real credentials in documentation, Git commits, screenshots, or public Discord channels.** If a secret has been exposed, notify the owner so it can be rotated.

4. Start the development server:

   ```bash
   npm run dev
   ```

   Default address: `http://localhost:3000`.

5. Test an endpoint in your browser, with `curl`, or with Postman:

   ```bash
   curl http://localhost:3000/api/v1/health
   ```

   A working health endpoint returns JSON with a status such as `"ok"`.

## API endpoints

Use `https://ft-horizon-backend.onrender.com` for the hosted API or `http://localhost:3000` for local development. Append the full path from the table. The eight migrated endpoints also accept
the legacy paths without `/v1` during the transition. Swagger remains at
`/api/docs/`. Retire the aliases after client traffic and registered OAuth
callbacks have moved to v1.

| Method | Path | Description |
|---|---|---|
| GET | `/api/v1/health` | Check that the API is responding |
| GET | `/api/v1/campuses` | Retrieve the campus list |
| GET | `/api/v1/legal/privacy-policy?lang=fr` | Retrieve the approved privacy policy when available |
| GET | `/api/v1/legal/terms-of-service?lang=fr` | Retrieve the approved terms when available |
| GET | `/api/v1/students/:login` | Retrieve a student's selected 42 profile fields |
| GET | `/api/v1/students/:login/projects` | Retrieve available student project attempts and scores |

For example:

```bash
curl http://localhost:3000/api/v1/students/mshariar
curl http://localhost:3000/api/v1/students/mshariar/projects
```

The profile endpoint can include `id`, `login`, `name`, `image`, `campus`, `status`, `level`, `skills`, and `cursus`, depending on the route's current response mapper and upstream availability.

**Profile image:** The `image` value is a URL. For example, retrieve the profile JSON and use `student.image` as the `src` in a frontend `<img>` element. A separate image endpoint is not required.

### OAuth endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/api/v1/auth/42` | Begin browser-based 42 login |
| GET | `/api/v1/auth/42/callback` | Handle the 42 OAuth callback |
| GET | `/api/v1/auth/me` | Get the signed-in user; `401` if unauthenticated |
| POST | `/api/v1/auth/logout` | End the current session |

OAuth uses browser redirects and cookies. Start the flow from `/api/v1/auth/42` in a browser; do not confuse it with the server-to-server credentials used to read public 42 data.

Set `FRONTEND_URL` to the exact frontend origin, without a trailing slash.
A successful OAuth callback returns the browser to `/#dashboard` on that
origin. With no explicit `FRONTEND_URL`, the callback retains the
`/api/v1/auth/me` response for direct API use.

Use HTTPS for both the production frontend and API. Serve them from the
same origin or from HTTPS subdomains of the same registrable domain so the
browser can send the `SameSite=Lax` session cookie on API requests. CORS
alone does not make sessions work across unrelated sites. Set
`VITE_API_ORIGIN` to the HTTPS API origin when building the frontend.


The legal routes accept `fr`, `en`, and `ar`, default to French, and return
`{ "paragraphs": [...] }` once approved content is supplied. Until then
they return `503`. A missing student returns `404`. An upstream timeout
returns `504`. A 42 rate limit returns `503` with `Retry-After`.

### Interactive API documentation

- Hosted: [Swagger on Render](https://ft-horizon-backend.onrender.com/api/docs/)
- Local: [Swagger on localhost](http://localhost:3000/api/docs/)

For browser-based OAuth testing, open Swagger on the same host you want to test, then follow the login link under **GET /api/v1/auth/42**. The browser session cookie belongs to that host. Swagger lists the routes defined in the OpenAPI specification.

## Using Postman

1. Create a collection called **42 Horizon API**.
2. Set a collection/environment variable named `base_url` to `https://ft-horizon-backend.onrender.com` for the hosted API or `http://localhost:3000` for local development.
3. Add requests such as `GET {{base_url}}/api/v1/health` and `GET {{base_url}}/api/v1/students/mshariar`.
4. Click **Send** and inspect the status code and JSON response.

For session-protected requests, authenticate first and retain the relevant session cookie. Postman success does not necessarily prove browser CORS settings are correct.

## Useful commands

```bash
npm run dev     # Start development server
npm run check   # Type-check without emitting files
npm run build   # Compile TypeScript
npm start       # Run compiled server
```

## Troubleshooting

- **`npm: command not found`** — Install Node.js LTS, reopen the terminal, and confirm with `node -v` and `npm -v`.
- **`Missing 42 API credentials`** — Confirm `.env` is at the backend root and contains both 42 credentials; restart the server.
- **Port 3000 already in use** — Stop the other process or change `PORT` in `.env`.
- **42 API returns 401/403** — Check the app credentials and granted scope. Do not paste secrets into support messages.
- **OAuth redirect fails** — Confirm `INTRA42_REDIRECT_URI` matches a redirect URI registered in the 42 application exactly.
- **Frontend CORS error** — Confirm `FRONTEND_URL` matches the frontend's actual origin, including its port.
- **Endpoint returns 404** — Check the route exists in the current branch and its router is mounted in `server.ts`.

## Team responsibilities and security

The backend team handles API integration, authentication, routes, and application data logic. A separate teammate handles Docker, CI/CD, and deployment. Coordinate configuration and ports with that teammate, but local backend development does not require Docker.

Only retrieve and expose 42 data necessary for the application. **Do not publish private contact fields or imported profiles automatically.** The server's 42 API client credentials are not student login credentials. Production mode requires HTTPS for session cookies. Set `TRUST_PROXY=1` when the app is reachable only through one trusted reverse proxy that sets the forwarded protocol. Sessions currently live in process memory and are lost on restart.


For team deployment, all external connections to the backend must use HTTPS. Use the deployed HTTPS origin for the registered OAuth callback. The team manages TLS and proxy settings in deployment.

## Render deployment

Use the existing static site and API web service. Deploy and smoke-test
the backend before publishing the versioned frontend build.

| Variable | Service | Value or purpose |
| --- | --- | --- |
| `FRONTEND_URL` | API | Exact browser origin, currently `https://ft-horizon-frontend.onrender.com` |
| `NODE_ENV` | API | `production` for secure cookies |
| `TRUST_PROXY` | API | `1` if Render is the single trusted proxy |
| `PORT` | API | Render-provided listener port |
| `SESSION_SECRET` | API | Private, high-entropy signing secret shared by all API instances |
| `REDIS_URL` | API | Required in production. Use the same private Redis or Valkey endpoint on all instances |
| `INTRA42_CLIENT_ID` | API | 42 application client ID |
| `INTRA42_CLIENT_SECRET` | API | Private 42 application secret |
| `INTRA42_REDIRECT_URI` | API | Exact registered callback from the list below |
| `VITE_API_ORIGIN` | Frontend | Public API origin, currently `https://ft-horizon-backend.onrender.com` |

Register the callback that matches the public entry point. Keep the
registered legacy callback during migration if a deployment still uses it.

- Local development: `http://localhost:3000/api/v1/auth/42/callback`
- Direct Render API: `https://ft-horizon-backend.onrender.com/api/v1/auth/42/callback`
- Same-origin proxy on the Render frontend, if verified: `https://ft-horizon-frontend.onrender.com/api/v1/auth/42/callback`
- Future custom API domain: `https://api.42horizon.fr/api/v1/auth/42/callback`

Use Node.js 22 or newer for the Redis session adapter. From the backend
source directory use `npm ci --include=dev && npm run build`
and `npm start`. The frontend runs `npm ci && npm run build` from its source
directory and publishes `dist`. Use the source directory that matches the
selected Git repository's layout. Smoke-test `/api/v1/health`, the legacy
health endpoint, Swagger, and the configured allowed origin. Verify 42
login, the callback, a signed-in session and logout in a browser.

### Session topology

The two default Render hostnames are cross-site. The OAuth navigation
can reach the API, but the browser omits the `SameSite=Lax` cookie on
cross-site session fetches. CORS allows the response to be read and does
not change that cookie rule.

Prefer `https://42horizon.fr` and `https://api.42horizon.fr` once the
domain is available. Keep the cookie host-only on the API and use the exact
frontend origin for CORS. Alternatively, keep the current service URLs
and place an HTTPS reverse proxy on the frontend origin for `/api/*`,
including both OAuth endpoints. Configure the frontend origin as
`VITE_API_ORIGIN` and use the proxy callback above. Verify that the proxy
forwards GET and POST, preserves cookies and `Set-Cookie`, and bypasses
caching for auth. Verify these properties before using a Render static
rewrite for that role. A redirect to the API host leaves requests
cross-site.

### Shared Redis and 42 quota

Production requires `REDIS_URL` and exits if the Redis connection fails.
Use a private endpoint with authentication and TLS where available.
Choose a Redis configuration that preserves session and quota keys
during failover and avoids eviction. All API instances need the same
`SESSION_SECRET`, Redis endpoint, and 42 application credentials.
Deployments from another application that share those credentials must
use the same limiter or consume a separate 42 quota. A Redis restart
that loses its data also loses session, OAuth state, and quota history.

Production uses Redis-backed, host-only session cookies with
`HttpOnly`, `Secure`, and `SameSite=Lax`. Sessions expire after 24 hours.
The callback consumes session-bound OAuth state atomically within five
minutes, then regenerates the session ID after completing the exchange.
A Redis outage returns a generic `503` for operations that require shared
state or upstream quota. The health endpoint reports process liveness.
For local development without `REDIS_URL`, state is process-local.

The limiter reserves at most 2 requests per rolling 1.05 seconds and
1,190 per rolling hour. Every upstream attempt takes a reservation.
Each instance queues at most 32 attempts, with up to 4 seconds of queue
waiting per attempt. Eligible GET requests retry at most once within
their deadline. Provider `Retry-After` on `429`, or on `503` with that
header, pauses shared capacity. OAuth token exchanges use POST and are
never automatically retried. Saturated quota returns `503` with
`Retry-After`.

Only the field-filtered public campus directory is cached in Redis,
for five minutes. Concurrent campus misses share one lookup across
instances under a bounded lease. Student and project requests coalesce
only while running within the same process, without a shared data cache.
OAuth user responses, tokens, and session details stay out of the public
cache. Client-credentials tokens remain in the process that acquired them.

### Local tests

Run `npm test` from the backend directory. Set `REDIS_TEST_URL` to a
disposable local Redis instance to include integration tests across two
separate API processes. The tests simulate the 42 upstream even when
using real Redis. For a live local sign-in, set the three `INTRA42_*`
values plus `SESSION_SECRET` in the private backend `.env`, register the
local callback above, then start login from `/api/v1/auth/42` in a browser.
Verify `/api/v1/auth/me`, send a session-bearing POST to
`/api/v1/auth/logout`, then confirm `/api/v1/auth/me` returns `401`.

## Current status

- [x] Express REST API foundation
- [x] 42 client-credentials integration for student profile lookup
- [x] Student profile route
- [x] Student project-history route
- [ ] Confirm browser OAuth login works end-to-end
- [ ] Database and portfolio persistence
- [ ] Team/project showcase and publication workflows
- [ ] Production deployment and protections

Update this checklist as features are merged. **A documented route is not proof it has been implemented or tested in every branch.**


For a same-origin Render deployment from this repository, set
`SERVE_FRONTEND=1` and set `FRONTEND_URL` to the backend HTTPS origin.
The build then compiles the React app and Express serves it at `/`.
Keep the 42 callback on that origin at `/api/v1/auth/42/callback`.
