# Start here: where Twodo stands and how to continue

For the next agent (Claude, Codex or anyone) picking this up, possibly mid-task. Read this first, then
`AGENTS.md`. **Update this file at the end of every working session** so the next one can continue.

Last updated: 2026-11-28 (Explore bottom viewport follow-up).

## Current session: Explore's badge and status bar check (2026-11-28, Claude)

- Asked for: the badge with our own DPs instead of avatar faces, and a test for the status bar fix. Built on
  `feat/explore-badge-photos` (from `7b6a2db`): the badge uses `Avatar` (your profile photo, synced encrypted and
  checked by `cleanPerson`, or your initial on your colour). Test 21 now checks the first fixed element at the top
  centre (what iOS 26.1+ paints its bar from) has the sky's colour in Explore and the app's after leaving, and that the
  badge shows photos or initials. `docs/iphone-validation.md` no longer names another app or its repository (the
  owner asked that nothing of it be in the repo).
- No full-width strip was added at the top: #50 already gives html, body and `#app` the sky's colour. If the bar is
  still white on the iPhone, a fixed strip (12 px or more, plain sky colour, taking taps) is the next step.

## Earlier session: Explore bottom viewport (2026-11-28)

- #50 merged and Pages deployed successfully; owner freshly installed and reports a white bottom strip.
- Reference city measures physical screen size to extend scenery past the short viewport. This branch computes
  a bounded gap (1–100 CSS px, matching screen width, no zoom/keyboard, installed iOS only) and extends only
  foreground Explore, compensating bottom safe area so the HUD stays in the original visible viewport.
- WebKit 313800/301994 also describe a system-owned gap CSS cannot reach; this is a scoped attempt, not a guarantee.
  No change to the manifest, storage, sync, encryption, CSP or ordinary screen layout. Test 21 now simulates
  a 62px gap and checks canvas/dock dimensions and restoration. Full build/typecheck/browser and real iPhone checks
  have not been run here; draft until validated. Do not clear production app storage.

## Current session: Explore's clear sunset and two houses (2026-11-28, Claude)

- Asked for: a clear sunset, no trees for now, and the Loft and Garage crisp and colourful. Built on
  `feat/explore-city-art` (from `7b6a2db`); one topic, separate from the badge PR. `sky.ts` caps the sky under the
  bloom threshold (only the sun's small disc blooms) and follows the camera; `daylight.ts` has a middle band (peach and
  pink at sunset); `environment.ts` caps the sun's glints on the water (they make the glitter path without a haze),
  fades the sun's direct light once it sets, lowers the far shore to the south-west, keeps the sky centred on the
  camera (`follow(eye)` from `scene.ts`), and builds the two houses (`paintStucco` in
  `city-art.ts`, tokens in `51-real-city.css`). `TREES` is gone from `state.ts`. `scene.ts` draws up to 2 pixels per
  point, stepping down to 1.5 then 1. Details: `docs/explore-city.md`, "A clear sunset, no trees, and two little houses".
- Checked at 17:15, 17:35 and 17:50 India time with Playwright's clock (facing the sun at Lakeside), and the houses
  at noon and 19:30. The sun sets over the low-rise part of the far shore only from about October to February; the
  rest of the year it sets behind towers (by design, noted in the doc). Not checked on a physical iPhone.
- Bloom passes whole colours above luminance 1.05: anything very bright over a large area (the sky near the sun, the
  sun's glints on water) turns into a haze, so those stay capped. A NaN anywhere in the frame spreads through the
  bloom and blanks it (seen once during this work): `ease()` in `environment.ts` never returns NaN.

## Current session: running in Explore (2026-11-28, Claude)

- Step 3 of the owner's seven-step plan. On `feat/explore-run` (from `f8d1829`): the run clips (Rocketbox
  `m_run_neutral_01`, `f_run_neutral_01`, converted with `scripts/people/motions_blender.py`, Blender 4; a sparse clone
  of the Rocketbox repository was at `/tmp/rb/repo`), `actor.ts` (`ActorMode` adds `run`; without the file the walk
  plays faster), `scene.ts` (`run(on)`, `input(x, y, sprint)`, 3 m/s, `pace` in the pose and `data-pace` /
  `data-peer-pace` on the canvas), `state.ts` (`pace` in `cleanPose`, `WALK_SPEED`/`RUN_SPEED`), `presence.ts`, the
  toggle in `CourtyardHome.tsx` + `54-explore-run.css`. Data decision in `docs/courtyard.md` ("Running"). Test 21
  checks the toggle and that the partner sees the run.
- Not this PR, noted for later: `public/sw.js` caches only the `f07`/`m17` Explore faces offline, not the couple
  looks' (`f15`, `m18`) added in #53.

## Current session: Explore portrait fullscreen (2026-11-28)

- Follow-up to #49: owner showed a fullscreen Home Screen city reference and requested its approach for Twodo.
  Branch `fix/ios-explore-fullscreen` requests manifest fullscreen, recognizes installed fullscreen mode,
  keeps fixed-inset/VisualViewport sizing, and paints the actual document edge with the validated city sky
  tint only while Explore is foregrounded. No storage, sync, encryption, CSP, dependencies or origin changes.
- The manifest no longer locks orientation; check Android installed mode as well as iPhone. Test 21 now checks
  manifest display, actual CSS edge colour and restoration. Physical iOS chrome is not covered by Chromium.
- Build/typecheck/E2E were not run: the execution environment could not resolve GitHub to clone the source.
  Draft for validation; run the normal AGENTS.md checks and the reference comparison in
  `docs/iphone-validation.md` before merging. No production deployment.

## Current session: the couple looks (2026-11-28, Claude)

- Asked for: our characters in Explore as in the owner's two character sheets (pasted in the chat, not in the repo).
  Built on `feat/couple-characters`: two more 3D people, `m18` (Male · Caramel · Espresso, from `m06`) and `f15`
  (Female · Honey · Chestnut, from `f03`), repainted and dressed by `scripts/people/couple_looks.py`, with Explore
  smiles from `explore_faces.py`. They are first in Settings → *Your character* → *Pick your person*. Each of you picks
  your own once. Details: docs/characters.md, "The couple looks".
- No data change (the same `avatar` record). Test 13 now expects eight faces per look; `tests/courtyard.cjs` checks the
  two new faces and that their accessories ride on bones.
- The white status bar in portrait was handled by PR #50 (html, body and #app take the sky's colour while Explore is in
  front); branch `fix/explore-status-bar` did the same and is not needed.

## Earlier session: Explore by the hour (2026-11-28, Claude)

- Asked for: full screen like other city apps (the status bar was white), a badge instead of the two names across
  the top, realistic rather than flashy lights, a real sky by the time of day with sunsets and birds, and a bigger
  map. Built on `feat/explore-real-world` (from `07d5d90`): `lib/courtyard/daylight.ts` (the sun from the phone's
  clock, no location), `sky.ts` (dome, sun, clouds, stars, moon, reflections from the sky), `birds.ts`, a rewritten
  `environment.ts` (daylit materials, windows lit after sunset, the lakeside promenade, south and east streets, far
  shore), `state.ts` (walkable regions, obstacles, a binary-heap route grid), `post.ts` (bloom by the hour, the
  status bar colour), `scene.ts` (the hour, 30 s ambient window, night fill light), the couple badge and full-screen
  HUD in `CourtyardHome.tsx` + `styles/51-real-city.css`. Details: `docs/explore-city.md`.
- No storage, record, rules, origin or CSP change. Poses on the new walks are rejected by a partner's phone still on
  the old version (they see you resting) until it updates.
- Test 21 waits for `data-ambient="off"` before its idle check, walks to Lakeside, and checks full screen and the
  theme colour (it reads the colour after the launch splash, which has its own).

## Earlier session: Sharper neon city (2026-11-28, Claude)

- Asked for nicer graphics, sharp edges and characters in the neon city, with a cosmic reference picture. Built on
  `feat/neon-city-graphics` (from `96290ec`): `lib/courtyard/post.ts` (multisampled HDR, bloom, vignette, tone
  mapping, plain fallback), `lib/courtyard/sky.ts` (sky, stars, planet, streaks, neon environment map), new
  towers/holograms/sky cars in `environment.ts` + `city-art.ts`, residents in `actor.ts`, the partner's name plate
  and HUD in `CourtyardHome.tsx` + `styles/50-neon-city.css`. Details: `docs/explore-city.md`.
- No data, rules, origin or CSP change. Test 21 now opens its pages with `bypass_csp` (Playwright's string
  predicates are refused by the app's CSP; before this it failed at its first `wait_for_function` here).

## Earlier session: Neon city in Explore (2026-11-28)

- The user chose a cyber-city setting. [Draft PR #47](https://github.com/Abilash-SH/twodo/pull/47) starts from
  `3c131ac`, with the avatar and Routines changes merged.
- Neon Plaza, the Loft, the Garage, a Moments kiosk and an elevated train share the previous walkable footprint.
  Journal and the workbench retain their existing entry points. Internal area IDs and presence rules carry through.
- The procedural city is in `src/lib/courtyard/environment.ts` and `city-art.ts`. Repeated geometry is batched
  and the train uses the existing active scene frames. See `docs/explore-city.md` for the iPhone checklist.
- The opening Chromium phone-sized render drew 49 calls and 31,714 triangles. The avatar PR recorded 119
  calls and 33,666 triangles in the previous opening scene. Physical device performance remains unverified.
- Production export, typecheck and unit checks passed. Chromium passed 21 of 22 scripts, including the
  isolated paired Explore run and Routines. The longer Home script timed out after passing navigation,
  privacy and offline checks. The screenshot and test paths are in `handoff.json`.

## Previous session: Explore face prototypes (2026-11-27)

- PR #44 merged at `4c3135e`. [PR #45](https://github.com/Abilash-SH/twodo/pull/45) merged at `cde3d56`.
  Final avatar test notes are on `feat/explore-avatar-faces`.
- The two Explore prototypes refine the jaw, cheeks, eyelids and lips on the MIT Rocketbox `f07` and `m17`
  rigs. Explore drives a smile and brow shape with the existing Wave, Clap and Cheer clips.
- `docs/explore-faces.md` records the asset provenance, file sizes, regeneration and physical iPhone checklist.
  Read `handoff.json` for test results and before-and-after captures. Imports take priority, missing prototypes
  use the selected original, and Reduce Motion holds the neutral face.
- Review on a physical iPhone before expanding this treatment to additional choices or outside Explore.

## Previous session: walkable villa and garage (2026-11-27)

- PR #43 merged at `88146ad`. The follow-up was [PR #44](https://github.com/Abilash-SH/twodo/pull/44)
  on `feat/explore-villa`, with work tracked in `handoff.json`.
- Explore now has a living room and garage. Walk through the openings, or use **Walk to**. The living room desk
  opens Journal and the workbench opens the existing task patch. Shared collision geometry keeps walking and
  the camera clear of the walls. **React** plays Wave, Clap or Cheer for both people while present.
- **View avatar** uses the head bone for close-up framing and adds a soft fill light. Default faces still use
  the existing rigs. Continue with realistic, original rigged face assets under documented reuse rights.
  Personal GLB import remains available through Settings.
- Read `docs/explore-villa.md` for the layout and compatibility decision. World presence uses the Firebase rules
  introduced in #43. Use the same version on both phones for indoor presence.
- The final isolated Chromium run passed tests 1 and 21 with no page errors. It covered indoor presence,
  both shortcuts, delayed-frame Cheer, Clap, keyboard focus, landscape, Reduce Motion and WebGL fallback.
  Movement now advances through collision substeps independently of camera easing, and reaction taps request
  an immediate encrypted pose write.
- In the broader Chromium run, 14 of 19 tests passed. Test 6 timed out clicking Settings, test 7 failed a
  back swipe, test 9 timed out after passing several navigation checks, test 10 failed a delivery assertion,
  and test 13 timed out after passing Home checks. The local logs and test numbers are recorded in `handoff.json`.
- The deferred face work should start with two self-contained GLBs, documented rights, and a supported humanoid rig.
  Compare face and full-body views in both phone orientations, retarget every reaction, check the import override,
  and measure asset cost and device performance before replacing the defaults.
- Before expanding the preview, check doorway and close-up framing, reaction playback, orientation changes,
  and two-player indoor movement on physical iPhones. Production rule publication is unverified.

## Previous session: courtyard preview (2026-11-26)

- Latest remote main verified at `bb96a06` (#42 merged). Earlier state/history below is retained; #39/#41/#42
  are merged, and the old reply-flick regression noted below was fixed by pausing the people behind screens.
- Owner explicitly chose **web app, Home first**, rejected card layouts, then approved a realistic third-person
  life-simulation courtyard. Both partners should move live online, with a resting avatar offline. Approved
  reference art is an aspiration, not a working-game screenshot. No code/art from the unrelated inspiration site.
- [PR #43](https://github.com/Abilash-SH/twodo/pull/43) was built on **`feat/courtyard-preview`**, branched from
  current main. Home gets an opt-in **Explore our
  place · 3D preview**; the existing Home and its improvements remain available. No work in mobile/Supabase.
- `docs/courtyard.md` was written before implementing the new presence channel. New Firebase path
  `spaces/{space}/world/{uid}` carries only a latest encrypted virtual pose, owner-written/member-readable.
  Uses unchanged `encryptObj`/`decryptObj`, new validation scopes in `cleanRecord`; no saved record kind or key
  changes. Publish the new rules manually before live presence can work against production Firebase.
- Reuses the licensed human/own-avatar and mocap pipeline. Original courtyard geometry, four optimized CC0
  surface maps and procedural fallbacks, third-person camera, dual-touch stick/look, bounded pathfinding,
  sit/stand/wave, a compact task patch and existing Moments camera/library, Journal and Chat controls.
  One renderer, static environment shadow map, contact shadows for people, no unchanged-heartbeat redraw.
- Browser test 21 passed in isolation on the textured build. It checks two-account movement, sitting, pauses,
  lease expiry, keyboard focus, task completion, taking and sending a Moment, landscape, Reduce Motion and
  WebGL fallback. Simulated context loss recovers on a fresh canvas. The opening portrait view drew 109 calls
  and about 25,000 triangles in Chromium's software renderer. The retry of a failed presence write while its
  receive stream stays healthy is covered by the protocol test.
- Eighteen of the nineteen existing browser scripts passed across the suite and focused reruns. Test 13 passed
  Home navigation, secret-list isolation, contrast, offline recovery and avatar settings before its time limit.
  Its remaining unpaired and sign-out flows did not finish in that run.
- Default Turbopack cannot bind its CSS worker IPC port in this cloud environment, even outside the command
  sandbox. Supported webpack build succeeds: `IS_WEBPACK_TEST=1 npm run build`; test build likewise
  `IS_WEBPACK_TEST=1 sh scripts/build-test.sh`. No package/bundler configuration changed in the repository.
- `tests/performance.cjs` on main lacked its newly imported reactions dependency; its test double is now supplied,
  and the original zero-GET/cache/optimistic-write assertions pass. This changes no chat runtime behaviour.
- Physical iPhone fidelity, frame pacing, memory/thermal use, real Firebase rule deployment and two physical
  phones remain unverified. Keep the opt-in preview until these are reviewed.

## The project in short

- Twodo is a private to-do list, chat and journal for two people: the owner (Abilash) and his partner. In tests and
  examples the partner is "Deiva"; never use the name "Priya".
- The owner works from his phone. He reads PRs on GitHub, merges them himself and tries them on his iPhone. He wants
  visible results, short replies, and questions as options with their benefits.
- There are two apps:
  - **The web app (live).** Next.js 16 static export on GitHub Pages, with end-to-end encrypted sync on Firebase.
    Code in `src/`, rules in `AGENTS.md`, tests in `tests/`.
  - **The iPhone app (being built).** React Native with Expo in `mobile/`, moving the data to Supabase. The plan is
    `docs/architecture.md`; the rules are `mobile/AGENTS.md`. It replaces the web app at the end (phase 6).
- Every prompt the owner has given is in `docs/prompts.md`, kept as history.

## State on 2026-11-25

`main` is at `8c4f10a`. **Merged since 2026-11-18:** #31 (containment and the error page), #32 (the web journal by
day), #33 (the crash on reopening the chat), #34 (journal: a plain box and Post), #35 (Home: one Today card), #36
(reactions that burst live, never in the chat) and #37 (realistic 3D people from Microsoft Rocketbox).

**Open:**
- #38 `fix/home-my-tasks` (Claude): Home and Today show only your to-dos and the shared ones. Waiting for the owner.
- #39 `feat/moments` (Claude, 2026-11-25): Moments in place of Home's reactions (see "2026-11-25 Moments" at the end).
  It touches `BoardView.tsx` and test 13 next to #38; whichever merges second needs a small rebase.
- #40 merged into `feat/moments` by mistake (it was stacked on #39); #41 brings it to `main`.
- `feat/own-avatar` (Claude): your own 3D avatar from a selfie, synced encrypted (needs a rules paste).
- #28 (Codex, work in progress): the Supabase encrypted-data schema and membership RLS. Reviewed (a comment on the PR:
  `public.digest` breaks joining on Supabase, default grants, movable rows, a join token that never expires, …).

**Known broken on `main`:** browser test 6's *short angled reply flick* (in the chat) fails since #37: it passes at
`a705c8f` (before the 3D people) and fails at `8c4f10a`. Cause: the 3D people kept drawing behind the chat (software
WebGL in the test). Fixed in `feat/people-stage` (nothing is drawn while a screen or sheet covers Home).

**Sample data to replace in phases 2 and 3** (nothing in the app is stored or sent yet):
- `mobile/src/features/people.ts`: the two of you (`SAMPLE_PEOPLE`, names "Abilash" and "Deiva"), kept in memory so
  the Playground's look changes show on Home and in the Journal.
- `mobile/src/features/home/Home.tsx`: `SAMPLE_TODOS`, the to-do counts on Home's cards.
- `mobile/src/features/journal/journalStore.ts`: pages in memory, seeded with a few sample days. Its rules (only
  today, read-only past, hearts on your partner's page) are tested in `src/features/__tests__/journal.test.ts`; keep
  them when the store moves to SQLite and sync.

**Waiting on the owner:**
- The one-time setup for the first TestFlight build (`mobile/README.md`, "First build"). When he sends the Expo
  project ID (not a secret), add it to `mobile/app.json` as `extra.eas.projectId` (and `owner`).
- **The app's CI audit step is red** on #24 and #25 since 2026-11-18. `npm audit --omit=dev --audit-level=high` now
  fails on a new picomatch advisory (GHSA-fc5q-39xc-vjpf, every version up to 4.0.7, and no fixed version is
  published yet). picomatch comes with Expo's, Metro's and Jest's build tools. The bundle's source maps show it is
  not in the code that ships to phones. Types, unit tests and the iOS bundle pass. Changing the security check is
  the owner's call: either wait for a fixed picomatch (then pin it with `overrides`), or audit only the packages
  inside the bundle. Don't change `.github/workflows/app.yml` without his yes.

## What to do next, in order

1. **Your own avatar from a selfie:** built in `feat/own-avatar` (owner chose option 1: synced automatically). **The
   owner must paste the updated `firebase.rules.json` into the Firebase console** (new `spaces/$space/av` path); until
   then importing works on the importing phone only and the app says it couldn't send. See `docs/own-avatar.md`.
2. **#38 and Moments:** the owner checks them on his iPhone (their PR checklists). The crash on reopening the chat
   (#33) and the journal by day (#32) are merged; if the *Twodo stopped for a moment* page ever appears again, its
   code line names the error.
3. **#28** (Supabase schema and RLS): Codex, or whoever continues it, works through the review comment, then the
   adversarial RLS tests, and checks it against `docs/architecture.md`, section 2, before it is merged.
4. **The iPhone app:** check the TestFlight build against the PR checklists of #24 and #25 and fix what the owner
   reports (Home's swipe inside the scroll, the keyboard over the journal's writing box, the calendar sheet).
5. **Phase 2, data:** move pure logic to `shared/`; port the encryption with test vectors that match the web app
   byte for byte; the SQLite store, sync and Realtime; sign-up and sign-in; pairing; the join token. Save the
   avatar choices and the journal's day pages (see "Data decisions" below). Before the first build with
   encryption, answer Apple's export-compliance question again (`mobile/app.json` says none today; a test checks).
6. **Phase 3, screens:** To-dos and Today, the week, chat, Settings, the secret-list vault (Home and Journal exist
   as designs with sample data; connect them).
7. **Phases 4 to 6:** integrations (reminders, notifications, photos, widget), the move from Firebase, retiring the
   web app. Open decisions are in `docs/architecture.md`, section 11.

## Data decisions from this session (written down before building, as rule 13 asks)

- **Characters:** each person has an avatar: a look (`male` or `female`), a skin tone and a hair colour; the outfit
  is their own colour. Stored with the person, like name and colour. The web app's six characters (`char`) map to
  a default avatar during the move.
- **Journal:** one page per person per day. You can write only today's page; earlier days are read-only and chosen
  from a day strip or a calendar; future days can't be chosen. The iPhone app stores day pages (`us-<date>-<who>`,
  the format the web app used before the thread). The web app keeps the thread's posts (`us-p…`) by their day: your
  newest post from today is today's page (decided 2026-11-18; why in `docs/journal-and-planner.md`). When the data
  moves, each person's newest post of a day becomes that day's page. Hearts stay.

## How to work here

- **Branches and PRs:** branch from `main`; never push to `main`. Open PRs with
  `gh api repos/Abilash-SH/twodo/pulls --method POST --input body.json` (`gh pr create` fails here). Always target
  `main`. When PRs depend on each other, base each branch on the previous one and say the merge order. A PR's text
  covers: why, what it does, what was tested and what wasn't, security and data checks, and an iPhone checklist.
- **Commits:** as `Abilash-SH <Abilash-SH@users.noreply.github.com>`, with the attribution lines your environment
  asks for.
- **Never:** secrets in the repo, in `NEXT_PUBLIC_*` or `EXPO_PUBLIC_*` values, in config or in a chat (the web
  push private key, Apple `.p8` keys, Supabase secret keys); the owner's email anywhere; force-pushes; anything
  from a secret list outside its own list.
- **One website:** the owner once mentioned a website for an idea. Its name and anything from it stay out of the
  code and the docs.
- **Security:** check every change for security problems and say what you checked in the PR (a standing request).

## Checks and tools

- **Web app:** `npm ci --ignore-scripts && npm run typecheck && npm run build`. The browser tests in `tests/e2e/`
  use a fake Firebase (`tests/README.md`); run test 1 first. Safari's engine: `tests/webkit/` (WebKitGTK from
  Ubuntu's packages, because Playwright's WebKit download is blocked here).
- **iPhone app:** `cd mobile && npm ci && npm run typecheck && npm test && npm run bundle:ios`.
  - To see screens without a Mac: `npm run preview:web`, serve `.web-preview/` with a fallback to `index.html`, and
    screenshot it with Playwright and Chrome at 390 x 844 in light and dark.
  - CI (`.github/workflows/app.yml`) runs the same checks on every PR that touches `mobile/`.
- **Known snags:**
  - `npx expo install` can't reach Expo's servers here. Install the exact version listed in
    `mobile/node_modules/expo/bundledNativeModules.json`.
  - `csstype` is pinned to 3.2.3 (`overrides`) because 3.2.4 was too new to download.
  - Reanimated's own Jest mock fails under the iOS preset, so `mobile/jest/reanimated.js` stands in. Gesture
    Handler v3 asks it for `isSharedValue`, `useEvent`, `useHandler`, `useComposedEventHandler` and
    `NativeEventsManager`, so those are stubbed there too; Worklets uses its own mock (`jest.setup.js`).
  - In a card you can both swipe and tap, use a tap gesture that races the pan (`useCompetingGestures`), not a
    `Pressable`: on the web a `Pressable` still fires after a swipe. VoiceOver opens the card through
    `onAccessibilityTap`.
  - Screens use `useToday()` (`features/dates.ts`) for the date: it changes at midnight. Tests set the clock with
    `jest.useFakeTimers({ now })`.
  - The splash plugin needs an image to use its colours (`assets/splash-blank.png`).
  - `expo prebuild` is only for checks: never commit `ios/` or `android/`.

## 2026-11-18 web journal follow-up

- User explicitly requested the date-wise journal on the **web app too**. Work started on `feat/web-journal-by-day`: week strip, native date input for older days, two pages, today's own editable page, earlier dates read-only. Existing `us-p…` post records remain encrypted and visible by date; the newest existing post of today acts as the editable page. No migration or storage key change.
- User reported an iPhone black error page, “This page couldn’t load,” on one tap of the **top-right Home button**. The top-right partner chip invokes `toPartner` (chat when paired, invitation otherwise). Reproduction and root-cause identification are pending. Treat as a separate defect/PR; do not assert it is fixed.
- Web journal implementation has **not** passed typecheck, build or browser/iPhone tests yet. Do not merge without these and regression coverage. The original feed-specific journal tests may need updating.

## 2026-11-18 Safari and installed-app Chat crash

- User confirmed tapping the top-right partner picture crashes **both** Safari and the installed Home Screen web app
  (Next's black *This page couldn't load*). Do not assume a service-worker-only issue.
- The chip, the partner's character on Home and the bar's chat button all call the same `toPartner` (the chat when
  paired, the invitation otherwise). Not reproduced in Chrome with an iPhone screen, touch, no vibration, Home
  Screen mode and unread messages; WebKit can't be downloaded in this workspace, so Safari itself wasn't tried.
- #30 (merged) put the chat in an error boundary. Its note always drew as an open screen, so after Back it stayed
  over Home and took every tap.
- #31 (open): the chat's note now slides and parks with the chat and tries again when the
  chat opens; Home's top and Home's content each have their own boundary (`ui/AreaBoundary.tsx`), so the bar keeps
  working; `app/global-error.tsx` replaces the framework's blank page with *Twodo stopped for a moment*, a Reload
  button and one line safe to screenshot (`lib/errors.ts` `errorSummary`: the error's type and a short message with
  anything quoted removed; never a stack or a component stack, and nothing is sent anywhere). Test 13 breaks date formatting on
  purpose to check all of it. **This is containment and diagnosis, not the fix:** the cause is still unknown.
- Also not reproduced in WebKit itself: `tests/webkit/test_home_webkit.py` (WebKitGTK 2.52 from Ubuntu's packages)
  signs in like a new iPhone (touch, dark mode, unread messages tried too) and taps every door on Home: nothing fails
  with the test data. So the cause likely needs the owner's real data or iOS itself; the code line on his screen is
  the next clue.
- **Cause found (2026-11-18), from the owner's screenshot of the new error page:** `undefined is not an object
  (evaluating 't.color')`. Mapped with a source-mapped build to `TaskListView` (`SMART[spec.key].color`). Tapping your
  partner again within half a second of closing the chat (while it still slides away) pushed a second chat entry;
  NavStack only drew the first as the chat, so the new one fell through to the list page with no key. Fix
  (`fix/chat-reopen-crash`): pushing the chat first removes a chat that is still leaving; NavStack never draws a chat
  entry as a page; an unknown list page shows "Nothing here" instead of failing. Test 13 checks it (it fails without
  the fix).

## 2026-11-18 Home reactions (data decision, rule 13)

- Asked for: reactions on Home that are "not sent in the chat, something reactive".
- No new path, key or rule: a reaction rides on your live presence record (`/spaces/{space}/c/e/x/{uid}`, the one
  that already carries typing, read and online), as `poke: { e, at }` inside the same AES-GCM ciphertext. The
  receiving app plays each `at` once, only within a minute (`POKE_MS`), and only for the six known emoji
  (`isReaction`). It is never stored or shown in the chat. Older app versions ignore the extra field.
- Limit: a reaction reaches your partner only if their app is open (or opens within a minute). No push for it.
- Realistic 3D characters (option A): built in `feat/realistic-3d-people` from Microsoft Rocketbox (MIT). See
  `docs/characters.md`, "The 3D people". The iPhone app (`mobile/`) still has the drawn characters.

## 2026-11-25 Moments (data decision, rule 13)

- Asked for, in place of Home's reactions ("the reactions is not great"): "something like Instagram's Instants or
  Locket to share images at one tap". The full decision is `docs/moments.md`; in short:
- **Server:** only the latest moment of each of you, as one more record in the encrypted records: `r/o:a` and
  `r/o:b` (kind `moment`: a JPEG data URL of at most 140,000 characters, a caption of 80, `at`). A new one replaces
  the last. Removing writes a `deleted` marker with the same `at`. The worst case is 144,008 characters encrypted,
  under the 200,000 the rules allow, so **no Firebase rules change**. Older app versions ignore the record.
- **Phone:** a new IndexedDB, `twodo-moments`, keeps the newest 60 moments the phone has seen (read back through
  `cleanRecord`). Not in `twodo:data`. Cleared on unpair, another account, and erase. No existing store changes.
- **Notification:** one more kind of encrypted push entry, `rem/{space}/moment_<uid>`, sent by the reminders job
  ("📸 Abilash · Shared a moment"; nothing about the photo). Tapping it opens the moments sheet.
- **Privacy:** the photo is re-drawn and saved as a new JPEG (long side 960 px or less), so location and camera
  details never leave the phone.
- **Reactions:** nothing sends one any more; receiving stays for a partner still on an older version.

## 2026-11-25 The people move

- Asked for: "realistic 3D where it turns 360 degree… Don't stand on the card, I want them to have some animations,
  movements like that". Built in `feat/people-stage`: `components/home/People.tsx`, `lib/stage3d.ts`, `lib/mocap.ts`,
  `public/people/motion/` (Rocketbox motion capture, MIT, made with `scripts/people/motions_blender.py`). The Today card
  is text only now. Details: `docs/characters.md`, "Moving".
- No new data, storage key, origin, rule or CSP change. `sw.js` also keeps `people/motion/*.json` once downloaded.
- The journal and the picker's cards still use the older single-person canvases (`lib/people3d.ts`).
- To rebuild the clips you need the Rocketbox repo's `Assets/Animations` (a sparse clone of
  github.com/microsoft/Microsoft-Rocketbox) and Blender 4; the command is in the script's header.

## 2026-11-25 Your own avatar (data decision, rule 13)

- Owner's choice: "1)", the avatar reaches the partner's phone by itself. Full decision: `docs/own-avatar.md`.
- New: people record field `model: { h, n }`; database path `spaces/{space}/av/{uid}/{h12}/{i}` (encrypted pieces,
  needs the rules change); IndexedDB `twodo-people`. Test 20 (needs an Avaturn .glb; Avaturn's sample is not in the
  repo: it has no license).

## 2026-11-28 Routines (data decision, rule 13)

- Asked for: mockups for routines "not like a normal iPhone or Android app" (gym, steps, no sugar, walk, home food),
  ticked every day, with a summary every week. The mockups are a design canvas
  (https://claude.ai/artifact/Hz8n4hXX14MutkUmfBaaED): bead strings, punch cards, a day ring; a receipt and a quilt.
  The owner picked punch cards, and both summaries.
- Built in `feat/routines`: `lib/routines.ts`, `views/RoutinesView.tsx` (both screens), `sheets/RoutineSheet.tsx`,
  `48-routines.css`, test 22. Full decision: `docs/routines.md`.
- New records `routine` (`r:<id>`) and `punch` (`w:<week>-<who>`); no new storage key, origin, rule or CSP change.
  Only your own cards are pushed or imported from a backup.
- Not done: a reminder to punch, Home showing routines (Home keeps one card), the iPhone app (`mobile/`).

