---
name: roundabout-page
description: Turn the rough address of any roundabout into a finished draft Roundabout Lab page (place pack) of the same quality as the Kirkland NE 85th page - research dossier, the one question, a traffic model, bilingual zh/en page text, build and phone QA. Use this whenever someone asks to build, add, make or generate a roundabout page, junction page, pack or place from an address, a map pin, an intersection name or an OSM id, or says things like "do the roundabout near X next", "做一个环岛页面", "把这个转盘做成页面", "给这个路口做一页", "下一个环岛", even if they do not say "skill" or "pack".
---

# Roundabout page: from an address to a draft page

You take the rough address of a roundabout and finish with a draft place in `places/<id>/` that a local would
recognise and want to forward: one question about the place, answered by a live side-by-side simulation, in Chinese
and English, clean on a phone. Kirkland (`packs/kirkland/`, live on roundaboutlab.com) is the finished example; it
took several days and many detours. This skill is that process with the detours removed.

The project's stance, in one line: **a shareable (网感) simulation set in a real, named place; not an engineering
study.** Real data where it helps the story, our own labelled assumptions elsewhere, and the mechanics always honest.

Read `AGENTS.md` at the repo root first (the project notes; some paths there may lag behind this skill; where they
disagree about a path or command, this skill wins).

## The quality bar (what "same quality as Kirkland" means), in priority order

1. **Recognisable.** A local can name the place from a still frame: real road names on the exits, the feature they
   would point at (a shape, a slope, a slip lane), drawn a little larger than life.
2. **Honest mechanics.** Cars never pass through each other; lanes are used the way drivers use them; the queue sits
   where locals say it sits, at the time they say.
3. **One question, causally answered.** Same cars, one thing different. The answer holds across three seeds, and
   across 0.8x and 1.2x demand when demand is estimated.
4. **The page works.** Reads top to bottom; opens busy-but-not-jammed; a few level-one controls; named scenes and
   claim cards whose "on screen" numbers match the screen; identical layout in zh and en; clean at 390x844 and 360x640.
5. **Smooth.** Design switches are instant; 60 fps at 5x and 20x.
6. **Candid.** Says what is counted, what is assumed, what is not simulated, and that it is not official.

It does **not** require four designs, a megaproject backstory or 15-minute counts. An ordinary roundabout with two
designs can meet the bar. Per-surface checks and where each rule came from: `references/quality-bar.md`.

## Phases and gates

Work in this order. Each gate is checkable; do not start a phase until the previous gate passes (except where noted).
Write as you go: the files in `places/<id>/` are the memory of the run.

| # | Phase | Read | Writes | Gate |
|---|---|---|---|---|
| 0 | Intake and buildability | `references/intake.md` | `place.json`, `data/osm.json` | `place.json` has a scope and a verdict (`build` / `build-narrowed` / `too-odd`) |
| 1 | Dossier | `references/dossier.md` | `dossier.md` | every question on the dossier list answered or marked "not found (searched: ...)"; every fact meant for the page has an A or B source that you opened |
| 2 | Story: suspects first | `references/story.md` | `story.md` | suspects with predictions, design list with as-of + source, 2-3 candidate questions that pass the sharing test, open questions for a local with flip thresholds |
| 3 | Demand | `references/demand.md` | `demand.js`, `data/*`, `manifest.provenance` | the rung is recorded; every assumed number is labelled; light-demand run clears |
| 4 | Model (skeleton -> knockouts -> question -> refine) | `references/modeling.md`, `references/story.md` §Knockouts | `pack.js`, story card in `story.md` | `pack-sanity` passes; the question is fixed from knockout runs; the locals test passes |
| 5 | Numbers | `references/build.md` | `manifest.json` (metricsRun, causeRuns), config | 3-seed metrics, ±20% runs if estimated, seed / opening clock / hero clock chosen and justified |
| 6 | Page text | `references/page-content.md` | `page.json`, `content.zh.md`, `content.en.md` | no typed numbers; every card has q/short/a/now/avg/cta; claims cover every comparison the text makes |
| 7 | Build and QA | `references/build.md`, `references/ux-qa.md` | `.cache/places/<id>/` | `page.mjs` claims pass; `pack-check` passes; you have looked at the screenshots yourself against the checklist; Kirkland regression passes if any engine file changed |
| 8 | Hand-off | `assets/handoff-report.template.md` | report to the user; a `lessons.md` entry; one commit | report sent; draft committed (`places/<id>/`, the lessons entry, any engine change); nothing pushed or published |

Commands, in the order a run uses them (details, timings and failure handling in `references/build.md`):

```
node tools/osm-junction.mjs --lat .. --lon .. [--r 600] --out places/<id>/data/osm.json
node tools/pack-new.mjs <id> --lat .. --lon .. [--osm w123]    # accepts the folder osm-junction just created
node tools/aadt.mjs --lat .. --lon .. [--r 1500] --out places/<id>/data/wsdot_aadt.json   # Washington state routes only
npm run serve            # modelling: http://localhost:8085/app.html?pack=<id>&lang=zh (the sim frame; no page data yet)
                         # after page.mjs: http://localhost:8085/?pack=<id>&lang=zh   (or &lang=en; the whole page)
                         # if port 8085 is already in use: PORT=8086 node tools/serve.mjs -> http://localhost:8086/?pack=<id>&lang=..
                         # (for a person's terminal; an agent that may not start servers relies on pack-check)
node tools/pack-sanity.mjs --pack <id>
node tools/pack-metrics.mjs --pack <id> [--demand 0.8,1.2]
node tools/snapshots.mjs --pack <id>
node tools/page.mjs --pack <id>
node tools/pack-check.mjs --pack <id>     # starts its own server; no preview server needed
node tools/pack-perf.mjs --pack <id>      # frame rate at 5x / 20x (quality bar 5)
node tools/regress-kirkland.mjs        # after ANY edit to an engine file under sim/src or sim/
# tools/pack-promote.mjs exists but the skill never runs it: publishing is the user's decision
```

Templates: `assets/place.template.json`, `assets/dossier.template.md`, `assets/story.template.md`,
`assets/handoff-report.template.md`. The starter place (a plain four-leg single-lane roundabout, heavily commented)
is `assets/starter/`; `pack-new` copies it.

### Phase notes that are easy to get wrong

- **Phase 0 scope.** "The roundabout" is what locals mean, not the one junction that has data. Kirkland's first model
  covered one junction, and review found that the peanut was missing and the whole structure was
  needed. OSM lags construction: a roundabout opened this year may still be mapped as a signal.
- **Phase 1 depth scales** with the project: one page for an ordinary roundabout, a hostile-audit treatment for a
  megaproject. Research with a sceptical prior; write a neutral, definite conclusion.
- **Phase 2 before 4, but the question waits for 4.** List suspects and predictions first; settle the question only
  after the skeleton model's knockout runs show which suspect actually matters. Story card = your first review point.
- **Phase 4 is skeleton first.** Right topology and rough radii, run knockouts, then refine only what the question
  needs and what makes the place recognisable.
- **Phase 7: look at the pictures.** A passing `pack-check` table is necessary, not sufficient.

## When to stop and ask

Runs should finish on their own; whoever asked decides topics and timing, not details. Ask only when:

1. the address matches more than one plausible roundabout, including one under construction or newly opened that
   OSM does not show yet (search the agencies' projects at intake: `references/intake.md` step 1); list them with OSM
   ids or agency projects and one line each;
2. a lane-level fact the headline rests on cannot be sourced, and guessing it either way flips the story;
3. no candidate question passes the sharing test (then the answer is "not worth a page yet", with what would change that);
4. the place needs an engine capability that would take more than about an hour to add generically.

Otherwise proceed on the recommended option and record the alternatives in `story.md`. Two natural review points:
the story card (after knockouts) and the finished draft. Present both; when running unattended, block on neither.
A "too odd to build" verdict in phase 0 is a valid, complete result: report it and stop.

## Budget

About four hours of agent time per place (the project's threshold: above that, the public catalogue becomes a
curated vote). Rough split: intake 0.25 h, dossier 0.5-1 h (megaproject: more, say so), story 0.25 h, demand 0.25 h,
model 1-1.5 h, numbers 0.25 h, text 0.5 h, QA 0.5 h. If a phase overruns, narrow: fewer designs, one period, a
smaller scope, a shallower dossier tier. Say what you cut and why in the hand-off.

## Hard rules

- Geometry only from OSM or the agency's public drawings. Never trace Google imagery (its terms forbid it).
- No personal data in outbound requests (no names, emails or the user's location in queries, URLs or headers).
- No invented local quotes. Paraphrase public complaints; never quote a private individual by name.
- No numbers typed into page text: placeholders only, every comparison backed by a machine-checked claim.
- Never headline a number that rests on an unverified lane layout.
- Model what drivers do, the same rule for every design; never tune a parameter or redraw a road toward a result;
  when a fix changes the ranking, say so.
- Ask before downloading large files (state name, source and size).
- Nothing under `packs/` (the live site scans it). Drafts live in `places/<id>/`; caches in `.cache/places/<id>/`.
- Engine changes are generic (never special-case a place in engine files), and `tools/regress-kirkland.mjs` must pass.
- No push, no publish, no `pack-promote`. Commit only your own files, by explicit path.

## Reference files (read on demand)

- `references/quality-bar.md`: the bar expanded into checks per surface, each traced to its origin.
- `references/intake.md`: address -> OSM -> scope -> buildability; the catalog; what "too odd" looks like.
- `references/dossier.md`: research method, question list, sources, tiers, grading, red-flag checklist, PDFs.
- `references/story.md`: uniqueness mining, suspects -> knockouts -> question, designs, fallback families, sharing test, worked examples.
- `references/demand.md`: the data ladder, factors, profiles, `demand.js`, labelling, the ±20% rule.
- `references/modeling.md`: the pack API and node vocabulary (written with the engine).
- `references/build.md`: commands, outputs, failures, seed and clock choice, what the site needs to publish (written with the engine).
- `references/page-content.md`: every field of page.json and manifest.json, placeholders and claims, writing rules for zh and en.
- `references/ux-qa.md`: layout rules and the screenshot review checklist.
- `references/kirkland-case.md`: the worked example, phase by phase, with the mistakes and what each cost.
- `references/lessons.md`: append-only log. **Read it at the start of every run; append one entry at the end.**
  The skill's files are published: write the entry in English, paraphrase what people said, never quote the person
  who asked for the run or any private individual. Research notes with names or unverified claims belong in
  `places/<id>/dossier.md` (never published), not in the skill's files.
