/** The sky over Explore, following the phone's clock (daylight.ts, astronomy.ts): a gradient dome with the sun at
 *  its true size and a glow that fades smoothly, a warm band along the horizon at sunset, the real moon (its phase,
 *  place and size, lit by the sun) and the real bright stars at night, and clouds lit by the time of day. Its colours
 *  also become the city's reflections (an environment map made from the dome alone). All painted on the phone;
 *  nothing is downloaded. */
import * as T from 'three';
import { seededNoise } from './city-art';
import type { Daylight } from './daylight';
import { starAt, skyVector } from './astronomy';
import { STARS } from './stars';

/** The sun's and the moon's radius in the sky: about a quarter of a degree in the real one (they look the same size),
 *  drawn twice as big, since on a phone screen the real size looks much smaller than the eye sees it in the sky. */
const SCALE = 2, SUN_RADIUS = .00465 * SCALE, MOON_RADIUS = .00454 * SCALE;
const DOME_VERTEX = [
  'varying vec3 vDir;',
  'void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
].join('\n');
const DOME_FRAGMENT = [
  'uniform vec3 zenith; uniform vec3 middle; uniform vec3 horizon; uniform vec3 glow; uniform vec3 sunColor; uniform vec3 sunDir;',
  'uniform float glowStrength; uniform float band; uniform float sunUp; uniform float discLight; uniform float flatten;',
  'uniform vec3 moonDir; uniform vec3 moonGlow;',
  'varying vec3 vDir;',
  `const float SUN = ${SUN_RADIUS};`,
  'void main() {',
  '  vec3 d = normalize(vDir);',
  '  float h = d.y;',
  // three clean bands: the horizon, the middle (about 10 degrees up) and the zenith
  '  vec3 c = mix(mix(horizon, middle, smoothstep(0.0, 0.18, h)), zenith, smoothstep(0.1, 0.6, h));',
  '  c = mix(c, horizon * .45, smoothstep(0.0, -.2, h));',
  // the sun's glow: one smooth falloff (a wide brightening and a small aureole), no rings
  '  float s = max(dot(d, sunDir), 0.0);',
  '  c += glow * (pow(s, 8.0) * .18 + pow(s, 90.0) * .32 + pow(s, 1400.0) * .7) * glowStrength;',
  '  vec2 flatDir = normalize(d.xz + 1e-5), flatSun = normalize(sunDir.xz + 1e-5);',
  '  float toward = pow(max(dot(flatDir, flatSun), 0.0), 3.0);',
  '  c += glow * toward * exp(-abs(h - .01) * 14.0) * band;',
  // the moon's faint glow, as thin air scatters its light
  '  float m = max(dot(d, moonDir), 0.0);',
  '  c += moonGlow * (pow(m, 2500.0) * .16 + pow(m, 160.0) * .02);',
  // clear air: above .6 the sky's brightness is compressed smoothly towards .92 (its colour kept), so it never
  // reaches the bloom's threshold (no haze) and never flattens into a pale disc around the sun
  '  float lum = dot(c, vec3(.2126, .7152, .0722));',
  '  if (lum > .6) c *= (.6 + .32 * (1.0 - exp(-(lum - .6) / .32))) / lum;',
  // the sun's disc at its true size: darker towards its edge, a little flattened by the air near the horizon
  '  vec3 ref = abs(sunDir.y) > .98 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);',
  '  vec3 across = normalize(cross(sunDir, ref)), up = cross(across, sunDir);',
  '  float r = length(vec2(dot(d, across), dot(d, up) / flatten)) / SUN;',
  '  float disc = (1.0 - smoothstep(.8, 1.0, r)) * step(0.0, dot(d, sunDir)) * sunUp;',
  '  float limb = sqrt(max(0.0, 1.0 - min(r * r, 1.0)));',
  '  c = mix(c, sunColor * discLight * (.7 + .3 * limb), disc);',
  '  gl_FragColor = vec4(c, 1.0);',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');
// The moon: a disc that is drawn as a sphere, lit by the sun from where the sun really is, so its phase and the
// side it is lit from are right by construction. Its face is painted on the phone (moonFace).
const MOON_VERTEX = [
  'varying vec2 vUv;',
  'void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
].join('\n');
const MOON_FRAGMENT = [
  'uniform sampler2D face; uniform vec3 sunLocal; uniform vec3 tint; uniform float light; uniform vec3 earthshine;',
  'varying vec2 vUv;',
  'void main() {',
  '  vec2 p = vUv;',
  '  float r = length(p);',
  '  if (r > 1.0) discard;',
  '  vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r * r)));',
  // moon dust scatters light back the way it came (no darkening towards the edge, a bright crescent): Lommel-Seeliger
  '  float mu0 = max(dot(n, sunLocal), 0.0), mu = max(n.z, .02);',
  '  float lit = smoothstep(-.03, .05, dot(n, sunLocal)) * min(1.6, 2.0 * mu0 / (mu0 + mu));',
  '  vec3 albedo = texture2D(face, p * .5 + .5).rgb;',
  '  float edge = 1.0 - smoothstep(1.0 - 2.0 * fwidth(r), 1.0, r);',
  '  gl_FragColor = vec4(albedo * (tint * lit * light + earthshine) * edge, 1.0);',
  '}',
].join('\n');
const STAR_VERTEX = [
  'attribute float size; attribute vec3 tint; attribute float phase;',
  'uniform float time; uniform float pixelRatio; uniform float visible;',
  'varying vec3 vColor;',
  'void main() {',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  // stars twinkle low in the sky, where their light crosses more air
  '  float low = 1.0 - smoothstep(0.05, .45, normalize(position).y);',
  '  float twinkle = 1.0 - .4 * low * (.5 + .5 * sin(time * (2.0 + phase * 3.0) + phase * 40.0));',
  '  vColor = tint * twinkle * visible;',
  '  gl_PointSize = size * pixelRatio;',
  '}',
].join('\n');
const STAR_FRAGMENT = [
  'varying vec3 vColor;',
  'void main() {',
  '  vec2 p = gl_PointCoord * 2.0 - 1.0;',
  '  float r = dot(p, p);',
  '  if (r > 1.0) discard;',
  '  gl_FragColor = vec4(vColor * exp(-r * 3.2), 1.0);',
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

/** The moon's near side as we see it (north up, Mare Crisium to the right): bright highlands, the dark maria where
 *  they are on the real moon (projected from their lunar latitude and longitude), a few bright craters (Tycho with
 *  its rays, Copernicus, Kepler, Aristarchus) and a fine scatter of small ones. */
function paintMoonFace(c: CanvasRenderingContext2D) {
  const size = c.canvas.width, half = size / 2, R = half * .985, random = seededNoise(1969);
  const at = (lat: number, lon: number) => {
    const a = lat * Math.PI / 180, b = lon * Math.PI / 180;
    return { x: half + R * Math.cos(a) * Math.sin(b), y: half - R * Math.sin(a), foreshortening: Math.cos(a) * Math.cos(b) };
  };
  c.fillStyle = '#cdc8be';
  c.fillRect(0, 0, size, size);
  // patch: a soft-edged ellipse, foreshortened towards the edge of the disc
  const patch = (lat: number, lon: number, radius: number, colour: string, alpha: number) => {
    const { x, y, foreshortening } = at(lat, lon), r = R * Math.sin(radius * Math.PI / 180);
    const angle = Math.atan2(y - half, x - half), squash = Math.max(.15, foreshortening);
    c.save();
    c.translate(x, y); c.rotate(angle); c.scale(squash, 1);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, colour.replace('A', String(alpha))); g.addColorStop(.7, colour.replace('A', String(alpha * .85))); g.addColorStop(1, colour.replace('A', '0'));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
    c.restore();
  };
  const MARE = 'rgba(112,107,99,A)';
  const maria: [number, number, number, number][] = [
    [20, -57, 13, .75], [5, -50, 10, .7], [-5, -42, 8, .65], [36, -50, 9, .65], [12, -35, 8, .7], [28, -63, 7, .6], // Oceanus Procellarum
    [33, -16, 14, .85], [40, -5, 7, .8], [45, -32, 4, .75], // Imbrium, Sinus Iridum
    [28, 17.5, 9, .85], [8.5, 31, 9, .85], [2, 24, 6, .8], [17, 59, 6.5, .9], [-8, 51, 8, .75], [-15, 35, 5, .75], // Serenitatis, Tranquillitatis, Crisium, Fecunditatis, Nectaris
    [-21, -17, 9, .7], [-24, -39, 5.5, .75], [-10, -23, 5, .65], [7, -31, 7, .65], [13, 4, 4, .7], [2, 1, 3, .55], // Nubium, Humorum, Cognitum, Insularum, Vaporum, Sinus Medii
    [56, -30, 5, .6], [57, -5, 5, .6], [56, 20, 5, .6], // Frigoris
    [13, 86, 4, .6], [-1, 87, 4, .6], [-5, -69, 3, .8], // Marginis, Smythii, Grimaldi
  ];
  for (const [lat, lon, radius, alpha] of maria) patch(lat, lon, radius, MARE, alpha);
  // a fine scatter of small craters, mostly in the bright highlands
  for (let i = 0; i < 260; i++) {
    const lat = (random() - .5) * 170, lon = (random() - .5) * 170, { x, y, foreshortening } = at(lat, lon);
    if (foreshortening < .1) continue;
    const r = (.6 + random() * 2.2) * size / 256;
    c.fillStyle = `rgba(${random() < .5 ? '95,90,84' : '238,234,226'},${(.12 + random() * .2).toFixed(2)})`;
    c.beginPath(); c.ellipse(x, y, r, r * Math.max(.3, foreshortening), Math.atan2(y - half, x - half), 0, Math.PI * 2); c.fill();
  }
  // Tycho's rays, then the brightest young craters
  const tycho = at(-43.3, -11.4);
  c.strokeStyle = 'rgba(245,242,235,.16)';
  for (let i = 0; i < 14; i++) {
    const angle = random() * Math.PI * 2, length = (40 + random() * 70) * size / 256;
    c.lineWidth = (1 + random() * 1.5) * size / 256;
    c.beginPath(); c.moveTo(tycho.x, tycho.y); c.lineTo(tycho.x + Math.cos(angle) * length, tycho.y + Math.sin(angle) * length); c.stroke();
  }
  for (const [lat, lon, radius] of [[-43.3, -11.4, 1.6], [9.6, -20.1, 1.6], [8.1, -38, 1.1], [23.7, -47.4, 1.1]] as const) {
    patch(lat, lon, radius, 'rgba(250,248,242,A)', .95);
  }
  const image = c.getImageData(0, 0, size, size), data = image.data;
  for (let i = 0; i < data.length; i += 4) { const g = (random() - .5) * 10; data[i] += g; data[i + 1] += g; data[i + 2] += g; }
  c.putImageData(image, 0, 0);
}

export function buildSky(scene: T.Scene) {
  const disposables: { dispose(): void }[] = [];
  const keep = <D extends { dispose(): void }>(d: D) => { disposables.push(d); return d; };
  const sky = new T.Group();
  sky.name = 'sky';
  scene.add(sky);

  const uniforms = {
    zenith: { value: new T.Color() }, middle: { value: new T.Color() }, horizon: { value: new T.Color() }, glow: { value: new T.Color() }, sunColor: { value: new T.Color() },
    sunDir: { value: new T.Vector3(0, 1, 0) }, glowStrength: { value: 1 }, band: { value: 0 }, sunUp: { value: 1 }, discLight: { value: 7 }, flatten: { value: 1 },
    moonDir: { value: new T.Vector3(0, -1, 0) }, moonGlow: { value: new T.Color(0, 0, 0) },
  };
  const domeGeometry = keep(new T.SphereGeometry(130, 48, 24));
  const domeMaterial = keep(new T.ShaderMaterial({ uniforms, vertexShader: DOME_VERTEX, fragmentShader: DOME_FRAGMENT, side: T.BackSide, depthWrite: false, fog: false }));
  const dome = new T.Mesh(domeGeometry, domeMaterial);
  dome.renderOrder = -10;
  sky.add(dome);
  // the same dome on its own, for the reflections
  const reflectionScene = new T.Scene();
  reflectionScene.add(new T.Mesh(domeGeometry, domeMaterial));

  // The real bright stars (stars.ts), placed by the sidereal time. The sky is drawn before the city (not after it,
  // as transparent things are), so nothing in the sky can show in front of a far building.
  const starPositions = new Float32Array(STARS.length * 3), starTints = new Float32Array(STARS.length * 3);
  const starSizes = new Float32Array(STARS.length), starPhases = new Float32Array(STARS.length), starColours: [number, number, number][] = [];
  const COLOURS: [number, number, number][] = [[.78, .86, 1], [.93, .95, 1], [1, .98, .94], [1, .93, .8], [1, .8, .6], [1, .68, .48]];
  const phases = seededNoise(88);
  STARS.forEach(([, , magnitude, colour], i) => {
    starSizes[i] = 1.5 + 1.9 * Math.min(1, Math.max(0, (2.5 - magnitude) / 4));
    starPhases[i] = phases();
    const brightness = Math.min(2.2, Math.max(.14, Math.pow(10, -.4 * (magnitude - 1.5))));
    starColours.push(COLOURS[colour].map(v => v * brightness) as [number, number, number]);
  });
  const starGeometry = keep(new T.BufferGeometry());
  starGeometry.setAttribute('position', new T.BufferAttribute(starPositions, 3));
  starGeometry.setAttribute('tint', new T.BufferAttribute(starTints, 3));
  starGeometry.setAttribute('size', new T.BufferAttribute(starSizes, 1));
  starGeometry.setAttribute('phase', new T.BufferAttribute(starPhases, 1));
  const starUniforms = { time: { value: 0 }, pixelRatio: { value: 1 }, visible: { value: 0 } };
  const starMaterial = keep(new T.ShaderMaterial({ uniforms: starUniforms, vertexShader: STAR_VERTEX, fragmentShader: STAR_FRAGMENT, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  const stars = new T.Points(starGeometry, starMaterial);
  stars.frustumCulled = false;
  stars.renderOrder = -9.5;
  stars.onBeforeRender = renderer => { starUniforms.pixelRatio.value = renderer.getPixelRatio(); };
  sky.add(stars);

  // The moon: a disc facing you, at its true size, drawn before the city like the stars.
  const moonFace = keep(canvasTexture(256, 256, paintMoonFace));
  const moonUniforms = { face: { value: moonFace }, sunLocal: { value: new T.Vector3(0, 0, 1) }, tint: { value: new T.Color(1, 1, 1) }, light: { value: 0 }, earthshine: { value: new T.Color(0, 0, 0) } };
  const moonMaterial = keep(new T.ShaderMaterial({ uniforms: moonUniforms, vertexShader: MOON_VERTEX, fragmentShader: MOON_FRAGMENT, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  const moonGeometry = keep(new T.BufferGeometry());
  const MARGIN = 1.15, moonCorners = new Float32Array(12);
  moonGeometry.setAttribute('position', new T.BufferAttribute(moonCorners, 3));
  moonGeometry.setAttribute('uv', new T.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1].map(v => v * MARGIN)), 2));
  moonGeometry.setIndex([0, 1, 2, 0, 2, 3]);
  const moon = new T.Mesh(moonGeometry, moonMaterial);
  moon.frustumCulled = false;
  moon.renderOrder = -9;
  sky.add(moon);
  const moonDir = new T.Vector3(), pole = new T.Vector3(), moonUp = new T.Vector3(), moonRight = new T.Vector3(), corner = new T.Vector3();
  const moonTint = new T.Color(), warmMoon = new T.Color('#ffc38a'), paleMoon = new T.Color('#f3f1ea');
  const ease = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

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

  // A shooting star now and then on a clear night (not with Reduce Motion: drift() does not run then): a short bright
  // streak that crosses part of the sky in under a second, its tail fading.
  const streakGeometry = keep(new T.BufferGeometry());
  const streakPoints = new Float32Array(6), streakColours = new Float32Array([1.6, 1.6, 1.7, 0, 0, 0]);
  streakGeometry.setAttribute('position', new T.BufferAttribute(streakPoints, 3));
  streakGeometry.setAttribute('color', new T.BufferAttribute(streakColours, 3));
  const streakMaterial = keep(new T.LineBasicMaterial({ vertexColors: true, blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
  const streak = new T.Line(streakGeometry, streakMaterial);
  streak.frustumCulled = false; streak.renderOrder = -9.4; streak.visible = false;
  sky.add(streak);
  const meteorRandom = seededNoise(613), from = new T.Vector3(), along = new T.Vector3();
  let nightSky = 0, meteorIn = 6, meteorAge = -1;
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
      // white and blinding high up; low down a deep gold you could look at, squashed a little by the air
      uniforms.discLight.value = 5.5 + 2.5 * ease(0, 15, d.elevation);
      uniforms.flatten.value = .82 + .18 * ease(-.5, 4, d.elevation);

      // the moon: where it is, lit from where the sun is; pale by day, bright at night, warmer and dimmer near the horizon
      moonDir.set(d.moon.dir[0], d.moon.dir[1], d.moon.dir[2]);
      const lat = d.latitude * Math.PI / 180;
      pole.set(0, Math.sin(lat), -Math.cos(lat)); // the celestial pole: the moon's north points roughly towards it
      moonUp.copy(pole).addScaledVector(moonDir, -pole.dot(moonDir)).normalize();
      moonRight.crossVectors(moonDir, moonUp);
      const half = 110 * MOON_RADIUS * MARGIN;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], i) => {
        corner.copy(moonDir).multiplyScalar(110).addScaledVector(moonRight, x * half).addScaledVector(moonUp, y * half);
        moonCorners.set([corner.x, corner.y, corner.z], i * 3);
      });
      moonGeometry.attributes.position.needsUpdate = true;
      moonUniforms.sunLocal.value.set(sunDir.dot(moonRight), sunDir.dot(moonUp), -sunDir.dot(moonDir));
      const height = ease(-1, 14, d.moon.elevation), up = d.moon.elevation > -1.5 ? 1 : 0;
      moonTint.copy(warmMoon).lerp(paleMoon, height);
      moonUniforms.tint.value.copy(moonTint);
      // (a thin crescent reads brighter to the eye than its small lit area suggests)
      moonUniforms.light.value = up * (.3 + 1.05 * (1 - d.day)) * (.4 + .6 * height) * (1 + .5 * (1 - d.moon.illumination));
      moonUniforms.earthshine.value.setRGB(.55, .6, .7).multiplyScalar(up * .05 * (1 - d.day) * Math.pow(1 - d.moon.illumination, 2));
      uniforms.moonDir.value.copy(moonDir);
      uniforms.moonGlow.value.copy(moonTint).multiplyScalar(up * d.moon.illumination * (.15 + .85 * d.night) * .5);

      // the stars, turned to this moment; fewer low down and over the bright city to the east than over the lake
      starUniforms.visible.value = Math.pow(d.night, 1.5);
      nightSky = d.night;
      STARS.forEach(([ra, dec], i) => {
        const { elevation, azimuth } = starAt(ra, dec, d.sidereal, d.latitude), v = skyVector(elevation, azimuth);
        starPositions.set([v[0] * 120, v[1] * 120, v[2] * 120], i * 3);
        const seen = ease(-.5, 12, elevation) * (1 - .5 * ease(-.3, .5, v[0])), c = starColours[i];
        starTints.set([c[0] * seen, c[1] * seen, c[2] * seen], i * 3);
      });
      starGeometry.attributes.position.needsUpdate = true;
      starGeometry.attributes.tint.needsUpdate = true;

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
    drift(seconds: number) {
      clouds.rotation.y += seconds * .0025; starUniforms.time.value = (starUniforms.time.value + seconds) % 1000;
      if (nightSky < .8) { streak.visible = false; return; }
      if (meteorAge < 0 && (meteorIn -= seconds) <= 0) {
        // somewhere 25–60° up, crossing 12–20° of sky
        const a = meteorRandom() * Math.PI * 2, el = (25 + meteorRandom() * 35) * Math.PI / 180;
        from.set(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).multiplyScalar(118);
        along.set(-Math.sin(a), -.35 - meteorRandom() * .3, Math.cos(a)).normalize().multiplyScalar(26 + meteorRandom() * 16);
        meteorAge = 0; meteorIn = 7 + meteorRandom() * 14;
      }
      if (meteorAge >= 0) {
        meteorAge += seconds;
        const k = meteorAge / .8;
        if (k >= 1) { meteorAge = -1; streak.visible = false; return; }
        const head = from.clone().addScaledVector(along, k), tail = from.clone().addScaledVector(along, Math.max(0, k - .25));
        streakPoints.set([head.x, head.y, head.z, tail.x, tail.y, tail.z]);
        streakGeometry.attributes.position.needsUpdate = true;
        streakColours.set([1.6 * (1 - k * .6), 1.6 * (1 - k * .6), 1.7 * (1 - k * .6)], 0);
        streakGeometry.attributes.color.needsUpdate = true;
        streak.visible = true;
      }
    },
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
