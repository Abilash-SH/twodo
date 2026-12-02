# Supplied building assets

Four buildings generated in Meshy and supplied by Twodo's repository owner for inclusion in Twodo.
These are derivatives of those supplied files, not assets copied from another application or city pack.
The owner's source files are retained outside Git. This note records provenance; it does not assign a new
MIT or CC0 licence to the supplied artwork.

| Runtime name | Supplied export | Source SHA-256 |
| --- | --- | --- |
| apartments | export_Meshy_AI_2026-11-29_61fc46.glb | ea8bf9592749c7ba492aa96d8fe9d1a5280e751f3ecffe3b527eebb2cb7b87de |
| villa | export_Meshy_AI_2026-11-29_097706.glb | 6b6f6cfc947ff0cfd695a6d1364698be5a3d20d57ff76b7a206bd2c7752189c5 |
| townhouse | export_Meshy_AI_2026-11-29_f0d892.glb | 297a6466d27331b9e575ecb80d277a675a37a656b2f09ebc4300ebcba1f1995c |
| corner | export_Meshy_AI_2026-11-29_930657.glb | 5fcc6412a1fddbc05992afdda555e4312a396fbbed6a0ffe2dd1f8ca44a3e8f6 |

`manifest.json` records the shipped files' sizes, triangle counts and hashes.

## Reproduce

Use Node.js (the simplifier is bundled with the installed Three.js) and Python with Pillow:

```
node scripts/city/repair_buildings.mjs SOURCE_DIR public/city/buildings
python scripts/city/pack_buildings.py public/city/buildings
npm run build
node tests/buildings.cjs
```

`repair_buildings.mjs` replaces the earlier `prepare_buildings.mjs` step (kept for history). Using only each
model's own geometry and texture UVs, it completes the facades Meshy left unfinished, then simplifies and
recomputes normals:

- **apartments**: the melted right half of the back (−Z) central window column, on all six storeys, is rebuilt
  from the crisp outer column.
- **townhouse**: the cracked blank back (−Z) and left (−X) plaster walls get smooth plaster, a central timber post
  and four recessed framed double windows per side.
- **corner**: the cracked blank bays (front ground floor left under the overhang, both sides' ground floor, and
  the back's three storeys behind the balconies) get smooth plaster and recessed 8-pane windows. Side panels stop
  at the front recess (z ≤ +0.245) so nothing protrudes past the porch.
- **all four**: 1,188–2,811 triangles per source had vertex normals facing away from their face (edge collapses
  without recomputed normals), which drew black diagonal gashes. Vertices are indexed by position + UV before
  simplifying (no `Permissive` collapses: they smeared roof texture across walls), and 38° crease-aware normals
  are computed afterwards, so no shipped triangle is shaded inside out. Outer bounds are locked.

Run the packer once after each fresh repair run. It preserves the UV atlas and texture assignments,
reduces the colour atlas to 1024 pixels and normal/metallic-roughness maps to 512 pixels, and packs them
inside the near GLB. Before downscaling it dilates every UV island by 10 px into the gutters (Meshy's 2 px padding
became 0.5 px at 1024 px and bled black seams across plaster) and strips the 1 px Lanczos border.
Far GLBs contain geometry only and share the corresponding near material at runtime.
Near models are 24,000 triangles each (48,000 before); far models 16,253–21,520. No decoder or external texture
requests are needed. The original 513,998,036 bytes become 14,694,816 bytes across the eight shipped GLBs
(15,810,756 before the repair). See the manifest for exact counts and hashes.
