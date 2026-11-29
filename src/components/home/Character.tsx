'use client';
import { useEffect, useRef, useState } from 'react';
import type { AvatarLook, PersonKey } from '@/lib/types';
import type { mountPreview } from '@/lib/characters/preview';

export const CHAR_RATIO = 100 / 120;
export function Character({ look, size, half = false }: {
  look: AvatarLook; size: number; half?: boolean; who?: PersonKey;
}) {
  const canvas = useRef<HTMLCanvasElement>(null), [status, setStatus] = useState('Loading character');
  useEffect(() => {
    const abort = new AbortController();
    let handle: Awaited<ReturnType<typeof mountPreview>> | undefined;
    import('@/lib/characters/preview').then(m => m.mountPreview(canvas.current!, [look.look], abort.signal, half)).then(h => {
      if (abort.signal.aborted) h.destroy(); else { handle = h; setStatus(''); }
    }).catch(() => { if (!abort.signal.aborted) setStatus('Character unavailable'); });
    return () => { abort.abort(); handle?.destroy(); };
  }, [look.look, half]);
  return <span className="meshy-character" style={{ display: 'inline-block', position: 'relative', width: Math.round(size * CHAR_RATIO), height: size }}>
    {/* a fresh canvas per model (a released WebGL context can never draw again) */}
    <canvas key={`${look.look}${half ? '-half' : ''}`} ref={canvas} style={{ width: '100%', height: '100%' }} aria-hidden="true" />
    {status ? <span className="sr" role="status">{status}</span> : null}
  </span>;
}
export function Portrait({ look, size }: { look: AvatarLook; size: number; who?: PersonKey }) {
  const [image, setImage] = useState('');
  useEffect(() => {
    let gone = false;
    setImage('');
    import('@/lib/characters/preview').then(m => m.portraitOf(look.look)).then(src => { if (!gone) setImage(src); }).catch(() => {});
    return () => { gone = true; };
  }, [look.look]);
  return <span className="meshy-portrait" style={{ display: 'inline-block', width: size, height: size }} aria-hidden="true">
    {image ? <img src={image} width={size} height={size} alt="" decoding="async" /> : null}
  </span>;
}
