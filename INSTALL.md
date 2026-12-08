# Installing Evidence Desk

This guide is for organisations that want their own copy, with their data in their own Cloudflare account. You do not need to be a developer. You can also give this page to Claude in Chrome and ask it to do the steps with you.

You need:
- A GitHub account (free)
- A Cloudflare account on the Workers Paid plan ($5 a month)
- A Claude API key from console.anthropic.com, with a monthly spend limit
- A domain or subdomain for the workspace, for example `evidence.yourngo.org`, managed in Cloudflare

## 1. Deploy

1. Click the **Deploy to Cloudflare** button in the README.
2. Sign in to Cloudflare and GitHub when asked. Cloudflare copies the code into your GitHub account and creates the database, the file storage and the job queue.
3. Wait for the first build to finish (two or three minutes).

## 2. Add your domain

In the Cloudflare dashboard: **Workers & Pages → evidencedesk → Settings → Domains & Routes → Add → Custom domain**, and enter your subdomain.

The workers.dev address stays switched off on purpose: it would bypass the sign-in.

## 3. Switch on the sign-in lock (Cloudflare Access)

1. **Zero Trust → Access → Applications → Add an application → Self-hosted.**
2. Application domain: your subdomain. Session duration: 24 hours.
3. Add a policy **Allow**, rule **Emails**, and list the people who may use the workspace. Login method: one-time PIN by email (or your organisation's Google or Microsoft sign-in).
4. Add a second policy, **Bypass**, for the path `/api/v1/*` only if you will connect other software with API keys.
5. Save, then copy two values: your **team domain** (Zero Trust → Settings → Custom pages, it looks like `https://yourteam.cloudflareaccess.com`) and the application's **Audience (AUD) tag** (on the application's Overview).

Access is free for up to 50 users.

## 4. Settings

In **Workers & Pages → evidencedesk → Settings → Variables and Secrets**, add:

| Name | Type | Value |
|---|---|---|
| `ACCESS_TEAM_DOMAIN` | Text | your team domain, e.g. `https://yourteam.cloudflareaccess.com` |
| `ACCESS_AUD` | Text | the application's Audience tag |
| `ADMIN_EMAILS` | Text | emails of the people who approve batches and manage API keys, separated by commas |
| `ORG_NAME` | Text | your organisation's name |
| `ANTHROPIC_API_KEY` | **Secret** | your Claude API key |

Optional: `CODER_MODEL` (default `claude-opus-5-5`), `AUTO_CODE` (`false` to code hand-ins only on request).

Until `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are set, the workspace refuses everyone. That is deliberate.

## 5. Check

Open your subdomain. You should get the Access sign-in, then the workspace. Open **Admin** to check that every setting shows as set.

## Updates

Updates to the code are published on the `stable` branch of the original repository. Your copy can follow them automatically (see `.github/workflows/update.yml` once it is added), and the database updates itself on the first request after a new version. Your records, files and settings are never touched by an update.

## Data and AI

- Records and files are stored only in your Cloudflare account.
- When a source is coded, or a case is checked or analysed, its text is sent to the Claude API. Under Anthropic's commercial terms, API data is not used to train models; check the current terms and whether you need zero data retention before handing in confidential testimonies.
- Never hand in material that could put a witness at risk unless your organisation has decided this storage and processing is acceptable for it.
- Set a monthly spend limit in the Anthropic console.
