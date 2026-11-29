export { loadCharacter as loadActor } from '../characters/model';
export type Actor = Awaited<ReturnType<typeof import('../characters/model').loadCharacter>>;
