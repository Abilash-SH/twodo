/** Building sizes are derived from the supplied meshes at human scale, not from old miniature plots. */
export const BUILDING_SIZES = {
  "apartments": {
    "h": 18,
    "floors": 6,
    "w": 17.0,
    "d": 14.63
  },
  "villa": {
    "h": 7.2,
    "floors": 2,
    "w": 10.41,
    "d": 10.84
  },
  "townhouse": {
    "h": 7.1,
    "floors": 2,
    "w": 8.19,
    "d": 7.91
  },
  "corner": {
    "h": 11.4,
    "floors": 3,
    "w": 9.41,
    "d": 8.39
  }
} as const;
export type BuildingModel = keyof typeof BUILDING_SIZES;
export interface BuildingSite { model: BuildingModel; x: number; z: number; yaw: number; w: number; d: number; h: number }
function site(model: BuildingModel, x: number, z: number, yaw = 0): BuildingSite {
  const size = BUILDING_SIZES[model], side = Math.abs(Math.sin(yaw)) > .5;
  return { model, x, z, yaw, w: side ? size.d : size.w, d: side ? size.w : size.d, h: size.h };
}
export const CITY_BUILDINGS: BuildingSite[] = [
  site('townhouse', -5, -14), site('villa', 6.5, -15), site('apartments', 1, -32),
  site('corner', 24, -13, -Math.PI / 2), site('villa', 24, 4, -Math.PI / 2),
  site('townhouse', -4.5, 25, Math.PI), site('villa', 9, 26, Math.PI), site('apartments', 27, 33, Math.PI),
];
export const WEST_CITY_BUILDINGS: BuildingSite[] = [
  site('villa', -58, -11), site('townhouse', -42, -11), site('corner', -28.5, -14),
  site('townhouse', -58, 12, Math.PI), site('villa', -42, 13, Math.PI), site('townhouse', -28, 13, Math.PI),
  site('apartments', -53, -39, Math.PI / 2), site('corner', -32, -37, -Math.PI / 2),
  site('apartments', -53, -70, Math.PI / 2), site('villa', -31, -64, -Math.PI / 2),
  site('apartments', -52, 60, Math.PI / 2), site('corner', -30, 59, -Math.PI / 2),
  site('villa', -55, 85, Math.PI / 2), site('townhouse', -31, 83, -Math.PI / 2),
];
export const DISTANT_BUILDINGS: BuildingSite[] = [
  ...[0, 26, 52].flatMap((x, i) => [site('apartments', x, -62), site(i % 2 ? 'corner' : 'villa', x, -92)]),
  ...Array.from({ length: 10 }, (_, i) => site(i % 3 ? 'apartments' : 'corner', -365 - i % 2 * 25, -160 + i * 35, Math.PI / 2)),
];
export const buildingPlacements = (): BuildingSite[] => [...CITY_BUILDINGS, ...WEST_CITY_BUILDINGS, ...DISTANT_BUILDINGS];
