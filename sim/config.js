// Kirkland's frame config, for code that imports it by this path: the site's release and validate-pack tools (they
// import config.js from next to the manifest's frame) and older tools. The values live in Kirkland's place pack
// (sim/packs/kirkland/pack.js, `config`); the frame itself reads the config of whichever pack it runs (?pack=<id>).
//
// SEED: the arrival set the page shows. Of the three the release averages (7, 11, 23), 23 is closest to the
// 3-seed mean over the numbers the page talks about (PM/AM average wait per design, Kirkland Way and from-120th
// waits, the I-405 effect), so what you see on screen tells the same story as the averaged text.
// HERO_T: the moment the named scenes use. START: where the page opens and Restart goes (busy, not jammed yet).
// VARIANTS: "what if" worlds, the same design with an assumed boundary switched off.
import { KIRKLAND } from './src/corridor.js';
import { snapName } from './src/packs.js';

const C = KIRKLAND.config;
export const SEED = C.seed;
export const HERO_T = C.heroT;
export const START = C.start;
export const VARIANTS = C.variants;
export const variantFor = (v, period) => (v && VARIANTS[v]?.periods.includes(period) ? v : null);
export const DESIGNS = KIRKLAND.designs.map((d) => d.id);
// precomputed snapshots live in sim/snap/ (no fixes, default sliders)
export const snapB = (period, id, variant, atStart = false) => snapName(SEED, period, id, variant, atStart);
