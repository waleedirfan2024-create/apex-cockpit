# Changelog — Apex Cockpit Kids Rebuild

## v1.13.0 — 2026-12-17

Waleed's 2026-12-17 brief release, fixed in his order after a
read-only audit of shipped v1.12.0 (`docs/AUDIT_v1.13.0_PHASE1.md`;
verdicts P1–P6, additional bugs H/M/L). Evidence, before/after numbers
and deferred items: `docs/TEST_REPORT_v1.13.0.md`. Two standing rules
held against the brief where they conflicted: the desert sandstorm
stays exactly as Waleed approved it (byte-identical definition,
verify-only — the brief's sandstorm rework item was NOT done and
needs his explicit say-so), and the menu/icon redesign scope is the
start screen / main menu / settings he named (garage, modes,
missions, shop layouts and the icon set stay as approved). Saves load
(schema v5; two new settings — `graphicsAuto`, `aoOn` — with safe
defaults, old saves gain them via defaults); `window.__game` hooks
kept (plus new read-only state hooks); no new dependencies, network,
ads, accounts or tracking; fully offline; kid-safe; realistic, never
cartoon. Headless verification only (SwiftShader) — real-phone
FPS/heat/headache on the itel A60s remain UNVERIFIED until Waleed
retests, as does the still-pending v1.12.0 device verdict.

### 1. Notifications + cockpit camera
- Every driving notification (event banner, toast, score popup,
  caption, tutorial, weather tip) now stacks in one top safe-zone
  strip below the HUD chips, never over the road centre or oncoming
  cars (measured non-overlapping rects at 844×390 and 1366×768).
  Weather tip card no longer half off-screen; captions moved from
  over the car/cluster into the strip; one toast at a time.
- High speed (≥120 km/h) shrinks the strip, defers long/deferrable
  toasts (incl. achievements) until slowdown/results, shortens
  popups; weather tip defers during tutorial/high speed. Modals
  (break reminder, level-up, car unlock) never appear while driving.
  Tutorial resumes on the next Endless drive if unfinished, SKIP
  marks it done. Missing `rotate.back` i18n key added (EN+UR).
- Cockpit: FOV 62 (60.17 measured on phone ultrawide) → 72 Comfort /
  74 normal with a 70 aspect floor (70.17 measured at 844×390, all
  5 cars); near plane 0.1 → 0.05, far 1200 → 900 in cockpit only.
  Gentle head sway + look-into-turn (Comfort ×0.5, Reduce Motion
  ×0). Touch-wheel fade now follows mid-drive camera switches.
  Rear-view mirror: real 384×192 render kept on Medium+, OFF on Low
  (was ~15 Hz on Low), per-car aim clamped to the headliner zone.

### 2. Lag / performance
- Presentation work (camera, HUD DOM, instance/contact-shadow/coin
  sync, effects, audio) now runs once per rendered frame instead of
  once per fixed sim step — measured 20 sim steps → 4 presents under
  slow headless frames; at 20 fps on device that is 3× less
  presentation work exactly when FPS is lowest. Sim still runs every
  1/60 step (fixed timestep kept).
- DRS/adaptive relief ~3× faster with no resolution pumping on
  recovery; FPS<30 safety net halves ambient particles and shows one
  small dismissible note clear of the road (EN+UR, session-once).
- City draw-call culling (lamp blades, roof billboards); facade+neon
  atlases released when leaving City (~31 MiB mobile Low) and rebuilt
  on return; anisotropy 8→4 on Low; menu no longer waits for all
  traffic GLBs (background load, still precached offline); PMREM
  environment cached per map; HUD strings rebuilt at 5 Hz/on change;
  per-frame allocations removed (displaySpeed, currentSurface,
  traffic sort, replay ring, roost styles); segment-recycle
  road-height memo (bit-identical values). Pixel-ratio caps kept
  (Low 1.4 / Medium 1.5 / High 1.75 / Ultra 2.0), entry Low 85%
  canvas + MSAA direct render preserved, bloom off Low / on Medium+.
- Deferred with reasons: Draco/KTX2 (new runtime dependency),
  pooled segment variants, city ~150-call budget, Medium-lite tier.

### 3. Start screen, main menu, settings, responsiveness
- Splash: animated APEX COCKPIT logo over the live sunset-city scene
  with a slow fly-around (slower/narrower on Low, static on Reduce
  Motion); TAP TO START (tap/button/Enter/Space/gamepad A) unlocks
  audio, then menu or onboard. Real byte-weighted loading bar kept;
  sound pill removed.
- Menu: one large PLAY, mode carousel + ALL MODES, secondary
  Garage/Events/Rewards/Settings, map + car cards; daily rewards,
  Road Pass, quests and Your Stuff moved into a collapsed Rewards
  area with summary + badge (nothing removed, IDs retained).
  Glassmorphism (blur off on Low), one cyan accent in start/hub/
  settings scope. Hub scroll ratio cut at every size (844×390
  2.56→1.80, 768×1024 fits one screen).
- Settings: AUTO / LOW / MEDIUM / HIGH / ULTRA in one row (AUTO
  detects entry phone → Low 85%, never Ultra; manual choices
  preserved); simple-first tabs with one ADVANCED toggle each
  (64 rows before and after, none lost; +1 AO row in Step 4 = 65).
- Responsive: `svh`+`dvh`, safe-area padding, `clamp()` sizing,
  ≥44 px targets, bottom-nav labels visible at 360×640, onboard fits
  844×390 without scroll, Urdu/RTL verified. Zero horizontal
  overflow and zero sub-44 px visible buttons at all six brief sizes.

### 4. Lighting / rendering pipeline
- ACES/sRGB/PBR/MSAA verified present and kept. Paint/glass material
  freeze bug fixed (audit H-C2): material class now follows the
  effective preset on manual switch and adaptive drop/recovery.
- Moving sun/moon through the day/night cycle (day/menu/sandstorm
  look unchanged; storm exempt, sun returns to base exactly);
  PMREM environment per map × time-of-day with richer reflections
  (Medium+; Low keeps day bucket, no hitch on entry phone).
- Own depth-based AO pass on High/Ultra only (no vendored SSAO
  addon), MSAA kept, Settings toggle `aoOn`; contact blobs softened
  where AO+shadows exist. Bloom/grade subtly retuned (Medium+ only).
- Real city streetlights on Medium+ (4 pooled point lights; Low
  keeps fake glow/pool exactly). Cloud sun-tint, stronger god-ray
  streaks/forest shafts. Ultra differentiated: 4096 shadows on
  desktop-class devices, stronger AO, more particles/rain/splashes,
  optional 125% resolution supersample (never default).
- Deferred: SSR, volumetric god rays, FogExp2 switch, HDRI file
  (procedural PMREM instead), TAA/SMAA/FXAA (MSAA kept).

### 5. Trees/vegetation + traffic models
- Procedural leaf-card atlas (broadleaf/pine/grass/fern, alphaTest
  cutout, one shared material) shelling canopies, street trees,
  bushes, ferns and grass; merged per segment, LOD by drawRange +
  detail-limit cull; wind sway shader preset-scaled, 0 under Reduce
  Motion, exactly 0 in a sandstorm. No external assets.
- Traffic: glossier paint/glass, alloy hub caps, side rub strip,
  rear reflectors, merged indicators that brighten on the signalling
  side; fair lane-change AI (signals 1.6 s, glides 3.2 s, never into
  the reserved free lane, never in Convoy Dodge, never cuts in on
  the player, aborts if the world changes). Player Low paint/glass
  gloss up (still cheap Standard, no clearcoat/transmission);
  wheel counter-suspension.
- Checkpoint Rush copy aligned to the real timer everywhere
  (45 s + 10 s per 500 m, EN+UR; Step 7 also fixed the stale
  60 s/+15 s fallback text in `index.html`). All 28 literal-English
  captions routed through i18n (1,426 keys EN+UR, missingUr []).
- Bonus fix: `?map=forest/snow/desert` boot hang (TDZ) fixed.

### 6. Rain, then fog, then sandstorm verify-only
- Rain: instanced streak quads oriented to true drop velocity
  (1 draw call; Low 270 / Medium 630 / High 900 / Ultra 1125),
  wet-road roughness/env per preset, soft-rim sky-tinted puddles
  (Low cap 14), elliptical splashes, windshield droplets cleared by
  the wiper sector. Lightning/thunder/audio caps verified unchanged
  (kid-safe). Rain whitelist verified (forest/city/highway only).
- Fog: height/exponential-feel blend in the shared fog chunks
  (endpoints preserved, fairness floor exact, zero program rebuilds
  on weather change), sky-tinted fog colour + horizon haze, layered
  mist patches, forest shafts glow through mist. Sandstorm blend
  always exactly 0 = stock linear fog.
- Roads: procedural asphalt normal map (per-preset strength,
  flattening as the road soaks), sidewalk detail, retroreflective
  marking lift at night/in rain (exactly 0 by day and in sandstorm).
- Sandstorm verify-only: definition byte-identical, `js/weather.js`
  untouched, full-storm values identical to baseline Low+High.

### 7. Final tuning + release packaging
- Full headless regression: 5 maps × 4 presets, cockpit/chase,
  notifications active, splash/menu/settings/garage, weather/events,
  save round-trip/migration/corrupt/future, offline reload, 120
  sim-second long run, six-size menu+driving screenshots — zero
  console/page errors (`docs/TEST_REPORT_v1.13.0.md`).
- Credits/docs drift fixed: RoomEnvironment claim corrected (file
  removed in v1.12.0, no such file ships), `CREDITS.md` refreshed
  from v1.8.0, addon list completed, Settings credits now name
  Three.js MIT + Fredoka/Rubik OFL, `.png` preview references
  superseded by WebP noted. Previews/thumbs/hub-narrow re-rendered
  from the v1.13.0 game.
- Version 1.13.0 everywhere (package.json, main.js, sw.js,
  index.html Settings line, README, build script; check-versions
  guards it). Release ZIP rebuilt with precache guard; fresh-unzip
  boot verified at v1.13.0.
- Installable apps rebuilt from v1.13.0: Android APK (same package
  id + same keystore, versionCode 1130, zero permissions), Windows
  portable exe and Linux AppImage. v1.12.0 app files superseded.
  Keystore encrypted off-machine backup (SY-063) is still owed by
  parent/user — see KNOWN_ISSUES.

## v1.12.0 — 2026-12-16

The 500-problem audit release. Waleed assigned a complete inspection
("find 500 problems, more if there are more, start fixing them, add
interactive living-world features in phases") plus phone feedback:
headache from distorted graphics, notifications blocking the road,
slight lag, installed-app graphics must match. Six parallel read-only
audits found **749 problems (15 critical / 216 major / 469 minor / 49
polish) + 6 user-reported**. Fixed in five phases + this release
phase: **517 fixed / 151 partial / 81 unfixed**, every partial/unfixed
item listed with a reason in `docs/TEST_REPORT_v1.12.0.md`; full
register in `docs/PROBLEM_REGISTER_v1.12.0.md`. Menus/icons were NOT
redesigned (Waleed: they are OK). Desert sandstorm definition is
byte-identical to v1.11.0. Saves preserved (schema v5, migration +
future-save quarantine hardened); `window.__game` hooks kept. No new
dependencies, network, ads, accounts or tracking; fully offline.
Headless verification only — real-phone FPS/heat/comfort on the itel
A60s remain UNVERIFIED until Waleed retests.

### Headache / lag / notifications (user-reported)
- Notifications (UR-002): toasts one at a time in a small
  semi-transparent top-edge strip, popups below it, event/weather
  banner a top-left chip, sound/update pills bottom-left and hidden
  while driving — road centre, pedals and wheel never covered
  (measured rects at 1612×720 and 844×390 in the test report).
- Headache stack (UR-001): entry-phone Low resolution 75% → 85% with
  real hardware MSAA (Low now renders direct to the antialiased
  canvas, dropping two fullscreen passes), gentler DRS/adaptive
  stepping frozen in menus, smooth deterministic camera shake,
  new Comfort Camera setting (default on: smaller FOV kicks, gentler
  follow/lead, halved shake/vignette, calmer lightning/indicators)
  and a Brightness setting (Soft/Normal/Bright; sandstorm exempt).
  No aspect distortion existed; verified undistorted at phone ratios.
- Lag (UR-003): Low direct render funds the sharper picture; city Low
  draw calls ~276 → ~230, Low shader programs 109–111 → 70 and the
  program cache now stabilises on preset cycling; frame pacing on the
  cap grid; allocation/pool early-outs. Still above the ~150 city
  call budget (partial, reason in test report).

### Interactive living world (per map)
- Forest: falling tree (warned, lands on shoulder/outer edge, centre
  always free), deer-family crossing, rain front + mist + fireflies.
- Snow: goat crossing, scheduled light snowfall, fogbank, avalanche
  roadside plume, fog.
- Desert: camel crossing, dust devil crossing, gusts, heat haze —
  sandstorm exactly untouched (cadence/fog/push/audio).
- City: crosswalk family + guard, ambient sidewalk walkers, showers/
  fog front, pigeons, construction soft-bump.
- Highway: sheep + shepherd crossing, rain fronts, tractor, leaves.
- All maps: animal/people crossings warned, gait-animated, honk-hurry,
  guaranteed clear before arrival, never hittable, +5 coin slow-down
  reward; reserved free lane traffic never spawns into; weather/world
  arbitration, anti-repeat, crash softening; Wild weather mode
  (AUTO/CALM/WILD, denser off-desert only); smooth hilly roads
  steepened on desert/forest/snow (city flat by design) with
  suspension/camera work so climbs/descents stay smooth.

### Gameplay, systems, economy (Phase 1 + 5)
- Gamepad steering actually works (D-pad + stick, per-frame poll, no
  stuck throttle); tilt calibration/release/iOS permission; touch
  wheel sensitivity applied once; auto-pause on blur/hide/portrait;
  settings-from-pause no longer simulates.
- Honest economy: lifetime coins only when banked, mission rewards
  only on completion, revive delta-based, seeded Daily Challenge and
  friend seed codes, upgrade costs halved, crate 500 → 150 with odds,
  Road Pass front-loaded, duplicate cosmetics convert to coins.
- Saves hardened: sanitiser, backup rotation, future-save quarantine
  (primary bytes never overwritten), import preview/confirm/undo,
  2 MB cap, two-tab guard, wipe removes all keys. Unit tests wired
  into `npm test` (save/economy, weather/hills, world events) plus a
  version-parity guard (`scripts/check-versions.mjs`).
- PWA: precache trimmed (non-starter cars runtime-cache, ~5.9 MiB),
  per-file install, cache-first versioned navigation, periodic
  update check, SW unregistered inside app wrappers.

### Visuals (Phase 3)
- Highway beige pyramids, forest tree wall, city facade texels
  (1024 → 2048 atlas, shop interiors, awnings, balcony rails), snow
  rock/snowline, night IBL scaling, contact-shadow reach/softness,
  traffic proportions/shut-lines/driver/plates (model gap remains
  partial), garage reflection/framing, true rear-view cockpit mirror,
  drying-tail weather, per-map road finishes. Previews/thumbs and the
  manifest hub screenshot re-rendered from the final build.

### UI / Urdu (Phase 4 + 5)
- Urdu 403 → 1,382 keys (EN/UR parity, missingUr []), full RTL
  mirroring; accessibility (focus trap, aria, tab pattern, scroll
  cues); back-button/history, stacked-card Esc, DRIVE THIS MAP fixed,
  profile sections, kid-readable garage stats, two-tap confirms,
  formatted numbers. No menu/icon redesign.

### Packaging (Phase 6)
- Version 1.12.0 everywhere (package.json, main.js, sw.js,
  index.html Settings line, README, build script; check-versions
  guards it). Release ZIP rebuilt with precache guard.
- Installable apps rebuilt from v1.12.0 (UR-005 parity): Android APK
  (same package id + same keystore, versionCode 1120, zero
  permissions) now with a file-chooser + share-sheet bridge so save
  export/import works in-app (SY-065); Windows portable exe and Linux
  AppImage rebuilt. v1.11.0 app files superseded.
- Keystore encrypted off-machine backup (SY-063) is still owed by
  parent/user — see KNOWN_ISSUES.

## v1.11.0 — 2026-12-16

AAA-graphics overhaul in six phases (audit → core rendering →
environments → vehicles/garage → UI/effects → performance/package),
from Waleed's assignment for realistic, futuristic, modern graphics
kids and 18–20-year-olds like, GTA Vice City as mood reference.
Gameplay, physics, economy, saves and `window.__game` hooks are
unchanged (hooks only added); the Desert sandstorm is untouched in
every phase (diff-verified). Free/procedural only; no new runtime
dependencies, network, ads, accounts or tracking; fully offline.
Evidence: `docs/GRAPHICS_AUDIT_v1.11.0.md`,
`docs/GRAPHICS_PHASE2..5_v1.11.0.md`, `docs/TEST_REPORT_v1.11.0.md`.
Headless verification only — real-phone FPS/heat/look on the itel
A60s remain UNVERIFIED until Waleed retests.

### Lighting, Low realism floor, sky, camera (Phase 2)
- Instanced contact shadows / baked AO for props, trees, lamps,
  buildings, traffic and parked cars (+1 draw call total), so Low
  (no shadow maps) keeps grounded, modelled scenery.
- Low gets a baked per-map grade lift and the fill light at 55%
  (was off); sharper near facades at identical texture memory
  (30 larger atlas cells); road sheen rebalanced (dielectric
  asphalt, damp not mirror); terrain/facade-base AO deepened.
- Grade/bloom pulled back from v1.10 neon; per-map sky/fog/sun
  naturalised (Desert unchanged); softer cirrus (now on Low),
  drifting gradient clouds, atmospheric-perspective landmarks.
- Chase camera lower/further with steering lead and frame-rate-
  independent easing; pop-free far LOD (merged-clutter detail tail
  drops beyond ~72% fog via drawRange, neon/signs beyond ~88%).

### Environments (Phase 3)
- Vegetation de-cartooned: irregular drooping pine tiers, branched
  broadleaf/street trees with offset leaf clusters, V-folded palm
  fronds, twiggy bushes/ferns, ribbed cacti — no cones, no
  lollipops, on every preset including Low.
- Landforms rebuilt as seeded multi-peak ridges: snow/highway
  mountains with patchy snowline, strata mesas, rolling forest
  hills with treelines, asymmetric dunes (scenery only).
- City facades gain ledges, bay fins, balconies, canopies, crown
  tiers and window-reveal shading; roads gain potholes, expansion
  joints, sand/slush streaks and raised cat's-eye studs.
- People/animals de-boxed (rounded forms, two-segment limbs,
  still face-less for kid safety) with contact-shadow footprints.

### Vehicles and garage (Phase 4)
- Player paint finishes rebalanced (light paint models instead of
  blowing out), smoked glass, LED DRL, brake-lamp flare, blinking
  amber indicators, wet-paint sheen in rain, cockpit mirror fixed
  (sRGB render target), headlight spot moved to the lamps.
- Traffic: in-shader classified colormap (paint/glass/tyre/trim),
  three extra factory colours per type, merged detail trim
  (bumpers, grille, plates, mirrors, arches), brake lamps that
  brighten, primitive bus/tuk-tuk/bike/ambulance rebuilt rounded.
  Same footprints/collision; detail LOD beyond 90 m.
- Garage showroom: softbox lighting rig, panelled walls with light
  slots, glossier floor/plinth, per-car paint-hue accent (gold for
  locked cars), closer framing, premium panel presentation.

### UI/menus and road interaction (Phase 5)
- Premium automotive design system: neutral charcoal-blue glass,
  steel-cyan accent, amber rewards, Rubik uppercase titles,
  de-rainbowed speed/combo/stat gradients, flat machined buttons,
  SVG avatar icons replacing emoji (save avatarIds unchanged).
  HUD layout, touch targets, realistic steering wheel and Urdu/RTL
  preserved; Low drops backdrop-filter blur across panels/HUD.
- Pooled road-interaction effects (preset-capped, nothing hangs in
  front of the camera): tyre spray, dust, snow roost, drift smoke,
  splash rings, glossy puddles, per-surface tyre-mark tints.
  Gentle distant lightning in heavy rain only. Sandstorm emits
  nothing new.

### Performance, previews, packaging (Phase 6)
- Draw calls/triangles profiled per map/preset vs the v1.10
  baseline; the apparent City phone-Low call creep (207 → 249 in
  single samples) was investigated with repeated runs and an A/B
  against the pre-Phase-5 build: seeded segment/traffic content
  varies City Low by ±25 calls run-to-run, and Phase 5 adds at
  most 3 calls by construction — no material Low regression, no
  visual downgrade made to buy speed. See TEST_REPORT_v1.11.0.
- Map previews (5× 1024×576 WebP), car thumbs (5× 480×270 WebP)
  and the manifest hub-narrow screenshot (720×1280 WebP)
  re-rendered from the v1.11.0 build; same paths/dimensions.
- Version bumped to 1.11.0 everywhere (Settings line included —
  the stale-version bug was fixed in Phase 2); release ZIP rebuilt
  with precache guard.

## v1.10.0 — 2026-12-14

Realistic-graphics transformation from Waleed's assignment: "the main
problem in the game is now of the graphics… I want graphics similar
to GTA Vice City… futuristic modernistic and likeable by children,
not only children but also young people at age of eighteen twenty…
It must have realistic type graphics." Gameplay, physics, economy
and saves are unchanged; the Desert sandstorm is untouched (he
called it perfect). This is a browser game on an entry phone, so
the honest target is the most realistic modern look that stays
smooth on his itel A60s — not GTA-level rendering. Evidence:
`docs/TEST_REPORT_v1.10.0.md`. Headless verification only — real
phone FPS/heat/look remain UNVERIFIED until he retests.

### Sky, light and colour (all maps, all presets)

- Deeper, more cinematic skies per map: neon-dusk violet/magenta/
  orange for Sunset City, azure zenith + warm horizon for Desert,
  alpine blue for Snow, teal-green + warm clearing glow for Forest,
  vivid motorway blue for Highway. Richer gradient curve, procedural
  cirrus streaks and a star field that fades in at night (sky shader,
  no extra draw calls).
- Stronger sun modelling with less flat hemisphere wash on every
  map; fog colours deepened and matched to the horizon so distant
  scenery keeps its colour instead of greying out.
- Medium/High/Ultra colour grade is richer (saturation/contrast up,
  filmic S-curve, cool-shadow/warm-highlight split tone); bloom
  strength/radius up with a slightly lower threshold so neon, LED
  strips and taillights glow. Low keeps skipping the grade pass
  (v1.9.2 sharpness trade) and gets its richness from the baked
  colours instead.

### Surface detail — killing the flat/cartoon read

- Two procedural multiply textures: fine grain on every
  vertex-colour prop, and clustered leaf dapple on foliage (new
  foliage clutter bucket, one extra merged mesh per segment).
  Trees, bushes, cacti and ferns no longer read as flat-colour
  primitives.
- Fuller vegetation: denser pine tier stacks with 11-sided jittered
  cones, more/smaller broadleaf canopy clusters, deeper greens,
  stronger leaf-light variation.
- Terrain detail up: stronger macro variation, finer ground tiles
  (~17x13 m), stronger bump relief, finer horizon ground.
- Landmarks brought nearer and darkened (snow rock faces, forest/
  highway ridges, desert mesa strata) so they read inside the Low
  fog cap instead of washing to pale silhouettes.
- Roads: finer, calmer asphalt aggregate (less chunky noise),
  deeper asphalt bases per map, stronger sky sheen (wet neon city,
  damp forest, motorway gloss).

### Cars, city and futuristic accents

- Showroom-gloss paint (lower roughness, more sky reflection on
  every finish, Low included), smoked mirror glass, brighter LED
  signature, polished alloys, deeper rubber, firmer contact shadow
  grounding, glossier traffic paint.
- Sunset City: lit windows at dusk (facade emissive up), stronger
  neon, glassier towers, brighter streetlight glow.
- Futuristic-modern touches, tasteful and kid-safe: cyan LED light
  strips on highway gantries with backlit signs, cyan rim light in
  the garage showroom, neon-edge glass UI (panel light strips,
  glowing primary buttons, glass HUD speed strip and pedals).
  Phone HUD layout, touch targets and the realistic steering wheel
  are unchanged; Low drops the glow shadows for performance.

## v1.9.2 — 2026-12-13

Phone-HUD / steering-wheel / Low-sharpness release from Waleed's
real-phone screenshot (Forest Trail, Chrome landscape, itel A60s, Low):
"everything is congested so much … I can't see the road", the car
looked blocky, it lagged, and he asked for "a real steering wheel
instead of this button type thing". Gameplay, progression, economy and
saves are unchanged; graphics remain realistic modern-game style, never
cartoon; the Desert sandstorm is untouched. Evidence:
`docs/TEST_REPORT_v1.9.2.md`. Headless verification only — smoothness,
sharpness and wheel feel on his phone are UNVERIFIED until he retests.

### Phone-landscape HUD decongested (desktop stays richer)

- One slim top strip: pause + camera + horn icons (44 px) at top-left;
  speed + coins + score + distance merged into one 44 px strip at
  top-right (was a 65.5 px card plus a five-button row under it).
- Map chip, hill chip, mission chip, combo callout and assist/lights/
  drift status chips leave the phone driving screen. The objective is a
  compact one-line chip that auto-hides after 7 s / 250 m (mission,
  time-trial and checkpoint objectives stay, as they carry live
  targets). "Clear skies / grip OK" no longer shows; active weather,
  clearing, ambient snow and BRAKE EARLY still show as a tiny chip.
- Lights and sound move to Pause (CAMERA / LIGHTS / SOUND buttons,
  same actions/settings); horn stays reachable while driving. Drift is
  a 54 px round hold button above the pedals; nitro is meter-only above
  the pedals (the NITRO pedal is the one touch control).
- Event banners and toasts shrink into a shallow top lane (max 44 vw,
  one toast at a time on phone); the duplicate toast under a world-event
  banner is removed. Popups move left of the road; captions/tutorial/
  weather tips/FPS counter clear the wheel and pedals; the sound prompt
  hides while driving. Measured at 806x360 CSS (1612x720 image) and
  844x390 in a busy state: **zero HUD overlaps, centre clear, every
  touch target >= 44 px** (before: overlaps at both sizes, centre
  blocked at 1612x720).

### Real steering wheel

- The yellow STEER button is replaced by an original inline-SVG wheel:
  leather rim with stitching and grip highlights, three metal spokes,
  centre hub/airbag cover with emblem, top centre marker and a steering
  column behind it. No external assets.
- The whole rotor turns with steering (±135° at full lock), including
  keyboard/gamepad/tilt/button-scheme steering. Touch drag is angular —
  grab the rim and turn it like a real wheel (top dragged right steers
  right, bottom dragged right steers left); a near-hub grab falls back
  to horizontal drag. Release springs back through the existing steering
  lerp. Sensitivity/response and PC keyboard steering are unchanged.
  Touch-size S/M/L still scales it.

### Low performance + sharpness rebalance

- **Root cause of the blocky car:** Low capped DPR at 1.25 and DRS
  stepped down above 22 ms average frame time to a 0.7 floor, so any
  ~30 fps phone collapsed to ~0.66x CSS pixels (measured 0.656 in the
  before capture) and upscaled mush.
- Low now targets a stable ~30 fps: DPR cap **1.4**, DRS steps down only
  above **34 ms**, recovers below 24 ms, floor **0.85**. The entry-phone
  default (Low, 75% resolution, existing saves included — no migration
  needed) starts at **1.05x CSS px** and can never drop below
  **0.8925x**. Medium+ DRS behaviour is unchanged.
- The extra pixels are paid for with cheaper Low work, same art: clear-
  weather fog/draw cap **360 m** (City 350, Forest already 320; weather
  fog and the 70 m fairness floor untouched, far road/landmarks still
  close the horizon), colour-grade fullscreen pass off on Low (+3%
  exposure replaces its lift), fill directional light off on Low (sun +
  hemisphere + sky IBL remain), headlight spotlight truly hidden when
  off, ambient particles 35% -> 22% (97 -> 61 drawn), rain cap
  40% -> 30%, smaller sun-glow overdraw, segment-visibility scan
  throttled to 4 m granularity, and no backdrop blur / lighter shadows
  in the phone HUD. Shadows and bloom were already off on Low.
- Headless Low draw calls (844x390, DPR 2, Calm, same harness before/
  after; segment/traffic content is randomised so small deltas are
  noise): City 246 -> 229, Desert 133 -> 128, Snow 155 -> 153,
  Forest 155 -> 157, Highway 156 -> 161 — while rendering 12% more
  pixels linearly (0.9375 -> 1.05) with one fewer fullscreen pass and
  one fewer light. SwiftShader frame times are not phone numbers.

## v1.9.1 — 2026-12-13

Bug-fix release from Waleed's real-phone play of v1.9.0: (1) "while
playing the ground comes in front" on Desert Dunes — checked on all
five maps; (2) the car driving sound hurt his head. Art direction,
gameplay, progression and saves are unchanged; graphics remain
realistic modern-game style, never cartoon. Evidence:
`docs/TEST_REPORT_v1.9.1.md`. Headless verification only — how it
feels/sounds on his phone is UNVERIFIED until he retests.

### Ground coming in front of the car (all hill maps)

- **Root cause:** the distant ground was one huge FLAT plane whose
  height followed only three sampled road heights (at the car, 40 m
  behind, 60 m ahead) minus 0.3 m. On a crest, the road 100–200 m
  ahead can dip metres below that plane, so the flat sheet sliced
  across the descending road and covered it — the ground literally
  came in front of the player. A 200-seed × 20 km simulation of the
  old formula put the plane up to **9.38 m above the road ahead on
  Desert**, 6.47 m on Snow, 5.63 m on Forest and 5.07 m on Highway
  (City is flat, unaffected). Headless before-screenshots show the
  road vanishing into a sand/snow/grass sheet at the horizon.
- **Fix:** the far ground is now a subdivided ribbon (same single
  draw call, +~250 triangles) whose rows follow the actual road
  height profile along its whole length, always below the road and
  below the side-terrain valleys (offset per map from terrain
  amplitude). It updates only when the car has moved ≥0.5 m (129
  height samples), so phone performance does not regress. It can
  never cover the road, the car, or the view, at crests, dips or
  segment boundaries, in chase or cockpit camera. New read-only
  `__game.groundState()` probe measures the worst plane-over-road
  clearance live.
- **Same-class intrusions found while checking all maps:** snow
  plough drifts were built lengthwise across the road (a 7 m bank at
  x=±8 reached x≈3.7, into the outer lane); they now run along the
  road at x=±8.4, clear of the lanes. Near-road desert dunes could
  reach x≈6.8 (shoulder) at worst-case size/rotation; dune size is
  now capped so the mound edge always stays beyond x=10.8, clear of
  road and shoulder.

### "A blurry sand thing was coming in front" (Desert, not the sandstorm)

- Waleed clarified the blurry sand mass in front of him was **not**
  the sandstorm ("sandstorm was perfect, don't remove it"), so the
  sandstorm dust wall and its sideways dust particles are
  **untouched** in this release.
- **Root cause:** two always-on particle pools did not scroll with
  the treadmill world and could sit at the camera lens, where
  size-attenuated point sprites render as huge soft orbs. (1) Tyre
  dust/spray spawned at the rear tyres (z≈1.7–1.9, between car and
  chase camera) and hung motionless for its whole life — on Desert
  the dust trail plus surface spray stack ~14 big additive sand
  orbs right in front of the chase view. (2) Ambient dust/snow/
  leaves spawned over z −180…+40 and never moved in z, so points
  near the lens hung as permanent blurry blobs (visible in the
  before-screenshots on Desert/Snow/Forest). Rain drops could spawn
  up to 12 m behind the camera at size 1.6, and fireflies up to
  z+10 — same blob class on Forest/City/Highway.
- **Fix:** ambient drift now streams past with the world (slight
  parallax) and recycles far ahead, never nearer than z=−14; burst
  particles (tyre dust, spray, coin pops) scroll with the world and
  are killed before the camera plane (z>3.0), and their sprite size
  drops 0.55→0.36; rain volume stays ≥14 m ahead of the lens with
  smaller streaks (1.6→1.15); fireflies stay ahead (z≤−14). New
  read-only `__game.particleState()` probe reports the nearest
  ambient/burst point so QA can prove nothing sits at the lens.
  The warned sand-drift event mesh was inspected (low sand mounds
  on one outer lane, sign first) and left as designed.

### Downhill road piece appearing/disappearing (all maps)

- Waleed, after more play: "when we are moving from a hill to
  downwards, some piece of the road is still being showing and it
  disappears suddenly then."
- **Root cause (reproduced headlessly):** distance culling hid
  far-detail clutter (dunes/trees/rocks) at 80% of fog range and
  whole segments at fog-far + 20 m. Instrumented drives logged
  clutter popping in/out at only **58–69% fog on Desert** and
  62–76% on Forest, and Forest segments flipping at 91–100% fog —
  on a downhill sight-line that far piece is silhouetted against
  the sky, so it visibly appears/vanishes. Fog colour also only
  blended 30% toward the horizon colour, so 100%-fogged road still
  silhouetted. Bent/displaced segment geometry also kept stale
  flat bounding spheres, risking frustum-cull at crests.
- **Fix:** clutter now hides only with its segment, 60 m beyond
  fog-far (nearest edge 40 m past 100% fog); fog colour blends 80%
  to the horizon so distant road melts into the sky; a one-draw-
  call far road strip drapes the hill profile from z−380 to the
  horizon so the road never visibly ends where segments recycle;
  bounding spheres recompute after bending/displacing. After-fix
  instrumented drives: **zero flips on Desert/Snow/Highway, flips
  only at 100% fog on Forest/City** (hill maps keep a +60 m cull
  margin; flat City keeps the old limit to save draw calls).
- Loose-surface patches also shrank and feathered: Desert sand
  patches were 9–11 m × 39 m hard-edged sheets covering nearly the
  whole road (a blurry sand mass in front); now 6.5–8.5 × 20–30 m
  with alpha-feathered edges and finer grain. Dirt/ice patches
  feathered likewise. Grip logic unchanged.

### Driving sound that hurt his head

- **Root cause:** the engine was a sawtooth + square sub-oscillator
  through one resonant lowpass (Q 1.2) opening to ~2.5 kHz at speed,
  fundamental up to ~400 Hz on the high-revving cars, with the two
  gain paths summing — a piercing harmonic drone exactly in the
  band phone speakers emphasise. Tire screech was a 2.6 kHz
  bandpass at high gain; nitro/whoosh/gear sounds were sawtooth
  sweeps to 1.2–2.6 kHz.
- **Fix — a different, softer engine:** custom limited-harmonic
  waveform (fundamental + gentle 2nd/3rd/4th, no saw/square) plus a
  sine sub, through two lowpass stages in series (Q 0.55, no
  resonance peak), pitch capped (~42 + 0.72/km/h, per-car tone
  compressed), filter capped at ~1 kHz, gains roughly halved, and
  every parameter smoothed so there is no zipper/drone harshness at
  any speed or RPM. Per-car character remains (tone/filter), just
  pleasant. A master limiter (DynamicsCompressor) stops stacked
  sounds peaking. Tire screech lowered to ≤1.5 kHz at a third of
  the gain; whoosh/nitro/boost/gear/horn sweeps are triangle/sine
  with capped pitch and volume; wind/rain/weather beds and music
  hats/bass softened. All volume sliders and mute keep working
  exactly as before; procedural WebAudio only, no new assets.
  New read-only `__game.engineAudioState()` / `engineModel()`
  probes expose the caps for verification.

### Preserved

All five maps, five cars, modes, progression, garage, menus,
controls, saves (schema v5, untouched), Urdu/RTL, PWA
install/offline (`APP_VERSION` 1.9.1, cache `apex-cockpit-v1.9.1`),
and `window.__game` hooks plus the two new read-only probes above.

## v1.9.0 — 2026-12-13

Phone-performance + dynamic-world release, built from Waleed's itel A60s
phone test (installed fine, but congested screen, real lag, distorted
car images), his friend's mobile-optimisation prompt, and the dynamic
world spec. **Art direction is unchanged and deliberately realistic,
modern-game style — not cartoon.** Smoothness on phones comes from
defaults, resolution/quality scaling, texture caps/compression and
pooling/merging; Low is the same realistic game rendered lighter, and
High/Ultra on PC keep full detail. Vanilla JS + Three.js, no bundler,
no new runtime dependencies, no network/ads/accounts/tracking, free
tools only, fully offline. Evidence: `docs/TEST_REPORT_v1.9.0.md`.
Headless verification only — real-device FPS/feel UNVERIFIED.

### Phone pain first (lag / congestion / distortion)

- **Entry-phone defaults, once:** before the renderer starts, device
  signals (coarse pointer, phone-sized screen, `deviceMemory`, cores,
  mobile UA) decide whether this is an entry phone. If so — fresh
  install or existing save — graphics become **Low, 75% resolution
  scale, shadows off, bloom off, particles Low, Auto graphics ON**,
  stamped once via `settings.gfxProfileVersion` so a later manual
  choice is never overwritten. A toast explains it. Desktops and touch
  laptops keep their saved/default preset. This fixes the root cause:
  v1.8.0 defaulted to High/100%/shadows/bloom and only benchmarked
  fresh profiles, so an installed entry phone lagged from frame one.
- **Quality ladder Low/Medium/High/Ultra** with DPR caps
  1.25/1.5/1.75/2 × resolution scale × dynamic resolution. Phone Low
  default renders at ~0.94× CSS pixels (844×390 → 791×365 headless)
  instead of collapsing to 0.45× (379×175) — sharper and more
  realistic, while shadow/bloom/MSAA passes stay off. DRS floor raised
  0.6 → 0.7. Medium: 1024 shadows, gentle bloom, MSAA 2 (0 on small
  coarse screens). High: 2048 shadows, bloom, MSAA 2. Ultra (new,
  PC-focused, never a phone default): DPR 2, 2048 shadows over a wider
  ±75 m extent, strongest bloom, MSAA 4 (2 at DPR ≥1.75), full
  textures/anisotropy 8, denser particles/actors. Auto steps
  Ultra→High→Medium→Low without changing the saved preset.
- **Resize/rotation:** one consolidated resize path for window resize,
  `orientationchange` and `visualViewport` changes; camera, composer,
  bloom, cockpit cluster and garage aspect all follow; DPR changes
  re-apply graphics; no stretching (aspect error 0 at 844×390,
  932×430, 1280×720, 1920×1080, 2560×1080, 390×844 headless).
- **Textures:** map previews PNG 1280×720 (1,411,936 B) → WebP
  1024×576 (248,266 B); car thumbs PNG (200,217 B) → WebP 480×270
  (76,678 B); manifest narrow screenshot PNG (298,339 B) → WebP
  720×1280 (78,036 B). KTX2 was not used: it needs a transcoder/wasm
  dependency, against the no-new-dependencies rule; WebP + procedural
  caps are the pragmatic free route (recorded deviation). On mobile-cap
  devices every canvas texture dimension is capped at 1024 (facade
  atlas 1024×1024, neon 1024×597 headless) with identical layout/UVs;
  anisotropy capped at 4 (desktop/Ultra 8). Embedded GLB textures were
  already ≤1024.
- **Congestion:** phone-landscape HUD is one slim top band — compact
  map/objective/weather chips, icon-only camera button, duplicate
  combo/stat labels hidden, smaller speed instrument, sound prompt
  shrunk clear of the buttons; menus hide tagline/tips/XP bar and
  compact cards/nav. Every touch target stays ≥44 px; speed, coins,
  score, distance, objective, weather warning and nitro always show.
- **Distortion:** all car/map imagery is true-aspect — 16:9 boxes
  and/or `object-fit: contain` on a dark glass backdrop in hub cards,
  mode cards, garage thumbs/loading, upgrades, unlock celebration,
  map hero/rows and time-trial rows. The whole car/preview is always
  visible; nothing is stretched or heavily cropped.
- **Pooling/instancing/leaks:** traffic/props/coins/palms/lamps were
  already pooled/merged/instanced; v1.9.0 keeps that, adds pooled
  merged actors for every new event (Low caps animated groups),
  removes per-frame `Object.keys`/filter-sort allocations in touched
  hot loops, and reuses scratch arrays. Traffic GLB instancing and
  player-car primitive merging were deliberately not done: vehicles
  move/rotate independently with variants, lights, wheels, cockpit
  hiding and customisation, so the risk to the realistic look outweighed
  the estimated saving (recorded deviation).

### Dynamic world + progressive difficulty

- **World Director** (`js/world-events.js`, pure, seeded, Node-tested):
  one reusable randomized event system arbitrating road events and
  roadside extras against the Weather Director — forecast → warning →
  active → cooldown, per-map whitelist, per-event + global cooldowns,
  min-stage gates, mode weights (Convoy/Coin Rush), Daily Challenge
  determinism. Hazards never warn/start during weather hazards or
  warnings, invulnerability, tutorial, or without a verified free
  lane; warnings never overlap. Calm suppresses hazards (wonders and
  rewards remain); Free Drive hazards are visual-only; Reduce Motion
  gentles actors; Low reduces actor counts. Existing wave/coin/bonus/
  pace-car/day-night/convoy and oasis/ramp/tumbleweed/log/bridge/deer
  migrated onto it — no duplicate systems.
- **Five difficulty stages** at 0/800/2,000/4,000/7,000 m, multipliers
  blended over 200 m: traffic interval gradually shortens (fixing the
  old inverted term that made traffic rarer with distance), traffic
  speed capped at ×1.25, loose-patch chance and hazard weight rise
  within caps, rewards scale so harder pays more. Easy caps at stage
  3, Free Drive at 2, Mission/Time Trial at 4. Stage-ups are announced
  kindly, never over a weather warning. No save-schema change.
- **New life per map (all pooled, procedural, kid-safe):** City —
  sidewalk walkers + kerb crossing guard who waves, construction
  narrowing one outer lane with cones/barriers/signs and a guaranteed
  free lane, market stalls, pigeons scattering from the sidewalk.
  Desert — camel caravan resting roadside, roadrunner on the shoulder,
  circling eagle, warned sand drift over one outer lane. Snow — goats,
  arctic fox, warned snow drift, side-slope snow cloud (never onto the
  road). Forest — rabbit, butterflies, warned fallen branch in one
  outer lane with free centre. Highway — rest area, hot-air balloons,
  sheep behind the fence, tractor on a parallel farm track, roadworks
  taper, rainbow. Animals and pedestrians are never in driving lanes
  and never collision victims; honking makes people wave back.
- **Sound:** procedural event cues through the existing volume buses
  with captions (EN + Urdu strings for every event) and an overlap
  cap; no new audio assets. Water/pond shimmer is a cheap material
  sine; vegetation vertex-shader sway was skipped as risky for program
  count on entry GPUs (recorded deviation).

### Preserved

All five maps, five cars, modes, progression, garage, menus, controls
(keyboard/touch/tilt/gamepad), saves (schema v5; only additive
`settings.gfxProfileVersion`), Urdu/RTL, PWA install/offline
(`APP_VERSION` 1.9.0, cache `apex-cockpit-v1.9.0`), and
`window.__game` hooks plus new `worldState()`, `forceWorldEvent()`,
`difficultyState()`.

## v1.8.0 — 2026-12-13

Premium visual transformation of the v1.7.0 game — **visual only**.
Same gameplay, physics, controls, progression, economy, save
(`apex_save_v1`, schema v5, migrated in place, never wiped), settings
and `window.__game` hooks (plus one new read-only `vehicleState()`
probe). Vanilla JS + Three.js, no bundler, no new runtime
dependencies, no network/ads/accounts/tracking, free tools only.
Every new texture, sign, prop and piece of set dressing is
procedural (canvas textures + merged geometry in code) — no new
external assets, so no new licences. Full evidence:
`docs/TEST_REPORT_v1.8.0.md`. All verification was headless
(Chromium + SwiftShader software WebGL); real-device look and frame
rate are UNVERIFIED — see `docs/KNOWN_ISSUES.md`.

### Lighting & rendering

- Per-map ACES exposure, sun/hemisphere/fill retuned; night exposure
  floor lifted so night driving stays readable. New colour-grade
  pass after OutputPass (per-map saturation/contrast/tint/vignette,
  shadow lift, dither) on **every** preset including Low.
- Bloom/glow blow-out fixed: bloom threshold 0.95 → 1.0, tighter
  radius/strength, smaller/fainter sun-glow sprite with elevation
  falloff, softer lamp glow/pools, neon and headlight cones. The
  giant white "UFO" orb in Sunset City is gone.
- Shadows reach further (frustum ±40 m → ±60 m High / ±50 m Medium,
  centred ahead of the car); Low keeps the grade, glow, skid marks,
  ambient particles (35%), headlight cones and a stronger contact
  shadow — only the shadow pass and bloom stay off, so Low no longer
  falls off a visual cliff.
- Anti-aliasing root cause fixed: the composer's render targets had
  no MSAA samples, so `antialias:true` never reached the driving
  view. Now High 4× (2× when device DPR ≥ 1.75, so phones are not
  paying 4× pixels × 4× samples), Medium 2×, Low 0.
- Sky/clouds: horizon haze band, procedural multi-puff clouds
  (still one merged mesh), clouds fade at night/under weather.
  Per-map sky identity (desert heat haze, snow overcast, forest
  green band, highway clear, city warm sunset).
- Ambient occlusion is an honest approximation, **not SSAO**: baked
  terrain vertex AO (valleys/steep faces darker) + the player
  contact blob (its length/width were swapped; fixed). Ambient
  snow/dust/leaf particles shrunk — no more giant foreground blobs.
- PMREM environment rebuilt per map from the sky with a tighter sun
  disc and a horizon reflection ring, so paint/glass reflections
  match each map.

### Environments (all five maps)

- Roads repainted at 512×1024: two-tone aggregate, tar seams,
  repair patches, cracks, polished tyre bands, worn markings; the
  5 m dash cycle is continuous across segment seams and patches
  never repeat every 40 m. Every map's shoulder is textured now,
  with the detail at the road edge on both sides.
- Terrain at 512 px with bump: sand ripples + pebbles, snow drifts
  + sparkle, forest grass/clover/leaf litter, highway pasture mow
  bands + wildflowers; ~30 m vertex tint breaks the tiling.
- Distant landmarks are one merged flat-shaded mesh per map (was up
  to 24) with two depth layers inside the fog, so mesas, rock
  mountains and treelines actually read.
- **Sunset City:** three facade styles (art-deco, modern banded
  glass, classic shutters) with four window states (warm-lit,
  cool-lit, sunset-reflecting, dark), a half-resolution emissive
  twin atlas so windows/shop glass/signs glow at dusk and night,
  taller shopfronts with fitted sign bands and warm interiors,
  plinths/cornices/parapets/awnings/setback tiers, back-row towers,
  rooftop props (water tank, AC, antenna, vent, solar panel,
  garden), two-layer skyline + merged distant towers, cross streets
  with zebra crossings/railings/kerb ramps, rebuilt traffic lights
  with a visual cycle (mostly green, never gates the player),
  detailed streetlights on **both** sidewalks (still instanced),
  street trees/planters/benches/bins/hydrants/newsstands/post
  boxes/bus shelters/bollards/cones, curving palms, a striped
  festival balloon above the rooftops, direction finger signs
  (BEACH →, ← ZOO, …) and two new kid-friendly billboards
  (APEX COINS, SUNSET ZOO). "NEON NIGHTS BAR" is now
  "STARLIGHT ARCADE" (kid-safe). Wet sidewalks/curbs and stretched
  lamp pools in rain.
- **Desert Dunes:** sun-bleached asphalt with sand-drift tongues,
  stratified mesas + talus buttes + gradient dunes, saguaro/barrel/
  prickly-pear cacti with flowers, agave, dry grass, delineators.
- **Snow Peaks:** dark cleared asphalt (never white) with snow
  tongues and icy sheen, packed-snow shoulder with plough scrape,
  dark rock mountains with irregular snowlines, snow-draped pines,
  plough banks, snow fence, orange delineators.
- **Forest Trail:** dark leaf-strewn asphalt, dirt shoulder,
  layered treeline ridges, branched broadleafs + skirted pines
  (no more "lollipop" trees), ferns, mushrooms, mossy logs, fences.
- **Highway Hills:** proper motorway markings with cat's-eye studs
  and rumble grooves, W-beam guardrails with reflectors, truss
  gantries with legible signs, concrete overpasses, rocky cuttings,
  mile markers, direction signs, power poles with
  braces/insulators/transformers, richer fields. (A tunnel portal
  was deliberately skipped — it would hide traffic/crest sight
  lines.)

### Vehicles

- New material system: paint is a physical clearcoat material with
  metalness 0.08 (was 0.5 — Solar Fang's Racing Yellow rendered
  lime-green; it is true yellow/gold again), environment intensity
  follows the **chosen** colour's luminance, finishes
  gloss/matte/metallic/chameleon (iridescence, no hue shift).
  Spoiler uses the same paint factory. Low preset falls back to a
  standard material at load.
- Flat-shaded primitives merge into a handful of vertex-coloured
  buckets per car (trim/metal/interior/brake/caliper…): player cars
  drop from ~100 meshes to 45–47. Every material is cloned per
  instance — customise changes can no longer leak through shared
  cached GLB materials.
- Animated lights: DRL/headlights, tail lights, **brake lights
  (there were none)** with red glow, caliper heat glow under hard
  braking, headlight glow sprites. Exhaust flames: blue on nitro,
  or the customise flame colour under acceleration — the existing
  customise option is finally visible in 3D. Cockpit fill light
  softened so vents/spokes are shaped, not blown white.
- Traffic/parked cars cast shadows (they never did), get
  head/tail lamp detail, taxi roof signs, blinking police light
  bars (steady under Reduce Motion) and subtle paint-tint variety
  (police/taxi identity preserved). Primitive bus/tuk-tuk/bike/
  ambulance detailed to match.
- Honest limit: paint primitives in the GLBs have **no UVs**, so
  there is no texture-based panel-line/flake detail — definition
  comes from the models' own gap/arch/seal geometry + clearcoat.
  No indicator/reverse animation (no system exposes them); amber
  lamps glow gently. Metro Cruiser Silver Blue still reads pale in
  bright sun — factory colour kept for identity.

### Garage showroom

- The old backdrop sat **behind the camera** — that is why the car
  floated small in a dark void. Now a full cylindrical studio:
  paneled wall with neon bands, 12 light pillars + ceiling strips
  (one emissive draw call), raised plinth with smoked-glass top,
  polished floor ring, contact shadow, drifting dust motes
  (High/Medium). The reflection under the glass is coloured from
  each part's real colour (a red car reflects red). **No planar
  reflector** — the vendor has none and it would double car draw
  calls; the under-glass fake reads as a polished floor at all
  tiers.
- Hero framing: car ~1.52× its length from camera (was ~2.1×),
  centred on the plinth, offset clear of the panel in
  garage/customise/photo, portrait and ultrawide aware, gentle
  idle drift (off under Reduce Motion / in photo).
- Loading: a procedural silhouette + shimmer card appear instantly
  — never an empty turntable; swaps happen only when the new model
  is ready, with a reveal settle. Locked cars stay visible (kids
  want to see the prize) with a lock badge, their own unlock
  progress bar and greyed thumbs.
- Glass info panel, rarity pill follows the class, glowing stat
  bars, before/after upgrade bars, narrower customise dock with
  the car fully visible, accurate swatches with the paint name in
  text, underglow/flame preview on the showroom car.

### Menus & screens

- One dark cinematic glass design system (tokens in
  `css/tokens.css`): cyan = interactive, gold = rewards, brighter
  body text for young readers, Fredoka titles, pill tabs/chips,
  focus ring + glow, entrance motion killed by Reduce Motion.
  Backdrop blur is panel-sized only, never full-screen, and sheds
  at effective Low.
- Hub fits 1280×720 with nothing cut off; map select shows all 5
  maps without scrolling; modes is a 4×2 grid where every card has
  real preview art; shop tiles show real paint swatches; loading
  is a branded screen with procedural art and the same real byte
  progress; pause/results/level-up/car-unlock/spin/onboard/rotate/
  iOS-install/update-toast/photo/replay/break-reminder all in the
  same system. Urdu/RTL and high-contrast verified; Nastaliq
  clipping fixed. Responsive 844×390 → 2560×1080 + portrait.

### In-game HUD

- Decluttered into columns that can never overlap: left info column
  (pause, map/mode, objective, weather, slope — the weather chip no
  longer floats over the road vanishing point), centre mission/
  timer pills, right speed instrument + buttons + status stack.
- Speed instrument: 40 px tabular numerals, unit pill, segmented
  gradient bar, coin/score/distance stat pills, nitro-active ring.
  Cockpit cluster canvas redrawn (glass binnacle, value arcs,
  tapered needles, gear pill, nitro lamp) — same values, needle =
  digital = HUD exactly, exactly one gauge set as in v1.7.0.
- Premium touch wheel/pedals/steer buttons, glass nitro card with
  ready/active/cooling states, combo/toast/popup/caption pills,
  tutorial bubble. Hit areas unchanged except the nitro pedal,
  which finally has a real size (below).

### Performance

Headless, Phase 0 method (median of 5, chase, traffic off, calm,
adaptive off, 1280×720) — draw calls/triangles are real renderer
counts, **not** device frame times. Call counts drift with the
scenery mix at the sampling point; triangles are the stable
comparator.

| Map | High calls v1.7.0 → v1.8.0 | High tris | Low calls v1.7.0 → v1.8.0 |
|---|---|---|---|
| Sunset City | 378 → 286 | 165.6k → 210.6k | 262 → 219 |
| Desert Dunes | 304 → 182 | 165.9k → 178.7k | 185 → 124 |
| Snow Peaks | 313 → 188 | 181.0k → 198.8k | 205 → 127 |
| Forest Trail | 300 → 175 | 228.3k → 231.8k | 199 → 123 |
| Highway Hills | 312 → 218 | 190.4k → 219.2k | 205 → 155 |
| Garage | — → 91 | — → 124.2k | — → 66 |

Draw calls are down on every map/preset despite far richer
scenery (merged landmarks/clutter, vehicle buckets, instancing);
triangles are up where the new detail lives — that trade is
reported, not hidden. Also: facade atlas scales with the chosen
preset (4096/3072/2048, emissive half — city texture memory
~146 → 99.5 → 66 MiB; a manual preset change repaints once,
adaptive drops never repaint mid-drive), garage reflection and
wheel-shadow casters trimmed, far clutter hides beyond 80% of fog
range, anisotropy capped sensibly, particle pools simulate only
the drawn subset, HUD writes are change-only, and the unused
`RoomEnvironment.js` left the precache (67 entries, ~14.1 MiB).
DRS/adaptive behaviour unchanged and re-verified by simulation.

### Bug fixes (found during the visual work)

- **Results screen crash (pre-existing in v1.7.0):** `showResult()`
  shadowed the i18n `t()` with a local element variable, so mission/
  time-trial completion threw and the results screen never showed.
  Renamed; real mission completion now reaches the results screen.
- **City buildings on the sidewalk / neon buried:** building fronts
  landed at |x| 4.5–13.2 (4% inside the road edge) and every wall
  neon/blade sign sat ~2.8 m inside the facade, invisible. Fronts
  now sit at the sidewalk back edge; signs are visible and legible.
- **Traffic lights faced away** from the driver (backplate shown);
  heads now hang over the road edge with lamps facing traffic.
- **Spin prize never shown:** `openSpin()` set "You won: …" then
  `refreshSpin()` cleared it. The prize text now stays.
- **Blank mode/map art:** lazy images inside a hidden overlay never
  loaded; mode/map images are eager now.
- **Photo/Replay broken-image icon** before first capture: the
  empty-`src` image is hidden until a capture sets it.
- **Touch NITRO pedal had no size** (53×23 px, under the 44 px
  floor); now a 76 px circle (66 px on short screens), gas/brake
  sizes kept. Status stack no longer hides behind nitro on short
  screens; speed instrument no longer overlaps the button row.
- Snow plough banks lapped into the road edge; moved out clear.
  Shared-material mutation, stale custom paint after reset, plate
  cover colour and paint lookup by name (vs id) fixed with the new
  vehicle material system. The city map description no longer
  references another game. Update toast fade keyframes, Urdu
  button clipping and RTL hero overflow fixed in the menu pass.

### Preview art & packaging

- Map previews (`assets/previews/*.png`, 1280×720), garage thumbs
  (480×270) and the manifest narrow screenshot (1080×1920)
  re-rendered from the new visuals and palette-quantised
  (previews ~256–304 KB each, thumbs ~38–42 KB — smaller than the
  art they replace); manifest wide screenshots are the new
  city/desert previews. Same filenames/dimensions, so the
  precache list is unchanged in shape (67 entries, ~14.1 MiB).
- Version 1.8.0 everywhere current (`package.json`, `sw.js`
  `APP_VERSION` → cache `apex-cockpit-v1.8.0`, README, in-game
  Settings string); dated historical mentions stay.

### Honest limits

- No planar reflection, no SSAO, no panel-line textures (no paint
  UVs) — approximations are labelled where they live above.
- Facade atlas is softer on Medium/Low by design; MSAA is 2× at
  DPR ≥ 1.75 on High (edge quality on a real phone UNVERIFIED).
- Real-device FPS/thermals, touch/tilt/gamepad feel, backdrop-blur
  cost, clearcoat cost, atlas-repaint hitch, far-clutter pop,
  install acceptance and audio/haptics are UNVERIFIED — headless
  SwiftShader only. See `docs/KNOWN_ISSUES.md` and the 10-minute
  phone test in `docs/TEST_REPORT_v1.8.0.md`.

## v1.7.0 — 2026-12-12

Map-aware weather, one cockpit gauge, drivable hills, lifetime-coin car
unlocks, a finished installable offline PWA, graphics/performance and
UI/Urdu passes, and map extras with a day/night cycle. Surgical changes
on the v1.6.0 game — same save (`apex_save_v1`, schema v5, migrated in
place, never wiped), same `window.__game` hooks plus new ones noted
below. Vanilla JS + Three.js, no bundler, no new dependencies, no
network/ads/accounts/tracking. Full evidence:
`docs/TEST_REPORT_v1.7.0.md`.

### Weather Director (Task A)

- **New `js/weather.js`** (precached): a distance-driven director with a
  per-map whitelist — Desert Dunes: sandstorm/heat haze/dust devil
  (rain can NEVER start there); Snow Peaks: snowfall/fog bank/
  avalanche (never rain); Forest Trail: rain/fireflies/mist;
  Sunset City + Highway Hills: rain/light fog. Snow weather exists
  only on Snow Peaks, sandstorms only in the desert.
- **Cadence:** first desert sandstorm at 1.2–1.8 km, then every
  ~2.5–3.5 km; snow fog bank ~1.5 km then ~every 3 km; forest rain
  ~90 s or ~1.5 km, whichever first; gentler moments in between.
  Phases forecast → **4 s warning** (banner + tip) → ramp-in → active
  → ramp-out → 25 s cooldown. Fog/particles/light/audio lerp with
  intensity; every weather keeps fog.far ≥ 70 m (fairness floor).
- **Real effects:** sandstorm grip 0.65 + crosswind, dust devil 0.8,
  rain wet grip 0.82, snow fog grip 0.6 and **brake ×0.55** with a
  BRAKE EARLY indicator. Free Drive shows weather without the grip/
  brake penalties. Weather **Auto/Calm** setting (Calm: no hazards);
  the old rain toggle/setting migrates away, and `?rain=1` / `setRain`
  are refused on maps where rain is impossible.
- Hooks: `weatherDirector.state()/force()/mapRules()/clear()`,
  `weatherState()`, `rainState()`.

### One cockpit gauge (Task B)

- Exactly **one speed gauge set** in every camera: cockpit shows the
  live 3D cluster (canvas dials anchored per car in `data/cars.js`
  `clusterAnchor`, needle/digital/gear/RPM from the same sim state as
  the HUD number — they always agree), the baked-in cluster quad and
  the HUD speed readout are hidden; chase view shows the HUD readout
  only. Dial max per car (180–260 km/h, mph-aware, upgrade-aware),
  nitro-ready lamp. Hooks: `cockpitGauges()`, `clusterState()`.

### Drivable hills (Task C)

- **New `js/hills.js`** (precached): seeded analytic hill fields for
  Desert/Forest/Snow/Highway (height ±~4–6 m, max slope ≤ ~7.2°,
  gentle start, crest sight distance ≥ 55 m cockpit / 67 m chase at
  worst curvature — no hidden crests); **Sunset City stays exactly
  flat**. Road, car, camera, traffic, coins and scenery follow the
  same height function; grade acceleration is real (uphill slows,
  downhill speeds, braking helps uphill / hurts downhill). UPHILL/
  DOWNHILL HUD chip. Same seed = same hills (Daily Challenge fair).
  Hooks: `hillState()`, `roadHeightAt/SlopeAt(+Dist)`,
  `setHillAmplitude()`.

### Cars unlock by lifetime coins (Task D)

- Cars unlock **free** at lifetime-coins-earned milestones — Metro
  Cruiser 2,500, Trail Titan 6,000, Solar Fang 12,000, Apex Storm
  25,000 (`unlockAtCoins` in `data/cars.js`). Spending never delays an
  unlock; every coin grant path (driving, quests, daily, spin, Road
  Pass, levels, missions) counts. Optional skip-ahead buys the
  remaining gap from the wallet.
- **Celebration card** the moment a car unlocks (queued safely to
  pause/results/quit if crossed mid-run), next-car progress on hub,
  garage and both results screens. Returning players are granted
  every car their lifetime earnings already cover, with one summary
  card; migration never re-celebrates. Hooks: `unlockState()`,
  `grantCoins()`, `checkCarUnlocks()`.

### Installable offline PWA (Task E)

- Finished manifest (id, standalone + window-controls-overlay,
  maskable icon, wide + narrow screenshots, Play/Garage shortcuts)
  and versioned service worker (`apex-cockpit-v1.7.0`, 68 precache
  entries, ~15.3 MiB — the whole game offline after one visit).
- **INSTALL APP** button on the hub and in Settings when the browser
  offers installation (Android/desktop); iOS Safari gets friendly
  Share → Add to Home Screen steps; install UI hides once installed.
  Updates wait politely: an "Update ready — RELOAD" toast, no forced
  mid-game reload. See `docs/PACKAGING.md` (install, offline/update
  behaviour, Capacitor/Tauri/Electron wrapping, version-bump steps).
  Hook: `pwaState()`.

### Graphics quality, no distortion, no lag (Task F)

Graphics/performance pass, surgical — no rewrite, save schema unchanged,
`sw.js` `APP_VERSION` stays 1.7.0, no new assets (everything procedural).

#### Performance (measured headlessly, SwiftShader, 1280x720, traffic off,
#### median of 5 — draw calls, NOT a real-device FPS number)

| Map / quality | Before | After |
|---|---|---|
| City High chase | 760 | **394** |
| City High cockpit | 631 | **355** |
| City Low chase | 568 | **270** |
| City Low cockpit | 567 | **239** |
| Desert High / Low | 331 / 228 | **296 / 197** |
| Snow High / Low | 352 / 252 | **311 / 204** |
| Forest High / Low | 347 / 240 | **289 / 174** |
| Highway High / Low | 354 / 251 | **312 / 203** |

City High is under the ~400 target in both cameras. How: facade atlas
(all 90 variants in one texture; 4 buildings/segment merge to 1 mesh),
neon atlas (2 wall signs + blade merge to 1), instanced palms (24) and
streetlights (12) and coins (28), merged shoulder/curb pairs, merged
front+back street-name blades, parked cars merged by material, clouds
merged to one mesh, fog-distance segment culling (segments beyond the
fog far plane are 100% fog colour — hiding them is invisible), and the
city terrain plane (flat, under the far-ground plane, never visible)
no longer drawn. Cockpit mirror refresh is rate-limited (30/20/10 Hz
by quality) instead of re-rendering the scene every frame.

- **Dynamic resolution scaling:** with Auto quality on, sustained
  frames slower than ~22 ms step the render scale down 10% at a time
  (floor 60% of the user's own resolution scale — it multiplies the
  user's setting, never replaces it, and the chosen preset is never
  changed or saved over); recovery is 5% at a time after sustained
  fast frames. The existing preset ladder (High->Medium->Low at
  ~30 ms) remains the second lever. Turning Auto quality off restores
  100% at once.
- **First-launch weak-device check:** fresh profiles only (existing
  players untouched), once per device: if the first seconds average
  slower than ~34 ms and no preset was explicitly chosen, Low is
  selected once with a toast. Explicit choices always win.
- **Hidden tab:** rendering pauses explicitly on `visibilitychange`
  (clocks reset, no time jump on return).
- **Particle budgets by quality:** Medium draws 70% of ambient/weather
  particles, Low caps rain at 40%; spray counts scale by quality.
- **Settings:** live FPS readout in the Graphics tab (the HUD FPS
  counter already existed and is verified working).
- **Warm-up:** shader programs compile during loading / map select so
  menu<->garage<->drive transitions do not hitch on first render.
- `__game.perfState()` hook: fps, frame ms avg/p95, draw calls,
  triangles, render scale, DPR, quality, dynamic-res state.

#### Graphics

- **No distortion at any aspect:** canvas/renderer/composer/camera
  aspect move together on resize (incl. DPR changes); vertical FOV
  adapts — ultrawide eases down (no edge fisheye), portrait opens up
  (menus framed; driving stays landscape-gated). Verified by layout
  assertions + screenshots at 844x390, 932x430, 1280x720, 1920x1080,
  2560x1080, 390x844 (no HUD overlaps).
- **Sky:** 1-LSB hash dither (no gradient banding), cheap sun halo +
  horizontal ray streak at sunrise/sunset (shader only, off on Low —
  not volumetric), soft sun-glow sprite occluded by buildings/hills
  (hidden on Low), fog colour blends toward the horizon colour.
- **Tyre skid marks:** pooled ribbon (1 draw call), laid while
  drifting / hard-braking with steering / sliding on ice or wet,
  draped over hills, fading over ~6 s. Off on Low.
- **Surface spray:** drifting/sliding throws surface-coloured spray
  (sand/snow/dirt/wet/asphalt smoke) from the rear tyres, pooled and
  quality-capped, on top of the existing rain/snow/desert spray.
- **Wet road:** sheen (env reflection, roughness, darkening, lamp-pool
  brightness) scales with rain intensity; dry restores the per-map
  finish exactly. Windshield droplets follow intensity and creep down
  the glass (static + fainter on Low).
- **Headlight cones:** additive cones + the existing spotlight/beam
  planes; cone strength follows darkness/fog/rain. Hidden on Low and
  in cockpit.
- **Heat haze:** horizon shimmer wobbles/breathes (sprite motion, no
  distortion pass; still under Reduce Motion).
- **Nitro:** FOV kick + radial vignette/speed-line overlay (CSS, no
  post pass; off under Reduce Motion).

#### Fixed

- City balloon clutter was added after the clutter mesh was built and
  silently never rendered — it now joins before the merge.
- Per-building facade materials/textures (and their uncached-texture
  leak class) are gone with the atlas.

#### Honest limits

- True volumetric god-rays / heat-haze refraction are not feasible
  cheaply on kids' phones — the shipped versions are shader/sprite
  approximations, labelled as such.
- Real-device FPS remains UNVERIFIED (SwiftShader only); headless
  frame times (~170 ms at 1280x720 High city) are not device numbers.
- City asphalt keeps its permanent sunset sheen by design; the
  rain-driven wet reflection stacks on top of it by intensity.

### UI/UX + English/Urdu i18n (Task G)

- **Portrait hub topbar fixed:** at <=560px the wallets row (coins, gems,
  bell, gear) wraps below brand + player instead of overflowing the
  right edge at 390px (Task F finding).
- **Safe areas completed:** `viewport-fit=cover` added (without it
  `env(safe-area-inset-*)` is always 0 on notched phones); hub topbar/nav,
  overlays, weather chip/banner, nitro/power-up/combo/drift stacks,
  toasts and loading all inset by the safe-area variables.
- **HUD:** verified one speed readout (cockpit cluster in cockpit view,
  HUD chip in chase), coins/score/distance grouped in that chip, one
  weather chip, one warning banner area. Weather banner/chip icons are
  SVG now (new weather icon set in `js/icons.js`), not emoji; plain text
  symbols (▲ ▼ ★ ✓ ▶) stay text by decision, and the chosen avatar
  glyph stays a character, not an icon.
- **Map select forecast:** every map card + hero shows SVG weather
  forecast icons for the weather that map can actually produce (Desert
  sandstorm, Forest rain, Snow fog/heavy snow, City/Highway rain/fog)
  plus a Hilly/Flat road indicator.
- **Results "weather survived":** per-run events survived, weather types
  and metres driven in weather on both end-of-run screens, wired from
  the Weather Director; lifetime totals in `save.stats`
  (`weatherSurvived`, `weatherDistanceM`, `weatherByType`, migrated).
  Next-car progress (Task D) verified present on both screens.
- **First-time weather tips:** the first time each weather type starts, a
  small non-blocking card teaches it ("Sandstorm! Slow down a little and
  keep steering smooth"), Pip-fronted when Pip tips are on, dismissible,
  auto-dismisses in 9 s, persisted in `save.weatherSeen` (migrated),
  never in Calm mode.
- **i18n (`js/i18n.js`, precached):** English + Urdu (RTL, `dir=rtl`)
  core UI — hub, menus/nav, settings labels (incl. Weather Auto/Calm,
  Graphics preset + Auto graphics, haptics), HUD warnings/weather
  names+tips, results, garage/map-select headings, install. 307 keys,
  Urdu complete for the table, English fallback. Language setting
  persisted (`settings.language`, migrated). Car/map names and numbers
  stay Latin. Deep content (missions/quests/achievements/shop/customise/
  profile/credits/most toasts) is NOT yet translated — see
  KNOWN_ISSUES. No Urdu font is bundled; the device's Urdu/Arabic font
  is used (font stack names Noto Nastaliq Urdu / Naskh first).
- **Settings clarity:** "Graphics quality" is now "Graphics preset" and
  the adaptive toggle is "Auto graphics (lowers quality if slow)" with
  one honest note; language picker sits above the settings tabs.
- **Polish/a11y:** button press feedback on seg/tab/nav/map controls,
  gamepad menu focus always visible (`body.gamepad-nav` ring; focus
  stays in the top stacked overlay and scrolls into view; D-pad
  left/right adjusts a focused slider), weather banner is an aria-live
  status, loading screen keeps real byte progress + rotating tips
  (now incl. two weather tips, localised).

### Map extras, day/night cycle, achievements (Task H)

All procedural and pooled (1-2 merged meshes per feature, reused
forever) — no new assets, nothing new to precache, `sw.js`
`APP_VERSION` stays 1.7.0. Screenshots were taken during development (not shipped).

- **Desert Dunes:** sand ramps (striped wedge + flags in an outer lane,
  coin arc over it; driving over it at speed gives a gentle visual
  hop — physics, steering and hill-gluing are untouched, no air-time
  simulation), oasis clusters (palms + pond + rocks roadside, coin
  trail on the near lane), tumbleweeds rolling across the road
  (pooled, at most 2 crossing, 1 on Low; contact is a harmless rustle
  that slows you ~3% and bounces the weed away — never a crash).
  Heat haze already existed (Task F) and is unchanged.
- **Forest Trail:** fallen-log slalom (shoulder logs with pale cut
  ends + toadstools, centre lane always free, coin zig-zag through
  it), wooden bridges (rails + deck edges + stream water at the
  sides; the road surface and hills are unchanged), deer crossing
  (warning sign + deer at the roadside, toast/caption warning;
  honking makes the deer hop away happily, and it always escapes
  before you reach it even without a honk — it never enters the road).
- **Snow Peaks:** ice patches shimmer blue (cyan glints in the
  texture, low roughness, gentle emissive pulse; grip unchanged),
  snowplough traffic (truck GLB + procedural orange blade + beacon,
  slower, snow spray off the blade; spray off on Low), aurora
  ribbons at night (one additive canvas-texture plane, faded by fog
  banks, off on Low).
- **Day/night cycle (every map):** smooth distance-based cycle,
  ~7 km per full day (day -> dusk -> night -> dawn), starting in
  daylight each run. Night floor is tod 0.32 (dim, never too dark);
  Sunset City keeps its identity (floor 0.55, never full night).
  Headlights auto-on at dusk and auto-off at dawn (only the ones the
  game turned on; a manual off at night is respected until daylight).
  The daynight event, forest fireflies and the setTimeOfDay test hook
  hold over the cycle; weather dimming (sandstorm etc.) still composes
  on top. Fog distances are untouched, so fairness never changes.
- **Achievements:** Sand Survivor (finish a sandstorm crash-free),
  Mist Master (500 m continuous in snow fog without hard braking —
  hard = braking above 40 km/h), Rain Rider (1,000 m total in rain),
  Hill Climber (500 m cumulative ascent). Lifetime counters in
  `save.stats` (migrated/sanitised), progress bars on the Achievements
  screen, names/descriptions in English + Urdu (`ach.*` i18n keys).
- **Photo mode:** Rainy/Snowy/Sandy weather-look filters, auto-picked
  when taking a photo in live weather if no filter was chosen.
- **Skipped honestly:** second-profile leaderboard improvements
  (stability first; the existing local leaderboard is untouched).
- **Hooks:** `__game.extrasState()`, `forceExtra(kind, opts)`,
  `dayNightState()`, `setDayNightPhase(p)`, `spawnSnowplough(lane, z)`.

## v1.6.0 — 2026-12-04 (V2 Phase G: Quality — art, performance, accessibility, docs)

Quality pass over the whole V2 build, no rewrite, no discarded systems. Save schema stays v5. Version reconciliation: Phase E backfilled as v1.4.1 (below); `sw.js` `APP_VERSION` bumped 1.1.0 → 1.6.0 so the PWA cache name finally follows the ladder.

### Added

- **Extended accessibility probe `tests/pg-a11y.js` (PG-A1…PG-A7):** keyboard to events/shop/leaderboard + Esc back, keyboard start of a new mode (Coin Rush), Road Pass CLAIM button focus + 3 px focus ring, replay overlay SAVE PNG focus + Esc close, Space toggles lane assist in Settings GAMEPLAY, gamepad remap UI + honest no-gamepad note, contrast re-measure incl. Phase F labels with alpha-composited effective backgrounds.
- **Modes probe `tests/pg-modes.js`:** all 8 mode cards measured vs the panel viewport before/after scrolling, Tab-walk + Enter start.
- **Performance probe `tests/pg-perf.js`:** city draw calls + triangles at High/Low, chase + cockpit, 3 samples each, shadow-pass share, scene census, FPS-counter check.
- **Screenshot set `tests/pg-shots.js` (+ `pg-retake.js`):** every screen × 3 sizes (1280×720, 960×540, 844×390) into `docs/screenshots/v2/` — 108 files, all eye-checked.

### Fixed

- **Garage car name ellipsised at 4 viewports (found by the p4 re-run — a Phase F regression):** the Phase F PA-02 fix made the name `nowrap` + ellipsis and p4 was never re-run after it, so "Pocket Rocket" read "Pock…" at 390×844, 360×640, 844×390 and 667×375. Below 900 px wide the name row now wraps, the name taking its own full-width line (the first attempt used 1000 px, which re-broke PA-02 at 960×540 by pushing DRIVE THIS CAR below the panel fold — the wrap must not apply at 960×540, and all four failing widths are ≤844). Verified: all 4 viewports re-probed clean, merged p4 12/12 GATE4 all zero; pa 23/23 with the 900 px breakpoint.
- **Esc left the replay overlay visible over the menu (found by PG-A4):** Esc from the replay overlay went to the menu while the overlay stayed on top — `setState` never hides `#replay`, only the × button did. `goBackFrom` now closes the replay overlay first (same pattern as the notifications panel); a second Esc goes back.
- **Score breakdown invisible when animations are off (found by eye-checking screenshots):** `.rb-row` and `.reward-pop` used base `opacity:0` + `animation: … forwards`, and the harness injects `animation:none` to collapse entrance animations — the 7 breakdown rows existed in the DOM but rendered at opacity 0. Base `opacity:0` removed, fill `forwards` → `both`: the real-browser stagger is pixel-identical (the `from` keyframe covers the delay), and with animations off the rows render at natural opacity 1. Reduce Motion users were never affected (that path uses `animation-duration:.01ms`, which still completes).
- **Art sweep:** inline SVG icons on all 8 mode-card titles (new filled-triangle `ICON_PLAY` in `js/icons.js`; FLAG / CLOCK / CALENDAR / CAR / COINS for the new modes); the last two `#ff6b6b` literals now use the `--red` token. Kept deliberately: `✓`/`★`/`☆`/`○`/`●`/`▶`/`◀` text glyphs elsewhere (PLAY/DRIVE buttons, steer arrows, stars, status marks) are the established typographic language; achievement emoji fields are dead data (rows render SVG); avatars are preset pictographs (documented character choice).
- **Performance:** city building boxes merged from 3 material groups to 2 (facade + ends share group 0, roof group 1; `sideTex` retired). Measured at 1280×720, city: High chase 811 → **749** (−7.6%), High cockpit 688 → **625** (−9.2%), Low chase 605 → **555** (−8.3%), Low cockpit 601 → **549** (−8.7%). Triangles effectively unchanged (within run variance). No regression anywhere. Follow-on recorded, not attempted: palm instancing + neon/lamp merging need a texture atlas.
- **Docs:** README rewritten for v1.6.0 (8 modes, drift/horn/lights controls, Garage 2.0 tabs, Settings 2.0 tabs, hub, classes, save v5; stale known-issues removed — cockpit honesty, handbrake, "OCEAN DR" reversed, forest white-car tint were all fixed in earlier phases); KNOWN_ISSUES refreshed (v1.6.0 numbers, F8 + replay-GIF follow-ons recorded); PROJECT_STATUS backfills the missing Phase E entry.

### Not in this phase (recorded)

- F8 extra map / time-of-day variant — a new map is a content + art + fairness + probe + screenshot cycle of its own; the quality pass and final packaging took priority and the release is complete without it.
- Replay as GIF — needs an offline GIF encoder vendored; the 5 s buffer already exists, PNG capture is the shipped form.
- CC0 audio samples — procedural audio kept; listening by ear is UNVERIFIED.

### Tests

Final full re-run on the v1.6.0 code (2026-12-04, solo sequential, headless Chromium / SwiftShader; `gfinal-*` outputs in the harness). All suites green, 0 console errors everywhere:

| Suite | Result | Notes |
|---|---|---|
| p1-regress | **11/11** (warnings 2) | |
| p3-regress | **14/14** (warnings 4) | 2 test fixes (boost-boundary race, mid-window weather race); the fixed weather test caught a live mid-window rain event on solar_fang |
| p4-audit | **352/352, 12/12 viewports, GATE4 all zero** (warnings 23) | ran with `P4_NO_SHOTS=1` (probe numbers identical); 960×540 re-run solo on the final code 32/32, GATE4 all zero |
| p5-regress | **38/38** (warnings 0) | |
| p6-regress | **30/30** (warnings 0) | chain run 29/30 (P6-20 fireflies roll flake, test fix: 60 rolls); solo re-run 30/30 |
| p7-regress | **28/28** (warnings 0) | P7-23 10-min soak heap +1.5%, caches unchanged; P7-06 25/25 cars × maps drove; P7-05 verifies the v1.6.0 → v1.6.1 update path |
| p7-a11y | **16/16** (warnings 0) | incl. 1 test fix (quest-unlock setup flake) |
| pa-regress | **23/23** (warnings 10) | chain run 22/23 (only PA-02, the garage wrap); solo re-run with the 900 px breakpoint 23/23, `playInPanel: true` |
| pc-regress | **20/20** (warnings 20) | solo re-run on the final code 20/20 |
| pd-regress | **32/32** (warnings 28) | |
| pe-regress | **144/144** (warnings 26) | PE-probe 12 viewports × 5 E screens zero issues; PE-28 retook 60 screenshots |
| pf-regress | **39/39 across two runs** | pf3: PF-01…PF-27 all passed (37 checks, 0 fails) on code identical to the final code except the garage CSS breakpoint (which touches no pf screen); `pg-pftail.js` (the suite's own PF-28 + PF-29 code): PF-28 30/30 screenshots on the final code, PF-29 fresh boot 0 errors, 61.7 m at 80.1 km/h. No single uninterrupted 39/39 run exists: three full attempts were killed by service restarts in the PF-27/PF-28 tail (harness, not the game). |
| pg-modes | **8/8 cards reachable** | all 8 in view after scrolling; Tab + Enter starts Checkpoint Rush; 0 console errors |
| pg-a11y | **7/7** (warnings 2) | keyboard + gamepad + contrast incl. Phase F screens; 0 console errors |

First load **4,234,901 bytes** (37 items, 100%). City draw calls at 1280×720: High chase 749 / cockpit 625, Low chase 555 / cockpit 549 (see Performance above). Full evidence: `docs/phase-G-report.md`.

### Phase H — packaging / release (2026-12-05, no game code changed)

- **Release ZIP `~/workspace/apex-cockpit-v2.zip`** (97 files, 9,208,102 bytes) built by the new `scripts/build-release-v2.sh`: one top-level `apex-cockpit-v2/` folder, game files + user-facing docs only (README, CREDITS, ASSET_CREDITS, CHANGELOG, KNOWN_ISSUES, `docs/final-verification-report-v2.md`); tests/, screenshots, phase reports and planning docs excluded. Guards: sw.js precache 66/66 entries present; zero forbidden files. `~/workspace/apex-cockpit-kids.zip` untouched.
- **Final regression sanity pass on the release code** (solo sequential, headless Chromium / SwiftShader): p1 **11/11**, p4 **352/352, 12/12 viewports, GATE4 all zero** (`P4_NO_SHOTS=1`; first p4 attempt killed by a runtime restart at 13/13 PASS, retry ran the full suite), p7 **28/28** (10-min soak heap +1.1%, caches unchanged), pe **144/144** (PE-28 retook its 60 screenshots, PE-29 fresh boot 61.7 m at 80.1 km/h) — all **0 console errors**.
- **Fresh-directory boot verification of the packaged ZIP** (`/tmp/apex-v2-verify/`): menu loads (save v5), 10 s drive → **205.4 m at 121.5 km/h**, 2 coins, **0 console errors** — PASS.
- **Docs:** README (itch.io deploy now points at the v2 ZIP, schema v5, quit-mid-run note corrected, Phase H results), KNOWN_ISSUES (PWA install prompt + pf two-run caveat + two cosmetic nits: day-7 "300 +GEMS" cell tight, upgrades "Top speed 165 → 165" wraps awkwardly), PROJECT_STATUS (Phase H entry). Final verification report `docs/final-verification-report-v2.md` maps every work-order item A1–A8, B, C, D, E, F1–F8, G with evidence. pf was NOT re-run end-to-end in Phase H (Phase G two-run result stands on byte-identical code; no single uninterrupted 39/39 run exists). Tag `v2-ui`.

## v1.5.0 — 2026-12-03 (V2 Phase F: New Gameplay Features)

Four new modes, drift, horn, headlights, assists, repair token, boost pads, bonus gates, weather with real grip changes, car classes, Season 1 Road Pass, replay highlight and per-car audio — reusing every existing system (no rewrite, no discarded systems). Save schema stays v5.

### Added

- **Checkpoint Rush:** 60 s on the clock, +15 s at every 500 m checkpoint, finish at 2 km (`COMPLETE`); clock at 0 fails the run (`TIME UP`, no reward). Visible timer, checkpoint banners and time bonuses in the HUD.
- **Daily Challenge (real mode now):** the Phase B seeded road is a playable mode — today's code (e.g. `SUN-EYLG` → city/endless) drives the same road for everyone that day, the best run records to `save.dailyChallenge` and to the Local Leaderboard, and the Events screen shows "Your best today: X m". Playable from the hub carousel, the Modes screen and the Events screen; `?mode=daily` boot param works.
- **Convoy Dodge:** maxTraffic 7, spawn timer 0.7–1.4 s, convoy events weighted — heavy traffic with a GUARANTEED free lane, proven by the fairness bot (0 violations).
- **Coin Rush:** every coin pickup pays double (`coinMul` 2), coin spawn every 14–24 m, maxTraffic 6; Epic/Legendary cars bank +25% run coins.
- **Handbrake / drift:** hold Shift (or the DRIFT touch button). Drifting needs handbrake + speed > 50 km/h + |steer| > 0.35; the live score grows (`kmh × dt × 0.6`, ~150 pts for a 2 s drift) and shows in the `#hud-drift` chip; releasing banks it at 50 pts = 1 coin; crashing loses the unbanked score.
- **Horn:** H key (fixed) + HUD button — two-tone blip + caption + `HONK!` popup, counted.
- **Headlights:** L key + HUD button + persisted setting — a real `THREE.SpotLight` (0xfff2cc, intensity 250 when on) on the car + beam planes visible only when on; beams hide in the cockpit.
- **Lane assist + speed limit:** real Settings → GAMEPLAY toggles. Lane assist nudges steering toward the nearest lane centre only when the player is not actively steering; speed limit caps top speed at 72% (measured capped ~110–115 km/h vs ~150–159 uncapped, chip reads `SPEED LIMIT 118`). Easy Mode turns both on automatically; the `#hud-assist` chip shows the live state.
- **Repair token:** a held extra life, distinct from Shield (a timed 30 s power-up) — HUD chip `Repair Token xN` (gold), rare spawn; `handleCrash()` checks Shield first, then Repair Token, then fatal.
- **Speed boost pads:** pooled glowing cyan strips on the road, no collision — +2 s boost (top speed ×1.15, speed +6).
- **Bonus gates:** pooled gold frames across ONE lane, no collision — drive through for +25 coins. Missing one costs nothing, so it can never break fairness.
- **Weather events:** rain → wet 0.82, snow flurry → snowroad 0.85, sandstorm → sand 0.65, fog → visibility only (fog near 25 / far 110, no grip change). Picked per map by the road-event system, effect starts after the 2.5 s warning. Measured 0–100 on city asphalt (Pocket Rocket): dry 7.25 s, rain 8.5 s (+17%), snow 8.25 s (+14%), sandstorm 10.5 s (+45%).
- **Car classes + class event:** Pocket Rocket = Starter, Metro Cruiser / Trail Titan = Rare, Solar Fang = Epic, Apex Storm = Legendary (same words as achievement rarities). Class pills in the garage and the hub car card; **Class Challenge** (Events screen) is a Coin Rush with +25% coins, gated to Epic/Legendary — other cars get an honest reason, not a dead button.
- **Season 1: Neon Nights Road Pass screen:** seasonal theme (name, tagline, pink accent) over the existing 30-tier track — no invented rewards; tiers claim once; hub banner reads `Season 1: Neon Nights · Tier X / 30 · Y XP`.
- **Post-run replay highlight:** ring buffer of the last 5 s (20 samples × 0.25 s); on crash or result the frame captures as a real PNG with SAVE download, reachable from results and game over. **GIF is NOT included:** no offline GIF encoder is vendored — PNG capture is shipped instead and the reason is documented in `docs/phase-F-report.md`.
- **More audio:** per-car engine character (Pocket Rocket sawtooth/400, Metro Cruiser sawtooth/520, Trail Titan square/320, Solar Fang sawtooth/700, Apex Storm triangle/620), gear-shift blips (gear = min(6, floor(kmh/28)+1)), turbo whistle on nitro (1400→2600 Hz), tire squeal per surface (bandpass 2600 Hz asphalt vs 1200 Hz loose), music intensity lifts +0.15 while drifting and +0.15 on nitro. No CC0 samples vendored (procedural audio kept; listening by ear is UNVERIFIED). Phase D mute/volume buses untouched.

### Fixed

- **Fairness round 5 — parked pair sweeping past a centre-lane car (pf runs 11–12):** PF-05 failed daily (1 violation) and coinrush (1–2) after passing everywhere in run 10. A diagnostic probe dumped the worst slice on every violation: always one centre-lane car (truck/tuktuk/bike) + two parked cars (x ±4.9). A parked car approaches at the player's speed, so a pair closes on a centre car ahead of it at the car's own road speed and the slice reads all 3 lanes for ~1 s. Fixed with a lane-selective freeze in the pre-pass — only centre-lane cars (|x| < 1) are capped to eff 0 the moment a parked car gets within 20 m behind them (city only), pinning the gap; side-lane cars are never frozen (the old all-lane cap is what broke P6-25 in the first place). The pace-car spawn check now also blocks a spot within 25 m of a parked car (a pace car spawning inside the ~8 m slice next to a pair would be born as a wall). The round-4 note claiming parked cars "never converge into a wall" was wrong — the dumps prove they do. Verified: 0 violations in 2,880 focused-probe samples and 0 in all 5 modes in the final pf run; P6-25 stays exact.
- **HUD buttons clipped (found by eye in the PF-28 screenshots):** the new HORN / LIGHTS / DRIFT buttons used the fixed 44px `icon-btn` square, so their labels spilled past the box and read "HOR" / "LIGH" / "DRIF" at all sizes. The three buttons now size to their labels like the camera button (base + small-screen + HUD-L overrides, ≤480px wrap rule). Verified by probe at 1280x720, 960x540 and 844x390, and by eye in the regenerated run-13 screenshots.
- **Lane assist was a no-op:** the m24 steering lerp ignored `steerTarget` with no input — `assistActive` now feeds the lerp decision, so the car actually steers toward the lane centre (x 2.0 → 3.49).
- **Convoy event reported the wrong free lane:** `spawnEvent` picked a random `freeLane`, then the clearance check sometimes moved the trucks to a different pair of lanes without updating `eventActive.freeLane` — the event claimed a lane was open while a truck sat in it. The event now reports the lane actually used.
- **Garage class pill pushed DRIVE below the fold at 960×540:** the pill first sat on its own line, then wrapped the car name to two lines in the name row. The name row now stays one line (24px name + nowrap + ellipsis, pill flex-shrink:0).
- **SKIP TUTORIAL overlapped the HUD camera button at 667×375:** the centred SKIP button met the wider Phase F HUD row by 75×19. At max-width:900px / max-height:500px the SKIP button now aligns to the tutorial column's left edge.

### Not in this phase (recorded for Phase G)

- Extra map / time-of-day variant (F8, optional in the brief) — a new map is a content + art + fairness + probe + screenshot cycle of its own; F1–F7 are complete and clean without it.
- Replay as GIF — needs an offline GIF encoder vendored (e.g. gif.js); the 5 s buffer already exists.
- CC0 audio samples — procedural audio is kept; real engine samples must be CC0, vendored, and A/B-checked by ear on a real device.

### Tests

- New `tests/pf-regress.js` gate suite PF-01…PF-29: **39/39, 0 console errors** (final run 13 on the final code; run 12 was 36/39 with only the three PF-05 fairness lines failing). Fairness bot 0 violations in all 5 modes + 0 in 2,880 focused-probe samples; drift scores and banks; horn/headlights/lane-assist/speed-limit all work and are visible; repair token, boost pads, bonus gates and weather events all work with correct grip changes measured; classes shown in garage + hub, class event gated and bonused; Road Pass shows the real 30-tier track with the seasonal theme and claimable tiers; replay highlight viewable with a real saved PNG (822,352 bytes, inspected by eye); audio wired without breaking existing buses (listening UNVERIFIED); p4 probe zero overlaps at all 12 viewports; 30 screenshots at 3 sizes checked by eye.
- Regressions re-run green: p1 11/11, p3 14/14, p5 38/38 (re-run 20 on the final code), p6 30/30 (re-run 19 on the final code — P6-25 exact: normal 63.1, easy 50.4, slow-mo 31.6, both 25.2), pa-regress 23/23, pc-regress 20/20, pd-regress 32/32, p7 28/28 (re-run 14 on the final code — P7-25 needed a test fix: the forced-crash helper did not clear a ghost/shield/repair the car picked up during the drive, so run3 stayed 'playing' and the quest was never fed; the game was correct), p7-a11y 16/16, pe 144/144 (re-run 13 on the final code), p4 12 viewports GATE4 all zero; perf spot check no regression (city chase 815–851 / cockpit 687–759 draw calls at High vs Phase E 830–855 / 707–731). See `docs/phase-F-report.md`.

## v1.4.1 — 2026-12-02 (V2 Phase E: Screens to Upgrade)

Backfilled in Phase G — Phase E shipped with no CHANGELOG or PROJECT_STATUS entry. Upgraded screens only (no new modes, no new systems); save schema stays v5 (one new field, `achievementsSeen`, defaulted for old saves).

### Added

- **Results + game over:** animated score breakdown (7 rows, staggered, per-line coin sources named), run stars (500 m+, 3+ near-misses, no crash), XP bar fill animation, personal-best banner with confetti, reward pop-ups (coins, mission reward, level-up gems), GARAGE button in the results footer. Game over keeps its Score line first plus the same stars/breakdown/XP fill and its own confetti container.
- **Pause:** blurred game background (`backdrop-filter: blur(10px)`) with a live run-stats grid (distance, coins, speed, time); RESUME / RESTART / SETTINGS / MAIN MENU unchanged.
- **Missions:** tiered cards 1–5 per map (tier label, gold/outline/lock star, requirement, reward, claim state, completion bar); map tabs show stars per map, header shows total stars (★ n / 25). Cards, not a path — missions unlock strictly in sequence.
- **Achievements:** category filter chips (ALL / DRIVING / PROGRESS / COLLECTION) with real counts, rarity pills on every row (COMMON/RARE/EPIC/LEGENDARY), SVG icons on all 14 rows (0 emoji), NEW! badge + pulsing ring the first time a freshly unlocked achievement is seen.
- **Profile:** real stats grid (total distance, best combo — now a real lifetime stat, near misses, favourite car), badges from unlocked Epic/Legendary achievements (honest "No badges yet" when none), level-rewards list L2–L50 with CLAIMED/UPCOMING.
- **Local Leaderboard (new screen):** filters mode (ENDLESS / TIME TRIAL / MISSIONS) × map (ALL + 5 maps); values are real recorded bests from this device's players only — no network, no fake entries, honest empty states ("No runs on Desert Dunes in ENDLESS yet").
- **Collection:** 38 items (not 32 — wheels were miscounted as paints; the spin wheel's Spin Star title was never counted), four groups with counts and earn hints, found items in full colour, missing items as grey `?` silhouettes; an obtainability audit proves every item has a real grant path.

### Tests

- New `tests/pe-regress.js` gate suite PE-01…PE-11 + PE-probe + PE-28/PE-29: **144/144, 0 console errors**. PE-probe: 12 viewports × 5 E screens, zero issues; PE-28: 60/60 screenshots (20 screens × 3 sizes). Regressions re-run green at the time: p1 11/11, p3 14/14, p5 38/38, p6 30/30, p7 28/28, p7-a11y 16/16, pa 23/23, pc 20/20, pd 32/32, p4 12 viewports GATE4 all zero. See `docs/phase-E-report.md`.

## v1.4.0 — 2026-12-02 (V2 Phase D: Settings 2.0)

The settings are now seven tabs — GRAPHICS, AUDIO, CONTROLS, GAMEPLAY, ACCESSIBILITY, PROFILE AND DATA, CREDITS AND HELP — reusing every existing setting (no rewrite, no discarded systems). Save schema stays v5.

### Added

- **GRAPHICS tab:** resolution scale (50% really halves the render pixel ratio), shadows toggle, bloom toggle (both flip the real render flags; Low preset still forces both off), ambient-particle density (High/Low/Off — Off always wins, even for a forced sandstorm), FPS cap (30/60/unlimited) + live FPS counter chip.
- **AUDIO tab:** ambience + UI as separate buses — six real sliders (master, engine, music, sfx, ambience, UI), each driving its own gain node and persisting. Ambience = per-map ambient loops + forest birds; UI = button clicks.
- **CONTROLS tab:** key rebinding — click a binding, press a key, it binds and persists; conflicts swap the two bindings, Escape/Space/Enter/Tab are refused with a toast. Touch size S/M/L (steering wheel 120/150/180 px). Gamepad remap for nitro/pause/camera (first-pressed-button capture; steer + triggers fixed, stated honestly in the UI).
- **GAMEPLAY tab:** speed units km/h or mph — HUD speedometer, live cockpit cluster (dial max 150 mph vs 240 km/h) and hub car card all convert; the sim still runs in km/h. Auto-accelerate toggle (holds gas with no input).
- **ACCESSIBILITY tab:** high contrast (darker panels, gold panel border, brighter text) and subtitles for sound cues — text captions for near-miss, power-up, nitro, crash and bumps.
- **PROFILE AND DATA tab:** export save as a JSON file, import save with validation (corrupt or wrong-version files are rejected with a clear message and leave the existing save intact), two-tap full reset (arms "TAP AGAIN TO CONFIRM", then wipes the save and reloads to onboarding).
- **CREDITS AND HELP tab:** CC BY attribution + controls help + version line (Apex Cockpit v2.0, save format v5).

### Fixed

- **Full reset was undone by the reload:** the wipe ran, then `location.reload()` triggered the `beforeunload` persist, which re-wrote the live save — coins came back after reset. Fixed with `suppressPersist()` in `js/save.js`, called before the reload. (First attempt placed the flag after the module's load-time `persistSave()` call and broke boot entirely with a temporal-dead-zone error; caught by a boot probe, declaration moved to the top of the module.)
- **Subtitles-off left a stale caption on screen:** turning subtitles off returned early from `showCaption` without hiding the caption already showing. `applySettings` now hides it whenever subtitles are off.

### Not in this phase (recorded for Phase F)

- Assists (lane assist / speed limit on Easy) — no real hook exists yet; they are driving features for Phase F.
- HUD layout choice — not feasible cleanly on the current HUD; HUD scale S/M/L kept.

### Tests

- New `tests/pd-regress.js` gate suite PD-01…PD-15 + 12 viewport probes + screenshots: **32/32, 0 console errors** (warnings 28, all SwiftShader deprecation notices). Every setting is changed via the real UI, its live effect verified, and its persistence verified across reload; key rebinding (incl. conflict swap + Escape refusal), mph at real speed (55 km/h → 34 mph on HUD + cluster + hub card), export/import round-trip + corrupt rejection with the save intact, full reset to onboarding.
- Regressions re-run green: p1 11/11, p3 14/14, p5 38/38, p6 30/30, pa-regress 23/23, pc-regress 20/20, p7 28/28, p7-a11y 16/16, p4 12 viewports GATE4 all zero; perf spot check no regression (city chase 802 / cockpit 680 draw calls at High vs Phase C 789 / 660). See `docs/phase-D-report.md`.

## v1.3.0 — 2026-12-02 (V2 Phase C: Garage 2.0)

The garage is now four tabs — CARS, PERFORMANCE, CUSTOMISE, PHOTO — on one shared tab bar, reusing the existing showroom, upgrades, customisation and photo systems (no rewrite, no discarded systems). Save schema stays v5.

### Added

- **CARS tab:** large 3D showroom (turntable, arrows/thumbnails), performance rating + class under the model (same formula as the hub car card, so hub and garage can never disagree), stat bars with ▲/▼ compare-to-current vs the selected car, SELECT / BUY / DRIVE.
- **PERFORMANCE tab:** all 6 upgrade tracks with level pips, before/after stat preview, cost, and a LIVE performance-rating change (rating before → after each track); **BUY ALL NEXT LEVELS** shortcut — exact total + track count shown before buying, one confirmation-free click buys the next level of every affordable track.
- **Part highlight:** selecting a track puts a pulsing gold ring on that part of the showroom car (engine, tires/brakes, suspension, handling, transmission); VIEW IN SHOWROOM jumps to the CARS tab.
- **Window tint (new customisation):** Clear / Light / Medium / Dark glass tint, applied live to the 3D car, persists in the save, survives reload.
- **Live 3D preview in CUSTOMISE/PHOTO:** the garage scene renders behind both panels (right-docked, car left-framed at ~26% from the left); drag orbits the car in all four showroom states.
- **PHOTO tab:** free camera (drag orbit, scroll/pinch zoom 3.5–14 m), FOV slider 30–70, 4 filters (None/Vivid/Warm/Mono), 3 times of day (Day/Sunset/Night — the showroom is re-lit), CAPTURE + DOWNLOAD PNG (the filter is baked into the saved PNG).
- **Reset look:** CUSTOMISE gains a reset that restores the car's factory look (paint, finish, wheels, tint, spoiler, stickers, plate, exhaust).

### Fixed

- **Drag-to-rotate never worked:** the pointer listener sat on the canvas, but the `#garage` overlay covers it — the listener is now on `window` with a target filter (buttons/panels still work). A 200 px drag now rotates exactly 1.6 rad.
- **Upgrades fit at 960×540 (PA-04):** the new tab bar pushed the 6th track row below the panel body; ~96 px reclaimed on short screens (UPGRADES heading and per-track flavour line hidden — the numbers always stay).
- **Tab labels at 390×844 portrait:** PERFORMANCE/CUSTOMISE overflowed their buttons in the wide panels; below 480 px wide all tabs now size to their labels at 11 px.
- **844×390 ALL MODES button (carry-forward nit):** verified NOT cut off — right edge 830/844, no horizontal overflow, clickable. Visual tightness only, no change.

### Tests

- New `tests/pc-regress.js` gate suite PC-01…PC-14 (tab navigation, hub == garage rating for all 5 cars, compare deltas, live rating per track, buy-all total == deduction, locked/broke refusals, part highlight, customise persistence across reload, photo PNG/FOV/filters/time-of-day/zoom, drag orbit, ALL MODES probe, screenshots, zero console errors, tab-label fit): **20/20, 0 console errors**.
- p4 audit extended to the customise + photo screens: **12 viewports GATE4 all zero** (844×390 30/30, 960×540 30/30, 1024×600 30/30, 1280×720 30/30, 1366×768 30/30, 1920×1080 30/30, 2560×1080 30/30, 1024×768 30/30, 768×1024 34/34, 667×375 30/30, 390×844 34/34, 360×640 34/34).
- P7-25 hardened (crash-loop step 0.1 s → 0.05 s — no tunnelling through the truck at 165 km/h) — assertion unchanged.
- Regressions re-run green: pa-regress 23/23, p1 11/11, p3 14/14, p5 38/38, p6 30/30, p7 28/28, p7-a11y 16/16; perf spot check no regression (city chase 789 / cockpit 660 draw calls vs Phase B 808 / 713). See `docs/phase-C-report.md`.

## v1.2.0 — 2026-12-01 (V2 Phase B: hub-style main menu)

The old button-list menu is now a premium hub: 3D showroom scene, top bar, bottom nav, and a HOME screen with everything in reach. Save schema v4 → v5 (gems, hubMode, pipTips — old saves migrate automatically, nothing lost).

### Added

- **Hub menu:** full-screen 3D hub (menu camera sway, glass panels, light flare, ambient particles — hidden on the Low preset); top bar with player chip (avatar, name, level, XP bar), coin balance, gems balance, notifications bell and settings gear; bottom nav (HOME / GARAGE / EVENTS / MISSIONS / SHOP / PROFILE / SETTINGS) with unclaimed-reward badges.
- **HOME:** big PLAY button, data-driven mode carousel (Endless / Mission / Time Trial / Free Drive — later modes add one entry each), map card, car card with performance rating + class, 7-day daily login calendar, Road Pass banner, daily quest strip, rotating tips ticker.
- **Gems (second soft currency):** cyan crystal icon; earned in play only — +5 per level-up, +10 on daily-login day 7, every 5th Road Pass tier pays gems instead of coins. Nothing is bought with real money.
- **Events screen:** Daily Challenge (today's seeded road, same code for everyone, shareable like friend seeds), Weekly Challenges, Mystery Crate.
- **Shop (earn-only):** paints, wheels, stickers, Mystery Crate (+1 spin) and streak-save tokens for coins/gems earned in play. No real-money purchases, no purchase UI of any kind.
- **Performance rating:** score 100×(0.5×top speed + 0.3×acceleration + 0.2×handling), classes S/A/B/C/D — Pocket Rocket 38/C, Metro Cruiser 59/B, Trail Titan 39/C, Solar Fang 84/A, Apex Storm 93/S.
- **Loading screen:** real byte progress (37 items) plus rotating gameplay tips.

### Changed

- **Pip is now an optional tip helper only** (Settings toggle "Pip tips", default ON): Pip appears in the tips ticker and (if enabled) tutorial hint bubbles only — removed from level-up celebrations, game-over, the rotate gate and the tutorial toast. The tutorial still teaches by doing with or without Pip.
- **Modes lock:** tapping ALL MODES while locked now shows the friendly toast ("Unlocks after your first drive!") instead of opening the modes screen.
- **Hub map preview is lazy:** no static image source — it loads when the menu is shown, so boot fetches 0 map previews (first load 4,501 → 4,013 KB).
- **Text size:** hub PLAY button now scales S 17 / M 22 / L 26 px (L used to measure smaller than M).

### Tests

- New pa section PB-01…PB-12 (carousel + PLAY per mode, car card ratings for all 5 cars, day-7 gems, Road Pass banner, quest CLAIM, gem earn, notifications, shop buys, events, Pip toggle, real loading progress, Low drops particles): **pa-regress 23/23, 0 console errors**.
- `run.sh` gains a `./run.sh pa` target (the old `./run.sh pa` fell through to the p1 audit); mapping documented in `run.sh` and `docs/test-plan.md`.
- P7-20 hardened (shield cleared before each spawn, truck spawned inside the collision box, restart guard) — assertion unchanged.
- Regressions re-run green: p1 11/11, p3 14/14 (incl. v5 migration), p5 38/38, p6 30/30, p7 28/28, p7-a11y 16/16; p4 12 viewports GATE4 all zero (incl. events + shop); perf spot check no regression (city chase 808 / cockpit 713 draw calls vs Phase A 819 / 710). See `docs/phase-B-report.md`.

## v1.1.0 — 2026-12-01 (V2 Phase A: fix the bugs first)

All A1–A8 items reproduced, fixed and verified. Save schema v3 → v4 (legacy car IDs migrate automatically; old saves keep their cars, upgrades and coins).

### Fixed

- **Menu (A1):** all 13 items reachable at 960×540 (compact 2-column grid); credits line moved out of the middle of the screen to Settings → CREDITS AND HELP (full attribution kept in-game).
- **Garage (A2):** DRIVE THIS CAR no longer covers SELECT / CUSTOMISE / PHOTO (it lives inside the stats panel now); the duplicate car list removed (thumbnails + arrows are the only selection control); thumbnail strip no longer overlaps the panel; rotate buttons no longer sit on the thumbnails at short heights; thumbnails load eagerly so all 5 car images actually show.
- **Map select (A3):** hero name, description and stats fully inside the panel body at short heights; list no longer cut off.
- **Upgrades (A4):** all 6 tracks and the left stats fully visible at 960×540.
- **Cockpit (A5):** interior lightened (trim, stitching, tan leather seats, brighter fill light); gauge needles now move with live speed and RPM (canvas-texture cluster); rear-view mirror is a real 256×128 rear view (render-to-texture — traffic and road behind visible); "Tap anywhere for sound!" prompt moved to top centre, never covers the wheel.
- **Text and art (A6):** "everywhere in ." → "everywhere in town."; "OCEAN DR" sign reads correctly from the driving side; coin counter shows a gold coin icon instead of a white dot; white car no longer green-tinted in the forest (lighting/env fix, roof G−B +11.5 → +4.3).
- **Car IDs (A7):** internal IDs and thumbnail file names renamed from real brand names to neutral names (pocket_rocket, metro_cruiser, trail_titan, solar_fang, apex_storm); display names unchanged.

### Tests

- New `tests/pa-regress.js` gate suite: 11/11, 0 console errors.
- p4 probe extended to 12 viewports (960×540, 1024×600, 1280×720, 2560×1080 added): all green, 0 console errors.
- Regressions re-run green: p1 11/11, p3 14/14 (incl. new P2b save-migration test), p5 38/38, p6 30/30, p7 27/28 (only the known P7-20 timing flake), p7-a11y 16/16.
- Controlled perf A/B (same city run): chase 819 draw calls avg, cockpit 710 (−13.3%) — no regression. See `docs/phase-A-report.md`.

## v1.0.0 — 2026-11-30 (Kids Rebuild, Phases 1–7)

The kids rebuild of Apex Cockpit: the same endless-driving game,
rebuilt for kids aged ~8–14 — instantly fun, juicy, rewarding,
personalised, short-session friendly, safe. Phones (portrait AND
landscape), tablets, desktop, offline, zero accounts/ads/tracking.

### Added

- **Onboarding + tutorial (R-10/R-12):** pick-a-name + avatar at first
  launch; 6-step interactive tutorial with Pip the co-driver (steer →
  accelerate → brake → coin → near-miss → nitro), skippable, replayable.
- **Nitro (R-14):** fills from near-misses, 2.5 s burst above top
  speed, 5 s cooldown bar, speed lines + FOV kick + shake + flame.
- **Power-ups (R-15):** Shield, Coin Magnet, 2x Coins, Slow-Mo Dodge,
  Ghost — road-spawned, HUD icon + timer, distinct sounds.
- **Revive (R-16):** Shield absorbs one crash; otherwise a coin-cost
  revive after a crash (scales with distance, capped at 500, max 1/run).
- **Combo (R-17):** `+75 NEAR MISS x3!` floating text, combo meter,
  escalating pitch, edge glow at combo ≥3.
- **Road variety events (R-18):** traffic wave, coin trail, bonus
  lane, friendly pace car, weather change, day→night, truck convoy —
  always a free lane / ≥1.5 s dodge window.
- **Dynamic difficulty + Easy Mode (R-19):** traffic speed/density
  ramp with distance; Easy Mode slows traffic ×0.8, widens gaps ×1.5;
  offered after two crashes in a row.
- **Tilt steering + gamepad driving (R-20):** tilt (off by default,
  with a Calibrate button), gamepad steer/gas/brake/nitro/pause.
- **XP/levels 1–50 (R-22):** named reward per level, level-up
  celebration with Pip + confetti.
- **Daily quests + weekly challenges (R-23):** 3/day + 2/week, progress
  rings, one-tap claim; unclaimed rewards stay claimable one extra day.
- **Road Pass (R-24):** free 30-tier reward track on the same XP.
- **Streak that never punishes (R-25):** missed days pause the count;
  weekly streak-save token (capped at 3); rewards capped.
- **Daily spin (R-26):** odds shown before opening (40/25/15/12/5/3).
- **Reward-moment results screen (R-27):** animated score breakdown,
  XP bar, NEW PERSONAL BEST, next-goal suggestion, big DRIVE AGAIN.
- **Break reminder (R-28):** gentle, dismissible card after 30 min
  continuous play; off by default, parent-toggleable.
- **Customisation (R-29):** paints + finishes, wheel styles, neon
  underglow, spoiler, stickers, exhaust flame, preset number plates —
  all live on the 3D car, persisted.
- **Avatar (R-30), collection (R-31), photo mode (R-32):** helmet
  colour + avatar; stickers/paints/titles with completion %; local PNG
  photo download.
- **Original names (R-33):** Pocket Rocket / Metro Cruiser / Trail
  Titan / Solar Fang / Apex Storm; plate `APX 001`; grille `POCKET`.
  (Supersedes the earlier real-brand direction — legal blocker T1.)
- **Ghost (R-34), profiles (R-35), score card (R-36), seed codes
  (R-37):** local best-run ghost; up to 5 players on one device with
  true per-profile saves; local PNG score card; friend challenge seeds.
- **Juice (R-39):** crash/nitro shake, FOV kick, speed lines, particle
  bursts, confetti, floating text, squash-and-stretch buttons, haptics.
  Reduce Motion turns shake/FOV off.
- **UI art (R-40):** Fredoka + Rubik vendored (OFL); 17-icon inline SVG
  set (no emoji UI icons); Pip waves/blinks/bobs; live 3D menu backdrop.
- **Dynamic music (R-41):** layered procedural music, intensity with
  speed/combo, 6 stingers, ducking, separate music mute + volume,
  muted-safe start with a "Tap for sound" prompt.
- **Visual variety (R-42):** 10 traffic types (bus, tuk-tuk, bike,
  ambulance…), day/night cycle, roadside life (balloons, banners, deer,
  camels), per-map moments (avalanche, sandstorm, fireflies).
- **PWA (R-45):** manifest + icons + versioned service worker
  (`apex-cockpit-v1.0.0`) — installs and plays fully offline; new
  versions replace the old cache on relaunch.
- **Asset optimisation (R-46):** lazy-loaded hidden-panel images,
  first load 7,480 → 4,405 KB; real byte progress bar.
- **Error handling (R-48):** friendly WebGL-fail recovery screen with
  TRY AGAIN; fresh boot logs zero save warnings (T2 fixed).
- **Tests in the zip (R-49):** `tests/` + `package.json` + how-to-run
  docs ship with the game.

### Fixed (Phase 1 defects)

- U1–U9, N1–N5: portrait/landscape responsive rebuild — Grid/Flexbox,
  safe-area insets, `clamp()`/`dvh`, 48 px touch targets, fixed
  footer/header that never covers content, portrait rotate gate for
  driving (R-01–R-07). Probe: 0 covered / 0 overlaps / 0 off-screen /
  0 small / 0 text-overflow at all 8 viewports.
- T2: false "save invalid" warning on fresh boot.
- T3: viewport zoom re-enabled (pinch zoom works).
- T4: keyboard + gamepad menu navigation, visible focus ring, ARIA
  roles/labels, screen-reader names, text-size + colour-blind options.
- T5/T6: `main.js` split into ES modules (partial — see below) + CSS
  moved to `css/tokens.css` + `css/main.css`.
- T7: tests ship in the zip. T8: release build excludes planning docs
  and audit screenshots. T9: PWA manifest + service worker.
- T10: fixed-timestep physics (0–100/top speed re-measured, 0%
  deviation). T11: streak never resets (pauses). T13: resolved by
  the rename.
- Phase 7 fix: the "Speed Demon" top-speed daily quest could never
  complete (nothing fed `topSpeedKmh` into quests) — now fed from
  `finishRunRewards` via a max-based path, so two 100 km/h runs do
  not complete a "reach 150 km/h" quest.

### Changed / kept

- Modes, missions, grip physics unchanged (R-21). Save schema v2 → v3
  (old saves migrate, nothing lost). Cars keep their `id`s, stats,
  prices and GLB files — the rename is display-only.

### Known limitations (see `docs/KNOWN_ISSUES.md`)

- Real-device FPS, audio by ear, touch feel, tilt, haptics, gamepad,
  safe-area insets, pinch zoom on a real phone: UNVERIFIED (SwiftShader
  only). 10 fps wall-clock check: UNVERIFIED. City draw calls
  (~650–850) are the main phone-performance risk.
- ES-module split is partial: render/gameplay/audio still in `main.js`
  (~6,591 lines); audio extraction is the documented follow-on.
- Ghost replay is approximate (0.5 s samples). Avatars use preset
  pictographs. Pip's name is the Phase 2 default, not owner-approved.
- Quitting mid-run banks coins but does not run the end-of-run rewards
  step (quest progress, spin, ghost) — those run on crash or
  mission-complete.
