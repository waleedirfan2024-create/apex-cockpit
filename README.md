# Apex Cockpit — v1.13.0 (Web / Three.js)

A 3D endless-driving game for kids aged ~8–14: race, collect coins,
dodge traffic, use nitro and power-ups, unlock cars and maps, and keep
coming back for daily quests. **Offline-first, zero ads, zero in-app
purchases, zero accounts, zero tracking.** Built with Three.js 0.160.0
(WebGL2), plain JavaScript, no build step.

**v1.13.0 (2026-12-17) answers Waleed's 2026-12-17 brief** (audit in
`docs/AUDIT_v1.13.0_PHASE1.md`, evidence in `docs/TEST_REPORT_v1.13.0.md`),
fixed in his order: (1) notifications/tutorial/popups stacked in a
top safe-zone strip that never blocks the road + a proper cockpit
camera (driver eye, near 0.05, FOV ~70-74, interior, gentle
sway/look-into-turn respecting Reduce Motion/Comfort Camera, rear-view
mirror off on Low); (2) lag work (presentation once per rendered frame,
faster DRS/adaptive relief, draw-call culling, city atlases released
off-city, traffic loads in the background); (3) stylish start
experience (splash fly-around, animated logo, real loading bar,
tap-to-start unlocking audio, 3D-car menu with large PLAY, Rewards
area, glassmorphism/one accent, simplified Settings with Advanced +
AUTO preset) and full responsiveness; (4) lighting/rendering pipeline
(moving sun/moon, per-map/time PMREM environment, AO on High/Ultra,
real city streetlights on Medium+, Ultra differentiation incl. 4096
desktop shadows + optional 125% resolution); (5) trees + traffic
models (procedural leaf cards + wind sway, glossier traffic with
indicators and fair lane-change AI); (6) rain then fog (instanced
streaks, soft puddles, wiper-cleared droplets, height-blended fog,
asphalt normal map) — the desert sandstorm is byte-identical and was
verify-only, per Waleed's standing rule. Saves load (schema v5, two
new settings with safe defaults), hooks kept, offline, no new
dependencies/network/ads/tracking. Headless verification only —
real-phone FPS/heat/headache on the itel A60s remain UNVERIFIED until
Waleed retests.
**v1.12.0 (2026-12-16) was the 500-problem audit release:** six parallel
audits found 749 problems (15 critical / 216 major / 469 minor / 49
polish) plus 6 user-reported phone issues; 517 fixed, 151 partial and
81 unfixed with reasons in `docs/TEST_REPORT_v1.12.0.md` and
`docs/PROBLEM_REGISTER_v1.12.0.md`. Interactive living-world features
landed on every map (falling trees + deer crossings in Forest, goats +
snow/fog in Snow, camels + dust devils in Desert, crosswalk family in
City, sheep + shepherd on Highway; smooth hilly roads, Wild weather
mode), notifications moved to a small top-edge strip that never covers
the road, and the headache/lag stack was fixed (sharper 85% Low
resolution with real MSAA, direct Low rendering, Comfort Camera +
Brightness settings, calmer DRS/adaptive). Menus/icons not redesigned;
desert sandstorm byte-identical. Installable Android/Windows/Linux
apps rebuilt from this same build. Real-phone FPS/heat/comfort remain
UNVERIFIED until Waleed retests on his itel A60s.
**v1.11.0 (2026-12-16) was the AAA-graphics overhaul** (six phases:
audit, core rendering/lighting + Low realism floor, realistic
environments, vehicles + garage, UI/menus + road interaction,
performance/previews/packaging): instanced contact shadows and a
baked grade + fill light so Low (the itel A60s default) keeps the
same realistic art, de-cartooned vegetation/landforms/people,
classified traffic paint with factory colour variants and detail
trim, showroom garage with per-car accent, premium automotive UI
(de-rainbowed HUD, machined pedals, SVG avatars), and pooled tyre
spray/dust/snow roost, splash rings, puddles and per-surface tyre
marks. Map previews, car thumbs and the manifest hub screenshot
re-rendered from the new build. Gameplay/saves/hooks unchanged;
sandstorm untouched. See `docs/CHANGELOG.md` (v1.11.0 entry) and
`docs/TEST_REPORT_v1.11.0.md`; real-phone look/FPS UNVERIFIED until
Waleed retests.
**v1.10.0 (2026-12-14) was the realistic-graphics transformation**
Waleed asked for ("graphics similar to GTA Vice City… futuristic
modernistic… realistic type graphics"): deeper cinematic skies with
cirrus and night stars, stronger sun modelling, richer colour grade
and bloom on Medium/High/Ultra, procedural grain + leaf-dapple
detail textures so vegetation/props no longer read flat or cartoon,
fuller trees, finer terrain, nearer/darker landmarks, calmer finer
asphalt with sky sheen, showroom-gloss paint and smoked glass,
lit city windows + stronger neon, cyan LED gantry strips, and
neon-edge glass UI. Gameplay/saves unchanged; sandstorm untouched;
Low keeps the same art direction rendered lighter for entry phones.
See `docs/CHANGELOG.md` (v1.10.0 entry) and
`docs/TEST_REPORT_v1.10.0.md`; real-phone look/FPS UNVERIFIED until
Waleed retests.
**v1.9.2 (2026-12-13) answers Waleed's real-phone screenshot:** the
phone-landscape HUD is now minimal (one compact speed/coins/score/
distance strip, auto-hiding objective, tiny active-weather chip,
notifications in a shallow top lane, lights/sound in Pause), the yellow
STEER button is replaced by a realistic rotating steering wheel you
drag around its rim, and Low graphics are rebalanced sharper (DPR cap
1.4, DRS floor 0.85, ~30 fps target) while cheaper work (360 m draw cap,
no grade pass/fill light, thinner particles) pays for the extra pixels.
The sandstorm is untouched. See `docs/CHANGELOG.md` (v1.9.2 entry) and
`docs/TEST_REPORT_v1.9.2.md`; real-phone smoothness/feel remains
UNVERIFIED until Waleed retests.
**v1.9.1 (2026-12-13) fixes two real-phone reports:** the distant
ground could slice across the road on hill crests ("the ground comes
in front" — now a profile-following ribbon that always stays below
the road, checked on all five maps), and the driving sound hurt
Waleed's head (now a soft limited-harmonic engine with capped
pitch/filter/gain, softened screech/wind/nitro, master limiter).
**v1.9.0 (2026-12-13) was the phone-performance + dynamic-world release:**
entry phones boot into Low at 75% resolution with Auto graphics (the
same realistic art direction, rendered lighter — never cartoon), HUD and
menus are decluttered at phone sizes, car/map art is true-aspect WebP,
canvas textures are capped at 1024 px on mobile, an Ultra preset serves
powerful PCs, and a seeded World Director adds warned, fair, kid-safe
events, wildlife and pedestrians across all five maps with five gradual
difficulty stages. See `docs/CHANGELOG.md` (v1.9.0 entry) and
`docs/TEST_REPORT_v1.9.0.md`; real-device frame rate on the itel A60s is
still UNVERIFIED until Waleed's phone test (see `docs/KNOWN_ISSUES.md`).

This is the **kids rebuild** (Phases 1–7, Nov–Dec 2026) of the Apex
Cockpit endless driver. The Godot project it started from is preserved
untouched at `~/workspace/apex-cockpit/` (commit `3f80811`).

## How to play

1. **Run it.** Serve the folder with any static server and open it in
   a modern browser (Chrome / Edge / Firefox / Safari):
   ```bash
   python3 -m http.server 8000
   # open http://localhost:8000
   ```
   No internet needed — Three.js, fonts and all models are vendored
   locally. (Opening `index.html` directly from disk also works in
   most browsers, but a local server is the reliable way.)
2. **First launch:** pick a name (preset list, or your own — it never
   leaves the device) and an avatar, then Pip the co-driver teaches
   you to drive in a 6-step interactive tutorial (steer → accelerate →
   brake → coin → near-miss → nitro). SKIP is always visible; replay it
   any time from Settings.
3. **Drive:** press the big gold **PLAY** button (or Enter). Steer to
   change lanes, dodge traffic, collect gold coins. A near miss above
   60 km/h pays a bonus (25 × combo). Crashing ends the run — the
   results screen shows your score breakdown, XP, and a big
   **DRIVE AGAIN** button.
4. **Progress:** earn XP and level up (1–50, a named reward every
   level), finish 3 daily quests + 2 weekly challenges, climb the free
   30-tier Road Pass, spin the daily mystery crate (odds shown before
   you open it), and unlock new cars, paints, stickers and maps as you
   play. Your streak pauses when you miss a day — it never resets to
   punish you.
5. **Make it yours:** in the **GARAGE → CUSTOMISE**, change paint,
   finish, wheels, underglow, spoiler, stickers and your number plate
   (preset list only). Take a **PHOTO** of your car (local PNG
   download) and share a **SCORE CARD** after a run.
6. **Install it as an app (PWA):** tap **INSTALL APP — PLAY OFFLINE!**
   on the main menu (or **Settings → Install app**). On Android/desktop
   Chrome/Edge this opens the browser install prompt; on iPhone/iPad
   Safari it shows the Share → **Add to Home Screen** steps. The game
   then runs full-screen and fully offline — no connection needed
   after the first visit. See `docs/PACKAGING.md`.

### Controls

| Action | Keyboard | Touch / gamepad |
|---|---|---|
| Steer | A / D or ← / → | Realistic steering wheel (drag around the rim, lower-left; springs back) or ◀ ▶ buttons; tilt steering (optional, Settings → Calibrate); gamepad left stick / D-pad |
| Accelerate | W / ↑ | GAS pedal (hold, lower-right); gamepad RT |
| Brake | S / ↓ | BRAKE pedal (hold, lower-right); gamepad LT |
| Nitro | N | NITRO button; gamepad A |
| Drift / handbrake | Shift (hold) | DRIFT button (hold); drift needs speed > 50 km/h + steering — the score banks at 50 pts = 1 coin, a crash loses the unbanked score |
| Horn | H | Horn icon (top-left on phone) / HORN button |
| Headlights | L | LIGHTS button; on phone, Pause → LIGHTS |
| Pause | Esc / P | Pause button (top-left); gamepad Start |
| Retry | R (after a crash) | DRIVE AGAIN button |
| Mute | M | Speaker button; on phone, Pause → SOUND |
| Camera (chase / cockpit) | C | Camera icon (top-left on phone) / camera button |
| Menus | Tab / arrows move focus, Enter activates, Esc goes back | Tap |

**Driving is landscape-only on phones.** Menus, garage, settings,
quests and profile all work in portrait; pressing PLAY in portrait
shows a friendly "Turn your phone sideways to drive!" screen, and the
drive starts automatically when you rotate.

## What's in the game

- **Five cars** (original names, no trademarks): Pocket Rocket (free,
  165 km/h), Metro Cruiser (195 km/h), Trail Titan (185 km/h, best
  off-road), Solar Fang (215 km/h), Apex Storm (245 km/h). Cars unlock
  **free at lifetime-coins-earned milestones** (2,500 / 6,000 / 12,000 /
  25,000 — spending never delays them; an optional skip-ahead buys the
  remaining gap), with a celebration card and next-car progress on the
  hub, garage and results screens. Realistic Vinish GLB
  models, CC BY 4.0 — see `CREDITS.md`. Each has its own stats in
  `data/cars.js` (top speed, 0–100, handling, braking, grip,
  off-road) that drive the physics.
- **Five maps:** Sunset City (sunset pink/purple sky, palms, neon;
  flat), Desert Dunes, Snow Peaks, Forest Trail, Highway Hills — the
  other four have **drivable hills** (real up/down grades: uphill
  slows you, downhill speeds you up; traffic and coins follow the
  road). Each map has its own sky, fog, terrain, roadside life
  (balloons, banners, deer, camels, desert oasis/ramps/tumbleweeds,
  forest log slalom/bridges, snowploughs and aurora), a distance-based
  day/night cycle with auto headlights, and **map-aware weather**
  (below).
- **Eight modes:** Endless Drive, Mission Mode (25 missions, 5 per
  map), Time Trial (2 km per map, 4 checkpoints), Free Drive (relaxed:
  a bump just slows you down), Checkpoint Rush (60 s clock, +15 s per
  500 m checkpoint, finish at 2 km), Daily Challenge (today's seeded
  road, same code for everyone, best run on the Local Leaderboard),
  Convoy Dodge (heavy traffic, a free lane is always guaranteed) and
  Coin Rush (double coins, denser coin trails, Epic/Legendary cars
  bank +25%).
- **Nitro + 5 power-ups + repair token:** nitro fills from
  near-misses (2.5 s burst above top speed, 5 s cooldown); road
  power-ups Shield (absorbs one crash — the revive), Coin Magnet, 2x
  Coins, Slow-Mo Dodge, Ghost; a rare Repair Token is a held extra
  life (distinct from Shield). After a crash without Shield or a
  token, a coin-cost revive (scales with distance, capped at 500, max
  1/run).
- **Combo + events + difficulty + weather:** combo meter with `+75
  NEAR MISS x3!` floating text and edge glow at combo ≥3; road events
  (traffic wave, coin trail, bonus lane, friendly pace car, weather,
  day→night, truck convoy — always a free lane); speed boost pads
  (+2 s at top speed ×1.15) and bonus gates (+25 coins through a gold
  frame) on the road; **weather is map-aware and distance-driven**
  (Weather Director, `js/weather.js`): the desert gets sandstorms
  (grip 0.65, crosswind), heat haze and dust devils — **never rain**;
  Snow Peaks gets fog banks + heavy snow (grip 0.6, **brake ×0.55**,
  BRAKE EARLY warning) and avalanches — never rain; Forest Trail gets
  rain (wet grip 0.82, windshield droplets + wiper in cockpit),
  mist and fireflies; City/Highway get rain and light fog. Every
  event warns 4 s ahead, ramps in/out smoothly, and keeps visibility
  fair (fog never closer than 70 m). Settings → Weather **Auto/Calm**
  (Calm = no hazards); first-time weather tips teach each type once.
  Difficulty ramps with distance; Easy Mode
  (slower traffic, wider gaps) with lane assist and a speed limit,
  offered after two crashes in a row.
- **Progression:** XP/levels 1–50 with named rewards and a level-up
  celebration; 3 daily quests + 2 weekly challenges with progress
  rings and one-tap claim (unclaimed rewards stay claimable one extra
  day); free 30-tier Road Pass on the same XP (Season 1: Neon Nights),
  claimable tiers with a keyboard-focusable CLAIM button; daily spin
  with shown odds; streak that never punishes; post-run reward moment
  with score breakdown, XP bar, NEW PERSONAL BEST and DRIVE AGAIN;
  post-run replay highlight (last 5 s + a saveable PNG frame).
- **Car classes:** Starter / Rare / Epic / Legendary, shown as pills
  on the hub car card and in the garage; Epic/Legendary cars earn
  +25% in Coin Rush and can enter the Class Challenge event.
- **Personalisation:** paints + finishes, wheel styles, neon
  underglow, spoiler, stickers, exhaust flame colour, preset number
  plates — all visible live on the 3D car, persisted across reload.
  Collection screen (found/not-found, completion %), photo mode
  (local PNG), local ghost replay of your best run, up to 5 player
  profiles on one device, shareable score card (local PNG), friend
  challenge seed codes (same road on another device, no personal data).
- **Juice:** screen shake, FOV kick, speed lines, particle bursts,
  confetti, floating score text, squash-and-stretch buttons, haptics
  (toggleable). Reduce Motion turns shake and FOV kick off.
- **Audio:** procedural WebAudio — per-car engine character,
  gear-shift blips, turbo whistle on nitro, tire squeal per surface,
  braking, collision, coin, near-miss, UI sounds, per-map ambience,
  plus a dynamic music system (calm menu loop, intensity rising with
  speed/combo, separate music mute + volume). Starts only after your
  first tap (browsers require a gesture) — a "Tap anywhere for sound!"
  prompt shows at boot. Listening by ear is UNVERIFIED.
- **Garage (3D showroom, 4 tabs):** CARS (turntable, drag to rotate,
  thumbnails, performance bars, class, SELECT / BUY / DRIVE),
  PERFORMANCE (all 6 upgrade tracks with level pips, before/after
  stat preview, live rating change, BUY ALL NEXT LEVELS),
  CUSTOMISE (paints, finishes, wheels, tint, spoiler, stickers,
  underglow, plates — live on the 3D car) and PHOTO (free camera,
  filters, times of day, PNG download).
- **English + Urdu:** core UI in English or Urdu (RTL) — Settings →
  Language. Hub, menus, settings labels, HUD warnings, results,
  garage/map headings and install are translated; deep content
  (missions/quests/shop text) falls back to English for now (see
  `docs/KNOWN_ISSUES.md`). No Urdu font is bundled; the device font
  is used.
- **Cockpit:** exactly one live gauge cluster per car (needle,
  digital speed, gear, RPM — always agreeing with the HUD number);
  chase view shows the HUD readout only.
- **Settings (7 tabs):** GRAPHICS (preset, resolution scale,
  shadows, bloom, particles, FPS cap + live counter), AUDIO (6
  separate volume buses), CONTROLS (key rebinding, touch size,
  gamepad remap), GAMEPLAY (km/h or mph, auto-accelerate, lane
  assist, speed limit), ACCESSIBILITY (high contrast, subtitles for
  sound cues), PROFILE AND DATA (export/import save, two-tap reset),
  CREDITS AND HELP. Everything persists.
- **Hub menu:** full-screen 3D hub with top bar (avatar, name, level,
  XP bar, coins, gems, notifications bell, settings gear) and bottom
  nav (HOME, GARAGE, EVENTS, MISSIONS, SHOP, PROFILE, SETTINGS);
  HOME has the big PLAY button, mode carousel, map and car cards,
  7-day daily login calendar, Road Pass banner, quest strip and tips
  ticker. Gems are a second soft currency earned in play only
  (level-ups, day-7 login, Road Pass tiers) — nothing costs real
  money. The Shop sells paints/wheels/stickers/spins/streak-save
  tokens for earned coins/gems only. Local Leaderboard (per
  map/mode), achievements (22, incl. Sand Survivor, Mist Master, Rain Rider, Hill Climber), collection, missions and events
  screens are all reachable from the hub.
- **Accessibility:** full keyboard path through every screen, visible
  focus ring, ARIA roles/labels and screen-reader names on icon-only
  buttons, text contrast ≥ 4.5:1, pinch zoom allowed, text-size and
  colour-blind options, Reduce Motion.
- **Save (schema v5, `apex_save_v1`):** coins, gems, cars, upgrades,
  missions, bests, XP/levels, quests, streak, Road Pass, spin,
  customisation, collection, ghosts, profiles, achievements, settings.
  Old v1–v4 saves migrate in place; a corrupt primary save falls back
  to the backup slot; nothing is ever wiped silently. **Mission replay
  rule:** replaying a completed mission pays the run coins but NOT
  the completion reward again — the reward is a first-time bonus only.
- **PWA:** `manifest.webmanifest` (standalone, maskable icon,
  wide+narrow screenshots, Play/Garage shortcuts) + versioned service
  worker (`sw.js`, cache `apex-cockpit-v1.13.0`, 64 precache entries,
  ~5.9 MiB; non-starter car models runtime-cache on first garage view), so it installs (Android/desktop
  prompt, iOS Add-to-Home-Screen steps) and plays fully offline;
  updates show an "Update ready — RELOAD" toast instead of forcing a
  mid-game reload. Packaging/wrapping: `docs/PACKAGING.md`.

## How to deploy

- **itch.io:** zip the release build (see `scripts/build-release-v2.sh`,
  which produces `~/workspace/apex-cockpit-v2.zip`), create a new
  HTML project, upload the ZIP, set "This file will be played in the
  browser", viewport 1280×720. Free / pay-what-you-want. Add the
  credit line from `ASSET_CREDITS.md` to the project page.
- **GitHub Pages:** push the release contents to a repo and enable
  Pages (the game is static — no server code). The service worker
  works on Pages (HTTPS).
- **Any static host:** copy the release contents to any static host;
  the game needs no backend at all.

## Tests

The automated browser suites live in `tests/` (canonical copy at
`~/workspace/verify-kids-p1/`). They boot the game in headless
Chromium (SwiftShader software WebGL), drive it through
`window.__game`, and check behaviour + console errors. Run from the
harness directory:

```bash
./run.sh regress   # Phase 1 spot-checks: 11 checks
./run.sh p3        # Phase 1 + Phase 3: 11 + 13 checks
./run.sh p4        # Phase 4 responsive audit: 8 viewports, overlap + text + rotate gate + keyboard + settings
./run.sh p5        # Phase 5 acceptance: 38 checks
./run.sh p6        # Phase 6 acceptance: 30 checks
./run.sh p7        # Phase 7 acceptance: PWA + smoke + saves + economy + gameplay + soak
./run.sh p7a11y    # Phase 7 accessibility: keyboard path, focus, roles/labels, contrast, zoom
```

Latest results (V2 Phase G / v1.6.0, 2026-12-04, solo sequential on the
final code, headless Chromium / SwiftShader): p1 **11/11**, p3 **14/14**,
p4 **352/352, 12/12 viewports, GATE4 all zero**, p5 **38/38**, p6 **30/30**,
p7 **28/28**, p7-a11y **16/16**, pa **23/23**, pc **20/20**, pd **32/32**,
pe **144/144**, pf **39/39 across two runs** (PF-01…PF-27 in one run;
PF-28 30/30 screenshots + PF-29 fresh boot in the `pg-pftail.js` tail
probe on the final code — three full pf attempts were killed by service
restarts in the PF-27/PF-28 tail, harness not the game), pg-modes 8/8
cards reachable, pg-a11y 7/7 — all with **0 console errors**. First load
4,234,901 bytes (37 items, 100%, target < 15 MB); 10-minute memory soak
+1.5% heap (limit +10%); city draw calls at 1280×720: High chase 749 /
cockpit 625, Low 555 / 549. Full evidence: `docs/phase-G-report.md`.

Phase H regression sanity pass on the release code (2026-12-05, solo
sequential, same harness): p1 **11/11**, p4 **352/352, 12/12 viewports,
GATE4 all zero** (with `P4_NO_SHOTS=1`; the first p4 attempt was killed
by a runtime restart at 13/13 PASS, the retry ran the full suite),
p7 **28/28** (10-min soak heap +1.1%), pe **144/144** (PE-28 retook its
60 screenshots, PE-29 fresh boot 61.7 m at 80.1 km/h) — all **0 console
errors**. No game code changed in Phase H. The packaged ZIP was verified
by a fresh-directory boot: menu loads (save v5), 10 s drive → 205.4 m at
121.5 km/h, 0 console errors. Full evidence:
`docs/final-verification-report-v2.md`.

## Credits

- Player cars: **five Vinish realistic car models, CC BY 4.0** — full
  table (model, licence, decimation, colour) in `CREDITS.md`. The
  credit line is also shown on the menu screen.
- Traffic / parked cars: **Kenney Car Kit, CC0**
  (https://kenney.nl/assets/car-kit).
- Engine: **Three.js 0.160.0** (MIT), vendored locally in `vendor/`
  with only the addons this game imports (GLTFLoader, EffectComposer,
  RenderPass, UnrealBloomPass, OutputPass, BufferGeometryUtils).
- Fonts: **Fredoka + Rubik, OFL 1.1**, vendored locally in
  `assets/fonts/` (no CDN).
- All building, road, palm, neon and sign textures are generated in
  code (canvas) — no external images. PWA icons are drawn locally
  (no downloaded assets).

## Known issues / UNVERIFIED

See `docs/KNOWN_ISSUES.md` for the full list. The short version:

- **Real-device performance is UNVERIFIED.** Verified under
  SwiftShader (software rendering) in headless Chromium, which is far
  slower than a real GPU. Draw calls and heap are measured and flat
  (city at 1280×720, Phase G: High chase 749 / cockpit 625, Low chase
  555 / cockpit 549; 10-min soak heap +1.5%), but frame rate on a real
  phone/PC still needs measuring on a real device. Low graphics is the
  documented phone recommendation.
- **Audio is UNVERIFIED by ear.** Procedural engine/coin/crash sounds
  and the dynamic music system are verified by AudioContext state +
  code only; no human has listened to the mix yet.
- **Touch feel, tilt, haptics, real gamepad driving, safe-area insets
  on a notched phone, and pinch zoom on a real phone are UNVERIFIED**
  — SwiftShader only.
- **The 10 fps wall-clock check (R-44) is UNVERIFIED** — SwiftShader
  caps at ~2.8 fps even at 320×200 Low, so a 10 fps wall-clock run
  cannot be produced headlessly. The fixed timestep is proven by
  step-exact re-measurement (0% deviation on all six 0–100/top-speed
  figures).
- **Quitting mid-run runs the same end-of-run bookkeeping as a
  crash** (coins, XP, quest progress, streak, unlocks, ghost, spin,
  personal best — guarded against double-award), it just shows no
  results screen, since the player chose to leave. Fixed in Phase 7;
  see `docs/KNOWN_ISSUES.md` #11.
- **Cockpit (Phase A):** lightened interior (trim, stitching, tan
  leather seats, brighter fill light); gauge needles move with live
  speed and RPM (canvas-texture cluster); rear-view mirror is a real
  256×128 rear view (render-to-texture — traffic and road behind
  visible).
- **The Pocket Rocket is a modern sporty five-door**, not a boxy
  1980s hatch — the Vinish Hot Hatchback is the closest legal free
  model (see `ASSET_CREDITS.md`).
- **Rain changes grip.** With rain on, asphalt becomes `wet` (grip
  0.82): Pocket Rocket 0–100 goes from 7.00 s dry to 8.45 s wet,
  top speed from 165 to 154.2 km/h.
- **No reverse gear.** Handbrake/drift: hold Shift or the DRIFT
  button (speed > 50 km/h + steering).
- **Daily streak can be gamed by changing the system clock** —
  unfixable without a server; rewards are capped and a missed day
  never punishes.
- Cosmetic nits: distant mountains/mesas are haze-flattened at the
  far end of the fog.

## Verification hooks (URL params, test-only)

`?shot=` (menu/drive/street/closeup/rear), `?ff=` (fast-forward
seconds), `?speed=` (start speed km/h), `?auto=1` (autopilot),
`?touch=1` (force touch UI), `?garage=1` (open the garage on load),
`?car=<id>` (drive/preview that car without owning it — never saved),
`?traffic=0` (no traffic spawns — top-speed runs),
`?map=<id>` (load that map on boot — never saved),
`?camera=chase|cockpit` (set the camera setting on boot, persisted).
`?rain=1` (rain + wet road from boot on maps where rain is allowed —
refused on Desert/Snow, never saved; Settings → Weather Auto/Calm is
the persisted control).
`?mode=mission|timetrial|freedrive` (open that mode on boot;
`?mode=mission&mission=<id>` starts one mission — a locked mission
falls back to the mission list, never a stuck loading screen).
`?webgl=fail` (simulate a dead renderer — shows the recovery screen).
`window.__game` exposes G, save, CARS, MAPS, currentMap, setMap,
selectMap, surfaceInfo(), forceSurface(kind) (test-only grip override),
buyCar, selectCar, buyUpgrade, setCoins, reloadCar and zeroTo100() for
state tests, plus stepSim(seconds) (step the simulation without
rendering), MISSIONS, missionById, missionStatus, startMission,
startTimeTrial, startFreeDrive, retryLastRun, fmtTime and
debugSetProgress({distance, coins, nearMisses, looseDist, speedHold,
speedMs, runTime}) (test-only live-counter hook — detection still runs
in update(), so a forced counter only completes a mission when the
game ticks). Phase 4 hooks: openUpgrades(carId, from),
setCameraMode/toggleCamera/cameraMode, setSetting(key, value)/settings,
claimDaily/dailyInfo/debugSetDaily(date), checkAchievements/ACHIEVEMENTS,
audioInit()/audioState(), graphicsState(), carStats, cockpitHiddenCount(),
cockpitEye(), saveVersion. Phase B/G hooks: setRain(on)/rainState(),
rendererInfo() (draw calls, triangles, geometries, textures, heap),
perfState() (fps, frame ms avg/p95, draw calls, render scale, dynamic resolution).
Phase 5 hooks: nitro()/setNitroCharge/tryNitro, givePowerup/powerups/
setPowerup, spawnEvent/eventState, questProgress/claimQuest/quests,
awardXp/xpState, roadPass/claimRoadPass, spin/setSpins, custom/setCustom,
collection, ghosts/ghostOn, seed/decodeSeed, unlocks, tutorial/
startTutorial/endTutorial, revive/reviveCost/reviveState, simulateNearMiss.
v1.7.0 hooks: weatherDirector.state()/force()/mapRules()/clear(),
weatherState(), rainState(), hillState(), roadHeightAt/SlopeAt(+Dist),
setHillAmplitude(), cockpitGauges(), clusterState(), unlockState(),
grantCoins(), checkCarUnlocks(), pwaState(), i18nState()/setLanguage(),
weatherTipState(), runWeather(), mapForecast(), extrasState(),
forceExtra(), dayNightState(), setDayNightPhase(), spawnSnowplough(),
perfState(), benchmarkSimulate()/perfSimulate().
Phase 6 hooks: loadProgress, musicState/musicDuck/musicStinger,
soundPromptVisible, shake/debugShake, cameraState, burstActive/debugBurst,
launchConfetti/debugLevelUp, webglFailShown, trafficTypes/spawnTrafficAt/
trafficActive/clearTraffic, momentState/setTimeOfDay, calibrateTilt/
tiltZero/tiltSteer, profileState/switchProfile, customParts, crashCount/
setCrashes, finishRunRewards, awardRunXp, cacheSizes, sceneCensus,
setTutorialDone.

## Files

- `index.html` — page, menu/garage/upgrades/HUD/touch UI, import map,
  PWA manifest links + service-worker registration
- `main.js` — the game (world, cars, garage, traffic, coins, UI, audio;
  ~20,620 lines — the render/gameplay/audio split is a documented
  follow-on, see `docs/architecture.md`)
- `manifest.webmanifest` + `sw.js` — PWA manifest + versioned service
  worker (cache `apex-cockpit-v1.13.0`)
- `css/tokens.css` + `css/main.css` — design tokens + stylesheet
- `js/weather.js` — Weather Director (per-map whitelist, distance
  schedule, warning/ramp phases) · `js/hills.js` — seeded hill fields
  (city flat) · `js/i18n.js` — English/Urdu core UI strings ·
  `js/save.js` — save system (schema v5, backup slot, migration) ·
  `js/ui.js` — DOM layer ($/popups/toasts) · `js/utils.js` — pure
  helpers · `js/kids.js` — XP/quests/streak/Road Pass/spin/revive/
  unlocks/seeds/collection (pure logic, unit-tested in node) ·
  `js/effects.js` — ambient + burst particles · `js/music.js` —
  dynamic music · `js/icons.js` — inline SVG icon set
- `data/maps.js` — the five maps + mapById · `data/cars.js` — the five
  cars' stats + upgrade tracks · `data/missions.js` — the 25 missions
  · `data/achievements.js` — the 22 achievements ·
  `data/progression.js` — XP curve levels 1–50 + Road Pass tiers ·
  `data/quests.js` — daily/weekly quest pools · `data/spin.js` —
  mystery-crate odds
- `assets/fonts/` — Fredoka + Rubik, OFL 1.1, vendored locally
- `assets/icons/` — PWA icons (drawn locally)
- `assets/cars/` — five Vinish GLBs + thumbnails ·
  `assets/traffic/` — Kenney GLB cars + colour map ·
  `assets/previews/` — five rendered map previews (re-rendered for
  v1.13.0; also the manifest wide screenshots) ·
  `assets/screenshots/hub-narrow.webp` (re-rendered v1.13.0) — manifest narrow screenshot
  (install-dialog art only, deliberately not precached)
- `scripts/build-release-v2.sh` — builds the clean v1.13.0 release ZIP,
  excluding planning docs, tests and audit screenshots;
  `scripts/check-versions.mjs` guards version parity in `npm test`
- `tests/` — browser regression harness (see Tests above)
- `docs/` — `CHANGELOG.md` (v1.13.0 entry at top), `KNOWN_ISSUES.md`,
  `PACKAGING.md` (install/offline/wrapping),
  `AUDIT_v1.13.0_PHASE1.md`, `TEST_REPORT_v1.13.0.md`,
  `PROBLEM_REGISTER_v1.12.0.md`, `TEST_REPORT_v1.12.0.md` (and the
  historical v1.11.0/v1.10.0/v1.9.x/v1.8.0/v1.7.0 reports)
  (acceptance checklist + evidence), final verification report
- `vendor/` — Three.js 0.160.0 + the addons above
