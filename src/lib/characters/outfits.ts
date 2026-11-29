/* Colour outfits (docs/characters.md, "Outfits"): the same clothes in other colours. Each outfit gives a shirt,
   trousers and shoes colour; "As supplied" keeps the models' own. The ids are what a profile stores (Person.outfit),
   so an id is never reused for a different outfit; the names and colours can change. */
export const OUTFITS = [
  { id: 'original', name: 'As supplied' },
  { id: 'sage', name: 'Sage', top: '#7f9b7c', bottom: '#e6ddcc', shoes: '#f2f1ee' },
  { id: 'navy', name: 'Navy', top: '#2e3d5c', bottom: '#d8d2c4', shoes: '#f2f1ee' },
  { id: 'mustard', name: 'Mustard', top: '#c79a32', bottom: '#3d4f6d', shoes: '#f2f1ee' },
  { id: 'coral', name: 'Coral', top: '#d9745b', bottom: '#efe7da', shoes: '#efe7da' },
  { id: 'black', name: 'All black', top: '#2a2a2c', bottom: '#2a2a2c', shoes: '#f2f1ee' },
  { id: 'olive', name: 'Olive', top: '#66683c', bottom: '#c9b99b', shoes: '#5b3d2b' },
  { id: 'denim', name: 'Denim', top: '#4f6e94', bottom: '#2f3a4e', shoes: '#c9483b' },
] as const;
export type OutfitId = typeof OUTFITS[number]['id'];
export type Outfit = typeof OUTFITS[number];
export const OUTFIT_IDS: readonly string[] = OUTFITS.map(o => o.id);
export const isOutfit = (v: unknown): v is OutfitId => typeof v === 'string' && OUTFIT_IDS.includes(v);
export const outfitById = (id: OutfitId | undefined): Outfit => OUTFITS.find(o => o.id === id) || OUTFITS[0];
