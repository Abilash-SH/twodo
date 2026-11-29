# Explore facial geometry prototypes

Explore has refined faces for the Female / Honey / Espresso and Male / Caramel / Black choices, and (2026-11-28) for
the two couple looks, Female / Honey / Chestnut (`f15`) and Male / Caramel / Espresso (`m18`; docs/characters.md).
Twodo previously showed these faces at a distance and kept them neutral through every body reaction.
These prototypes refine the cheek and jaw profile, shape the eyelid rims and lips, and add separate smile and
brow shapes. Wave, Clap and Cheer use the existing body clips with different expression curves. Each face
returns to neutral. Reduce Motion holds the neutral face.

## Assets and provenance

The meshes and colour maps start from the existing MIT-licensed Rocketbox `f07` and `m17` assets. The new
facial surface and expression shapes were authored for Twodo. The Rocketbox license and attribution are at
`public/people/LICENSE-Rocketbox.md`. The assets use no personal photos.

From the repository root, `python3 scripts/people/explore_faces.py` with NumPy rebuilds both GLBs. The build
splits facial triangles where more detail is needed, interpolates UVs and normalized joint weights, preserves the
rest of the rig and embeds the base textures. The two standalone files are 1,247,332 and 748,296 bytes, with
7,450 and 7,548 head triangles. That is about 493 KB and 8,524 extra head triangles compared with the original
pair. An uncached Explore visit requests both prototype files when both eligible looks are in use. The ordinary
Home portraits still use their existing assets.

Explore tries an imported avatar first, an eligible prototype next, and the selected original rig last.
Previously loaded prototype files use the same versioned offline cache as other character assets. Model choice
adds no preference, storage key, database field, encryption change or network origin.

## Physical iPhone review

1. With the matching skin and hair choice, open Explore and compare the walk view with **View avatar**. Drag to
   check the forehead, nose, lips and jaw from the front and three-quarter angles.
2. Try Wave, Clap and Cheer while watching both people. Each expression should settle to neutral. Repeat with
   Reduce Motion and verify the face stays neutral.
3. Turn to landscape, walk through the villa and garage, and try a second visit offline after the files have
   loaded. If you use an imported avatar, check that it takes priority.
4. Compare how long the first entrance takes and how steady walking feels on the same phone, before deciding
   whether to expand the prototypes to more looks.


## Stylized couple presets

Explore resolves Female · Honey · Chestnut and Male · Caramel · Espresso to two stylized variants.
The new meshes broaden the eyes and cheeks, soften the nose projection, reshape the jaw and lift
the crown. Smoother face shading retains the eye and mouth detail. The adult body rigs, bind
poses, skin weights, existing outfits and accessories, and the smile and brow morphs support the
same Explore animation clips. The SVG and ordinary 3D views still use their own models.

Both GLBs derive from Twodo's `explore/f15.glb` and `explore/m18.glb`, based on MIT Microsoft
Rocketbox files. See [Rocketbox licence](../public/people/LICENSE-Rocketbox.md). The changes in
`scripts/people/stylized_explore.py` are original. From the project root, run
`python3 scripts/people/stylized_explore.py` with NumPy, SciPy and Pillow to rebuild them.
The assets are about 1.56 MB and 1.36 MB. Explore loads them from the app origin and the service
worker keeps a successfully loaded copy for this version. The app keeps an imported avatar
first in the priority order, then falls back through the existing Explore and ordinary rigs.

Try both presets via **Settings → Your character → Pick your person**, then **Explore → View avatar**.
Look at the profile and the eyes in portrait and landscape. Play a wave and clap at normal walking
distance and repeat with Reduce Motion. Try offline after viewing both variants once. This prototype
covers the two looks. Wardrobe choices and palm and rose contact need separate implementation.
