# Deploy Global Engineering Team to Azure

This walks you from zero to a live URL in ~45 min. Everything fits in free tiers.

## Auth model (no IT ticket needed)

Sign-in uses **magic links over email** — no passwords, no Mattel IT ticket, no Okta integration required.

1. User opens the app, enters their `@mattel.com` email
2. We send a one-time sign-in link via **Resend**
3. User clicks the link in their inbox → they're signed in (JWT cookie set)
4. The link expires after 15 minutes and only works once

If they don't own the email, they can't read it, so they can't sign in. That's the security model.

---

## Prereqs

1. **Azure account** — sign up free at [azure.microsoft.com/free](https://azure.microsoft.com/free).
2. **GitHub account** — [github.com/signup](https://github.com/signup).
3. **Resend account** — [signup.sendgrid.com](https://signup.sendgrid.com). Free tier: 100 emails/day, no credit card.
4. Optional: [Git for Windows](https://git-scm.com/download/win).

---

## Step 1 — Push the code to GitHub

1. Create a new private repo at [github.com/new](https://github.com/new). Don't add a README.
2. In PowerShell:
   ```powershell
   cd "C:\Users\nusukhph\OneDrive - MATTEL INC\0_Global Engineering\00_Career Path\00_Project Management Website\azure-app"
   git init
   git add .
   git commit -m "Initial commit: Global Engineering Team scaffold"
   git branch -M main
   git remote add origin https://github.com/<your-username>/teampulse.git
   git push -u origin main
   ```

---

## Step 2 — Create Cosmos DB (the database)

1. [portal.azure.com](https://portal.azure.com) → search **"Azure Cosmos DB"** → **+ Create** → **Azure Cosmos DB for NoSQL**.
2. Fill in:
   - **Resource Group:** create new → `teampulse-rg`
   - **Account Name:** `teampulse-<yourname>` (must be globally unique)
   - **Location:** closest region (e.g. `West US 2`)
   - **Capacity mode:** **Serverless** *(cheapest)*
   - **Apply Free Tier Discount:** ✅
3. **Review + Create** → wait ~5 min.
4. Once created → **Keys** (left sidebar). Copy:
   - **URI** → this is `COSMOS_ENDPOINT`
   - **PRIMARY KEY** → this is `COSMOS_KEY`

> The app auto-creates the database + containers (`users`, `projects`, `magic_links`) on first API request — you don't need to set them up manually.

---

## Step 3 — Set up Resend (for sending sign-in emails)

1. Sign up at [resend.com](https://resend.com) — click **Sign Up** (top right). Free, no credit card.
2. Verify your email when the welcome message arrives.
3. Get an API key:
   - Left sidebar → **API Keys** → **Create API Key**
   - Name: `global-engineering-team`
   - Permission: **Full access**
   - Click **Create** and **copy the key now** — it starts with `re_` and is only shown once.
4. **Sender address:** use `onboarding@resend.dev` for now. It's Resend's free test sender that works immediately — no domain to verify. Emails will appear as from `Global Engineering Team <onboarding@resend.dev>` which is fine for internal team use.

> Later, for a polished branded sender (e.g. `noreply@geteam.mattel.com`), open Resend → **Domains** → **Add Domain** and follow their DNS-record instructions. Requires DNS access for that domain (Mattel IT, or a personal domain registrar). Not needed for first deploy.

---

## Step 4 — Create the Static Web App (hosting + API)

1. Portal → search **"Static Web Apps"** → **+ Create**.
2. Fill in:
   - **Resource Group:** `teampulse-rg`
   - **Name:** `teampulse`
   - **Plan type:** **Free**
   - **Region:** any nearby
   - **Source:** **GitHub** → sign in → pick your `teampulse` repo, branch `main`
   - **Build Presets:** **Custom**
   - **App location:** `frontend` *(or `azure-app/frontend` if you pushed the parent folder)*
   - **Api location:** `api` *(or `azure-app/api`)*
   - **Output location:** *(leave blank)*
3. **Review + Create**. Wait ~3–5 min for first deploy. Watch progress in **GitHub → Actions**.
4. When it finishes, the SWA shows a URL like `https://thankful-pebble-123abc.5.azurestaticapps.net`. **Copy that URL — you need it next step.**

---

## Step 5 — Configure environment variables

In the SWA resource → **Configuration** → **Application settings** → **+ Add** for each:

| Name | Value |
|---|---|
| `COSMOS_ENDPOINT` | URI from Step 2 |
| `COSMOS_KEY` | primary key from Step 2 |
| `COSMOS_DB` | `teampulse` |
| `JWT_SECRET` | a long random string — generate with: `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"` |
| `RESEND_API_KEY` | from Step 3 (starts with `re_`) |
| `EMAIL_FROM` | `onboarding@resend.dev` (or your verified domain sender) |
| `EMAIL_FROM_NAME` | `Global Engineering Team` *(optional)* |
| `APP_BASE_URL` | your SWA URL from Step 4 (no trailing slash, e.g. `https://thankful-pebble-123abc.5.azurestaticapps.net`) |
| `ALLOWED_EMAIL_DOMAIN` | `mattel.com` |
| `PM_EMAIL` | your @mattel.com email, lowercase |
| `DIGEST_SECRET` | another long random string (used to authorize the weekly digest endpoint). Generate same way as `JWT_SECRET`. |

**Save.** The Functions app restarts automatically (~30 sec).

> Without `APP_BASE_URL`, the sign-in link in the email would be wrong. Without `JWT_SECRET`, sessions can't be issued. Both are required.

### Step 5b — Add GitHub secrets for the weekly digest

The weekly digest emails the PM every Monday at 09:00 UTC. It runs via a GitHub Actions cron workflow ([.github/workflows/digest-weekly.yml](./.github/workflows/digest-weekly.yml)) that hits `/api/digest/run` on your SWA.

In your GitHub repo → **Settings → Secrets and variables → Actions → New repository secret**, add:

| Secret name | Value |
|---|---|
| `APP_BASE_URL` | same value as the Azure env var |
| `DIGEST_SECRET` | same value as the Azure env var |

That's it — the workflow runs automatically. You can also trigger it manually any time from **Actions → Weekly digest email → Run workflow**.

To test it right now from PowerShell:
```powershell
curl -X POST -H "X-Digest-Secret: <your-DIGEST_SECRET>" "https://<your-swa>.azurestaticapps.net/api/digest/run"
```
You should get back JSON with `ok: true` and the PM should receive an email.

---

## Step 6 — Sign in for the first time

1. Open your SWA URL.
2. Enter your `@mattel.com` email → click **Send sign-in link**.
3. Check your inbox (and spam folder) — open the email from `EMAIL_FROM`.
4. Click **Sign in to Global Engineering Team**.
5. You're redirected back, signed in. As `PM_EMAIL` you'll land on **Team Dashboard**.
6. Click your name → **Your profile** → set your display name + title → Save.

---

## Step 7 — Invite team members

There's no formal invite — just share the URL.

When teammates open it and enter their `@mattel.com` email:
- They get the same magic-link flow
- Their `users` record is auto-created on first sign-in
- They land on **My Projects** and start adding projects
- They appear on your **Team Dashboard**

---

## Optional: Custom domain (e.g. teampulse.mattel.com)

SWA resource → **Custom domains** → add the domain → add the DNS records Azure provides → Azure auto-issues SSL.

For a `.mattel.com` subdomain you'll need IT to add the DNS record. (Note: this is a small DNS request, not the auth setup — much lighter ask than an Entra app registration.)

If you change the SWA URL via a custom domain, **update `APP_BASE_URL`** so sign-in emails use the new URL.

---

## Optional: Switch to Mattel SSO later

If/when Mattel IT will give you an Entra app registration, you can switch from magic-link to Mattel SSO without losing any data:

1. Get tenant ID, client ID, client secret from IT
2. Restore the AAD config block in [staticwebapp.config.json](./staticwebapp.config.json) (see [IT-REQUEST.md](./IT-REQUEST.md) for the template)
3. Add `AZURE_CLIENT_ID` + `AZURE_CLIENT_SECRET` env vars
4. Swap `api/shared/auth.js` to read from SWA's `x-ms-client-principal` header instead of the JWT cookie

Existing user records (keyed by email) keep working.

---

## Troubleshooting

**Sign-in email never arrives.**
1. Check Resend → **Activity Feed** for delivery status (delivered / blocked / bounced).
2. Make sure `EMAIL_FROM` matches your verified sender exactly.
3. Check spam / junk folder.
4. If you get nothing in Activity Feed, the API call to Resend failed — check **SWA → Log stream** for errors.

**"That sign-in link expired" right after clicking.**
The link is valid for 15 minutes. If you wait longer, request a new one.

**"That sign-in link was already used."**
By design — each link works once. Request a new one.

**I sign in but land on My Projects instead of Team Dashboard.**
`PM_EMAIL` doesn't match the email you signed in with. Fix in **SWA → Configuration**, save, sign in fresh.

**API returns 500.**
Most often: missing env var. Check **SWA → Configuration**, then **SWA → Log stream** for the actual error.

**I want to wipe all data and start over.**
Cosmos → your account → **Data Explorer** → delete the `teampulse` database. The app recreates it on next request.
