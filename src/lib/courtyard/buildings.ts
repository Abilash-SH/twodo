/** Supplied, locally served building meshes. Geometry and textures are shared between placements;
 * all placements preserve the supplied proportions. No model fetch runs in the frame loop. */
import * as T from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { asset } from '../config';
import { buildingPlacements, type BuildingModel } from './building-plan';
export { buildingPlacements } from './building-plan';
export const BUILDING_MODELS = ['apartments', 'villa', 'townhouse', 'corner'] as const;
type Model = BuildingModel;

export async function loadBuildings(scene: T.Scene, signal: AbortSignal, anisotropy: number) {
  const loader = new GLTFLoader(), geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>(), textures = new Set<T.Texture>();
  const group = new T.Group(); group.name = 'supplied-buildings';
  let disposed = false;
  const dispose = () => {
    if (disposed) return; disposed = true;
    group.removeFromParent(); geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
    textures.forEach(t => { t.dispose(); if (typeof ImageBitmap !== 'undefined' && t.image instanceof ImageBitmap) t.image.close(); });
  };
  const results = await Promise.allSettled(BUILDING_MODELS.flatMap(model => ['near', 'far'].map(async lod => {
    const gltf = await loader.loadAsync(asset(`city/buildings/${model}-${lod}.glb`));
    gltf.scene.traverse(node => {
      if (!(node instanceof T.Mesh)) return;
      geometries.add(node.geometry);
      const list = Array.isArray(node.material) ? node.material : [node.material];
      list.forEach(m => {
        materials.add(m);
        for (const value of Object.values(m)) if (value instanceof T.Texture) { value.anisotropy = anisotropy; textures.add(value); }
      });
    });
    return { model, lod, gltf };
  })));
  try {
    const failure = results.find(r => r.status === 'rejected');
    if (failure?.status === 'rejected') throw failure.reason;
    signal.throwIfAborted();
    const models = new Map<Model, { near?: GLTF; far?: GLTF }>();
    results.forEach(r => { if (r.status === 'fulfilled') { const { model, lod, gltf } = r.value; const pair = models.get(model) || {}; pair[lod as 'near' | 'far'] = gltf; models.set(model, pair); } });
    for (const placement of buildingPlacements()) {
      const pair = models.get(placement.model)!, near = pair.near!.scene.clone(true), far = pair.far!.scene.clone(true);
      const sourceMaterials: T.Material[] = [];
      near.traverse(n => { if (n instanceof T.Mesh) sourceMaterials.push(...(Array.isArray(n.material) ? n.material : [n.material])); });
      let mi = 0;
      far.traverse(n => { if (n instanceof T.Mesh) n.material = sourceMaterials[mi++] || sourceMaterials[0]; });
      for (const root of [near, far]) root.traverse(n => {
        if (!(n instanceof T.Mesh)) return;
        n.receiveShadow = true; n.castShadow = root === near;
      });
      const lod = new T.LOD(); lod.name = placement.model;
      lod.addLevel(near, 0); lod.addLevel(far, 35, .15);
      // Preserve proportions: every axis uses one scale, set by the model's real-world height.
      const oriented = new T.Group(); oriented.add(lod); lod.rotation.y = placement.yaw || 0;
      oriented.updateMatrixWorld(true);
      const bounds = new T.Box3().setFromObject(oriented), size = bounds.getSize(new T.Vector3()), centre = bounds.getCenter(new T.Vector3());
      lod.position.set(-centre.x, -bounds.min.y, -centre.z);
      oriented.scale.setScalar(placement.h / size.y);
      oriented.position.set(placement.x, 0, placement.z); group.add(oriented);
    }
    scene.add(group);
    return { count: group.children.length, dispose };
  } catch (error) { dispose(); throw error; }
}
