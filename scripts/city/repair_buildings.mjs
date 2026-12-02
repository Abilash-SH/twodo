/** Offline asset repair and LOD simplification using Three.js's bundled MeshoptSimplifier.
 * Usage: node scripts/city/repair_buildings.mjs SOURCE_DIR OUTPUT_DIR [MODEL]
 *
 * 1. Completes unfinished Meshy facades/bays using each supplied model's own geometry and texture UVs:
 *    - apartments: replaces the melted central window column on Back -Z across all 6 storeys with its crisp outer column.
 *    - townhouse: replaces cracked blank plaster panels on Back -Z and Left -X with smooth plaster, central timber posts,
 *      and recessed framed double-windows on both storeys.
 *    - corner: replaces cracked blank plaster bays on Front +Z (F1 left), Right +X (F1), Left -X (F1), and Back -Z (F1-F3)
 *      with smooth plaster and recessed 8-pane windows.
 * 2. Simplifies into near (24,000 tris) and far (16,000-21,500 tris) GLBs while locking clean architectural grafts and outer bounds
 *    (vertices are indexed by position+UV only before simplifying; no 'Permissive' collapses, which smear UV islands).
 * 3. Recomputes crease-aware vertex normals after simplification so zero triangles have inverted shading.
 */
import fs from 'node:fs';
import path from 'node:path';
import { MeshoptSimplifier as simplify } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

const [sourceDir, outputDir, selected] = process.argv.slice(2);
if (!sourceDir || !outputDir) throw new Error('Usage: node scripts/city/repair_buildings.mjs SOURCE_DIR OUTPUT_DIR [MODEL]');
fs.mkdirSync(outputDir, { recursive: true });
await simplify.ready;

const MODELS = ['apartments', 'villa', 'townhouse', 'corner'];
const DIMS = { SCALAR: 1, VEC2: 2, VEC3: 3 };

function readGlb(file) {
  const bytes = fs.readFileSync(file);
  const jsonLen = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLen).toString('utf8'));
  const bin = bytes.subarray(28 + jsonLen);
  const prim = gltf.meshes[0].primitives[0];
  const attr = (index, Type) => {
    const a = gltf.accessors[index], v = gltf.bufferViews[a.bufferView];
    const byteOffset = bin.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0);
    const slice = bin.buffer.slice(byteOffset, byteOffset + a.count * DIMS[a.type] * Type.BYTES_PER_ELEMENT);
    return new Type(slice);
  };
  return {
    gltf,
    bin,
    positions: attr(prim.attributes.POSITION, Float32Array),
    normals: attr(prim.attributes.NORMAL, Float32Array),
    uvs: attr(prim.attributes.TEXCOORD_0, Float32Array),
    indices: attr(prim.indices, Uint32Array),
  };
}

function unpackTriangles(positions, normals, uvs, indices) {
  const tris = [];
  for (let t = 0; t < indices.length; t += 3) {
    const tri = [];
    for (let k = 0; k < 3; k++) {
      const i = indices[t + k];
      tri.push({
        p: [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]],
        n: [normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]],
        uv: [uvs[i * 2], uvs[i * 2 + 1]],
        locked: false,
      });
    }
    tris.push(tri);
  }
  return tris;
}

function faceNormal(tri) {
  const [a, b, c] = tri;
  const ux = b.p[0] - a.p[0], uy = b.p[1] - a.p[1], uz = b.p[2] - a.p[2];
  const vx = c.p[0] - a.p[0], vy = c.p[1] - a.p[1], vz = c.p[2] - a.p[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  return len > 1e-11 ? [nx / len, ny / len, nz / len, len * 0.5] : [0, 1, 0, 0];
}

function centroid(tri) {
  return [
    (tri[0].p[0] + tri[1].p[0] + tri[2].p[0]) / 3,
    (tri[0].p[1] + tri[1].p[1] + tri[2].p[1]) / 3,
    (tri[0].p[2] + tri[1].p[2] + tri[2].p[2]) / 3,
  ];
}

function lerpV(a, b, t, lockEdge = false) {
  return {
    p: [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t, a.p[2] + (b.p[2] - a.p[2]) * t],
    n: [a.n[0] + (b.n[0] - a.n[0]) * t, a.n[1] + (b.n[1] - a.n[1]) * t, a.n[2] + (b.n[2] - a.n[2]) * t],
    uv: [a.uv[0] + (b.uv[0] - a.uv[0]) * t, a.uv[1] + (b.uv[1] - a.uv[1]) * t],
    locked: lockEdge || a.locked || b.locked,
  };
}

function splitHalfPlane(poly, evalFn, lockCut = false) {
  const inside = [], outside = [];
  if (poly.length < 3) return { inside, outside };
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i], nxt = poly[(i + 1) % poly.length];
    const dc = evalFn(cur), dn = evalFn(nxt);
    if (dc >= 0) inside.push(Math.abs(dc) < 1e-6 && lockCut ? { ...cur, locked: true } : cur);
    if (dc <= 0) outside.push(Math.abs(dc) < 1e-6 && lockCut ? { ...cur, locked: true } : cur);
    if ((dc > 0 && dn < 0) || (dc < 0 && dn > 0)) {
      const hit = lerpV(cur, nxt, dc / (dc - dn), lockCut);
      inside.push(hit);
      outside.push(hit);
    }
  }
  return { inside, outside };
}

function fanTriangulate(poly) {
  const out = [];
  for (let i = 1; i + 1 < poly.length; i++) out.push([poly[0], poly[i], poly[i + 1]]);
  return out;
}

/** Cut [u0,u1]x[v0,v1] out of matching triangles (keeping exterior, locking the cut boundary). */
function cutRect(tris, pred, axisU, axisV, u0, u1, v0, v1) {
  const out = [];
  for (const tri of tris) {
    const fn = faceNormal(tri), c = centroid(tri);
    if (!pred(tri, fn, c)) { out.push(tri); continue; }
    const tMinU = Math.min(tri[0].p[axisU], tri[1].p[axisU], tri[2].p[axisU]);
    const tMaxU = Math.max(tri[0].p[axisU], tri[1].p[axisU], tri[2].p[axisU]);
    const tMinV = Math.min(tri[0].p[axisV], tri[1].p[axisV], tri[2].p[axisV]);
    const tMaxV = Math.max(tri[0].p[axisV], tri[1].p[axisV], tri[2].p[axisV]);
    if (tMaxU <= u0 || tMinU >= u1 || tMaxV <= v0 || tMinV >= v1) { out.push(tri); continue; }
    let rem = [tri];
    const cuts = [
      v => u0 - v.p[axisU],
      v => v.p[axisU] - u1,
      v => v0 - v.p[axisV],
      v => v.p[axisV] - v1,
    ];
    for (const cut of cuts) {
      const nextRem = [];
      for (const poly of rem) {
        const { inside: keepSide, outside: holeSide } = splitHalfPlane(poly, cut, true);
        if (keepSide.length >= 3) out.push(...fanTriangulate(keepSide));
        if (holeSide.length >= 3) nextRem.push(holeSide);
      }
      rem = nextRem;
    }
  }
  return out;
}

/** Clip donor triangles strictly inside [u0,u1]x[v0,v1]. */
function cropRect(tris, axisU, axisV, u0, u1, v0, v1) {
  let polys = tris.map(t => [...t]);
  const cuts = [
    v => v.p[axisU] - u0,
    v => u1 - v.p[axisU],
    v => v.p[axisV] - v0,
    v => v1 - v.p[axisV],
  ];
  for (const cut of cuts) {
    const next = [];
    for (const poly of polys) {
      const { inside } = splitHalfPlane(poly, cut, true);
      if (inside.length >= 3) next.push(inside);
    }
    polys = next;
  }
  return polys.flatMap(fanTriangulate);
}

function transformTris(donor, mapPoint, flipWinding = false, lockAll = true) {
  return donor.map(tri => {
    const mapped = tri.map(v => ({
      p: mapPoint(v.p),
      n: [0, 1, 0],
      uv: [v.uv[0], v.uv[1]],
      locked: lockAll || v.locked,
    }));
    return flipWinding ? [mapped[0], mapped[2], mapped[1]] : mapped;
  });
}

/** Build a smooth planar quad (two CCW triangles when viewed from outward normal) mapped to a clean UV patch. */
function makeQuad(p00, p10, p11, p01, uvCenter, uvHalf = 0.005) {
  const [cu, cv] = uvCenter;
  const v00 = { p: p00, n: [0, 1, 0], uv: [cu - uvHalf, cv + uvHalf], locked: true };
  const v10 = { p: p10, n: [0, 1, 0], uv: [cu + uvHalf, cv + uvHalf], locked: true };
  const v11 = { p: p11, n: [0, 1, 0], uv: [cu + uvHalf, cv - uvHalf], locked: true };
  const v01 = { p: p01, n: [0, 1, 0], uv: [cu - uvHalf, cv - uvHalf], locked: true };
  return [[v00, v10, v11], [v00, v11, v01]];
}

/** Build a 5-face outward-extruded rectangular post (front + 4 sides) mapped to a clean timber UV patch. */
function makeBoxOnWall(u0, u1, v0, v1, wBase, wTop, toWorld, flip, uvCenter) {
  const quads = [
    // Front face
    ...makeQuad(toWorld(u0, v0, wTop), toWorld(u1, v0, wTop), toWorld(u1, v1, wTop), toWorld(u0, v1, wTop), uvCenter),
    // Left side
    ...makeQuad(toWorld(u0, v0, wBase), toWorld(u0, v0, wTop), toWorld(u0, v1, wTop), toWorld(u0, v1, wBase), uvCenter),
    // Right side
    ...makeQuad(toWorld(u1, v0, wTop), toWorld(u1, v0, wBase), toWorld(u1, v1, wBase), toWorld(u1, v1, wTop), uvCenter),
    // Top cap
    ...makeQuad(toWorld(u0, v1, wTop), toWorld(u1, v1, wTop), toWorld(u1, v1, wBase), toWorld(u0, v1, wBase), uvCenter),
    // Bottom cap
    ...makeQuad(toWorld(u0, v0, wBase), toWorld(u1, v0, wBase), toWorld(u1, v0, wTop), toWorld(u0, v0, wTop), uvCenter),
  ];
  return flip ? quads.map(t => [t[0], t[2], t[1]]) : quads;
}

function repairApartments(tris) {
  const PLASTER_UV = [0.4121, 0.6348];
  const backWallPred = (_t, fn, c) => c[2] < -0.52 && fn[2] < -0.5;
  // Donor 1: crisp 5-storey outer window column on Back -Z (x in [0.395, 0.708], y in [-0.90, 0.485]), centre x = 0.5515.
  const bodySrc = tris.filter(t => { const fn = faceNormal(t), c = centroid(t); return backWallPred(t, fn, c) && c[0] > 0.36 && c[1] > -0.92 && c[1] < 0.51; });
  const bodyCol = cropRect(bodySrc, 0, 1, 0.395, 0.708, -0.90, 0.485);
  // Donor 2: crisp 6th-storey penthouse window on Back -Z (x in [0.270, 0.575], y in [0.585, 0.875]), centre x = 0.4225.
  const topSrc = tris.filter(t => { const fn = faceNormal(t), c = centroid(t); return backWallPred(t, fn, c) && c[0] > 0.23 && c[1] > 0.56 && c[1] < 0.89; });
  const topCol = cropRect(topSrc, 0, 1, 0.270, 0.575, 0.585, 0.875);

  // Cut out the melted centre strip on Back -Z and replace cleanly with un-split crisp columns + plaster margins.
  let out = cutRect(tris, backWallPred, 0, 1, -0.195, 0.195, -0.90, 0.485);
  out = cutRect(out, backWallPred, 0, 1, -0.185, 0.185, 0.585, 0.875);

  // Scale bodyCol x width (0.313) -> 0.320 [-0.160..+0.160], fill [-0.195..-0.160] & [0.160..0.195] with clean plaster at z = -0.584.
  const bodyScale = 0.320 / (0.708 - 0.395);
  out.push(...transformTris(bodyCol, ([x, y, z]) => [(x - 0.5515) * bodyScale, y, z], false, true));
  //Viewing Back -Z from -Z (outward normal -Z): screen left is +X, screen right is -X. CCW from -Z: (+X,y0) -> (-X,y0) -> (-X,y1) -> (+X,y1).
  out.push(...makeQuad([0.195, -0.90, -0.584], [0.160, -0.90, -0.584], [0.160, 0.485, -0.584], [0.195, 0.485, -0.584], PLASTER_UV));
  out.push(...makeQuad([-0.160, -0.90, -0.584], [-0.195, -0.90, -0.584], [-0.195, 0.485, -0.584], [-0.160, 0.485, -0.584], PLASTER_UV));

  const topScale = 0.305 / (0.575 - 0.270);
  out.push(...transformTris(topCol, ([x, y, z]) => [(x - 0.4225) * topScale, y, z], false, true));
  out.push(...makeQuad([0.185, 0.585, -0.584], [0.1525, 0.585, -0.584], [0.1525, 0.875, -0.584], [0.185, 0.875, -0.584], PLASTER_UV));
  out.push(...makeQuad([-0.1525, 0.585, -0.584], [-0.185, 0.585, -0.584], [-0.185, 0.875, -0.584], [-0.1525, 0.875, -0.584], PLASTER_UV));
  return out;
}

function repairTownhouse(tris) {
  const PLASTER_UV = [0.7051, 0.7168], TIMBER_UV = [0.4590, 0.2246];
  // Donor windows from Right +X (wall x = 0.760): crop tightly around the window frame.
  const rightSrc = tris.filter(t => { const c = centroid(t); return c[0] > 0.725 && c[2] > -0.62 && c[2] < -0.09; });
  const f1Win = cropRect(rightSrc, 2, 1, -0.586, -0.120, -0.688, -0.310); // centre z = -0.353, w = 0.466
  const f2Win = cropRect(rightSrc, 2, 1, -0.568, -0.112, -0.082, 0.292);  // centre z = -0.340, w = 0.456

  let out = tris;
  // Helper to build a clean Smooth Plaster Panel over [U0,U1]x[V0,V1] with two window cutouts [w1a..w1b] and [w2a..w2b].
  function panelWithTwoWindows(U0, U1, V0, V1, wv0, wv1, wuA0, wuA1, wuB0, wuB1, toWorld, flip) {
    let base = makeQuad(toWorld(U0, V0), toWorld(U1, V0), toWorld(U1, V1), toWorld(U0, V1), PLASTER_UV);
    if (flip) base = base.map(t => [t[0], t[2], t[1]]);
    return base;
  }

  // 1. Left -X wall (wall x = -0.763, outward -X: from outside -X, u=+z goes right, v=+y goes up -> CCW is (z0,y0)->(z1,y0)->(z1,y1)->(z0,y1)).
  const isLeftPlaster = (_t, fn, c) => c[0] < -0.73 && fn[0] < -0.75;
  out = cutRect(out, isLeftPlaster, 2, 1, -0.735, 0.735, -0.775, -0.215);
  out = cutRect(out, isLeftPlaster, 2, 1, -0.735, 0.735, -0.135, 0.355);

  let leftPanels = [
    ...panelWithTwoWindows(-0.735, 0.735, -0.775, -0.215, 0, 0, 0, 0, 0, 0, (u, v) => [-0.763, v, u], false),
    ...panelWithTwoWindows(-0.735, 0.735, -0.135, 0.355, 0, 0, 0, 0, 0, 0, (u, v) => [-0.763, v, u], false),
  ];
  for (const targetZ of [-0.38, 0.38]) {
    const dz1 = targetZ - (-0.353), dz2 = targetZ - (-0.340);
    leftPanels = cutRect(leftPanels, () => true, 2, 1, -0.580 + dz1, -0.126 + dz1, -0.682, -0.316);
    leftPanels = cutRect(leftPanels, () => true, 2, 1, -0.562 + dz2, -0.118 + dz2, -0.076, 0.286);
    out.push(...transformTris(f1Win, ([x, y, z]) => [-0.763 - (x - 0.760), y, z + dz1], true, true));
    out.push(...transformTris(f2Win, ([x, y, z]) => [-0.763 - (x - 0.760), y, z + dz2], true, true));
  }
  out.push(...leftPanels);
  // Central vertical timber post on Left -X (proud from -0.763 to -0.784)
  out.push(...makeBoxOnWall(-0.042, 0.042, -0.790, 0.368, -0.761, -0.784, (u, v, w) => [w, v, u], false, TIMBER_UV));

  // 2. Back -Z wall (wall z = -0.755, outward -Z: from outside -Z, u=-x goes right -> use u=+x with flip=true).
  const isBackPlaster = (_t, fn, c) => c[2] < -0.72 && fn[2] < -0.75;
  out = cutRect(out, isBackPlaster, 0, 1, -0.735, 0.735, -0.775, -0.215);
  out = cutRect(out, isBackPlaster, 0, 1, -0.735, 0.735, -0.135, 0.355);

  let backPanels = [
    ...panelWithTwoWindows(-0.735, 0.735, -0.775, -0.215, 0, 0, 0, 0, 0, 0, (u, v) => [u, v, -0.755], true),
    ...panelWithTwoWindows(-0.735, 0.735, -0.135, 0.355, 0, 0, 0, 0, 0, 0, (u, v) => [u, v, -0.755], true),
  ];
  for (const targetX of [-0.38, 0.38]) {
    const dx1 = targetX - (-0.353), dx2 = targetX - (-0.340);
    backPanels = cutRect(backPanels, () => true, 0, 1, -0.580 + dx1, -0.126 + dx1, -0.682, -0.316);
    backPanels = cutRect(backPanels, () => true, 0, 1, -0.562 + dx2, -0.118 + dx2, -0.076, 0.286);
    out.push(...transformTris(f1Win, ([x, y, z]) => [z + dx1, y, -0.755 - (x - 0.760)], false, true));
    out.push(...transformTris(f2Win, ([x, y, z]) => [z + dx2, y, -0.755 - (x - 0.760)], false, true));
  }
  out.push(...backPanels);
  // Central vertical timber post on Back -Z (proud from -0.755 to -0.776)
  out.push(...makeBoxOnWall(-0.042, 0.042, -0.790, 0.368, -0.753, -0.776, (u, v, w) => [u, v, w], true, TIMBER_UV));
  return out;
}

function repairCorner(tris) {
  const PLASTER_UV = [0.5996, 0.4707];
  // Donor: Right +X F2 crisp 8-pane recessed window (wall x = 0.660, z in [-0.295, 0.295], y in [-0.305, -0.012], centre y = -0.1585).
  const rightF2 = tris.filter(t => { const c = centroid(t); return c[0] > 0.548 && c[1] > -0.33 && c[1] < 0.02 && c[2] > -0.33 && c[2] < 0.33; });
  const win = cropRect(rightF2, 2, 1, -0.295, 0.295, -0.305, -0.012);
  const dyF1 = -0.655 - (-0.1585);
  const dyF3 = 0.328 - (-0.1585);

  let out = tris;

  // 1. Right +X F1 (wall x = 0.660, z from -0.54 to +0.245 where front porch recesses)
  out = cutRect(out, (_t, fn, c) => c[0] > 0.62 && fn[0] > 0.75 && c[2] < 0.248, 2, 1, -0.54, 0.245, -0.88, -0.44);
  let rxPanel = makeQuad([0.660, -0.88, -0.54], [0.660, -0.88, 0.245], [0.660, -0.44, 0.245], [0.660, -0.44, -0.54], PLASTER_UV).map(t => [t[0], t[2], t[1]]);
  rxPanel = cutRect(rxPanel, () => true, 2, 1, -0.145 - 0.288 * 0.85, -0.145 + 0.288 * 0.85, -0.300 + dyF1, -0.017 + dyF1);
  out.push(...rxPanel, ...transformTris(win, ([x, y, z]) => [x, y + dyF1, -0.145 + z * 0.85], false, true));

  // 2. Left -X F1 (wall x = -0.660, z from -0.54 to +0.245)
  out = cutRect(out, (_t, fn, c) => c[0] < -0.62 && fn[0] < -0.75 && c[2] < 0.248, 2, 1, -0.54, 0.245, -0.88, -0.44);
  let lxPanel = makeQuad([-0.660, -0.88, -0.54], [-0.660, -0.88, 0.245], [-0.660, -0.44, 0.245], [-0.660, -0.44, -0.54], PLASTER_UV);
  lxPanel = cutRect(lxPanel, () => true, 2, 1, -0.145 - 0.288 * 0.85, -0.145 + 0.288 * 0.85, -0.300 + dyF1, -0.017 + dyF1);
  out.push(...lxPanel, ...transformTris(win, ([x, y, z]) => [-0.660 - (x - 0.660), y + dyF1, -0.145 + z * 0.85], true, true));

  // 3. Front +Z F1 left bay (recessed wall z = 0.255, x in [-0.65, -0.22], outward +Z: u=+x goes right -> flip=false)
  out = cutRect(out, (_t, fn, c) => c[2] > 0.22 && c[2] < 0.31 && fn[2] > 0.75 && c[0] < -0.19, 0, 1, -0.65, -0.22, -0.88, -0.44);
  let fzPanel = makeQuad([-0.65, -0.88, 0.255], [-0.22, -0.88, 0.255], [-0.22, -0.44, 0.255], [-0.65, -0.44, 0.255], PLASTER_UV);
  fzPanel = cutRect(fzPanel, () => true, 0, 1, -0.435 - 0.288 * 0.58, -0.435 + 0.288 * 0.58, -0.300 + dyF1, -0.017 + dyF1);
  out.push(...fzPanel, ...transformTris(win, ([x, y, z]) => [-0.435 - z * 0.58, y + dyF1, 0.255 + (x - 0.660)], false, true));

  // 4. Back -Z F1, F2, F3 (wall z = -0.560, outward -Z: u=+x with flip=true)
  const isBackWall = (_t, fn, c) => c[2] < -0.52 && c[2] > -0.61 && fn[2] < -0.75;
  for (const [dy, yLo, yHi] of [[dyF1, -0.88, -0.44], [0, -0.34, 0.03], [dyF3, 0.14, 0.50]]) {
    out = cutRect(out, isBackWall, 0, 1, -0.64, 0.64, yLo, yHi);
    let bzPanel = makeQuad([-0.64, yLo, -0.560], [0.64, yLo, -0.560], [0.64, yHi, -0.560], [-0.64, yHi, -0.560], PLASTER_UV).map(t => [t[0], t[2], t[1]]);
    for (const cx of [-0.33, 0.33]) {
      bzPanel = cutRect(bzPanel, () => true, 0, 1, cx - 0.288 * 0.76, cx + 0.288 * 0.76, -0.300 + dy, -0.017 + dy);
      out.push(...transformTris(win, ([x, y, z]) => [cx + z * 0.76, y + dy, -0.560 - (x - 0.660)], false, true));
    }
    out.push(...bzPanel);
  }
  return out;
}

function trimHiddenBottom(tris) {
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let sampleUv = [0.5, 0.5];
  for (const tri of tris) for (const v of tri) {
    minX = Math.min(minX, v.p[0]); maxX = Math.max(maxX, v.p[0]);
    minY = Math.min(minY, v.p[1]); maxY = Math.max(maxY, v.p[1]);
    minZ = Math.min(minZ, v.p[2]); maxZ = Math.max(maxZ, v.p[2]);
  }
  const kept = [];
  for (const tri of tris) {
    const fn = faceNormal(tri);
    if (fn[3] < 1e-10) continue;
    const maxTriY = Math.max(tri[0].p[1], tri[1].p[1], tri[2].p[1]);
    if (maxTriY <= minY + 0.004 && fn[1] < -0.92) {
      sampleUv = tri[0].uv;
      continue;
    }
    kept.push(tri);
  }
  const b0 = { p: [minX, minY, minZ], n: [0, -1, 0], uv: sampleUv, locked: true };
  const b1 = { p: [maxX, minY, minZ], n: [0, -1, 0], uv: sampleUv, locked: true };
  const b2 = { p: [maxX, minY, maxZ], n: [0, -1, 0], uv: sampleUv, locked: true };
  const b3 = { p: [minX, minY, maxZ], n: [0, -1, 0], uv: sampleUv, locked: true };
  kept.push([b0, b1, b2], [b0, b2, b3]);
  return kept;
}

/** Index by (pos, uv) ONLY for simplification so smooth surfaces collapse freely while UV islands stay clean. */
function buildSimplifierInput(tris) {
  const vMap = new Map();
  const posArr = [], uvArr = [], lockArr = [], idxArr = [];
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const tri of tris) for (const v of tri) {
    for (let ax = 0; ax < 3; ax++) { min[ax] = Math.min(min[ax], v.p[ax]); max[ax] = Math.max(max[ax], v.p[ax]); }
  }
  for (const tri of tris) {
    const fn = faceNormal(tri);
    if (fn[3] < 1e-11) continue;
    const triIdx = [];
    for (let k = 0; k < 3; k++) {
      const v = tri[k];
      const key = `${Math.round(v.p[0] * 32768)},${Math.round(v.p[1] * 32768)},${Math.round(v.p[2] * 32768)}|${Math.round(v.uv[0] * 16384)},${Math.round(v.uv[1] * 16384)}`;
      let vi = vMap.get(key);
      const isExtreme = [0, 1, 2].some(ax => Math.abs(v.p[ax] - min[ax]) < 1e-4 || Math.abs(v.p[ax] - max[ax]) < 1e-4);
      if (vi === undefined) {
        vi = posArr.length / 3;
        vMap.set(key, vi);
        posArr.push(v.p[0], v.p[1], v.p[2]);
        uvArr.push(v.uv[0], v.uv[1]);
        lockArr.push(v.locked || isExtreme ? 1 : 0);
      } else if (v.locked || isExtreme) {
        lockArr[vi] = 1;
      }
      triIdx.push(vi);
    }
    if (triIdx[0] !== triIdx[1] && triIdx[1] !== triIdx[2] && triIdx[2] !== triIdx[0]) {
      idxArr.push(triIdx[0], triIdx[1], triIdx[2]);
    }
  }
  return {
    positions: new Float32Array(posArr),
    uvs: new Float32Array(uvArr),
    lock: new Uint8Array(lockArr),
    indices: new Uint32Array(idxArr),
  };
}

/** Compute clean crease-aware vertex normals AFTER simplification (guarantees zero inverted normal triangles). */
function computeCreaseNormals(positions, uvs, indices) {
  const dummyNormals = new Float32Array(positions.length);
  const tris = unpackTriangles(positions, dummyNormals, uvs, indices);
  const COS_CREASE = Math.cos(38 * Math.PI / 180);
  const fns = tris.map(faceNormal);
  const posKey = p => `${Math.round(p[0] * 20000)},${Math.round(p[1] * 20000)},${Math.round(p[2] * 20000)}`;
  const atPos = new Map();
  tris.forEach((tri, ti) => {
    if (fns[ti][3] <= 0) return;
    for (let k = 0; k < 3; k++) {
      const key = posKey(tri[k].p);
      let list = atPos.get(key);
      if (!list) { list = []; atPos.set(key, list); }
      list.push(ti);
    }
  });

  const vMap = new Map();
  const posArr = [], normArr = [], uvArr = [], idxArr = [];
  for (let ti = 0; ti < tris.length; ti++) {
    const fn = fns[ti];
    if (fn[3] <= 0) continue;
    const tri = tris[ti];
    const triIdx = [];
    for (let k = 0; k < 3; k++) {
      const v = tri[k], pKey = posKey(v.p), neighbors = atPos.get(pKey) || [ti];
      let nx = 0, ny = 0, nz = 0;
      for (const ni of neighbors) {
        const nfn = fns[ni];
        if (fn[0] * nfn[0] + fn[1] * nfn[1] + fn[2] * nfn[2] >= COS_CREASE) {
          nx += nfn[0] * nfn[3]; ny += nfn[1] * nfn[3]; nz += nfn[2] * nfn[3];
        }
      }
      let len = Math.hypot(nx, ny, nz);
      if (len < 1e-9) { nx = fn[0]; ny = fn[1]; nz = fn[2]; }
      else { nx /= len; ny /= len; nz /= len; }
      if (nx * fn[0] + ny * fn[1] + nz * fn[2] < 0.25) {
        nx = fn[0]; ny = fn[1]; nz = fn[2];
      }
      const fullKey = `${pKey}|${Math.round(nx * 1000)},${Math.round(ny * 1000)},${Math.round(nz * 1000)}|${Math.round(v.uv[0] * 16384)},${Math.round(v.uv[1] * 16384)}`;
      let vi = vMap.get(fullKey);
      if (vi === undefined) {
        vi = posArr.length / 3;
        vMap.set(fullKey, vi);
        posArr.push(v.p[0], v.p[1], v.p[2]);
        normArr.push(nx, ny, nz);
        uvArr.push(v.uv[0], v.uv[1]);
      }
      triIdx.push(vi);
    }
    if (triIdx[0] !== triIdx[1] && triIdx[1] !== triIdx[2] && triIdx[2] !== triIdx[0]) {
      idxArr.push(triIdx[0], triIdx[1], triIdx[2]);
    }
  }
  return {
    positions: new Float32Array(posArr),
    normals: new Float32Array(normArr),
    uvs: new Float32Array(uvArr),
    indices: new Uint32Array(idxArr),
  };
}

function writeGlb(file, templateGltf, templateBin, mesh, lod) {
  const g = structuredClone(templateGltf);
  g.bufferViews = []; g.accessors = []; g.buffers = [];
  const chunks = [];
  let offset = 0;
  const append = (buf, target) => {
    const pad = (-offset) & 3;
    if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
    const idx = g.bufferViews.length;
    g.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, ...(target ? { target } : {}) });
    chunks.push(buf);
    offset += buf.length;
    return idx;
  };
  const access = (arr, type, componentType, target, bounds = {}) => {
    const view = append(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), target);
    const idx = g.accessors.length;
    g.accessors.push({ bufferView: view, componentType, count: arr.length / DIMS[type], type, ...bounds });
    return idx;
  };
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.positions.length; i++) {
    const ax = i % 3;
    min[ax] = Math.min(min[ax], mesh.positions[i]);
    max[ax] = Math.max(max[ax], mesh.positions[i]);
  }
  const posAcc = access(mesh.positions, 'VEC3', 5126, 34962, { min, max });
  const normAcc = access(mesh.normals, 'VEC3', 5126, 34962);
  const uvAcc = access(mesh.uvs, 'VEC2', 5126, 34962);
  const idxAcc = access(mesh.indices, 'SCALAR', 5125, 34963);
  const origMat = templateGltf.meshes[0].primitives[0].material;
  g.meshes[0].primitives[0] = {
    attributes: { POSITION: posAcc, NORMAL: normAcc, TEXCOORD_0: uvAcc },
    indices: idxAcc,
    mode: 4,
    ...(lod === 'near' ? { material: origMat } : {}),
  };
  if (lod === 'near') {
    for (const img of g.images) {
      const origView = templateGltf.bufferViews[img.bufferView];
      const at = origView.byteOffset || 0;
      img.bufferView = append(Buffer.from(templateBin.subarray(at, at + origView.byteLength)));
    }
  } else {
    for (const key of ['images', 'textures', 'samplers', 'materials']) delete g[key];
  }
  g.buffers = [{ byteLength: offset }];
  let jsonBuf = Buffer.from(JSON.stringify(g));
  jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc((-jsonBuf.length) & 3, 32)]);
  let binBuf = Buffer.concat(chunks);
  binBuf = Buffer.concat([binBuf, Buffer.alloc((-binBuf.length) & 3)]);
  const header = Buffer.alloc(20), binHeader = Buffer.alloc(8);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + jsonBuf.length + binBuf.length, 8);
  header.writeUInt32LE(jsonBuf.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  binHeader.writeUInt32LE(binBuf.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  fs.writeFileSync(file, Buffer.concat([header, jsonBuf, binHeader, binBuf]));
}

for (const name of MODELS) {
  if (selected && selected !== name) continue;
  const started = Date.now();
  const srcFile = path.join(sourceDir, `${name}-near.glb`);
  const src = readGlb(srcFile);
  let tris = unpackTriangles(src.positions, src.normals, src.uvs, src.indices);
  if (name === 'apartments') tris = repairApartments(tris);
  else if (name === 'townhouse') tris = repairTownhouse(tris);
  else if (name === 'corner') tris = repairCorner(tris);
  tris = trimHiddenBottom(tris);

  const base = buildSimplifierInput(tris);
  for (const [lod, targetTris, maxErr, uvWeight, flags] of [
    ['near', 24000, 0.010, 5.0, []],
    ['far', 15000, 0.016, 5.0, []],
  ]) {
    const targetIndices = Math.min(base.indices.length, targetTris * 3);
    const [simplified, measured] = simplify.simplifyWithAttributes(
      base.indices, base.positions, 3, base.uvs, 2, [uvWeight, uvWeight], base.lock, targetIndices, maxErr, flags,
    );
    const [remap, count] = simplify.compactMesh(simplified);
    const compact = (data, stride) => {
      const res = new Float32Array(count * stride);
      for (let i = 0; i < remap.length; i++) {
        if (remap[i] !== 0xffffffff) for (let j = 0; j < stride; j++) res[remap[i] * stride + j] = data[i * stride + j];
      }
      return res;
    };
    const finalMesh = computeCreaseNormals(compact(base.positions, 3), compact(base.uvs, 2), simplified);
    writeGlb(path.join(outputDir, `${name}-${lod}.glb`), src.gltf, src.bin, finalMesh, lod);
    console.log(JSON.stringify({
      name, lod, triangles: finalMesh.indices.length / 3, error: +measured.toFixed(5), seconds: +((Date.now() - started) / 1000).toFixed(2),
    }));
  }
}
