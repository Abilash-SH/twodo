/** Local geometry only. Incoming network poses remain authoritative and unchanged. */
import { moveWithin, walkable, type Point, type BlockedCircle } from './state';
const EPS = 1e-6;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
/** First intersection with the exclusion disc. Starting inside is handled by recovery. */
function entry(p: Point, dx: number, dz: number, b: BlockedCircle): number {
  const x = p.x - b.x, z = p.z - b.z, a = dx * dx + dz * dz;
  if (!a) return 1;
  const c = x * x + z * z - b.radius * b.radius, dot = x * dx + z * dz;
  if (c <= EPS) return dot < 0 ? 0 : 1;
  const discriminant = dot * dot - a * c;
  if (discriminant <= 0 || dot >= 0) return 1;
  const t = (-dot - Math.sqrt(discriminant)) / a;
  return t >= 0 && t < 1 ? t : 1;
}
/** Each static-wall axis is swept as well: rejecting one wall axis must not push
 * the other axis back inside the partner. Up to three tangent projections per step. */
function slide(p: Point, dx: number, dz: number, b: BlockedCircle): Point {
  let at = p;
  for (let i = 0; i < 3 && Math.hypot(dx, dz) > EPS; i++) {
    const t = entry(at, dx, dz, b);
    const touch = { x: at.x + dx * Math.max(0, t - EPS), z: at.z + dz * Math.max(0, t - EPS) };
    const ground = moveWithin(at, touch.x - at.x, touch.z - at.z);
    // moveWithin resolves axes in order. Validate both resulting segments separately.
    let next = at;
    for (const axis of ['x', 'z'] as const) {
      const q = axis === 'x' ? { x: ground.x, z: next.z } : { x: next.x, z: ground.z };
      const k = entry(next, q.x - next.x, q.z - next.z, b);
      next = { x: next.x + (q.x - next.x) * Math.max(0, k - EPS), z: next.z + (q.z - next.z) * Math.max(0, k - EPS) };
    }
    at = next;
    if (t >= 1) break;
    const length = distance(at, b) || 1, nx = (at.x - b.x) / length, nz = (at.z - b.z) / length;
    dx *= 1 - t; dz *= 1 - t;
    const inward = Math.min(0, dx * nx + dz * nz);
    dx -= inward * nx; dz -= inward * nz;
  }
  return at;
}
export function moveWithPartner(p: Point, dx: number, dz: number, b: BlockedCircle): Point {
  if (![p.x, p.z, dx, dz, b.x, b.z, b.radius].every(Number.isFinite) || b.radius <= 0) return p;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .1));
  let at = p;
  for (let i = 0; i < steps; i++) {
    const next = slide(at, dx / steps, dz / steps, b);
    if (distance(next, b) + EPS >= Math.min(b.radius, distance(at, b))) at = next;
  }
  return at;
}
/** Bounded, monotonic escape after a valid peer update lands on top of us. */
export function recoverOverlap(p: Point, b: BlockedCircle, budget: number, side: number): Point {
  const d = distance(p, b), step = Math.min(.1, Math.max(0, budget), b.radius - d + EPS);
  if (step <= EPS) return p;
  const bearing = d > EPS ? Math.atan2(p.z - b.z, p.x - b.x) : side === 0 ? Math.PI : 0;
  let best = p, score = d;
  for (let i = 0; i < 24; i++) {
    const angle = bearing + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12;
    const q = moveWithin(p, Math.cos(angle) * step, Math.sin(angle) * step), gain = distance(q, b);
    if (gain > score + EPS) { best = q; score = gain; }
  }
  return best;
}
export function standOffs(p: Point, b: BlockedCircle): Point[] {
  const bearing = Math.atan2(p.z - b.z, p.x - b.x), candidates: Point[] = [];
  for (const extra of [.12, .4]) for (let i = 0; i < 24; i++) {
    const a = bearing + i * Math.PI / 12, q = { x: b.x + Math.cos(a) * (b.radius + extra), z: b.z + Math.sin(a) * (b.radius + extra) };
    if (walkable(q.x, q.z)) candidates.push(q);
  }
  return candidates.sort((a, c) => Math.round(distance(a, b) * 100) - Math.round(distance(c, b) * 100) || distance(a, p) - distance(c, p));
}
/** Protect the drawn holder, separately from the untouched presence target.
 * If no ground exists nearby, hide only the peer until a safe draw position exists. */
export function renderedPeer(preferred: Point, self: Point, radius: number, previous: Point): Point | null {
  const safe = (q: Point) => walkable(q.x, q.z) && distance(q, self) >= radius - EPS;
  if (safe(preferred)) return preferred;
  const candidates = standOffs(preferred, { ...self, radius: radius - .12 });
  for (const q of candidates) {
    const ground = moveWithin(preferred, q.x - preferred.x, q.z - preferred.z);
    if (safe(q) && distance(ground, q) < .001) return q;
  }
  return safe(previous) ? previous : null;
}
