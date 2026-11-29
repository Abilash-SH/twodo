/* Validate the shipped GLBs and exercise real Three.js geometry, LODs, room portals and disposal. */
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { strict: assert } = require('node:assert'), { createHash } = require('node:crypto');
const ts = require('typescript');
function load(file, dependencies) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => { assert(name in dependencies, name); return dependencies[name]; }, AbortController });
  return exports;
}
const state = load('src/lib/courtyard/state.ts', {});
(async () => {
  const T = await import('three'), { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const tracked = [];
  const manifest = JSON.parse(fs.readFileSync('public/city/buildings/manifest.json'));
  assert.equal(manifest.length, 8);
  for (const item of manifest) {
    const bytes = fs.readFileSync('public/city/buildings/' + item.file);
    assert.equal(bytes.length, item.bytes); assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256);
    const g = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
    assert(g.buffers.every(b => !b.uri), 'all geometry embedded, no runtime origins');
    assert((g.images || []).every(i => !i.uri && Number.isInteger(i.bufferView)), 'all textures embedded');
    const binary = bytes.subarray(28 + bytes.readUInt32LE(12));
    for (const mesh of g.meshes) for (const primitive of mesh.primitives) {
      const a = g.accessors[primitive.attributes.POSITION], view = g.bufferViews[a.bufferView], at = (view.byteOffset || 0) + (a.byteOffset || 0);
      const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < a.count; i++) for (let axis = 0; axis < 3; axis++) { const v = binary.readFloatLE(at + i * 12 + axis * 4); low[axis] = Math.min(low[axis], v); high[axis] = Math.max(high[axis], v); }
      assert.deepEqual(a.min, low, 'bounds match actual reduced vertices'); assert.deepEqual(a.max, high);
    }
    assert(!g.animations?.length && !g.skins?.length, 'static scenery only');
    assert(item.triangles <= (item.file.includes('-far') ? 30000 : 50000));
    assert(g.meshes.every(m => m.primitives.every(p => p.attributes.TEXCOORD_0 !== undefined)), 'preserved texture UVs');
  }
  let rejectFar = false;
  class Loader {
    async loadAsync(url) {
      if (rejectFar && url.endsWith('villa-far.glb')) throw Error('test missing asset');
      const bytes = fs.readFileSync(path.join('public', url)); const length = bytes.readUInt32LE(12);
      const g = JSON.parse(bytes.subarray(20, 20 + length));
      // Node has no image decoder; parse the actual shipped geometry with the actual GLTFLoader.
      delete g.images; delete g.textures; delete g.samplers; delete g.materials;
      g.meshes.forEach(m => m.primitives.forEach(p => delete p.material));
      const json = Buffer.from(JSON.stringify(g)); const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32); json.copy(padded);
      const bin = bytes.subarray(20 + length), header = Buffer.alloc(20);
      header.writeUInt32LE(0x46546c67); header.writeUInt32LE(2, 4); header.writeUInt32LE(20 + padded.length + bin.length, 8); header.writeUInt32LE(padded.length, 12); header.writeUInt32LE(0x4e4f534a, 16);
      const rebuilt = Buffer.concat([header, padded, bin]);
      const result = await new GLTFLoader().parseAsync(rebuilt.buffer.slice(rebuilt.byteOffset, rebuilt.byteOffset + rebuilt.length), '');
      result.scene.traverse(n => { if (n.isMesh) { const entry = { geometry: 0, material: 0 }; n.geometry.addEventListener('dispose', () => entry.geometry++); n.material.addEventListener('dispose', () => entry.material++); tracked.push(entry); } });
      return result;
    }
  }
  const api = load('src/lib/courtyard/buildings.ts', { three: T, 'three/examples/jsm/loaders/GLTFLoader.js': { GLTFLoader: Loader }, '../config': { asset: p => p }, './state': state });
  const scene = new T.Scene(), controller = await api.loadBuildings(scene, new AbortController().signal, 4);
  assert.equal(controller.count, api.buildingPlacements().length);
  const placements = api.buildingPlacements(), group = scene.getObjectByName('supplied-buildings');
  group.updateMatrixWorld(true);
  for (let i = 0; i < group.children.length; i++) {
    const root = group.children[i], p = placements[i], bounds = new T.Box3().setFromObject(root);
    assert(Math.abs(bounds.min.y) < .001, 'building rests on ground');
    assert(bounds.min.x >= p.x - p.w / 2 - .001 && bounds.max.x <= p.x + p.w / 2 + .001, 'fits collision width');
    assert(bounds.min.z >= p.z - p.d / 2 - .001 && bounds.max.z <= p.z + p.d / 2 + .001, 'fits collision depth');
    assert(bounds.max.y <= p.h + .001, 'fits camera height');
    const lod = root.children[0];
    if (p.room) lod.traverse(n => { if (n.isMesh && !n.geometry.groups.length) assert(!Array.isArray(n.material), 'a single-primitive shell must keep a single material to draw'); });
    const camera = new T.PerspectiveCamera(); camera.position.copy(root.position).add(new T.Vector3(0, 3, 150)); camera.updateMatrixWorld(); lod.update(camera);
    assert(!lod.levels[0].object.visible && lod.levels[1].object.visible, 'distant scenery uses light geometry');
  }
  controller.area('villa'); assert(!group.children[placements.findIndex(p => p.room === 'villa')].visible, 'occupied exterior hides');
  controller.area('garden'); assert(group.children.every(r => r.visible), 'exterior returns after exit');
  controller.dispose(); controller.dispose(); assert.equal(scene.children.length, 0);
  assert(tracked.every(x => x.geometry === 1 && x.material === 1), 'shared source resources disposed exactly once');
  tracked.length = 0; rejectFar = true;
  await assert.rejects(api.loadBuildings(scene, new AbortController().signal, 1), /test missing asset/);
  assert(tracked.every(x => x.geometry === 1 && x.material === 1), 'partial loading failure releases successful assets');
  tracked.length = 0; rejectFar = false; const abort = new AbortController(); abort.abort();
  await assert.rejects(api.loadBuildings(scene, abort.signal, 1));
  assert(tracked.every(x => x.geometry === 1 && x.material === 1), 'cancelled opening releases loaded assets');
  const shell = JSON.parse(fs.readFileSync('out/sw.js', 'utf8').match(/const SHELL = (\[[^;]+\]);/)[1]);
  assert(!shell.some(s => s.startsWith('city/')), 'buildings do not delay shell installation');
  // Exhausted optional cache must not turn a successful building download into a failed scene.
  const events = {}, cache = { match: async () => null, put: async () => { throw Error('quota exceeded'); } };
  vm.runInNewContext(fs.readFileSync('public/sw.js', 'utf8'), {
    self: { addEventListener: (name, fn) => { events[name] = fn; } },
    location: { origin: 'https://twodo.test' }, caches: { open: async () => cache }, URL, Request,
    fetch: async () => new Response('building bytes', { status: 200 }),
  });
  let response;
  events.fetch({ request: new Request('https://twodo.test/city/buildings/villa-near.glb'), respondWith: p => { response = p; } });
  assert.equal(await (await response).text(), 'building bytes', 'cache quota does not block rendering');
  console.log('PASS: eight local assets, budgets, UVs, fitted bounds, LODs, room visibility, cancellation, failure cleanup and lazy shell.');
})().catch(error => { console.error(error); process.exitCode = 1; });
