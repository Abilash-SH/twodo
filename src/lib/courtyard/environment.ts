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
  const solid = (role: string, options: T.MeshStandardMaterialParameters = {}, castsShadow = true) =>
    material(new T.MeshStandardMaterial({ color: color(role), roughness: .7, ...options }), castsShadow);

  // Lights that follow the hour: [material, its colour at level 1, level by day, level at night]
  const glows: [T.MeshBasicMaterial, T.Color, number, number][] = [];
  const glow = (role: string, day: number, night: number, tint = color(role)) => {
    const surface = material(new T.MeshBasicMaterial({ color: tint, toneMapped: false }), false);
    glows.push([surface, tint.clone(), day, night]);
    return surface;
  };
  const lamp = glow('lamp', .3, 1.4), neonCyan = glow('cyan', .2, 1);
  const beacon = glow('beacon', .35, 2), screen = glow('white', .75, 1.05);

  const frame = solid('frame', { roughness: .5, metalness: .4 }), steel = solid('steel', { metalness: .8, roughness: .32 });
  const concrete = solid('concrete', { roughness: .9 }), kerbConcrete = solid('concrete', { roughness: .9 }, false);
  const podium = solid('podium', { roughness: .62, metalness: .15 }, false);
  const blockApron = solid('concrete', { color: color('sidewalk').clone().lerp(color('concrete'), .55), roughness: .88 }, false);
  const trackSleepers = solid('concrete', { roughness: .92 }, false);
  const wood = solid('wood', { roughness: .75 }), paint = solid('paint', { roughness: .8 }, false);
  // Train windows: dark glass by day, warm after sunset
  const shopfront = solid('glass', { roughness: .12, metalness: .5, emissive: color('shop'), emissiveIntensity: 0 });
  const railGlass = material(new T.MeshStandardMaterial({ color: color('glass'), roughness: .05, metalness: .3, transparent: true, opacity: .25, depthWrite: false }), false);
  // the lake and the inlet move in their own ways (water.ts), on one clock that stops with Reduce Motion
  const waterTime = { value: 0 }, waterShape = { edge: LAKE_EDGE, inlet: WATERFRONT.inlet };
  const water = makeWater(solid('water', { roughness: .055, metalness: .85 }, false), 'lake', waterShape, waterTime);
  const runningWater = makeWater(solid('water', { roughness: .07, metalness: .15, color: color('water').lerp(new T.Color('#3f6a62'), .45) }, false), 'inlet', waterShape, waterTime);
  const asphalt = solid('asphalt', { roughness: .85 }, false), sidewalk = solid('sidewalk', { roughness: .85 }, false), shore = solid('shore', { roughness: .95 }, false);
  const floorMap = texture(256, 256, paintPavers);
  floorMap.wrapS = floorMap.wrapT = T.RepeatWrapping;
  floorMap.repeat.set(7, 2.5);
  const pavement = solid('white', { map: floorMap, roughness: .72 }, false);
  const deckMap = texture(256, 256, paintBoardwalk);
  deckMap.wrapS = deckMap.wrapT = T.RepeatWrapping;
  deckMap.repeat.set(3, 8);
  const boardwalk = solid('white', { map: deckMap, roughness: .8 }, false);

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
  const apron = (x0: number, x1: number, z0: number, z1: number, surface: T.Material = blockApron, y = -.02) =>
    ground(x1 - x0, z1 - z0, (x0 + x1) / 2, y, (z0 + z1) / 2, surface);
  const pave = (x0: number, x1: number, z0: number, z1: number) => apron(x0, x1, z0, z1, sidewalk, -.015);
  const kerbX = (x: number, z0: number, z1: number) => box(x, .015, (z0 + z1) / 2, .22, .11, z1 - z0, kerbConcrete);
  const kerbZ = (z: number, x0: number, x1: number) => box((x0 + x1) / 2, .015, z, x1 - x0, .11, .22, kerbConcrete);

  // Base road asphalt at a uniform -0.035 level everywhere on land, open where the inlet runs
  const W = WATERFRONT, { inlet } = W;
  const landW = 140 - LAKE_EDGE;
  ground(landW, 210 + inlet.north, LAKE_EDGE + landW / 2, -.035, (inlet.north - 210) / 2, asphalt);
  ground(landW, 210 - inlet.south, LAKE_EDGE + landW / 2, -.035, (inlet.south + 210) / 2, asphalt);
  ground(140 - inlet.start, inlet.south - inlet.north, (140 + inlet.start) / 2, -.035, (inlet.north + inlet.south) / 2, asphalt);
  ground(240, 1400, LAKE_EDGE - 120.2, -.55, 0, water);
  ground(860, 1400, -760, -.3, 0, shore); // the far shore, from 330 m out, under the skyline across the water
  box(LAKE_EDGE - .1, -.32, (inlet.north - 200) / 2, .3, .52, 200 + inlet.north, concrete);
  box(LAKE_EDGE - .1, -.32, (inlet.south + 200) / 2, .3, .52, 200 - inlet.south, concrete);

  // ---------- Completed urban block aprons & courtyards (no buildings floating in raw road asphalt) ----------
  const grass = solid('leaf', { roughness: 1 }, false), stone = solid('concrete', { roughness: .95 });
  const plantedBed = (x0: number, x1: number, z0: number, z1: number) => {
    apron(x0, x1, z0, z1, grass, .035);
    kerbX(x0, z0, z1); kerbX(x1, z0, z1); kerbZ(z0, x0, x1); kerbZ(z1, x0, x1);
  };
  // Central & outer blocks around the plaza, East Street and South Street
  apron(-11.5, EAST_KERB, -108, -9.5); // north of plaza + northern skyline row
  apron(16.7, 68, -108, SOUTH_KERB);   // east of East Street + north-east skyline
  apron(-11.5, 44, 19.4, 56);          // south of South Street
  // West neighborhood blocks (between Shore Road pavement -66.5 and Railway Street pavement -21.5)
  apron(W.pavement, W.railway[0], -96, -4.5);
  plantedBed(-50, -36, -64, -20);
  apron(W.pavement, W.railway[0], 4.5, W.bank[0]);
  plantedBed(-52, -36, 19.2, 21.6);
  apron(W.pavement, W.railway[0], inlet.south + 2.5, 96);
  plantedBed(-50, -36, 55, 78);

  // ---------- The Plaza, East Street & South Street ----------
  // Split plaza granite pavers cleanly either side of the 6 m central road, reaching the north building frontages
  apron(-9.5, 9.5, -9.6, -3, pavement, -.01);
  apron(-9.5, 9.5, 3, 8.4, pavement, -.01);
  pave(-9.5, EAST_KERB, 8.4, SOUTH_KERB);
  pave(9.5, EAST_KERB, -9.6, -3);
  pave(9.5, EAST_KERB, 3, 8.4);
  kerbZ(SOUTH_KERB + .11, W.railway[2], EAST_KERB + .2);
  kerbX(EAST_KERB + .11, -38, SOUTH_KERB + .2);
  // Plaza road kerbs either side of the central crossing
  for (const side of [-1, 1]) {
    kerbZ(side * 3.08, -9.45, -2.1);
    kerbZ(side * 3.08, 2.1, EAST_KERB);
  }
  // Far sidewalks across South Street and East Street
  pave(-11.5, 44, 17.75, 19.4);
  kerbZ(17.75 - .11, -11.5, 44);
  pave(15.45, 16.7, -38, 19.4);
  kerbX(15.45 + .11, -38, 17.75);
  for (const x of [-9.45, 9.45]) for (const z of [-6, 6]) box(x, .01, z, .24, .05, 5.2, kerbConcrete);

  // ---------- Road markings & zebra crossings ----------
  const stripeX = (x: number, z: number, w = 1.5, d = .13) => box(x, -.028, z, w, .008, d, paint);
  const stripeZ = (x: number, z: number, d = 1.5, w = .13) => box(x, -.028, z, w, .008, d, paint);
  // Central two-lane road (from Shore Road all the way through Waterfront Street, Railway Street and Plaza to East Street)
  for (let x = W.road[1] + 1.5; x < W.railway[1] - 1.2; x += 3) stripeX(x, 0);
  for (let x = -9; x < EAST_KERB - .5; x += 3) if (Math.abs(x) > 2.5) stripeX(x, 0);
  // Plaza signalized zebra crossing + stop lines
  for (let z = -2.75; z <= 2.75; z += .55) box(0, -.027, z, 2.5, .009, .28, paint);
  box(-2, -.027, -1.5, .16, .009, 2.7, paint); box(2, -.027, 1.5, .16, .009, 2.7, paint);
  // Railway Street crossing at Waterfront Street + Bank Path / South Street crossings
  for (let z = -2.75; z <= 2.75; z += .55) {
    box(W.railway[1] - .9, -.027, z, 1.6, .009, .26, paint);
    box(W.railway[2] + .9, -.027, z, 1.6, .009, .26, paint);
  }
  for (let x = W.railway[1] + .45; x < W.railway[2] - .35; x += .55) {
    box(x, -.027, 11.2, .26, .009, 2.2, paint);
    box(x, -.027, 32.4, .26, .009, 2.2, paint);
  }
  // Railway Street, East Street & South Street centre lines and crossings
  for (let z = -88; z < 88; z += 3.2) {
    if (Math.abs(z) > 4.2 && Math.abs(z - 11.2) > 2.4 && Math.abs(z - 15.6) > 2.6 && Math.abs(z - 32.4) > 2.4) stripeZ(W.rail, z);
  }
  for (let z = -35; z < 13; z += 3) if (Math.abs(z) > 3.5) stripeZ(13.95, z);
  for (let x = -9; x < 38; x += 3) if (Math.abs(x) > 2.4 && Math.abs(x - 14) > 2.4) stripeX(x, 15.65);
  for (let z = 14.1; z < 17.5; z += .55) box(0, -.027, z, 2.6, .009, .28, paint);
  for (let x = 12.9; x < 15.3; x += .55) box(x, -.027, 0, .28, .009, 2.6, paint);

  // ---------- Elevated railway viaduct & three-car train ----------
  const railX = W.rail, deckY = 6.2, railLength = 1600, deckTop = deckY + .9;
  box(railX, deckY + .45, 0, 4.6, .9, railLength, concrete);
  for (const side of [-1, 1]) {
    box(railX + side * 2.22, deckTop + .45, 0, .16, .9, railLength, concrete);
    box(railX + side * 2.31, deckY + .56, 0, .045, .066, railLength, neonCyan);
  }
  const gauge = 1.435, railTop = deckTop + .16 + .15;
  box(railX, deckTop + .04, 0, 2.7, .08, railLength, podium);
  for (let z = -400; z <= 400; z += .7) box(railX, deckTop + .12, z, 2.4, .08, .22, trackSleepers);
  for (const side of [-1, 1]) {
    box(railX + side * (gauge / 2 + .035), deckTop + .235, 0, .07, .15, railLength, steel);
    box(railX + side * (gauge / 2 + .035), railTop - .005, 0, .072, .012, railLength, podium);
  }
  for (const { z } of RAIL_PIERS) {
    box(railX, deckY / 2, z, 1.2, deckY, 1.2, concrete);
    box(railX, deckY - .25, z, 4.4, .5, 1.6, concrete);
  }

  const train = new T.Group();
  train.position.set(railX, railTop, -120);
  scene.add(train);
  const carShell = solid('train', { metalness: .55, roughness: .32 }), stripe = solid('stripe', { roughness: .5 });
  const CAR = 12, GAP = .7, wheelR = .42, floorY = 1.02;
  const cars = [-1, 0, 1].map(i => i * (CAR + GAP));
  for (const cz of cars) {
    mesh(new RoundedBoxGeometry(2.6, 2.9, CAR, 3, .28), carShell, 0, floorY + 1.45, cz, train);
    for (const side of [-1, 1]) {
      box(side * 1.302, floorY + 1.75, cz, .02, .95, CAR - 1.4, shopfront, train);
      box(side * 1.304, floorY + .55, cz, .02, .14, CAR - .6, stripe, train);
      for (const dz of [-3.2, 3.2]) box(side * 1.306, floorY + 1.15, cz + dz, .02, 1.95, 1.3, frame, train);
    }
    box(0, floorY + 3.0, cz, 1.4, .3, 3, steel, train);
    for (const bz of [-4.3, 4.3]) {
      box(0, wheelR + .25, cz + bz, 2.1, .4, 2.5, frame, train);
      for (const wz of [-.9, .9]) for (const side of [-1, 1]) {
        const wheel = new T.CylinderGeometry(wheelR, wheelR, .12, 18);
        wheel.rotateZ(Math.PI / 2);
        wheel.translate(side * (gauge / 2 + .035), wheelR, cz + bz + wz);
        shape(wheel, steel, train);
      }
    }
    if (cz !== cars[2]) box(0, floorY + 1.4, cz + (CAR + GAP) / 2, 1.6, 2.2, GAP, frame, train);
  }
  const front = cars[2] + CAR / 2 + .02, back = cars[0] - CAR / 2 - .02;
  for (const side of [-.75, .75]) { box(side, floorY + .7, front, .3, .16, .04, screen, train); box(side, floorY + .7, back, .22, .14, .04, beacon, train); }
  box(0, floorY + 2.3, front, 2.0, .7, .04, shopfront, train);
  box(0, floorY + 2.3, back, 2.0, .7, .04, shopfront, train);

  const lampSpots = LAMP_HEADS.map(p => new T.Vector3(p.x, p.y, p.z));

  // ---------- Waterfront: promenade, shore road, Waterfront Street, Railway Street, Bank Path & Inlet ----------
  const deck = (x0: number, x1: number, z0: number, z1: number, surface = boardwalk, y = -.01) => {
    const g = new T.PlaneGeometry(x1 - x0, z1 - z0), uv = g.getAttribute('uv') as T.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0) / 3.4, uv.getY(i) * (z1 - z0) / 2.8);
    mesh(g, surface, (x0 + x1) / 2, y, (z0 + z1) / 2).rotation.x = -Math.PI / 2;
  };
  const reach = 200;
  deck(LAKE_EDGE, W.promenade, -reach, inlet.north);
  deck(LAKE_EDGE, W.promenade, inlet.north, inlet.south, boardwalk, .02);
  deck(LAKE_EDGE, W.promenade, inlet.south, reach);
  for (let z = -reach; z <= reach; z += 1.6) box(LAKE_EDGE + .05, .55, z, .07, 1.1, .07, steel);
  box(LAKE_EDGE + .05, 1.12, 0, .12, .07, reach * 2, wood);
  box(LAKE_EDGE + .05, .55, 0, .025, .95, reach * 2, railGlass);
  for (const { x, z } of LAKE_BENCHES) {
    for (const end of [-.7, .7]) box(x, .22, z + end, .5, .44, .08, steel);
    box(x, .46, z, .55, .07, 1.8, wood);
    box(x + .26, .72, z, .07, .45, 1.8, wood);
  }
  // Planted strip between promenade and shore road
  for (const [z0, z1] of [[-reach, -4.5], [4.5, W.bank[0]], [inlet.south, reach]]) {
    apron(W.promenade, W.road[0], z0, z1, grass, .06);
    kerbX(W.promenade + .1, z0, z1); kerbX(W.road[0] - .1, z0, z1);
  }
  pave(W.promenade, W.road[0], -4.5, 4.5); pave(W.promenade, W.road[0], W.bank[0], inlet.north);
  for (const [z0, z1] of [[-reach, -W.street], [W.street, inlet.north], [inlet.south, reach]]) {
    pave(W.road[1], W.pavement, z0, z1); kerbX(W.road[1] + .1, z0, z1);
  }
  // Shore road bridge over the inlet
  apron(W.promenade, W.pavement, inlet.north, inlet.south, asphalt, .02);
  for (const z of [inlet.north, inlet.south]) box((W.promenade + W.pavement) / 2, -.35, z, W.pavement - W.promenade, .7, .3, concrete);
  const roadMid = (W.road[0] + W.road[1]) / 2;
  for (let z = -reach; z < reach; z += 3) if (Math.abs(z) > 5 && Math.abs(z - 32.4) > 3) stripeZ(roadMid, z, 1.6, .14);
  for (const zc of [0, 32.4]) for (let x = W.road[0] + .3; x < W.road[1] - .2; x += .55) box(x, -.027, zc, .28, .009, 2.6, paint);

  // Waterfront Street sidewalks (continuous from Shore Road to Plaza, open across Railway Street)
  for (const side of [-1, 1]) {
    pave(W.pavement, W.railway[0], side * W.street, side * 4.5); kerbZ(side * W.street, W.pavement, W.railway[0]);
    pave(W.railway[2], -9.45, side * W.street, side * 4.5); kerbZ(side * W.street, W.railway[2], -9.45);
  }
  // Railway Street sidewalks (both sides)
  for (const [z0, z1] of [[-reach, -4.5], [4.5, reach]]) { pave(W.railway[0], W.railway[1], z0, z1); kerbX(W.railway[1] - .1, z0, z1); }
  for (const [z0, z1] of [[-reach, -4.5], [4.5, SOUTH_KERB], [17.75, reach]]) { pave(W.railway[2], -9.45, z0, z1); kerbX(W.railway[2] + .1, z0, z1); }

  // Bank Path & Inlet + completed culvert headwall plaza between x = -27 and Railway Street (-21.5)
  pave(W.road[1], W.railway[0], W.bank[0], inlet.north);
  pave(inlet.start, W.railway[0], inlet.north, inlet.south + 2.5); // stone culvert plaza over the underground channel
  pave(W.pavement, inlet.start, inlet.south, inlet.south + 2.5);
  for (let x = W.road[1]; x <= inlet.start; x += 1.6) box(x, .55, inlet.north - .05, .07, 1.1, .07, steel);
  box((W.road[1] + inlet.start) / 2, 1.12, inlet.north - .05, inlet.start - W.road[1], .07, .12, wood);
  box((W.road[1] + inlet.start) / 2, .55, inlet.north - .05, inlet.start - W.road[1], .95, .025, railGlass);
  // Railing along the culvert headwall overlooking the outfall steps
  for (let z = inlet.north; z <= inlet.south; z += 1.5) box(inlet.start + .15, .55, z, .07, 1.1, .07, steel);
  box(inlet.start + .15, 1.12, (inlet.north + inlet.south) / 2, .12, .07, inlet.south - inlet.north, wood);
  box(inlet.start + .15, .55, (inlet.north + inlet.south) / 2, .025, .95, inlet.south - inlet.north, railGlass);

  const inletFloorY = -1.3, length = inlet.start - LAKE_EDGE;
  for (const z of [inlet.north, inlet.south]) box((LAKE_EDGE + inlet.start) / 2, (inletFloorY - .05) / 2, z, length, -inletFloorY + .05, .4, stone);
  box((LAKE_EDGE + inlet.start) / 2, inletFloorY, (inlet.north + inlet.south) / 2, length, .1, inlet.south - inlet.north, stone);
  box(inlet.start + .2, (inletFloorY + .1) / 2, (inlet.north + inlet.south) / 2, .45, -inletFloorY + .1, inlet.south - inlet.north + .4, stone);
  box(inlet.start - .02, -.58, (inlet.north + inlet.south) / 2, .08, .75, 2.8, frame);
  for (let i = 0; i < 3; i++) box(inlet.start - .5 - i * .7, -1.05 + i * -.07, (inlet.north + inlet.south) / 2, .7, .4 - i * .1, inlet.south - inlet.north - .4, stone);
  mesh(new T.PlaneGeometry(length + .4, inlet.south - inlet.north), runningWater, (LAKE_EDGE + inlet.start) / 2 - .2, -.52, (inlet.north + inlet.south) / 2).rotation.x = -Math.PI / 2;
  box((W.pavement + W.railway[0]) / 2, .4, inlet.south + .05, W.railway[0] - W.pavement, .8, .3, stone);

  // Pedestrian boundary bollards (strictly >= 0.55 m outside REGIONS so walkable() is untouched)
  const bollard = (x: number, z: number) => {
    box(x, .42, z, .14, .84, .14, frame);
    box(x, .86, z, .16, .04, .16, wood);
  };
  for (let x = LAKE_EDGE + 1.2; x <= W.promenade - .8; x += 2.2) { bollard(x, -40.65); bollard(x, 60.65); }
  for (const x of [-20.8, -19.9, -10.9, -9.9]) { bollard(x, -8.25); bollard(x, 34.05); }
  for (const x of [9.6, 11.7]) bollard(x, -8.25);
  for (const z of [8.8, 10.7, 12.6]) bollard(12.85, z);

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
    const state = trafficAt(epoch), k = state.ew + ':' + state.ns;
    if (k !== signalKey) {
      signalKey = k;
      ([state.ew, state.ns] as Signal[]).forEach((active, axis) => signalMaterials[axis].forEach((surface, i) => {
        const on = ['red', 'amber', 'green'][i] === active;
        surface.emissiveIntensity = on ? 1.3 : 0;
        surface.color.copy(color('signal-' + ['red', 'amber', 'green'][i])).multiplyScalar(on ? .85 : .12);
      }));
    }
    return state;
  };
  art.finish();
  const reflections = { target: null as T.WebGLRenderTarget | null, at: 999, colours: '' };
  const keyDir = new T.Vector3(), lastKey = new T.Vector3(), fallbackDir = new T.Vector3(), skyTop = new T.Color(), mix = new T.Color(), whiteLight = new T.Color(1, 1, 1), moonlight = new T.Color('#9aa9c8');
  const look: Look = { exposure: .82, bloom: 0, fill: 0, sky: new T.Color(.05, .08, .2), phase: 'Afternoon' };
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
    /** Update instanced building LODs & frustum culling for the current camera view. */
    updateBuildings(camera: T.Camera) {
      buildings?.update(camera);
    },
    /** light the city for this moment of the day */
    setDaylight(d: Daylight, reduced: boolean, hour: number) {
      sky.update(d);
      const night = d.night, streetNight = 1 - ease(-6, 3, d.elevation), evening = Math.max(night, d.golden * .45);
      const bySun = d.elevation > -4;
      if (bySun) keyDir.set(d.sun[0], Math.max(.06, d.sun[1]), d.sun[2]).normalize();
      else keyDir.set(d.moon.dir[0], Math.max(.06, d.moon.dir[1]), d.moon.dir[2]).normalize();
      key.position.copy(key.target.position).addScaledVector(keyDir, 70);
      key.color.set(bySun ? d.sunColor : '#aebfdc');
      key.intensity = bySun ? 2.9 * ease(-1, 4.5, d.elevation) : .55 * night * Math.pow(d.moon.illumination, 1.5) * ease(-1, 8, d.moon.elevation);
      if (renderer && lastKey.angleTo(keyDir) > .01) { lastKey.copy(keyDir); renderer.shadowMap.needsUpdate = true; }
      skyTop.set(d.zenith).lerp(mix.set(d.horizon), .35);
      hemisphere.color.copy(skyTop).lerp(mix.set(d.zenith).lerp(whiteLight, .35), Math.min(1, d.golden * 1.5))
        .lerp(whiteLight, .3 * d.day).lerp(moonlight, .72 * streetNight);
      hemisphere.groundColor.set(mixHex('#555363', '#5a4c3c', d.day));
      hemisphere.intensity = 1.2 + streetNight + .2 * d.golden;
      const fog = scene.fog as T.Fog;
      fog.color.set(d.horizon).lerp(mix.set(d.middle), .4 * d.golden);
      fog.far = 420 + 200 * night + 700 * d.golden;
      for (const [surface, base, day, nightLevel] of glows) surface.color.copy(base).multiplyScalar(day + (nightLevel - day) * evening);
      shopfront.emissiveIntensity = .06 + .3 * d.golden + .85 * night;
      lighting.night(streetNight);
      birdsShown = reduced ? 0 : Math.min(1, Math.max(d.day, d.golden * .8) * 1.2);
      birds.show(birdsShown);
      const colours = d.zenith + d.horizon + d.glow;
      if (renderer && colours !== reflections.colours && Math.abs(d.elevation - reflections.at) > 1.5) {
        const next = skyReflections(renderer, sky.reflectionScene);
        if (next) { reflections.target?.dispose(); reflections.target = next; reflections.at = d.elevation; reflections.colours = colours; scene.environment = next.texture; }
      }
      scene.environmentIntensity = (.3 + .7 * d.day) * (1 - .45 * d.golden);
      look.exposure = .8 + .2 * night + .06 * d.golden;
      // Midday needs no bloom pass (design.md: "At midday the city is daylit, signs read as printed signs, nothing glows").
      look.bloom = .12 * d.golden + .25 * night;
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
      const dir = keyDir.lengthSq() ? keyDir : fallbackDir.copy(key.position).sub(t).normalize();
      key.position.copy(t).addScaledVector(dir, 70);
      key.target.updateMatrixWorld();
      if (renderer) renderer.shadowMap.needsUpdate = true;
    },
    advance(seconds: number) {
      train.position.z += seconds * 11;
      if (train.position.z > 420) train.position.z -= 840;
      sky.drift(seconds);
      waterTime.value += seconds;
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
