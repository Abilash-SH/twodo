/* Conversation role copy is computed from local non-secret app data.
   Appearance records from older clients select the male or female supplied model. */
import { D, L, commit, partnerKey, person } from './store';
import { isOutfit, type OutfitId } from './characters/outfits';
import type { AvatarLook, Look, PersonKey, RoleKind } from './types';
import { firstWord } from './util';

export const LOOKS: [Look, string][] = [['female', 'Female'], ['male', 'Male']];
export const DEFAULT_AVATAR: Record<Look, AvatarLook> = {
  female: { look: 'female', skin: 'honey', hair: 'espresso' },
  male: { look: 'male', skin: 'caramel', hair: 'black' },
};
export const ROLES: [RoleKind, string, string][] = [
  ['cheer', 'Cheerleader', 'Upbeat, always on your side'],
  ['calm', 'Calm friend', 'Gentle, no pressure'],
  ['cheeky', 'Cheeky', 'Teases you a little'],
  ['poet', 'Poet', 'Says it beautifully'],
];
export const isRole = (v: unknown): v is RoleKind => typeof v === 'string' && ROLES.some(r => r[0] === v);
/** Existing profile selection, defaulting to male for person a and female for person b. */
export const avatarOf = (k: PersonKey): AvatarLook => person(k).avatar || (k === 'a' ? DEFAULT_AVATAR.male : DEFAULT_AVATAR.female);
export const roleOf = (k: PersonKey): RoleKind => { const r = person(k).role; return isRole(r) ? r : 'cheer'; };
/** the outfit each of you wears (synced, encrypted, on your profile like your name); the supplied clothes if none */
export const outfitOf = (k: PersonKey): OutfitId => { const o = person(k).outfit; return isOutfit(o) ? o : 'original'; };
/** put on an outfit: it syncs to your partner's phone with your profile */
export function wearOutfit(id: OutfitId): void {
  if (!isOutfit(id) || !D.people) return;
  D.people[L.me] = { ...person(L.me), outfit: id }; commit(D.people);
}
export const lookName = (l: Look): string => (LOOKS.find(x => x[0] === l) || LOOKS[0])[1];
export const roleName = (r: RoleKind): string => (ROLES.find(x => x[0] === r) || ROLES[0])[1];

/* ---------- what the character says ---------- */
export interface Facts {
  hour: number; me: string; pt: string; paired: boolean;
  unread: number; today: number; next: { title: string; time: string } | null; overdue: number;
  pinned: { title: string; when: string } | null; doneByPt: string | null; together: number; ptPosted: boolean;
}
const cut = (s: string, n = 40) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

function greeting(r: RoleKind, h: number, me: string): string {
  const part = h >= 5 && h < 12 ? 0 : h < 17 && h >= 12 ? 1 : h >= 17 && h < 22 ? 2 : 3;
  return ({
    cheer: [`Morning, ${me}!`, `Afternoon, ${me}!`, `Evening, ${me}!`, `Still up, ${me}?`],
    calm: ['Good morning.', 'Good afternoon.', 'Good evening.', 'It’s late.'],
    cheeky: ['Up already?', 'Oh, hi.', `Evening, ${me}.`, 'Can’t sleep?'],
    poet: ['The morning opens.', 'The afternoon hums along.', 'Evening settles in.', 'The night is quiet.'],
  } as Record<RoleKind, string[]>)[r][part];
}
function plan(r: RoleKind, f: Facts): string {
  const n = f.today, t = f.next && cut(f.next.title, 32);
  if (!n && f.overdue) return ({
    cheer: `Nothing new today, and ${f.overdue} left from before. You can do it!`, calm: `Nothing new today. ${f.overdue} left from before, no rush.`,
    cheeky: `Nothing new today. Just ${f.overdue} you’ve been avoiding.`, poet: `A quiet day, with ${f.overdue} from other days still waiting.`,
  })[r];
  if (!n) return ({ cheer: 'Nothing planned today. Enjoy it!', calm: 'Nothing planned today. Rest counts too.', cheeky: 'Nothing planned today. Suspicious.', poet: 'Today is an empty page.' })[r];
  if (t) return ({
    cheer: `${plural(n, 'thing')} today. ${t} at ${f.next!.time} is the big one, you’ve got this!`,
    calm: `A gentle day: ${plural(n, 'small thing')}, and ${t} at ${f.next!.time}.`,
    cheeky: `${plural(n, 'thing')} today. Don’t forget ${t} at ${f.next!.time}… again.`,
    poet: `${plural(n, 'small task')} today, and ${t} at ${f.next!.time}, like a lantern.`,
  })[r];
  return ({
    cheer: `${plural(n, 'thing')} today. Let’s go!`,
    calm: `${plural(n, 'small thing')} today. One at a time.`,
    cheeky: `${plural(n, 'thing')} today. They won’t do themselves.`,
    poet: `${plural(n, 'small task')} wait like stones on a path.`,
  })[r];
}
/** What today holds, in the role's voice, without the greeting (Home says hello itself) */
export const dayLine = (f: Facts, r: RoleKind): string => plan(r, f);
/** The first line is the greeting and the day; tapping the character goes through the rest */
export function lines(f: Facts, r: RoleKind): string[] {
  const out = [`${greeting(r, f.hour, f.me)} ${plan(r, f)}`];
  if (f.unread) out.push(({
    cheer: `${f.pt} sent you ${plural(f.unread, 'message')}!`, calm: `${f.pt} sent you ${plural(f.unread, 'message')}, whenever you’re ready.`,
    cheeky: `${f.pt} sent you ${plural(f.unread, 'message')}. Don’t leave them waiting.`, poet: `${plural(f.unread, 'message')} from ${f.pt}, like letters on the mat.`,
  })[r]);
  if (f.overdue && f.today) out.push(({
    cheer: `${f.overdue} left from before. You can still do it!`, calm: `${f.overdue} left from before. No rush, just a look.`,
    cheeky: `${f.overdue} left from before. I’m not judging. Much.`, poet: `${f.overdue} from other days still linger.`,
  })[r]);
  if (f.pinned) out.push(({
    cheer: `Pinned: ${cut(f.pinned.title)}${f.pinned.when ? `, ${f.pinned.when}` : ''}. Big one!`, calm: `Pinned, for when you have a moment: ${cut(f.pinned.title)}${f.pinned.when ? `, ${f.pinned.when}` : ''}.`,
    cheeky: `You pinned ${cut(f.pinned.title)}${f.pinned.when ? ` for ${f.pinned.when}` : ''}. Just saying.`, poet: `Pinned close to the heart: ${cut(f.pinned.title)}.`,
  })[r]);
  if (f.doneByPt) out.push(({
    cheer: `${f.pt} ticked off ${cut(f.doneByPt)}. Teamwork!`, calm: `${f.pt} ticked off ${cut(f.doneByPt)}.`,
    cheeky: `${f.pt} ticked off ${cut(f.doneByPt)}. Your move.`, poet: `${f.pt} quietly ticked off ${cut(f.doneByPt)}.`,
  })[r]);
  if (f.ptPosted) out.push(({
    cheer: `${f.pt} wrote today’s page in the journal!`, calm: `${f.pt} wrote today’s page in the journal.`,
    cheeky: `${f.pt} wrote in the journal. Aren’t you curious?`, poet: `${f.pt} left words in the journal today.`,
  })[r]);
  if (f.together) out.push(({
    cheer: `${plural(f.together, 'thing')} to do together. Fun!`, calm: `${plural(f.together, 'thing')} for the two of you, when it suits.`,
    cheeky: `${plural(f.together, 'thing')} to do together. Who goes first?`, poet: `${plural(f.together, 'thing')} that need you both.`,
  })[r]);
  if (!f.paired) out.push(({
    cheer: 'Add your partner and I’ll keep you both posted!', calm: 'When you’re ready, add your partner in Settings.',
    cheeky: 'Still on your own? Add your partner.', poet: 'Every story needs two. Add your partner.',
  })[r]);
  return out;
}
export const partnerFirst = (): string => firstWord(person(partnerKey()).name);
