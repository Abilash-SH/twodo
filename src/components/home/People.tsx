'use client';
import { useEffect, useRef, useState } from 'react';
import { avatarOf, outfitOf } from '@/lib/characters';
import type { OutfitId } from '@/lib/characters/outfits';
import { L, partnerKey, person } from '@/lib/store';
import type { AvatarLook, PersonKey } from '@/lib/types';
import type { CharacterModel } from '@/lib/characters/model';
import type { mountPreview } from '@/lib/characters/preview';
import { firstWord } from '@/lib/util';
import { navState } from '@/ui/nav';
import { sheetStore } from '@/ui/sheet';
import { useStore } from '@/ui/store';

function Preview({ models, outfits, names, home, size, active = true }: { models: CharacterModel[]; outfits: OutfitId[]; names: string; home?: boolean; size?: number; active?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null);
  const handle = useRef<Awaited<ReturnType<typeof mountPreview>> | null>(null);
  const [status, setStatus] = useState('Loading characters');
  const modelKey = models.join('|'), outfitKey = outfits.join('|');
  const wearing = useRef(outfits); wearing.current = outfits;
  const activity = useRef(active); activity.current = active;
  useEffect(() => {
    const abort = new AbortController();
    import('@/lib/characters/preview').then(m => m.mountPreview(canvas.current!, modelKey.split('|') as CharacterModel[], abort.signal, false, wearing.current)).then(h => {
      if (abort.signal.aborted) h.destroy(); else { handle.current = h; h.active(activity.current); setStatus(''); h.outfits(wearing.current); }
    }).catch(() => { if (!abort.signal.aborted) setStatus('Characters unavailable'); });
    return () => { abort.abort(); handle.current?.destroy(); handle.current = null; };
  }, [modelKey]);
  // a new outfit is put on in place (yours, or your partner's arriving from their phone)
  useEffect(() => { handle.current?.outfits(outfitKey.split('|') as OutfitId[]); }, [outfitKey]);
  useEffect(() => { handle.current?.active(active); }, [active, status]);
  useEffect(() => {
    const el = box.current!;
    let finger: number | null = null, lastX = 0, startX = 0, startY = 0, index = 0, claimed = false;
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) { finger = null; return; }
      const t = e.touches[0], rect = el.getBoundingClientRect();
      finger = t.identifier; startX = lastX = t.clientX; startY = t.clientY; claimed = false;
      index = models.length === 2 && t.clientX > rect.left + rect.width / 2 ? 1 : 0;
    };
    const move = (e: TouchEvent) => {
      const t = Array.from(e.touches).find(t => t.identifier === finger); if (!t) return;
      if (!claimed) {
        if (Math.hypot(t.clientX - startX, t.clientY - startY) < 6) return;
        if (Math.abs(t.clientY - startY) > Math.abs(t.clientX - startX)) { finger = null; return; }
        claimed = true;
      }
      handle.current?.turn(index, (t.clientX - lastX) * .018); lastX = t.clientX;
      if (e.cancelable) e.preventDefault();
    };
    const end = () => { finger = null; };
    el.addEventListener('touchstart', start, { passive: true }); el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
    return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end); };
  }, [models.length]);
  return <div ref={box} className={home ? 'home-people no-pan ready' : 'person-preview no-pan ready'}
    style={size ? { width: size * .65, height: size } : undefined} aria-label={names}>
    {/* a fresh canvas for each pair of models: the old one's context is released when it goes, and a released
        context can never draw again */}
    <canvas key={modelKey} ref={canvas} className="hp-c" aria-hidden="true" />
    {status ? <span role="status">{status}</span> : null}
  </div>;
}
export function HomePeople({ vibe: _vibe }: { vibe: { free: boolean; unread: boolean; ptDone: boolean } }) {
  const entries = useStore(navState).entries, sheets = useStore(sheetStore);
  return <Preview home active={entries.filter(e => e.phase !== 'out').length === 1 && !sheets.length}
    models={[avatarOf(L.me).look, avatarOf(partnerKey()).look]} outfits={[outfitOf(L.me), outfitOf(partnerKey())]}
    names={`${firstWord(person(L.me).name)} and ${firstWord(person(partnerKey()).name)}`} />;
}
export function PersonPreview({ look, name, size, who, outfit }: { look: AvatarLook; name: string; who?: PersonKey; size?: number; outfit?: OutfitId }) {
  return <Preview models={[look.look]} outfits={[outfit || (who ? outfitOf(who) : 'original')]} names={name} size={size} />;
}
