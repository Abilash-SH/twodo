"""Repack Blender's building GLBs using Pillow. Share textures at runtime instead of embedding them in far LODs.
Run: python scripts/city/pack_buildings.py public/city/buildings
"""
import io,json,struct,sys,hashlib
from pathlib import Path
from PIL import Image
root=Path(sys.argv[1]);manifest=[]
for path in sorted(root.glob('*.glb')):
 data=path.read_bytes();length=struct.unpack_from('<I',data,12)[0];g=json.loads(data[20:20+length]);blob=data[28+length:]
 far=path.stem.endswith('-far')
 if far:
  for name in ['images','textures','samplers','materials']:g.pop(name,None)
  for mesh in g['meshes']:
   for p in mesh['primitives']:p.pop('material',None)
 chunks={}
 if not far:
  colours={g['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source'] for m in g.get('materials',[]) if 'baseColorTexture' in m.get('pbrMetallicRoughness',{})}
  for image_index,image in enumerate(g.get('images',[])):
   view=g['bufferViews'][image['bufferView']];start=view.get('byteOffset',0)
   encoded_image=blob[start:start+view['byteLength']]
   im=Image.open(io.BytesIO(encoded_image)).convert('RGB');out=io.BytesIO()
   # 1K colour / 512 data maps keep the four shared sets below about 32 MiB decoded, including mipmaps.
   limit=1024 if image_index in colours else 512
   if image.get('mimeType')=='image/jpeg' and max(im.size)<=limit:
    chunks[image['bufferView']]=encoded_image;continue
   im.thumbnail((limit,limit),Image.Resampling.LANCZOS)
   im.save(out,format='JPEG',quality=94,subsampling=0,optimize=True)
   chunks[image['bufferView']]=out.getvalue();image['mimeType']='image/jpeg'
 # Reduced geometry must declare its actual extents, not the source mesh's removed extrema.
 for mesh in g['meshes']:
  for primitive in mesh['primitives']:
   a=g['accessors'][primitive['attributes']['POSITION']];v=g['bufferViews'][a['bufferView']];start=v.get('byteOffset',0)+a.get('byteOffset',0)
   points=struct.iter_unpack('<fff',blob[start:start+a['count']*12]);low=[float('inf')]*3;high=[float('-inf')]*3
   for point in points:
    for axis in range(3):low[axis]=min(low[axis],point[axis]);high[axis]=max(high[axis],point[axis])
   a['min']=low;a['max']=high
 keep=set()
 for accessor in g['accessors']:
  if 'bufferView' in accessor:keep.add(accessor['bufferView'])
 for image in g.get('images',[]):keep.add(image['bufferView'])
 views=[];binary=bytearray();remap={}
 for i,view in enumerate(g['bufferViews']):
  if i not in keep:continue
  while len(binary)%4:binary.append(0)
  start=view.get('byteOffset',0);chunk=chunks.get(i,blob[start:start+view['byteLength']]);v=dict(view);v.update(buffer=0,byteOffset=len(binary),byteLength=len(chunk));remap[i]=len(views);views.append(v);binary.extend(chunk)
 for a in g['accessors']:
  if 'bufferView' in a:a['bufferView']=remap[a['bufferView']]
 for image in g.get('images',[]):image['bufferView']=remap[image['bufferView']]
 g['bufferViews']=views;g['buffers']=[{'byteLength':len(binary)}]
 encoded=json.dumps(g,separators=(',',':')).encode();encoded+=b' '*((-len(encoded))%4);binary.extend(b'\0'*((-len(binary))%4))
 result=struct.pack('<III',0x46546c67,2,28+len(encoded)+len(binary))+struct.pack('<II',len(encoded),0x4e4f534a)+encoded+struct.pack('<II',len(binary),0x004e4942)+binary
 path.write_bytes(result)
 triangles=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes'] for p in m['primitives'])
 manifest.append({'file':path.name,'bytes':len(result),'triangles':triangles,'sha256':hashlib.sha256(result).hexdigest()})
(root/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
print(json.dumps(manifest,indent=2))
