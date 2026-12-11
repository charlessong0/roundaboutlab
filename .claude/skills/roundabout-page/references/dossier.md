# Phase 1: the dossier

Purpose: know the place well enough that the page's backstory is true, the designs have real dates and sources, and
you know what the public argues about. The dossier is never published; it feeds `story.md`, the design list and the
page's "what is this place" section.

Output: `places/<id>/dossier.md` (template: `assets/dossier.template.md`).

Gate: every question on the list below is answered or marked "not found (searched: ...)", every fact that will
appear on the page has an A or B source that you opened yourself, and the lane-fact sheet (below) has a row for every
lane-level fact the model will use.

## Stance

- **Sceptical prior, neutral conclusion.** The framing for Kirkland: research with a hostile
  assumption; the conclusion can end up neutral. Look for what went wrong; then
  write what the evidence supports, including "tested and cleared".
- **Definite statements, not a survey.** Review found the first Kirkland report too superficial: a citizen
  with an engineering background could not take a single definite conclusion from it. End with a short list of plain claims: which decisions were made on what evidence, which were
  guesswork, what is unfinished, whether it is salvageable and by what concrete change.
- **Open the primary source** for anything that may reach the page. In Kirkland, search snippets were wrong several
  times: "summer 2027" belonged to a different project; figures for another megaproject were misquoted; several
  pages were dead (404/403/empty) and had to be removed. A snippet is a lead, not a source.
- **Corrections from people who know the place are evidence.** When the user, or someone who drives it daily,
  contradicts a finding, check it and regrade. In Kirkland, review pointed out that the big tech tenant was not part
  of the original justification; the finding was verified against a city memo and downgraded.

## The question list (answer every one)

Origin and decision
1. What is it called officially, and what do locals call it? (nicknames are gold: "the peanut")
2. What was there before, and when did it change? (history, with dates; a simulated past design needs its own
   lane-fact sheet)
3. Who decided to build it, when, and on what analysis? (agency, council vote, ICE / intersection control evaluation,
   traffic study; name the document)
4. Was the roundabout itself ever consulted on or voted on, or only the larger project? (Kirkland: a funding measure
   was voted on; the roundabout choice came from an agency design process and an open house)
5. What alternatives were considered (signal, different roundabout sizes), and why were they rejected?

Money and schedule
6. Cost (estimate history, award, current), who paid, funding sources.
7. Planned vs actual dates: start, opening, completion; what is still unfinished today, and what interim layout is
   running now (lanes, restrictions).
8. Contractor and delivery method (for big projects).

Purpose and record
9. The agency's stated goals (safety, delay, transit, development) and any before/after numbers it published.
10. Crash and delay record before and after, if published (crash data portal, agency report).
11. Is anything planned next (final striping, a second phase, a fix the agency promised)? (Context; a simulated plan
    needs its own lane-fact sheet.)

The public argument (the most important part for the page)
12. What do people complain about? For each complaint: who waits, where, when ("northbound onto the freeway at 5 pm").
13. What do people say causes it? (the design, a downstream signal, the freeway, a school run, trucks, tourists,
    "bad drivers")
14. What do people propose instead? ("put the lights back", "add a bypass lane")
15. Does anyone say it works well? What do they say?

Facts the model needs
16. Lanes on every entry, the ring and every exit; slip lanes; lane-use arrows: the lane-fact sheet (below).
17. Signals, ramps, rail crossings, schools within ~600 m that locals connect with the queue (from phase 0).
18. Any traffic counts or volumes (see `demand.md` for where to look).

## The lane-fact sheet

Lane-level facts are what locals check first and refute from memory (`kirkland-case.md`, "After publication"). One
row for every lane-level fact the model will use: the fact, its source, the source's date, the grade (A / B / C,
below) and the design it belongs to. What counts: entry and exit lanes per arm; which lane may go where (arrows,
striping); slip and bypass lanes; auxiliary or weave lanes between ramps; lane counts on links and at boundaries;
lane drops and adds; meters and signals.

Where to look, in order:
1. agency plan sheets and striping (channelization) plans;
2. project pages and their archived versions (stage descriptions such as "final striping to two lanes");
3. dated aerial and street-level imagery, as a reference only, never traced (SKILL.md, hard rules); check the capture
   date against the opening or restriping date, since older imagery shows the old lanes;
4. what locals write (local news comments, the local forum): read only, never post or ask there on anyone's behalf;
   grade it C until a document or an image confirms it.

OSM `lanes` / `turn:lanes` tags are a lead (C) until a document or a dated image agrees. Today's design always has a
sheet. A past or planned design gets its own sheet at the same standard, or it is not simulated (`story.md` §4).
Every row graded C or inferred goes to the open questions for a local (`story.md` §8) with the threshold that would
change the story, and from there to the hand-off report.

## Depth tiers

Pick a tier in phase 1's first ten minutes and write it at the top of the dossier.

| Tier | When | What to produce | Time |
|---|---|---|---|
| Ordinary | a suburban or town roundabout, cost < ~$5M, no controversy found | one page: origin, cost, date, what it replaced, the crash / delay record the agency cited, the public argument (even if small) | 20-30 min |
| Contested | local news coverage, petitions, council fights, or a known jam | the full question list, 5-15 graded sources, a short "what people argue" section with both camps | 45-60 min |
| Megaproject | part of a > ~$50M project (interchange, corridor, transit) | everything above plus the red-flag checklist, comparables, a records table | 2 h or more; tell the user the dossier is overrunning the page budget, and keep the page work on schedule |

The tier thresholds are defaults chosen for this skill, not from the sources; adjust and say so.

## Where sources usually live

- **Agency project pages** (state DOT, county, city public works) and their **archived versions** (web.archive.org
  snapshots show how goals and dates changed; a quietly edited completion date is a finding).
- **Council agenda packets and minutes** (city clerk sites, Legistar / Granicus / CivicPlus portals): staff reports,
  contract approvals, change orders, public comment.
- **STIP / TIP listings** (state and regional transportation improvement programs): cost and phase history by year.
- **Design documents**: intersection control evaluations, traffic studies, environmental documents (SEPA / NEPA),
  interstate access reports, open-house boards, layout sheets. The state design manual tells you the agency's default
  (WSDOT: roundabouts are the preferred intersection control on state highways).
- **Procurement**: bid tabulations, award notices, contractor proposals (often large PDFs on agency FTP sites), change
  orders, liquidated-damages clauses.
- **Data portals**: crash data, traffic count portals, annual ramp / roadway reports (WSDOT's Ramp & Roadway Report
  gave Kirkland measured ramp volumes nobody expected to find).
- **Local news** (city paper, regional TV, local blogs) and their comment sections; local forums (read only); other
  neighbourhood networks only as quoted in news; agency FAQ pages (they list the questions people asked); petitions.

## Grading

Grade every claim in the dossier:

- **A**: primary document you opened (agency report, contract, minutes, drawing, data file).
- **B**: reputable secondary source you opened (established local news, a trade publication) that cites or
  plausibly saw the primary.
- **C**: inference (yours or a commenter's), a snippet you could not open, or a single anonymous post.
- **Cleared**: a suspicion you tested and found unsupported; keep it, with the evidence. Cleared items make the
  conclusion credible.

Only A and B facts may reach the page. C facts may shape a *question* ("people say X; does the sim show it?"), never a
statement.

## The megaproject red-flag checklist (outline)

Kirkland's audit ran 22 rows; this is its skeleton. For each row: what a problem would look like, what you found,
grade, verdict (problem / open / cleared / reframed). Then compare with two to four comparable projects that went
wrong, with sources.

1. **Procurement**: delivery method; how proposals were scored (price vs technical credit; how much of the score was
   subjective); stipends; confidential alternative concepts approved without full analysis; number of bidders.
2. **Money**: estimate history vs award vs current; change orders (count, size, who approved, thresholds that avoid
   board approval); funding swaps between agencies; who pays for what the other agency owns.
3. **Schedule and penalties**: contractual completion date; liquidated damages per day; whether they were waived;
   closure commitments vs closures that happened; key-staff changes and penalties waived.
4. **Design decisions and who approved them**: when the roundabout was chosen and by whom; what analysis supported it
   (a queue comparison only? a full traffic model?); design changes after award.
5. **Need and justification**: the stated purpose at the start vs later; developments or tenants that appeared or
   left; whether the transit / safety goal is met by this element.
6. **Transparency**: what is unpublished (analysis volumes, models), records you would request, pages edited quietly.

Optional rows from Kirkland: labour commitments, relationships between contractor and agency on other contracts.
"No evidence of fraud; structural problems" is a legitimate overall finding.

## Harvesting the public argument

- Collect complaints and proposals as **paraphrases with a source link and date**, e.g. "Commenters on [paper],
  Mar 2026: the northbound on-ramp backs into the roundabout at 5 pm". Never quote a private individual by name; do
  not copy long passages; do not invent quotes.
- Turn each complaint into **who waits, where, when**. These become the suspects in `story.md` and later the claim
  cards ("what locals ask").
- Note who says it (drivers from one direction, residents, cyclists, the agency). Camps, where they really exist, are a
  bonus for the story, not a requirement.
- If there is no public argument at all, write that; `story.md` then uses a fallback question family.

## Practical handling

- **Ask before downloading large files** (more than ~10 MB): state the file name, source and size. In Kirkland the
  contractor's proposal was 117 MB; it was downloaded only after approval.
- **PDF text**: web fetchers often return raw PDF bytes. Download (after asking, if large) into a fresh, empty
  directory in the scratchpad and extract locally. On macOS without extra tools, PDFKit through JXA works:
  ```bash
  osascript -l JavaScript -e "ObjC.import('PDFKit'); var d=\$.PDFDocument.alloc.initWithURL(\$.NSURL.fileURLWithPath('$f')); var out=''; if(d){for (var i=0;i<d.pageCount;i++){ var s=d.pageAtIndex(i).string; out += '\n=== PAGE '+(i+1)+' ===\n' + (s?ObjC.unwrap(s):''); }} out" > "$f.txt"
  ```
  `pdftotext` works too if installed.
- **Scanned pages** (change orders, signed letters) have no text layer: split out the pages and render them to PNG
  (`sips -s format png` on macOS, or `pdftoppm`), then read the images.
- **Privacy**: search queries and fetches carry only the place and project names, never the user's name, address or
  account details.
- Keep the dossier in plain Markdown in `places/<id>/dossier.md`; the user may later ask for it as a shared
  document (Kirkland's audit became one), but the skill does not publish it.

## Ending the dossier

Finish with **"Definite statements"**: 4-8 plain sentences a citizen engineer could act on, each with its grade:
what it is, when it opened and what is unfinished, what it cost against the estimate, what the decision rested on,
what the public blames, and whether it is salvageable (and by what concrete, drawable change; not a token fix).
Then the list of facts the page will use, each with its source.
