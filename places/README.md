# places/

Your drafts go here: one folder per roundabout, made by the `roundabout-page` skill
(`.claude/skills/roundabout-page/SKILL.md`) or by hand.

```bash
node tools/pack-new.mjs my-roundabout --lat 47.6787 --lon -122.1921
npm start   # the simulation: http://localhost:8085/app.html?pack=my-roundabout
            # the full page, after node tools/page.mjs --pack my-roundabout: http://localhost:8085/?pack=my-roundabout
```

A draft keeps everything about its place in one folder:

- the model: `pack.js` (roads, designs), `demand.js` (who drives where, and when), `strings.js` (names)
- the page: `manifest.json`, `page.json` (the question, named scenes, claims), `content.en.md`, `content.zh.md`
- the research: `place.json`, `dossier.md`, `story.md`, `data/`

Drafts never reach the site on their own. `tools/pack-promote.mjs` turns one into a live place
(`sim/packs/<id>/` + `packs/<id>/`).
