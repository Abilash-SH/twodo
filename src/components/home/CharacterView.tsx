'use client';
import { avatarOf, lines, outfitOf, roleOf, wearOutfit } from '@/lib/characters';
import { OUTFIT_BASES } from '@/lib/characters/outfit-bases';
import { OUTFITS } from '@/lib/characters/outfits';
import { haptic } from '@/lib/feedback';
import { L, person } from '@/lib/store';
import { firstWord } from '@/lib/util';
import { colorVar } from '@/components/ui/Avatar';
import { PersonPreview } from './People';
import { boardData } from './BoardView';

const hex = (rgb: readonly number[]) => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');

export function CharacterView() {
  const name = firstWord(person(L.me).name) || 'You', look = avatarOf(L.me), wearing = outfitOf(L.me);
  const own = OUTFIT_BASES[look.look];
  return <div className="chv">
    <h1 className="large-title">Your character</h1>
    <div className="chv-preview">
      <PersonPreview look={look} name={name} who={L.me} />
      <p className="say">{lines(boardData().facts, roleOf(L.me))[0]}</p>
    </div>
    <h2 className="chv-h" id="chv-outfit-h">Outfit</h2>
    <p className="chv-note">The same clothes in other colours. Your partner sees what you wear.</p>
    <div className="chv-outfits" role="group" aria-labelledby="chv-outfit-h" style={colorVar(person(L.me).color)}>
      {OUTFITS.map(o => {
        const colours = 'top' in o ? [o.top, o.bottom, o.shoes] : [hex(own.top), hex(own.bottom), hex(own.shoes)];
        return <button key={o.id} type="button" className="chv-outfit" data-outfit={o.id} aria-pressed={o.id === wearing}
          onClick={() => { if (o.id !== wearing) { wearOutfit(o.id); haptic('light'); } }}>
          <span className="chv-swatch" aria-hidden="true">{colours.map((c, i) => <i key={i} style={{ background: c }} />)}</span>
          <span className="chv-outfit-name">{o.name}</span>
        </button>;
      })}
    </div>
    <p className="chv-note">Standing, walking and running come with the character. Sitting isn’t available yet.</p>
  </div>;
}
