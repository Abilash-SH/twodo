# Supplied building review

Actual Chromium renders with the two local test accounts, 390×844 portrait and 844×390 landscape,
DPR 1, Reduce Motion enabled, clock initialized to 16:00 India time on 29 November 2026.
The final building regression waits for a rendered frame after portrait→landscape→portrait resizing.
A separate fresh landscape session was also checked. These are not iPhone captures.

![Portrait](portrait.png)

![Landscape](landscape.png)

The portrait browser capture reported 95 draw calls / 744,327 triangles; fresh landscape reported
120 / 1,140,773. Counts include the renderer's passes, not just unique mesh faces. The old procedural
city was much lighter (historic comparisons in `docs/explore-city.md`), so these counts are not a claim
of improved frame rate. The supplied source GLBs have been reduced from 514 MB to 15.8 MB. Physical
iPhone frame consistency, thermal behavior and live orientation transitions still need verification.
