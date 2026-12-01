/* Dynamic character geometry, routing and measured-asset regressions; no network mocks. */
const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
const { strict: assert } = require('node:assert'), { createHash } = require('node:crypto');
function load(path, dependencies = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => { assert(name in dependencies, name); return dependencies[name]; } });
  return exports;
}
const state = load('src/lib/courtyard/state.ts', { './building-plan': load('src/lib/courtyard/building-plan.ts'), './traffic': load('src/lib/courtyard/traffic.ts') });
const collision = load('src/lib/courtyard/collision.ts', { './state': state });
const { CHARACTER_RADII: radii } = load('src/lib/courtyard/character-radii.ts');
const report = JSON.parse(fs.readFileSync('docs/character-collision-radii.json'));
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
for (const [model, r] of Object.entries(radii)) {
  const bytes = fs.readFileSync(`public/characters/meshy/${model}.glb`), m = report.models[model];
  assert.equal(createHash('sha256').update(bytes).digest('hex'), m.sha256);
  assert.equal(bytes.length,m.bytes); assert.equal(r,m.radius);
  assert.equal(m.idleRadius,Math.ceil((m.clips.Idle.maximumXZ+report.margin)*100)/100);
  for(const c of Object.values(m.clips)) assert(r>=c.maximumXZ+.035);
}
for (const a of Object.keys(radii)) for (const b of Object.keys(radii)) {
  const radius = radii[a]+radii[b], obstacle={x:0,z:3,radius};
  // A long/coalesced frame cannot tunnel. Glancing contact makes tangible sideways progress.
  const retreat=collision.moveWithPartner({x:-4,z:3},-.5,0,obstacle);assert(retreat.x<-4.49,'movement away from partner remains free');
  let p={x:-4,z:3};p=collision.moveWithPartner(p,8,0,obstacle);
  assert(distance(p,obstacle)>=radius-1e-5);assert(p.x<0);
  p={x:-radius,z:2.8};const start={...p};
  for(let i=0;i<40;i++) {p=collision.moveWithPartner(p,.04,.035,obstacle);assert(distance(p,obstacle)>=radius-1e-5);assert(state.walkable(p.x,p.z));}
  assert(distance(start,p)>.4,'contact slides instead of freezing');
  // Exact coincidence and ordinary overlap recover at <=10cm/frame, monotonically.
  for(const initial of [{x:0,z:3},{x:.05,z:3}]) {
    p=initial;
    for(let i=0;i<100;i++) {const q=collision.recoverOverlap(p,obstacle,.045,0);assert(distance(p,q)<=.045001);assert(distance(q,obstacle)>=distance(p,obstacle)-1e-6);p=q;}
    assert(distance(p,obstacle)>=radius-1e-5);
  }
  // Independent projection never mutates target, including valid crossing/teleport poses.
  const self={x:0,z:3}, previous={x:3,z:3};
  for(const target of [{x:0,z:3},{x:.1,z:3},{x:-.7,z:3},{x:4,z:3}]) {
    const original=JSON.stringify(target),q=collision.renderedPeer(target,self,radius,previous);
    assert(q);assert(distance(q,self)>=radius-1e-5);assert(state.walkable(q.x,q.z));assert.equal(JSON.stringify(target),original);
  }
  const escapeRoute=state.route({x:0,z:3},{x:5,z:3},{...obstacle,radius:radius+.04});
  assert(escapeRoute.length,'routes can escape a newly overlapping start');
  const plain=JSON.stringify(state.route({x:-5,z:3},{x:5,z:3}));
  const path=state.route({x:-5,z:3},{x:5,z:3},{...obstacle,radius:radius+.04});
  assert(path.length);let at={x:-5,z:3};
  for(const q of path){assert(state.outsideSegment(at,q,{...obstacle,radius:radius+.04}));at=q;}
  assert.equal(JSON.stringify(state.route({x:-5,z:3},{x:5,z:3})),plain,'dynamic grid is temporary');
  for(const centre of [{x:4.2,z:5.1},{x:11.7,z:3},{x:-85.4,z:1.6}]) {
    const block={...centre,radius:radius+.04}, candidates=collision.standOffs({x:0,z:5.4},block);
    assert(candidates.length);assert(candidates.every(q=>state.walkable(q.x,q.z)&&distance(q,centre)>=radius+.15));
  }
}
// Wall-constrained escape: no teleport, no invalid ground, no overlap deepening.
for(const centre of [{x:11.8,z:3},{x:-85.4,z:1.6}]) {
 let p={...centre};const obstacle={...centre,radius:1.43};
 for(let i=0;i<80;i++){const q=collision.recoverOverlap(p,obstacle,.05,1);assert(distance(q,p)<=.05001);assert(state.walkable(q.x,q.z));assert(distance(q,centre)>=distance(p,centre)-1e-6);p=q;}
 assert(distance(p,centre)>=1.43-1e-5);
}
// Coalesced wall/partner contact: every accepted axis stays outside the disc.
for(let n=0;n<120;n++) {
 const centre={x:10.9,z:3,radius:1.43};let p={x:9.4,z:3};
 for(let i=0;i<30;i++) {p=collision.moveWithPartner(p,Math.cos(n)*.2,Math.sin(n)*.2,centre);assert(distance(p,centre)>=1.43-1e-5);assert(state.walkable(p.x,p.z));}
}
// Spatial overlap is not a reason to reject a valid incoming pose.
assert(state.cleanPose({v:1,session:'1234567890abcdef',seq:1,t:1,x:0,z:3,yaw:0,mode:'idle'}));
console.log('PASS: measured GLBs, all model combinations, swept/tangent/wall movement, bounded recovery, temporary routes, stand-offs and drawn-peer separation.');
