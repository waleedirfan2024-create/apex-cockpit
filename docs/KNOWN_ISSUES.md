# Known Issues — Apex Cockpit v1.13.0

**Date:** 2026-12-17 (v1.13.0 brief release; audit
`docs/AUDIT_v1.13.0_PHASE1.md`, evidence
`docs/TEST_REPORT_v1.13.0.md`. Earlier: v1.12.0 500-problem audit
release 2026-12-16, 749 items, 517 fixed / 151 partial / 81 unfixed
with reasons — sections below kept as history.)
· Honest list: anything not run on a real device is marked
UNVERIFIED, not claimed. This is a vanilla JS + Three.js WebGL
game in a browser/WebView on an entry phone: it cannot match a native
AAA engine. The honest target is the most realistic modern look that
stays smooth and sharp on Low on the itel A60s, richer on PC
High/Ultra — never a cartoon fallback. Desert sandstorm is exactly
as Waleed approved it (byte-identical definition, verify-only in
v1.13.0); menu/icon redesign was limited to the start screen / main
menu / settings scope he named.

## UNVERIFIED in v1.13.0 (needs Waleed's phone / a real PC)

1. **Headache / sharpness / lag verdict (still open from v1.12.0,
   now with Step 1–2 changes on top).** Cockpit FOV ~70–74 with
   gentle sway/look-into-turn, mirror off on Low, presentation once
   per frame, faster DRS/adaptive, entry Low 85% + MSAA direct
   render kept — all verified headlessly, but SwiftShader is not his
   GPU: whether the headache is gone, cockpit feels comfortable,
   notifications stay clear of the road at speed, and it runs smooth
   on the itel A60s is UNVERIFIED. An existing save may still hold
   75% resolution (manual choices are never overwritten) — Settings
   → Resolution 85% if it still looks soft. If it lags, tell Seth
   the FPS-counter reading (Settings) + map + preset.
2. **Start/menu/settings feel on device:** splash tap-to-start +
   audio unlock, AUTO preset detection on his exact phone, Rewards
   badge/summary, Advanced toggles, notch/safe-area behaviour,
   gamepad hardware — headless only, UNVERIFIED.
3. **Lighting/weather look on device:** dusk/night sun-moon
   transitions, Medium city lamp pools, High AO (toggle in Settings
   is the escape hatch if a mobile GPU halos), Low forest rain
   streaks/puddles, city fog traffic readability, cockpit wiper
   clearing, tree wind sway, traffic lane changes — screenshots
   checked headlessly, device look UNVERIFIED. First dusk crossing
   on Medium+ may hitch once while the PMREM bucket builds (cached
   after). Ultra 4096 shadows + 125% resolution are desktop-class
   only; mobile Ultra stays 2048.
4. **Installable apps:** APK/exe/AppImage rebuilt from v1.13.0 with
   version parity verified headlessly (same Android package/keystore,
   versionCode 1130, zero permissions). Install-over-update keeping
   saves, first launch, FPS/heat, touch, sound, save export share
   sheet + import picker on the itel, and Windows SmartScreen/GPU
   run are UNVERIFIED. Hosted link updates when the v1.13.0 files
   are uploaded (parent step).
5. **Audio mix by ear** and **Urdu font rendering** on his phone
   (no bundled font — UI-159; system Nastaliq/Naskh stack) remain
   UNVERIFIED. Captions are now i18n-routed EN+UR (1,426 keys).
6. **Keystore custody (SY-063, major, still open):** the Android
   signing keystore + password exist only on the build machine
   (chmod 600). An encrypted off-machine backup, stored separately,
   is still owed by parent/user. Losing them means future APKs
   cannot update the installed app and saves would be lost on
   reinstall. Never upload the keystore anywhere public.
7. **Carried from v1.12.0/v1.11.0:** living-world pacing/fairness on
   device, steering-wheel feel, soft engine sound, Ultra on a real
   PC GPU, WebP on his browser, update-toast flow to v1.13.0,
   Android back in installed PWA.

## Known partial/deferred in v1.13.0 (reasons in test report)

- **Sandstorm rework NOT done (standing rule):** Waleed said the
  desert sandstorm is perfect and must stay exactly as it is, so
  Step 6 was verify-only for the storm (byte-identical definition,
  fog 15/90, blend 0). Any storm change needs his explicit say-so.
  Desert weather duty stays ~45% for the same reason.
- City draw calls still above the ~150 budget (Low ~233 live-frame
  in Step 7 regression; structural floor is 12 segments × merged
  layers + traffic/player multi-mesh). Further merging deferred to
  avoid pop-in/visual regression without device evidence (SY-075).
- Shader programs accumulate across a long session that visits
  every preset/map/weather (cache count, not per-frame cost);
  first entry to a new preset/weather may compile once. Weather
  changes themselves compile nothing (Step 6 fog blend is a value;
  the fogNear-fraction encoding is documented in code — revisit if
  Three is ever upgraded past vendored 0.160).
- Deferred: Draco/Meshopt/KTX2 (new runtime dependency + WASM),
  pooled prebuilt segment variants (full A-3), Medium-lite preset
  tier, SSR/planar puddle reflection, volumetric god rays,
  FogExp2/height-fog switch, HDRI file (procedural PMREM instead),
  TAA/SMAA/FXAA, streetlights outside City (VS-174), true billboard
  tree impostors (card-cull + solid silhouette instead), card
  shadows (solid canopy casts), droplet refraction, lightning bolt
  shape (gentle glow, deliberate kid-safe cap), tutorial step
  persistence across runs (resumes from step 1), dawn retraces the
  dusk sun path.
- Traffic model detail gap (VS-141) narrowed by gloss/glass/hubs/
  indicators/lane-change AI, not closed: ~2–4k-tri traffic beside
  the 26–60k hero car. No downloaded GLB trees/traffic (procedural
  justified on size/tri budget + licence).
- Carried partial/unfixed from the v1.12.0 register where not
  addressed above (WD-103 road curvature, SY-077 boot parse/minify,
  SY-092 main.js monolith, UI-159 Urdu font, and the geometry/
  texture/layout partials) — reasons in
  `docs/TEST_REPORT_v1.12.0.md`; v1.13.0 audit reconciliation in
  `docs/AUDIT_v1.13.0_PHASE1.md` §0.
- Nothing in v1.13.0 blocks wrapping; apps are rebuilt (above).

## UNVERIFIED in v1.12.0 (needs Waleed's phone / a real PC)

1. **Headache / sharpness / lag verdict (UR-001/003/004).** Fixes
   shipped (85% Low resolution + MSAA direct render, Comfort Camera,
   Brightness, calmer DRS/adaptive, draw-call/program cuts) and are
   verified headlessly, but SwiftShader is not his GPU: whether the
   headache is gone, the picture is sharp/undistorted and it runs
   smooth on the itel A60s is UNVERIFIED. Note: an existing save may
   still hold the old 75% resolution choice (manual choices are never
   overwritten) — Settings → Resolution 85% if it still looks soft.
   If it lags, tell Seth the FPS-counter reading (Settings) + map.
2. **Notifications over live traffic (UR-002).** Top-strip placement
   is measured headlessly at 1612×720 and 844×390 (road centre clear);
   feel at speed on his exact Chrome viewport is UNVERIFIED.
3. **Living-world features on device:** falling tree, animal
   crossings, crosswalk, Wild weather, hilly-road feel — pacing,
   fairness and FPS cost on the itel are UNVERIFIED.
4. **Installable apps (UR-005):** APK/exe/AppImage rebuilt from
   v1.12.0 with version parity verified headlessly (same Android
   package/keystore, versionCode 1120, zero permissions; new
   save export/import bridge SY-065 compile- and dex-verified only).
   Install-over-update keeping saves, first launch, FPS/heat, touch,
   sound, export share sheet + import file picker on the itel, and
   Windows SmartScreen/GPU run are UNVERIFIED. Hosted link updates
   when the v1.12.0 files are uploaded (parent step).
5. **Audio mix by ear** (engine harmonics, wind/tyre noise, ambience,
   captions) and **Urdu font rendering** on his phone (no bundled
   font — UI-159; system Nastaliq/Naskh stack) are UNVERIFIED.
6. **Keystore custody (SY-063, major, still open):** the Android
   signing keystore + password exist only on the build machine
   (chmod 600). An encrypted off-machine backup, stored separately,
   is still owed by parent/user. Losing them means future APKs cannot
   update the installed app and saves would be lost on reinstall.
   Never upload the keystore anywhere public.
7. **Carried from v1.11.0/v1.10.0:** steering-wheel feel, soft engine
   sound, Ultra on a real PC GPU, WebP on his browser, update-toast
   flow to v1.12.0, Android back in installed PWA.

## Known partial/unfixed majors in v1.12.0 (reasons in test report)

- VS-141 traffic model detail gap (partial): ~2k-tri traffic GLBs
  beside the 26–60k hero car; needs a higher-detail free set or
  procedural bodies — own phase/asset decision.
- VS-012 sun never moves; VS-059/VS-115 palette/form; WD-103 road
  curvature (straight-treadmill assumption); SY-077 boot parse/minify
  (needs a release build step); SY-092 main.js monolith; SY-098
  debug hooks kept by hard constraint; SY-075 city draw calls still
  ~230 vs ~150 budget; SY-076/RT-051 program cache stabilises but
  variants remain; RT-011 autopilot much better, still crashes
  eventually (demo aid, not a player assist); UI-159 no bundled Urdu
  font; 32 VS + 8 UI partial majors (geometry/texture/layout work).
- Desert weather duty stays ~45% because sandstorm cadence is
  untouched by rule — changing it needs Waleed's explicit OK.

## Wrapper readiness (installable app packaging)

- Fully offline: no fetch/XHR/WebSocket/beacon calls in game code;
  the only URL in the shell is a credits link in Settings text.
- All assets bundled locally (Three.js vendor, GLBs, fonts, WebP
  previews/thumbs); procedural textures need no files.
- Saves use localStorage (`apex_save_v1`) — a wrapper WebView
  (Capacitor/Tauri/Electron) must keep DOM storage enabled and
  persistent, or saves will not survive app restarts.
- Service worker + manifest stay intact for the hosted PWA; inside
  the app wrappers the SW unregisters itself (SY-061) and files are
  served from a stable origin so storage keys do not change between
  versions. Android save export/import uses a native file-chooser +
  share-sheet bridge (SY-065, device UNVERIFIED).
- Nothing in v1.12.0 blocks wrapping; apps are rebuilt (above).

## UNVERIFIED in v1.9.2 (needs Waleed's phone / a real PC)

1. **Real-phone smoothness + sharpness.** Low now renders at 1.05x CSS
   px (floor 0.8925x) instead of collapsing to ~0.66x, paid for by a
   360 m draw cap, no grade pass/fill light and thinner particles.
   Headless draw calls are flat-to-down on City/Desert/Snow and within
   random-content noise on Forest/Highway, but SwiftShader is not his
   GPU: real FPS, heat, DRS behaviour and whether the car now looks
   sharp (not blocky, not cartoon) are UNVERIFIED. If it still lags,
   the next lever is a 30 fps cap option or a lower Low draw cap —
   tell Seth what the FPS counter (Settings) shows.
2. **Steering-wheel feel.** Angular rim drag, ±135° rotor, spring-back
   and keyboard steering are QA-verified headlessly (18/18 checks);
   grip comfort, sensitivity and whether it reads as a real wheel in
   his hands are UNVERIFIED.
3. **HUD on his exact Chrome viewport.** Zero overlaps / centre clear
   are measured at 806x360 CSS (1612x720 image) and 844x390; his
   Chrome UI, safe areas and any HUD-scale/touch-size settings he uses
   are UNVERIFIED until his fresh screenshot.
4. **Carried from v1.9.1:** ground/blurry-blob/downhill-pop fixes and
   the soft engine sound on his phone (sandstorm untouched, as he
   asked); realistic look on device; Ultra on a real PC GPU;
   world-event pacing/sound mix; WebP on his exact browser;
   update-toast flow to v1.9.2.

## Deviations recorded for v1.9.2

- Low skips the colour-grade pass and fill light (Medium+ unchanged);
  +3% exposure compensates. If Low looks flatter on his phone, that is
  the tradeoff to revisit — it buys the sharper render resolution.
- No KTX2, no new dependencies/assets; the wheel is inline SVG/CSS.
- **Live-site update** is prepared as an exact changed-file manifest
  for upload to the GitHub repo; it is only claimed live after the
  uploaded site is verified loading v1.9.2.

---

## Earlier UNVERIFIED items (still open unless noted above)

1. **Real-device FPS and thermals.** 60 fps target on a mid-range
   phone at Low, 30 fps minimum — UNVERIFIED. Headless draw calls
   (1280×720, chase, traffic off, median of 5) fell on every map
   vs v1.7.0 (city High 378 → 286, desert 304 → 182, snow
   313 → 188, forest 300 → 175, highway 312 → 218; Low 219/124/
   127/123/155), but triangles rose where the new detail lives and
   SwiftShader frame times (~4 fps on the test VM) are NOT device
   numbers. Dynamic resolution + adaptive quality + first-launch
   weak-device Low selection are in place; how they *feel* (DRS
   stepping, adaptive drops, thermal throttling on a long drive)
   is UNVERIFIED. Plan: install the PWA, drive city + forest
   5 minutes each on High then Medium, watch the FPS counter,
   record min/avg + which preset feels smooth.
2. **Backdrop-blur cost on phones.** Menu/HUD glass blur is
   panel/chip-sized only (never full-screen) and sheds at
   effective Low, but its GPU cost on a real phone is UNVERIFIED.
   (Headless screenshot compositing with blur is very slow — that
   is a SwiftShader artefact, not a device prediction.)
3. **MSAA edge quality and cost.** The driving view now really has
   MSAA (High 4×, 2× when device DPR ≥ 1.75; Medium 2×; Low 0).
   Whether 2× at DPR 2 looks clean enough and what it costs in
   bandwidth on phone GPUs is UNVERIFIED; DRS/adaptive are the
   safety valves.
4. **Clearcoat paint/glass cost.** Player paint is a physical
   clearcoat material on High/Medium (standard material on Low at
   load). Its cost on phone GPUs is UNVERIFIED.
5. **Facade-atlas repaint hitch.** The city facade atlas scales
   with the chosen preset (4096 High / 3072 Medium / 2048 Low,
   emissive half). Switching preset manually in Settings on the
   city map repaints it once (~0.65–0.9 s headless SwiftShader);
   the real-device hitch is UNVERIFIED. Adaptive drops never
   repaint mid-drive, by design — a High player whose adaptive
   drops keeps the 4096 atlas in memory (already allocated; frame
   cost still drops).
6. **Far-clutter pop.** Standard merged clutter hides beyond 80%
   of fog range (~70% fog colour there). Whether the pop is
   noticeable in motion on a real screen is UNVERIFIED headlessly.
   Guardrails and city landmarks are exempt so lines never end.
7. **Garage shadow on High.** The showroom key spot uses a 2048
   shadow map on High (1024 Medium, off Low with a stronger
   contact blob). Cost on a phone is UNVERIFIED.
8. **Audio by ear.** Engine/coin/crash sounds, ambience, weather
   audio and the dynamic music system are verified by
   AudioContext state + code only. No human has listened to the
   mix.
9. **Touch feel, tilt, haptics, real gamepad driving.** Code +
   synthetic events verified headlessly (touch zones all ≥ 44 px,
   tilt calibration, gamepad menu nav + binding persistence);
   feel on real hardware UNVERIFIED.
10. **Safe-area insets on a notched phone.** CSS uses
    `env(safe-area-inset-*)` with `viewport-fit=cover`; still
    never rendered on a notched device — UNVERIFIED on hardware.
11. **Pinch zoom on a real phone.** Viewport zoom is enabled and a
    headless page-scale check passes; a real pinch gesture is
    UNVERIFIED.
12. **PWA install acceptance + update reload on a real device.**
    Manifest, service worker (cache `apex-cockpit-v1.8.0`,
    67 precache entries), synthetic install prompt, iOS
    Share → Add to Home Screen card, update toast (RELOAD/LATER)
    and offline boot + drive are verified headlessly. The real
    install prompt, home-screen icon/launch/shortcuts and a real
    hosted update (v1.8.0 served over HTTPS while v1.7.0 is
    installed) are UNVERIFIED. **Lighthouse was not available**,
    so no Lighthouse PWA score exists.
13. **Photo PNG download on a real phone browser.** Capture
    produces a 1280 px data-URL and sets the download href
    (verified headlessly); saving/sharing it from a phone browser
    is UNVERIFIED.
14. **Waleed's visual verdict** on the v1.8.0 look (environments,
    garage, menus, HUD) — pending his playtest. Eye-check notes
    from headless screenshots, not defects: cockpit rain droplets
    read as large soft orbs at SwiftShader resolution; the city
    wet road is strongly pink at sunset (composition choice);
    Metro Cruiser Silver Blue reads pale in bright daylight
    (factory colour kept for identity — see below).
15. **10 fps wall-clock check (R-44).** SwiftShader caps at ~4 fps
    at 720p, so a 10 fps wall-clock run cannot be produced
    headlessly. Evidence instead: fixed-timestep math (6
    steps/frame at 10 fps ≤ cap 7, keeps up exactly at ≥ ~8.6 fps)
    + step-exact re-measurement from v1.6.0.
16. **JS heap / leak soak.** Headless soak (3 rounds × 5 maps +
    5 cars + garage + screens) showed geometries/textures/
    programs flat-to-shrinking and heap 74 → 79 → 78 MB — no leak
    growth found. Long-session behaviour on a real device is
    still UNVERIFIED.

## Known gaps / design decisions (not bugs)

17. **No planar reflection, no SSAO, no panel-line textures.**
    The garage reflection is a coloured under-glass fake (the
    vendor has no Reflector; a real one would double car draw
    calls). Ambient occlusion is baked terrain vertex AO + a
    contact blob, not an SSAO pass. Player-car paint primitives
    have no UVs, so there is no texture-based panel-line/flake
    detail — definition comes from the models' gap/arch/seal
    geometry + clearcoat. All three are deliberate, labelled
    approximations for kids' phones.
18. **Low preset has no shadow map and no bloom** (perf floor —
    re-adding even a 512 shadow pass returns ~50–80 draw calls on
    the weakest devices). Low keeps the colour grade, sun glow,
    skid marks, ambient particles at 35%, headlight cones and a
    stronger contact shadow instead.
19. **Adaptive drop does not thin already-populated scatter.**
    Ground-cover/foliage density follows the *chosen* preset as
    segments recycle; an adaptive drop sheds bloom/shadows/blur
    and resolution immediately, scatter thins as you drive.
20. **Traffic-light cycle is visual only** (long green, brief
    amber/red, held green under Reduce Motion). It never gates
    the player. There is no indicator/reverse-light animation —
    no existing system exposes them; amber lamps glow gently.
21. **Metro Cruiser Silver Blue reads pale** in bright sun and
    under showroom light (sun + ACES on the factory colour). The
    factory hex is unchanged to preserve the car's identity;
    dark glass/trim/shadow keep it readable against snow/desert.
22. **Daily streak can be gamed by changing the system clock.**
    Unfixable without a server (offline game). Rewards are capped
    and a missed day never punishes.
23. **Ghost replay is approximate** (0.5 s path samples) — good
    enough for "race your best self", not frame-exact. Replay
    ships as a viewable replay + PNG save, not a GIF (a GIF needs
    an offline encoder vendored).
24. **Avatars use preset pictographs** while other UI icons are
    SVG (character choice, not a UI icon).
25. **Pip's name** is a default, not owner-approved (OD-04).
26. **ES-module split is partial (R-43).** Render/gameplay/audio
    still in `main.js` (~14,177 lines). Audio extraction is the
    documented follow-on (highest risk, shares ~20 nodes with
    `update()`).
27. **Extra map / time-of-day variant (F8) still not attempted.**
    A new map is a content + art + fairness + probe + screenshot
    cycle of its own. Still open as a follow-on.
28. **The Pocket Rocket is a modern sporty five-door**, not a
    boxy 1980s hatch — the Vinish Hot Hatchback is the closest
    legal free model.
29. **Rain changes grip** (by design): wet asphalt 0.82.
    **No reverse gear** (by design); handbrake/drift exists.
30. **Quitting mid-run shows no results screen** (by design —
    the player chose to leave; rewards bank silently and the
    menu reflects them). Fixed in v1.7.0 Phase 7; unchanged.

## Cosmetic nits (readable, not defects)

- **Results XP/weather/next-car lines** sit below the breakdown
  and may need a small scroll inside the panel at 720p; buttons
  stay pinned in the footer.
- **Hub quest preview shows 2 of 3 quests** on short screens and
  card art is a thinner strip ≤ 800 px height — the price of
  fitting everything at 720p without scrolling. Full list is on
  the Quests screen.
- **Daily rewards day-7 cell is tight:** "300 +GEMS" wraps to two
  lines in the small hub cell (readable).
- **Garage/upgrades flavour text yields** under 800/760 px
  viewport height so actions and rows fit; full text returns on
  taller screens.

## Fixed in v1.8.0 (were open in v1.7.0 or found during the work)

- **Results screen unreachable via mission/time-trial completion**
  (pre-existing v1.7.0 crash: `showResult()` shadowed i18n `t()`).
  Fixed and verified with a real mission completion.
- **City building fronts on the sidewalk/road edge + neon signs
  buried inside facades** (invisible in every v1.7.0 screenshot).
  Fronts measured over 960 buildings: 10.31–12.50 m, zero
  intruding; signs legible for the first time.
- **Traffic lights faced away** from the driver; **spin prize
  text cleared before display**; **blank mode/map art** (lazy
  images in a hidden overlay); **photo/replay broken-image icon**
  before first capture; **touch NITRO pedal 53×23 px** (under the
  44 px floor); snow plough banks lapping the road edge; shared
  GLB material mutation leaking customise changes; brake lights
  and the customise exhaust flame now actually render.
- The old "facade cache holds 48 canvas textures" note is gone:
  facades live in one preset-scaled atlas + half-resolution
  emissive twin (see item 5).

## Open decisions (owner — OD-01…OD-07, all still unanswered)

- **OD-01** Portrait strategy: portrait menus + rotate-to-drive
  gate (implemented). Alternative: fully playable portrait
  driving.
- **OD-02** Car rename mapping + plate/grille text: Pocket
  Rocket / Metro Cruiser / Trail Titan / Solar Fang / Apex
  Storm, plate `APX 001`, grille `POCKET` (implemented).
- **OD-03** Police-chase event reframed as a friendly pace-car
  chunk (implemented).
- **OD-04** Mascot name "Pip" + Fredoka/Rubik fonts
  (implemented as defaults).
- **OD-05** Road Pass XP source: same XP as levels
  (implemented).
- **OD-06** Second profile / local leaderboard + friend seed
  codes: implemented.
- **OD-07** Break reminder default OFF, parent-toggle
  (implemented).

## Urdu / i18n scope, honestly (unchanged in v1.8.0)

- **Urdu covers core UI only** (`js/i18n.js`, 307 keys): hub,
  menus/nav, settings labels, HUD warnings + weather names/tips,
  results, garage/map-select headings, install. **Not yet
  translated** (English fallback): mission/quest/achievement
  names+descriptions, shop items, customise, profile/
  leaderboard, events cards, onboarding, credits/help text, most
  toasts/popups, car/map descriptions, mode-card descriptions,
  objective/mission HUD strings, and the PWA install-note text
  set by the inline script in index.html. Car/map names and
  numbers stay Latin by design.
- **No bundled Urdu font** (offline size): rendering depends on
  the device's Urdu/Arabic font. Headless Chromium shapes it
  correctly with Noto Naskh Arabic; a device with no Arabic font
  would show fallback boxes — UNVERIFIED on real phones.
- **RTL driving HUD** keeps its physical layout (steer left,
  pedals right) in Urdu; only chip text direction flips.
  Deliberate. Hub/garage/settings/HUD RTL layout verified
  headlessly in v1.8.0.
- **Gamepad menu navigation** is verified with a simulated
  Gamepad API only; real-controller feel remains UNVERIFIED
  (item 9).

## Extras scope, honestly (v1.7.0 Task H, unchanged in v1.8.0)

- **Sand ramp hop is visual only** (~0.85 m rise + pitch; speed,
  steering, collisions and hill-gluing never change; 40% in
  cockpit so the dash stays readable).
- **Hill Climber is a long-term feat** (~15–25 m ascent per km
  on hilly maps; 500 m cumulative ≈ 20–30 km of lifetime
  driving). The progress bar shows real metres climbed.
- **Aurora and plough spray are off on Low**; tumbleweeds cap at
  one crossing on Low. Everything else is pooled merged geometry.
- **Day/night is distance-based, not clock-based** (~7 km per
  full cycle; city never goes fully dark).
- **Second-profile leaderboard improvements were skipped**
  (stability first); the existing local leaderboard is unchanged.
