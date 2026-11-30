/* Clock safety and actual GPU-light budget, independent of a browser. */
const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
const { strict: assert } = require('node:assert');
function load(file, dependencies = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
    { exports, require: name => { assert(name in dependencies, name); return dependencies[name]; } });
  return exports;
}
const traffic = load('src/lib/courtyard/traffic.ts');
for (let t = -46000; t <= 92000; t += 100) {
  const s = traffic.trafficAt(t);
  assert(!(s.ew !== 'red' && s.ns !== 'red'), 'conflicting traffic never has right of way');
  assert(s.next > 0 && s.next <= 18000);
  assert.equal(s.crossing, s.ns === 'green' ? 'walk' : 'wait');
}
for (const [time, ew, ns] of [[0,'green','red'],[18000,'amber','red'],[21000,'red','red'],[23000,'red','green'],[41000,'red','amber'],[44000,'red','red'],[46000,'green','red']]) {
  const s = traffic.trafficAt(time); assert.equal(s.ew, ew); assert.equal(s.ns, ns);
}
assert.equal(traffic.trafficAt(NaN).ew, 'red');
(async () => {
  const three = await import('three');
  const plan = load('src/lib/courtyard/building-plan.ts');
  const state = load('src/lib/courtyard/state.ts', { './building-plan': plan, './traffic': traffic });
  const api = load('src/lib/courtyard/street-lights.ts', { three, './state': state });
  assert(api.LAMP_HEIGHT >= 5.5);
  const scene = new three.Scene(), rig = api.streetLighting(scene, new three.Color('#ffdfa6'));
  const lights = scene.children.filter(n => n.isSpotLight);
  assert.equal(lights.length, 3, 'fixed GPU light budget');
  rig.follow(0, 5.4); rig.night(1);
  assert(lights.every(l => l.intensity > 0 && l.distance > 15 && !l.castShadow));
  assert(lights.every(l => l.position.y > 5 && l.target.position.y <= 0), 'real cones point down from their lamp heads');
  rig.night(0); assert(lights.every(l => l.intensity === 0), 'no street-light power during the day');
  rig.follow(-85, 20); rig.night(1); assert(api.nearestLamps(-85,20).length <= 3);
  rig.dispose(); assert.equal(scene.children.length, 0, 'lights and targets released');
  console.log('PASS: safe 46-second traffic cycle, all-red clearance, tall lamps, three real light cones, day-off and cleanup.');
})().catch(e => { console.error(e); process.exitCode = 1; });
