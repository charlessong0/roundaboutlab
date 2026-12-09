# Architecture

Roundabout Lab has three layers: a simulation that runs in the browser, a static site that wraps it, and a tiny API for votes. Nothing needs a server to simulate.

```
sim/        the simulation: engine, places, the sim frame and a local page around it
packs/      what the site says about each junction (question, claims, named scenes, text)
portal/     static site generator: roundaboutlab.com
worker/     API: votes for the next roundabout, a capped visit counter (Cloudflare Worker + D1)
tools/      place tools (pack-new, pack-sanity, pack-metrics, page, pack-check), releases, snapshots, regression gate
data/       traffic counts and the roundabout catalog
places/     drafts of new places (made by the roundabout-page skill or tools/pack-new.mjs)
.claude/skills/roundabout-page/   the process from an address to a draft place, for coding agents
```

## The simulation (`sim/`)

- **Engine** (`sim/src/`): `sim.js` steps every vehicle (car-following, gap acceptance, lane changes, signals, close calls); `net.js` is the network kit places build their roads from (lanes, nodes, links, routes, overlap zones); `render.js` draws it with three.js; `odfit.js` turns a place's named demand inputs into its 15-minute origin-destination table; `geometry.js`, `rng.js` and `i18n.js` are helpers.
- **Places** (`sim/packs/<id>/`): a place is a pack. `pack.js` exports `definePack(kit)`, builds every design's road network from the kit, and imports nothing but its own sibling files. Demand and counts sit next to it (`demand.js`, `counts.js`), and so do place names (`strings.js`). Kirkland is place #1. Place logic belongs in the pack; `sim/src/packs.js` loads a pack by id (`?pack=<id>`, default `kirkland`), from `sim/packs/<id>/` or, for a draft, `places/<id>/`. Some legacy paths from before the split still default to Kirkland so older tools keep working: `sim/src/corridor.js` and `counts.js` re-export the Kirkland pack under the old entry point, `scenarios.js` is the first single-intersection model (used by `tools/calibrate.mjs`), and `sim.js` falls back to Kirkland's demand when a caller passes none. The pack API is documented in the skill's `references/modeling.md`.
- **The sim frame** (`sim/app.html`, `app.js`): the 3D view, status card, design switch, timeline and the Lab drawer. It is made to sit in an iframe; the page around it owns the brand, language, sharing and long text. `config.js` sets the default seed, the opening moment and the "what if" worlds.
- **A local page** (`sim/index.html`, `page.js`): the page the site renders around the frame, for development. `tools/page.mjs` fills its `data.json`.
- **Warm-up** (`warm.js`): fast-forwards designs in workers, off the main thread, and hands back snapshots.

### The frame API

Same origin, so the page calls `iframe.contentWindow.app` directly:

| Call | What it does |
|---|---|
| `getScene()` / `setScene(s)` | read or restore the full state: design, what-if world, period, clock, slider timeline, fixes, crashes, camera, followed car, comparison |
| `status()` | `{ ready, t, playing, design, variant, period, seed }` |
| `go(scene)` | open a named scene on the default world, e.g. `{ design: 'interim2026', period: 'PM', t: '17:40', follow: { leg: 'S' } }` |
| `setVariant(v)` / `show({ design, variant })` | switch the what-if world or the design at the current clock |
| `keep([...])` / `live([...])` | keep extra worlds running in lockstep / read their live numbers |
| `pause({ sleep })` / `resume()` | stop stepping; `sleep` also stops drawing (the page sleeps the frame when it scrolls away) |
| `story(items)` / `storyAt(id)` | the scenario card: the page's question and claims, one at a time |

The frame posts events to the page as `{ source: 'rl-app', type }`: `ready`, `scene`, `story`, `more`, `numbers`, `help`, `lab`, `moment` (the end-of-rush ranking).

### Share links

A scene is a URL fragment, so it never reaches the server:

```
#v=1&rel=2026.12.09-e79aac5&d=interim2026&w=noRamp&p=PM&t=63600&b=0,0.1,1&log=61330,20,0.1,1&crash=interim2026@61450&cmp=signal2022
```

`rel` pins the release (old releases stay online, so old links replay on the engine they were made with); `d` design, `w` what-if world, `p` period, `t` clock in seconds, `b` the starting sliders (traffic %, bad-driver share, rerouting), `log` slider changes over time, `crash` staged crashes, `cam` / `fol` camera and followed car, `cmp` the design side by side, `pl=0` paused. `portal/static/scene.js` encodes and decodes it.

## A pack (`packs/<id>/`)

- `manifest.json`: the id and URL slug, OSM junction ids and short aliases, names in Chinese and English, the place, the designs (with kind, date and source), approach names, metric run settings, sources. It also names the sim frame (`frame`), the snapshot tool (`snapshotTool`) and the page (`page`).
- `page.json`: the one question, the named scenes (`{ design, variant?, period, t, follow? }`), the claim cards, the claims, and the UI text. Text takes placeholders such as `{{PM.interim2026.delay}}` (release averages) and `{{scene.hero.E85.d}}` (what a named scene shows on screen).
- `content.<lang>.md`: the long text (sources, method, what each design is).

**Claims keep the text honest.** Each claim is a comparison over the release's numbers, such as `cause.PM.interim2026.noRamp.legs.E85 < 0.5 × PM.interim2026.legs.E85`. A release whose numbers no longer support a sentence stops the site build until the text is rewritten.

## Releases (`tools/release.mjs`)

A release is an immutable folder, cut from a git commit:

- `app/`: the simulation as committed, with fresh snapshots made by the pack's snapshot tool.
- `metrics/`: full-rush runs of every design averaged over three seeds, per approach, plus the "cause" runs (each assumed boundary switched off) and every named scene at the frame's seed.
- `media/`: posters equal to the frame's first live picture, share cards and thumbnails.

`tools/validate-pack.mjs` checks the pack contract and size budgets (first playable ≤ 1.5 MB, whole pack ≤ 10 MB). It then opens a shared scene twice in clean browsers and requires them to match vehicle for vehicle. `npm test` (`tools/regress-kirkland.mjs`) guards the engine: twelve Kirkland worlds must produce bit-identical snapshots.

## The site (`portal/`)

`portal/build.mjs` writes a static site into `dist/`:

- Home, the junction pages (zh and en), city pages and the map, all from the catalog.
- Replay-code pages: short codes shown at the end of videos.
- `sitemap.xml`, `robots.txt`, `llms.txt`, and headers with a strict CSP.

Every published release stays online under `/assets/rel/<release>/`. The page shell (`portal/static/shell.js`) shows the poster first, fades the live frame in, restores shared scenes, keeps the URL in step with the scene, and sends one small session summary.

`tools/publish.mjs` does the lot: it cuts a release (or reuses one when the engine is unchanged), builds, validates and deploys to Cloudflare Pages.

## The API (`worker/`)

A Cloudflare Worker with a D1 database, on the free tier by design:

- `POST /v1/vote`, `DELETE /v1/vote`: +1 a roundabout you want next (Turnstile-checked, rate-limited per device and per IP; IPs are stored only as salted hashes).
- `GET /v1/counts?state=WA`: vote counts for the map (edge-cached).
- `POST /v1/s`: one session summary per visit (capped per day).
- `GET /health`.

Run it locally with `npm run api`. `npm run portal` builds the site against it and serves it on port 8090.
