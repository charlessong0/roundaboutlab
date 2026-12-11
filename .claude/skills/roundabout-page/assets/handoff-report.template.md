# <Place name>: draft page ready (or: not built, and why)

<Write this to the user in the language they write in, short. Paths absolute. No headings
the content does not need.>

**The question:** <question about today's scene> — **answer:** <one line; "in Roundabout Lab's simulation">

**Look at it:** `node tools/serve.mjs` (or `PORT=8086 node tools/serve.mjs` if 8085 is taken), then
http://localhost:<port>/?pack=<id>&lang=zh and &lang=en

**Screenshots** (3-4, from `.cache/places/<id>/shots/`): first frame on a phone, the hero moment, the what-if world,
one card's scene.

**Counted vs assumed**
- Counted: <source, date> | Estimated from: <AADT source> + assumed peak and turn shares | Synthetic
- Assumed boundaries: <gate, capacity, hours>
- Lane facts: <n> rows on the lane-fact sheet, <n> graded A/B, <n> C or inferred (in the table below); past or
  planned designs simulated: <none | which, with their sheets>
- Not simulated: <pedestrians, bikes, buses, ...>
- ±20% demand: <claims hold / which flip>

**Questions for a local** (every lane fact graded C or inferred, and anything else that would change the story):
| Question | We assumed | Story flips if |
|---|---|---|

**Time spent:** intake <h> · dossier <h> · story <h> · demand <h> · model <h> · numbers <h> · text <h> · QA <h> = <total> (one measured ordinary place: 1.5 h; narrow past ~4 h). Cut: <what was narrowed, or "nothing">.

**Engine:** <no engine change | changed <files>, generic; both Kirkland gates pass> ; could not do: <list or "nothing">

**To go live (the site owner's call):** see `references/build.md`, "Before a draft can go live";
`node tools/pack-promote.mjs <id>` lists what still blocks it. Nothing was pushed or published.

**Committed:** <commit hash> — `places/<id>/` <+ engine files>.

**Lesson logged:** <one line appended to references/lessons.md>
