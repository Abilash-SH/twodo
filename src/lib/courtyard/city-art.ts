import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type CanvasArt = (context: CanvasRenderingContext2D) => void;

/** The city batches its pieces: unit boxes become one instanced mesh per material and parent, other static shapes are merged into one mesh per material and parent. */
export function cityArt(scene: T.Scene, tokens: CSSStyleDeclaration, anisotropy = 1) {
  const geometries = new Set<T.BufferGeometry>();
  const materials = new Set<T.Material>();
  const textures = new Set<T.Texture>();
  const batches = new Map<T.Object3D, Map<T.Material, T.Matrix4[]>>();
  const shapes = new Map<T.Object3D, Map<T.Material, T.BufferGeometry[]>>();
  const instances: T.InstancedMesh[] = [];
  const cube = new T.BoxGeometry();
  geometries.add(cube);
  const transform = new T.Object3D();
  const ink = (name: string) => tokens.getPropertyValue('--world-' + name).trim();
  const color = (name: string) => new T.Color(ink(name));

  function material<M extends T.Material>(value: M): M {
    materials.add(value);
    return value;
  }

  function texture(w: number, h: number, paint: CanvasArt) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('City textures are unavailable');
    paint(context);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = anisotropy;
    textures.add(map);
    return map;
  }

  function mesh<G extends T.BufferGeometry>(geometry: G, surface: T.Material, x: number, y: number, z: number, parent: T.Object3D = scene) {
    geometries.add(geometry);
    const piece = new T.Mesh(geometry, surface);
    piece.position.set(x, y, z);
    piece.receiveShadow = surface instanceof T.MeshStandardMaterial;
    parent.add(piece);
    return piece;
  }

  function box(x: number, y: number, z: number, w: number, h: number, d: number, surface: T.Material, parent: T.Object3D = scene) {
    transform.position.set(x, y, z);
    transform.scale.set(w, h, d);
    transform.updateMatrix();
    let parentBatches = batches.get(parent);
    if (!parentBatches) { parentBatches = new Map(); batches.set(parent, parentBatches); }
    let matrices = parentBatches.get(surface);
    if (!matrices) { matrices = []; parentBatches.set(surface, matrices); }
    matrices.push(transform.matrix.clone());
  }

  /** A shape already placed in world space; merged with the others of its material when the city is finished. */
  function shape(geometry: T.BufferGeometry, surface: T.Material, parent: T.Object3D = scene) {
    let parentShapes = shapes.get(parent);
    if (!parentShapes) { parentShapes = new Map(); shapes.set(parent, parentShapes); }
    let list = parentShapes.get(surface);
    if (!list) { list = []; parentShapes.set(surface, list); }
    list.push(geometry); // every shape here is indexed (boxes, cones, planes), as merging needs
  }

  function finish() {
    for (const [parent, groups] of batches) for (const [surface, matrices] of groups) {
      const batch = new T.InstancedMesh(cube, surface, matrices.length);
      matrices.forEach((matrix, i) => batch.setMatrixAt(i, matrix));
      batch.computeBoundingSphere();
      batch.receiveShadow = surface instanceof T.MeshStandardMaterial;
      batch.castShadow = batch.receiveShadow && parent === scene;
      parent.add(batch);
      instances.push(batch);
    }
    batches.clear();
    for (const [parent, groups] of shapes) for (const [surface, list] of groups) {
      const merged = mergeGeometries(list, false);
      list.forEach(g => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere();
      const piece = mesh(merged, surface, 0, 0, 0, parent);
      piece.castShadow = piece.receiveShadow && parent === scene;
    }
    shapes.clear();
  }

  return {
    ink, color, material, texture, mesh, box, shape, finish,
    dispose() {
      instances.forEach(value => value.dispose());
      geometries.forEach(value => value.dispose());
      materials.forEach(value => value.dispose());
      textures.forEach(value => value.dispose());
    },
  };
}

export function seededNoise(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/** Light granite pavers in two tones with dark joints and a little speckle. */
export function paintPavers(context: CanvasRenderingContext2D) {
  const random = seededNoise(602);
  context.fillStyle = '#6f6c68';
  context.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 64) for (let x = 0; x < 256; x += 64) {
    const base = 168 + Math.floor(random() * 22), warm = random() < .5 ? 4 : -2;
    const gradient = context.createLinearGradient(x, y, x + 62, y + 62);
    gradient.addColorStop(0, `rgb(${base + 8 + warm} ${base + 6} ${base + 2})`);
    gradient.addColorStop(1, `rgb(${base - 6 + warm} ${base - 8} ${base - 12})`);
    context.fillStyle = gradient;
    context.fillRect(x + 2, y + 2, 60, 60);
  }
  for (let i = 0; i < 2600; i++) {
    context.fillStyle = i % 3 ? 'rgba(60,58,55,.16)' : 'rgba(255,255,255,.16)';
    context.fillRect(random() * 256, random() * 256, 1 + random() * 1.5, 1);
  }
}

/** Weathered wooden boardwalk planks for the lakeside. */
export function paintBoardwalk(context: CanvasRenderingContext2D) {
  const random = seededNoise(915);
  context.fillStyle = '#3b2c22';
  context.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    const tone = 112 + Math.floor(random() * 30);
    context.fillStyle = `rgb(${tone + 22} ${tone - 2} ${tone - 30})`;
    context.fillRect(0, y + 2, 256, 28);
    for (let i = 0; i < 40; i++) { context.fillStyle = 'rgba(60,40,25,.18)'; context.fillRect(random() * 256, y + 4 + random() * 24, 20 + random() * 60, 1); }
    const seam = random() * 256;
    context.fillStyle = '#3b2c22'; context.fillRect(seam, y + 2, 2, 28);
  }
}

/** A shop or street sign: a charcoal panel, a coloured bar and white letters. By day it reads as a printed sign; the
 *  scene lights it from behind after sunset. */
export function paintSign(context: CanvasRenderingContext2D, title: string, subtitle: string, hue: string) {
  const background = context.createLinearGradient(0, 0, 0, 152);
  background.addColorStop(0, '#2a2d33');
  background.addColorStop(1, '#1b1d22');
  context.fillStyle = background;
  context.fillRect(0, 0, 512, 152);
  context.strokeStyle = 'rgba(255,255,255,.18)';
  context.lineWidth = 3;
  context.strokeRect(5, 5, 502, 142);
  context.fillStyle = hue;
  context.fillRect(20, 27, 7, 94);
  context.textBaseline = 'middle';
  context.fillStyle = '#ffffff';
  context.font = '800 50px system-ui, sans-serif';
  context.fillText(title, 44, 58, 431);
  context.fillStyle = hue;
  context.font = '700 21px system-ui, sans-serif';
  context.fillText(subtitle, 46, 110, 429);
}
