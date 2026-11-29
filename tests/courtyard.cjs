/* Real collision/path regressions and encrypted presence protocol, independent of WebGL. */
const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
const { strict: assert } = require('node:assert');
const { webcrypto } = require('node:crypto');
function load(path, dependencies = {}, extras = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => { assert(name in dependencies, 'Unmocked dependency ' + name); return dependencies[name]; }, TextEncoder, TextDecoder, crypto: webcrypto, btoa, atob, Uint8Array, ...extras });
  return exports;
}
const state = load('src/lib/courtyard/state.ts');
const store = load('src/lib/store.ts', { './courtyard/state': state, './render': { scheduleRender() {} }, './util': { PALETTE: ['blue', 'pink'], REPEATS: {} } });
const points = [...Object.values(state.DESTINATIONS), ...Object.values(state.PLACES)];
for (const from of points) for (const to of points) {
  const route = state.route(from, to); assert(route.length, 'reachable world landmark');
  for (const p of route) assert(state.walkable(p.x, p.z));
  for (let i = 1; i < route.length; i++) for (let t = 0; t <= 10; t++) {
    const a = route[i - 1], b = route[i]; assert(state.walkable(a.x + (b.x - a.x) * t / 10, a.z + (b.z - a.z) * t / 10), 'no diagonal corner clipping');
  }
  let position = from;
  for (let elapsed = 0; route.length && elapsed < 90; elapsed += .25) {
    position = state.followRoute(position, route, 1.45 * .25);
  }
  assert.equal(route.length, 0, 'route reaches its destination at four render frames per second');
  assert(Math.hypot(position.x - to.x, position.z - to.z) < .31);
}
for (const [name, room] of Object.entries(state.ROOMS)) {
  const through = state.moveWithin({ x: (room.doorLeft + room.doorRight) / 2, z: room.front + .8 }, 0, -2);
  assert.equal(state.areaAt(through.x, through.z), name, 'can walk through the open doorway');
  const blocked = state.moveWithin({ x: room.minX + .4, z: room.front + .8 }, 0, -12);
  assert(blocked.z > room.front, 'cannot tunnel through the front wall');
  const back = state.moveWithin(through, 0, 2);
  assert.equal(state.areaAt(back.x, back.z), 'garden', 'can leave through the same opening');
}
assert.equal(state.route(state.SPAWN, { x: NaN, z: 0 }).length, 0);
// Two Moments pillars, one each, apart on the plaza: not walkable themselves, each with a place in front of it
assert.equal(state.MOMENTS_PILLARS.length, 2);
assert(Math.hypot(state.MOMENTS_PILLARS[0].x - state.MOMENTS_PILLARS[1].x, state.MOMENTS_PILLARS[0].z - state.MOMENTS_PILLARS[1].z) > 1.5);
for (const [p, place] of [[state.MOMENTS_PILLARS[0], state.PLACES.pillarA], [state.MOMENTS_PILLARS[1], state.PLACES.pillarB]]) {
  assert(!state.walkable(p.x, p.z) && state.walkable(place.x, place.z) && Math.hypot(place.x - p.x, place.z - p.z) < 1.2);
}
// The waterfront: the street to the water (under the railway, across the shore road), the promenade with its
// footbridge over the inlet, the bank path and the railway street are walkable, as are the south and east walks.
// The lake, the inlet, the blocks, the railway's piers and the streets elsewhere are not.
for (const [x, z] of [[-15, 2], [-40, 0], [-73.5, 0], [-85, 0], [-85, 37], [-85, 55], [-50, 32.4], [-20.5, 20], [-12, 12.9], [-18.9, -7], [5, 11], [11.8, -6], [11.8, 12.5]]) assert(state.walkable(x, z), `walkable at ${x},${z}`);
for (const [x, z] of [[-90.2, 2], [-50, 37], [-40, 15], [-73.5, 20], [state.WATERFRONT.rail, -5.5], [0, 14.2], [13, 0], [0, -8.6], [-9.5, -8.2], [-30, -8]]) assert(!state.walkable(x, z), `not walkable at ${x},${z}`);
assert.deepEqual(['lake', 'street', 'railway', 'inlet', 'south', 'east', 'plaza'],
  [state.outdoorAt(-85, 2), state.outdoorAt(-40, 0), state.outdoorAt(-15, 20), state.outdoorAt(-50, 32.4), state.outdoorAt(0, 11), state.outdoorAt(11, 0), state.outdoorAt(0, 0)]);
// The railway is continuous and clear: piers every 18 m at most, none on a crossing street, none on a walk's edge
const piers = state.RAIL_PIERS.map(p => p.z).sort((a, b) => a - b);
for (let i = 1; i < piers.length; i++) assert(piers[i] - piers[i - 1] <= 18.01 && piers[i] - piers[i - 1] > 4, 'piers spaced along the whole railway');
assert(piers[0] < -300 && piers[piers.length - 1] > 300);
for (const z of piers) assert(Math.abs(z) > 4.5 && !(z > 13.55 && z < 17.75), 'no pier on a street that crosses under the railway');
// Nothing built stands on a walk
for (const b of [...state.BUILDINGS, ...state.WEST_BUILDINGS]) for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
  const x = b.x - b.w / 2 + b.w * i / 8, z = b.z - b.d / 2 + b.d * j / 8;
  assert(!state.REGIONS.some(r => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ), `a building on a walk at ${x.toFixed(1)},${z.toFixed(1)}`);
}
// The sun follows the clock: midday is day, a November evening in India has its sunset near a quarter to six, nine is night.
const astronomy = load('src/lib/courtyard/astronomy.ts');
{
  const daylight = load('src/lib/courtyard/daylight.ts', { './astronomy': astronomy });
  const at = (h, m) => daylight.daylight(new Date(2026, 10, 28, h, m), 20);
  const noon = at(12, 30), sunset = at(17, 40), night = at(21, 0);
  assert(noon.day === 1 && noon.night === 0 && noon.elevation > 40);
  assert(sunset.golden > .5 && Math.abs(sunset.elevation) < 4, sunset.elevation);
  assert(night.night === 1 && night.day === 0 && night.elevation < -20);
  for (const d of [noon, sunset, night]) for (const c of [d.zenith, d.horizon, d.glow, d.sunColor]) assert(/^#[0-9a-f]{6}$/.test(c), c);
  assert(Math.abs(Math.hypot(...sunset.sun) - 1) < 1e-9, 'the sun is a direction');
  assert(daylight.daylight(new Date(2026, 5, 21, 12, 18), -25).elevation < daylight.daylight(new Date(2026, 5, 21, 12, 18), 20).elevation, 'June is winter in the south');
  // The moon is the real one. Its place among the stars and its phase match an ephemeris (PyEphem) to a few
  // hundredths of a degree; the eclipses of 2026 fall on its new and full moons.
  const rad = Math.PI / 180;
  for (const [when, ra, dec, lit] of [['2026-11-28T15:30:00Z', 125.239, 21.388, .7796], ['2026-12-17T06:00:00Z', 354.702, .766, .5025], ['2026-05-20T18:00:00Z', 117.301, 24.36, .2145]]) {
    const jd = astronomy.julianDay(new Date(when)), t = (jd - 2451545) / 36525, m = astronomy.moonEcliptic(jd), e = (23.4392911 - .0130042 * t) * rad;
    const l = m.lambda * rad, b = m.beta * rad;
    const ra2 = (Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)) / rad + 360) % 360;
    const dec2 = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l)) / rad;
    assert(Math.abs(((ra2 - ra + 540) % 360 - 180) * Math.cos(dec * rad)) < .2 && Math.abs(dec2 - dec) < .2, `moon position ${when}`);
    assert(Math.abs(astronomy.skyAt(new Date(when), 0, 20).moon.illumination - lit) < .01, `moon phase ${when}`);
  }
  for (const [when, full] of [['2026-02-17T12:01:00Z', false], ['2026-03-03T11:38:00Z', true], ['2026-08-12T17:37:00Z', false], ['2026-08-28T04:18:00Z', true]]) {
    const lit = astronomy.skyAt(new Date(when), 0, 20).moon.illumination;
    assert(full ? lit > .995 : lit < .005, `eclipse ${when}: ${lit}`);
  }
  // On the sky's clock (an evening in India): the full moon of 24 November rises in the east-northeast as the sun
  // sets and is near the top of the sky at midnight; a waxing crescent hangs in the west after sunset.
  const timezone = process.env.TZ;
  process.env.TZ = 'Asia/Kolkata';
  const sky = (y, mo, d, h, mi) => daylight.daylight(new Date(y, mo, d, h, mi), 20);
  const rising = sky(2026, 10, 24, 17, 45), midnight = sky(2026, 10, 25, 0, 0), crescent = sky(2026, 4, 20, 19, 30);
  assert(Math.abs(rising.moon.elevation) < 6 && rising.moon.azimuth > 50 && rising.moon.azimuth < 80 && rising.moon.illumination > .99, 'full moon rising at sunset');
  assert(midnight.moon.elevation > 75, 'full moon high at midnight');
  assert(crescent.moon.elevation > 35 && crescent.moon.azimuth > 270 && crescent.moon.azimuth < 300 && crescent.moon.waxing && crescent.moon.illumination < .25, 'crescent in the west');
  assert(Math.abs(Math.hypot(...rising.moon.dir) - 1) < 1e-9, 'the moon is a direction');
  // Polaris stands at the latitude, whatever the hour
  for (const h of [0, 6, 18]) assert(Math.abs(astronomy.starAt(37.95, 89.264, sky(2026, 10, 28, h, 0).sidereal, 20).elevation - 20) < 1, 'Polaris');
  process.env.TZ = timezone;
  if (timezone === undefined) delete process.env.TZ;
}
const pose = { v: 1, session: '0123456789abcdef', seq: 1, t: 100000, x: 0, z: 5, yaw: 0, mode: 'idle' };
assert(state.cleanPose(pose));
assert(store.cleanRecord(pose, 'courtyard'));
assert.equal(store.cleanRecord({ ...pose, kind: 'courtyard', id: 'presence' }), null, 'poses never become saved/synced records');
for (const bad of [{ x: Infinity }, { x: -7.65, z: -4.5 }, { x: .2, z: -.6 }, { yaw: 20 }, { seq: 0 }, { session: '../a' }, { mode: 'dance' }, { mode: 'sit' }, { t: '100' }]) assert.equal(state.cleanPose({ ...pose, ...bad }), null);
assert.equal(state.cleanPose({ ...pose, ...state.DESTINATIONS.villa, mode: 'wave', gesture: 'clap' }).gesture, 'clap');
assert(state.cleanPose({ ...pose, ...state.DESTINATIONS.lake }), 'a pose on the promenade');
assert.equal(state.cleanPose({ ...pose, x: -95, z: 2 }), null, 'never in the lake');
assert.equal(state.cleanPose({ ...pose, mode: 'wave', gesture: 'unrecognized' }).gesture, undefined);
assert.equal(state.cleanPose({ ...pose, gesture: 'cheer' }).gesture, undefined);
// the new reactions and the together ones travel as gestures; an older app drops them and shows a plain wave
for (const g of ['kiss', 'heart', 'laugh', 'dance', 'thumbs', 'shy', 'rose', 'hug', 'highfive', 'hands', 'slowdance', 'stargaze']) assert.equal(state.cleanPose({ ...pose, mode: 'wave', gesture: g }).gesture, g);
// running travels as an optional pace on a walk, and is dropped anywhere else
assert.equal(state.cleanPose({ ...pose, mode: 'walk', pace: 'run' }).pace, 'run');
for (const odd of [{ mode: 'idle', pace: 'run' }, { mode: 'walk', pace: 'sprint' }, { mode: 'walk', pace: 1 }]) assert.equal(state.cleanPose({ ...pose, ...odd }).pace, undefined);
assert(state.cleanPose({ ...pose, ...state.SEATS[0], mode: 'sit' }));
assert(!('secret' in state.cleanPose({ ...pose, secret: 'never retained' })));
assert.equal(state.cleanEnvelope({ u: 1, d: 'A'.repeat(1025) }), null);
assert.equal(store.cleanRecord({ u: 1, d: 'A'.repeat(1025) }, 'courtyard-envelope'), null);

async function main() {
  const crypt = load('src/lib/crypto.ts');
  const key = await webcrypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  let now = 100000, stream, timer, block = null, writes = [], peer = [], statuses = [];
  const timers = new Set();
  const fakeDate = class extends Date { static now() { return now; } };
  let current = { x: 0, z: 5, yaw: 0, mode: 'idle' };
  const network = { async dbReq(path, options) { writes.push({ path, options }); if (block) await block; return options.body; } };
  const live = { open(options) { stream = options; return options; }, close(s) { if (s) s.closed = true; } };
  const pendingCrypto = new Set();
  const track = fn => (...args) => {
    const task = fn(...args).finally(() => pendingCrypto.delete(task));
    pendingCrypto.add(task);
    return task;
  };
  const presence = load('src/lib/courtyard/presence.ts', {
    '../crypto': { ...crypt, encryptObj: track(crypt.encryptObj), decryptObj: track(crypt.decryptObj) }, '../firebase': network, '../live': { Live: live }, '../store': store, './state': state,
  }, { Date: fakeDate, document: { hidden: false }, navigator: { onLine: true }, AbortController,
    setInterval(fn) { timer = fn; return fn; }, clearInterval() { timer = null; }, setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout(fn) { timers.delete(fn); } });
  const session = presence.joinWorld({ space: 'a'.repeat(40), uid: 'alice', peer: 'deiva', key, pose: () => current, partner: p => peer.push(p), status: s => statuses.push(s) });
  const settle = async () => {
    while (pendingCrypto.size) await Promise.allSettled([...pendingCrypto]);
    await new Promise(resolve => setImmediate(resolve));
  };
  await settle(); assert.equal(writes.length, 1);
  assert(!JSON.stringify(writes[0].options.body).includes('"x"'), 'only ciphertext goes to Firebase');
  assert.equal(writes[0].options.body.u['.sv'], 'timestamp');
  const decrypted = await crypt.decryptObj(key, writes[0].options.body.d); assert.equal(decrypted.x, 0); assert.equal(decrypted.z, 5);
  stream.on('put', { path: '/', data: null }); await settle(); assert.equal(statuses.at(-1), 'live');
  const receive = async (p, stamp = now) => { stream.on('put', { path: '/', data: { u: stamp, d: await crypt.encryptObj(key, p) } }); await settle(); };
  await receive(pose); assert.equal(peer.at(-1).seq, 1);
  await receive({ ...pose, seq: 2, x: 1 }, now + 1); assert.equal(peer.at(-1).x, 1);
  await receive({ ...pose, seq: 1, x: 2 }, now + 2); assert.equal(peer.at(-1).x, 1, 'stale sequence never replays');
  await receive({ ...pose, seq: 3, x: Infinity }, now + 3); assert.equal(peer.at(-1).x, 1, 'invalid coordinates ignored');
  await receive({ ...pose, seq: 4, x: 1.2 }, now + 400);
  await receive({ ...pose, seq: 5, x: 1.4 }, now + 300);
  assert.equal(peer.at(-1).seq, 5, 'a newer pose sequence wins even when an older aborted request committed later on the server');
  for (let i = 0; i < 10; i++) { now += 200; timer(); await settle(); } assert.equal(writes.length, 1, 'resting heartbeats are not per frame');
  now += 1000; timer(); await settle(); assert.equal(writes.length, 2);
  let release; block = new Promise(resolve => { release = resolve; });
  current = { ...current, x: 1 }; now += 200; timer(); await settle(); const before = writes.length;
  for (let i = 0; i < 5; i++) { current = { ...current, x: 1 + i * .1 }; now += 200; timer(); }
  await settle(); assert.equal(writes.length, before, 'one in-flight write, no queue of old motion');
  release(); block = null; await settle(); now += 200; timer(); await settle(); assert.equal((await crypt.decryptObj(key, writes.at(-1).options.body.d)).x, 1.4, 'next write coalesces to the newest position');
  current = { ...current, mode: 'wave', gesture: 'cheer' };
  session.publish(); await settle();
  assert.equal((await crypt.decryptObj(key, writes.at(-1).options.body.d)).gesture, 'cheer', 'tap publishes without a render or a heartbeat');
  now += state.LEASE_MS + 1; timer(); await settle(); assert.equal(peer.at(-1), null, 'sleeping partner expires');
  stream.onDown(); assert.equal(statuses.at(-1), 'connecting'); assert.equal(peer.at(-1), null);
  session.close(); assert.equal(timer, null); assert.equal(stream.closed, true); assert.equal(timers.size, 0);
  const count = writes.length;
  const rejected = presence.joinWorld({ space: '../outside', uid: 'alice', peer: 'deiva', key, pose: () => current, partner() {}, status: s => statuses.push(s) });
  assert.equal(statuses.at(-1), 'unavailable'); await settle(); assert.equal(writes.length, count); rejected.close();
  let unavailable = true;
  network.dbReq = async () => { if (unavailable) throw new Error('Temporary write failure'); };
  const stopRecovering = presence.joinWorld({ space: 'a'.repeat(40), uid: 'alice', peer: 'deiva', key, pose: () => current, partner() {}, status: s => statuses.push(s) });
  stream.on('put', { path: '/', data: null });
  await settle(); assert.equal(statuses.at(-1), 'connecting');
  unavailable = false; now += 600; timer(); await settle();
  assert.equal(statuses.at(-1), 'live', 'write recovery works while the receive stream is quiet');
  stopRecovering.close();
  network.dbReq = async () => { const e = new Error('denied'); e.status = 403; throw e; };
  const stopDenied = presence.joinWorld({ space: 'a'.repeat(40), uid: 'alice', peer: 'deiva', key, pose: () => current, partner() {}, status: s => statuses.push(s) });
  await settle(); assert.equal(statuses.at(-1), 'unavailable'); assert.equal(stream.closed, true); stopDenied.close();
  console.log('PASS: indoor routes and thresholds, walls, gesture bounds, ciphertext, sequencing, heartbeat, coalescing, cleanup.');
}
async function faces() {
  const three = await import('three');
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const skeleton = await import('three/examples/jsm/utils/SkeletonUtils.js');
  // GLTFLoader can decode the skin and morph geometry in Node. Pixels are checked in the browser.
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  const loadModel = async path => {
    const bytes = fs.readFileSync(`public/${path}`);
    return (await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')).scene;
  };
  const mocap = load('src/lib/mocap.ts', { three });
  const canvas = { getContext: () => ({
    createRadialGradient: () => ({ addColorStop() {} }), fillRect() {},
  }) };
  const peopleLight = load('src/lib/courtyard/people-light.ts', { three });
  const { loadActor } = load('src/lib/courtyard/actor.ts', {
    three, 'three/examples/jsm/utils/SkeletonUtils.js': skeleton,
    '../config': { asset: path => path },
    '../mocap': mocap, '../people3d': { model: loadModel, prepare: root => root }, './people-light': peopleLight, './state': state,
  }, {
    document: { createElement: () => canvas },
    fetch: async path => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(`public/${path}`, 'utf8')) }),
  });
  const signal = new AbortController().signal;
  const looks = [['f07', 'explore'], ['m17', 'explore'], ['f15', 'explore'], ['m18', 'explore'],
    ['f15', 'stylized'], ['m18', 'stylized']];
  for (const [id, variant] of looks) {
    const original = `people/${id}.glb`, refined = `people/${variant}/${id}.glb`;
    const gender = id[0];
    const actor = await loadActor(['bad-import.glb', refined, original], gender, signal);
    const face = actor.holder.getObjectByName('TwodoFace');
    actor.mode('run', false); actor.update(.2, false); actor.mode('idle', false); // a run cycle plays (and blends back)
    {
      // sitting is a recorded sitting pose: the pelvis rests on a seat at the benches' height (0.495 m), the feet on the
      // ground; on a clap the hands really meet (palms touching)
      const bone = re => { let found = null; actor.holder.traverse(o => { if (!found && o.isBone && re.test(o.name)) found = o; }); return found; };
      const hips = bone(/Pelvis$/), feet = [bone(/L_?Foot$/), bone(/R_?Foot$/)], hands = [bone(/L_?Hand$/), bone(/R_?Hand$/)];
      const at = o => { actor.holder.updateMatrixWorld(true); return o.getWorldPosition(new three.Vector3()); };
      actor.mode('sit', false); for (let i = 0; i < 20; i++) actor.update(.05, false);
      const pelvis = at(hips).y, soles = Math.min(...feet.map(f => at(f).y));
      assert(pelvis > .55 && pelvis < .62, `${id} sits on the seat: pelvis at ${pelvis}`);
      assert(soles < .14, `${id} has their feet on the ground: ${soles}`);
      actor.mode('idle', false); for (let i = 0; i < 20; i++) actor.update(.05, false);
      actor.mode('wave', false, 'clap');
      let closest = 9;
      for (let t = 0; t < 2.4; t += .025) { actor.update(.025, false); closest = Math.min(closest, at(hands[0]).distanceTo(at(hands[1]))); }
      assert(closest < .09, `${id}'s hands meet on a clap: ${closest}`);
      actor.mode('idle', false); for (let i = 0; i < 20; i++) actor.update(.05, false);
      // the drawn reactions run on the body (here with itself as the partner); looking at the stars lies you down
      actor.together('lead', actor);
      for (const g of ['kiss', 'heart', 'thumbs', 'shy', 'rose', 'hug', 'highfive', 'hands', 'slowdance']) {
        actor.mode('wave', false, g); for (let i = 0; i < 12; i++) actor.update(.1, false);
        actor.mode('idle', false); actor.update(.5, false);
      }
      actor.mode('wave', false, 'stargaze'); for (let i = 0; i < 10; i++) actor.update(.1, false);
      assert(at(actor.head).y < .45, `${id} lies back to look at the stars: head at ${at(actor.head).y}`);
      actor.mode('idle', false); actor.update(.1, false);
      assert(at(actor.head).y > 1.3, `${id} stands up again`);
    }
    assert(face?.isSkinnedMesh, 'the new face uses the humanoid skin');
    assert(face.skeleton.bones.includes(actor.head), 'both the face and camera use the same head bone');
    for (const attr of Object.values(face.geometry.attributes)) {
      assert.equal(attr.count, face.geometry.attributes.position.count, 'vertex attributes match the subdivided mesh');
    }
    const weights = face.geometry.getAttribute('skinWeight');
    for (let i = 0; i < weights.count; i++) {
      assert(Math.abs(weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i) - 1) < .001);
    }
    const peaks = [];
    for (const gesture of state.GESTURES) {
      // gestures play at the recording's own speed: the smile peaks a fifth of the way in, after the fade-in
      actor.mode('wave', false, gesture);
      for (let i = 0; i < 4; i++) actor.update(.05 + .22 * state.GESTURE_SECONDS[gesture] / 4, false);
      peaks.push([...face.morphTargetInfluences]);
      actor.mode('idle', false);
      actor.update(.5, false);
      assert(face.morphTargetInfluences.every(weight => Math.abs(weight) < .001), 'reaction settles to neutral');
    }
    assert(peaks[0][0] > .3 && peaks[1][0] > peaks[0][0] && peaks[2][1] > .5, 'wave, clap and cheer use distinct faces');
    actor.mode('walk', false);
    actor.update(.4, false);
    actor.mode('wave', false, 'cheer');
    actor.update(.34, false);
    actor.mode('wave', true, 'cheer');
    actor.update(.34, true);
    assert(face.morphTargetInfluences.every(weight => Math.abs(weight) < .001), 'Reduce Motion keeps the neutral face');
    // after dark the people get their own light, on their own materials only
    let lit = 0;
    actor.holder.traverse(o => { if (o.isMesh) for (const m of [o.material].flat()) { if (m.isMeshStandardMaterial) { assert.equal(m.customProgramCacheKey(), 'twodo-person-light'); lit++; } } });
    assert(lit > 0, 'a person is lit at night');
    if (id === 'f15' || id === 'm18') {
      // the couple looks' accessories ride on a bone, so they move with the body and never need skinning
      const worn = id === 'f15' ? ['TwodoWatchL', 'TwodoChain', 'TwodoHoopL', 'TwodoHoopR'] : ['TwodoWatchL', 'TwodoChain'];
      for (const name of worn) {
        const piece = actor.holder.getObjectByName(name);
        let meshes = 0;
        piece?.traverse(o => { if (o.isMesh && !o.isSkinnedMesh) meshes++; });
        assert(meshes > 0 && piece.parent?.isBone, `${id} wears ${name} on a bone`);
      }
    }
    actor.destroy();
    const imported = await loadActor([original, refined], gender, signal);
    assert(!imported.holder.getObjectByName('TwodoFace'), 'a working imported rig has priority');
    imported.destroy();
    const fallback = await loadActor(['missing-prototype.glb', original], gender, signal);
    assert(!fallback.holder.getObjectByName('TwodoFace'), 'an unavailable prototype falls back to the selected rig');
    fallback.destroy();
  }
console.log('PASS: facial skin weights, all six faces, three expressions, neutral/reduced motion, import priority, fallback and the couple looks\' accessories.');
}
main().then(faces).catch(error => { console.error(error); process.exitCode = 1; });
