# Evidence Desk

Human rights documentation for small teams. Hand in a testimony, a report or a decision, and an AI codes it into events, acts, victims and perpetrators, with every fact tied to the sentence it came from. Then check what is missing for court, and see the whole case as a narrative, a timeline and a map of who did what to whom.

Website: [evidencedesk.org](https://evidencedesk.org) · [Try the demo](https://demo.evidencedesk.org) · [Methodology](https://evidencedesk.org/methodology/) · [Security](https://evidencedesk.org/security/)

## What it does

1. **Hand in.** Upload a PDF, paste a link or text, or send it from other software through the API. The AI reads it and codes it in one go: events, acts, people and groups, dates, places, and the exact passages as evidence. Everything lands as a draft for a person to review.
2. **Check.** Automatic checks flag what is missing (no named perpetrator, a single source, no medical evidence, vague dates). The AI adds a legal reading: the qualification of each act with its elements, who may be responsible, the forums where the case could go and their admissibility tests, precedents from your own database, the questions to go back with, and guidance for the next testimonies.
3. **Trust it.** Every source gets a SHA-256 fingerprint at hand-in. Every quote shows whether it matches the source word for word, PDFs included. Duplicate people can be merged with a logged reason. An optional two-person rule keeps the person who handed a source in from approving it. A case exports as one ZIP with the originals, fingerprints and activity log.
4. **See.** Each case has a footnoted narrative, a timeline and a who-did-what-to-whom map. It all prints to PDF.
5. **Draft the submission.** For a case, the AI drafts a communication to the African Commission, an individual communication to the UN Human Rights Committee, or a general brief for a lawyer: facts with a footnote on every sentence, admissibility, violations with the treaty text, remedies and the list of evidence. It asks a few questions the testimonies can't answer (what was tried inside the country, consent) and lists what is still open. Download it as a Word file. A lawyer checks and finishes it.

It also stores decisions of courts and treaty bodies (for example African Commission communications) as precedents, with their findings article by article.

## How it is built

- Runs entirely on your own Cloudflare account: Workers, a D1 database, R2 file storage and a Queue. No server to look after.
- An AI of your choice does the reading and the legal analysis: Anthropic, OpenAI, Gemini, Mistral, OpenRouter, or any OpenAI-compatible API, including a model on your own server. Your key is stored as a Cloudflare secret.
- The data model is act-centred, inspired by the HURIDOCS events methodology ("who did what to whom"), simplified: events group acts; people and groups take part in acts with a role (victim, perpetrator, commander, witness); evidence links each claim to a source passage.

## Install

The short version: click the button, sign in to GitHub and Cloudflare, add your AI provider's key, switch on the sign-in lock. About 20 minutes.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/funkyfreedom/evidencedesk)

Then follow [INSTALL.md](INSTALL.md). It is written for people who are not developers, and for their AI assistant, if they ask it to do the install for them.

## Security in short

- Nobody reaches the workspace without signing in through Cloudflare Access, and the app checks the signed token Access issues on every request.
- The workers.dev address is switched off, so there is no back door around the sign-in.
- Your records and files stay in your own Cloudflare account. Testimonies are sent to your AI provider only when they are coded or analysed. Read [INSTALL.md](INSTALL.md#data-and-ai) before handing in confidential testimonies.

## Licence

Free and open source under the [MIT licence](LICENSE).

## Status

Concept stage, in beta. The coding, legal analysis, narratives and draft submissions are drafts for a person to check, and the legal analysis is never legal advice.
