"""Garment masks for colour outfits (docs/characters.md, "Outfits").

For each texel of a supplied model's colour atlas, work out where on the body it is (by rasterising the mesh's
triangles into UV space, in the bind pose), then whether it shows the shirt, the trousers or the shoes: the texel
must be in that garment's part of the body and closer in colour to that garment's own colour than to the others'.
The garments' colours are measured from the model itself (the commonest colour on the upper arms, the thighs and
the soles). Writes public/characters/meshy/<sex>-outfit.png (red: shirt, green: trousers, blue: shoes; 1024 px) and
src/lib/characters/outfit-bases.ts (each garment's original colour, which the app recolours from).

Needs numpy and Pillow. Run from the repository root:  python3 scripts/people/outfit_masks.py
"""
import io, json, struct
import numpy as np
from PIL import Image

N = 1024
MODELS = 'public/characters/meshy'


def read_glb(path):
    with open(path, 'rb') as f:
        magic, version, _ = struct.unpack('<4sII', f.read(12)); assert magic == b'glTF' and version == 2
        length, _ = struct.unpack('<II', f.read(8)); js = json.loads(f.read(length))
        length, _ = struct.unpack('<II', f.read(8)); return js, f.read(length)


def accessor(js, data, i):
    a = js['accessors'][i]; view = js['bufferViews'][a['bufferView']]
    kind = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}[a['componentType']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    start = view.get('byteOffset', 0) + a.get('byteOffset', 0)
    assert view.get('byteStride') in (None, np.dtype(kind).itemsize * n), 'interleaved buffers are not handled'
    return np.frombuffer(data, kind, count=a['count'] * n, offset=start).reshape(a['count'], n).astype(np.float64)


def lab(rgb):
    c = rgb / 255.0; c = np.where(c > .04045, ((c + .055) / 1.055) ** 2.4, c / 12.92)
    xyz = c @ np.array([[.4124, .3576, .1805], [.2126, .7152, .0722], [.0193, .1192, .9505]]).T / np.array([.95047, 1, 1.08883])
    f = np.where(xyz > .008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def garments(sex):
    js, data = read_glb(f'{MODELS}/{sex}.glb')
    prim = js['meshes'][0]['primitives'][0]
    pos = accessor(js, data, prim['attributes']['POSITION']); uv = accessor(js, data, prim['attributes']['TEXCOORD_0'])
    tris = accessor(js, data, prim['indices']).astype(int).reshape(-1, 3)
    image = js['images'][js['textures'][js['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]
    view = js['bufferViews'][image['bufferView']]; start = view.get('byteOffset', 0)
    atlas = np.asarray(Image.open(io.BytesIO(data[start:start + view['byteLength']])).convert('RGB').resize((N, N), Image.LANCZOS)).astype(np.float64)
    H = pos[:, 1].max()
    # where on the body each texel is: |x|, height and depth (front is +z), interpolated across each triangle
    where = np.full((N, N, 3), np.nan)
    P = uv * N
    for t in tris:
        a, b, c = P[t[0]], P[t[1]], P[t[2]]
        x0, x1 = max(0, int(np.floor(min(a[0], b[0], c[0])))), min(N - 1, int(np.ceil(max(a[0], b[0], c[0]))))
        y0, y1 = max(0, int(np.floor(min(a[1], b[1], c[1])))), min(N - 1, int(np.ceil(max(a[1], b[1], c[1]))))
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if x1 < x0 or y1 < y0 or abs(d) < 1e-12: continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        l1 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / d
        l2 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / d
        l3 = 1 - l1 - l2
        inside = (l1 >= -.02) & (l2 >= -.02) & (l3 >= -.02)
        if not inside.any(): continue
        cell = where[y0:y1 + 1, x0:x1 + 1]
        cell[inside, 0] = np.abs(l1 * pos[t[0], 0] + l2 * pos[t[1], 0] + l3 * pos[t[2], 0])[inside]
        cell[inside, 1] = (l1 * pos[t[0], 1] + l2 * pos[t[1], 1] + l3 * pos[t[2], 1])[inside]
        cell[inside, 2] = (l1 * pos[t[0], 2] + l2 * pos[t[1], 2] + l3 * pos[t[2], 2])[inside]
    ax, ay, az = where[..., 0], where[..., 1], where[..., 2]
    covered = ~np.isnan(ay)
    colours = lab(atlas)
    # the arms reach out at shoulder height in the bind pose, so only the head is left out: everything above the
    # collar, and the front of the face below it (the lips can be a shirt's colour)
    head = (ax < .09 * H) & ((ay > .87 * H) | ((ay > .845 * H) & (az > .02)))
    body = covered & ~head
    samples = {
        'top': body & (ay > .76 * H) & (ay < .82 * H) & (ax > .13 * H / 1.65) & (ax < .30 * H / 1.65),  # upper arms
        'bottom': body & (ay > .30 * H) & (ay < .45 * H),  # thighs and knees
        'shoes': covered & (ay < .035 * H),  # soles and toes
    }
    regions = {
        'top': body,
        'bottom': body & (ay < .62 * H) & (ay > .05 * H) & (ax < .14 * H),  # the legs, not the hands beside them
        'shoes': covered & (ay < .075 * H),
    }
    reach = {'top': 30, 'bottom': 24, 'shoes': 20}
    names, centres, srgb = list(samples), [], {}
    for name in names:
        L = colours[samples[name]]
        q = np.floor(L / 8).astype(int)
        keys, counts = np.unique(q, axis=0, return_counts=True)
        near = np.all(np.abs(q - keys[counts.argmax()]) <= 1, axis=1)
        centres.append(L[near].mean(0)); srgb[name] = [int(round(v)) for v in atlas[samples[name]][near].mean(0)]
    # lightness counts for less than hue: a garment's folds and shadows are still the garment
    dist = np.stack([np.linalg.norm((colours - c) * np.array([.55, 1, 1]), axis=-1) for c in centres], -1)
    nearest = dist.argmin(-1)
    mask = np.zeros((N, N, 3))
    for ch, name in enumerate(names):
        mask[..., ch] = np.clip((reach[name] - dist[..., ch]) / 10, 0, 1) * (nearest == ch) * regions[name]
    # fill the empty padding around the UV islands from the nearest island texel (garment or not), a ring at a time,
    # so texture filtering at an island's edge never mixes in the old colour, nor a garment's into a face or a hand
    filled = covered.copy()
    for _ in range(6):
        total = np.zeros_like(mask); count = np.zeros((N, N))
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            shifted = np.roll(np.roll(filled, dy, 0), dx, 1)
            total += np.roll(np.roll(mask * filled[..., None], dy, 0), dx, 1); count += shifted
        ring = ~filled & (count > 0)
        mask[ring] = total[ring] / count[ring][:, None]; filled |= ring
    Image.fromarray((mask * 255).round().astype(np.uint8)).save(f'{MODELS}/{sex}-outfit.png', optimize=True)
    return srgb


bases = {sex: garments(sex) for sex in ('male', 'female')}
with open('src/lib/characters/outfit-bases.ts', 'w') as f:
    f.write('/** Made by scripts/people/outfit_masks.py: each supplied model\'s own garment colours (sRGB), which outfits\n'
            ' *  recolour from. Run the script again if a model file changes. */\n')
    f.write('export const OUTFIT_BASES = ' + json.dumps(bases) + ' as const;\n')
print(json.dumps(bases))
