/** Supplied, locally served building meshes. Geometry and textures are shared between placements;
 * only the two enterable shells need their own doorway materials. No model fetch runs in the frame loop. */
import * as T from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { asset } from '../config';
import { BUILDINGS, WEST_BUILDINGS, ROOMS, type RoomName, type Solid } from './state';

export const BUILDING_MODELS = ['apartments', 'villa', 'townhouse', 'corner'] as const;
type Model = typeof BUILDING_MODELS[number];
export interface BuildingPlacement extends Solid { model: Model; yaw?: number; room?: RoomName }
/** All visible building bounds stay within the existing collision envelopes. */
export function buildingPlacements(): BuildingPlacement[] {
  const placements: BuildingPlacement[] = [...BUILDINGS, ...WEST_BUILDINGS].map((b, i) => ({ ...b, model: BUILDING_MODELS[i % 4], yaw: i % 4 * Math.PI / 2 }));
  for (const [name, r] of Object.entries(ROOMS) as [RoomName, typeof ROOMS[RoomName]][]) placements.push({
    x: (r.minX + r.maxX) / 2, z: (r.back + r.front) / 2, w: r.maxX - r.minX, d: r.front - r.back,
    h: name === 'villa' ? 5.8 : 4.8, model: name === 'villa' ? 'villa' : 'townhouse', room: name,
  });
  // A quiet low-rise skyline; use the supplied architecture rather than old procedural towers.
  for (let i = 0; i < 15; i++) placements.push({ x: -7 + i * 5, z: -30 - i % 3 * 9, w: 4.3, d: 5.5, h: 7 + i % 4 * 2, model: BUILDING_MODELS[i % 4] });
  for (let i = 0; i < 24; i++) placements.push({ x: -365 - i % 3 * 12, z: -180 + i * 15, w: 12, d: 12, h: 8 + i % 5 * 3, model: BUILDING_MODELS[i % 4] });
  return placements;
}

/** An opening in each supplied exterior lines up with its existing, collision-tested doorway.
 * Hide that exterior when inside; the furnished interior remains usable without an imported closed wall. */
function openDoor<M extends T.Material>(material: M, name: RoomName): M {
  const room = ROOMS[name], base = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    shader.uniforms.buildingDoor = { value: new T.Vector3(room.doorLeft + .03, room.doorRight - .03, room.front - 1.4) };
    shader.vertexShader = 'varying vec3 buildingWorld;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nbuildingWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = 'varying vec3 buildingWorld;\nuniform vec3 buildingDoor;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (buildingWorld.x > buildingDoor.x && buildingWorld.x < buildingDoor.y && buildingWorld.y < 2.5 && buildingWorld.z > buildingDoor.z) discard;');
  };
  material.customProgramCacheKey = () => 'twodo-building-door-v1';
  return material;
}

export async function loadBuildings(scene: T.Scene, signal: AbortSignal, anisotropy: number) {
  const loader = new GLTFLoader(), geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>(), textures = new Set<T.Texture>();
  const group = new T.Group(); group.name = 'supplied-buildings';
  const rooms = new Map<RoomName, T.Object3D>();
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
        n.receiveShadow = true; n.castShadow = !!placement.room;
        if (placement.room) {
          const doorwayMaterial = (m: T.Material) => { const copy = openDoor(m.clone(), placement.room!); materials.add(copy); return copy; };
          n.material = Array.isArray(n.material) ? n.material.map(doorwayMaterial) : doorwayMaterial(n.material);
          const depth = openDoor(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), placement.room);
          materials.add(depth); n.customDepthMaterial = depth;
        }
      });
      const lod = new T.LOD(); lod.name = placement.room || placement.model;
      lod.addLevel(near, 0); lod.addLevel(far, placement.room ? 40 : 35, .15);
      // Normalize with the original orientation first, then fit the rotated bounds inside the collision footprint.
      const oriented = new T.Group(); oriented.add(lod); lod.rotation.y = placement.yaw || 0;
      oriented.updateMatrixWorld(true);
      const bounds = new T.Box3().setFromObject(oriented), size = bounds.getSize(new T.Vector3()), centre = bounds.getCenter(new T.Vector3());
      lod.position.set(-centre.x, -bounds.min.y, -centre.z);
      oriented.scale.set(placement.w / size.x, Math.min(placement.h / size.y, Math.min(placement.w / size.x, placement.d / size.z) * 1.3), placement.d / size.z);
      oriented.position.set(placement.x, 0, placement.z); group.add(oriented);
      if (placement.room) rooms.set(placement.room, oriented);
    }
    scene.add(group);
    return { count: group.children.length, area(name: RoomName | 'garden') { rooms.forEach((shell, id) => { shell.visible = name !== id; }); }, dispose };
  } catch (error) { dispose(); throw error; }
}
