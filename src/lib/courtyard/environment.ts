/** City ground, furniture, railway and sky. Building exteriors come exclusively from the supplied local GLBs.
 * Walk regions and obstacles come from state.ts; building plots come from building-plan.ts. */
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { buildBirds } from './birds';
import { cityArt, paintBoardwalk, paintPavers } from './city-art';
import { loadBuildings } from './buildings';
import { LAMP_HEIGHT, LAMP_HEADS, streetLighting } from './street-lights';
import { trafficAt, SIGNAL_POSTS, type Signal } from './traffic';
import { mixHex, type Daylight } from './daylight';
import { buildSky, skyReflections } from './sky';
import { makeWater } from './water';
import { EAST_KERB, LAKE_BENCHES, LAKE_EDGE, RAIL_PIERS, SOUTH_KERB, STREET_LAMPS, WATERFRONT } from './state';

/** What the rest of the frame needs from the hour: exposure, how much glow blooms, and the sky at the top of the
 *  screen (a linear colour; scene.ts turns it into the status bar's colour). */
export interface Look { exposure: number; bloom: number; sky: T.Color; phase: Phase; /** a soft light near the camera, so you can see each other after dark */ fill: number }
export type Phase = 'Morning' | 'Afternoon' | 'Evening' | 'Sunrise' | 'Sunset' | 'Dusk' | 'Night';

/** 0 below a, 1 above b, smooth between (never NaN, even when a and b meet: a NaN would spread through the bloom) */
const ease = (a: number, b: number, x: number) => { if (!(b > a)) return x >= b ? 1 : 0; const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function buildEnvironment(scene: T.Scene, tokens: CSSStyleDeclaration, renderer?: T.WebGLRenderer) {
  const anisotropy = Math.min(8, renderer?.capabilities.getMaxAnisotropy() || 1);
  const art = cityArt(scene, tokens, anisotropy);
  const { box, mesh, material, texture, color, shape } = art;
  const solid = (role: string, options: T.MeshStandardMaterialParameters = {}) =>
    material(new T.MeshStandardMaterial({ color: color(role), roughness: .7, ...options }));

  // Lights that follow the hour: [material, its colour at level 1, level by day, level at night]
  const glows: [T.MeshBasicMaterial, T.Color, number, number][] = [];
  const glow = (role: string, day: number, night: number, tint = color(role)) => {
    const surface = material(new T.MeshBasicMaterial({ color: tint, toneMapped: false }));
    glows.push([surface, tint.clone(), day, night]);
    return surface;
  };
  const lamp = glow('lamp', .3, 1.4), neonCyan = glow('cyan', .2, 1);
  const beacon = glow('beacon', .35, 2), screen = glow('white', .75, 1.05);

  const frame = solid('frame', { roughness: .5, metalness: .4 }), steel = solid('steel', { metalness: .8, roughness: .32 });
  const concrete = solid('concrete', { roughness: .9 }), podium = solid('podium', { roughness: .62, metalness: .15 });
  const wood = solid('wood', { roughness: .75 }), paint = solid('paint', { roughness: .8 });
  // Train windows: dark glass by day, warm after sunset
  const shopfront = solid('glass', { roughness: .12, metalness: .5, emissive: color('shop'), emissiveIntensity: 0 });
  const railGlass = material(new T.MeshStandardMaterial({ color: color('glass'), roughness: .05, metalness: .3, transparent: true, opacity: .25, depthWrite: false }));
  // the lake and the inlet move in their own ways (water.ts), on one clock that stops with Reduce Motion
  const waterTime = { value: 0 }, waterShape = { edge: LAKE_EDGE, inlet: WATERFRONT.inlet };
  const water = makeWater(solid('water', { roughness: .055, metalness: .85 }), 'lake', waterShape, waterTime);
  const runningWater = makeWater(solid('water', { roughness: .07, metalness: .15, color: color('water').lerp(new T.Color('#3f6a62'), .45) }), 'inlet', waterShape, waterTime);
  const asphalt = solid('asphalt', { roughness: .85 }), sidewalk = solid('sidewalk', { roughness: .85 }), shore = solid('shore', { roughness: .95 });
  const floorMap = texture(256, 256, paintPavers);
  floorMap.wrapS = floorMap.wrapT = T.RepeatWrapping;
  floorMap.repeat.set(7, 6);
  const pavement = solid('white', { map: floorMap, roughness: .72 });
  const deckMap = texture(256, 256, paintBoardwalk);
  deckMap.wrapS = deckMap.wrapT = T.RepeatWrapping;
  deckMap.repeat.set(3, 8);
  const boardwalk = solid('white', { map: deckMap, roughness: .8 });

  const sky = buildSky(scene), birds = buildBirds(scene);
  const hemisphere = new T.HemisphereLight(0xffffff, 0x444444, 1);
  scene.add(hemisphere);
  // one light casts the shadows: the sun by day, the moon at night
  const key = new T.DirectionalLight(0xffffff, 2);
  key.target.position.set(-3, 0, 2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -27, right: 27, top: 27, bottom: -27, near: 1, far: 140 });
  key.shadow.normalBias = .05;
  key.shadow.bias = -.0006;
  scene.add(key, key.target);
  const lighting = streetLighting(scene, color('lamp'));
  scene.fog = new T.Fog(0xffffff, 60, 420);

  function rect(w: number, h: number, x: number, y: number, z: number, surface: T.Material, parent?: T.Object3D) {
    return mesh(new T.PlaneGeometry(w, h), surface, x, y, z, parent);
  }
  function ground(w: number, d: number, x: number, y: number, z: number, surface: T.Material) {
    rect(w, d, x, y, z, surface).rotation.x = -Math.PI / 2;
  }
  // the streets' asphalt everywhere on land, open where the inlet runs
  const { inlet } = WATERFRONT;
  const landW = 140 - LAKE_EDGE;
  ground(landW, 210 + inlet.north, LAKE_EDGE + landW / 2, -.08, (inlet.north - 210) / 2, asphalt);
  ground(landW, 210 - inlet.south, LAKE_EDGE + landW / 2, -.08, (inlet.south + 210) / 2, asphalt);
  ground(140 - inlet.start, inlet.south - inlet.north, (140 + inlet.start) / 2, -.08, (inlet.north + inlet.south) / 2, asphalt);
  ground(240, 1400, LAKE_EDGE - 120.2, -.55, 0, water);
  ground(860, 1400, -760, -.3, 0, shore); // the far shore, from 330 m out, under the skyline across the water
  box(LAKE_EDGE - .1, -.32, (inlet.north - 200) / 2, .3, .52, 200 + inlet.north, concrete);
  box(LAKE_EDGE - .1, -.32, (inlet.south + 200) / 2, .3, .52, 200 - inlet.south, concrete);
  ground(19.1, 17.1, 0, -.02, -.16, pavement);
  ground(EAST_KERB + 9.45, SOUTH_KERB - 8.39, (EAST_KERB - 9.45) / 2, -.028, (SOUTH_KERB + 8.39) / 2, sidewalk);
  ground(EAST_KERB - 9.45, 17, (EAST_KERB + 9.45) / 2, -.028, -.1, sidewalk);
  box((WATERFRONT.railway[2] + EAST_KERB) / 2 + .2, .02, SOUTH_KERB + .12, EAST_KERB - WATERFRONT.railway[2] + .5, .16, .26, concrete);
  box(EAST_KERB + .12, .02, 2.6, .26, .16, 22.6, concrete);
  // the far pavements, across each street
  ground(54.5, 1.6, 15.75, -.03, 18.6, sidewalk);
  box(15.75, .02, 17.75, 54.5, .16, .2, concrete);
  ground(1.2, 46, 16.1, -.03, -4, sidewalk);
  box(15.45, .02, -4, .2, .16, 46, concrete);
  for (const x of [-9.45, 9.45]) for (const z of [-5.8, 5.8]) box(x, .005, z, .24, .05, 5.2, concrete);
  for (const x of [-7, 7]) box(x, .16, -8.35, 4.4, .36, .32, concrete);
  // road markings: dashed centre lines, and a zebra crossing on each street
  for (let z = -24; z < 13; z += 3) if (Math.abs(z + 2) > 2.4) box(14.6 - .05, -.07, z, .14, .01, 1.6, paint);
  for (let x = -9; x < 12.5; x += 3) if (Math.abs(x) > 2.4) box(x, -.07, 15.7, 1.6, .01, .14, paint);
  for (let z = 14.1; z < 17.5; z += .55) box(0, -.069, z, 2.6, .012, .28, paint);
  for (let x = 12.9; x < 15.3; x += .55) box(x, -.069, -2, .28, .012, 2.6, paint);

  // Two opposing lanes, continuous with the west street. Crossings remain freely walkable.
  ground(EAST_KERB + 9.5, 6, (EAST_KERB - 9.5) / 2, -.012, 0, asphalt);
  for (let x = -9; x < EAST_KERB; x += 3) if (Math.abs(x) > 2.5) box(x, -.003, 0, 1.4, .014, .12, paint);
  for (let z = -2.8; z < 3; z += .55) box(0, .001, z, 2.5, .012, .28, paint);
  box(-2, .001, -1.5, .16, .014, 2.7, paint); box(2, .001, 1.5, .16, .014, 2.7, paint);

  // Building exteriors, including the distant skyline, are supplied meshes (buildings.ts).

  // ---------- the elevated railway: one viaduct north to south over the street beside the plaza ----------
  // 6.2 m clear under its beams; a pier every 18 m in the middle of the street, and a pair at the edges of each
  // street that passes under it. It runs on out of sight both ways (1.6 km, beyond the haze even at sunset), so the
  // train always has somewhere to come from and go to.
  const railX = WATERFRONT.rail, deckY = 6.2, railLength = 1600, deckTop = deckY + .9;
  box(railX, deckY + .45, 0, 4.6, .9, railLength, concrete);
  for (const side of [-1, 1]) {
    box(railX + side * 2.22, deckTop + .45, 0, .16, .9, railLength, concrete); // parapets
    box(railX + side * 2.31, deckY + .56, 0, .045, .066, railLength, neonCyan);
  }
  // one standard-gauge track (1.435 m between the rails) on sleepers over a slab
  const gauge = 1.435, railTop = deckTop + .16 + .15;
  box(railX, deckTop + .04, 0, 2.7, .08, railLength, frame);
  for (let z = -400; z <= 400; z += .7) box(railX, deckTop + .12, z, 2.4, .08, .22, concrete);
  for (const side of [-1, 1]) {
    box(railX + side * (gauge / 2 + .035), deckTop + .235, 0, .07, .15, railLength, steel);
    box(railX + side * (gauge / 2 + .035), railTop - .005, 0, .072, .012, railLength, podium); // the polished running surface
  }
  for (const { z } of RAIL_PIERS) {
    box(railX, deckY / 2, z, 1.2, deckY, 1.2, concrete);
    box(railX, deckY - .25, z, 4.4, .5, 1.6, concrete);
  }
  // the train: three cars, 12 m each, 2.6 m wide, standing on their bogies on the rails
  const train = new T.Group();
  train.position.set(railX, railTop, -120);
  scene.add(train);
  const carShell = solid('train', { metalness: .55, roughness: .32 }), stripe = solid('stripe', { roughness: .5 });
  const CAR = 12, GAP = .7, wheelR = .42, floorY = 1.02;
  const cars = [-1, 0, 1].map(i => i * (CAR + GAP));
  for (const cz of cars) {
    mesh(new RoundedBoxGeometry(2.6, 2.9, CAR, 3, .28), carShell, 0, floorY + 1.45, cz, train);
    for (const side of [-1, 1]) {
      box(side * 1.302, floorY + 1.75, cz, .02, .95, CAR - 1.4, shopfront, train); // the window band: dark glass by day, lit after dark
      box(side * 1.304, floorY + .55, cz, .02, .14, CAR - .6, stripe, train);
      for (const dz of [-3.2, 3.2]) box(side * 1.306, floorY + 1.15, cz + dz, .02, 1.95, 1.3, frame, train); // doors
    }
    box(0, floorY + 3.0, cz, 1.4, .3, 3, steel, train); // roof equipment
    for (const bz of [-4.3, 4.3]) {
      box(0, wheelR + .25, cz + bz, 2.1, .4, 2.5, frame, train); // the bogie's frame
      for (const wz of [-.9, .9]) for (const side of [-1, 1]) {
        const wheel = new T.CylinderGeometry(wheelR, wheelR, .12, 18);
        wheel.rotateZ(Math.PI / 2);
        wheel.translate(side * (gauge / 2 + .035), wheelR, cz + bz + wz);
        shape(wheel, steel, train);
      }
    }
    if (cz !== cars[2]) box(0, floorY + 1.4, cz + (CAR + GAP) / 2, 1.6, 2.2, GAP, frame, train); // the gangway
  }
  // headlights at the front (south, the way it runs), red lights at the back
  const front = cars[2] + CAR / 2 + .02, back = cars[0] - CAR / 2 - .02;
  for (const side of [-.75, .75]) { box(side, floorY + .7, front, .3, .16, .04, screen, train); box(side, floorY + .7, back, .22, .14, .04, beacon, train); }
  box(0, floorY + 2.3, front, 2.0, .7, .04, shopfront, train); // the cab windows
  box(0, floorY + 2.3, back, 2.0, .7, .04, shopfront, train);

  const lampSpots = LAMP_HEADS.map(p => new T.Vector3(p.x, p.y, p.z));

  // ---------- the waterfront: promenade, shore road, the street to the water, the railway street, the inlet ----------
  const W = WATERFRONT, grass = solid('leaf', { roughness: 1 }), stone = solid('concrete', { roughness: .95 });
  const deck = (x0: number, x1: number, z0: number, z1: number, surface = boardwalk, y = -.03) => {
    const g = new T.PlaneGeometry(x1 - x0, z1 - z0), uv = g.getAttribute('uv') as T.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0) / 3.4, uv.getY(i) * (z1 - z0) / 2.8);
    mesh(g, surface, (x0 + x1) / 2, y, (z0 + z1) / 2).rotation.x = -Math.PI / 2;
  };
  const pave = (x0: number, x1: number, z0: number, z1: number) => ground(x1 - x0, z1 - z0, (x0 + x1) / 2, -.03, (z0 + z1) / 2, sidewalk);
  const kerbX = (x: number, z0: number, z1: number) => box(x, .02, (z0 + z1) / 2, .22, .16, z1 - z0, concrete);
  const kerbZ = (z: number, x0: number, x1: number) => box((x0 + x1) / 2, .02, z, x1 - x0, .16, .22, concrete);
  const reach = 200;
  // the promenade: a boardwalk on the water's edge (a footbridge over the inlet's mouth), the railing all along
  deck(LAKE_EDGE, W.promenade, -reach, inlet.north);
  deck(LAKE_EDGE, W.promenade, inlet.north, inlet.south, boardwalk, .02);
  deck(LAKE_EDGE, W.promenade, inlet.south, reach);
  for (let z = -reach; z <= reach; z += 1.6) box(LAKE_EDGE + .05, .55, z, .07, 1.1, .07, steel);
  box(LAKE_EDGE + .05, 1.12, 0, .12, .07, reach * 2, wood);
  box(LAKE_EDGE + .05, .55, 0, .025, .95, reach * 2, railGlass);
  for (const { x, z } of LAKE_BENCHES) {
    for (const end of [-.7, .7]) box(x, .22, z + end, .5, .44, .08, steel);
    box(x, .46, z, .55, .07, 1.8, wood);
    box(x + .26, .72, z, .07, .45, 1.8, wood); // the back is to the city: you sit looking over the lake
  }
  // a planted strip between the promenade and the shore road, open where the street and the bank path cross it
  for (const [z0, z1] of [[-reach, -4.5], [4.5, W.bank[0]], [inlet.south, reach]]) {
    ground(W.road[0] - W.promenade, z1 - z0, (W.promenade + W.road[0]) / 2, .1, (z0 + z1) / 2, grass);
    kerbX(W.promenade + .1, z0, z1); kerbX(W.road[0] - .1, z0, z1);
  }
  pave(W.promenade, W.road[0], -4.5, 4.5); pave(W.promenade, W.road[0], W.bank[0], inlet.north);
  // the pavement on the city side of the shore road, and the kerb between them
  for (const [z0, z1] of [[-reach, -W.street], [W.street, inlet.north], [inlet.south, reach]]) { pave(W.road[1], W.pavement, z0, z1); kerbX(W.road[1] + .1, z0, z1); }
  // the road over the inlet: one bridge deck from the promenade to the pavement
  ground(W.pavement - W.promenade, inlet.south - inlet.north, (W.promenade + W.pavement) / 2, .02, (inlet.north + inlet.south) / 2, asphalt);
  for (const z of [inlet.north, inlet.south]) box((W.promenade + W.pavement) / 2, -.35, z, W.pavement - W.promenade, .7, .3, concrete);
  // the shore road: a dashed centre line, and zebra crossings at the street and at the bank path
  const roadMid = (W.road[0] + W.road[1]) / 2;
  for (let z = -reach; z < reach; z += 3) if (Math.abs(z) > 5 && Math.abs(z - 32.4) > 3) box(roadMid, -.07, z, .14, .01, 1.6, paint);
  for (const zc of [0, 32.4]) for (let x = W.road[0] + .3; x < W.road[1] - .2; x += .55) box(x, -.069, zc, .28, .012, 2.6, paint);
  // the street to the water: pavements both sides, from the shore road to the railway street
  for (const side of [-1, 1]) { pave(W.pavement, W.railway[0], side * W.street, side * 4.5); kerbZ(side * W.street, W.pavement, W.railway[0]); }
  // the railway street: pavements both sides (open where the street to the water and the south street meet it)
  for (const [z0, z1] of [[-reach, -4.5], [4.5, reach]]) { pave(W.railway[0], W.railway[1], z0, z1); kerbX(W.railway[1] - .1, z0, z1); }
  for (const [z0, z1] of [[-reach, -W.street], [W.street, SOUTH_KERB], [17.75, reach]]) { pave(W.railway[2], -9.45, z0, z1); kerbX(W.railway[2] + .1, z0, z1); }
  // the bank path beside the inlet, with a railing on the water side
  pave(W.road[1], W.railway[0], W.bank[0], inlet.north);
  for (let x = W.road[1]; x <= inlet.start; x += 1.6) box(x, .55, inlet.north - .05, .07, 1.1, .07, steel);
  box((W.road[1] + inlet.start) / 2, 1.12, inlet.north - .05, inlet.start - W.road[1], .07, .12, wood);
  box((W.road[1] + inlet.start) / 2, .55, inlet.north - .05, inlet.start - W.road[1], .95, .025, railGlass);
  // the inlet: stone walls, a floor, running water from an outfall in the city, into the lake under the two bridges
  const inletFloorY = -1.3, length = inlet.start - LAKE_EDGE;
  for (const z of [inlet.north, inlet.south]) box((LAKE_EDGE + inlet.start) / 2, (inletFloorY - .05) / 2, z, length, -inletFloorY + .05, .4, stone);
  box((LAKE_EDGE + inlet.start) / 2, inletFloorY, (inlet.north + inlet.south) / 2, length, .1, inlet.south - inlet.north, stone);
  box(inlet.start + .2, (inletFloorY + .3) / 2, (inlet.north + inlet.south) / 2, .4, -inletFloorY + .3, inlet.south - inlet.north + .4, stone);
  box(inlet.start, -.55, (inlet.north + inlet.south) / 2, .06, .7, 2.6, frame); // the outfall's dark mouth
  for (let i = 0; i < 3; i++) box(inlet.start - .5 - i * .7, -1.05 + i * -.07, (inlet.north + inlet.south) / 2, .7, .4 - i * .1, inlet.south - inlet.north - .4, stone);
  mesh(new T.PlaneGeometry(length + .4, inlet.south - inlet.north), runningWater, (LAKE_EDGE + inlet.start) / 2 - .2, -.52, (inlet.north + inlet.south) / 2).rotation.x = -Math.PI / 2;
  // the south side of the inlet: a pavement and a low wall
  pave(W.pavement, inlet.start, inlet.south, inlet.south + 2.5);
  box((W.pavement + inlet.start) / 2, .4, inlet.south + .05, inlet.start - W.pavement, .8, .3, stone);
  STREET_LAMPS.forEach((p, i) => {
    const head = LAMP_HEADS[i];
    box(p.x, LAMP_HEIGHT / 2, p.z, .12, LAMP_HEIGHT, .12, frame);
    box((p.x + head.x) / 2, LAMP_HEIGHT - .08, (p.z + head.z) / 2, Math.abs(head.x - p.x) + .12, .1, Math.abs(head.z - p.z) + .12, frame);
    box(head.x, head.y, head.z, .5, .08, .4, lamp);
  });
  // Shared lens materials: a discrete status switch, never a pulsing decorative light.
  const signalMaterials = (['ew', 'ns'] as const).map(() => (['red', 'amber', 'green'] as const).map(role =>
    material(new T.MeshStandardMaterial({ color: color('signal-' + role), emissive: color('signal-' + role), emissiveIntensity: 0, roughness: .45 }))));
  function signal(x: number, z: number, axis: 0 | 1, facing: number) {
    box(x, 2.3, z, .1, 4.6, .1, frame);
    const group = new T.Group(); group.position.set(x, 3.85, z); group.rotation.y = facing; scene.add(group);
    box(0, 0, 0, .35, 1.02, .24, frame, group);
    signalMaterials[axis].forEach((surface, i) => mesh(new T.SphereGeometry(.105, 10, 8), surface, 0, .3 - i * .3, .145, group));
  }
  SIGNAL_POSTS.forEach(p => signal(p.x, p.z, p.axis, p.facing));
  let signalKey = '';
  const traffic = (epoch: number) => {
    const state = trafficAt(epoch), key = state.ew + ':' + state.ns;
    if (key !== signalKey) {
      signalKey = key;
      ([state.ew, state.ns] as Signal[]).forEach((active, axis) => signalMaterials[axis].forEach((surface, i) => {
        const on = ['red', 'amber', 'green'][i] === active; surface.emissiveIntensity = on ? 1.3 : 0; surface.color.copy(color('signal-' + ['red', 'amber', 'green'][i])).multiplyScalar(on ? .85 : .12);
      }));
    }
    return state;
  };
  art.finish();
  const reflections = { target: null as T.WebGLRenderTarget | null, at: 999, colours: '' };
  const keyDir = new T.Vector3(), lastKey = new T.Vector3(), skyTop = new T.Color(), mix = new T.Color(), whiteLight = new T.Color(1, 1, 1), moonlight = new T.Color('#9aa9c8');
  const look: Look = { exposure: .82, bloom: .05, fill: 0, sky: new T.Color(.05, .08, .2), phase: 'Afternoon' };
  let disposed = false, birdsShown = 0;
  let buildings: Awaited<ReturnType<typeof loadBuildings>> | undefined;
  return {
    async loadBuildings(signal: AbortSignal) {
      const loaded = await loadBuildings(scene, signal, anisotropy);
      if (disposed || signal.aborted) { loaded.dispose(); return 0; }
      buildings = loaded;
      if (renderer) renderer.shadowMap.needsUpdate = true;
      return loaded.count;
    },
    /** light the city for this moment of the day */
    setDaylight(d: Daylight, reduced: boolean, hour: number) {
      sky.update(d);
      const night = d.night, streetNight = 1 - ease(-6, 3, d.elevation), evening = Math.max(night, d.golden * .45);
      const bySun = d.elevation > -4;
      if (bySun) keyDir.set(d.sun[0], Math.max(.06, d.sun[1]), d.sun[2]).normalize(); else keyDir.set(d.moon.dir[0], Math.max(.06, d.moon.dir[1]), d.moon.dir[2]).normalize();
      key.position.copy(key.target.position).addScaledVector(keyDir, 70);
      key.color.set(bySun ? d.sunColor : '#aebfdc');
      // the low sun stays strong (warm light on the sides facing it, a glitter path on the lake) until it touches the
      // far shore, and is gone once it has set: after that only the sky lights the city. At night the moon lights it,
      // as much as its phase and height allow (a full moon high up casts shadows; no moon, no moonlight).
      key.intensity = bySun ? 2.9 * ease(-1, 4.5, d.elevation) : .55 * night * Math.pow(d.moon.illumination, 1.5) * ease(-1, 8, d.moon.elevation);
      if (renderer && lastKey.angleTo(keyDir) > .01) { lastKey.copy(keyDir); renderer.shadowMap.needsUpdate = true; }
      skyTop.set(d.zenith).lerp(mix.set(d.horizon), .35);
      // the sky's own light, and moonlight at night: soft and blue, enough to see each other by. At sunset it comes
      // from the blue above, not the gold horizon, so the city isn't washed orange (only the sun is warm).
      hemisphere.color.copy(skyTop).lerp(mix.set(d.zenith).lerp(whiteLight, .35), Math.min(1, d.golden * 1.5))
        .lerp(whiteLight, .3 * d.day).lerp(moonlight, .72 * streetNight);
      hemisphere.groundColor.set(mixHex('#555363', '#5a4c3c', d.day));
      hemisphere.intensity = 1.2 + streetNight + .2 * d.golden;
      const fog = scene.fog as T.Fog;
      fog.color.set(d.horizon).lerp(mix.set(d.middle), .4 * d.golden);
      // clear air: much thinner around sunset, and at night so the far shore's lights carry
      fog.far = 420 + 200 * night + 700 * d.golden;
      for (const [surface, base, day, nightLevel] of glows) surface.color.copy(base).multiplyScalar(day + (nightLevel - day) * evening);
      shopfront.emissiveIntensity = .06 + .3 * d.golden + .85 * night;
      lighting.night(streetNight);
      birdsShown = reduced ? 0 : Math.min(1, Math.max(d.day, d.golden * .8) * 1.2);
      birds.show(birdsShown);
      // the reflections are remade when the sky has really changed (never through the night, when it doesn't)
      const colours = d.zenith + d.horizon + d.glow;
      if (renderer && colours !== reflections.colours && Math.abs(d.elevation - reflections.at) > 1.5) {
        const next = skyReflections(renderer, sky.reflectionScene);
        if (next) { reflections.target?.dispose(); reflections.target = next; reflections.at = d.elevation; reflections.colours = colours; scene.environment = next.texture; }
      }
      scene.environmentIntensity = (.3 + .7 * d.day) * (1 - .45 * d.golden);
      look.exposure = .8 + .2 * night + .06 * d.golden;
      look.bloom = .03 + .1 * d.golden + .25 * night;
      look.fill = 18 * streetNight;
      look.sky.copy(skyTop);
      look.phase = night > .6 ? 'Night' : d.golden > .35 ? (hour < 12 ? 'Sunrise' : 'Sunset') : d.day < .5 ? (hour < 12 ? 'Sunrise' : 'Dusk')
        : hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening';
    },
    look: () => look,
    traffic,
    /** The same real lamp-head positions used by street lighting. */
    lamps: lampSpots as readonly T.Vector3[],
    /** where the train is along its track (metres north–south, and the line it runs on) */
    train: () => ({ x: train.position.x, z: train.position.z }),
    /** keep the sky centred on the camera */
    follow(eye: T.Vector3) { sky.centre(eye); },
    /** keep the sun's shadows around you: their map covers 54 m, so it moves (and is drawn again) when you have walked
     *  15 m from its middle, in 8 m steps */
    focus(x: number, z: number) {
      lighting.follow(x, z);
      const t = key.target.position;
      if (Math.hypot(x - t.x, z - t.z) < 15) return;
      t.set(Math.round(x / 8) * 8, 0, Math.round(z / 8) * 8);
      key.position.copy(t).addScaledVector(keyDir.lengthSq() ? keyDir : key.position.clone().sub(t).normalize(), 70);
      key.target.updateMatrixWorld();
      if (renderer) renderer.shadowMap.needsUpdate = true;
    },
    advance(seconds: number) {
      // about 40 km/h, south; it comes round again from far to the north, out of sight
      train.position.z += seconds * 11;
      if (train.position.z > 420) train.position.z -= 840;
      sky.drift(seconds);
      waterTime.value += seconds; // the lake, its shore and the inlet move
      if (birdsShown) birds.fly(seconds);
    },
    dispose() {
      disposed = true;
      lighting.dispose();
      buildings?.dispose();
      sky.dispose();
      birds.dispose();
      reflections.target?.dispose();
      art.dispose();
      key.shadow.map?.dispose();
      scene.environment = null;
      scene.clear();
    },
  };
}
