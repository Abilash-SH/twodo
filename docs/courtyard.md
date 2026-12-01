# The shared courtyard — web preview

> Current street refinement: Explore is roaming-only. The interactive Loft/Garage, fountain,
> Moments pillars and in-world task/photo controls are retired. Historical sections below document
> prior versions; the final “Streets refinement data decision” takes precedence. The encrypted
> presence format and protected storage remain unchanged.


Approved direction, 2026-11-26: a human-scale third-person 3D Home, realistic people and materials, walking,
turning, sitting, and a camera controlled by touch. Both people move together while the courtyard is foregrounded;
when someone leaves or loses their connection, their avatar rests. The generated concept art sets the
direction, not a claim about the fidelity or frame rate of the running iPhone app.

## Supplied-character runtime

The two supplied GLBs support Walking, Running and Idle. A standing figure plays its idle
and stays beside the bench when its partner is unavailable. Seating is
disabled because the files contain no sitting clip. Old validated seat and gesture packets
remain readable for compatibility and never start an action in this renderer. New outbound
poses retain version 1 and the existing idle/walk and optional run-pace fields.
See `docs/characters.md`.

## Supplied building runtime

Four owner-supplied static Meshy building models replace all legacy procedural exterior buildings.
See `docs/explore-city.md`, "Supplied building replacement", for budgets, provenance and room treatment.
Their fitted bounds stay inside the existing camera/collision envelopes; room doors and destinations
are unchanged. The two occupied shells hide and their doorway material preserves single-primitive
meshes as single-material meshes, so their surfaces remain drawable.

Data decision: no presence, record, storage-key, coordinate-bound or encryption changes. A player still
walks the same routes and enters the same Loft/Garage rooms. Materials, textures and model detail levels
are local rendering concerns and never appear in synced records.

## First build

An explicit **Explore our place · preview** button on the existing Home opens the courtyard in place. Leave preview
returns to today's Home. Its header, Settings, Chat, Journal, To-dos and Add use the existing navigation and
keyboard behaviour. The courtyard renderer and its assets initialize on entry. The existing Home uses the same
avatar model cache.

One original courtyard: plaster cottage, stone path, planted borders, pond, bench, journal desk and photo display.
Reuse this repository's MIT Rocketbox human models, checked own avatars and retargeted mocap. Environment geometry
is authored for Twodo. Four surface maps use Poly Haven's verified CC0 license, served locally (828,333 JPEG bytes
total); their checked source hashes, transformations and derivative hashes are in `public/world/sources.json`,
with the CC0 legal text alongside. They load only on entering, use the existing worker's lazy-asset cache, and have
procedural fallbacks. Movement uses a thumbstick or arrow/WASD keys; dragging the world
turns the camera. A visible Find partner button walks a collision-safe route. Sit/stand and wave have named buttons.
The feature shortcuts work without walking, WebGL or a connection. The task patch shows up to three of your or
shared to-dos with the regular completion and Undo action. The photo display uses the latest shared photo from
each person already on the device. The camera and library reuse Moments' preview and explicit Send. Moments and
Journal open their existing screens. The presence data contains only world movement and poses.

## Presence data decision (written before implementation)

This is a new, separate channel at `spaces/{space}/world/{uid}`. It does **not** add a saved record kind, alter
existing record/message formats, encryption, protected storage keys or the sync queue. No presence is saved on
the phone. Reuse `encryptObj` / `decryptObj` with the current space key, unchanged AES-GCM construction.

Each UID has at most one latest envelope `{ u: server timestamp, d: ciphertext }`, bounded to 1,024 characters.
The encrypted body is version 1: `{ v, session, seq, t, x, z, yaw, mode }`. Coordinates are virtual courtyard
coordinates, never GPS. Only whitelisted finite bounds, allowed poses, bounded sequence numbers and a random
16-hex-character session are accepted through `cleanRecord`'s courtyard validation scope. No text, names, tasks,
photos or vault information is sent. The database reveals membership, packet timing and ciphertext length, as
existing sync does. It never sees coordinates or actions. A person can write only their UID; only space members
can read. Firebase rules deny unknown children, oversized packets and invalid timestamps.

Latest-only writes are serialized and coalesced, at most five per second while moving, one heartbeat every three
seconds while resting. No movement history, outbox or replay of offline motion. Multiple devices for one account
use the latest foreground writer. Receive generations and server timestamps reject late packets; a valid heartbeat
expires after twelve seconds. Lost local connectivity means **connection unavailable**, not proof that the partner
is offline. A sleeping phone is never described as online indefinitely. On leave/hide/coverage, stop reads/writes;
an already submitted request may finish, and its last heartbeat still expires. The latest ciphertext remains on
the server until replaced or the space is removed; this is an expiring *display lease*, not server-side TTL deletion.

The new rules must be pasted into Firebase by the owner before live presence works in production. Until then the
world remains usable and says live movement is unavailable. Do not change production configuration from this task.

**Running (2026-11-28, written before implementation).** The encrypted body may carry one more optional field,
`pace: 'run'`, only with `mode: 'walk'`; `cleanPose` keeps it in that case and drops it otherwise (any other value,
any other mode). Nothing else changes: same channel, envelope, size bound (the body grows by 13 characters), write
rate, encryption and Firebase rules. An app from before this change rebuilds poses from the fields it knows, so it
drops `pace` and simply shows the partner walking, never an error. Running is 4.5 m/s (3 m/s until 2026-11-29) on the same collision substeps
(0.1 m) as walking.

**Sitting together (2026-11-28, written with the change).** The places to sit move and grow: the plaza bench's two
places are now hip to hip (x 3.97 and 4.43, z 2.47, backs to the backrest) and each lake bench has two (x −18.65,
z 0.23 either side of its middle, facing the water). `cleanPose` accepts `mode: 'sit'` within 0.08 m of any of these
six points (`BENCH_SEATS` in `state.ts`), as it accepted the two old ones. Nothing else changes: same fields, channel,
envelope, encryption and rules. An app from before this change rejects a sit at a new place as out of bounds and
shows the partner resting on the plaza bench until it updates. A wave, clap or cheer now lasts as long as its
recording (`GESTURE_SECONDS`), on both phones; an older phone plays it shorter.

**Together, and more reactions (2026-11-28, written before implementation).** The pose's existing `gesture` field
(with `mode: 'wave'`) may now also be `kiss`, `heart`, `laugh`, `dance`, `thumbs`, `shy` (on your own) and `rose`,
`hug`, `highfive`, `hands`, `slowdance`, `stargaze` (together). `cleanPose` accepts exactly these names; an app from
before this change drops a name it doesn't know and shows a plain wave. A together action starts only when the
partner is live, standing and within 2.5 m (4 m to look at the stars, by the lake at night). The partner's phone,
seeing it from someone within 4.5 m, joins in by itself: it moves its own figure to the place the action needs
(`TOGETHER_PLACE`: facing you at a set distance, or beside you), only if that place is walkable, and reports the same
gesture, so both phones show both of you doing it. No new field, record or channel; nothing is stored. The rose is
drawn on each phone and stays in the hand of the one who took it for a minute, on each phone, then goes. Looking at
the stars lasts until one of you moves (at most two minutes).

## Rendering and interaction budgets

- One demand-driven WebGL renderer, capped pixel density, bounded textures and geometry; no scenery animation loop.
- Draw during walking, looking, interaction and brief partner interpolation; stop at rest, when covered/hidden and
  after context loss. Release renderer-owned materials, textures, geometries, mixers and listeners on leaving.
- Touch input updates an imperative controller, not React state each frame. The left back edge belongs to the
  existing navigation owner. Other world drags belong to the camera; stick touches never become camera gestures.
- Reduce Motion removes camera smoothing, gait/reaction animation and fades; explicit walking and direct camera
  control remain available. With unavailable WebGL show an explanation and ordinary feature shortcuts, never a blank Home.
- Keep all UI at token sizes/colours, 44-point targets, opaque fills, safe-area padding and visible-viewport sizing.
- Target consistent movement on iPhone; record actual device, asset sizes, draw calls and frame timings before
  replacing Home. Browser/software-WebGL evidence is not physical iPhone validation.

## Acceptance

Walk and look independently with two fingers; a cancelled touch, blur, screen opening or app hide stops input.
Camera and walking cannot pass through the cottage or pond. Find partner reaches a walkable interaction point.
Both paired browser sessions see movement; stopping or disconnecting expires the partner into resting status.
An outsider/non-member cannot read, members cannot move the other's avatar, hostile packets are ignored and no
plaintext coordinate appears in Firebase. Chat and Journal still open once; keyboard drafts and the vault survive.
Exercise WebGL failure/context loss, Reduce Motion, portrait/landscape, small phone, tablet and desktop.

## Streets refinement data decision

The Loft/Garage, fountain, Moments pillars and their Explore-only shortcuts are removed. Existing
virtual coordinate bounds and version-1 presence remain; no new wire fields, actions, storage keys or
record types. Removed obstacles become ordinary outdoor space inside the existing regions. Old sit
pose validation remains solely for older clients, without seating controls. Street-signal state is
derived locally from UTC epoch time, never synced or stored. Walking becomes 2.2 m/s; the existing
run flag/speed and clip-speed matching remain. Actual light selection and building scale are local
rendering concerns. Older versions may still draw former fixtures; both users should update together.

## Optional local sound — 2026-11-30

Explore options contains one **Sounds on / Sounds off** toggle, off on every entry. Its explicit tap
creates/unlocks Web Audio, including while the menu closes on iOS. No preference, presence field,
record, protected storage key, audio download or origin is added. The wind/water noise and footstep
buffers are generated locally by original code. Quiet nature loops do not request animation frames;
water grows slightly nearer the promenade. Walk and run use different stride lengths and tones,
driven by actual distance, so pushing against scenery produces no footsteps.

Hidden, covered, out-of-viewport and keyboard-covered Explore suspends the context immediately,
stops transient footsteps and drops accumulated distance. Leaving/failure destroys the graph and
closes the context. A late resume cannot undo a disable or teardown. Unsupported/denied audio leaves
Explore usable and the toggle off. Reduce Motion still allows expressly requested sound; no visual
animation is added. Browser graph assertions do not establish acoustic quality on an iPhone.

## Partner collision — local geometry, 2026-11-30

No data change: `cleanPose`, encrypted presence and legacy sit handling are unchanged. Valid poses
are never rejected because another person occupies that point. Walking stays 2.2 m/s; running 4.5 m/s.

`docs/character-collision-radii.json` records actual skinned vertices, all three embedded clips at
120 Hz, source SHA-256s and extrema. Idle envelopes plus a 35 mm margin, rounded up to 1 cm, are
male 0.45 m / female 0.41 m. Runtime uses the larger **all-clip** envelope (male 0.73 m / female
0.70 m) because running feet extend beyond idle shoulders. These conservative yaw-independent
circles protect both model orders and same-model selections. Sampling plus a margin is a practical
bound, not an analytic proof of every intermediate blended vertex. Re-measure if assets change:
`node scripts/people/measure-collision.mjs`.

`collision.ts` sweeps 10 cm movement substeps against the combined disc, projects remaining travel
onto its tangent, and checks each wall-resolved axis again. A peer update can create an overlap;
escape is monotonic, at most 10 cm per frame and at walking speed, checking 24 directions against
static ground. Exact coincidence uses opposite deterministic directions for the two slots.

Routes use a temporary copy of the static grid with the current partner disc blocked. A* edges and
route straightening check the whole segment, including diagonals; the cached map stays unchanged.
An existing route that makes less than 20% progress replans after 0.6 seconds. Failed routes rest;
a materially moved peer can trigger another attempt. Find checks up to 12 reachable stand-offs,
first 12 cm beyond the routing disc, and faces the partner on arrival. It never targets their centre.

The displayed peer is separately projected onto safe walkable ground **after interpolation or
long-distance snapping**, without modifying the incoming target. If no safe nearby projection or
previous position exists, only that peer is temporarily hidden rather than drawing intersecting
bodies. Actual drawn coordinates are `data-peer-x/z`; `data-peer-target-x/z` identify the untouched
effective target. Busy detection follows actual drawn movement so an unreachable target cannot
keep the renderer awake forever. Diagnostics remain on-device; no new fields, keys or requests.

Regression commands: `node tests/partner-collision.cjs` and `node tests/partner-scene.cjs`.
