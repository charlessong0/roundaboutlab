# Phase 0: intake and buildability

Purpose: turn a rough address into one OSM roundabout (or a small structure of junctions), decide what belongs to
"the roundabout" as locals mean it, and decide whether the engine can build it. Minutes, not hours.

Output: `places/<id>/place.json` (template: `assets/place.template.json`) and `places/<id>/data/osm.json`.

Gate: `place.json` has `scope` (which junctions, which boundaries) and `verdict` (`build`, `build-narrowed` or
`too-odd`) with a one-line reason.

## Step 1. Geocode without leaking anything

- If the user gave coordinates, an OSM id or a catalog id, use them.
- If the place is in Washington, search `data/catalog/wa.json` first (it is local: no request leaves the machine):
  entries have `id` (OSM way, `w<id>`), `n` (names of the two main roads), `c` (city slug), `z` (ZIP), `la`/`lo`,
  `t` (`single` / `multi` / `interchange` / `odd`), `l` (ring lanes), `r` (radius m), `sh` (outline, metres),
  `lg` (`[angle, road rank]` per touching road). Match on road names and city.

  ```bash
  node -e 'const d=require("./data/catalog/wa.json");for(const r of d.roundabouts)if(/171st/.test(r.n||"")&&r.c==="woodinville")console.log(JSON.stringify(r))'
  ```
- Otherwise geocode the address text with a public geocoder (Nominatim) **only with the address text the user gave**,
  never with anything about the user. One request; respect its usage policy (generic client name, no bulk).
- **Then search the agencies' projects for the same road names** (always, even when the catalog matched): one or two
  web searches for the address's road names plus the city plus "roundabout", and the city / county / state DOT
  project pages they lead to. The catalog and OSM only know what is mapped. A roundabout under construction, or
  opened this year, can carry exactly the address's road names and still be a plain junction in OSM. Woodinville
  test (Dec 2026): the catalog's ring at NE 145th St and Woodinville-Redmond Rd NE was a 2009 roundabout, and 760 m
  away the city had been building a second "NE 145th Street Roundabout" at the same two road names since June 2026,
  still a stop-controlled T in OSM; only a web search found it. Queries carry the road names and the city only.
  Write every roundabout you find into `place.json.candidates` (OSM id or agency project, status, one line each).
- Several plausible matches (two roundabouts on the same road, one of them under construction or not yet mapped, a
  street name that exists in two towns): stop and ask, listing each with its OSM id or agency project, the roads that
  meet it, its status and its city, with a recommendation (a mapped, sourced layout is buildable today; an unmapped
  one usually is not). While you wait, set `verdict: "pending"`. This is stop condition 1 in SKILL.md.

Pick a short lowercase `<id>` (city + main road, e.g. `woodinville-171st`). Never reuse `kirkland`.

## Step 2. Pull the junction from OSM

```bash
node tools/osm-junction.mjs --lat <lat> --lon <lon> --r 600 --out places/<id>/data/osm.json
```

It queries the public Overpass API with the coordinates only, caches the answer in `.cache/osm-junction/`, and
prints a summary: the nearest roundabout (id, centre, radius, elongation, ring lanes, outline), each arm (road name,
bearing where it meets the ring and ~45 m out, lanes in / out, `turn:lanes`, oneway, maxspeed, split entry/exit,
slip ways), and within the radius: signalised junctions, ramps, other roundabouts, mini-roundabouts, rail crossings,
schools, lane-count changes, crossings, stop / give-way signs, plus the catalog entry. Frame: metres, centre at
(0,0), x east, y north; bearings 0 = east, counter-clockwise (the sim's frame and the catalog's `lg`).

Rate limits: it tries three public endpoints and exits with a clear message. If all are busy, wait a minute or two
and retry; do not loop fast. Use `--fresh` only when you need newer OSM data than the cache.

Read the `HINT` and `WARN` lines. They are flags, not verdicts. Two lines added after the Woodinville test: `route`
names the state or county route that runs through the ring (arms that carry it are marked `[SR 202]`: that is
usually the peak movement), and `PIECES` lists the ring way piece by piece (angle range, lanes, turn arrows) when it
is mapped in several pieces, which is how a partial two-lane ("2x1") ring shows up (a `WARN` says so).

In Washington State, `node tools/aadt.mjs --lat <lat> --lon <lon> [--r 1500] --out places/<id>/data/wsdot_aadt.json`
lists WSDOT's counted daily volumes (AADT, truck shares, data year) on state routes within the radius, with distance
and bearing from the point in the same frame. City and county roads are not in that service; an empty answer says so.
The raw answers are cached in `.cache/aadt/`. These are rung 3 inputs for `demand.md`.

`pack-new` then scaffolds the place: `node tools/pack-new.mjs <id> --lat <lat> --lon <lon> [--osm w123]`. It accepts
the folder `osm-junction --out` created (research only: `data/`, `place.json`, `dossier.md`, `story.md`) and refuses
only when starter files are already there.

## Step 3. Check OSM against reality

OSM is the geometry source, but it lags and it simplifies. Known traps, all seen on the Kirkland test:

- **New roundabouts may not be mapped yet** (step 1's agency search is how you find them). At Kirkland's 114th Ave NE / NE 85th St (opened as a roundabout on
  11 May 2026), OSM in December 2026 still mapped a signalised junction; only the peanut was mapped as a ring. The tool
  then reports the nearest *other* ring and a hint that a signal is mapped near the point. Cross-check the dossier's
  opening date against OSM's `osmBase` date and the way's `check_date`. If OSM shows the old layout, take geometry from
  the agency's drawings (layout sheets, open-house boards) and record that in `place.json.geometrySource`.
- **Rings split into several ways, sometimes with gaps** (a piece tagged differently, a construction way). The tool
  says "NOT a closed loop"; a smaller or larger `--r` sometimes picks up the missing piece.
- **Untagged lanes.** Most suburban rings and arms have no `lanes` tag. The tool guesses ring lanes from radius
  (>= 22 m -> 2) and assumes 1 per arm. Every guessed lane count goes on the open-questions list in `story.md`.
- **Split entry/exit.** An arm with a splitter island is two oneway ways. The tool groups them into one arm.
  The catalog's `lg` does not: it can list the entry and exit of one arm as two legs and miss a minor arm
  (Woodinville NE 171st & 133rd: catalog `lg` angles 33/136/214/327; the tool finds four arms at 1/82/173/260).
  Trust the tool's arms for counting; use the catalog for search and city/ZIP.
- **Coordinates can be off.** Kirkland's manifest coordinate for the 114th roundabout (47.67868, -122.19215) is
  ~330 m west of where OSM maps the 114th Ave NE / NE 85th St junction (about 47.6793, -122.1878). Check that the
  point you use is within ~30 m of the junction.

## Step 4. Decide the scope: what locals mean by "the roundabout"

Scope is a list of junctions plus the boundaries around them. Rules:

1. **Start from what locals call it**, not from what has data. Look at the dossier's names (phase 1 may refine this;
   it is fine to come back). Kirkland's first model covered the one junction with counts; review found
   that the peanut was missing and the whole structure was needed. The final scope was two roundabouts, the ~140 m link between them, and the
   freeway ramps.
2. **Include a neighbouring junction** if it is within ~400 m on the same main road *and* either locals name both
   together, or queues regularly connect them (one's queue reaches the other at peak), or the agency built them as
   one project.
3. **Walk 300-600 m out along every arm** (the tool's `nearby` lists): each signal, freeway ramp, rail crossing,
   lane drop, school or narrow bridge is a candidate *boundary*. Boundaries are not modelled in full; they become
   gates (a signal or a metered discharge that holds traffic back) if a suspect lives there. Write them all into
   `place.json.boundaries` now; phase 2 decides which matter.
4. **Narrow if needed.** If the full structure would blow the budget, keep the junction where the story is and turn
   the rest into gates. Record what was cut (`verdict: build-narrowed`).

## Step 5. Buildability

Compare the shape with what the engine can build (`references/modeling.md` lists the node vocabulary and the honest
"cannot do yet" list; read it). The engine today builds: circular and oblong ("peanut") roundabouts with one or two
ring lanes, per-entry lanes with ring and destination permissions, slip / bypass lanes, metering; fixed-time signal
junctions; links between nodes with lane changes; gates; grades and grade-separated crossings. Right-hand traffic.

Verdicts:

- `build`: three to five arms, one or two ring lanes, ordinary entries; plus any neighbouring junctions in scope that
  are roundabouts or signals.
- `build-narrowed`: buildable after cutting scope (e.g. a whole interchange becomes one roundabout plus ramp gates).
- `too-odd`: say so and stop. That is a valid result. Typical cases:
  - left-hand traffic (UK, Japan, Australia...) until the engine supports it;
  - a mini-roundabout node (drivers run over the island) or a ring under ~8 m radius;
  - a signalised roundabout or a large gyratory with signals inside the ring;
  - a "magic roundabout" (several mini-rings around one), a turbo roundabout with spiral lane markings, a ring with
    three or more circulating lanes;
  - six or more real arms (drop driveways and service roads first; they usually do not count);
  - a place whose story is pedestrians, bikes or trams, which the engine does not simulate.

For too-odd places, write `place.json` anyway with the reason and what engine capability would make it buildable; it
feeds the manual queue (the project's rule: recognise the template family first, generate second; what is not
recognised goes to a manual queue).

## Template families (how to think about shape)

Generate by family, not from arbitrary OSM geometry. Classify the place first:

| Family | Typical OSM signature | Starting point |
|---|---|---|
| Single-lane suburban | r 12-20 m, 3-4 arms, no lanes tags | the starter (`assets/starter/`) |
| Two-lane | r 22-35 m, `lanes=2` on ring, two-lane entries on the main road | starter + second ring lane, entry lanes with ring permissions |
| Interchange (ramp terminal) | `motorway_link` arms, often two rings near each other | Kirkland's pack (`sim/packs/kirkland/`) as reference |
| Oblong / peanut | elongation > 1.6 | the oblong loop in the node kit |
| Pair on one road | two rings within ~400 m | two nodes plus a link |
| Odd | anything else | `too-odd` or ask |

Fit the family's parameters to OSM (radius, arm bearings, lanes), keep real names and the surroundings.

## place.json fields

See `assets/place.template.json`. Fill: `id`, `addressGiven` (exactly as the user wrote it), `lat`/`lon`,
`osm` (way ids, `osmBase` date), `catalog` (entry or null), `family`, `scope` (junctions with OSM ids and roles),
`boundaries` (each with type, distance, bearing, and "candidate gate?"), `geometrySource`, `drivingSide`,
`verdict` + `reason`, `cut` (what was narrowed away), `checks` (the OSM-vs-reality checks above, one line each).
