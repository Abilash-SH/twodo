# Supplied Meshy characters

The Next.js PWA renders only the supplied male and female GLBs from
`public/characters/meshy/`. The files are stored byte-for-byte as provided.
Their meshes, materials, embedded images, skin weights and skeletons are preserved.
Appearance data created by older versions still validates. Its existing female or male
selection chooses the corresponding supplied model. Skin and hair fields are retained
as stored data without modifying the supplied model.

## Supported poses

Both files embed `Walking` (1.0333 seconds) and `Running` (0.6333 seconds).
Neither file embeds Idle or Sit. Stationary characters use the original unanimated pose,
as selected by the owner. Sitting and character reaction controls are disabled.
Playback rate follows actual travel, using stance-foot speeds measured from each supplied clip.
Walking and running blend over 0.22 seconds and return to the original pose on stopping.
Reduce Motion displays the original pose while movement and collision detection continue.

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
Original sources and SHA-256 hashes are recorded beside the assets.
The separate React Native project in `mobile/` is outside this PWA replacement.
