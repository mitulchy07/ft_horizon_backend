# 42 Horizon — Backend

Backend API for **42 Horizon**, a platform showcasing 42 students, their portfolios, projects, and learning journeys.

The backend retrieves permitted student information from the **42 Intranet API** and provides PostgreSQL-backed Horizon accounts, Redis sessions, and account security workflows. Local password authentication remains feature-flagged and must stay disabled in production until email delivery has been verified.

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
- The local `.env.example`; credentials must be obtained directly from each service owner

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

3. Copy `.env.example` to `.env` in the backend root and fill only the local values you need. Keep `.env` untracked; never request or paste credentials into chat or documentation.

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

   Keep credentials out of screenshots, logs and support messages. Rotate any credential that has been exposed.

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
| GET | `/api/v1/students/:login/avatar?size=medium` | Retrieve an authorized avatar when delivery is enabled |

For example:

```bash
curl http://localhost:3000/api/v1/students/mshariar
curl http://localhost:3000/api/v1/students/mshariar/projects
```

The profile endpoint can include `id`, `login`, `name`, `image`, `campus`, `status`, `level`, `skills`, and `cursus`, depending on the route's current response mapper and upstream availability.

**Profile image:** Keep `image` and `imageDetails` for compatibility. The
frontend requests `/api/v1/students/:login/avatar` only when avatar delivery
is enabled and authorized. Production avatar delivery remains disabled until
42 redistribution permission is confirmed; the frontend displays initials.

### OAuth endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/api/v1/auth/42` | Begin browser-based 42 login |
| GET | `/api/v1/auth/42/callback` | Handle the 42 OAuth callback |
| GET | `/api/v1/auth/me` | Get the signed-in user; `401` if unauthenticated |
| POST | `/api/v1/auth/logout` | End the current session |
| POST | `/api/v1/auth/verification/resend` | Resend an email verification link with a generic response |
| POST | `/api/v1/auth/verification/confirm` | Confirm ownership using a single-use token (POST only) |
| POST | `/api/v1/auth/password/forgot` | Request password recovery with a generic response |
| POST | `/api/v1/auth/password/reset` | Set a new password and revoke prior sessions |
| DELETE | `/api/v1/auth/account` | Delete the signed-in account after recent authentication |

OAuth uses browser redirects and cookies. Start the flow from `/api/v1/auth/42` in a browser; do not confuse it with the server-to-server credentials used to read public 42 data.

Set `FRONTEND_URL` to the exact frontend origin, without a trailing slash.
A successful OAuth callback returns the browser to `/#dashboard` on that
origin. With no explicit `FRONTEND_URL`, the callback retains the
`/api/v1/auth/me` response for direct API use.

For production, serve the frontend and API from the same origin when using
the combined Render mode described below. `SameSite=Lax` cookies do not work
for cross-site frontend-to-API fetches; CORS does not change that browser
rule. Leave `VITE_API_ORIGIN` unset in same-origin mode.


The legal routes accept `fr`, `en`, and `ar`, default to French, and return
`{ "paragraphs": [...] }` once approved content is supplied. Until then
they return `503`. A missing student returns `404`. An upstream timeout
returns `504`. A 42 rate limit returns `503` with `Retry-After`.

## Local accounts, email, and privacy

Local registration creates an unverified account and sends a verification
message. It does not create or link a 42 identity. A matching username or
email address never links a local account to 42. A local account cannot sign
in until its email is verified. Passwords use Argon2id hashes.

Verification tokens expire after 24 hours. Password reset tokens expire after
30 minutes. Only SHA-256 token hashes are stored in PostgreSQL. Issuing a new
token replaces earlier tokens for the same account and purpose. The mail link
places the token in the URL fragment; a page must explicitly POST it after a
person selects the confirmation button, so ordinary GET-based mail scanners
cannot consume it. Resend, forgot-password, and reset attempts are rate limited
through Redis in production. Generic responses avoid revealing whether an
email address has an account.

The email transport is provider-independent. `EMAIL_PROVIDER=resend` selects
the Resend adapter; `EMAIL_PROVIDER=mock` is for local development and tests.
The mock keeps messages in memory and writes no tokens to logs. Messages have
English, French, and Arabic templates. Provider errors and email contents are
not logged. Use the Resend free plan only; do not enable a paid subscription.
Verify the sender domain and test delivery before enabling password
authentication.

Set `PASSWORD_AUTH_ENABLED=1` locally to use password routes with the mock
transport. Production defaults to disabled. Keep it `0` until the provider,
sender domain, database, Redis rate limiting, and end-to-end verification and
recovery flows are configured and tested. Set the API key only in the backend
service environment, never in the frontend.

The 42 callback stores an account as Student only when the authenticated 42
profile contains cursus enrollment data, or Staff when its `staff?` field is
true. The username and email are not evidence of a 42 role. Local and 42
accounts remain separate. No admin role or admin permissions are implemented.

`DELETE /api/v1/auth/account` requires a session created in the previous five
minutes. It deletes the live account and outstanding action tokens, revokes
indexed Redis sessions, and leaves a numeric account-ID tombstone for eight
days. Startup reapplies recent tombstones after a database restore. The
tombstone contains no email, name, address, or phone. Address and phone fields
remain unchanged pending the Product Owner's decision.

Account deletion removes data from the active database; it cannot erase
previous database backups. Render's paid Postgres recovery window is three days
on Hobby and seven days on Pro or higher; logical exports are retained for
seven days. Free Postgres has no managed recovery, so any manually stored
backup needs an explicit retention limit. Keep backups for no more than seven
days if relying on the eight-day tombstone window. Confirm the actual database
plan and backup retention in Render before enabling local password
authentication. See [Render recovery and backups](https://render.com/docs/postgresql-backups).

Account deletion and email verification change personal-data processing. The
Privacy Policy draft needs team review for verification emails, the email
provider as a processor, account deletion, and backup retention. This change
does not publish or rewrite legal text.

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
- **Password routes return `503`** — Check `PASSWORD_AUTH_ENABLED`; production also requires PostgreSQL, Redis, Resend, `EMAIL_API_KEY`, and `EMAIL_FROM`.
- **Verification or reset mail is missing** — Check sender-domain verification and the Resend dashboard; never paste API keys or token links into logs or support messages.
- **Endpoint returns 404** — Check the route exists in the current branch and its router is mounted in `server.ts`.

## Team responsibilities and security

The backend team handles API integration, authentication, routes, and application data logic. A separate teammate handles Docker, CI/CD, and deployment. Coordinate configuration and ports with that teammate, but local backend development does not require Docker.

Only retrieve and expose 42 data necessary for the application. **Do not publish private contact fields or imported profiles automatically.** The server's 42 API client credentials are not student login credentials. Production mode requires HTTPS for session cookies. Set `TRUST_PROXY=1` when the app is reachable only through one trusted reverse proxy that sets the forwarded protocol. Production sessions and account-action rate limits use Redis; local development without Redis is process-local.


For team deployment, all external connections to the backend must use HTTPS. Use the deployed HTTPS origin for the registered OAuth callback. The team manages TLS and proxy settings in deployment.

## Render deployment

The personal deployment repository baseline supports a combined same-origin
service. Keep its existing build command `npm install && npm run build` and
start command `npm run start`. With `SERVE_FRONTEND=1`, the backend
`postbuild` hook builds the existing React frontend and Express serves it from
`frontend/dist`. API routes and the `/api` 404 handler are mounted before the
frontend static handler and fallback, so an unknown API path cannot receive
the SPA document. The separately configured frontend service must remain
untouched. If it remains the public entry point, use a same-origin proxy for
`/api/*`; otherwise session fetches from its distinct Render hostname are
cross-site.

| Variable | Service | Value or purpose |
| --- | --- | --- |
| `SERVE_FRONTEND` | API | `1` for the combined same-origin deployment |
| `FRONTEND_URL` | API | Exact browser origin: `https://ft-horizon-backend.onrender.com` |
| `NODE_ENV` | API | `production` for secure cookies |
| `TRUST_PROXY` | API | `1` if Render is the single trusted proxy |
| `PORT` | API | Render-provided listener port |
| `SESSION_SECRET` | API | Private, high-entropy signing secret shared by all API instances |
| `REDIS_URL` | API | Required in production. Use the same private Redis or Valkey endpoint on all instances |
| `DATABASE_URL` | API | Required PostgreSQL URL for application queries; use Neon's pooled URL with TLS enabled |
| `DATABASE_URL_UNPOOLED` | API | Optional direct PostgreSQL URL for startup migrations; defaults to `DATABASE_URL` when omitted |
| `PASSWORD_AUTH_ENABLED` | API | Keep `0` in production until email delivery and the full account flow are verified |
| `EMAIL_PROVIDER` | API | `resend` after sender-domain verification; `mock` only locally and in tests |
| `EMAIL_API_KEY` | API | Private Resend API key; never place it in frontend variables |
| `EMAIL_FROM` | API | `42 Horizon <accounts@42horizon.fr>` after sender verification |
| `INTRA42_CLIENT_ID` | API | 42 application client ID |
| `INTRA42_CLIENT_SECRET` | API | Private 42 application secret |
| `INTRA42_REDIRECT_URI` | API | Exact registered callback from the list below |
| `VITE_API_ORIGIN` | Frontend | Leave unset for same-origin requests |

Register the callback that matches the public entry point. Keep the
registered legacy callback during migration if a deployment still uses it.

- Local development: `http://localhost:3000/api/v1/auth/42/callback`
- Combined Render service: `https://ft-horizon-backend.onrender.com/api/v1/auth/42/callback`
- Future custom API domain: `https://api.42horizon.fr/api/v1/auth/42/callback`

Use the existing Render build and start commands above. Keep the existing
Render environment, Redis service and separate frontend service unchanged.
Smoke-test `/api/health`, `/api/v1/health`, Swagger, and frontend asset and
client routes. Verify 42 login, callback, signed-in session and logout in a
browser before enabling local password authentication.

### PostgreSQL migrations, TLS, backups, and recovery

The backend applies ordered SQL migrations during startup under a
transaction-scoped PostgreSQL advisory lock. Migrations are idempotent and
run through `DATABASE_URL_UNPOOLED`; application queries use the pooled
`DATABASE_URL`. Use `sslmode=verify-full` for both Neon URLs. The direct URL
is optional for local setups but should be configured in production.
Connection attempts time out after five seconds, idle connections close after
30 seconds, and each Node process uses a pool of at most 10 connections.
Budget the aggregate pool count against the Render instance count and Neon
compute limits. Pool errors are logged with a safe error code only.

Use Neon branch `account-system-test` for integration tests. Never point
tests at `production`. The current Free plan includes 100 CU-hours and 1 GB
storage per project, with up to 10 branches; compute can suspend when idle.
Monitor monthly compute, storage, and branch usage. See
[Neon connection pooling and branches](https://neon.com/faqs).

Before a production migration, confirm restore/history availability for the
selected Neon plan, then create a recovery branch or supported backup. Do
not treat a child test branch as an independent backup. Test restore into a
separate branch first. Keep rollback application versions compatible with
already applied additive migrations; do not drop account tables during app
rollback.

On paid Render Postgres, verify the available point-in-time recovery window in
the dashboard (three days on Hobby; seven days on Pro or higher). Logical
exports are retained for seven days. Free Postgres has no managed recovery;
use `pg_dump` and store a protected backup with an explicit seven-day maximum
retention if relying on the account-deletion tombstones. Test recovery into a
separate database before changing `DATABASE_URL`. On startup, recent deletion
tombstones are reapplied to a restored database. Never restore directly over
the current database without a separate recovery review. See [Render Postgres
connection and TLS guidance](https://render.com/docs/postgresql-creating-connecting)
and [backup and recovery guidance](https://render.com/docs/postgresql-backups).

### Session topology

In combined mode, use `https://ft-horizon-backend.onrender.com` for both
`FRONTEND_URL` and API requests, and leave `VITE_API_ORIGIN` unset. If the
separate static frontend remains in use, its different Render hostname is
cross-site from the API host. The OAuth navigation can reach the API, but
the browser omits a `SameSite=Lax` cookie on cross-site session fetches.
Keep the separate service unchanged and configure a same-origin HTTPS proxy
at the public frontend origin before relying on cookie-authenticated API
requests. A redirect to the API host does not make subsequent requests
same-origin.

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

### Resend and sender-domain setup

The provider-independent email service uses the official Resend Node SDK
when `EMAIL_PROVIDER=resend`. Use the Free plan only (currently 3,000 emails per
month and 100 per day). The app should use a domain-restricted sending key;
keep it in the backend's `EMAIL_API_KEY`, never in a `VITE_*` variable. Set
`EMAIL_FROM` to `42 Horizon <accounts@42horizon.fr>` only after verification.
Keep `PASSWORD_AUTH_ENABLED=0` until real delivery and the verification and
reset flows have been tested.

In Resend, add `42horizon.fr` under Domains and copy the exact DNS records
shown for that domain. DNS is hosted at OVH. The root currently has an OVH
SPF TXT record and OVH MX records; no DMARC or `resend._domainkey` TXT answer
was found at the queried names. Do not replace the existing SPF record or MX
records. If Resend requires SPF at the root, merge its include into the
existing single SPF record. Add the exact Resend DKIM and return-path records
at their specified names. Add a DMARC policy only after the team chooses its
policy. No DNS records or Resend credentials have been changed by this task.

The current tests use the mock email transport. Resend sends use a unique
idempotency key and retry network failures, `429`, and `5xx` responses with a
bounded attempt count and timeout; permanent `4xx` responses are not retried.
Provider error details are not returned or logged. Real delivery remains
unverified until the sender domain and restricted key are configured and a
test is sent to an address approved by the project owner.

### Production startup and rollback

Production startup fails closed if the session secret, Redis, PostgreSQL,
trusted HTTPS `FRONTEND_URL`, or `TRUST_PROXY=1` is missing. Migrations run
before the listener opens. Redis uses a bounded reconnect strategy; the app
does not fall back to MemoryStore in production. Keep
`PASSWORD_AUTH_ENABLED=0` while real Resend is pending. OAuth does not depend
on that flag.

The initial local production probe exited because it combined
`NODE_ENV=production` with `FRONTEND_URL=http://localhost:5173`. That is an
intentionally rejected origin; production must use HTTPS. The probe passed
after using the configured production HTTPS origin. Tests cover rejection of
the local HTTP origin and acceptance of the production origin; no production
validation was relaxed.

For rollback, redeploy the last known-good application version with the same
Render Redis configuration and database URLs. Do not reset or delete Neon or
Redis. The account migrations are additive; leave their tables in place and
confirm compatibility before rolling back code that reads them. If a data
restore is needed, restore to a separate Neon branch and review it before
changing the production connection string.

### Local tests

Run `npm test` from the backend directory. Set `DATABASE_TEST_URL` and
`REDIS_TEST_URL` to disposable PostgreSQL and Redis instances to run every
integration test without skips. The tests simulate the 42 upstream while
using real disposable databases and Redis. The default local email transport
is a mock and sends no messages externally. For a live local 42 sign-in, set the three `INTRA42_*`
values plus `SESSION_SECRET` in the private backend `.env`, register the
local callback above, then start login from `/api/v1/auth/42` in a browser.
Verify `/api/v1/auth/me`, send a session-bearing POST to
`/api/v1/auth/logout`, then confirm `/api/v1/auth/me` returns `401`.

## Current status

- [x] Express REST API, health endpoints, and Swagger
- [x] 42 API client, student profile, project history, and campuses
- [x] PostgreSQL account storage and idempotent migrations
- [x] Redis sessions, OAuth state, and distributed rate limits
- [x] Local account email verification and password recovery
- [x] Combined frontend/backend serving mode
- [ ] Confirm interactive 42 OAuth login in a browser
- [ ] Verify Resend domain and real email delivery
- [ ] Enable local password authentication in production
- [ ] Team/project showcase and publication workflows
- [ ] Production release and deployment checks

Update this checklist as features are merged. **A documented route is not proof it has been implemented or tested in every branch.**
