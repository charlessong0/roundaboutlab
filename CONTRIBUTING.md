# Contributing

Thanks for looking. Roundabout Lab is small and opinionated; the most useful contributions are these.

## Ask for a roundabout

Open a [new roundabout issue](../../issues/new?template=roundabout.yml): where it is, and what locals argue about. A junction makes a good page when it has **one sharp question** ("is it the roundabout or the freeway?", "would lights be better?") and traffic counts exist. You can also +1 it on the [map](https://roundaboutlab.com/en/map/); the most-wanted ones get built first.

## Report a bug with a link

Every moment in the sim has a link: press **Share** and copy it. The link replays the same cars, vehicle for vehicle, so a bug report with a link is a bug we can watch. Add your device and browser.

## Change the code

```bash
npm install
npm start          # the sim on http://localhost:8085
npm test           # Kirkland regression: must stay bit-identical
```

- **Determinism matters.** Every design must see the same arrivals and drivers, and a snapshot must continue bit for bit. If a change is meant to move Kirkland's numbers, say so in the PR; `node tools/regress-kirkland.mjs --update` writes the new baseline.
- **Model real behaviour, not a better score.** Fix an artefact by making drivers behave the way real drivers do, the same way in every design. Don't tune one design to look good.
- **Keep the hot loops fast.** Vehicles and segments keep one object shape; declare new fields where they are created (`makeVehicle` in `sim/src/sim.js`, `Net.seg` in `sim/src/net.js`).
- **Both languages.** Every UI string exists in Chinese and English, and both must fit the same layout at 1600, 1280 and 390 px wide.
- **No build step.** Plain ES modules; three.js is vendored in `sim/vendor/`.

The site (`portal/`) and the API (`worker/`) run locally with `npm run portal` and `npm run api`. See [docs/architecture.md](docs/architecture.md).

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
