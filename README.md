# Global Engineering Team · Mattel Internal

A lightweight project tracker for teams.

- **Team Members** sign in and manage their own projects (status, % progress, blockers, next steps).
- **Project Manager** reviews every member's projects and leaves notes per project.
- **Summary Progression** page shows a high-level view of every project across the team — visible to everyone signed in.

## Stack

| Layer | Service | Free tier limit |
|---|---|---|
| Frontend hosting | Azure Static Web Apps | 100 GB bandwidth / month |
| Backend API | Azure Functions (Node.js, integrated with SWA) | 1M requests / month |
| Database | Azure Cosmos DB | 25 GB + 1000 RU/s, **always free** |
| Auth | **Magic-link over email** (custom, JWT cookie session) | Free |
| Email delivery | SendGrid | 100 emails/day free |
| CI/CD | GitHub Actions via SWA | Free |

Cost for a typical 5–20 person team: **$0/month**. No Mattel IT ticket needed.

## Structure

```
azure-app/
├── frontend/                    # Static site (HTML/CSS/JS)
│   ├── index.html
│   ├── app.js                   # API client + routing + views
│   └── styles.css               # Mattel Liquid Glass theme
├── api/                         # Azure Functions backend
│   ├── host.json
│   ├── package.json
│   ├── shared/
│   │   ├── auth.js              # JWT cookie auth, role logic
│   │   ├── jwt.js               # HS256 sign/verify (no external dep)
│   │   ├── email.js             # SendGrid magic-link email
│   │   └── db.js                # Cosmos DB client + repository
│   ├── auth-request/            # POST /api/auth/request — send magic link
│   ├── auth-callback/           # GET  /api/auth/callback — verify, set JWT cookie
│   ├── auth-logout/             # GET/POST /api/auth/logout — clear cookie
│   ├── me/                      # GET, PUT  /api/me
│   ├── my-projects/             # GET, POST /api/my-projects
│   ├── project/                 # GET, PUT, DELETE /api/project/{id}
│   ├── notes/                   # POST /api/project/{id}/notes (PM only)
│   ├── members/                 # GET /api/members (PM only)
│   ├── summary/                 # GET /api/summary
│   └── digest-run/              # POST /api/digest/run (PM weekly digest, secret-protected)
├── staticwebapp.config.json     # Routing + auth rules
└── .github/workflows/
    └── azure-static-web-apps.yml
```

## To deploy

See **[DEPLOY.md](./DEPLOY.md)** — step-by-step Azure setup, takes ~30–45 min the first time.

## Auth model

- **Magic link, passwordless.** User enters their @mattel.com email → we send a one-time link → they click → JWT cookie set, signed in.
- **Email = user ID.** No usernames, no passwords. Email is the durable identity.
- **PM role** is decided dynamically each request by comparing the signed-in email to `PM_EMAIL` env var. Change PM by changing that env var (no DB migration).
- **Domain restriction:** `ALLOWED_EMAIL_DOMAIN=mattel.com` rejects non-Mattel emails at request time and at sign-in.

If you ever want to switch to Mattel SSO (Microsoft + Okta), see [IT-REQUEST.md](./IT-REQUEST.md).

## Data model

**users** container (partition key `/id`, id = lowercased email)
```json
{ "id": "sarah@mattel.com", "email": "sarah@mattel.com", "displayName": "Sarah Chen", "initials": "SC", "title": "Senior UX Designer", "role": "member" }
```

**projects** container (partition key `/ownerId`, ownerId = lowercased email)
```json
{
  "id": "p_abc123",
  "ownerId": "sarah@mattel.com",
  "name": "Customer Portal Redesign",
  "description": "...",
  "status": "On Track",
  "progress": 75,
  "notes": [
    { "id": "n_1", "author": "Keane Phan", "authorId": "keane.phan@mattel.com", "date": "2026-05-30", "body": "Good progress." }
  ]
}
```

**magic_links** container (partition key `/id`, id = sha256 hash of raw token, auto-expires via Cosmos TTL)
```json
{ "id": "abc123hash", "email": "sarah@mattel.com", "used": false, "expiresAt": "2026-06-01T15:30:00Z", "ttl": 1500 }
```

## Local development (optional)

If you want to iterate locally before deploying:
1. Install the [Azure Functions Core Tools](https://learn.microsoft.com/azure/azure-functions/functions-run-local) and [SWA CLI](https://azure.github.io/static-web-apps-cli/).
2. Copy `api/local.settings.json.example` → `api/local.settings.json` and fill in your Cosmos DB credentials.
3. Run `swa start frontend --api-location api` from the `azure-app/` directory.
4. Open http://localhost:4280. SWA CLI mocks the auth — visit `http://localhost:4280/.auth/login/aad` and supply a fake user.

## Weekly digest

Every Monday at 09:00 UTC, GitHub Actions fires `/api/digest/run` which emails the PM a summary:
- Stats: total projects · on track · at risk · delayed
- "Needs your attention" table: at risk + delayed + High priority that aren't on track
- One-click link to the Team Dashboard

Schedule is in [.github/workflows/digest-weekly.yml](./.github/workflows/digest-weekly.yml). To disable temporarily, just delete or rename that file (and re-add to restore).

## Next steps to consider

- Switch auth to Mattel Azure AD (Microsoft Entra) — see [IT-REQUEST.md](./IT-REQUEST.md)
- Multi-PM support (comma-separated PM_EMAILS env var)
- @-mentions in PM notes that email the member
- Project tags / quarters / OKR linking
- CSV/Excel export of summary
