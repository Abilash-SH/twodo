/** Imperative game loop: no React updates while walking/looking. The city draws while something moves, then for
 *  half a minute after your last touch so birds, clouds and the train go on living (never with Reduce Motion), then
 *  rests; once a minute it redraws only to follow the sun. */
import * as T from 'three';
import { makeRenderer } from '../characters/model';
import { reducedMotion } from '../util';
import { loadActor, type Actor } from './actor';
import { daylight } from './daylight';
import { buildEnvironment, type Phase } from './environment';
import { makeFinish, onScreen } from './post';
import {
  angleDelta, BUILDINGS, DESTINATIONS, followRoute, outdoorAt, PLACES, WEST_BUILDINGS, route, RUN_SPEED, SOLIDS, SPAWN, WALK_SPEED,
  type Outdoor, type Point, type PoseMode, type WorldPose,
} from './state';
import type { LocalPose } from './presence';
import { createWorldAudio } from './audio';

import { CHARACTER_RADII } from './character-radii';
import { moveWithPartner, recoverOverlap, renderedPeer, standOffs } from './collision';
import type { OutfitId } from '../characters/outfits';

export type Place = keyof typeof PLACES;
export interface SceneReport {
  near: Place | null; area: 'garden'; portrait: boolean; ready: boolean; partnerReady: boolean;
  /** the part of the city you're in, the colour of the sky at the top of the screen, and the time of day */
  where?: Outdoor; crossing?: 'walk' | 'wait'; tint?: string; phase?: Phase;
}
export interface WorldScene {
  /** the stick or keys: x, y in −1…1; `sprint` while the stick is pushed past its edge (or Shift is held) */
  input(x: number, y: number, sprint?: boolean): void;
  /** the Run toggle: walk or run, with the stick and on routes (Walk to, Find, the bench) */
  sounds(on: boolean): boolean;
  run(on: boolean): void; look(dx: number, dy: number): void; find(): void;
  visit(place: keyof typeof DESTINATIONS): void; viewAvatar(): void;
  peer(p: WorldPose | null): void; active(on: boolean): void; resize(w: number, h: number): void;
  /** what each of you wears: [yours, your partner's] */
  outfits(ids: readonly [OutfitId, OutfitId]): void;
  pose(): LocalPose; destroy(): void;
}
type AvatarSource = 'male' | 'female';
interface Options {
  slot: 0 | 1; me: AvatarSource; partner: AvatarSource; report(r: SceneReport): void; failure(): void;
  /** what each of you wears when you arrive: [yours, your partner's] */
  outfits?: readonly [OutfitId, OutfitId];
  soundFailure?(): void;

}
const OUTDOOR_LOOK_LIFT = .86;
/** how long the city stays awake after your last touch, and its frame interval meanwhile (about 30 a second) */
const AMBIENT_MS = 30000, AMBIENT_FRAME = 33;
/** a phone held upright sees a narrow slice of the city at 52°: open the view up a little in portrait */
const fov = (w: number, h: number) => w < h ? 62 : 52;
export function mountWorld(canvas: HTMLCanvasElement, w: number, h: number, o: Options): WorldScene {
  const created = makeRenderer(canvas, { alpha: false }); if (!created) throw new Error('3D is unavailable');
  const renderer: T.WebGLRenderer = created;
  let invalidate = () => {};
  let environment: ReturnType<typeof buildEnvironment>;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(fov(w, h), w / h, .08, 1400);
  try { environment = buildEnvironment(scene, getComputedStyle(canvas), renderer); } catch (error) { renderer.dispose(); if (!renderer.getContext().isContextLost()) renderer.forceContextLoss(); throw error; }
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  const abort = new AbortController();
  const audio = createWorldAudio(() => { if (!gone) o.soundFailure?.(); });
  let player: Actor | null = null, partner: Actor | null = null, livePeer: WorldPose | null = null, buildingsReady = false, painted = false;
  // Sharp: up to 2 pixels per point; a phone that can't keep up steps down to 1.5, then to 1 (see tick)
  const startDpr = Math.min(2, devicePixelRatio || 1);
  const finish = makeFinish(renderer, scene, camera, w, h, startDpr);
  canvas.dataset.finish = finish.kind;
  renderer.info.autoReset = false; // count every pass of a frame, not just the last one
  renderer.toneMappingExposure = .86;
  // The hour: sampled at most every 50 seconds (and at once when Reduce Motion changes).
  let lightAt = -1e9, tint = '', phase: Phase = 'Afternoon';
  function light(now: number) {
    if (now - lightAt < 50000) return;
    lightAt = now;
    const date = new Date(), d = daylight(date);
    environment.setDaylight(d, reducedMotion.matches, date.getHours());
    const look = environment.look();
    renderer.toneMappingExposure = look.exposure;
    finish.setBloom(look.bloom);
    tint = onScreen(look.sky, look.exposure, finish.kind);
    phase = look.phase;
    canvas.dataset.sun = d.elevation.toFixed(1);
  }
  light(performance.now());
  let position: Point = { ...SPAWN, x: o.slot === 0 ? -.7 : .7 }, yaw = Math.PI;
  let movement = { x: 0, y: 0 }, path: Point[] = [], cameraYaw = 0, pitch = .14, size = { w, h };
  let running = false, sprint = false, pace: 'run' | undefined;
  let active = true, inViewport = true, gone = false, frame = 0, last = 0, settling = 0, mode: PoseMode = 'idle', lastReport = '', rendered = 0, dpr = startDpr;
  let directLook = false, following = false, lookedAt = -1e9, resizePending = true;
  // A phone that can't keep up draws with fewer pixels instead, a step at a time (2, 1.5, then 1): the neon and bloom stay.
  let slowFrames = 0, timedFrames = 0;
  let portrait = false, portraitYaw = 0;
  const target = new T.Vector3(position.x, 1.25, position.z), eye = new T.Vector3(position.x, 2.3, position.z + 4.6);
  const nearPoint = new T.Vector3(), nextEye = new T.Vector3(), lookTarget = new T.Vector3(), offset = new T.Vector3();
  const aim = new T.Vector3(), peerBefore = new T.Vector3(), peerPreferred = new T.Vector3();
  let skylineLift = OUTDOOR_LOOK_LIFT;
  const portraitTarget = new T.Vector3();
  let updatePortraitTarget = false;
  const cameraRay = new T.Ray(), hit = new T.Vector3(), direction = new T.Vector3();
  const cameraSolids = [...SOLIDS.filter(s => s.h >= 2), ...BUILDINGS, ...WEST_BUILDINGS].map(s => new T.Box3(
    new T.Vector3(s.x - s.w / 2 - .1, 0, s.z - s.d / 2 - .1),
    new T.Vector3(s.x + s.w / 2 + .1, s.h, s.z + s.d / 2 + .1),
  ));
  const faceFill = new T.DirectionalLight(0xfff1e1, 0);
  scene.add(faceFill, faceFill.target);
  // after dark, a soft light that travels with the camera keeps the two of you visible (it reaches a few metres)
  const nightFill = new T.PointLight(0xdfe6ff, 0, 7, 2);
  scene.add(nightFill);
  const restingSeat = { x: PLACES.partner.x, z: PLACES.partner.z };
  const peerPosition = new T.Vector3(restingSeat.x, 0, restingSeat.z);
  const separation = CHARACTER_RADII[o.me] + CHARACTER_RADII[o.partner];
  const effectivePeer = () => livePeer && livePeer.mode !== 'sit' ? livePeer : { ...restingSeat, yaw: 0, mode: 'idle' as const };
  const blocker = (margin = 0) => ({ x: effectivePeer().x, z: effectivePeer().z, radius: separation + margin });
  let destination: Point | null = null, findFacing = false, stalled = 0, reroutes = 0;
  const move = (p: Point, dx: number, dz: number) => moveWithPartner(p, dx, dz, blocker());
  const fail = () => { if (gone) return; stop(); o.failure(); };
  let touchedAt = performance.now(), ambientTimer = 0, trafficTimer = 0;
  const touched = () => { touchedAt = performance.now(); };
  function stop() { cancelAnimationFrame(frame); frame = 0; clearTimeout(ambientTimer); ambientTimer = 0; clearTimeout(trafficTimer); trafficTimer = 0; last = 0; movement = { x: 0, y: 0 }; path = []; destination = null; findFacing = false; stalled = 0; }
  function nearest(): Place | null {
    let result: Place | null = null, distance = 2;
    for (const [name, p] of Object.entries(PLACES) as [Place, Point][]) {
      const at = name === 'partner' && livePeer ? livePeer : p, d = Math.hypot(position.x - at.x, position.z - at.z);
      if (d < distance) { result = name; distance = d; }
    }
    return result;
  }
  function report(crossingNow?: 'walk' | 'wait') {
    const near = nearest(), where = outdoorAt(position.x, position.z);
    const crossing = crossingNow ?? environment.traffic(Date.now()).crossing;
    const ready = !!player && buildingsReady && painted, partnerReady = !!partner;
    const key = `${near || ''}|${portrait}|${ready}|${partnerReady}|${where}|${crossing}|${tint}|${phase}`;
    if (key !== lastReport) {
      lastReport = key;
      o.report({ near, area: 'garden', portrait, ready, partnerReady, where, crossing, tint, phase });
    }
  }
  function travel(point: Point) {
    if (!player) return;
    portrait = false;
    destination = point; findFacing = false; stalled = 0;
    path = route(position, point, blocker(.04));
    settling = .4;
    touched();
    wake();
  }
  function constrainCamera(to: T.Vector3) {
    direction.copy(to).sub(target);
    const distance = direction.length();
    if (distance < .001) return;
    cameraRay.set(target, direction.divideScalar(distance));
    let nearest = distance;
    for (const solid of cameraSolids) {
      if (cameraRay.intersectBox(solid, hit)) nearest = Math.min(nearest, hit.distanceTo(target));
    }
    if (nearest < distance) to.copy(target).addScaledVector(direction, Math.max(.1, nearest - .12));
  }
  function tick(now: number) {
    frame = 0; if (gone || !active || !inViewport || document.hidden) { last = 0; return; }
    light(now);
    // Movement can catch up on slow frames using collision substeps, without skipping camera easing.
    const elapsed = last ? Math.min(.25, (now - last) / 1000) : .016;
    if (last && dpr > 1) {
      timedFrames++; if (elapsed > .045) slowFrames++;
      if (timedFrames >= 40) { if (slowFrames > 24) { dpr = dpr > 1.5 ? 1.5 : 1; resize(size.w, size.h); } timedFrames = slowFrames = 0; }
    }
    // Resize clears a WebGL buffer. Do it in the same frame as drawing, never one RAF earlier.
    if (resizePending) {
      renderer.setPixelRatio(dpr); renderer.setSize(size.w, size.h, false); finish.setSize(size.w, size.h, dpr);
      camera.aspect = size.w / size.h; camera.fov = fov(size.w, size.h); camera.updateProjectionMatrix(); resizePending = false;
    }
    const dt = Math.min(.05, elapsed);
    last = now;
    const reduced = reducedMotion.matches, inputLength = Math.hypot(movement.x, movement.y), old = { ...position };
    // run with the toggle on (by stick or on a route), or while the stick is pushed past its edge
    const fast = inputLength > .08 ? running || sprint : running;
    const metres = (fast ? RUN_SPEED : WALK_SPEED) * elapsed;
    if (player) position = recoverOverlap(position, blocker(), WALK_SPEED * elapsed, o.slot);
    const intentionalStart = { ...position };
    if (player && inputLength > .08) {
      portrait = false; path = []; destination = null; findFacing = false; stalled = 0;
      const vx = movement.x / Math.max(1, inputLength), vz = movement.y / Math.max(1, inputLength);
      const dx = Math.cos(cameraYaw) * vx + Math.sin(cameraYaw) * vz, dz = -Math.sin(cameraYaw) * vx + Math.cos(cameraYaw) * vz;
      position = move(position, dx * metres, dz * metres);
    } else if (player && path.length) {
      position = followRoute(position, path, metres, move);
      const progress = Math.hypot(position.x - intentionalStart.x, position.z - intentionalStart.z);
      stalled = progress < metres * .2 ? stalled + elapsed : 0;
      if (stalled >= .6 && destination) {
        path = route(position, destination, blocker(.04)); stalled = 0; reroutes++;
      }
      following = true;
    } else following = false;
    const dx = position.x - old.x, dz = position.z - old.z, walking = Math.hypot(dx, dz) > .0001;
    audio.step(inputLength > .08 || following ? Math.hypot(position.x - intentionalStart.x, position.z - intentionalStart.z) : 0, fast, Math.max(0, Math.min(1, (-position.x - 76) / 9)));

    const facing = findFacing && !path.length;
    if (facing) {
      const at = effectivePeer(), wanted = Math.atan2(at.x - position.x, at.z - position.z);
      yaw += angleDelta(yaw, wanted) * (reduced ? 1 : 1 - Math.exp(-dt * 12));
      if (Math.abs(angleDelta(yaw, wanted)) > .003) settling = Math.max(settling, .1);
    }
    if (walking && !facing) yaw += angleDelta(yaw, Math.atan2(dx, dz)) * (reduced ? 1 : 1 - Math.exp(-dt * 12));
    // on a route (Walk to, Find, the bench) the camera comes round behind you, unless you have just turned it yourself
    if (walking && following && now - lookedAt > 2500) cameraYaw += angleDelta(cameraYaw, yaw + Math.PI) * (reduced ? 1 : 1 - Math.exp(-dt * 1.8));
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    mode = walking ? 'walk' : 'idle';
    pace = mode === 'walk' && fast ? 'run' : undefined;
    const peerAt = effectivePeer();
    if (player) {
      nearPoint.set(position.x, 0, position.z); player.holder.position.copy(nearPoint); player.holder.rotation.y = yaw;
      player.mode(pace ? 'run' : mode === 'walk' ? 'walk' : 'idle', reduced); player.speed(Math.hypot(dx, dz) / elapsed); player.update(elapsed, reduced);
    }
    peerPosition.set(peerAt.x, 0, peerAt.z);
    let peerBusy = false;
    if (partner) {
      peerBefore.copy(partner.holder.position);
      peerPreferred.copy(peerBefore).lerp(peerPosition, reduced || peerBefore.distanceTo(peerPosition) > 3 ? 1 : 1 - Math.exp(-dt * 12));
      const drawn = renderedPeer({ x: peerPreferred.x, z: peerPreferred.z }, position, separation, { x: peerBefore.x, z: peerBefore.z });
      partner.holder.visible = !!drawn;
      if (drawn) partner.holder.position.set(drawn.x, 0, drawn.z);
      const movedDist = partner.holder.position.distanceTo(peerBefore);
      peerBusy = !!drawn && movedDist > .001;
      partner.holder.rotation.y += angleDelta(partner.holder.rotation.y, peerAt.yaw) * (reduced ? 1 : 1 - Math.exp(-dt * 12));
      partner.mode(peerBusy && peerAt.mode === 'walk' ? (livePeer?.pace === 'run' ? 'run' : 'walk') : 'idle', reduced);
      partner.speed(movedDist / elapsed);
      partner.update(elapsed, reduced);
    }
    if (portrait && player && updatePortraitTarget) {
      player.head.getWorldPosition(portraitTarget);
      portraitTarget.y += .065;
      updatePortraitTarget = false;
    }
    if (portrait) lookTarget.copy(portraitTarget);
    else lookTarget.set(position.x, 1.25, position.z);
    target.lerp(lookTarget, reduced ? 1 : 1 - Math.exp(-dt * 10));
    const bearing = portrait ? portraitYaw : cameraYaw, incline = portrait ? .045 : pitch;
    offset.set(Math.sin(bearing) * Math.cos(incline), Math.sin(incline), Math.cos(bearing) * Math.cos(incline))
      .multiplyScalar(portrait ? 1.25 : 4.8);
    nextEye.copy(target).add(offset); constrainCamera(nextEye);
    nextEye.y = Math.max(1.1, nextEye.y); eye.lerp(nextEye, reduced || directLook ? 1 : 1 - Math.exp(-dt * 12));
    constrainCamera(eye);
    faceFill.intensity = portrait ? .8 : 0;
    nightFill.intensity = portrait ? 0 : environment.look().fill;
    nightFill.position.set(eye.x, eye.y + .5, eye.z);
    if (portrait) {
      faceFill.position.set(eye.x - .65, eye.y + .35, eye.z);
      faceFill.target.position.copy(lookTarget);
    }
    const lift = !portrait ? OUTDOOR_LOOK_LIFT : 0;
    skylineLift = reduced ? lift : T.MathUtils.lerp(skylineLift, lift, 1 - Math.exp(-dt * 9));
    aim.copy(target);
    aim.y += skylineLift;
    directLook = false; camera.position.copy(eye); camera.lookAt(aim); camera.updateMatrixWorld();
    environment.follow(eye); environment.focus(position.x, position.z);
    environment.updateBuildings?.(camera);
    if (!reduced) environment.advance(elapsed);
    const signals = environment.traffic(Date.now());
    canvas.dataset.signal = signals.ew + ':' + signals.ns; canvas.dataset.crossing = signals.crossing;
    if (!trafficTimer) trafficTimer = window.setTimeout(() => { trafficTimer = 0; wake(); }, signals.next + 1);
    renderer.info.reset();
    try { finish.render(); } catch { fail(); return; }
    if (player && buildingsReady) painted = true;
    canvas.dataset.frameWidth = String(size.w); canvas.dataset.frameHeight = String(size.h);
    canvas.dataset.finish = finish.kind; canvas.dataset.dpr = String(dpr);
    rendered++; canvas.dataset.frames = String(rendered); canvas.dataset.x = position.x.toFixed(3); canvas.dataset.z = position.z.toFixed(3); canvas.dataset.mode = mode; canvas.dataset.pace = pace || '';
    canvas.dataset.cameraYaw = cameraYaw.toFixed(3);
    const onTrack = environment.train(); canvas.dataset.train = `${onTrack.x.toFixed(2)},${onTrack.z.toFixed(1)}`;
    canvas.dataset.area = 'garden';
    canvas.dataset.peerX = (partner?.holder.position.x ?? peerPosition.x).toFixed(3); canvas.dataset.peerZ = (partner?.holder.position.z ?? peerPosition.z).toFixed(3);
    canvas.dataset.peerTargetX = peerPosition.x.toFixed(3); canvas.dataset.peerTargetZ = peerPosition.z.toFixed(3);
    canvas.dataset.peerVisible = String(partner?.holder.visible ?? false); canvas.dataset.separation = String(separation);
    canvas.dataset.playerModel = o.me; canvas.dataset.partnerModel = o.partner; canvas.dataset.reroutes = String(reroutes); canvas.dataset.peer = livePeer ? 'live' : 'resting'; canvas.dataset.peerPace = livePeer?.pace || '';
    canvas.dataset.drawCalls = String(renderer.info.render.calls); canvas.dataset.triangles = String(renderer.info.render.triangles);
    report(signals.crossing); settling = Math.max(0, settling - dt);
    const cameraBusy = eye.distanceTo(nextEye) > .003 || target.distanceTo(lookTarget) > .003 || Math.abs(lift - skylineLift) > .003;
    const ambient = !reduced && now - touchedAt < AMBIENT_MS;
    canvas.dataset.ambient = ambient ? 'on' : 'off';
    if (walking || peerBusy || inputLength > .08 || path.length || cameraBusy || settling > 0) wake();
    else if (ambient) { if (!ambientTimer) ambientTimer = window.setTimeout(() => { ambientTimer = 0; wake(); }, AMBIENT_FRAME); }
    else last = 0;
  }
  function wake() { if (!frame && !gone && active && inViewport && !document.hidden) frame = requestAnimationFrame(tick); }
  invalidate = () => { settling = .1; wake(); };
  function resize(nw: number, nh: number) {
    size = { w: Math.max(1, nw), h: Math.max(1, nh) }; resizePending = true;
    delete canvas.dataset.frameWidth; delete canvas.dataset.frameHeight;
    wake();
  }
  const lost = (event: Event) => { event.preventDefault(); fail(); };
  canvas.addEventListener('webglcontextlost', lost);
  const visibility = () => { audio.active(active && inViewport && !document.hidden); if (document.hidden) stop(); else { settling = .3; touched(); wake(); } };
  // once a minute, follow the sun (one frame) if nothing else is drawing
  const clock = window.setInterval(() => { if (!frame && !ambientTimer) { settling = 0; wake(); } }, 60000);
  document.addEventListener('visibilitychange', visibility);
  const seen = new IntersectionObserver(es => { inViewport = es[es.length - 1].isIntersecting; audio.active(active && inViewport && !document.hidden); if (inViewport) wake(); else stop(); }); seen.observe(canvas);
  const motion = () => { settling = .3; lightAt = -1e9; wake(); }, motionMedia = matchMedia('(prefers-reduced-motion: reduce)'); motionMedia.addEventListener('change', motion);
  resize(w, h);
  void environment.loadBuildings(abort.signal).then(count => {
    if (gone) return; buildingsReady = true; canvas.dataset.buildings = String(count); settling = .4; report(); wake();
  }).catch(() => { if (!gone) fail(); });
  let wearing: readonly OutfitId[] = o.outfits || ['original', 'original'];
  [o.me, o.partner].forEach(async (person, index) => {
    try {
      const actor = await loadActor(person, abort.signal, wearing[index]);
      if (gone) { actor.destroy(); return; }
      scene.add(actor.holder);
      void actor.outfit(wearing[index]); // in case it changed while loading
      if (index === 0) { player = actor; actor.holder.position.set(position.x, 0, position.z); }
      else { partner = actor; actor.holder.position.copy(peerPosition); }
      settling = .4; report(); wake();
    } catch { if (!gone && index === 0) fail(); }
  });
  return {
    input(x, y, fast = false) { movement = { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) }; sprint = fast && Math.hypot(x, y) > .08; settling = .35; touched(); wake(); },
    sounds(on) { return audio.enable(on); },
    run(on) { running = on; touched(); wake(); },
    look(dx, dy) { lookedAt = performance.now(); if (portrait) portraitYaw -= dx * .006; else { cameraYaw -= dx * .006; pitch = Math.max(.08, Math.min(.85, pitch + dy * .004)); } directLook = true; settling = .35; touched(); wake(); },
    find() {
      if (!player) return;
      path = []; destination = null;
      const b = blocker(.04);
      const distance = Math.hypot(position.x - b.x, position.z - b.z);
      if (distance >= b.radius && distance < b.radius + .25) { path = []; destination = null; }
      else {
        const candidates = standOffs(position, b);
        for (const point of candidates.slice(0, 12)) {
          const planned = route(position, point, b);
          if (planned.length && Math.hypot(planned[planned.length - 1].x - point.x, planned[planned.length - 1].z - point.z) < .05) {
            destination = point; path = planned; break;
          }
        }
      }
      portrait = false; findFacing = true; stalled = 0; settling = .4; touched(); wake();
    },
    visit(place) { travel(DESTINATIONS[place]); },
    viewAvatar() { if (!player) return; portrait = !portrait; updatePortraitTarget = portrait; portraitYaw = yaw; path = []; destination = null; findFacing = false; settling = .35; touched(); report(); wake(); },
    peer(p) {
      const before = effectivePeer();
      livePeer = p;
      const after = effectivePeer();
      if (destination && !path.length && Math.hypot(before.x - after.x, before.z - after.z) > .2) path = route(position, destination, blocker(.04));
      settling = .4;
      wake();
    },
    active(on) { active = on; audio.active(on && inViewport && !document.hidden); if (!on) stop(); else { settling = .4; touched(); wake(); } },
    resize,
    outfits(ids) {
      if (gone || ids.join() === wearing.join()) return;
      wearing = ids;
      void Promise.all([player?.outfit(ids[0]), partner?.outfit(ids[1])]).then(() => { settling = .1; wake(); });
    },
    pose() {
      return { ...position, yaw, mode, ...(mode === 'walk' && pace ? { pace } : {}) };
    },
    destroy() { if (gone) return; gone = true; stop(); audio.destroy(); clearInterval(clock); abort.abort(); seen.disconnect(); document.removeEventListener('visibilitychange', visibility); motionMedia.removeEventListener('change', motion); canvas.removeEventListener('webglcontextlost', lost); player?.destroy(); partner?.destroy(); finish.dispose(); environment.dispose(); renderer.dispose(); if (!renderer.getContext().isContextLost()) renderer.forceContextLoss(); },
  };
}
