# Worked example: Kirkland NE 85th (6-8 Dec 2026)

How the first page was actually made, mapped onto this skill's phases, with the mistakes and what each cost. Numbers
come from AGENTS.md; the project owner's remarks are paraphrased. Time costs were not logged precisely; each failure
below cost hours. Do not copy Kirkland's specifics (the peanut, the I-405 gate, its counts, its question);
copy the logic. Do not reopen Kirkland Way's real-world wait: the project owner closed that topic.

## The place

The I-405 / NE 85th St interchange in Kirkland, WA (WSDOT contract 9732): a two-lane roundabout where 114th Ave NE
and Kirkland Way meet NE 85th, ~140 m of NE 85th, and an oblong two-lane "peanut" roundabout under I-405 with
right-turn slip lanes, in a trench. Both opened 11 May 2026, replacing signals and a cloverleaf. Finished page:
`packs/kirkland/` (page.json, content.*.md, manifest.json), runtime `sim/packs/kirkland/`, frame config
`sim/config.js`.

## Phase 0, intake: what happened

The project owner asked about a newly built, unfinished roundabout in Kirkland that is hard to drive. The research
identified the project. The first model covered one junction, the one with City counts. **Mistake: modelling the
junction that had data, not the structure locals mean.** The owner's review: the main roundabout (the peanut) was
missing, and the whole structure was required. The rebuild to a corridor (two nodes, the link, eight ramp
movements, two boundaries) came after the UI work had started on the wrong scope.
Skill rule: scope first, from what locals call the place (`intake.md` step 4).

## Phase 1, dossier: what happened

A hostile-auditor deep dive before any code: origin, budget history, schedule, procurement, design decisions, who
decided what. The project owner's framing: research with hostile assumptions, but let the conclusion land neutral; later, keep
digging until nothing more can be found, with a red-flag checklist and comparables. Output: an audit document with three
Major findings, a 22-row red-flag checklist, grades A / B / C / Cleared, comparables, a records table and an
engineering verdict section.

Mistakes and fixes:
- **Search snippets as facts.** "Summer 2027" belonged to another project; another megaproject's figures were wrong;
  several cited pages were dead. Caught only by opening the primary source. Rule: open it before it reaches the page.
- **A surface-level first conclusion.** The project owner found the conclusions superficial: an ordinary citizen with
  an engineering background could not take away anything definite. Rule: end with definite statements, including what is guesswork and whether it is salvageable.
- **An overstated finding.** The project owner pointed out that the large tech tenant was not part of the original
  justification; verified against a city memo and downgraded. Another finding was downgraded after the contractor's
  proposal showed the enforceable goals were exceeded. Rule: test every finding; keep "cleared" rows.
- **PDFs.** Web fetches returned raw PDF bytes; local PDFKit extraction worked; scanned change orders had to be
  rendered to images. The 117 MB proposal was downloaded only after the project owner approved.

## Phase 2, story: what happened

There was no story phase; the question emerged late, from driver testimony and cause runs:
- A local complaint: in the evening rush the peanut's northbound on-ramp jams because I-405 itself is jammed. It became
  a boundary condition, an assumed metered gate on the northbound on-ramp (900 veh/h, 16:15-18:15), and later the
  page's question.
- The 120th Ave signal east of the interchange became a second gate.
- Cause runs (3 seeds, PM, today's design): 152 s per car; without the on-ramp jam 110 s; without the 120th signal
  141 s; neither 96 s. From 120th: 3:13 -> 28 s without the on-ramp jam. Kirkland Way stayed long with both off.
- The question became "The evening jam here: the roundabout's fault, or I-405's?", answer "Both, each on its own
  side", and the level-one switch "I-405 flowing".

Skill rule: list suspects and boundaries early; let knockout runs pick the question (`story.md` §3). Doing this first
would have saved the detour of a page built around "which design is best".

## Phase 3, demand: what happened

- City of Kirkland 15-minute turning counts at 114th and 120th, Thursday 3 Nov 2022, AM and PM.
- Ramp turns first assumed (22/18/60, 25/15/60 splits); later found measured in WSDOT's Ramp & Roadway Report
  and fitted by weighted least squares (`fitRamps`). **The measured ramps sent about twice as many cars up the
  northbound on-ramp and flipped the 2022-vs-today comparison** (2022 PM ~74 s -> ~111 s). The waiting had moved
  inside the cloverleaf, where the old "longest line at an entry" metric could not see it.
- The stance settled in steps: use real data only where it helps the story, and keep the original synthetic numbers
  where real data adds no shareability (网感); then simulate real behaviour and do not optimise. When real data flipped
  the ranking, the session did not tune toward any result; it explained where the waiting had moved and added a
  total-queue metric.

Skill rules: climb the ladder only as far as the story needs; when real data flips a result, run cause runs first and
measure whole-trip wait and total cars in line (`demand.md`).

## Phase 4, model: what happened (the expensive part)

Each of these was found by the project owner, a local driver or by looking, not by a test, and each changed numbers:
- **Recognisability**: make the peanut read as a peanut, so locals recognise it and feel how hard it is to drive, with
  bigger lobes and a longer narrow middle (the waist is exaggerated on purpose); the peanut sits lowest with both ends
  higher (a 7 m trench with graded climbs); the link between the two roundabouts is not straight.
- **A driver's fact overturned a headline**: a local driver pointed out that the 114th roundabout already had two
  lanes in 2026. The model had assumed one lane and reported
  ~280 s on Kirkland Way for the interim layout; it was not real. Rule: never headline a number that rests on an
  unverified lane layout.
- **Cars passing through each other**: the owner's review found heavy overlap and judged that without it the jams
  would be much worse; it had to be fixed for good. The
  physical-occupancy rewrite (merge / cross zones, no overlap, keep-clear, gridlock breaker) changed every number; jams
  had been too mild. Rule: check overlap early (`pack-sanity`), not after the text is written.
- **Lane choice with no behavioural reason**: one main-road lane sat empty while the other was jammed, yet real drivers
  do not change lanes without need and do move to the lane with less traffic. Became route scoring over whole routes, discretionary changes only into real gaps, change-early.
- **Signals starving a left pocket** because turn-only lanes were timed like through lanes.
- **Stale references after splitting a segment** (merges watching a dead segment) and a 25 m jump on link lanes.
- **Performance**: ad-hoc fields made hot loops polymorphic (1.5-2.4x slower). Rule: declare every field up front.

## Phase 5, numbers: what happened

One seed swung a design's PM average by ~20%; text written from one seed contradicted the screen. Fixed by 3-seed
averages in text and an on-screen seed (23) chosen as the one closest to the 3-seed mean over the numbers the page
talks about. The opening clock moved to 3:50 PM (busy, 49 cars in line, 46 s extra per car) so the jam forms before
the I-405 gate starts at 4:15; the hero clock 5:40 PM shows both suspects.

## Phase 6, text: what happened

Hard-coded numbers went stale after every model change; fixed with placeholders filled from release metrics and
machine-checked claims (a broken claim stops the build). Headings became questions locals ask, first sentences
answer with a qualified number. The ideas round set the tone rules: a page that opens with "by the textbook this place should not
jam, so what did the model miss?" has no shareability at all.

## Phase 7, UI and QA: what happened

- UI v1 was too technical. The project owner: "it looks too geeky, with too much information and too many options; a
  city clerk who is not technical should be able to click in, understand it and even want to try changing things".
- Switching designs froze the page for a second, and the page was meant to be published for others to play ->
  lockstep background designs, snapshots, warm workers.
- Page B round one (a right-hand sidebar) was rejected after a phone comparison as a wrong design, because the eye
  had to circle; round two settled the top-to-bottom layout. Further rulings: keep close calls (a very topical number,
  and a simulation need not be strictly precise); nobody likes being lectured, so explanations go one tap away; a
  scroll hint, since otherwise visitors do not know the page scrolls; guide words for people who came to play
  ("question / answer / numbers" were not); the same layout in zh and en; text must not block the view; an obvious
  exit from follow mode; an obvious restart; not starting too early.
- Gamified ideas were rejected for the story page. The project owner: "many roundabouts may not have a conflict as
  sharp as Kirkland's", and the other ideas felt like "design for its own sake".
- Timing tests misled on a loaded machine; the app's browser pane throttled when hidden and looked frozen.

## Phase 8, hand-off: what happened

The page went live on roundaboutlab.com through the site container, which is owned and released separately (page vs
container split). For a new place the skill stops at a committed draft; publishing is the user's call and goes
through the site container.

## The five things that would have saved the most time

1. Scope the whole structure first.
2. List suspects and boundaries before modelling; let knockouts choose the question.
3. Check physical overlap and lane use on the skeleton, before any text.
4. Record every lane-level assumption as an open question with a flip threshold; never headline one.
5. Placeholders, 3 seeds and claims from the first line of text.
