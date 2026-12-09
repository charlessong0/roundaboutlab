# AGENTS.md

Notes for coding agents (Claude Code, Codex, Cursor, ...) working in this repo. Humans: start with the
[README](README.md).

## What this repo is

A browser microsimulation of real roundabouts, plus the process that turns an address into a page about one.

- `sim/src/`: the engine: lanes, nodes, signals and drivers. Place logic belongs in packs. A few legacy paths from
  before the engine / place split still default to Kirkland so older tools keep working: `scenarios.js` (the first
  single-intersection model, used by `tools/calibrate.mjs`), `corridor.js` and `counts.js` (re-exports of the
  Kirkland pack), `i18n.js`, and `sim.js` when a caller passes no demand. Don't add to them.
- `sim/packs/<id>/`: a live place. `pack.js` builds the road network with the kit, `demand.js` says who drives
  where and when, `strings.js` names things. Kirkland is the only live place.
- `packs/<id>/`: that place's page: `manifest.json`, `page.json` (the question, named scenes, claim cards),
  `content.en.md` / `content.zh.md` (the long text).
- `places/<id>/`: drafts. Created by `tools/pack-new.mjs`; invisible to the site.
- `.claude/skills/roundabout-page/`: the skill that takes an address to a draft place. Claude Code loads it as a
  skill; other agents read `SKILL.md` directly.
- `tools/`: Node CLIs (below). `portal/` and `worker/`: the site that hosts the places (roundaboutlab.com).

## If you were asked to build a page for a roundabout

Follow `.claude/skills/roundabout-page/SKILL.md` from phase 0. Read `references/lessons.md` first. The skill
has gates; do not skip them, and stop where it says to ask.

## Commands

```bash
npm install                                   # three.js, Playwright (headless Chrome for the page checks)
npm start                                     # http://localhost:8085  (PORT=8086 npm start for a second server)
                                              # a draft's sim: http://localhost:8085/app.html?pack=<id>
                                              # its full page, after tools/page.mjs: http://localhost:8085/?pack=<id>&lang=en

node tools/osm-junction.mjs --lat .. --lon .. # what OpenStreetMap knows about a roundabout
node tools/pack-new.mjs <id> --lat .. --lon ..# start a draft in places/<id>/ from the commented starter
node tools/pack-sanity.mjs --pack <id>        # routes exist, nothing freezes, no cars driving through each other
node tools/pack-metrics.mjs --pack <id>       # 3-seed results per design (add --demand 0.8,1.2 if demand is estimated)
node tools/snapshots.mjs --pack <id>          # precomputed opening moments, so the page loads instantly
node tools/page.mjs --pack <id>               # runs the named scenes, fills the text, checks every claim
node tools/pack-check.mjs --pack <id>         # headless Chrome at 4 sizes x 2 languages; screenshots to look at

npm test                                      # the Kirkland gate: 12 simulated worlds must stay bit-identical
```

## Rules

**The engine stays generic.** Never special-case a place inside `sim/src/` or `sim/*.js`. A place needs something
new: add a general capability, use it from the pack.

**Run `npm test` after any change under `sim/`.** The simulation is deterministic (seeded arrivals and driver
types), so the Kirkland gate compares sha256 hashes of 12 simulated worlds. If it fails, you changed behaviour.
`node tools/regress-kirkland.mjs --update` is only for changes that are meant to move Kirkland, and the commit must
say why.

**Model what drivers do, the same rule for every design.** Never tune a parameter, or redraw a road, toward a
result. When a fix changes which design wins, say so.

**No numbers typed into page text.** Text uses placeholders (`{{PM.interim2026.delay}}`); every comparison it
makes is a claim in `page.json` that `tools/page.mjs` checks against the simulation. A broken claim stops the
build. Rewrite the text, not the check.

**Keep hot objects one shape.** Every field the sim may set on a segment or a vehicle is declared up front in
`Net.seg` (`net.js`) and `makeVehicle` (`sim.js`). Adding fields later makes V8's hot loops polymorphic and the
whole sim 1.5-2.4x slower.

**Regenerate snapshots after a model change** (`tools/snapshots.mjs`). Stale snapshots restore a world the code no
longer builds.

**Data.** Road geometry from OpenStreetMap or an agency's public drawings only; never trace Google imagery. Label
every assumed number where the page shows it. No personal data in outbound requests (geocoding, Overpass, search).

**Processes.** Other servers may be running on 8085 and nearby ports. Start yours on a free port, and stop it by
its PID, never with `pkill -f`.

## Seams you can rely on

| Seam | Where it is documented |
|---|---|
| Pack API: what `pack.js` receives and must return | `.claude/skills/roundabout-page/references/modeling.md` |
| Page content: `manifest.json`, `page.json`, placeholders, claims | `.claude/skills/roundabout-page/references/page-content.md` |
| Frame API: `window.app` and its `postMessage` events, for embedding | `docs/architecture.md` |
| Build steps, outputs and failures | `.claude/skills/roundabout-page/references/build.md` |

Everything else in `sim/src/` is internal and may change.

## How the model works

`docs/how-it-works.md`: car-following, gap acceptance, signals, demand, the safety surrogates, calibration, and
what is not modelled.
