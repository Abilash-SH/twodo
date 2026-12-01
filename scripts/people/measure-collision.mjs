import fs from 'node:fs';
import { createHash } from 'node:crypto';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1});
const result={method:'actual skinned vertices in holder coordinates; 120 Hz; all embedded basic clips; radial envelope around holder origin',margin:0.035,models:{}};
for(const sex of ['male','female']){
 const path=`public/characters/meshy/${sex}.glb`, bytes=fs.readFileSync(path);
 const g=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
 const root=g.scene, mixer=new T.AnimationMixer(root), v=new T.Vector3();
 const meshes=[];root.traverse(n=>{if(n.isMesh)meshes.push(n)});
 const clips={};let maximum=0;
 for(const name of ['Idle','Walking','Running']){
  const clip=g.animations.find(c=>c.name===name);if(!clip)throw Error('missing '+name);
  mixer.stopAllAction();const action=mixer.clipAction(clip).reset().play();let radius=0,extreme=null;
  const count=Math.ceil(clip.duration*120);
  for(let i=0;i<=count;i++){
   action.time=Math.min(clip.duration-1e-7,i/120);mixer.update(0);root.updateMatrixWorld(true);
   for(const mesh of meshes){if(mesh.isSkinnedMesh)mesh.skeleton.update();
    for(let j=0;j<mesh.geometry.attributes.position.count;j++){
     mesh.getVertexPosition(j,v).applyMatrix4(mesh.matrixWorld);
     const r=Math.hypot(v.x,v.z);if(r>radius){radius=r;extreme={t:action.time,vertex:j,mesh:mesh.name,x:v.x,y:v.y,z:v.z};}
    }
   }
  }
  clips[name]={duration:clip.duration,samples:count+1,maximumXZ:radius,extreme};maximum=Math.max(maximum,radius);
 }
 result.models[sex]={sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,clips,idleRadius:Math.ceil((clips.Idle.maximumXZ+result.margin)*100)/100,radius:Math.ceil((maximum+result.margin)*100)/100};
 console.log(sex,result.models[sex].radius,JSON.stringify(clips));
}
fs.writeFileSync(process.argv[2] || 'docs/character-collision-radii.json',JSON.stringify(result,null,2)+'\n');
