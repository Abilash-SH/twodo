import * as T from 'three';
import { reducedMotion } from '../util';
import { loadCharacter, makeRenderer, type CharacterModel } from './model';
import type { OutfitId } from './outfits';

export async function mountPreview(canvas: HTMLCanvasElement, models: CharacterModel[], signal: AbortSignal, half = false, outfits: readonly OutfitId[] = []) {
  const results = await Promise.allSettled(models.map((sex, i) => loadCharacter(sex, signal, outfits[i])));
  const actors = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
  const failure = results.find(result => result.status === 'rejected');
  if (failure?.status === 'rejected') { actors.forEach(a => a.destroy()); throw failure.reason; }
  if (signal.aborted) { actors.forEach(a => a.destroy()); signal.throwIfAborted(); }
  let renderer: T.WebGLRenderer;
  try { renderer = makeRenderer(canvas); }
  catch (error) { actors.forEach(a => a.destroy()); throw error; }
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(32, 1, .01, 20);
  scene.add(new T.HemisphereLight(0xffffff, 0x777777, 2));
  const key = new T.DirectionalLight(0xffffff, 2); key.position.set(-2, 3, 4); scene.add(key);
  actors.forEach((a, i) => { a.holder.position.x = models.length === 2 ? (i === 0 ? -.48 : .48) : 0; scene.add(a.holder); });
  let width = 1, height = 1, frame = 0, visible = true, covered = false, last = 0, destroyed = false;
  // the two of you stand in your idle movement while you can see them (still with Reduce Motion), at most 30 times a
  // second; nothing draws while they are off screen, covered or the app is in the background
  function draw(now: number) {
    frame = 0;
    if (!visible || covered || signal.aborted || destroyed || document.hidden) { last = 0; return; }
    const reduced = reducedMotion.matches;
    if (!reduced && last && now - last < 30) { frame = requestAnimationFrame(draw); return; }
    const seconds = last ? Math.min(.1, (now - last) / 1000) : 0; last = now;
    actors.forEach(a => a.update(seconds, reduced));
    renderer.render(scene, camera);
    if (!reduced) frame = requestAnimationFrame(draw);
  }
  function wake() { if (!frame && !signal.aborted && !destroyed) frame = requestAnimationFrame(draw); }
  const observer = new ResizeObserver(es => {
    const rect = es[es.length - 1].contentRect;
    width = Math.max(1, rect.width); height = Math.max(1, rect.height);
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    renderer.setSize(width, height, false);
    const tallest = Math.max(...actors.map(a => a.height));
    const bodyHeight = half ? tallest * .34 : tallest * 1.06;
    const distance = Math.max(bodyHeight / (2 * Math.tan(16 * Math.PI / 180)), (models.length === 2 ? 1.6 : .9) / (2 * Math.tan(16 * Math.PI / 180)) * height / width);
    camera.aspect = width / height;
    const target = half ? tallest * .84 : tallest * .51;
    camera.position.set(0, target, distance);
    camera.lookAt(0, target, 0); camera.updateProjectionMatrix(); wake();
  });
  observer.observe(canvas);
  const intersection = new IntersectionObserver(es => { visible = es[es.length - 1].isIntersecting; if (visible) wake(); });
  intersection.observe(canvas);
  document.addEventListener('visibilitychange', wake);
  const motion = matchMedia('(prefers-reduced-motion: reduce)'); motion.addEventListener('change', wake);
  return {
    /** change what each of you wears, without loading the models again */
    outfits(ids: readonly OutfitId[]) { void Promise.all(actors.map((a, i) => a.outfit(ids[i] || 'original'))).then(wake); },
    turn(index: number, radians: number) { if (actors[index]) { actors[index].holder.rotation.y += radians; wake(); } },
    active(on: boolean) { covered = !on; wake(); },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(frame); observer.disconnect(); intersection.disconnect();
      document.removeEventListener('visibilitychange', wake); motion.removeEventListener('change', wake);
      actors.forEach(a => a.destroy()); renderer.dispose(); renderer.forceContextLoss();
    },
  };
}

const portraits = new Map<string, Promise<string>>();
/** Render each profile thumbnail once from the actual GLB (in its outfit), then release its WebGL context. */
export function portraitOf(sex: CharacterModel, outfit: OutfitId = 'original'): Promise<string> {
  const key = `${sex}:${outfit}`;
  let pending = portraits.get(key);
  if (!pending) {
    pending = (async () => {
      const actor = await loadCharacter(sex, new AbortController().signal, outfit);
      const canvas = document.createElement('canvas');
      let renderer: T.WebGLRenderer | undefined;
      try {
        renderer = makeRenderer(canvas);
        renderer.setSize(128, 128, false);
        const scene = new T.Scene(), camera = new T.PerspectiveCamera(32, 1, .01, 20);
        scene.add(actor.holder, new T.HemisphereLight(0xffffff, 0x777777, 2));
        const key = new T.DirectionalLight(0xffffff, 2); key.position.set(-2, 3, 4); scene.add(key);
        const y = actor.height * .84;
        camera.position.set(0, y, 1.05); camera.lookAt(0, y, 0);
        renderer.render(scene, camera);
        return canvas.toDataURL('image/png');
      } finally { actor.destroy(); renderer?.dispose(); renderer?.forceContextLoss(); }
    })();
    portraits.set(key, pending);
    void pending.catch(() => portraits.delete(key));
  }
  return pending;
}
