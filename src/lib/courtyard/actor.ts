import * as T from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { asset } from '../config';
import { bake, makeRig, parseMotion, type Motion } from '../mocap';
import { model, prepare } from '../people3d';
import { lightPerson } from './people-light';
import { GESTURE_SECONDS, RUN_SPEED, WALK_SPEED, type PoseMode, type WorldGesture } from './state';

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
/** the part of each gesture's recording that is played, at its own speed (seconds; the clips are 20 frames a second) */
const GESTURE_PARTS: Record<'m' | 'f', Record<WorldGesture, [number, number]>> = {
  m: { wave: [0, 2.8], clap: [.2, 3], cheer: [.6, 3.8] },
  f: { wave: [.5, 3.1], clap: [.6, 3.4], cheer: [.6, 3.8] },
};
/** bones the legs' layer drives: during a wave, clap or cheer the legs keep standing (the feet never slide) */
const LOWER = ['hips', 'lUpLeg', 'lLeg', 'lFoot', 'lToe', 'rUpLeg', 'rLeg', 'rFoot', 'rToe'];

export interface Actor {
  holder: T.Group; head: T.Object3D;
  mode(next: ActorMode, reduced: boolean, gesture?: WorldGesture): void;
  update(dt: number, reduced: boolean): void;
  /** turn the head towards a point (your partner), or back to straight ahead */
  lookAt(target: T.Vector3 | null): void;
  /** lean a little to one side while sitting (−1 right, 1 left, 0 upright): towards the one sitting beside you */
  lean(side: number): void;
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
    const additional = await Promise.all((['clap', 'cheer', 'run', 'sit'] as const).map(async name => {
      try { return { name, motion: await loadMotion(name) }; }
      catch { return null; } // Cached rooms still work offline without these clips (running plays the walk, faster; sitting uses a drawn pose).
    }));
    signal.throwIfAborted();
    root.rotation.y = -new T.Euler().setFromQuaternion(rig.face, 'YXZ').y;
    root.position.y = -(rig.hipsW.y - rig.hipsH);
    const holder = new T.Group(); holder.scale.setScalar(1.7 / rig.height); holder.add(root);
    // Static courtyard shadows are drawn once. A cheap contact shadow follows each moving person.
    const unshadow = contactShadow(holder);
    const mixer = new T.AnimationMixer(root);
    // Two layers: the body above the hips, and the hips and legs. Walking, running and sitting drive both; a wave, a
    // clap or a cheer drives only the upper body while the legs keep standing, so the feet stay where they are.
    const lowerIds = new Set(LOWER.map(h => rig.bone.get(h)?.uuid).filter(Boolean));
    const upper = new Map<string, T.AnimationAction>(), lower = new Map<string, T.AnimationAction>();
    function add(name: string, clip: T.AnimationClip, legs = true): void {
      const isLower = (track: T.KeyframeTrack) => lowerIds.has(track.name.split('.')[0]);
      upper.set(name, mixer.clipAction(new T.AnimationClip(name + ':upper', clip.duration, clip.tracks.filter(t => !isLower(t)))));
      if (legs) lower.set(name, mixer.clipAction(new T.AnimationClip(name + ':lower', clip.duration, clip.tracks.filter(isLower))));
    }
    const idle = motions[0];
    add('idle', bake(idle, rig));
    // walking and running: the feet keep pace with the ground (WALK_SPEED, RUN_SPEED in state.ts)
    const stride = (motion: Motion, speed: number) => speed / Math.max(.1, motion.speed * rig.hipsH * holder.scale.x);
    const runMotion = additional.find(item => item?.name === 'run')?.motion || motions[1];
    add('walk', bake(motions[1], rig));
    add('run', bake(runMotion, rig));
    for (const layer of [upper, lower]) {
      layer.get('walk')!.setEffectiveTimeScale(stride(motions[1], WALK_SPEED));
      layer.get('run')!.setEffectiveTimeScale(stride(runMotion, RUN_SPEED));
    }
    const sitting = additional.find(item => item?.name === 'sit')?.motion;
    if (sitting) add('sit', bake(sitting, rig));
    else {
      // no sitting recording (offline): a drawn pose, the idle's upper body on bent legs
      const sitQ = new Float32Array(idle.bones.length * 4 * 2), hips = new Float32Array([0, -.43, 0, 0, -.43, 0]);
      for (let f = 0; f < 2; f++) idle.bones.forEach((bone, i) => {
        const out = (f * idle.bones.length + i) * 4;
        if (bone === 'lUpLeg' || bone === 'rUpLeg') new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2).toArray(sitQ, out);
        else if (/^[lr](Leg|Foot|Toe)$/.test(bone)) new T.Quaternion().toArray(sitQ, out);
        else sitQ.set(idle.q.subarray(i * 4, i * 4 + 4), out);
      });
      add('sit', bake({ ...idle, name: 'sit', frames: 2, fps: 1, loop: true, q: sitQ, hips }, rig));
    }
    // Seated on a bench (0.495 m) the pelvis rests about a hand's width above the seat. A body whose recording sat on a
    // higher chair is lowered to it (never raised): no gap under you; the feet stay on the ground (within a few cm).
    {
      const sitUpper = upper.get('sit')!, sitLower = lower.get('sit')!, hipsBone = rig.bone.get('hips')!;
      sitUpper.play(); sitLower.play(); mixer.update(0); holder.updateMatrixWorld(true);
      const pelvis = hipsBone.getWorldPosition(new T.Vector3()).y, drop = Math.min(0, .6 - pelvis);
      sitUpper.stop(); sitLower.stop();
      const track = sitLower.getClip().tracks.find(t => t.name === hipsBone.uuid + '.position');
      if (track && drop < -.002 && hipsBone.parent) {
        const toLocal = hipsBone.parent.matrixWorld.clone().invert(), a = new T.Vector3().applyMatrix4(toLocal);
        const delta = new T.Vector3(0, drop, 0).applyMatrix4(toLocal).sub(a);
        for (let i = 0; i < track.values.length; i += 3) { track.values[i] += delta.x; track.values[i + 1] += delta.y; track.values[i + 2] += delta.z; }
      }
    }
    // gestures: the recorded part, at its own speed, with the smile; upper body only
    const gesture = (name: WorldGesture, motion: Motion) => {
      const [from, to] = GESTURE_PARTS[gender][name], full = bake(motion, rig);
      const clip = T.AnimationUtils.subclip(full, name, Math.round(from * motion.fps), Math.min(motion.frames - 1, Math.round(to * motion.fps)), motion.fps);
      addExpression(clip, face, name);
      add(name, clip, false);
      const action = upper.get(name)!;
      action.setLoop(T.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.setEffectiveTimeScale(clip.duration / GESTURE_SECONDS[name]);
    };
    gesture('wave', motions[2]);
    for (const item of additional) if (item && (item.name === 'clap' || item.name === 'cheer')) gesture(item.name, item.motion);

    // the head turns towards your partner, the body leans a little towards them on a bench, and on a clap the hands
    // really meet: small corrections on top of the recorded movement, eased in and out
    const neck = rig.bone.get('neck'), head = rig.bone.get('head')!, spine = rig.bone.get('spine2') || rig.bone.get('spine1');
    const arms = (['l', 'r'] as const).map(s => [rig.bone.get(s + 'Arm'), rig.bone.get(s + 'ForeArm'), rig.bone.get(s + 'Hand')] as const);
    const lookTarget = new T.Vector3(), up = new T.Vector3(0, 1, 0), v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3();
    const q1 = new T.Quaternion(), q2 = new T.Quaternion(), q3 = new T.Quaternion();
    let looking = false, lookWeight = 0, leanSide = 0, leanWeight = 0;
    /** turn a bone in the world by q, keeping its parent */
    const turn = (bone: T.Object3D, q: T.Quaternion) => {
      bone.parent!.getWorldQuaternion(q2);
      bone.getWorldQuaternion(q3);
      bone.quaternion.copy(q2.invert().multiply(q.multiply(q3)));
      bone.updateMatrixWorld(true);
    };
    /** move a hand to a point with its upper arm and forearm (two-bone IK, the elbow keeps its side) */
    const reach = (shoulder: T.Object3D, elbow: T.Object3D, hand: T.Object3D, target: T.Vector3) => {
      const s = shoulder.getWorldPosition(new T.Vector3()), e = elbow.getWorldPosition(new T.Vector3()), h = hand.getWorldPosition(new T.Vector3());
      const a = s.distanceTo(e), b = e.distanceTo(h), want = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-4, s.distanceTo(target)));
      const toTarget = v1.copy(target).sub(s).normalize(), bendSide = v2.copy(e).sub(s);
      bendSide.addScaledVector(toTarget, -bendSide.dot(toTarget)).normalize();
      const cos = (a * a + want * want - b * b) / (2 * a * want), along = a * cos, out = a * Math.sqrt(Math.max(0, 1 - cos * cos));
      const newElbow = v3.copy(s).addScaledVector(toTarget, along).addScaledVector(bendSide, out);
      turn(shoulder, q1.setFromUnitVectors(e.clone().sub(s).normalize(), newElbow.clone().sub(s).normalize()));
      const h2 = hand.getWorldPosition(new T.Vector3()), e2 = elbow.getWorldPosition(new T.Vector3());
      turn(elbow, q1.setFromUnitVectors(h2.sub(e2).normalize(), target.clone().sub(e2).normalize()));
    };
    function adjust(dt: number) {
      root.updateMatrixWorld(true);
      // hands meet on a clap: when the recording brings them close, close the last gap (palms touching)
      const clap = upper.get('clap');
      const [left, right] = arms;
      if (clap && clap.isRunning() && left[0] && left[1] && left[2] && right[0] && right[1] && right[2]) {
        const l = left[2].getWorldPosition(new T.Vector3()), r = right[2].getWorldPosition(new T.Vector3());
        const scale = holder.scale.x, gap = l.distanceTo(r) / scale;
        const pull = clap.getEffectiveWeight() * (1 - Math.max(0, Math.min(1, (gap - .14) / .1)));
        if (pull > .01) {
          const mid = l.clone().add(r).multiplyScalar(.5), across = l.clone().sub(r).normalize().multiplyScalar(.032 * scale);
          reach(left[0], left[1], left[2], l.lerp(mid.clone().add(across), pull));
          reach(right[0], right[1], right[2], r.lerp(mid.clone().sub(across), pull));
        }
      }
      // lean towards the one beside you on a bench
      const sit = upper.get('sit');
      leanWeight += ((sit ? sit.getEffectiveWeight() : 0) * leanSide - leanWeight) * Math.min(1, dt * 4 + (dt ? 0 : 1));
      if (spine && Math.abs(leanWeight) > .001) {
        holder.getWorldDirection(v1);
        turn(spine, q1.setFromAxisAngle(v1, -leanWeight * .07));
      }
      // the head turns towards the point, at most 70° to either side, eased in and out
      lookWeight += ((looking ? 1 : 0) - lookWeight) * Math.min(1, dt * 3.5 + (dt ? 0 : 1));
      if (lookWeight > .001) {
        holder.getWorldDirection(v1).setY(0).normalize();
        head.getWorldPosition(v2);
        v3.copy(lookTarget).sub(v2).setY(0);
        if (v3.lengthSq() > 1e-4) {
          v3.normalize();
          let yaw = Math.atan2(v1.x * v3.z - v1.z * v3.x, v1.dot(v3));
          yaw = -Math.max(-1.22, Math.min(1.22, yaw)) * lookWeight;
          if (neck) turn(neck, q1.setFromAxisAngle(up, yaw * .4));
          turn(head, q1.setFromAxisAngle(up, yaw * (neck ? .6 : 1)));
        }
      }
    }
    const layers = { upper: null as T.AnimationAction | null, lower: null as T.AnimationAction | null };
    const fadeTo = (layer: 'upper' | 'lower', next: T.AnimationAction, fade: number) => {
      const current = layers[layer];
      if (current === next) return;
      next.reset().setEffectiveWeight(1).play();
      if (current) current.crossFadeTo(next, fade, false);
      layers[layer] = next;
    };
    let currentMode: string | null = null;
    const actor: Actor = {
      holder, head,
      mode(next, reduced, gestureName) {
        const name = reduced && next !== 'sit' ? 'idle' : next === 'wave' && gestureName && upper.has(gestureName) ? gestureName : next;
        if (name === currentMode) return;
        const fade = reduced ? 0 : name === 'sit' || currentMode === 'sit' ? .6 : upper.has(name) && !lower.has(name) || currentMode && !lower.has(currentMode) ? .45 : .3;
        fadeTo('upper', upper.get(name)!, fade);
        fadeTo('lower', lower.get(name) || lower.get('idle')!, fade);
        currentMode = name;
        if (reduced) { mixer.update(.01); adjust(0); }
      },
      update(dt, reduced) { if (!reduced) { mixer.update(dt); adjust(dt); } },
      lookAt(target) { looking = !!target; if (target) lookTarget.copy(target); },
      lean(side) { leanSide = Math.max(-1, Math.min(1, side)); },
      destroy() { mixer.stopAllAction(); mixer.uncacheRoot(root); owned.forEach(m => m.dispose()); unshadow(); holder.removeFromParent(); },
    };
    actor.mode('idle', false); mixer.update(.05); adjust(.05);
    return actor;
  } catch (error) { owned.forEach(m => m.dispose()); throw error; }
}
