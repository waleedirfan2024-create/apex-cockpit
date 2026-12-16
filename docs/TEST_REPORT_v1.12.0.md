# Test Report — Apex Cockpit v1.12.0 (500-problem audit release, Phases 1–6)

Date: 2026-12-16. Base: v1.11.0 (live + installable apps).
Assignment (Waleed, 2026-12-16): inspect the complete game, find 500
problems (more if there are more), start fixing them, add interactive
living-world features across maps (falling trees + rain in Forest,
animals crossing roads, fog + snow in Snow, desert sandstorm, smooth
hilly roads, similar activity elsewhere) in phases, make it better
where possible. Phone feedback same day: headache from distorted
graphics, notifications blocking the road/oncoming cars, slight lag,
installed-app graphics must match the fixed phone graphics; menus and
icons are OK — do not redesign them.

## Audit and tally

Six parallel read-only audits (gameplay/physics, visuals, UI/HUD/
Urdu, weather/world/audio, systems/saves/performance, headless
runtime with 172 eye-checked screenshots) found **749 audit items:
15 critical / 216 major / 469 minor / 49 polish**, plus **6
user-reported (UR)** items. Full register with evidence:
`docs/PROBLEM_REGISTER_v1.12.0.md`.

**Final tally: 517 fixed / 151 partial / 81 unfixed** (reconciled by
unique ID across Phases 1–5; phase headline counts overlap and do not
simply add; Phase 6 completed SY-065 packaging and UR-005 parity).

| Fragment | Total | Fixed | Partial | Unfixed |
|---|---:|---:|---:|---:|
| GP gameplay/physics/controls | 110 | 98 | 7 | 5 |
| VS visuals/environments/vehicles | 182 | 74 | 93 | 15 |
| UI HUD/menus/Urdu/RTL | 180 | 149 | 17 | 14 |
| WD weather/world/audio | 112 | 102 | 2 | 8 |
| SY systems/saves/perf/packaging | 106 | 68 | 4 | 34 |
| RT runtime-observed | 59 | 26 | 28 | 5 |
| **Audit total** | **749** | **517** | **151** | **81** |

User-reported: UR-001 headache **partial** (fixes shipped, device
verdict pending), UR-002 notifications **fixed**, UR-003 lag
**partial** (device FPS unverified), UR-004 phone graphics
**partial**, UR-005 installed-app parity **fixed in Phase 6** (apps
rebuilt from v1.12.0, same keystore; on-device install unverified),
UR-006 menus/icons **respected** throughout (no redesign).

Phase reports: `work/v112/fix-phase1.md` (gameplay+systems, 141
fixed), `fix-phase2.md` (weather/world/audio + interactive features,
98 fixed), `fix-phase3.md` (visuals/performance/headache),
`fix-phase4.md` (UI/notifications/Urdu), `fix-phase5.md`
(minor/polish sweep, 83 fixed, final QA + tally), `fix-phase6.md`
(release packaging, this phase).

## Headache / lag / notifications — fixes with evidence

**Notifications (UR-002, fixed).** Toasts one at a time (queued
timer starts when visible, 2.6–4.2 s, duplicates dropped, queue ≤6),
popups ≤3 cleared on screen change, all in a small semi-transparent
top-edge strip with `pointer-events:none`; event/weather banner is a
top-left chip; sound/update pills bottom-left, hidden while driving;
duplicate driving notifications removed. Measured live while driving:
1612×720 toast y62–113, popup y106–142, event y62–95; 844×390 toast
y50–97, popup y88–118, event y50–82. Road centre, pedals and wheel
clear in every Phase 4/5/6 driving screenshot (final city shot shows
the objective toast in the top strip only).

**Headache (UR-001, partial — device verdict is the test).** Diagnosis
was a stack: blurry upscale (75% resolution under a 1.4 DPR cap, DRS
oscillating 0.05 steps every 2.5 s; canvas fell 1209×540 → 1027×458
for a 1612×720 viewport), zero-MSAA Low composer shimmer, per-frame
random camera shake + strong FOV kicks, brightness/flashing. Fixes:
entry Low resolution **85%** (new saves; manual choices never
overwritten — an existing save may still be 75%, Settings offers
85%), Low renders **direct to the antialiased canvas** (hardware
MSAA 4× reported, two fullscreen passes dropped), DRS 0.025 steps /
4 s cooldown / frozen in menus, adaptive needs two bad windows,
smooth deterministic shake, new **Comfort Camera** (default on:
FOV gain 6.5°→4°, nitro +3→+1.5, lead 0.35→0.18, shake/vignette
halved, lightning ×0.4) and **Brightness** (Soft/Normal/Bright,
sandstorm exempt). Aspect distortion: none existed (verified
1612×720 + 844×390, vehicle proportions undistorted). Final city
census: canvas 1370×612 at 85%, MSAA 4, directRender true.

**Lag (UR-003, partial — device FPS unverified).** Low direct render
funds the sharper picture; city Low draw calls 276 → ~209–236
(run variance from seeded traffic/events), Low shader programs
109–111 → **70** on every map, program cache stabilises on preset
cycling (was growing to ~172; now plateaus ~110–118), parked cars
merged per segment, far scenery culled, allocation/pool early-outs,
FPS-cap pacing on the cap grid, sim step cap 7→5. City calls remain
above the ~150 audit budget (SY-075 partial: ~12 visible segments ×
road/walks/curbs/buildings/neon/clutter + hero car + traffic; a
structural per-segment merge is the remaining lever, not risked).
SwiftShader frame times are NOT itel FPS and are not claimed as such.

## Interactive features added, per map

All warned, randomised with cooldowns/anti-repeat, progressive
difficulty + crash softening, fairness (reserved free lane traffic
never spawns into, crossings guaranteed clear before arrival, never
hittable, +5 coin slow-down reward), pooled actors, Low caps.
Weather/world arbitration is two-way; wonders/rewards defer inside
the sandstorm (storm itself untouched).

- **Forest:** falling tree (sign + creak/lean warning, predictable
  fall to shoulder/outer edge, leaf/dust burst, soft brush only,
  centre lane always free), deer-family crossing, rain front +
  mist + fireflies (Calm-safe), birds, near-road tree wall.
- **Snow:** goat crossing, scheduled light snowfall, fogbank,
  avalanche roadside plume + rumble, fog, birds.
- **Desert:** camel crossing, dust devil crossing + gusts, heat-haze
  shimmer, birds — **sandstorm exactly untouched** (definition
  byte-identical to v1.11.0, sha256 verified in Phase 6; cadence,
  fog 15/90, push and audio unchanged; desert weather duty therefore
  stays ~45% — changing it needs Waleed's explicit OK).
- **City:** crosswalk family + guard (zebra, kerb-wait when fast,
  wave thanks), ambient sidewalk walkers (Low-capped), showers/fog
  front, pigeon flappers, construction soft-bump.
- **Highway:** sheep + shepherd crossing, rain fronts, tractor
  drives its track, leaves ambient, birds.
- **All maps:** articulated people/quadrupeds (gait, graze, tail,
  honk-hurry/reactions), approaching-front clouds/wind, drying tail,
  traffic spray + cold exhaust vapour, shoulder driving with gravel
  drag, **Wild weather mode** (AUTO/CALM/WILD; denser off-desert,
  desert cadence unchanged, unit-tested), smooth hilly roads
  steepened on desert/forest/snow (city flat by design) with
  suspension spring, predicted-slope grade and camera clamp so
  climbs/descents stay smooth; per-map ambience/music colour,
  captions, mix limiter.

## Performance table (SwiftShader, relative only — not phone FPS)

Phase 5 final QA (resScale 0.5 + 30 fps cap for headless speed;
calls/tris/programs are resolution-independent) and Phase 6 final
phone-Low census at 85%:

| Scene | Calls | Tris | Programs |
|---|---:|---:|---:|
| Hub Low 1612×720 | 112 | 99,796 | 70 |
| City Low 1612×720 | 230 (Phase 6 finals: 209–248, traffic/event variance) | 152,414 | 70 |
| Desert Low 1612×720 | 152 | 121,440 | 70 |
| Snow Low 1612×720 | 174 | 127,478 | 70 |
| Forest Low 1612×720 | 155 (Phase 6 final: 152) | 173,206 (178,457) | 70 |
| Highway Low 1612×720 | 170 | 149,835 | 70 |
| Cockpit city Low 1612×720 | 222 | 134,580 | 97 |
| Garage Low 1612×720 | 20 | 10,794 | 70 |
| City Low 844×390 | 273 | 156,264 | 70 |
| Forest Low 844×390 | 160 | 183,316 | 70 |
| Desktop city High | 349 | 268,254 | 125 |
| Desktop forest High | 198 | 414,198 | 126 |
| Desktop city Ultra | 331 | 252,092 | 126 |
| Preset cycle end (Low) | 270 | 164,742 | 110 (stabilises) |

Before/after (Phase 3, same script/method): city Low 276 → 236
calls, hub/city/desert/snow/forest/highway Low programs 109–111 → 70,
cockpit city 248 → 193 calls. Weather duty at 100 km/h fell to
22–24% off-desert (was 45–56%); world-event active duty 27–32%
(was 43–59%). Long run: highway free-drive 600 s simulated, ~27 km,
still playing, caches bounded, programs stable at 113.

## Testing

- `npm test` **PASS** at v1.12.0 (Phase 6 final run): syntax all
  `main.js`/`sw.js`/`js/*.js`/`data/*.js`, check-versions all at
  1.12.0, world-events 27/27, weather/hills 10/10, save/economy
  15/15, ESLint `--max-warnings 0` clean. (Expected
  `localStorage is not defined` warnings in Node save tests only.)
- Headless QA across phases: fresh boot/onboarding, all 19 screens,
  garage all 5 cars, 5 maps phone Low 1612×720 + 844×390, desktop
  High/Ultra, cockpit, forced weather (rain/fogbank/sandstorm fog
  15/90 exact) and crossings, pause/settings/game-over/results,
  score-card preview, unlock choice, resize/rotation/portrait,
  Urdu 1,382/1,382 keys RTL overflowX 0, Wild persists, settings
  tab pattern, shoulder reachable. **Zero console/page errors**
  across merged Phase 5 QA; the one runtime crash found (near-miss
  `t` shadowing) was fixed and re-run clean.
- Saves: export/import round-trip with undo, reload persistence,
  service-worker offline reload to menu with save intact, v1
  migration, corrupt-save fresh boot, future-save (v999) quarantine
  with primary bytes unchanged.
- Phase 6: version 1.12.0 in package.json/main.js/sw.js/index.html
  Settings line/README/build script (remaining 1.11.0 strings in
  runtime files are historical comments only); previews (5×
  1024×576), thumbs (5× 480×270) and hub-narrow (720×1280)
  re-rendered from the final build at phone Low; release ZIP
  precache guard pass (64 entries, all present, no node_modules/
  tests); fresh-unzip boot verified headlessly (hub loads, Settings
  v1.12.0, drive starts, 0 errors); sandstorm definition
  byte-identical vs v1.11.0 backup; apps rebuilt with parity
  evidence in `work/v112/fix-phase6.md`.

## Partial/unfixed with reasons (no silent drops)

Every unfixed/partial critical/major: VS-141 traffic model gap
(partial; asset/perf decision), VS-012 sun movement, VS-059/VS-115,
32 VS partial majors (geometry/texture/perf rework), 8 UI partial
majors (UI-014 colour-blind tokens, UI-047/056/061/136/138 layout
density — UR-006 no redesign, UI-100 jargon, UI-159 bundled Urdu
font needs licensed subset), WD-103 road curvature (own phase),
SY-063 keystore backup (parent/user, still open), SY-075 city calls,
SY-076/RT-051 programs (stabilise, variants remain), SY-077 boot
minify (needs release build step; recommend release-only minify in
packaging, source stays readable), SY-078 traffic streaming,
SY-092 monolith, SY-098 debug hooks kept by constraint, RT-011
autopilot (much better: city endless 288–608 m audit → up to
5,380 m; still crashes eventually, demo aid only). Skipped
minor/polish grouped by reason (UR-006 redesign excluded, L-effort/
own phase, asset/decision, packaging scope, sandstorm rule) in
`work/v112/fix-phase5.md`.

## Limitations

- City Low draw calls ~209–236 remain above the ~150 budget;
  structural segment merge is the remaining lever.
- Traffic models remain ~2k-tri beside the hero car; no player
  driver; sun does not move; road does not curve; boot parses
  ~1.9 MB unminified JS/CSS; `main.js` remains a ~19k-line monolith.
- Desert weather duty ~45% by sandstorm rule. Existing saves may
  keep 75% resolution until changed in Settings.
- Apps still run web tech inside (WebView/Electron): packaging gain
  (icon, full-screen, offline), not native-engine speed. Windows exe
  is unsigned (SmartScreen More info → Run anyway); no NSIS Setup
  installer (needs wine); Play Store needs a paid $25 account.
  Saves are per-installation (APK ≠ PWA ≠ PC); export/import moves
  them.

## UNVERIFIED (needs Waleed's devices)

Real itel A60s FPS/heat, sharpness at 85%, headache comfort, lag
feel, notification strip over live traffic, living-world pacing/
fairness, audio mix by ear, Urdu font, steering-wheel feel, APK
install-over-update + save persistence + export share sheet/import
picker (SY-065 bridge compile/dex-verified only), Windows
SmartScreen/GPU run, AppImage on a real desktop, Ultra on a real PC
GPU, update-toast flow to v1.12.0, hosted link after parent upload.
Ask: update, check Settings shows v1.12.0 (and Resolution 85%),
drive Sunset City and Forest two minutes each, send screenshots,
and say whether the headache is gone, it runs smooth or lagging,
and the road stays clear.
