"""Add the idle clip from an idle GLB (same rig, same node order) to a walk/run GLB, as one more animation named Idle.
Usage: merge_idle.py <walk-run.glb> <idle.glb> <out.glb>"""
import json, struct, sys
def read(path):
    with open(path, 'rb') as f:
        magic, ver, length = struct.unpack('<4sII', f.read(12)); assert magic == b'glTF' and ver == 2
        clen, ctype = struct.unpack('<II', f.read(8)); assert ctype == 0x4E4F534A
        js = json.loads(f.read(clen))
        blen, btype = struct.unpack('<II', f.read(8)); assert btype == 0x004E4942
        return js, bytearray(f.read(blen))
dst, dbin = read(sys.argv[1]); src, sbin = read(sys.argv[2])
assert [n.get('name') for n in dst['nodes']] == [n.get('name') for n in src['nodes']], 'the two rigs differ'
assert len(src['animations']) == 1
anim = src['animations'][0]
remap = {}
def copy_accessor(i):
    if i in remap: return remap[i]
    acc = dict(src['accessors'][i]); bv = src['bufferViews'][acc['bufferView']]
    start = bv.get('byteOffset', 0); data = sbin[start:start + bv['byteLength']]
    while len(dbin) % 4: dbin.append(0)
    view = {'buffer': 0, 'byteOffset': len(dbin), 'byteLength': len(data)}
    if 'byteStride' in bv: view['byteStride'] = bv['byteStride']
    dbin.extend(data)
    dst['bufferViews'].append(view); acc['bufferView'] = len(dst['bufferViews']) - 1
    dst['accessors'].append(acc); remap[i] = len(dst['accessors']) - 1
    return remap[i]
samplers = [{'input': copy_accessor(s['input']), 'output': copy_accessor(s['output']), 'interpolation': s.get('interpolation', 'LINEAR')} for s in anim['samplers']]
channels = [{'sampler': c['sampler'], 'target': dict(c['target'])} for c in anim['channels']]
assert all(n.get('name') != 'Idle' for n in dst.get('animations', []))
dst['animations'].append({'name': 'Idle', 'samplers': samplers, 'channels': channels})
while len(dbin) % 4: dbin.append(0)
dst['buffers'][0]['byteLength'] = len(dbin)
js = json.dumps(dst, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
with open(sys.argv[3], 'wb') as f:
    f.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(dbin)))
    f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
    f.write(struct.pack('<II', len(dbin), 0x004E4942)); f.write(dbin)
print('wrote', sys.argv[3], 12 + 16 + len(js) + len(dbin), 'bytes;', [a['name'] for a in dst['animations']])
