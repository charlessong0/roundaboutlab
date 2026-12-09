# Building and checking a place

The commands in order, what each writes, how long it takes, what "pass" looks like and what to do when it fails.
Timings are from a busy laptop; a quiet machine is 2-4x faster. Never judge performance from
wall-clock time on a loaded machine.

## 1. Start the draft

```
node tools/osm-junction.mjs --lat .. --lon .. [--r 600] --out places/<id>/data/osm.json
node tools/pack-new.mjs <id> --lat .. --lon .. [--osm w123] [--name "NE 85th St & 114th Ave NE"]
node tools/aadt.mjs --lat .. --lon .. [--r 1500] --out places/<id>/data/wsdot_aadt.json   # Washington state routes only
```

`pack-new` copies the starter to `places/<id>/` (pack.js, demand.js, strings.js, manifest.json, page.json,
content.zh.md, content.en.md, place.json if absent, data/), fills the id and name, the manifest's coordinates, slug
and junction id from `data/catalog/wa.json` (by way id, else the nearest roundabout within 150 m). It refuses an
existing folder (pass `--force` to overwrite the starter files; research files are kept) and any live id.

## 2. Preview while you model

```
npm run serve                       # tools/serve.mjs on :8085
PORT=8086 node tools/serve.mjs      # if port 8085 is already in use (never kill a server you did not start)
# while modelling (phases 3-5): the sim frame alone   http://localhost:8085/app.html?pack=<id>&lang=zh
# from step 6 on (after tools/page.mjs): the page      http://localhost:8085/?pack=<id>&lang=zh
                                    # (a person runs these in their own terminal; if your environment does not
                                    # let you start servers, rely on pack-check / pack-perf, which start their own)
```

A fresh draft has no `data.json`, so the page URL shows nothing useful until `tools/page.mjs` has run (step 6); the
frame URL works from the first `pack.js`. The page is `sim/index.html` around the frame `sim/app.html?pack=<id>`. Drafts are served at
`/packs/<id>/` from `places/<id>/` (runtime files only: .js, .json, images). Responses are `no-store`, but reload
with the cache disabled if a fix seems to do nothing. The frame can open without page data; the page needs
`places/<id>/data.json` (step 6). An embedded browser preview throttles when hidden: check visuals headless (step 7).

## 3. Model checks: `node tools/pack-sanity.mjs --pack <id>`

~10 s for a single junction, ~1.5 min for Kirkland. One table; exit 1 on a hard failure.

| check | pass | on failure |
|---|---|---|
| routes | every OD pair with demand has a route in every design | an `allow` list misses a leg, a leg has no exit lane on the needed ring, or a link does not line up (`far` of both legs must meet). A missing pair is a missing movement, not a demand problem |
| light | at 0.3x nothing is stuck (no trip older than 4 min, nobody off-map) | a deadlock: a lane that can never merge (a `cross` stop watching the wrong lane), a sink that cannot be reached, a signal phase nobody gets |
| freeze | at 1x cars keep leaving the map to the end | gridlock: look at the screenshot at the end of the rush; usually a lane change with no room or a gate too strong |
| overlap | new overlapping car pairs at the hero clock <= 1 per second (Kirkland 0.04-0.56, the starter ~0.5-0.9) | lanes that share pavement but are not linked: add the missing `net.link`, or a bridge (`lift` + `gradeSeparated`) |
| offmap | (report) cars still waiting off-map | a design that lets fewer cars in looks smoother than it is: say so on the page |
| grade | (report) warn above 8% | check `heightAt` |
| HCM | (report) measured entry flow vs HCM 6 at entries that stood queued | approximate (own ring lane only; blocked exits read low). A single-lane entry with a clear exit should read 0.8-1.1 |
| gate | (report) delay with each gate off | a gate with no effect is no suspect; a huge one is the page's question |

## 4. Numbers: `node tools/pack-metrics.mjs --pack <id> [--demand 0.8,1.2]`

Designs x periods x `manifest.metricsRun.seeds` (3) full-rush runs, plus `manifest.causeRuns`; ~1 min for a single
junction with `--demand` (45 runs), several minutes for an interchange. Writes `.cache/places/<id>/metrics.json` in
the release tool's shape (`PM.<design>.delay | worstLeg | worstDelay | queueAvg | callsPerHour | legs.<origin>`,
`cause.PM.<design>.<variant>.*`, plus `unserved` per leg). `--demand` repeats everything at those scales under
`scaled`; use it whenever demand is estimated or synthetic (`demand.md`, the ±20% rule).

**Choosing the seed shown on screen** (`config.seed`): for each seed in `delayBySeed`, compare it with the 3-seed
mean on the numbers the page talks about (each design's delay in each period, the legs and variants the cards
quote); pick the seed with the smallest total relative difference, so the screen tells the same story as the
averaged text. Kirkland: 23 of 7 / 11 / 23.

**Opening clock** (`config.start`): busy but not jammed, 20-40 minutes before the jam, so a visitor watches it form
within ~3 minutes at 5x. Check the status word at that clock with the chosen seed (`live()` / the screenshot).
**Hero clock** (`config.heroT`, the named scenes' `t`): the moment every suspect is visible at once (each queue the
page talks about is standing). Snapshots are made at both clocks.

## 5. Snapshots: `node tools/snapshots.mjs --pack <id>`

Each design and variant at the opening and hero clocks, both periods: `sim/snap/<id>/` (gitignored), seconds for a
single junction (Kirkland without `--pack`: `sim/snap/`, ~1 min). Re-run after any change to the pack, its demand,
its config or the engine. Without snapshots the page still works; it fast-forwards for a while on first load.

## 6. Page data: `node tools/page.mjs --pack <id> [--strict]`

Runs every named scene in `page.json` with the pack's seed, takes the metrics (drafts: `.cache/places/<id>/metrics.json`;
Kirkland and live places: the latest release), fills the `{{placeholders}}`, checks the claims and writes
`places/<id>/data.json` (Kirkland: `sim/data.json`). Seconds for a single junction.

- "the page no longer supports what it says": a claim failed. Rewrite the text and the claim; never the model.
- "missing value for {{...}}": a placeholder names a design, variant, leg or scene that does not exist.
- "warning: at demand x0.8 these claims fail": the claim rests on the exact demand. With estimated or synthetic
  demand, weaken it to what holds at every scale (an ordering, not a margin) or drop it; `--strict` makes it an error.

## 7. Page QA: `node tools/pack-check.mjs --pack <id> [--sizes 1600x900,390x844] [--langs zh,en]`

Headless Chrome on the preview page, zh and en at 1600x900, 1280x800, 390x844 and 360x640 (the last two as touch
phones). ~2 min for a single junction, 10+ min for Kirkland or a chain of rings on a loaded machine. Checks: load
(ready, no console errors, no failed requests), the opening (places with `config.openCompare` / `openSingle`: side by
side on wide screens, that design alone on phones), overflow, layout (status card, banner, dock and the recenter
pill in view and apart), every named scene, every design, the what-if switch, side by side, stage a crash, Lab open /
Esc, ride along / Esc (from a queue tag, or, when none is on screen, from a named scene that follows a car), the
scenario card open / fold, each claim card's button, and the same controls in zh and en. It starts its own
`tools/serve.mjs` on its own port (8099; `--port`), so no preview server is needed for it. Screenshots:
`.cache/places/<id>/shots/<lang>-<w>x<h>-<state>.png` (first, hero, card-<id>, compare, lab, text). **Look at them**
against `ux-qa.md`: a passing table does not mean the page reads well.

Frame rate (quality bar 5): `node tools/pack-perf.mjs --pack <id>` (its own server, port 8097): frames per second
and simulated seconds per second at 5x and 20x, desktop and phone viewports. Pass: median frame <= 20 ms, 90th
percentile <= 34 ms, at least 90% of the chosen speed. On a loaded machine a pass counts and a slow row is reported as
"not reliable"; re-run those on a quiet machine.

A scene that does not open in time is usually a clock outside the period, a variant not valid in that period, or a
missing snapshot on a slow machine (run step 5). A layout failure at 360x640 usually means a long design name: use
`designsShort`.

## 8. The Kirkland gate

After ANY edit to an engine file (`sim/src/*`, `sim/app.js`, `sim/warm.js`, `sim/page.js`, `sim/index.html`,
`sim/config.js`, `sim/strings.js`) or to a shared tool:

```
node tools/regress-kirkland.mjs         # 12 Kirkland worlds through the old API and the pack: must print "Kirkland identical"
node tools/pack-check.mjs --pack kirkland --sizes 1280x800,390x844
```

`regress-kirkland` takes 1-9 minutes. A difference means the change moved Kirkland's results: undo it, or make it a
generic option that Kirkland does not set. `--update` rewrites the baseline: only when the user has agreed that
Kirkland's results should change.

## Where things live

| what | where | in git |
|---|---|---|
| draft place (code, content, research) | `places/<id>/` | yes (committed by the skill run; the public mirror excludes it) |
| page data of a draft | `places/<id>/data.json` | yes |
| metrics, screenshots | `.cache/places/<id>/` | no |
| snapshots | `sim/snap/<id>/` | no |
| live place | `sim/packs/<id>/` (runtime) + `packs/<id>/` (manifest, page, content) | yes |

## Before a draft can go live

Going live is the user's decision and goes through the site's release, which is done separately, never by the skill.
`node tools/pack-promote.mjs <id>` prints what it would copy (`--yes` copies: runtime files to `sim/packs/<id>/`,
manifest / page / content to `packs/<id>/`; it does not commit, release or deploy). The site must first
support packs other than Kirkland. As of December 2026 it does not; these are the exact places:

- `tools/release.mjs`
  - both metrics workers import `sim/src/corridor.js` (`buildScenario`, `DEFAULT_OPTS`: Kirkland only). They must load
    the pack instead: `loadPackNode(id, dir)` from `sim/src/packs.js`, then `pack.buildScenario(design, { ...pack.defaultOpts })`
    and `makeArrivalsOD(period, demand, seed, pack.demand)` (the 4th argument; without it the demand is Kirkland's).
  - the scene worker counts `nbOnQ` and follows `{ leg: 'NBonQ' }` with Kirkland's sink `'NBon'` hard-coded: use the
    pack's `view.queueTags` (`tools/page.mjs` shows how).
  - it reads the seed and the variants from `<appDir>/<dirname(frame)>/config.js`, which is Kirkland's: use
    `pack.config.seed` / `pack.config.variants`.
  - it runs each pack's `snapshotTool` with no arguments, which makes Kirkland's snapshots: call
    `tools/snapshots.mjs --pack <id>` per pack (output `sim/snap/<id>/`).
  - posters open `<frame>?lang=..`: add `&pack=<id>` for other packs.
- `portal/build.mjs`: the stage's frame URL is `app/<frame>?lang=..`: add `&pack=<id>` (line ~163). The tables take
  `PM` / `AM` only (fine for now); `nbOnQ` in scene values is the first queue tag.
- `portal/static/shell.js`: the fallback frame URL (`.../app/<frame>?lang=..`, line ~56) needs `&pack=<id>` too.
  `portal/static/scene.js` maps every period that is not `AM` to `PM`.
- `tools/validate-pack.mjs`: imports `app/<dirname(frame)>/config.js` (Kirkland's `DESIGNS`, `snapB`) to find the
  opening snapshots: use the pack's designs and `sim/snap/<id>/` with `snapName` from `sim/src/packs.js`. Its replay
  test hard-codes `p=PM` and `t=61500` (17:05): use the manifest's `defaults`.
- The manifest of a promoted place carries `"kind": "pack"` and `"module": "pack.js"` (relative to
  `sim/packs/<id>/`); Kirkland's says `"kind": "monolithic-app"` and has no `module` (its code is
  `sim/packs/kirkland/pack.js` all the same).
- The page data of a live place other than Kirkland is `sim/packs/<id>/data.json` (the preview page fetches
  `packs/<id>/data.json`); the site builds its own page from the manifest and `page.json`, so it may not need it.
