// Shared by the app and tools/snapshots.mjs: which fixes each design takes, and how
// a precomputed snapshot is named.
export const SNAP_FIXES = { signal2022: [], interim2026: ['bypassS', 'nLeftBoth', 'metering'], final2027: ['bypassS', 'nLeftBoth', 'metering'], signal2027: [] };
export const BUSY = { PM: '17:02', AM: '07:50' };
// where Restart starts by default: ~30 min before the busiest stretch, with the traffic that arrived since the rush
// began already on the road (the empty-road start, 15:30 / 06:00, is an option)
export const START = { PM: '16:30', AM: '07:15' };
export const SNAP_DEFAULTS = { traffic: 0, bad: 0.1, divert: true };
export const snapName = (period, id, opts) => [period, id, ...SNAP_FIXES[id].map((k) => `${k}${opts[k] ? 1 : 0}`)].join('-');
// start snapshots exist only for the design without fixes
export const snapFile = (period, id, opts, atStart = false) => snapName(period, id, opts) + (atStart ? '-start' : '');
