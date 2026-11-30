/** Three real light cones follow the walker; decorative poles don't each add a GPU light. */
import * as T from 'three';
import { STREET_LAMPS, type Lamp } from './state';
export const LAMP_HEIGHT = 5.8;
const AIM: Record<Lamp['lean'], readonly [number, number]> = { 'x-': [-1, 0], 'x+': [1, 0], 'z-': [0, -1], 'z+': [0, 1], x: [-1, 0] };
export const LAMP_HEADS = STREET_LAMPS.map(p => { const [dx, dz] = AIM[p.lean]; return { x: p.x + dx * .8, y: LAMP_HEIGHT - .12, z: p.z + dz * .8, dx, dz }; });
export function nearestLamps(x: number, z: number): number[] {
  return LAMP_HEADS.map((p, i) => ({ i, d: (x - p.x) ** 2 + (z - p.z) ** 2 })).filter(p => p.d < 24 ** 2).sort((a, b) => a.d - b.d || a.i - b.i).slice(0, 3).map(p => p.i);
}
export function streetLighting(scene: T.Scene, hue: T.Color) {
  const lights = Array.from({ length: 3 }, () => {
    const light = new T.SpotLight(hue, 0, 23, .72, .7, 2); light.castShadow = false;
    scene.add(light, light.target); return light;
  });
  let night = 0, x0 = Infinity, z0 = Infinity;
  let selected: number[] = [];
  const power = () => lights.forEach((light, i) => { light.intensity = selected[i] === undefined ? 0 : 240 * night; });
  return {
    night(value: number) { night = Math.max(0, Math.min(1, value)); power(); },
    follow(x: number, z: number) {
      if (Math.hypot(x - x0, z - z0) < 1) return;
      x0 = x; z0 = z; selected = nearestLamps(x, z);
      selected.forEach((index, i) => { const p = LAMP_HEADS[index]; lights[i].position.set(p.x, p.y, p.z); lights[i].target.position.set(p.x + p.dx * 2.2, -.02, p.z + p.dz * 2.2); lights[i].target.updateMatrixWorld(); });
      power();
    },
    dispose() { lights.forEach(light => { light.removeFromParent(); light.target.removeFromParent(); light.dispose(); }); },
  };
}
