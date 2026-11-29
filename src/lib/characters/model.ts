import * as T from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { asset } from '../config';

export type CharacterModel = 'male' | 'female';
export type Movement = 'idle' | 'walk' | 'run';
/** Metres/second measured from the planted left foot over each embedded clip.
 * Keeping clip rate proportional to actual travel limits sliding at stick edges and walls. */
const STRIDE = {
  male: { walk: 1.360, run: 4.798 },
  female: { walk: 1.323, run: 3.927 },
};
const loaded = new Map<CharacterModel, Promise<GLTF>>();
export function makeRenderer(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.setClearColor(0, 0);
  return renderer;
}

/** Immutable asset cache. Each instance owns its skeleton and mixer. */
export async function loadCharacter(sex: CharacterModel, signal: AbortSignal) {
  let pending = loaded.get(sex);
  if (!pending) {
    pending = new GLTFLoader().loadAsync(asset(`characters/meshy/${sex}.glb`));
    loaded.set(sex, pending);
    void pending.catch(() => loaded.delete(sex));
  }
  const gltf = await pending;
  signal.throwIfAborted();
  const root = clone(gltf.scene);
  root.traverse(o => { if ((o as T.Mesh).isMesh) o.frustumCulled = false; });
  const holder = new T.Group();
  holder.add(root);
  const head = root.getObjectByName('Head');
  if (!head) throw new Error('Character head is unavailable');
  const mixer = new T.AnimationMixer(root);
  const actions = new Map<Movement, T.AnimationAction>();
  for (const [name, clipName] of [['idle', 'Idle'], ['walk', 'Walking'], ['run', 'Running']] as const) {
    const clip = gltf.animations.find(c => c.name === clipName);
    if (!clip) throw new Error(`Character is missing ${clipName}`);
    actions.set(name, mixer.clipAction(clip));
  }
  // Standing is the supplied idle clip, from a different moment for each figure so the two of you never move in step.
  // The first frame is applied at once, so a figure (and a profile picture) is never seen in the bind pose.
  let current: Movement = 'idle', action: T.AnimationAction | undefined = actions.get('idle')!;
  action.play(); mixer.update(0);
  // stand the figure on the ground as it stands in the idle's first frame
  root.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(root, true);
  root.position.y -= bounds.min.y;
  action.time = Math.random() * action.getClip().duration; mixer.update(0);
  return {
    holder, head, height: bounds.max.y - bounds.min.y,
    mode(next: Movement, reduced: boolean) {
      if (reduced) next = 'idle';
      if (next === current) return;
      const previous = action;
      action = actions.get(next)!;
      action.reset().setEffectiveWeight(1).setEffectiveTimeScale(1).play();
      if (previous) previous.crossFadeTo(action, reduced ? 0 : .22, false);
      current = next;
    },
    speed(metresPerSecond: number) {
      if (action && current !== 'idle') action.setEffectiveTimeScale(Math.max(0, metresPerSecond) / STRIDE[sex][current]);
    },
    /** with Reduce Motion the figure holds still in its standing pose */
    update(seconds: number, reduced: boolean) { mixer.update(reduced ? 0 : seconds); },
    destroy() {
      mixer.stopAllAction(); mixer.uncacheRoot(root);
      const skeletons = new Set<T.Skeleton>();
      root.traverse(o => { if ((o as T.SkinnedMesh).isSkinnedMesh) skeletons.add((o as T.SkinnedMesh).skeleton); });
      skeletons.forEach(skeleton => skeleton.dispose());
      holder.removeFromParent();
    },
  };
}
