/* Twodo · client configuration, from build-time environment variables (see .env.example).
   Every value here is PUBLIC by design: it identifies the Firebase project, it doesn't grant access.
   Access is enforced by firebase.rules.json and sign-in. Secrets never belong in NEXT_PUBLIC_* variables. */
// Checked by hand (not with Zod): this runs on every launch, and five strings don't need a validation library.
const isUrl = (s: string): boolean => { if (!s) return true; try { new URL(s); return true; } catch { return false; } };
const RULES: Record<'apiKey' | 'databaseURL' | 'authEmulator' | 'vapidPublicKey' | 'basePath', (s: string) => boolean> = {
  apiKey: s => s.length <= 200,
  databaseURL: isUrl,
  authEmulator: isUrl,
  vapidPublicKey: s => /^[A-Za-z0-9_-]*$/.test(s) && s.length <= 200,
  basePath: s => /^(\/[A-Za-z0-9_.-]+)*$/.test(s),
};

// Next inlines NEXT_PUBLIC_* at build time, so each one must be referenced by its full name.
const raw = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? '',
  databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ?? '',
  authEmulator: process.env.NEXT_PUBLIC_AUTH_EMULATOR ?? '',
  vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '',
  basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
};
const invalid = (Object.keys(RULES) as (keyof typeof RULES)[]).filter(k => !RULES[k](raw[k]));
if (invalid.length) console.warn('Twodo: ignoring invalid configuration', invalid);
const env = invalid.length ? { apiKey: '', databaseURL: '', authEmulator: '', vapidPublicKey: '', basePath: '' } : raw;

export const CFG = {
  firebase: { apiKey: env.apiKey, databaseURL: env.databaseURL },
  authEmulator: env.authEmulator,
  vapidPublicKey: env.vapidPublicKey,
  basePath: env.basePath,
};
export const cloudReady = (): boolean => !!(CFG.firebase.apiKey && CFG.firebase.databaseURL && typeof crypto !== 'undefined' && crypto.subtle);
/** A path inside the site, e.g. asset('sw.js') → "/twodo/sw.js" on GitHub Pages */
export const asset = (p: string): string => `${CFG.basePath}/${p.replace(/^\/+/, '')}`;
