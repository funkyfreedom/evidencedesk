# Changelog

Evidence Desk is in beta, at concept stage. Each release below is a named snapshot of the code that you can install or stay on.

## 0.16 beta (10 December 2026)

- **Two AIs and a switch.** Set up a second AI for sensitive material, with its own key (`SECURE_AI_*`). A button next to the kill switch shows which one is in use. An administrator switches under Admin, AI. With two set up, the secure AI is used until someone chooses otherwise. `AI_LOCK=secure` removes the switch and the main AI for good. Every switch is in the activity log.
- **A pre-check on every source.** Before a source goes to the AI, a small decision model in your own Cloudflare account (Clef, on Workers AI) reads it for text written to give orders to an AI. A source that passes shows “Pre-check passed”. One that doesn't is held, and an administrator reads the passage and decides. `PRECHECK=off` switches it off.
- Long words in tables now wrap on phones.
- **Ready to be ported.** The code now talks to its host through four small contracts (database, files, jobs, sign-in), and only two files know about Cloudflare. Nothing changes for people using it. See `PORTING.md`. A run-it-yourself edition is planned and does not exist yet.

## 0.15 beta (10 December 2026)

The first named release. It gathers everything built so far.

**What Evidence Desk does in this release**

- **Hand in** testimonies, transcripts, reports and links, as PDF, Word, text or photos. Each file gets a SHA-256 fingerprint, and you record consent and how the material reached you.
- **Code with AI.** The AI of your choice proposes events, acts, people, roles, dates, places and the exact quotes behind each fact. Everything lands as a draft, and a person approves it item by item.
- **Quote checks.** Every quote is checked word for word against the source, including the text of PDFs.
- **Cases.** Group events into cases by hand, or let the AI propose a grouping that you check and adjust.
- **See the case.** A who-did-what-to-whom map, a timeline, a narrative with a footnote on every sentence, and a list of what is missing with questions for the next witness.
- **Legal analysis** for an event or a whole case, element by element, quoting treaty articles.
- **Law library.** 24 instruments ship with the software, article by article, each with its source shown: the UN human rights treaties, the Geneva Conventions and their Additional Protocols, the statutes of the ICC, ICTY and ICTR, and the African and American regional instruments. You choose which ones apply, per workspace or per case.
- **Draft submissions (new).** For a case, the AI drafts a communication to the African Commission, an individual communication to the UN Human Rights Committee, or a general brief for a lawyer, as a Word file. It asks the questions the testimonies can't answer, such as what was tried inside the country, and lists every open point. A lawyer checks and finishes it.
- **Long reports are read in parts at the same time (new)**, with live progress in a status bar.
- **Case export** as one ZIP for a lawyer: the approved record, the original sources, their fingerprints and the activity log.
- **Safety.** Runs in your own Cloudflare account behind Cloudflare Access. Optional two-person rule for approvals. Merge and un-merge duplicate people. A kill switch that deletes everything.
- **Public demo** with two example cases, read-only.

**Know before you use it**

- This is a beta. It has been tested on public material only.
- Coding, narratives, legal analyses and submissions are drafts for a person to check. Nothing here is legal advice.
- For sensitive testimonies, use a model on a server your organisation controls. See the security page.
- The law library does not record which States have ratified what, and holds no domestic law or case law beyond the decisions you hand in.

**Earlier steps, now part of this release**

- 0.14: long sources read in parts, live progress.
- 0.13: status bar for background work, consistency test and the leftovers it found.
- 0.12: law library with 23 instruments.
- 0.11: built-in law library, first instrument.
- 0.10: PDF quote checks, merge duplicates, two-person rule, case export, demo mode.
- 0.9: security hardening, approved-only record, integrity and consent.
