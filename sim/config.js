// What the roundabout page's sim frame runs by default. Shared by sim/app.js, sim/warm.js, tools/snapshots.mjs,
// tools/page.mjs, and the site's release and validate-pack tools (they import it from next to the manifest's frame).
//
// SEED: the arrival set the page shows. Of the three the release averages (7, 11, 23), 23 is closest to the
// 3-seed mean over the numbers the page talks about (PM/AM average wait per design, Kirkland Way and from-120th
// waits, the I-405 effect), so what you see on screen tells the same story as the averaged text.
export const SEED = 23;
// the moment the page opens on (and the named scenes use): busy enough that both culprits show
export const HERO_T = { PM: '17:40', AM: '08:20' };
// where the page opens and Restart goes: busy but not jammed yet, so you watch it jam up
// (seed 23, today's roundabouts: 3:50 PM congested, 49 cars in line; 4:05 PM jammed, before the I-405 jam starts)
export const START = { PM: '15:50', AM: '07:15' };
// "what if" worlds: the same design with an assumed boundary switched off (the cause runs of the release)
export const VARIANTS = { noRamp: { drop: ['NBon'], periods: ['PM'] } };
export const variantFor = (v, period) => (v && VARIANTS[v]?.periods.includes(period) ? v : null);
export const DESIGNS = ['signal2022', 'interim2026', 'final2027', 'signal2027'];
// precomputed snapshots live in sim/snap/ (no fixes, default sliders)
export const snapB = (period, id, variant, atStart = false) => `b${SEED}-${period}-${id}${variant ? `-${variant}` : ''}${atStart ? '-start' : ''}`;
