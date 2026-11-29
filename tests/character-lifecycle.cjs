const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
const { strict: assert } = require('node:assert');
function load(path, dependencies, globals = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, require: name => dependencies[name], AbortController, ...globals });
  return exports;
}
async function main() {
  const three = await import('three');
  const skeleton = await import('three/examples/jsm/utils/SkeletonUtils.js');
  const outfits = load('src/lib/characters/outfits.ts', {});
  const bases = load('src/lib/characters/outfit-bases.ts', {});
  const fixture = new three.Group();
  const head = new three.Object3D(); head.name = 'Head'; fixture.add(head);
  fixture.add(new three.Mesh(new three.BoxGeometry(1, 2, 1), new three.MeshStandardMaterial()));
  let finishMask, disposed = 0;
  const originalClone = three.MeshStandardMaterial.prototype.clone;
  three.MeshStandardMaterial.prototype.clone = function () {
    const material = originalClone.call(this);
    material.addEventListener('dispose', () => disposed++);
    return material;
  };
  try {
    const model = load('src/lib/characters/model.ts', {
      three: { ...three, TextureLoader: class { loadAsync() { return new Promise(resolve => { finishMask = resolve; }); } } },
      'three/examples/jsm/loaders/GLTFLoader.js': { GLTFLoader: class {
        loadAsync() { return Promise.resolve({ scene: fixture, animations: ['Idle', 'Walking', 'Running'].map(name => new three.AnimationClip(name, 1, [])) }); }
      } },
      'three/examples/jsm/utils/SkeletonUtils.js': skeleton,
      '../config': { asset: p => p }, './outfits': outfits, './outfit-bases': bases,
    });
    assert.throws(() => model.makeRenderer({ getContext: () => null }), /WebGL 2 is unavailable/);
    const abort = new AbortController();
    const pending = model.loadCharacter('male', abort.signal, 'navy');
    await new Promise(resolve => setImmediate(resolve));
    abort.abort();
    finishMask(new three.Texture());
    await assert.rejects(pending, { name: 'AbortError' });
    assert.equal(disposed, 1, 'aborted outfit initialization disposes cloned materials');
    const actor = await model.loadCharacter('female', new AbortController().signal);
    let outfitUniforms;
    actor.holder.traverse(o => {
      if (o.isMesh) {
        const shader = { uniforms: {}, fragmentShader: '#include <map_fragment>' };
        o.material.onBeforeCompile(shader);
        outfitUniforms = shader.uniforms;
      }
    });
    const lateOutfit = actor.outfit('navy');
    await new Promise(resolve => setImmediate(resolve));
    actor.destroy(); actor.destroy();
    finishMask(new three.Texture());
    await lateOutfit;
    assert.equal(outfitUniforms.uOutfitOn.value, 0, 'late mask completion never updates disposed materials');
    assert.equal(disposed, 2, 'destroy is idempotent for GPU resource disposal');
    await actor.outfit('navy');
    assert.equal(disposed, 2, 'late wardrobe calls cannot revive destroyed actors');
  } finally { three.MeshStandardMaterial.prototype.clone = originalClone; }

  let released = 0;
  const preview = load('src/lib/characters/preview.ts', {
    three, '../util': { reducedMotion: { matches: false } },
    './model': {
      async loadCharacter(sex) { if (sex === 'female') throw new Error('asset failed'); return { destroy() { released++; } }; },
      makeRenderer() { throw new Error('renderer failed'); },
    },
  }, { document: { createElement: () => ({}) } });
  await assert.rejects(preview.mountPreview({}, ['male', 'female'], new AbortController().signal), /asset failed/);
  assert.equal(released, 1, 'partial preview loading failure releases successful actors');
  await assert.rejects(preview.portraitOf('male'), /renderer failed/);
  assert.equal(released, 2, 'renderer initialization failure releases portrait actor');
  await assert.rejects(preview.portraitOf('male'), /renderer failed/);
  assert.equal(released, 3, 'failed portrait cache entry allows a clean retry');
  console.log('PASS: aborted wardrobe, partial loads, unavailable WebGL, thumbnail failure/retry and idempotent disposal.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
