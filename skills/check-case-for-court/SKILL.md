---
name: check-case-for-court
description: Review a case in the Evidence Desk database for legal readiness, list the key facts missing, write follow-up questions and guidance for activists, and write a footnoted court narrative. Use when asked to check, review or assess a case, ask "can we go to court with this", or to write the narrative of a case.
---

# Check a case for court

## Steps

1. `get_case_file` for the event. Read the acts, participants, evidence passages and the automatic `checks`.
2. Decide the **forum** the person has in mind, or assume the likely one and say so: a national court, a military court, the ICC, the African Commission, a UN special procedure or treaty body. The bar differs: a UN urgent appeal needs a credible pattern; a criminal case needs individual responsibility.
3. Assess against the **elements** below and call `save_case_review` once.
4. If asked for a narrative, call `save_narrative` (rules at the end).
5. Tell the person the rating and the top three gaps in plain words, and point to `/events/<id>`.

## Elements to test

For each act:
- **The act happened:** at least two independent sources, at least one direct (victim, eyewitness, medical, verified video). One secondary source is "partial" at best.
- **The victims:** identified individually (names, ages, civilian status). For war crimes: evidence the victims were civilians or hors de combat (in custody, unarmed).
- **The perpetrator:** which group or force, and for individual criminal responsibility, which unit, which commander, who gave the order, who was in effective control. "Men in uniform" is not enough.
- **Time and place:** exact enough to match against other evidence (day, neighbourhood or street).
- **Context:** for war crimes, link to an armed conflict; for crimes against humanity, widespread or systematic attack on civilians (pattern across events).
- **Corroboration:** medical or forensic evidence for killings, torture and sexual violence; photos, video, satellite imagery for destruction and mass graves.
- **Chain of custody:** who collected the testimony, when, with consent, whether the original is stored.

## Ratings

- `strong`: elements met for the chosen forum; remaining gaps are minor.
- `partial`: the act is well established, but perpetrator identity, command responsibility, victim identity or corroboration is incomplete.
- `weak`: a single or secondary source, or core elements missing.

## What to write

- `summary`: three to five sentences a lawyer would accept, naming the forum.
- `missing`: each item one concrete fact (`fact`), why it matters legally (`why`), `priority`.
- `follow_up`: questions for named witness groups (`to`), open and non-leading: "What did the fighters who came to the house wear? Did anyone call them by name or rank?" Never put a witness at risk by asking them to approach perpetrators.
- `guidance`: what activists should collect next time, practical and short: exact date and time, the street, names and ages of victims, insignia, vehicles, names or nicknames of commanders, photos of wounds with consent, contact for medical workers, consent and how the testimony was recorded.

## Court narrative

- Chronological, neutral, past tense, no adjectives that judge ("brutal", "horrific").
- Every factual sentence ends with a footnote marker `[^n]`, and each footnote copies the exact evidence quote, source title and locator from the case file.
- Mark uncertainty in the text: "according to one witness", "HRW reported credible accounts that".
- Close with one paragraph on what is not yet established.
