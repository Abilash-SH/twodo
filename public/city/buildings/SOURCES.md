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
node scripts/city/prepare_buildings.mjs SOURCE_DIR public/city/buildings
python scripts/city/pack_buildings.py public/city/buildings
npm run build
node tests/buildings.cjs
```

Run the packer once after each fresh simplifier run. It preserves the UV atlas and texture assignments,
reduces the colour atlas to 1024 pixels and normal/metallic-roughness maps to 512 pixels, and packs them
inside the near GLB. Far GLBs contain geometry only and share the corresponding near material at runtime.
Near geometry uses a UV/normal-aware error bound rather than blindly collapsing atlas seams.
See the manifest for actual near/far triangle counts. No decoder or external texture
requests are needed. The original 513,998,036 bytes become 15,810,756 bytes across the eight shipped GLBs.
