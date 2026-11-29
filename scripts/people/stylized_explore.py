"""Build stylized Explore variants from Twodo's MIT Rocketbox-derived expression rigs.

Run from the repository root with Python, NumPy, SciPy and Pillow.
The original skeleton, accessories, animation weights and texture UVs drive both variants.
"""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

from couple_looks import Glb, PEOPLE, paint, save_rgb, surface
from explore_faces import SCULPTS, bump, ramp, surface_normals, unit


def remodel(points, sculpt, female):
    x, y, z = points.T
    eye_x, eye_y, _, mouth_y, cheek_y, chin_y, front = sculpt
    side = np.sign(x)
    ax = abs(x)
    facing = ramp(z, front, front + .025)
    temple = 1 - ramp(ax, .056, .080)
    eye = facing * bump(ax - eye_x, y - eye_y, .024, .021)
    cheek = facing * bump(ax - .039, y - cheek_y, .024, .024)
    jaw = facing * temple * bump(ax - .039, y - chin_y - .012, .028, .021)
    brow = facing * temple * bump(ax - eye_x, y - eye_y - .023, .026, .007)
    nose = facing * bump(x, y - eye_y + .030, .016, .023)
    top = ramp(y, eye_y + .019, eye_y + .098)
    shaped = points.copy()
    shaped[:, 0] += side * ((ax - eye_x) * .28 * eye + .004 * cheek + (-.002 if female else .004) * jaw)
    shaped[:, 1] += (y - eye_y) * .56 * eye + .004 * brow + .012 * top
    shaped[:, 2] += .003 * cheek - .004 * nose
    return shaped


def repaint(glb, mesh, material, person):
    source, image = glb.image(material)
    rgb = np.asarray(image.convert('RGB'), dtype=np.float64) / 255
    x, y, z, normals, _, _ = surface(glb, 0, image.size, mesh=mesh)
    eye_x, eye_y, _, mouth_y, cheek_y, chin_y, front = SCULPTS[person]
    ax = abs(x)
    front_mask = ramp(z, front - .004, front + .020) * ramp(normals[..., 2], .08, .55)
    skin = front_mask * (1 - ramp(ax, .052, .075)) * ramp(y, chin_y - .02, chin_y + .003)
    skin *= 1 - ramp(y, eye_y + .025, eye_y + .055)
    detail = np.maximum(bump(ax - eye_x, y - eye_y, .021, .015), bump(x, y - mouth_y, .028, .010))
    softened = gaussian_filter(rgb, (2.2, 2.2, 0))
    amount = (.12 + .57 * skin * (1 - .9 * detail))[..., None]
    rgb = rgb * (1 - amount) + softened * amount
    warmth = skin * bump(ax - .043, y - cheek_y, .018, .013)
    rgb = paint(rgb, warmth, '#c77a65', .20 if person == 'f15' else .11)
    save_rgb(glb, source, rgb)


def build(person):
    glb = Glb(PEOPLE / 'explore' / f'{person}.glb')
    mesh = next(i for i, m in enumerate(glb.gltf['meshes']) if m.get('name') == 'TwodoFace')
    face = glb.gltf['meshes'][mesh]['primitives'][0]
    repaint(glb, mesh, face['material'], person)
    sculpt = SCULPTS[person]

    def change(primitive):
        attrs = primitive['attributes']
        base = glb.read(attrs['POSITION'])
        shaped = remodel(base, sculpt, person == 'f15')
        triangles = glb.read(primitive['indices']).reshape(-1, 3)
        normals = glb.read(attrs['NORMAL'])
        changed = unit(normals + surface_normals(shaped, triangles) - surface_normals(base, triangles))
        for name, values in [('POSITION', shaped), ('NORMAL', changed)]:
            accessor = glb.accessors[attrs[name]]
            glb.data[accessor['bufferView']] = values.astype('<f4').tobytes()
            if name == 'POSITION':
                accessor.update(min=values.min(0).tolist(), max=values.max(0).tolist())
        for target in primitive.get('targets', []):
            index = target['POSITION']
            moved = remodel(base + glb.read(index), sculpt, person == 'f15') - shaped
            accessor = glb.accessors[index]
            glb.data[accessor['bufferView']] = moved.astype('<f4').tobytes()
            accessor.update(min=moved.min(0).tolist(), max=moved.max(0).tolist())

    change(face)
    hair = next(p for m in glb.gltf['meshes'] for p in m['primitives']
                if glb.gltf['materials'][p['material']]['name'].endswith('_opacity'))
    change(hair)
    # A broad soft highlight keeps the skin and hair readable in the existing Explore lighting.
    glb.gltf['materials'][face['material']]['pbrMetallicRoughness']['roughnessFactor'] = .82
    glb.gltf['materials'][hair['material']]['pbrMetallicRoughness']['roughnessFactor'] = .72
    output = PEOPLE / 'stylized' / f'{person}.glb'
    output.parent.mkdir(exist_ok=True)
    print(output, glb.save(output))


if __name__ == '__main__':
    for person in ('f15', 'm18'):
        build(person)
