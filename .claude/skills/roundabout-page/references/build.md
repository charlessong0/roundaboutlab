# Building and checking a place

The commands in order, what each writes, how long it takes, what "pass" looks like and what to do when it fails.
Prerequisites: SKILL.md, "Before the first run".

## 0. Heavy jobs and timing

The simulation and browser tools (`pack-sanity`, `pack-metrics`, `snapshots`, `page`, `pack-check`, `pack-perf`,
`regress-kirkland`) queue themselves machine-wide, one at a time, first come first served (`tools/lib/heavy.mjs`;
tickets in the system temp folder under `roundaboutlab-heavy/`, shared by every checkout of the repo). Run them and
let them wait in line: a waiting tool prints which job is ahead every 30 s. Do not poll the load average and do not
start several at once to save time. Each uses `max(2, cpus / 2)` worker threads (`RL_JOBS=<n>` overrides);
`RL_HEAVY=0` turns the queue off.

- Run one batch of gates at the end of a change, not after every step. When a cheap proof settles the question (a
  deep-equal dump of a demand table, a hash), use it first.
- Headless Chrome renders with software GL by default (`chromeArgs()` in `tools/browser.mjs`): forcing the GPU on a
  loaded machine has hung a whole machine. Only the frame-rate tools (`pack-perf`) use the GPU; `RL_GPU=1` opts any
  tool back in.
- Timings below vary 2-4x with the machine and its load. Wall-clock time and frame rate on a loaded machine are not
  evidence: measure frames over sim time, or write "not measured reliably".

## 1. Start the draft

```
node tools/osm-junction.mjs --lat .. --lon .. [--r 600] --out places/<id>/data/osm.json
node tools/pack-new.mjs <id> --lat .. --lon .. [--osm w123] [--name "NE 85th St & 114th Ave NE"]
node tools/aadt.mjs --lat .. --lon .. [--r 1500] --out places/<id>/data/wsdot_aadt.json   # Washington state routes only
```

`pack-new` copies the starter to `places/<id>/` (pack.js, demand.js, strings.js, manifest.json, page.json,
content.zh.md, content.en.md, place.json if absent, data/), fills the id and name, the manifest's coordinates, slug
and junction id from `data/catalog/wa.json` (by way id, else the nearest roundabout within 150 m). It refuses an
existing folder that already holds starter files (pass `--force` to overwrite them; research files are kept) and any
live id. Outside Washington the slug comes out as `wa-city/<id>`: set `slug` and `place.state` by hand.

## 2. Preview while you model

```
node tools/serve.mjs                # http://localhost:8085 (PORT=8086 node tools/serve.mjs if 8085 is taken)
# while modelling (phases 3-5): the sim frame alone   http://localhost:<port>/app.html?pack=<id>&lang=zh
# from step 6 on (after tools/page.mjs): the page      http://localhost:<port>/?pack=<id>&lang=zh   (or &lang=en)
```

This is for a person in their own terminal. An agent never needs a preview server for the checks: `pack-check`
(port 8099, `--port`) and `pack-perf` (port 8097, `--port`) start their own `tools/serve.mjs`. If your environment
does not let you start servers, rely on them and say which checks ran. Never kill a server you did not start; a
second copy of a check on the same port fails, so give it another `--port`.

A fresh draft has no `data.json`, so the page URL shows nothing useful until `tools/page.mjs` has run (step 6); the
frame URL works from the first `pack.js`. The page is `sim/index.html` around the frame `sim/app.html?pack=<id>`.
Drafts are served at `/packs/<id>/` from `places/<id>/` (runtime files only: .js, .json, images). Responses are
`no-store`; with another server, hard-reload after a fix. The preview has the page's own header (language menu,
share, About) but not the site's chrome (its Read button, About and Near-you panels, share sheet); those are the
site's and are not checked here. An embedded browser preview throttles when its window is hidden (~1 fps): a frozen
sim there is not a bug; check visuals headless (step 7).

## 3. Model checks: `node tools/pack-sanity.mjs --pack <id> [--seed n]`

~10 s for a single junction, ~1.5 min for Kirkland. One table; exit 1 on a hard failure.

| check | pass | on failure |
|---|---|---|
| manifest | manifest `designs` = the pack's (ids and order); manifest `periods` within the demand's; a `causeRuns` variant named like a `config.variants` entry drops the same gates; every scene's `variant` is in `config.variants` | make the manifest match the pack (modeling.md, "Manifest and pack agree") |
| rung | (warn) `demand.rung`, `manifest.provenance.counts` and `strings.en.trafficStops` name the same data rung | align the three |
| routes | every OD pair with demand has a route in every design | an `allow` list misses a leg, a leg has no exit lane on the needed ring, or a link does not line up (`far` of both legs must meet). A missing pair is a missing movement, not a demand problem |
| light | at 0.3x nothing is stuck (no trip older than 4 min, nobody off-map) | a deadlock: a lane that can never merge (a `cross` stop watching the wrong lane), a sink that cannot be reached, a signal phase nobody gets |
| freeze | at 1x cars keep leaving the map to the end | gridlock: look at the screenshot at the end of the rush; usually a lane change with no room or a gate too strong |
| overlap | hard fail above 1 new overlapping pair per second at the hero clock; aim for under 0.3 (above 0.3 the `overlap@` rows name the two road pieces that clip) | lanes that share pavement but are not linked: add the missing `net.link`, a wider `median` (modeling.md, "Checklist"), or a bridge (`lift` + `gradeSeparated`) |
| offmap | (report) cars still waiting off-map | a design that lets fewer cars in looks smoother than it is: say so on the page |
| grade | (report) warn above 8% | check `heightAt` |
| HCM | (report) measured entry flow vs HCM 6 at entries that stood queued | approximate (own ring lane only; blocked exits read low). A single-lane entry with a clear exit should read 0.8-1.1 |
| gate | (report) delay with each gate off | a gate with no effect is no suspect; a huge one is the page's question |

## 4. Numbers: `node tools/pack-metrics.mjs --pack <id> [--demand 0.8,1.2]`

The manifest's designs x periods x `metricsRun.seeds` (3) full-rush runs, plus `manifest.causeRuns`; ~1 min for a
single junction with `--demand` (45 runs for the starter), several minutes for an interchange. Writes
`.cache/places/<id>/metrics.json` in the release tool's shape (`PM.<design>.delay | worstLeg | worstDelay | queueAvg |
callsPerHour | legs.<origin> | unserved`, `cause.PM.<design>.<variant>.*`), and per design, period and cause run the
single-seed results under `bySeed.<seed>` (same field names). `--demand` repeats everything at those scales under
`scaled`; it is required when the demand rung is `estimated` or `synthetic` (`page.mjs` refuses without it;
`demand.md`, the ±20% rule).

**Choosing the seed shown on screen** (`config.seed`): the seed whose own results are closest to the 3-seed mean over
the numbers the page uses, so the screen tells the same story as the averaged text. `page.mjs` computes it (relative
differences summed over every claim key and average placeholder) and warns when `config.seed` is another one.
Kirkland: 23 of 7 / 11 / 23.

**Opening clock** (`config.start`): busy but not jammed, 20-40 minutes before the jam, so a visitor watches it form
within ~3 minutes at 5x. Check the status word at that clock with the chosen seed (ux-qa.md, "Judging the jam forms
while you watch").
**Hero clock** (`config.heroT`, the named scenes' `t`): the moment every suspect is visible at once (each queue the
page talks about is standing). Snapshots are made at both clocks.

## 5. Snapshots: `node tools/snapshots.mjs --pack <id>`

Each design and variant at the opening and hero clocks, every period: `sim/snap/<id>/` (gitignored), seconds for a
single junction (Kirkland without `--pack`: `sim/snap/`, ~1 min). Re-run after any change to the pack, its demand,
its config or the engine. Without snapshots the page still works; it fast-forwards for a while on first load.

## 6. Page data: `node tools/page.mjs --pack <id> [--strict] [--lenient]`

Runs every named scene in `page.json` with the pack's seed, takes the metrics (drafts: `.cache/places/<id>/metrics.json`;
Kirkland and live places: the latest release; `--metrics <file>` overrides), fills the `{{placeholders}}`, checks the
claims and writes `places/<id>/data.json` (Kirkland: `sim/data.json`). Seconds for a single junction.

- "claims name keys that do not exist ... unknown key": a typo, or a placeholder name used as a claim key. Claim keys
  are the raw metric names (`page-content.md`, "How numbers get into text"); the message lists the keys that exist.
- "the page no longer supports what it says": a claim failed on the 3-seed averages. Rewrite the text and the claim;
  never the model.
- "missing value for {{...}}": a placeholder names a design, variant, leg or scene that does not exist.
- "demand is estimated, so every claim must also hold at 0.8x and 1.2x ... no runs": run `pack-metrics --demand 0.8,1.2`.
- "at demand x0.8 these claims fail": the claim rests on the exact demand. For estimated and synthetic demand this is
  an error (`--lenient` makes it a warning); for counted demand a warning (`--strict` makes it an error). Weaken the
  claim to what holds at every scale (an ordering, not a margin) or drop it. Claims on `scene.*` keys describe the
  screen at 1x and are not checked at other scales.
- "holds in 2 of 3 seeds (fails in seed 11)": a warning. The text speaks of averages; if a card's point rests on a
  claim that fails in a seed, soften the wording ("on average").
- "config.seed is 7, but seed 23 is closer to the mean": change `config.seed`, re-run `snapshots.mjs` and `page.mjs`.

## 7. Page QA: `node tools/pack-check.mjs --pack <id> [--sizes 1600x900,390x844] [--langs zh,en] [--port 8099]`

Headless Chrome on the preview page, zh and en at 1600x900, 1280x800, 390x844 and 360x640 (the last two as touch
phones). Several minutes for a single junction, 10+ minutes for Kirkland or a chain of rings. The rows are listed in
the header of `tools/pack-check.mjs`: load, opening, overflow, layout, mapshare, viewctl, recenter, scene <name>,
designs, whatif, compare, crash, lab, ride, story, card <id>, opentext, backtosim, errors, controls. Screenshots:
`.cache/places/<id>/shots/<lang>-<w>x<h>-<state>.png` (first, hero, card-<id>, compare, lab, text). **Look at them**
against `ux-qa.md`: a passing table does not mean the page reads well.

Frame rate (quality bar 5): `node tools/pack-perf.mjs --pack <id> [--sizes 1280x800,390x844] [--secs 6]`: frames per
second and simulated seconds per second at 5x and 20x, desktop and phone viewports. Pass: median frame <= 20 ms, 90th
percentile <= 34 ms, at least 90% of the chosen speed. When the machine is loaded (1-minute load average above half the
cores) a pass counts and a slow row is reported as "not reliable"; re-run those rows on a quiet machine.

A scene that does not open in time is usually a clock outside the period, a variant not valid in that period, or a
missing snapshot on a slow machine (run step 5). A layout failure at 360x640 usually means a long design name: use
`designsShort`.

## 8. The Kirkland gates

After ANY edit to an engine or frame file (`sim/src/*`, `sim/app.*`, `sim/warm.js`, `sim/page.*`, `sim/index.html`,
`sim/config.js`, `sim/strings.js`) or to a shared tool:

```
node tools/regress-kirkland.mjs         # 12 Kirkland worlds through the old API and the pack: must print "Kirkland identical"
node tools/pack-check.mjs --pack kirkland --sizes 1280x800,390x844
```

`regress-kirkland` takes 1-9 minutes. It skips the runs, and still prints "Kirkland identical: inputs unchanged
since ...", when no file that can move Kirkland's results has changed since its last pass (`--force` runs anyway). A
difference means the change moved Kirkland's results: undo it, or make it a generic option that Kirkland does not set.
`--update` rewrites the baseline: only when the project owner has agreed that Kirkland's results should change. A
change to the page's layout or behaviour also updates `ux-qa.md` and the checks in `tools/pack-check.mjs`.

## Where things live

| what | where | in git |
|---|---|---|
| draft place (code, content, research) | `places/<id>/` | yes (committed by the skill run; the public mirror excludes it) |
| page data of a draft | `places/<id>/data.json` | yes |
| metrics, screenshots | `.cache/places/<id>/` | no |
| snapshots | `sim/snap/<id>/` | no |
| live place | `sim/packs/<id>/` (runtime) + `packs/<id>/` (manifest, page, content) | yes |

## Before a draft can go live

Going live is the site owner's decision; the skill never does it. The site runs any place (its release loads each
pack, runs its metrics, scenes, snapshots and posters, and opens the frame with `&pack=<id>`). What a draft needs:

1. The manifest is ready: one short `aliases` entry (a URL name: lowercase letters, digits, dashes, unique on the site;
   the share card shows `roundaboutlab.com/<alias>` instead of the long page address), `published` (YYYY-MM-DD),
   `status: "live"`, `version`, a real `slug` and `place.city` / `cityZh`, `defaults`, designs with `asOf` and `source`
   that match the pack's (`page-content.md`, "manifest.json").
2. `node tools/pack-promote.mjs <id>` lists what it would copy and what still blocks it; with `--yes` it copies runtime
   files to `sim/packs/<id>/` and manifest / page / content to `packs/<id>/` (it refuses while anything blocks; it
   does not commit, release or deploy).
3. The site's release, `tools/validate-pack.mjs` and publish, run by the site's owner.
