/** Supplied, locally served building meshes. Geometry and textures are shared via GPU InstancedMesh LODs
 * with per-building frustum and distance culling; all placements preserve uniform physical proportions. */
import * as T from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { asset } from '../config';
import { buildingPlacements, type BuildingModel, type BuildingSite } from './building-plan';
export { buildingPlacements } from './building-plan';
export const BUILDING_MODELS = ['apartments', 'villa', 'townhouse', 'corner'] as const;
type Model = BuildingModel;

const NEAR_DISTANCE = 55, SHADOW_KEEP_DISTANCE = 34;

export interface PlacedBuilding extends BuildingSite {
  scale: number;
  bounds: T.Box3;
  sphere: T.Sphere;
  matrix: T.Matrix4;
}

interface ModelBatch {
  near: T.InstancedMesh;
  far: T.InstancedMesh;
  items: PlacedBuilding[];
}

export async function loadBuildings(scene: T.Scene, signal: AbortSignal, anisotropy: number) {
  const loader = new GLTFLoader();
  const geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>(), textures = new Set<T.Texture>();
  const instanced: T.InstancedMesh[] = [];
  const group = new T.Group();
  group.name = 'supplied-buildings';
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    instanced.forEach(m => m.dispose());
    geometries.forEach(g => g.dispose());
    materials.forEach(m => m.dispose());
    textures.forEach(t => {
      t.dispose();
      if (typeof ImageBitmap !== 'undefined' && t.image instanceof ImageBitmap) t.image.close();
    });
  };
  const results = await Promise.allSettled(BUILDING_MODELS.flatMap(model => (['near', 'far'] as const).map(async lod => {
    const gltf = await loader.loadAsync(asset(`city/buildings/${model}-${lod}.glb`));
    gltf.scene.traverse(node => {
      if (!(node instanceof T.Mesh)) return;
      geometries.add(node.geometry);
      const list = Array.isArray(node.material) ? node.material : [node.material];
      list.forEach(m => {
        materials.add(m);
        for (const value of Object.values(m)) {
          if (value instanceof T.Texture) { value.anisotropy = anisotropy; textures.add(value); }
        }
      });
    });
    return { model, lod, gltf };
  })));
  try {
    const failure = results.find(r => r.status === 'rejected');
    if (failure?.status === 'rejected') throw failure.reason;
    signal.throwIfAborted();
    const models = new Map<Model, { near?: GLTF; far?: GLTF }>();
    results.forEach(r => {
      if (r.status === 'fulfilled') {
        const { model, lod, gltf } = r.value;
        const pair = models.get(model) || {};
        pair[lod] = gltf;
        models.set(model, pair);
      }
    });

    const sourceOf = (gltf: GLTF) => {
      let mesh: T.Mesh | null = null;
      gltf.scene.traverse(n => { if (!mesh && n instanceof T.Mesh) mesh = n; });
      if (!mesh) throw new Error('Building mesh missing');
      return mesh as T.Mesh;
    };

    const allSites = buildingPlacements();
    const byModel = new Map<Model, BuildingSite[]>();
    for (const m of BUILDING_MODELS) byModel.set(m, []);
    for (const s of allSites) byModel.get(s.model)!.push(s);

    const batches: ModelBatch[] = [];
    const placed: PlacedBuilding[] = [];
    const rotY = new T.Matrix4(), shift = new T.Matrix4(), scaleMat = new T.Matrix4(), worldMat = new T.Matrix4();

    for (const model of BUILDING_MODELS) {
      const sites = byModel.get(model)!;
      const pair = models.get(model)!;
      const nearMesh = sourceOf(pair.near!), farMesh = sourceOf(pair.far!);
      const sharedMat = Array.isArray(nearMesh.material) ? nearMesh.material[0] : nearMesh.material;
      nearMesh.geometry.computeBoundingBox();
      const localBox = nearMesh.geometry.boundingBox!;

      const nearBatch = new T.InstancedMesh(nearMesh.geometry, sharedMat, Math.max(1, sites.length));
      const farBatch = new T.InstancedMesh(farMesh.geometry, sharedMat, Math.max(1, sites.length));
      nearBatch.name = `${model}-near`;
      farBatch.name = `${model}-far`;
      nearBatch.castShadow = true; nearBatch.receiveShadow = true; nearBatch.frustumCulled = false;
      farBatch.castShadow = false; farBatch.receiveShadow = true; farBatch.frustumCulled = false;

      const items: PlacedBuilding[] = [];
      for (const s of sites) {
        // Measure oriented local box so uniform scale and ground alignment match any yaw exactly.
        rotY.makeRotationY(s.yaw || 0);
        const orientedBox = localBox.clone().applyMatrix4(rotY);
        const size = orientedBox.getSize(new T.Vector3());
        const centre = orientedBox.getCenter(new T.Vector3());
        const uniformScale = s.h / size.y;

        shift.makeTranslation(-centre.x, -orientedBox.min.y, -centre.z).multiply(rotY);
        scaleMat.makeScale(uniformScale, uniformScale, uniformScale);
        worldMat.makeTranslation(s.x, 0, s.z).multiply(scaleMat).multiply(shift);

        const matrix = worldMat.clone();
        const bounds = localBox.clone().applyMatrix4(matrix);
        const sphere = bounds.getBoundingSphere(new T.Sphere());
        const entry: PlacedBuilding = { ...s, scale: uniformScale, bounds, sphere, matrix };
        items.push(entry);
        placed.push(entry);
      }

      // Default initial layout: near within NEAR_DISTANCE of plaza origin, far otherwise.
      let nNear = 0, nFar = 0;
      for (const item of items) {
        if (Math.hypot(item.x, item.z - 5.4) < NEAR_DISTANCE) nearBatch.setMatrixAt(nNear++, item.matrix);
        else farBatch.setMatrixAt(nFar++, item.matrix);
      }
      nearBatch.count = nNear; farBatch.count = nFar;
      nearBatch.instanceMatrix.needsUpdate = true; farBatch.instanceMatrix.needsUpdate = true;

      group.add(nearBatch, farBatch);
      instanced.push(nearBatch, farBatch);
      batches.push({ near: nearBatch, far: farBatch, items });
    }

    const frustum = new T.Frustum(), projScreen = new T.Matrix4();
    const update = (camera: T.Camera) => {
      camera.updateMatrixWorld();
      if ((camera as T.PerspectiveCamera).isPerspectiveCamera) (camera as T.PerspectiveCamera).updateProjectionMatrix();
      projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreen);
      const cx = camera.matrixWorld.elements[12], cz = camera.matrixWorld.elements[14];
      for (const batch of batches) {
        let nNear = 0, nFar = 0;
        for (const item of batch.items) {
          const dist = Math.hypot(item.x - cx, item.z - cz);
          const inView = frustum.intersectsSphere(item.sphere);
          if (dist < NEAR_DISTANCE) {
            // Keep close shadow-casters active even just behind the camera so sun shadows never pop.
            if (inView || dist < SHADOW_KEEP_DISTANCE) batch.near.setMatrixAt(nNear++, item.matrix);
          } else if (inView) {
            batch.far.setMatrixAt(nFar++, item.matrix);
          }
        }
        if (batch.near.count !== nNear || nNear > 0) { batch.near.count = nNear; batch.near.instanceMatrix.needsUpdate = true; }
        if (batch.far.count !== nFar || nFar > 0) { batch.far.count = nFar; batch.far.instanceMatrix.needsUpdate = true; }
      }
    };

    scene.add(group);
    return { count: placed.length, placements: placed, batches, update, dispose };
  } catch (error) { dispose(); throw error; }
}
