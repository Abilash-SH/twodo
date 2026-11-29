/** Imperative game loop: no React updates while walking/looking. The city draws while something moves, then for
 *  half a minute after your last touch so birds, clouds and the train go on living (never with Reduce Motion), then
 *  rests; once a minute it redraws only to follow the sun. */
import * as T from 'three';
import { makeRenderer } from '../people3d';
import { reducedMotion } from '../util';
import { loadActor, loadResident, type Actor, type Resident } from './actor';
import { daylight } from './daylight';
import { buildEnvironment, type Phase } from './environment';
import { buildRose } from './rose';
import { makeFinish, onScreen } from './post';
import { LAMPS, peopleLight } from './people-light';
import {
  angleDelta, areaAt, benchNear, BUILDINGS, DESTINATIONS, followRoute, GESTURE_SECONDS, moveWithin, TOGETHER, TOGETHER_PLACE, walkable, outdoorAt, PHOTOGRAPHER, PLACES, route, RUN_SPEED, SEATS, SOLIDS, SPAWN, WALK_SPEED,
  type Outdoor, type Point, type PoseMode, type RoomName, type WorldGesture, type WorldPose,
} from './state';
import type { LocalPose } from './presence';

export type Place = keyof typeof PLACES;
export interface SceneReport {
  near: Place | null; area: RoomName | 'garden'; portrait: boolean; sitting: boolean; canSit: boolean; ready: boolean; partnerReady: boolean;
  /** your partner is live and close enough to do something together; it is night by the lake (to look at the stars) */
  together: boolean; stars: boolean;
  /** the part of the city you're in, the colour of the sky at the top of the screen, and the time of day */
  where?: Outdoor | RoomName; tint?: string; phase?: Phase;
}
export interface WorldScene {
  /** the stick or keys: x, y in −1…1; `sprint` while the stick is pushed past its edge (or Shift is held) */
  input(x: number, y: number, sprint?: boolean): void;
  /** the Run toggle: walk or run, with the stick and on routes (Walk to, Find, the bench) */
  run(on: boolean): void; look(dx: number, dy: number): void; find(): void; bench(): void; react(gesture: WorldGesture): void; sit(): void;
  visit(place: keyof typeof DESTINATIONS): void; viewAvatar(): void;
  peer(p: WorldPose | null): void; active(on: boolean): void; resize(w: number, h: number): void;
  photos(values: readonly (string | null)[]): void;
  pose(): LocalPose; destroy(): void;
}
interface AvatarSource { urls: readonly string[]; gender: 'm' | 'f' }
interface Options {
  slot: 0 | 1; me: AvatarSource; partner: AvatarSource; report(r: SceneReport): void; failure(): void;
  /** the Moments pillars' names and colours, person a then person b */
  pillars?: { names: readonly [string, string]; colours: readonly [string, string] };
  /** name plates that follow each of you: [yours, your partner's] (either can be missing) */
  labels?: readonly (HTMLElement | null)[];
  /** people who live in the city (never the two of you): models to use, in order */
  residents?: readonly { url: string; gender: 'm' | 'f' }[];
}
const OUTDOOR_LOOK_LIFT = .86;
/** how long the city stays awake after your last touch, and its frame interval meanwhile (about 30 a second) */
const AMBIENT_MS = 30000, AMBIENT_FRAME = 33;
/** a phone held upright sees a narrow slice of the city at 52°: open the view up a little in portrait */
const fov = (w: number, h: number) => w < h ? 62 : 52;
/** Where the city's residents spend the evening, and what they do there. Outside the walkable plaza, so they never
 *  change where the two of you can go. */
const RESIDENT_SPOTS = [
  { x: -2.4, z: -9.85, yaw: 0, clip: 'dance', height: 1.66 },
  { x: PHOTOGRAPHER.x, z: PHOTOGRAPHER.z, yaw: -Math.PI / 2, clip: 'photo', height: 1.74 }, // at the lake railing
  { x: 2.05, z: -9.85, yaw: -Math.PI / 2, clip: 'clap', height: 1.7 },
] as const;
export function mountWorld(canvas: HTMLCanvasElement, w: number, h: number, o: Options): WorldScene {
  const created = makeRenderer(canvas); if (!created) throw new Error('3D is unavailable');
  const renderer: T.WebGLRenderer = created;
  let invalidate = () => {};
  let environment: ReturnType<typeof buildEnvironment>;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(fov(w, h), w / h, .08, 1400);
  try { environment = buildEnvironment(scene, getComputedStyle(canvas), renderer, o.pillars && { slot: o.slot, ...o.pillars }); } catch (error) { renderer.dispose(); if (!renderer.getContext().isContextLost()) renderer.forceContextLoss(); throw error; }
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  const abort = new AbortController();
  let player: Actor | null = null, partner: Actor | null = null, livePeer: WorldPose | null = null;
  const residents: Resident[] = [];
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
  const labelPoint = new T.Vector3();
  /** Keep a name plate over someone's head: a transform only, never a layout read. */
  function placeLabel(index: number, actor: Actor | null) {
    const el = o.labels?.[index]; if (!el) return;
    if (!actor || portrait) { el.style.opacity = '0'; return; }
    actor.head.getWorldPosition(labelPoint); labelPoint.y += .27;
    const distance = labelPoint.distanceTo(camera.position);
    labelPoint.project(camera);
    if (labelPoint.z > 1 || Math.abs(labelPoint.x) > 1.15 || labelPoint.y > 1.1 || labelPoint.y < -1.1 || distance > 18) { el.style.opacity = '0'; return; }
    el.style.transform = `translate3d(${((labelPoint.x * .5 + .5) * size.w).toFixed(1)}px,${((-labelPoint.y * .5 + .5) * size.h).toFixed(1)}px,0)`;
    el.style.opacity = '1';
  }
  let position: Point = { ...SPAWN, x: o.slot === 0 ? -.7 : .7 }, yaw = Math.PI, sitting = false, standAt = { ...position }, waveUntil = 0;
  let movement = { x: 0, y: 0 }, path: Point[] = [], cameraYaw = 0, pitch = .14, size = { w, h };
  let running = false, sprint = false, pace: 'run' | undefined;
  let active = true, inViewport = true, gone = false, frame = 0, last = 0, settling = 0, mode: PoseMode = 'idle', lastReport = '', rendered = 0, dpr = startDpr;
  let directLook = false, placementBlend = 0;
  // A phone that can't keep up draws with fewer pixels instead, a step at a time (2, 1.5, then 1): the neon and bloom stay.
  let slowFrames = 0, timedFrames = 0;
  let gesture: WorldGesture = 'wave', peerGesture: WorldGesture = 'wave';
  let reactionLeft = 0, peerReactionLeft = 0;
  let portrait = false, room = areaAt(position.x, position.z), portraitYaw = 0;
  const target = new T.Vector3(position.x, 1.25, position.z), eye = new T.Vector3(position.x, 2.3, position.z + 4.6);
  const nearPoint = new T.Vector3(), nextEye = new T.Vector3(), lookTarget = new T.Vector3(), offset = new T.Vector3();
  const aim = new T.Vector3();
  let skylineLift = OUTDOOR_LOOK_LIFT;
  const portraitTarget = new T.Vector3();
  let updatePortraitTarget = false;
  const cameraRay = new T.Ray(), hit = new T.Vector3(), direction = new T.Vector3();
  const cameraSolids = [...SOLIDS.filter(s => s.h >= 2), ...BUILDINGS].map(s => new T.Box3(
    new T.Vector3(s.x - s.w / 2 - .1, 0, s.z - s.d / 2 - .1),
    new T.Vector3(s.x + s.w / 2 + .1, s.h, s.z + s.d / 2 + .1),
  ));
  const faceFill = new T.DirectionalLight(0xfff1e1, 0);
  scene.add(faceFill, faceFill.target);
  // after dark, a soft light that travels with the camera keeps the two of you visible (it reaches a few metres)
  const nightFill = new T.PointLight(0xdfe6ff, 0, 7, 2);
  scene.add(nightFill);
  // after dark, the people get their own light (people-light.ts): a warm key from the camera's side, a cool rim from
  // behind and the nearest lamps, so you can see each other's faces while the city stays dark
  const keyWarm = new T.Color('#ffdcb8'), rimCool = new T.Color('#a9bdff'), lampWarm = new T.Color('#ffcf98');
  const toCamera = new T.Vector3(), across = new T.Vector3(), skyward = new T.Vector3(0, 1, 0), nearLamps: [number, T.Vector3][] = [];
  function lightPeople(night: number) {
    toCamera.copy(eye).sub(target).setY(0).normalize();
    across.crossVectors(skyward, toCamera);
    peopleLight.personKeyDir.value.copy(toCamera).addScaledVector(across, .55).addScaledVector(skyward, .65).normalize();
    peopleLight.personRimDir.value.copy(toCamera).negate().addScaledVector(across, -.35).addScaledVector(skyward, .7).normalize();
    peopleLight.personKeyColor.value.copy(keyWarm).multiplyScalar(2.1 * night);
    peopleLight.personRimColor.value.copy(rimCool).multiplyScalar(2.4 * night);
    nearLamps.length = 0;
    for (const spot of environment.lamps) {
      const d = Math.hypot(spot.x - position.x, spot.z - position.z);
      if (d < 8) nearLamps.push([d, spot]);
    }
    nearLamps.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < LAMPS; i++) {
      const found = nearLamps[i];
      if (found) peopleLight.personLampPos.value[i].copy(found[1]); else peopleLight.personLampPos.value[i].set(0, -100, 0);
      peopleLight.personLampColor.value[i].copy(lampWarm).multiplyScalar(found ? 7 * night * (1 - found[0] / 8) : 0);
    }
  }
  const restingSeat = SEATS[o.slot === 0 ? 1 : 0];
  const myHead = new T.Vector3(), theirHead = new T.Vector3();
  const peerPosition = new T.Vector3(restingSeat.x, 0, restingSeat.z);
  const fail = () => { if (gone) return; stop(); o.failure(); };
  let touchedAt = performance.now(), ambientTimer = 0;
  const touched = () => { touchedAt = performance.now(); };
  function cancelReaction() { reactionLeft = 0; waveUntil = 0; if (together) together = null; }
  /** a together action (who started it, which one, when), and the rose: who holds it, until when */
  let together: { name: WorldGesture; role: 'lead' | 'follow'; since: number } | null = null;
  const rose = buildRose();
  scene.add(rose.group);
  let roseWith: 'me' | 'them' | null = null, roseUntil = 0;
  const handAt = new T.Vector3();
  function togetherNear(reach = 2.5) { return !!livePeer && livePeer.mode !== 'sit' && !sitting && Math.hypot(position.x - livePeer.x, position.z - livePeer.z) < reach; }
  /** join the partner's together action: stand where it puts you, facing the right way */
  function join(p: WorldPose, name: WorldGesture) {
    const [ahead, facing] = TOGETHER_PLACE[name] || [0, true], fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const spot = ahead >= 0 ? { x: p.x + fx * ahead, z: p.z + fz * ahead } : { x: p.x + fz * ahead, z: p.z - fx * ahead };
    if (walkable(spot.x, spot.z)) { position = spot; placementBlend = .5; }
    yaw = facing ? Math.atan2(p.x - position.x, p.z - position.z) : p.yaw;
  }
  function stop() { cancelAnimationFrame(frame); frame = 0; clearTimeout(ambientTimer); ambientTimer = 0; last = 0; movement = { x: 0, y: 0 }; path = []; cancelReaction(); peerReactionLeft = 0; }
  function nearest(): Place | null {
    let result: Place | null = null, distance = 2;
    for (const [name, p] of Object.entries(PLACES) as [Place, Point][]) {
      const at = name === 'partner' && livePeer ? livePeer : p, d = Math.hypot(position.x - at.x, position.z - at.z);
      if (d < distance && areaAt(at.x, at.z) === room) { result = name; distance = d; }
    }
    return result;
  }
  function report() {
    const value: SceneReport = {
      near: nearest(), area: room, portrait, sitting, canSit: !!benchNear(position), together: togetherNear(), stars: togetherNear(4) && outdoorAt(position.x, position.z) === 'lake' && environment.look().phase === 'Night',
      ready: !!player, partnerReady: !!partner, where: room === 'garden' ? outdoorAt(position.x, position.z) : room, tint, phase,
    }, key = JSON.stringify(value);
    if (key !== lastReport) { lastReport = key; o.report(value); }
  }
  function stand() { if (sitting) { sitting = false; position = { ...standAt }; settling = .4; placementBlend = .35; updatePortraitTarget = true; } }
  function travel(point: Point) {
    if (!player) return;
    portrait = false;
    cancelReaction();
    stand();
    path = route(position, point);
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
    const dt = Math.min(.05, elapsed);
    last = now;
    const reduced = reducedMotion.matches, inputLength = Math.hypot(movement.x, movement.y), old = { ...position };
    // run with the toggle on (by stick or on a route), or while the stick is pushed past its edge
    const fast = inputLength > .08 ? running || sprint : running;
    const metres = (fast ? RUN_SPEED : WALK_SPEED) * elapsed;
    if (player && inputLength > .08) {
      portrait = false; stand(); path = [];
      const vx = movement.x / Math.max(1, inputLength), vz = movement.y / Math.max(1, inputLength);
      const dx = Math.cos(cameraYaw) * vx + Math.sin(cameraYaw) * vz, dz = -Math.sin(cameraYaw) * vx + Math.cos(cameraYaw) * vz;
      position = moveWithin(position, dx * metres, dz * metres);
    } else if (player && path.length) {
      stand();
      position = followRoute(position, path, metres);
    }
    const dx = position.x - old.x, dz = position.z - old.z, walking = Math.hypot(dx, dz) > .0001 && !sitting;
    if (walking) yaw += angleDelta(yaw, Math.atan2(dx, dz)) * (reduced ? 1 : 1 - Math.exp(-dt * 12));
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    mode = sitting ? 'sit' : walking ? 'walk' : reactionLeft > 0 ? 'wave' : 'idle';
    pace = mode === 'walk' && fast ? 'run' : undefined;
    const peerAt = livePeer || { ...restingSeat, yaw: 0, mode: 'sit' as const };
    const peerReacting = !!livePeer && peerAt.mode !== 'walk' && peerAt.mode !== 'sit' && peerReactionLeft > 0;
    // you turn to each other: when one of you waves, claps or cheers near the other, and when you sit side by side
    // (then you both lean in a little, towards each other)
    const apart = Math.hypot(position.x - peerAt.x, position.z - peerAt.z);
    const besides = sitting && peerAt.mode === 'sit' && apart < .8;
    if (player && partner) {
      player.head.getWorldPosition(myHead); partner.head.getWorldPosition(theirHead);
      player.lookAt(besides || (mode === 'wave' && apart < 6) ? theirHead : null);
      partner.lookAt(besides || (peerReacting && apart < 6) ? myHead : null);
      const left = (peerAt.x - position.x) * Math.cos(yaw) - (peerAt.z - position.z) * Math.sin(yaw);
      player.lean(besides ? Math.sign(left) : 0);
      partner.lean(besides ? -Math.sign(left) : 0);
    }
    // together: you play your part (lead or follow), your partner's figure the other; the rose changes hands
    if (player && partner) {
      const leading = together?.role !== 'follow';
      player.together(leading ? 'lead' : 'follow', partner);
      partner.together(leading ? 'follow' : 'lead', player);
    }
    if (together && reactionLeft <= 0) {
      if (together.name === 'rose') { roseWith = together.role === 'lead' ? 'them' : 'me'; roseUntil = performance.now() + 60000; }
      together = null;
    }
    if (together?.name === 'rose' && performance.now() - together.since > 2400) roseWith = together.role === 'lead' ? 'them' : 'me';
    if (player) {
      nearPoint.set(position.x, 0, position.z); player.holder.position.lerp(nearPoint, !reduced && placementBlend > 0 ? 1 - Math.exp(-dt * 18) : 1); player.holder.rotation.y = yaw;
      player.mode(pace ? 'run' : mode, reduced, gesture); player.update(elapsed, reduced);
    }
    peerPosition.set(peerAt.x, 0, peerAt.z);
    let peerBusy = false;
    if (partner) {
      peerBusy = partner.holder.position.distanceTo(peerPosition) > .015;
      partner.holder.position.lerp(peerPosition, reduced || partner.holder.position.distanceTo(peerPosition) > 3 ? 1 : 1 - Math.exp(-dt * 12));
      partner.holder.rotation.y += angleDelta(partner.holder.rotation.y, peerAt.yaw) * (reduced ? 1 : 1 - Math.exp(-dt * 12));
      partner.mode(peerReacting ? 'wave' : peerAt.mode === 'sit' ? 'sit' : peerBusy ? (livePeer?.pace === 'run' ? 'run' : 'walk') : 'idle', reduced, peerGesture);
      partner.update(elapsed, reduced);
    }
    // the rose: in the hand of whoever holds it (the one who gave it, then the one who took it, for a minute)
    if (roseWith && !together && performance.now() > roseUntil) roseWith = null;
    const holding = roseWith === 'me' ? player : roseWith === 'them' ? partner : null;
    rose.group.visible = !!holding;
    if (holding) {
      handAt.copy(holding.points().rightHand);
      rose.group.position.set(handAt.x, handAt.y - .16, handAt.z);
      rose.group.rotation.set(0, holding.holder.rotation.y, .25);
    }
    const nextRoom = areaAt(position.x, position.z);
    if (room !== nextRoom) { room = nextRoom; environment.area(room); }
    if (portrait && player && updatePortraitTarget) {
      player.head.getWorldPosition(portraitTarget);
      portraitTarget.y += .065;
      updatePortraitTarget = false;
    }
    if (portrait) lookTarget.copy(portraitTarget);
    else lookTarget.set(position.x, room === 'garden' ? 1.25 : 1.05, position.z);
    target.lerp(lookTarget, reduced ? 1 : 1 - Math.exp(-dt * 10));
    const bearing = portrait ? portraitYaw : cameraYaw, incline = portrait ? .045 : pitch;
    offset.set(Math.sin(bearing) * Math.cos(incline), Math.sin(incline), Math.cos(bearing) * Math.cos(incline))
      .multiplyScalar(portrait ? 1.25 : room === 'garden' ? 4.8 : 2.25);
    nextEye.copy(target).add(offset); constrainCamera(nextEye);
    // looking at the stars: the camera lies back with you, looking up over the lake
    const gazing = together?.name === 'stargaze' || (mode === 'wave' && gesture === 'stargaze');
    if (gazing && !portrait) nextEye.set(position.x + .9, 1.05, position.z + (together?.role === 'follow' ? .3 : -.3));
    nextEye.y = Math.max(1.1, nextEye.y); eye.lerp(nextEye, reduced || directLook ? 1 : 1 - Math.exp(-dt * 12));
    constrainCamera(eye);
    faceFill.intensity = portrait ? .8 : 0;
    nightFill.intensity = portrait ? 0 : environment.look().fill;
    lightPeople(Math.min(1, environment.look().fill / 2.6));
    nightFill.position.set(eye.x, eye.y + .5, eye.z);
    if (portrait) {
      faceFill.position.set(eye.x - .65, eye.y + .35, eye.z);
      faceFill.target.position.copy(lookTarget);
    }
    const lift = !portrait && room === 'garden' ? OUTDOOR_LOOK_LIFT : 0;
    skylineLift = reduced ? lift : T.MathUtils.lerp(skylineLift, lift, 1 - Math.exp(-dt * 9));
    aim.copy(target);
    aim.y += skylineLift;
    if (gazing && !portrait) aim.set(eye.x - 2.2, eye.y + 3.2, eye.z);
    directLook = false; placementBlend = Math.max(0, placementBlend - dt); camera.position.copy(eye); camera.lookAt(aim); camera.updateMatrixWorld();
    environment.follow(eye);
    if (!reduced) { environment.advance(elapsed); for (const resident of residents) resident.update(elapsed); }
    placeLabel(0, player); placeLabel(1, partner);
    renderer.info.reset();
    try { finish.render(); } catch { fail(); return; }
    canvas.dataset.finish = finish.kind; canvas.dataset.dpr = String(dpr);
    rendered++; canvas.dataset.frames = String(rendered); canvas.dataset.x = position.x.toFixed(3); canvas.dataset.z = position.z.toFixed(3); canvas.dataset.mode = mode; canvas.dataset.pace = pace || '';
    canvas.dataset.cameraYaw = cameraYaw.toFixed(3);
    canvas.dataset.area = room;
    canvas.dataset.gesture = mode === 'wave' ? gesture : '';
    canvas.dataset.peerGesture = peerReacting ? peerGesture : '';
    canvas.dataset.peerX = peerPosition.x.toFixed(3); canvas.dataset.peerZ = peerPosition.z.toFixed(3); canvas.dataset.peer = livePeer ? 'live' : 'resting'; canvas.dataset.peerPace = livePeer?.pace || '';
    canvas.dataset.drawCalls = String(renderer.info.render.calls); canvas.dataset.triangles = String(renderer.info.render.triangles);
    report(); settling = Math.max(0, settling - dt);
    const reacting = reactionLeft > 0 || peerReactionLeft > 0;
    reactionLeft = Math.max(0, reactionLeft - elapsed);
    peerReactionLeft = Math.max(0, peerReactionLeft - elapsed);
    const cameraBusy = eye.distanceTo(nextEye) > .003 || target.distanceTo(lookTarget) > .003 || Math.abs(lift - skylineLift) > .003;
    const ambient = !reduced && now - touchedAt < AMBIENT_MS;
    canvas.dataset.ambient = ambient ? 'on' : 'off';
    if (walking || peerBusy || inputLength > .08 || path.length || cameraBusy || reacting || settling > 0) wake();
    else if (ambient) { if (!ambientTimer) ambientTimer = window.setTimeout(() => { ambientTimer = 0; wake(); }, AMBIENT_FRAME); }
    else last = 0;
  }
  function wake() { if (!frame && !gone && active && inViewport && !document.hidden) frame = requestAnimationFrame(tick); }
  invalidate = () => { settling = .1; wake(); };
  function resize(nw: number, nh: number) { size = { w: Math.max(1, nw), h: Math.max(1, nh) }; renderer.setPixelRatio(dpr); renderer.setSize(size.w, size.h, false); finish.setSize(size.w, size.h, dpr); camera.aspect = size.w / size.h; camera.fov = fov(size.w, size.h); camera.updateProjectionMatrix(); wake(); }
  const lost = (event: Event) => { event.preventDefault(); fail(); };
  canvas.addEventListener('webglcontextlost', lost);
  const visibility = () => { if (document.hidden) stop(); else { settling = .3; touched(); wake(); } };
  // once a minute, follow the sun (one frame) if nothing else is drawing
  const clock = window.setInterval(() => { if (!frame && !ambientTimer) { settling = 0; wake(); } }, 60000);
  document.addEventListener('visibilitychange', visibility);
  const seen = new IntersectionObserver(es => { inViewport = es[es.length - 1].isIntersecting; if (inViewport) wake(); else stop(); }); seen.observe(canvas);
  const motion = () => { settling = .3; lightAt = -1e9; wake(); }, motionMedia = matchMedia('(prefers-reduced-motion: reduce)'); motionMedia.addEventListener('change', motion);
  resize(w, h);
  const tasks = [o.me, o.partner].map(async (person, index) => {
    try {
      const actor = await loadActor(person.urls, person.gender, abort.signal);
      if (gone) { actor.destroy(); return; }
      scene.add(actor.holder);
      if (index === 0) { player = actor; actor.holder.position.set(position.x, 0, position.z); }
      else { partner = actor; actor.holder.position.copy(peerPosition); }
      settling = .4; report(); wake();
    } catch { if (!gone && index === 0) fail(); }
  });
  // Residents arrive after the two of you, one at a time; they are decoration, so a failure is silent.
  void Promise.all(tasks).then(async () => {
    for (const [i, source] of (o.residents || []).slice(0, RESIDENT_SPOTS.length).entries()) {
      if (gone) return;
      const spot = RESIDENT_SPOTS[i];
      try {
        const resident = await loadResident(source.url, source.gender, spot.clip, spot.height, abort.signal);
        if (gone) { resident.destroy(); return; }
        resident.holder.position.set(spot.x, 0, spot.z); resident.holder.rotation.y = spot.yaw;
        scene.add(resident.holder); residents.push(resident);
        canvas.dataset.residents = String(residents.length);
        settling = .3; wake();
      } catch { if (gone) return; }
    }
  });
  return {
    input(x, y, fast = false) { movement = { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) }; sprint = fast && Math.hypot(x, y) > .08; if (Math.hypot(x, y) > .08) cancelReaction(); settling = .35; touched(); wake(); },
    run(on) { running = on; touched(); wake(); },
    look(dx, dy) { if (portrait) portraitYaw -= dx * .006; else { cameraYaw -= dx * .006; pitch = Math.max(.08, Math.min(.85, pitch + dy * .004)); } directLook = true; settling = .35; touched(); wake(); },
    find() {
      if (!livePeer || livePeer.mode === 'sit') { travel(PLACES.partner); return; }
      const dx = position.x - livePeer.x, dz = position.z - livePeer.z;
      const distance = Math.hypot(dx, dz);
      if (distance < .95) return;
      const sameRoom = room === areaAt(livePeer.x, livePeer.z);
      travel(sameRoom ? { x: livePeer.x + dx / distance * .8, z: livePeer.z + dz / distance * .8 } : livePeer);
    },
    bench() { travel(PLACES.partner); },
    visit(place) { travel(DESTINATIONS[place]); },
    viewAvatar() { if (!player) return; portrait = !portrait; updatePortraitTarget = portrait; portraitYaw = yaw; path = []; settling = .35; touched(); report(); wake(); },
    react(next) {
      if (!player) return;
      if (together?.name === next && next === 'stargaze') { cancelReaction(); settling = .4; touched(); wake(); return; } // stop looking at the stars
      if (TOGETHER.includes(next) && !(next === 'stargaze' ? togetherNear(4) : togetherNear())) return;
      stand();
      path = []; movement = { x: 0, y: 0 };
      gesture = next;
      if (TOGETHER.includes(next) && livePeer) {
        together = { name: next, role: 'lead', since: performance.now() };
        // face your partner (or, to look at the stars, the lake), then they line up with you
        yaw = next === 'stargaze' ? -Math.PI / 2 : TOGETHER_PLACE[next]?.[1] ? Math.atan2(livePeer.x - position.x, livePeer.z - position.z) : yaw;
        if (next === 'rose') { roseWith = 'me'; roseUntil = 0; }
      }
      // the whole recorded movement, at its own speed; the last moment eases back to standing
      waveUntil = performance.now() + GESTURE_SECONDS[next] * 1000;
      reactionLeft = reducedMotion.matches ? .1 : GESTURE_SECONDS[next] - .35;
      touched();
      wake();
    },
    sit() {
      if (!player) return;
      cancelReaction();
      const bench = sitting ? null : benchNear(position);
      if (sitting) stand();
      else if (bench) { standAt = { ...position }; position = { ...bench.seats[o.slot] }; yaw = bench.yaw; sitting = true; path = []; placementBlend = .35; updatePortraitTarget = true; }
      settling = .5; touched(); report(); wake();
    },
    peer(p) {
      const newGesture = p?.mode === 'wave' && (livePeer?.mode !== 'wave' || p.gesture !== livePeer.gesture || p.session !== livePeer.session);
      if (newGesture) { peerGesture = p.gesture || 'wave'; peerReactionLeft = reducedMotion.matches ? .1 : GESTURE_SECONDS[peerGesture] - .35; }
      // your partner starts something together near you: join in (unless it is your own, coming back)
      if (newGesture && p && player && TOGETHER.includes(peerGesture) && !sitting && Math.hypot(position.x - p.x, position.z - p.z) < 4.5
        && !(together?.role === 'lead' && together.name === peerGesture && performance.now() - together.since < 4000)) {
        path = []; movement = { x: 0, y: 0 };
        join(p, peerGesture);
        together = { name: peerGesture, role: 'follow', since: performance.now() };
        gesture = peerGesture;
        waveUntil = performance.now() + GESTURE_SECONDS[peerGesture] * 1000;
        reactionLeft = reducedMotion.matches ? .1 : GESTURE_SECONDS[peerGesture] - .35;
        if (peerGesture === 'rose') { roseWith = 'them'; roseUntil = 0; }
        touched();
      }
      else if (!p || p.mode === 'walk' || p.mode === 'sit') peerReactionLeft = 0;
      const changed = !!p !== !!livePeer || (p && livePeer && (p.x !== livePeer.x || p.z !== livePeer.z || p.yaw !== livePeer.yaw || p.mode !== livePeer.mode));
      livePeer = p;
      if (changed || newGesture) { settling = .4; wake(); }
    },
    active(on) { active = on; if (!on) stop(); else { settling = .4; touched(); wake(); } },
    resize,
    photos(values) { if (!gone) environment.photos(values, () => { settling = .1; wake(); }); },
    pose() {
      // Presence samples the tap even when the next animation frame is delayed.
      const current = sitting ? 'sit' : performance.now() < waveUntil ? 'wave' : mode === 'wave' ? 'idle' : mode;
      return { ...position, yaw, mode: current, ...(current === 'wave' ? { gesture } : {}), ...(current === 'walk' && pace ? { pace } : {}) };
    },
    destroy() { if (gone) return; gone = true; stop(); clearInterval(clock); abort.abort(); seen.disconnect(); document.removeEventListener('visibilitychange', visibility); motionMedia.removeEventListener('change', motion); canvas.removeEventListener('webglcontextlost', lost); player?.destroy(); partner?.destroy(); residents.forEach(r => r.destroy()); finish.dispose(); rose.dispose(); environment.dispose(); renderer.dispose(); if (!renderer.getContext().isContextLost()) renderer.forceContextLoss(); },
  };
}
