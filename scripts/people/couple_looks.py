"""Build the two couple looks from the MIT Rocketbox files in public/people (docs/characters.md, "The couple looks").

Run from the repository root with python3 scripts/people/couple_looks.py (NumPy, SciPy and Pillow).
  m18 (male, caramel skin, espresso hair) from m06: an open olive overshirt over a cream tee, chest pockets, sleeves
      rolled to the forearm, charcoal cargo joggers with ribbed cuffs, cream sneakers, a full groomed beard, darker
      hair, a chain with a tag and a watch.
  f15 (female, honey skin, chestnut hair) from f03: a brick-red overshirt over a white ribbed tank, sleeves rolled
      below the elbow, beige cargo trousers with a brown belt, white sneakers, long dark-brown hair, light freckles,
      hoop earrings, a pendant, a watch and a bracelet.
Only the colour pictures are repainted (from where each texel sits on the body, not by hand) and small accessories
are added as meshes that follow a bone. The rig, its weights and the motion stay exactly as in the original files.
The looks follow the owner's private notes; nothing from them is copied into the files.
"""
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

PEOPLE = Path('public/people')
DEBUG = {}  # masks by name, for looking at what was painted where (not used by the build)
DT = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
SZ = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


# ---------- glTF in and out ----------
class Glb:
    def __init__(self, path):
        src = Path(path).read_bytes()
        length = struct.unpack_from('<I', src, 12)[0]
        self.gltf = json.loads(src[20:20 + length])
        buffer = src[28 + length:]
        self.views, self.accessors = self.gltf['bufferViews'], self.gltf['accessors']
        self.data = [buffer[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in self.views]

    def read(self, index):
        a = self.accessors[index]
        assert 'byteStride' not in self.views[a['bufferView']]
        return np.frombuffer(self.data[a['bufferView']], DT[a['componentType']], offset=a.get('byteOffset', 0),
                             count=a['count'] * SZ[a['type']]).reshape(a['count'], -1)

    def add(self, values, component, kind, target=None, bounds=False):
        values = np.ascontiguousarray(values.astype(DT[component]))
        self.views.append({'buffer': 0, **({'target': target} if target else {})})
        self.data.append(values.tobytes())
        accessor = {'bufferView': len(self.views) - 1, 'componentType': component, 'type': kind, 'count': len(values)}
        if bounds:
            accessor['min'] = values.min(0).tolist()
            accessor['max'] = values.max(0).tolist()
        self.accessors.append(accessor)
        return len(self.accessors) - 1

    def image(self, material):
        texture = self.gltf['materials'][material]['pbrMetallicRoughness']['baseColorTexture']['index']
        source = self.gltf['textures'][texture]['source']
        view = self.gltf['images'][source]['bufferView']
        return source, Image.open(io.BytesIO(self.data[view]))

    def set_image(self, source, image, mime):
        out = io.BytesIO()
        if mime == 'image/png':
            image.save(out, 'PNG', optimize=True)
        else:
            image.convert('RGB').save(out, 'JPEG', quality=88, optimize=True)
        info = self.gltf['images'][source]
        self.data[info['bufferView']] = out.getvalue()
        info['mimeType'] = mime

    def save(self, path):
        packed = bytearray()
        for view, chunk in zip(self.views, self.data):
            view.update(byteOffset=len(packed), byteLength=len(chunk))
            packed += chunk + bytes(-len(chunk) % 4)
        self.gltf['buffers'] = [{'byteLength': len(packed)}]
        manifest = json.dumps(self.gltf, separators=(',', ':')).encode()
        manifest += b' ' * (-len(manifest) % 4)
        result = struct.pack('<4sII', b'glTF', 2, 28 + len(manifest) + len(packed))
        result += struct.pack('<I4s', len(manifest), b'JSON') + manifest + struct.pack('<I4s', len(packed), b'BIN\0') + packed
        Path(path).write_bytes(result)
        return len(result)


# ---------- where each texel sits on the body ----------
def surface(glb, primitive, size, mesh=0):
    """For every texel: the bind-pose position (metres, y up, +z in front, +x the person's left) and normal it shows."""
    p = glb.gltf['meshes'][mesh]['primitives'][primitive]
    pos = glb.read(p['attributes']['POSITION']).astype(np.float64)
    nrm = glb.read(p['attributes']['NORMAL']).astype(np.float64)
    uv = glb.read(p['attributes']['TEXCOORD_0']).astype(np.float64)
    tris = glb.read(p['indices']).reshape(-1, 3)
    W, H = size
    P = np.full((H, W, 3), np.nan, np.float32)
    N = np.zeros((H, W, 3), np.float32)
    px, py = uv[:, 0] * W - .5, uv[:, 1] * H - .5
    for a, b, c in tris:
        xs, ys = px[[a, b, c]], py[[a, b, c]]
        x0, x1 = max(int(np.floor(xs.min())), 0), min(int(np.ceil(xs.max())), W - 1)
        y0, y1 = max(int(np.floor(ys.min())), 0), min(int(np.ceil(ys.max())), H - 1)
        d = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2])
        if x1 < x0 or y1 < y0 or abs(d) < 1e-12:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        l0 = ((ys[1] - ys[2]) * (gx - xs[2]) + (xs[2] - xs[1]) * (gy - ys[2])) / d
        l1 = ((ys[2] - ys[0]) * (gx - xs[2]) + (xs[0] - xs[2]) * (gy - ys[2])) / d
        inside = (l0 >= -.02) & (l1 >= -.02) & (1 - l0 - l1 >= -.02)
        weights = np.stack([l0[inside], l1[inside], 1 - l0[inside] - l1[inside]], 1)
        P[gy[inside], gx[inside]] = weights @ pos[[a, b, c]]
        N[gy[inside], gx[inside]] = weights @ nrm[[a, b, c]]
    mask = ~np.isnan(P[..., 0])
    # the texture's separate pieces (islands), told apart before the edges are grown
    labels, count = ndimage.label(ndimage.binary_closing(mask, iterations=2))
    for _ in range(4):  # a few texels past each edge, for filtering at seams
        grown = mask.copy()
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            fill = np.roll(np.roll(mask, dy, 0), dx, 1) & ~grown
            P[fill] = np.roll(np.roll(P, dy, 0), dx, 1)[fill]
            N[fill] = np.roll(np.roll(N, dy, 0), dx, 1)[fill]
            grown |= fill
        mask = grown
    P = np.nan_to_num(P, nan=-9)
    grown = ndimage.grey_dilation(labels, size=(9, 9))
    labels = np.where(labels > 0, labels, grown)
    return P[..., 0], P[..., 1], P[..., 2], N, mask, labels


def pieces(labels, x, y, rule):
    """The islands for which rule(stats) holds; stats has y and |x| ranges and medians of each island."""
    out = np.zeros(labels.shape, bool)
    for i in range(1, labels.max() + 1):
        sel = labels == i
        if sel.sum() < 30:
            continue
        ys, axs = y[sel], np.abs(x[sel])
        st = {'y0': np.percentile(ys, 2), 'y1': np.percentile(ys, 98), 'y': np.median(ys), 'x0': np.percentile(axs, 2),
              'x1': np.percentile(axs, 98), 'x': np.median(axs), 'n': sel.sum()}
        if rule(st):
            out |= sel
    return out


# ---------- colour ----------
def to_linear(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def hexc(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def luminance(rgb):
    return to_linear(rgb) @ np.array([.2126, .7152, .0722])


def hsv(rgb):
    mx, mn = rgb.max(-1), rgb.min(-1)
    d = mx - mn + 1e-9
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6
    return h % 1, np.where(mx > 0, (mx - mn) / (mx + 1e-9), 0), mx


def smooth(t, a, b):
    t = np.clip((t - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blur(mask, radius=1):
    m = mask.astype(np.float32)
    for _ in range(radius):
        m = (m + np.roll(m, 1, 0) + np.roll(m, -1, 0) + np.roll(m, 1, 1) + np.roll(m, -1, 1)) / 5
    return m


def recolour(rgb, weight, target, contrast=1., reference=None, keep=0.):
    """Paint `target` where weight > 0, keeping the folds and shading: the new brightness follows the old one."""
    L = luminance(rgb)
    sel = weight > .5
    ref = reference if reference is not None else (np.median(L[sel]) if sel.any() else .2)
    shade = np.clip((L / max(ref, 1e-4)) ** contrast, 0, 3)[..., None]
    painted = to_srgb(to_linear(target) * shade)
    painted = painted * (1 - keep) + rgb * keep
    w = np.clip(weight, 0, 1)[..., None]
    return rgb * (1 - w) + painted * w


def ramp(rgb, weight, stops, gamma=1.):
    """Map brightness onto a colour ramp (for hair): stops are (brightness 0..1 within the region, colour)."""
    L = luminance(rgb)
    sel = weight > .5
    lo, hi = (np.percentile(L[sel], 2), np.percentile(L[sel], 99.5)) if sel.any() else (0, 1)
    t = np.clip((L - lo) / max(hi - lo, 1e-4), 0, 1) ** gamma
    out = np.zeros_like(rgb)
    keys = [s for s, _ in stops]
    cols = np.array([to_linear(hexc(c)) for _, c in stops])
    for ch in range(3):
        out[..., ch] = np.interp(t, keys, cols[:, ch])
    w = np.clip(weight, 0, 1)[..., None]
    return rgb * (1 - w) + to_srgb(out) * w


def multiply(rgb, weight, factor):
    w = np.clip(weight, 0, 1)[..., None]
    factor = np.asarray(factor, np.float32)
    if factor.ndim == 2:
        factor = factor[..., None]
    return rgb * (1 - w) + to_srgb(to_linear(rgb) * factor) * w


def paint(rgb, weight, colour, opacity=1.):
    w = np.clip(weight * opacity, 0, 1)[..., None]
    return rgb * (1 - w) + hexc(colour) * w


def noise(shape, seed, scale=1):
    r = np.random.default_rng(seed).random(shape).astype(np.float32)
    for _ in range(scale):
        r = (r + np.roll(r, 1, 0) + np.roll(r, 1, 1) + np.roll(np.roll(r, 1, 0), 1, 1)) / 4
    return (r - r.mean()) / (r.std() + 1e-6)


def box(x, y, x0, x1, y0, y1):
    """Inside a rectangle, with the distance to its nearest edge (metres)."""
    inside = (x > x0) & (x < x1) & (y > y0) & (y < y1)
    edge = np.minimum(np.minimum(x - x0, x1 - x), np.minimum(y - y0, y1 - y))
    return inside, edge


# ---------- accessories: small meshes that follow a bone ----------
def bind_matrices(glb):
    skin = glb.gltf['skins'][0]
    ibm = glb.read(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)  # column-major
    return {glb.gltf['nodes'][j]['name']: (node, ibm[i]) for i, (j, node) in enumerate(zip(skin['joints'], skin['joints']))}


def joint_world(glb, name):
    node, ibm = bind_matrices(glb)[name]
    return np.linalg.inv(ibm)


def attach(glb, bone, name, parts):
    """parts: [(positions (n,3) in metres in the bind pose, normals, triangles, material index)]. One node per bone."""
    node, ibm = bind_matrices(glb)[bone]
    primitives = []
    for pos, nrm, tris, material in parts:
        local = (ibm @ np.c_[pos, np.ones(len(pos))].T).T[:, :3]
        nlocal = (np.linalg.inv(ibm[:3, :3]).T @ nrm.T).T
        nlocal /= np.linalg.norm(nlocal, axis=1, keepdims=True) + 1e-9
        primitives.append({'attributes': {'POSITION': glb.add(local.astype(np.float32), 5126, 'VEC3', 34962, True),
                                          'NORMAL': glb.add(nlocal.astype(np.float32), 5126, 'VEC3', 34962)},
                           'indices': glb.add(tris.astype(np.uint16).reshape(-1, 1), 5123, 'SCALAR', 34963), 'material': material})
    glb.gltf['meshes'].append({'name': name, 'primitives': primitives})
    glb.gltf['nodes'].append({'name': name, 'mesh': len(glb.gltf['meshes']) - 1})
    glb.gltf['nodes'][node].setdefault('children', []).append(len(glb.gltf['nodes']) - 1)


def material(glb, name, colour, roughness):
    glb.gltf['materials'].append({'name': name, 'pbrMetallicRoughness': {
        'baseColorFactor': [*to_linear(hexc(colour)).tolist(), 1], 'metallicFactor': 0, 'roughnessFactor': roughness}})
    return len(glb.gltf['materials']) - 1


def tube(points, radius, sides=8, closed=False):
    """A round tube along a polyline."""
    points = np.asarray(points, float)
    n = len(points)
    tangents = np.gradient(points, axis=0) if not closed else np.roll(points, -1, 0) - np.roll(points, 1, 0)
    tangents /= np.linalg.norm(tangents, axis=1, keepdims=True)
    up = np.array([0, 0, 1.]) if abs(tangents[0] @ [0, 0, 1]) < .9 else np.array([1, 0, 0.])
    pos, nrm = [], []
    for p, t in zip(points, tangents):
        a = np.cross(t, up); a /= np.linalg.norm(a); b = np.cross(t, a)
        for k in range(sides):
            ang = 2 * np.pi * k / sides
            d = a * np.cos(ang) + b * np.sin(ang)
            pos.append(p + d * radius); nrm.append(d)
    tris = []
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for k in range(sides):
            k2 = (k + 1) % sides
            tris += [(i * sides + k, j * sides + k, j * sides + k2), (i * sides + k, j * sides + k2, i * sides + k2)]
    return np.array(pos), np.array(nrm), np.array(tris)


def cuboid(centre, size, axes):
    """A box with its own axes (3 unit vectors: width, height, depth)."""
    c, (w, h, d) = np.asarray(centre, float), size
    ax = [np.asarray(a, float) / np.linalg.norm(a) for a in axes]
    pos, nrm, tris = [], [], []
    for axis, half, (u, v) in ((0, w, (1, 2)), (1, h, (2, 0)), (2, d, (0, 1))):
        for sign in (1, -1):
            n = ax[axis] * sign
            base = len(pos)
            for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                pos.append(c + n * half / 2 + ax[u] * su * (size[u] / 2) + ax[v] * sv * (size[v] / 2))
                nrm.append(n)
            quad = [(base, base + 1, base + 2), (base, base + 2, base + 3)]
            tris += quad if sign > 0 else [(a, cc, b) for a, b, cc in quad]
    return np.array(pos), np.array(nrm), np.array(tris)


def disc(centre, normal, radius, depth, sides=20):
    """A short cylinder (a watch face)."""
    normal = np.asarray(normal, float) / np.linalg.norm(normal)
    a = np.cross(normal, [0, 1, 0] if abs(normal[1]) < .9 else [1, 0, 0]); a /= np.linalg.norm(a)
    b = np.cross(normal, a)
    ring = [a * np.cos(t) + b * np.sin(t) for t in np.linspace(0, 2 * np.pi, sides, endpoint=False)]
    pos, nrm, tris = [], [], []
    for side in (1, -1):
        base = len(pos)
        pos.append(np.asarray(centre) + normal * depth / 2 * side); nrm.append(normal * side)
        for r in ring:
            pos.append(np.asarray(centre) + normal * depth / 2 * side + r * radius); nrm.append(normal * side)
        for k in range(sides):
            t = (base, base + 1 + k, base + 1 + (k + 1) % sides)
            tris.append(t if side > 0 else (t[0], t[2], t[1]))
    base = len(pos)
    for r in ring:
        for side in (1, -1):
            pos.append(np.asarray(centre) + normal * depth / 2 * side + r * radius); nrm.append(r)
    for k in range(sides):
        a0, b0, a1, b1 = base + 2 * k, base + 2 * k + 1, base + 2 * ((k + 1) % sides), base + 2 * ((k + 1) % sides) + 1
        tris += [(a0, b0, b1), (a0, b1, a1)]
    return np.array(pos), np.array(nrm), np.array(tris)


def merge(*parts):
    pos, nrm, tris, offset = [], [], [], 0
    for p, n, t in parts:
        pos.append(p); nrm.append(n); tris.append(t + offset); offset += len(p)
    return np.concatenate(pos), np.concatenate(nrm), np.concatenate(tris)


def wrist(glb, side):
    """Where a watch sits: a little up the forearm from the hand, the forearm's axis and the back of the wrist."""
    fore = joint_world(glb, f'Bip01 {side} Forearm')[:3, 3]
    hand = joint_world(glb, f'Bip01 {side} Hand')[:3, 3]
    axis = (hand - fore) / np.linalg.norm(hand - fore)
    centre = hand - axis * .035
    body = glb.read(glb.gltf['meshes'][0]['primitives'][0]['attributes']['POSITION']).astype(float)
    rel = body - centre
    along = rel @ axis
    near = np.abs(along) < .012
    radial = rel[near] - np.outer(along[near], axis)
    r = np.linalg.norm(radial, axis=1)
    radius = np.percentile(r[r < .06], 90) if (r < .06).any() else .028
    back = np.array([0, 1., 0]) - axis * axis[1]
    return centre, axis, back / np.linalg.norm(back), radius


def watch(glb, side, strap_colour, face_colour, rim_colour):
    centre, axis, back, radius = wrist(glb, side)
    a = back
    b = np.cross(axis, a)
    ring = [centre + (a * np.cos(t) + b * np.sin(t)) * (radius + .004) for t in np.linspace(0, 2 * np.pi, 28, endpoint=False)]
    strap = []
    for half in (-.009, .009):
        strap.append(tube([p + axis * half for p in ring], .0035, 6, closed=True))
    face_centre = centre + back * (radius + .008)
    strap_mat, face_mat, rim_mat = material(glb, 'twodo_strap', strap_colour, .55), material(glb, 'twodo_face', face_colour, .2), material(glb, 'twodo_rim', rim_colour, .25)
    rim = disc(face_centre, back, .0175, .006)
    face = disc(face_centre + back * .0032, back, .0145, .0012)
    attach(glb, f'Bip01 {side} Forearm', f'TwodoWatch{side}', [(*merge(*strap), strap_mat), (*rim, rim_mat), (*face, face_mat)])


def front_z(glb, x, y):
    """How far forward the body (or neck) is at (x, y): a ray from the front, against the body and head triangles."""
    best = -1.
    for p in glb.gltf['meshes'][0]['primitives'][:2]:
        pts = glb.read(p['attributes']['POSITION']).astype(float)
        tri = pts[glb.read(p['indices']).reshape(-1, 3)]
        o, d = np.array([x, y, 1.]), np.array([0, 0, -1.])
        e1, e2 = tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
        q = np.cross(d, e2)
        det = np.einsum('ij,ij->i', e1, q)
        ok = np.abs(det) > 1e-12
        inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
        t0 = o - tri[:, 0]
        u = np.einsum('ij,ij->i', t0, q) * inv
        r = np.cross(t0, e1)
        w = (d @ r.T) * inv
        t = np.einsum('ij,ij->i', e2, r) * inv
        hit = ok & (u >= 0) & (w >= 0) & (u + w <= 1) & (t > 0)
        if hit.any():
            best = max(best, 1 - t[hit].min())
    if best < -.5:
        raise ValueError(f'no surface at {x:.3f}, {y:.3f}')
    return best


def chain(glb, top_y, low_y, half_width, back_z, colour, pendant):
    """A fine chain from the sides of the neck down to a pendant on the chest, following the body (Bip01 Spine2)."""
    pts = []
    front = lambda y: front_z(glb, 0, y) + .006
    for t in np.linspace(-1, 1, 33):
        x = half_width * np.sin(t * np.pi / 2)
        y = low_y + (top_y - low_y) * abs(t) ** 1.6
        z = front_z(glb, x, y) + .005 if abs(t) < .6 else (front_z(glb, x, y) + .005) * (1 - (abs(t) - .6) / .4) + back_z * ((abs(t) - .6) / .4)
        pts.append((x, y, z))
    link = material(glb, 'twodo_chain', colour, .3)
    parts = [(*tube(pts, .0012, 5), link)]
    parts += pendant(front(low_y - .012), link)
    attach(glb, 'Bip01 Spine2', 'TwodoChain', parts)


# ---------- the two looks ----------
def image_array(image):
    return np.asarray(image.convert('RGB')).astype(np.float32) / 255


def save_rgb(glb, source, rgb):
    glb.set_image(source, Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)), 'image/jpeg')


def hair_cards(glb, stops, gamma=1.):
    """The see-through hair (and lashes) picture: recoloured along a ramp, its alpha untouched."""
    source, image = glb.image(2)
    rgba = np.asarray(image.convert('RGBA')).astype(np.float32) / 255
    rgb, alpha = rgba[..., :3], rgba[..., 3]
    rgb = ramp(rgb, (alpha > .02).astype(np.float32), stops, gamma)
    out = np.dstack([rgb, alpha])
    glb.set_image(source, Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), 'RGBA'), 'image/png')


def strokes(shape, seed, stretch):
    """Fine hair-like noise: speckle smeared along one texture direction."""
    r = np.random.default_rng(seed).random(shape).astype(np.float32)
    r = ndimage.uniform_filter1d(r, stretch, axis=0)
    return (r - r.mean()) / (r.std() + 1e-6)


def along_forearm(glb, x, y, z):
    """Metres past the elbow, along the forearm, for every texel on an arm (else -1): sleeves end square to the arm."""
    t = np.full(x.shape, -1.)
    for side, sign in (('L', 1), ('R', -1)):
        elbow = joint_world(glb, f'Bip01 {side} Forearm')[:3, 3]
        hand = joint_world(glb, f'Bip01 {side} Hand')[:3, 3]
        d = (hand - elbow) / np.linalg.norm(hand - elbow)
        arm = (x * sign > .19)
        t = np.where(arm, (x - elbow[0]) * d[0] + (y - elbow[1]) * d[1] + (z - elbow[2]) * d[2], t)
    return t


def build_m18():
    glb = Glb(PEOPLE / 'm06.glb')
    # ----- body: an open olive overshirt over a cream tee, charcoal cargo joggers, cream trainers, tan hands
    source, image = glb.image(0)
    rgb = image_array(image)
    x, y, z, N, mask, labels = surface(glb, 0, image.size)
    ax = np.abs(x)
    hands = pieces(labels, x, y, lambda t: t['x0'] > .42 and t['y'] > .85 and t['n'] > 15000)
    band = pieces(labels, x, y, lambda t: t['x0'] > .45 and t['n'] < 8000 and t['y'] > .9)  # the wristbands
    shoes = pieces(labels, x, y, lambda t: t['y1'] < .16)
    legs = pieces(labels, x, y, lambda t: t['y0'] < .2 and t['y1'] > .5 and t['x1'] < .3)
    shirt = mask & ~hands & ~band & ~shoes & ~legs
    front = (z > 0) & (N[..., 2] > .25)
    open_top = y[shirt & front & (ax < .02)].max()
    tee = shirt & front & (ax < .056)
    placket = shirt & front & (ax >= .056) & (ax < .068)
    t = along_forearm(glb, x, y, z)
    rolled = shirt & (t > .03) & (t < .058)
    forearm = shirt & (t >= .058)
    DEBUG['m18'] = {'shirt': shirt, 'tee': tee, 'hands': hands, 'band': band, 'shoes': shoes, 'legs': legs, 'forearm': forearm, 'rolled': rolled}
    tan = hexc('#bf8964')
    skin_level = np.median(luminance(rgb)[hands & (rgb.mean(-1) > .45)])
    rgb = recolour(rgb, blur(shirt & ~tee & ~forearm, 1), hexc('#4d523a'), .85)
    # the tee: the shirt's own placket and buttons softened away, only its folds kept
    soft = ndimage.uniform_filter(rgb, size=(17, 17, 1))
    rgb = np.where(tee[..., None], soft, rgb)
    rgb = recolour(rgb, blur(tee, 1), hexc('#e6ddcc'), .35)
    collar = tee & (y > open_top - .03)
    rgb = np.where(collar[..., None], ndimage.uniform_filter(rgb, size=(31, 31, 1)), rgb)
    rgb = multiply(rgb, blur(placket, 1), .72)
    for by in np.arange(open_top - .06, .99, -.075):
        rgb = paint(rgb, blur((np.hypot(x + .062, y - by) < .0045) & front & shirt, 1), '#353226', .95)
    for sign in (1, -1):
        pocket, edge = box(x * sign, y, .076, .152, 1.255, 1.352)
        flap, flap_edge = box(x * sign, y, .074, .154, 1.318, 1.358)
        pocket, flap = pocket & front & shirt, flap & front & shirt
        rgb = multiply(rgb, pocket, 1.1)
        rgb = multiply(rgb, flap, .8)
        rgb = multiply(rgb, (pocket & (edge < .0025)) | (flap & (flap_edge < .0025)), .55)
        rgb = paint(rgb, blur((np.hypot(x * sign - .114, y - 1.33) < .0042) & front & shirt, 1), '#353226', .95)
    rgb = recolour(rgb, blur(rolled, 1), hexc('#5d6446'), .4)
    rgb = multiply(rgb, rolled & ((np.abs(t - .0315) < .0028) | (np.abs(t - .0565) < .0028)), .6)
    rgb = recolour(rgb, blur(forearm, 1), tan, .25, reference=skin_level)
    rgb = recolour(rgb, blur(band, 1), hexc('#3a281e'), .6)  # a leather band on each wrist
    rgb = recolour(rgb, blur(hands, 1), tan, .9, reference=skin_level)
    # charcoal cargo joggers: a flap pocket on each thigh, ribbed cuffs at the ankle
    rgb = recolour(rgb, blur(legs, 1), hexc('#2e2d30'), .75)
    for sign in (1, -1):
        side = legs & (x * sign > .05) & (N[..., 0] * sign > .5)
        pocket, edge = box(z, y, -.05, .05, .5, .655)
        flap, flap_edge = box(z, y, -.053, .053, .628, .672)
        rgb = multiply(rgb, side & pocket, 1.35)
        rgb = multiply(rgb, side & flap, 1.15)
        rgb = multiply(rgb, side & ((pocket & (edge < .0028)) | (flap & (flap_edge < .0028))), .45)
    angle = np.arctan2(z - .01, x - np.sign(x) * .105)
    cuff = legs & (y < .125) & (y > .02)
    rgb = multiply(rgb, cuff, np.where(np.sin(angle * 48) > 0, .62, .8))
    rgb = multiply(rgb, legs & (np.abs(y - .125) < .003), .5)
    # cream trainers on a light sole
    rgb = recolour(rgb, blur(shoes & (y > .028), 1), hexc('#ece6d9'), .45)
    rgb = recolour(rgb, blur(shoes & (y <= .028), 1), hexc('#d6d2c8'), .35)
    save_rgb(glb, source, rgb)

    # ----- head: warm tan skin, a full groomed beard, fuller brows, dark-brown hair
    source, image = glb.image(1)
    rgb = image_array(image)
    x, y, z, N, mask, labels = surface(glb, 1, image.size)
    ax = np.abs(x)
    h, s, v = hsv(rgb)
    head = pieces(labels, x, y, lambda t: t['n'] > 100000)
    face = head & (ax < .056) & (z > .075) & (y > 1.55) & (y < 1.725)
    # the painted cord at the base of the neck goes (the chain is real now)
    neck = head & (y < 1.548) & (v < .5)
    rgb = np.where(neck[..., None], ndimage.median_filter(rgb, size=(27, 27, 1)), rgb)
    h, s, v = hsv(rgb)
    hairy = head & ~face & (1 - smooth(v, .42, .58) > .5)
    hair_w = blur(hairy, 2)
    mouth = ((ax / .0285) ** 2 + ((y - 1.6128) / .0088) ** 2 < 1) & (z > .105)
    rgb = recolour(rgb, np.clip(head & ~hairy & ~mouth, 0, 1) * (1 - hair_w), tan, .9, reference=np.median(luminance(rgb)[face & (v > .55)]))
    rgb = recolour(rgb, blur(mouth, 2) * .8, hexc('#8a5244'), .8)
    rgb = ramp(rgb, hair_w, [(0, '#140d09'), (.55, '#2f2017'), (1, '#5c4130')])
    # the beard: up to the cheekbones and the sideburns, under the jaw to a clean neckline, clear of the lips
    theta = np.degrees(np.arctan2(ax, z - .01))
    top = np.interp(theta, [0, 18, 35, 55, 75, 95], [1.636, 1.632, 1.642, 1.658, 1.682, 1.69])
    low = np.interp(theta, [0, 40, 70, 95], [1.535, 1.542, 1.562, 1.578])
    beard = head & (theta < 97) & (y < top + .004) & (y > low - .008) & (z > -.035)
    ring = (ax / .031) ** 2 + ((y - 1.6125) / .0105) ** 2  # around the lips
    density = smooth(top - y, -.002, .007) * smooth(y - low, -.008, .008) * (1 - smooth(theta, 86, 97)) * smooth(ring, 1., 1.5)
    patchy = np.clip(.78 + .3 * strokes(rgb.shape[:2], 7, 5) + .12 * noise(rgb.shape[:2], 9, 4), 0, 1)
    rgb = paint(rgb, density * beard * patchy, '#21170f', .88)
    brow_y = np.interp(ax, [.012, .0264, .0493, .057], [1.7005, 1.7018, 1.6982, 1.6955])
    brows = head & (ax > .012) & (ax < .056) & (np.abs(y - brow_y) < .0052) & (z > .085)
    rgb = paint(rgb, blur(brows, 3) * np.clip(.7 + .3 * strokes(rgb.shape[:2], 11, 3), 0, 1), '#1e150f', .42)
    # brown eyes: the iris is the ring round the darkest spot of the eye picture
    eyes = pieces(labels, x, y, lambda t: t['n'] < 20000 and t['y'] > 1.66)
    darkest = eyes & (v < np.percentile(v[eyes], 1.5))
    cy, cx = [c.mean() for c in np.nonzero(darkest)]
    yy, xx = np.mgrid[:rgb.shape[0], :rgb.shape[1]]
    iris = eyes & (np.hypot(yy - cy, xx - cx) < 19)
    rgb = recolour(rgb, blur(iris, 1), hexc('#4e3020'), .9)
    save_rgb(glb, source, rgb)
    hair_cards(glb, [(0, '#120c08'), (.5, '#2c1e15'), (1, '#634634')])

    # ----- a chain with a tag on the chest, and a watch on the left wrist
    def tag(at_z, link):
        centre = np.array([0, 1.392, at_z + .002])
        return [(*cuboid(centre, (.021, .033, .0028), ([1, 0, 0], [0, 1, 0], [0, 0, 1])), link)]
    chain(glb, 1.505, 1.41, .056, -.035, '#c9cdd2', tag)
    watch(glb, 'L', '#1c1c1e', '#24282d', '#c3c7cc')
    return glb


def build_f15():
    glb = Glb(PEOPLE / 'f03.glb')
    # ----- body: a brick-red overshirt over a white ribbed tank, beige cargo trousers, a belt, white trainers
    source, image = glb.image(0)
    rgb = image_array(image)
    x, y, z, N, mask, labels = surface(glb, 0, image.size)
    ax = np.abs(x)
    hands = pieces(labels, x, y, lambda t: t['x0'] > .45 and t['n'] > 15000)
    bands = pieces(labels, x, y, lambda t: t['x0'] > .4 and t['n'] < 15000 and t['y'] > .9)  # at the wrists
    shoes = pieces(labels, x, y, lambda t: t['y1'] < .12)
    legs = pieces(labels, x, y, lambda t: t['y0'] < .2 and t['y1'] > .5 and t['x1'] < .3)
    h, s, v = hsv(rgb)
    top = mask & ~hands & ~bands & ~shoes & ~legs & ((h > .7) & (h < .95) & (s > .25))
    skin = mask & ~hands & ~bands & ~shoes & ~legs & ~top
    front = (z > -.005) & (N[..., 2] > .2)
    t = along_forearm(glb, x, y, z)
    torso = ax < .19
    covered = (~front) | (ax > .088) | ((y > 1.4) & (ax > .062))  # the overshirt: back, sides, shoulders, open front
    sleeve = ~torso & (t < .035)
    rolled = skin & ~torso & (t >= .035) & (t < .06)
    shirt = (skin & ((torso & covered) | sleeve)) | (top & covered)
    shirt |= legs & (y > .8) & covered
    waist = .985
    tank = top & ~shirt & (y > waist + .035)
    belt = top & ~shirt & (y <= waist + .035) & (y > waist)
    tucked = top & ~shirt & (y <= waist)
    DEBUG['f15'] = {'skin': skin, 'shirt': shirt, 'tank': tank, 'hands': hands, 'bands': bands, 'shoes': shoes, 'legs': legs, 'rolled': rolled, 'belt': belt}
    level = np.median(luminance(rgb)[skin & (v > .55)])
    rgb = recolour(rgb, blur(shirt, 2), hexc('#7a3537'), .45, reference=None)
    rgb = recolour(rgb, blur(rolled, 1), hexc('#93484b'), .3, reference=level)
    rgb = multiply(rgb, rolled & ((np.abs(t - .0365) < .0024) | (np.abs(t - .0585) < .0024)), .62)
    edge = shirt & front & (ax > .088) & (ax < .098)
    rgb = multiply(rgb, blur(edge, 1), .72)
    for by in np.arange(1.33, .84, -.07):
        rgb = paint(rgb, blur((np.hypot(x - .093, y - by) < .0036) & front & shirt, 1), '#4f2223', .9)
    soft = ndimage.uniform_filter(rgb, size=(7, 7, 1))
    rgb = np.where(tank[..., None], soft, rgb)
    ribs = np.where(np.sin(x / .0016) > 0, .9, 1.)
    rgb = recolour(rgb, blur(tank, 1), hexc('#efebe5'), .4)
    rgb = multiply(rgb, tank, ribs)
    rgb = recolour(rgb, blur((legs & ~shirt) | tucked, 1), hexc('#cbb999'), .8)
    for sign in (1, -1):
        side = legs & ~shirt & (x * sign > .045) & (N[..., 0] * sign > .5)
        pocket, edge = box(z, y, -.045, .045, .46, .6)
        flap, flap_edge = box(z, y, -.048, .048, .575, .615)
        rgb = multiply(rgb, side & pocket, .93)
        rgb = multiply(rgb, side & flap, .86)
        rgb = multiply(rgb, side & ((pocket & (edge < .0025)) | (flap & (flap_edge < .0025))), .7)
    rgb = recolour(rgb, blur(belt, 1), hexc('#6a4430'), .5)
    buckle, b_edge = box(x, y, -.02, .02, waist - .002, waist + .037)
    rgb = paint(rgb, blur(buckle & front & top & (b_edge < .0045), 1), '#c4a670', .95)
    rgb = recolour(rgb, blur(shoes & (y > .022), 1), hexc('#f1eee8'), .45)
    rgb = recolour(rgb, blur(shoes & (y <= .022), 1), hexc('#d5d2cb'), .35)
    rgb = recolour(rgb, blur(bands & (x < 0), 1), hexc('#c9cdd2'), .6)  # a bracelet on the right
    rgb = recolour(rgb, blur(bands & (x > 0), 1), hexc('#262628'), .6)  # under the watch on the left
    save_rgb(glb, source, rgb)

    # ----- head: dark-brown hair, light freckles over the nose and cheeks, a little colour, defined brows, rosy lips
    source, image = glb.image(1)
    rgb = image_array(image)
    x, y, z, N, mask, labels = surface(glb, 1, image.size)
    ax = np.abs(x)
    h, s, v = hsv(rgb)
    head = pieces(labels, x, y, lambda t: t['n'] > 100000)
    face = head & (ax < .052) & (z > .01) & (y > 1.49) & (y < 1.65)
    hairy = mask & ~face & (v < .3)
    hair_w = blur(hairy, 2)
    rgb = ramp(rgb, hair_w, [(0, '#1c120c'), (.5, '#46301f'), (1, '#86613f')], 1.3)
    spots = np.random.default_rng(3).random(rgb.shape[:2]) < .0011
    spots = ndimage.binary_dilation(spots, iterations=1)
    band_w = face & (y > 1.574) & (y < 1.604) & (ax < .046) & (N[..., 2] > .35) & ~((np.abs(y - 1.6121) < .009) & (np.abs(ax - .03) < .016))
    rgb = paint(rgb, blur(spots & band_w, 1), '#8a5a41', .42)
    cheek = np.exp(-((ax - .041) ** 2 + (y - 1.582) ** 2) / (2 * .011 ** 2)) * face
    rgb = paint(rgb, cheek, '#d9786f', .14)
    brow_y = np.interp(ax, [.012, .0252, .047, .054], [1.6268, 1.6282, 1.6255, 1.6225])
    brows = face & (ax > .011) & (ax < .055) & (np.abs(y - brow_y) < .0048)
    rgb = paint(rgb, blur(brows, 2) * np.clip(.7 + .3 * strokes(rgb.shape[:2], 13, 3), 0, 1), '#2a1b14', .45)
    shadow = face & (ax > .012) & (ax < .052) & (y > 1.606) & (y < 1.627) & (h > .7) & (s > .08)  # purple eyeshadow goes neutral
    rgb = recolour(rgb, blur(shadow, 2) * .8, hexc('#b98468'), .9)
    lips = face & (ax < .027) & (y > 1.5355) & (y < 1.5555) & (z > .04)
    rgb = paint(rgb, blur(lips, 2), '#b86a6c', .3)
    save_rgb(glb, source, rgb)
    hair_cards(glb, [(0, '#1c120c'), (.5, '#46301f'), (1, '#86613f')], 1.3)

    # ----- hoops, a pendant, a watch on the left wrist
    hoop_mat = material(glb, 'twodo_hoop', '#d7d9dd', .25)
    head_pos = glb.read(glb.gltf['meshes'][0]['primitives'][1]['attributes']['POSITION']).astype(float)
    for sign in (1, -1):
        near = (head_pos[:, 0] * sign > .05) & (head_pos[:, 1] > 1.545) & (head_pos[:, 1] < 1.6) & (head_pos[:, 2] > -.04) & (head_pos[:, 2] < .03)
        ear = head_pos[near][np.argmax(head_pos[near][:, 0] * sign)]
        lobe = np.array([ear[0], head_pos[near][:, 1].min() + .004, ear[2]])
        ring = [lobe + np.array([sign * .002, -.0125 + .0125 * np.cos(t), .0125 * np.sin(t)]) for t in np.linspace(0, 2 * np.pi, 24, endpoint=False)]
        attach(glb, 'Bip01 Head', f'TwodoHoop{"L" if sign > 0 else "R"}', [(*tube(ring, .0009, 6, closed=True), hoop_mat)])

    def pendant(at_z, link):
        return [(*disc(np.array([0, 1.384, at_z + .001]), [0, 0, 1], .0052, .002), link)]
    chain(glb, 1.47, 1.39, .05, -.05, '#c3c7cc', pendant)
    watch(glb, 'L', '#2b2a2c', '#efe9df', '#c9bfb2')
    return glb


if __name__ == '__main__':
    for name, build in (('m18', build_m18), ('f15', build_f15)):
        glb = build()
        size = glb.save(PEOPLE / f'{name}.glb')
        print(f'public/people/{name}.glb {size:,} bytes')
