'use client';
import { useEffect, useRef, useState } from 'react';
import type { AvatarLook, PersonKey } from '@/lib/types';
import type { mountPreview } from '@/lib/characters/preview';
import { outfitOf } from '@/lib/characters';

export const CHAR_RATIO = 100 / 120;
export function Character({ look, size, half = false, who }: {
  look: AvatarLook; size: number; half?: boolean; who?: PersonKey;
}) {
  const canvas = useRef<HTMLCanvasElement>(null), [status, setStatus] = useState('Loading character');
  const handle = useRef<Awaited<ReturnType<typeof mountPreview>> | null>(null);
  const outfit = who ? outfitOf(who) : 'original', wearing = useRef(outfit); wearing.current = outfit;
  useEffect(() => {
    const abort = new AbortController();
    import('@/lib/characters/preview').then(m => m.mountPreview(canvas.current!, [look.look], abort.signal, half, [wearing.current])).then(h => {
      if (abort.signal.aborted) h.destroy(); else { handle.current = h; setStatus(''); h.outfits([wearing.current]); }
    }).catch(() => { if (!abort.signal.aborted) setStatus('Character unavailable'); });
    return () => { abort.abort(); handle.current?.destroy(); handle.current = null; };
  }, [look.look, half]);
  // a new outfit is put on in place; the model isn't loaded again
  useEffect(() => { handle.current?.outfits([outfit]); }, [outfit]);
  return <span className="meshy-character" style={{ display: 'inline-block', position: 'relative', width: Math.round(size * CHAR_RATIO), height: size }}>
    {/* a fresh canvas per model (a released WebGL context can never draw again) */}
    <canvas key={`${look.look}${half ? '-half' : ''}`} ref={canvas} style={{ width: '100%', height: '100%' }} aria-hidden="true" />
    {status ? <span className="sr" role="status">{status}</span> : null}
  </span>;
}
export function Portrait({ look, size, who }: { look: AvatarLook; size: number; who?: PersonKey }) {
  const [image, setImage] = useState('');
  const outfit = who ? outfitOf(who) : 'original';
  useEffect(() => {
    let gone = false;
    import('@/lib/characters/preview').then(m => m.portraitOf(look.look, outfit)).then(src => { if (!gone) setImage(src); }).catch(() => {});
    return () => { gone = true; };
  }, [look.look, outfit]);
  return <span className="meshy-portrait" style={{ display: 'inline-block', width: size, height: size }} aria-hidden="true">
    {image ? <img src={image} width={size} height={size} alt="" decoding="async" /> : null}
  </span>;
}
