# Twodo design specification

Read this before any visual change. It is a specification, not inspiration: if an implementation conflicts with it,
change the implementation or change this file in the same PR and say why.

Twodo is a small shared place that belongs to two people. It should feel personal, expressive and playful, and it
must stay predictable: the important actions (open the chat, add a to-do, tick something off) are always obvious.

Tokens live in `src/styles/01-tokens.css` (and the "Twodo look" overrides in `21-refinements.css`). JavaScript
animations read the same values from `src/lib/motion.ts`. Never hard-code a colour, duration, easing or layer number
that has a token.

## Character preview lifetime

A preview that finishes loading after its screen is covered must remain paused. Failed or cancelled
loads release their instance resources; delayed outfit loads cannot revive a removed preview.
This maintenance preserves the supplied characters, outfits and existing visual design.

## Current refinement — uncluttered streets

Explore becomes a roaming streetscape. Remove the interactive Loft/Garage, fountain, Moments pillars,
world task/photo shortcuts and the permanent tab dock. Keep app features in the normal app. The HUD
has a back button, compact partner status and one More menu; actions appear only when needed. A
floating thumb control appears under the left thumb only while dragging. Edge Back retains ownership.
Use full-size, uniformly scaled supplied buildings on larger, fewer plots, with roughly 3 m storeys;
never squeeze them into old miniature lots. A marked two-lane street and signalized crossings replace
the central obstacles. Taller lamps cast actual warm light onto pavement and people; night ambience
keeps facades readable without turning the sky into daytime. Signals change discretely with the clock,
including with Reduce Motion; decorative motion still stops. No new assets or presence fields.

Follow-up PRs: consistent edge-to-edge app surfaces (safe content insets, no keyboard geometry changes),
then a single quiet Home identity/control and grouped Settings without duplicate controls. Main navigation
architecture, data, privacy and core features remain intact.

## 1. Principles

1. **Two people, two colours.** Everything that belongs to one of you carries that person's colour. Everything
   shared carries both.
2. **Soft and rounded.** Flat pages, rows that sit on the page, soft tinted circles for icons, rounded titles.
3. **One clear action per moment.** Playfulness lives in reactions and details, never in the way of an action.
4. **Touch first.** Everything responds on touch-down, follows the finger, and finishes from where the finger left it.
5. **Calm by default.** Nothing moves unless someone caused it or something arrived.

## 2. Colour

### Roles

| Role | Token | Use |
| --- | --- | --- |
| Page | `--bg` | Every screen's background (light `#FAF8FB`, dark `#0D0C10`) |
| Raised surface | `--bg2` | Cards, pills, the message box, sheets (`--sheet`) |
| Sunken surface | `--bg3`, `--fill`, `--fill2` | Inputs, segmented controls, pressed states |
| Text | `--label` | Body text and titles |
| Secondary text | `--label2` | Sub-titles, timestamps, notes (never below 12 px; must pass 4.5:1, see Known gaps) |
| Disabled / hints | `--label3` | Placeholders and disabled icons only, never information |
| Lines | `--sep` | Hairlines; prefer space over lines |
| Yours | `--me-c` (and `--me-ink` for text on it) | Your bubbles, your avatar ring, your assignee mark, primary buttons |
| Your partner's | `--pt-c` | Their bubbles (as a tint), their avatar ring, their assignee mark, the "New messages" line |
| Shared | `--me-c` and `--pt-c` together | The heart between you, "seen" hearts, tasks for both, celebrations |
| Danger | `--c-red` | Delete, failed sends, errors. Nothing else is red |

### People

Each person picks one colour from the palette of twelve (`--c-blue` … `--c-gray`; dusty pastels with a lighter set
for dark mode). `--me-c` and `--pt-c` are set from those choices, so every rule above works for any pair.

- A person's colour never carries meaning alone: an assignee mark also shows the initial, a bubble also sits on its side.
- When both people chose the same colour the app still works; side, initials and names tell them apart.
- Shared things use a gradient or two overlapping shapes in both colours, never a third "couple" colour.

### Contrast

- Text: at least 4.5:1 against what is behind it, for every palette pair, in light and dark.
- Large text (24 px, or 19 px bold) and essential icons: at least 3:1.
- A tint is made with `color-mix()` from the person's colour and a surface or `--label`, then checked across the
  whole palette in a test (see tests 7 and 10), not by eye.

## 3. Type

| Style | Face | Size / line | Weight | Use |
| --- | --- | --- | --- | --- |
| Large title | `--round` | 28–34 (scales with width) / 1.2 | 700 | The title of a root screen |
| Title | `--round` | 20 / 25 | 700 | Section headers and sheet titles (navigation titles: 17, weight 600) |
| Body | system | 17 / 22 | 400 | Messages, task titles, cells |
| Callout | system | 15 / 20 | 400–600 | Buttons in rows, pill labels |
| Footnote | system | 13 / 18 | 400 | Notes under groups, sub-titles |
| Caption | system | 12 / 16 | 500–600 | Timestamps, the "New messages" line, badges |

- The system face is the device's own (`-apple-system`, `system-ui`). The rounded face is `ui-rounded`, with the
  system face as fallback. No web fonts.
- Nothing readable is smaller than 12 px. Anything a person must read to act is at least 15 px.
- Text fields are at least 16 px so iOS does not zoom the page.
- Numbers that change (timers, counts) use `font-variant-numeric: tabular-nums`.

## 4. Space, shape, surface

- **Spacing** steps: 4, 8, 12, 16, 20, 24, 32. Page side margin 16; text inside a row starts at 20.
- **Touch targets**: at least 44 × 44, with 8 between neighbours. Primary actions sit in the lower half of the screen.
- **Corners**: rows 14 · groups 12 · buttons 16 · cards 20 · bubbles 21 · sheets 28 (top corners) · pills and avatars
  fully round. Nested corners get smaller towards the inside.
- **Surfaces**: three levels, no more.
  - 0, the page: `--bg`, no shadow.
  - 1, resting on the page: cards and pills, `--bg2` with `--shadow`.
  - 2, floating: sheets, menus, the island, dialogs. A dimmed backdrop, not a heavier shadow, separates them.
- **Blur**: only the navigation bar of ordinary screens. Never on anything that moves, never over anything that
  keeps animating (`31-native-surfaces.css` enforces the allowlist).
- **Layers**: the `--z-*` scale, bottom to top: header, bar, sheet, menu, overlay, gate, fx, alert, island, splash.

## 5. Components

- **Buttons.** One primary button per screen, filled with your colour, label in `--me-ink`, which must pass 4.5:1 on
  every palette colour (a dark ink does; white does not, see Known gaps). Secondary buttons are
  tinted or plain text in the accent. Destructive buttons are red text until the confirming step. A button's label
  says what happens ("Add partner", not "OK"). Icon-only buttons have an `aria-label`.
- **Task rows.** Checkbox on the left (44 × 44 hit area), title, then quiet metadata: due date, list, assignee mark.
  Done rows fade and strike through; they never jump. Swipe actions are a shortcut, never the only way: every action
  is also in the row's menu or the task sheet.
- **Message bubbles.** Yours on the right in your colour with a blush of your partner's at the tail edge; theirs on
  the left as a tint of their colour. Crisp heart tail on the last bubble of a group. One heart = delivered, two
  overlapping hearts in both colours = seen. Text on bubbles keeps 4.5:1 for every pair.
- **Separators in the chat.** Day and time pills are centred and quiet. The "New messages" line is a caption between
  two hairlines in your partner's colour.
- **Sheets.** Rise from the bottom, rounded top, a grabber, a title bar with at most one action on each side. Drag
  down from the header (or right anywhere) to close. A sheet never opens another full sheet on top of itself;
  sub-pages replace the content and have a back button.
- **Menus.** Open from the thing that was pressed, above the sheet layer. At most seven items; destructive last.
- **The island.** One short line, an optional second line, at most one button. It never takes focus, never covers a
  focused field, and leaves by itself.
- **Home.** Since 2026-11-18, the same as the iPhone app: your picture (Settings, with a dot
  for an update or a sync problem) and name with "with Deiva", your partner's chip on the right (their portrait, a
  count of what's new, never a message's text; it opens your chat). A big rounded "Hello, name!" and, under it, what
  today holds in your character's voice (tap the line for the next thing). Then **one card** (2026-11-18: "just one
  card is enough"): Today, a wide wash of yellow into orange with a dark *Today* badge, how many to-dos are left in big
  rounded capitals and the next one with a time, and a sun in a soft circle. Tap it to open Today. It counts your to-dos and the shared ones only (2026-11-23): under your name, for both of you,
  or made by you for no one; your partner's own are left out, and Today opens on the same (its *All* shows theirs). **Above it, the two
  of you** (2026-11-25, moving off the card): realistic 3D people, full height, standing
  free on Home's background with a soft shadow at your feet, yours on the left; they move by motion capture (look
  around, stretch, walk somewhere and turn back, turn to each other and wave). A sideways drag on one of you turns
  them all the way round; a tap and they wave. `docs/characters.md`, "Moving". Below, **Moments with Deiva** (2026-11-25, in place of reactions,
  one-tap photo sharing): her latest photo, big and rounded like a photo on
  the fridge, with her picture, when and the caption on dark glass strips (the dock's colour). Under it a row: your
  own last one (ringed in your colour, once you have shared one), a big shutter in the middle (a ring in `--label`
  around your colour) and your photo library. The shutter opens the camera in one tap; you see the picture once with
  an optional caption and *Send to Deiva*. It reaches her Home within seconds (a line on her island) or as a
  notification. Tapping a photo opens the moments sheet: everything the phone has seen, newest first; only your latest
  can be removed. With nothing yet, a dashed 16:9 card says where her moments will appear. `docs/moments.md`.
  Before pairing the card and the shutter lead to *Add partner*. Your character and role are changed from Settings. A floating dark bar at the bottom: Home, To-dos, Journal (a dot
  when your partner wrote today) and Chat (a count), with *Add a to-do* beside it in your colour; it steps aside while
  the task box is up. Ticking to-dos happens on Today. Nothing from a secret list, ever. `docs/characters.md`.
- **The week (planner).** A ribbon of seven day tiles stays under the title while you scroll; each tile's bar shows
  how full the day is in both of your colours, and a dot marks a busy day (six open to-dos or more). Goals are a short
  list of three at most, ticked in the colour of whoever ticked them. The look back (from Friday) shows what you did,
  never a score or a streak. Wide screens: seven columns.
- **The journal.** One page each per day, like the iPhone app (2026-11-18). A week strip under the title (the month,
  arrows, seven day tiles: the chosen day inverted, today ringed in your colour, a dot in each person's colour for who
  wrote, days to come shut) and a calendar sheet for older days (*Pick a day*, the same dots, *Go to today*). Below, a
  stage washed from your colour into your partner's with both characters (yours thinks until you write) and a *Today*
  or *Read only* badge, then a sheet over it with the day in big capitals and the two pages. Only today's page has a
  writing box (empty, no prompt) and *Post* (*Posted* once it is, *Update* after a change); earlier days say so with a
  lock. No hearts (2026-11-18: they looked clumsy on every page), prompts, weather, counts or private pages.
- **Routines** (2026-11-28, the owner's pick from five mockups). Every day, one punch card per routine: a ticket tinted
  with the routine's colour, a stub with its emoji, name and count, a perforation with a notch either side, and seven
  holes, Monday to Sunday. Today's hole has a solid ring; tapping it (or an earlier one this week) punches it in your
  colour with a small pop; days to come are faint and can't be punched. Your partner's punches are a dot in their
  colour under the hole; a routine only they keep shows their card, read-only. Every week, *Your week*: the quilt first
  (a patch per routine per day, split corner to corner, your half in your colour and theirs in theirs, a dashed stitch
  when you both kept it), then the receipt (a paper slip in the system monospace with each routine's days for each of
  you and a few totals). Counts of the week only, never a streak or a winner. `docs/routines.md`.
- **Text on a person's colour.** `--on-color` (`#1B1730`, at least 5.08:1 on all twelve colours in both themes) for
  labels on filled buttons and badges in a person's colour. New components use it instead of white `--me-ink`.
- **Launch and the first screen.** No app name is shown. Two hearts, one in each of your colours (yours on the
  left; blue and pink before there are two of you), drift in from either side, meet with a small spark and one
  heartbeat, then the caption: *Two souls, one space.* The sign-in and welcome pages use the same two hearts with the
  caption as their title. Transform and opacity only; with Reduce Motion the hearts are simply there.
- **Empty states.** One emoji or character, one sentence, one button. Friendly, never guilt.
- **Offline.** Say it once, quietly, where it matters ("Will send when you're back"). The app keeps working.
- **When something fails to draw.** Only that part is replaced, by a calm card: what couldn't load, that the
  to-dos and messages are saved, one line safe to screenshot (the error's type and what code failed, with anything quoted
  removed) and *Try again*. Home's bar, the top of Home and Back keep working. If everything fails, a plain
  page says the same with *Reload*. Never red, never the framework's blank error page.

### Courtyard preview — approved 2026-11-26

The owner approved a human-scale third-person 3D life-simulation direction, and live movement together online
with resting avatars offline. `docs/courtyard.md` specifies the first build and its separate encrypted presence
channel. A visible opt-in preview on Home keeps the existing Home available until physical iPhone validation.
The world has realistic human models, original plaster/wood/stone/foliage, a following camera, a thumbstick,
drag-to-look, Find partner, Sit/stand and Wave. Small world objects lead to the existing features; the header and
ordinary feature controls remain available without walking or WebGL. The preview adds no card-based dashboard.
Natural environment materials use dedicated `--world-*` tokens; UI uses existing text, surface and motion tokens.
No blurred layers over the moving world. Use one renderer and stop at rest/coverage/hide; release its resources.
Reduced Motion removes gait, reactions and camera easing, retaining explicit movement and direct look controls.
The target image is art direction; it is not a promise of photorealism or a measured iPhone frame rate.

The villa and garage use walkable doorways and solid walls. Inside, the camera comes closer and the occupied
roof is hidden to keep the player in view. The living room desk opens Journal and the workbench opens the task
patch. Walk to offers the same destinations without using the stick. The avatar close-up frames the head bone
with a soft fill light. Wave, Clap and Cheer play once and have a brief text cue on the sending phone.

For Explore's first facial geometry prototypes, keep the existing rig, skin tone, hair and clothing of the
selected characters. Refine the eyelids, lips and cheeks and use small, distinct smiles during Wave, Clap
and Cheer. The smile fades back to neutral with the gesture. Reduce Motion holds the neutral face. Use the
selected original model if the prototype cannot load and give a person's imported avatar priority.

### Supplied building exteriors — 2026-11-29

Use only the four owner-supplied Meshy building meshes for building exteriors, including the skyline.
Keep their blue glazing, warm timber, light plaster and roof colours from the supplied texture atlases.
No legacy procedural towers, cottages, facade textures or billboard-mounted building fronts remain.
Use shared local materials/geometry, two distance levels and bounded texture resolutions; keep them out
of the initial offline shell. Preserve the plaza, streets, water, railway, furniture and feature controls.

Loft and Garage retain their collision-tested rooms and destinations. Their supplied shells have a
matched ground-floor doorway and hide while occupied, revealing the functional interior. Refresh
shadows when changing rooms. No character, outfit or animation design changes belong to this work.
Browser captures are required in portrait and landscape; physical iPhone performance remains a separate check.

Every side of every building is finished: no blank walls, melted windows, inside-out shading or atlas seams
(2026-12-01). Repairs reuse each model's own windows, posts and plaster and its own texture atlas; nothing is painted or
invented. Buildings stand on stone aprons or planted courtyards, never on raw road tar, and face the street or the lake.

### Explore at night — approved 2026-11-28

The user chose a neon city for Explore. The first view is a pedestrian plaza framed by layered towers, warm
storefronts, an illuminated fountain and an elevated train. Dark blue surfaces carry cyan wayfinding, with
amber indoors and a few magenta accents. Use original signs and geometric light reflections. Keep the plaza,
loft, garage, bench and photo display easy to find at human scale.

Keep the present walking footprint and room entrances so both phones can share virtual positions across
versions. The loft still opens Journal and the garage still opens the workbench task patch. Build the city
locally with batched geometry and static lighting. The train uses the existing render loop while it is awake.
The city rests behind other screens or when hidden, and the train stands still in Reduce Motion.

**Sharper, 2026-11-28 (second pass: nicer graphics, sharp edges and characters).** A violet night over the
city: a gradient sky with stars, a ringed planet and light streaks. Neon is brighter than white and blooms; signs
and lit windows glow; tower edges carry neon strips; holograms float in front of towers; the street reflects the
neon. Your partner has a name plate in their colour. Since 2026-11-29 the city has no background people: only the
two of you walk in it. The heads-up display uses cut-corner, opaque panels with one neon edge, condensed
italic capitals, a pink *Find* and a neon stick; never blur over the city. Static shadows plus a few coloured lamps
and rim light replace "static lighting only"; rendering still happens only while something moves.
`docs/explore-city.md`, "Sharper neon city".

**By the hour, 2026-11-28 (third request: full screen, a badge, realistic light, a real sky, a bigger map).** This
replaces the violet night and most of the neon above. Explore requests full screen: the city runs to the edges allowed by iOS.
If iOS reserves the status bar, the actual page edge takes the colour of the rendered sky as a fallback,
rather than the app's light background. A bounded physical-screen gap may extend the foreground city scenery
only at rest on installed iOS; the bottom controls keep their original visible-viewport clearance.
True under-bar rendering must be verified on the target iPhone. Home's header steps aside for a **couple badge** (your own two profile photos overlapping, or your initials on your colours; both
first names, a green dot and "… is here" when your partner is live), and the way out is a round × top right.
There is no place or clock panel: the city itself shows where you are and the hour (screen readers hear the place).
The city is laid out as a walk: the plaza's gate, the street to the water under the railway, the promenade and the
running inlet, and the bank path back (`docs/explore-city.md`, "The waterfront"). On a route the camera comes round
behind you. The light follows the phone's clock:
blue days with soft shadows, gold and pink sunsets, a navy night with stars, the moon, lit windows and street lamps.
Surfaces are real materials (glass, concrete, charcoal, granite, wood, water); signs are charcoal with one coloured
bar and white letters. Neon is a night accent only and bloom stays subtle. Birds fly by day and at sunset. Panels
are calm: rounded (14 px; the badge and × are pills), a dark translucent fill with a hairline edge, the app's
rounded type in sentence case, a white *Find* and a white stick knob; still never blur over the city. The city
stays awake for 30 seconds after the last touch, then rests; with Reduce Motion nothing drifts and there are no
birds. `docs/explore-city.md`, "The light follows the hour".
A **Run** toggle (a calm pill, white when on) sits just above the stick; pushing the stick past its edge also runs
(its ring brightens). `docs/explore-city.md`, "Running".
Sitting together is hip to hip on the bench, heads turned to each other and leaning in a little; reactions play at
their recorded speed, the hands meet on a clap and the head turns to your partner. `docs/explore-city.md`,
"Sitting together".
The reactions picker is a compact grid of small pictures (emoji, as text) and names, 44 pt or more, in two parts (you;
with your partner, dimmed until they are near); an opaque panel, never a blur. `docs/explore-city.md`, "Together".
Moments are two pillars, one each, in your own colour with your first name and your latest photo.
`docs/explore-city.md`, "Two Moments pillars".

**Waterfront clouds.** Use a varied lower bank and a thinner distant layer. At noon,
keep soft grey undersides and bright edges. At sunset, let the sunlight warm the clouds
while preserving their shaded shapes and the clear horizon. Cloud drift follows Explore's
existing rendering pause and Reduce Motion.

**Clear sunset and two coloured houses, 2026-11-28 (fourth request).** Sunsets are clear, never hazy: a small crisp
sun with a soft halo (only the sun blooms; the sky stays under the bloom's threshold), gold at the horizon, peach and
pink above it, blue overhead, a glitter path on the lake and clouds lit gold and pink from below; only the sides
facing the sun turn warm. No trees for now. The Loft and the Garage are two little houses in coloured lime plaster:
warm terracotta sand with teal (door, canopy, shutters) and sage with a mustard roller door, with white corners,
window frames and cornice, a darker roof edge, flowers by the doors, warm windows and porch lanterns after dark, and
their names on the roof edge in a white frame. Their colours are `--world-*` tokens in `51-real-city.css`. Explore
draws at up to 2 pixels per point, stepping down to 1.5 and then 1 on a phone that can't keep up.
`docs/explore-city.md`, "A clear sunset, no trees, and two little houses".

**The real moon and stars, 2026-11-28 (fifth request).** The sun and the moon are each one crisp disc with one
smooth glow, never a ring or a second round, drawn at twice their true size. The moon is the real one: its phase,
place and the side it is lit from follow the date and the hour; its face shows the real maria and bright craters;
it is pale by day and warmer near the horizon. The night sky shows the real bright stars, a few of them coloured,
fewer over the city than over the lake. `docs/explore-city.md`, "The real moon and stars".

## 6. Characters

Use only the two owner-supplied Meshy GLBs in the PWA. Preserve the model appearance,
textures, clothing and proportions. Stationary characters hold the supplied original pose.
Only the embedded walking and running clips animate. Reduce Motion uses the original pose.
Character loads report status and have no substitute character drawing. Profile photos and
conversation role copy continue through the existing profile controls.

## 7. Motion

| Token | Value | Use |
| --- | --- | --- |
| `--dur-quick` | 160 ms | Presses, toggles, small fades |
| `--dur-standard` | 280 ms | Most state changes, rows sliding into place |
| `--dur-page` | 420 ms | Screens, menus, a cancelled swipe returning |
| `--dur-sheet` | 520 ms | Sheets rising |
| `--ease-out` | settle | Something finishing where the finger sent it |
| `--ease-ios` | screens and sheets | Push, pop, open |
| `--ease-spring` | small overshoot | Returning after a cancelled drag |
| `--ease-bounce` | pop | Small things only: a heart, a badge, a checkmark |

- Animate `transform` and `opacity` only.
- A press shows within one frame of touch-down. A dragged layer follows the finger 1:1, and the release animation
  continues from the dragged position.
- One entrance budget per screen: at most six items animate in, and never a group together with its children.
- Related things move together with one duration and easing. Unrelated state changes never replay a list.
- Gesture movement never goes through React renders.
- Playful means brief: a micro-interaction is under 600 ms, a celebration under 1.5 s, and neither blocks the next tap.
- **Reduce Motion**: movement becomes a fade of `--dur-standard`; no overshoot, no parallax, no confetti, no
  character reactions. Everything still works and still gives feedback.

## 8. Layout across sizes

- **Phone** (under 700 px wide): one column. Primary actions within thumb reach. Nothing important in the top 90 px
  besides the header. The board keeps its two columns down to 320 px; the message button takes the wider share so a
  name fits.
- **The board on wider screens:** at most 560 px wide and centred; its two buttons are at most 260 px each.
- **Tablet** (from 700 px): content column up to 820 px; where useful, a second column (the chat beside to-dos).
- **Desktop** (from 900 px, and framed on a desk background from 1241 px): sheets become centred dialogs, panels have
  comfortable widths (chat 420–560, lists 360–480), every action is reachable by keyboard, focus and hover are visible.
- 700, 900 and 1241 px are the breakpoints in the code today. New components adapt to their own container
  (container queries) and to their content, not to device names.
- Full-screen layers are sized with `inset: 0` or the measured `--vvh` / `--vvt`, never viewport units. Fixed
  elements respect `env(safe-area-inset-*)` on all four sides.

## 9. Accessibility

- Touch targets at least 44 × 44. Nothing depends on a hidden gesture alone.
- Contrast as in section 2. Meaning is never carried by colour alone.
- Every control has a name; toasts use `role="status"`; separators use `role="separator"`.
- Keyboard: every action reachable, focus visible (`:focus-visible`), Escape closes the top layer.
- Reading order follows visual order. Decorative drawings are hidden from assistive technology.
- Reduce Motion and the phone's text size are respected; layouts survive 200% text without clipping an action.
- Sounds and haptics always accompany something visible and can be turned off in Settings.

## 10. Never

- A colour, duration, easing or layer number written by hand where a token exists.
- Text under 12 px, or grey text below 4.5:1.
- Red for anything that is not destructive or an error.
- A third colour standing for "the couple".
- An action that exists only as a swipe or long-press.
- Blur on a moving layer, or animated scenery behind a blurred surface.
- Animating `width`, `height`, `top`, `left`, margins or anything that reflows.
- An animation that delays what the person asked for.
- A reload, a focus change or a keyboard closing that the person did not cause.
- Streaks, rankings, scores or anything that pressures.
- Anything from a secret list (content, titles, counts) outside that list: not on Home, not in a character's
  reaction, not in a notification, summary or export.
- A character, illustration or visual identity copied from another product.
- A statistics dashboard on Home.

## 11. Consistency checklist

Before shipping a visual change:

1. Does every colour, duration, easing and layer come from a token?
2. Whose is it? Does it carry the right person's colour, or both if shared?
3. Is the main action obvious without knowing a gesture, and within thumb reach?
4. Does text pass 4.5:1 for every palette pair in light and dark (checked in a test)?
5. Are all touch targets at least 44 × 44?
6. Does it only animate `transform` and `opacity`, and does it respect Reduce Motion?
7. Does it hold its layout with the keyboard open, in landscape, and at large text?
8. Are the empty, busy and offline states designed?
9. Is anything from a secret list visible that should not be?
10. Would a person understand it the first time, with no explanation?

## 12. The app (React Native, `mobile/`)

The same Twodo, drawn natively. Everything above applies; this is what is specific to the app
(`docs/architecture.md`, section 5).

- **Tokens.** `mobile/src/ui/tokens.ts` holds the twelve colours (light and dark), the neutrals, the type styles, space,
  corners, three shadow levels and the motion (durations, curves, springs). Screens never write a colour; a test
  rejects one outside `src/ui`.
- **Type.** The system font for reading; the iPhone's rounded face (`ui-rounded`) for titles. Dynamic Type is on, with
  a cap per style so layouts hold.
- **People's colours.** Each colour gives a base, a soft tint, an ink (the colour as readable text) and the dark ink
  for text on it; the character's hoodie is shaded from it. All of them are checked for 4.5:1 in light and dark.
- **Characters.** Two original characters, female and male, in a soft 3D style: big eyes with highlights, rounded
  shapes, gradients lit from the top left. Each person picks a look, skin tone and hair colour; the hoodie is their
  colour. They replace the web app's six blob characters in the app.
- **Characters lead.** Every screen has a host character. A state lasts while it is true (thinking while your partner
  types, sleepy while they're away); a moment is a short reaction to something that happened (happy, wave, hop,
  cheer, love), at most one per character every few seconds, none with Reduce Motion. Only Views move, on the UI
  thread; the drawing never re-renders during a motion. Lists use still characters.
- **Home.** Your picture and name with your partner's chip (online dot, a count of new
  messages) at the top, a big "Hello", then a fanned stack of cards: Today, your partner, the journal, the week. Each
  card is a wash of two colours with a dark badge in small capitals, the characters in the middle and big rounded
  capitals in ink. Swipe the top card away or tap a dot to bring another up; cards waiting in the fan show only their
  edges. A card shows a count or a nudge, never what a message or a page says.
- **Tab bar.** A floating dark pill with four round buttons (Home, To-dos, Journal, Chat); the chosen one is a light
  circle with a dark icon. Screens leave room for it at the bottom.
- **Journal.** One page each per day. A week strip (the chosen day inverted, today ringed in your colour, a dot in each
  person's colour for who wrote, days to come empty and not choosable) and a calendar sheet for older days. Below, a
  stage washed from your colour into your partner's with both characters, and a sheet over it with the day in big
  capitals and the two pages. Only today's page has a writing box and a Save button; earlier days carry a "Read only"
  badge. A given heart is always the love pink (`LOVE`, 3:1 or more as an icon).
- **Washes.** Cards and big buttons go from a light mix of one colour into another (`cardGradient`); dark ink is checked
  at 4.5:1 on both ends for every pair of colours.
- **Launch.** The still splash is the launch colour; the two hearts fly in once the app runs, exactly as on the web.
- **Playground.** A screen with every component, character and mood, in light and dark: the place to judge the look
  on a real iPhone before a screen is built.

## 13. Known gaps

Places where the app does not yet meet this file. Fix them when touching the area; do not add new ones.

- **Secondary text is too light in the light theme.** `--label2` on `--bg` measures 3.4:1 (6.3:1 in dark). Target:
  a value at or above 4.5:1, such as `#66636D` (5.6:1 on the page, 5.2:1 on tinted surfaces), used in the home-screen
  mockups. Roadmap Phase 6; it changes the look of every screen slightly, so it needs a yes first.
- **Labels on filled buttons are too light.** White `--me-ink` on the twelve person colours measures 2.1–3.4:1.
  A dark ink (`#1B1730`, at least 5.1:1 on every colour) passes, and the board already uses it as `--on-color`
  (test 13 measures every piece of text on the board). The rest of the app: same phase, same yes needed.
- Eight styles use 11–11.5 px text (badges, the "me" tag, reaction counts, the status line under the name in the chat
  header). Target: 12 px. Roadmap Phase 6.
- Priority marks (`!`, `!!`, `!!!`) in task rows use the plain palette blue, orange and red: about 3:1 on a white row.
  Measured while building the planner (test 14 leaves task rows out of its own contrast check for this reason).
- A sheet header's text button (*Done*) is drawn in your colour: about 2.1:1 for mint or yellow in the light theme.
  Measured while building Moments (test 18 measures the moments sheet without its header for this reason).
- Complete, pin and delete on a task are easiest to find by swiping or holding. Roadmap item 8.
- Phone layouts are stretched on tablets in several screens. Roadmap item 10.

## Installed-iOS ordinary screen extent
At rest To-dos, Chat and Journal use the same bounded physical-screen extension as Explore, with extra bottom clearance so controls remain inside the measured viewport. No extension during keyboard use, focus or zoom. OS-owned chrome may still clip the surface; confirm on the target iPhone.

## Home profile identity correction
The two named Home header controls use the saved profile photos (initials when absent), not rendered character portraits. Keep their names, actions and unread badge. The animated characters in the Home stage and Explore remain unchanged.

### Explore audio

Sound is optional, off on entry, enabled by a deliberate tap in the existing options menu. Use quiet
wind/water ambience and restrained distance-driven footsteps; keep idle and blocked feet silent.
Pause with Explore coverage, keyboard, visibility and viewport state. Audio adds no persistent
screen controls, automatic music or visual motion; Reduce Motion users may opt in independently.

### Explore personal space

Use the supplied GLBs' measured animated footprints, not a guessed shoulder width. Touch movement
slides along a partner rather than crossing them; Find approaches and faces them at a safe stand-off.
Keep collision recovery bounded and on walkable ground. Protect the interpolated drawing too, including
Reduce Motion snaps, while leaving validated presence targets intact. No extra collision UI is needed.
