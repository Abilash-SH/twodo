const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),{strict:assert}=require('node:assert');
const exportsAudio={},contexts=[];
class Param {constructor(){this.value=0}setValueAtTime(v){this.value=v}setTargetAtTime(v){this.value=v}linearRampToValueAtTime(v){this.value=v}exponentialRampToValueAtTime(v){this.value=v}}
class Node {constructor(){this.gain=new Param();this.frequency=new Param();this.playbackRate=new Param();this.disconnected=0}connect(){}disconnect(){this.disconnected++}start(){this.started=true}stop(){this.stopped=true}}
class Context {constructor(){this.state='suspended';this.sampleRate=8000;this.currentTime=0;this.destination={};this.nodes=[];this.resumeCalls=0;contexts.push(this)}createGain(){const n=new Node();this.nodes.push(n);return n}createBiquadFilter(){return this.createGain()}createBufferSource(){return this.createGain()}createOscillator(){return this.createGain()}createBuffer(c,n){return {getChannelData:()=>new Float32Array(n)}}resume(){this.resumeCalls++;this.state='running';return this.defer||Promise.resolve()}suspend(){this.state='suspended';return Promise.resolve()}close(){this.state='closed';return Promise.resolve()}}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/courtyard/audio.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:exportsAudio,window:{AudioContext:Context}});
const flush=()=>new Promise(r=>setImmediate(r));
async function main(){
 let unavailable=0;const audio=exportsAudio.createWorldAudio(()=>unavailable++);audio.active(false);assert.equal(contexts.length,0,'no context/autoplay before explicit tap');
 assert(audio.enable(true));const ctx=contexts[0];assert.equal(ctx.resumeCalls,1,'iOS unlock happens synchronously inside tap, even with menu open');await flush();assert.equal(ctx.state,'suspended');
 audio.active(true);await flush();assert.equal(ctx.state,'running');assert.equal(ctx.nodes.filter(n=>n.started&&n.buffer).length,2,'two quiet locally-generated nature loops');
 audio.step(.45,false,0);assert.equal(ctx.nodes.filter(n=>n.started&&n.buffer).length,2);
 audio.step(.45,false,0);assert.equal(ctx.nodes.filter(n=>n.started&&n.buffer).length,3,'walk cadence follows actual travel');
 audio.step(0,false,0);audio.step(0,true,0);assert.equal(ctx.nodes.filter(n=>n.started&&n.buffer).length,3,'blocked/idle travel makes no footsteps');
 audio.step(.7,true,1);audio.step(.7,true,1);assert.equal(ctx.nodes.filter(n=>n.started&&n.buffer).length,4,'run cadence follows longer strides');
 audio.active(false);assert.equal(ctx.state,'suspended');assert(ctx.nodes.filter(n=>n.started&&n.buffer&&!n.loop).every(n=>n.stopped&&n.disconnected),'coverage stops and releases outstanding footsteps');
 audio.active(true);await flush();audio.step(.5,false,0);assert.equal(ctx.nodes.filter(n=>n.started&&n.buffer).length,4,'no old distance backlog');
 let finish;ctx.defer=new Promise(r=>finish=r);audio.enable(true);audio.enable(false);finish();await flush();assert.equal(ctx.state,'suspended','late resume cannot unmute after disabling');assert.equal(ctx.nodes[0].gain.value,0);
 audio.destroy();audio.destroy();assert.equal(ctx.state,'closed');assert(ctx.nodes.every(n=>n.disconnected));assert.equal(audio.enable(true),false);assert.equal(unavailable,0);
 const denied=exportsAudio.createWorldAudio(()=>unavailable++);denied.enable(true);const last=contexts.at(-1);await flush();last.defer=Promise.reject(Error('audio denied'));denied.active(false);denied.active(true);await flush();assert.equal(unavailable,1);assert.equal(last.nodes[0].gain.value,0);denied.destroy();
 console.log('PASS: no autoplay, tap unlock through closing menu, walk/run cadence, nature loops, pause, no backlog, late promises, denial and resource disposal.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
