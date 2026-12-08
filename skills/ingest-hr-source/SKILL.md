---
name: ingest-hr-source
description: Code a human rights report, press release, written testimony or oral testimony transcript into the Evidence Desk database in one shot, through its MCP. Use when asked to ingest, code, upload or add a source, link or PDF, or to process the upload queue.
---

# Ingest a human rights source

Goal: one source in, one `ingest_batch` call out. Extract what the source supports, leave gaps empty rather than guessing, and flag every doubt for the reviewer.

## Steps

1. **Get the text.** A link: fetch the page. A PDF in the chat: read it. The upload queue: `list_upload_queue`, then `get_queued_source`. Keep the full text: you pass it as `source.text` so quotes can be verified.
2. **Call `get_vocabulary`.** Use only those act types and roles.
3. **List every named person, group, unit and place.** For each person or group, call `find_actor`. If a match is clearly the same actor, use its `existing_id`. If unsure, create a new actor and add a flag.
4. **Code** (rules below), then call `ingest_batch` once.
5. **Report back** in two or three lines: counts, the batch link (`/batches/<id>`), and any warnings the tool returned.

## Coding rules

**Events.** An event is one incident bounded in time and place: "M23 killings in Katindo, 22-23 Feb 2025". A report covering months and towns gives several events. Do not make one giant event.

**Acts.** One act per distinct thing done to a victim or group of victims, at one time and place. "Fighters shot 7 people near Katindo camp" is one act with a group victim of 7. If the source names each victim, create one act per victim only when details differ (date, place, perpetrator); otherwise one act with each named person as a victim.

**Act types.** Pick the most specific code: `summary_execution` over `killing` when the source says people in custody or at close range were shot. Use `other` only when nothing fits, and say what it was in `description`.

**Actors.**
- `kind`: `person` (one named or described individual), `group` (unnamed civilians, "residents of Kasika"), `armed_group` (M23), `state_force` (FARDC, police), `institution`, `unknown`.
- Unnamed victims: one group actor per act, named descriptively ("Civilians shot near Katindo camp"), with `count_min` (the "at least" figure), `count_max` if a ceiling is given, `identified_count` if the source says how many were identified.
- Perpetrators: the most precise level the source supports. "M23 fighters" is an `armed_group` actor named "M23". A named commander is a `person` with role `commander`.
- Witnesses and the people who spoke to the researchers: role `witness`, as group actors unless named. Never invent names.
- Victims who may be at risk: set `sensitive: true`, and give a `pseudonym` if the source uses one.

**Dates.** `date_text` always holds the source's own words. `date_start` and `date_end` are ISO, partial allowed ("2025-02"). `date_precision`: `day` only if the day is certain; "early March" is `approx` with `date_start` "2025-03".

**Places.** Smallest place first, with `parent_ref` up to the city or province: Katindo camp → Goma → North Kivu.

**Confidence.** `confirmed` when the source says it confirmed, verified, geolocated or saw it. `credible` for "credible reports", consistent accounts by several witnesses. `alleged` for single, unverified claims or "reportedly".

**Evidence.** Every act needs at least one quote: exact words copied from the source, short (one to three sentences), with `locator` (page or paragraph) when known and `evidence_kind`:
- `eyewitness`, `victim`, `relative`: a quoted or paraphrased first-hand account
- `medical`: medical workers, autopsies, wound descriptions
- `video`, `photo`: verified or geolocated media
- `document`: official documents, lists, orders
- `secondary`: the organisation's own summary or claims from others
Never paraphrase inside `quote`. The tool warns when a quote is not found verbatim.

**Responses.** Complaints filed, letters sent to the accused, denials, investigations announced: `responses` on the event. "HRW wrote to the AFC spokesperson and got no reply" is a response.

**Flags.** Add a flag for every judgement call: a possible duplicate, an ambiguous date, perpetrators named only by uniform, numbers that conflict inside the source.

## Oral testimonies

A recording needs a transcript first. Code from the transcript, set `source.kind` to `oral_testimony`, and use timestamps as `locator`.
