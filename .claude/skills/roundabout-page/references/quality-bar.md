# The quality bar, surface by surface

SKILL.md states the bar; this file is the checklist behind it. "Origin" says whether a check is a principle or a
Kirkland detail, so you know whether to keep it or adapt it at a new place: **project** (a project rule), **review**
(a design rule from the Kirkland review), **incident** (something that went wrong in the Kirkland run;
`kirkland-case.md`), **Woodinville** (the first run of this skill), **public** (found by residents after the Kirkland
page was published; `kirkland-case.md`, "After publication"), **engine** (enforced by the code).

## 1. Recognisable (the map)

| Check | How to verify | Origin |
|---|---|---|
| Every exit carries its real road name | `*-1280x800-first.png` (phones show only queued tags, by design) | review |
| The feature locals point at is there, a little larger than life | `*-first.png`: would a local say "that's the one by X"? | review |
| The whole structure locals mean is there | `place.json` scope vs OSM and the dossier | incident |
| Elevation shown if it is part of how the place drives | the sim, tilted | incident |
| Roads not straightened where locals know they bend | OSM geometry vs the frame | incident |
| Portrait phones show the main road running up the screen | `*-390x844-first.png` | review |
| Geometry from OSM or agency drawings only | `place.json` `geometrySource` | project |

## 2. Honest mechanics (the sim)

| Check | How to verify | Origin |
|---|---|---|
| No car passes through another: under 0.3 new overlapping pairs/s per design, hard fail above 1 | `pack-sanity` rows `overlap`, `overlap@` | incident |
| Lanes used the way drivers use them (no empty lane beside a jammed one unless locals say so) | `*-hero.png` | incident |
| The queue sits where locals say, when they say | the locals test (`story.md` §3) | incident |
| Every lane the headline rests on has a source and a date; past and planned designs are simulated only with their own sheet | the lane-fact sheet in `dossier.md`; C rows in `story.md` open questions | public |
| Signals timed with turn-lane saturation flows | the engine does it; look for a starved pocket in `*-hero.png` | engine |
| Artefacts fixed by modelling what drivers do, same rule for every design | the diff and the commit message | project |
| Cars held off-map are reported | `pack-sanity` row `offmap` | engine |
| Every design gets its worst day and its best case | the design and variant list in `story.md` | project |

## 3. One question, causally answered (the numbers)

| Check | How to verify | Origin |
|---|---|---|
| The two hero worlds differ in exactly one thing | `page.json` `hero.worlds` | project |
| The question is about today's scene and one thing that would change it | `page.json` `hero.question`, `hero.worlds`; `story.md` §4 | public |
| Text numbers are 3-seed full-rush averages | `manifest.metricsRun.seeds` has 3 seeds | incident |
| The seed on screen is the one closest to the mean | `page.mjs` line "closest seed to the mean" (no warning) | incident |
| Every comparison in the text is a claim on average keys | `page.json` claims vs the text; `page.mjs` passes | incident |
| Estimated or synthetic demand: every claim holds at 0.8x and 1.2x, or the flip is the answer | `page.mjs` "claims also hold at demand x0.8 / x1.2" | project |
| Whole-trip wait and total cars in line, not only entry queues | `metrics.json` `delay`, `queueAvg` | incident |
| A surprising number gets cause runs before any model change | `manifest.causeRuns` | incident |
| Manifest and pack agree | `pack-sanity` row `manifest` | engine |

## 4. The page (layout and text)

| Check | How to verify | Origin |
|---|---|---|
| One reading direction, no side column | `*-first.png` at every size | review |
| Level one: designs, play/timeline/speed, what-if switch, side by side, stage a crash, Lab; the rest in the Lab | `*-first.png`, `*-lab.png` | review |
| Opens busy but not jammed (or on the contrast); the jam forms within ~3 minutes at 5x | `pack-check` row `opening`; ux-qa.md, "Judging the jam forms while you watch" | review |
| Phones behave like an app | `pack-check` rows `mapshare`, `viewctl`, `backtosim`, `card <id>` | review |
| No onboarding; explanations one tap away | `*-first.png` has no modal | review |
| Close calls on the status card | `*-first.png` | review |
| Scenario banner one line, opens and folds | `pack-check` row `story` | review |
| Scroll hint on desktop, worded as a teaser | `*-1280x800-first.png` | review |
| Guide words make sense to someone who came to play | read every label | review |
| zh and en have the same layout and controls | `pack-check` row `controls` | review |
| Text never covers the road | screenshots at all four sizes | review |
| Follow mode has an obvious exit; Esc works | `pack-check` row `ride` | review |
| A recenter pill appears after zooming | `pack-check` row `recenter` | review |
| Cards' "on screen" lines match the scene | `now` uses `{{scene.*}}`; `*-card-<id>.png` | incident |
| Headings are questions; first sentences answer | content.*.md | project |
| No gamified mechanics on the story page | the feature list | review |
| Clean at 1600x900, 1280x800, 390x844, 360x640 in both languages | `pack-check` (all rows), screenshots | review |

## 5. Smooth

| Check | How to verify | Origin |
|---|---|---|
| Design switch is instant | `pack-check` row `designs`; click through | review |
| Frame rate at 5x and 20x | `pack-perf` (median <= 20 ms, p90 <= 34 ms, 90% of speed) | review |
| Snapshots regenerated after the last model change | `snapshots.mjs --pack` after the last edit | engine |

## 6. Candid

| Check | How to verify | Origin |
|---|---|---|
| "Where do these numbers come from" separates counted / assumed / not simulated | content.*.md | project |
| "Is this official? No." and no agency logos | content.*.md, page footer | project |
| Every factual sentence about results starts from the simulation | read the text | project |
| The demand rung is stated on the page and agrees everywhere | content.*.md; `pack-sanity` row `rung` | project |
| Designs carry an as-of date and a source | `manifest.designs` | project |
| A planned design is "the plan as drawn", never a forecast; no ranking against a past or planned design without A/B lanes for both | its card in `page.json`; `story.md` §4 | public |

## 7. What the bar does not require

Four designs (two is enough), a past design, a verdict on old versus new, camps, a megaproject backstory, 15-minute counts (estimated or synthetic demand is fine if
labelled and the ±20% rule holds), two rush periods, precision (close calls and waits are illustrative; do not add
calibration work unless asked).
