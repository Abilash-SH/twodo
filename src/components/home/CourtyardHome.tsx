'use client';
import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { avatarOf, outfitOf } from '@/lib/characters';
import { L, partnerKey, person } from '@/lib/store';
import { Sync } from '@/lib/sync';
import { firstWord } from '@/lib/util';
import { daylight } from '@/lib/courtyard/daylight';
import { joinWorld, type Connection } from '@/lib/courtyard/presence';
import type { SceneReport, WorldScene } from '@/lib/courtyard/scene';
import { boardAdd, navState } from '@/ui/nav';
import { alertStore } from '@/ui/alert';
import { gateStore } from '@/ui/gate';
import { focusOpen } from '@/ui/island';
import { photoStore } from '@/ui/photos';
import { sheetStore } from '@/ui/sheet';
import { useStore } from '@/ui/store';
import { applyTheme } from '@/lib/theme';
import { atBackEdge } from '@/hooks/useStackGestures';
import { ChatCtl } from '../chat/chatCtl';
import { openInviteSheet } from '../settings/AccountSheets';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { menuStore, showMenu } from '@/ui/menu';

const INITIAL: SceneReport = { near: null, area: 'garden', portrait: false, ready: false, partnerReady: false };
const WHERE = { plaza: 'The crossing', lake: 'The promenade', street: 'Waterfront Street', railway: 'Railway Street', inlet: 'Beside the inlet', south: 'South Street', east: 'East Street' } as const;

export function CourtyardHome({ leave, v }: { leave(): void; v: number }) {
  void v;
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), stick = useRef<HTMLDivElement>(null), knob = useRef<HTMLSpanElement>(null);
  // until the city reports the sky it drew, the status bar takes this hour's sky
  const earlyTint = useMemo(() => daylight(new Date()).zenith, []);
  const world = useRef<WorldScene | null>(null);
  const liveWorld = useRef<ReturnType<typeof joinWorld> | null>(null);
  const [sceneVersion, setSceneVersion] = useState(0);
  const [report, setReport] = useState(INITIAL), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  const [connection, setConnection] = useState<Connection>('connecting'), [here, setHere] = useState(false);
  const [sounds, setSounds] = useState(false);
  const [running, setRunning] = useState(false), runningNow = useRef(running); runningNow.current = running;
  const entries = useStore(navState).entries, sheets = useStore(sheetStore), adding = useStore(boardAdd);
  const alerts = useStore(alertStore), viewingPhoto = useStore(photoStore), timer = useStore(focusOpen), gate = useStore(gateStore);
  const [visible, setVisible] = useState(true), [inViewport, setInViewport] = useState(true), [keyboard, setKeyboard] = useState(false);
  const menuOpen = useStore(menuStore).open;
  const covered = menuOpen || entries.length > 1 || sheets.length > 0 || adding || alerts.length > 0 || !!viewingPhoto || timer || !!gate;
  const active = !covered && visible && inViewport && !keyboard && !failed;
  const activity = useRef(active); activity.current = active;
  const me = L.me, pk = partnerKey(), paired = L.pair?.status === 'paired', name = firstWord(person(pk).name) || 'Your partner';
  const mine = avatarOf(me), theirs = avatarOf(pk);
  const outfits = [outfitOf(me), outfitOf(pk)] as const, wearing = useRef(outfits); wearing.current = outfits;
  const canvasKey = `${attempt}:${me}:${mine.look}:${theirs.look}`;
  const key = Sync.key, space = Sync.space, uid = L.auth?.uid, peer = L.pair?.uid;
  const tint = report.tint || earlyTint;
  // Request true edge-to-edge via the manifest. On iOS builds that reserve/blur the status bar, paint the actual
  // document edge as well as the theme meta. Do not let a parked city tint chat, sheets or the keyboard.
  useEffect(() => {
    if (covered || keyboard || !inViewport || !/^#[0-9a-f]{6}$/i.test(tint)) return;
    const root = document.documentElement;
    root.style.setProperty('--world-edge-tint', tint);
    root.dataset.exploreEdge = 'true';
    applyTheme();
    return () => {
      root.style.removeProperty('--world-edge-tint');
      delete root.dataset.exploreEdge;
      applyTheme();
    };
  }, [tint, covered, keyboard, inViewport]);

  useEffect(() => {
    const b = box.current, cv = canvas.current; if (!b || !cv) return;
    let gone = false, starting = false, failedToLoad = false, readyReported = false, resizeFrame = 0, width = 0, height = 0;
    setFailed(false); setReport(INITIAL); setSounds(false);
    const fail = () => {
      if (gone || failedToLoad) return;
      failedToLoad = true;
      world.current?.destroy(); world.current = null; setFailed(true); setHere(false);
    };
    const timeout = setTimeout(() => { if (!world.current || cv.dataset.ready !== 'yes') fail(); }, 30000);
    const resized = () => {
      resizeFrame = 0;
      if (gone || failedToLoad || !width || !height) return;
      if (world.current) { world.current.resize(width, height); return; }
      if (starting) return; starting = true;
      import('@/lib/courtyard/scene').then(m => {
        if (gone || failedToLoad) return;
        const handle = m.mountWorld(cv, width, height, {
          slot: me === 'a' ? 0 : 1,
          me: mine.look,
          partner: theirs.look,
          outfits: wearing.current,
          soundFailure() { if (!gone) setSounds(false); },
          report(r) { if (!gone) { cv.dataset.ready = r.ready ? 'yes' : 'no'; setReport(r); if (r.ready) { clearTimeout(timeout); if (!readyReported) { readyReported = true; setSceneVersion(n => n + 1); } } } }, failure: fail,
        });
        world.current = handle; handle.active(activity.current); handle.run(runningNow.current);
      }).catch(fail);
    };
    const ro = new ResizeObserver(es => {
      const r = es[es.length - 1].contentRect; width = r.width; height = r.height;
      // Never resize a canvas inside ResizeObserver delivery: leave the layout cycle first.
      if (!resizeFrame) resizeFrame = requestAnimationFrame(resized);
    }); ro.observe(b);
    return () => { gone = true; clearTimeout(timeout); cancelAnimationFrame(resizeFrame); ro.disconnect(); world.current?.destroy(); world.current = null; delete cv.dataset.ready; };
  }, [canvasKey, mine.look, theirs.look, me]);
  useEffect(() => { world.current?.active(active); }, [active, report.ready, sceneVersion]);
  // an outfit changed (yours, or your partner's from their phone): put it on in place
  useEffect(() => { world.current?.outfits(outfits); }, [outfits[0], outfits[1], report.ready, sceneVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const b = box.current; if (!b) return;
    const io = new IntersectionObserver(es => setInViewport(es[es.length - 1].isIntersecting)); io.observe(b);
    const visibility = () => setVisible(!document.hidden); document.addEventListener('visibilitychange', visibility); visibility();
    const mo = new MutationObserver(() => setKeyboard(document.body.classList.contains('kb'))); mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => { io.disconnect(); mo.disconnect(); document.removeEventListener('visibilitychange', visibility); };
  }, []);
  useEffect(() => {
    const w = world.current;
    if (!active || !report.ready || !w || !paired || !key || !space || !uid || !peer) { setHere(false); return; }
    const session = joinWorld({ space, uid, peer, key, pose: () => w.pose(), partner: p => { w.peer(p); setHere(!!p); }, status: setConnection });
    liveWorld.current = session;
    return () => { liveWorld.current = null; session.close(); };
  }, [active, report.ready, sceneVersion, paired, key, space, uid, peer]);

  useEffect(() => {
    const b = box.current, s = stick.current, k = knob.current; if (!b || !s || !k) return;
    let lookId: number | null = null, moveId: number | null = null, lastX = 0, lastY = 0, centreX = 0, centreY = 0, mouseLook = false, mouseMove = false, touchAt = -1e9;
    const keys = new Set<string>();
    let shift = false;
    const centre = (x: number, y: number) => { const r = b.getBoundingClientRect(); centreX = x; centreY = y;
      s.style.transform = `translate3d(${x - r.left}px,${y - r.top}px,0)`; s.dataset.active = 'yes'; };
    const movementZone = (x: number, y: number) => { const r = b.getBoundingClientRect(); return x > r.left + 32 && x < r.left + r.width * .44 && y > r.top + r.height * .34; };
    // pushing past the stick's edge runs, for as long as the finger stays out there
    const move = (x: number, y: number) => { const dx = x - centreX, dy = y - centreY, distance = Math.hypot(dx, dy), limit = 35, f = Math.min(1, limit / Math.max(1, distance)), sprint = distance > limit * 1.3; k.style.transform = `translate3d(${dx * f}px,${dy * f}px,0)`; s.dataset.sprint = sprint ? 'yes' : ''; world.current?.input(dx * f / limit, dy * f / limit, sprint); };
    const releaseMove = () => { moveId = null; mouseMove = false; k.style.transform = ''; delete s.dataset.active; s.dataset.sprint = ''; world.current?.input(0, 0); };
    const reset = () => { releaseMove(); lookId = null; mouseLook = false; keys.clear(); shift = false; };
    const start = (e: TouchEvent) => {
      touchAt = e.timeStamp; if (!activity.current) return;
      for (const touch of Array.from(e.changedTouches)) {
        if (!(e.target as Element).closest('button,select') && movementZone(touch.clientX, touch.clientY) && !atBackEdge(touch.clientX)) { if (moveId !== null) continue; centre(touch.clientX, touch.clientY); moveId = touch.identifier; move(touch.clientX, touch.clientY); if (e.cancelable) e.preventDefault(); }
        else if (!(e.target as Element).closest('button,select') && lookId === null && touch.clientX > 32 && !atBackEdge(touch.clientX)) { lookId = touch.identifier; lastX = touch.clientX; lastY = touch.clientY; }
      }
    };
    const follow = (e: TouchEvent) => { if (!activity.current) { reset(); return; }
      for (const touch of Array.from(e.changedTouches)) {
        if (touch.identifier === moveId) { move(touch.clientX, touch.clientY); if (e.cancelable) e.preventDefault(); }
        if (touch.identifier === lookId) { world.current?.look(touch.clientX - lastX, touch.clientY - lastY); lastX = touch.clientX; lastY = touch.clientY; if (e.cancelable) e.preventDefault(); }
      }
    };
    const end = (e: TouchEvent) => { touchAt = e.timeStamp; for (const touch of Array.from(e.changedTouches)) { if (touch.identifier === moveId) releaseMove(); if (touch.identifier === lookId) lookId = null; } };
    const mm = (e: MouseEvent) => { if (!activity.current) return; if (mouseMove) move(e.clientX, e.clientY); if (mouseLook) { world.current?.look(e.clientX - lastX, e.clientY - lastY); lastX = e.clientX; lastY = e.clientY; } };
    const md = (e: MouseEvent) => { if (!activity.current || e.button !== 0 || e.timeStamp - touchAt < 900) return;
      if (!(e.target as Element).closest('button,select') && movementZone(e.clientX, e.clientY) && !atBackEdge(e.clientX)) { centre(e.clientX, e.clientY); mouseMove = true; move(e.clientX, e.clientY); }
      else if (!(e.target as Element).closest('button,select') && !atBackEdge(e.clientX)) { mouseLook = true; lastX = e.clientX; lastY = e.clientY; }
      if (mouseMove || mouseLook) e.preventDefault();
    };
    const map: Record<string, string> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' };
    const keyInput = () => world.current?.input(Number(keys.has('right')) - Number(keys.has('left')), Number(keys.has('down')) - Number(keys.has('up')), shift);
    const kd = (e: KeyboardEvent) => {
      if (!activity.current || (e.target as Element).matches('input,textarea,select,[contenteditable]') || !(e.target as Element).closest('.world-home')) return;
      if (e.key === 'Shift') { shift = true; if (keys.size) keyInput(); return; } // hold Shift to run
      if (!map[e.key]) return;
      e.preventDefault(); e.stopPropagation(); keys.add(map[e.key]); keyInput();
    };
    const ku = (e: KeyboardEvent) => { if (e.key === 'Shift') { shift = false; if (keys.size) keyInput(); } else if (map[e.key]) { keys.delete(map[e.key]); keyInput(); } };
    const visibility = () => { if (document.hidden) reset(); };
    const focusOut = (e: FocusEvent) => { if (!b.contains(e.relatedTarget as Node | null)) { keys.clear(); if (moveId === null && !mouseMove) world.current?.input(0, 0); } };
    b.addEventListener('touchstart', start, { passive: false }); b.addEventListener('touchmove', follow, { passive: false }); b.addEventListener('touchend', end); b.addEventListener('touchcancel', reset); b.addEventListener('mousedown', md);
    addEventListener('mousemove', mm); addEventListener('mouseup', reset); addEventListener('touchend', end); addEventListener('touchcancel', reset); addEventListener('blur', reset); b.addEventListener('keydown', kd); addEventListener('keyup', ku); b.addEventListener('focusout', focusOut); document.addEventListener('visibilitychange', visibility);
    return () => { reset(); b.removeEventListener('touchstart', start); b.removeEventListener('touchmove', follow); b.removeEventListener('touchend', end); b.removeEventListener('touchcancel', reset); b.removeEventListener('mousedown', md); removeEventListener('mousemove', mm); removeEventListener('mouseup', reset); removeEventListener('touchend', end); removeEventListener('touchcancel', reset); removeEventListener('blur', reset); b.removeEventListener('keydown', kd); removeEventListener('keyup', ku); b.removeEventListener('focusout', focusOut); document.removeEventListener('visibilitychange', visibility); };
  }, [report.ready, failed, active]);

  const toChat = () => paired ? ChatCtl.open() : openInviteSheet();
  const controls = (event: ReactMouseEvent<HTMLElement>) => showMenu({ rect: event.currentTarget.getBoundingClientRect(), align: 'right', fromTap: true,
    content: <>{[['plaza', 'Plaza'], ['lake', 'Waterfront'], ['run', running ? 'Walk' : 'Run'], ['avatar', report.portrait ? 'Back to street' : 'View avatar'], ['sounds', sounds ? 'Sounds off' : 'Sounds on']].map(([id, label]) =>
      <button className="mi" type="button" key={id} data-m={id} aria-pressed={id === 'sounds' ? sounds : undefined}>{label}</button>)}</>,
    onPick(id) {
      if (id === 'plaza' || id === 'lake') world.current?.visit(id === 'plaza' ? 'garden' : 'lake');
      else if (id === 'run') { setRunning(on => !on); world.current?.run(!running); }
      else if (id === 'sounds') setSounds(world.current?.sounds(!sounds) || false);
      else if (id === 'avatar') world.current?.viewAvatar();
    },
  });
  const status = !paired ? 'Invite your partner' : !active ? 'Paused' : connection === 'unavailable' ? 'Live movement unavailable' : connection === 'offline' ? 'Offline · resting together' : connection === 'connecting' ? 'Connecting…' : here ? `${name} is here` : `${name} is resting`;
  return (
    <main className="world-home" aria-label="Our city, 3D Explore preview" style={{ ['--world-tint' as string]: tint }}>
      <header className="explore-chrome">
        <button type="button" className="explore-round" onClick={leave} aria-label="Leave Explore"><Icon name="chevL" /></button>
        {paired ? <button type="button" className="explore-partner" disabled={!report.ready || failed} onClick={() => world.current?.find()} aria-label={`Find ${name}`} aria-describedby="explore-presence">
          <Avatar k={pk} eager /><span>{name}</span><i data-presence={here && active ? 'live' : 'resting'} aria-hidden="true" /><span className="sr" id="explore-presence" role="status">{status}</span></button> : <span className="explore-title">Explore</span>}
        <button type="button" className="explore-round" disabled={!report.ready || failed} onClick={controls} aria-label="Explore options"><Icon name="more" /></button>
      </header>
      <div className="world-stage no-pan" ref={box} tabIndex={0} aria-label="Explore controls. Drag the lower left to move, the right to look. Arrow keys or W A S D move; Shift runs.">
        <canvas key={canvasKey} ref={canvas} className="world-canvas" aria-hidden="true" />
        {!report.ready || failed ? <div className="world-fallback" role="status"><b>{failed ? 'Our place couldn’t load' : 'Preparing our place…'}</b><span>{failed ? 'Go back to use the rest of Twodo.' : 'Getting the street ready.'}</span>{failed ? <button type="button" onClick={() => setAttempt(n => n + 1)}>Try 3D again</button> : null}</div> : null}
        {report.ready && !failed ? <>
          <p className="sr" role="status">{WHERE[report.where || 'plaza']}. Crossing: {report.crossing === 'walk' ? 'walk' : 'wait'}.</p>
          <div className="explore-thumb" ref={stick} aria-hidden="true"><span className="explore-thumb-knob" ref={knob} /></div>
          {report.near === 'partner' && paired ? <button className="explore-chat" type="button" onClick={toChat} aria-label={`Chat with ${name}`}><Icon name="chat" /></button> : null}
        </> : null}
      </div>
    </main>
  );
}
