// What the engine hands a place pack: the network kit (net.js) and the geometry helpers (geometry.js).
// A pack's pack.js exports `default function definePack(kit)` and imports nothing but its own sibling files.
import * as geometry from './geometry.js';
import * as net from './net.js';

export const kit = Object.freeze({ ...geometry, ...net });
