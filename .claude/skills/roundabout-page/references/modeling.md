# Modeling a place: the pack API and the road vocabulary

A place is a **pack**: one folder whose `pack.js` builds the place's roads, demand, designs and page settings on top
of the shared engine. Drafts live in `places/<id>/`, live places in `sim/packs/<id>/` (Kirkland is
`sim/packs/kirkland/`, the biggest worked example). Start from the starter (`assets/starter/pack.js`, copied by
`tools/pack-new.mjs`): it is a complete, commented four-leg single-lane roundabout with a "lights instead" design, a
downstream signal and a what-if world. This file explains every field so you can turn it into a real place.

## Conventions

- Metres and seconds; speeds in m/s (13.4 m/s = 30 mph, 15.6 = 35 mph).
- World frame: x east, y north, the main junction at (0, 0). Angles in degrees, 0 = east, counter-clockwise (90 =
  north). OSM bearings (0 = north, clockwise) convert as `ang = 90 - bearing`; `tools/osm-junction.mjs` already prints
  the engine's convention.
- Right-hand traffic only. Rings circulate counter-clockwise.
- Lanes are numbered `k` from the median outward: on a two-lane approach `k: 0` is the left lane, `k: 1` the right.
- Never tune a number toward a result. Every number has a source in a comment, or says `assumed` / `synthetic`.

## The file

```js
import { DEMAND_INPUTS } from './demand.js';   // only sibling files: the same file runs in the browser and in Node
import { STRINGS } from './strings.js';
export default function definePack(kit) {
  const { Net, circleLoop, roundaboutNode, signalNode, linkCorridor, lanesOf, finishNet, HCM_GAP, fitDemand } = kit;
  const DEMAND = fitDemand(DEMAND_INPUTS);
  ...
  return { id, origins, dests, designs, defaultDesign, compareWith, defaultOpts, fixes, buildScenario, demand, view, config, strings };
}
```

`kit` is `sim/src/net.js` plus `sim/src/geometry.js` plus the demand builder `fitDemand` / `PROFILES`
(`sim/src/odfit.js`), assembled in `sim/src/kit.js`. The loader (`sim/src/packs.js`) finds
`sim/packs/<id>/pack.js`, else `places/<id>/pack.js`; the browser fetches both as `/packs/<id>/pack.js`
(`tools/serve.mjs` serves drafts there). Never import engine files from a pack, and never import a pack from engine
files.

## Pack fields

| field | what |
|---|---|
| `id` | the folder name (lowercase, digits, dashes) |
| `origins`, `dests` | leg ids where cars appear / leave the map. For a plain node leg both are the leg id. An off-ramp is origin-only, an on-ramp dest-only. Order = the order of queue tags |
| `designs` | `[{ id, kind: 'past'\|'current'\|'planned'\|'whatif', icon, fixes: [keys] }]` in card order. `icon`: `'roundabout'`, `'roundabout-work'`, `'signal'`, `'signal-new'` or an SVG string (viewBox 0 0 40 40). At most 9 (keys 1-9). The frame does not read `kind` (the site reads the manifest's); keep the two the same |
| `defaultDesign` | the design the page opens on (usually `current`) |
| `compareWith(id)` | which design "side by side" pairs with `id` first |
| `defaultOpts` | design options (fix chips), all off: `{ bypassS: false }` |
| `fixes` | `{ key: {} }` in chip order; labels in `strings.fix[key]`; a design takes a chip if `fixes` lists it |
| `buildScenario(designId, opts)` | builds a fresh scenario (below). Called many times; must be deterministic |
| `demand` | `kit.fitDemand(DEMAND_INPUTS)` with the inputs from `demand.js`, or a hand-built `{ periods: ['PM', 'AM'], odTable(period), rows?(period) }` (below) |
| `view` | how the place is shown (below) |
| `config` | `{ seed, heroT: { PM: '17:40' }, start: { PM: '15:50' }, defaultPeriod: 'PM', variants: { name: { drop: [gate sink ids], periods: ['PM'] } }, openCompare?, openSingle? }` |
| `strings` | `{ zh: {...}, en: {...} }`: the place's text in the frame (keys listed at the top of the starter's `strings.js`) |

`config.openCompare: '<design>'` and `config.openSingle: { design, t? }` are for places whose answer is "today's
design is fine" (story.md §5): with them the page opens on the contrast. This paragraph is the one description of
the mechanics; ux-qa.md has the check. Wide screens open side by side, today's design
beside `openCompare`; portrait phones (frame width <= 640 px) open `openSingle.design` alone at `t` (default: the
opening clock), with today's design one tap away. Restart returns to that opening scene. With `openSingle` set, a
named scene carrying `compare` opens on phones as the compared design alone, and while a design other than today's is
shown the status card's comparison line shows today's numbers first, then this design's, named by
`strings.cmpDesign[design]` (default: the design's name; today's world stays live alongside, even on phones). Leave
both out otherwise (Kirkland does).

`config.variants` are what-if worlds: the same design with the named gates removed (one question = one world =
one difference). Removing gates is the only thing a variant can do: a world with different demand or a different
driver mix is not a variant (story.md §4). The dock's switch goes to the first variant valid in the current period;
its labels are `strings.varLbl / varTip / varOff / cmpWorld / notYet(t) / variant[name]`. With `variants: {}` the
frame hides the switch.

### Manifest and pack agree

`pack-metrics` runs the manifest's designs and periods, `page.mjs` reads them, and the site counts them, so:
the manifest's `designs` have the pack's ids in the pack's order; the manifest's `periods` are among
`demand.periods`; a `manifest.causeRuns` variant with the name of a `config.variants` entry drops the same gates
(scenes and the dock use `config.variants`, the `{{cause.*}}` placeholders use `causeRuns`; a cause run may also be a
world of its own, such as Kirkland's `neither`); every scene's `variant` is in `config.variants`. `pack-sanity`
checks all four (row `manifest`).

## The scenario object

`buildScenario` returns what the sim and the renderer take. Build the roads, then let `finishNet` do the rest:

```js
const net = new Net();
const A = roundaboutNode(net, specA);              // or signalNode, or your own roads
const fin = finishNet(net, { nodes: [A], origins: LEGS, gates: GATES, heightAt: null });
return { ...fin, id, opts, kind: 'roundabout', twoLane: false, signal: null, signals: [], meters: [],
         origins: LEGS, dests: LEGS, demand: DEMAND, view: VIEW };
```

- `finishNet` enumerates routes (every origin to every sink, at most 3 lane changes, no U-turns), collects each
  origin's approach lanes, numbers the yields in `nodes` order, adds overlap zones (`gradeSeparated(a, b)` marks
  samples that are on different levels), puts a gate stop near the end of every lane into a gated sink, and sets grades.
- `kind`: `'signal'` when the main node is a signal (LOS bands and labels), else `'roundabout'`.
- `twoLane`: one flag for the whole scenario. It only matters for entries that yield to a single circulating lane:
  with `false` they get the single-lane forcing behaviour calibrated against HCM. Entries into a two-lane ring yield
  to two lanes and never get it, whatever the flag. So: `true` when every ring in the scenario has two lanes (Kirkland),
  `false` when any ring has one lane (a chain of single- and two-lane rings: `false`).
- `signal: { groups }` and `signals: [{ node, phases: ['P1', 'P2', ...] }]` for every signal node (merge the
  `groups` of all signal nodes; phase order = the cycle).
- `meters: [{ starved: originId, meter: legId }]` for metering signals (below).

## Roundabout node

```js
roundaboutNode(net, {
  id: 'A', loop: circleLoop(0, 0), centers: { A: [0, 0] },
  Ro: 19,                          // outer edge of the circulatory roadway (m from the centre): entries yield here
  ring: [{ r: 16.5, w: 5.0 }],     // circulating lanes, outermost first: centreline radius and width
  legs: [{ id: 'N', lobe: 'A', ang: 90, far: 200, vmax: 13.4,
           entry: [{ k: 0, ring: 0, allow: ['E', 'S', 'W'] }],
           exit: [{ k: 0, ring: 0 }] }, ...],
  gap: HCM_GAP, barrels: false,    // barrels: work-zone cones on the ring (drawing only)
});
```

- **Loop shape**: `circleLoop(cx, cy)`; or `stadiumLoop(xWest, xEast, cy, waist)` for an oblong ring (two lobes joined
  by straight sides pinched in by `waist` m; Kirkland's peanut). With a stadium, `centers` has a point per lobe
  (`{ W: [x, y], E: [x, y] }`) and each leg names its `lobe`.
- **Radii from OSM**: `osm-junction` gives the ring way's mean radius R (OSM usually draws the ring way on the
  centreline of the circulating roadway). Single lane: `ring: [{ r: R, w: 5 }]`, `Ro ≈ R + 3`. Two lanes:
  `ring: [{ r: R + 2.3, w: 4.6 }, { r: R - 2.3, w: 4.6 }]`, `Ro ≈ R + 5` (Kirkland's 114th: R 22.7, Ro 27.5). Ring
  index 0 is the outer lane, 1 the inner. `Ro` must clear the outer lane's edge (`r + w/2`).
- **Legs**: `ang` from the arm bearing; `far` how far the leg is drawn and simulated (long enough for the queues you
  expect: 150-300 m); `vmax` the approach speed; `median` the gap between directions (default 2.6 m). The median is
  also what keeps a leg's entry and exit curves apart at the ring: on rings with `Ro` under ~25 m start at 4-6 m (real
  splitter islands are that wide near the ring; OSM's split entry and exit ways meet the ring 15-25 m apart). With
  2.6 m on small two-lane rings the inner-lane entry and exit curves clip at the yield line (Woodinville: 1.2
  overlapping pairs/s, a hard `pack-sanity` failure; 5 m brought it to 0.1).
- **Entry lanes**: `{ k, ring, allow }`: which ring lane the lane enters and which legs it may exit to. From OSM
  `turn:lanes` (`left|through;right` -> `k 0` left+through, `k 1` right...): map each lane's arrows to exit legs by
  angle. Two-lane entries are usually `k 0 -> ring 1` (left / through) and `k 1 -> ring 0` (through / right).
- **Exit lanes**: `{ k, ring }`: which ring lane feeds it.
- **Slip lane** (right-turn bypass): `slip: { to: legId }` on the leg. Pass the legs through `withSlipLanesSel(legs,
  [legIds])` to give the slip its own approach lane (as when the pavement has a dedicated right-turn lane); without it
  the outermost entry lane splits into slip and entry 50 m out. `slip.through: true` makes the slip run on as an
  extra lane of the target leg to its end instead of merging.
- **Metering**: `meter: true` on a leg puts a meter signal on its entry lanes; the scenario's
  `meters: [{ starved: 'S', meter: 'W' }]` turns leg W's meter red while origin S has 5+ cars waiting.
- **Gap acceptance**: `HCM_GAP` (single / right / left lane critical headway and follow-up, calibrated to HCM 6
  capacity within about ±11%). Leave it.

## Signal node

```js
signalNode(net, { id: 'A', legs: [
  { id: 'N', center: [0, 0], ang: 90, far: 200, rStop: 14, vmax: 13.4,
    entry: [{ k: 0, allow: ['W'], phases: ['P1'] }, { k: 1, allow: ['S', 'E'], phases: ['P2'] }],
    exit: [{ k: 0 }, { k: 1 }] }, ...] });
```

- `rStop`: stop bar distance from the centre. Every leg may have its own `center` (a signal spread over a wide area).
- `phases`: the phase ids the lane is green in. A lane green in two phases is an overlap (right-turn overlap). The sim
  times the cycle with Webster's method from the busiest hour (turning lanes at 1,450 veh/h of green, through 1,750).
- `free: true`: no stop bar and no phases (a free right turn); the cycle never holds it.
- `median` per leg, as on roundabout legs (default 1.8 m on signal legs). A signal leg that is one end of a link must
  use the same median as the other end (usually a ring's 4-6 m), or the link's lanes jog sideways where they meet.
- **No permissive left-turn gap logic**: two crossing movements green at the same time are resolved first-come inside
  the box (they never drive through each other, but a left does not wait for oncoming traffic as it should). Give
  lefts their own phase, or use split phasing (each approach its own phase, as the starter's "lights instead").
- Right turn on red is not modelled.

## Links between nodes

Two nodes joined by a road (Kirkland: 114th roundabout -> 140 m of NE 85th -> the peanut):

```js
// A's leg 'C' (ang 0, far 125, link: true) and B's leg 'C' (ang 180, far 125 from B's centre, link: true) end at the
// same point; their lanes line up when both use the same median
linkCorridor(net, lanesOf(A.exitLast, 'C'), lanesOf(B.approachFirst, 'C'));   // eastbound
linkCorridor(net, lanesOf(B.exitLast, 'C'), lanesOf(A.approachFirst, 'C'));   // westbound
```

`link: true` legs are neither origins nor sinks. `linkCorridor` cuts the lanes into ~25 m chunks with lane changes
at three places; if the far end has more lanes, the upstream lanes line up with the middle ones and pockets open on
both sides. Drivers change early when there is a gap and must stop and force in at the last chance.

**Link length.** Each node's approach starts its entry curve `Ro + 30` m from that node's centre (a signal leg: at
`rStop`), and a lane change needs ~15 m between the end of one chunk and the start of the target lane's chunk two
pieces on. On a short link between two rings (Woodinville: 133 m centre to centre, ~45 m of straight road left) no
lane change gets built, so an entry lane that the upstream exit does not feed directly is unreachable and
`pack-sanity` reports missing routes. Then either give the downstream entry as many lanes as the upstream exit feeds
(and say so in the pack: the real flare is lost), or move the meeting point (`far` of the two legs) towards the
smaller ring. Fewer lanes downstream than upstream are not supported at all: an upstream lane with no downstream
partner dead-ends.

`queueLaneChanges(net, sinkId)`: before a downstream signal, drivers pick the shorter line (the last 150 m into the
sink get optional lane changes). Call it before `finishNet`.

Anything else (freeway ramps, a cloverleaf, a frontage road) is built from `net.seg(points, { kind, vmax, origin,
sink, ... })`, `net.link(a, b)`, `connector(p0, dir0, p1, dir1)` and stops (`net.stop(seg, s, 'cross', { major:
otherSegId, sMajor, dConf })` = yield to the lane `major` before merging). Kirkland's `cloverleafNode` in
`sim/packs/kirkland/pack.js` is the worked example. Segment kinds: `approach`, `entry`, `ring`, `exitc`, `exit`,
`main`, `ramp`, `bypass`, `box`, `lanechange`. Declare every segment field in `Net.seg` (`sim/src/net.js`) if you add
one: the sim's hot loops need every segment to have one shape.

## Checklist: small rings and chains of rings

From the Woodinville test (three rings on one road, a partial two-lane main ring); each item cost time once.

- **Medians 4-6 m** on rings under ~25 m (see Legs). Run `pack-sanity` early: its overlap row names where cars clip.
- **Links**: check the length rule above before giving a short link more lanes downstream than upstream.
- **Partial two-lane ("2x1") rings** are common in Washington (OSM tags the ring way piece by piece, e.g. 2/1/2/1;
  `osm-junction` lists the ring piece by piece on its `PIECES` line).
  The engine's ring lanes run all the way round, so pick the arc that carries the question's peak movement and model
  it exactly: every other movement on one ring lane (the inner one), and only the entry lane that really gets its own
  circulating lane on the other, with exits fed accordingly. Say on the page which arc is approximated and in which
  direction it biases (pessimistic is acceptable, optimistic is not), and run a bound: the same design with one
  circulating lane all round (an option in `defaultOpts` that no design lists). If the answer flips inside the bound,
  the lane layout is a question for a local, with the threshold.
- **`twoLane: false`** when the chain mixes single- and two-lane rings (see the scenario object).
- **Route search limits**: by default at most 14 ring pieces and 40 segments per route. A trip three-quarters of the
  way round several rings can come out unroutable; `pack-sanity` names the pair. Either drop it in `demand.js` with a
  comment (a few vehicles an hour; `noRoute: ['V>Q']` in the inputs), or raise the limits for this pack only: `finishNet(net, { ..., routeLimits: {
  maxRings: 20, maxDepth: 60 } })`. Raising them also adds longer alternatives for other trips, so re-run
  `pack-sanity` and compare the knockouts; never change the defaults (every live place was built with them).
- **Portrait camera for a long corridor**: `view.portrait.dist` from the starter is for one ring. Aim `target` at the
  middle of the chain and raise `dist` until both end rings and their arms fit at 390x844 (Woodinville: ~360 m of
  corridor needed 980). Look at `*-390x844-first.png` before anything else on the phone.
- **Signal designs linked to rings**: give the signal's link legs the rings' median (see Signal node).
- **The data rung in the Lab**: the frame's traffic slider names the place's data rung at 0% from
  `strings.<lang>.trafficStops` (the frame's own default is a neutral "Base"). The starter's `strings.js` sets the
  synthetic wording; change it with the rung (`['Estimated']`, `['Counted']`, and their zh forms). `pack-sanity` warns
  when it disagrees with `demand.js`'s `rung` and `manifest.provenance.counts`.

## Gates (boundaries that hold traffic back)

A gate is keyed by the sink it sits on and by period; every lane into that sink gets a stop 6 m before its end.

```js
const gates = {
  E: { PM: { cycle: 90, green: 50, offset: 0, from: 0, to: 86340 } },   // a downstream fixed-time signal (offset optional, default 0)
  NBon: { PM: { vph: 900, from: toSec('16:15'), to: toSec('18:15') } }, // a metered / jammed on-ramp: 1 car per 3600/vph s
};
```

Walk 300-600 m out along every leg in OSM for candidate gates (signals, ramps, lane drops). A page without its
boundaries usually cannot reproduce the queue locals know. Each gate is a candidate what-if variant (`drop: ['E']`).

## Height, grades and bridges

- `heightAt(x, y)` (metres, or `null` for flat) on the scenario: every lane's `grade` slows uphill acceleration, and
  the renderer lifts roads, cars and terrain. Kirkland's trench is the example (`trenchHeight`).
- A lane that crosses another on a bridge: `seg.lift = [{ sa, sb, H, R }]` (rise to `H` m between `sa` and `sb` along
  the lane, ramping over `R` m), and a `gradeSeparated(a, b)` predicate passed to `finishNet` so the two lanes get no
  overlap zone there.

## Demand

`demand.js` names the inputs (daily volumes with peak and direction shares, or peak-hour inflow with turn shares; a
profile per period) and `pack.js` builds the demand with `kit.fitDemand(DEMAND_INPUTS)` (`sim/src/odfit.js`; the
input format is in `demand.md`, "Writing demand.js"). `kit.PROFILES` holds the named 15-minute shapes. Whatever builds
it, `demand.odTable(period)` returns one row per 15 minutes: `{ end: 'HH:MM', od: { origin: { dest: vehicles } },
truck: { origin: share }, total }`. The rush runs from the first row's end minus 15 minutes to the last row's end.
`rows(period)` (optional) are other 15-min rows that set the clock and pick the busiest hour (Kirkland: its 114th
counts). Periods must be named `'AM'` and/or `'PM'` (the frame has those two buttons). Arrivals are Poisson per OD
pair from a seed, identical for every design. See `demand.md` for where the numbers come from.

## View (how the place is shown)

```js
view: {
  center: [x, y], orbitAz: 250, overview: { el: 55, dist: 330, fitAspect: 1.3 }, top: 420,
  portrait: { az: 180, el: 72, dist: 560, target: [x, y] },   // phones: az 180 = looking east (east runs up the screen)
  fog: [450, 1100], fogPortrait: [800, 1600], sun: [x, y], glow: { at: [x, y], r: 360 },
  terrain: { x: [-1500, 1500], y: [-1500, 1500], fineX: [a, b], fineY: [a, b] },   // fine grid only where heightAt varies
  nodes: { A: [x, y] },                                  // callout anchors: strings.nodes[design][nodeId]
  queueTags: [{ id: 'eastQ', sink: 'E', at: 0.6, band: false }],   // extra queue tag on the last stretch into a sink
  decor: [{ id: 'overpass', kind: 'overpass', at: [[x, y]], ang: 90, width: 21, height: 8.5, length: 900, lanes: 5, baseAt: [0, 0] }],
}
```

`overview.dist` is the camera distance; `fitAspect` the frame aspect below which it steps back (so the whole place
fits). Approach tags sit 62% along each origin's first approach lane. A queue tag counts cars slower than 3 m/s on
road that leads only to its sink; `band: true` draws its gate's active hours on the timeline. The frame API's
`live().nbOnQ` is the first queue tag's count.

## Adding a design

- **Past** and **planned**: optional layers, built only with their own lane-fact sheet (story.md §4). Past: agency
  drawings and plan sheets, dated imagery as a reference for the switch-over. Planned: the plan as drawn, every
  assumed lane use marked. As-of date and source in the manifest.
- **What if**: the folk alternative people argue for ("put the lights back"), built honestly (proper phasing, sensible
  lanes).
- **Fixes** are smaller: a bypass lane, lefts from both lanes, metering. Each is an option in `defaultOpts`, read
  by `buildScenario`, listed in `fixes` and in the designs that take it.

Every design sees the same cars (same arrivals, same drivers). A design that lets fewer cars in must not look
smoother: `pack-sanity` reports cars waiting off-map.

## What the engine cannot do yet

- Left-hand traffic.
- Pedestrians, crosswalks, bikes, buses and bus stops.
- Permissive left turns at signals (see above), actuated signals, right turn on red, signalised roundabouts.
- Turbo roundabouts (spiral markings), three-lane rings (the code allows more ring lanes; untested), mini-roundabouts
  with a traversable island (a small circle works; trucks mounting the island do not).
- Ring lanes that exist on part of the circle only (partial two-lane, "2x1" rings) and lane changes inside a ring:
  approximate as in the checklist above. (Adding them is a few hours of engine work: per-lane arcs in
  `roundaboutNode`, a merge or a lane drop where an arc ends, yields that see only the lanes present, the renderer's
  ring markings, and the Kirkland regression; ask before starting it.)
- U-turns (routes never use the same ring segment twice, and origin = destination is skipped).
- Periods other than `AM` / `PM`; more than one what-if switch on the dock (more variants work in scenes and cause
  runs); decorative layers other than `overpass`.
- Growth over time (use the Traffic slider), incidents other than "stage a crash", weather.

**The rule for gaps**: extend the engine generically, never fork it, never special-case a place in engine files
(`sim/src/*`, `sim/app.js`, `sim/warm.js`, `sim/page.js`). Put the new capability in `net.js` / `sim.js` /
`render.js` behind data a pack sets, keep Kirkland's data path unchanged, then run `node tools/regress-kirkland.mjs`
(must print "Kirkland identical") and `node tools/pack-check.mjs --pack kirkland --sizes 1280x800,390x844`
(build.md §8). If a gap takes more than about an hour to close generically, stop and ask.
