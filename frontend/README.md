# 42 Horizon frontend development

Run from the frontend directory.

```sh
npm ci
npm run dev
npm run check
npm run build
```

`VITE_API_ORIGIN` is the public HTTPS API origin. The default is
`https://ft-horizon-backend.onrender.com`. Copy `.env.example` to `.env`
to override it locally. Vite exposes this variable to the browser.
Keep OAuth credentials and session secrets in the backend configuration.

| Directory | Responsibility |
| --- | --- |
| `src/components/ui` | Reusable form, layout, feedback, and icon primitives |
| `src/features` | Authentication entry and student/project display |
| `src/pages` | Home, account, and legal route screens |
| `src/layouts` | Shared navigation, account settings, and footer |
| `src/hooks` | Request lifecycle and theme selection |
| `src/services` | HTTPS API client |
| `src/types`, `src/constants`, `src/utils` | API types, defaults, and browser preferences |
| `src/locales` | French, English, and Arabic interface messages |
| `src/routes`, `src/styles` | Hash routing and theme tokens |

The frontend expects the proposed legal routes
`GET /api/legal/privacy?lang=fr` and `GET /api/legal/terms?lang=fr`.
Each route should accept `fr`, `en`, and `ar`, and return JSON with a
`paragraphs` array of plain-text strings. The UI labels these documents
as drafts. These routes require approved backend work.

OAuth uses the existing Render endpoints. For production, align the
backend's allowed browser origin, OAuth callback destination, and
session cookie behavior with the chosen frontend hosting topology.


On Render, set the three OAuth settings together:

- `INTRA42_CLIENT_ID` and `INTRA42_CLIENT_SECRET` from the same 42 application
- `INTRA42_REDIRECT_URI` to `https://<api-host>/api/auth/42/callback`, also
  registered exactly in the 42 application

The backend also requires `SESSION_SECRET`. Set `FRONTEND_URL` to the exact
frontend origin, `NODE_ENV=production`, and `TRUST_PROXY=1` when Render is
the single trusted TLS proxy. Set `VITE_API_ORIGIN` to `https://<api-host>`
before building the frontend. The frontend and API need same-site HTTPS
origins for the current session cookie. See the backend guide for details.

Both entry pages open 42 OAuth. Registration does not write an account to
a database. The navbar uses initials from the authenticated session name.
