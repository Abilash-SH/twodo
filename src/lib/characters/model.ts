import * as T from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { asset } from '../config';
import { OUTFIT_BASES } from './outfit-bases';
import { outfitById, type OutfitId } from './outfits';

export type CharacterModel = 'male' | 'female';
export type Movement = 'idle' | 'walk' | 'run';
/** Metres/second measured from the planted left foot over each embedded clip.
 * Keeping clip rate proportional to actual travel limits sliding at stick edges and walls. */
const STRIDE = {
  male: { walk: 1.360, run: 4.798 },
  female: { walk: 1.323, run: 3.927 },
};
const loaded = new Map<CharacterModel, Promise<GLTF>>();
export function makeRenderer(canvas: HTMLCanvasElement, options: { alpha?: boolean } = {}) {
  const alpha = options.alpha ?? true;
  const context = canvas.getContext('webgl2', { alpha, antialias: true, powerPreference: 'low-power' });
  if (!context || context.isContextLost()) throw new Error('WebGL 2 is unavailable');
  const renderer = new T.WebGLRenderer({ canvas, context, alpha, antialias: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.setClearColor(0, alpha ? 0 : 1);
  return renderer;
}

const masks = new Map<CharacterModel, Promise<T.Texture | null>>();
/** Each model's garment mask (scripts/people/outfit_masks.py), loaded once, the first time an outfit needs it. Without
 *  it the figure simply keeps its supplied clothes. */
function maskOf(sex: CharacterModel): Promise<T.Texture | null> {
  let pending = masks.get(sex);
  if (!pending) {
    pending = new T.TextureLoader().loadAsync(asset(`characters/meshy/${sex}-outfit.png`)).then(map => {
      map.flipY = false; map.colorSpace = T.NoColorSpace; map.needsUpdate = true; return map; // laid out as the glTF's UVs
    }).catch(() => { masks.delete(sex); return null; });
    masks.set(sex, pending);
  }
  return pending;
}
const linear = (rgb: readonly number[]) => new T.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, T.SRGBColorSpace);
const luminance = (c: T.Color) => .2126 * c.r + .7152 * c.g + .0722 * c.b;
/** Recolour the shirt, the trousers and the shoes: each garment texel takes the outfit's colour, keeping its own
 *  light and shade (its brightness relative to the garment's original colour), so folds and seams stay. */
function wearable(source: T.MeshStandardMaterial, sex: CharacterModel) {
  const material = source.clone();
  const bases = (['top', 'bottom', 'shoes'] as const).map(g => linear(OUTFIT_BASES[sex][g]));
  const uniforms = {
    uOutfitMask: { value: null as T.Texture | null }, uOutfitOn: { value: 0 },
    uTop: { value: bases[0].clone() }, uBottom: { value: bases[1].clone() }, uShoes: { value: bases[2].clone() },
    uBaseL: { value: new T.Vector3(...bases.map(luminance)) },
  };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = 'uniform sampler2D uOutfitMask; uniform float uOutfitOn; uniform vec3 uTop, uBottom, uShoes, uBaseL;\n'
      + shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  #ifdef USE_MAP
  if (uOutfitOn > 0.5) {
    vec3 garment = texture2D(uOutfitMask, vMapUv).rgb;
    vec3 shade = pow(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))) / max(uBaseL, vec3(1e-3)), vec3(0.85));
    diffuseColor.rgb = mix(diffuseColor.rgb, min(uTop * shade.x, vec3(1.0)), garment.r);
    diffuseColor.rgb = mix(diffuseColor.rgb, min(uBottom * shade.y, vec3(1.0)), garment.g);
    diffuseColor.rgb = mix(diffuseColor.rgb, min(uShoes * shade.z, vec3(1.0)), garment.b);
  }
  #endif`);
  };
  material.customProgramCacheKey = () => 'twodo-outfit';
  return { material, uniforms };
}

/** Immutable asset cache. Each instance owns its skeleton, mixer and materials (so each can wear its own outfit). */
export async function loadCharacter(sex: CharacterModel, signal: AbortSignal, outfit: OutfitId = 'original') {
  let pending = loaded.get(sex);
  if (!pending) {
    pending = new GLTFLoader().loadAsync(asset(`characters/meshy/${sex}.glb`));
    loaded.set(sex, pending);
    void pending.catch(() => loaded.delete(sex));
  }
  const gltf = await pending;
  signal.throwIfAborted();
  const root = clone(gltf.scene);
  const wardrobe: ReturnType<typeof wearable>[] = [];
  root.traverse(o => {
    const mesh = o as T.Mesh;
    if (mesh.isMesh && (mesh.material as T.MeshStandardMaterial).isMeshStandardMaterial) {
      const worn = wearable(mesh.material as T.MeshStandardMaterial, sex); wardrobe.push(worn); mesh.material = worn.material;
    }
  });
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    const skeletons = new Set<T.Skeleton>();
    root.traverse(o => { if ((o as T.SkinnedMesh).isSkinnedMesh) skeletons.add((o as T.SkinnedMesh).skeleton); });
    skeletons.forEach(skeleton => skeleton.dispose());
    wardrobe.forEach(({ material }) => material.dispose());
    root.removeFromParent();
  };
  let wanted: OutfitId = 'original';
  /** put on an outfit (the garment mask loads the first time one is worn) */
  async function wear(id: OutfitId) {
    if (disposed || signal.aborted) return;
    wanted = id;
    const chosen = outfitById(id);
    const mask = 'top' in chosen ? await maskOf(sex) : null;
    if (disposed || signal.aborted || wanted !== id) return;
    for (const { uniforms } of wardrobe) {
      if (!mask || !('top' in chosen)) { uniforms.uOutfitOn.value = 0; continue; }
      uniforms.uOutfitMask.value = mask; uniforms.uOutfitOn.value = 1;
      uniforms.uTop.value.setStyle(chosen.top, T.SRGBColorSpace); uniforms.uBottom.value.setStyle(chosen.bottom, T.SRGBColorSpace);
      uniforms.uShoes.value.setStyle(chosen.shoes, T.SRGBColorSpace);
    }
  }
  try {
    if (outfit !== 'original') await wear(outfit);
    signal.throwIfAborted();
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
      outfit: wear,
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
        dispose();
        holder.removeFromParent();
      },
    };
  } catch (error) { dispose(); throw error; }
}
