<div align="center">

# Roundabout Lab

**Same cars. Different junction. Watch it jam, or flow, live in your browser.**

[**Try Kirkland live →**](https://roundaboutlab.com/en/r/wa-kirkland/ne-85th-st-114th-ave-ne/) &nbsp;·&nbsp; [roundaboutlab.com](https://roundaboutlab.com) &nbsp;·&nbsp; [中文说明](README.zh-CN.md) &nbsp;·&nbsp; [How it works](docs/how-it-works.md)

![Kirkland at 5:40 PM: the I-405 on-ramp jam switched off and on, same cars, same minute](docs/media/kirkland.gif)

<sub>5:40 PM in Kirkland, WA. Flip <b>I-405 flowing</b> and the line from 120th Ave drops from 2:34 to 26 seconds. Kirkland Way barely moves: that one is the roundabout's own problem.</sub>

</div>

Roundabout Lab simulates every car through a real junction: following, braking, looking for a gap at the yield line. Pick a design and the same arrivals replay through it, so what changes is the design, not the traffic. It runs in the browser with no server: plain ES modules and three.js.

## The first junction: Kirkland's "peanut"

In May 2026 a peanut-shaped roundabout opened under I-405 at NE 85th St in Kirkland, WA, 140 m from a new two-lane roundabout at 114th Ave NE and Kirkland Way. The evening rush got long, and locals argue about who to blame. The lab puts four designs on the same 2022 traffic counts:

| Evening rush (2022 counted traffic) | Extra wait per car | Worst approach |
|---|---|---|
| Lights + cloverleaf (2022, before) | 1:36 | Kirkland Way · 4:22 |
| Interim roundabouts (2026, today) | 2:32 | Kirkland Way · 14:26 |
| Finished roundabouts (2027, planned) | 2:32 | Kirkland Way · 14:26 |
| Lights instead (what if) | 8:24 | Kirkland Way · 43:54 |

And the question it was built for: **is it the roundabouts or I-405?** Both, each on its own side. With the I-405 on-ramp flowing, cars from 120th Ave wait 28 s instead of 3:13. Kirkland Way still waits about 12 minutes, which is the 114th roundabout itself.

<sub>Average of three runs with different random arrivals, 10% "bad drivers", release 2026.12.09. How jammed I-405 is and the 120th Ave signal timing are assumptions, stated on the page. A simulation, not an engineering forecast.</sub>

<table><tr>
<td width="68%"><img src="docs/media/side-by-side.jpg" alt="Side by side: today's roundabouts and the 2022 lights, same cars at 5:40 PM"></td>
<td width="32%"><img src="docs/media/phone.jpg" alt="The page on a phone"></td>
</tr><tr>
<td><sub>Side by side: today's roundabouts against the 2022 lights and cloverleaf, same cars, same minute.</sub></td>
<td><sub>Built for phones first: one finger scrolls, two fingers move the map.</sub></td>
</tr></table>

## Things to try

- **Switch designs** instantly. All four run in lockstep in the background, on the same cars.
- **I-405 flowing**: the same minute in a world without the freeway on-ramp jam.
- **Side by side**: two designs, same cars, same clock.
- **Ride along**: click any car (or a queue) and follow its trip to the end.
- **Stage a crash**, add traffic, add bad drivers (hesitant, aggressive, distracted).
- **Share the exact moment**: the link replays the same cars, vehicle for vehicle.

## Run it locally

```bash
git clone https://github.com/charlessong0/roundaboutlab.git
cd roundaboutlab
npm install
npm start            # http://localhost:8085
```

No build step: `npm start` serves `sim/` on port 8085, and any static server pointed at `sim/` works too. `npm run snapshots` (about a minute) precomputes the opening moments, so the first load skips the fast-forward.

From the command line:

```bash
npm run cause        # where the evening queue comes from: each design with I-405 / the 120th signal switched off
npm run calibrate    # roundabout entry capacity against the US Highway Capacity Manual (HCM 6)
npm test             # Kirkland regression: 12 simulated worlds must stay bit-identical
```

## How it works, in short

- **Cars, not curves.** 0.1 s steps; car-following (IDM), curve speeds from lateral acceleration, gap acceptance at the yield line, lane changes that wait for a real gap, fixed-time signals.
- **Calibrated where it counts.** Two-lane roundabout entry capacity lands within about ±10% of the HCM 6 curves.
- **Real demand.** City of Kirkland 15-minute turning counts (Nov 2022) and WSDOT ramp detector volumes, fitted into an origin-destination table.
- **Fair comparisons.** Every design gets identical arrivals and identical drivers from a seeded generator, so differences come from the design.
- **Safety without crashes.** Close calls are surrogate measures (time to collision, tight merges, red-light conflicts); crashes never happen at random.

The long version, with what is measured and what is assumed: [docs/how-it-works.md](docs/how-it-works.md).

## What's in here

| Folder | What it is |
|---|---|
| [`sim/`](sim) | The simulation: engine (`sim/src`), Kirkland as place #1 (`sim/packs/kirkland`), the sim frame (`app.html`) and a local page around it (`index.html`) |
| [`packs/`](packs) | Per-junction page content: the question, the claims, the named scenes, bilingual text |
| [`portal/`](portal) | The static site generator behind roundaboutlab.com: pages, city lists, the map, share links |
| [`worker/`](worker) | A tiny API (Cloudflare Worker + D1): +1 votes for the next roundabout, a capped visit counter |
| [`tools/`](tools) | Releases, snapshots, calibration, regression tests |
| [`data/`](data) | Traffic counts and the Washington roundabout catalog, with sources |

Architecture, the frame API and the share-link format: [docs/architecture.md](docs/architecture.md).

## Your roundabout next?

Find it on the [map](https://roundaboutlab.com/en/map/) and +1 it, or [open an issue](../../issues/new/choose) with the junction and what locals argue about. The engine is being split from the place right now (Kirkland is place #1), so a new junction becomes a pack instead of a fork. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

Traffic counts: City of Kirkland. Ramp volumes: WSDOT Ramp & Roadway Report. Roundabout catalog: © OpenStreetMap contributors (ODbL). Places and ZIP codes: US Census Bureau. Built with [three.js](https://threejs.org), [MapLibre GL](https://maplibre.org) and [OpenFreeMap](https://openfreemap.org) tiles. Details in [data/README.md](data/README.md).

An independent project, not affiliated with WSDOT or the City of Kirkland.

## License

Code: [MIT](LICENSE). Data keeps its source terms ([data/README.md](data/README.md)).
