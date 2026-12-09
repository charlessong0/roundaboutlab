# <Place name>: draft page ready (or: not built, and why)

<Write this to the user in the language they write in, short. Paths absolute. No headings
the content does not need.>

**The question:** <question> — **answer:** <one line, names both suspects; "in Roundabout Lab's simulation">

**Look at it:** `npm run serve` (or `PORT=8086 node tools/serve.mjs`), then
http://localhost:8085/?pack=<id>&lang=zh and &lang=en

**Screenshots** (3-4, from `.cache/places/<id>/shots/`): first frame on a phone, the hero moment, the what-if world,
one card's scene.

**Counted vs assumed**
- Counted: <source, date> | Estimated from: <AADT source> + assumed peak and turn shares | Synthetic
- Assumed boundaries: <gate, capacity, hours>
- Assumed layout: <lane counts not verified>
- Not simulated: <pedestrians, bikes, buses, ...>
- ±20% demand: <claims hold / which flip>

**Questions for a local** (each would change the story):
| Question | We assumed | Story flips if |
|---|---|---|

**Time spent:** intake <h> · dossier <h> · story <h> · demand <h> · model <h> · numbers <h> · text <h> · QA <h> = <total> (budget ~4 h). Cut: <what was narrowed, or "nothing">.

**Engine:** <no engine change | changed <files>, generic; Kirkland regression passes> ; could not do: <list or "nothing">

**To publish (your call, goes through the site container):** run `node tools/pack-promote.mjs <id> --yes` there, then the
site's release; see `references/build.md` "what the container needs". Nothing was pushed or published.

**Committed:** <commit hash> — `places/<id>/` <+ engine files>.

**Lesson logged:** <one line appended to references/lessons.md>
