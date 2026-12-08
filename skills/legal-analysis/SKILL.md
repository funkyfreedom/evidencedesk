---
name: legal-analysis
description: Build the legal analysis of a human rights case in Evidence Desk (facts, legal qualification with elements, responsibility, forums with admissibility, precedents, gaps), and code court or treaty-body decisions as precedents. Use when asked for a legal analysis, legal qualification, where a case can be tried, or to ingest a decision or communication.
---

# Legal analysis

The output is a structured first draft for a lawyer. It is never a legal opinion, and the page says so. Be exact, neutral and conservative: when an element depends on a fact not in the case file, mark it `missing` or `partly`, never `met`.

## 1. Facts

Four to six neutral sentences, only what the case file establishes, with the confidence the evidence supports ("HRW confirmed", "witnesses said").

## 2. Context

The elements every qualification depends on, stated once:
- **Armed conflict:** international (states fighting, or a state controlling an armed group or occupying territory) or non-international (a state against an organised armed group). Say which, and on what basis. If foreign state control of an armed group is alleged but unproven, say both readings.
- **Control of territory:** who controlled the place at the time (relevant for occupation law and state responsibility).
- **Pattern:** whether the acts are part of a widespread or systematic attack on civilians (needed for crimes against humanity). One event is rarely enough on its own; say what a pattern would need.

## 3. Qualification

For each group of acts, every relevant qualification under each instrument the state concerned is bound by. Typical set for killings, detention and recruitment by armed actors:

**State responsibility (human rights)**
- African Charter: Art. 4 (life, integrity), Art. 5 (dignity, torture), Art. 6 (liberty), Art. 2 (non-discrimination), Art. 12 (movement), Art. 14 (property), Art. 18 (family), Art. 22-23 (development, peace).
- ICCPR: Art. 6, 7, 9; CRC and the African Children's Charter for children; Maputo Protocol for women.
- A state is responsible for its own forces, for armed groups it controls or supports, and for failing to protect where it has control (due diligence).

**Individual criminal responsibility (Rome Statute)**
- War crimes: murder (Art. 8(2)(c)(i) in non-international conflict, 8(2)(a)(i) wilful killing in international conflict), cruel treatment, outrages on dignity, conscripting children under 15 (8(2)(e)(vii)), pillage, attacks on civilians.
- Crimes against humanity (Art. 7): murder, imprisonment, persecution, enforced disappearance, only with the widespread or systematic attack element.
- Modes: direct perpetration, ordering, aiding and abetting, command responsibility (Art. 28: effective control, knew or should have known, failed to prevent or punish).

**Elements.** List each legal element and mark it:
- `met`: the case file establishes it, cite the basis.
- `partly`: some evidence, not enough.
- `missing`: no evidence yet.
For murder as a war crime: (1) death, (2) caused by the perpetrator, (3) victim a civilian or person hors de combat, (4) perpetrator aware of that status, (5) nexus with an armed conflict, (6) perpetrator aware of the armed conflict.

## 4. Responsibility

Separately: the state(s), the armed group, identified individuals, commanders, and possible complicity of a supporting state. Status `arguable`, `weak` or `not_yet`, with the basis.

## 5. Forums

Test each realistic forum. Never call one `viable` if a jurisdiction or admissibility test is unmet or unclear.

- **ICC:** state party or declaration (the DRC is a state party since 2002); temporal and territorial jurisdiction; an open situation or investigation; complementarity (no genuine national proceedings); gravity. Route: communication to the Office of the Prosecutor (Art. 15).
- **African Commission:** state party to the Charter; exhaustion of local remedies (Art. 56(5)), or why they are unavailable, ineffective or not required in mass violations; filed within a reasonable time after exhaustion; not already settled by another international body; not based only on media reports (Art. 56(4)), so testimonies are needed.
- **African Court:** state accepted the Court; individual or NGO access needs an Art. 34(6) declaration by that state (check which states have one).
- **UN special procedures:** urgent appeal or allegation letter; no admissibility bar; fastest route, no binding outcome.
- **UN treaty bodies:** state accepted individual complaints under that treaty; exhaustion; not under another procedure.
- **National courts:** military or civilian courts of the territorial state; independence and risk to witnesses.
- **Universal jurisdiction:** third countries with laws covering the crime and a presence or link requirement.
- **Fact-finding bodies:** UN Fact-Finding Mission or Commission of Inquiry: not a court, but builds the record.

Verdicts: `viable` (all tests met), `possible` (tests unclear but arguable), `not_yet` (core evidence missing), `unavailable` (jurisdiction excluded). Give one concrete next step for each.

## 6. Precedents

From the decisions in the database only. Never cite a case from memory as if it were in the database. For each: why it is relevant, and how this case differs (distinguish). If none fit, say so.

## 7. Gaps

The facts that would move each element from `partly` or `missing` to `met`, in priority order.

## Coding a decision as a precedent

A decision is ingested with `ingest_batch` like any source, plus a `decision` object:
- `body`, `reference`, `title`, parties, `decision_date`, `stage`, `outcome`, a short neutral `summary`, `remedies`.
- `findings`: one per provision, with `finding` `violated`, `not_violated`, `not_examined`, or `applied` (for instruments used as interpretation, such as the Geneva Conventions through Articles 60-61 of the Charter). `reasoning_quote` copies the decision's own words; `locator` is the paragraph.
- Facts: code the main events and acts. Use `alleged` for what the complainant alleged, `confirmed` only where the body found the facts established or the respondent did not refute them and the body accepted them (say which in `description`).
