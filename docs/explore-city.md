# The city in Explore

Explore is an opt-in roaming city beside the water. It has a two-lane crossing through the plaza,
clock-driven traffic signals, taller street lamps and supplied buildings at human scale. The interactive
Loft/Garage interiors, fountain, Moments pillars and in-world task/photo shortcuts are removed.
Journal, tasks and Moments remain available in the ordinary app.

The only persistent controls are Leave, Find partner and an options menu. The movement stick appears
at the finger only while dragging the lower-left area; drag elsewhere to look. Push farther to run.
The menu contains Plaza, Waterfront, Walk/Run and View avatar. A chat icon appears only near your partner.

## A complete city, repaired buildings and lighter rendering — 2026-12-01

**Buildings, all four sides.** The supplied Meshy models had unfinished facades: blank cracked plaster on the
townhouse's back and left walls and on several corner-house bays, a melted window column on the back of the
apartments, black diagonal gashes from inside-out normals on every model, and dark seams where atlas gutters bled into
plaster after downscaling. `scripts/city/repair_buildings.mjs` completes them from each model's own geometry and
UVs (windows, posts and plaster that already exist on the model) and `pack_buildings.py` dilates UV islands before
downscaling. Outer bounds are unchanged, so collision and placements are unaffected. Details in
`public/city/buildings/SOURCES.md`.

**No unfinished ground.** Every block now sits on a stone/concrete apron or planted courtyard instead of raw road
tar; sidewalks and kerbs are continuous; Waterfront Street and Railway Street have centre lines and zebra crossings;
the Inlet ends at a stone culvert headwall plaza with a railing (x −27 to −21.5) instead of an open edge; orphaned
fence stubs north of the plaza are gone; pedestrian bollards mark walk ends, at least 0.55 m outside `REGIONS`, so
`walkable()` and the synced pose bounds are untouched. Nine more human-scale buildings (47 in total, none
overlapping) complete Bank Path, the Promenade (facing the lake rather than showing their backs), Railway Street and
the East/South Street corners.

**Rendering.** All buildings draw through eight `InstancedMesh` batches (four models × near/far) instead of one LOD
object per building. Each frame `updateBuildings(camera)` puts a building in the near batch within 55 m (and keeps
it there within 34 m even when just behind the camera, so its shadow never pops), in the far batch beyond that when
in view, and nowhere when out of view. Near models are 24,000 triangles (48,000 before). Road paint, ground slabs and
the 1,143 railway sleepers no longer render into the shadow map. Bloom is skipped at midday (it ran 11 full-screen
passes for an invisible 0.03 glow), the WebGL context is opaque, and per-frame `Vector3.clone()`, `JSON.stringify`
and a duplicate `traffic()` call are gone. Assets: 14,694,816 bytes (15,810,756 before).

Home and Journal character previews now pace frames with a `setTimeout` (about 30 fps) instead of spinning
`requestAnimationFrame` at 120 Hz to skip frames, and `portraitOf()` renders one thumbnail at a time, so the Journal
and Moments never open four or five WebGL contexts at once.

## Street refinement — current

- `building-plan.ts` sets physical heights (7.1–18 m, 2–6 storeys) and rotated collision footprints.
  `buildings.ts` uses one uniform scale per model, preserving its shape. There are 38 placements,
  compared with 90 small plots before. The old interior-shell visibility/shader code is removed.
- The road is 6 m wide, with a dashed centre, zebra crossings and stop lines. `traffic.ts` has a
  deterministic 46-second UTC-clock cycle: green, amber and all-red clearance; opposing greens
  never overlap. No traffic state is stored or synced. Signals still change with Reduce Motion,
  with one scheduled render at each boundary even while the scenery rests. Hidden/covered scenes stop.
- Lamps are 5.8 m tall. `street-lights.ts` moves three real downward spot lights to the nearest lamp
  heads as you walk; decorative poles add no extra lights. The old painted light pools are removed.
  Night sky fill is stronger so ground, buildings and clothes remain readable between lamps.
- The tap-opened options menu bypasses the long-press ghost-click delay; quick deliberate selections are not swallowed. Other long-press menus keep their guard.
- Canvas buffer resizing is staged into the draw frame, preventing a clear-only frame during rotation. Browser checks wait for the dimensions of the actual rendered frame.
- Ready means a complete city frame has rendered, not just that GLBs downloaded. Loading/failure states keep only Leave usable.
- The hidden Home header unmounts while Explore is open, releasing its two thumbnail WebGL renderers instead of retaining them beside the city.
- Walking is 2.2 m/s; running remains 4.5 m/s. The embedded clips follow actual movement speed.
- No presence fields, record schema, encryption, protected keys, world bounds or assets change.
  Legacy sitting/gesture packets are accepted for older clients but expose no actions here.
- Regression coverage: `tests/courtyard.cjs`, `tests/streets.cjs`, `tests/buildings.cjs`, browser tests
  19, 21, 23 and 24. Browser captures are not physical iPhone performance measurements.

### iPhone review

1. Enter Explore: no dock or task/photo shortcut row. Drag lower-left to move; lift to hide the stick.
2. Move and look with two fingers; cancel a touch; open the menu. Movement must stop when covered.
3. Walk to the waterfront, find your partner, run and leave. Check portrait and landscape safe areas.
4. Check both signal directions through green/amber/all-red. Poles must not obstruct the zebra.
5. At night, inspect pavement and clothes beneath a lamp and between lamps. Buildings should tower
   above the 1.7 m characters; no plot should cut into a pavement.
6. Leave Explore and verify chat, tasks, Journal and Moments still work in the normal app.

## Supplied characters

Explore uses the owner-supplied male and female Meshy GLBs with their Walking, Running and Idle clips
(standing plays the idle). There is no sitting clip; sitting, facial actions and reactions have been removed
from the PWA. See [character assets](characters.md).

## Supplied building replacement — 2026-11-29

All exterior building geometry now comes from the four owner-supplied GLBs, including the skyline.
The original procedural towers, shop block, night-kitchen facade and cottage facades, and their unused
texture painters, are removed. Ground, furniture, the railway, water and character systems remain.
`buildings.ts` now uses the physical building plan instead of the old collision envelopes, sharing geometry and
materials between placements. Close models have 48,000 triangles; distant models use 16,000–27,480
with a UV/normal-aware error limit and distance hysteresis. Preserve texture islands rather than blindly
forcing every building to a low polygon target.

Four 100–150 MB sources (513,998,036 bytes total) become eight GLBs totalling 15,810,756 bytes.
Colour atlases are 1024 px; normal and metallic/roughness maps are 512 px. Far geometry shares the near
material, avoiding duplicate GPU texture sets. Everything is embedded and served locally. Assets load
only on Explore entry and are cached after first use; installation does not prefetch them. Cancellation
and partial-load failures dispose instance resources and decoded image bitmaps. Optional cache-quota
failures do not discard a successful online model response.

The earlier Loft/Garage shells, destinations and furniture are removed by the street refinement. The supplied models are exterior scenery
lining. Its shadow is refreshed on entry/exit. No world pose fields, routes or sync formats change.
See `public/city/buildings/SOURCES.md` and `manifest.json` for provenance, preparation and hashes;
`tests/buildings.cjs` and `tests/e2e/test_24_buildings.py` cover assets, lifecycle and feature access.

### Review and iPhone checks

See `docs/reviews/buildings` for actual portrait/landscape browser captures and rendering counts.
The building and character regressions passed, including a rendered frame after each orientation change,
Loft→Journal, Garage→workbench, unavailable-model recovery and all eight model files cached after first use.
The wider browser run has four unresolved failures, detailed in `HANDOFF.md`; physical iPhone performance
has not been measured. This is a more detailed scene than the previous procedural city.

On an iPhone: walk around the plaza and toward the lake; inspect nearby/distant facades in daylight and
at night. Enter/leave both rooms and open their features. Rotate both ways, enable Reduce Motion, cover
the world with Chat/a sheet and return. After one online visit, reopen Explore offline. Finally, check
movement/outfits with the partner on a second physical phone, including leaving and reopening Explore.

## Retained environment and historical decisions

Descriptions below record earlier iterations; the current street refinement above takes precedence.

## Waterfront clouds

Two horizontal cloud layers appear at different apparent scales above the city. A thicker
lower bank has a shaded underside and sun-facing edges. Softer, thinner clouds pass behind it.
The cloud field is generated once from seeded noise and sampled in one draw. The layers drift
independently while Explore is awake, hold still with Reduce Motion and fade through twilight.
Compare the open water at noon and sunset. The shoreline and distant buildings should still
read clearly underneath the clouds.

## The waterfront (2026-11-29)

Goal: a walk from our front door to the water that feels worth taking, laid out from an original overhead plan.

- **The way there.** Out of the Loft, across the plaza and through the gate between the two Moments pillars (they
  now face each other across it). The street to the water passes under the railway, runs 45 m between buildings
  with shops at street level, crosses the shore road on a zebra crossing and opens onto the promenade. About 75 m
  from the gate, under a minute on foot.
- **The water.** The promenade is a 10 m boardwalk along the lake with a railing, four benches facing the water and
  lamps on its inland edge. A planted strip separates it from the shore road. To the south a running inlet comes in
  from the city: it starts at an outfall with three stone steps, runs between stone walls and reaches the lake under
  the road bridge and the promenade's footbridge.
- **The way back.** Either the same street, or a loop: along the promenade, over the shore road at the second
  crossing, along the bank path beside the inlet (railing on the water side), then north up the street under the
  railway and back through the gate.
- **The railway.** One continuous viaduct over the street beside the plaza, running north to south out of sight
  both ways, 6.2 m clear under its beams. A pier stands every 18 m in the middle of the street, and a pair at the
  edges of each street that passes under it; nothing stands on a crossing. The train runs along it.
- **The camera on a route.** On Walk to, Find or the bench, the camera comes round behind you as you walk, so you
  look where you're going; once you turn it yourself it leaves it alone for a moment. Routes are straightened into a
  few lines instead of following the edge of a walk.
- **Fewer, bigger blocks.** The buildings between the shore road and the railway street (`WEST_BUILDINGS` in
  `state.ts`) are fixed, so both phones build the same city. Tests check that none stands on a walk.
- **Shadows follow you.** The sun's shadow map covers 54 m around a point that moves (in 8 m steps) once you are
  15 m from it, and only then is it drawn again.

Data: none added. A pose on the new walks is a new position in the same encrypted pose; a phone still on an older
version treats it as out of bounds and shows its partner resting until both phones have updated. The old lakeside
benches are gone, so an older phone sitting on one of them is shown resting too.

Cost (Chromium with swiftshader, same camera, 16:20; only for comparing builds): at the plaza 97 → 105 draw calls
and 45,313 → 55,741 triangles; at the water 58 → 63 draw calls and 34,125 → 44,641 triangles. Both are still below
the city before the background people were removed.

## The train and its track (2026-11-29)

Problem: the old train was a toy (cars 4 m long and 1.1 m wide) gliding along two thin bars that didn't match its
width, and the old track ended in mid-air over the lake.

- **The track**: one standard-gauge track (1.435 m between the rails) on sleepers every 0.7 m, over a slab on the
  viaduct's 4.6 m deck, between parapets. The viaduct now runs 1.6 km north to south, beyond the haze even at
  sunset, with its piers all the way (every 18 m, a pair at each crossing street, 6.2 m clear underneath).
- **The train**: three cars, 12 m long and 2.6 m wide, standing on two bogies each whose wheels sit on the rails.
  It has a window band (lit after dark), doors, a stripe, gangways between the cars, headlights in front and red
  lights at the back. It runs south at about 40 km/h and comes round again from far to the north, out of sight.
- It moves only while the city is awake (never with Reduce Motion); the canvas's `data-train` says where it is, and
  test 21 checks that it runs along the railway's line.

## Water that moves (2026-11-29)

Problem: the lake was a ripple picture repeated thousands of times and slid sideways, so it read as stripes, and the
whole lake moved as one sheet.

Now (`lib/courtyard/water.ts`) nothing is tiled. Each pixel works out the water's slope from where it is and the time:

- **The lake** has a slow swell: five wave trains in different directions, 11 m down to 1.4 m long, each moving at
  the speed real waves of that length move. Each train swells and fades in its own patches, so the crests never line
  up across the lake. Wind ripples in three sizes drift over it, and the surface is duller where the wind touches it
  and glassy elsewhere.
- **The shore**: at the foot of the promenade's wall the swell comes back off the stone, small waves run outwards and
  there is a thin line of white water.
- **The inlet** is a current running to the lake, quickest in the middle and slow by the walls, with small boils
  where it slows and churned white water by the outfall. It is less glossy and greener than the lake, so you see
  into it when you look down from the bank path. Its pattern travels in two copies that start again every 3 s and
  cross-fade; otherwise the faster middle would shear it into thin streaks.
- **No stripes in the distance**: a ripple smaller than two pixels fades out instead of turning into lines.
- **Reduce Motion**: the water's clock stops, so it is still (it is also still once the city rests).
- The low sun's glints stay capped at three times white, as before, so they sparkle instead of blooming.

No data, textures or requests were added (the repeated ripple picture is gone).

## The real moon and stars, and a sun without rings (2026-11-28, fifth request)

Problem: the sun and the moon each had a big blurry outer halo, like a second disc; the moon should match the
real one.

- **No rings.** The moon was a sprite with a halo painted into it, and the bloom added another ring; the sky near the
  sun was capped flat, which made a pale disc with an edge around the sun. Now the sky's brightness is compressed
  smoothly above 0.6 towards 0.92 (no edge, still under the bloom's threshold), each has one smooth glow, and the
  moon stays under the bloom's threshold, so it is a crisp disc.
- **The real moon** (`astronomy.ts`): its place among the stars and its phase come from the date (the largest terms
  of the standard lunar theory, within a few hundredths of a degree of an ephemeris), and it is placed in the sky on
  the same clock and fixed latitude as the sun (no location is read). So it rises about 50 minutes later each day, a
  full moon rises in the east as the sun sets, a crescent hangs in the west after sunset, and it can be up by day,
  pale. It is drawn as a sphere lit from where the sun is, so its phase and the side it is lit from are right by
  construction, with a bright crescent (moon dust scatters light back the way it came), faint earthshine on a thin
  crescent's dark side, its north towards the celestial pole (a setting quarter moon lies on its back in the
  tropics), warmer and dimmer near the horizon. Its face is painted on the phone: the maria where they are on the
  real moon, Tycho and its rays, Copernicus, Kepler and Aristarchus. Its light lights the city at night as much as
  its phase and height allow (a full moon high up casts shadows; no moon, no moonlight), and makes a path on the lake.
- **The sun** has a true disc, darker towards its edge, white high up and deep gold near the horizon, where the air
  squashes it a little. The sun and the moon are both drawn at twice their true size (about a degree): at true size
  they are 7 points across on a phone, much smaller than the eye sees them in the sky.
- **The real stars** (`stars.ts`, made by `scripts/sky/stars.py`): the 139 brightest named stars (positions,
  brightness and colour from the Hipparcos catalogue, plus a few added by hand to complete Cassiopeia, Scorpius, the
  Teapot, the Southern Cross, Leo and Cygnus), placed by the sidereal time, sized and coloured by brightness and
  type, fewer low down and over the bright city to the east than over the lake. They twinkle low in the sky (not with
  Reduce Motion). The sky, the stars and the moon are drawn before the city, so nothing in the sky can show in front
  of a far building.
- **Data**: nothing stored, synced or requested; no location read; no new origins.

## A clear sunset, no trees, and two little houses (2026-11-28, fourth request)

Goal: a clear sunset (crisp, not hazy), the trees removed for now, and a crisp, colourful Loft and Garage.

- **A clear sunset** (`sky.ts`, `daylight.ts`, `environment.ts`): the sky itself stays under the bloom's threshold
  (its brightness capped, its colour kept), so only the sun's small, crisp disc blooms, into a soft halo, instead of
  a haze over the whole view. The sky is centred on the camera, so the sun is seen exactly where its light comes
  from. Gold at the horizon, peach and pink about 10° up, blue overhead; the fog thins around sunset, so the city
  and the far shore stay sharp; the shaded sides of buildings take the blue sky's light and only the sides facing
  the sun are warm. Clouds are painted at twice the resolution with firmer puffs and a flat base, lit gold towards
  the sun and pink away from it, from below. Once the sun has set, its direct light goes and the afterglow stays.
- **The glitter path**: the low sun's glints on the rippled water (smoother water than before) make a bright path
  from the sun towards you. Each glint keeps its colour but is capped in brightness, so they stay sparkles instead of
  blooming into a white haze over the lake (the water's shader, `environment.ts`). It goes once the sun has set.
- **The far shore** is low-rise to the south-west, where the sun goes down over the water through the winter, so its
  disc stays in view as it sets (from about March to September it sets behind the taller towers further north).
- **No trees for now**: their drawing and `TREES` in `state.ts` are gone, so their planters no longer block the
  promenade and the streets. Benches and lamps stay; every route still passes (`tests/courtyard.cjs`).
- **The two houses**: lime plaster in colour, painted on the phone at 512 px and laid at its true size (a tile every
  1.3 m, so it stays crisp on any wall): warm terracotta sand for the Loft, sage for the Garage, over a darker base
  course. White corners and cornice under a roof edge; white window frames with glazing bars, dark glass by day and
  warm light after dark. The Loft has a teal door frame, doors (open, folded back inside), canopy and shutters, with
  window boxes; the Garage a mustard roller door, rolled up. Flowers stand by each door; porch lanterns light the
  wall and the ground after dark. Their names sit on the roof edge in a white frame, painted at twice the
  resolution. Walls, doorways and every coordinate in `state.ts` are unchanged: everything on a wall stays within
  .14 m of its face, inside the strip walking never enters, and canopies and lanterns are above head height.
- **Sharper**: Explore draws up to 2 pixels per point (it was 1.5). A phone that can't keep up (24 of 40 frames slower
  than 45 ms) steps down to 1.5, then to 1. Textures were already filtered anisotropically (up to 8×).
- **Data**: nothing stored, synced or requested changes; no new origins; everything is painted on the phone. The
  opening render is still about 105–110 draw calls and 70,000 triangles.

## The two of you, lit at night (2026-11-28, sixth request)

Problem: the characters weren't lit enough at night. After dark the people get their own light
(`people-light.ts`), added to their own materials only (a few lines in three.js's standard shader), so faces and
clothes read while the city stays dark: a soft warm key from the camera's side that wraps a little round the face, a
cool rim on the edges turned to the night sky behind them, and the warm light of the three lamps nearest to you
(plaza and street lamps, the porch lanterns, a light in each room's ceiling). It is diffuse light on the skin's own
colour and shape, never a glow; it fades in at dusk and is off by day. Nothing else
changes: no new data, origins or requests.

## The light follows the hour (2026-11-28, third request)

Goal: a fullscreen Explore with no white strip at the top, a badge instead of the two names across the
top, realistic rather than flashy lights, a real sky by the time of day with sunsets and birds, and a bigger map.

- **The sun** (`lib/courtyard/daylight.ts`): from the phone's local time and date only, at a fixed latitude of 20°
  (−25° when the time zone is in the southern hemisphere), with solar noon at 12:18 standard time and summer time
  taken into account. That puts sunsets within minutes of real ones across most of a time zone (about 17:45 in
  southern India in late November). **No location is read**, and nothing about the time is stored or sent.
- **The sky** (`sky.ts`): a dome coloured by the sun's height (blue by day, gold and pink at sunset, a city's navy
  at night, never black), the sun's disc and glow, a warm band along the horizon around sunset, clouds lit by the
  hour, stars and the moon at night (the moon hangs low over the lake to the west). The dome alone becomes the
  reflections, so glass and water show this hour's sky; they are remade only when the sky's colours change.
- **The light**: the sun casts the shadows by day and the moon at night; the sky's own light fills them. Windows
  light up after sunset (about half of them, warm or cool, some with blinds down), shop fronts glow, street lamps and
  their pools come on, billboards light from inside. Neon is a night accent only (the train's edge, a line along the
  plaza, the loft and garage), and the bloom is close to none by day and soft at night. A soft light travels with
  the camera after dark, so the two of you stay visible.
- **Birds** (`birds.ts`): pigeons looping over the plaza, gulls over the lake and a far flock beyond it, by day and
  at sunset only. One instanced mesh; the wings beat in the vertex shader.
- **The lake**: rippled water that catches the sun (the ripples drift slowly), a seawall, a glass railing, a far
  shore about 300 m away with its own skyline (hazy by day, lit windows at night).
- **Full screen**: the city runs under the status bar and under the bar at the bottom. Home's header gives way to a
  badge with your own profile photos (the ones set in Settings; your initial on your colour if there is none), both
  first names and whether your partner is here; the way out (×) is top right. No place or clock panel sits on
  the city (a hidden status tells screen readers where you are). The doors (Task patch, Moments, camera, photos) sit above the bar, the
  stick and actions above them; in landscape the doors stack above the stick so the middle stays clear.
- **The status bar**: the manifest requests fullscreen. While Explore is in front, both the actual document edge
  and theme colour take the rendered sky tint (exposure, vignette, ACES tone mapping); leaving Explore or covering
  it restores the ordinary theme. Some iOS builds reserve or blur this OS-owned area even with the fullscreen
  request: then iOS paints its own bar from the plain background of the first fixed element at the top (`#app`), which
  is the sky's colour while Explore is in front. Test 21 checks that element at the top centre, in Explore and after
  leaving. See `docs/iphone-validation.md` for the physical-device check.

### Staying alive, then resting

The city draws while something moves, then for **30 seconds after your last touch** at about 30 frames a second,
so birds, clouds, the train and the water go on living; then it rests and draws nothing
(`data-ambient` on the canvas says which). Once a minute it draws a single frame to follow the sun. With Reduce
Motion there is no ambient time, the birds are hidden and nothing drifts. Behind another screen, in the background
or off screen, nothing draws at all, as before.

### The bigger map and what it means for data

`state.ts` documents the walkable regions (since 2026-11-29, "The waterfront" above): the plaza, the street to the
water, the promenade, the bank path, the railway street, and the south and east walks, each overlapping the next
a little so their seams are never a gap; benches, lamp posts and the railway's piers are obstacles. A walk from any
landmark to any other finishes within 90 seconds at walking pace (`tests/courtyard.cjs`).

Presence is unchanged: the same encrypted pose, the same fields and bounds checks (`cleanPose` uses `walkable()`).
A pose on the promenade is simply a new position. A phone still on the previous version rejects such a pose as out of
bounds and shows its partner resting on the bench until they walk back onto the plaza; the app updates both phones
on their next launch. No storage keys, records, network origins or requests were added; the textures are painted
on the phone.

### Cost

The opening phone-sized Chromium render is about 85–120 draw calls (including the post-processing passes) and
70,000 triangles, plus the two of you. The shadow map is drawn once and again only when the
sun or moon has moved half a degree; the reflections only when the sky's colours change.

## Running (2026-11-28, seventh request)

A **Run** toggle sits just above the stick (beside it in landscape): with it on, the stick, the arrow keys and every
route (Walk to, Find, the bench) run at 4.5 m/s (3 m/s before 2026-11-29) instead of walking at 1.45. Pushing the stick past its edge also runs,
for as long as the finger stays out there (its ring brightens), and so does holding Shift with the keys. The run is
real motion capture (Rocketbox, MIT: `m_run_neutral_01`, `f_run_neutral_01`, made with
`scripts/people/motions_blender.py` into `public/people/motion/<f|m>_run.json`), played at the speed it was
recorded for, so the feet don't slide; walking and running blend into each other. Collision is unchanged (0.1 m
steps). Your partner sees you run: the pose carries an optional `pace: 'run'` (`docs/courtyard.md`, "Running"); a
phone on an older version simply shows you walking. Offline without the run file, running plays the walk, faster.

## Sitting together, and reactions as they were recorded (2026-11-28, eighth request)

- **Sitting together**: the two places on the plaza bench are now hip to hip (0.46 m apart), with your backs to the
  backrest, and you can sit on the two benches by the lake too (walk up to one, then **Sit together**). Sitting is a
  recorded sitting movement (Rocketbox, MIT: `m_sit_chair_breathe_01`, `f_sit_chair_breathe_01`, breathing, hands
  resting on the thighs), feet on the ground; a body whose recording sat on a higher chair is lowered onto the seat,
  so there is no gap under you. The benches' seats are at the height people sit at (0.495 m, the plaza bench was
  lowered to match the lake ones). Sitting side by side you turn your heads to each other and lean in a little.
  Your partner sits beside you the same way, live or resting.
- **Wave, clap and cheer** now play at the speed they were recorded (they were squeezed into 1.3 s, two to five
  times too fast): a wave lasts 2.7 s, a clap 2.8 s, a cheer 3.2 s, the part of each recording where it happens. Only
  the body above the hips moves; the legs keep standing, so the feet stay where they are. They blend in and out
  (0.45 s), the hands really meet on each clap (the hands are brought together when the recording brings them close,
  palms touching), you turn your head to your partner if they are near, and the smile comes with it.

## Together, and more reactions (2026-11-28, ninth request)

**React** opens a small grid of pictures and names, in two parts. **You**: wave, clap, cheer, blow a kiss, heart
hands, laugh, dance, thumbs up, shy. **With your partner** (when they are here, live and near you; dimmed otherwise):
give a rose, hug, high five, hold hands, slow dance, and at night by the lake, look at the stars. Laughing and
dancing are recordings (Rocketbox, MIT: `*_gestic_laugh_loud`, the existing dance); the others are drawn on the body:
the hands placed by IK, the spine and head turned, the smile eased in and out.

- **Together**: you face your partner (or the lake, to look at the stars); their phone moves them to where the action
  needs them (facing you, or beside you) and plays their part, so you both see it. A **rose** is made on the phone
  (stem, leaves, petals; it reads by lamplight): you take it out and hold it out, they reach for it and smile, and
  they hold it for about a minute. A **hug** puts your arms round their shoulders and theirs round your waist. A
  **high five** meets above your heads. **Hold hands** stands you side by side, the nearest hands held. A **slow dance**
  puts your hands on their waist and theirs on your shoulders, swaying. To **look at the stars** you both lie back on
  the deck side by side and the camera turns up to the real stars over the lake; now and then a shooting star crosses
  the sky (none with Reduce Motion). Tap it again, or move, to get up.
- An older version on your partner's phone shows a plain wave for anything it doesn't know. Nothing is stored or
  sent beyond the existing pose (`docs/courtyard.md`, "Together").

## Two Moments pillars (2026-11-28, tenth request)

The photo kiosk is now two pillars on the east side of the plaza, apart from each other (2 m), one each: in your own
colour (from Settings), your first name on top and your latest Moment on its face (the same photo as before: only
the latest of each of you, `o:a`/`o:b`). Walk up to yours and **Take a Moment** opens the camera to take one and send
it; at your partner's, **See Deiva's Moment** opens Moments. They are obstacles like the lamps (0.6 m round), with a
place to stand in front of each; every route still passes (`tests/courtyard.cjs`). Names are drawn on the phone,
from the same checked people records; nothing new is stored or sent.

## Physical iPhone checklist

1. Open **Home → Explore our place**: the city fills the screen, the status bar shows the sky's colour (not white),
   and the badge shows both your names and your own profile photos (or initials). Leave with × and the status bar
   is the app's colour again.
2. At midday the city is daylit, signs read as printed signs, nothing glows. Around sunset (or set the phone's
   clock) the sky turns gold and pink, windows begin to light; at night the windows, street lamps and moon are lit
   and the two of you are still visible.
3. **Walk to → Lakeside**, turn towards the water: ripples, the far shore, birds by day; at sunset the sun over the
   water. Walk the south and east streets back to the plaza.
4. Stop touching for half a minute: birds and the train stop, the phone stays cool. Touch again: they carry on.
5. With Reduce Motion on, nothing drifts and there are no birds.
6. The Loft (Journal desk), the Garage (workbench), the bench, Moments, Chat, reactions and the avatar close-up work
   as before, in portrait and landscape.
7. Around sunset (about 17:15 to 17:50 in late November in India, or set the phone's clock), at **Lakeside** turn
   towards the sun: a small sharp sun with a soft glow over the low far shore, gold, then peach and pink, then blue
   up the sky, a glitter path on the water and a sharp far shore; once it has set, the path goes and the afterglow
   stays. No haze over the city or the two of you.
8. From the plaza, look at the Loft and the Garage: coloured plaster, white trims, the teal door and shutters, the
   mustard roller door, flowers and readable names; after dark, warm windows and porch lights. Walking along their
   fronts and through the doors works as before.
9. Tap **Run**, then walk with the stick: you run, the feet keep pace with the ground, and Walk to runs too. Tap it
   again to walk. Push the stick past its edge to run without the toggle. Your partner's phone shows you running.

## Earlier versions

- **Neon city** (first request): a night plaza with an illuminated fountain, towers, a photo kiosk and the train.
- **Sharper neon city** (second request): post-processing (multisampled half-float frames, bloom, vignette), a
  violet sky, neon towers and holograms, your partner's name plate and three residents (a dancer and a fan at the
  night kitchen, a photographer, now at the lake railing). The finish and the name plate remain (the residents were removed on
  2026-11-29);
  the violet sky, holograms, sky cars and corner neon were replaced by the light of the hour.

## Optional sound

One opt-in Sounds toggle lives in Explore options. Quiet local wind/water and distance-driven
walk/run footsteps pause with covered/hidden scenes and stop on exit. No downloads, saved settings,
presence changes or extra city-overlay controls. See `courtyard.md`, “Optional local sound”.

## Partner collision

Movement and routes now account for the other supplied GLB, including its running-foot envelope.
Find stops on reachable ground outside the combined radii and faces the partner. Rendered peer
interpolation has its own separation guard; received poses remain unchanged. The measurement,
wall sliding, bounded recovery and no-space behaviour are documented in `courtyard.md`, “Partner
collision — local geometry”. No environment, character appearance, movement speeds or controls change.
