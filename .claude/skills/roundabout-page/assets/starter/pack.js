// STARTER PLACE: a plain four-leg, single-lane roundabout with a fixed-time signal 250 m down its east leg.
// tools/pack-new.mjs copies this folder to places/<id>/ and fills __PLACE_ID__ and __NAME__; you then edit it into the
// real place. Its page is about today's scene: the long line from the west, and whether it is the roundabout's or the
// signal's down the east leg. The two worlds are today with and without that signal (the dock's what-if switch);
// "lights instead" is an optional fair alternative with a card of its own (references/story.md §4).
// Read .claude/skills/roundabout-page/references/modeling.md first: it explains every field used here.
//
// Rules for this file:
// - It exports `default function definePack(kit)` and imports nothing but its own sibling files (./demand.js,
//   ./strings.js). The engine passes the network kit in as `kit` (sim/src/net.js + sim/src/geometry.js + the demand
//   builder fitDemand from sim/src/odfit.js), so the same file runs in the browser and in Node, from places/<id>/
//   (draft) or sim/packs/<id>/ (live).
// - World frame: metres, x east, y north, the main junction at (0, 0). Angles in degrees, 0 = east, counter-clockwise
//   (90 = north). Right-hand traffic only.
// - Never tune a number to get a result. Every number below is either from a source you name in the comment, or
//   labelled "assumed" / "synthetic".
import { DEMAND_INPUTS } from './demand.js';
import { STRINGS } from './strings.js';

export default function definePack(kit) {
  const { Net, circleLoop, roundaboutNode, signalNode, finishNet, HCM_GAP, fitDemand } = kit;
  // demand.js holds named inputs only; the kit turns them into the 15-minute origin-destination table
  const DEMAND = fitDemand(DEMAND_INPUTS);

  // ---------------------------------------------------------------- the place's legs
  // Origins (where cars appear) and destinations (where they leave the map). Here each leg is both; a freeway on-ramp
  // would be a destination only, an off-ramp an origin only. Ids are short and stable: page.json, the strings and the
  // metrics refer to them.
  const LEGS = ['N', 'E', 'S', 'W'];
  // arm bearings (deg, 0 = east, ccw): from OSM (tools/osm-junction.mjs prints them). A real place is rarely a clean 90°.
  const ANG = { E: 0, N: 90, W: 180, S: 270 };
  // how far each leg runs out from the centre (m). Long enough for the queues you expect; the east leg reaches the
  // downstream signal (the gate), 250 m out.
  const FAR = { N: 200, E: 250, S: 200, W: 220 };
  const VMAX = 13.4; // m/s, 30 mph approach speed (assumed; use the posted limit)
  const MEDIAN = 4.5; // m between the entry and exit lanes of a roundabout leg (assumed; a typical splitter island)

  // ---------------------------------------------------------------- design 1: the roundabout (today)
  // Single-lane roundabout: inscribed circle diameter ~38 m (Ro = 19, the outer edge), one circulating lane centred at
  // r = 16.5 m, 5 m wide. From OSM: the ring way's radius (osm-junction reports it); lane counts from lanes / turn:lanes.
  function roundabout(net) {
    const others = (id) => LEGS.filter((x) => x !== id);
    return roundaboutNode(net, {
      id: 'A', loop: circleLoop(0, 0), centers: { A: [0, 0] }, Ro: 19, ring: [{ r: 16.5, w: 5.0 }],
      // one entry lane (k 0) on ring 0 allowed to every other leg, one exit lane; `far` and `vmax` per leg. median:
      // the splitter island between entry and exit; on rings under ~25 m start at 4-6 m (with the 2.6 m default the
      // entry and exit curves clip at the yield line: modeling.md, "Checklist: small rings and chains of rings")
      legs: LEGS.map((id) => ({ id, lobe: 'A', ang: ANG[id], far: FAR[id], vmax: VMAX, median: MEDIAN, entry: [{ k: 0, ring: 0, allow: others(id) }], exit: [{ k: 0, ring: 0 }] })),
      gap: HCM_GAP, // HCM 6 critical headway / follow-up (calibrated: single lane within ±11% of the HCM capacity curve)
    });
  }

  // ---------------------------------------------------------------- design 2: lights instead (optional alternative)
  // A hypothetical alternative, built fairly (references/story.md §4): a fixed-time signal. Split phasing (each approach gets its own green: no left turn ever
  // crosses oncoming traffic, which this engine needs because it has no permissive left-turn gap logic). One lane in
  // and one out per leg. The sim times it with Webster's method from the busiest hour.
  function lights(net) {
    const others = (id) => LEGS.filter((x) => x !== id);
    const PH = { N: 'P1', E: 'P2', S: 'P3', W: 'P4' };
    return signalNode(net, {
      id: 'A',
      legs: LEGS.map((id) => ({ id, center: [0, 0], ang: ANG[id], far: FAR[id], rStop: 14, vmax: VMAX, entry: [{ k: 0, allow: others(id), phases: [PH[id]] }], exit: [{ k: 0 }] })),
    });
  }

  // ---------------------------------------------------------------- gates: boundaries that hold traffic back
  // The signal 250 m east (assumed timing: 90 s cycle, 50 s green for our direction; offset optional, default 0). Keyed
  // by the sink it sits on ('E': every lane that leaves the map eastbound gets a 'gate' stop 6 m before its end), then
  // by period.
  // A metered discharge would be { vph, from, to } instead (one car every 3600/vph s, shared by all lanes).
  const toSec = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 3600 + m * 60; };
  const SIG_EAST = { cycle: 90, green: 50, offset: 0, from: 0, to: toSec('23:59') };
  const GATES = { E: { PM: SIG_EAST, AM: SIG_EAST } };

  const DEFAULT_OPTS = {}; // design options (fix chips) default off; this starter has none

  function buildScenario(id, opts = {}) {
    const o = { ...DEFAULT_OPTS, ...opts };
    const net = new Net();
    const isSignal = id === 'lights';
    const A = isSignal ? lights(net) : roundabout(net);
    // a node pair would add a second node here and join them with linkCorridor(net, ...) (see modeling.md)
    const fin = finishNet(net, { nodes: [A], origins: LEGS, gates: { ...GATES }, heightAt: null });
    return {
      ...fin, id, opts: o,
      kind: isSignal ? 'signal' : 'roundabout',
      twoLane: false, // true only when the roundabout has two circulating lanes (the sim's single-lane entry boost is off then)
      signal: isSignal ? { groups: A.groups } : null,
      signals: isSignal ? [{ node: 'A', phases: ['P1', 'P2', 'P3', 'P4'] }] : [],
      meters: [], origins: LEGS, dests: LEGS,
      demand: DEMAND, view: VIEW,
    };
  }

  // ---------------------------------------------------------------- how it is shown
  const VIEW = {
    center: [10, 0], orbitAz: 250, overview: { el: 55, dist: 330, fitAspect: 1.3 }, top: 420,
    portrait: { az: 180, el: 72, dist: 560, target: [20, 0] }, // portrait phones: az 180 = looking east, so the east leg (to the signal) runs up the screen
    fog: [450, 1100], fogPortrait: [800, 1600], sun: [20, 0], glow: { at: [20, 0], r: 360 },
    terrain: { x: [-1500, 1500], y: [-1500, 1500], fineX: [-300, 300], fineY: [-300, 300] },
    nodes: { A: [0, 0] }, // callout anchor per node (strings.nodes[design].A)
    // an extra queue tag for the line that the east signal backs up (counts slow cars on road leading only to sink E)
    queueTags: [{ id: 'eastQ', sink: 'E', at: 0.6 }],
    decor: [], // decorative layers, e.g. { id, kind: 'overpass', at: [[x, y]], ang, width, height, length, lanes }
  };

  return {
    id: '__PLACE_ID__',
    origins: LEGS, dests: LEGS,
    // the design set, in the order of the cards: today first; past / planned only with their own lane-fact sheet
    // (references/story.md §4). icon: a built-in name
    // ('roundabout', 'roundabout-work', 'signal', 'signal-new') or an SVG string (viewBox 0 0 40 40)
    designs: [
      { id: 'today', kind: 'current', icon: 'roundabout', fixes: [] },
      { id: 'lights', kind: 'whatif', icon: 'signal-new', fixes: [] },
    ],
    defaultDesign: 'today',
    compareWith: (d) => (d === 'today' ? 'lights' : 'today'),
    defaultOpts: DEFAULT_OPTS,
    fixes: {}, // e.g. { bypassE: {} } with strings.fix.bypassE and the design's fixes: ['bypassE']
    buildScenario,
    demand: DEMAND,
    view: VIEW,
    config: {
      seed: 23, // the arrival set the page shows: the one of metricsRun.seeds closest to the 3-seed mean (page.mjs names it)
      heroT: { PM: '17:45', AM: '08:00' }, // named scenes' default clock: the west line near its longest (seed 23)
      // where the page opens and Restart goes: busy, not jammed yet. With seed 23 the west line starts at about 17:00
      // and is slow by 17:10, so the visitor watches it form within ~2 minutes at 5x
      start: { PM: '17:00', AM: '07:30' },
      defaultPeriod: 'PM',
      // a place whose answer is "today's design is fine, the alternative jams" would open on the contrast instead:
      // openCompare / openSingle (modeling.md, "Pack fields"; story.md §5)
      // what-if worlds: the same design with gates removed (strings: variant, varLbl, varTip, varOff, cmpWorld, notYet)
      variants: { noSignal: { drop: ['E'], periods: ['PM', 'AM'] } },
    },
    strings: STRINGS,
  };
}
