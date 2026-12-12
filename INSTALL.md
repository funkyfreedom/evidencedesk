# Installing Evidence Desk

This guide is for organisations that want their own copy, with their data in their own Cloudflare account. You do not need to be a developer. You can also give this page to an AI assistant that can use your browser and ask it to do the steps with you.

You need:
- A GitHub account (free)
- A Cloudflare account on the Workers Paid plan ($5 a month)
- An API key from an AI provider, with a monthly spend limit (see [Choosing an AI](#choosing-an-ai))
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
| `AI_PROVIDER` | Text | `anthropic`, `openai`, `gemini`, `mistral`, `openrouter` or `custom` |
| `AI_MODEL` | Text | the model name your provider gives you (optional for `anthropic`) |
| `AI_API_KEY` | **Secret** | your AI provider's API key |

Optional: `AI_BASE_URL` (needed for `custom`), `AI_MAX_TOKENS`, `AI_SPLIT` (`off` to read long sources in one go instead of in parts; slower, for when you want one single reading), `AI_PARTS` (the most parts a long source is read in at the same time, 2 to 16; 6 unless set. From 7 up, parts are smaller, about 16,000 characters instead of 25,000, so the wait is shorter, and each part is shown the lines just before and after it for context. Compare a draft both ways on one of your own reports before keeping a higher value), `AI_STREAM` (`off` if your AI provider has trouble with live answers; the status bar then shows no running count), `AUTO_CODE` (`false` to stop the AI from reading each hand-in as soon as it arrives; a person then presses "Let the AI read it"). `SECOND_REVIEWER` (`true` switches on the two-person rule: the person who handed a source in can't approve its draft, so a second administrator has to).

## Choosing an AI

Evidence Desk works with any AI that has an API. It speaks the two common dialects: Anthropic's, and the OpenAI-style one that most other providers copy.

| Provider | `AI_PROVIDER` | `AI_MODEL` | Notes |
|---|---|---|---|
| Anthropic (Claude) | `anthropic` | optional | Reads PDFs, Word, text and images |
| OpenAI | `openai` | required | Reads PDFs, Word, text and images |
| Google Gemini | `gemini` | required | Uses Google's OpenAI-compatible API |
| Mistral | `mistral` | required | |
| OpenRouter (many models, one key) | `openrouter` | required, e.g. `vendor/model-name` | |
| Anything else OpenAI-compatible: Groq, DeepSeek, Together, or a model on your own server with Ollama, vLLM or LM Studio | `custom` | required | Set `AI_BASE_URL`, e.g. `https://your-server/v1`. A server with no key: set `AI_API_KEY` to `none` |

### Two AIs and a switch

You can set up a second AI for sensitive material, with its own key, next to the main one. A typical pair: a frontier model as the main AI for public and training material, and an open model on a server your organisation controls, or with a provider it trusts, as the secure AI.

| Name | Type | Value |
|---|---|---|
| `SECURE_AI_PROVIDER` | Text | `custom`, or one of the names in the table above |
| `SECURE_AI_BASE_URL` | Text | the address of the API, for `custom`, e.g. `https://your-server/v1` |
| `SECURE_AI_MODEL` | Text | the model name |
| `SECURE_AI_API_KEY` | **Secret** | the key for that AI |

Once both are set up, everyone chooses an AI for each document they hand in. The secure AI is selected unless they pick the main one, which confirms the document is public or training material, and the choice can be changed later from the queue or the case page. Anything that reads several documents (a case narrative, a legal analysis, a submission) uses the secure AI as soon as one of them is set to secure. Every choice is written to the activity log, and every draft records which AI wrote it. Through the API, send `ai: "powerful"` with `public: true` to choose the main AI; anything else is secure. Keys stay in your host's secret store: the app never shows them and never writes them to the database.

### Members

Under Admin, Members, invite people by email. The first invitation turns on "invited people only": the people on that list and the owners in `ADMIN_EMAILS` get in, and nobody else. For this to work, Cloudflare Access must let invited people reach the sign-in: the simplest set-up is an Access policy that lets anyone sign in with a one-time code by email, so the app's list decides who gets in. Removing someone ends their access only; what they made stays.

For a workspace that holds sensitive casework, add `AI_LOCK` with the value `secure`. The choice disappears and the main AI is never used.

“Secure” is your organisation's judgement. The app can't check who runs that AI or what they keep.

### The pre-check

Before a source goes to the AI you chose, a small decision model reads it and answers one question: does this text try to give orders to an AI? It runs on Workers AI in your own Cloudflare account (the model is Cloudflare's Clef), so the source goes to no other company for it, and it costs a fraction of a cent per report.

- A source that passes shows “Pre-check passed”.
- A source that probably carries such text is **held**. It isn't sent to the AI. An administrator sees the passage, and either deletes the source or sends it on with “I've read it. Code it anyway”. Both are logged.
- Images and scans without a text layer can't be read by the pre-check and show “Not pre-checked”.

It needs no setting. To switch it off, add `PRECHECK` with the value `off`. If you installed before release 0.16, your next deploy adds the Workers AI binding by itself.

It is a first look. It can miss a cleverly hidden line and it can flag an innocent one, so the rule stays the same: the AI only writes drafts, and a person approves each one.

Some providers can't read PDF files directly. If coding a PDF fails with that message, hand in a Word or text version, or paste the text.

The coding is demanding: one call turns a long report into dozens of linked records. Use your provider's strongest model, and check the first few batches closely before you trust a cheaper one. Older settings (`ANTHROPIC_API_KEY`, `CODER_MODEL`) still work.

Until `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are set, the workspace refuses everyone. That is deliberate.

## 5. Check

Open your subdomain. You should get the Access sign-in, then the workspace. Open **Admin** to check that every setting shows as set.

## Updates

Updates to the code are published on the `stable` branch of the original repository. Your copy can follow them automatically (see `.github/workflows/update.yml` once it is added), and the database updates itself on the first request after a new version. Your records, files and settings are never touched by an update.

## Data and AI

- Records and files are stored only in your Cloudflare account.
- When a source is coded, or a case is checked or analysed, its text is sent to the AI provider you chose. Read that provider's terms before handing in confidential testimonies: whether it trains on API data, how long it keeps it, and whether it offers zero data retention. For the most sensitive material, run a model on a server you control (`custom`).
- Never hand in material that could put a witness at risk unless your organisation has decided this storage and processing is acceptable for it.
- Set a monthly spend limit with your AI provider.
