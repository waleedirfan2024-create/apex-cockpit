# Apex Cockpit — v1.13.0 Phase 1 Audit

**Scope:** read-only audit of shipped v1.12.0 against Waleed's 2026-12-17 brief
(problems P1–P6), plus architecture, measured performance, additional bugs, and
the Phase 2–3 fix plan. **No game code was changed for this audit.**
**Date:** 2026-12-17. **Project:** `~/workspace/apex-cockpit/apex-cockpit-v2/`
(`main.js` 19,074 lines / 1,078,431 B).

**Evidence base** (all in `~/workspace/apex-cockpit/work/v113-audit/`):

- `fragment-A-architecture-perf.md` — architecture, headless performance probe
  (`probe-A2.mjs`, raw `probe-A2.log` / `probe-A-results.json`), P3 lag.
- `fragment-B-ui-cockpit-responsive.md` — P1 cockpit, P2 notifications,
  P4 start/menu/settings, P5 responsiveness; probes `probe-B2/B3/B4.mjs` +
  results JSON; screenshots B01–B40 and contact sheets `sheet-B-*.jpg`.
- `fragment-C-graphics.md` — P6 graphics pipeline + Phase 3 checks; GLB census
  from disk; `shots-c/low-city.jpg` (the other 7 planned captures timed out
  under parallel-probe CPU contention and were **not** obtained — see §2.4).

File/line citations below refer to shipped v1.12.0. Where fragments disagree
on a number, the reconciled value is used and the disagreement noted
(mirror interval, precache size, city draw calls).

---

## 0. Reconciliation with v1.12.0 — read this first

v1.12.0 closed with a register of **749 problems: 517 fixed, 151 partial,
81 unfixed** (`docs/PROBLEM_REGISTER_v1.12.0.md`, `docs/TEST_REPORT_v1.12.0.md`).
This audit does **not** re-report fixed items as current problems. Items that
remain partial/unfixed are named by register ID where they recur
(UR-003 lag, SY-075/076/077/078/079/080/082–090, VS-012, VS-032, VS-035,
VS-042/090, VS-141, VS-174, VS-176/178/179/180/181, UI-014, UI-100, UI-159,
UI-177, WD-103, GP-083). Genuinely new findings are marked **NEW**.

Two standing-rule conflicts in the brief are flagged, not silently resolved:

1. **Sandstorm.** Waleed's standing rule: the desert sandstorm is perfect and
   must stay exactly as it is. Any brief item that would rework sandstorm
   visuals/timing (fog type, particles, duty cycle, audio, push) is therefore
   **verify-only** in the plan (§5, step 6). This audit describes the
   sandstorm; it proposes no change to it (§3.6, §4 note).
2. **Menus/icons.** On 2026-12-16 Waleed said menus and icons are okay and
   must not be redesigned; the 2026-12-17 brief asks for a stylish new start
   experience. Reconciled scope: **start screen / main menu / settings only**.
   Garage, modes, missions, shop layouts and the icon set stay as approved.

**Hard constraints the fix plan must obey:** vanilla JS + vendored Three.js
0.160.0, no bundler, no new runtime dependencies, no network/ads/accounts/
tracking, fully offline installable apps, free CC0/CC-BY bundled assets only
(credited), kid-safe, saves never broken, realistic never cartoon, smooth on
the entry Itel A60s at Low. **Honest FPS targets:** stable 30 FPS on Low on
the A60s is the commitment-grade target; 60 FPS on Medium is aspirational
(mid-range phones), not a promise for the entry phone. Nothing measured in
this audit is an A60s FPS number (§2.1).

### Executive verdicts

| # | Brief problem | Verdict |
|---|---|---|
| P1 | Cockpit camera | Eye inside a real GLB interior — **good**. But FOV 62° base / 60.17° measured on phone ultrawide is too narrow vs brief 70–80, near plane 0.1 not ~0.05, no head sway / look-into-turn, mirror real but still on at Low (~15 Hz) contrary to brief, mirror floats, touch-wheel fade bug on mid-drive camera switch. |
| P2 | Notifications / tutorial / popups | Centre-screen road blocking **rejected — fixed in v1.12, measured top strip**. Remaining: weather tip card half off-screen (**High**), strip elements overlap each other, caption over car/cluster, no high-speed hiding. |
| P3 | Lag | Caps, fixed timestep, pooling, merging all present and wired. Structural costs remain: city ~234 draw calls Low, 70 shader programs Low (120–125 High/Ultra), per-step presentation work, segment-recycle geometry rebuilds, slow DRS/adaptive relief, no Draco/KTX2. UR-003 stays partial until device FPS. |
| P4 | Start screen / menu / settings | Real byte-weighted loading bar — **confirmed**. No splash fly-around, no tap-to-start (sound pill present instead), hub crowding/scroll, PLAY large but competing gold rewards, no unified Rewards area, settings 7 tabs / 64 rows with no Advanced split and no AUTO preset button. |
| P5 | Responsiveness | `dvh` + safe-area present, `svh` absent, `clamp()` rare. Zero <44 px targets and zero horizontal overflow measured at all six brief sizes. Clipping remains: `ROTATE.BACK` raw i18n key, onboard, nav labels at 360×640, sound-pill overlaps. |
| P6 | Graphics pipeline | ACES/sRGB/PBR/MSAA present. PMREM environment but no HDRI file; AO pass absent at every preset; sun never moves; trees procedural with no wind/billboards; traffic style clash (VS-141) confirmed, no lane-change AI; fog linear only; rain mostly present but Points not instanced; roads have no normal map; streetlights fake; Ultra ≈ High shortfall; paint material frozen at load preset (**NEW, High**). |

---

## 1. Architecture

### 1.1 Project structure

| File | Size / lines | Role |
|---|---:|---|
| `main.js` | 1,078,431 B / 19,074 | Monolith: renderer, scene, all 5 map builders, segments, traffic, player car, camera, HUD writes, settings/`applyGraphics`, weather visuals, world actors, garage, menu wiring, `window.__game` hooks (main.js:18514) |
| `index.html` | 100,288 B / 1,070 | All screens + HUD + touch controls as static DOM; import map `three` → `vendor/three.module.min.js` |
| `css/main.css` + `css/tokens.css` | 260,410 + 12,148 B / 4,046 + 202 | All UI/HUD styling; 55 `backdrop-filter` declarations; layered overrides (same selector redefined 5+ times — redesign fragility, §3.5) |
| `js/i18n.js` | 175,342 B / 2,557 | EN+UR strings, both languages loaded upfront (1,382 keys each, §3.6) |
| `js/save.js` | 39,160 B / 629 | Save schema/migrations, `DEFAULT_SETTINGS`, entry-phone graphics defaults |
| `js/world-events.js` | 33,071 B / 745 | Pure world-event director (crossings etc.) |
| `js/weather.js` | 30,442 B / 645 | Pure weather director + per-map whitelist (no THREE/DOM) |
| `js/kids.js` | 19,526 B / 344 | Economy/quests/level logic |
| `js/effects.js` | 16,056 B / 307 | Particle pools (ambient 700, burst 300, roost 420 points) |
| `js/icons.js` 11,635 B, `js/music.js` 6,549 B, `js/hills.js` 5,798 B, `js/ui.js` 4,255 B, `js/utils.js` 777 B | | SVG icons; procedural music; hill profile; toast/popup DOM layer; RNG/format helpers |
| `data/*.js` | ~54 KB | cars (5), maps (5), missions, achievements, progression, quests, spin |
| `vendor/three.module.min.js` | 670,681 B | Three.js 0.160.0, vendored minified, no bundler, no CDN |
| `vendor/addons/` | ~182 KB | GLTFLoader, EffectComposer/RenderPass/UnrealBloomPass/OutputPass/ShaderPass (+MaskPass/Pass), shaders, BufferGeometryUtils |
| `assets/` | 11 MB | 5 player GLBs (1.69–2.69 MB), 6 traffic GLBs (~0.17–0.21 MB), WebP previews/thumbs, woff2 fonts, icons |
| `sw.js` | 6,995 B / 167 | Versioned precache PWA (§1.6) |

No build step, no bundler, no minification of first-party code (SY-077
partial/unfixed). Boot parses ~2.68 MB of HTML/CSS/JS/vendor before first
frame (uncompressed on disk; host gzip reduces transfer, not parse). The
monolith is the central architectural fact: almost every fix in §5 lands in
`main.js` or `css/main.css`, so changes must be surgical and regression-tested
(`npm test` + `window.__game` hooks preserved).

### 1.2 Render loop / timestep

- Entry `frame()` (main.js:16549), self-rescheduling `requestAnimationFrame`.
  Hidden tab: early return + clock reset (16552; `visibilitychange` 16544).
  FPS cap (30/60/unlimited) skips sim+render on a schedule-advance cap grid
  (16559–16565) — no 30/50 ms alternation judder.
- **Fixed timestep confirmed:** `STEP = 1/60`, `MAX_STEPS = 5` (16538);
  accumulator capped at 0.25 s, leftover debt dropped (16591–16593). Sim is
  frame-rate independent down to ~12 fps rendered; below that it slow-motions
  instead of spiralling. (Stale comment at 16531 still says "MAX_STEPS 7".)
- `stepOnce(dt)` (16540): garage → `updateGarage(dt)`; paused → nothing;
  else `update(dt)` (15620, ~890 lines). **Physics is not separated from
  presentation:** `update()` runs weather director, surface/grip, vehicle
  physics, treadmill segment scroll + recycle/populate, traffic, coins/
  powerups, world events, camera, HUD DOM writes, effects, rain and audio —
  all per fixed step. At 20 fps rendered the whole body runs 3× per displayed
  frame and 2/3 of the presentation work is discarded. This is additional
  bug **A-1 [High]** (§4) and the single most fixable lag lever.
- One render per rAF: garage direct; driving **Low direct**
  `renderer.render(scene, camera)` (canvas MSAA, no composer — the v1.12
  headache fix); Medium+ `composer.render()` (RenderPass → UnrealBloomPass →
  OutputPass → grade ShaderPass, main.js:207–255). Cockpit mirror
  render-target pass runs before the main render when in cockpit (§3.1).
- `renderer.info.autoReset = false` (192); per-frame snapshot feeds
  `__game.rendererInfo()` — the probe source for §2.

### 1.3 Camera system

One `PerspectiveCamera(65, aspect, 0.1, 1200)` (main.js:203), driven inside
`update()` (16265–16385): menu orbit showcase (FOV 52); cockpit eye (per-car
`cockpitEye`, snap-if-far then exp-ease, look 20 m ahead, **FOV 62**); chase
(per-car length offset, exp-ease, steering lead, ground clamp vs hill height,
look 14–24 m ahead, FOV 63.5 + speed gain). `aspectAdjustedFov()` (15496)
keeps horizontal FOV sane across aspects (no stretch — the v1.12 distortion
fix), but on ultrawide phone aspect it *reduces* cockpit FOV to 60.17°
measured (§3.1). Smooth deterministic shake (16370); Comfort Camera default
ON. Separate `garageCamera` (50°) for showroom/photo. Resize
`handleResize()` (15509): visualViewport, aspect + renderer/composer size,
DPR-change re-apply, coalesced in rAF; portrait mid-drive auto-pauses and
rotate-to-landscape auto-starts a pending drive (verified, §3.5).

### 1.4 HUD / UI / notifications

Static DOM in `index.html`: `#hud` (top-left pause/map/objective/weather/hill
chips, top-centre mission/timer, top-right speed/coins/score/distance, right
stack combo/powerups/drift/assist/lights, nitro, camera/horn/lights/drift/
mute buttons), `#touch` (steering wheel SVG/buttons, pedals), `#popup-layer`,
`#ach-toast`, `#hud-event` banner, `#sound-captions`, `#fps-counter`,
tutorial bubble, weather tip card. Per-step HUD writes are change-cached
(`hudText`/`hudHTML`, 16509–16510) — but the strings are still **built every
step before the cache comparison** (A-2 [Medium], §4).

Notifications (`js/ui.js`, whole file): toasts one-at-a-time from a queue
(max 6, duplicates dropped, 2.6–4.2 s timer starts when visible, top-edge
strip, aria-live mirror); score popups max 3, 1.45 s, top strip; confetti DOM
pieces. The v1.12 UR-002 top-strip fix is in place and measured (§3.2).
Modal popups (level-up, car-unlock, break reminder, spin, replay) are
deferred to results/menus and force-hidden on entering play (13898);
sound/update/install pills are hidden while driving. Only toast/popup/
banner/caption/tutorial/weather-tip/objective can appear while driving.

### 1.5 Weather system

Pure director `js/weather.js` (`createWeatherDirector`, whitelist
`MAP_WEATHER_RULES`: desert sandstorm/heat-haze/dust-devil — **sandstorm
definition untouched per standing rule**; snow snowfall/fogbank/avalanche;
forest rain/fireflies/mist; city+highway rain/fog). Phases
forecast → warning 4 s → ramp → active → ramp-out → cooldown ≥25 s,
distance-scheduled, seeded. `main.js` owns visuals:
`updateWeatherDirector(dt)` (10426), `applyWeatherVisuals()` (10209; fog/
light/sky lerp, wet road, particles), rain/droplets/wipers, weather particle
pool (4502), splashes/puddles (4732/4802), day/night cycle in `update()`.
Settings `weatherMode` auto/calm/wild. Weather density is the same schedule
at every preset; only particle draw-range scales (§3.6).

### 1.6 Asset pipeline / loading / service worker

- Formats: GLB (player + traffic, JPEG embedded textures, clearcoat only —
  **no Draco/Meshopt/KTX2/Basis anywhere**, verified by GLB header parse);
  procedural CanvasTextures for almost everything else (road/terrain/facade+
  neon atlases/signs/sky); WebP menu previews (1024×576) and car thumbs;
  woff2 fonts. No external/network assets at runtime.
- Boot order: `index.html` → CSS → import map → `main.js` module graph (all
  js/data/vendor imports upfront, **no code splitting or lazy import
  anywhere**) → device graphics defaults applied before renderer creation
  (55–105) → scene/segments/textures for **all** maps' road textures,
  landmarks and skyline built during module evaluation (`ROAD_TEX` 1958,
  `LANDMARKS` 3998; only visibility toggles per map) →
  `Promise.all([loadPlayerCar(currentCar), loadTraffic()])` (18961; six
  traffic GLBs in parallel, SY-078 half-fixed) → `renderer.compile()` both
  scenes → `frame()`. The menu waits for the player car + all traffic.
- Lazy: non-selected player cars load on garage view/selection
  (`loadCarModel` 9042, `modelCache` Map, never evicts — SY-079);
  runtime-cached by the SW after first online view, so 4 of 5 cars are
  offline only after a first online garage visit. Maps are **not** streamed:
  `setMap()` (13655) synchronously repopulates all 12 segments + rebuilds the
  PMREM environment, masked by a 350+400 ms loading overlay in `selectMap()`
  (13804). Segment recycle every 40 m is the only in-drive streaming, and it
  rebuilds merged geometry on the main thread (A-3 [High], §4).
- SW (`sw.js`): versioned cache `apex-cockpit-v1.12.0`, precache 63–64
  entries ≈ **5.9 MiB** on disk (fragments count 63 unique ≈5.79 MiB vs 64
  entries 6,269,367 B; `index.html` is listed twice). Largest items:
  hot-hatchback.glb 1.96 MB, main.js 1.08 MB, three 0.67 MB, traffic GLBs
  1.10 MB total, css 0.26 MB, i18n 0.18 MB. Only the starter car is precached
  (other 4 cars ≈7.8 MB saved). Per-file `allSettled` install, core shell
  required, cache-first navigation + assets, cross-origin never cached,
  update via SKIP_WAITING toast (suppressed while driving, css:3832), hourly
  + visibility update checks, unregisters inside app wrappers.

### 1.7 Settings / graphics presets

Defined in `QUALITY_PROFILE` (main.js:12801) + `applyGraphics()` (13015);
persisted settings in `js/save.js` `DEFAULT_SETTINGS` (101–167). Entry-phone
default Low / 85% resolution / shadows+bloom off / particles low / adaptive
on is applied once (`applyDeviceGraphicsDefaults`, save.js:188; a manual
choice is preserved). Effective quality = chosen − adaptiveDrop (runtime
only, never persisted, 12961).

| Tier | DPR cap | Shadow | Bloom | Grade | MSAA | Particles | Mirror* | Fog far cap |
|---|---:|---|---|---|---:|---:|---:|---:|
| Low | 1.4 | off (contact blobs) | off | off, direct render | canvas HW | 0.22 | every 4th frame (~15 Hz @60) | 360 m |
| Medium | 1.5 | 1024, ±50 m | 0.22 | on | 2 (composer RT) | 0.7 | every 3rd | — |
| High | 1.75 | 2048, ±60 m | 0.30 | on | 2 | 1.0 | every 2nd | — |
| Ultra | 2.0 | 2048, ±75 m | 0.36 | on | 4 (2 if DPR≥1.75) | 1.0 | every 2nd | — |

\* Mirror interval as hardcoded in `renderMirror()` (4386). `QUALITY_PROFILE.mirror`
(12806–12809, Low 6) is **dead config** — unused except diagnostics; stale
comments still say 256×128 / 10 Hz Low while code is 384×192 / interval 4.

Plus independent toggles: resScale (1/0.85/0.75/0.5), shadows, bloomOn,
particles high/low/off, fpsCap, adaptive (DRS + preset ladder, §3.3),
comfortCam, brightness, reduceMotion. Settings UI complexity is audited in
§3.4 (7 tabs, 64 rows, no Advanced split, no AUTO button).

---

## 2. Measured performance

### 2.1 Method and honesty limits — read before quoting any number

Fragment A probe (`probe-A2.mjs`, adapted from `work/perf-probe-f.mjs` /
`drawcalls-probe.mjs`): local static server, headless Chromium + **SwiftShader**
(`--use-gl=swiftshader --enable-unsafe-swiftshader`), seeded save (Pocket
Rocket, calm weather, adaptive OFF, chase cam, traffic on), phone signals
emulated (coarse pointer + `deviceMemory` 4, so the mobile texture cap
applies), `setMap` + `startRun` + `stepSim(4)` (~100 m in at speed), median of
3 samples of `__game.rendererInfo()/perfState()/graphicsState()`. For
SwiftShader speed the probe ran resScale 0.5 + 30 fps cap at half viewport
(same aspect); **draw calls / triangles / programs / geometries / textures
are resolution-independent**. Canvas backing at entry settings was verified
separately: 1612×720 Low @85% → canvas 1370×612, pixelRatio 0.85 (DPR 1
headless; on a DPR-2 phone the same formula gives min(2,1.4)×0.85 = 1.19);
844×390 Low @85% → 717×332 @0.85; 1920×1080 High → 1920×1080 @1.0 headless
(DPR-2 desktop: 1.75 → 3360×1890); Ultra → @1.0 (DPR-2: 2.0 → 3840×2160).

**SwiftShader is CPU software GL on a shared 1.5-CPU VM that was also running
the parallel audit probes (load average 3–8 during measurement). Frame times
are therefore relative scene-cost indicators only — not Itel A60s FPS, not
even clean SwiftShader FPS.** Draw calls, triangles, programs, geometries,
textures and heap are the trustworthy numbers. rAF medians were
contention-dominated (single frames of seconds); the in-game perf ring
(capped 250 ms/frame) is reported instead and is also only relative. The
A60s verdict remains Waleed's device test; UR-003 (lag) was left partial in
v1.12.0 precisely because device FPS is unverified, and it stays partial.

### 2.2 Per-map / per-preset table (Fragment A, median of 3)

| Config | Map | Draw calls | Triangles | Geometries* | Textures* | Programs | JS heap MB | Perf-ring avg ms† |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| phone1612-low | city | 234 | 160,040 | 217 | 68 | 70 | 67.8 | 220.75 |
| phone1612-low | desert | 153 | 119,420 | 258 | 77 | 70 | 62.1 | 234.40 |
| phone1612-low | forest | 158 | 185,699 | 264 | 85 | 70 | 107.1 | 239.36 |
| phone1612-low | snow | 163 | 126,670 | 284 | 90 | 70 | 67.0 | 241.64 |
| phone1612-low | highway | 182 | 151,386 | 320 | 106 | 70 | 54.5 | 242.69 |
| phone844-low | city | 235 | 156,360 | 279 | 106 | 70 | 66.6 | 244.68 |
| phone844-low | desert | 153 | 119,671 | 299 | 106 | 70 | 55.4 | 245.13 |
| phone844-low | forest | 160 | 186,289 | 297 | 107 | 70 | 76.4 | 245.97 |
| phone844-low | snow | 165 | 130,125 | 311 | 107 | 70 | 51.7 | 246.45 |
| phone844-low | highway | 167 | 148,586 | 333 | 111 | 70 | 83.3 | 246.79 |
| desktop1920-high | city | 360 | 273,946 | 310 | 125 | 120 | 66.2 | 247.15 |
| desktop1920-high | desert | 195 | 200,793 | 313 | 126 | 122 | 71.6 | 247.31 |
| desktop1920-high | forest | 213 | 425,568 | 309 | 126 | 122 | 100.7 | 247.48 |
| desktop1920-high | snow | 232 | 248,836 | 335 | 126 | 122 | 82.3 | 247.68 |
| desktop1920-high | highway | 249 | 322,425 | 356 | 127 | 122 | 73.2 | 247.79 |
| desktop1920-ultra | city | 356 | 271,812 | 323 | 128 | 122 | 69.9 | 247.97 |
| desktop1920-ultra | desert | 230 | 212,092 | 343 | 128 | 122 | 73.9 | 248.07 |
| desktop1920-ultra | forest | 223 | 440,522 | 325 | 129 | 122 | 70.1 | 248.17 |
| desktop1920-ultra | snow | 224 | 254,038 | 338 | 129 | 122 | 99.4 | 248.27 |
| desktop1920-ultra | highway | 257 | 365,019 | 312 | 88 | 125 | 133.6 | 224.00 |

(Ultra/highway from single-map rerun `probe-A3.mjs` after the main probe
timed out at 19/20 rows; its geometry/texture counts are fresh-session, heap
pre-GC. Zero page errors in all rows. Shadow: Low 0, High/Ultra 2048. Bloom:
Low off, High/Ultra on.)

\* Geometries/textures are **cumulative within the single probe session**
(configs applied low→high→ultra, maps switched in-page): growth 68→129
textures and 217→356 geometries across the session is itself the residency
finding (A-4/A-5, §4), not per-map isolated counts. Programs likewise
accumulate by preset (**70 Low, 120–125 High/Ultra**).

† Perf-ring avg is capped at 250 ms/frame and contention-dominated —
relative only. Do not convert to FPS.

Cross-check (Fragment C, fresh capture `shots-c/low-city.jpg`, city Low
phone 1612×720): 218 draw calls, 156,944 tris, 70 programs, canvas MSAA 4,
direct render, shadow 0, bloom 0, grade off, fog far 350, 218 contact blobs,
canvas 1370×612. City Low draw calls across runs: **~212–246 (234 median)** —
the spread is traffic/segment state, not measurement error. The other 7
planned Fragment C captures were not obtained (280 s timeout under
contention); prior v1.12 census figures remain prior evidence only.

**Reading the table:** city is the draw-call outlier at every preset
(234 Low / 360 High) against a ~150-call budget (SY-075 partial stands);
forest is the triangle outlier (186k Low / 426–441k High-Ultra); desert is
cheapest on both. Low→High roughly doubles triangles (shadow pass + detail
tiers + scatter) and adds ~50 shader programs. Ultra ≈ High in calls/tris —
the preset shortfall quantified in §3.6.

### 2.3 Texture residency and allocations

Texture memory estimate (RGBA + mips ≈ w×h×4×1.33): facade atlas mobile Low
2045×2048 diffuse ≈ 22.3 MiB + emissive twin half ≈ 5.6 MiB; neon atlas
1024×597 ≈ 3.1 MiB; road/terrain/shoulder/sign canvas textures (each ≤1024
cap on mobile, mostly 512×1024 / 512×512 / 256²) ≈ 8–14 MiB resident across
all maps (all built at boot); hero car 17 embedded JPEGs decoded (sizes not
capped, §3.3) + 6 traffic colormaps; mirror RT 384×192 ≈ 0.4 MiB; composer
RTs Medium+ at canvas size ×2 + bloom chain. **City Low total GPU texture
residency ≈ 45–60 MiB; other maps ≈ 25–35 MiB** (the facade atlas stays
resident after visiting city — A-4). Desktop High/Ultra facade atlas is
4096² + 2048² emissive ≈ **111 MiB**, by far the largest single allocation
in the game. Facade atlas measured 2045×2048 Low, 3072×3072 High/Ultra
under emulated mobileCap (true desktop without mobileCap: 4096×4096).

Per-frame allocations (code inspection): the hot loop is unusually clean —
preallocated temps for instancing (`_im/_iq/_ip` 6642), contact shadows
(`_cm/_cq/_cp` 8300), traffic pre-pass scratch `_trafficAhead` (15556), frame
ring Float32Array (12887), HUD write cache. Remaining per-step allocations:
HUD template strings + `t()` + `objBarHTML()` built before the cache check
every step (16438–16496); `displaySpeed()` object per step (16389); assist
array filter/join when the assist key changes (16430);
`currentSurface()`/`surfaceFactor()` result objects per step (15627);
closures in `syncContactShadows` (`put` arrow recreated per call, 8312) and
the traffic sort comparator (16051); `segments.flatMap` only in debug shot
mode (16279). Segment recycle (every 40 m) allocates merged geometry and
disposes the old (SY-085). Heap sampling headless: 44–58 MB typical, one
105 MB pre-GC spike after forest populate; no monotonic growth across 20
map/config switches in one session — but this is **not a soak test**
(SY-091 remains open).

### 2.4 Boot weight

Precache ≈5.9 MiB (§1.6). First frame also pays procedural texture painting
for all maps + facade atlas (30 facade draws) + shader compile (70 programs
Low). Boot-to-ready measured 47 s under audit contention — not
representative; uncontended prior probes booted in seconds. Unminified shell
JS/CSS/HTML = 1,841,562 B (gzip ~548,816 B) + Three 655 KB (gzip ~166 KB)
parsed before first frame. `SHELL_BYTES` (main.js:7405) is hand-maintained
and stale at v1.11 values (main 957,913 vs actual 1,078,431; css 244,013 vs
260,410; i18n 47,025 vs 175,342), so the loading bar's MB text understates
the shell by ~265 KB (SY-090; GLB byte table itself is exact vs disk).

---

## 3. Brief problems P1–P6, item by item

### 3.1 P1 — Cockpit camera (Fragment B)

**What is good (confirmed):** the eye is **inside the GLB cabin** (x≈−0.3
left seat, y 0.97–1.48 by car, z +0.32…+0.54; per-car `cockpitEye` in
`data/cars.js:41,69,107,131,155`, applied main.js:9123–9127; measured live
Pocket Rocket cam (−0.28, 1.16), Metro Cruiser (−0.357, 1.09)). The interior
is the real Vinish GLB interior, not a fake dash: dashboard, steering wheel
(turns with steering, ±2.1 rad lock matching the touch wheel), centre nav
screen, seats/headliner/A-pillars/door trim, side-mirror housings, pedals,
belts, carpet — plus an added live cluster (512×256 canvas dials on a
0.46×0.23 m plane, redraw ≤30 Hz on change, 4114–4360) and live rear-view
mirror. Hidden in cockpit (`cockpitShouldHide()`/`refreshCockpitVisibility()`
12736–12764; `cockpitHiddenCount()` = 4 merged meshes): paint shell, glass,
frit/seal/GLB wiper, the baked mirror case (replaced by the live mirror),
baked cluster quad (one gauge set verified: `cockpitGauges()=1`), headlight
beams/glow sprites/exhaust flames, HUD speed number/bar, car shadow casting
(blob shadow stays). Interior fill SpotLight 0xffe2b8, intensity 1.25 in
cockpit else 0, never toggles visibility (shader-variant guard, 4081–4087).
Rain droplet plane + sweeping wiper in cockpit+rain (4037–4072). No driver
body/hands (known gap, VS-028 partial). Camera is identical on all 5 maps —
only lighting/weather differ (B24); no map-specific cockpit bug.

| # | Suspected cause | Verdict | Evidence |
|---|---|---|---|
| 1 | Camera outside/above car, dash fake | **REJECTED** | Eye inside cabin, real interior, single live gauge set (above). Screenshots B22/B24/B40/B30. |
| 2 | FOV too narrow vs brief 70–80 | **CONFIRMED [High vs brief]** | Cockpit `targetFov = 62` (16304–16323); `aspectAdjustedFov()` (15496–15501) *reduces* it on ultrawide: 844×390 (a=2.164) → 62−1.83 = **60.17° measured**; 1920×1080 = 62°. Chase (63.5–70°) is wider than cockpit — backwards vs brief. B22/B24: A-pillars + roof band eat roughly the outer third each side; road slot narrow, mirror/dash loom large. Eyes were tuned at 62°, so a 70–74° base + aspect floor needs per-car pillar/mirror/cluster re-check. |
| 3 | Near plane clips dash/wheel | **PARTLY CONFIRMED [Medium]** | Near = **0.1** (camera creation main.js:203), brief ~0.05. No clipping seen (wheel/cluster ~0.85–0.95 m ahead; closest geometry droplet plane 0.55 m, mirror 0.82 m), but 0.1 leaves no headroom if the eye moves forward for the FOV fix, and far=1200/near=0.1 wastes depth precision (dash-trim z-fighting risk). Near 0.05 + far trim is the brief direction. |
| 4 | No head sway / look-into-turn | **CONFIRMED ABSENT [Medium]** | Cockpit lookAt x only eases toward `G.x*0.85` (lane position, anti yaw-swim GP-031). No steering-based yaw, no lateral head sway, no roll into turn. Body roll/pitch on `carBody` (±0.04 rad) + eye riding suspension ×0.5 is the only "sway". Needs adding, scaled: normal 1×, Comfort ~0.5×, Reduce Motion 0. |
| 5 | Comfort/Reduce Motion ignored in cockpit | **REJECTED for what exists** | Shake halved/off (16362–16374), FOV cap ≤65 + slower ease under Reduce Motion (16358–16359), droplet creep off on Low/Reduce Motion, indicator blink slower under Comfort, menu orbit calmed. But per #4 there is no sway to soften yet. Comfort Camera default ON (v1.12) verified present. |
| 6 | Mirror fake/static; mirror off on Low | **Fake REJECTED; off-on-Low CONFIRMED NOT [Medium]** | Real second render: `mirrorRT` **384×192**, `mirrorCam` FOV 55, near 0.1 far 900 at (G.x, roadY+1.55, +3.4) looking back to z=+30, texture x-flipped (true mirror), shadow autoUpdate off during pass (4358–4403). Refresh by effective quality (`renderMirror()` 4386): Ultra/High every 2nd frame, Medium 3rd, **Low 4th (~15 Hz at 60 fps) — still on**. Brief says off on Low; v1.12 deliberately funded the Low mirror via direct render. Decision needed: brief wins → hide mirror group on effective Low (or static dark glass), keep Medium+. Dead `QUALITY_PROFILE.mirror` config + stale comments noted in §1.7. |
| 7 | Mirror placement | **CONFIRMED PROBLEM [Medium]** | One fixed camera-space position (0.34, 0.26, −0.82; 0.245×0.125 m) for all 5 cars while eyes/clusters are per-car. B22/B24 (Pocket Rocket): mirror floats top-right, detached from headliner, ~150×75 px at 844×390, overlapping scenery — reads as a floating TV, not a mirror. Needs per-car anchor (like `clusterAnchor`) or smaller/higher placement; Trail Titan/Solar Fang eyes differ most. |
| 8 | Touch wheel duplicates 3D wheel | **CONFIRMED BUG [Medium]** | `body.cockpit-cam #wheel{opacity:.28}` (css 3997) is toggled only in `setState()` (13903), **not in `setCameraMode()`** (12778–12787). Switching to cockpit mid-drive (C key / HUD button — the normal way) leaves the touch wheel fully opaque duplicating the 3D wheel (B22/B23); starting a run already in cockpit fades it (B24). Switching back mid-drive stays faded until a state change. One-line fix in `refreshCockpitVisibility`/`setCameraMode`. |
| 9 | Cockpit HUD busy | **CONFIRMED [Low/Medium]** | Coins/score/distance chip, pause/camera/horn, objective strip over headliner centre, HOLD DRIFT disc, nitro bar, pedals remain over dash/pillars (B22). Speed correctly hidden. |

### 3.2 P2 — Notifications / tutorial / popups (Fragment B)

**Centre-screen blocking: REJECTED — v1.12 UR-002 confirmed fixed, measured.**
844×390 chase with toast+event+caption triggered (B21): toast rect x205–639
**y42–72**, event banner x10–263 **y50–97**, objective x156–416 y6–50, speed
chip x541–836 y6–50; road centre (y≈150–300) clear in chase and cockpit
(B21/B23). Instant rects (B4): phone cockpit toast x251–593 y42–72, popups
y96–119 and y126–152, event x10–263 y50–97, caption x318–526 y274–302, all
`pointer-events:none`. Desktop 1920×1080: toast x730–1190 y54–105, popups
y114–146 / y153–180, event x10–234 y62–95, caption y948–976. Road centre
clear at both sizes. One-toast queue, modal popups menus/results-only, and
tutorial non-blocking are likewise confirmed (inventory below). What remains
is narrower: overlaps *between* strip elements and with HUD/captions.

Inventory (final CSS cascade — the v1.12 Phase 4 block css 3796–3960 wins
over earlier centre-screen rules, e.g. `#popup-layer` top:42% at css:79 is
dead):

| Type | DOM / JS | Position | Queue / life | High-speed hiding |
|---|---|---|---|---|
| Toast | `#ach-toast>.toast-item`, `js/ui.js:64–85` | fixed top 62px+safe-t (phone landscape 50px), centred, z95, max-w min(460px,72vw; phone 56vw) | **1 at a time**, queue ≤6, dup dropped, timer starts when visible, 2.6–4.2 s, aria-live mirror | none |
| Score popup | `#popup-layer>.popup`, `js/ui.js:20–29` | top 106px+safe-t (phone 88px), centred, z94 | ≤3, oldest dropped, 1.45 s (1.8 Reduce Motion), cleared on screen change | none |
| Event/weather banner | `#hud-event`, main.js 10100/10959/12078/12219 | top 62px (phone 50px), **left** 10px+safe-l, z93, max-w min(320px,42vw; phone 30vw) | single slot; weather warning owns it, event banner restored after | none |
| Objective chip | `#hud-objective`, main.js 16434–16492 | phone landscape fixed top 6px left 156px (css 3407); desktop top-left stack | persistent; **fades out** (phone landscape only) after runTime>7 s or >250 m except mission/timetrial/checkpoint | time/distance fade, not speed |
| Weather/hill chips | `#hud-weather`, `#hud-hill` | top-left stack | persistent while weather/forecast | none |
| Subtitle caption | `#sound-captions`, `showCaption` 10695–10702 | bottom 104px+safe-b (phone 88px), centred, z8 | single, replaces, 2.2 s; only if subtitles ON (**default OFF**) | none |
| Tutorial bubble | `#tutorial`, steps 10676–10688 | top 148px+safe-t (phone 124px), centred, z5; container pointer-events none, SKIP button auto | 6 steps sequential | none |
| Weather tip card | `#weather-tip`, main.js 10022–10055 | top 148px, left 10px, max-w min(300px,44vw), z9 | once per weather type ever (`save.weatherSeen`), 9 s auto-dismiss, not in Calm | none |
| Sound pill | `#sound-prompt` index.html:134 | bottom 84px+safe-b, left 12px, z65, pointer-events none | until first gesture; **hidden while driving** | n/a menus |
| Update pill | `#sw-update-toast` index.html:913 | bottom 84px, left 12px, buttons auto | on SW update waiting; **hidden while driving** (css 3833) | n/a menus |
| Break reminder / level-up / car-unlock | overlays, main.js 12572/13360/14724 | centre modal | opt-in/deferred to results, force-hidden on playing | n/a |
| Scroll cue | `.scroll-cue`, `markScrollable` | bottom centre of scrollable screen | while more content below | menus — **overlaps sound pill / LET'S DRIVE / hub cards** (B02/B03/B10) |

Remaining P2 problems:

1. **Weather tip card clipped off the left edge [High].** Measured rect
   x **−140–160** at 844×390 (B36: half the card + text off-screen, only
   "Got it!" fully visible). Cause: Phase 4 moved the card to left:10px +
   `transform:none` (css:3829) but the original entrance animation
   `weatherTipIn .3s ease-out both` (css:1681–1682) fills forwards with
   `transform:translate(-50%,0)`, overriding `transform:none` forever — the
   card is shifted left by half its width at every size. First-time weather
   teaching is unreadable. Fix: keyframes to translateY only / remove fill.
2. **Strip elements overlap each other [Medium].** Toast (centred, max 56vw
   phone) + event banner (left, 30vw) share the y50–97 band: B21 toast
   x205–639 overlaps event x10–263 by ~58 px, text collides. Desktop:
   event banner x10–234 y62–95 sits almost exactly on the objective chip
   x16–257 y63–142 (B30/B31). No arbitration between toast/event/objective/
   speed chip. Fix: stack toast below event when both visible, or narrow
   toast / move event to a second row on phone.
3. **Caption over car/cluster [Medium, subtitles ON only].** Bottom 88px
   phone = y≈272–302 at 390 height: over the player car rear in chase (B21),
   over the instrument cluster/dash in cockpit (B23) — exactly what the
   driver reads. Not road centre, but wrong place. Move above dash in
   cockpit / lower corner, or into the top strip under popups.
4. **Tutorial + weather-tip + toast can stack [Medium].** Tutorial top124
   phone, weather tip top124 left, toast y50, popup y88 — first-run +
   first-weather overlap possible; no mutual exclusion (world director
   pauses events during tutorial, weather tip does not check tutorial).
   B36 shows the worst case.
5. **No high-speed hiding/shortening [Low vs brief].** Nothing hides or
   shrinks at speed; objective fades by time/distance only. A 4.2 s toast at
   165 km/h is ~190 m of reading. Consider shorter life / smaller above
   ~120 km/h, queue non-urgent items to slowdown.
6. **Popup life 1.45 s short for kids/slow readers [Low]**; Reduce Motion
   extends only to 1.8 s; text-size L does not extend it.
7. **Achievement toasts during driving [Low].** `checkAchievements` every
   120 frames while playing → long two-line toast mid-drive (B21 "Garage
   Fan…"), the widest element on screen. Defer achievement/unlock toasts to
   results/menu; keep driving toasts short.
8. **Sound pill overlaps hub content [Medium, menus].** Bottom-left 84px:
   over map card (844×390 B10, 390×844, 360×640), over car card (768×1024),
   plus scroll cue in the same band. Pointer-events none so taps pass, but
   card text is hidden. The tap-to-start redesign should absorb this (§3.4).

**Tutorial:** 6 steps (`TUT_STEPS` 10678–10687): gas (>25 km/h) → steer →
brake → collect coin → near-miss → nitro (meter granted full at step 6,
GP-103). Contextual and non-blocking — driving continues, bubble in the top
strip, SKIP button, Pip face if pipTips on, key names follow rebinds, touch
wording on touch. Weaknesses: `tut.start` toast double-messages with the
bubble [Low]; gate `!tutorialDone && !profile.firstRunDone` (14522) means
quitting/crashing the first run sets `firstRunDone`, so an unfinished
tutorial never resumes (replay only via Settings→Gameplay); steps 4–5 depend
on traffic/coins spawning conveniently with no timeout/skip-ahead; bubble at
top124 phone sits over the road horizon (not centre, but in the view path).

Cockpit message placement uses the same DOM strip as chase (no
cockpit-specific offset) — toast/event over headliner/pillars (readable,
dark chip), caption over cluster (problem 3), objective over headliner
centre.

### 3.3 P3 — Lag (Fragment A; register UR-003 partial, SY-075…090)

| # | Claim / lever | Verdict | Evidence |
|---|---|---|---|
| 1 | Pixel-ratio cap on mobile | **Confirmed, sane** | Low 1.4 / Med 1.5 / High 1.75 / Ultra 2.0 (`QUALITY_PROFILE` 12801); effective PR = clamp(min(DPR,cap)×resScale×DRS, 0.6, 2) (`applyGraphics` 13032). Entry Low @85% = 1.19 on a DPR-2 phone. Floor 0.6 means resScale 0.5 on DPR-1 still renders 0.6. Brief's Low 0.75 resScale is **deliberately not used**: 0.75 was the blurry value Waleed complained about; 0.85 is the v1.12 correction (existing saves may still hold 0.75). |
| 2 | DRS / auto-graphics reaction speed | **Confirmed slow-by-design** | DRS: 3 s warm-up, 45-frame/1.5 s windows, 0.025 steps, 4 s cooldown, Low trigger >34 ms / recover <24 ms, floor 0.85 Low / 0.7 Med+ (`dynSample` 12840–12890). Full Low relief 1.0→0.85 takes ≥6 steps ≈ 24 s+ of sustained >34 ms. Adaptive preset: 2.5 s warm-up, 60-frame/3 s windows, **two** consecutive bad windows >30 ms, then one tier, 3 s warm (`adaptiveSample` 12969); recovery 600 good frames. First-launch bench only on fresh profiles (12934). Returning High-save player on a weak phone: ~8–11 s before first preset drop (SY-083 partially mitigated). Both levers run concurrently; DRS pauses during adaptive warm (SY-082 mitigated, not sequenced). At Low already, DRS floor 0.85 is the last lever — no particle/traffic-count emergency cut below Low; vegDetail/scatter use the *chosen* preset, so an adaptive drop does not thin vegetation until segments recycle. |
| 3 | InstancedMesh usage | **Partial** | Instanced: city palms frond+trunk (24+24), lamps frame/bulb/pool/glow (24 each) — 6 calls (6628–6633, `syncCityInstances` 6645); coins 28→1 (6726); contact shadows ≤640→1 (8284). **Not instanced:** trees/pines/rocks/props on desert/snow/forest/highway (merged per segment instead, `clutterBuilder` 5390 — equivalent call count, but geometry rebuilt on recycle); buildings (merged atlas mesh/segment); road/shoulders/curbs (merged pairs/segment, 12 segments × ~6–10 calls = structural floor); traffic cars (8-slot pool, each GLB clone multi-mesh); parked cars (merged/segment). |
| 4 | Geometry merging | **Confirmed extensive** | `mergeGeometries` throughout: clutter buckets (silhouette/detail), buildings+neon atlas meshes, skyline (1505), clouds (1573), sidewalks/curbs, signs, traffic wheel axles, primitive traffic, world actors. City Low still ~234 calls (median; §2.2) vs ~150 budget — SY-075 partial stands. |
| 5 | Pooling | **Confirmed** | Traffic 8 slots (7813, clone-on-spawn from templates), coins 28 data dummies, powerups 6, pads/gates, particles ambient/burst/roost fixed buffers (`js/effects.js`), skids/splashes/puddles ribbons, world actors pooled, extras pooled. Spawn still clones the traffic model + binds materials (7710) — small hitch candidate, not allocation-free. |
| 6 | Shadow maps + follow | **Confirmed** | Low off; Med 1024/±50 m; High 2048/±60; Ultra 2048/±75 (12801, `applyGraphics` 13060). Sun+target follow car every step, target z=−32 ahead (16251). PCFSoft. Shadow toggle traverses scene+garage marking materials `needsUpdate` (13080) — preset-change hitch (SY-084). |
| 7 | Asset compression | **Absent for GLB; present for images** | **No Draco/Meshopt/KTX2/Basis** in game code (only unused GLTFLoader extension stubs in vendor); GLB `extensionsUsed` = clearcoat (cars) / texture_transform (traffic) only. WebP previews/thumbs yes; woff2 fonts yes. Procedural canvas textures capped: mobile Low 1024 / Med 1536 / High-Ultra 2048, desktop 4096 (`textureCapPx` 93) — **but the facade atlas is deliberately 2048 on mobile Low** (`facadeAtlasScale` 1091, ~28 MiB with emissive+mips) and GLB embedded JPEGs bypass the cap entirely (SY-080 open; hero 17 images, 333 KB compressed, decoded size uncapped). Anisotropy 8 everywhere (106) — cheap on tile GPUs, not free (A-10). |
| 8 | LOD trees/cars | **Confirmed, coarse** | Segment clutter drawRange detail-tail drop beyond ~80% fog (`updateSegmentVisibility` 6530, `detailLimit` 6562); neon/signs/crosswalk beyond ~94% fog; far city scenery/parked culled; traffic detail trim hidden >75 m Low / 110 m else (16140); ambient particle density by preset. No per-tree/per-car mesh LOD swap, no billboards; hero car always full GLB (35k-tri hot-hatchback; 60k supercar). |
| 9 | Bloom/heavy effects Low/Medium | **Confirmed off/reduced** | Low: no bloom, no grade, no shadow, direct render, particles 0.22, fog cap 360, backdrop-blur shed via `gfx-low` class (partial selector coverage, SY-089). Medium: bloom 0.22 + grade + 1024 shadow + MSAA2 — the heaviest step up; an entry phone manually raised to Medium pays composer+bloom+shadow at DPR 1.5 (A-8 Medium cliff). |
| 10 | Fixed timestep | **Confirmed** | 1/60 × max 5, debt dropped (§1.2). Cost multiplier at low FPS is the flip side (SY-086, A-1). |
| 11 | Lazy-load map/car, background streaming | **Cars yes, maps no** | Cars lazy + runtime cache (§1.6); maps synchronous full repopulate + PMREM rebuild on switch, masked by overlay; all map textures/landmarks resident from boot; traffic all loaded before menu (parallel now). No streaming during drive — segment recycle is the only streaming, and it rebuilds geometry (A-3). |
| 12 | Boot / first-load weight | **Confirmed heavy** | Precache ≈5.9 MiB (§1.6, §2.4). Only starter car precached. No code-splitting; entry phone pays full parse of the 19k-line `main.js` + 2,557-line i18n even for a quick drive (SY-077). |

**P3 verdict:** the lag levers mostly exist and are correctly wired; the
remaining structural costs on an entry phone are (a) city draw calls ~234 Low
(SY-075), (b) 70 shader programs Low (SY-076, down from 109–111; 120–125
High/Ultra), (c) segment-recycle geometry rebuilds every 40 m (SY-085,
A-3 [High]), (d) presentation work repeated per fixed step (A-1 [High]),
(e) facade atlas + uncapped GLB textures (SY-080, A-4/A-5), (f) slow
DRS/adaptive relief. No single smoking gun; UR-003 stays partial until
device FPS on the A60s.

### 3.4 P4 — Start screen / menu / settings (Fragment B)

**Scope flag (repeated from §0):** brief start redesign supersedes
"menus/icons OK" **only** for start screen/main menu/settings. Garage/modes/
missions/shop icons and layouts stay as Waleed approved (UR-006).

Current structure — **no splash fly-around, no tap-to-start**:

1. **Loading screen** (`#loading` index.html:852–875): static SVG sunset-city
   art, "APEX COCKPIT / ENDLESS DRIVE" logo, bar + % + "LOADING <MAP>…
   x.x / y.y MB" + rotating tip. No animated logo, no car fly-around, no tap
   prompt.
2. **First run only: onboard** (`#onboard`): PICK YOUR DRIVER, name chips +
   custom name, avatar row, helmet colour, LET'S DRIVE. B02: at 844×390 the
   avatar row is cut off mid-row and the scroll cue overlaps LET'S DRIVE —
   first impression is a clipped form [Medium].
3. **Hub/menu** (`#menu`): live 3D city + car orbit behind glass cards. Top
   bar logo / player chip / coins/gems/bell/settings; hero row PLAY + mode
   carousel + ALL MODES; cards grid (map, car, daily rewards, road pass,
   daily quests, your stuff); Pip tip ticker; credits; bottom nav 7 items.
4. No separate start/splash after loading — straight to onboard/hub. Audio
   unlock is implicit first gesture + "Tap anywhere for sound!" pill.

| # | Brief item | Verdict | Evidence |
|---|---|---|---|
| 1 | Real loading bar | **CONFIRMED REAL** | `main.js:7405–7435`: byte-weighted — shell bytes counted done at module start, each GLB adds exact on-disk size once per URL via `LoadingManager.onProgress`; bar gets `.real` class (kills fake CSS animation, css 222), % + MB update. Measured `loadProgress` 5,057,844 / 5,057,844 = 100%, 37/37 items. Caveats [Low]: `SHELL_BYTES` stale (§2.4) so % is approximate; bar effectively starts ≈39%, jumps by GLB; B01 at 350 ms shows 0% + indeterminate-looking sliver before the module runs. No lazy/streamed loading: all traffic + selected car load before hub. |
| 2 | Splash fly-around / animated logo | **ABSENT** | Static SVG art + logo only (above). |
| 3 | Tap-to-start audio unlock | **ABSENT as a gate; sound pill PRESENT** | "Tap anywhere for sound!" pill present (index.html:134, bottom-left, menus only, hidden while driving). `firstGesture()` (9633–9639) once-only pointerdown/keydown → hide pill + `initAudio()`; resume on every pointerdown (9742); button clicks initAudio + clickSound (15485–15487). Game is fully navigable silent until first tap; PLAY tap itself unlocks. Audio pattern itself is correct (no AudioContext before gesture, suspend when hidden — Fragment C §11). Gamepad-only navigation fires no gesture — pill hidden on state change instead (13939), audio may stay locked until a button click runs initAudio. A tap-to-start splash would replace the pill + onboard clipping and give audio a clean unlock moment. |
| 4 | Large PLAY | **CONFIRMED large, but competing** | PLAY measured: 844×390 = 321×50; 390×844 = 366×57; 360×640 = 336×76 (wraps 2 lines); 768×1024 = 728×64; 1366×768 = 341×54; 1920×1080 = 353×64. Large, cyan, top-left hero. **But** gold CLAIM +100 and ROAD PASS buttons compete at the same visual weight, mode card + carousel arrows + ALL MODES share the hero row, and hub scroll content is 615px in a 260px viewport at 844×390 (2.4 screens), 1604/445 at 360×640, 1632/835 at 768×1024; only 1920×1080 fits without scroll (905/905), 1366×768 nearly (647/620). Desktop 3D car behind cards mostly occluded (B10 1920). |
| 5 | Rewards area | **ABSENT as a unified area** | Daily rewards / Road Pass / quests are three separate grid cards (+ Your Stuff achievements/collection). At phone landscape only map/car/daily tops are visible; road pass/quests below the fold behind the scroll cue. Desktop Road Pass/Your Stuff cards half-empty. |
| 6 | Glassmorphism / one accent | **Glass PRESENT; one accent REJECTED** | Backdrop blur 6–8px cards/panels, translucent dark blue. But multiple accents: cyan PLAY, gold rewards, green unlock text, pink/purple sunset, rarity colours. Icons consistent inline SVG line icons — good, keep. Transitions panelIn 0.28–0.3 s, hover/press scale, hub flare; Reduce Motion kills animations (css 146–147). UI sounds on every button, volume in Settings→Audio. |
| 7 | Simplified Settings + Advanced | **ABSENT** | 7 tabs (index.html:376–383): Graphics / Audio / Controls / Gameplay / Accessibility / Profile & Data / Credits & Help. **64 rows measured** (Graphics 10, Audio 8, Controls 18 incl. 8 keybinds + 6 gamepad, Gameplay 12, Accessibility 10, Profile 5, Help 0 + language row), zero <44px targets, zero h-overflow at 844×390 and 1920×1080. **No Advanced section, no simple/advanced split** — resolution scale, shadows, bloom, particles, FPS cap/counter, auto graphics sit beside preset at the same level. Phone landscape shows only Language + tabs + Graphics preset before scroll (B25); scroll cue overlaps RESET/BACK; desktop panel is a narrow centred column with empty sides (B32). Jargon remains (UI-100 partial): "Resolution scale", "Bloom (glow)", "Particles", "Frame rate cap" — plain-ish but unexplained for kids. |
| 8 | Auto-detect preset (AUTO) | **Present but invisible; no AUTO button** | `applyDeviceGraphicsDefaults()` (save.js:169+) sets entry phones to Low/85% once (`gfxProfileVersion`); adaptive auto-graphics toggle + note explain runtime step-down. Preset seg is Low/Medium/High/Ultra only — player can't re-run detection or see why Low was chosen beyond a note. |

### 3.5 P5 — Responsiveness (Fragment B)

CSS mechanisms (grep evidence):

- `100dvh`: 16 uses in `css/main.css` (html,body height:100dvh css:772,
  panels max-height, menu-nav, hub). `100vh`: 1 stray (css:546 `.g-panel`,
  overridden later by dvh rules). **`svh`: 0 uses** — brief asks dvh/svh;
  dvh alone mostly covers it, but URL-bar show/hide on Android Chrome changes
  dvh → layout shift in hub/panels; svh for fixed HUD would be steadier.
- Safe area: `viewport-fit=cover` (index.html:5) +
  `--safe-t/b/l/r: env(safe-area-inset-*)` (css 771), used across HUD/
  notifications/nav/panels (UI-177). Notch clearance present in code;
  **unverified on a real notched device** (KNOWN_ISSUES #10). Headless has
  zero insets, so screenshots cannot prove it.
- `clamp()`: only 3 in main.css + 5 type-scale tokens in tokens.css. Most
  sizing is fixed px + ~110 @media blocks (max-width 480/560/700/760/900/
  1020/1100/1400, max-height 400/500/520/640/760/800, orientation,
  pointer:coarse). Works, but brittle: layered overrides make the P4 redesign
  risky without consolidation.
- Resize: single handler (15513–15552) — visualViewport + resize +
  orientationchange coalesced in rAF, renderer/composer/cameras together, no
  stretch (aspect FOV). Portrait mid-drive auto-pauses (coarse pointer or
  w<700); rotate-to-landscape auto-starts pending drive (verified:
  portraitPlay=rotate → afterRotate=playing).

**Touch targets (measured): menu at all six brief sizes — zero buttons
<44px in either dimension, zero horizontal overflow** (domAudit tiny=[]
offX=[] overflowX=0 at 360×640, 390×844, 844×390, 768×1024, 1366×768,
1920×1080). Driving 844×390: pause/camera/horn 44×44, wheel 118×118,
GAS 84×84, BRAKE 64×64 (touch-s sizes; default M larger), HOLD DRIFT disc,
NITRO pedal. Icon-btn min 44×44 (css 783) overrides the older 40px phone
rule. Caveats: daily calendar cells min-height 44 but narrow (~34px wide at
844×390, day-7 text wraps "300 +10 +GEMS" over 3 lines); seg buttons in
Settings per B4 settingsDom list.

Per-size eye-check:

| Size | Shot(s) | Verdict |
|---|---|---|
| 360×640 portrait | B10-menu | PLAY wraps 2 lines (336×76, still prominent); hub scroll 1604/445; sound pill over map card + scroll cue; **bottom nav labels clipped** (icons only, labels below fold edge); top bar wraps wallets to a second row, crowded but no overlap; no h-overflow |
| 390×844 portrait | B10-menu, B34 rotate | Menu clean, PLAY 366×57, cards stack 1-col, sound pill over car card; PLAY → rotate gate (verified), back button shows **"ROTATE.BACK" raw i18n key** (bug below); rotate back auto-starts drive |
| 844×390 landscape phone | B03/B10 menu, B20–B24 drive/cockpit, B35 tutorial, B25 settings | Hero + 3 card tops visible, rest scroll; daily day-7 cell cramped; sound pill over map card. Driving HUD fits, road clear, wheel bottom-left slightly tight to edge (x12, bottom 384/390); cockpit pillars/mirror dominate (§3.1) |
| 768×1024 tablet portrait | B10-menu | PLAY full-width 728×64, cards 1-col very tall (map/car images stretched wide, scroll 1632/835); sound pill over car card; nav labels visible; wastes tablet width — 2-col grid would fit. No dedicated tablet HUD layout (portrait gets phone stack, landscape would get desktop HUD) — acceptable, note only |
| 1366×768 desktop | B10-menu, B33 drive | Menu nearly fits (scroll 647/620, tip ticker below fold, scroll cue); drive HUD top-left 3-chip stack + top-right button row, road clear. (Touch controls visible only due to probe `?touch=1` — artefact, not a bug) |
| 1920×1080 desktop | B10-menu, B30 cockpit, B31 drive, B32 settings | Menu fits, no scroll; cards centred max-w ~1240, side scenery visible; half-empty Road Pass/Your Stuff cards; PLAY 353×64 not dominant vs gold CLAIM |

Portrait menus work (scrollable hub, stacked cards) — **confirmed**.
Landscape driving requirement (rotate gate + auto-start + mid-drive portrait
auto-pause) — **confirmed**, except the label bug: **`ROTATE.BACK` [High,
kid-facing]** — missing i18n key `rotate.back` (main.js:12731 calls
`t('rotate.back')`; `js/i18n.js` has rotate.title/hint only, both languages).
Every portrait PLAY tap shows it (B34). One-key fix. Notch/edge: code
present, device-unverified; wheel/pedals use safe-l/r/b offsets (css 792).

### 3.6 P6 — Graphics pipeline (Fragment C)

Reconciliation: VS tally in v1.12 was 74 fixed / 93 partial / 15 unfixed of
182; fixed VS items are not re-reported. Partial/unfixed VS items are named
inline. Verdict key: **PRESENT** implemented as briefed · **PARTIAL** present
but weaker/gated/faked · **ABSENT** not in code/assets. Engine: Three.js
0.160.0 vendored, import map, no CDN. Addons actually imported: GLTFLoader,
EffectComposer, RenderPass, UnrealBloomPass, OutputPass, ShaderPass
(main.js:6–11), BufferGeometryUtils (1892).

**Pipeline:**

| Item | Verdict | Evidence |
|---|---|---|
| ACES Filmic tone mapping | **PRESENT** (all presets) | `main.js:193`; per-map exposure `data/maps.js` (city 1.12, desert 1.0, snow 0.92, forest 1.04, highway 1.02), weather/night/brightness scaled in `applyWeatherVisuals` (10241). Custom shaders include `tonemapping_fragment` so direct-Low and composer paths match. |
| sRGB output | **PRESENT** | `outputColorSpace = SRGBColorSpace` (192); canvas textures sRGB (`canvasTex` 323, facade 1177/1180, traffic variants 7577, cluster 4114, mirror RT 4361); OutputPass on composer path (215). |
| PBR materials | **PRESENT, mostly Standard** | 68 `MeshStandardMaterial` + 4 `MeshPhysicalMaterial` construction sites, 47 Basic, 6 Shader, 7 Points, 8 Sprite; no Lambert/Phong. Scenery = vertex-colour Standard + grain/leaf bump (`vertMat`/`foliageMat` 2114–2115). Player paint/glass Physical **only above Low** (see paint row below). |
| HDRI / PMREM environment | **PARTIAL — PMREM yes, HDRI file no** | No `.hdr`/`.exr` asset anywhere. Environment is procedural: `buildEnvironment(map)` (1601–1649) renders the map's own sky-dome clone + ground disc + sun sprite + 8 horizon quads through `PMREMGenerator.fromScene(envScene, 0.04)` into `scene.environment`, rebuilt per map switch. Reflections match each map's sky but contain no buildings/trees/road detail (flat gradient + glow ring). Baked from DAY sky; night/weather only scales `envMapIntensity` (registry 267–290, applied 10247; VS-013 partial). |
| AO (GTAO/SSAO/other) | **ABSENT as a pass at every preset; PARTIAL baked fakes** | No GTAO/SSAO addon in `vendor/addons/`; no AO pass in composer chain (207–222). Substitutes: (1) instanced contact-blob AO layer, 1 draw call, ≤640 instances, 3 classes (soft/vehicle/building), sun-offset stretch, strength Low 1 / Med .72 / High .6 / Ultra .55 (8256–8365, factor 13093); (2) terrain vertex-colour baked AO (2011–2017); (3) facade base-AO vertex tint + bump-from-atlas (1186; VS-035 partial); (4) paintGradient dark undersides. No screen-space occlusion in corners/under cars beyond blobs (VS-003 partial — ellipses, visible on snow/desert). |
| Bloom | **PARTIAL — Medium+ only** | `UnrealBloomPass(res, 0.3, 0.35, threshold 1.0)` (213; HDR-only neon/LED/sun disc). Strength Low 0 (pass disabled, direct render), Medium 0.22, High 0.30, Ultra 0.36; user toggle `bloomOn` (13088). Entry phone (Low) never sees bloom; neon/LED emissive lifted on Low to compensate (10294–10295, VS-004 partial). |
| Colour grading | **PARTIAL — Medium+ pass, Low baked** | Custom grade ShaderPass after OutputPass (222–251): lift, contrast, 0.16 S-curve, split-tone, saturation, tint, vignette, 1-LSB dither; per-map `GRADE` (252–258). `gradePass.enabled = q !== 'low'` (13092). Low substitute `LOW_GRADE` (262–268) bakes exposure/sun/hemi lift per map (never in sandstorm). Low↔High colour still differs (VS-004 partial, by design for fill-rate). |
| AA per preset | **PRESENT (MSAA); no SMAA/TAA/FXAA anywhere** | Renderer `antialias:true` (170). Low direct-to-canvas = hardware canvas MSAA (reported 4×; actual count browser/GPU-chosen). Composer MSAA `msaaSamples(q)` (12821–12826): Medium 2, High 2, Ultra 4 (2 if DPR ≥1.75). VS-001/VS-005 fixed in v1.12 by this. No temporal AA → thin wires/rails shimmer in motion on all presets; no FXAA fallback where canvas MSAA is unavailable. |
| Vignette | **PARTIAL — Medium+ only** | Inside grade pass (243), base .18–.30 by map, deepens at night + speed term (10282–10285). Absent on Low; no CSS substitute. |

**Sky / lighting:** custom ShaderMaterial dome **PRESENT** (`skyMat`
1368–1445, sphere r=700 BackSide, 3-stop gradient, procedural cirrus, hash
stars, horizon haze + identity band, sun halo/streak/disc, fixed moon disc;
not Three `Sky`/Preetham, not a texture). Day/night cycle **PRESENT**
(distance-based ~7 km, `dayNightTodAt` 7193–7205, city floored at sunset).
**Moving sun ABSENT (VS-012, unfixed in v1.12):** `SUN_DIR` set once per map
from `data/maps.js` (294, on switch 13686); day/night only scales
intensity/colour, never direction — shadows, sun disc, glow sprite and PMREM
sun stay fixed while the sky darkens; night has a dimmed day sun position and
the moon is a second fixed disc. Recorded reason: touches sky shader + env +
shadows. Clouds **PARTIAL** (one merged mesh, 14 puff + 6 wispy planes, one
shared procedural texture, flat billboards facing +Z, slow drift; same
silhouette family on every map). Sun glare **PARTIAL** (sky-shader halo/disc
+ additive `sunGlow` sprite; no lens flare, no occlusion-aware glare; VS-017
fixed — one sun, not three). God rays **PARTIAL — faked** (sky-shader streak
+ forest light-shaft planes 2.2×14 m, opacity 0.07, Forest only; no
volumetric pass). Lighting rig: sun DirectionalLight PCFSoft (Medium+) +
HemisphereLight + shadowless opposite fill + PMREM IBL + headlight SpotLight
+ cockpit fill SpotLight. No other real lights in the drive scene.

**Trees / vegetation:** **procedural shapes only — no GLB, no alpha-cut cards**
(except palm fronds, canvas texture `alphaTest 0.35` DoubleSide, 4950).
Pines = 5–8 irregular drooping 9-side cone tiers (`makePine` 2283);
broadleaf/street trees = branched trunk + 8–16 jittered icosahedron leaf
clusters (`makeBroadleaf` 2435, `makeStreetTree` 3450); cacti/agave/fern/
grass/bush/rock merged primitives. Silhouette read is solid-lobe/cone-tier —
VS-042/090 canopy faceting **partial** (subdivision High/Ultra only; Low/
Medium keep 20-tri clusters, 2210–2212; visible in `shots-c/low-city.jpg`).
Instancing **PARTIAL** (merged per segment, §3.3 #3; true InstancedMesh only
city palms/lamps, coins, contact blobs). Random scale/rotation/colour
**PRESENT** (non-uniform scale, full-circle rotation, lean, 3–5 colour
variants per species, per-cluster colour pick). **Wind sway shader ABSENT**
— no `onBeforeCompile` vegetation sway; merged clutter is static baked
geometry, palms/grass/banners/flags all static; ambient leaf/dust particles
+ cloud drift are the only wind cues. LOD **PARTIAL** (drawRange detail-tail
drop; **no billboards/impostors**, no distance material swap). Grass/bushes/
rocks **PRESENT, preset-scaled** (`scatterCount` ×[0.7 Low, 0.85 Med, 1 High,
1.15 Ultra], chosen preset not effective). Per 40 m segment at High (×0.7
Low): Forest ~22–26 trees + ferns 10 + grass tufts 16 + bushes 6 + rocks 8 +
leaf litter 40; Snow pines 8–12 + rocks 6 + bushes 4 + drifts; Desert cacti
2–4 + rocks 12 + dry bushes 4 + dry grass 10; Highway broadleaf 6–8 + bushes
4 + grass 6 + hedge rows; City 2 palms + 2 street trees + planters. Grass is
cone-blade tufts, never alpha cards or a ground-cover shader.

**Player car:** 5 Vinish CC BY 4.0 GLBs measured on disk — hot-hatchback
1,958,228 B / 34,941 tris, sport-sedan 1,688,700 / 25,928, luxury-suv
1,724,692 / 26,454, mid-engine-supercar 2,689,868 / 59,799, grand-tourer
1,724,448 / 27,444; each 59–61 materials, 17–22 embedded textures, embedded
CC BY copyright string verified. Runtime restyle `styleCarModel`
(8861–9055) merges flat primitives into vertex-colour buckets (~43 meshes/
car), keeps textured interior/tyre maps.

| Item | Verdict | Evidence |
|---|---|---|
| Clearcoat paint | **PARTIAL — absent on Low; NEW freeze bug [High]** | `makePaintMaterial` (8728–8770): Medium+ = MeshPhysicalMaterial, gloss clearcoat 1.0/roughness .09, metallic .9/.12, chameleon 1.0/.08 + iridescence .55, matte .08/.55. **Low = MeshStandardMaterial** (8731–8734) — no clearcoat/iridescence on the entry phone. **NEW:** material class is chosen at model-load from `effectiveQuality()` and **never rebuilt on preset change** (`bindSeg('set-graphics')` 15299–15305 → applySettings/applyGraphics only): boot on Low then switch to Ultra keeps Standard paint/glass until car reload; boot on High then adaptive-drop to Low keeps Physical paint (perf cost the Low profile assumes away). Same for glass. |
| Glass | **PARTIAL — opacity only, no transmission** | No `transmission` anywhere. Transparent Physical (Standard on Low), roughness .06, clearcoat 1.0 Medium+, opacity by tint .62–.84, DoubleSide, castShadow false. Interior hinted, never refracted. |
| Wheels / body roll / brakes / headlights / smoke / skids / dust | **PRESENT** (suspension PARTIAL) | All 4 wheels spin, fronts steer (16228–16234), steering-wheel node counter-rotates; body roll ±0.04 rad + pitch (16240–16248); suspension is body-spring only — wheels rigidly attached, can float/sink vs arches by the spring amount (VS-140 fixed for body). Brake emissive .3/1.0/3.2 + glow sprites (8580–8635); one real headlight SpotLight (240 intensity, 90 m, 10742–10760) + fake beam planes/cones, auto-on at dusk/weather; drift tyre smoke, pooled skid ribbons (220 quads, rear only), surface dust styles — all preset-scaled, suppressed in sandstorm. |

**Traffic:** 6 Kenney Car Kit CC0 GLBs measured: sedan 172,216 B/2,032 tris,
taxi 175,608/2,072, van 175,664/2,082, truck 176,360/2,082, police
195,336/2,304, suv 207,572/2,474; 1 material + 1 colormap texture each. Plus
4 procedural types (bus/tuk-tuk/bike/ambulance rounded-box bodies 7826–8070)
+ snowplough variant. **Style clash CONFIRMED (VS-141, critical, partial in
v1.12):** hero 26k–60k tris, 59–61 materials, full interior, clearcoat
(Medium+) vs traffic ~2k tris, flat atlas paint/glass/tyre in one texture, no
interior (driver silhouette added v1.12), primitive types are boxes beside a
modelled hero — a ~12–25× triangle gap. Mitigations shipped (fragment-shader
surface classifier 7453–7492, merged detail 7601–7690, per-type footprints
VS-142, paint variants, contact blobs) narrow but cannot close a generation
gap; visible even at distance in `shots-c/low-city.jpg`. Colour variants
**PRESENT** (4 of 6 GLB types recoloured via paint-masked atlas texels;
police/taxi keep identity). Head/brake lights **PRESENT** (emissive/basic, no
real lights, no beams/pools/indicators; police/ambulance bars blink, steady
under reduce-motion). **Lane-change AI ABSENT:** traffic x is set at spawn
and never changes (update loop 16114–16190 moves only z/y/pitch/wheels);
behaviour present instead is per-vehicle speed, following caps (same-lane
35 m, cross-lane stagger 28 m), weather slowdown, reserved-free-lane
clearing by speed change, brake-light response. Cars never change lanes,
overtake, or indicate; convoys move as one block. Blob shadows **PRESENT**
every preset + real shadow casting Medium+ — traffic does not float on Low.
Pool: 8 slots, detail LOD 75/110 m.

**Fog:** **linear `THREE.Fog` only — no exp2, no height fog** (main.js:203;
per-map near/far city 55/350, desert 72/460, snow 66/440, forest 52/320,
highway 74/450; Low far capped 360). VS-179 (no ground-fog layer) remains
fair: mist/fog weather adds drifting Points patches but fog is uniform with
height — landmarks pop through fog tops, no valley pooling. Sky tint
**PRESENT** (fog colour lerped 50% toward horizon, 80% in sandstorm — exact
storm value, 10266). Haze **PRESENT** (sky-shader horizon band). Light
shafts **PARTIAL — Forest only, fake planes**. Weather-linked density
**PRESENT** (director lerps near/far/colour: rain 35/150, fog 30/110, mist
25/120, fogbank 20/110, sandstorm 15/90; speed-aware far floor ≥70 m for
fairness).

**Rain** (city/forest/highway only, grip .82): streaks **PARTIAL — Points,
not instanced geometry** (900-point `THREE.Points`, vertical streak sprite,
draw-range Low ×0.3 / Med ×0.7 / High-Ultra ×1, 4013–4035/4431–4446; points
always face camera, streaks cannot orient to velocity except by texture).
Wet road roughness **PRESENT** (`setRoadWet` 4916–4948: roughness →0.38
floor, never mirror VS-177, metalness →0.1, colour darkens, env lift;
sidewalks/curbs wet too; drying sheen tail). Puddles **PRESENT** (30 pooled
gloss decals, env/sky reflection only — no planar reflection, no SSR).
Splashes **PRESENT all presets** rate-scaled (brief asks Ultra; here Low
gets thinner splashes too). Windshield droplets/wipers **PRESENT cockpit,
PARTIAL chase** (droplets do not refract; wiper does not clear them).
Lightning **PARTIAL — gentle glow only, by kid-safe design** (≤+10%
exposure/hemi pulse + caption, thunder 700 ms later; no bolt, VS-178).
Thunder/rain audio **PRESENT** procedural (filtered noise beds; no audio
files).

**Sandstorm — description only, verify-only.** Brief conflict flagged in §0:
any rework conflicts with Waleed's standing rule. Current implementation:
desert-only def (`js/weather.js:89–99`) — hazard, sand grip .65, fog 15/90,
sky 0xc98d4e, sunScale .45, sunDisc 0, particle dust ×3, wind audio, crosswind
0.15 lane/s, ramp 4 s, duration 18–25 s, cadence ~every 2.5–3.5 km scheduled
(real spacing ~4.7 km simulated), desert weather duty ~45%. Visuals: horizon
dust-wall billboard 560×130 m (4497–4501), 1000-point sideways dust pool
(storm branch byte-preserved 4527–4532), fog colour lerped 80% to horizon,
LOW_GRADE/brightness/env-scale exempted so the Low storm look is the pre-v1.11
look, roost/skid emission suppressed, cloud drift frozen. v1.12 verified the
definition byte-identical to v1.11.0 (sha256). **Verdict: PRESENT as
designed; excluded from every recommendation.**

**Roads / city:** asphalt **PARTIAL — roughness+bump, no normal map**
(`roadMat` 4854: canvas map + roughnessMap + bumpMap from the same noise; no
tangent-space normal map for road/scenery anywhere — normalMap only inside
player-car GLB materials; aggregate relief is bump shading, breaks at grazing
angles). Cracks **PRESENT painted** (repair patches, tar seams, 14 branching
hairline cracks, potholes, oil stains, polished tyre bands; city manholes/
grates — diffuse only, no depth). Lane markings **PRESENT** (worn dashes
x=±1.75, edge lines, double-yellow city centre, rumble strips, cat's-eye
studs, crosswalks; texture-painted, no retroreflective night lift). Barriers
**PRESENT** (highway guardrails + reflectors, snow striped barriers, desert
delineators, city bollards/cones/railings; no crash deformation, kid-safe).
Building emissive windows **PRESENT** (facade atlas 6 palettes × floors 2–6,
emissive twin, night lift; VS-032 repetition partial — 1 variant kept for
texels on mobile; bump-only relief VS-035 partial). Streetlights **ABSENT as
real lighting — emissive + fake pools only** (instanced 24× frame/bulb/pool/
glow; zero PointLights in the whole game; pools do not light cars passing
through; VS-174 partial: no streetlights at all outside City). Deliberate
budget choice, correctly fake for the entry phone — but the brief item "real
lighting" is absent.

**Preset scaling vs brief spec:**

| Lever | Low | Medium | High | Ultra | Brief spec | Match? |
|---|---|---|---|---|---|---|
| Shadow map | **off** | 1024, ±50 m | 2048, ±60 m | **2048**, ±75 m | Low none / Med 1024 / High 2048 / Ultra **4096** | Ultra differs |
| AO | none (blobs 1.0) | none (blobs .72) | none (blobs .6) | none (blobs .55) | High+ AO | **Absent all** |
| Bloom | off | 0.22 | 0.30 | 0.36 | Low none / Med+ bloom | Match |
| Grade+vignette | off (baked) | on | on | on | — | — |
| AA | canvas MSAA (direct) | 2× composer | 2× composer | 4× (2× @DPR≥1.75) | — | — |
| Particles (ambient) | 0.22 | 0.7 | 1 | 1 | — | Ultra = High |
| Rain streaks | ×0.3 (≤270) | ×0.7 | ×1 (900) | ×1 | — | Ultra = High |
| Splashes | ×0.35 rate | ×0.7 | ×1 | ×1 | Ultra splashes | Present earlier, Ultra=High |
| Scatter density | ×0.7 | ×0.85 | ×1 | ×1.15 | — | — |
| DPR cap | 1.4 | 1.5 | 1.75 | 2 | — | — |
| Resolution scale | user 0.5/0.75/**0.85**/1, entry default **0.85**, DRS floor 0.85 | DRS floor 0.7 | user | user, **no 1.25 supersample** (PR clamped ≤2, 13034) | Low 0.75 / Ultra 1.25 | Both differ |
| Fog far cap | 360 m | ∞ | ∞ | ∞ | — | — |
| Texture cap (mobile) | 1024 (facade 2048) | 1536 (facade 2048) | 2048 (facade 3072) | 2048 (facade 3072) | — | Ultra = High |
| Mirror interval | every 4th | 3rd | 2nd | 2nd | off on Low | Low differs (§3.1) |
| SSR | none | none | none | **none** | Ultra SSR | **Absent** |
| Weather density | same schedule all presets; particle draw-range scaled | ← | ← | ← | — | Preset does not change weather frequency |

Most differences are deliberate for the entry phone and documented in code:
Low no-shadow/no-bloom/no-grade funds DPR 1.4 × 0.85 + canvas MSAA direct
render (headache fix UR-001; 0.85 not 0.75, §3.3 #1). Medium 1024+bloom and
High 2048+bloom match the brief; **High AO is the one brief item with no
substitute pass**. Ultra divergences (2048 not 4096, no SSR, no 1.25
supersample, particles/rain/splash/texture = High) make **Ultra ≈ High** +
wider shadow frustum + stronger bloom + denser scatter/veg — VS-006 class,
still true in v1.12: Ultra under-delivers as a PC showcase. 4096 shadows/
SSR/1.25× would be PC-only costs; nothing suggests they were rejected for
the phone — they are simply unbuilt. Shadow/bloom user toggles can disable
them above Low; Low forces both off regardless.

**FPS<30 safety net: PRESENT, layered** — DRS + adaptive preset ladder +
first-launch benchmark + device defaults + fpsCap (§3.3 #2). Gaps: only runs
while `adaptive` is on (default on); at Low, DRS floor 0.85 is the last
lever; adaptive drop does not thin vegetation until segments recycle.

**Phase 3 checks (Fragment C §11):**

- **Asset style mismatch — PRESENT as the main visual risk.** Three
  generations coexist: hero cars (26k–60k tri, PBR, interior), traffic (2k
  tri atlas + procedural boxes), world (merged primitives, vertex colour,
  canvas textures), people/animals (articulated primitive rigs), UI
  (glass/neon + Fredoka + Pip mascot + candy pedals). v1.11/v1.12 narrowed
  gaps; VS-141 + VS-042/090 + VS-028 remain. Kid-safe arcade props (coins/
  powerups/boost pads, exhaust flame cones, glow sprites) clash with the
  realistic push by design. Menus/icons are Waleed-approved — not a defect.
- **Modes / core-loop polish risk — 8 modes, one loop.** `HUB_MODES`
  (14110–14119): Endless, Mission (25), Time Trial, Free Drive, Checkpoint
  Rush, Daily, Convoy Dodge, Coin Rush — all the same treadmill drive with
  different objective/timer/traffic/coin parameters; no distinct handling,
  camera, or track geometry (road never curves — WD-103 unfixed). Breadth-
  over-depth risk. **NEW copy bug:** Checkpoint Rush advertised "60 s to
  start" (`HUB_MODES` 14116, i18n en+ur) but actual `timeLeft = 45` (14496;
  GP-083 rebalance never updated copy).
- **Audio unlock — PRESENT, correct pattern** (§3.4 #3). Procedural WebAudio
  only; menu silent until first tap is browser policy, not a bug.
- **First-load weight — measured heavy** (§1.6, §2.4).
- **SW update banner during play — PRESENT and correctly suppressed**
  (`body.playing #sw-update-toast{display:none !important}` css:3832; reload
  only on tap). Residual: no auto-dismiss in menus; LATER defers to next
  launch with no reminder.
- **Accessibility:** colour-blind **PARTIAL** (CSS tokens → Okabe-Ito-ish
  palette + shape cues, UI-014 partial; 3D scene colours unchanged, no
  canvas filter). Reduce motion **PRESENT, broad** (kills animations,
  steadies indicators/police bars/lightning/cloud drift/droplet creep, halves
  weather particles — never sandstorm; default off, Comfort Camera default ON
  is the gentler always-on layer). High contrast **PARTIAL** (DOM near-black
  + gold/white, backdrop-blur off; 3D scene unchanged except cluster canvas;
  brightness setting is the scene lever, sandstorm exempt). Subtitles
  **PARTIAL** (default off, 2.2 s strip) — **NEW: 28 `showCaption('…')`
  literal-English calls vs 9 via `t()` — captions stay English in Urdu mode.**
  Urdu/English: **table complete, surface incomplete** — `i18nCoverage()`
  measured EN 1,382 keys, UR 1,382 keys, missingUr []; RTL applied; but
  hardcoded English remains (28 captions, 6 literal toasts, iOS install
  steps, settings credits line, canvas signs by design, car/map names Latin
  by design); no bundled Urdu font (UI-159 partial), unverified on itel;
  i18n header comment stale. Also present: text size S/M/L, HUD scale, touch
  size, easy mode, lane assist, speed limit, haptics toggle, break reminder,
  keyboard/gamepad focus, aria labels.
- **Offline / no-ads / no-tracking / credits:** offline **PRESENT**
  (versioned precache + cache-first same-origin; no fetch/XHR/WebSocket/
  sendBeacon/analytics/ads code; caveat 4 non-starter cars offline only
  after first online garage view). No ads/accounts/tracking/purchases
  **PRESENT** (shop/spin/pass are coin-only). Credits **PARTIAL — drift
  (NEW):** in-game line (index.html:507) correctly credits Vinish CC BY 4.0
  (recoloured) + Kenney CC0 + Three.js but omits MIT licence text and font
  OFL credit; `ASSET_CREDITS.md` tri counts/sizes match measured GLBs but
  claims "`RoomEnvironment.js` remains in `vendor/`" — **no such file
  exists** (sw.js:25 comment repeats it), and several entries still reference
  `.png` previews superseded by WebP; `CREDITS.md` stale at v1.8.0, addon
  list incomplete.

---

## 4. Additional bugs (beyond the brief, severity-ordered)

Items already covered as P1–P6 verdicts are cross-referenced, not
double-counted. Register IDs given where the item is a known partial/unfixed
rather than new.

### High

- **H-A1. Presentation work runs per fixed step, not per frame.** `update()`
  (15620) contains camera, HUD DOM, `syncCityInstances()` (15901),
  `syncContactShadows()` (15902; up to 640 matrix composes + full
  instanceMatrix+instanceColor upload), `syncCoins()` (15952), effects/rain/
  audio. At 20 fps rendered, 3 steps ⇒ 3× that work, 2/3 discarded;
  instance buffers re-uploaded per step. Worst exactly when FPS is low.
  (SY-086 noted sim multiplication; the presentation half is the fixable
  part — split sim-step vs frame-present.)
- **H-A3. Segment recycle rebuilds merged geometry on the main thread every
  40 m** (~1.6 s at 90 km/h, ~0.9 s at 160): populate* builds clutter/
  building/neon merged geometry, disposes old, re-bends for hills (6592,
  `clutterBuilder` 5390). Periodic hitch + GC + GPU upload; city worst.
  SY-085 open; pooled prebuilt segment variants remain the lever.
- **H-C2 (NEW). Paint/glass material class frozen at load preset** — Low-boot
  Ultra keeps non-clearcoat Standard paint; High-boot adaptive-Low keeps
  Physical paint cost. §3.6 player car.
- **H-B0. Weather tip card half off-screen at all sizes** (animation-fill
  transform bug, css:1681 vs 3829; rect x−140–160 at 844×390, B36). §3.2 #1.
- **H-B2 (NEW). Rotate-gate back button "ROTATE.BACK"** — missing i18n key
  `rotate.back`, both languages (B34). §3.5.
- **H-C1 (VS-141, known partial). Traffic generation gap beside hero car** —
  biggest realism break in normal play. §3.6 traffic.
- **H-C3 (VS-012, known unfixed). Sun never moves** through day/night; fixed
  disc/shadows at night. §3.6 sky.
- **H-B1. Cockpit FOV 62° (60.17° phone ultrawide) vs brief 70–80** —
  pillar/roof dominance (B22/B24). §3.1 #2. (Counted once, as P1.)

### Medium

- **M-A2.** HUD strings built before cache check, per step (16438–16496);
  4 Hz HUD refresh would cut string/GC churn (extends SY-087).
- **M-A4.** Facade atlas residency after leaving city (~28 MiB mobile Low,
  ~111 MiB desktop High) + neon atlas stay allocated on other maps; probe
  textures grow 68→129 and never shrink. Dispose/rebuild on map change
  trades a switch hitch for ~30 MiB on non-city maps.
- **M-A5.** All-map boot residency: road textures ×5, landmarks ×4, skyline,
  terrain cache built at module eval regardless of selected map (extends
  SY-088: 12 segments populated even beyond the Low 360 m fog cap — segments
  10–12 built/merged while culled).
- **M-A8.** Medium preset cliff on entry phones: manual Medium = composer +
  bloom + grade + shadow pass + MSAA2 + DPR 1.5 in one step from Low direct
  render; adaptive relief then takes ~8–11 s. A "Medium-lite" would smooth
  the ladder. Not in the register as such.
- **M-B1.** Toast/event overlap phone (B21); event/objective overlap desktop
  (B30). §3.2 #2.
- **M-B2.** Caption over car (chase) / cluster (cockpit) (B21/B23). §3.2 #3.
- **M-B3.** Touch-wheel fade not updated on camera switch mid-drive
  (`setState` vs `setCameraMode`; B22 vs B24). §3.1 #8.
- **M-B4.** Mirror floating fixed position all cars; on Low contrary to
  brief; dead `QUALITY_PROFILE.mirror` config; stale comments. §3.1 #6–7.
- **M-B5.** Onboard first screen clipped at 844×390: avatar row cut, scroll
  cue over LET'S DRIVE (B02). §3.4.
- **M-B6.** Sound pill + scroll cue overlap hub cards at 4 of 6 sizes
  (B10 ×4); hub toast over mode card (B03). §3.2 #8.
- **M-B7.** Bottom nav labels clipped at 360×640 (B10-menu-360x640). §3.5.
- **M-B8.** No head sway/look-into-turn in cockpit (brief item absent).
  §3.1 #4.
- **M-B9.** Settings: no Advanced split, no AUTO preset button; 64 rows
  across 7 tabs presented flat. §3.4 #7–8.
- **M-B10.** Daily rewards/Road Pass/quests fragmented, below fold on phone;
  no Rewards area; gold CLAIM competes with PLAY. §3.4 #4–5.
- **M-C1.** Ultra ≈ High (2048 shadows, no SSR/AO/4096/1.25×, same
  particles/rain/textures) — PC showcase preset under-delivers. §3.6.
- **M-C2.** No AO pass at any preset; grounding relies on elliptical blobs
  whose shape never matches the object (VS-003 partial).
- **M-C3.** No wind sway on any vegetation/banner; world reads static
  between events.
- **M-C4.** Traffic never changes lanes/indicates; following caps make
  convoys move as one block.
- **M-C5.** Streetlights fake (no real light), absent outside City (VS-174
  partial); night driving relies on headSpot+emissive.
- **M-C6 (NEW).** Checkpoint Rush copy 60 s vs actual 45 s (en+ur). §3.6.
- **M-C7.** Facade repetition on mobile (1 variant, VS-032 partial) +
  bump-only relief; near buildings flat at glancing angle.
- **M-C8.** Clouds single-texture flat billboards on all maps; cirrus sine
  bands.
- **M-C9.** Rain streaks are camera-facing points; droplets/wipers cosmetic
  (wiper doesn't clear).
- **M-C10 (NEW).** 28 literal-English captions + install/credits English in
  Urdu mode. §3.6 accessibility.

### Low

- **L-A6.** `displaySpeed()` allocates an object per step (16389),
  `currentSurface()` per step (15627); free to fix with out-params.
- **L-A7/L-C1.** Stale perf/graphics comments and constants misstate shipped
  values: MAX_STEPS comment 7 vs code 5 (16531); `SHELL_BYTES` stale (7405,
  §2.4); QUALITY_PROFILE comment says entry resScale 75% (12804, now 85%);
  bloom strength comment (13100) vs profile .22/.30/.36; msaa comment
  (13049); sunGlow "hidden on Low" (1579–1581) vs visible; headlight cones
  "Medium/High" (10754) vs kept on Low; lamp count "12" (6624) vs 24
  instances; mirror 256×128/10 Hz comments vs 384×192/interval 4. Misleads
  future perf work.
- **L-A9.** Contact-shadow sync iterates all segments/blobs per step even
  when parked/menu-coast (8312–8367); early-out when dz=0 saves idle
  CPU/battery.
- **L-A10.** Anisotropy 8 on facade atlas + road on Low (106, 1178):
  deliberate for glancing angles; on Mali-class tile GPUs 8× aniso on a 2048
  atlas is measurable fill cost. Worth an A/B at 4× on Low only.
- **L-B1.** Achievement long toasts mid-drive; no high-speed shortening.
  §3.2 #5/#7.
- **L-B2.** Popup 1.45 s short for slow readers; tutorial double message
  (bubble + toast); tutorial steps 4–5 no timeout.
- **L-B3.** Loading % approximate (stale `SHELL_BYTES`); 0% flash before
  module runs (B01).
- **L-B4.** `svh` unused; `clamp()` rare; ~110 media blocks + layered
  overrides = redesign fragility; 1 stray `100vh` (css:546); dead
  centre-screen CSS overridden by Phase 4 block (css 79–82, 441–443) —
  editor confusion risk.
- **L-B5.** Daily calendar day-7 cell text 3-line wrap at phone sizes.
- **L-B6.** Tablet portrait 1-col cards waste width; desktop Road Pass/Your
  Stuff half-empty; 3D menu car occluded by cards.
- **L-B7.** Objective strip over headliner in cockpit; cockpit HUD chip
  stack busy. FPS counter hidden phone landscape (by design).
- **L-C2.** Credits/docs drift (RoomEnvironment claim, `CREDITS.md` v1.8,
  `.png` references, i18n header). §3.6 credits.
- **L-C3.** Exhaust flame cones / glow sprites / coin-powerup arcade shapes
  vs realistic push (by design, kid-safe).
- **L-C4.** Puddle/splash decals reflect env only; splash rings uniform
  circles (VS-176 class).
- **L-C5.** Lightning exposure pulse only, no sky shape (VS-178) —
  deliberate kid-safe cap.
- **L-C6.** Fog uniform with height, no ground layer (VS-179); dust devil
  translucent cone (VS-180); fireflies uniform orbs (VS-181) — minor,
  previously registered. (Sandstorm itself excluded — verify-only.)
- **L-C7.** Garage reflection flat translucent clone, wall repeat (VS-160
  class, partial) — not re-audited in depth here.

---

## 5. Phase 2–3 fix plan (brief order)

Effort scale: **S** ≤ half a day, **M** 1–2 days, **L** 3–5 days,
**XL** > 1 week, including tests/screenshots. Risk = regression risk to
gameplay/saves/performance. Every step: `npm test` green, `window.__game`
hooks intact, saves untouched (no schema change without migration), kid-safe,
offline, no new runtime dependencies/network/ads/tracking, free CC0/CC-BY
bundled credited assets only, realistic never cartoon. **FPS honesty:**
stable 30 FPS Low on the Itel A60s is the target to verify on device; 60 FPS
Medium is aspirational for mid-range phones and must not be promised for the
A60s. Headless SwiftShader numbers are relative scene-cost only (§2.1) —
each perf step is verified by draw-call/program/allocation deltas headless
plus Waleed's device verdict, never by converting SwiftShader ms to FPS.

### Step 1 — Notifications + cockpit (P2 + P1)

| Fix | Effort | Risk | Feasibility / notes |
|---|---|---|---|
| Weather tip card transform bug (css:1681 keyframes → translateY only / remove fill) | S | Low | Pure CSS; verify rect at 844×390 + 1920×1080, B36 re-shot. |
| Strip arbitration: toast stacks below event banner when both visible; desktop event/objective de-overlap; tutorial/weather-tip mutual exclusion | M | Low | CSS + small `js/ui.js` queue logic; measured-rect tests like B4. |
| Caption reposition (above dash in cockpit / lower corner / top strip); defer achievement toasts to results; high-speed shortening >~120 km/h; popup life by text-size | M | Low | DOM/CSS + `showCaption` call-site policy. Keep aria-live. |
| Touch-wheel fade on camera switch (toggle `body.cockpit-cam` in `setCameraMode`/`refreshCockpitVisibility`) | S | Low | One line; verify B22 vs B24 paths both ways. |
| Cockpit FOV 70–74 base + aspect floor (no ultrawide reduction below base); near 0.05 + far trim; per-car eye/pillar/mirror/cluster re-check (all 5 cars, B22/B24/B40/B30 re-shot) | M | Medium | Eyes tuned at 62° — pillar dominance and cluster framing must be re-verified per car; watch headache/comfort (Comfort Camera FOV cap/ease kept). |
| Head sway + look-into-turn, scaled normal 1× / Comfort ~0.5× / Reduce Motion 0 | M | Medium | Steering-yaw + lateral sway in cockpit branch only; must not reintroduce yaw-swim (GP-031) or headache. Device verdict required. |
| Mirror: off (or static dark glass) on effective Low per brief; per-car anchor + smaller/higher placement; delete dead `QUALITY_PROFILE.mirror` + stale comments | M | Low–Med | Saves a 384×192 scene render every 4th frame on the entry phone — direct Low perf win. **Decision point for Waleed:** v1.12 deliberately funded Low mirror; brief says off. Confirm before removing a feature he may like. |

### Step 2 — Lag (P3)

| Fix | Effort | Risk | Feasibility / notes |
|---|---|---|---|
| Split `update()` sim-step vs frame-present (camera/HUD/instance syncs/effects once per rendered frame, not per fixed step) — H-A1 | L | **High** | Biggest structural win at low FPS, biggest regression surface (890-line `update()`, ordering assumptions). Do incrementally: HUD + instance syncs first, measure, then camera/effects. Full probe-table rerun + gameplay tests each increment. |
| Segment recycle: pooled prebuilt segment variants / amortised populate (spread merge across frames) — H-A3/SY-085 | L–XL | High | City worst. Amortised build is lower-risk than full variant pooling; either must preserve hills bend, drawRange LOD ordering, world-event fairness. |
| City draw calls 234 → toward ~150 (SY-075): merge road/shoulder/curb pairs across segments where hills allow, instance parked cars/signs, audit per-segment call floor | L | Medium | Measure per-category calls first; do not flatten the look (realistic rule) or empty the map. |
| Shader programs 70 Low / 120–125 High (SY-076): audit material variants, share programs, keep visibility-toggle guards (cockpit fill/headSpot pattern) | M | Medium | Compile hitch + memory; verify no program-count regression on preset switch. |
| HUD string churn (M-A2) + out-param allocs (L-A6) + contact-shadow idle early-out (L-A9) + aniso 4× Low A/B (L-A10) | S–M | Low | Cheap GC/CPU wins; bundle with step-2 increments. |
| Facade atlas dispose/rebuild on leaving city (M-A4); lazy all-map boot textures/landmarks (M-A5/SY-088); cap GLB embedded texture decode (SY-080) | M–L | Medium | Trades map-switch hitch for ~30 MiB residency + faster boot. Keep switch overlay masking honest (real progress). |
| DRS/adaptive relief speed: faster first drop for returning High-save weak phones (SY-083), sequence DRS vs adaptive (SY-082), Medium-lite rung (M-A8), emergency cut below Low (particles/traffic) | M | Medium | Must not oscillate or fight manual choice; adaptive never persisted. Verify with throttled headless + device. |
| Asset compression: Draco/Meshopt for GLBs, KTX2/Basis for textures | L | Medium | **Constraint check:** decoder WASM/JS must be vendored free + offline (no CDN); adds boot weight/complexity vs 5.9 MiB precache saving. Feasible but only if vendored decoders are licence-clean and precached; otherwise defer — procedural canvas textures already avoid most texture download. |
| Boot: minify/bundle first-party code (SY-077), code-split i18n by language, fix `SHELL_BYTES` (SY-090) | M | Medium | No-bundler rule is about runtime deps; a build-time minify that ships static files keeps offline/no-network. Confirm with Waleed before introducing a build step; SW precache list must stay exact. |

### Step 3 — Start / menu / responsive (P4 + P5) — scope: start/main-menu/settings only

| Fix | Effort | Risk | Feasibility / notes |
|---|---|---|---|
| Splash + tap-to-start: animated logo, car fly-around (reuse menu orbit scene), tap gate = audio unlock moment; absorbs sound pill + onboard clipping | L | Medium | Must not delay PLAY for returning players (skip on tap/key, respect Reduce Motion: static splash). Onboard form fix at 844×390 included. Garage/modes/missions untouched. |
| Hub de-crowd: PLAY dominant (demote gold CLAIM/ROAD PASS weight), unified Rewards area (daily + pass + quests), reduce phone-landscape scroll, desktop card fill | L | Medium | Layout/CSS in layered `main.css` — consolidate touched selectors, screenshot all 6 sizes (B10 set). Icons unchanged. |
| One-accent pass (cyan primary; gold reserved for reward *values*, not competing buttons) | M | Low | Token-level (`css/tokens.css`); keep colour-blind palette + shape cues. |
| Settings simplify: simple view (preset incl. **AUTO** button re-running detection, volume, camera, language, accessibility essentials) + Advanced disclosure for the rest; kid-plain labels (UI-100) | M–L | Medium | No setting removed, defaults/saves unchanged; every current control reachable in Advanced. Verify 64-row inventory maps 1:1. |
| Responsive: `svh` for fixed HUD, more `clamp()` type/spacing, nav labels at 360×640, daily day-7 cell, tablet 2-col grid, scroll-cue/sound-pill overlap removal | M | Low–Med | Re-run domAudit at 6 sizes: zero <44px, zero h-overflow must hold. Notch/safe-area still device-unverified — ask Waleed to check on A60s. |
| `ROTATE.BACK` i18n key (en+ur) — H-B2 | S | Low | Do immediately, independent of redesign. |

### Step 4 — Lighting / rendering pipeline (P6 pipeline)

| Fix | Effort | Risk | Feasibility / notes |
|---|---|---|---|
| Paint/glass material rebuild on preset change (H-C2 NEW) | M | Medium | Rebuild paint/glass buckets on effective-quality change (incl. adaptive drop) without reloading GLB; watch program count + hitch. |
| AO: cheapest honest option first — strengthen baked/blob AO (shape-matched blobs, corner darkening) on all presets; GTAO/SSAO pass High/Ultra only if vendored addon is licence-clean + offline | M (baked) / L (pass) | Medium | Screen-space AO on Low is **not feasible** for A60s smoothness; brief High+ AO is PC/mid-range scope. No new runtime deps — addon must be vendored like existing ones. |
| Moving sun (VS-012): sun direction follows day/night, shadows/disc/glow/PMREM stay consistent; moon handover | L | Medium–High | Touches sky shader + env + shadows (why it was deferred). **Sandstorm exempt:** storm sun/fog values byte-preserved. Night readability + headlight balance re-check. |
| HDRI: richer procedural PMREM (add horizon detail quads/road bounce) before any file HDRI; bundled CC0 HDRI only if size/licence acceptable | M | Low–Med | File HDRI adds MBs to precache; procedural upgrade keeps offline weight. Per-map identity preserved. |
| Ultra differentiation: 4096 shadows (PC), 1.25 supersample option, denser particles/rain/textures than High; SSR only if feasible vendored + PC-gated | M–L | Medium | Ultra must never be reachable-by-default on entry phone; adaptive ladder still protects. Honest labelling if SSR deferred. |
| Road/scenery normal maps (procedural canvas-derived) | M | Low–Med | Generate from existing noise canvases; watch texture residency (§2.3) + Low cap. |
| Streetlights: keep fake pools (correct for Low); optional real PointLights High/Ultra city-only, pooled nearest-N | M | Medium | Zero PointLights today; adding any changes program variants — gate strictly by preset. Outside-city lamps (VS-174) are a content decision. |

### Step 5 — Trees + traffic (P6 vegetation/traffic)

| Fix | Effort | Risk | Feasibility / notes |
|---|---|---|---|
| Wind sway shader (`onBeforeCompile` vertex sway by height, preset-scaled, off Reduce Motion; **never sandstorm visuals**) | M | Medium | Merged clutter needs per-vertex height/phase attributes; must not break drawRange LOD or contact blobs. Low: sway off or cheapest tier to protect A60s. |
| Canopy quality Low/Medium (VS-042/090): raise cluster subdivision selectively near road, alpha-cut leaf cards for broadleaf (procedural canvas, like palm fronds) | M–L | Medium | Triangle budget: forest already 186k Low — trade against scatter count. Realistic, never cartoon. |
| Instanced vegetation (forest/snow/highway) replacing per-segment merged rebuild | L–XL | High | Overlaps Step 2 recycle work — do together or not at all; instancing + sway + LOD designed once. |
| Traffic style gap (VS-141): higher-detail traffic via free CC0/CC-BY bundled models (credited) **or** deeper procedural detail (separated glass/paint/tyre materials, interior hint, wheel arches) on existing Kenney base | L–XL | Medium | Asset route needs licence/credit audit + GLB size budget + offline precache; procedural route keeps weight. Either must keep 8-slot pool, footprints (VS-142), fairness caps. |
| Lane-change AI: occasional indicated lane change/overtake with reserved-free-lane fairness preserved | M–L | Medium–High | Kid-safe fairness is the constraint: never into the player's reserved lane unfairly, warned, speed-capped. Indicators + brake response included. |
| Traffic headlight pools at night (fake decals like streetlights) | S–M | Low | Emissive already present; pools only Medium+ if fill cost matters. |

### Step 6 — Rain, then fog, then sandstorm **verify-only** (P6 weather)

| Fix | Effort | Risk | Feasibility / notes |
|---|---|---|---|
| Rain: instanced streak geometry oriented to velocity (replace Points), droplet refraction/clear-by-wiper, puddle planar reflection High/Ultra only | M–L | Medium | Points→instanced is the brief item; Low keeps reduced count. Kid-safe lightning cap stays (VS-178 deliberate). |
| Fog: exp2 and/or height/ground-fog layer (VS-179), valley pooling, landmark fade | M–L | Medium | **Sandstorm fog values exempt/byte-preserved** (15/90, 80% horizon lerp). Fairness far-floor ≥70 m kept on all maps. |
| **Sandstorm: VERIFY ONLY — do not rework** | S | — | Standing rule: perfect as is. Phase work limited to regression verification (definition hash, Low look, duty cycle, audio) after any fog/particle/lighting change in Steps 4–6. Any change needs Waleed's explicit say-so first. |

### Step 7 — Final tuning + Phase 3 leftovers

| Fix | Effort | Risk | Feasibility / notes |
|---|---|---|---|
| Checkpoint Rush copy 60 s → 45 s en+ur (M-C6); English captions → i18n (M-C10, 28 calls + 6 toasts + install/credits); credits drift (L-C2: MIT/OFL lines, RoomEnvironment claim, `CREDITS.md`, `.png`→WebP refs); stale comments sweep (L-A7/L-C1) | S–M | Low | Bundle as one correctness pass; i18n coverage must stay 1,382/1,382 (keys added both languages). |
| Accessibility depth: canvas colour-blind filter option, high-contrast scene lever, bundled Urdu font if licence/size allow (UI-159) | M | Low–Med | Font must be free (OFL), bundled, precached; verify on itel. |
| Core-loop polish over breadth: 8 modes/one loop (WD-103 road never curves) — polish drive feel/camera/audio before any new mode | L | Medium | Product decision for Waleed; audit recommendation only. No feature removal. |
| Preset/FPS final tuning: DRS thresholds, Medium-lite, Low aniso, particle/traffic emergency cut; **device verification on A60s** (stable 30 Low target; 60 Medium aspirational) | M | Medium | Requires Waleed's device verdict + screenshots; headless deltas alone never close UR-003. |
| Soak test (SY-091): long session heap/residency, map/preset switch cycling | M | Low | Headless + device; watch modelCache never-evict (SY-079) and atlas residency (M-A4). |
| Final report: changes, before/after performance (same probe table), remaining issues, next improvements — no phase reports before completion (per Waleed's correction) | S | Low | Rerun Fragment A probe + B screenshots + C census for comparable before/after. |

**Sequencing note:** Steps 1–2 protect the A60s experience Waleed already
reported (headache/notifications/lag) and should land before the visible
Step 3 redesign; Steps 4–5 share shader/material work and should be
designed together; Step 6 fog work must be sandstorm-exempt by construction
and verified by hash. Nothing in this plan removes a feature, breaks a save,
adds network/ads/tracking, or uses a non-free asset.

---

## Appendix — evidence index

- Fragments: `work/v113-audit/fragment-A-architecture-perf.md`,
  `fragment-B-ui-cockpit-responsive.md`, `fragment-C-graphics.md`.
- Probes: `probe-A2.mjs` (+ `probe-A2.log`, `probe-A-results.json`,
  `probe-A3.mjs` rerun), `probe-B2.mjs` / `probe-B3.mjs` / `probe-B4.mjs`
  (+ `probe-B-results.json`, `probe-B3-results.json`, `probe-B4-results.json`),
  `capture-c.mjs`.
- Screenshots (`work/v113-audit/`): B01 loading, B02 fresh onboard, B03 fresh
  hub (844×390); B10 menu at 360×640 / 390×844 / 844×390 / 768×1024 /
  1366×768 / 1920×1080; B20 drive chase, B21 drive notifications chase, B22
  cockpit city, B23 cockpit notifications, B24 cockpit forest/desert/snow/
  highway, B25 settings graphics, B35 tutorial, B36 cockpit
  all-notifications, B40 cockpit Metro Cruiser (all 844×390); B30 cockpit
  city 1920×1080, B31 drive chase 1920×1080, B32 settings 1920×1080, B33
  drive chase 1366×768, B34 portrait rotate gate 390×844; contact sheets
  `sheet-B-1.jpg`, `sheet-B-2.jpg`, `sheet-B-desk.jpg`, `sheet-B-maps1.jpg`,
  `sheet-B-maps2.jpg`; `shots-c/low-city.jpg` (Fragment C census, §2.2).
  Desktop drive shots used `?touch=1`, so touch controls show — probe
  artefact, not a bug.
- Prior docs reconciled: `docs/PROBLEM_REGISTER_v1.12.0.md`,
  `docs/TEST_REPORT_v1.12.0.md`, `docs/GRAPHICS_AUDIT_v1.11.0.md`,
  `ASSET_CREDITS.md`, `CREDITS.md`, `docs/KNOWN_ISSUES.md`.

**Unverified / device-owed:** Itel A60s FPS/heat/headache verdict, APK
install-over-update, Windows exe/SmartScreen, Ultra on real PC, notch/
safe-area on a real notched device, real touch feel, Urdu font rendering on
itel, first-load audio after a real tap. Headless SwiftShader frame rates in
this audit are relative scene-cost indicators only — never device FPS.
