import * as T from 'three';
import { seededNoise } from './city-art';
import type { Daylight } from './daylight';

const SIZE = 256;

/** A periodic density field, baked once so the cloud shader only needs three texture reads. */
function densityMap() {
  const random = seededNoise(920);
  const density = new Float32Array(SIZE * SIZE);
  for (const [cells, weight] of [[4, .47], [8, .26], [16, .14], [32, .08], [64, .05]]) {
    const grid = Float32Array.from({ length: cells * cells }, random);
    for (let y = 0; y < SIZE; y++) {
      const gy = y * cells / SIZE, iy = Math.floor(gy), fy = gy - iy;
      const v = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < SIZE; x++) {
        const gx = x * cells / SIZE, ix = Math.floor(gx), fx = gx - ix;
        const u = fx * fx * (3 - 2 * fx);
        const right = (ix + 1) % cells, below = (iy + 1) % cells;
        const top = T.MathUtils.lerp(grid[iy * cells + ix], grid[iy * cells + right], u);
        const bottom = T.MathUtils.lerp(grid[below * cells + ix], grid[below * cells + right], u);
        density[y * SIZE + x] += T.MathUtils.lerp(top, bottom, v) * weight;
      }
    }
  }
  const map = new T.DataTexture(Uint8Array.from(density, n => n * 255), SIZE, SIZE, T.RedFormat);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

const FRAGMENT = `
uniform sampler2D density;
uniform vec3 sun, upper, underside, distant;
uniform float daylight, time;
varying vec3 vRay;
void main() {
  vec3 ray = normalize(vRay);
  // Project the view ray onto two horizontal cloud layers. The lower bank is
  // thicker, with a brighter edge on the sunward side of each density slope.
  float horizon = smoothstep(.045, .19, ray.y);
  if (horizon < .001) discard;
  vec2 plane = ray.xz / max(.045, ray.y);
  vec2 lowUV = plane * vec2(.23, .29) + vec2(.26, .70) - time * vec2(.0012, .0004);
  vec2 highUV = vec2(plane.x + .27 * plane.y, plane.y) * vec2(.29, .75)
    + vec2(.52, .18) - time * vec2(.00065, .0002);
  float low = texture2D(density, lowUV).r;
  float high = texture2D(density, highUV).r;
  float sunward = texture2D(density, lowUV + sun.xz * .045).r;
  float edgeLight = smoothstep(-.105, .12, low - sunward);
  float lowOpacity = smoothstep(.49, .68, low) * horizon * .95;
  float highOpacity = smoothstep(.43, .66, high) * horizon * .45;
  vec3 cloud = mix(underside, upper, edgeLight);
  float alpha = lowOpacity + highOpacity * (1.0 - lowOpacity);
  vec3 colour = mix(distant, cloud, lowOpacity / max(alpha, .001));
  gl_FragColor = vec4(colour, alpha * daylight);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function buildClouds(sky: T.Group, dome: T.BufferGeometry) {
  const density = densityMap();
  const uniforms = {
    density: { value: density }, sun: { value: new T.Vector3() }, time: { value: 0 },
    upper: { value: new T.Color() }, underside: { value: new T.Color() },
    distant: { value: new T.Color() }, daylight: { value: 1 },
  };
  const material = new T.ShaderMaterial({
    uniforms, fragmentShader: FRAGMENT, side: T.BackSide, depthWrite: false, transparent: true,
    vertexShader: `
      varying vec3 vRay;
      void main() {
        vRay = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w;
      }
    `,
  });
  const mesh = new T.Mesh(dome, material);
  mesh.renderOrder = -7;
  sky.add(mesh);
  const white = new T.Color('#fff9f0');
  const shade = new T.Color('#95a4bb');
  const twilight = new T.Color();
  return {
    update(d: Daylight) {
      uniforms.sun.value.fromArray(d.sun);
      twilight.set(d.glow).lerp(white, .32);
      uniforms.upper.value.copy(white).lerp(twilight, d.golden);
      uniforms.underside.value.copy(shade).lerp(twilight.set(d.middle), .65 * d.golden);
      uniforms.distant.value.set(d.horizon).lerp(uniforms.upper.value, .58);
      uniforms.daylight.value = (1 - d.night) * (.52 + .48 * Math.max(d.day, d.golden));
      mesh.visible = uniforms.daylight.value > .005;
    },
    drift(seconds: number) { if (mesh.visible) uniforms.time.value += seconds; },
    dispose() { density.dispose(); material.dispose(); },
  };
}
