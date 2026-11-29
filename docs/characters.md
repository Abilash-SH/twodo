# Supplied Meshy characters

The Next.js PWA renders only the supplied male and female GLBs from
`public/characters/meshy/`. Each file is the supplied walk/run GLB with the clip from the supplied
idle GLB of the same character added as a third animation, `Idle` (`scripts/people/merge_idle.py`;
both files share the rig node for node). Nothing else changes: meshes, materials, embedded images,
skin weights and skeletons are byte-for-byte the supplied ones.
Appearance data created by older versions still validates. Its existing female or male
selection chooses the corresponding supplied model. Skin and hair fields are retained
as stored data without modifying the supplied model.

## Supported poses

Both files embed `Walking` (1.0333 seconds), `Running` (0.6333 seconds) and `Idle` (14 seconds,
from the supplied idle files). Standing plays the idle on a loop, each figure from a different moment
so the two of you never move in step; its first frame is applied as soon as a figure loads, so neither a
figure nor a profile picture is ever seen in the bind pose. There is still no Sit clip, so sitting and
character reaction controls stay disabled.
Playback rate follows actual travel, using stance-foot speeds measured from each supplied clip.
Running is 4.5 m/s (raised from 3 on 2026-11-29): close to the speed each supplied run clip was recorded at
(4.8 m/s for him, 3.9 for her), so the run plays at about its own pace instead of looking slowed down.
Walking, running and standing blend over 0.22 seconds.
Reduce Motion holds each figure still in its standing pose while movement and collision detection continue.
On Home the two of you stand in your idle while the picture is on screen (at most 30 frames a second, nothing
while it is covered, off screen or in the background; still with Reduce Motion).

Models are authored in centimetres beneath a 0.01-scale armature. The loader respects that
transform. The male measures approximately 1.75 m and the female 1.65 m. A wrapper corrects
the negligible original ground offset. Each instance gets its own cloned skeleton and
animation mixer, while immutable meshes and textures share one asset cache.

## Surfaces and compatibility

Home, Journal, profile character previews and Explore use these models. Loading and rendering
failures report a status message. The city, camera, movement, profile data and encrypted presence
retain their existing entry points. Older pose packets with a gesture or seated state validate
through the existing bounds checks and render as stationary characters. New clients send only
idle or walk, with the existing optional run pace. No gesture animation executes.

Small profile images are rendered once from each supplied GLB, with their temporary WebGL
contexts released after capture. Home and Explore own their live contexts.

The worker lazily caches only the two supplied character files from the app origin.
Each file is about 13 MB. First-time offline visits need an online model load first.
The supplied sources' SHA-256 hashes and the merged files' hashes are recorded beside the assets.
The separate React Native project in `mobile/` is outside this PWA replacement.
