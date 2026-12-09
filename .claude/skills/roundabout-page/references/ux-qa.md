# Phase 7: UX rules and the screenshot review

`node tools/pack-check.mjs --pack <id>` drives the page in headless Chrome in zh and en at 1600x900, 1280x800,
390x844 and 360x640, checks the mechanics (console errors, overflow, every scene / design / switch / button) and
saves screenshots to `.cache/places/<id>/shots/<lang>-<w>x<h>-<state>.png`. A passing table is necessary, not
sufficient: **open the screenshots and review them yourself** against this checklist (use the Read tool on the PNGs).
Fix, rebuild (`snapshots.mjs`, `page.mjs`), re-run `pack-check`, look again.

The page layout itself is the engine's (inherited from Kirkland; see AGENTS.md "Page B"). Your levers are the pack's
geometry, labels, camera fit, scenes and text. If a layout problem can only be fixed in the frame, fix it generically
and run the Kirkland regression.

## Layout rules (from the project owner's rulings on Kirkland)

- **One reading direction, top to bottom**: the status card (word, clock, extra wait per car, cars in line, close
  calls) and the one-line scenario banner on top; the road in the middle; designs, play + timeline + speed, and the
  level-one actions at the bottom; the text below the sim. Never a side column: after comparing two versions on a phone, the
  project owner called the sidebar version a wrong design, because the eye had to circle.
- **Level one**: designs, play / timeline / speed (one button cycling 1x / 5x / 20x), the what-if switch, side by side,
  stage a crash, Lab. **Level two (Lab)**: rush period, restart, sliders, fixes, camera, legend, options.
- **Opens busy but not jammed**, at the opening clock, and the jam forms while you watch (about 3 minutes at 5x).
  Exception: when the answer is that today's design flows (story.md, "When the answer is: today's design is fine"),
  the opened design never jams; then the what-if world must be busy at the opening clock and jam within ~3 minutes,
  and the first frame's job is to point at side by side.
- **No onboarding**; explanations one tap away (`?` on the status card, tap a number for its definition, "Why?" on
  the scenario card).
- **Scenario banner**: one line by default ("1/5", the short question, ‹ ›); tap to open; "Fold ▴" and tapping the
  question fold it back.
- **Scroll hint** under the sim until the first scroll, worded as a teaser.
- **Labels never cover the road**; map tags avoid each other and the panels; on phones only tags with a real queue
  (>= 5 cars or jammed).
- **Zoom to cursor / pinch centre**; a "Recenter" pill appears after zooming or panning away.
- **Ride along** has an obvious exit ("✕ Stop following · Esc") and Esc works; **restart** is obvious.
- **Portrait phones** turn the camera so the main road runs up the screen.
- **zh and en lay out the same**: same controls, same rows, nothing wraps in one language and not the other.
- **Every control does something sensible**, including at odd moments (the what-if switch before its boundary is
  active says so instead of showing equal numbers, as Kirkland's I-405 switch does before 4:15 PM).

## Review checklist (per language, per size)

First frame (`*-first`):
- [ ] A local could name the place: road names visible on the exits at 1280 and 390 px; the place's feature visible.
- [ ] Traffic is moving and visibly busy, not jammed; the status word is "Busy" or "Slow", not "Jammed".
- [ ] Status card, banner, dock and recenter pill inside the viewport, not overlapping each other or the road's centre.
- [ ] The scroll hint shows and reads as a teaser.
- [ ] Portrait: main road runs up the screen; nothing cut off at 360x640.

Hero scene (`*-hero`) and each card's scene:
- [ ] Every suspect is visible at the hero clock (the queue on each leg the answer talks about).
- [ ] The queue sits where locals say it sits (compare with `story.md`'s locals test).
- [ ] The card's "on screen" line matches the status card and tags in the screenshot.
- [ ] Follow scenes: the followed car is in frame and the exit button is visible.

Other states:
- [ ] Lab open: covers the dock by design, closes cleanly.
- [ ] Side by side: both halves readable; small cards do not cover the road.
- [ ] Text section: headings are questions; first sentences answer; tables wrap on phones; no raw `{{...}}` left.
- [ ] zh vs en at the same size: same controls in the same places.

## Judging "the jam forms while you watch"

Screenshots alone cannot show it. Either use the frame API in a headless page (open the preview, call
`app.status()` at the opening clock and again after ~3 minutes of sim time at 5x, compare cars in line and the status
word), or record a short clip with the repo's recording tools if they support the pack. What you want: "Busy" at
open, a visible line growing on the leg the question is about, "Slow" or "Jammed" within a few minutes, before the
hero clock. For a "today's design is fine" place, check the same in the what-if design (cars in line over the rush,
5-minute samples from a headless run, are enough).

## Known traps

- **The Claude app's browser pane throttles when its window is in the background** (~1 fps, 1 s timers): a frozen
  sim there is not a bug. Do visual checks headless (`pack-check`, `tools/browser.mjs`).
- **Loaded machine**: other sessions may be running. Wall-clock fps and timing are unreliable; measure frames over sim
  time, or write "not measured reliably".
- **Cached modules**: a stale `pack.js` or `data.json` in the browser cache makes a fix look like it did nothing. The
  repo's server sends `Cache-Control: no-store`; if you use another server, hard-reload or add a query string.
- **Stale snapshots**: after any model change, re-run `snapshots.mjs --pack <id>` before judging the first frame.
- **The user's own server on 8085**: never kill it; run yours on 8086 (`PORT=8086 node tools/serve.mjs`).
- **No queue tags on phones when nothing is queued**: phones show only tags with a real line, so a place whose opened
  design flows shows none. `pack-check`'s ride test then rides along through a named scene that follows a car (a
  card's `follow` scene) instead of a tag; give the page at least one such scene.
