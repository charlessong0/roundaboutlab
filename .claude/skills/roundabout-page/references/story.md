# Phase 2 (and the end of phase 4): the story

Purpose: find what makes this place worth a page, choose the designs, and (after the skeleton model's knockout runs)
fix the one question the page asks. The page sells one thing: **one question = one parallel world = one difference**. Same cars, same drivers, one thing switched.

**Today's scene first.** The spine of a page is the place as it is today: recognisable, with the queue where and when
locals say. The question is about that scene: what makes it behave this way, and what would change it. Everything
else is an optional layer (§4). A page does not need a verdict on whether the old design was better, and a quarrel
with a past decision is not a hook to reach for.

Output: `places/<id>/story.md` (template: `assets/story.template.md`).

Gate (phase 2): suspects with predictions, a design list by layer (§4) with as-of dates and sources, 2-3 candidate
questions about today that pass the sharing test, and the open questions for a local (§8), each with the threshold
that would flip the story.
Gate (after knockouts, phase 4): the story card: the chosen question, the knockout table behind it, the one-line
expected answer, the receipt. This is the first review point; present it to the user, do not block on it.

## 1. Uniqueness mining: what is only true here

Every Kirkland-only item had a reusable logic behind it. Run each step for the new place and write the result down.

| Step | What to look for | Kirkland example | Output |
|---|---|---|---|
| Name and feature | What locals call it; the one thing they would point at (shape, slope, a mural, an odd lane, a landmark beside it) | "the peanut", an oblong ring in a trench | the feature to draw a little larger than life |
| Suspects | What people say causes the jam (dossier Q12-13) | the roundabout itself vs the I-405 on-ramp backing up | the suspect list (below) |
| Boundaries | Walk 300-600 m out along every arm: signals, ramps, rail, lane drops, schools | the 120th Ave signal; the northbound on-ramp | candidate gates |
| Designs and history | What is here today; what was here and what is planned; what people propose | today's interim roundabouts; the old cloverleaf, the plan, lights instead | the design list by layer (§4); the rest is history for the text |
| Driver facts | Lane-level facts only a driver knows | a local driver: the 114th roundabout already had two lanes in 2026 | rows on the lane-fact sheet (`dossier.md`); open questions with flip thresholds |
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

Then write **two competing explanations** of the main complaint, each naming its suspect (and the camp behind it, if
one exists), and what each predicts in the sim (which leg's wait collapses when you switch which suspect off).
Kirkland's pair: "it's the roundabout" vs "it's I-405".

## 3. Knockouts -> the question (end of phase 4)

Do not fix the question from opinion. With the skeleton model (right topology, rough radii, phase 3 demand):

1. Run every design you plan to show, 3 seeds, the main period (`pack-metrics`).
2. For each suspect that is a boundary, run the current design with its gate removed (a cause run in
   `manifest.causeRuns`); both off for the top pair. A suspect that is the design itself is a design comparison. A
   suspect that is demand (a school peak) or the driver mix cannot be switched off as a world today (§4); judge it
   from the Lab's sliders or from the timing of the queue, and say so. Kirkland's cause runs: `kirkland-case.md`,
   phase 2.
3. Make a table: suspect, overall change, change on the leg locals complain about.
4. **The question is the pair of suspects whose switch-off changes the picture most**, ideally where the comments
   assume the other one. Both suspects are part of today's scene. If one suspect explains everything and the comments already blame it, the question is weaker
   (no surprise); look for the leg where it does not hold ("both, each on its own side" was Kirkland's answer).
5. Write the one-line answer and check it against the ±20% rule (`demand.md`) when demand is estimated or synthetic.

**The locals test** (a phase 4 gate): for every complaint in the dossier, written as who waits, where and when, run the
model at that place and time and write in `story.md`'s table whether the sim shows it. Where it does not, either the
model is missing something (a boundary, a lane fact: fix it with real behaviour, never by tuning) or the page says
plainly that the sim does not show it.

If a suspect cannot be switched off without an engine change, either make the change generically (under an hour) or
drop that suspect and say so.

## 4. Choosing the designs: today first, then optional layers

Today's design is the one design every page has. Add layers in this order of preference, each only if it earns its
place, the same cars through all of them, each with an as-of date and a source (`manifest.designs[].asOf`, `.source`):

a. **A what-if on a present-day boundary** (a variant, below): the knockouts already have it, and it explains today.
b. **A hypothetical alternative that can be built fairly**: "lights instead" under the fairness rule below, or one or
   two drawable fixes (a right-turn bypass, lefts from both lanes, metering), not parameter tweaks.
c. **A past design**, only when its lane-level layout is sourced to the same standard as today's: its own lane-fact
   sheet (`dossier.md`) from dated plan sheets, striping plans or agency documents, with dated imagery as a reference
   (never traced). Without that, the past is history in the text (what was here, when it changed, what the agency
   said), not a simulated design. A past layout cannot be observed any more, so locals fill the gaps from memory and
   find every missing lane (`kirkland-case.md`, "After publication").
d. **A planned design**, only as "the plan as drawn", with sourced lanes, never as a forecast of how the finished
   project will perform; its card says what the model can and cannot say (`page-content.md`, writing rules).

The default set for an ordinary place: today plus at most one fair alternative or one or two drawable fixes. Two
designs meet the bar. A place with today's design alone (and only a what-if switch) is not supported yet: side by side
and the design cards need a second design. Do not add a design you cannot source or cannot draw.

**No forced verdict.** Where a past or planned design is simulated, a claim that compares it with today needs lane
sources of grade A or B for both and a wide margin (at least 1.5x) under the ±20% rule (`demand.md`); otherwise the
text describes each design and does not rank them.

**Give "lights instead" a fair signal.** The engine's signals are fixed-time, with no permissive left turns and no
right turn on red, so they are already somewhat pessimistic. Build the signal the way an agency would build it at
this junction (left-turn pockets with their own phase where the volumes would call for them, right-turn overlaps),
not the cheapest thing the engine can time. Split phasing on single lanes (the starter's version) is the floor, not
the default: use it only if that is what would really be built. Then: the page's "where the numbers come from" block
says what the signal lacks; a claim that lights are worse needs a clear margin (at least 1.5x, as in Kirkland's
claims) under the ±20% rule (`demand.md`); and if the margin is thin, the honest answer is "about the same,
and here is who each one favours" (which approach waits under each design), not a winner. Every design gets its
worst day and its best case; the rule that we do not tune toward a result cuts both ways.

Variants are different from designs: a variant is the *same* design with one assumed boundary switched off
(Kirkland's `noRamp`). The level-one what-if switch on the page is one variant. **Removing gates is all a variant can
do today.** A world with a different demand profile (no school run) or a different driver mix (no hesitant drivers)
is either the Lab's sliders (traffic, bad drivers: something a visitor can try, not a switch and not a claim) or
engine work under stop condition 4. A place with no boundary that holds traffic back has no variant:
`config.variants: {}`, and the frame hides the switch (§5, "When the answer is: today's design is fine").

## 5. Fallback question families (places without a sharp conflict)

Most suburban roundabouts have no Kirkland-size fight, and none is needed. Do not invent drama; pick a family that
works anywhere, then make it specific to the place (a real road, a real time, a real boundary). Questions about today
come first:

- **"Why does this approach wait?"** The leg locals complain about, and what holds it: the entry itself, the ring
  traffic it gives way to, or something down the road. The starter's question is this family.
- **"What does the boundary down the road do?"** A signal, a lane drop, an on-ramp: switch it off (a variant) and
  see which line goes away and which stays.
- **"How much more traffic before this breaks, and why then?"** The cliff, with a named cause as the subject: "when
  the new subdivision on X Road fills up", "when the school reopens". A bare "cliff" card was judged textbook.
- **"What does the school run / the event / the ferry do to it?"** A short sharp peak with a named cause. Today the
  page can show the peak and its queue (a profile in `demand.js`), not a world without it.
- **"Would lights be better here?"** Roundabout vs signals, same cars, under the fairness rule (§4). One option among
  these, usually a card rather than the headline.
- **"One lane or two?"** For a ring that was built or restriped with one lane, or is planned to widen (the other
  layout follows layer c or d).
- **"Is it the hesitant drivers?"** A question the text and the Lab can raise (the bad-drivers slider), not the
  level-one switch: a driver-mix world is not a variant yet (§4).

### When the answer is "today's design is fine"

Many ordinary roundabouts land here: the knockouts show today's design flowing and the what-if (usually "lights
instead") jamming. Woodinville's Hollywood roundabouts (Dec 2026) were the first: today ~11 s per car, a light ~55 s.
That is a page, not a "not worth a page yet", if the contrast is visible in five seconds. The contrast is the
headline when someone wants the change (it had lights before, a petition, a council debate); without one, lights make
a good card and a question from the families above makes the headline. When the contrast is the headline:

- **The two worlds are two designs**, not a variant: `hero.worlds` names today's design and the what-if design, both
  with `variant: null`; `config.variants` stays empty (no gate needed, none invented).
- **The page opens on the contrast**, not on today's calm road: set `config.openCompare` and `config.openSingle`
  (mechanics: modeling.md, "Pack fields"; the check: ux-qa.md). Pick the opening clock so the what-if design is busy
  and its line is still forming. The first scenario card (the page's question) lands on the comparison: give the scene
  of world 0 in `hero.worlds` `compare: '<what-if design>'`.
- **Find who pays in the what-if world.** "Lights would be slower" alone is the textbook answer. The per-approach
  numbers usually show one approach that a fixed-time signal treats worst (Woodinville: the small hill road, ~4
  minutes per car under a light against ~12 s today); that approach is the headline and the receipt.
- **Claims are ratios and orderings** with a clear margin (at least 1.5x, as for any "lights are worse" claim) under
  the ±20% rule (`demand.md`); and say plainly if the margin depends on an unverified lane layout (run the bound).

## 6. The sharing test (every candidate question must pass)

The project's 网感 (shareability) test. Answer all three in `story.md`:

1. **Who sends it to whom, with which words?** "This is us every Friday" passes; "an interesting local traffic
   simulation" fails.
2. **Which frame would they circle with a finger?** A specific gap, one car, an absurd line. One still plus a dozen
   words must carry the point.
3. **Can the receiver answer from their own experience?** "Mine's worse", "I sat there yesterday".

Optional, only when the place really has camps: write both opposite captions (if you cannot write two, the camps are
not real); and ask who gets blamed, and whether the sender would change their mind after sitting in that seat (the
distracted one, the queue-jumper, the DOT). Camps are a bonus, not a requirement.

Also from the project's ideas round: is the answer computed by the sim, or set directly by a parameter we chose (if
the latter, it is not a finding)? Can you see the difference in 5 seconds of silent video? Do the two worlds give
different results (if both get equally worse, there is nothing to show)?

Hook rules: the subject of a hook is a person, a camp, the place at a named moment, or one driver's seat; never "the
model" or an abstract phenomenon. Never ask viewers to do the
model's homework (the rejected example: "by textbook traffic your roundabout flows fine; what is the model
missing?"). Honesty about assumptions is hygiene (a one-line note), never the hook.

**The receipt**: place + one culprit (a driver, a boundary, a moment) + one oddly specific number, e.g. "NE 85th peanut: a distracted driver, 47
cars, 6 min 12 s" (illustrative, from the project's ideas round). Write one receipt per candidate question; if you cannot, the
question is too abstract.

## 7. Kill criteria

Stop and report "not worth a page yet" when:

- no candidate passes the sharing test; or
- the only interesting answer rests on a lane layout or a boundary you cannot source, and guessing it either way
  flips the answer; or
- the two worlds behave the same under every suspect (nothing to show); or
- the jam locals describe cannot be reproduced without tuning toward it.

No camps is not a reason to stop: a question about today's scene needs none. Say what would change the verdict (a
count, a local's answer to one question, an engine capability, a news event).

## 8. Open questions for a local

For every fact you inferred (every lane-fact sheet row graded C or inferred, when the queue starts, how bad the
downstream signal is), write the question you would ask someone who drives it daily and the **threshold that flips the story**, e.g. "Does the eastbound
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
- After publication, residents found lane errors in the reconstructed past interchange, and the planned design's card
  read as a forecast although the model had only the plan's lanes; both are now layer c and d rules (§4).

### An ordinary single-lane suburban roundabout (invented illustration)

*Invented for this skill; not a real place.* Four arms, r 15 m, one lane everywhere, a primary school 250 m north, a
signal 400 m east. Dossier: built in 2015 to replace a four-way stop; cost about a million dollars; local paper ran
one story about school-run queues; a council member once asked for lights. Suspects: the school run (08:30-08:50,
an AM profile with a pulse), the east signal backing up, the design itself. Knockouts (illustrative): with the east
signal's gate removed the north arm barely changes; under lights the north arm waits three times as long. Designs:
today, lights instead (layer b). Question: "The 8:40 line from the school: the roundabout, or the signal down the
road?" Answer: the roundabout at the school peak. Level-one switch: "no east signal" (the gate); lights get a card of
their own. The school run itself shows as the AM peak, not as a switch. Receipt: "[Road] roundabout at 8:40: 23 cars
from the school, still 21 with the signal switched off." Data rung: AADT + a
school-peak profile, so claims state only orderings and ratios (the ±20% rule).

### A tourist-season roundabout (invented illustration)

*Invented for this skill; not a real place.* A two-lane ring on the road to a ferry terminal; summer afternoons jam,
mornings do not. Dossier: residents' letters to the council every summer; the agency proposes a bypass lane for
ferry traffic. Suspects: ferry unloading pulses (a wave every 50 minutes, in the PM profile), the signal at the
terminal gate holding the line, the two-lane entry used as one. Designs: today, lights instead (layer b), and
the agency's bypass lane as "the plan as drawn" (layer d) only if its plan sheet shows the lanes. Question: "Summer
afternoon: is it the ferry wave or the terminal signal?" Level-one switch: the terminal signal's gate removed. Periods: PM (the summer afternoon) and AM (a quiet morning for contrast); the engine
has only these two, so the page names what each stands for. Out-of-towners hesitating are a Lab slider, not a world.
