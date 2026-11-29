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
  root.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(root, true);
  root.position.y -= bounds.min.y;
  root.traverse(o => { if ((o as T.Mesh).isMesh) o.frustumCulled = false; });
  const holder = new T.Group();
  holder.add(root);
  const head = root.getObjectByName('Head');
  if (!head) throw new Error('Character head is unavailable');
  const mixer = new T.AnimationMixer(root);
  const actions = new Map<Movement, T.AnimationAction>();
  for (const [name, clipName] of [['walk', 'Walking'], ['run', 'Running']] as const) {
    const clip = gltf.animations.find(c => c.name === clipName);
    if (!clip) throw new Error(`Character is missing ${clipName}`);
    actions.set(name, mixer.clipAction(clip));
  }
  let current: Movement = 'idle', action: T.AnimationAction | undefined, resting = 0;
  return {
    holder, head, height: bounds.max.y - bounds.min.y,
    mode(next: Movement, reduced: boolean) {
      if (reduced) next = 'idle';
      if (next === current) return;
      const previous = action;
      action = actions.get(next);
      if (action) {
        action.reset().setEffectiveWeight(1).play();
        if (previous) previous.crossFadeTo(action, .22, false);
        else action.fadeIn(.22);
      } else previous?.fadeOut(.22);
      resting = next === 'idle' ? .22 : 0;
      current = next;
    },
    speed(metresPerSecond: number) {
      if (action && current !== 'idle') action.setEffectiveTimeScale(Math.max(0, metresPerSecond) / STRIDE[sex][current]);
    },
    update(seconds: number, reduced: boolean) {
      if (reduced) { mixer.stopAllAction(); return; }
      mixer.update(seconds);
      if (resting > 0) {
        resting -= seconds;
        if (resting <= 0) mixer.stopAllAction();
      }
    },
    destroy() {
      mixer.stopAllAction(); mixer.uncacheRoot(root);
      const skeletons = new Set<T.Skeleton>();
      root.traverse(o => { if ((o as T.SkinnedMesh).isSkinnedMesh) skeletons.add((o as T.SkinnedMesh).skeleton); });
      skeletons.forEach(skeleton => skeleton.dispose());
      holder.removeFromParent();
    },
  };
}
