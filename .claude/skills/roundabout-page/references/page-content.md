# Phase 6: page text (page.json, manifest.json, content.zh.md, content.en.md)

Purpose: write the words around the sim in Chinese and English, with every number filled from the model and every
comparison machine-checked. The finished example is `packs/kirkland/page.json`, `packs/kirkland/content.en.md`,
`packs/kirkland/content.zh.md` and `packs/kirkland/manifest.json`; read them before writing. The starter's files
(`assets/starter/`) show the same structure for a two-design place.

Gate: no number typed into text (only placeholders, dates of sources and counts excepted); every card has `q`,
`short`, `a`, `now`, `avg` (or `null` with a reason), `cta` in both languages; every comparison the text makes is a
claim; `node tools/page.mjs --pack <id>` passes.

## How numbers get into text

`tools/page.mjs` reads the 3-seed metrics (`.cache/places/<id>/metrics.json`, from `pack-metrics`) and runs every
named scene headless with the on-screen seed, then fills placeholders and checks claims. A broken claim exits 1: the
text no longer matches the model and must be rewritten, never the model tuned.

Placeholders (`<P>` = period, e.g. `PM`; `<design>` = a design id; `<leg>` = an approach key from
`manifest.approaches`; `<variant>` = a cause-run variant from `manifest.causeRuns`):

| Placeholder | Meaning | Printed as |
|---|---|---|
| `{{<P>.<design>.delay}}` | busiest-hour average extra wait per car, 3 seeds, whole trip vs free flow | `46 s` / `2:05` (under 60 s in seconds, else m:ss) |
| `{{<P>.<design>.legs.<leg>}}` | the same, cars from one approach | same format |
| `{{<P>.<design>.worst}}`, `.worstDelay` | the approach with the longest wait, and its wait | approach name / time |
| `{{<P>.<design>.queue}}` | peak-hour average of cars in line (whole network) | integer |
| `{{cause.<P>.<design>.<variant>.delay}}`, `.legs.<leg>` | the same design with one boundary switched off | time |
| `{{scene.<name>.clock}}` | the clock of a named scene | `5:40 PM` |
| `{{scene.<name>.delay}}`, `.totalQ` | what the status card shows when that scene opens | time / integer |
| `{{scene.<name>.<leg>.q}}`, `.<leg>.d` | one approach's line length and wait in that scene | integer / time |
| `{{scene.<name>.ride.total}}` | for a scene that follows a car: its time from joining the line to leaving | time |

Also available: `{{scene.<name>.nbOnQ}}` (the line at the first `view.queueTags` entry; Kirkland's on-ramp),
`{{scene.<name>.tags.<tagId>}}` (each queue tag's line) and `{{scene.<name>.ride.soFar}}`. `ui.seedNote` takes
`{{seed}}` and `ui.version` takes `{{rel}}`.

Claims (`page.json.claims`): `{ "says": "...", "a": "<key>", "op": "<" | ">", "b": "<key>", "f": 0.5 }` means
`a op f x b` on the raw numbers (seconds, counts), `f` defaults to 1. **Claim keys are the raw metric names**, which
differ from the placeholder names in three places:

| claim key | means | placeholder for the same number |
|---|---|---|
| `<P>.<design>.delay`, `.legs.<leg>`, `.worstDelay` | seconds | the same |
| `<P>.<design>.queueAvg` | cars in line | `.queue` |
| `<P>.<design>.callsPerHour` | close calls per hour | (none) |
| `cause.<P>.<design>.<variant>.delay` and the fields above | the same, one boundary off | the same |
| `scene.<name>.delay`, `.totalQ`, `.nbOnQ`, `.<leg>.q`, `.<leg>.d`, `.ride.total`, `.tags.<tagId>` | what the screen shows | the same |
| (none: `worstLeg` and `scene.<name>.t` are a name and a clock) | | `.worst`, `scene.<name>.clock` |

A key that names nothing stops `page.mjs` with "unknown key", listing the keys that exist there.

Rules:
- One claim per comparison the text makes, in both directions where the text says "about the same" (Kirkland's
  `y2027` pair: `< 1.1x` and `> 0.9x`). `says` names the card it backs ("kw: ...").
- Every comparison of **averages** the text makes needs a claim on average keys (`<P>.*`, `cause.*`): those are the
  claims checked under the ±20% rule (`demand.md`) and per seed. Claims on `scene.*` keys only back the cards' "on
  screen" lines (`now`); they are checked at 1x only.
- `page.mjs` also reports, per claim on averages, in how many of the 3 seeds it holds (a warning, not an error: the
  text speaks of averages; soften a card whose claim fails in a seed), and which seed is closest to the mean
  (`build.md` §4).

## page.json, field by field (Kirkland values as examples)

- `schema`, `note`: not read by any tool or page; the starter leaves them out.
- `meta.<lang>.title`: the browser / share title; the question in a place's words. Kirkland en: "Kirkland's NE 85th
  evening jam: the roundabout or I-405?" (56 chars; keep en <= ~60, zh <= ~40 characters).
- `meta.<lang>.description`: one sentence with the qualified answer and its numbers via placeholders; starts from the
  simulation ("Roundabout Lab simulation with 2022 counted traffic: ...").
- `hero.question`: the one question. Kirkland: "The evening jam here: the roundabout's fault, or I-405's?" / "晚高峰堵在
  这里，是环岛的锅，还是 I-405 的锅？" (en 57, zh 26 characters). It is about today's scene (story.md §4); Kirkland's
  names two suspects.
- `hero.banner` (optional; the question is used without it): the short form shown in the one-line scenario
  banner. "Roundabout or I-405 to blame?" / "环岛还是 I-405 的锅？" (en 29, zh 14). Hard limit: one line at 360 px, so en <= ~30, zh <= ~15.
- `hero.kicker`: place line above the question: "Kirkland · NE 85th St × 114th Ave NE × I-405" (city · roads).
- `hero.worlds`: exactly two, `{ id, scene, design, variant, label, sub }`. World 0's scene is also where the first
  scenario card (the page's question) lands: for a "today's design is fine" place give that scene `compare:
  '<what-if>'`. The first is reality (`variant: null`,
  sub "as usual" / "现实"); the second is the what-if (sub "what if" / "假设"): a variant of the same design, or,
  when the question compares designs, another design with `variant: null` (Woodinville: "Three rings" / "A light").
  Labels short: "I-405 jammed" / "I-405 flowing" (en <= ~14, zh <= ~9).
- `hero.rows`: 2-3 rows for the small two-worlds table: the legs the answer is about plus `total` (cars in line).
  Labels <= ~24 en, ~12 zh.
- `hero.tip`: unused (no page renders it); leave it out.
- `hero.answer`: bold one-line verdict, then one or two sentences with placeholders. It names the suspects the
  question names and says which leg each one owns. Kirkland: "**Both, each on its own side.** In Roundabout Lab's simulation, with I-405
  flowing, cars from 120th wait {{cause...E85}} extra in the busiest hour (today {{PM...E85}}); Kirkland Way still
  waits {{cause...S}}, and that is the 114th roundabout itself."
- `hero.short`: what to do now, for the opened scenario card: "Watch it jam up. Tap 'I-405 flowing' below ..."
  (en <= ~140, zh <= ~50).
- `hero.cta`: the jump button: "Jump to 5:40 PM" / "直接看 5:40 PM" (en <= ~18, zh <= ~12).
- `scenes`: named scenes `{ design, variant?, period, t: 'HH:MM', cam?: 'overview', follow?: { leg, pos: 'back' } | { leg: '<queue tag>' }, compare?: '<design>' }`.
  `compare` opens side by side (on phones: modeling.md, `config.openSingle`). A `variant` must be in
  `config.variants`. The scene's numbers (`{{scene.<name>.*}}`) are always the scene's own `design`.
  Always `hero` (reality at the hero clock) and the what-if twin (Kirkland `heroFlow`); then one per card.
- `cards`: 4-6 claim cards (one may back the dock's what-if switch), ordered by how often locals ask, each `{ id, scene, q, short, a, now, avg, cta }`:
  - `q`: a question locals ask, in their words. "Why is the Kirkland Way line so long?" (en <= ~50, zh <= ~22).
  - `short`: the answer in one or two sentences with one number, for the scenario card (en <= ~175, zh <= ~110).
  - `a`: the full answer, starting "In Roundabout Lab's simulation" / "按 Roundabout Lab 的仿真".
  - `now`: what the screen shows when the scene opens, from `{{scene.*}}`: "{{scene.kw.clock}}: {{scene.kw.S.q}} cars
    in line. The car you ride with takes {{scene.kw.ride.total}} ...". This is why the "on screen" numbers match.
  - `avg`: the 3-seed average and its caveat ("Averages over 3 random arrival sets; any single set can show half or
    double the gap"), or an assumption note ("How jammed I-405 is ... is an assumption of the model"), or `null`.
  - `cta`: the button that opens the scene: "Ride with a car in that line" (en <= ~37, zh <= ~13).
- `claims`: see above.
- `ui.<lang>`: generic labels: `brand`, `share`, `cardsTitle`, `onScreen`, `average`, `cars`, `loading`,
  `dataTitle`, `designsTitle`, `th.{design,delay,worst,queue}`, `am`, `pm`, `seedNote`, `disclaimer`, `version`,
  `scrollHint`, and optionally `dataSub` (the line under "Numbers and method"; without it the page counts the
  designs). The brand is "Roundabout Lab" in every language, zh included. Copy from the starter; change only
  place-specific ones (`designsTitle`: "Four designs, evening and morning rush" becomes "Two designs, evening rush";
  `disclaimer` names the real agencies: "Illustrative simulation, not an engineering study; not affiliated with WSDOT
  or the City of Kirkland."). Unused, leave out: `seeInSim`, `perCar`, `nowShowing`, `protoNote`.

The level-one what-if switch's own words (label, the "not started yet" text before a boundary is active) live in the
pack's strings, not in page.json (see `modeling.md`).

## manifest.json (what the site needs)

From `packs/kirkland/manifest.json` and the pack contract the site reads. Fields:

- `schema`, `id`, `kind: "pack"`, `module`, `frame`, `page`, `snapshotTool`: keep what the starter has.
- `slug`: `<state>-<city>/<junction>` (pack-new fills it from the catalog; outside Washington set it by hand).
- `aliases`: short URL names, lowercase letters, digits and dashes, unique on the site (Kirkland: `peanut`). The
  first one is the address on the share card (`roundaboutlab.com/<alias>`); without one the card shows the long page
  address. A draft may leave it empty; `pack-promote` asks for one.
- `junctionIds` (OSM way ids, several if the structure is several junctions), `extraJunctions` (catalog-style entries
  for junctions the catalog lacks; Kirkland adds its 114th roundabout this way).
- `name.<lang>` (the official-ish name), `short.<lang>` (what locals call it: "Kirkland's peanut roundabout").
- `question.<lang>`: required by the site's checks, but with a `page` the site takes the question from page.json; keep
  the two the same.
- `place`: `city` (also the share card's hashtag), `cityZh` (a natural Chinese name if one is in use; otherwise the
  English), `citySlug`, `state`, `zip`, `lat`, `lng`.
- `tags`: `single` / `two-lane` / `interchange` / a nickname.
- `designs`: `{ id, kind: past|current|planned|whatif, label.<lang>, asOf, source }`, the pack's ids in the pack's
  order (modeling.md, "Manifest and pack agree"); every design has `asOf` and `source`. `past` and `planned` are
  optional layers (story.md §4); `source` names their plan sheets.
- `approaches.<lang>`: names for each approach key, as locals say them ("From downtown", "From 120th Ave").
- `defaults`: `{ design, period, time }`, the site's default moment. `period` picks the opening snapshots the site's
  check loads; `time` is where its replay test starts (it replays 3 minutes on). Use today's design and the hero clock.
- `periods` (among the demand's), `metricsRun` (`badShare` 0.1, `demand` 1, `seeds` [3 seeds]; `seed` is a fallback),
  `causeRuns` (which designs get which worlds: `{ PM: { designs: [...], variants: { noRamp: ['NBon'], ... } } }`).
- `claims`: with a `page` the site uses page.json's claims; leave the manifest's empty.
- `provenance`: `counts` (`counted` / `partial` / `estimated` / `synthetic`) and `sources` `[{ title, url }]`.
- `version`, `status: "draft"`. Set `published` and `status: "live"` only when going live (`build.md`, "Before a draft
  can go live").

## content.<lang>.md (the long text under the sim)

Sections are `##` headings phrased as questions locals ask; the first sentence answers, with a qualified number where
there is one. Four sections are fixed; add one or two place-specific ones if the dossier gives something people want
to know.

1. **Where do these numbers come from?** / **这些数字从哪来？** One sentence that every number comes from the same
   traffic and drivers with only the design changing; then bullets: **Traffic** (the rung and its source and date),
   **Drivers** (each car follows, brakes, looks for a gap; entry capacity within about ±11% of the Highway Capacity
   Manual, 6th ed.; 10% "bad drivers" by default), **Assumptions** (every assumed boundary and layout, plainly), **Not
   simulated** (pedestrians, bikes, buses, the freeway mainline...), **"What if"** (one boundary switched off, nothing
   else), **Averages and the screen** (3 random arrival sets; the screen shows the one closest to the average).
2. **What is [the place]?** / **[地名]是什么？** What it is, when it opened, what it replaced, what is unfinished, the
   feature locals point at. Facts only from A/B sources in the dossier.
3. **Is this an official analysis?** / **这是官方的分析吗？** "No. Roundabout Lab's simulation is an illustrative model
   made by a local resident, not affiliated with [agencies]. It is for comparing designs side by side, not an
   engineering finding." Keep "made by a local resident" only if true for this place; otherwise "an independent
   illustrative model".
4. **Why does my drive feel different?** / **为什么我开车的感受和这里不一样？** The data year without growth (point to the
   Traffic slider), day-to-day variation, what is not modelled.

## Writing rules

- **The answer names both suspects** when the question has two. A one-sided verdict loses half the audience and is
  usually wrong.
- **A card about a past or planned design says what the model can and cannot say.** Past: "the old layout as
  reconstructed from <source, date>". Planned: "the plan as drawn (<source, date>)", never how the finished project
  will perform; name what the drawing leaves open (lane use not shown, signal timing, growth). It ranks the design
  against today only under story.md §4's "No forced verdict"; otherwise it describes.
- **Every factual sentence about results starts from the simulation**: "In Roundabout Lab's simulation ...",
  "按 Roundabout Lab 的仿真……". Facts about the place (dates, costs) cite the dossier's A/B sources instead.
- **Write zh and en separately**, each for its readers, not translated word for word. Chinese should read like a local
  Chinese-speaking resident wrote it (口语、自然，"锅"、"堵"、"多等"), not like a translation; English idiomatic and plain.
  Keep road names in English in both (zh may add a gloss once: "114th 大道").
- **Same structure in both languages** (same cards, same order, same claims) so the layout is identical.
- **Short on phones**: respect the length limits above; they come from Kirkland's strings, which fit at 360 px.
- **The scroll hint is a teaser**, e.g. "why does it jam? would lights be better?", never "Q&A" or "Numbers".
- Banned: textbook hooks ("by textbook traffic this flows fine; what is the model missing?"), lecturing, onboarding
  steps, guide words like "Question / Answer / Numbers" that mean nothing to someone who came to play, phrases that
  claim precision ("exactly", "proves", "will"), naming or blaming a real private person, invented quotes, agency
  logos.
- Hooks follow story.md §6: the subject is a person, a camp, the place at a named moment, or one driver's seat (the
  commuter from 120th, the school-run parent, "5:45 PM on the west approach"), never "the model" or an abstract
  phenomenon.
- Close calls are presented as a topical number with its definition one tap away; do not hedge them in the body text.
