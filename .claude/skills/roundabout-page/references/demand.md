# Phase 3: demand

Purpose: give the model a believable rush: how many cars arrive on each arm every 15 minutes and where they go.
Use real data where it helps the story; otherwise labelled assumptions. Project rule: it need not be fully real;
if real data adds nothing to the story, our own synthetic data is fine. Do not chase calibration.

Output: `places/<id>/demand.js` (imported by `pack.js`), raw inputs in `places/<id>/data/` with a `SOURCES.md` or a
`source` field in each file, and `manifest.provenance`.

Gate: `kit.fitDemand` loads the inputs without an error (load the pack, or any tool that does); the rung is recorded
in `demand.js` (`rung`), in `manifest.provenance.counts` (`counted` / `partial` / `estimated` / `synthetic`) and in
the Lab's label (`strings.<lang>.trafficStops`), and later on the page; every assumed number is named in `demand.js`
with a comment saying it is assumed. (The light-demand run needs the place's own roads: it is part of the phase 4
gate, `pack-sanity`'s `light` row.)

## The data ladder: stop at the first rung that makes the story land

| Rung | What | Where to look | `provenance.counts` |
|---|---|---|---|
| 1 | Turning-movement counts, 15-minute, every movement | city / county traffic engineering, council packets (traffic studies attach them), consultants' studies for nearby developments, state DOT intersection counts | `counted` |
| 2 | Some counts (one junction of two, one period, ramp volumes) plus estimates for the rest | same, plus state ramp reports (WSDOT Ramp & Roadway Report), regional count portals | `partial` (Kirkland) |
| 3 | Daily volumes (AADT) per arm, with peak and direction factors and assumed turn shares | state traffic count maps / portals, city count maps, older studies | `estimated` |
| 4 | Synthetic by road class (no counts at all) | the defaults below | `synthetic` |

Rules:
- Spend at most ~15 minutes looking for rung 1-2 data for an ordinary place. If a study exists but is a large PDF,
  ask before downloading (state name, source, size).
- Data date matters: say the year; growth since then is the "Traffic" slider's job, not yours.
- Data can sit in an unexpected report, and real data can flip a result (`kirkland-case.md`, phase 3). When that
  happens, run cause runs before touching the model, and report the flip.

## Rung 3: from AADT to a peak hour

In Washington State, `node tools/aadt.mjs --lat <lat> --lon <lon> [--r 1500] --out places/<id>/data/wsdot_aadt.json`
lists the counted daily volumes on state routes near the junction (WSDOT Traffic Data GIS service: AADT, truck
shares, data year, distance and bearing from the point). It covers state routes only: city and county arms need a
city count map or an assumed volume. Elsewhere, look for the state's own count portal.

Defaults chosen for this skill (typical planning values, not from the Kirkland sources; adjust when the agency
publishes its own):

- **Peak-hour volume** = AADT x K. K (share of daily traffic in the peak hour): 0.09 urban / suburban arterials
  (range 0.08-0.10), 0.10-0.12 for rural or recreational roads, 0.08 for very congested urban roads (the peak spreads).
- **Peak direction** = peak-hour volume x D. D (share in the heavier direction): 0.55 for a balanced arterial,
  0.60-0.65 for a commuter road into or out of a job centre. Morning heavy one way, evening the other.
- **Truck share**: 2-4% on local and collector roads, 5-8% on arterials near industry or freeways (assumed).
- **Two periods** only if the place has two different rushes (Kirkland: AM and PM with different worst legs). One
  is fine. A school or ferry place may need a short special period instead.

## Turn shares (assumed when no counts exist)

Defaults for this skill, by the class of the arm a car arrives on and the class of the exits (adjust to what the
dossier and local testimony say; write each adjustment's reason):

- Split an arm's entering volume across the other arms in proportion to their **attractiveness**: primary 3,
  secondary 2, tertiary 1.5, residential 0.6, service / driveway 0.2 (relative weights, invented defaults).
- U-turns: 1-2% on arterials, 0 otherwise.
- Check flow conservation: the sum leaving each arm should be within ~15% of what AADT says leaves it; rebalance
  with a few passes of iterative proportional fitting (scale rows to entering volumes, columns to exiting volumes).
- Anything that is the story (traffic to the freeway ramp, to the school) should come from a source or a local's
  word, not from the weights.

## 15-minute profiles (shares of the period, invented defaults)

The engine reads 15-minute rows. Shapes for a 3-hour period (12 rows), as share of the period's total; scale so the
busiest four consecutive rows equal the peak-hour volume:

- **Commuter peak** (PM 15:30-18:30 or AM 06:00-09:00): 0.055 0.065 0.075 0.085 0.095 0.100 0.100 0.095 0.090
  0.085 0.080 0.075 (rises, a broad top, slow decay). Shipped as `kit.PROFILES.commuter`; write
  `profile: { start: '15:30', shape: 'commuter' }`.
- **School peak** (07:30-09:00 plus a sharp 15 min): background commuter shape, plus a pulse of 35-45% of the school
  arm's hourly volume in the 15 minutes before the bell, half of it in the 15 minutes after.
- **Weekend / leisure** (10:00-14:00 or a ferry / event wave): flat 0.08-0.09 per row, with pulses at known
  departure or event times.

Open the period 20-40 minutes before it gets busy: the page opens busy-but-not-jammed and the viewer watches the jam
form (see `build.md` for choosing the opening clock).

## Writing demand.js

`demand.js` holds named inputs only. `pack.js` hands them to the engine, which builds the 15-minute table:

```js
import { DEMAND_INPUTS } from './demand.js';
export default function definePack(kit) {
  const DEMAND = kit.fitDemand(DEMAND_INPUTS);   // pass it as the scenario's and the pack's `demand`
```

`kit.fitDemand` (`sim/src/odfit.js`) is the same procedure for every place, so a place cannot quietly change how its
numbers become cars. It checks the inputs and throws a readable error (a leg missing from a table, shares that do not
sum to 1, a profile shorter than 4 rows, a period other than `AM` or `PM`). After fitting daily volumes it checks every
leg's inbound and outbound peak-hour target: if any is missed by more than 2%, the targets cannot all be met without
U-turns (one leg sends in more than the other legs can take out, or the reverse), and it throws with target and fitted
volume per leg; revisit `daily`, `inbound`, `attract` and `noRoute` for the marked legs. It returns `{ periods,
odTable(period), rung, inputs, fit }`, `fit` being `{ passes, maxResidual, byPeriod }`.

Common fields: `rung` (`counted` / `partial` / `estimated` / `synthetic`, as in `manifest.provenance.counts`),
`legs` (every leg id the tables use), `truck` (one share for every origin, or `{ leg: share }`), `noRoute`
(optional `['V>Q']`: pairs no design can route; kept at 0), and `periods` (`PM` and/or `AM`, each with its own
numbers and profile). Each period takes one of two shapes.

**From daily volumes (rung 3).** Two-way AADT per leg x `peakShare` (K) gives the peak hour; `inbound` (the share of
each leg's peak-hour traffic arriving, from D) splits it in and out; outbound is scaled so the totals match; a seed
table weighted by destination `attract` (no U-turns, `noRoute` at 0) is fitted to both by iterative proportional
fitting (60 passes, rows then columns). From woodinville-145th:

```js
export const DEMAND_INPUTS = {
  rung: 'estimated',
  legs: ['N', 'E', 'W', 'P', 'Q', 'S', 'K', 'V'],
  daily: { S: 17000, W: 11000, N: 9000, E: 5000, K: 1500, V: 2500, P: 800, Q: 1000 },  // counted or assumed, each commented
  attract: { S: 3, W: 3, N: 2, E: 1.5, K: 0.6, V: 0.6, P: 0.2, Q: 0.6 },               // road-class weights (above)
  truck: { S: 0.052, W: 0.029, N: 0.02, E: 0.02, K: 0.02, V: 0.02, P: 0.02, Q: 0.02 },
  noRoute: ['V>Q'],
  periods: {
    PM: { peakShare: 0.09, inbound: { S: 0.6, W: 0.45, N: 0.45, E: 0.4, K: 0.45, V: 0.5, P: 0.5, Q: 0.45 },
          profile: { start: '15:30', shape: 'commuter' } },
  },
};
```

**From peak-hour inflow and turn shares (counted turns, or synthetic).** `peakIn` is vehicles per hour entering
from each leg in the busiest hour; `split[origin]` gives the share going to each destination (summing to 1). From the
starter:

```js
export const DEMAND_INPUTS = {
  rung: 'synthetic',
  legs: ['W', 'E', 'N', 'S'],
  truck: 0.03,
  periods: {
    PM: { peakIn: { W: 800, E: 560, N: 470, S: 430 },
          split: { W: { E: 0.55, N: 0.25, S: 0.2 }, E: { W: 0.5, N: 0.2, S: 0.3 },
                   N: { S: 0.5, E: 0.3, W: 0.2 }, S: { N: 0.5, E: 0.25, W: 0.25 } },
          profile: { start: '16:00', rate: [0.55, 0.65, 0.75, 0.85, 0.95, 1, 1, 0.95, 0.85, 0.75, 0.65, 0.55] } },
  },
};
```

Profiles, one row per 15 minutes from `start`, at least 4 rows:
- `share: [...]` or `shape: 'commuter'`: shares of the period, scaled so the busiest four consecutive rows equal the
  peak hour (the defaults above are written this way).
- `rate: [...]`: each row's share of the peak hourly rate (1 = the peak rate; a row carries rate / 4 of the hour).

The table it builds, one row per 15 minutes (the shape the engine reads; `references/modeling.md`, "Demand"):

```js
{ end: '16:45', od: { W: { N: 31, E: 80, S: 12 }, N: { ... } }, truck: { W: 0.03, N: 0.02 }, total: 412 }
```

A place with counted 15-minute rows by origin and destination (rung 1-2) may write that object itself instead
(Kirkland: `sim/packs/kirkland/demand.js`, from its 15-minute turning counts and fitted ramp turns).

Practice:
- Put raw inputs in `data/` as JSON with `source`, `url`, `date`, `retrieved`; generate any derived table with a
  small script, never by hand-typing numbers into code (Kirkland: `tools/gen_counts.mjs` -> `counts.js`).
- Name every input as a constant at the top of `demand.js`, with a comment saying where it comes from or
  `// assumed: <why>`: daily volumes, K, D, attractiveness, truck shares, profile, gate capacities.
- Do not compute the table in `demand.js`; if an input shape is missing, extend `sim/src/odfit.js` for every place
  (an engine change: run the Kirkland gate).
- Boundaries that hold traffic back (a downstream signal, a metered or jammed on-ramp) are gates in the model, not
  demand changes; their capacity and active times are assumptions too (Kirkland: the I-405 on-ramp released 900
  veh/h, 16:15-18:15, assumed from a driver's report and the ramp's counted demand).

## Labelling and the ±20% rule

This section is the one statement of the rule; other files point here.

- The page says which rung it stands on, in "Where do these numbers come from" (see `page-content.md`): counted
  (source and date), estimated (from which daily counts, with "peak hour and turns assumed"), or synthetic ("typical
  traffic for roads of this size; not counted here").
- When the rung is `estimated` or `synthetic`, claims may only state **orderings and ratios** ("lights would be
  slower", "the north arm waits twice as long under lights"), never absolute minutes as facts; the minutes still
  appear through placeholders, qualified as the simulation's.
- Every claim on averages must hold at 0.8x and 1.2x demand: `node tools/pack-metrics.mjs --pack <id> --demand
  0.8,1.2`, then `page.mjs`. For `estimated` and `synthetic` demand `page.mjs` requires those runs and a claim that
  fails at a scale stops the build (`--lenient` downgrades it to a warning). Claims on `scene.*` keys (what the screen
  shows at 1x) are checked at 1x only. If the winner flips within ±20%, that flip becomes the answer: "at today's
  traffic X; with a fifth more cars, Y".
- With counted data (rungs 1-2) the ±20% runs are a sensitivity check: failures are warnings (`--strict`: errors).
