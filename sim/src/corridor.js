// Compatibility shim (Dec 2026): the corridor model was split into the place-independent network kit (net.js) and
// Kirkland's place pack (sim/packs/kirkland/). Everything this file exported before is still exported, with the same
// meaning, for the code that imports it by this path (page A, tools/*.mjs, the site's release tool, scenarios.js).
// New code should load a pack through sim/src/packs.js instead.
import { kit } from './kit.js';
import definePack from '../packs/kirkland/pack.js';

export const KIRKLAND = definePack(kit);
const X = KIRKLAND.extra;
export const ORIGINS = KIRKLAND.origins;
export const DESTS = KIRKLAND.dests;
export const GEO = X.GEO;
export const TRENCH_DEPTH = X.TRENCH_DEPTH, TRENCH_RAMP = X.TRENCH_RAMP;
export const FWY_NB_PM_VPH = X.FWY_NB_PM_VPH;
export const SIG_120TH = X.SIG_120TH;
export const DEFAULT_OPTS = KIRKLAND.defaultOpts;
export const SCENARIOS = X.SCENARIOS;
export const buildScenario = KIRKLAND.buildScenario;
export const { fitRamps, RAMP_SPLITS, odTable } = X;
export { computeOverlaps } from './net.js';
