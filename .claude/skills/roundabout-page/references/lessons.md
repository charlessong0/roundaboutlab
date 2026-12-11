# Lessons log (append-only)

Every run of the skill reads this file at the start and appends one entry at the end, newest last. Do not edit or
delete earlier entries; if a lesson turns out wrong, add a new entry that says so. (Redacting private details from an
earlier entry is allowed.) Keep each entry short: what happened, what it cost, the rule it suggests, and whether the
skill was changed (file and section). If a lesson should change the skill itself, say so in the hand-off report; the
user decides.

This file is published with the skill. Write entries in English; paraphrase what people said and never quote the
person who asked for the run or any private individual; no names, addresses or personal details. (The public export
refuses to run if a skill narrative file contains Chinese other than the term 网感.)

## Entry format

```
## <place id>, <YYYY-MM-DD>   (add "(unattended run)" if no one reviewed it)
- Result: <draft committed | too-odd | not worth a page yet> ; time <h> (intake / dossier / story / demand / model / numbers / text / QA)
- Went well: <one or two lines>
- Went wrong: <what, what it cost>
- Rule: <the reusable rule, one line>
- Skill change: <none | proposed: file §section | made: file §section>
```

## kirkland, 2026-12-06..08 (several days; the page this skill was distilled from)
- Result: live on roundaboutlab.com (through the site's release); time not logged; several days.
- Went well: hostile-auditor dossier before code; driver testimony turned into gates and then into the question;
  cause runs explained a surprising flip instead of tuning; placeholders + machine-checked claims; 3-seed averages with
  an on-screen seed closest to the mean; parallel page version B judged on a phone before replacing A.
- Went wrong: modelled only the junction with data (review found the peanut was missing and the whole
  structure was needed); an assumed one-lane
  interim layout produced a ~280 s headline that was not real; cars passed through each other, so every number changed
  when occupancy was fixed; lane choice had no behavioural reason; turn lanes timed as through lanes starved a left
  pocket; an entry-queue-only metric missed waiting inside the interchange; one-seed text contradicted the screen;
  hard-coded numbers went stale; search snippets cited as facts; a sidebar layout rejected on a phone; timing tests on
  a loaded machine.
- Rule: scope the whole structure locals mean; suspects and knockouts before the question; check overlap and lane use
  on the skeleton; never headline an unverified lane count; placeholders and claims from the first line of text.
- Skill change: this skill (`references/kirkland-case.md` has the details).

## osm-junction first test, 2026-12-08
- Result: tool written and run on Kirkland and on Woodinville NE 171st St & 133rd Ave NE.
- Went wrong: at Kirkland's 114th Ave NE / NE 85th St, OSM (data as of 2026-12-09) still maps the pre-2026 signal; only
  the peanut is a mapped ring. Kirkland's manifest coordinate for the 114th roundabout is ~330 m west of the OSM
  junction. The catalog's `lg` lists a split entry and exit as two legs and can miss a minor arm.
- Rule: check OSM's date against the opening date and the point against the junction before trusting either; count
  arms from `osm-junction`, not from the catalog.
- Skill change: made: `references/intake.md` step 3.

## woodinville-145th, 2026-12-08 (unattended run)
- Result: draft committed; time 1.5 h (intake 0.2 incl. one stop / dossier 0.1 / story 0.1 / demand 0.02 / model 0.45 /
  numbers 0.1 / text 0.05 / QA 0.4, half of it machine time).
- Went well: WSDOT's public traffic-count GIS service gave 2025 AADT on the state-route arms in one query; a design
  comparison (today vs lights) works as the page's two worlds without any gate; a demand.js that builds the OD by
  iterative proportional fitting from named constants kept every assumption visible; all claims held at 0.8/1/1.2x.
- Went wrong: the address also matched a city roundabout under construction 760 m away (same road names, not yet in
  OSM), found only by a web search (stop condition 1, ~9 min). The main ring is a 2x1 (two lanes on part of the
  circle), which the engine cannot draw (~15 min to approximate honestly, plus a bound run). Small two-lane rings with
  the default 2.6 m median failed the overlap gate with no location given (~8 min). The frame assumed a Kirkland-like
  place twice: an empty what-if switch with no variants, and the Lab labelling estimated traffic as counted.
- Rule: at intake, search the agency's projects for the address's road names before trusting the catalog; for rings
  under ~25 m start with a 4-6 m median; when the answer is "today's design flows", side by side is the hook.
- Skill change: proposed (hand-off): intake.md step 1, modeling.md (median, 2x1 rings, free signal lanes, link length
  for lane changes, twoLane for mixed places, strings.trafficStops, portrait fit), pack-sanity overlap locations,
  story.md / ux-qa.md for places with no variant. Made: none in the skill; generic frame change in sim/app.js and
  sim/app.css (hide the what-if switch when a pack has no variants).

## woodinville-145th follow-up, 2026-12-09
- Result: the skill changes the Woodinville run proposed were made after it: intake.md step 1 (search the agency's
  projects for the address's road names), modeling.md (medians of 4-6 m on small rings, partial two-lane rings,
  free signal lanes, link length for lane changes, `twoLane` for mixed places, `strings.trafficStops`, portrait fit),
  pack-sanity's `overlap@` rows, story.md and ux-qa.md for places with no variant (opening on the contrast). Later
  the same day: demand inputs through `kit.fitDemand` with a residual check, `tools/aadt.mjs`, per-seed checks and the
  ±20% rule enforced by `page.mjs`, manifest checks in `pack-sanity` and `pack-promote`, and a machine-wide queue
  for heavy tools.
- Rule: when a proposal from a hand-off is made later, add an entry saying so, so the next run does not look for
  gaps that are closed.
- Skill change: made: the files above.

## kirkland (public round), 2026-12-11
- Result: the live page drew lane-level corrections from residents within days of publication.
- Went well: the corrections were concrete and could be checked against agency documents and dated imagery.
- Went wrong: the reconstructed past interchange lacked the auxiliary (weave) lanes between its loop ramps; the planned
  design's card read as a forecast although the model had only the plan's lanes, equal to today's; some ramp and entry
  lanes of today's layout were wrong. Cost: the old-versus-new comparison lost credibility with the audience best placed
  to share the page, and the model needs rework on layouts nobody can observe any more.
- Rule: keep a lane-fact sheet (source, date, grade for every lane-level fact; inferred ones become questions for a
  local); build today's scene first; past and planned designs are optional layers simulated only with their own lane
  sources, and a plan is never shown as a forecast.
- Skill change: made: SKILL.md (stance, quality bar 3, phases 1-2, hard rules), references/dossier.md (the lane-fact
  sheet), story.md §4-§9, quality-bar.md, page-content.md, kirkland-case.md ("After publication"), modeling.md
  ("Adding a design"), assets/dossier, story and hand-off templates, and the starter (its question is now about today's
  scene; lights instead is an optional card).

