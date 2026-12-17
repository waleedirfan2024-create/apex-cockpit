# Apex Cockpit (Three.js redesign) — Credits

**Updated 2026-12-17 (v1.13.0 — no new external assets; all new art procedural in code/CSS, previews/thumbs/hub-narrow re-rendered from the v1.13.0 game as WebP. Earlier: v1.8.0 visual transformation, 2026-12-13 — no new external assets; see below).** Tri-count note from 2026-11-28 (Phase J): tri counts below are the **measured**
numbers from the shipped GLB files (indexed triangles). The old table
quoted pre-audit estimates that did not match the files (Metro Cruiser 39,401,
Trail Titan 35,184, Solar Fang 78,857, Storm 36,047) — those were
wrong; the shipped models are lighter. The full record (licence
verification, decimation passes, the Pocket Rocket search record, traffic,
engine, generated textures) is in `ASSET_CREDITS.md`.

## Player cars — Vinish realistic cars (CC BY 4.0)

All five player cars are free realistic 3D models by **vinish.dev**,
licence **CC BY 4.0** (free for commercial use, credit required, no
login). Licence verified on the live page
https://vinish.dev/free-3d-models/realistic-cars and inside each GLB
(`asset.copyright`) before use. Source files:
https://models.vinish.dev/realistic-cars/<name>.glb

| In-game car | Vinish model | GLB (decimated) | Triangles before → after (measured) | Colour in game |
|---|---|---|---|---|
| Pocket Rocket | "Hot Hatchback" | assets/cars/hot-hatchback.glb | 112,208 → 34,941 | Arctic White (recoloured from red) |
| Metro Cruiser | "Sport Sedan" | assets/cars/sport-sedan.glb | 143,045 → 25,928 | Silver Blue (recoloured from grey) |
| Trail Titan | "Luxury SUV" | assets/cars/luxury-suv.glb | 157,159 → 26,454 | Pearl White (kept, lightened) |
| Solar Fang | "Mid-Engine Supercar" | assets/cars/mid-engine-supercar.glb | 129,311 → 59,799 | Racing Yellow (kept) |
| Apex Storm | "Grand Tourer" | assets/cars/grand-tourer.glb | 130,382 → 27,444 | Dark Red (kept, deepened) |

Decimation: `gltf-transform` (`@gltf-transform/cli` 4.5.1) — weld +
simplify, shape checked with before/after screenshots in headless
Chromium. The Supercar needed a gentler pass (ratio 0.35, error
0.001): harder passes left grey triangle artefacts on the bonnet,
so it ships at 59,799 tris with the shape intact rather than a
smaller broken model. (The "before" numbers are the raw downloads;
the "after" numbers are measured from the shipped files. The old
Pocket Rocket row — Retro City Car, 115,393 → 30,901 — was retired in Phase C
when the starter car became the five-door Hot Hatchback.)

**Verified 2026-11-28 (Phase 6):** the `asset.copyright` string inside
each of the five shipped GLBs was read back from the files and matches
the table above exactly (`"<Model>" by vinish.dev
(https://vinish.dev/free-3d-models/), CC BY 4.0`); all five were
decimated with glTF-Transform v4.5.1. The in-game menu footer shows
the same credit line. No other third-party models, images or logos
are in the game.

Credit line (also shown in the in-game menu footer):

> Cars: "Hot Hatchback", "Sport Sedan", "Luxury SUV",
> "Mid-Engine Supercar", "Grand Tourer" by vinish.dev
> (https://vinish.dev/free-3d-models/), CC BY 4.0 — recoloured

## Traffic / parked cars

**Kenney Car Kit, CC0** — https://kenney.nl/assets/car-kit

## Engine & libraries

**Three.js 0.160.0** (MIT), vendored locally in `vendor/` with only
the addons the game imports (GLTFLoader, EffectComposer, RenderPass,
ShaderPass, MaskPass, Pass, UnrealBloomPass, OutputPass, CopyShader,
LuminosityHighPassShader, OutputShader, BufferGeometryUtils). The
RoomEnvironment addon import was removed in Phase B and the file itself
was removed from `vendor/` in v1.12.0 — no such file ships; the
environment map is PMREM rendered per map/time from the game's own sky.

## Everything else

All building, road, palm, neon and sign textures are generated in
code (canvas) — no external images. The v1.8.0 visual transformation
(environments, vehicles, garage showroom, menus, HUD) added no external
assets at all: every new texture, sign, prop and piece of set dressing is
procedural in code, no GLB was modified, and the map previews, garage
thumbs and manifest screenshot were re-rendered from the game itself.
Fonts (Fredoka + Rubik, SIL OFL 1.1) are vendored locally — see
`ASSET_CREDITS.md` for the full record. The v1.9.0–v1.13.0 releases
added no external assets either: every new texture, sign, prop, tree
card, rain/fog effect and piece of set dressing is procedural in code,
no GLB was modified, and the map previews (1024×576 WebP), garage
thumbs (480×270 WebP) and manifest hub screenshot (720×1280 WebP) were
re-rendered from the game itself (most recently v1.13.0, 2026-12-17).
