"""Repack building GLBs with UV-island gutter dilation and shared textures.
Run: python3 scripts/city/pack_buildings.py public/city/buildings
"""
import hashlib
import io
import json
import struct
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter


def dilate_uv_gutters(im: Image.Image, uvs: list[tuple[float, float]], indices: list[int], is_colour: bool) -> Image.Image:
    """Replace dark atlas-gutter bleed along UV chart edges by dilating interior island texels outward."""
    w, h = im.size
    mask = Image.new('L', (w, h), 0)
    draw = ImageDraw.Draw(mask)
    for t in range(0, len(indices), 3):
        u0, v0 = uvs[indices[t]]
        u1, v1 = uvs[indices[t + 1]]
        u2, v2 = uvs[indices[t + 2]]
        draw.polygon(
            [((u0 % 1.0) * (w - 1), (v0 % 1.0) * (h - 1)),
             ((u1 % 1.0) * (w - 1), (v1 % 1.0) * (h - 1)),
             ((u2 % 1.0) * (w - 1), (v2 % 1.0) * (h - 1))],
            fill=255,
        )
    # Strip the 1px Lanczos-blended gutter border on wide islands while keeping 1-2px thin islands intact.
    eroded = mask.filter(ImageFilter.MinFilter(3))
    regrown = eroded.filter(ImageFilter.MaxFilter(5))
    thin = ImageChops.subtract(mask, regrown)
    valid = ImageChops.lighter(eroded, thin)
    work = im.copy()
    offsets = [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, -1), (-1, 1), (1, 1)]
    steps = 10 if is_colour else 6
    for _ in range(steps):
        cur_work = work
        cur_valid = valid
        for dx, dy in offsets:
            s_work = ImageChops.offset(cur_work, dx, dy)
            s_valid = ImageChops.offset(cur_valid, dx, dy)
            fill_mask = ImageChops.subtract(s_valid, valid)
            work = Image.composite(s_work, work, fill_mask)
            valid = ImageChops.lighter(valid, s_valid)
    return work


root = Path(sys.argv[1])
manifest = []
for path in sorted(root.glob('*.glb')):
    data = path.read_bytes()
    length = struct.unpack_from('<I', data, 12)[0]
    g = json.loads(data[20:20 + length])
    blob = data[28 + length:]
    far = path.stem.endswith('-far')
    if far:
        for name in ['images', 'textures', 'samplers', 'materials']:
            g.pop(name, None)
        for mesh in g['meshes']:
            for p in mesh['primitives']:
                p.pop('material', None)
    chunks = {}
    if not far:
        prim = g['meshes'][0]['primitives'][0]
        uv_acc = g['accessors'][prim['attributes']['TEXCOORD_0']]
        uv_bv = g['bufferViews'][uv_acc['bufferView']]
        uv_off = uv_bv.get('byteOffset', 0) + uv_acc.get('byteOffset', 0)
        uvs = list(struct.iter_unpack('<ff', blob[uv_off:uv_off + uv_acc['count'] * 8]))
        idx_acc = g['accessors'][prim['indices']]
        idx_bv = g['bufferViews'][idx_acc['bufferView']]
        idx_off = idx_bv.get('byteOffset', 0) + idx_acc.get('byteOffset', 0)
        idx_fmt = '<I' if idx_acc['componentType'] == 5125 else '<H'
        idx_step = 4 if idx_acc['componentType'] == 5125 else 2
        indices = [x[0] for x in struct.iter_unpack(idx_fmt, blob[idx_off:idx_off + idx_acc['count'] * idx_step])]

        colours = {
            g['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source']
            for m in g.get('materials', [])
            if 'baseColorTexture' in m.get('pbrMetallicRoughness', {})
        }
        for image_index, image in enumerate(g.get('images', [])):
            view = g['bufferViews'][image['bufferView']]
            start = view.get('byteOffset', 0)
            encoded_image = blob[start:start + view['byteLength']]
            im = Image.open(io.BytesIO(encoded_image)).convert('RGB')
            is_colour = image_index in colours
            limit = 1024 if is_colour else 512
            if max(im.size) > limit:
                im.thumbnail((limit, limit), Image.Resampling.LANCZOS)
            im = dilate_uv_gutters(im, uvs, indices, is_colour)
            out = io.BytesIO()
            im.save(out, format='JPEG', quality=92 if is_colour else 90, subsampling=0, optimize=True)
            chunks[image['bufferView']] = out.getvalue()
            image['mimeType'] = 'image/jpeg'

    # Reduced geometry must declare its actual extents, not the source mesh's removed extrema.
    for mesh in g['meshes']:
        for primitive in mesh['primitives']:
            a = g['accessors'][primitive['attributes']['POSITION']]
            v = g['bufferViews'][a['bufferView']]
            start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
            points = struct.iter_unpack('<fff', blob[start:start + a['count'] * 12])
            low = [float('inf')] * 3
            high = [float('-inf')] * 3
            for point in points:
                for axis in range(3):
                    low[axis] = min(low[axis], point[axis])
                    high[axis] = max(high[axis], point[axis])
            a['min'] = low
            a['max'] = high

    keep = set()
    for accessor in g['accessors']:
        if 'bufferView' in accessor:
            keep.add(accessor['bufferView'])
    for image in g.get('images', []):
        keep.add(image['bufferView'])
    views = []
    binary = bytearray()
    remap = {}
    for i, view in enumerate(g['bufferViews']):
        if i not in keep:
            continue
        while len(binary) % 4:
            binary.append(0)
        start = view.get('byteOffset', 0)
        chunk = chunks.get(i, blob[start:start + view['byteLength']])
        v = dict(view)
        v.update(buffer=0, byteOffset=len(binary), byteLength=len(chunk))
        remap[i] = len(views)
        views.append(v)
        binary.extend(chunk)
    for a in g['accessors']:
        if 'bufferView' in a:
            a['bufferView'] = remap[a['bufferView']]
    for image in g.get('images', []):
        image['bufferView'] = remap[image['bufferView']]
    g['bufferViews'] = views
    g['buffers'] = [{'byteLength': len(binary)}]
    encoded = json.dumps(g, separators=(',', ':')).encode()
    encoded += b' ' * ((-len(encoded)) % 4)
    binary.extend(b'\0' * ((-len(binary)) % 4))
    result = (
        struct.pack('<III', 0x46546C67, 2, 28 + len(encoded) + len(binary))
        + struct.pack('<II', len(encoded), 0x4E4F534A)
        + encoded
        + struct.pack('<II', len(binary), 0x004E4942)
        + binary
    )
    path.write_bytes(result)
    triangles = sum(g['accessors'][p['indices']]['count'] // 3 for m in g['meshes'] for p in m['primitives'])
    manifest.append({'file': path.name, 'bytes': len(result), 'triangles': triangles, 'sha256': hashlib.sha256(result).hexdigest()})

(root / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
print(json.dumps(manifest, indent=2))
