/** The sky over Explore, following the phone's clock (daylight.ts): a gradient dome with the sun and its glow, a
 *  warm band along the horizon at sunset, stars and the moon at night, and clouds lit by the time of day. Its
 *  colours also become the city's reflections (an environment map made from the dome alone). All painted on the
 *  phone; nothing is downloaded. */
import * as T from 'three';
import { seededNoise } from './city-art';
import type { Daylight } from './daylight';

const DOME_VERTEX = [
  'varying vec3 vDir;',
  'void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
].join('\n');
const DOME_FRAGMENT = [
  'uniform vec3 zenith; uniform vec3 middle; uniform vec3 horizon; uniform vec3 glow; uniform vec3 sunColor; uniform vec3 sunDir;',
  'uniform float glowStrength; uniform float band; uniform float sunUp;',
  'varying vec3 vDir;',
  'void main() {',
  '  vec3 d = normalize(vDir);',
  '  float h = d.y;',
  // three clean bands: the horizon, the middle (about 10 degrees up) and the zenith
  '  vec3 c = mix(mix(horizon, middle, smoothstep(0.0, 0.18, h)), zenith, smoothstep(0.1, 0.6, h));',
  '  c = mix(c, horizon * .45, smoothstep(0.0, -.2, h));',
  '  float s = max(dot(d, sunDir), 0.0);',
  '  c += glow * (pow(s, 6.0) * .2 + pow(s, 60.0) * .4 + pow(s, 900.0) * 1.2) * glowStrength;',
  '  vec2 flatDir = normalize(d.xz + 1e-5), flatSun = normalize(sunDir.xz + 1e-5);',
  '  float toward = pow(max(dot(flatDir, flatSun), 0.0), 3.0);',
  '  c += glow * toward * exp(-abs(h - .01) * 14.0) * band;',
  // clear air: the sky itself stays under the bloom's threshold (its brightness capped, its colour kept), so only
  // the sun's disc blooms, into a small soft halo, instead of a haze over the whole view
  '  c *= min(1.0, .9 / max(dot(c, vec3(.2126, .7152, .0722)), 1e-4));',
  // the sun: a small, crisp, bright disc (the bloom gives it a soft halo)
  '  float disc = smoothstep(.99993, .999945, dot(d, sunDir));',
  '  c = mix(c, sunColor * 7.0, disc * sunUp);',
  '  gl_FragColor = vec4(c, 1.0);',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

function canvasTexture(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Sky textures are unavailable');
  paint(context);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

/** where the moon hangs: low over the lake to the west (18° up), so you see it from the promenade */
export const MOON = new T.Vector3(-.947, .309, .083).normalize();

export function buildSky(scene: T.Scene) {
  const disposables: { dispose(): void }[] = [];
  const keep = <D extends { dispose(): void }>(d: D) => { disposables.push(d); return d; };
  const sky = new T.Group();
  sky.name = 'sky';
  scene.add(sky);

  const uniforms = {
    zenith: { value: new T.Color() }, middle: { value: new T.Color() }, horizon: { value: new T.Color() }, glow: { value: new T.Color() }, sunColor: { value: new T.Color() },
    sunDir: { value: new T.Vector3(0, 1, 0) }, glowStrength: { value: 1 }, band: { value: 0 }, sunUp: { value: 1 },
  };
  const domeGeometry = keep(new T.SphereGeometry(130, 48, 24));
  const domeMaterial = keep(new T.ShaderMaterial({ uniforms, vertexShader: DOME_VERTEX, fragmentShader: DOME_FRAGMENT, side: T.BackSide, depthWrite: false, fog: false }));
  const dome = new T.Mesh(domeGeometry, domeMaterial);
  dome.renderOrder = -10;
  sky.add(dome);
  // the same dome on its own, for the reflections
  const reflectionScene = new T.Scene();
  reflectionScene.add(new T.Mesh(domeGeometry, domeMaterial));

  const random = seededNoise(4242), points: number[] = [];
  for (let i = 0; i < 900; i++) {
    const y = .05 + Math.pow(random(), .7) * .95, a = random() * Math.PI * 2, r = Math.sqrt(1 - y * y);
    points.push(Math.cos(a) * r * 120, y * 120, Math.sin(a) * r * 120);
  }
  const starGeometry = keep(new T.BufferGeometry());
  starGeometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  const starMaterial = keep(new T.PointsMaterial({ color: new T.Color(1.4, 1.4, 1.5), size: 1.6, sizeAttenuation: false, fog: false, depthWrite: false, transparent: true, opacity: 0 }));
  const stars = new T.Points(starGeometry, starMaterial);
  stars.renderOrder = -9;
  sky.add(stars);

  const moonMap = keep(canvasTexture(128, 128, c => {
    const g = c.createRadialGradient(64, 64, 20, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,250,235,.35)'); g.addColorStop(1, 'rgba(255,250,235,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    c.beginPath(); c.arc(64, 64, 22, 0, Math.PI * 2); c.fillStyle = '#f4efe2'; c.fill();
    for (const [x, y, r] of [[58, 58, 5], [71, 66, 4], [62, 74, 3], [70, 54, 2.5]]) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = 'rgba(170,165,150,.45)'; c.fill(); }
  }));
  const moonMaterial = keep(new T.SpriteMaterial({ map: moonMap, color: new T.Color(1.6, 1.6, 1.55), fog: false, depthWrite: false, transparent: true, opacity: 0 }));
  const moon = new T.Sprite(moonMaterial);
  moon.position.copy(MOON).multiplyScalar(118);
  moon.scale.setScalar(13);
  moon.renderOrder = -8;
  sky.add(moon);

  // Soft clouds, painted once. Each cloud is two sprites: lit from above by day, and from below at sunset (gold
  // towards the sun, pink away from it), crossfaded by the hour.
  function cloudPicture(fromBelow: boolean) {
    return keep(canvasTexture(512, 256, c => {
      const r = seededNoise(77), puffs: [number, number, number][] = [];
      for (let i = 0; i < 34; i++) {
        const x = 70 + r() * 372, s = 22 + r() * 40, rise = Math.max(0, 1 - Math.abs(x - 256) / 190) * 34 * r();
        puffs.push([x, 156 - s * (.3 + r() * .5) - rise, s]);
      }
      // the body: round puffs with soft but definite edges, heaped higher in the middle
      for (const [x, y, s] of puffs) {
        const g = c.createRadialGradient(x, y, 0, x, y, s);
        g.addColorStop(0, 'rgba(255,255,255,.8)'); g.addColorStop(.7, 'rgba(255,255,255,.72)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.beginPath(); c.arc(x, y, s, 0, Math.PI * 2); c.fill();
      }
      // a flatter base, as low clouds have
      c.globalCompositeOperation = 'destination-out';
      const base = c.createLinearGradient(0, 150, 0, 182);
      base.addColorStop(0, 'rgba(0,0,0,0)'); base.addColorStop(1, 'rgba(0,0,0,1)');
      c.fillStyle = base; c.fillRect(0, 150, 512, 106);
      // shade the puffs top to bottom: source-atop keeps the alpha, so only the light changes
      c.globalCompositeOperation = 'source-atop';
      const shade = c.createLinearGradient(0, 40, 0, 176);
      if (fromBelow) { shade.addColorStop(0, 'rgba(70,60,90,.7)'); shade.addColorStop(.55, 'rgba(255,255,255,0)'); shade.addColorStop(1, 'rgba(255,255,255,.35)'); }
      else { shade.addColorStop(0, 'rgba(255,255,255,.25)'); shade.addColorStop(1, 'rgba(120,130,150,.35)'); }
      c.fillStyle = shade; c.fillRect(0, 0, 512, 256);
      // each puff catches the light on one side: underneath at sunset, on top by day
      for (const [x, y, s] of puffs) {
        const ly = y + (fromBelow ? s * .45 : -s * .45), g = c.createRadialGradient(x, ly, 0, x, ly, s * .8);
        g.addColorStop(0, 'rgba(255,255,255,.32)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.fillRect(x - s, ly - s, s * 2, s * 2);
      }
    }));
  }
  const dayMap = cloudPicture(false), duskMap = cloudPicture(true);
  const clouds = new T.Group();
  sky.add(clouds);
  const cloudParts: { day: T.SpriteMaterial; dusk: T.SpriteMaterial; sprite: T.Sprite }[] = [];
  const cr = seededNoise(31);
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * Math.PI * 2 + cr() * .4, dist = 95 + cr() * 22, y = 34 + cr() * 30;
    const sx = 34 + cr() * 30, sy = 13 + cr() * 9;
    const pair = [dayMap, duskMap].map((map, k) => {
      const material = keep(new T.SpriteMaterial({ map, fog: false, depthWrite: false, transparent: true, opacity: 0 }));
      const sprite = new T.Sprite(material);
      sprite.position.set(Math.cos(a) * dist, y, Math.sin(a) * dist);
      sprite.scale.set(sx, sy, 1);
      sprite.renderOrder = -7 + k * .1;
      clouds.add(sprite);
      return { material, sprite };
    });
    cloudParts.push({ day: pair[0].material, dusk: pair[1].material, sprite: pair[0].sprite });
  }

  const sunDir = new T.Vector3(), at = new T.Vector3(), white = new T.Color(1, 1, 1), shade = new T.Color(), warm = new T.Color(), pink = new T.Color(), lit = new T.Color();
  return {
    reflectionScene,
    /** colour the sky for this moment */
    update(d: Daylight) {
      sunDir.set(d.sun[0], d.sun[1], d.sun[2]);
      uniforms.sunDir.value.copy(sunDir);
      uniforms.zenith.value.set(d.zenith); uniforms.middle.value.set(d.middle); uniforms.horizon.value.set(d.horizon);
      uniforms.glow.value.set(d.glow); uniforms.sunColor.value.set(d.sunColor);
      uniforms.glowStrength.value = .35 + d.day * .65;
      uniforms.band.value = d.golden * .45;
      uniforms.sunUp.value = d.elevation > -1.2 ? 1 : 0;
      starMaterial.opacity = d.night * .9;
      moonMaterial.opacity = d.night;
      shade.set(d.zenith).lerp(lit.set(d.middle), .35).multiplyScalar(1.25);
      warm.set(d.glow); pink.set(d.middle);
      // the clock's rotation of the cloud ring changes which clouds face the sun: measure in world space
      clouds.updateMatrixWorld();
      const evening = Math.min(1, d.golden * 1.4) * (1 - d.night);
      for (const part of cloudParts) {
        const dir = part.sprite.getWorldPosition(at).normalize();
        const near = Math.pow(Math.max(0, dir.dot(sunDir)), 2);
        const base = .55 + d.day * .3 - d.night * .2;
        part.day.color.copy(shade).lerp(white, d.day);
        part.day.opacity = base * (1 - .75 * evening);
        part.dusk.color.copy(pink).lerp(warm, Math.min(1, .35 + near * 1.3)).multiplyScalar(1.05 + near * .25);
        part.dusk.opacity = .95 * evening;
      }
    },
    /** the sky is far away: it stays centred on the camera, so the sun is seen where its light comes from */
    centre(eye: T.Vector3) { sky.position.copy(eye); },
    /** clouds drift slowly while the city is awake */
    drift(seconds: number) { clouds.rotation.y += seconds * .0025; },
    dispose() { disposables.forEach(item => item.dispose()); sky.removeFromParent(); },
  };
}

/** The dome alone, blurred into an environment map: glass and water reflect this hour's sky. */
export function skyReflections(renderer: T.WebGLRenderer, reflectionScene: T.Scene): T.WebGLRenderTarget | null {
  let pmrem: T.PMREMGenerator | null = null;
  try {
    pmrem = new T.PMREMGenerator(renderer);
    return pmrem.fromScene(reflectionScene, .02, .1, 300);
  } catch { return null; }
  finally { pmrem?.dispose(); }
}
