# The quality bar, surface by surface

"Same quality as Kirkland" is checked here. Each check names where it came from: a design rule from the Kirkland
review, an incident in the Kirkland run, or a project rule. Origins matter: when a check seems
not to fit a new place, the origin tells you whether it is a principle (keep it) or a Kirkland detail (adapt it).

Sources referenced: the Kirkland run (summarised in `kirkland-case.md`) and the page's layout rules
(`ux-qa.md`).

## 0. What the bar is for

The project's goal: a shareable route simulation with a real backdrop; it does not need to be fully real.
"Real enough" means locals recognise the place and the jam sits where they say it does. Calibration and validation
work is not a goal unless the user asks. So the bar is about recognition, honesty of mechanics and clarity, not precision.

## 1. Recognisable (the map)

| Check | How to verify | Origin |
|---|---|---|
| Every exit carries its real road name | screenshot at 1280 and 390 px | Kirkland: names on approaches, so a local recognises the place in the first second |
| The feature locals point at is there and slightly exaggerated (shape, slope, odd lane, slip lane) | ask: would a local say "that's the one by X"? | Design rule (Kirkland review) on the peanut: make it read as a peanut so locals recognise it and feel how hard it is to drive; bigger lobes and a longer narrow middle |
| The structure locals mean by "the roundabout" is all there (both nodes, the link, the ramps) | compare `place.json` scope with OSM and the dossier | Kirkland review: the first build showed only 114th, without the peanut; the whole structure was required |
| Elevation shown if it is part of how the place drives | side view in the sim | Local correction: the peanut sits lowest, both ends higher -> the trench |
| Roads are not straightened when locals know they bend | overlay OSM geometry | Local correction: the link between the small roundabout and the peanut is not straight |
| Portrait phones show the main road running up the screen | 390x844 screenshot | `ux-qa.md` (portrait phones) |
| Geometry from OSM or agency drawings only | provenance in `place.json` | project rule: no geometry traced from Google (map terms) |

## 2. Honest mechanics (the sim)

| Check | How to verify | Origin |
|---|---|---|
| No car passes through another (true overlap rate < ~0.3 pairs/s per design; pack-sanity fails above ~1) | `pack-sanity` overlap column; watch a merge at 1x | Kirkland review: cars still overlapped heavily, and without the clipping the jams would be much worse; fix it for good. Fixing it changed every number. |
| Lanes used the way drivers use them: no lane empty while its neighbour is jammed, unless locals say so | screenshot at the hero clock; per-lane counts | Local observation: one main-road lane sat empty while the other was jammed; real drivers do not change lanes without need, and they do move to the lane with less traffic |
| The queue sits where locals say, at the time they say | the locals test (story.md) | Local complaint: the northbound on-ramp jams in the evening rush because the freeway itself is jammed; it became a boundary condition, then the page's question |
| Lane counts the headline depends on are sourced, not assumed | `story.md` open-questions list | Incident: a local driver pointed out that the 114th roundabout already had two lanes in 2026, which overturned a 280 s headline that was not real |
| Signals timed with turn-lane saturation flows | `pack-sanity`; no starved left pocket | Incident: the 2022 WB left starved and backed up the corridor |
| Fix artefacts by modelling what drivers do, same rule for every design; never tune toward a result | the diff and the commit message | Project rule: simulate real behaviour; do not optimise |
| Cars held off-map are counted, so a design that admits fewer cars cannot look smoother | `pack-sanity` unserved column | Engine rule (pack-sanity) |
| Every design gets its worst day (if the set includes a power cut for lights, it includes a crash for the roundabout) | design / variant list | project rule: compare designs on equal terms |

## 3. One question, causally answered (the numbers)

| Check | How to verify | Origin |
|---|---|---|
| The question compares two worlds that differ in exactly one thing | `page.json` hero.worlds | project rule: one question = one parallel world = one difference |
| The question names two suspects / camps, so two opposite share captions exist | `story.md` sharing test | project sharing test: who forwards it, with which words |
| Text numbers are 3-seed full-period averages | `manifest.metricsRun.seeds` has 3 seeds | Incident: one seed swung a design's PM average by ~20%; text written from one seed contradicted the screen |
| The seed on screen is the one closest to the 3-seed mean over the numbers the page talks about | `config` seed and its justification | Kirkland seed 23 (`sim/config.js` comment) |
| Every comparison in text is a claim that `page.mjs` checks | `page.json` claims vs text | Incident: hard-coded numbers went stale; fixed by placeholders + claims |
| With estimated demand: every claim holds at 0.8x and 1.2x, or the flip is the answer | `pack-metrics --demand 0.8,1.2`; `page.mjs` warnings | This skill's rule for places without counts |
| Measure whole-trip wait and total cars in line, not only entry queues | metrics include delay and totalQ | Incident: a metric that only counted entry queues missed waiting that had moved inside the interchange |
| When a number surprises, run cause runs before touching the model | `causeRuns` in manifest | Kirkland: the result flipped when real ramp data arrived |

## 4. The page (layout and text)

| Check | How to verify | Origin |
|---|---|---|
| One reading direction: live numbers top, road middle, controls bottom, text below; no side column | screenshots | design rule (Kirkland review) after comparing two page versions on a phone: the sidebar layout was a wrong design because the eye had to circle |
| Some controls on level one (designs, play/timeline/speed, the what-if switch, side by side, stage a crash, Lab); detail on level two (Lab) | screenshot of the dock | design rule (Kirkland review) after comparing two page versions on a phone |
| Opens busy but not jammed; the jam forms within ~3 minutes at 5x. Second form when today's design flows, per form factor: wide screens side by side with the what-if; portrait phones the what-if design alone, unmistakably a what-if (lit card, status line naming it, today first), today one tap away; the what-if line still forming; Restart and the first scenario card land there | first-frame screenshots at 1280x800, 390x844 and 360x640 + `status()` after 3 min at 5x; `pack-check` `opening` row | design rule (Kirkland review, phone comparison); `kirkland-case.md` phase 5 (Kirkland 3:50 PM); Woodinville test (today's design never jams); review (a phone split shows only strips of road) |
| Phones behave like an app: the sim fills the screen, maps-app gestures, nothing in the frame scrolls the page, view controls on the right edge clear of the dock and tags, text opens from the sim and "Back to the sim" returns, claims fold to question plus one line | 390x844 / 360x640 screenshots; `pack-check` rows `viewctl`, `backtosim`, `cards` | design rule (Kirkland review) after using the live page on a phone (Dec 2026) |
| No onboarding, no lecturing; explanations one tap away | first frame has no modal | Kirkland review: nobody likes being lectured; make the explanations easy to reach instead |
| Close calls visible on the status card, definition one tap away | status card | Design rule (Kirkland review): close calls are a very topical number; it is a simulation anyway, so it need not be strictly precise |
| Scenario banner is one line, opens on tap, folds back | pack-check banner state | `ux-qa.md` (scenario banner) |
| A visible scroll hint until the user scrolls, written as a teaser | first-frame screenshot | Kirkland review: without it, a visitor does not know the page scrolls; teaser, not "Q&A" |
| Guide words make sense to someone who came to play | read every label | Kirkland review: "question / answer / numbers" are not words a casual visitor understands; they came to play and try things |
| zh and en have the same layout and controls | pack-check "same set of controls"; side-by-side screenshots | Kirkland review: the zh and en layouts differed; keep the interface clean, easy to watch and easy to operate |
| Text never covers the road | screenshots at all four sizes | Kirkland review: text was blocking the view |
| Follow mode has an obvious exit and Esc works; restart is obvious | pack-check | `ux-qa.md` (ride along) |
| Zoom goes to the cursor / pinch centre; a recenter pill appears after zooming | manual check | `ux-qa.md` (zoom) |
| Claim cards: "on screen" line matches what the scene shows | `page.mjs` fills `{{scene.*}}` from the shown seed | `kirkland-case.md` phase 5 (one-seed text contradicted the screen); this is what `now` is for |
| Headings are questions locals ask; the first sentence answers with a qualified number | read content.md | project GEO rule |
| No gamified mechanics on the story page (no drag-the-queue-tail, no bet-then-reveal) | feature list | design rule (Kirkland review): page features must generalise to other roundabouts |
| Clean at 1600x900, 1280x800, 390x844, 360x640 in both languages | pack-check screenshots | `ux-qa.md` checklist |

## 5. Smooth

| Check | How to verify | Origin |
|---|---|---|
| Design switch is instant (all designs run in lockstep in the background) | click through designs | Kirkland review: every switch froze the page for a second, and the page is meant to be published for others to play |
| 60 fps at 5x and 20x | `node tools/pack-perf.mjs --pack <id>` (frames and sim speed at 5x / 20x, desktop and phone; says "not reliable" for slow rows on a loaded machine) | Kirkland page target; Woodinville test (no pack-aware tool existed) |
| Snapshots regenerated after any model change | `snapshots.mjs --pack` run after the last model edit | `build.md` step 5 |

If the machine is loaded (other jobs running), wall-clock timing is not trustworthy: report "not measured
reliably" instead of a doubtful number.

## 6. Candid

| Check | How to verify | Origin |
|---|---|---|
| "Where do these numbers come from" separates counted / assumed / not simulated | content.md | Kirkland content.en.md |
| "Is this official? No." with no agency logos | content.md, page footer | project rule (site design) |
| Every factual sentence about results starts from "In Roundabout Lab's simulation" / "按 Roundabout Lab 的仿真" | read the text | Kirkland page.json; GEO rule |
| The demand rung is stated on the page (counted, estimated from AADT, synthetic) | content.md + `manifest.provenance.counts` | demand.md |
| Designs carry an as-of date and a source; planned designs always do | `manifest.designs` | pack contract |

## 7. What the bar does not require

- Four designs. Two is enough (today, and "lights instead"); add a past or planned design only if the dossier has one.
- A megaproject backstory. An ordinary roundabout's dossier is one page.
- 15-minute counts. Estimated or synthetic demand is fine if labelled and the ±20% rule holds.
- Two rush periods. One is fine if the place has one rush.
- Precision. Close calls and waits are illustrative; by project rule the page does not need to be
  held to strict precision. Do not add calibration work unless asked.
