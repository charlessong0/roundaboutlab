# Phase 7: UX rules and the screenshot review

`node tools/pack-check.mjs --pack <id>` drives the page in headless Chrome in zh and en at 1600x900, 1280x800,
390x844 and 360x640, checks the mechanics (console errors, overflow, every scene / design / switch / button) and
saves screenshots to `.cache/places/<id>/shots/<lang>-<w>x<h>-<state>.png`. A passing table is necessary, not
sufficient: **open the screenshots and review them yourself** against this checklist (use the Read tool on the PNGs).
Fix, rebuild (`snapshots.mjs`, `page.mjs`), re-run `pack-check`, look again.

The page layout itself is the engine's (inherited from Kirkland; see the layout rules below). Your levers are the pack's
geometry, labels, camera fit, scenes and text. If a layout problem can only be fixed in the frame, fix it generically
and run the Kirkland regression.

## Layout rules (design rules from the Kirkland review)

- **One reading direction, top to bottom**: the status card (word, clock, extra wait per car, cars in line, close
  calls) and the one-line scenario banner on top; the road in the middle; designs, play + timeline + speed, and the
  level-one actions at the bottom; the text below the sim. Never a side column: after comparing two versions on a phone, the
  review judged the sidebar version a wrong design (`kirkland-case.md`, phase 7).
- **Level one**: designs, play / timeline / speed (one button cycling 1x / 5x / 20x), the what-if switch, side by side,
  stage a crash, Lab. **Level two (Lab)**: rush period, restart, sliders, fixes, camera, legend, options.
- **Opens busy but not jammed**, at the opening clock, and the jam forms while you watch (about 3 minutes at 5x).
  Second form, when the answer is that today's design flows (`config.openCompare` / `config.openSingle`, mechanics in
  modeling.md): wide screens open side by side; phones open the what-if design alone, and it must be unmistakable to
  someone who reads only the status card and the dock (its design card lit with the "what if" sub-label, the status
  card's comparison line naming it with today's numbers first: "With a light: hill road 12 s -> 3:41"). Either way
  the design that jams is busy at the opening clock with its line still forming, and jammed within ~3 minutes at 5x.
  `pack-check` reports it as `opening`. On small phones (<= 380 px) the status card's comparison line is one row:
  the one line that changed most, no total, an ellipsis if a name is long.
- **No onboarding**; explanations one tap away (`?` on the status card, tap a number for its definition, "Why?" on
  the scenario card).
- **Scenario banner**: one line by default ("1/5", the short question, ‹ ›); tap to open; "Fold ▴" and tapping the
  question fold it back.
- **Scroll hint** (desktop) under the sim until the first scroll, worded as a teaser.
- **Phones are an app, not a web page** (Dec 2026): the sim gets the whole screen under the page's bar; maps-app
  gestures (one finger drags; two fingers pinch, twist and pan about the fingers; two fingers sliding up or down tilt);
  nothing inside the frame scrolls the page (the Lab and the end card scroll themselves). View controls sit on the
  right edge: turn 45 degrees, 2D / 3D, a compass needle (tap straightens); they must not cover the dock or a queue
  tag. The text opens from the sim's buttons ("Why?", a card's answer) and "↑ Back to the sim" returns. In the text,
  claims show the question plus one line and open on tap; numbers and method fold, each section on its own.
- **The map keeps most of a phone screen**: on portrait phones the page bar is 44 px; the status card is one row
  (word and clock, three numbers with short labels, `?`), the scenario banner one line, the dock three thin rows; the
  road between them keeps at least 55% of the frame's height (`pack-check` reports it as `mapshare`). Desktop keeps the
  full labels and the two-row status card. Two fingers sliding up tilt to 3D and down back towards top-down; the
  2D / 3D button goes to a clearly 3D view (the place's own view, or 50 degrees when that view is nearly top-down).
- **The Lab is a low sheet on phones**: three tabs (traffic, fixes, view), one group at a time; on portrait phones
  it sits over the dock and leaves at least half the frame to the road, which stays usable under it (drag and zoom to
  watch a change take effect; a tap on the road does not close it). It closes from a clear Hide button (its zh label
  lives in the strings), the grip (tap or pull down), Esc or the Lab button (`pack-check` reports it as `lab`).
- **Tapping a car rides with it, even when the finger misses**: a touch may wobble 14 px and lands on the nearest
  car within 30 px of it (a mouse: 6 px and 12 px).
- **Roads and cars read at a glance**: the frame draws the bold look by default (render.js `bold`): brighter
  asphalt, markings 1.8x wider, and cars drawn up to 1.75x wider, 1.45x taller and 1.2x longer as the camera pulls back
  (real size within about 100 m and while riding along); portrait phones open 15% closer than the place's portrait
  view. `?look=classic` shows the old look for comparison. Nothing in it is set per place.
- **Language menu**: the page header's language control is a menu ("🌐 current language"); it keeps `&pack=`. No
  page.json field drives it.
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
- [ ] A local could name the place: road names visible on the exits at 1280 px; the place's feature visible. (Phones
      show only tags with a real line, so road names may be missing there; that is by design.)
- [ ] Traffic is moving and visibly busy, not jammed; the status word is "Busy" or "Slow", not "Jammed".
- [ ] Status card, banner, dock and recenter pill inside the viewport, not overlapping each other or the road's centre.
- [ ] View controls on the right edge, clear of the status card, the banner, the dock and every queue tag
      (`pack-check` row `viewctl`).
- [ ] Desktop: the scroll hint shows and reads as a teaser. Phone: the sim fills the screen under the page's bar.
- [ ] Portrait: main road runs up the screen; nothing cut off at 360x640.
- [ ] Places that open on the contrast: wide screens side by side, the scoreboard readable; phones on the what-if design
      with its card lit and the status card's comparison line naming it (390x844 and 360x640).

Hero scene (`*-hero`) and each card's scene:
- [ ] Every suspect is visible at the hero clock (the queue on each leg the answer talks about).
- [ ] The queue sits where locals say it sits (compare with `story.md`'s locals test).
- [ ] The card's "on screen" line matches the status card and tags in the screenshot.
- [ ] Follow scenes: the followed car is in frame and the exit button is visible.

Other states:
- [ ] Lab open: covers the dock by design, closes cleanly.
- [ ] Side by side: both halves show the whole place (the camera steps back to fit a half, and the fog moves back
      with it); one scoreboard sits where the views meet (over the divider on wide screens, across the split on
      portrait phones, a row per view) with a one-line verdict on the extra wait per car, each design's name (tap: a
      menu of designs; the other side's design swaps the two), its status word and three numbers, the better one
      green. On portrait phones the dock's design row gives way to the scoreboard's names; on wide screens the dock's
      cards carry left / right tags. Leaving side by side restores the camera from before. `pack-check` reports it as
      `compare`.
- [ ] Text section (`*-text`): headings are questions; first sentences answer; claims show the question plus one line;
      numbers and method fold; tables wrap on phones; no raw `{{...}}` left; the text opens from the sim ("Why?" on the
      scenario card, `pack-check` row `opentext`) and "↑ Back to the sim" shows and works (row `backtosim`).
- [ ] zh vs en at the same size: same controls in the same places.

## Judging "the jam forms while you watch"

Screenshots alone cannot show it. Use the frame API in a headless page (open the preview, call `app.status()` at the
opening clock and again after ~3 minutes of sim time at 5x, compare cars in line and the status word), or a headless
run of the sim in Node sampling `sim.overall()` every few minutes. What you want: "Busy" at
open, a visible line growing on the leg the question is about, "Slow" or "Jammed" within a few minutes, before the
hero clock. For a "today's design is fine" place, check the same in the what-if design (cars in line over the rush,
5-minute samples from a headless run, are enough).

## Known traps

Preview, ports, the throttled embedded preview, software GL, loaded machines and frame rate: `build.md` §0 and §2.

- **Cached modules**: a stale `pack.js` or `data.json` in the browser cache makes a fix look like it did nothing. The
  repo's server sends `Cache-Control: no-store`; with another server, hard-reload or add a query string.
- **Stale snapshots**: after any model change, re-run `snapshots.mjs --pack <id>` before judging the first frame.
- **No queue tags on phones when nothing is queued**: phones show only tags with a real line, so a place whose opened
  design flows shows none. `pack-check`'s ride test then rides along through a named scene that follows a car (a
  card's `follow` scene) instead of a tag; give the page at least one such scene.
- **The site's own chrome is not in the preview**: the site adds a Read button, About and Near-you panels and a share
  sheet around the same frame; `pack-check` and these screenshots cover the preview page and the frame only.
