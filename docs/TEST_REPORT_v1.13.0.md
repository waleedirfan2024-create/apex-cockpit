# Test Report — Apex Cockpit v1.13.0 (Waleed's 2026-12-17 brief, Steps 1–7)

**Date:** 2026-12-17. **Scope:** audit first (`docs/AUDIT_v1.13.0_PHASE1.md`,
read-only, shipped v1.12.0), then fix in Waleed's order — (1)
notifications/tutorial/popups + cockpit camera, (2) lag, (3) start
experience + responsiveness, (4) lighting/rendering, (5) trees +
traffic, (6) rain then fog then sandstorm, (7) final tuning +
release packaging. No phase reports were sent during the work, per
his correction; this is the end report.

**Standing-rule conflicts held:** desert sandstorm byte-identical
(verify-only in Step 6; brief rework item not done, needs his
explicit say-so); menu/icon redesign limited to start screen / main
menu / settings; installable offline mobile/PC apps remain required
(brief called it a browser game). Constraints kept throughout:
vanilla JS + vendored Three.js 0.160.0, no bundler/new
dependencies/network/ads/accounts/tracking, offline, kid-safe,
saves load (schema v5), `window.__game` hooks kept, realistic never
cartoon, entry-Itel Low comfort, accessibility no regress.

**Honesty limit:** all numbers below are headless Chromium +
SwiftShader (CPU software GL) on a shared VM. Draw calls / triangles
/ programs / rects / state are trustworthy; frame rates are relative
scene-cost indicators only — **not Itel A60s FPS**. Device FPS, heat
and headache verdicts (v1.12.0's still pending, now v1.13.0's too)
remain Waleed's phone test.

## Audit verdicts (Phase 1, v1.12.0 → what v1.13.0 did)

| # | Brief problem | Audit verdict | v1.13.0 outcome |
|---|---|---|---|
| P1 | Cockpit camera | Eye inside real GLB interior (good); FOV 62/60.17 too narrow, near 0.1, no sway/look-into-turn, mirror on at Low, mirror floats, touch-wheel fade bug | Step 1: FOV 72 Comfort/74 normal, 70 floor (70.17 measured 844×390, all 5 cars); near 0.05/far 900 cockpit-only; sway+look-into-turn (Comfort ×0.5, Reduce Motion ×0); mirror off Low, Medium+ kept, per-car clamped aim; fade follows mid-drive switch |
| P2 | Notifications | Centre blocking rejected (v1.12 top strip confirmed); weather tip half off-screen (High), strip overlaps, caption over car, no high-speed hiding | Step 1: one top safe-zone strip arbiter, measured non-overlaps 844×390 + 1366×768; tip fixed; captions in strip; ≥120 km/h shrink/defer/shorten; modals never while driving; tutorial resumes; `rotate.back` i18n |
| P3 | Lag | Caps/fixed timestep/pooling/merging present; city ~234 calls Low, 70 programs Low (120–125 High/Ultra), presentation per sim step, recycle rebuilds, slow DRS/adaptive, no Draco/KTX2 | Step 2: presentation once/frame (20 steps→4 presents slow-frame measured), DRS/adaptive ~3× faster no pumping, FPS<30 safety net, city culling, atlas release off-city, anisotropy 4 Low, background traffic load, PMREM cache, allocation cuts. City budget + Draco/KTX2 deferred with reasons |
| P4 | Start/menu/settings | Real loading bar confirmed; no splash/tap-to-start, hub crowding, no Rewards area, settings 64 rows flat, no AUTO | Step 3: splash fly-around + animated logo + tap-to-start audio unlock; large PLAY + secondary row + collapsed Rewards w/ badge; AUTO preset; Advanced toggles (rows preserved); glass/one accent |
| P5 | Responsiveness | dvh+safe-area present, svh absent, clamp rare; zero <44px/overflow at six sizes; clipping (ROTATE.BACK, onboard, nav labels, sound pill) | Step 3 (+Step 7): svh+dvh, safe-area, clamp, nav labels visible, onboard fits, sound pill gone, Urdu/RTL verified; Step 7 found+fixed 3 hub-card buttons at 43.3px rects (→45.3px) |
| P6 | Graphics pipeline | ACES/sRGB/PBR/MSAA present; no HDRI, no AO, sun never moves, trees static, traffic clash, linear fog, rain Points, no road normal, fake streetlights, Ultra≈High, paint freeze bug (NEW High) | Steps 4–6: paint freeze fixed; moving sun/moon; PMREM per map×time; AO High/Ultra; real city lamps Medium+; Ultra differentiated (4096 desktop, 125% opt-in); leaf cards+wind; traffic gloss/indicators/lane-change; instanced rain, soft puddles, wiper clearing; height-blend fog; asphalt normal map. SSR/volumetrics/FogExp2/HDRI/TAA deferred with reasons |

Additional audit bugs: H-A1 (presentation/step) fixed Step 2; H-A3
(recycle rebuild) partial (height memo; pooled variants deferred);
H-C2 paint freeze fixed Step 4; H-B0 weather tip, H-B2 rotate.back,
H-B1 cockpit FOV fixed Step 1; H-C1/VS-141 traffic gap narrowed
Step 5; H-C3/VS-012 moving sun Step 4. Mediums M-A2/M-A4/M-B1–B10/
M-C3–C6/C9–C10 addressed in Steps 1–6; M-A5/M-A8/M-C1(partial)/
M-C2/M-C5(city done)/M-C7/M-C8 deferred or partial as recorded in
step reports. Lows: stale comments/SHELL_BYTES refreshed, credits
drift fixed Step 7, checkpoint copy fixed Steps 5+7, captions i18n
Step 5.

## Changes per step (evidence in `work/v113/step1..7/`)

1. **Notifications + cockpit** (`main.js`, `css/main.css`, `js/ui.js`,
   `js/i18n.js`): strip arbiter + high-speed policy + tutorial resume
   + modal guards; cockpit FOV/near/sway/look/mirror-off-Low/fade.
   City Low cockpit 211–232 calls (traffic variance), MSAA 4 direct
   render preserved. Zero console/page errors.
2. **Lag** (`main.js`, `css/main.css`, `js/i18n.js`): presentation
   split, recycle memo, DRS/adaptive, safety net, culling (city Low
   248→222, High 365→331 in-step probe incl. variance), allocations,
   atlas release (Low programs off-city 70→69), anisotropy, lazy
   traffic, PMREM cache. Deterministic sampler simulations pass.
3. **Start/menu/responsive** (`index.html`, `css/main.css`, `main.js`,
   `js/i18n.js`, `js/save.js` graphicsAuto): splash, Rewards, AUTO,
   Advanced, svh/clamp/safe-area. Hub scroll 844×390 2.56→1.80,
   768×1024 1.97→1.00. Menu calls no regression. Six sizes, zero
   errors, Urdu verified.
4. **Lighting** (`main.js`, `index.html`, `js/save.js` aoOn+resScale
   1.25, `js/i18n.js`; `js/weather.js` untouched): paint rebuild on
   preset change, sun/moon, PMREM map×time, AO High/Ultra, bloom
   tune, clouds/shafts, city lamps Medium+, Ultra split. Storm
   exact (fog 15/90, sun 1.21, sunDir==sunBase, env day) Low+High.
5. **Trees/traffic** (`main.js`, `js/i18n.js`): leaf-card atlas +
   wind (0 Reduce Motion/storm), traffic surface/trim/indicators,
   fair lane-change AI (fairness scenarios pass, free lane kept),
   player gloss + wheel counter-suspension, checkpoint 45+10 copy,
   28 captions i18n (1,426 keys, missingUr []), `?map=` TDZ fix.
   Low card cost ≈+9 meshes, tris ~flat, programs +4.
6. **Rain/fog/roads** (`main.js` only; `js/weather.js` untouched,
   sandstorm definition byte-identical sha256 `c0ecd08a…f7022762`):
   instanced streaks (Low 270/Med 630/High 900/Ultra 1125), wet
   road/puddles/splashes/droplets+wiper, fog height-blend (storm
   blend exact 0), mist layers, asphalt normal + marking lift.
   Fog near/far + sun/exposure identical before/after in all 15
   probe rows; whitelist verified.
7. **Final tuning + release** (this step): credits/docs drift,
   checkpoint fallback copy, `.btn.small` target fix, previews/
   thumbs/hub re-render, version 1.13.0 everywhere, changelog/
   known-issues/this report, release ZIP + fresh-unzip boot, apps
   rebuilt (below).

## Step 7 full regression (headless, zero console/page errors)

- **5 maps × 4 presets** (Low/Medium/High/Ultra, chase, calm,
  844×390, resScale 0.5): all 20 `playing`, free lane true in every
  row, effective preset = chosen, AO on High/Ultra only, shadows
  0/1024/2048/2048, composer MSAA —/2/2/4 (Low direct canvas MSAA 4).
  Live-frame calls: Low 233/154/161/173/192, Medium
  347/222/225/224/260, High 356/225/220/237/254, Ultra
  374/218/224/235/242 (city/desert/forest/snow/highway; traffic +
  scenery variance between runs).
- **Cockpit per map (Low):** FOV 70.17, near 0.05, far 900, gauges=1,
  mirror hidden on Low — all 5 maps. Chase verified alongside.
- **Notifications active:** toast+popup+caption stacked y56/92/126
  at 844×390 cockpit, no overlaps, road centre clear (screenshot
  `final-cockpit-notifications-844x390.png`); chase slow-note
  top-left clear of road, dismissible. One toast at a time (queue
  measured).
- **Splash/menu/settings/garage:** splash→menu, hub Rewards badge,
  settings 7 tabs + version/credits text, garage opens — screenshots
  `final-splash/menu/settings/garage-844x390.png`.
- **Weather/events:** forced rain (city/forest, wet, fog 35/150,
  blend 0.65, 270 streaks Low, puddles 14), sandstorm (desert, fog
  15/90 exact), fogbank (snow, 20/110), fog (highway, 30/115) —
  all active, free lane true every map.
- **Save:** export→import round-trip ok (coins/selected preserved,
  undo available); invalid JSON rejected with message; future-schema
  save rejected with update message, primary untouched. Corrupt
  primary boots to safe defaults (v5). Legacy v1 save migrates
  (coins 1234, best 777 preserved, settings gained incl.
  graphicsAuto/aoOn). Unit suites cover migration/sanitise/undo.
- **Offline reload:** SW cache `apex-cockpit-v1.13.0`, 64 precache
  entries, controller active; offline reload boots to splash at
  v1.13.0 with save intact, offline drive `playing`.
- **Long run:** 120 sim-seconds forest Low (auto-accel, no steering):
  3,478 m total, 3 crash-restarts (run-end by design), heap
  174→113 MB (no monotonic growth), free lane true at end.
- **Six sizes** menu+driving screenshots (`final-menu/drive-<size>.png`):
  360×640, 390×844, 844×390, 768×1024, 1366×768, 1920×1080 — menu at
  all six, zero horizontal overflow, version 1.13.0; portrait
  driving correctly shows rotate gate, landscape `playing`.
  Small-target finding: 3 hub-card buttons measured 43.3px rects
  (44px computed, ancestor scaling) at every size — fixed
  (`.btn.small` min-height 46px → 45.3px rects, recheck zero small).
- **Credits/docs drift:** RoomEnvironment claim corrected in
  `ASSET_CREDITS.md`/`CREDITS.md`/`sw.js` comment (file removed
  v1.12.0, no such file ships); `CREDITS.md` refreshed from v1.8.0
  (addon list complete, v1.9–v1.13 procedural note); Settings
  credits name Three.js MIT + Fredoka/Rubik OFL; `.png` preview
  refs marked superseded by WebP. Stale checkpoint fallback in
  `index.html` (60s/+15s) aligned to 45s/+10s.
- **Previews/thumbs:** stale (v1.12.0) → re-rendered from v1.13.0:
  5 previews 1024×576 WebP, 5 thumbs 480×270 WebP, hub-narrow
  720×1280 WebP (HUD hidden by harness only for previews/thumbs;
  eye-checked forest preview, Pocket Rocket thumb, hub).

## Final perf table vs audit baseline (SwiftShader, relative)

Fresh session, audit order Low→High→Ultra, 844×390, resScale 0.5,
calm, chase, median of 3 live-frame samples. Audit baseline is its
phone844-Low / desktop1920-High/Ultra table (calls/tris are
resolution-independent; aspect differs for High/Ultra, and
traffic/scenery is randomised per run — read deltas as directional,
not exact). Programs are cumulative cache counts within the session.

| Preset | Map | Calls audit→v1.13 | Tris audit→v1.13 | Programs audit→v1.13 |
|---|---|---:|---:|---:|
| Low | city | 235→234 | 156,360→159,446 | 70→77 |
| Low | desert | 153→164 | 119,671→117,180 | 70→77 |
| Low | forest | 160→164 | 186,289→179,683 | 70→77 |
| Low | snow | 165→173 | 130,125→128,732 | 70→77 |
| Low | highway | 167→182 | 148,586→148,740 | 70→77 |
| High | city | 360→339 | 273,946→260,651 | 120→134 |
| High | desert | 195→231 | 200,793→198,321 | 122→157 |
| High | forest | 213→216 | 425,568→411,845 | 122→160 |
| High | snow | 232→228 | 248,836→248,266 | 122→159 |
| High | highway | 249→230 | 322,425→315,993 | 122→160 |
| Ultra | city | 356→370 | 271,812→283,663 | 122→161 |
| Ultra | desert | 230→218 | 212,092→211,815 | 122→162 |
| Ultra | forest | 223→215 | 440,522→452,476 | 122→162 |
| Ultra | snow | 224→226 | 254,038→258,679 | 122→161 |
| Ultra | highway | 257→268 | 365,019→347,622 | 125→162 |

Reading: per-frame calls/tris are flat-to-down on most rows despite
leaf cards, indicators, AO pass and richer weather (city High
−21 calls; forest Low −6.6k tris); small rises (desert/highway Low
calls, city Ultra) are within traffic/scenery variance plus card
meshes. Program cache count is up (+7 Low, +~38 High/Ultra
cumulative) from new shader variants (wind foliage/cards, rain
streaks, droplets, fog blend, road normal/emissive, AO, lamp-light
variants, paint/glass classes, env buckets) — compile-once cost on
first entry to a preset/map/weather, not per-frame cost; weather
changes compile nothing. Low remains direct-render MSAA 4, shadow 0,
AO off, mirror off. **No Itel FPS is claimed from any of this.**
Honest targets stand: stable 30 FPS Low on the A60s is the
commitment-grade target; 60 FPS Medium is aspirational for
mid-range phones (audit §0).

## Release packaging (Step 7)

- Version 1.13.0 everywhere: `package.json`, `main.js` APP_VERSION,
  `sw.js` APP_VERSION (cache `apex-cockpit-v1.13.0`), `index.html`
  Settings line, README, build script; `check-versions` pass.
- `npm test` PASS final (syntax, check-versions, world-events 27,
  weather/hills 10, save/economy 15, ESLint max-warnings 0).
- Release ZIP via `scripts/build-release-v2.sh` (precache guard,
  forbidden-file guard; no node_modules/tests): see Step 7 report
  for exact bytes/files; fresh-unzip boot verified v1.13.0.
- Apps rebuilt v1.13.0 (same pipeline as v1.12.0): Android APK same
  package `com.waliswonders.apexcockpit` + same keystore certificate
  (verified identical digest), versionCode 1130, zero permissions;
  Windows portable exe; Linux AppImage. Exact sizes/hashes in the
  Step 7 report and `app-packaging/REPORT.md` update. Keystore
  password never printed; SY-063 backup still owed.

## Deferred / known issues

See `docs/KNOWN_ISSUES.md` v1.13.0 section: sandstorm rework not
done (standing rule), city call budget, program-cache growth,
Draco/KTX2, pooled segments, Medium-lite, SSR/volumetrics/FogExp2/
HDRI/TAA, lamps outside City, billboard impostors, card shadows,
droplet refraction, lightning shape, tutorial step persistence,
dawn=dusk path, VS-141 narrowed not closed, carried v1.12.0
partials (WD-103, SY-077, SY-092, UI-159, …).

## UNVERIFIED (device)

Itel A60s: install/update + saves kept, splash tap + sound, menu/
Rewards/Settings/AUTO, cockpit comfort + FOV + sway, notifications
clear at speed, City+Forest Low smoothness/headache/sharpness
(85% resolution), segment-recycle/map-switch stutter, slow-note,
rain/fog/night look, lane-change fairness feel, FPS/heat. Real PC:
Ultra 4096/125%, Windows exe SmartScreen/GPU. Hosted link: parent
upload + live verification. Phone test script is in the Step 7
report.
