/* Exercise the real imperative scene loop with Three objects and a GPU-free renderer. */
const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),{strict:assert}=require('node:assert');
function load(path,deps={},globals={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:n=>{assert(n in deps,n);return deps[n]},AbortController,...globals});return exports;}
async function main(){
 const T=await import('three');
 const state=load('src/lib/courtyard/state.ts',{'./traffic':load('src/lib/courtyard/traffic.ts'),'./building-plan':load('src/lib/courtyard/building-plan.ts')});
 const collisions=load('src/lib/courtyard/collision.ts',{'./state':state}),radii=load('src/lib/courtyard/character-radii.ts');
 for(const reduce of [false,true]) for(const slot of [0,1]) {
  let now=0,raf=null,blockedMovement=false;const actors=[];let draws=0;
  const renderer={shadowMap:{},info:{reset(){},render:{calls:1,triangles:1}},setPixelRatio(){},setSize(){},dispose(){},getContext(){return {isContextLost:()=>true}}};
  const env={setDaylight(){},look:()=>({exposure:1,bloom:0,sky:'#aabbcc',phase:'Afternoon',fill:0}),traffic:()=>({ew:'red',ns:'green',crossing:'walk',next:1000}),train:()=>({x:0,z:0}),follow(){},focus(){},advance(){},loadBuildings:async()=>38,dispose(){}};
  const media={matches:reduce,addEventListener(){},removeEventListener(){}};
  const globals={document:{hidden:false,addEventListener(){},removeEventListener(){}},window:{setTimeout:()=>1,setInterval:()=>1},setTimeout:()=>1,clearTimeout(){},clearInterval(){},getComputedStyle:()=>({}),devicePixelRatio:1,performance:{now:()=>now},requestAnimationFrame:fn=>{raf=fn;return 1},cancelAnimationFrame:()=>{raf=null},IntersectionObserver:class {observe(){}disconnect(){}},matchMedia:()=>media};
  const scene=load('src/lib/courtyard/scene.ts',{'three':T,'../characters/model':{makeRenderer:()=>renderer},'../util':{reducedMotion:media},'./actor':{loadActor:async()=>{const holder=new T.Group(),head=new T.Object3D();holder.add(head);const a={holder,head,mode(){},speed(){},update(){},destroy(){},outfit:async()=>{}};actors.push(a);return a}},'./daylight':{daylight:()=>({elevation:30})},'./environment':{buildEnvironment:()=>env},'./post':{makeFinish:()=>({kind:'plain',setBloom(){},setSize(){},render(){draws++},dispose(){}}),onScreen:()=>''},'./state':state,'./collision':{...collisions,moveWithPartner:(p,...args)=>blockedMovement?p:collisions.moveWithPartner(p,...args)},'./character-radii':radii,'./audio':load('src/lib/courtyard/audio.ts',{}, {window:{}})},globals);
  const canvas={dataset:{},addEventListener(){},removeEventListener(){}};
  const world=scene.mountWorld(canvas,390,844,{slot,me:slot?'female':'male',partner:slot?'male':'female',report(){},failure(){assert.fail('scene failure')}});
  await new Promise(resolve=>setImmediate(resolve));
  const step=(n=1)=>{for(let i=0;i<n;i++){const fn=raf;raf=null;now+=33;if(fn)fn(now);}};
  step(30);assert(draws);const radius=1.43;
  const peer=(x,z,seq=1)=>{const raw={v:1,session:'1234567890abcdef',seq,t:1,x,z,yaw:0,mode:'walk',pace:'run'};const p=state.cleanPose(raw);assert(p);world.peer(p);return p};
  const check=()=>{const d=canvas.dataset;if(d.peerVisible==='true')assert(Math.hypot(+d.x-+d.peerX,+d.z-+d.peerZ)>=radius-.002,JSON.stringify(d));};
  world.find();for(let i=0;i<150;i++){step();check();}
  const findDistance=Math.hypot(+canvas.dataset.x-4.2,+canvas.dataset.z-5.1);
  assert(findDistance>=radius && findDistance<1.8,'Find reaches a useful safe stand-off: '+findDistance);
  const face=world.pose();assert(Math.abs(state.angleDelta(face.yaw,Math.atan2(4.2-face.x,5.1-face.z)))<.02,'Find faces partner on arrival');
  // Valid network target lands on us; projection protects every intermediate draw,
  // bounded local recovery never changes the original target object.
  world.active(false);world.active(true);
  const target=peer(+canvas.dataset.x,+canvas.dataset.z);const original=JSON.stringify(target);let last=world.pose();
  for(let i=0;i<70;i++){step();check();const p=world.pose();assert(Math.hypot(p.x-last.x,p.z-last.z)<=.10001);last=p;}
  assert.equal(JSON.stringify(target),original);assert.equal(+canvas.dataset.peerTargetX,+target.x.toFixed(3));
  // A peer walks through, then makes a long valid jump: safe in normal and Reduce Motion modes.
  for(const [x,z] of [[0,5.4],[-.7,5.4],[.7,5.4],[4.2,5.1],[-85.4,1.6]]){peer(x,z,2);for(let i=0;i<20;i++){step();check();}}
  world.peer(null);step(100);world.visit('lake');step(10);
  // Insert partner directly into an already planned segment and keep it there.
  const p=world.pose();peer(p.x-1.5,p.z,3);
  blockedMovement=true;world.visit('lake');const beforeReroute=+canvas.dataset.reroutes;
  step(17);assert.equal(+canvas.dataset.reroutes,beforeReroute,'no premature reroute before 0.6s');
  step(3);assert(+canvas.dataset.reroutes>beforeReroute,'blocked route replans after 0.6 seconds');
  for(let i=0;i<60;i++){step();check();}
  world.active(false);const count=draws;step(30);assert.equal(draws,count);world.destroy();
 }
 console.log('PASS: real scene Find, live/resting target transitions, rendered separation, bounded recovery, stuck reroute and cleanup in both slots/Reduce Motion.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
