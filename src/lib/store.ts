/* Twodo · state, persistence and data helpers.
   D = synced data (tasks, lists, the two of you), L = this device only (settings, account, view prefs). */
import { scheduleRender } from './render';
import { cleanEnvelope, cleanPose } from './courtyard/state';
import { isOutfit } from './characters/outfits';
import type { AvatarLook, Data, Goal, JournalEntry, List, Local, Moment, Mood, PeopleRec, Person, PersonKey, Punch, Rec, Routine, Task } from './types';
import { addDays, dayDiff, firstWord, fromYmd, PALETTE, REPEATS, todayStr, uid, ymd, type Color, type Repeat } from './util';

const KD = 'twodo:data', KL = 'twodo:local';

export const defaultLocal = (): Local => ({
  me: 'a', onboarded: false,
  settings: {
    theme: 'auto', accent: 'me', haptics: true, sounds: true, confetti: true, notify: false,
    dmy: typeof navigator === 'undefined' ? true : !/^en-(US|PH|CA)/i.test(navigator.language || ''),
  },
  sync: { url: '', code: '' },
  view: {}, notified: {}, focus: null, tips: {},
});

export let D: Data = { tasks: {}, lists: {}, people: null, goals: {}, journal: {}, routines: {}, punches: {} };
export let L: Local = defaultLocal();
/** Replace all synced data (used when a different account signs in on this phone) */
export function resetData(): void { D = { tasks: {}, lists: {}, people: null, goals: {}, journal: {}, routines: {}, punches: {} }; }

/* ---------- Never trust stored or synced records: anything shown on screen is checked here first ----------
   Colours must come from the palette, numbers must be numbers, photos must be small inline images. */
export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^\d{2}:\d{2}$/;
export const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
export const cStr = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
export const cColor = (c: unknown, d: Color): Color => ((PALETTE as readonly unknown[]).includes(c) ? (c as Color) : d);
export const cNum = <T extends number | null = number>(v: unknown, d: T = 0 as T): number | T => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const cEmoji = (v: unknown): string => { // one emoji (a single character as the user sees it)
  const t = cStr(v, 32).trim(); if (!t) return '';
  try { return new Intl.Segmenter().segment(t)[Symbol.iterator]().next().value?.segment ?? ''; } catch { return [...t].slice(0, 2).join(''); }
};
type Loose = Record<string, unknown>;
const CHAR_KINDS = ['bun', 'sprout', 'pebble', 'puff', 'bolt', 'drop'], ROLE_KINDS = ['cheer', 'calm', 'cheeky', 'poet'];
const LOOKS = ['female', 'male'], SKINS = ['porcelain', 'peach', 'honey', 'caramel', 'cocoa', 'ebony'], HAIRS = ['black', 'espresso', 'chestnut', 'auburn', 'golden'];
/** A character's look: kept only when every part is one of ours, and only those three parts */
export function cleanAvatar(v: unknown): AvatarLook | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const q = v as Loose;
  return LOOKS.includes(q.look as string) && SKINS.includes(q.skin as string) && HAIRS.includes(q.hair as string)
    ? { look: q.look, skin: q.skin, hair: q.hair } as AvatarLook : undefined;
}
export function cleanPerson(p: unknown, d: Person): Person {
  if (!p || typeof p !== 'object') return { ...d };
  const q = p as Loose;
  const o: Person & Loose = { ...q, name: cStr(q.name, 40).trim() || d.name, color: cColor(q.color, d.color) };
  if (!(typeof q.photo === 'string' && q.photo.length < 150000 && PHOTO_RE.test(q.photo))) delete o.photo;
  if (o.uid !== undefined && o.uid !== null && typeof o.uid !== 'string') delete o.uid;
  if (o.username !== undefined && typeof o.username !== 'string') delete o.username;
  if (o.avatar !== undefined) { const a = cleanAvatar(o.avatar); if (a) o.avatar = a; else delete o.avatar; } // the character (docs/characters.md)
  if (o.char !== undefined && !CHAR_KINDS.includes(o.char as string)) delete o.char;  // the earlier characters, still read
  if (o.role !== undefined && !ROLE_KINDS.includes(o.role as string)) delete o.role;
  if (o.outfit !== undefined && !isOutfit(o.outfit)) delete o.outfit; // one of the known outfits, or none
  if (o.model !== undefined) { const m = o.model as Loose | null; if (m && typeof m === 'object' && typeof m.h === 'string' && /^[0-9a-f]{64}$/.test(m.h) && Number.isInteger(m.n) && (m.n as number) >= 1 && (m.n as number) <= 48) o.model = { h: m.h, n: m.n as number }; else delete o.model; } // your own avatar (docs/own-avatar.md)
  return o;
}
export function cleanRecord(r: unknown, scope: 'courtyard'): import('./courtyard/state').WorldPose | null;
export function cleanRecord(r: unknown, scope: 'courtyard-envelope'): import('./courtyard/state').WorldEnvelope | null;
export function cleanRecord(r: unknown): Rec | null;
export function cleanRecord(r: unknown, scope?: 'courtyard' | 'courtyard-envelope'): Rec | import('./courtyard/state').WorldPose | import('./courtyard/state').WorldEnvelope | null {
  if (scope === 'courtyard') return cleanPose(r);
  if (scope === 'courtyard-envelope') return cleanEnvelope(r);
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const q = r as Loose;
  if (q.kind === 'people' || q.id === 'people') {
    return { ...q, kind: 'people', id: 'people', a: cleanPerson(q.a, { name: 'Me', color: 'blue' }), b: cleanPerson(q.b, { name: 'Partner', color: 'pink' }), updatedAt: cNum(q.updatedAt) } as PeopleRec;
  }
  if (q.kind === 'list') {
    return { ...q, kind: 'list', id: cStr(q.id, 80), name: cStr(q.name, 60), emoji: cEmoji(q.emoji) || '📝', color: cColor(q.color, 'blue'),
      private: !!q.private, deleted: !!q.deleted, order: cNum(q.order), createdAt: cNum(q.createdAt), updatedAt: cNum(q.updatedAt) } as List;
  }
  if (q.kind === 'task') {
    const o = { ...q, kind: 'task', id: cStr(q.id, 80), listId: cStr(q.listId, 80) || 'inbox', notes: cStr(q.notes, 20000),
      priority: [1, 2, 3].includes(q.priority as number) ? q.priority : 0, pomos: Math.max(0, Math.min(9999, Math.floor(cNum(q.pomos)))),
      due: typeof q.due === 'string' && DAY_RE.test(q.due) ? q.due : null, time: typeof q.time === 'string' && TIME_RE.test(q.time) ? q.time : null,
      repeat: typeof q.repeat === 'string' && Object.prototype.hasOwnProperty.call(REPEATS, q.repeat) ? q.repeat as Repeat : null,
      assignee: ['a', 'b', 'both'].includes(q.assignee as string) ? q.assignee : null,
      createdBy: ['a', 'b'].includes(q.createdBy as string) ? q.createdBy : undefined, doneBy: ['a', 'b'].includes(q.doneBy as string) ? q.doneBy : undefined,
      tags: Array.isArray(q.tags) ? q.tags.filter((x): x is string => typeof x === 'string').map(x => x.slice(0, 40)).slice(0, 30) : [],
      subtasks: Array.isArray(q.subtasks) ? q.subtasks.filter((x): x is Loose => !!x && typeof x === 'object').slice(0, 200).map(x => ({ id: cStr(x.id, 80), title: cStr(x.title, 1000), done: !!x.done })) : [],
      done: !!q.done, pinned: !!q.pinned, deleted: !!q.deleted, doneAt: cNum(q.doneAt, null), createdAt: cNum(q.createdAt), updatedAt: cNum(q.updatedAt) } as Task & Loose;
    if (q.title !== undefined) o.title = cStr(q.title, 2000); else delete (o as Loose).title;
    return o as Task;
  }
  if (q.kind === 'goal') { // the planner's goals for a week (docs/journal-and-planner.md)
    const week = typeof q.week === 'string' && DAY_RE.test(q.week) ? q.week : null;
    if (!week) return null;
    return { ...q, kind: 'goal', id: cStr(q.id, 80), week, text: cStr(q.text, 200), done: !!q.done, order: cNum(q.order),
      createdAt: cNum(q.createdAt), updatedAt: cNum(q.updatedAt), deleted: !!q.deleted } as Goal;
  }
  if (q.kind === 'journal') { // a post in the shared thread, or an older day page (docs/journal-and-planner.md)
    const date = typeof q.date === 'string' && DAY_RE.test(q.date) ? q.date : null, who = q.who === 'a' || q.who === 'b' ? q.who : null;
    if (!date || !who) return null;
    const priv = q.private === true, sid = typeof q.id === 'string' ? q.id : '';
    const heart = !priv ? HEART_RE.exec(sid) : null;
    if (heart && heart[2] !== who) return null; // a heart is always from the person who gave it
    const post = !priv && (POST_RE.test(sid) || !!heart);
    const id = post ? sid : journalId(priv, date, who);
    if (q.id !== id) return null; // a page can't pretend to be another day, person or journal; a post or a heart is never private
    const mood = Math.floor(cNum(q.mood));
    return { ...q, kind: 'journal', id, date, who, private: priv, text: heart ? '' : cStr(q.text, 20000), prompt: heart ? '' : cStr(q.prompt, 200),
      mood: (mood >= 0 && mood <= 5 ? mood : 0) as Mood, createdAt: cNum(q.createdAt), updatedAt: cNum(q.updatedAt), deleted: !!q.deleted } as JournalEntry;
  }
  if (q.kind === 'moment') { // a photo shared from Home: one per person, the newest replaces the last (docs/moments.md)
    const who = q.who === 'a' || q.who === 'b' ? q.who : null;
    if (!who || q.id !== who) return null; // a moment can't pretend to be the other person's
    const deleted = !!q.deleted, img = typeof q.img === 'string' && q.img.length <= MOMENT_MAX && MOMENT_RE.test(q.img) ? q.img : '';
    if (!deleted && !img) return null;
    return { kind: 'moment', id: who, who, img: deleted ? '' : img, caption: deleted ? '' : cStr(q.caption, 80), at: cNum(q.at), updatedAt: cNum(q.updatedAt), deleted } as Moment;
  }
  if (q.kind === 'routine') { // a daily routine, shared (docs/routines.md)
    const id = typeof q.id === 'string' && REC_ID_RE.test(q.id) ? q.id : null;
    if (!id) return null;
    return { kind: 'routine', id, name: cStr(q.name, 40), emoji: cEmoji(q.emoji) || '✅', color: cColor(q.color, 'green'),
      who: q.who === 'a' || q.who === 'b' ? q.who : 'both', order: cNum(q.order), createdAt: cNum(q.createdAt), updatedAt: cNum(q.updatedAt), deleted: !!q.deleted } as Routine;
  }
  if (q.kind === 'punch') { // one person's punch card for one week: only theirs, only that week (docs/routines.md)
    const week = typeof q.week === 'string' && DAY_RE.test(q.week) && ymd(fromYmd(q.week)) === q.week && fromYmd(q.week).getDay() === 1 ? q.week : null, who = q.who === 'a' || q.who === 'b' ? q.who : null;
    if (!week || !who || q.id !== `${week}-${who}`) return null; // a card can't pretend to be another week or the other person's
    const days: Record<string, number> = {}, src = q.days && typeof q.days === 'object' && !Array.isArray(q.days) ? q.days as Loose : {};
    let n = 0;
    for (const [k, v] of Object.entries(src)) {
      if (n >= MAX_PUNCH_KEYS) break;
      if (REC_ID_RE.test(k) && Number.isInteger(v) && (v as number) > 0 && (v as number) <= 127) { days[k] = v as number; n++; }
    }
    return { kind: 'punch', id: q.id, week, who, days, updatedAt: cNum(q.updatedAt), deleted: !!q.deleted } as Punch;
  }
  return null;
}
/** a moment's photo: a JPEG, small enough that the encrypted record stays under the database's 200 000 characters */
export const MOMENT_MAX = 140000;
const MOMENT_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
/** ids made by uid() (and the routines we start you with): short, letters, digits and dashes */
export const REC_ID_RE = /^[0-9A-Za-z_-]{1,40}$/;
const MAX_PUNCH_KEYS = 60;
export const journalId = (priv: boolean, date: string, who: PersonKey): string => `${priv ? 'me' : 'us'}-${date}-${who}`;
const POST_RE = /^us-p[0-9a-z]{10,24}$/;
/** a heart on a post: `us-h-<the post's id>-<who gave it>` (docs/journal-and-planner.md, "Hearts") */
const HEART_RE = /^us-h-(us-p[0-9a-z]{10,24}|us-\d{4}-\d{2}-\d{2}-[ab])-([ab])$/;
export function cleanMap<T extends Rec>(m: unknown): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(m && typeof m === 'object' ? m : {})) { const c = cleanRecord(v); if (c && c.id === k) out[k] = c as T; }
  return out;
}

export function load(): void {
  try {
    const d = JSON.parse(localStorage.getItem(KD) || 'null');
    if (d) D = { tasks: cleanMap<Task>(d.tasks), lists: cleanMap<List>(d.lists), people: d.people ? cleanRecord(d.people) as PeopleRec : null, goals: cleanMap<Goal>(d.goals),
      journal: Object.fromEntries(Object.entries(cleanMap<JournalEntry>(d.journal)).filter(([, e]) => !e.private)), // private pages only ever come from the vault
      routines: cleanMap<Routine>(d.routines), punches: cleanMap<Punch>(d.punches) };
  } catch (e) { console.warn('load data', e); }
  try {
    const l = JSON.parse(localStorage.getItem(KL) || 'null');
    if (l) {
      const def = defaultLocal();
      L = { ...def, ...l, settings: { ...def.settings, ...(l.settings || {}) }, sync: { ...def.sync, ...(l.sync || {}) } };
    }
  } catch (e) { console.warn('load local', e); }
}
/** The secret vault (lib/vault.ts) registers here: once it exists, secret lists are only ever saved encrypted */
export const vaultHooks = { active: (): boolean => false, changed: (): void => {} };
/** Everything except secret lists and their to-dos (what's saved in plain text, and what a backup contains) */
export function publicData(): Data {
  const lists: Record<string, List> = {}, tasks: Record<string, Task> = {};
  for (const [id, l] of Object.entries(D.lists)) if (!l.private) lists[id] = l;
  for (const [id, t] of Object.entries(D.tasks)) if (!isSecret(t)) tasks[id] = t;
  const journal: Record<string, JournalEntry> = {};
  for (const [id, e] of Object.entries(D.journal)) if (!e.private) journal[id] = e; // private pages: only in the vault
  return { tasks, lists, people: D.people, goals: D.goals, journal, routines: D.routines, punches: D.punches };
}
let saveTimer: ReturnType<typeof setTimeout> | undefined;
export function save(): void { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 150); }
export function saveNow(): void {
  clearTimeout(saveTimer);
  try { localStorage.setItem(KD, JSON.stringify(vaultHooks.active() ? publicData() : D)); localStorage.setItem(KL, JSON.stringify(L)); }
  catch (e) { console.warn('save', e); }
  vaultHooks.changed();
}
if (typeof window !== 'undefined') {
  addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
}

/* ---------- Records ---------- */
export const recKey = (r: Rec): string => r.kind === 'task' ? 't:' + r.id : r.kind === 'list' ? 'l:' + r.id : r.kind === 'goal' ? 'g:' + r.id : r.kind === 'journal' ? 'j:' + r.id : r.kind === 'moment' ? 'o:' + r.id
  : r.kind === 'routine' ? 'r:' + r.id : r.kind === 'punch' ? 'w:' + r.id : 'people';
export function stamp(rec: Rec): void { rec.updatedAt = Math.max(Date.now(), (rec.updatedAt || 0) + 1); }
/** Sync registers itself here, so the data layer has no import cycle */
export const hooks = { queue: (_k: string): void => {} };
export function commit<T extends Rec>(rec: T, opts: { silent?: boolean } = {}): T {
  stamp(rec); save();
  hooks.queue(recKey(rec));
  if (!opts.silent) scheduleRender();
  return rec;
}
export const snapshot = <T>(o: T): T => JSON.parse(JSON.stringify(o));

/* ---------- People ---------- */
export const partnerKey = (): PersonKey => (L.me === 'a' ? 'b' : 'a');
export const person = (k: PersonKey): Person => (D.people && D.people[k]) || { name: k === 'a' ? 'Me' : 'Partner', color: k === 'a' ? 'blue' : 'pink' };
export const myName = (): string => person(L.me).name;
export const ptName = (): string => person(partnerKey()).name;
export const whoName = (k: PersonKey | null | undefined): string => !k ? 'someone' : k === L.me ? 'you' : person(k).name;
export function setPeople(a: Person, b: Person): void {
  D.people = { kind: 'people', id: 'people', a, b, updatedAt: (D.people && D.people.updatedAt) || 0 };
  commit(D.people);
}
export function setPeopleRec(p: PeopleRec | null): void { D.people = p; }

/* ---------- Lists ---------- */
export function mkList(p: Partial<List>): List {
  return { kind: 'list', id: uid(), name: 'List', emoji: '📝', color: 'blue', private: false, order: Date.now(), createdAt: Date.now(), updatedAt: 0, deleted: false, ...p };
}
export function ensureBasics(): void {
  if (!D.lists.inbox || D.lists.inbox.deleted) D.lists.inbox = mkList({ id: 'inbox', name: 'Inbox', emoji: '📥', color: 'blue', order: 0, updatedAt: 1 });
}
export function seedLists(): void {
  const defs: Partial<List>[] = [
    { id: 'inbox', name: 'Inbox', emoji: '📥', color: 'blue', order: 0 },
    { id: 'groceries', name: 'Groceries', emoji: '🛒', color: 'green', order: 1 },
    { id: 'home', name: 'Home', emoji: '🏠', color: 'orange', order: 2 },
    { id: 'dates', name: 'Date Ideas', emoji: '✨', color: 'pink', order: 3 },
  ];
  for (const d of defs) if (!D.lists[d.id!]) { D.lists[d.id!] = mkList(d); commit(D.lists[d.id!], { silent: true }); }
  addSecretList();
}
export function addSecretList(): void {
  if (vaultHooks.active() || lists().some(l => l.private)) return; // a locked vault already holds the secret lists
  const l = mkList({ id: 'secret-' + uid(), name: 'Secret', emoji: '🎁', color: 'purple', private: true, order: 99 });
  D.lists[l.id] = l; commit(l, { silent: true });
}
export const lists = (): List[] => Object.values(D.lists).filter(l => !l.deleted && l.name)
  .sort((a, b) => (a.order || 0) - (b.order || 0) || (a.createdAt || 0) - (b.createdAt || 0));
export const listOf = (t: Task): List => { const l = D.lists[t.listId]; return l && !l.deleted && l.name ? l : D.lists.inbox; };
export const normName = (s: unknown): string => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/* ---------- Tasks ---------- */
/** A to-do in a secret list. Those only ever show inside their own list (never in Today, search, counts…) */
export const isSecret = (t: Task): boolean => { const l = D.lists[t.listId]; return !!(l && l.private); };
export const liveTasks = (o: { secret?: boolean } = {}): Task[] => Object.values(D.tasks).filter(t => !t.deleted && t.title !== undefined && (o.secret || !isSecret(t)));
export function makeTask(p: Partial<Task>): Task {
  const t: Task = {
    kind: 'task', id: uid(), title: '', notes: '', listId: 'inbox', due: null, time: null, priority: 0, tags: [],
    assignee: null, subtasks: [], repeat: null, pinned: false, done: false, doneAt: null, doneBy: null,
    createdAt: Date.now(), createdBy: L.me, updatedAt: 0, deleted: false, pomos: 0, ...p,
  };
  D.tasks[t.id] = t; commit(t);
  return t;
}
export function updateTask(id: string, patch: Partial<Task>, opts?: { silent?: boolean }): Task | null {
  const t = D.tasks[id]; if (!t) return null;
  Object.assign(t, patch); return commit(t, opts);
}

/* ---------- Dates ---------- */
export function fmtTime(hm: string | null | undefined): string {
  if (!hm) return '';
  const [h, m] = hm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
export function fmtDate(s: string, opts: { long?: boolean } = {}): string {
  const diff = dayDiff(s, todayStr());
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  const d = fromYmd(s);
  if (diff > 1 && diff < 7) return d.toLocaleDateString([], { weekday: opts.long ? 'long' : 'short' });
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}
export const fmtDue = (s: string | null | undefined, hm?: string | null): string => s ? fmtDate(s) + (hm ? ', ' + fmtTime(hm) : '') : (hm ? fmtTime(hm) : '');
export function upcomingWd(idx: number, forceNext?: boolean): string {
  const now = new Date();
  let diff = (idx - now.getDay() + 7) % 7;
  if (diff === 0 && forceNext) diff = 7;
  return ymd(addDays(now, diff));
}

/* ---------- Recurrence ---------- */
function stepDate(d: Date, rep: Repeat): Date {
  switch (rep) {
    case 'daily': return addDays(d, 1);
    case 'weekdays': { let x = addDays(d, 1); while (x.getDay() === 0 || x.getDay() === 6) x = addDays(x, 1); return x; }
    case 'weekly': return addDays(d, 7);
    case 'biweekly': return addDays(d, 14);
    case 'monthly': {
      const day = d.getDate(), x = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      x.setDate(Math.min(day, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return x;
    }
    case 'yearly': return new Date(d.getFullYear() + 1, d.getMonth(), d.getDate());
    default: return addDays(d, 1);
  }
}
export function nextDue(due: string | null, rep: Repeat): string {
  const t0 = todayStr();
  let d = stepDate(fromYmd(due || t0), rep), guard = 0;
  while (ymd(d) <= t0 && guard++ < 2000) d = stepDate(d, rep);
  return ymd(d);
}

/* ---------- Smart lists ---------- */
const doneToday = (t: Task): boolean => !!(t.done && t.doneAt && ymd(new Date(t.doneAt)) === todayStr());
export interface SmartDef { title: string; color: Color; icon: string | null; match: (t: Task) => boolean; doneMatch: (t: Task) => boolean }
export type SmartKey = 'today' | 'upcoming' | 'us' | 'pinned' | 'reminders' | 'all' | 'done';
export const SMART: Record<SmartKey, SmartDef> = {
  today:     { title: 'Today',     color: 'blue',   icon: null,    match: t => !t.done && !!t.due && t.due <= todayStr(), doneMatch: doneToday },
  upcoming:  { title: 'Upcoming',  color: 'red',    icon: 'cal',   match: t => !t.done && !!t.due && t.due > todayStr(), doneMatch: t => t.done && !!t.due && t.due > todayStr() },
  us:        { title: 'Together',  color: 'pink',   icon: 'heart', match: t => !t.done && t.assignee === 'both', doneMatch: t => t.done && t.assignee === 'both' },
  pinned:    { title: 'Pinned',    color: 'orange', icon: 'pin',   match: t => !t.done && t.pinned, doneMatch: t => t.done && t.pinned },
  reminders: { title: 'Reminders', color: 'purple', icon: 'bell',  match: t => !t.done && !!t.due && !!t.time, doneMatch: t => t.done && !!t.due && !!t.time },
  all:       { title: 'All',       color: 'indigo', icon: 'tray',  match: t => !t.done, doneMatch: t => t.done },
  done:      { title: 'Completed', color: 'gray',   icon: 'check', match: t => t.done, doneMatch: () => false },
};

/** Home and Today show your to-dos and the shared ones (asked for 2026-11-23): assigned to you or to both of you, or
 *  made by you for no one in particular. Your partner's own stay in the lists, and Today's *All* shows them. */
export const pairedNow = (): boolean => !!(L.pair && L.pair.status === 'paired');
export const defaultWho = (key: string): string => (key === 's:today' && pairedNow() ? 'me' : 'all');
export const mineOrShared = (t: Task): boolean => !pairedNow() || whoMatch(t, 'me');
export function whoMatch(t: Task, w?: string): boolean {
  if (!w || w === 'all') return true;
  if (w === 'both') return t.assignee === 'both';
  const k = w === 'me' ? L.me : partnerKey();
  return t.assignee === k || t.assignee === 'both' || (!t.assignee && t.createdBy === k);
}

export function sortTasks(arr: Task[], mode = 'smart'): Task[] {
  const dueKey = (t: Task) => (t.due || '9999-99-99') + (t.time || '99:99');
  const cmps: Record<string, (a: Task, b: Task) => number> = {
    smart: (a, b) => dueKey(a).localeCompare(dueKey(b)) || (b.priority || 0) - (a.priority || 0),
    due: (a, b) => dueKey(a).localeCompare(dueKey(b)),
    priority: (a, b) => (b.priority || 0) - (a.priority || 0) || dueKey(a).localeCompare(dueKey(b)),
    created: () => 0,
    alpha: (a, b) => a.title.localeCompare(b.title),
  };
  const cmp = cmps[mode] || (() => 0);
  return arr.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || cmp(a, b) || (a.createdAt || 0) - (b.createdAt || 0));
}

export function calcStreak(): number {
  const days = new Set(liveTasks().filter(t => t.done && t.doneAt && t.doneBy === L.me).map(t => ymd(new Date(t.doneAt!))));
  let d = new Date();
  if (!days.has(ymd(d))) d = addDays(d, -1);
  let n = 0;
  while (days.has(ymd(d))) { n++; d = addDays(d, -1); }
  return n;
}
export const firstName = (k: PersonKey): string => firstWord(person(k).name);
