# Changelog

Evidence Desk is in beta, at concept stage. Each release below is a named snapshot of the code that you can install or stay on.

## 0.20 beta (12 December 2026)

- **A faster way to read long documents, to try.** Set `AI_PARTS` to 7 or more (16 at most) and a document over about 24,000 characters is read in parts of about 16,000, all at the same time, instead of up to 6 parts of about 25,000. Each part is then also shown the lines just before and after it, for context only, so a name or an incident that crosses a cut is still understood. Without the setting, nothing changes. A new test checks that the parts always join back into the exact original, with every cut at the end of a paragraph, a line or a sentence.

## 0.19 beta (11 December 2026)

- **The AI starts reading at hand-in.** No more second click. Set `AUTO_CODE` to `false` to go back to pressing "Let the AI read it". A member's daily limit still applies.
- **Check a draft one event at a time**, with Previous, Next and "Show all".
- **How it works** on Home: the 7 steps at a glance, open in an empty workspace and folded afterwards, with a link to the one-minute video.

## 0.18 beta (11 December 2026)

- **Simpler screens.** Home opens with three next steps (hand in, check the AI's drafts, open your cases). Handing in asks for four things, with the rest under "More details". Event, case and admin pages use tabs. The menu is shorter, with Law, Admin, Account and Help under "More". Plain words: "document", "Let the AI read it", "Check the AI's draft". On phones, wide tables scroll sideways.

## 0.17 beta (11 December 2026)

- **An AI for each document.** With two AIs set up, you choose one when you hand in a document: the secure AI unless you pick the powerful one, which confirms it is public material or for training. Anyone can change it later from the queue or the case page; moving a document to the powerful AI asks for the same confirmation. Anything that reads several documents (coding in a case, a case narrative, a legal analysis, a submission, grouping) uses the secure AI as soon as one of them is set to secure. Documents handed in before this follow the old workspace setting, which an administrator can change under Admin, AI. Every choice is in the activity log. The API takes `ai: "powerful"` with `public: true`.
- **Members.** Administrators invite people by email under Admin, Members, as members or administrators, with an optional last day of access. They can make someone an administrator, suspend or restore them, or remove them. Removing someone ends their access only: what they handed in, approved or wrote stays, and the activity log keeps their name. The first invitation turns on "invited people only", so anyone else who signs in is politely refused. Members have a daily limit (20 hand-ins and 20 AI jobs by default; 0 for none); administrators have none. The owners named in `ADMIN_EMAILS` always get in and can't be changed from inside the app. The kill switch can also suspend every invited person.
- **Your account.** Everyone has an Account page: name, role, access, what's left today, what they did recently, and sign out.
- **A Safety menu** in the header replaces the AI button and the red kill switch button: it shows the AIs and holds the kill switch, one click further away.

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
