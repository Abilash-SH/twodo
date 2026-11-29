/** Offline-only asset preparation using the simplifier already bundled with Three.js.
 * node scripts/city/prepare_buildings.mjs SOURCE_DIR OUTPUT_DIR [MODEL]
 * Preserve original UV/normal seams and material assignments; never interpolate across atlas islands.
 */
import fs from 'node:fs';
import path from 'node:path';
import { MeshoptSimplifier as simplify } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
const [source, output, selected] = process.argv.slice(2);
if (!source || !output) throw Error('Provide source and output directories');
fs.mkdirSync(output, { recursive: true });
await simplify.ready;
const models = { apartments: '61fc46', villa: '097706', townhouse: 'f0d892', corner: '930657' };
for (const [name, suffix] of Object.entries(models)) {
  if (selected && selected !== name) continue;
  const started = Date.now(), bytes = fs.readFileSync(path.join(source, `export_Meshy_AI_2026-11-29_${suffix}.glb`));
  const length = bytes.readUInt32LE(12), original = JSON.parse(bytes.subarray(20, 20 + length)), binary = bytes.subarray(28 + length);
  if (original.meshes.length !== 1 || original.meshes[0].primitives.length !== 1) throw Error('Expected one supplied mesh');
  const primitive = original.meshes[0].primitives[0];
  const dimensions = { SCALAR: 1, VEC2: 2, VEC3: 3 };
  function attribute(index, ArrayType) {
    const a = original.accessors[index], view = original.bufferViews[a.bufferView];
    if (view.byteStride) throw Error('Unexpected interleaved source');
    return new ArrayType(binary.buffer, binary.byteOffset + (view.byteOffset || 0) + (a.byteOffset || 0), a.count * dimensions[a.type]);
  }
  const positions = attribute(primitive.attributes.POSITION, Float32Array), normals = attribute(primitive.attributes.NORMAL, Float32Array), uv = attribute(primitive.attributes.TEXCOORD_0, Float32Array);
  const indices = attribute(primitive.indices, Uint32Array), attributes = new Float32Array(positions.length / 3 * 5);
  for (let i = 0; i < positions.length / 3; i++) { attributes.set(normals.subarray(i * 3, i * 3 + 3), i * 5); attributes.set(uv.subarray(i * 2, i * 2 + 2), i * 5 + 3); }
  for (const [lod, target, error, flags] of [['near', 48000, .012, ['Prune']], ['far', 16000, .025, ['Prune']]]) {
    const [simplified, measured] = simplify.simplifyWithAttributes(indices, positions, 3, attributes, 5, [.5, .5, .5, 4, 4], null, target * 3, error, flags);
    const [remap, count] = simplify.compactMesh(simplified);
    const compact = (data, stride) => {
      const result = new Float32Array(count * stride);
      for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) for (let j = 0; j < stride; j++) result[remap[i] * stride + j] = data[i * stride + j];
      return result;
    };
    const g = structuredClone(original); g.bufferViews = []; g.accessors = []; g.buffers = [];
    const chunks = []; let offset = 0;
    function append(chunk, target) {
      const padding = (-offset) & 3; if (padding) { chunks.push(Buffer.alloc(padding)); offset += padding; }
      const index = g.bufferViews.length; g.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: chunk.length, ...(target ? { target } : {}) }); chunks.push(chunk); offset += chunk.length; return index;
    }
    function access(array, type, componentType, target, bounds) {
      const view = append(Buffer.from(array.buffer, array.byteOffset, array.byteLength), target);
      const index = g.accessors.length; g.accessors.push({ bufferView: view, componentType, count: array.length / dimensions[type], type, ...bounds }); return index;
    }
    const points = compact(positions, 3), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < points.length; i++) { const axis = i % 3; min[axis] = Math.min(min[axis], points[i]); max[axis] = Math.max(max[axis], points[i]); }
    const position = access(points, 'VEC3', 5126, 34962, { min, max });
    const normal = access(compact(normals, 3), 'VEC3', 5126, 34962), texcoord = access(compact(uv, 2), 'VEC2', 5126, 34962), index = access(simplified, 'SCALAR', 5125, 34963);
    g.meshes[0].primitives[0] = { attributes: { POSITION: position, NORMAL: normal, TEXCOORD_0: texcoord }, indices: index, mode: 4, ...(lod === 'near' ? { material: primitive.material } : {}) };
    if (lod === 'near') for (const image of g.images) {
      const view = original.bufferViews[image.bufferView], at = view.byteOffset || 0;
      image.bufferView = append(binary.subarray(at, at + view.byteLength));
    } else for (const key of ['images', 'textures', 'samplers', 'materials']) delete g[key];
    g.buffers = [{ byteLength: offset }];
    let json = Buffer.from(JSON.stringify(g)); json = Buffer.concat([json, Buffer.alloc((-json.length) & 3, 32)]);
    let data = Buffer.concat(chunks); data = Buffer.concat([data, Buffer.alloc((-data.length) & 3)]);
    const header = Buffer.alloc(20), binHeader = Buffer.alloc(8); header.writeUInt32LE(0x46546c67); header.writeUInt32LE(2, 4); header.writeUInt32LE(28 + json.length + data.length, 8); header.writeUInt32LE(json.length, 12); header.writeUInt32LE(0x4e4f534a, 16); binHeader.writeUInt32LE(data.length); binHeader.writeUInt32LE(0x004e4942, 4);
    fs.writeFileSync(path.join(output, `${name}-${lod}.glb`), Buffer.concat([header, json, binHeader, data]));
    console.log(JSON.stringify({ name, lod, triangles: simplified.length / 3, error: measured, seconds: (Date.now() - started) / 1000 }));
  }
}
