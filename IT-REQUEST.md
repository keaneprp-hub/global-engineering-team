# Mattel IT Request — *not required for current setup*

> **Status: not needed.** The current build uses **magic-link sign-in over email** — users enter their `@mattel.com` email, receive a one-time sign-in link, and click it to sign in. No Microsoft Entra (Azure AD) app registration is required, so no IT ticket.

This file is kept as a template **in case you ever want to switch from magic links to Mattel SSO** (which would let users sign in with their normal Mattel password / Okta Verify MFA instead of receiving an email link).

---

## When you'd want this

- You want users to sign in with their normal Mattel credentials (Microsoft + Okta), not a magic-link email.
- You want admin-level control and audit logs in Mattel's Entra tenant.
- You're scaling beyond one small team and need IT to formally own the app.

## What to ask IT for

Open a ticket to **Mattel IT / Identity / Cloud Services** with this text:

---

**Subject:** Azure AD app registration request — Global Engineering Team (internal project tracker)

I'm running a small internal web app on Azure Static Web Apps in my own Azure subscription. I'd like to switch sign-in from magic links to Mattel SSO. Please create:

1. App registration in the Mattel Microsoft Entra tenant:
   - **Name:** `Global Engineering Team-Internal`
   - **Account types:** This organizational directory only (single tenant)
   - **Redirect URI (Web):** `https://<MY-SWA>.azurestaticapps.net/.auth/login/aad/callback`
   - **Logout URL:** `https://<MY-SWA>.azurestaticapps.net/.auth/logout`
   - **ID tokens:** enabled

2. **API permissions** (delegated, with admin consent):
   - Microsoft Graph → `openid`, `profile`, `email`, `User.Read`

3. **Send me:**
   - Mattel tenant ID *(not secret)*
   - Application (client) ID *(not secret)*
   - Client secret *(via secure channel)*

This app collects only employee name + email + project data they enter themselves. No PII beyond that.

---

## After IT comes back with the values — how to flip the app

1. In `azure-app/staticwebapp.config.json`, add the AAD auth provider config:
   ```json
   {
     "auth": {
       "identityProviders": {
         "azureActiveDirectory": {
           "registration": {
             "openIdIssuer": "https://login.microsoftonline.com/<MATTEL_TENANT_ID>/v2.0",
             "clientIdSettingName": "AZURE_CLIENT_ID",
             "clientSecretSettingName": "AZURE_CLIENT_SECRET"
           }
         }
       }
     },
     "routes": [
       { "route": "/api/*", "allowedRoles": ["authenticated"] },
       { "route": "/login", "rewrite": "/.auth/login/aad" },
       { "route": "/logout", "rewrite": "/.auth/logout" }
     ],
     ...
   }
   ```
2. Add 2 env vars in SWA Configuration: `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`.
3. Swap `api/shared/auth.js` to read identity from SWA's `x-ms-client-principal` header instead of the JWT cookie.
4. Update the frontend login button to call `/login` instead of submitting the email form.

Existing user records (keyed by email) keep working — both auth modes resolve to the same email-as-id.

---

## Okta Verify happens automatically

Once Mattel SSO is wired up, Okta MFA is invisible to the app:

```
"Sign in with Mattel" → login.microsoftonline.com/<MATTEL_TENANT_ID>
   → Microsoft sees @mattel.com → bounces to Mattel's federated Okta
   → Okta does password + Okta Verify
   → returns to Microsoft → returns to your app
```

Mattel already set up the Microsoft↔Okta federation. Any app that points at the Mattel tenant inherits it.
