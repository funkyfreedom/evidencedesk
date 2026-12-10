# Running Evidence Desk somewhere else

Evidence Desk runs on Cloudflare today. The code is arranged so that it can run elsewhere, because only two small files know about Cloudflare.

## What the app needs from a host

Four things, written down as contracts in `src/platform.ts`:

| Need | Contract | Cloudflare edition | A run-it-yourself edition would use |
|---|---|---|---|
| A database | `Database`: SQLite through prepared statements, with all-or-nothing batches | D1 | a SQLite file |
| A place for files | `FileStore`: get, head, put, delete, list | R2 | a folder on disk |
| Background jobs | `JobQueue`: send a job, then hand it back to `app.job()` | Queues | a worker loop reading the `jobs` table |
| Sign-in | `SignIn`: the email behind a request, or a refusal | Cloudflare Access | its own accounts, or a sign-in service in front |

A fifth thing is optional: `Scan`, the model behind the pre-check. It takes a text and returns how likely it is that the text tries to give orders to an AI. The Cloudflare edition uses Clef on Workers AI. Another host can supply any small model that answers the same question, or leave it out, and the app then runs without a pre-check.

The host also passes the settings (`ORG_NAME`, `ADMIN_EMAILS`, the `AI_*` and `SECURE_AI_*` values) as plain text values. Keys must come from the host's secret store or environment, never from the database, so they stay out of backups and exports.

## The two Cloudflare files

- `src/cloudflare.ts` (17 lines): receives web requests and queue messages and passes them to the app.
- `src/cloudflare-access.ts` (49 lines): checks the signed token Cloudflare Access adds to each request.

Everything else is written against the contracts and standard web interfaces (`fetch`, `Request`, `Response`, Web Crypto, compression streams), which Node 20 and later, Bun and Deno also provide.

## How this is kept true

`sh tests/portable.sh` runs two checks before each release:

1. Every file except the two above compiles against standard web types only, with no Cloudflare types present.
2. No Cloudflare-only name appears outside those two files.

## What a new edition has to supply

1. An entry file like `src/cloudflare.ts` that builds the four things and calls `app.fetch(request, host)` and `app.job(host, job, attempt)`.
2. `app.job` returns `done` or `retry`. On `retry`, run the job again after about 30 seconds, three attempts at most, one job at a time.
3. The migrations in `/migrations` are plain SQL and apply themselves on the first request. They are imported as text, so the build needs a text loader for `.sql` files.
4. Search uses SQLite's FTS5, so the SQLite build must include it.
5. Sign-in. This is the part that needs the most care, and it should be reviewed by someone independent before real casework relies on it.

## What is not done yet

- No run-it-yourself edition exists yet. This file describes the seam it will use.
- Some texts in the app still name Cloudflare (the install hints on the Admin page, and the note about Cloudflare's backups next to the kill switch). A second edition needs its own wording there.
- The PDF reader and the AI calls have only been run on Cloudflare and in local development.
