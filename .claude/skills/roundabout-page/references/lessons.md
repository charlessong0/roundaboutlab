# Lessons log (append-only)

Every run of the skill reads this file at the start and appends one entry at the end, newest last. Do not edit or
delete earlier entries; if a lesson turns out wrong, add a new entry that says so. Keep each entry short: what
happened, what it cost, the rule it suggests, and whether the skill was changed (file and section). If a lesson
should change the skill itself, say so in the hand-off report; the user decides.

## Entry format

```
## <place id>, <YYYY-MM-DD> (<agent / model>)
- Result: <draft committed | too-odd | not worth a page yet> ; time <h> (intake / dossier / story / demand / model / numbers / text / QA)
- Went well: <one or two lines>
- Went wrong: <what, what it cost>
- Rule: <the reusable rule, one line>
- Skill change: <none | proposed: file §section | made: file §section>
```

## kirkland, 2026-12-06..08 (five sessions; the page this skill was distilled from)
- Result: live on roundaboutlab.com (via the site container); time not logged; several days across five conversations.
- Went well: hostile-auditor dossier before code; driver testimony turned into gates and then into the question;
  cause runs explained a surprising flip instead of tuning; placeholders + machine-checked claims; 3-seed averages with
  an on-screen seed closest to the mean; parallel page version B judged on a phone before replacing A.
- Went wrong: modelled only the junction with data (the project owner's review: the peanut was missing, the whole
  structure was needed); an assumed one-lane
  interim layout produced a ~280 s headline that was not real; cars passed through each other, so every number changed
  when occupancy was fixed; lane choice had no behavioural reason; turn lanes timed as through lanes starved a left
  pocket; an entry-queue-only metric missed waiting inside the interchange; one-seed text contradicted the screen;
  hard-coded numbers went stale; search snippets cited as facts; a sidebar layout rejected on a phone; timing tests on
  a loaded machine.
- Rule: scope the whole structure locals mean; suspects and knockouts before the question; check overlap and lane use
  on the skeleton; never headline an unverified lane count; placeholders and claims from the first line of text.
- Skill change: this skill (`references/kirkland-case.md` has the details).

## osm-junction first test, 2026-12-08 (skill author)
- Result: tool written and run on Kirkland and on Woodinville NE 171st St & 133rd Ave NE.
- Went wrong: at Kirkland's 114th Ave NE / NE 85th St, OSM (data as of 2026-12-09) still maps the pre-2026 signal; only
  the peanut is a mapped ring. Kirkland's manifest coordinate for the 114th roundabout is ~330 m west of the OSM
  junction. The catalog's `lg` lists a split entry and exit as two legs and can miss a minor arm.
- Rule: check OSM's date against the opening date and the point against the junction before trusting either; count
  arms from `osm-junction`, not from the catalog.
- Skill change: made: `references/intake.md` step 3.
