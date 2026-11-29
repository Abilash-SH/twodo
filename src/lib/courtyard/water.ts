/** The lake and the inlet, moving in their own ways (2026-11-29). Nothing is painted into a repeating tile: the
 *  surface's slope is worked out for each pixel from where it is in the world and the time, so there is no seam and no
 *  stripe however far it reaches.
 *  - The lake: a slow swell (four wave trains in different directions, each at the speed real waves of its length
 *    travel), wind ripples on top, and darker and brighter patches where the wind touches it.
 *  - Its shore: by the promenade's wall the swell comes back off the stone, so small waves run outwards and lap at
 *    the foot of the wall.
 *  - The inlet: a current running towards the lake, quicker in the middle than by the walls, churned where it comes
 *    out of the outfall.
 *  Ripples smaller than a pixel fade out instead of turning into stripes in the distance. With Reduce Motion the time
 *  never moves, so the water is still. */
import * as T from 'three';

export interface WaterShape {
  /** the line of the promenade's wall (the lake lies west of it) */
  edge: number;
  /** the inlet: its two walls and where it starts inland */
  inlet: { north: number; south: number; start: number };
}

const NOISE = /* glsl */ `
float wHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// value noise with its own slope (d/dx, d/dy), smooth (quintic) so the slope has no creases
vec3 wNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  float a = wHash(i), b = wHash(i + vec2(1.0, 0.0)), c = wHash(i + vec2(0.0, 1.0)), d = wHash(i + vec2(1.0, 1.0));
  float k1 = b - a, k2 = c - a, k4 = a - b - c + d;
  return vec3(a + k1 * u.x + k2 * u.y + k4 * u.x * u.y, du * vec2(k1 + k4 * u.y, k2 + k4 * u.x));
}
// how much of a wave of this many cycles a metre survives at this pixel's footprint (none once it is under 2 pixels)
float wKeep(float cyclesPerMetre, float footprint) { return 1.0 - smoothstep(0.25, 0.5, cyclesPerMetre * footprint); }
`;

const LAKE = /* glsl */ `
vec2 waterSlope(vec2 p, float footprint, out float foam) {
  vec2 s = vec2(0.0);
  // the swell: wavelength (m), direction, height (m); speed from deep-water waves, c = sqrt(g / k)
  vec4 W[5];
  W[0] = vec4(11.0, -0.94, 0.34, 0.03); W[1] = vec4(6.1, -0.5, -0.87, 0.02); W[2] = vec4(3.7, -0.99, -0.2, 0.011);
  W[3] = vec4(2.3, -0.3, 0.95, 0.0065); W[4] = vec4(1.4, -0.8, 0.6, 0.004);
  for (int i = 0; i < 5; i++) {
    float k = 6.2832 / W[i].x, w = sqrt(9.81 * k);
    vec2 dir = normalize(W[i].yz);
    float phase = k * dot(dir, p) - w * uWaterTime + float(i) * 1.7;
    // wave groups: each train swells and fades in its own patches, so the crests never line up across the lake
    float group = 0.3 + 0.7 * wNoise(p * (0.05 + 0.012 * float(i)) + vec2(float(i) * 13.1 + uWaterTime * 0.015, float(i) * 7.3)).x;
    s += W[i].w * k * cos(phase) * dir * wKeep(1.0 / W[i].x, footprint) * group;
  }
  // wind ripples, three sizes drifting different ways
  vec3 r0 = wNoise(p * 0.45 + vec2(uWaterTime * 0.12, -uWaterTime * 0.05));
  vec3 r1 = wNoise(p * 1.25 + vec2(uWaterTime * 0.32, uWaterTime * 0.11));
  vec3 r2 = wNoise(p * 3.1 - vec2(uWaterTime * 0.21, -uWaterTime * 0.37));
  s += r0.yz * 0.45 * 0.05 * wKeep(0.45, footprint) + r1.yz * 1.25 * 0.022 * wKeep(1.25, footprint) + r2.yz * 3.1 * 0.008 * wKeep(3.1, footprint);
  // by the wall: the swell comes back off the stone, small waves running outwards, lapping at its foot
  float d = uWaterEdge - p.x;
  float back = exp(-d / 1.6);
  float lap = 6.2832 / 1.1;
  s.x -= 0.03 * back * lap * cos(lap * d - 4.2 * uWaterTime) * (0.6 + 0.4 * sin(p.y * 0.35 + uWaterTime * 0.5)) * wKeep(1.0 / 1.1, footprint);
  foam = (1.0 - smoothstep(0.05, 0.4 + 0.15 * sin(uWaterTime * 1.3 + p.y * 0.9), d)) * 0.35;
  return s;
}
`;

const INLET = /* glsl */ `
// the current's pattern carried a distance downstream (it runs west, to the lake)
vec2 carried(vec2 p, float shift, float seed, float footprint) {
  vec2 q = vec2(p.x + shift, p.y) + seed;
  vec3 a = wNoise(q * vec2(0.7, 1.0));
  vec3 a2 = wNoise(q * vec2(1.6, 2.1) + 3.7);
  vec3 b = wNoise(q * vec2(3.2, 3.9) + 9.1);
  return a.yz * vec2(0.7, 1.0) * 0.06 * wKeep(1.0, footprint) + a2.yz * vec2(1.6, 2.1) * 0.03 * wKeep(2.1, footprint)
    + b.yz * vec2(3.2, 3.9) * 0.012 * wKeep(3.9, footprint);
}
vec2 waterSlope(vec2 p, float footprint, out float foam) {
  // across the channel: 0 at a wall, 1 in the middle, where the current is quickest
  float across = clamp(1.0 - abs((p.y - uInletMid) / uInletHalf), 0.0, 1.0);
  float speed = 0.35 + 0.75 * sqrt(across);
  // Faster in the middle than by the walls would shear the pattern into thin streaks as time goes on, so two copies
  // each travel for 3 s and start again, one half a cycle after the other, and they cross-fade.
  float t0 = fract(uWaterTime / 3.0), t1 = fract(uWaterTime / 3.0 + 0.5), w0 = 1.0 - abs(1.0 - 2.0 * t0);
  vec2 s = carried(p, speed * t0 * 3.0, 0.0, footprint) * w0 + carried(p, speed * t1 * 3.0, 17.3, footprint) * (1.0 - w0);
  s *= 1.25;
  // small boils that rise and fade where the water slows by the walls
  vec3 boil = wNoise(p * 2.6 + vec2(0.0, uWaterTime * 0.45));
  s += boil.yz * 2.6 * 0.012 * (1.0 - across) * wKeep(2.6, footprint);
  // churned by the outfall
  float churn = exp(-(uInletStart - p.x) / 2.2);
  vec3 c = wNoise(p * 3.4 + vec2(uWaterTime * 1.6, uWaterTime * 0.7));
  s += c.yz * 3.4 * 0.03 * churn * wKeep(3.4, footprint);
  foam = churn * (0.25 + 0.25 * c.x) + (1.0 - smoothstep(0.0, 0.08, across)) * 0.18;
  return s;
}
`;

/** Make `surface` (the lake's material) into moving water of this kind. All the waters share one clock (`time`). */
export function makeWater(surface: T.MeshStandardMaterial, kind: 'lake' | 'inlet', shape: WaterShape, time: { value: number }) {
  surface.normalMap = null;
  surface.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      uWaterTime: time,
      uWaterEdge: { value: shape.edge },
      uInletMid: { value: (shape.inlet.north + shape.inlet.south) / 2 },
      uInletHalf: { value: (shape.inlet.south - shape.inlet.north) / 2 },
      uInletStart: { value: shape.inlet.start },
    });
    shader.vertexShader = 'varying vec3 vWaterWorld;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n  vWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = `varying vec3 vWaterWorld;
uniform float uWaterTime, uWaterEdge, uInletMid, uInletHalf, uInletStart;
vec2 wSlope; float wFoam;
${NOISE}
${kind === 'lake' ? LAKE : INLET}
` + shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `
  normal = normalize((viewMatrix * vec4(-wSlope.x, 1.0, -wSlope.y, 0.0)).xyz);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  // where the wind touches the water it is rougher (a duller patch), elsewhere glassy`
        + (kind === 'lake' ? `
  roughnessFactor *= mix(0.7, 2.2, smoothstep(0.45, 0.8, wNoise(vWaterWorld.xz * 0.02 + vec2(uWaterTime * 0.006, 0.0)).x));` : `
  roughnessFactor *= 1.5;`))
      .replace('#include <color_fragment>', `#include <color_fragment>
  // the slope here (used for the normal below), from a pixel's footprint on the water in metres
  wFoam = 0.0;
  wSlope = waterSlope(vWaterWorld.xz, max(length(fwidth(vWaterWorld.xz)), 1e-4), wFoam);
  // a little white water at the foot of the wall and by the outfall
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.92), clamp(wFoam, 0.0, 0.6));`)
      // the low sun's glints are thousands of times brighter than the sky and would bloom into a white haze: each
      // keeps its colour but is no brighter than 3, so they stay sparkles
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
  float glint = max(max(gl_FragColor.r, gl_FragColor.g), gl_FragColor.b);
  if (glint > 3.0) gl_FragColor.rgb *= 3.0 / glint;`);
  };
  surface.customProgramCacheKey = () => 'twodo-water-' + kind;
  surface.needsUpdate = true;
  return surface;
}
