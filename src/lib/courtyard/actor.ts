import * as T from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { asset } from '../config';
import { bake, makeRig, parseMotion, type Motion } from '../mocap';
import { model, prepare } from '../people3d';
import { lightPerson } from './people-light';
import type { PoseMode, WorldGesture } from './state';

const EXPRESSION = { wave: [.42, .16], clap: [.60, .06], cheer: [.76, .68] } as const;

/** Mix the shape curves with the existing body clips, so crossfades restore the neutral face. */
function addExpression(clip: T.AnimationClip, face: T.Mesh | undefined, gesture: WorldGesture): void {
  if (!face?.morphTargetDictionary) return;
  const times = [0, .22, .63, 1].map(part => part * clip.duration);
  for (const [i, name] of ['twodoSmile', 'twodoBrighten'].entries()) {
    const morph = face.morphTargetDictionary[name];
    if (morph === undefined) continue;
    const peak = EXPRESSION[gesture][i];
    clip.tracks.push(new T.NumberKeyframeTrack(
      `${face.uuid}.morphTargetInfluences[${morph}]`, times, [0, peak, peak * .85, 0],
    ));
  }
}

/** what a person is doing: a pose, or running (a walk at RUN_SPEED, state.ts) */
export type ActorMode = PoseMode | 'run';
export interface Actor {
  holder: T.Group; head: T.Object3D;
  mode(next: ActorMode, reduced: boolean, gesture?: WorldGesture): void;
  update(dt: number, reduced: boolean): void;
  destroy(): void;
}
async function loadRig(urls: readonly string[], signal: AbortSignal) {
  for (const url of urls) {
    try {
      const root = clone(await model(url));
      signal.throwIfAborted();
      const rig = makeRig(root);
      if (rig) return { root, rig };
    } catch { signal.throwIfAborted(); }
  }
  throw new Error('The avatar has no supported human skeleton');
}

/** A soft dark ellipse under someone's feet: static shadows are drawn once, this follows them for free. */
function contactShadow(holder: T.Group) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const cx = c.getContext('2d')!;
  const gradient = cx.createRadialGradient(32, 32, 1, 32, 32, 31); gradient.addColorStop(0, 'rgba(0,0,0,.3)'); gradient.addColorStop(1, 'rgba(0,0,0,0)'); cx.fillStyle = gradient; cx.fillRect(0, 0, 64, 64);
  const texture = new T.CanvasTexture(c), geometry = new T.PlaneGeometry(.8 / holder.scale.x, .6 / holder.scale.x);
  const material = new T.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
  const shadow = new T.Mesh(geometry, material); shadow.rotation.x = -Math.PI / 2; shadow.position.y = .015 / holder.scale.x; holder.add(shadow);
  return () => { texture.dispose(); geometry.dispose(); material.dispose(); };
}
function ownMaterials(root: T.Object3D): T.Material[] {
  const owned: T.Material[] = [];
  root.traverse(o => { const mesh = o as T.Mesh; if (!mesh.isMesh) return;
    const copy = (m: T.Material) => { const c = m.clone(); lightPerson(c); owned.push(c); return c; };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(copy) : copy(mesh.material);
    mesh.castShadow = false; mesh.receiveShadow = true;
  });
  return owned;
}

export interface Resident { holder: T.Group; update(dt: number): void; destroy(): void }
/** Someone who lives in the city: one looping movement (taking a photo, dancing, clapping) on a fixed spot. */
export async function loadResident(url: string, gender: 'm' | 'f', clip: string, height: number, signal: AbortSignal): Promise<Resident> {
  const { root, rig } = await loadRig([url], signal);
  const owned = ownMaterials(root);
  try {
    signal.throwIfAborted(); prepare(root);
    const response = await fetch(asset(`people/motion/${gender}_${clip}.json`), { signal });
    if (!response.ok) throw new Error('A movement could not load');
    const motion = parseMotion(await response.json()); if (!motion) throw new Error('A movement was invalid');
    signal.throwIfAborted();
    root.rotation.y = -new T.Euler().setFromQuaternion(rig.face, 'YXZ').y;
    root.position.y = -(rig.hipsW.y - rig.hipsH);
    const holder = new T.Group(); holder.scale.setScalar(height / rig.height); holder.add(root);
    const unshadow = contactShadow(holder);
    const mixer = new T.AnimationMixer(root), action = mixer.clipAction(bake(motion, rig));
    action.setLoop(T.LoopRepeat, Infinity).play();
    mixer.update(Math.random() * action.getClip().duration);
    return {
      holder,
      update(dt) { mixer.update(dt); },
      destroy() { mixer.stopAllAction(); mixer.uncacheRoot(root); owned.forEach(m => m.dispose()); unshadow(); holder.removeFromParent(); },
    };
  } catch (error) { owned.forEach(m => m.dispose()); throw error; }
}

/** Materials are owned by this scene; shared cached model geometry and textures are never disposed here. */
export async function loadActor(urls: readonly string[], gender: 'm' | 'f', signal: AbortSignal): Promise<Actor> {
  const { root, rig } = await loadRig(urls, signal);
  const face = root.getObjectByName('TwodoFace') as T.Mesh | undefined;
  const owned = ownMaterials(root);
  try {
    signal.throwIfAborted(); prepare(root);
    const loadMotion = async (name: string) => {
      const response = await fetch(asset(`people/motion/${gender}_${name}.json`), { signal });
      if (!response.ok) throw new Error('A movement could not load');
      const motion = parseMotion(await response.json()); if (!motion) throw new Error('A movement was invalid'); return motion;
    };
    const motions = await Promise.all(['idle', 'walk', 'wave'].map(loadMotion));
    const additional = await Promise.all((['clap', 'cheer', 'run'] as const).map(async name => {
      try { return { name, motion: await loadMotion(name) }; }
      catch { return null; } // Cached rooms still work offline without these clips (running then plays the walk, faster).
    }));
    signal.throwIfAborted();
    root.rotation.y = -new T.Euler().setFromQuaternion(rig.face, 'YXZ').y;
    root.position.y = -(rig.hipsW.y - rig.hipsH);
    const holder = new T.Group(); holder.scale.setScalar(1.7 / rig.height); holder.add(root);
    // Static courtyard shadows are drawn once. A cheap contact shadow follows each moving person.
    const unshadow = contactShadow(holder);
    const mixer = new T.AnimationMixer(root), actions = new Map<ActorMode | WorldGesture, T.AnimationAction>();
    const idle = motions[0], sitQ = new Float32Array(idle.bones.length * 4 * 2), hips = new Float32Array([0, -.43, 0, 0, -.43, 0]);
    for (let f = 0; f < 2; f++) idle.bones.forEach((bone, i) => {
      const out = (f * idle.bones.length + i) * 4;
      if (bone === 'lUpLeg' || bone === 'rUpLeg') new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2).toArray(sitQ, out);
      else if (/^[lr](Leg|Foot|Toe)$/.test(bone)) new T.Quaternion().toArray(sitQ, out);
      else sitQ.set(idle.q.subarray(i * 4, i * 4 + 4), out);
    });
    const seated: Motion = { ...idle, name: 'sit', frames: 2, fps: 1, loop: true, q: sitQ, hips };
    function add(name: ActorMode | WorldGesture, motion: Motion): void {
      const clip = bake(motion, rig);
      if (name === 'wave' || name === 'clap' || name === 'cheer') addExpression(clip, face, name);
      const action = mixer.clipAction(clip); actions.set(name, action);
      if (name === 'wave' || name === 'clap' || name === 'cheer') {
        action.setLoop(T.LoopOnce, 1);
        action.clampWhenFinished = true;
        action.setEffectiveTimeScale(action.getClip().duration / 1.3);
      }
      // the feet keep pace with the ground: 1.45 m/s walking, 3 m/s running (WALK_SPEED, RUN_SPEED in state.ts)
      if (name === 'walk' || name === 'run') action.setEffectiveTimeScale((name === 'run' ? 3 : 1.45) / Math.max(.1, motion.speed * rig.hipsH * holder.scale.x));
    }
    add('idle', motions[0]); add('walk', motions[1]); add('wave', motions[2]); add('sit', seated);
    for (const item of additional) if (item) add(item.name, item.motion);
    if (!actions.has('run')) add('run', motions[1]);
    let current: T.AnimationAction | null = null, currentMode: ActorMode | WorldGesture | null = null;
    const actor: Actor = {
      holder, head: rig.bone.get('head')!,
      mode(next, reduced, gesture) {
        const name = reduced && next !== 'sit' ? 'idle' : next === 'wave' && gesture && actions.has(gesture) ? gesture : next;
        if (name === currentMode) return;
        const action = actions.get(name)!;
        action.reset().setEffectiveWeight(1).play();
        if (current) current.crossFadeTo(action, reduced ? 0 : .22, false);
        current = action; currentMode = name;
        if (reduced) mixer.update(.01);
      },
      update(dt, reduced) { if (!reduced) mixer.update(dt); },
      destroy() { mixer.stopAllAction(); mixer.uncacheRoot(root); owned.forEach(m => m.dispose()); unshadow(); holder.removeFromParent(); },
    };
    actor.mode('idle', false); mixer.update(.05);
    return actor;
  } catch (error) { owned.forEach(m => m.dispose()); throw error; }
}
