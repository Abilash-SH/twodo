/** A shared clock, not shared state: both phones show the same safe signal phase. */
export type Signal = 'red' | 'amber' | 'green';
const PHASES = [
  { ms: 18000, ew: 'green', ns: 'red' }, { ms: 3000, ew: 'amber', ns: 'red' },
  { ms: 2000, ew: 'red', ns: 'red' }, { ms: 18000, ew: 'red', ns: 'green' },
  { ms: 3000, ew: 'red', ns: 'amber' }, { ms: 2000, ew: 'red', ns: 'red' },
] as const;
export const SIGNAL_CYCLE_MS = PHASES.reduce((sum, p) => sum + p.ms, 0);
export function trafficAt(epoch: number): { ew: Signal; ns: Signal; crossing: 'walk' | 'wait'; next: number } {
  let at = ((epoch % SIGNAL_CYCLE_MS) + SIGNAL_CYCLE_MS) % SIGNAL_CYCLE_MS;
  for (const p of PHASES) {
    if (at < p.ms) return { ew: p.ew, ns: p.ns, crossing: p.ns === 'green' ? 'walk' : 'wait', next: p.ms - at };
    at -= p.ms;
  }
  return { ew: 'red', ns: 'red', crossing: 'wait', next: 1000 };
}

/** Poles stay outside the crossing itself. 0 = east/west traffic, 1 = north/south. */
export const SIGNAL_POSTS = [
  { x: -2.6, z: 3.8, axis: 0, facing: -Math.PI / 2 }, { x: 2.6, z: -3.8, axis: 0, facing: Math.PI / 2 },
  { x: -77.8, z: -4.1, axis: 1, facing: Math.PI }, { x: -69, z: 4.1, axis: 1, facing: 0 },
  { x: -76.9, z: 4.3, axis: 0, facing: -Math.PI / 2 }, { x: -70.1, z: -4.3, axis: 0, facing: Math.PI / 2 },
] as const;
