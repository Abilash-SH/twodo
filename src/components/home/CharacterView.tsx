'use client';
import { avatarOf, lines, roleOf } from '@/lib/characters';
import { L, person } from '@/lib/store';
import { firstWord } from '@/lib/util';
import { PersonPreview } from './People';
import { boardData } from './BoardView';

export function CharacterView() {
  const name = firstWord(person(L.me).name) || 'You';
  return <div className="chv">
    <h1 className="large-title">Your character</h1>
    <div className="chv-preview">
      <PersonPreview look={avatarOf(L.me)} name={name} />
      <p className="say">{lines(boardData().facts, roleOf(L.me))[0]}</p>
    </div>
    <p>The supplied character uses Walking and Running. While stationary, it holds its original pose. Sitting is unavailable.</p>
  </div>;
}
