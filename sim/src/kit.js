// What the engine hands a place pack: the network kit (net.js), the geometry helpers (geometry.js) and the demand
// builder (odfit.js: fitDemand turns a place's named inputs into its 15-minute origin-destination table; PROFILES).
// A pack's pack.js exports `default function definePack(kit)` and imports nothing but its own sibling files.
import * as geometry from './geometry.js';
import * as net from './net.js';
import { fitDemand, PROFILES } from './odfit.js';

export const kit = Object.freeze({ ...geometry, ...net, fitDemand, PROFILES });
