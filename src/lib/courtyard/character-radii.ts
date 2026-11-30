/** Metres about the holder origin, measured from actual skinned GLB vertices at 120 Hz.
 * Includes Idle, Walking and Running, a 35 mm margin, rounded up to a centimetre.
 * Walking/running feet extend beyond the idle shoulder envelope. Reproduce with
 * node scripts/people/measure-collision.mjs; see docs/character-collision-radii.json. */
export const CHARACTER_RADII = { male: .73, female: .70 } as const;
