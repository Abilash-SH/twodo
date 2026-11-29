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
const store = load('src/lib/store.ts', { './characters/outfits': load('src/lib/characters/outfits.ts'), './courtyard/state': state, './render': { scheduleRender() {} }, './util': { PALETTE: ['blue', 'pink'], REPEATS: {} } });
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
// Outfits ride on the profile: a known outfit is kept, anything else is dropped when read (never shown)
assert.equal(store.cleanPerson({ name: 'A', color: 'blue', outfit: 'navy' }, { name: 'Me', color: 'blue' }).outfit, 'navy');
for (const bad of ['plaid', '__proto__', 7, { id: 'navy' }, null]) assert.equal('outfit' in store.cleanPerson({ name: 'A', color: 'blue', outfit: bad }, { name: 'Me', color: 'blue' }), false, `outfit ${String(bad)} is dropped`);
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
async function models() {
  const three = await import('three');
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const skeleton = await import('three/examples/jsm/utils/SkeletonUtils.js');
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  const fixtures = {};
  for (const sex of ['male', 'female']) {
    const bytes = fs.readFileSync('public/characters/meshy/' + sex + '.glb');
    fixtures[sex] = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
    assert.deepEqual(fixtures[sex].animations.map(a => a.name).sort(), ['Idle', 'Running', 'Walking']);
  }
  const { loadCharacter } = load('src/lib/characters/model.ts', {
    three, 'three/examples/jsm/utils/SkeletonUtils.js': skeleton,
    'three/examples/jsm/loaders/GLTFLoader.js': { GLTFLoader: class {
      loadAsync(url) { return Promise.resolve(fixtures[url.includes('female') ? 'female' : 'male']); }
    } },
    '../config': { asset: path => path },
    './outfit-bases': load('src/lib/characters/outfit-bases.ts'), './outfits': load('src/lib/characters/outfits.ts'),
  });
  for (const sex of ['male','female']) {
    const a = await loadCharacter(sex, new AbortController().signal);
    const b = await loadCharacter(sex, new AbortController().signal);
    assert.notEqual(a.head, b.head, 'instances have independent skeletons');
    const head = () => { a.holder.updateMatrixWorld(true); return a.head.getWorldPosition(new three.Vector3()); };
    const standing = head();
    assert(a.height > 1.55 && a.height < 1.85, 'a person-sized figure');
    const floor = () => new three.Box3().setFromObject(a.holder, true).min.y;
    assert(Math.abs(floor()) < .04, 'stands on the ground from the first frame');
    assert(standing.y > a.height * .8, 'loaded standing upright (the idle, never the bind pose)');
    a.update(1.5, false);
    assert(head().distanceTo(standing) > .001, 'standing plays the supplied idle');
    assert(Math.abs(floor()) < .06, 'the idle keeps its feet on the ground');
    const untouched = b.head.quaternion.clone();
    a.mode('walk',false); a.update(.3,false);
    assert.deepEqual(b.head.quaternion.toArray(), untouched.toArray(), 'one mixer never animates the other');
    a.mode('run',false); a.update(.4,false);
    const running = head();
    assert(running.distanceTo(standing) > .005, 'supplied clip animates');
    a.mode('idle',false); a.update(.5,false);
    assert(head().y > a.height * .8 && Math.abs(floor()) < .06, 'back to standing after running');
    await a.outfit('navy'); await a.outfit('original'); // without its garment mask (not loadable here) it keeps its clothes
    a.mode('run',true); const still = head(); a.update(.2,true);
    assert(head().distanceTo(still) < .0001, 'Reduce Motion holds the figure still');
    a.destroy(); b.destroy();
  }
  console.log('PASS: both supplied models with their idle, ground alignment, independent rigs, walk/run, and still with Reduce Motion.');
}
main().then(models).catch(error => { console.error(error); process.exitCode = 1; });
