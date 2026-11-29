/** Virtual metres only. This module has no React, storage or network dependencies. */
export interface Point { x: number; z: number }
export type PoseMode = 'idle' | 'walk' | 'sit' | 'wave';
/** reactions: on your own, and together (your partner, live and near you, joins in; docs/courtyard.md, "Together") */
export const GESTURES = ['wave', 'clap', 'cheer', 'kiss', 'heart', 'laugh', 'dance', 'thumbs', 'shy', 'rose', 'hug', 'highfive', 'hands', 'slowdance', 'stargaze'] as const;
export type WorldGesture = typeof GESTURES[number];
export const TOGETHER: readonly WorldGesture[] = ['rose', 'hug', 'highfive', 'hands', 'slowdance', 'stargaze'];
/** how long each reaction lasts, played at the recording's own speed (both phones use the same); stargazing lasts
 *  until one of you moves (at most two minutes) */
export const GESTURE_SECONDS: Record<WorldGesture, number> = {
  wave: 2.7, clap: 2.8, cheer: 3.2, kiss: 2.4, heart: 2.8, laugh: 3.4, dance: 6, thumbs: 2.2, shy: 2.8,
  rose: 4.4, hug: 4, highfive: 2.2, hands: 5, slowdance: 12, stargaze: 120,
};
/** where your partner stands for a together action, from the one who started it: ahead (metres; negative: beside,
 *  to their right) and which way they face (true: facing back, false: the same way) */
export const TOGETHER_PLACE: Record<string, [number, boolean]> = {
  rose: [.78, true], hug: [.34, true], highfive: [.82, true], hands: [-.52, false], slowdance: [.32, true], stargaze: [-.62, false],
};
export interface WorldPose extends Point { v: 1; session: string; seq: number; t: number; yaw: number; mode: PoseMode; gesture?: WorldGesture; pace?: 'run' }
/** metres a second: walking, and running (docs/courtyard.md, "Running") */
export const WALK_SPEED = 1.45, RUN_SPEED = 3;
export interface WorldEnvelope { u: number; d: string }
export const LEASE_MS = 12000;
export const SPAWN: Point = { x: 0, z: 5.4 };
export const BENCH: Point = { x: 4.2, z: 2.6 };
/** the plaza bench's two places, hip to hip (0.46 m apart) with your backs to the backrest: [slot 0, slot 1] */
export const SEATS = [{ x: 3.97, z: 2.47 }, { x: 4.43, z: 2.47 }];
export const FOUNTAIN = { x: .2, z: -.6, rx: 2.05, rz: 1.6 };
/** the two Moments pillars, one each, at the gate where the plaza meets the street to the water: they face each
 *  other across it, [person a, person b] (slot 0, slot 1) */
export const MOMENTS_PILLARS: readonly [Point, Point] = [{ x: -10.5, z: -4.4 }, { x: -10.5, z: 4.4 }];
export const TASK_TERMINAL = { x: -7.5, z: 5.3 };
export const PLAZA_FIXTURES: Point[] = [{ x: -7.6, z: 1 }, TASK_TERMINAL, { x: 6.9, z: 5.8 }, { x: -.5, z: -7 }, { x: 8.4, z: -6.8 }];
export interface Solid extends Point { w: number; d: number; h: number }
export interface Room { minX: number; maxX: number; back: number; front: number; doorLeft: number; doorRight: number }
export const ROOMS = {
  villa: { minX: -7.65, maxX: -2.45, back: -7.1, front: -2.55, doorLeft: -5.95, doorRight: -4.25 },
  garage: { minX: 2.4, maxX: 7.45, back: -7.25, front: -3.65, doorLeft: 3.25, doorRight: 6.6 },
} satisfies Record<string, Room>;
export type RoomName = keyof typeof ROOMS;
export const WALL_HEIGHT = 2.8;
const wall = (x: number, z: number, w: number, d: number): Solid => ({ x, z, w, d, h: WALL_HEIGHT });
export function walls(room: Room): Solid[] {
  const { minX, maxX, back, front, doorLeft, doorRight } = room;
  return [
    wall((minX + maxX) / 2, back, maxX - minX, .18),
    wall(minX, (back + front) / 2, .18, front - back),
    wall(maxX, (back + front) / 2, .18, front - back),
    wall((minX + doorLeft) / 2, front, doorLeft - minX, .18),
    wall((doorRight + maxX) / 2, front, maxX - doorRight, .18),
  ];
}
export function areaAt(x: number, z: number): RoomName | 'garden' {
  for (const [name, room] of Object.entries(ROOMS) as [RoomName, Room][]) {
    if (x > room.minX && x < room.maxX && z > room.back && z < room.front) return name;
  }
  return 'garden';
}
export const PLACES = {
  partner: { x: 4.2, z: 3.9 }, tasks: { x: -4.6, z: 3.5 }, pillarA: { x: -10.5, z: -3.3 }, pillarB: { x: -10.5, z: 3.3 },
  journal: { x: -3.7, z: -5.8 }, workbench: { x: 5.55, z: -5.8 },
};
export const DESTINATIONS = {
  garden: SPAWN, villa: { x: -5.1, z: -4.7 }, garage: { x: 4.9, z: -5.05 }, lake: { x: -85.4, z: 1.6 },
};
/** The waterfront (2026-11-29): from the plaza's west gate a street runs to the water. It passes under the railway
 *  (on the street that runs north–south beside the plaza), crosses the shore road and meets the promenade. Along the
 *  water to the south, a running inlet comes in from the city; a path on its north bank leads back to the railway
 *  street and home. Metres, x east, z south; the plaza is where it always was. */
export const LAKE_EDGE = -89.65, SOUTH_KERB = 13.55, EAST_KERB = 12.45;
export const WATERFRONT = {
  /** the promenade's inland edge, the shore road's two kerbs and the pavement's inland edge */
  promenade: -79.5, road: [-77.5, -69.5] as const, pavement: -66.5,
  /** the street to the water: its two kerbs (the pavements reach ±4.5) */
  street: 3,
  /** the railway street: its west pavement's edge, its two kerbs, and the line of the railway above it */
  railway: [-21.5, -19.5, -11.5] as const, rail: -15.5,
  /** the running inlet: its two walls, and where it starts inland; the bank path beside it */
  inlet: { north: 34, south: 40, start: -27 }, bank: [31.2, 33.6] as const,
} as const;
/** Where you can walk outdoors: the plaza, the street to the water, the promenade, the bank path, the railway street,
 *  and the walks along the streets to the south and east. Poses outside them are not understood by older versions. */
export const REGIONS = [
  { minX: -9, maxX: 9, minZ: -8, maxZ: 8 },
  { minX: -79.7, maxX: -8.9, minZ: -4.3, maxZ: 4.3 },
  { minX: LAKE_EDGE + .35, maxX: -79.3, minZ: -40, maxZ: 60 },
  { minX: -79.7, maxX: -21.3, minZ: 31.4, maxZ: 33.4 },
  { minX: -21.3, maxX: -8.9, minZ: -7.6, maxZ: 33.4 },
  { minX: -21.3, maxX: 12.2, minZ: 7.9, maxZ: 13.3 },
  { minX: 8.9, maxX: 12.2, minZ: -7.6, maxZ: 13.3 },
] as const; // each overlaps the next a little, so an edge between them is never a gap
/** benches looking over the lake; lamp posts are thin and kept apart like plaza fixtures (no trees for now) */
export const LAKE_BENCHES: Point[] = [-30, -18, 9, 21].map(z => ({ x: LAKE_EDGE + .9, z }));
/** every bench you can sit on, its two places (as SEATS) and which way you face when sitting: the plaza bench faces
 *  the plaza (+z), the lake benches face the water (−x) */
export const BENCH_SEATS: { at: Point; seats: readonly [Point, Point]; yaw: number }[] = [
  { at: BENCH, seats: [SEATS[0], SEATS[1]], yaw: 0 },
  ...LAKE_BENCHES.map(b => ({ at: b, seats: [{ x: b.x + .1, z: b.z - .23 }, { x: b.x + .1, z: b.z + .23 }] as const, yaw: -Math.PI / 2 })),
];
/** the bench you can sit on from here (within 2.2 m of its middle), if any */
export function benchNear(p: Point): typeof BENCH_SEATS[number] | null {
  let best: typeof BENCH_SEATS[number] | null = null, distance = 2.2;
  for (const bench of BENCH_SEATS) { const d = Math.hypot(p.x - bench.at.x, p.z - bench.at.z); if (d < distance) { best = bench; distance = d; } }
  return best;
}
/** street lamps, and which way their heads lean out over the walk: x or z, towards + or −, or both ways along x */
export interface Lamp extends Point { lean: 'x+' | 'x-' | 'z+' | 'z-' | 'x' }
export const STREET_LAMPS: Lamp[] = [
  ...[-34, -22, -10, 15, 27, 46].map(z => ({ x: -80.1, z, lean: 'x-' as const })),
  ...[-61, -47, -33].map(x => ({ x, z: -4.05, lean: 'z+' as const })), ...[-54, -40, -26].map(x => ({ x, z: 4.05, lean: 'z-' as const })),
  { x: -10.1, z: -7, lean: 'x-' }, { x: -20.9, z: 9, lean: 'x+' }, { x: -20.9, z: 24, lean: 'x+' },
  { x: -10.4, z: 12.9, lean: 'z-' }, { x: -2.5, z: 12.9, lean: 'z-' }, { x: 4.5, z: 12.9, lean: 'z-' }, { x: 11.9, z: 12.9, lean: 'z-' },
  { x: 11.9, z: -1.8, lean: 'x-' },
];
/** buildings around the walks: only the camera uses them (it never ends up inside one) */
export const BUILDINGS: Solid[] = [
  { x: -4.6, z: -13.9, w: 3.7, d: 4.4, h: 8.5 },
  { x: .15, z: -17.5, w: 4.7, d: 5, h: 16.2 }, { x: 4.85, z: -14.8, w: 4, d: 4.8, h: 10.6 }, { x: 10, z: -14.2, w: 4.6, d: 4.9, h: 13 },
  { x: 19, z: -11, w: 5, d: 5, h: 14 }, { x: 19.2, z: -3, w: 5, d: 5.5, h: 10 }, { x: 19.5, z: 5, w: 5, d: 5, h: 16 }, { x: 19, z: 13, w: 5, d: 4.5, h: 11 },
  { x: -6.7, z: 20, w: 4.2, d: 4.1, h: 11.3 }, { x: -1, z: 21.5, w: 4.4, d: 5, h: 8.6 }, { x: 6, z: 20.5, w: 5.5, d: 4.7, h: 12.5 },
  { x: 13, z: 21, w: 4.8, d: 4.4, h: 15 },
];
/** The blocks between the shore road and the railway street: buildings face the streets on every side (none on a
 *  walk, none over the inlet). Fixed sizes from a fixed sequence, so every phone builds the same city. */
export const WEST_BUILDINGS: Solid[] = (() => {
  let seed = 20261129;
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const out: Solid[] = [];
  const row = (from: number, to: number, place: (at: number, size: number) => Solid) => {
    for (let at = from; at < to - 5;) { const size = Math.min(8 + next() * 6, to - at); out.push(place(at + size / 2, size - .4)); at += size; }
  };
  const height = () => 9 + next() * 15;
  // facing the shore road, north of the street, between the street and the bank path, and south of the inlet
  for (const [a, b] of [[-90, -6.5], [6.5, 29.5], [42, 90]]) row(a, b, (z, d) => ({ x: -62, z, w: 8, d, h: height() }));
  // facing the railway street, the same stretches
  for (const [a, b] of [[-90, -6.5], [6.5, 29.5], [42, 90]]) row(a, b, (z, d) => ({ x: -25.5, z, w: 7, d, h: height() }));
  // along the street to the water, both sides
  for (const z of [-10.5, 10.5]) row(-57.6, -29.4, (x, w) => ({ x, z, w, d: 9, h: height() }));
  // and a few taller ones inside the blocks, seen over the rooftops
  for (const [x, z] of [[-44, -38], [-40, -72], [-46, 21], [-42, 64]]) out.push({ x, z, w: 10, d: 10, h: 26 + next() * 16 });
  return out;
})();
export type Outdoor = 'plaza' | 'lake' | 'street' | 'railway' | 'inlet' | 'south' | 'east';
/** which part of the city a point outdoors is in */
export function outdoorAt(x: number, z: number): Outdoor {
  if (x < WATERFRONT.promenade) return 'lake';
  if (x < WATERFRONT.railway[0]) return z > 20 ? 'inlet' : 'street';
  if (x < -9.2) return z < -4.5 || z > 4.5 ? 'railway' : 'street';
  if (x > 9.2 && z < 8.2) return 'east';
  return z > 8.2 ? 'south' : 'plaza';
}
export const FURNITURE = {
  sofa: { x: -6.8, z: -5.85, w: .89, d: 1.9, h: .85 },
  desk: { x: -3.22, z: -6.48, w: 1.15, d: .76, h: .82 },
  workbench: { x: 5.55, z: -6.73, w: 2.3, d: .72, h: .94 },
  boxes: { x: 3.14, z: -6.5, w: .8, d: .8, h: .8 },
} satisfies Record<string, Solid>;
/** the railway's piers under the street beside the plaza: one every 18 m, and a pair at the edges of each street that
 *  crosses under it (the street to the water, the south street) */
export const RAIL_PIERS: Point[] = [
  ...Array.from({ length: 89 }, (_, i) => (i - 44) * 18).filter(z => !(Math.abs(z) < 8 || (z > 10 && z < 21))),
  -5.5, 5.5, 12.6, 18.7,
].map(z => ({ x: WATERFRONT.rail, z }));
export const SOLIDS: Solid[] = [
  ...Object.values(ROOMS).flatMap(walls),
  ...Object.values(FURNITURE),
  { ...BENCH, w: 2.7, d: .85, h: 1.1 },
  ...LAKE_BENCHES.map(b => ({ ...b, w: .7, d: 1.9, h: .9 })),
  ...RAIL_PIERS.filter(p => p.z > -12 && p.z < 40).map(p => ({ ...p, w: 1.2, d: 1.2, h: 6.2 })),
];
export function walkable(x: number, z: number): boolean {
  return Number.isFinite(x) && Number.isFinite(z)
    && REGIONS.some(r => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ)
    && !SOLIDS.some(b => Math.abs(x - b.x) < b.w / 2 + .25 && Math.abs(z - b.z) < b.d / 2 + .25)
    && ((x - FOUNTAIN.x) / FOUNTAIN.rx) ** 2 + ((z - FOUNTAIN.z) / FOUNTAIN.rz) ** 2 > 1
    && !PLAZA_FIXTURES.some(t => Math.hypot(x - t.x, z - t.z) < .6)
    && !MOMENTS_PILLARS.some(t => Math.hypot(x - t.x, z - t.z) < .6)
    && !STREET_LAMPS.some(t => Math.hypot(x - t.x, z - t.z) < .4);
}
export const angleDelta = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export function moveWithin(p: Point, dx: number, dz: number): Point {
  // Substeps also protect long/coalesced frames from tunnelling through a trunk or wall.
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .1));
  let { x, z } = p;
  for (let i = 0; i < steps; i++) {
    if (walkable(x + dx / steps, z)) x += dx / steps;
    if (walkable(x, z + dz / steps)) z += dz / steps;
  }
  return { x, z };
}

/** Consume the full movement budget, including when a frame crosses a route waypoint. */
export function followRoute(position: Point, path: Point[], metres: number): Point {
  while (path.length && metres > 0) {
    const next = path[0];
    const dx = next.x - position.x, dz = next.z - position.z;
    const distance = Math.hypot(dx, dz);
    const step = Math.min(distance, metres);
    if (distance) position = moveWithin(position, dx / distance * step, dz / distance * step);
    if (Math.hypot(next.x - position.x, next.z - position.z) >= .025) break;
    path.shift();
    metres -= step;
  }
  return position;
}
// The route grid covers every walkable region at 40 cm, with the plaza's points exactly where they were.
const STEP = .4, X0 = -90, Z0 = -40.4, NX = 259, NZ = 252, CELLS = NX * NZ;
const point = (id: number): Point => ({ x: +(X0 + (id % NX) * STEP).toFixed(2), z: +(Z0 + Math.floor(id / NX) * STEP).toFixed(2) });
let open: Uint8Array | null = null;
function walkableCells(): Uint8Array {
  if (!open) { open = new Uint8Array(CELLS); for (let id = 0; id < CELLS; id++) { const p = point(id); open[id] = walkable(p.x, p.z) ? 1 : 0; } }
  return open;
}
function nearest(p: Point): number {
  const cells = walkableCells();
  let best = -1, dist = Infinity;
  for (let id = 0; id < CELLS; id++) { if (!cells[id]) continue; const q = point(id), d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2; if (d < dist) { best = id; dist = d; } }
  return best;
}
/** whether a straight walk from a to b stays walkable all the way (checked every 10 cm) */
function clear(a: Point, b: Point): boolean {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / .1);
  for (let i = 1; i < n; i++) if (!walkable(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n)) return false;
  return true;
}
/** A grid route walks in 45° steps along the edges of a walk; this keeps only the corners it needs, so a long walk is
 *  a few straight lines */
function straighten(points: Point[]): Point[] {
  if (points.length < 3) return points;
  const out = [points[0]];
  for (let i = 0; i < points.length - 1;) {
    let j = i + 1;
    while (j + 1 < points.length && clear(points[i], points[j + 1])) j++;
    out.push(points[j]); i = j;
  }
  return out;
}
/** A bounded A* route over a binary heap. Diagonals cannot cut through an obstacle's corner. */
export function route(from: Point, to: Point): Point[] {
  if (![from.x, from.z, to.x, to.z].every(Number.isFinite)) return [];
  const cells = walkableCells(), first = nearest(from), goal = nearest(to); if (first < 0 || goal < 0) return [];
  const cost = new Float64Array(CELLS).fill(Infinity), came = new Int32Array(CELLS).fill(-1), done = new Uint8Array(CELLS);
  const gx = goal % NX, gz = Math.floor(goal / NX);
  const h = (id: number) => Math.hypot(id % NX - gx, Math.floor(id / NX) - gz);
  const heap: number[] = [], f = new Float64Array(CELLS);
  const push = (id: number) => { heap.push(id); let i = heap.length - 1; while (i > 0) { const up = (i - 1) >> 1; if (f[heap[up]] <= f[id]) break; heap[i] = heap[up]; i = up; } heap[i] = id; };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; const fm = () => f[m === i ? last : heap[m]];
    if (l < heap.length && f[heap[l]] < fm()) m = l; if (r < heap.length && f[heap[r]] < fm()) m = r; if (m === i) break; heap[i] = heap[m]; i = m; } heap[i] = last; } return top; };
  cost[first] = 0; f[first] = h(first); push(first);
  while (heap.length) {
    const current = pop();
    if (done[current]) continue;
    done[current] = 1;
    if (current === goal) { const ids = [current]; while (came[ids[ids.length - 1]] >= 0) ids.push(came[ids[ids.length - 1]]); return straighten(ids.reverse().map(point)); }
    const cx = current % NX, cz = Math.floor(current / NX);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const x = cx + dx, z = cz + dz;
      if (x < 0 || z < 0 || x >= NX || z >= NZ) continue;
      const next = z * NX + x;
      if (!cells[next] || done[next]) continue;
      if (dx && dz && (!cells[current + dx] || !cells[current + dz * NX])) continue;
      const n = cost[current] + Math.hypot(dx, dz);
      if (n < cost[next]) { cost[next] = n; came[next] = current; f[next] = n + h(next); push(next); }
    }
  }
  return [];
}
export function cleanPose(raw: unknown): WorldPose | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const q = raw as Record<string, unknown>;
  if (q.v !== 1 || typeof q.session !== 'string' || !/^[0-9a-f]{16}$/.test(q.session)
    || !Number.isSafeInteger(q.seq) || (q.seq as number) < 1 || !['idle', 'walk', 'sit', 'wave'].includes(q.mode as string)
    || ![q.x, q.z, q.yaw, q.t].every(n => typeof n === 'number' && Number.isFinite(n))) return null;
  const { x, z, yaw, t } = q as unknown as WorldPose;
  if (Math.abs(yaw) > Math.PI || t < 1 || t > 8.64e15) return null;
  if (q.mode === 'sit' ? !BENCH_SEATS.some(b => b.seats.some(p => Math.hypot(p.x - x, p.z - z) < .08)) : !walkable(x, z)) return null;
  const gesture = q.mode === 'wave' && GESTURES.find(value => value === q.gesture);
  const running = q.mode === 'walk' && q.pace === 'run';
  return { v: 1, session: q.session, seq: q.seq as number, t, x, z, yaw, mode: q.mode as PoseMode, ...(gesture ? { gesture } : {}), ...(running ? { pace: 'run' as const } : {}) };
}
export function cleanEnvelope(raw: unknown): WorldEnvelope | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const q = raw as Record<string, unknown>;
  return typeof q.u === 'number' && Number.isFinite(q.u) && q.u > 0 && typeof q.d === 'string'
    && q.d.length >= 40 && q.d.length <= 1024 && /^[A-Za-z0-9+/]+=*$/.test(q.d) ? { u: q.u, d: q.d } : null;
}
