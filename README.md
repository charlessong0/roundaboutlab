<div align="center">

# Roundabout Lab

**Same cars, different junction.**

A browser traffic simulation of real roundabouts, written with coding agents. The page's numbers come from the simulation, and its comparisons are re-checked against it on every build.

[**See it**](#see-it) &nbsp;·&nbsp; [**Check it**](#check-it) &nbsp;·&nbsp; [**Build one**](#build-one) &nbsp;·&nbsp; [Live demo](https://roundaboutlab.com/en/r/wa-kirkland/ne-85th-st-114th-ave-ne/) &nbsp;·&nbsp; [AGENTS.md](AGENTS.md)

![Kirkland at 5:40 PM: the I-405 on-ramp jam switched off and on, same cars, same minute](docs/media/kirkland.gif)

<sub>5:40 PM in Kirkland, WA. Flip <b>I-405 flowing</b> and the line from 120th Ave drops from 2:34 to 26 seconds. Kirkland Way barely moves: that one is the roundabout's own problem.</sub>

</div>

Every car follows, brakes and looks for a gap at the yield line, in 0.1 s steps. Pick a design and the same arrivals and the same drivers replay through it, so what changes is the design, not the traffic. No server, no build step: plain ES modules and three.js.

The page around the simulation is written by agents too, and that is where most simulations quietly go wrong: the text says "40% faster", the model changes, the text doesn't. Here the text has no numbers of its own. Each one is a placeholder, and each comparison is a claim the build re-checks against fresh runs:

```text
The page says   "With I-405 flowing, cars from 120th wait {{cause.PM.interim2026.noRamp.legs.E85}}
                 extra instead of {{PM.interim2026.legs.E85}}."
The claim       cause.PM.interim2026.noRamp.legs.E85  <  0.5 × PM.interim2026.legs.E85
The sim says    0:28  <  0.5 × 3:13                                                    ✓
```

If a model change breaks a claim, the build stops and names it. That covers the comparisons the page makes, not every sentence on it (see [what the checks don't prove](#check-it)).

## See it

The [live Kirkland page](https://roundaboutlab.com/en/r/wa-kirkland/ne-85th-st-114th-ave-ne/), or locally:

```bash
git clone https://github.com/charlessong0/roundaboutlab.git
cd roundaboutlab
npm install
npm start            # http://localhost:8085
```

Switch designs (all four run in lockstep, so it is instant), flip **I-405 flowing**, put two designs **side by side**, **ride along** with any car, stage a crash, add traffic or bad drivers. **Share** copies a link that replays the same cars, vehicle for vehicle.

## Check it

```bash
npm run claims       # re-run Kirkland (every design, 3 seeds, a few minutes) and check all 14 claims
npm test             # 12 simulated worlds must stay bit-identical
npm run cause        # where the evening queue comes from: each assumed boundary switched off
```

Or hand the repo to your coding agent:

> Reproduce the claim that the I-405 on-ramp, not the roundabouts, causes the wait from 120th Ave. Show me the runs behind it, then find the most realistic settings that would make it false.

Change a driver parameter in `sim/src/sim.js` and `npm test` names the worlds that moved. Find settings that flip a claim and the share link replays your counterexample exactly: [open an issue](../../issues/new/choose) with it.

**What the checks don't prove.** A claim proves the text matches the simulation, not that the simulation matches Kirkland. Demand is the city's 2022 counts; how jammed I-405 gets and the 120th Ave signal timing are assumptions, stated on the page. Read every result as "in this model".

## Build one

> **Experimental.** The skill is the Kirkland process written down, detours removed. It has not yet finished a second place on its own.

Open the repo in Claude Code (the skill loads by itself) or Codex (it reads [`AGENTS.md`](AGENTS.md)) and ask:

> Make a roundabout page for the roundabout at Main St and 5th Ave, Springfield.

The [skill](.claude/skills/roundabout-page/SKILL.md) runs eight gated phases: find the junction in OpenStreetMap and decide whether it is buildable, research it, list suspects for the jam, run knockout experiments to pick the one question worth asking, model it, compute the numbers, write the page in English and Chinese, and check it on a phone. It asks only when an answer would flip the story. The draft lands in `places/<id>/`. Watch the bare simulation at `http://localhost:8085/app.html?pack=<id>` from the first minute; the full page (question, claims, text) opens at `http://localhost:8085/?pack=<id>` once `tools/page.mjs` has run.

The same steps by hand:

```bash
node tools/osm-junction.mjs --lat 47.6787 --lon -122.1921   # what OpenStreetMap knows about it
node tools/pack-new.mjs my-roundabout --lat 47.6787 --lon -122.1921
node tools/pack-sanity.mjs --pack my-roundabout             # routes, freezes, cars passing through each other
node tools/pack-metrics.mjs --pack my-roundabout            # 3-seed results per design
node tools/snapshots.mjs --pack my-roundabout
node tools/page.mjs --pack my-roundabout                    # named scenes, placeholders, claims
node tools/pack-check.mjs --pack my-roundabout              # headless Chrome, 4 sizes x 2 languages
```

## The worked example: Kirkland's "peanut"

In May 2026 a peanut-shaped roundabout opened under I-405 at NE 85th St in Kirkland, WA, 140 m from a new two-lane roundabout at 114th Ave NE and Kirkland Way. The evening rush got long, and locals argue about who to blame. Four designs, the same 2022 traffic:

| Evening rush | Extra wait per car | Worst approach |
|---|---|---|
| Lights + cloverleaf (2022, before) | 1:36 | Kirkland Way · 4:22 |
| Interim roundabouts (2026, today) | 2:32 | Kirkland Way · 14:26 |
| Finished roundabouts (2027, planned) | 2:32 | Kirkland Way · 14:26 |
| Lights instead (what if) | 8:24 | Kirkland Way · 43:54 |

The page asks one question: **is it the roundabouts or I-405?** Both, each on its own side. With the I-405 on-ramp flowing, cars from 120th Ave wait 28 s instead of 3:13. Kirkland Way still waits about 12 minutes; that is the 114th roundabout itself.

<sub>Three runs with different random arrivals, 10% "bad drivers", release 2026.12.09. A simulation, not an engineering forecast.</sub>

<table><tr>
<td width="68%"><img src="docs/media/side-by-side.jpg" alt="Side by side: today's roundabouts and the 2022 lights, same cars at 5:40 PM"></td>
<td width="32%"><img src="docs/media/phone.jpg" alt="The page on a phone"></td>
</tr><tr>
<td><sub>Side by side: today's roundabouts against the 2022 lights and cloverleaf, same cars, same minute.</sub></td>
<td><sub>Phone first: one finger scrolls, two fingers move the map.</sub></td>
</tr></table>

## Where the human came in

Agents wrote the code and the text. The turns that mattered came from a person looking at the result:

- **The model covered the wrong thing.** The first version simulated the one junction that had traffic counts. Looking at it, the human asked where the peanut was: locals mean the whole interchange. The model grew to two roundabouts, the link between them and eight ramp movements. The skill's first phase now scopes a place by what locals mean, not by where the data is.
- **A local fact beat a headline.** The model assumed today's 114th roundabout had one lane and reported a 280-second wait on Kirkland Way. A driver pointed out it has had two lanes since it opened; the number was not real. Rule since then: never headline a number that rests on an unverified lane layout.
- **Cars drove through each other.** At merges and splits, cars overlapped. No test caught it; watching did, and the fix changed every number (the jams had been too mild). Physical occupancy became an engine rule, and `pack-sanity` now fails a place whose cars overlap.

The full account, with what each wrong turn cost: [`kirkland-case.md`](.claude/skills/roundabout-page/references/kirkland-case.md).

## What's in the box

| | Where | |
|---|---|---|
| **Engine** | [`sim/src/`](sim/src) | Roundabouts, signals, merges, lane changes, car by car. Deterministic; places live in packs. |
| **A place** | [`sim/packs/kirkland/`](sim/packs/kirkland), [`packs/kirkland/`](packs/kirkland) | Roads and demand; the page's question, claims and text. |
| **The skill** | [`.claude/skills/roundabout-page/`](.claude/skills/roundabout-page) | Address to page, for any coding agent. Includes a commented starter place. |
| **Checks** | [`tools/`](tools) | Sanity, 3-seed metrics, claims, screenshots, the bit-identical gate. |
| **Agent rules** | [`AGENTS.md`](AGENTS.md) | What an agent must know before touching the engine. |
| **The site** | [`portal/`](portal), [`worker/`](worker) | How roundaboutlab.com hosts places on Cloudflare's free tier. |

How the model works (car-following, gap acceptance, signals, demand, safety surrogates, calibration, what is not modelled): [docs/how-it-works.md](docs/how-it-works.md). The layers, the frame API and the share-link format: [docs/architecture.md](docs/architecture.md).

## Status

| | |
|---|---|
| Places live | 1 (Kirkland) |
| Claims checked on every build | 14 |
| Worlds that must stay bit-identical | 12 |
| Next | Place #2, built by an agent from this public repo alone |

## Contributing

Ask for a roundabout ([issue](../../issues/new?template=roundabout.yml), or +1 it on the [map](https://roundaboutlab.com/en/map/)), report a bug with a share link, send a counterexample, or send a place you built. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

Traffic counts: City of Kirkland. Ramp volumes: WSDOT Ramp & Roadway Report. Roundabout catalog: © OpenStreetMap contributors (ODbL). Places and ZIP codes: US Census Bureau. Built with [three.js](https://threejs.org), [MapLibre GL](https://maplibre.org) and [OpenFreeMap](https://openfreemap.org) tiles. Details in [data/README.md](data/README.md).

An independent project, not affiliated with WSDOT or the City of Kirkland.

## License

Code: [MIT](LICENSE). Data keeps its source terms ([data/README.md](data/README.md)).
