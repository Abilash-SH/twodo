/** City ground, furniture, railway and sky. Building exteriors come exclusively from the supplied local GLBs.
 * Coordinates, rooms and obstacles still come from state.ts, preserving movement and presence compatibility. */
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { buildBirds } from './birds';
import { cityArt, paintBoardwalk, paintPavers, paintSign } from './city-art';
import { loadBuildings } from './buildings';
import { mixHex, type Daylight } from './daylight';
import { buildSky, skyReflections } from './sky';
import { makeWater } from './water';
import {
  BENCH, EAST_KERB, FOUNTAIN, FURNITURE, LAKE_BENCHES, LAKE_EDGE, MOMENTS_PILLARS, PLAZA_FIXTURES, RAIL_PIERS, ROOMS, SOUTH_KERB,
  STREET_LAMPS, TASK_TERMINAL, WATERFRONT, walls, type RoomName,
} from './state';

/** What the rest of the frame needs from the hour: exposure, how much glow blooms, and the sky at the top of the
 *  screen (a linear colour; scene.ts turns it into the status bar's colour). */
export interface Look { exposure: number; bloom: number; sky: T.Color; phase: Phase; /** a soft light near the camera, so you can see each other after dark */ fill: number }
export type Phase = 'Morning' | 'Afternoon' | 'Evening' | 'Sunrise' | 'Sunset' | 'Dusk' | 'Night';

/** 0 below a, 1 above b, smooth between (never NaN, even when a and b meet: a NaN would spread through the bloom) */
const ease = (a: number, b: number, x: number) => { if (!(b > a)) return x >= b ? 1 : 0; const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** who the two Moments pillars belong to: names and colours in the order person a, person b, and which one is you */
export interface Pillars { slot: 0 | 1; names: readonly [string, string]; colours: readonly [string, string] }
export function buildEnvironment(scene: T.Scene, tokens: CSSStyleDeclaration, renderer?: T.WebGLRenderer, pillars?: Pillars) {
  const anisotropy = Math.min(8, renderer?.capabilities.getMaxAnisotropy() || 1);
  const art = cityArt(scene, tokens, anisotropy);
  const { box, mesh, material, texture, ink, color, shape } = art;
  const solid = (role: string, options: T.MeshStandardMaterialParameters = {}) =>
    material(new T.MeshStandardMaterial({ color: color(role), roughness: .7, ...options }));

  // Lights that follow the hour: [material, its colour at level 1, level by day, level at night]
  const glows: [T.MeshBasicMaterial, T.Color, number, number][] = [];
  const glow = (role: string, day: number, night: number, tint = color(role)) => {
    const surface = material(new T.MeshBasicMaterial({ color: tint, toneMapped: false }));
    glows.push([surface, tint.clone(), day, night]);
    return surface;
  };
  const lamp = glow('lamp', .3, 2.3), neonCyan = glow('cyan', .2, 1), neonAmber = glow('amber', .3, 1.3);
  const beacon = glow('beacon', .35, 2), screen = glow('white', .75, 1.05);

  const frame = solid('frame', { roughness: .5, metalness: .4 }), steel = solid('steel', { metalness: .8, roughness: .32 });
  const concrete = solid('concrete', { roughness: .9 }), podium = solid('podium', { roughness: .62, metalness: .15 });
  const floor = solid('floor', { roughness: .45, metalness: .1 }), textile = solid('cloth'), cushion = solid('cushion');
  const wood = solid('wood', { roughness: .75 }), paint = solid('paint', { roughness: .8 });
  // Train windows: dark glass by day, warm after sunset
  const shopfront = solid('glass', { roughness: .12, metalness: .5, emissive: color('shop'), emissiveIntensity: 0 });
  const glass = solid('glass', { roughness: .1, metalness: .6 });
  const railGlass = material(new T.MeshStandardMaterial({ color: color('glass'), roughness: .05, metalness: .3, transparent: true, opacity: .25, depthWrite: false }));
  // the lake and the inlet move in their own ways (water.ts), on one clock that stops with Reduce Motion
  const waterTime = { value: 0 }, waterShape = { edge: LAKE_EDGE, inlet: WATERFRONT.inlet };
  const water = makeWater(solid('water', { roughness: .055, metalness: .85 }), 'lake', waterShape, waterTime);
  const runningWater = makeWater(solid('water', { roughness: .07, metalness: .15, color: color('water').lerp(new T.Color('#3f6a62'), .45) }), 'inlet', waterShape, waterTime);
  const pond = solid('water', { roughness: .08, metalness: .85 });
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
  const lamps: T.PointLight[] = [];
  for (const [role, x, y, z, reach] of [
    ['lamp', FOUNTAIN.x, 2.4, FOUNTAIN.z + 1.6, 9], ['amber', .1, 2.3, -9.2, 8], ['lamp', 7.7, 2.4, -1.2, 7],
    ['lamp', -82, 3.6, 0, 10],
  ] as const) {
    const point = new T.PointLight(color(role), 0, reach, 2);
    point.position.set(x, y, z);
    scene.add(point);
    lamps.push(point);
  }
  scene.fog = new T.Fog(0xffffff, 60, 420);

  function rect(w: number, h: number, x: number, y: number, z: number, surface: T.Material, parent?: T.Object3D) {
    return mesh(new T.PlaneGeometry(w, h), surface, x, y, z, parent);
  }
  function ground(w: number, d: number, x: number, y: number, z: number, surface: T.Material) {
    rect(w, d, x, y, z, surface).rotation.x = -Math.PI / 2;
  }
  /** a lit sign; `sharp` paints it at twice the resolution, `backing` is the board's frame */
  function sign(title: string, subtitle: string, role: string, x: number, y: number, z: number, w: number, parent?: T.Object3D, sharp = 1, backing = frame, hue = ink(role), facing: 1 | -1 = 1) {
    const surface = glow(role, .8, 1.1, new T.Color(1, 1, 1));
    surface.map = texture(512 * sharp, 152 * sharp, ctx => { ctx.scale(sharp, sharp); paintSign(ctx, title, subtitle, hue); });
    box(x, y, z - .065 * facing, w + .08, w * .297 + .08, .11, backing, parent);
    const board = rect(w, w * .297, x, y, z, surface, parent);
    if (facing < 0) board.rotation.y = Math.PI;
    return board;
  }

  // ---------- the ground: plaza, boardwalk, walks, streets and the lake ----------
  const pools = texture(96, 96, context => {
    const g = context.createRadialGradient(48, 48, 0, 48, 48, 48);
    g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(.36, 'rgba(255,255,255,.38)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = g; context.fillRect(0, 0, 96, 96);
  });
  const spills: [T.MeshBasicMaterial, number][] = [];
  function spill(role: string, opacity: number) {
    const surface = material(new T.MeshBasicMaterial({ color: color(role), map: pools, transparent: true, depthWrite: false, opacity: 0, blending: T.AdditiveBlending }));
    spills.push([surface, opacity]);
    return surface;
  }
  const warmPool = spill('lamp', .4), coolPool = spill('cyan', .16);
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
  for (const x of [-9.45, 9.45]) box(x, .005, 0, .24, .05, 16.8, concrete); // flush edging where the plaza meets the walks
  for (const x of [-9.45, 9.45]) box(x, .033, 0, .04, .012, 16.6, neonCyan); // an in-ground line of light, at night
  for (const x of [-7, 7]) box(x, .16, -8.35, 4.4, .36, .32, concrete);
  // road markings: dashed centre lines, and a zebra crossing on each street
  for (let z = -24; z < 13; z += 3) if (Math.abs(z + 2) > 2.4) box(14.6 - .05, -.07, z, .14, .01, 1.6, paint);
  for (let x = -9; x < 12.5; x += 3) if (Math.abs(x) > 2.4) box(x, -.07, 15.7, 1.6, .01, .14, paint);
  for (let z = 14.1; z < 17.5; z += .55) box(0, -.069, z, 2.6, .012, .28, paint);
  for (let x = 12.9; x < 15.3; x += .55) box(x, -.069, -2, .28, .012, 2.6, paint);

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

  /** the lamps that light people standing near them after dark (people-light.ts), with a light in each room's ceiling */
  const lampSpots: T.Vector3[] = Object.values(ROOMS).map(r => new T.Vector3((r.minX + r.maxX) / 2, 2.6, (r.back + r.front) / 2));
  // The supplied GLBs are exterior shells, not furnished interiors. Keep the existing functional rooms,
  // with a neutral lining visible only inside and doorway openings matched by buildings.ts.
  const interiors = new Map<RoomName, T.Group>();
  for (const [name, room] of Object.entries(ROOMS) as [RoomName, typeof ROOMS[RoomName]][]) {
    const lining = new T.Group(); lining.visible = false; scene.add(lining); interiors.set(name, lining);
    for (const wall of walls(room)) box(wall.x, wall.h / 2, wall.z, wall.w, wall.h, wall.d, floor, lining);
    const x = (room.minX + room.maxX) / 2, z = (room.back + room.front) / 2;
    box(x, -.02, z, room.maxX - room.minX, .048, room.front - room.back, floor);
    box((room.doorLeft + room.doorRight) / 2, .008, room.front + .43, room.doorRight - room.doorLeft + .19, .043, 1.1, steel);
    sign(name === 'villa' ? 'JOURNAL' : 'WORKBENCH', name === 'villa' ? 'OUR LOFT' : 'OUR GARAGE', name === 'villa' ? 'amber' : 'cyan',
      (room.doorLeft + room.doorRight) / 2, 2.7, room.front + .12, 1.6);
  }

  const sofa = FURNITURE.sofa;
  box(sofa.x, .28, sofa.z, sofa.w, .31, sofa.d, frame);
  box(sofa.x, .5, sofa.z, sofa.w, .19, sofa.d - .12, textile);
  box(sofa.x - .34, .69, sofa.z, .18, .58, sofa.d, textile);
  for (const end of [-1, 1]) {
    box(sofa.x, .61, sofa.z + end * .84, sofa.w, .28, .16, textile);
    box(sofa.x - .15, .67, sofa.z + end * .49, .22, .26, .33, cushion);
  }
  const desk = FURNITURE.desk;
  box(desk.x, .78, desk.z, desk.w, .1, desk.d, wood);
  box(desk.x, .4, desk.z, desk.w * .8, .72, desk.d * .7, frame);
  box(desk.x, .85, desk.z + .13, .46, .027, .25, screen);
  sign('JOURNAL', 'TODAY’S PAGE', 'amber', desk.x, 1.21, desk.z - .23, .85);
  ground(3.5, 3, -5.5, .008, -5.26, warmPool);
  const workbench = FURNITURE.workbench;
  box(workbench.x, .88, workbench.z, workbench.w, .12, workbench.d, steel);
  box(workbench.x, .41, workbench.z, workbench.w * .91, .83, workbench.d * .77, frame);
  box(workbench.x, 1.42, workbench.z - .24, workbench.w, .76, .053, steel);
  for (let i = 0; i < 6; i++) box(workbench.x - .92 + .36 * i, 1.46, workbench.z - .184, .062, .21 + .025 * i, .072, i % 2 ? podium : steel);
  const crate = FURNITURE.boxes;
  box(crate.x, .33, crate.z, crate.w, .66, crate.d, wood);
  for (const y of [.09, .58]) box(crate.x, y, crate.z, crate.w + .035, .059, crate.d + .037, steel);

  // ---------- the fountain ----------
  const { x: fx, z: fz, rx, rz } = FOUNTAIN;
  function basin(radius: number, y: number, depth: number, surface: T.Material) {
    const pool = mesh(new T.CylinderGeometry(radius, radius, depth, 48), surface, fx, y, fz);
    pool.scale.set(rx - .23, 1, rz - .23);
  }
  basin(1, .17, .34, concrete);
  basin(.99, .356, .047, steel);
  basin(.93, .382, .026, pond);
  basin(.16, .62, .5, concrete);
  const spray = material(new T.MeshStandardMaterial({ color: color('spray'), roughness: .2, transparent: true, opacity: .7, emissive: color('spray'), emissiveIntensity: .12 }));
  const jets: T.TubeGeometry[] = [];
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6, cx = Math.cos(angle), sz = Math.sin(angle);
    const points = [new T.Vector3(cx * 1.05, 0, sz * .74), new T.Vector3(cx * .53, .69 + i % 3 * .075, sz * .38), new T.Vector3(cx * .13, .15, sz * .11)];
    jets.push(new T.TubeGeometry(new T.CatmullRomCurve3(points), 12, .016 + i % 2 * .008, 5, false));
  }
  const arcs = mergeGeometries(jets);
  jets.forEach(value => value.dispose());
  if (arcs) mesh(arcs, spray, fx, .42, fz);
  ground(7.1, 8.1, FOUNTAIN.x, .001, FOUNTAIN.z + 1.5, coolPool);

  // ---------- plaza furniture, lamps and kiosks (positions unchanged) ----------
  // the seat at the height people sit at (as the lake benches): their feet rest on the ground, the backrest behind them
  for (const x of [BENCH.x - 1.03, BENCH.x + 1.03]) box(x, .2, BENCH.z, .12, .4, .62, steel);
  box(BENCH.x, .435, BENCH.z - .02, 2.63, .12, .56, wood);
  box(BENCH.x, .74, BENCH.z - .3, 2.62, .46, .085, wood);
  for (const { x, z } of PLAZA_FIXTURES) {
    lampSpots.push(new T.Vector3(x, 2.29, z));
    box(x, .34, z, .53, .68, .55, frame);
    box(x, .66, z, .62, .055, .64, steel);
    box(x, 1.51, z, .074, 1.65, .074, frame);
    box(x, 2.36, z, .56, .12, .31, steel);
    box(x, 2.288, z, .5, .04, .26, lamp);
    ground(3.25, 3.25, x, .005, z, warmPool);
  }
  // ---------- the two Moments pillars: one each, in your colour, your name on top and your latest photo ----------
  // photoMaterials[0] is yours and [1] your partner's (photos() fills them in that order); pillar i is person a or b
  const photoMaterials = [0, 1].map(() => solid('glass', { emissive: color('glass'), emissiveIntensity: .3 }));
  const PERSON_HUE = /^#[0-9a-f]{3,8}$|^rgba?\([\d\s.,%]+\)$/i;
  MOMENTS_PILLARS.forEach((p, i) => {
    const s: 1 | -1 = p.z < 0 ? 1 : -1; // each faces the other, across the gate
    const raw = pillars?.colours[i] || '', hue = PERSON_HUE.test(raw) ? raw : ink(i ? 'cyan' : 'pink');
    const name = (pillars?.names[i] || (i ? 'B' : 'A')).slice(0, 18).toUpperCase();
    const body = solid('white', { color: new T.Color(hue), roughness: .42, metalness: .08 });
    const strip = glow('white', .35, 1.1, new T.Color(hue));
    box(p.x, .06, p.z, .8, .12, .52, steel); // its foot
    box(p.x, 1.21, p.z, .64, 2.3, .28, body); // the pillar, in your colour
    box(p.x, 1.42, p.z + s * .145, .56, .74, .02, frame); // the photo's frame
    box(p.x, 1.42, p.z + s * .158, .5, .66, .012, photoMaterials[pillars && i === pillars.slot ? 0 : pillars ? 1 : i]);
    box(p.x, .74, p.z + s * .148, .5, .028, .02, strip); // a light in your colour under the photo
    sign(name, 'MOMENTS', 'white', p.x, 2.13, p.z + s * .2, .6, undefined, 2, frame, hue, s);
    ground(2.2, 2.4, p.x, .006, p.z + s * .7, warmPool);
  });
  box(TASK_TERMINAL.x, .91, TASK_TERMINAL.z, .67, .54, .51, frame);
  sign('TODAY', 'TASK PATCH', 'cyan', TASK_TERMINAL.x, 1.07, TASK_TERMINAL.z + .27, .61);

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
  const LEANS: Record<string, [number, number][]> = { 'x-': [[-.38, 0]], 'x+': [[.38, 0]], 'z-': [[0, -.38]], 'z+': [[0, .38]], x: [[-.38, 0], [.38, 0]] };
  for (const { x, z, lean } of STREET_LAMPS) {
    box(x, 2, z, .1, 4, .1, frame);
    // the heads lean out over the walk
    const heads = LEANS[lean];
    for (const [dx, dz] of heads) {
      box(x + dx / 2, 4, z + dz / 2, dx ? .8 : .1, .07, dz ? .8 : .1, frame);
      box(x + dx, 3.94, z + dz, .32, .05, .22, lamp);
      lampSpots.push(new T.Vector3(x + dx, 3.94, z + dz));
      ground(4.2, 4.2, x + dx, .004, z + dz, warmPool);
    }
  }
  art.finish();
  const reflections = { target: null as T.WebGLRenderTarget | null, at: 999, colours: '' };
  const keyDir = new T.Vector3(), lastKey = new T.Vector3(), skyTop = new T.Color(), mix = new T.Color(), whiteLight = new T.Color(1, 1, 1), moonlight = new T.Color('#5d6f97');
  const look: Look = { exposure: .82, bloom: .05, fill: 0, sky: new T.Color(.05, .08, .2), phase: 'Afternoon' };
  const photoUrls: (string | null)[] = [null, null];
  const versions = [0, 0];
  let disposed = false, birdsShown = 0, currentArea: RoomName | 'garden' = 'garden';
  let buildings: Awaited<ReturnType<typeof loadBuildings>> | undefined;
  return {
    async loadBuildings(signal: AbortSignal) {
      const loaded = await loadBuildings(scene, signal, anisotropy);
      if (disposed || signal.aborted) { loaded.dispose(); return 0; }
      buildings = loaded; loaded.area(currentArea);
      if (renderer) renderer.shadowMap.needsUpdate = true;
      return loaded.count;
    },
    area(name: RoomName | 'garden') {
      currentArea = name; interiors.forEach((lining, id) => { lining.visible = name === id; }); buildings?.area(name);
      if (renderer) renderer.shadowMap.needsUpdate = true;
    },
    /** light the city for this moment of the day */
    setDaylight(d: Daylight, reduced: boolean, hour: number) {
      sky.update(d);
      const night = d.night, evening = Math.max(night, d.golden * .45);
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
        .lerp(whiteLight, .3 * d.day).lerp(moonlight, .75 * night);
      hemisphere.groundColor.set(mixHex('#221d1a', '#5a4c3c', d.day));
      hemisphere.intensity = .45 + .75 * d.day + .2 * d.golden;
      const fog = scene.fog as T.Fog;
      fog.color.set(d.horizon).lerp(mix.set(d.middle), .4 * d.golden);
      // clear air: much thinner around sunset, and at night so the far shore's lights carry
      fog.far = 420 + 200 * night + 700 * d.golden;
      for (const [surface, base, day, nightLevel] of glows) surface.color.copy(base).multiplyScalar(day + (nightLevel - day) * evening);
      for (const [surface, opacity] of spills) surface.opacity = opacity * Math.max(night, d.golden * .5);
      shopfront.emissiveIntensity = .06 + .3 * d.golden + .85 * night;
      lamps.forEach(point => { point.intensity = 14 * night + 3 * d.golden; });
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
      look.fill = 2.6 * night + .8 * d.golden;
      look.sky.copy(skyTop);
      look.phase = night > .6 ? 'Night' : d.golden > .35 ? (hour < 12 ? 'Sunrise' : 'Sunset') : d.day < .5 ? (hour < 12 ? 'Sunrise' : 'Dusk')
        : hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening';
    },
    look: () => look,
    /** where the lamps are (heads of plaza and street lamps, porch lanterns, the rooms' ceilings): they light the people near them after dark */
    lamps: lampSpots as readonly T.Vector3[],
    /** where the train is along its track (metres north–south, and the line it runs on) */
    train: () => ({ x: train.position.x, z: train.position.z }),
    /** keep the sky centred on the camera */
    follow(eye: T.Vector3) { sky.centre(eye); },
    /** keep the sun's shadows around you: their map covers 54 m, so it moves (and is drawn again) when you have walked
     *  15 m from its middle, in 8 m steps */
    focus(x: number, z: number) {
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
    photos(values: readonly (string | null)[], changed: () => void) {
      photoMaterials.forEach((surface, i) => {
        const url = values[i] || null;
        if (url === photoUrls[i]) return;
        photoUrls[i] = url;
        const version = ++versions[i];
        surface.map?.dispose();
        surface.map = null;
        surface.color.copy(glass.color);
        surface.emissiveIntensity = .3;
        surface.needsUpdate = true;
        changed();
        if (!url || url.length > 140000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(url)) return;
        const image = new Image();
        image.onload = () => {
          if (disposed || version !== versions[i] || image.width < 1 || image.height < 1 || image.width * image.height > 1048576 || Math.max(image.width, image.height) > 2048) return;
          const map = new T.Texture(image);
          map.colorSpace = T.SRGBColorSpace;
          const aspect = image.width / image.height, ratio = .41 / .52;
          map.repeat.set(Math.min(1, ratio / aspect), Math.min(1, aspect / ratio));
          map.offset.set((1 - map.repeat.x) / 2, (1 - map.repeat.y) / 2);
          map.needsUpdate = true;
          surface.map = map;
          surface.color.setScalar(1);
          surface.emissiveIntensity = .1;
          surface.needsUpdate = true;
          changed();
        };
        image.src = url;
      });
    },
    dispose() {
      disposed = true;
      photoMaterials.forEach(surface => surface.map?.dispose());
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
