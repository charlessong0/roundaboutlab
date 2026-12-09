# Phase 2 (and the end of phase 4): the story

Purpose: find what makes this place worth a page, choose the designs, and (after the skeleton model's knockout runs)
fix the one question the page asks. The page sells one thing: **one question = one parallel world = one difference**. Same cars, same drivers, one thing switched.

Output: `places/<id>/story.md` (template: `assets/story.template.md`).

Gate (phase 2): suspects with predictions, a design list with as-of dates and sources, 2-3 candidate questions that
pass the sharing test, and the open questions for a local, each with the threshold that would flip the story.
Gate (after knockouts, phase 4): the story card: the chosen question, the knockout table behind it, the one-line
expected answer, the receipt. This is the first review point; present it to the user, do not block on it.

## 1. Uniqueness mining: what is only true here

Every Kirkland-only item had a reusable logic behind it. Run each step for the new place and write the result down.

| Step | What to look for | Kirkland example | Output |
|---|---|---|---|
| Name and feature | What locals call it; the one thing they would point at (shape, slope, a mural, an odd lane, a landmark beside it) | "the peanut", an oblong ring in a trench | the feature to draw a little larger than life |
| Suspects | What people blame for the jam (dossier Q12-13) | the roundabout itself vs the I-405 on-ramp backing up | the suspect list (below) |
| Boundaries | Walk 300-600 m out along every arm: signals, ramps, rail, lane drops, schools | the 120th Ave signal; the northbound on-ramp | candidate gates |
| Designs from history | What was here, what is here, what is planned, what people propose | 2022 signals + cloverleaf, 2026 interim, 2027 planned, lights instead | the design list |
| Driver facts | Lane-level facts only a driver knows | a local driver: the 114th roundabout already had two lanes in 2026 | open questions with flip thresholds |
| Testimony | Complaints as who / where / when | a local complaint: the northbound on-ramp into the peanut jams in the evening rush | the locals test and the claim cards |
| Hidden data | Volumes in unexpected reports | WSDOT Ramp & Roadway Report | a higher rung on the data ladder |
| Surprise | A result that flips when better data arrives | waiting moved inside the interchange | cause runs before model changes |

## 2. Suspects -> predictions

List every suspect (aim for 4-8). Typical ones:

- the design itself (entry capacity, one lane vs two, a short weave between two rings, a ring that forces both lanes
  to have a gap at once);
- a downstream signal whose queue backs into an exit;
- a freeway on-ramp that meters or jams, so its queue backs into the ring;
- a school run, an event venue, a ferry, a shift change (a short, sharp peak);
- a rail crossing or a drawbridge (the road shuts for minutes);
- a lane drop just past an exit;
- trucks (slow to enter, long);
- tourists / seasonal traffic (unfamiliar drivers, more hesitation);
- "bad drivers" (hesitant, aggressive, distracted; the engine has all three as personas).

For each suspect write: **mechanism** (how it causes delay), **where and when the queue should appear if it is
the cause**, **what the sim needs** (a gate, a variant, a demand profile), and **how to switch it off** (the what-if).

Then write **two competing explanations** of the main complaint, each naming its suspect and its camp, and what each
predicts in the sim (which leg's wait collapses when you switch which suspect off). Kirkland's pair: "it's the
roundabout" (114th Ave / Kirkland Way drivers) vs "it's I-405" (eastside commuters heading north).

## 3. Knockouts -> the question (end of phase 4)

Do not fix the question from opinion. With the skeleton model (right topology, rough radii, phase 3 demand):

1. Run every design you plan to show, 3 seeds, the main period (`pack-metrics`).
2. For each suspect that has a switch, run the current design with that suspect switched off (a variant: a gate
   dropped, demand profile flattened, bad drivers at 0%). Both off for the top pair. Kirkland's cause runs, PM, three
   seeds, today's design: 152 s per car as is; 110 s without the on-ramp jam; 141 s without the 120th signal; 96 s
   with neither. Per leg it was sharper: from 120th, 3:13 -> 28 s without the on-ramp jam; Kirkland Way barely moved.
3. Make a table: suspect, overall change, change on the leg locals complain about.
4. **The question is the pair of suspects whose switch-off changes the picture most**, ideally where the comments
   assume the other one. If one suspect explains everything and the comments already blame it, the question is weaker
   (no surprise); look for the leg where it does not hold ("both, each on its own side" was Kirkland's answer).
5. Write the one-line answer and check it at 0.8x and 1.2x demand if demand is estimated. If the answer flips with
   demand, the flip *is* the answer ("below about N cars an hour the roundabout copes; above it, ...").

If a suspect cannot be switched off without an engine change, either make the change generically (under an hour) or
drop that suspect and say so.

## 4. Choosing the designs

The set is past / current / planned / what-if, the same cars through all of them, each with an as-of date and a
source (`manifest.designs[].asOf`, `.source`; mandatory for planned designs).

- **With project history** (from the dossier): what was here before (with the date it changed), what is here now
  (including an interim layout, if that is what people drive today), what is planned, and the folk alternative people
  argue for ("put the lights back").
- **Ordinary roundabout, no history**: today, "lights instead", and at most two concrete fixes (a right-turn bypass,
  lefts from both lanes, metering). Fixes are drawable changes, not parameter tweaks.
- Do not add a design you cannot source or cannot draw. Two designs meet the bar.
- **Give "lights instead" a fair signal.** The engine's signals are fixed-time, with no permissive left turns and no
  right turn on red, so they are already somewhat pessimistic. Build the signal the way an agency would build it at
  this junction (left-turn pockets with their own phase where the volumes would call for them, right-turn overlaps),
  not the cheapest thing the engine can time. Split phasing on single lanes (the starter's version) is the floor, not
  the default: use it only if that is what would really be built. Then: the page's "where the numbers come from" block
  says what the signal lacks; a claim that lights are worse needs a clear margin (at least 1.5x, as in Kirkland's
  claims) and must hold at 0.8x and 1.2x demand; and if the margin is thin, the honest answer is "about the same,
  and here is who each one favours" (which approach waits under each design), not a winner. Every design gets its
  worst day and its best case; the rule that we do not tune toward a result cuts both ways.

Variants are different from designs: a variant is the *same* design with one assumed boundary switched off
(Kirkland's `noRamp`). The level-one what-if switch on the page is one variant. A place with no boundary that holds
traffic back has no variant: `config.variants: {}`, and the frame hides the switch (see "When the answer is: today's
design is fine" below).

## 5. Fallback question families (places without a sharp conflict)

Most suburban roundabouts have no Kirkland-size fight. Do not invent drama; pick a family that works anywhere, then
make it specific to the place (a real road, a real time, a real camp):

- **"Would lights be better here?"** Roundabout vs signals, same cars. The camps exist everywhere.
- **"How much more traffic before this breaks?"** The cliff. Careful: the project's ideas round downgraded a bare "cliff" card
  as textbook. It works only with a person or a news peg as the subject: "when the new subdivision on X Road fills
  up", "when the school reopens".
- **"One lane or two?"** For a ring that was built or restriped with one lane, or is planned to widen.
- **"What does the school run / the event / the ferry do to it?"** A short sharp peak with a named cause.
- **"Is it the hesitant drivers?"** The bad-driver world: the same cars with no hesitant drivers vs today's mix. (An
  earlier version of this idea was "one hesitant driver: how many cars does he hold up?"; that is a poke-one-car play mode the
  story page does not have, so on the story page ask it as a world, not as a poke.)

### When the answer is "today's design is fine"

Many ordinary roundabouts land here: the knockouts show today's design flowing and the what-if (usually "lights
instead") jamming. Woodinville's Hollywood roundabouts (Dec 2026) were the first: today ~11 s per car, a light ~55 s.
That is a page, not a "not worth a page yet", if the what-if is a real camp's proposal and the contrast is visible in
five seconds. What changes:

- **The two worlds are two designs**, not a variant: `hero.worlds` names today's design and the what-if design, both
  with `variant: null`; `config.variants` stays empty (no gate needed, none invented).
- **The page opens on the contrast**, not on today's calm road, in two forms: wide screens side by side
  (`config.openCompare: '<what-if design>'`), portrait phones the what-if design alone (`config.openSingle: { design,
  t? }`), because a phone split leaves two thin strips of road. On the phone it must read as a what-if: its design
  card is lit with the "what if" sub-label and the status card's comparison line names it, today's numbers first
  (`strings.cmpDesign`); today's design is one tap away. Pick the opening clock so the what-if design is busy and its
  line is still forming (jammed within ~3 minutes at 5x). Restart returns there. The first scenario card (the page's
  question) lands on the comparison: give world 0 of `hero.worlds` a scene with `compare: '<what-if design>'` (side
  by side on wide screens, the what-if alone on phones; its numbers are still today's). The phone's side by side, one
  world above the other, is still a good still to forward: check `*-390x844-compare.png`.
- **Find who pays in the what-if world.** "Lights would be slower" alone is the textbook answer. The per-approach
  numbers usually show one camp that a fixed-time signal treats worst (Woodinville: the small hill road, ~4 minutes
  per car under a light against ~12 s today); that camp is the headline and the receipt.
- **The question still needs a camp that wants the change**: the history (it had lights before), a petition, a
  council debate. Without one, use another family above.
- **Claims are ratios and orderings** with a clear margin (at least 1.5x, as for any "lights are worse" claim) that
  hold at 0.8x and 1.2x; and say plainly if the margin depends on an unverified lane layout (run the bound).

## 6. The sharing test (every candidate question must pass)

The project's 网感 (shareability) test. Answer all four in `story.md`:

1. **Who sends it to whom, with which words?** "This is us every Friday" passes; "an interesting local traffic
   simulation" fails. If the topic has camps, write both opposite captions; if you cannot write two, drop it.
2. **Which frame would they circle with a finger?** A specific gap, one car, an absurd line. One still plus a dozen
   words must carry the point.
3. **Who gets blamed, and would the sender change their mind after sitting in that seat?** The distracted one, the
   queue-jumper, the over-polite one, the DOT. The best flip once.
4. **Can the receiver answer from their own experience?** "Mine's worse", "I sat there yesterday".

Also from the project's ideas round: is someone already arguing about this online? Is the answer computed by the sim, or set
directly by a parameter we chose (if the latter, it is not a finding)? Can you see the difference in 5 seconds of
silent video? Do the designs give different results (if every design gets equally worse, there is nothing to argue)?

Hook rules: the subject of a hook is a person or a camp, never "the model" or a phenomenon. Never ask viewers to do the
model's homework (the rejected example: "by textbook traffic your roundabout flows fine; what is the model
missing?"). Honesty about assumptions is hygiene (a one-line note), never the hook.

**The receipt**: place + one culprit + one oddly specific number, e.g. "NE 85th peanut: a distracted driver, 47
cars, 6 min 12 s" (illustrative, from the project's ideas round). Write one receipt per candidate question; if you cannot, the
question is too abstract.

## 7. Kill criteria

Stop and report "not worth a page yet" when:

- no candidate passes the sharing test; or
- the only interesting answer rests on a lane layout or a boundary you cannot source, and guessing it either way
  flips the answer; or
- every design behaves the same under every suspect (nothing to compare); or
- the jam locals describe cannot be reproduced without tuning toward it.

Say what would change the verdict (a count, a local's answer to one question, an engine capability, a news event).

## 8. Open questions for a local

For every fact you inferred (lanes, which lane turns where, when the queue starts, how bad the downstream signal is),
write the question you would ask someone who drives it daily and the **threshold that flips the story**, e.g. "Does the eastbound
entry have two lanes? If yes, the 'design itself' suspect drops from first to third." These go into `story.md` and
the hand-off report.

## 9. Worked examples

### Kirkland, as it happened (real)

- Feature: the oblong "peanut" under I-405, in a trench; drawn with an exaggerated narrow waist.
- Scope: the 114th Ave NE / Kirkland Way roundabout, ~140 m of NE 85th, the peanut, all eight ramp movements;
  boundaries: the 120th Ave signal (gate) and I-405 northbound congestion (a metered on-ramp gate, 16:15-18:15).
- Designs: 2022 signals + cloverleaf (past, counts date), 2026 interim (current), 2027 planned, a single-point signal
  (what-if, the 2019 signal concept).
- Suspects: the 114th roundabout itself; the I-405 on-ramp; the 120th signal; lane-change friction on the short link.
- Knockouts: the on-ramp jam explained most of the wait from 120th; Kirkland Way stayed long with both boundaries off.
- Question: "The evening jam here: the roundabout's fault, or I-405's?" Answer: "Both, each on its own side."
- Level-one switch: "I-405 flowing" (the `noRamp` variant).

### An ordinary single-lane suburban roundabout (invented illustration)

*Invented for this skill; not a real place.* Four arms, r 15 m, one lane everywhere, a primary school 250 m north, a
signal 400 m east. Dossier: built in 2015 to replace a four-way stop; cost about a million dollars; local paper ran
one story about school-run queues. Suspects: the school run (08:30-08:50), the east signal backing up, hesitant
drivers. Knockouts (illustrative): flattening the school peak removes most of the north arm's wait; the east signal
barely matters. Designs: today, lights instead. Question: "Is it the school run? Same cars, with and without
the 8:40 drop-off." Receipt: "[Road] roundabout: the 8:40 drop-off, 23 cars, 4 min." Data rung: AADT + a school-peak
profile, so claims state only orderings and must hold at 0.8x and 1.2x.

### A tourist-season roundabout (invented illustration)

*Invented for this skill; not a real place.* A two-lane ring on the road to a ferry terminal; summer weekends jam,
winter does not. Dossier: residents' letters to the council every summer; the agency proposes a bypass lane for
ferry traffic. Suspects: ferry unloading pulses (a wave every 50 minutes), unfamiliar drivers hesitating, the
two-lane entry used as one. Designs: today, today + ferry bypass (planned, with source), lights instead. Question:
"Summer Saturday: is it the ferry wave or the out-of-towners?" Variant: same cars, no hesitant drivers. Two periods:
summer Saturday and a winter weekday, because the place has two different rushes.
