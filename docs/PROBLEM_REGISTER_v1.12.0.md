# Apex Cockpit — Problem Register v1.12.0

Audit date: 2026-12-16. Base version: v1.11.0 (live + installable apps).
Method: six parallel read-only audits (gameplay/physics, visuals/environments/vehicles/garage, UI/HUD/menus/Urdu, weather/world-events/audio, saves/progression/PWA/performance/code, headless runtime driving all 5 maps with 172 eye-checked screenshots). Every item carries evidence (file:line, screenshot, simulation or command output). Nothing fabricated.

## Honest count vs Waleed's "500 problems"

**749 audit items found** — more than 500. By severity: **15 critical, 216 major, 469 minor, 49 polish.**
By area: Gameplay 110 (GP), Visuals 182 (VS), UI/HUD/Urdu 180 (UI), Weather/World/Audio 112 (WD), Systems/Saves/Performance 106 (SY), Runtime-observed 59 (RT).
Plus 6 user-reported items from Waleed's phone play (UR, below). Total register entries: **755**.
Note: a small number of items overlap across areas (same root cause seen from two angles, e.g. lifetime-coin exploit GP-059 = SY-027); they are cross-referenced in fix reports rather than silently merged, so the unique-problem count is slightly lower than 755 but still well above 500.

## User-reported items (Waleed, itel A60s, 2026-12-16)

| ID | Sev | Title | Evidence | Fix plan |
|---|---|---|---|---|
| UR-001 | critical | Headache while playing, attributed to distorted graphics | Waleed report 2026-12-16 | Diagnose frame pacing/stutter, resolution scaling blur, aspect distortion, camera shake/FOV, brightness/flashing; fix + comfort toggle |
| UR-002 | critical | Notifications appear in front of screen blocking road/oncoming cars | Waleed report; UI-026/UI-126 related | Toasts/banners to top edge strip, smaller, semi-transparent, queued, quick auto-hide; verify 1612x720 + 844x390 |
| UR-003 | major | Lagging a little on phone | Waleed report; SY-075/RT metrics | Profile Low, kill stutter sources (allocations, streaming hitches, texture uploads, event spawns), stable frame time |
| UR-004 | major | Phone graphics must be fixed | Waleed report | Visual critical/major fixes verified at phone Low |
| UR-005 | major | Installed app must have same fixed graphics (parity) | Waleed report | Rebuild APK/exe/AppImage from v1.12.0, same keystore, version parity check |
| UR-006 | minor | Menus/icons are OK — do not redesign them | Waleed report | UI fixes limited to bugs/overlaps/readability; no menu/icon redesign |

## Fix status — FINAL (v1.12.0 released 2026-12-16)

Per-item status is recorded in the phase fix reports
(`work/v112/fix-phase1.md` gameplay+systems, `fix-phase2.md`
weather/world/audio + interactive features, `fix-phase3.md`
visuals/performance/headache, `fix-phase4.md` UI/notifications/Urdu,
`fix-phase5.md` minor/polish sweep + final QA + tally reconciliation,
`fix-phase6.md` release packaging) and summarised in
`docs/TEST_REPORT_v1.12.0.md`.

**Final tally (749 audit items): 517 fixed / 151 partial / 81
unfixed.** By fragment — GP 98/7/5 of 110; VS 74/93/15 of 182;
UI 149/17/14 of 180; WD 102/2/8 of 112; SY 68/4/34 of 106;
RT 26/28/5 of 59. User-reported: UR-001 headache partial (fixes
shipped, device verdict pending), UR-002 notifications fixed,
UR-003 lag partial (device FPS unverified), UR-004 phone graphics
partial, UR-005 installed-app parity fixed in Phase 6 (apps rebuilt
from v1.12.0, same keystore; on-device install unverified), UR-006
menus/icons respected throughout. SY-065 Android export/import bridge
completed in Phase 6 packaging (device unverified). SY-063 keystore
off-machine backup remains open (parent/user). Every other
partial/unfixed critical/major and the grouped minor/polish skips are
listed with reasons in `docs/TEST_REPORT_v1.12.0.md` — no silent
drops. The audit fragments below are the original read-only findings
against v1.11.0 and are kept unchanged as evidence.

---

# Apex Cockpit v1.11.0 — Gameplay / Physics / Controls / Hills / Traffic / Collision / Scoring / Modes audit (READ-ONLY)

Scope read: `main.js` (update loop 13971–14755, input 8765–9055, traffic 7800–7860 + 14300–14495, modes 13007–13645, scoring/economy 9853–9946, 10008–10152, 11184–11377, 12061–12240), `js/hills.js`, `js/kids.js`, `js/world-events.js` (difficulty), `js/weather.js` (grip/brake defs), `data/missions.js`, `data/progression.js`, `data/cars.js`, `data/quests.js`, `data/spin.js`, `data/achievements.js`, `data/maps.js`. No game code modified.

Node simulations run (evidence cited as "sim"): hill slope/curvature/visibility over 20 km × 3 seeds × 5 maps; per-car 0–100, braking distances, lane-change time; mission average-speed requirements; checkpoint timing; coin/XP economy rates.

Severity: **critical** = a control/mode is broken or a run can be ruined unfairly; **major** = frequent unfairness, exploit, or misleading promise; **minor** = feel/balance/edge case; **polish** = consistency/clarity. Effort S/M/L; risk = regression risk of the fix (saves/`window.__game` hooks must keep working; sandstorm untouched by all fixes below).

Verified-good (not items): fixed 1/60 timestep with debt cap (14780–14820); hill slope bound ≤7.24° worst map, observed ≤7.1°, crest roof-visibility ≥65 m cockpit / ≥80 m chase in sim (better than the 55–60 m comment in hills.js:14–17); city exactly flat; analytic slope; segment bend 4 m facets ≈7 mm sagitta; collision window (≈8.6 m) > max per-step relative travel (≈2 m at stacked top speed) so no tunnelling; spawn same-lane/cross-lane/parked guards exist (7800–7845); following-cap pre-pass folds multipliers in (14333–14380).

## A. Physics & controls

| ID | Sev | Title | Evidence | Player impact | Fix plan | Risk/Effort |
|---|---|---|---|---|---|---|
| GP-001 | critical | Gamepad steering does nothing | pollGamepad sets `input.steer=ax` (main.js:8917) but update only reads it `if (input.wheelActive)` (13998); gamepad never sets wheelActive; D-pad steer claimed in comment 8915, not coded | Controller players can accelerate/brake but cannot steer — run-ending | Add `input.padSteer` read in update steer chain; D-pad ±1; clear on disconnect | Low / S |
| GP-002 | major | Gamepad polled every 120 ms, shared input fields | `setInterval(pollGamepad,120)` (8924); writes `input.gas/brake` (8918–8919) overwriting touch pedals; early return on disconnect (8871) leaves gas/brake stuck on | Up to 120 ms input lag (≈8 m at 245 km/h); stuck throttle after unplug; touch+pad fight | Poll in frame loop; separate pad fields OR-merged in update; clear on disconnect | Low / S |
| GP-003 | major | Steering sensitivity applied twice on touch wheel | Wheel move multiplies by sensitivity (8984, 8987), update multiplies again (14000): effective sensitivity² (0.25×–4× over the 0.5–2.0 slider, index.html:434) | Slider feels broken at extremes; 2.0 = instant full lock from 34° rim turn | Apply once (in update only) | Low / S |
| GP-004 | major | Tilt steering: calibration is a no-op, never releases, no iOS permission | Calibrate only nulls `tiltGamma0` (16596); zero is captured on first event *while playing* (9050–9053) wherever phone is; `wheelActive=true` never cleared, so lane assist permanently disabled and last tilt value sticks if events stop; no `DeviceOrientationEvent.requestPermission` anywhere (grep: 0 hits) | Tilt steers from a random zero, can stick at lock; dead on iOS Safari | Capture gamma in settings for calibrate; timestamp events, release after 300 ms silence; request permission on toggle | Med / M |
| GP-005 | major | Held keys repeat-trigger pause/camera/restart/nitro/honk | keydown handler (8926–8945) never checks `e.repeat` | Holding pause/camera key flickers state many times/sec; restart key can restart repeatedly | `if (e.repeat) return` for edge actions (keep keys.add) | Low / S |
| GP-006 | minor | No steering dead zone / analogue curve on keyboard & buttons; binary full lock | steerTarget ±1 (13996–13997), lerp rate 5·handling (14025); sim lane change 0.48–0.72 s, 13–20 m at 100 km/h, 33–49 m at 245 km/h | Twitchy at speed for kids; small corrections overshoot | Speed-sensitive steer cap or expo curve above ~120 km/h | Med / M |
| GP-007 | minor | Lateral speed independent of road speed above 43 km/h | `latSpeed=8.2·handling·…·clamp(speedMs/12,0,1)` (14077): full lateral speed from 43 km/h to 288 km/h | Same lane-change time at 245 as at 50 km/h — reaction distance, not control, is the only difficulty; unrealistic | Scale latSpeed mildly with speed, cap steer at very high speed | Med / S |
| GP-008 | minor | Cannot steer at standstill / pre-steer before launch | latSpeed ∝ clamp(speedMs/12) (14077) = 0 at 0 km/h; tutorial step 1 asks to steer before gas (10001) | Wheel turns, car doesn't move — confusing first minute | Allow small lateral creep or reorder tutorial (gas first) | Low / S |
| GP-009 | minor | Handling stat double-counted | handling scales both steer lerp (14024–14025) and latSpeed (14077); upgrades +4%/level (cars.js:187) compound both | Handling upgrades ~2× advertised effect; Titan (0.85) doubly sluggish | Apply to one term, retune | Med / S |
| GP-010 | minor | Instant speed clamp cuts (nitro/boost/surface/speed-limit expiry) | `speedMs=min(topMsEff,…)` every frame (14064); topMsEff stacks nitro 1.28 × boost 1.15 × downhill ≤1.11 × surface (14040) | Speed teleports down when nitro ends or ice starts; stacked top = 245·1.175·1.28·1.15·1.11 ≈ 471 km/h theoretical | Decay toward topMsEff at limited rate instead of hard clamp (keep hard cap only above, say, +15%) | Med / S |
| GP-011 | minor | Boost pad ignores surface/easy cap, then clamp eats it | Pad sets `speedMs=min(speed+6, topMs·1.15)` (14270) regardless of ice/easy 0.72; next frame 14064 clamps to topMsEff | Pad on ice/Easy gives ~nothing, or 1-frame speed spike | Cap pad result at current topMsEff (with BOOST factor) | Low / S |
| GP-012 | minor | Gas+brake simultaneously: engine fights brake | accel computed whenever gas (14051), decel whenever brake (14063), both applied (14064); autoAccel + brake = accel always on | Longer stops for auto-accel kids; brake feel inconsistent | Brake wins: accel=0 while brake held | Low / S |
| GP-013 | minor | Car rolls downhill from standstill with no input | gradeAccel up to ≈1.0 m/s² (13989) vs coast decel 0.9 (14063): net positive on steepest desert face; clamp only stops rollback | Parked car creeps away on a hill; checkpoint/mission clock running | Static friction: if speed≈0 and no gas, hold 0 unless slope > threshold with brake released deliberately | Low / S |
| GP-014 | minor | Braking is 1.2–1.9 g; coast-down is 838 m | braking 16–22 (cars.js) → sim 100–0 in 16–24 m, 1.2–1.75 s; coast decel 0.9+v·0.012 (14063) → sim 165→0 = 838 m/40 s | Brake is a magic stop button (kills speed missions' risk); lifting off barely slows — two inconsistent feels | Brake ~9–11 m/s², coast ~1.6+v·0.02, retest missions | Med / S |
| GP-015 | minor | Accel taper floor keeps pushing at/above top speed | `max(0.25, 1-speed/top)` (14051): at top speed still 25% accel, held only by clamp | Uphill at top speed: grade −1.0 vs accel floor ~1.5 — car never slows uphill at full throttle, hills feel flat at speed | Taper to 0 at top (allow downhill overspeed via grade only) | Low / S |
| GP-016 | minor | Listed 0–100 wrong once upgraded | carStats zeroTo100 = base/accMul (cars.js:209) but sim maxed Pocket 3.65 s vs listed 5.15 s; Storm 1.68 vs 2.30 (base cars sim-match listed ±0.05) | Garage understates upgraded cars by ~30–40% | Compute from sim formula or scale by accMul² approx; verify per car | Low / S |
| GP-017 | minor | Weight stat is display-only despite docs | cars.js:5–6 "weight slightly damps acceleration"; carStats:205 "base accel already accounts for weight" — weightKg never read in physics (grep) | Titan 2600 kg vs Pocket 650 kg feel no mass difference in braking/collision | Either wire weight into brake/accel slightly or fix docs/garage text | Low / S |
| GP-018 | minor | Offroad stat never reaches full grip; no upgrade path | surfaceFactor = g+(1−g)·offroad·0.5 (9888): Titan offroad 1.0 on ice = 0.70, not 1.0; no offroad upgrade track (cars.js:182–189) despite comment 9885 | Titan's identity ("unstoppable off-road") under-delivered; ice top sim 157 vs Pocket 129 | Raise blend to 0.75 or add tires→offroad component | Low / S |
| GP-019 | minor | Handbrake doesn't brake | handbrakeHeld only gates drift score/slide (14124–14133); no decel term anywhere | Shift/DRIFT is a score button, not a brake; kids expecting slow-down get slide-wide | Add modest decel while handbrake held | Low / S |
| GP-020 | minor | Drift is farmable, no risk except crash | Score = kmh·dt·0.6 (14128), bank on release 50 pts=1 coin (10029–10037); sim ≈72 coins/min weaving at 100 km/h, also in Free Drive | Economy leak; drift anywhere, even straight-ish weave | Require sustained steer + speed loss (GP-019), cap bank per drift | Low / S |
| GP-021 | minor | Lane assist fights crosswind & parked-car avoidance | Assist targets nearest lane centre ±0.4 (14009–14013) whenever no input, incl. city outer lane where parked cars sit (GP-042) and during sandstorm crosswind (14080–14082) | Assist steers *into* parked cars; constant correction fight in storm | Suppress assist when parked car ahead in target lane / during crosswind | Med / M |
| GP-022 | minor | Multi-touch pedals/buttons have no pointer tracking | bindPedal/bindSteerBtn (9005–9033): any pointerup clears, even if second finger still holds; second wheel touch hijacks centre/start (8960–8975) | Two-thumb play: lifting one finger kills gas/steer unexpectedly | Track pointerId set per control | Low / S |
| GP-023 | minor | clearHeldInput leaves handbrake + visual states stuck | 9034–9039 clears keys/gas/brake/wheel/steerBtn but not `input.handbrake`, pedal/steer `on` classes | Alt-tab with DRIFT held → drift resumes on return; pedals look pressed | Clear handbrake + classes | Low / S |
| GP-024 | polish | Steering wheel rotor ≠ road-wheel angle ≠ steer value | Rotor ±135° (9002), front wheels −steer·0.42 rad ≈24° (14499), cockpit wheel −steer·0.55 rad ≈31.5° (14503) | Three different "locks" — cockpit wheel under-rotates vs touch wheel | Align cockpit wheel to ~±120° | Low / S |
| GP-025 | polish | Sensitivity also scales lane-assist & keyboard (clamped) inconsistently | 14000 multiplies everything then clamps: keyboard/buttons unaffected (already ±1), assist scaled, wheel squared (GP-003) | Slider does different things per device | Apply sensitivity only to analogue sources | Low / S |

## B. Hills, camera, surfaces

| ID | Sev | Title | Evidence | Player impact | Fix plan | Risk/Effort |
|---|---|---|---|---|---|---|
| GP-026 | major | Loose-surface grip ignores patch z-bounds | currentSurface checks only x within patchX0/X1 (9862); patch length 14–30 m, cz ±8 (5897, 5974, 6045) never stored/checked — grip + looseDist apply for the whole 40 m segment | Ice/sand grip starts up to ~13 m before the visible patch and ends after it; offroad missions count metres not on the patch | Store patchZ0/Z1, check player z within segment-local bounds | Low / S |
| GP-027 | minor | Patch chance spikes on slopes stack with difficulty | desert sandChance 0.35+patchAdd+0.30 if \|slope\|>0.07 (5894); snow ice 0.4+0.22 downhill (5972); stage5 patchAdd 0.08 | Up to ~73% of desert segments sandy on steep faces at stage 5 — near-continuous loose surface | Cap total chance ~0.55 | Low / S |
| GP-028 | minor | Hill grade uses pre-move slope, camera/car post-move | Physics slope sampled before treadmill move (13987–13989), refreshed after (14186–14187) — comment admits 1-frame-old | Negligible alone, but gradeAccel sign flips a frame late at crests | Sample at predicted hillDist+dz | Low / S |
| GP-029 | minor | No crest airborne/suspension: car glued, pitch lerped | carGroup.y = roadY exactly (14563); pitch lerp rate 5 (14509); ramp hop is visual-only (6974–6984) | At 165 km/h over crest (R≈285–440 m sim) car feels on rails; no lightness | Small vertical lag/spring on roadY for body only (not physics) | Med / M |
| GP-030 | minor | Chase camera vertical ease can bury/clip on descent into rise | y ease rate 7 (14592), ground clamp only +1.35 m above road at camera z (14595–14596); lookAt fixed −14 m (14597) | Camera dips toward road on sharp valley→rise; horizon pitch swings | Raise clamp to 1.6, lookAt distance scale with speed | Low / S |
| GP-031 | minor | Cockpit eye glued to roadY, lookAt x instant | Eye y = roadY+eye.y no lag (14574); lookAt G.x·0.85 un-eased while eye x eased (14572–14576) | Dash jitter on slope noise; yaw swim during lane changes | Ease lookAt x, tiny eye-y spring | Low / S |
| GP-032 | minor | FOV kick uses base topKmh, exceeds design under nitro/boost | targetFov 63.5+6.5·kmh/topKmh +3 nitro (14598–14599); kmh can exceed topKmh by 28%+ | FOV up to ~75° pre-aspect-adjust; reduceMotion cap 65 helps only if set | Clamp ratio to 1 | Low / S |
| GP-033 | minor | Traffic/coins/powerups pop in inside fog on clear maps | Spawn z −300…−340 (14313), coins −320 (14215), powerup/pad/gate −300; fog far desert 460, highway 450, snow 440 (maps.js) → spawn ~60% fogged, visible silhouette pop; Low fog cap 360 worse | Cars materialise ahead on desert/highway — fairness + realism | Spawn beyond fog far per map (≤−460) or fade/scale in; check pool spacing guards still hold | Med / M |
| GP-034 | minor | resetRun repopulates all 12 segments synchronously | resetHillsForRun loops populateSegment ×12 (9512), called from resetRun (13026) on every start/retry | Start-of-run hitch on itel A60s, worst in city (merged clutter rebuild) | Stagger populate over frames behind countdown, or reuse when map/seed unchanged | Med / M |
| GP-035 | minor | Hill seed random per run (non-daily) — same mission, different hills | resetHillsForRun: Math.random seed unless daily (9506–9508) | Mission/time-trial difficulty varies run to run; PBs not comparable | Seed hills from map+mode (daily keeps date seed) | Low / S |
| GP-036 | polish | Hill chip threshold hides most grades | Chip only if \|slope\|>0.035 (14661); sim typical slopes well under max 0.12 | Player rarely sees uphill/downhill indicator the system was built for | Threshold 0.025 with hysteresis | Low / S |
| GP-037 | polish | Crest signs: max one per segment, placement vs actual crest | addCrestSign ~45 m before crest, one per 40 m segment (5410–5434) | Some blind crests unsigned when two fall in one segment | Allow sign in previous segment / two per segment | Low / S |
| GP-038 | minor | Weather grip replaces surface kind at intensity>0.5 abruptly | currentSurface returns wx kind when intensity>0.5 else road kind, grip blended (9875–9878); skid/spray/sound key off kind | Effects/sound flip mid-ramp though grip is smooth | Key effects off blended grip, not kind flip | Low / S |
| GP-039 | minor | Ice brake factor and fog brake factor don't stack (min, not product) | wxBrake = min(weather, ice?0.55:1) (14060–14061); sim ice 100–0 = 52.5 m either way | Fog bank on ice no worse than ice alone — warning text overpromises danger | Multiply with floor 0.35 | Low / S |
| GP-040 | polish | Sandstorm crosswind is constant-direction, no gusting | crosswindLanePerSec flat 0.15 lane/s (weather.js:90), applied 14080–14082 | Predictable lean, not storm feel (look must stay untouched — physics only) | Sine-gust the push ±50% | Low / S |

## C. Traffic & collision

| ID | Sev | Title | Evidence | Player impact | Fix plan | Risk/Effort |
|---|---|---|---|---|---|---|
| GP-041 | major | Traffic ahead of a slow/stopped player never despawns | Removal only at z>30 (14460); t.z += (player−traffic)·dt (14392): stopped player → traffic drives to −∞ , slots stay active, maxTraffic blocks new spawns (14312–14313) | Stop for 30 s (or drive slowly in Free Drive/mission) and the road empties permanently until you catch cars kilometres ahead | Despawn/recycle at z<−420 | Low / S |
| GP-042 | major | Parked cars overlap the outer lanes | Parked x=±4.9, halfWidth≈0.93 (7787, 7791); player at lane ±3.5, halfWidth 1.04–1.18 → dx 1.4 < 1.97–2.11 collision threshold (14469): driving centred in outer lane crashes | City outer lanes are periodically blocked walls; coins/powerups spawning there (14215, 6514) lure kids into parked cars | Move parked to ±5.6 (kerb) or shrink collision halfWidth; keep visual overlap honest | Med / S |
| GP-043 | major | Outer-lane traffic visually overlaps parked cars | Traffic lane ±3.5±0.3 (7853) vs parked ±4.9 (7787): bodies overlap ~0.6 m; following-cap parked freeze only applies to centre lane (14369–14376) | Traffic drives *through* parked cars in city — breaks realism/fairness read | With GP-042 move, overlap disappears; else freeze outer traffic too | Med / S |
| GP-044 | major | Three-lane walls can still form from convergence | Spawn stagger 45 m (7821) but cross-lane cap only below 20 m gap (14366): cars converge to 20 m stagger; at 165 vs 45 km/h closing 33 m/s, 20 m = 0.6 s between lane choices; bus halfLen 5.25 (7616) eats gap | Occasional near-unavoidable slalom at speed, esp. Convoy (7–8 cars) | Raise cross-lane cap distance to 28 m; cap convoy at 7 incl. stage bonus | Med / M |
| GP-045 | minor | Near-miss awarded for centred pass beside a bus/ambulance | Band gap<2.5 (14419); bus halfWidth 1.25 → threshold 2.3, adjacent-lane centre gap 3.5… but player at lane edge x=2.2 vs bus 3.5: gap 1.3 <2.3 = crash; centred adjacent pass gap 3.5 no award — award zone is the squeeze between, incl. passes that visually overlap mirrors | Near-miss economy rewards dangerous squeezes beside wide vehicles; band width varies by vehicle | Band = threshold+0.15 … threshold+0.9 per vehicle | Low / S |
| GP-046 | minor | Near-miss only on exact z-crossing frame, speed of *player* only | prevZ<0→z≥0 (14412), G.kmh>60 (14419): passing at 59 km/h relative 50 = nothing; traffic overtaking player backwards = nothing | Inconsistent reward feel | Use relative speed >25 km/h and player >50 | Low / S |
| GP-047 | minor | Collision is pure AABB, no angle/speed forgiveness | 14443: overlap = crash at any closing speed, incl. 5 km/h touch in endless/mission/TT (Free Drive bump exists 14447–14455) | Gentle mirror tap ends a mission; kids punished like a head-on | Low closing speed (<15 km/h rel) = bump in all modes | Med / S |
| GP-048 | minor | Shield/repair absorb deletes traffic car (parked stays) | absorbed → t.active=false (14445); parked absorbed leaves car + invuln 2.5 s (14473) | Traffic vanishes in front of you; parked version can re-trigger after invuln if still overlapping | Slow player + push-through invuln for both, don't delete | Low / S |
| GP-049 | minor | Ghost/shield/repair/revive stack into many extra lives | Repair tokens accumulate unbounded (10114), shield 30 s (9925), ghost 6 s, revive after (11276); powerup every 180–320 m (14254), repair 1/7 of spawns (6509) | Long runs become near-unkillable; crash tension gone | Cap repair at 1 held; shield 15 s | Low / S |
| GP-050 | minor | Powerup/coin/pad/gate spawns ignore traffic & parked positions | spawnPowerup/pad/gate pick random lane (6497–6515), coin pattern random lane (6516–6532); only ramp checks traffic (6599) | Collectible inside a truck/parked car = crash bait | Reuse pickWorldFreeLane-style check at spawn z | Low / S |
| GP-051 | minor | Traffic speed independent of vehicle type & map | All types rnd(45,95) (7854) except plough 38–52: bike at 45, bus at 95, truck at 95 on snow | Unrealistic + unfair closing-speed variance | Per-type speed bands (bus/truck 45–70, bike 60–90…) | Low / S |
| GP-052 | minor | All GLB traffic scaled to same max footprint | scale=min(1.85/w, 4.3/l, 1.6/h) (7436): truck = sedan length | Trucks read as cars; collision identical — variety is cosmetic only | Per-type target lengths (truck 6.5 m…) with fairness re-check | Med / M |
| GP-053 | minor | Spawn timer is time-based, not distance-based | trafficTimer seconds (14305–14318): at 30 km/h same spawn rate as 200 km/h (until maxActive) | Slow driving = dense wall ahead; fast driving = sparse | Scale interval by speed (distance-based spawn) | Low / S |
| GP-054 | minor | Stage traffic-speed multiplier applies instantly to existing cars | rampAll folded into _effSpeed each frame (14343–14358), blended over stage blend distance only | Cars visibly accelerate when stage rises | Per-car speed fixed at spawn | Low / S |
| GP-055 | polish | Traffic pitch 0.92×slope, player 0.92×slope, actors 0.9× | 14394, 14508, 10858 | Slight float/sink mismatch on crests vs road bend | Use 1.0 with wheelbase averaging | Low / S |
| GP-056 | minor | Roadworks barrier/digger have no collision | Cones soft-tip (10915–10924); barrier actor placed (10840) with no collision path in updateWorldActors | Drive through barrier/digger — teaches wrong lesson, looks broken | Soft bump like cones (slow + popup), never crash | Low / S |
| GP-057 | minor | World-event free lane can be stale by arrival | pickWorldFreeLane checked at event start z (10286–10298, 10999–11001); traffic keeps moving during 2.5 s warning + approach; convoy rechecks, coin-trail/bonus-lane don't | "Free lane" coin trail can lead into a car that moved there | Recheck at effect start; move trail or cancel | Med / M |
| GP-058 | polish | rewardCoins applies difficulty multiplier to coin *count* | rewardCoins(8) → up to 10 coins (10299–10302, 11007) each worth 4 (×2 x2, ×2 coinrush) | Stage-5 coin trail worth up to 160 wallet coins — economy spike invisible to player | Apply multiplier to value, show it | Low / S |

## D. Scoring, economy, progression

| ID | Sev | Title | Evidence | Player impact | Fix plan | Risk/Effort |
|---|---|---|---|---|---|---|
| GP-059 | major | Lifetime-coin meter counts coins never banked (failed missions, bumps) | earnRunCoins raises totalCoinsEarned immediately (12203–12210); missionFailed zeroes G.coins (13208) but meter stays; Free Drive bump subtracts G.coins (14451) not meter | Farm failed missions to unlock cars free; "lifetime earned" is not earned | Credit meter at bank time, or debit on fail/bump | Med / M |
| GP-060 | major | Quitting a mission counts as completing it for quests/XP | quitToMenu → finishRunRewards + awardRunXp (13640–13642); questProgress 'missions' if G.mission (11335), XP +30 mission bonus if G.mission (11317) — no completion check | Start mission, quit instantly: quest + XP farm | Gate on actual completion flag | Low / S |
| GP-061 | minor | Best-distance records polluted across modes; mission completion doesn't record | gameOver/quit update save.best+bestByMap for any mode (13599–13601, 13643–13647); missionComplete/timeTrialComplete don't (13182–13229) | Endless leaderboard best may come from Free Drive/quit; mission PB invisible | Record per-mode bests; update on all completions | Med / M |
| GP-062 | minor | Results breakdown rows don't sum to total | breakdownRowsHTML: pickups ×4 flat (13354) ignores x2/coinrush/gates/drift/storm/class bonus; "Best combo" is lifetime (13356) not run | Kids/parents can't reconcile coins; looks like missing coins | Track per-source run counters, show real rows | Low / M |
| GP-063 | minor | Score double-weights near-misses | score = distance + coins·10 (14145); near-miss 25–125 coins = 250–1250 score vs 1/m distance | Score ≈ near-miss count, distance nearly irrelevant | Score = distance + pickups·10, near-miss flat 100 | Low / S |
| GP-064 | minor | Coin economy: unlock pacing vs upgrade sink mismatch | Sim: patterns every ~32 m, 5×4 coins → 135–385 coins/km at 20–60% collect; Metro 2,500 ≈ 7–19 km, Storm 25,000 ≈ 65–185 km; full upgrades one car = 48,000 (cars.js costs) | Cars unlock long before one car can be maxed; upgrades feel like the real grind, unadvertised | Rebalance: cheaper upgrades or pricier skip-ahead; show both goals | Med / M |
| GP-065 | minor | XP curve is a multi-hundred-hour wall | XP = dist/50 + nearMiss·10 (11317); sim 2 km run = 40 XP; L50 needs 63,700 (progression.js:6) ≈ 1,600 such runs; Road Pass tier 30 same XP (progression.js:85–88) | Levels/pass stall after ~L10 (2,250 XP ≈ 57 runs); rewards stop | Flatten curve after L15 or raise run XP | Med / S |
| GP-066 | minor | Duplicate cosmetic rewards pay nothing | grantReward dedupes paints/stickers/titles/wheels silently (kids.js:59–66); level cycle repeats paints (progression.js:63–70), spin can re-roll owned (kids.js:191–194) | Level-up/spin celebration, no actual reward | Convert duplicates to coins/gems | Low / S |
| GP-067 | minor | Spin is not daily; EV dominated by coin prizes | Spin earned every 500 m+ run, bank 3 (11350); odds 65% coins 100/250 (spin.js:10–11), EV ≈102 coins + cosmetics; crate also buyable 500 (12873) | "Daily spin" framing wrong; buying crate is −EV vs odds shown | Rename to run crate; price ≤150 or raise prizes | Low / S |
| GP-068 | minor | Weekly quests auto-complete from lifetime stats | questProgressMaps uses lifetime mapsDriven (11333, kids.js:151–157); topSpeed quest uses lifetime topSpeed (11338) | "Drive all 5 maps this week" / "Reach 150" done on first run every week if ever done before | Track weekly-window counters | Med / M |
| GP-069 | minor | Quest "collect 15 coins" counts pickups, not coins | finishRunRewards feeds G.coinsPicked (11329); quest text "Collect 15 coins" (quests.js:13) vs mission text clarified pickups (missions.js:8–9) | 15 pickups = 60 wallet coins; progress bar slower than text implies | Rename to "coin pickups" or count value | Low / S |
| GP-070 | minor | Revive reuses run bookkeeping guards | gameOver banks coins/XP/rewards/records (13592–13624), revive continues same run (11276–11287): second crash can't re-earn XP/quests/record (guards 11316, 11324, 9902), second leg distance missing from stats | Revived run's second half is reward-dead; stats undercount | Snapshot-and-continue: reset guards, record only final end | Med / M |
| GP-071 | minor | Revive doesn't clear parked cars/world actors; speed set 29 km/h in traffic | Revive clears traffic <40 m only (11281); parked/actors remain, invuln 3 s (11282) | Revive into parked car in city outer lane | Clear/ignore all hazards 40 m; centre the car | Low / S |
| GP-072 | minor | Daily streak/reward clock-gaming + streak-save token near-useless | dailyInfo from local date (12349–12359); touchStreak never resets (kids.js:163–178) so streak-save tokens (shop 200 coins, 12889) protect nothing | Token is a trap purchase for kids | Remove token from shop or make streak actually at risk (gentle) | Low / S |
| GP-073 | polish | Achievements: several are lifetime-grind with no progress agency | hill-climber 500 m ascent ≈20–30 km (achievements.js:96–99, KNOWN_ISSUES), mist-master 500 m no hard brake (87–90) | Fine as long-term, but progress bars must show metres (verify) | Show numeric progress on all | Low / S |
| GP-074 | minor | Class bonus +25% applies to all run coins incl. near-miss/distance | finishRunRewards: classBonus = 25% of G.coins (11361–11368) in Coin Rush, on top of doubled pickups (14230) | Epic/Legendary Coin Rush is the only rational farm; Starter players earn ~2.5× less | Bonus on pickups only | Low / S |
| GP-075 | polish | Nitro economy: 4 near-misses or 50 coins to fill, no partial use | nitroFill 25/near-miss (14422), 2/coin (14234); tryNitro requires 100 (10093) | Nitro rarely available for cautious kids — the ones who need help | Allow partial burn ≥50, scaled duration | Low / S |
| GP-076 | minor | Combo timer 4 s vs traffic spacing | comboTimer=4 (14425); spawn interval ~1.45 s mean but maxActive/despawn gaps often >4 s at moderate speed | Combo decays through no fault; x5 nearly unreachable except Convoy | Timer 6 s, pause while no traffic within 120 m | Low / S |
| GP-077 | polish | Distance coins 1/100 m invisible | Credited silently (14170–14176), only in breakdown row | Players don't learn driving itself pays | Small popup every 500 m | Low / S |
| GP-078 | minor | Skip-ahead price can be 1 coin at milestone edge | skipAheadCost = max(1, milestone−lifetime) (12199); wallet can exceed gap easily | Trivialises last step (by design per cars.js:14–18, but 1-coin car feels like a bug) | Floor at 10% of milestone | Low / S |

## E. Modes & missions

| ID | Sev | Title | Evidence | Player impact | Fix plan | Risk/Effort |
|---|---|---|---|---|---|---|
| GP-079 | major | Speed missions impossible under Easy/speed-limit (and some cars) | Targets 120/130/140/150 (missions.js:28,42,78,88); Easy cap 0.72×top (14040): Pocket 119, Titan 133, Metro 140 — city-5/desert-5/forest-5/highway-2 unreachable; no warning at mission start | Kids on Easy (the recommended mode after crashes, 11274) can never finish mission chains — sequential unlock (missions.js:124–131) blocks whole map | Warn/disable assists for speed missions, or scale target to cap | Low / S |
| GP-080 | major | Daily Challenge is not the same road for everyone | Only hills/weather/world seeded by date (9484, 9506, 10247); traffic/coins/patches/scenery use Math.random (257 calls in main.js); map = player's currentMap (12833), mode encoded 'endless' | "Same road for everyone today" (12857) is false; bests not comparable | Seed a run RNG for spawns/patches, fix daily map by date; or reword honestly | High / L |
| GP-081 | major | Friend seed codes do nothing | btn-seed encodes best·7+12345 (16578), not the road seed; apply only setMap + toast "same road as your friend" (16579–16585); no seed stored for resetRun | Sharing feature is fake — trust issue | Wire seed into hills/weather/world/spawn RNG or remove claim | High / L |
| GP-082 | minor | No countdown / rolling start in any mode; clocks run from 0 km/h | startRun/startMode/startMission setState('playing') immediately (13062, 13092, 13145); runTime/timeLeft tick in update (14153–14154) | Timed/TT/checkpoint lose ~3–5 s accelerating; first-input fumble punished | 3-2-1 countdown with controls live, clock starts at GO | Med / M |
| GP-083 | minor | Checkpoint Rush is far too easy; final checkpoint grants time then completes | Sim Pocket flat: 2 km in 50.2 s vs budget 60+45=105 s; checkModeProgress grants +15 s at 2000 m before complete check (13408–13416) | No tension; "+15 s" popup on finish line | Budget 45+10/checkpoint; check finish first | Low / S |
| GP-084 | minor | Endless/Daily/Convoy/CoinRush HUD implies 5 km finish that doesn't exist | HUD "x / 5.0 km" + progress bar (14713–14724), modeProgressFrac /5000 (13120); no completion at 5 km in checkModeProgress (13391–13420) | Kids expect a finish/win at 5 km, get nothing | Celebrate 5 km milestone or remove denominator | Low / S |
| GP-085 | minor | Time Trial has full endless traffic | maxTraffic default 5 (14306) incl. timetrial; difficulty cap stage 4 only (world-events.js:205) | PBs are traffic-luck, not driving; crash = fail (14457) | TT traffic 3 max, wider stagger | Low / S |
| GP-086 | minor | Mission best time recorded for non-timed missions, shown only for timed | missionComplete stores best=runTime always (13190, 13194); refreshMissions shows best only if timed (13477) | Dead data; replay incentive missing for coins/nearmiss missions | Store/show best per type (fewest coins? fastest) | Low / S |
| GP-087 | minor | Failed mission/TT/checkpoint grants nothing — including XP/quests | showResult done=false skips finishRunRewards/awardRunXp (13273); recordRunEnd still counts run (13209) | A 2.9 km snow-5 crash earns zero progression — harsh for kids, encourages quit-farm (GP-060) instead | Grant XP/quest progress on fail, coins still lost | Med / S |
| GP-088 | minor | Ghost loads wrong mode / not at all; ghost motion math is wrong | loadGhostForRun before G.mode set in startRun (13083 vs 13090); startMission/TT/free never call it; sampling every 0.5 s (14047) but index = distance/25 (13247) and ghostDist ∝ idx/len (13249) | Ghost shows previous mode's path or none; ghost speed/position doesn't match recorded run | Load after mode set in all starts; sample by distance (every 10 m), place by distance | Med / M |
| GP-089 | minor | Ghost is a translucent box, not a car | BoxGeometry 2×1.2×4 cyan (13236–13238) | Cartoon placeholder in a realism-mandated game | Clone player car, transparent material | Low / M |
| GP-090 | minor | Free Drive still punishes: −5 coins/bump, weather/world hazards visual-only inconsistently | Bump −5 (14450–14453); wxBrake=1 (14060) but surface grip still applies (9853–9880, freedrive only exempts weather surface); drift grip exempt (10974) | "Relax, no pressure" (12732) still costs coins and ice still slides | No coin loss in Free Drive; state grip rules in mode desc | Low / S |
| GP-091 | minor | Convoy Dodge guarantee weaker than advertised | "one lane always open" (12736) but regular spawns + stage bonus maxTraffic 7 (14306–14312) use generic guards (GP-044); convoy event trucks pair correctly (11028–11033) | Mode promise broken by ambient traffic | Convoy: ambient spawns respect event free lane | Med / M |
| GP-092 | minor | Difficulty resets every run, ignores car/skill | difficultyAt(G.distance) stages 0/800/2000/4000/7000 m (world-events.js:195–201); Storm vs Pocket same traffic | First 800 m always sleepy for veterans; Storm at stage 5 closing speeds brutal (sim 288 vs 45: 85 m in 1.26 s) | Start stage from best distance/car class, cap closing speed | Med / M |
| GP-093 | polish | Mission rewards flat vs effort | Rewards 100–400 (missions.js) vs coin income 135–385/km sim: highway-3 4 km reward 400 ≈ run coins alone | Missions feel unrewarding next to Coin Rush farming | Scale rewards ×1.5–2, first-time only stays | Low / S |
| GP-094 | minor | Offroad missions depend on patch RNG | desert-2 200 m sand (missions.js:34): patch chance ~0.35–0.73/segment (GP-026/027), x-band must match | Mission length varies 2–3× by luck | Guarantee patch cadence in offroad missions | Med / M |
| GP-095 | polish | Pause screen mode name wrong for new modes | modeName map lacks checkpoint/daily/convoy/coinrush → "Endless Drive" (12655) | Confusing pause info | Use HUD_MODE_NAMES (14757) | Low / S |

## F. Pause, game-over, flow, performance-in-play

| ID | Sev | Title | Evidence | Player impact | Fix plan | Risk/Effort |
|---|---|---|---|---|---|---|
| GP-096 | major | Pause → Settings: simulation keeps running | stepOnce skips update only when state='paused' (14781–14784); settings-from-pause sets state='settings' (13701), update() runs: car coasts, traffic moves (14387), nitro/PU/combo timers tick (14043–14049, 14178) | Return to a slower car, moved traffic, expired powerups — pause is not pause | Treat settings-with-return-paused as paused in stepOnce | Low / S |
| GP-097 | major | No auto-pause on tab hide / blur / rotate to portrait | visibilitychange only clears input + persist (9041, 9046); frame() freezes via rAF (14794) but resumes instantly at speed; driveGate only at start (11520–11526), rotating mid-run keeps playing in portrait | Phone call/notification → return at 165 km/h with no hands on controls = crash | Auto-pause on hidden/blur/portrait during play | Low / S |
| GP-098 | minor | Engine/weather audio not silenced by pause explicitly | updateAudio only called from update() (14750), which pause skips; oscillators keep last gain target (9301–9315) | Engine drone continues over pause menu (browser-dependent) | setTargetAtTime gains to 0 in togglePause/setState | Low / S |
| GP-099 | minor | setTimeout UI (tutorial, level-up, captions) runs during pause | startTutorial setTimeout 400 (13084), showLevelUp 600 (13273), caption 2200 (10019) | Tutorial can start while paused/after quit; level-up pops over pause | Gate timers on state, or clear on pause | Low / S |
| GP-100 | minor | Crash → game-over instantly, no slow-mo/impact beat; car coasts behind panel | gameOver() immediate setState (13622); update continues coasting (playing=false paths) | Abrupt for kids; revive decision while world still moving behind panel | 0.8 s slow-mo crash beat before panel (reduceMotion: instant) | Med / M |
| GP-101 | minor | Retry from game-over (btn-retry) always starts Endless | `$('btn-retry').onclick = startRun` (13631) vs btn-restart retryLastRun (13632); restart key uses retryLastRun (8933) | Daily/Convoy/CoinRush crash → RETRY silently changes mode | btn-retry → retryLastRun | Low / S |
| GP-102 | minor | Consecutive-crash Easy offer never resets on success | consecutiveCrashes++ on gameOver (13587), reset nowhere (grep: only ++/read/hook) | Two crashes ever (even weeks apart, session) → Easy offer forever | Reset on 1 km clean run / mode complete | Low / S |
| GP-103 | minor | Tutorial step 6 (nitro) near-impossible in first run; step order steer→gas | Nitro needs 100 charge = 4 near-misses (GP-075); tutorial check totalNitroUses>0 (10006) else stuck until skip (index.html:68) | First-run tutorial cannot complete as designed | Grant full nitro at step 6; gas before steer | Low / S |
| GP-104 | minor | Break reminder counts only playing minutes, shows after run | playMinutesAcc += dt/60 while playing (14050), shown at run end if ≥30 (11372–11377) | Fine, but a single 35-min Free Drive never interrupts — by design? document | Keep; note in settings text | Low / S |
| GP-105 | minor | Per-frame allocations in update hot path | traffic pre-pass sort each frame (14333–14335, small n), HUD template strings when changed (14681–14724), roost style object spread per particle (14118) | GC hitches on itel A60s Low at 60 steps/s sim | Hoist style objects; HUD already change-gated — verify with profiler | Med / M |
| GP-106 | minor | checkAchievements every 30 frames rebuilds context | 14748: `++G.frame % 30` → buildAchievementContext (12239+) allocates | Periodic hitch; achievements also checked at run end | Every 120 frames or on counter change | Low / S |
| GP-107 | polish | Replay buffer samples x/kmh only, "replay" is stats + PNG | REPLAY_BUF {t,dist,kmh,x} (14156), showReplay text only (13569–13580) | "Highlight replay" oversells a stat line | Rename to run summary or animate ghost path | Low / M |
| GP-108 | minor | AUTO autopilot can crash / counts as input for assist | autoDrive dodges by lane rounding (13953–13970), autoGas set true; noSteerInput excludes AUTO (14022) | Demo/screenshot mode only — but if shipped reachable, unfair | Keep behind param; document | Low / S |
| GP-109 | polish | Speedometer bar % of base topKmh, overflows under nitro | barPct kmh/topKmh clamp 100 (14654) | Bar pegged during nitro/boost — no headroom read | Scale to effective top | Low / S |
| GP-110 | polish | fmtTime / HUD timer for timed missions counts down runTime incl. pause-excluded time correctly, but checkpoint HUD shows cpCount/4 before final grant | 14705, 14691; GP-083 grant order | Minor display inconsistency at finish | With GP-083 fix | Low / S |

## Counts

110 items: critical 1, major 16, minor 78, polish 15.


---

# Apex Cockpit v1.11.0 — Visuals / Environments / Maps / Lighting / Vehicles / Garage audit (fragment)

Read-only audit. Evidence: `main.js`/`data/*.js`/`js/*.js` line refs, asset inspection
(GLB census, WebP sizes), and `work/v111/shots-after/*.png` (phone Low 1612×720,
desktop High/Ultra 1920×1080). Prior docs read: `docs/GRAPHICS_AUDIT_v1.11.0.md`,
`docs/KNOWN_ISSUES.md`, phase docs 2–5 — items below are residual/new after v1.11,
not re-reports of fixed v1.10 items. Desert sandstorm visuals: excluded (perfect,
untouched per owner). Severity: critical = breaks realistic identity on the entry
phone (Low+Auto) or a hero surface; major = clearly toy/flat/blurry at normal
viewing; minor = noticeable on inspection; polish = refinement. Effort/risk S/M/L.

## A. Global rendering, lighting, atmosphere, LOD

| ID | Sev | Title | Evidence | Player impact | Fix plan | Effort |
|---|---|---|---|---|---|---|
| VS-001 | major | Low has zero MSAA — stair-stepped car, wires, rails, signs | `msaaSamples` main.js:11614 (low→0); phone-low-*.png car edges/wires | Hero car looks pixelated/blocky on itel, the exact complaint class | Cheap FXAA-style pass on Low funded by particle trim, or 2× MSAA with DPR cap trade measured on device; sharpen via resScale floor first | M |
| VS-002 | major | Low has no shadow map; only elliptical contact blobs | QUALITY_PROFILE main.js:11599 shadowSize 0; contactInst main.js:7913; phone-low-city/desert | Trees/props/traffic sit on flat ground, no cast direction/length, scene reads pasted-on | Directional stretched blob decals per object class (already offset), darker core + soft tail; fake building/tree long shadows baked per segment | M |
| VS-003 | major | Contact blobs are uniform ellipses, same softness for car/tree/building | syncContactShadows main.js:7927, recordContactBlob 5106 | Shadow shape never matches object; visible as dark ovals in snow/desert | Per-class blob textures (canopy, vehicle, building) in same instanced draw via atlas UV | M |
| VS-004 | major | Low loses bloom+grade together; neon/LED/lamps go flat vs Medium | applyGraphics main.js:11870-11876; LOW_GRADE 219 only exposure/sun/hemi | Low city night/dusk much duller than screenshots/previews | Bake saturation/contrast into per-map light/fog colours for Low; emissive intensity lift on Low for neon/LED only | S |
| VS-005 | minor | Medium on coarse+small phone also gets 0 MSAA | main.js:11616 | Medium barely sharper than Low; preset ladder feels broken | Give Medium 2× MSAA and pay with bloom resolution/particles | S |
| VS-006 | minor | Ultra ≈ High: no extra geometry, texture, or scatter | QUALITY_PROFILE 11599-11602; vegDetail 1971 (high=ultra=2) | PC showcase preset under-delivers; desk-ultra vs desk-high near-identical | Ultra: denser scatter, landmark detail, facade atlas 4096 already, planar garage reflection trial, shadow 2048→larger extent quality | M |
| VS-007 | major | Mobile texture cap 1024 applies at every preset incl. Ultra on phone | textureCapPx main.js:87, canvasTex 251-270 | Facades/signs/terrain blurry even if player picks High/Ultra | Cap by chosen preset (Low 1024, Med 1536, High+ 2048) with memory guard | M |
| VS-008 | minor | Anisotropy 4 on mobile blurs road/facades at glancing angle | anisotropyCap main.js:93 | Lane markings/shopfronts smear ahead | Raise road/facade anisotropy to 8 (cheap, narrow surfaces only) | S |
| VS-009 | major | DRS can soften whole frame to ~0.89× CSS px and oscillate | dynSample main.js:11633, floor 0.85 | Periodic blur/sharpen pumping reads as quality flicker | Hysteresis + slower steps; protect car-region sharpness via higher floor funded elsewhere | M |
| VS-010 | major | Shadow camera only ±50/60/75 m; beyond it Med+ props float | QUALITY_PROFILE 11600-11602; sun target z=-32 main.js:14516 | Visible shadow boundary down-road, far trees ungrounded | Fade contact blobs in beyond shadow extent (already exist — raise strength with distance) | S |
| VS-011 | minor | Shadow texel ~6 cm (2048 over 120 m) — mushy, acne-prone | main.js:240-243, bias 11882-11883 | Soft blobby shadows, peter-panning at car wheels | Tighter extent ahead-only frustum; normalBias per map slope | M |
| VS-012 | major | Sun direction fixed per map; day/night dims but sun never moves/sets | SUN_DIR main.js:235; applyWeatherVisuals 9616+ scales intensity only | Night shadows point same way as noon; no sunset progression | Rotate SUN_DIR with tod, move shadow camera; keep city dusk anchor | M |
| VS-013 | major | IBL environment is static daytime sky; night/weather paint still reflects day | buildEnvironment main.js:1447, rebuilt on map switch only | Car glass/paint glow wrong at night, in fog/rain | Rebuild/lerp env at tod thresholds (dusk/night variants cached) | M |
| VS-014 | major | Landmark fog scaled to 26% — landmarks too dark/clear vs fogged terrain | landmarkMat main.js:2737-2746 | Mountains/mesas cut out against hazed ground, depth cue broken (desk-high-highway beige slabs) | Per-map fog factor + colour lift toward horizon; match far-ground haze | S |
| VS-015 | minor | Sky cirrus is regular sine bands; gradient bands on 8-bit panels | skyMat main.js:1245-1270 | Artificial streaks, visible band steps in city/forest sky | Noise-based cirrus in shader; stronger dither | S |
| VS-016 | major | All 20 clouds share one puff texture, flat planes, drift is texture scroll | cloudTex/cloudMat main.js:1367-1422 | Same cloud repeated, no volume/parallax; phone-low-desert smears | 3-variant atlas + per-plane UV offset/scale; slow positional drift | M |
| VS-017 | minor | Triple sun: sky disc + additive glow sprite + env disc stack | main.js:1272, 1428, 1478 | Halo blob at horizon, esp. city/desert | Single source; sprite only when disc occluded logic needs it | S |
| VS-018 | minor | No real AO; corners/undersides rely on vertex gradients | vertMat main.js:1942; KNOWN_ISSUES #17 | Props/buildings lack grounding depth | Baked AO decals at bases (extend contact system), darker underside vertex paint | M |
| VS-019 | major | One grain texture at one scale for every vertex-colour prop | vertMat map grainTex repeat[3,3] main.js:1909-1942; boxAt/cylAt UVs 1961-1963 | Grain huge on guardrail/landmark, invisible on small props; surfaces read same material | World-scale triplanar-ish UV bake in clutter merge, or 2-3 grain scales by bucket | M |
| VS-020 | major | One leaf-dapple texture for all foliage incl. pine cones | foliageMat main.js:1943; pineTierAt 2071 | Pines/broadleaf/bush share speckle; cone UV stretch at apex | Needle texture for conifers, leaf for broadleaf; fix cone UV density | M |
| VS-021 | minor | Stacked transparent decals (patch/crosswalk/skid/contact/puddle) with almost no polygonOffset | only puddle main.js:4547; patch y=0.02 renderOrder 1 (5024) | Z-fighting shimmer at glancing angle/distance | polygonOffset on all road decals, ordered offsets | S |
| VS-022 | major | Detail LOD drops small props abruptly at 72% fog via drawRange | updateSegmentVisibility main.js:6270-6296 | Props pop out downhill/in fog edge | Fade via fog-matched tint before drop, or move limit deeper + shrink detail | M |
| VS-023 | minor | Neon/signs/crosswalk vanish at 88% fog | main.js:6294-6295 lodFar | Signs blink out while building remains | Keep silhouette, drop only emissive/text detail | S |
| VS-024 | minor | City segment cull at fog+20 m can pop building silhouettes | main.js:6268 limit | Street wall ends abruptly in clear dusk | Extend city limit, rely on fog colour match | S |
| VS-025 | minor | Traffic detail trim vanishes at 90 m in one step | main.js:14406 | Mirrors/plates/arches pop on approach | Fade/scale trim or move to 130 m (few tris) | S |
| VS-026 | minor | Cockpit mirror 256×128, updated every 6th frame on Low | mirrorRT main.js:4156; QUALITY_PROFILE mirror:6 | Blurry, juddering rear view | 384×192 on Med+, interval 4 Low; temporal smoothing | S |
| VS-027 | minor | Ambient/burst particles are soft round Points orbs | js/effects.js:41,55; rainMat main.js:3834 | Snow/dust/leaves read as bubbles near camera | Smaller size, alphaTest, shape textures per type | S |
| VS-028 | major | No driver in any car (chase or cockpit) | GLB nodes Body/Wheels/Steering only (asset census); no driver mesh in main.js | Empty car breaks realism in garage/cockpit/close chase | Simple seated driver silhouette + hands on wheel, kid-safe, toggleable | L |
| VS-029 | minor | Vegetation never sways; banners/flags static geometry | makeBanner main.js:5310; no wind vertex anim anywhere | World feels frozen except traffic | Cheap vertex-shader sway for foliage bucket, gust by weather | M |
| VS-030 | minor | Water does not exist as material (oasis/pool are flat discs) | oasisGroup main.js:6609; puddleMat 4545 | No reflective water anywhere; puddles are grey ellipses | Animated normal-perturb puddle/oasis shader, env reflection | M |

## B. Sunset City

| ID | Sev | Title | Evidence | Player impact | Fix plan | Effort |
|---|---|---|---|---|---|---|
| VS-031 | critical | Near facades blurry/pixelated on Low (204×146 px cells) | facadeAtlasScale main.js:959-968; ensureFacadeAtlas 987-1004; phone-low-city.png | Buildings beside car are mush — biggest city realism break on itel | Near-segment full-res facade cells / fewer floors variants; raise mobile atlas to 2048 for city only with memory test | M |
| VS-032 | major | Low atlas stores 1 variant — only 30 facades, repetition obvious | main.js:996 variants=1 at scale≤0.25 | Same shopfront/window pattern repeats down street | Procedural tint/sign/awning variation per building to mask repeat | M |
| VS-033 | major | Same facade texture on all 4 building faces — shopfront wraps sides/back | facadeAtlasUV main.js:1077 (only roof differs); populateCity 5555 | Side walls have shop windows/doors; visible at cross streets/gaps | Side-face UV to plain window-row crop without shopfront | S |
| VS-034 | major | Facade aspect squash varies by floors (design 512×314–698 into fixed cell; frontage 12.5–17.5 m) | drawFacade main.js:700; atlas cell 950; populateCity 5495-5496 | Windows/doors stretched tall on 2-floor, squashed on 6-floor buildings | Cell height per floors or UV crop preserving texel aspect | M |
| VS-035 | major | Windows are flat painted rectangles, no depth/parallax/interior | drawFacade window rows main.js:747+; desk-high-city.png | Facades read as cartoon backdrop even on Ultra | Normal/bump from facade painter; recessed window geometry on near buildings only | M |
| VS-036 | major | Every shop has identical shelf/jar interior + OPEN door bay | drawFacade shopfront main.js:860-916 | Ground floor repeats identically both sides (desk-ultra-city) | 4 shop interior types (cafe/books/arcade/grocer) by shop name | M |
| VS-037 | minor | 3D awning is solid accent slab; painted valance stripes don't match | populateCity awning trimBox main.js:5583-5585 | Floating coloured slabs, no cloth/stripes/supports | Striped awning texture strip in atlas solids; support rods | S |
| VS-038 | minor | Balcony = slab + solid dark panel, randomly placed not under windows | main.js:5596-5603 (bz from -D/4,0,D/4) | Balconies float over blank wall, rail is a board | Align to window columns; railing bars texture/geometry | S |
| VS-039 | major | Back-row towers stretch 6-floor facade over 24–44 m | populateCity backRow main.js:5626-5645 | Giant windows/shopfronts on skyline towers | Repeat window rows via UV v-repeat crop; no shopfront | S |
| VS-040 | major | Skyline cylinder is flat cut-out, repeat×6, domes, fog:false | skylineTex main.js:1171 repeat[6,1]; skylineMesh 1298-1302 | Purple paper skyline at vanishing point (all city shots) | Fog-tint it, vary repeat, lower contrast, add parallax layer | S |
| VS-041 | minor | Distant skyline towers are facade boxes with antenna blocks | ensureCitySkyline main.js:1308-1365 | Boxy towers behind street wall | Setback/crown variety already partial; add lit crown variation | S |
| VS-042 | major | Street tree = dark faceted icosahedron blobs on stick | makeStreetTree main.js:3255; clusterAt 2027 (Icosahedron detail 0); desk-ultra-city right | Most cartoon object in city foreground | Alpha-card leaf clusters + finer lobes near road; lighter two-tone | M |
| VS-043 | minor | Palm fronds are alpha cards, trunk straight, no fruit/dead fronds | frondGeo/trunkGeo main.js:4780-4855; frondTex 1149 | Palms read flat from side, identical silhouettes | Curved trunk segments, frond droop variance, coconut cluster | M |
| VS-044 | minor | Lamp light pool is additive ellipse decal; glow is fixed plane | poolMat main.js:4699; lampPoolGeo/lampGlowGeo 4869-4871 | Pools float over curbs/props, glow doesn't billboard | Clip pool to road/sidewalk, sprite glow | S |
| VS-045 | minor | Neon wall signs DoubleSide — mirrored text from behind | NEON_ATLAS mat main.js:4757 side:DoubleSide | Reversed neon readable through/above buildings | FrontSide + backing box | S |
| VS-046 | minor | Billboard is flat plane, texture blurry on Low, frame thin boxes | billboardTex main.js:3667; populateCity 5728+ | Rooftop boards read as posters | Higher-res near billboards, slight emissive gradient | S |
| VS-047 | minor | Festival banner flat plane, no cloth sag/wave | makeBanner main.js:5310 | Rigid sign across road | Segmented plane with sine sag + sway | S |
| VS-048 | major | Overpass is slab deck + pillars, black underside, no girders/rail detail | makeOverpass main.js:3205; desk-high-highway top bar is deck underside | Concrete slab floats; camera can clip under it at spawn | Girder beams, parapet, underside AO/light bounce | M |
| VS-049 | major | Cross-street is 30×8 m plane with road texture stretched, no side buildings | populateCity crossCz main.js:5738-5740 | Side road ends in void/dark ground | Side-street facade fronts + far cap building | M |
| VS-050 | minor | Sidewalk utility cover repeats every 6.67 m in grid | sidewalkTex main.js:466 repeat[1,6] | Pattern spotting at speed | Offset/rotate tile variants per segment UV shift | S |
| VS-051 | minor | Curb alternating white/amber blocks repeat mechanically | curbTex main.js:649 repeat[10,1] | Toy kerb striping | Weathered concrete curb, paint only near crossings | S |
| VS-052 | minor | Sidewalk props (bench/bin/hydrant/newsstand/postbox/bus stop) primitive boxes/cylinders | makeBench…makeBusStop main.js:3297-3445 | Close props read toy-like beside realistic car | Bevel/round, material split (metal/wood/glass), scale check | M |
| VS-053 | major | Parked cars are low-poly Kenney models at curb, static wheels | addParkedCars main.js:7775; traffic GLBs ~2k tris | Parked row clashes with hero car quality | Restyle like traffic + contact blob + varied angle/colour | M |
| VS-054 | minor | City far ground is dark purple plane visible in gaps | farGroundMat main.js:1665; terrain hidden in city populateSegment 6320 | Void behind buildings at cross streets | City ground texture (asphalt/blocks) on far ground | S |
| VS-055 | major | City road foreground near-black purple, markings wash out | asphaltTex base #3e3833 main.js:432; ROAD_FINISH city 4635; desk-high-city | Road reads as dark carpet, car floats on it | Lift asphalt albedo, marking contrast, contact shadow strength | S |

## C. Desert Dunes

| ID | Sev | Title | Evidence | Player impact | Fix plan | Effort |
|---|---|---|---|---|---|---|
| VS-056 | major | Mesas are faceted ridges with regular horizontal strata bands | mesaParts main.js:2679; paintStrata 2007; desk-high-desert | Layer-cake mountains, flat facets | Vertical erosion streaks, strata thickness noise, finer stations | M |
| VS-057 | major | Near butte reads as stepped wedding-cake tiers | makeButte main.js:2441; phone-low-desert left | Toy pyramid beside road | Irregular tier radii/rotation, talus slope blend | M |
| VS-058 | minor | Dunes are smooth pale ellipsoids intersecting terrain with hard edge | makeDune main.js:2409; populateDesert 5912-5922 | Mounds pasted on flat sand | Crest ridge + windward/leeward shading, edge feather skirt | M |
| VS-059 | major | Terrain texture repeats in visible orange bands/stripes | terrainTexture main.js:1503; desk-high-desert shoulders | Striped desert floor | Larger-scale macro noise overlay, repeat break by vertex tint | M |
| VS-060 | minor | Cacti saturated toy green, symmetric arms, cone flower | makeCactus main.js:2153 | Cartoon cactus pop against realistic road | Desaturate, asymmetric arms, spine texture | S |
| VS-061 | minor | Agave leaves are 4-sided cones | makeAgave main.js:2236 | Spiky plastic plant | Flattened tapered leaf cards | S |
| VS-062 | major | Desert bushes render lush green blobs | makeBush main.js:2805; phone-low-desert green clusters | Wrong biome colour, lollipop scrub | Dry olive/grey-green palette, twiggy silhouette | S |
| VS-063 | minor | Rocks are faceted grey-brown polyhedra, same form everywhere | makeRock main.js:2784; clusterAt 2027 | Repeated low-poly boulders | 3 rock forms, strata/lichen tint variance | S |
| VS-064 | minor | Shack is box + slab roof, fence straight through slope | makeShack main.js:2752; makeFenceRun 2492 single-y placement populateDesert 5950 | Floating/sunk fence ends on dunes | Per-post terrain height in fence builder | S |
| VS-065 | major | Camel is primitive static model baked into clutter, no animation | makeCamel main.js:5363; populateDesert 5955 | Statue camel, toy proportions | Better proportions, head/ear detail, subtle idle anim as actor | M |
| VS-066 | minor | Rock arch over road is faceted torus-like span | makeRockArch main.js:5435 | Artificial arch | Irregular span, strata, talus feet | M |
| VS-067 | major | Desert road too dark/wet-looking; cracks oversized | desertRoadTex main.js:1793 base #65503a; paintRoadWear 294; desk-high-desert | Black cracked ribbon in bright desert | Lighter sun-bleached asphalt, finer cracks | S |
| VS-068 | minor | Sand patch on road has visible feathered rectangle edge | setPatch main.js:5214; sandPatchMat 5043 | Sheet of sand with straight boundary | Irregular alpha mask, wind streak direction | S |
| VS-069 | minor | Shoulder is straight uniform band both sides | sandShoulderTex main.js:577 repeat[1,6] | Painted stripe edging | Width/colour variance per segment | S |
| VS-070 | minor | Heat-haze is translucent wall plane with visible extent | dustWall main.js:4278 (560×130 plane) | Flat haze sheet at horizon | Shader shimmer on distant road instead of wall | M |
| VS-071 | minor | Tumbleweed is wireframe sphere | weedMat main.js:6673 wireframe:true | Geometric ball rolling | Branch-line texture sprite / twig geometry | S |
| VS-072 | minor | Oasis palms + flat pool disc, no water reflection | oasisGroup main.js:6609 | Stage-set oasis | Reflective animated pool, wet sand ring | M |

## D. Snow Peaks

| ID | Sev | Title | Evidence | Player impact | Fix plan | Effort |
|---|---|---|---|---|---|---|
| VS-073 | critical | Mountains near-black faceted slabs, almost no snow on Snow Peaks | snowLandmarks main.js:3768 rock 0x2e3944 snowLine 0.76; desk-high-snow | Black low-poly wall, not alpine snow peaks | Lighter blue-grey rock, snowLine ~0.45 patchy, ridge detail | M |
| VS-074 | major | Far range same faceted form, pale triangles behind | main.js:3778 far mountainParts | Layered paper mountains | Atmospheric colour + silhouette noise | S |
| VS-075 | major | Snow pines still Christmas-tree tiers; snow is vertex paint on 9-seg cones | pineTierAt main.js:2071 ConeGeometry(r,h,9); makePine 2107 | Toy pines in rows (phone-low-snow) | Branch-card tiers, snow on top faces via shader/normal | M |
| VS-076 | major | Snow terrain flat white with blue streak repeat, sparkle aliasing | terrainTexture snow main.js:1503+; snowShoulderTex 600 | Painted white sheet, no drift modelling | Drift normal/bump, blue shadow tint in hollows | M |
| VS-077 | minor | Plough banks/drifts are faceted cluster blobs | makeSnowDrift main.js:2390 clusterAt | Polyhedral snow lumps | Smoother drift geometry, slush colour gradient | S |
| VS-078 | minor | Snow fence slats float/sink on slope (single centre height) | makeSnowFence main.js:2950; populateSnow 6006 | Fence ends buried/airborne | Per-post terrain sampling | S |
| VS-079 | minor | Delineator reflector cap oversized chunky orange block | makeDelineator main.js:2961; desk-high-snow foreground | Toy posts dominate verge | Smaller reflector, thinner post, snow cap | S |
| VS-080 | minor | Striped barrier is 2 boxes + legs, floats in snow | populateSnow barrier main.js:6017-6031 | Roadwork prop pasted on | Feet buried in snow mound, reflective texture | S |
| VS-081 | major | Road has painted blue ice streaks + cyan headlight pool | snowRoadTex main.js:1796; ROAD_FINISH snow 4637; phone-low-snow | Artificial ice rink look | Subtler roughness variation, neutral headlight pool | S |
| VS-082 | minor | Ice patch emissive pulses (sin shimmer) | icePatchMat main.js:5056; applyWeatherVisuals 9682 | Glowing ice patch breathes | Static specular only, no emissive pulse | S |
| VS-083 | minor | Aurora is additive plane band, absent on Low | auroraMat/Mesh main.js:6815-6834; KNOWN_ISSUES extras | Flat curtain, Low players never see signature | Shader aurora with rays; cheap Low version | M |
| VS-084 | minor | Snowfall points are round orbs, uniform size | wxMat main.js:4294 size 0.5; effects ambient | Bubble snow near camera | Varied size/alpha, streak texture | S |
| VS-085 | minor | Snow rocks = grey blob + white cap blob | makeSnowRock main.js:2374 | Two-tone polyhedra | Single rock with snow by normal/height | S |
| VS-086 | minor | White/pearl cars wash out against snow (no rim separation) | cars.js paint 0xe9e9e6/0xf2efe8; phone-low-snow | Hero car silhouette lost | Stronger contact shadow + tyre/arch contrast on snow | S |

## E. Forest Trail

| ID | Sev | Title | Evidence | Player impact | Fix plan | Effort |
|---|---|---|---|---|---|---|
| VS-087 | critical | Forest reads as open meadow — trees sparse, set back 10–48 m, clearing side | populateForest main.js:6034-6080; phone-low-forest/desk-high-forest | Map identity fails: no canopy, no enclosure | Near-road tree wall rows at 8–14 m (merged), canopy overhang, denser Low silhouette trees | M |
| VS-088 | major | Distant treeline is row of identical triangle cones on ridge crest | hillParts treeline main.js:2700-2736 pineTierAt dots; forestLandmarks 3780 | Paper-cutout forest horizon | Varied tree silhouettes, two depth layers, fog tint | M |
| VS-089 | major | Forest ridges are smooth green domes | hillParts HILL_SECTION main.js:2699; desk-ultra-forest | Bald hills behind meadow | Ridge noise, patchy clearings/rock, tree texture | M |
| VS-090 | major | Broadleaf canopy = faceted icosahedron blobs, visible flat faces | makeBroadleaf main.js:2259; clusterAt Icosahedron(r,0) 2028 | Low-poly broccoli trees (all forest shots) | Detail-1 clusters near road or alpha leaf cards; smaller lobes | M |
| VS-091 | major | Pines are spindly spikes with leader tip, tiers too regular | makePine main.js:2107 tiers 5+detail; desk-high-forest | Christmas-tree/spike silhouettes | Wider lower tiers, branch droop variance, trunk taper | M |
| VS-092 | minor | Ferns/grass are cone blades, spiky agave look, oversized | makeFern 2312, makeGrassTuft 2339 ConeGeometry 4-seg | Plastic spikes on verge | Cross-card grass/fern textures | M |
| VS-093 | minor | Mushrooms red-cap cartoon, scale toy-like | makeMushrooms main.js:2984 | Kids'-book prop in realistic push | Brown/cream fungi, smaller, clustered at logs | S |
| VS-094 | major | Deer primitive, static baked, antlers are 2 sticks | makeDeer main.js:5332; populateForest 6109-6111 | Statue deer, toy proportions | Actor deer with graze anim (exists in events), better body | M |
| VS-095 | minor | Log/stump/branch are plain cylinders, cut ends flat colour | makeLog 2829, makeStump 2862, makeFallenBranch 2887 | Pipe-like logs | Ring texture on cut ends, bark texture, moss tint | S |
| VS-096 | major | Light shafts are additive planes with visible edges crossing road | populateForest shafts main.js:6120-6130 PlaneGeometry(3,14) opacity .13 | Glowing sheets in air | Soft-edge shader, align to sun, fade near camera | M |
| VS-097 | major | Forest sky mint-grey washed, sun streak vertical smear | maps.js forest sky; skyMat streak main.js:1272; desk-high-forest | Overcast sickly light, not green canopy daylight | Bluer sky top, warmer horizon, reduce streak | S |
| VS-098 | major | Road leaf litter = oversized orange confetti rectangles | forestRoadTex leaves main.js:1799; makeLeafLitter 2357; desk-ultra-forest | Confetti road surface | Smaller desaturated leaves, clustered at edges | S |
| VS-099 | minor | Dirt shoulder wide straight brown band, hard grass fringe line | dirtShoulderTex main.js:523 repeat[1,6] | Painted verge stripe | Irregular edge alpha, width variance | S |
| VS-100 | minor | Trail signs huge (2.6×1.3 m at 8.8 m), text blurry Low | makeRoadSign main.js:2543; populateForest 6114 | Billboard-sized DEER CROSSING (phone-low-forest) | Realistic sign size/height, sharper texture | S |
| VS-101 | minor | Wooden fence straight 24 m run, single terrain height | makeFenceRun main.js:2492; populateForest 6105 | Floating/sunk fence on slope | Per-post height sampling (shared with VS-064/078) | S |
| VS-102 | minor | Undergrowth thins to 55% on Low exactly where identity needs density | scatterCount main.js:1972; populateForest undergrowth 6070+ | Low forest emptiest version | Keep near-road density, thin far scatter instead | S |

## F. Highway Hills (mountain road)

| ID | Sev | Title | Evidence | Player impact | Fix plan | Effort |
|---|---|---|---|---|---|---|
| VS-103 | critical | Mountains render beige/tan pyramids, no snow, despite dark-rock code | highwayLandmarks main.js:3792 rock 0x16222f snowLine 0.92; phone-low-highway/desk-high-highway/previews/highway.webp all beige | Cardboard pyramids dominate vista — single worst landmark read | Debug fog/landmark colour path; blue-grey rock, snow caps, ridge noise | M |
| VS-104 | major | Green hills smooth domes with cone treeline dots | hillParts main.js:2700; highwayLandmarks 3796 | Bald toy hills | Patchy field/forest texture, silhouette trees varied | M |
| VS-105 | major | Rock cutting = vertical brown slab walls, flat green top strip | makeRockCutting main.js:2917; populateHighway 6185; preview right side | Cardboard walls beside motorway | Sloped strata face, talus, vegetation top blend | M |
| VS-106 | major | Guardrail is flat box rail + posts, no W-beam profile, abrupt segment ends | makeGuardrail main.js:3072; desk-high-highway | Plank railing, ends pop at segment joins | W-profile extrusion, continuous posts, end terminals | M |
| VS-107 | major | Power wires are straight cylinders, no sag, dotted aliasing across screen | populateHighway wires main.js:6146-6150 cylAt r0.02; phone-low-highway | Dotted diagonal lines, unrealistic span | Catenary tube/line with sag, thicker near, fade far | M |
| VS-108 | minor | Power poles identical, crossarm/transformer minimal | makePowerPole main.js:3047 | Repeated stick poles | Variants, insulators, guy wires rare | S |
| VS-109 | major | Gantry+overpass+banner+signs stack in same segment — cluttered gantry forest | populateHighway main.js:6196-6244 independent probabilities; desk-high-highway | Multiple overhead structures overlap, text unreadable | Mutual exclusion / spacing rules for overhead props | S |
| VS-110 | minor | Gantry sign texture blurry, LED strip flat cyan | makeGantry main.js:3133; gantryTex 3094 | Illegible motorway sign at approach | Larger sign, sharper texture, reflective material | S |
| VS-111 | major | Farmhouse/barn toy box, flat windows, roof slab | makeFarmhouse main.js:3014; preview/highway.webp left | Dollhouse in fields | Window/door texture, roof overhang, chimney, yard props | M |
| VS-112 | minor | Hay bales plain cylinders, no spiral wrap texture | makeHayBale main.js:2473 | Yellow drums | Spiral end texture, net wrap lines | S |
| VS-113 | major | Field is flat rectangle plane, hard corners over terrain | populateHighway field main.js:6228-6238 PlaneGeometry(20,24) | Floating carpet field, edges clip hills | Terrain-conforming field mesh, feathered edge | M |
| VS-114 | minor | Crop-row texture repeats mechanically | fieldTex main.js:2560 | Striped carpet | Row direction variance, soil noise | S |
| VS-115 | major | Grass terrain saturated flat green, mow-band repeat | terrainTexture highway main.js:1503; maps.js terrain 0x528236 | Plastic lawn hills | Desaturate, macro patchiness, dry grass mix | S |
| VS-116 | major | Highway road dark blue mirror sheen in dry daylight | highwayRoadTex main.js:1802; ROAD_FINISH highway roughness .72 env .6 (4638); desk-high-highway | Wet-look motorway always | Matte dry asphalt, sheen only in rain | S |
| VS-117 | minor | Cat's-eye studs oversized white dots; rumble strip painted blocks | paintMarkings motorway main.js:395-400; studs populateHighway 6163 | Polka-dot lane lines | Smaller studs, emissive only at night | S |
| VS-118 | minor | Hedge = row of identical bush blobs | populateHighway hedge main.js:6170-6174 | Broccoli hedge line | Continuous hedge geometry with noise top | S |
| VS-119 | minor | Roadside broadleaf/pine same toy forms as forest, isolated in fields | populateHighway trees main.js:6152-6156 | Lollipop trees on lawn | Same fix as VS-090/091; cluster planting | M |

## G. Player vehicles (per car + shared)

| ID | Sev | Title | Evidence | Player impact | Fix plan | Effort |
|---|---|---|---|---|---|---|
| VS-120 | major | Pocket Rocket Arctic White blows out, panel definition lost in garage + drive | cars.js paint 0xe9e9e6; makePaintMaterial main.js:8345; desk-garage.png | White blob car, hero surface washed | Lower key/env for light paint, panel-gap darkening, exposure per paint | S |
| VS-121 | minor | POCKET grille letters float proud of grille; plate oversized | addCarPlates main.js:8053; pocketTex 8019; desk-garage | Sticker letters, toy plate | Recess letters, plate to real 0.52×0.11 proportions | S |
| VS-122 | minor | Metro Cruiser Silver Blue reads pale/washed (known, still visible) | cars.js paint 0x7f9fc0; KNOWN_ISSUES #21 | Faded sedan vs other cars | Deepen factory colour slightly / env rebalance | S |
| VS-123 | minor | Trail Titan Pearl White + tall body: mirrors/arches wash out, width 2.35 m | cars.js trail_titan; thumbs/trail_titan.webp | Bulky pale SUV, detail lost | Trim contrast, arch darkening | S |
| VS-124 | minor | Solar Fang 60k tris vs 26–35k others; yellow paint flat, spoiler thin | GLB census mid-engine-supercar 59,799 tris; cars.js paint 0xffc400 | Inconsistent quality/perf; flat yellow | Paint flake/clearcoat depth; LOD for supercar | M |
| VS-125 | major | Apex Storm Dark Red near-black, shape lost in city/night/garage | cars.js paint 0x520a0e; thumbs/storm.webp | Black silhouette, legendary car least readable | Lift paint value, rim/accent contrast | S |
| VS-126 | major | Only Pocket Rocket gets plates; other cars keep baked GLB plates/text | addCarPlates main.js:8054 `if (!car.plate) return`; cars.js plate:false ×4 | Inconsistent branding/plate text per car | Plate covers for all 5 with measured anchors | M |
| VS-127 | minor | Paint has no flake/orange-peel/panel texture; clearcoat only | makePaintMaterial main.js:8345-8388; KNOWN_ISSUES #17 | Plastic-smooth paint up close in garage | Procedural flake normal/roughness noise | M |
| VS-128 | major | Glass opacity 0.52 shows empty grey interior, seats washed | TINTS main.js:8312 clear opacity .52; styleCarModel glass 8535+; desk-garage | Hollow toy interior, no driver (VS-028) | Darker glass + interior contrast + driver | M |
| VS-129 | minor | Tyres: tread texture but no rotation blur; spokes strobe at speed | styleCarModel tyre main.js:8555+; wheel spin update | Wagon-wheel strobing | Speed-blur disc blend by rpm | M |
| VS-130 | minor | Rim bucket flat colour loses machined/spoke detail | rim bucket main.js:8595-8605 vertexColors flat | Grey disc wheels in garage | Keep alloy texture/normal, two-tone spokes | M |
| VS-131 | minor | Brake disc/caliper flat bucket colours, caliper heat glow artificial | VEHICLE_BUCKETS main.js:8410; caliper emissive 8196+ | Toy brakes behind spokes | Disc drilling texture, caliper logo-less detail | S |
| VS-132 | minor | LED/DRL/brake lamps flat emissive shapes + glow sprites | styleCarModel lights main.js:8560+; addVehicleExtras 8172 sprites | Lamp slabs, sprite orbs | Lens texture, segmented LED, smaller glows | M |
| VS-133 | major | Headlight cones are solid additive cones + pool plane | addHeadlightBeams main.js:8102 ConeGeometry opacity .08 | Visible translucent wedges at night/fog | Soft volumetric shader fade, road pool only | M |
| VS-134 | minor | Exhaust flame is translucent cone, flicker scale | addVehicleExtras main.js:8185+ flame cone | Cartoon flame on nitro | Shader flame / particle jet | M |
| VS-135 | minor | Side mirrors env-reflect only, don't show road | Mirror material main.js:8550 envMapIntensity 1.1 | Dead mirrors in chase/cockpit | Low-res mirror RT reuse or dark glass | M |
| VS-136 | minor | Customise underglow/stickers/flame arcade-flat vs realistic push | loadPlayerCar underglow main.js:8720; stickerTexture 11426 | Neon glow plane under car | Softer falloff, road-reflection fake | S |
| VS-137 | major | Cockpit dash textures low-res, cluster is floating plane, mirror camera-attached | clusterPlane main.js:3921; mirrorGroup camera.add 4171; dropletPlane 3860 | Pasted-on instruments, mirror lags car body | Anchor to carBody, dash material lift, cluster bezel | M |
| VS-138 | minor | Cockpit wiper is thin box, droplets static creep texture | camWiper main.js:3868; dropletTex 3844 | Toy wiper, orb droplets (KNOWN_ISSUES #14) | Wiper arm/blade model, droplet refraction fake | M |
| VS-139 | minor | Chase camera: rear of car dominates, roof/rear glass flat read | camera main.js:14597-14605; all phone shots | Same rear view every map/car | Slight offset/height per car, subtle lateral sway | S |
| VS-140 | minor | Body pitch/roll/bob minimal; suspension travel invisible over crests | update carBody motion main.js:13971+ | Car glides flat over hills | Wheel travel + body lag per corner (visual only) | M |

## H. Traffic & parked vehicles (per type + shared)

| ID | Sev | Title | Evidence | Player impact | Fix plan | Effort |
|---|---|---|---|---|---|---|
| VS-141 | critical | All GLB traffic ~2.0–2.5k tris, one colormap — generation behind 26–60k hero car | Asset census: sedan 2032, taxi 2072, van/truck 2082, police 2304, suv 2474 tris, 1 material each | Toy traffic beside realistic car, core realism break | Higher-detail traffic set or procedural body panels/glass/interior; at minimum bevel + texture detail | L |
| VS-142 | major | Truck/van scaled to car footprint (max 4.3 m long, 1.6 m tall) | loadTraffic scale main.js:7436 min(1.85/x,4.3/z,1.6/y) | Truck same size as sedan, proportions wrong | Per-type target sizes (truck/van taller/longer) + collision update | M |
| VS-143 | major | Glass/paint/tyre split by colour-threshold shader — misclassifies pale paint/chrome | trafficSurface main.js:7144 thresholds | Wrong gloss patches, smoked paint, shiny tyres | Per-model UV region masks instead of colour guess | M |
| VS-144 | minor | Paint variants recolour atlas texels — bleed onto trim/lamps | trafficPaintVariants main.js:7186 | Coloured trim, halo edges | Tighter mask dilation, exclude lamp/trim UVs | S |
| VS-145 | minor | Detail trim (bumpers/grille/arches/mirrors) is boxes/torus stuck on body | addTrafficDetails main.js:7293 | Bolted-on trim, floating arches | Conform trim to body curvature per model | M |
| VS-146 | minor | Traffic plates blank white stripe, no registration | addTrafficDetails plates main.js:7507+ | Blank plates up close | Plate texture atlas shared | S |
| VS-147 | minor | No driver/interior; windows opaque pale-blue slabs | GLB census 1 colormap; trafficSurface glass smoke | Empty toy cars | Dark glass + driver silhouette head/shoulders | M |
| VS-148 | minor | Taxi sign / police light bar are plain boxes, blink flat | addTrafficDetails main.js:7360+; trafficBlinkMats 7133 | Toy light bar, no lens/reflection | Lens material, glow sprite, sign text | S |
| VS-149 | major | Bus is rounded slab + solid glass band box, 2.5×10.5 m | makeBus main.js:7575 | Box bus with painted windows | Window pillars/interior hint, wheel arch cutouts, destination display | M |
| VS-150 | minor | Tuk-tuk primitive canopy/body, single front wheel detail minimal | makeTukTuk main.js:7618 | Toy rickshaw | Canvas canopy texture, driver, mudguards | M |
| VS-151 | major | Bike + rider primitive, rider proportions/pose stiff | makeBike main.js:7644 | Mannequin on toy bike (desk-high-city) | Rider lean/arms/helmet detail, bike frame tubes | M |
| VS-152 | minor | Ambulance box body, flat cross/livery, light bar boxes | makeAmbulance main.js:7668 | Toy ambulance | Livery texture, window band, reflective stripe | M |
| VS-153 | minor | Snowplough blade bolted to truck, spray particles only | attachPlough main.js:6851 | Slab blade, no snow pile/wake | Angled blade + snow wake decal | S |
| VS-154 | minor | Traffic wheels merged axles; hub detail flat, spin strobe | mergeWheelAxles main.js:7388 | Disc wheels | Hub texture, blur blend (VS-129) | S |
| VS-155 | minor | Brake lamps MeshBasic unlit red, no lens/bloom on Low | trafficPool brakeMat main.js:7488 | Flat red rectangles | Emissive lens material + glow | S |
| VS-156 | minor | Traffic spawns at -300..-340 m, silhouette pop in clear weather | spawnTraffic main.js:7800 z rnd(-340,-300) | Car appears in distance on desert/highway | Spawn beyond fog or fade-in scale/alpha | S |
| VS-157 | minor | Paint variant cycle is deterministic sequence, predictable repeats | applyTrafficVariant main.js:7375 cycle++ | Same colour order every run | Random variant with no-repeat window | S |
| VS-158 | minor | Parked cars identical angle/spacing, wheels straight | addParkedCars main.js:7775 | Staged curb row | Angle/wheel/colour variance | S |

## I. Garage / showroom / previews / thumbnails

| ID | Sev | Title | Evidence | Player impact | Fix plan | Effort |
|---|---|---|---|---|---|---|
| VS-159 | major | Showroom wall near-black empty cylinder, panel repeat visible | garage wall main.js:14970-15025 CylinderGeometry(16,16,10.6) wallTex repeat; desk-garage | Void studio, car floats in darkness | Backlit panels, brand wall, floor-to-wall cove light | M |
| VS-160 | major | Reflection is mirrored clone under glass: underside/interior visible, squash 0.92 distorts proportions | showGarageCar reflection main.js:15350-15420 refl.scale.y=-0.92; desk-garage | X-ray car under plinth, wrong proportions | Fade by height, blur, hide interior/underbody parts, no squash | M |
| VS-161 | minor | Reflection has no fresnel/blur; wall/lights don't reflect in floor | garagePlinthMat main.js:15108 opacity .52; floor RingGeometry 15093 | Fake mirror, dead floor | Fresnel shader plinth, streak reflections stronger | M |
| VS-162 | major | Key spot blows white cars, dark cars sink; double shadow (spot + blob) | garageSpot main.js:14927 key 225; garageBlob 15155 | Paint-dependent exposure, two shadows | Per-paint exposure, blob only on Low | S |
| VS-163 | minor | Neon/gold rings + light pillars float, no fixtures | dressParts torus main.js:15047+; halo sprites | Floating light strips | Fixture housings, wall wash gradient | S |
| VS-164 | minor | No showroom props (lift, tools, posters, plants) — sterile | garage build main.js:14883-15180 | Empty stage, not a garage | Minimal premium props at edges, per-car backdrop | M |
| VS-165 | minor | Loading silhouette is capsule blob car | buildGarageSilhouette main.js:15238 | Toy placeholder while loading | Car outline silhouette from side profile | S |
| VS-166 | minor | Dust motes Points orbs in showroom | garage dust main.js:15160+ size .045 | Floating bubbles | Smaller, fewer, only in light beams | S |
| VS-167 | major | Car thumbs 480×270 dark, car small, reflection dominates; custom paint not shown | assets/cars/thumbs/*.webp 480×270; index.html:275-279; desk-garage bottom row | Garage picker thumbs unreadable, wrong colour after customise | Re-render tighter/brighter; dynamic thumb from garage canvas after customise | M |
| VS-168 | major | Map previews show High/Ultra look, not Low phone reality | assets/previews/*.webp 1024×576; phone-low-*.png comparison | Players expect preview quality, get Low | Preview from representative preset or label; improve Low to match | S |
| VS-169 | minor | All map previews feature same Pocket Rocket rear view | previews city/desert/snow/forest/highway.webp inspected | Repetitive, car blocks map identity | Varied car/angle per map, map hero framing | S |
| VS-170 | minor | Mode cards reuse city preview ×3, forest/desert for unrelated modes | index.html:542-549 mode-img srcs | Misleading mode art | Mode-specific captures (traffic/coins/checkpoint) | S |
| VS-171 | minor | Highway preview itself shows beige pyramids + slab rock cutting | assets/previews/highway.webp | Preview advertises worst landmark read | Re-render after VS-103/105 fix | S |
| VS-172 | minor | Hub screenshot asset stale vs current UI/look | assets/screenshots/hub-narrow.webp 720×1280 | Store/PWA imagery mismatch | Re-capture from v1.11+ build | S |

## J. Night & weather looks (sandstorm excluded — untouched)

| ID | Sev | Title | Evidence | Player impact | Fix plan | Effort |
|---|---|---|---|---|---|---|
| VS-173 | major | Same purple-black night sky every map; no moon, stars are hash squares | NIGHT_SKY main.js:9946; skyMat stars 1258-1263 | Night identity identical city→snow | Per-map night tint, moon disc, star size variance | M |
| VS-174 | major | Highway/forest/desert night has no streetlights — road pitch black beyond headlights | lamps city-only instancing main.js:6344; applyWeatherVisuals night dimming | Unreadable night driving outside city | Reflector posts glow, moonlight lift, headlight pool stronger | M |
| VS-175 | minor | City night windows emissive uniform, neon HDR flat on Low (no bloom) | FACADE_ATLAS emissiveIntensity main.js:9689; NEON color scalar 9690 | Flat glowing rectangles | Window colour/temp variance, Low emissive lift | S |
| VS-176 | minor | Rain streaks vertical Points, no slant/wind, splash rings flat | rainMat main.js:3834; splashMesh 4469 | Rain reads as falling dashes | Slanted streak shader, splash crown texture | M |
| VS-177 | minor | Wet road becomes mirror, lamp pools stretch additive ellipses | setRoadWet main.js:4667 roughness→0.28; poolMat opacity 9693 | Neon mirror street in rain | Roughness floor higher, pool shape by lamp height | S |
| VS-178 | minor | Lightning is exposure/hemi pulse only, no sky flash shape | applyWeatherVisuals main.js:9717-9730 | Whole scene brightens uniformly | Sky-uniform flash + distant glow | S |
| VS-179 | minor | Fog/mist is uniform linear fog + colour lerp, no ground fog layer | scene.fog main.js:162; applyWeatherVisuals 9622-9660 | Flat white/grey wash, landmarks pop through | Height fog shader / layered ground mist planes | M |
| VS-180 | minor | Dust devil is translucent cone; heat haze wall (VS-070) | dustDevils main.js:4314; applyWeatherVisuals 9778+ | Cone tornado toy | Particle spiral column | M |
| VS-181 | minor | Fireflies are additive orbs, uniform size/colour | fireflyMat main.js:9970 size 0.4 | Floating green bubbles | Varied size, blink pattern, smaller | S |
| VS-182 | minor | Avalanche/fogbank snow spray Points orbs, whiteout flat | wxMat main.js:4294; weather defs js/weather.js:116-143 | Bubble blizzard | Streak/flake textures, depth-graded fog | M |

## Counts

- Total: 182 items (VS-001…VS-182)
- Critical: 5 (VS-031, VS-073, VS-087, VS-103, VS-141)
- Major: 71
- Minor: 106
- Polish: 0 (all items above minor threshold; polish folded into minor)

## Top 10 (impact on entry-phone Low + hero surfaces)

1. VS-103 Highway beige pyramid mountains, no snow
2. VS-087 Forest is open meadow, no canopy/identity
3. VS-031 City near facades blurry on Low
4. VS-073 Snow mountains near-black, no snow
5. VS-141 Traffic generation gap vs hero car
6. VS-001 Low zero MSAA pixelated hero car
7. VS-002 Low no shadows, contact blobs only
8. VS-042/090 Faceted icosahedron tree canopies (city + forest)
9. VS-160 Garage reflection x-ray/squash
10. VS-013 Static daytime IBL at night/weather


---

# Apex Cockpit v1.11.0 — UI / HUD / Menus / Screens / Accessibility / Urdu-RTL audit (read-only)

Scope/evidence: `index.html` (1066 lines), `css/main.css` (3784), `css/tokens.css`, `js/ui.js`, `js/i18n.js`, `js/icons.js`, UI/HUD code in `main.js`, and `work/v111/shots-after/` (phone 1612×720, phone 844×390, desktop 1920×1080; hub/garage/maps/settings + driving). No game code was modified. Screenshots do not exist for most secondary screens, so those items are code-evidenced only and say so implicitly via file:line. Severity: critical = blocks/misleads the player or breaks a core flow; major = frequent friction/confusion; minor = localised; polish = refinement. Effort S/M/L is fix size, risk noted where relevant.

## Global navigation, focus, accessibility

- **UI-001 [critical] Space/arrows are stolen from text inputs** — Evidence: global keydown preventDefaults Space/arrows and moves menu focus with no input guard (`main.js:8926-8935`); name/seed inputs at `index.html:443,657`. Impact: a kid cannot type a space in their driver name, cannot cursor-edit, and range sliders cannot be arrow-adjusted normally. Fix: early-return for `input,textarea,select,[contenteditable]` except Escape. Effort S.
- **UI-002 [critical] No browser/Android back handling** — Evidence: no `history`/`popstate` anywhere in `main.js`; back is only in-game buttons/Esc (`main.js:8804,8831-8846`). Impact: Android back / browser back exits or leaves the installed app instead of closing the open screen — the most common phone navigation gesture is a dead end. Fix: push a history entry per screen, popstate = `goBackFrom`. Effort M, risk: PWA standalone quirks, test on device.
- **UI-003 [major] Esc/back ignores stacked level-up, break-reminder and unlock cards** — Evidence: `BACK_BUTTON` has no levelup/break-reminder (`main.js:8804`); `goBackFrom` special-cases only notif/replay (`main.js:8831-8846`); level-up is shown over results (`main.js:13253-13265,13273`). Impact: Esc on results with level-up up goes to menu while the card floats over it; same class of bug already fixed for replay. Fix: close topmost independent overlay first, in z-order. Effort S.
- **UI-004 [major] Focus lands on first DOM overlay, not topmost** — Evidence: `setState` focuses `.overlay:not(.hidden) button` first match (`main.js:12666-12669`), unlike `visibleScreenButtons` which sorts by z (`main.js:8806-8819`). Impact: keyboard/gamepad focus can sit under unlock/level-up cards. Fix: reuse topmost-overlay logic. Effort S.
- **UI-005 [major] No focus trap; 27 of 30 dialogs are not modal** — Evidence: 30 `role="dialog"`, only 3 `aria-modal` (rotate, car-unlock, iOS install) in `index.html`. Impact: Tab walks into the hub/HUD behind panels; screen readers see background content. Fix: inert background + trap while a panel is open, `aria-modal` + `aria-labelledby` per dialog. Effort M.
- **UI-006 [major] Dialogs have no accessible name from their heading** — Evidence: dialogs carry generic `aria-label` or none (e.g. garage `index.html:246`, upgrades `:324`, settings `:368`) and no `aria-labelledby` anywhere. Impact: SR announces "dialog" without the screen title context. Fix: point `aria-labelledby` at each panel `h2` id. Effort S.
- **UI-007 [major] 67 labels, zero `for=` associations** — Evidence: `index.html` settings/onboard/photo rows; range inputs `index.html:402-407,426` have no `aria-label` either (only photo FOV does, `:806`). Impact: sliders/seed/name inputs are unnamed to assistive tech; tapping label text does nothing. Fix: `for`/`id` pairs or wrap controls. Effort S.
- **UI-008 [major] Tabs are not tabs** — Evidence: settings/garage tab buttons use `role=tab`+`aria-selected` (`index.html:376-382`, `main.js:15815`) but no `tabpanel`/`aria-controls`, and garage tabs actually navigate screens. Impact: SR/keyboard expectations broken; arrow keys move global focus instead of tab pattern. Fix: either real tab pattern (settings) or plain nav buttons (garage). Effort M.
- **UI-009 [major] Map listbox semantics invalid** — Evidence: `#map-grid role=listbox` (`index.html:312`) containing `<button role=option>` with no `aria-selected` (`main.js:12563-12572`). Impact: selected map not announced. Fix: `aria-pressed` toggle buttons or proper listbox. Effort S.
- **UI-010 [major] Selected/pressed state is visual-only almost everywhere** — Evidence: `.sel/.active` classes (css `2164,3624`) with no `aria-pressed` on seg/chip/filter/swatch/avatar/name/helmet/photo controls; only tabs set `aria-selected`. Impact: SR users cannot tell current graphics preset, paint, filter, avatar. Fix: sync `aria-pressed` in the same renderers. Effort M.
- **UI-011 [major] Progress bars have no progressbar semantics** — Evidence: `.prog/.xp-bar/.obj-bar` divs throughout (hub, garage, missions, results); no `role=progressbar` in repo. Impact: XP/unlock/mission progress invisible to SR. Fix: role + `aria-valuenow/min/max` or visually-hidden text. Effort M.
- **UI-012 [minor] Steering wheel slider is not keyboard-operable** — Evidence: `#wheel role=slider` (`index.html:82`), `aria-valuenow` updated (`main.js:9003`) but no `tabindex`/key handler. Impact: a slider that cannot be focused or adjusted. Fix: remove slider role (A/D already steer) or make it focusable. Effort S.
- **UI-013 [major] Text-size L makes every button 21px, including small ones** — Evidence: `body.text-l .btn{font-size:21px!important}` (`css/main.css:1035`) overrides `.btn.small` 13.5px (`:3581`); only ~7 selectors scale at all (`:1027-1042`). Impact: result footer (7 buttons), settings rows and hub cards overflow/wrap badly at L, while most body text does not grow — worst of both. Fix: scale via tokens/rem, separate small-button size. Effort M.
- **UI-014 [major] Colour-blind mode is token-deep only** — Evidence: overrides live in `css/tokens.css` (`body.colorblind`); `css/main.css` has no colorblind rules, and status colours are hard-coded inline (`#7dff9a` ×11, `#ffb3b3` ×6 in `main.js`, e.g. `12332,13495`) plus green GAS/red BRAKE rings (`css/main.css:3723-3728`). Impact: the setting barely changes the screens where red/green carries meaning. Fix: route status colours through tokens; keep word+icon redundancy. Effort M.
- **UI-015 [minor] High-contrast mode leaves inline colours and images untouched** — Evidence: HC rules `css/main.css:3758-3784` vs inline styles in `index.html` (56 `style=` attrs) and dynamic HTML. Impact: gold-on-dark status text, rarity pills and map hero text stay low-contrast. Fix: audit inline colours into classes HC can override. Effort M.
- **UI-016 [major] Reduce-motion makes popups/toasts invisible** — Evidence: global `animation-duration:.01ms!important` (`css/main.css:144-148`) + `popfloat`/`toastIn` end at opacity 0 (`:83-84,446-447`); JS still removes popup at 1450ms (`js/ui.js:11`). Impact: reduced-motion players never see "+25 coins"/toast text. Fix: under reduce-motion, pin final opacity 1 for informational animations. Effort S.
- **UI-017 [minor] Reduce-motion does not stop JS celebrations/tickers** — Evidence: confetti still spawns (`js/ui.js:20-33`), hub tip rotates every 6s (`main.js:12723`), loading tip 3s (`:12722`). Impact: motion-sensitive players still get moving text/confetti. Fix: gate confetti + auto-rotation on the setting. Effort S.
- **UI-018 [minor] Focus ring is yellow on gold** — Evidence: `--focus:#ffd60a` (`css/tokens.css`), `:focus-visible` outline (`css/main.css:2152`); gold buttons are the primary CTA. Impact: focus nearly invisible on DRIVE/CLAIM buttons (visible in desk-garage/desk-menu-maps shots as thick yellow box that reads as selection). Fix: dual ring (dark+light) or cyan ring on gold. Effort S.
- **UI-019 [major] Disabled buttons give no reason** — Evidence: shop BUY disabled when unaffordable (`main.js:12920`), mission PLAY disabled when locked with reason only in `title` (`:13499-13500`), events NEEDS EPIC+ disabled (`:12859`), spin disabled (`:16362`); `.btn:disabled{opacity:.45}` (`css/main.css:294`). Impact: touch kids tap a grey button, nothing happens, no explanation (title tooltips don't exist on touch). Fix: keep tappable, toast the reason (pattern already used by `guardUnlock`). Effort M.
- **UI-020 [minor] Back destinations are origin-blind on several screens** — Evidence: missions always back to modes (`main.js:13525`) even from hub MISSIONS nav; leaderboard always to profile (`:16577`); spin always to menu (`:16496`) even from results/events; photo always to garage (`:16497`) even from results; customise always garage (`:16494`). Impact: player loses their place. Fix: return-stack like `settingsReturn`/`upgradesReturn` already do. Effort M.
- **UI-021 [minor] Onboarding has no cancel/back** — Evidence: only LET'S DRIVE (`index.html:652-661`); Esc clicks done via `BACK_BUTTON.onboard` (`main.js:8804`). Impact: adding a player by mistake cannot be undone; Esc silently confirms. Fix: BACK/Cancel when reached from profile/settings. Effort S.
- **UI-022 [minor] Arrow-key focus order is DOM order, not visual order** — Evidence: `moveMenuFocus` cycles `visibleScreenButtons` in DOM order (`main.js:8821-8830`). Impact: on hub/garage, focus jumps topbar→hero→cards→nav unpredictably vs layout. Fix: spatial nearest-neighbour navigation. Effort M.
- **UI-023 [minor] Gamepad focus ring class can stick** — Evidence: `body.gamepad-nav` added on D-pad, removed only on pointerdown (`main.js:8895-8924`). Impact: after gamepad use, mouse focus shows the heavy ring until a click. Fix: also clear on keydown/mousemove. Effort S.
- **UI-024 [polish] 101 media queries, layered overrides** — Evidence: `css/main.css` has 101 `@media` blocks and repeated redefinitions (e.g. `#hud-speed`, `.map-row`, `.thumb` defined 5+ times). Impact: fixes land in one layer and regress in another; audit itself is harder. Fix: consolidate per-component, delete dead layers (old `.menu-nav`/`.gar-row` rules still ship). Effort L, risk: regression — do with screenshot diffs.
- **UI-025 [minor] Dead CSS for removed screens still ships** — Evidence: `.menu-nav`, `.menu-car`, `.gar-row` rules (`css/main.css:236-275`) for DOM that no longer exists. Impact: payload + confusion, stale selectors in `markScrollable`. Fix: delete. Effort S.

## Hub (home)

- **UI-026 [critical] Sound prompt covers the player chip** — Evidence: phone-hub.png + desk-hub.png: "Tap anywhere for sound!" pill sits over avatar/name/Level/XP; `#sound-prompt` fixed top-centre z-70 (`css/main.css:172-176`, phone rule `:3352`). Impact: first thing a new player sees is their profile hidden; Level/XP unreadable until first tap. Fix: move pill below topbar or shrink chip area; never overlap interactive chrome. Effort S.
- **UI-027 [major] Phone hub first screen is cut mid-card with no scroll cue** — Evidence: phone-hub.png (1612×720): STARTER CLASS pill and card bottoms sliced by bottom nav; hub-scroll fade exists (`css/main.css:192-193`) but is not visible over busy scene. Impact: kids may never discover Road Pass/Quests/Your Stuff below. Fix: stronger fade + peek spacing so a card edge visibly continues. Effort S.
- **UI-028 [major] Daily calendar day-7 cell clips "+GEMS"** — Evidence: phone-hub.png right card: `300 +GEM…` truncated; `.cal-day{overflow:hidden}` (`css/main.css:1750`), small text 10.5px (`:2235`). Impact: the best reward is the illegible one. Fix: stack amount/gems, widen cell, shrink font. Effort S.
- **UI-029 [major] Hub coin balance has no thousands separator** — Evidence: phone/desk hub shows `30000`; `$('menu-coins').textContent = save.coins` (`main.js:12932`) vs garage `toLocaleString()` (`:15676`) and Best `5,000 m` on same screen. Impact: hard to read for kids; inconsistent. Fix: one `fmtCoins()` everywhere. Effort S.
- **UI-030 [minor] Mode carousel arrows are tall, narrow, low-affordance** — Evidence: phone-hub.png: 44px-wide full-height slabs with tiny chevron; `.carousel-arrow` (`css/main.css:3283`). Impact: reads as decoration, not prev/next; chevron glyph `‹›` not icon-set. Fix: round 48px buttons with SVG chevrons, vertically centred. Effort S.
- **UI-031 [minor] PLAY button duplicates mode card and ALL MODES** — Evidence: `PLAY ENDLESS DRIVE` + mode card naming same mode + ALL MODES (`index.html:170-183`). Impact: three controls, two destinations; PLAY label changes length per mode (Urdu longer). Fix: PLAY alone + small "change mode" link. Effort S.
- **UI-032 [minor] Settings gear icon reads as a sun** — Evidence: phone/desk hub top-right and nav SETTINGS icon is circle+8 spokes (`index.html:165,243`); at 22px it matches ICON_SUN language. Impact: kids look for a gear, see brightness. Fix: proper gear path with teeth/notch. Effort S.
- **UI-033 [major] MISSIONS badge counts quests; SHOP badge never set** — Evidence: `setBadge('badge-nav-missions', unclaimedQuests)` (`main.js:12804-12807`); `badge-nav-shop` exists (`index.html:237`) but is never written. Impact: badge sends player to missions for a quest claim; dead badge element. Fix: badge the owning screen (quests have no nav slot — reconsider) and remove/wire shop badge. Effort S.
- **UI-034 [minor] Gated hub buttons only dim to 0.6 with a title tooltip** — Evidence: `gate()` sets opacity+title (`main.js:13000-13001`). Impact: on touch, locked ALL MODES/QUESTS/ROAD PASS/COLLECTION look merely faded; reason only after tap-toast. Fix: lock icon + "Lv n" chip on the button. Effort S.
- **UI-035 [minor] Desktop hub cards have large empty voids** — Evidence: desk-hub.png: Road Pass/Your Stuff cards half-empty, map/car images small centred with dark margins (`.hub-card img{width:min(100%,208px)}` `css/main.css:3348`). Impact: premium claim undermined; wasted desktop space. Fix: fill card width imagery, add next-reward/collection preview content. Effort M.
- **UI-036 [minor] Hub map/car thumbnails letterboxed, not full-bleed** — Evidence: phone-hub.png/desk-hub.png images float in dark boxes. Impact: looks like placeholder. Fix: `object-fit:cover` full card-top banner. Effort S.
- **UI-037 [minor] Notification panel has no outside-tap/Esc affordance parity** — Evidence: Esc closes (`main.js:8833-8835`) but no scrim/outside click handler; panel is `role=dialog` non-modal (`index.html:167-170`). Impact: panel floats over hub until bell/× tapped. Fix: outside-tap close + return focus to bell. Effort S.
- **UI-038 [minor] Notification items are English-only and claim daily without confirmation** — Evidence: `unclaimedNotifications` strings (`main.js:12782-12798`); daily item claims immediately (`:12828`). Impact: Urdu players get English; accidental tap spends the claim moment. Fix: i18n keys; navigate to hub card instead of instant claim. Effort S.
- **UI-039 [polish] Credits line truncates with ellipsis** — Evidence: `.credits{white-space:nowrap;overflow:hidden}` (`css/main.css:186-188`), desk-hub bottom. Impact: attribution unreadable at phone width. Fix: allow wrap, smaller, or move to settings only. Effort S.
- **UI-040 [minor] Tip ticker text changes under the reader** — Evidence: rotate every 6s (`main.js:12723`), no pause on hover/focus, no aria-live (good) but also no manual control. Impact: slow readers/kids lose the tip mid-sentence. Fix: 12s+, pause on interaction, prev/next on tap. Effort S.
- **UI-041 [minor] Hub quest strip hides 3rd quest on short screens silently** — Evidence: `.hub-quest-card .quest-card:nth-child(3){display:none}` (`css/main.css:2658`). Impact: claimable quest invisible on hub. Fix: show count chip "+1 more". Effort S.
- **UI-042 [minor] Player chip XP bar has no numbers** — Evidence: chip shows Level + bar only (`index.html:157-160`); XP numbers only in profile. Impact: progress toward next level unknowable from hub. Fix: `120/300 XP` micro-label or title. Effort S.
- **UI-043 [polish] Bottom nav labels 10.5px on phone landscape** — Evidence: `.hub-nav-btn{font-size:10.5px}` (`css/main.css:3293`); portrait ≤560px hides labels entirely (`:2595`). Impact: icon-only nav for kids in portrait; tiny caps in landscape. Fix: min 11.5-12px, keep labels, shrink icons. Effort S.
- **UI-044 [minor] Install button appears inside hero flow, shifting layout** — Evidence: `#btn-install-hub` in hero (`index.html:182`), toggled by PWA script. Impact: PLAY/carousel jump when prompt becomes available. Fix: reserve slot or move to topbar. Effort S.
- **UI-045 [minor] Hub background scene competes with cards** — Evidence: phone-hub.png: bright city/signage behind translucent cards, reversed sign text visible. Impact: text contrast varies with scene; premium calm lost. Fix: stronger scrim behind scroll area on phone. Effort S.

## Map select, modes, missions, time trial

- **UI-046 [critical] "DRIVE THIS MAP" does not drive** — Evidence: button label `maps.drive` (`index.html:317`); `selectMap()` loads then `setState('menu')` (`main.js:12497-12508`). Impact: player taps DRIVE, lands back on hub, must find PLAY — broken promise on a primary CTA. Fix: rename SELECT MAP, or actually start the run. Effort S.
- **UI-047 [major] Map hero duplicates the list and overlaps it on desktop** — Evidence: desk-menu-maps.png: hero chips (difficulty/grip/forecast/UNLOCKED) spill over the list column; name/difficulty/weather/best repeated hero vs row. Impact: clutter, chip text clipped at column edge. Fix: hero = image+name+one line; details only in row or vice versa. Effort M.
- **UI-048 [minor] "UNLOCKED" badge on every map is noise** — Evidence: hero badge logic (`main.js:12530-12535`); all maps unlocked by design. Impact: badge carries no information, competes with SELECTED. Fix: drop UNLOCKED, keep SELECTED only. Effort S.
- **UI-049 [minor] Difficulty/grip jargon unexplained** — Evidence: `Asphalt · grip 100%`, EASY/MEDIUM/HARD chips (`main.js:12518-12529`). Impact: kids don't know grip % or what Hard changes. Fix: plain words ("Slippery when wet", "More traffic"). Effort S.
- **UI-050 [minor] Hero image swap can race** — Evidence: `setTimeout 180ms` swaps `src` after fade (`main.js:12540-12546`); rapid row taps queue multiple swaps. Impact: hero image can lag/mismatch the highlighted row. Fix: token-check latest selection before swap. Effort S.
- **UI-051 [major] Modes screen is English-only despite i18n keys existing** — Evidence: mode cards hard-coded (`index.html:270-291`) while `mode.*.name/desc/tag` keys exist and hub uses them (`main.js:12757-12760`); stats English (`:13422-13438`). Impact: Urdu player hits a full English screen from hub. Fix: data-i18n on cards + keys for stats. Effort M.
- **UI-052 [minor] Time Trial and Checkpoint Rush share the clock icon** — Evidence: identical clock SVG (`index.html:276,286`). Impact: modes indistinguishable by icon. Fix: flag/checkpoint icon for rush. Effort S.
- **UI-053 [minor] Mode cards mix imagery types** — Evidence: city preview reused for Endless/Mission/Daily, car thumbnail for Free Drive (`index.html:271-290`). Impact: looks unfinished. Fix: per-mode preview renders. Effort M.
- **UI-054 [minor] No current-mode indication on Modes screen** — Evidence: `refreshModes` sets stats only (`main.js:13422-13438`). Impact: player can't see which mode hub PLAY will start. Fix: SELECTED ring on hub mode card. Effort S.
- **UI-055 [minor] Sub-screen modes not signalled** — Evidence: Mission/Time Trial open pickers, others start instantly (`main.js:13402-13412`). Impact: tap expectation mismatch. Fix: "Choose…" chevron/hint on picker modes. Effort S.
- **UI-056 [major] Mission rows are dense and repeat state 4×** — Evidence: tier+star+name+desc+objective+reward+status+bar+PLAY per row (`main.js:13476-13502`); done rows show ✓ Done, ✓ COMPLETED, gold star, reward claimed. Impact: scanning cost high on phone; desc and objective often duplicate. Fix: merge desc/objective, one status. Effort M.
- **UI-057 [minor] Mission progress bar is binary 0/100%** — Evidence: bar width done?100:0 (`main.js:13490`). Impact: implies tracking that doesn't exist. Fix: remove bar or store best attempt progress. Effort S.
- **UI-058 [minor] Map tabs duplicate progress** — Evidence: `Sunset City (0/5) ★0/5` (`main.js:13443-13450`); summary repeats missions+stars (`:13455-13460`). Impact: redundant numbers, tab width on phone. Fix: one count. Effort S.
- **UI-059 [minor] Locked mission reason only in title** — Evidence: `title="Finish the previous mission…"` (`main.js:13499`). Impact: touch kids get a dead grey PLAY. Fix: visible lock line under name. Effort S.
- **UI-060 [minor] Time-trial map picker is a second map list** — Evidence: `#ttmaps` duplicates map rows with best times (`index.html:327-340`, `main.js:13506-13518`). Impact: two map UIs to maintain/learn. Fix: reuse map select with mode context. Effort M.

## Garage, upgrades, customise, photo

- **UI-061 [major] Selected state stated three times** — Evidence: desk-garage.png: green pill "SELECTED — this is the car you drive", disabled `✓ SELECTED` button, thumbnail SELECTED, plus "All cars unlocked!" line. Impact: panel space wasted, disabled primary looks broken. Fix: one status, DRIVE button stays enabled. Effort S.
- **UI-062 [major] DRIVE stays enabled for locked car, fails after tap** — Evidence: `btn-garage-drive` handler toasts (`main.js:15740-15752`). Impact: error-after-action pattern; same for BUY ALL etc. Fix: label becomes unlock requirement. Effort S.
- **UI-063 [minor] "SKIP AHEAD — BUY NOW" monetisation language** — Evidence: `main.js:15720-15730`. Impact: implies pay-to-skip to kids even though coins are earned. Fix: "Unlock now · n coins". Effort S.
- **UI-064 [major] Garage stats are not kid-readable** — Evidence: desk-garage.png `Accel 6.1 m/s²`, `Braking 17.0 m/s²`, `4.22 m × 2.10 m`, handling % with no baseline (`main.js:15690-15710`). Impact: numbers meaningless to target age. Fix: words + bars ("Quick off the line"), drop dimensions or move to details. Effort M.
- **UI-065 [minor] Same stat, different bar scale garage vs upgrades** — Evidence: handling max 1.3 garage vs 1.4 upgrades; braking 24 vs 26 (`main.js:15700,15960`). Impact: bar jumps between screens for same car. Fix: shared scale constants. Effort S.
- **UI-066 [minor] 0–100 precision inconsistent** — Evidence: hub `7.0 s`, garage `6.95 s` (desk shots). Impact: looks like different cars. Fix: 1 decimal everywhere. Effort S.
- **UI-067 [minor] Thumbnail images hidden on short landscape** — Evidence: `.thumb img{display:none}` (`css/main.css:3301`). Impact: car recognition by image lost exactly on phones; text pills only. Fix: keep 56px image, hide name instead. Effort S.
- **UI-068 [minor] Rotate buttons duplicate drag, glyph icons** — Evidence: `⟲ ⟳` buttons (`index.html:259-262`) + drag hint. Impact: two mechanisms, unclear glyphs, no labels. Fix: keep drag + hint, or labelled buttons. Effort S.
- **UI-069 [minor] Garage message scrolls panel to bottom** — Evidence: `garageMsg` scrollIntoView (`main.js:15650-15660`). Impact: context/DRIVE button jumps after buy errors. Fix: toast or inline message near button. Effort S.
- **UI-070 [major] Upgrades screen English-only + terminology clash** — Evidence: title UPGRADES, tab PERFORMANCE, "TUNING · 6 TRACKS × 5 LEVELS" (`index.html:324-360`), dynamic strings `main.js:15910-15990`. Impact: three names for one thing; Urdu breaks. Fix: pick one term, i18n. Effort M.
- **UI-071 [major] BUY ALL spends with no confirmation** — Evidence: `btn-up-buyall` handler (`main.js:15990-16010`); same pattern shop/customise reset. Impact: one accidental tap drains coins. Fix: confirm sheet for large spends. Effort S.
- **UI-072 [minor] Upgrade rows clickable but not focusable** — Evidence: row div onclick selects part (`main.js:15940-15955`). Impact: keyboard/gamepad cannot select part/view in showroom. Fix: button or tabindex+role. Effort S.
- **UI-073 [minor] Upgrade previews show raw decimals** — Evidence: handling `1.23`, grip decimals (`main.js:15930-15945`). Impact: false precision, kid-hostile. Fix: % or words. Effort S.
- **UI-074 [major] Customise shows only owned items** — Evidence: `refreshCustomise` (`main.js:16321-16358`) lists owned paints/wheels/stickers only. Impact: player can't see what exists or how to earn it (collection does this elsewhere). Fix: locked silhouettes with source hint. Effort M.
- **UI-075 [minor] Raw lowercase IDs as labels** — Evidence: gloss/matte/standard/neon, de-hyphenated sticker ids (`main.js:16330-16350`); same in collection. Impact: unfinished feel. Fix: display names in data. Effort S.
- **UI-076 [minor] Underglow/flame swatches have no aria-label** — Evidence: swatch builder (`main.js:16335-16345`); paint swatches do. Impact: SR hears "button". Fix: label all swatches. Effort S.
- **UI-077 [minor] Reset Look has no confirmation/undo** — Evidence: `btn-cust-reset` (`main.js:16358`). Impact: accidental tap wipes whole look. Fix: confirm or undo toast. Effort S.
- **UI-078 [major] Photo mode: two gold primaries, download may be stale** — Evidence: CAPTURE + DOWNLOAD PNG both gold (`index.html:800-812`); download href set on capture only. Impact: downloading before capture gives old/empty image. Fix: one primary, disable download until capture. Effort S.
- **UI-079 [minor] Photo settings reset every visit** — Evidence: `resetPhotoView()` on exit (`main.js:16480-16490`). Impact: reapply filter/FOV/time each time. Fix: persist in session. Effort S.
- **UI-080 [minor] "FOV" jargon** — Evidence: `index.html:806`. Impact: kids don't know field of view. Fix: "Zoom". Effort S.

## Shop, events, quests, road pass, achievements, collection, leaderboard, profile, onboarding

- **UI-081 [major] Shop English-only, balance unformatted, no spend confirm** — Evidence: `SHOP_ITEMS`/`refreshShop` (`main.js:12877-12928`), `$('shop-coins').textContent = save.coins` (`:12908`). Impact: Urdu break + accidental gem spend. Fix: i18n, fmtCoins, confirm for gems. Effort M.
- **UI-082 [minor] Shop tiles don't preview the item** — Evidence: wheels/stickers generic icons (`main.js:12912-12920`). Impact: buying blind. Fix: render swatch/sticker art. Effort M.
- **UI-083 [minor] Crate purchase doesn't go to crate** — Evidence: buy handler toasts only (`main.js:12922`). Impact: bought spin, no path offered. Fix: toast action / navigate. Effort S.
- **UI-084 [minor] Events: NO SPINS button still navigates; class gate unexplained** — Evidence: `refreshEvents` (`main.js:12852-12868`). Impact: inconsistent disabled pattern; "NEEDS EPIC+" jargon with no route to Epic. Fix: consistent state + hint. Effort S.
- **UI-085 [minor] Weekly Challenges back goes to menu, not events** — Evidence: quests back fixed (`main.js:13670` area) vs events entry (`:12860`). Impact: lost place. Fix: return stack (UI-020). Effort S.
- **UI-086 [major] Quests/road pass/achievements/collection/profile dynamic text English-only** — Evidence: `refreshQuests`, `refreshRoadPass` (`main.js:16241-16253`), `refreshAchievements` (`:12300-12342`), `refreshCollection` (`:16254-16286`), `refreshProfile` (`:16105-16155`). Impact: Urdu coverage ends at hub/settings shell. Fix: keys per renderer (largest i18n chunk). Effort L.
- **UI-087 [minor] Road pass: 30 rows, no jump-to-current, no claim-all** — Evidence: `refreshRoadPass` renders all tiers. Impact: long scroll, repeated taps. Fix: scroll to current tier, Claim All, XP-to-next sticky header. Effort M.
- **UI-088 [minor] Achievement rows dense; NEW marked seen before seen** — Evidence: icon+name+NEW+desc+progress+rarity+category+status+bar (`main.js:12320-12340`); seen flag set on open. Impact: scanning load; NEW badge lost if not scrolled to. Fix: two-line rows, mark seen when visible. Effort M.
- **UI-089 [minor] Locked achievements in red** — Evidence: inline `#ffb3b3` status (`main.js:12332`). Impact: "not yet" reads as failure to kids. Fix: neutral grey + lock. Effort S.
- **UI-090 [minor] Collection missing items show name + "?"** — Evidence: `refreshCollection` (`main.js:16254-16286`); copy promises silhouette. Impact: mystery spoiled, hint still generic. Fix: silhouette art, per-item source. Effort M.
- **UI-091 [minor] Leaderboard: 10 filter chips, one-row daily board** — Evidence: `refreshLeaderboard` (`main.js:16201-16225`); profile duplicates a simpler board. Impact: dense portrait filters; "leaderboard" with only you, unexplained. Fix: collapse filters, explain local board, dedupe profile. Effort M.
- **UI-092 [major] Profile is an overloaded 50-row scroll** — Evidence: avatar/level/stats/best-by-map/badges/50 level rows/name/helmet/board/players (`main.js:16105-16155`). Impact: key actions (switch player) buried at bottom. Fix: sections/tabs, collapse level rewards to current±2. Effort M.
- **UI-093 [major] Player name interpolated into innerHTML unescaped** — Evidence: profile/leaderboard name + change-name input value (`main.js:16120-16145,16210-16220`). Impact: name with `<` or `"` breaks layout/attribute. Fix: textContent / escape helper. Effort S.
- **UI-094 [minor] Helmet colour shown as unlabelled dot; profile swatches unlabelled** — Evidence: `main.js:16130,16150`; onboarding labels announce hex codes. Impact: colour meaning/name unavailable. Fix: colour names. Effort S.
- **UI-095 [major] Onboarding English-only, preset vs typed name unclear** — Evidence: `index.html:652-661`, handlers `main.js:16060-16100`; preset overwrites input silently. Impact: first-run screen breaks Urdu; name choice confusing. Fix: i18n + selected state sync. Effort M.
- **UI-096 [minor] "LET'S DRIVE!" wrong for add/switch player** — Evidence: same button label all entry points (`index.html:660`). Impact: adding a sibling profile promises driving. Fix: context label (Save/Add). Effort S.
- **UI-097 [minor] Name/avatar picks lack pressed state; name chips may be <44px** — Evidence: `.name-pick` padding-only (`css/main.css:1100` area), no aria-pressed. Impact: touch + SR. Fix: min-height 44, aria-pressed. Effort S.
- **UI-098 [polish] Avatar set reads kids-app, not automotive** — Evidence: fox/panda/shark/rainbow line icons (`js/icons.js`). Impact: clashes premium direction (though kid-friendly). Fix: helmet/visor/car-badge avatars. Effort M.

## Settings

- **UI-099 [major] "Live frame rate 0 FPS" in menu** — Evidence: desk-settings.png shows 0 FPS; updater `main.js:14821`. Impact: alarming false signal; player thinks game broken. Fix: show — when not driving, or real menu FPS. Effort S.
- **UI-100 [major] Settings depth/jargon vs kid audience** — Evidence: pixel ratio, bloom, particles, FPS cap, ambience, interface sounds (`index.html:385-470`). Impact: settings unusable without adult. Fix: Simple/Advanced split; plain words first. Effort M.
- **UI-101 [minor] Tab label duplicated as section heading** — Evidence: desk-settings.png GRAPHICS tab + GRAPHICS heading; same all tabs. Impact: wasted vertical space on phone. Fix: drop heading. Effort S.
- **UI-102 [major] Reset Defaults always in footer, no confirmation** — Evidence: footer beside DONE (`index.html:540-545`), handler resets language/accessibility/controls too. Impact: one tap wipes Urdu + accessibility setup. Fix: confirm, scope to current tab or move into Profile & Data. Effort S.
- **UI-103 [minor] DONE label hides destination** — Evidence: settings returns to origin (`settingsReturn`, `main.js:11512,13700`) but label is DONE. Impact: pause→settings→DONE surprise. Fix: BACK TO PAUSE/MENU label. Effort S.
- **UI-104 [minor] Settings remembers last tab** — Evidence: tab state persists in session. Impact: reopening lands on Profile/Accessibility, not Graphics. Fix: always open Graphics, or remember per origin. Effort S.
- **UI-105 [major] Controls/Accessibility/Profile tabs largely English-only** — Evidence: static rows `index.html:440-540` without data-i18n; keybind capture/toasts English (`main.js:8784-8800`). Impact: Urdu players can't rebind or set accessibility. Fix: i18n pass. Effort M.
- **UI-106 [minor] Keybind capture: Esc doesn't cancel, Tab unlisted as reserved** — Evidence: reserved set includes Tab (`main.js:8784`), copy omits it; Esc attempts bind + toast. Impact: capture feels trapped. Fix: Esc cancels, copy lists all reserved. Effort S.
- **UI-107 [minor] Seed entry is unexplained jargon** — Evidence: "Friend seed" + placeholder `SUN-E9IX` (`index.html:443`). Impact: placeholder mistaken for real code. Fix: explain or move to Daily Challenge. Effort S.
- **UI-108 [minor] Tilt calibrate gives no success feedback** — Evidence: handler `main.js:12050` area, no toast. Impact: player doesn't know it worked. Fix: toast + centre indicator. Effort S.
- **UI-109 [minor] Auto-graphics note clipped by scroll fade** — Evidence: desk-settings.png bottom note half-faded at panel-body mask. Impact: explanatory text unreadable until scroll. Fix: fade only when more content below. Effort S.
- **UI-110 [minor] Import save replaces current save** — Evidence: copy warns (`index.html:525-535`); verify confirm exists in handler before shipping fix. Impact: child can wipe progress with a file. Fix: explicit confirm naming current player/level. Effort S.
- **UI-111 [polish] Rows have large empty middles on desktop** — Evidence: desk-settings.png label left, control far right. Impact: eye travel, sparse premium feel. Fix: max panel width / two-column. Effort S.
- **UI-112 [minor] Language switch doesn't re-render built dynamic screens** — Evidence: `applySettings` re-renders menu/maps/garage only (`main.js:11919-11935`). Impact: open shop/quests stay in old language. Fix: re-run active screen refresher. Effort S.

## HUD (chase + cockpit), touch, tutorial, toasts

- **UI-113 [major] Phone speed strip numbers unlabelled** — Evidence: phone-low-city/snow.png: speed + coins + score + distance, coin/score labels hidden by CSS (`css/main.css:3400` area). Impact: kid doesn't know middle numbers. Fix: tiny icons above each number. Effort S.
- **UI-114 [minor] KM/H unit 9px on phone landscape** — Evidence: `css/main.css:3410` area; phone shots. Impact: unit illegible, mph/kmh confusion. Fix: min 10.5px. Effort S.
- **UI-115 [major] Objective chip truncates on phone** — Evidence: 11px, max-width 205px/25vw, nowrap ellipsis, progress bar hidden (`css/main.css:3380-3420`). Impact: mission goal cut mid-word in Urdu especially. Fix: two-line chip for missions, keep bar. Effort M.
- **UI-116 [major] Phone hides assist/lights/drift state chips** — Evidence: `display:none!important` group (`css/main.css:3404`). Impact: lane assist/speed limit/headlights state invisible while driving. Fix: one combined status dot row. Effort S.
- **UI-117 [minor] Lights/mute unreachable on phone HUD** — Evidence: hidden on phone; only in pause. Impact: headlights needed quickly at night. Fix: auto-lights note or long-press camera. Effort S.
- **UI-118 [minor] Camera mode word hidden on phone** — Evidence: icon-only camera button in phone shots. Impact: chase vs cockpit state unknown; return path unclear. Fix: tiny CHASE/COCKPIT label under icon. Effort S.
- **UI-119 [minor] Nitro meter detached and unlabelled on phone** — Evidence: phone shots: long empty pill above pedals, no NITRO label, cooldown text hidden. Impact: meter not associated with pedal. Fix: arc around NITRO pedal. Effort M.
- **UI-120 [minor] Nitro button text overwritten in English** — Evidence: `COOLING/NITRO READY!/NITRO` hard-coded (`main.js:10105-10110`) defeating data-i18n. Impact: Urdu HUD breaks at core control. Fix: t() keys. Effort S.
- **UI-121 [minor] Touch nitro pedal has no ready/cooldown state** — Evidence: only `:active` styling (`css/main.css:3720` area). Impact: player taps early, gets English toast. Fix: fill/glow state on pedal. Effort S.
- **UI-122 [minor] DRIFT is a floating disc between road and pedals** — Evidence: phone shots. Impact: distracts, hold-nature unclear. Fix: integrate into pedal cluster, label HOLD. Effort S.
- **UI-123 [minor] Pedals are discs, not pedals; STEER label hidden** — Evidence: phone shots; BRAKE/GAS/NITRO circles, wheel label hidden landscape. Impact: automotive realism weaker; first-time kid guidance lost. Fix: pedal-shaped, keep micro-labels. Effort M.
- **UI-124 [major] Desktop HUD duplicates combo/nitro/lights/drift** — Evidence: `#hud-combo` + `#hud-combo-meter`; nitro button + touch pedal; LIGHTS button + `#hud-lights` chip; DRIFT button + drift chip (`index.html:60-130`). Impact: congestion, conflicting states. Fix: one element per system. Effort M.
- **UI-125 [minor] Cockpit shows two steering wheels** — Evidence: touch wheel remains over 3D cockpit wheel (code: touch layer state-independent). Impact: visual duplication. Fix: fade touch wheel rim in cockpit, keep hub/grip affordance. Effort M. (No cockpit screenshot supplied — code-evidenced.)
- **UI-126 [major] Toast queue hides messages on phone but timers still expire them** — Evidence: `#ach-toast .toast-item:nth-child(n+2){display:none}` phone rule; queue removes after 4.1s regardless (`js/ui.js:14-18`). Impact: achievement/unlock toasts can expire unseen. Fix: show sequentially, pause timer while hidden. Effort S.
- **UI-127 [minor] Toasts/popups not announced to assistive tech** — Evidence: no aria-live on `#ach-toast`/popup layer (`index.html:140-145`); captions are live (good). Impact: SR misses rewards. Fix: polite live region mirroring toasts. Effort S.
- **UI-128 [minor] Event stacking: popup+toast+caption+sound+vibration together** — Evidence: honk/powerup/checkpoint/weather handlers (`main.js:9500-10220`). Impact: sensory pile-up, centre-screen noise. Fix: one channel per event class. Effort M.
- **UI-129 [major] Tutorial is English-only and keyboard-first** — Evidence: `TUT_STEPS` (`main.js:9999-10007`) step 1 = A/D/arrows even on phone; Step x of 6 + Skip English. Impact: first-run guidance fails Urdu + touch kids. Fix: i18n + device-aware steps. Effort M.
- **UI-130 [minor] Pip mascot conflicts premium direction** — Evidence: hub tip/tutorial/weather tip cartoon (`index.html:190`, css pipbob). Impact: toy-like against automotive brief. Fix: restyle as dashboard assistant glyph or remove. Effort M.
- **UI-131 [minor] Weather chip drops grip/bar on phone** — Evidence: phone-low-snow.png `Light Snow / BRAKE EARLY` only. Impact: grip info lost when most needed. Fix: keep 3-dot grip indicator. Effort S.
- **UI-132 [minor] Gold popup text over snow ~1.4:1 contrast** — Evidence: popup has shadow, no solid bg (`css/main.css:83-90`); `#ffd34d` on snow. Impact: coin popups illegible on Snow Peaks. Fix: dark chip behind popup text. Effort S.
- **UI-133 [minor] Combo countdown decimal unreadable at speed** — Evidence: meter label `x3 · 4.2s` (`main.js:10060` area). Impact: noise. Fix: bar only + integer. Effort S.
- **UI-134 [minor] FPS counter can overlap weather/objective on phone** — Evidence: FPS repositioned left under buttons (`css/main.css:3425` area). Impact: debug UI over gameplay info. Fix: hide FPS on phone unless setting on (verify default). Effort S.
- **UI-135 [polish] Horn and mute icons near-identical speakers** — Evidence: `js/icons.js` speaker paths. Impact: desktop confusion. Fix: horn = trumpet, mute = speaker+slash (partially done). Effort S.

## Pause, game-over, results, level-up, unlock, spin, rotate/install/update, loading

- **UI-136 [major] Pause duplicates stats and ignores mph** — Evidence: info line + 4 stat boxes (`index.html:560-585`); speed always km/h (`main.js:12652-12660`). Impact: clutter + wrong unit. Fix: one stat set, fmtSpeed. Effort S.
- **UI-137 [minor] Pause has 7 buttons incl. duplicated HUD controls** — Evidence: camera/lights/sound + resume/restart/settings/menu (`index.html:570-585`), labels English. Impact: decision load mid-run. Fix: group toggles as icon row. Effort S.
- **UI-138 [major] Results footer has 7 buttons** — Evidence: DRIVE AGAIN/GARAGE/MENU/SPIN/PHOTO/SCORE CARD/REPLAY (`index.html:600-625`). Impact: wraps multi-row on phone, competes with breakdown; primary action diluted. Fix: 2 primary + overflow row. Effort M.
- **UI-139 [minor] Results/game-over repeat coins/XP/progress 3×** — Evidence: stat boxes + breakdown + reward pops + XP bar (`main.js:13280-13390,13608-13612`). Impact: reading load after every run. Fix: breakdown only, pops inline. Effort M.
- **UI-140 [minor] Stat-box numbers unformatted vs breakdown formatted** — Evidence: game-over stats raw (`main.js:13608-13612`), breakdown toLocaleString. Impact: same number two formats one screen. Fix: fmt helpers. Effort S.
- **UI-141 [minor] Reward cell shows "—"/"NEW BEST"** — Evidence: results reward logic (`main.js:13320` area). Impact: column meaning breaks. Fix: separate best banner, reward always amount. Effort S.
- **UI-142 [minor] Reward pops delayed 0.9–1.35s** — Evidence: animation delays (`css/main.css:1360-1362` usage). Impact: player taps away before seeing reward. Fix: ≤0.4s stagger. Effort S.
- **UI-143 [major] Level-up/unlock cards English-only, stack over results** — Evidence: `showLevelUp` (`main.js:13253-13265`), `showUnlockCelebration` (`:12105-12135`). Impact: biggest celebration moments break Urdu; Esc issue UI-003. Fix: i18n + overlay stack. Effort M.
- **UI-144 [minor] Unlock DRIVE vs SELECT unexplained; multi-unlock acts on newest only** — Evidence: `main.js:12105-12135`. Impact: choice confusion. Fix: label outcomes, per-car select. Effort S.
- **UI-145 [minor] Spin terminology rotates: Spin/Mystery Crate/prize wheel** — Evidence: events/shop/collection/results labels. Impact: kid can't connect earn→open. Fix: one name everywhere. Effort S.
- **UI-146 [minor] Spin result is instant text, crate doesn't open** — Evidence: `refreshSpin`/open handler (`main.js:16355-16380`); crateBob idle only. Impact: anticlimax for reward moment. Fix: open animation + reward reveal. Effort M.
- **UI-147 [minor] Disabled spin button label is a sentence** — Evidence: `NO SPINS — DRIVE 500 m+ TO EARN ONE` (`main.js:16362`). Impact: wraps, button-as-paragraph. Fix: short label + hint line. Effort S.
- **UI-148 [minor] Rotate gate back label lies** — Evidence: label BACK TO MENU but returns to `rotateReturn` (`main.js:11527`). Impact: wrong destination text. Fix: generic BACK. Effort S.
- **UI-149 [minor] Rotating to portrait mid-run has no gate/pause** — Evidence: rotate gate only guards drive start (`main.js:11519-11527`); resize handler only auto-starts pending drive (`:13928`). Impact: portrait HUD squeeze mid-run. Fix: auto-pause + rotate prompt. Effort M.
- **UI-150 [minor] Update toast can cover nav/pedals; RELOAD mid-run unwarned** — Evidence: fixed bottom-centre toast (`index.html:920` area). Impact: blocked controls, lost run. Fix: suppress during play, warn on reload. Effort S.
- **UI-151 [minor] Install note overwrites translated text in English** — Evidence: inline PWA script sets note text; iOS steps English (`index.html:880-910`). Impact: Urdu install flow breaks. Fix: i18n keys. Effort S.
- **UI-152 [major] Loading failure shows raw error, no retry** — Evidence: catch writes `FAILED TO LOAD + e.message` (`main.js:17130` area). Impact: dead end, technical text to kids. Fix: friendly message + Retry button. Effort S.
- **UI-153 [minor] Loading text shows MB jargon, overwrites i18n** — Evidence: `LOADING … 1.2 / 4.3 MB` (`main.js:7112`) vs translated `loading.map` (`:12499`). Impact: meaningless to kids, Urdu lost. Fix: percent + friendly line. Effort S.
- **UI-154 [minor] Loading tip rotates every 3s** — Evidence: `main.js:12722`. Impact: unreadable for slow readers. Fix: one tip per load. Effort S.
- **UI-155 [minor] WebGL fail screen English + jargon** — Evidence: `index.html:30-45` hardware acceleration text. Impact: kid/Urdu dead end. Fix: plain bilingual message. Effort S.
- **UI-156 [minor] Replay is a still photo, not a replay** — Evidence: replay overlay shows one frame + stats (`index.html:830-845`). Impact: label overpromises. Fix: rename Highlight Photo or animate frames. Effort S/M.
- **UI-157 [polish] Score Card downloads with no preview** — Evidence: results handler (`main.js:13560` area). Impact: mystery file. Fix: preview sheet like photo. Effort M.

## Urdu / RTL

- **UI-158 [major] Core table complete (391/391) but most dynamic UI bypasses it** — Evidence: EN/UR key counts equal in `js/i18n.js`; hard-coded strings across renderers (UI-051/070/081/086/095/105/120/129/143). Impact: Urdu is a hub/settings shell over English game. Fix: renderer-by-renderer keys; add lint for hard-coded UI strings. Effort L.
- **UI-159 [major] No bundled Urdu font** — Evidence: Fredoka/Rubik unicode-ranges are Latin-only (`css/tokens.css`); Urdu falls to system font. Impact: Nastaliq rendering/line-height varies by device, clipping risk untestable. Fix: bundle Noto Nastaliq Urdu subset. Effort M.
- **UI-160 [minor] Back arrow points wrong way in Urdu** — Evidence: `common.back` Urdu keeps `←` (`js/i18n.js`). Impact: RTL back should point right. Fix: `→` in Urdu strings / CSS flip. Effort S.
- **UI-161 [minor] Carousel/garage prev-next chevrons don't flip in RTL** — Evidence: physical `‹ ›` buttons, no `[dir=rtl]` flip. Impact: direction semantics reversed. Fix: transform scaleX(-1) in RTL. Effort S.
- **UI-162 [minor] Numbers/dates use browser locale, not UI language** — Evidence: `toLocaleString()`/`toLocaleDateString()` no locale arg (70 call sites). Impact: grouping/date format mismatches selected language. Fix: pass `ur-PK`/`en-GB` from setting. Effort S.
- **UI-163 [minor] Letter-spacing/uppercase reset incomplete for Urdu** — Evidence: resets cover h2/buttons/nav/hero (`css/main.css` RTL block) but not hub tip label, pills, calendar, HUD chips, rarity, stat labels. Impact: broken Nastaliq joins where tracking applies. Fix: global `[dir=rtl]{letter-spacing:normal}`. Effort S.
- **UI-164 [minor] Fixed-height chips/nav risk Urdu clipping** — Evidence: hub nav, calendar, objective/weather nowrap ellipsis, settings tabs 11px. Impact: Nastaliq ascenders/descenders cut. Fix: min-height + line-height 1.9 audit at phone sizes. Effort M.
- **UI-165 [polish] Urdu register slips** — Evidence: gendered `سمجھ گیا`, informal `تم`, vague `آسانی` for accessibility, transliterations (`js/i18n.js`). Impact: minor tone/clarity. Fix: native review pass. Effort S.
- **UI-166 [minor] Mixed-direction strings (codes/units) can reorder** — Evidence: Daily code, seed, XP/FPS/KM/H inside Urdu sentences. Impact: bidi jumble. Fix: `<bdi>`/unicode isolates around codes. Effort S.

## Design system, icons, numbers, spelling, animation

- **UI-167 [minor] Gold means everything** — Evidence: claim/pass/drive/buy/crate/photo/revive/level-up all gold. Impact: no hierarchy; primary vs reward indistinguishable. Fix: gold = reward only, cyan = go. Effort M.
- **UI-168 [minor] Token layers redefine same names repeatedly** — Evidence: `css/tokens.css` stacked eras; hard-coded colours throughout `main.css`/`main.js`. Impact: theme changes miss spots (UI-014/015). Fix: single token pass. Effort L.
- **UI-169 [polish] Coin/gem icon colours predate token palette** — Evidence: `#ffd34d/#35d0ff` in `js/icons.js` vs tokens `#f5b921/#38b6e3`. Impact: slight off-brand clash. Fix: align. Effort S.
- **UI-170 [minor] Text glyphs instead of icons** — Evidence: ★☆✓○●◉▶‹›▲▼⟲⟳ across screens. Impact: inconsistent weight/baseline, font-dependent. Fix: SVG icon set additions. Effort M.
- **UI-171 [minor] Backdrop blur everywhere (53 declarations)** — Evidence: panels/cards/HUD blur over live 3D; Low preset disables (good). Impact: Medium preset on entry phone risks menu jank. Fix: blur only top panel, solid cards below. Effort M.
- **UI-172 [minor] Double entrance animation (overlay + panel)** — Evidence: `screenIn` + `panelIn` both run (`css/main.css:2113-2120`). Impact: mushy transitions, perceived lag. Fix: panel only. Effort S.
- **UI-173 [minor] Dynamic lists rebuild innerHTML, losing focus/scroll** — Evidence: quests/achievements/shop/customise refreshers. Impact: after claim, focus resets to top; SR place lost. Fix: preserve focus by id. Effort M.
- **UI-174 [polish] Terminology drift** — Evidence: Upgrades/Performance/Tuning; Quests/Weekly Challenges/Missions; Road Pass/Season/Tier; Score Card/Replay/Photo; `event(s)` in results weather string; `NEEDS EPIC+`. Impact: learning load. Fix: glossary, one term each. Effort M.
- **UI-175 [polish] British spelling mostly consistent, watch "center" in code-facing copy** — Evidence: Customise/colour/favourite in UI; no customize/favorite found. Impact: low. Fix: keep glossary. Effort S.
- **UI-176 [minor] Small text is systemic** — Evidence: 654 px font-sizes in main.css; 11px ×50, 10.5px ×11, 10px ×10; nav/calendar/chips/stat labels 10.5-12px. Impact: kid readability at arm's length on phone. Fix: 12px floor for informational text. Effort M.
- **UI-177 [minor] Safe-area gaps to verify on device** — Evidence: strong safe-area use for HUD/hub/nav; garage thumbs/arrows, notif panel, sound prompt, update toast horizontal insets not covered. Impact: notch overlap possible. Fix: device check + insets. Effort S.
- **UI-178 [minor] Phone-landscape HUD rules gated on pointer:coarse + max-height:760** — Evidence: `css/main.css:3370` area. Impact: landscape phone reporting fine pointer/taller viewport gets congested desktop HUD. Fix: width/height-only fallback. Effort S.
- **UI-179 [polish] Desktop hub/garage waste width while phone crams** — Evidence: desk shots vs phone shots. Impact: two half-tuned layouts. Fix: desktop max-widths + richer cards (UI-035/111). Effort M.
- **UI-180 [minor] Achievement toast + popup duplicate during play** — Evidence: unlock path fires both (`main.js:12250` area). Impact: double interruption at speed. Fix: toast only while driving. Effort S.

## Strengths to preserve

Phone chase HUD keeps road centre clear (phone-low-city/snow/844-forest); steering wheel looks realistic; pedals/wheel/pause-camera-horn meet 44px; objective auto-fades in endless modes; core dark-panel contrast is strong (text-3 6.3:1, gold 10:1 on panel-solid); captions are aria-live; Low preset drops blur; safe-area handling is extensive; Urdu core table has zero missing keys; "No real money, ever" shop copy; rotate gate auto-starts pending drive on rotation.


---

# Apex Cockpit v1.11.0 — READ-ONLY AUDIT fragment: WEATHER, WORLD EVENTS, WILDLIFE/PEOPLE, EFFECTS, AUDIO

Scope read: `js/weather.js`, `js/world-events.js`, `js/effects.js`, `js/music.js`, `js/kids.js` (no world/weather/audio logic in it — progression only), `js/hills.js`, `data/maps.js`, the weather/world/extras/effects/audio sections of `main.js`, `tests/world-events.test.mjs`, `docs/KNOWN_ISSUES.md`. No game code modified.
Method: code reading with file:line evidence + Node simulations of the two pure directors and the hill field (60 km runs per map at 50/100/160–170 km/h, seed 7 unless stated; 200-seed first-event distribution; 100-seed first-weather distribution) + `npm test` (19/19 world-event tests pass, lint 0 errors / 10 warnings). Anything about how it *looks/sounds/feels on Waleed's phone* is marked UNVERIFIED — no device listening/viewing was done in this audit.
Sandstorm rule honoured: nothing below proposes changing the desert sandstorm's look/feel. Two items (WD-025, WD-077) only note where other systems interact with it, with fixes explicitly scoped to leave the storm itself untouched pending Waleed's own check.

## Simulation headline numbers (evidence base for many items)

- Weather duty cycle (intensity > 0.05): ~23–27% of run time at 50 km/h, **45–56% at 100–160 km/h** on every map. At 160 km/h minor weather is mostly dropped: forest fireflies 0/60 km, snow avalanche 1/60 km, city/highway fog 5 vs rain 16.
- First weather warning: median ~1,500 m on every map (p10 ~1,240 m, p90 ~1,700 m); at 50 km/h that is 87–94 s of driving before any weather.
- Calm mode weather over 60 km at 100 km/h: desert heathaze only (10 events); **forest, snow, city, highway: zero weather events ever**.
- World events: 1.1–1.5 events/km at 50–100 km/h, median start gap ~650–910 m; active phase alone is **43–59% of run time at 100–170 km/h** (warning time on top); hazards are ~35–44% of events; only 10–13 distinct types ever appear per map; repeats of the same type within 3 events occur 2–10 times per 60 km.
- Hills (20 km sample, seed 12345): max slope desert 7.1°, forest 6.6°, snow 6.6°, highway 4.9°, city exactly 0°; height range ±6.1/±4.4/±4.8/±3.8 m; max grade accel ≈0.97 m/s² (main.js:13996, 0.8·g·sin slope).
- Fog fairness: fogbank/fog fogFar 110 m, mist 120 m, rain/avalanche 150 m (js/weather.js:134-189). At a wet-road top speed of ~227 km/h (Storm, main.js:14059 topMsEff) 150 m is 2.4 s to a stationary obstacle; fogbank braking (Pocket Rocket: decel ≈8.0 m/s² via main.js:14066-14067) needs ~123 m to stop from 160 km/h — more than the 110 m fog.

## Existing vs missing interactivity (Waleed's requested living world)

| Requested | Exists | Weak | Missing |
|---|---|---|---|
| Falling trees (forest) | Fallen branch event, shoulder logs, stumps (main.js:10638-10679, 6695-6732) | Branch is already down, static, brush-through only | A tree actually falling (creak, lean, fall beside/onto shoulder, dust/leaf burst) — WD-097 |
| Rain coming | Warning banner 4 s ahead, ramp-in, streaks, wet road, puddles, splashes, droplets+wiper in cockpit, thunder glow (main.js:4237-4261, 9716-9731) | No approaching front: clouds *fade out* under weather instead of gathering (main.js:9670); rain points don't stream with speed (WD-013) | Darkening sky/cloud build-up before the warning, first-drops phase, drying road after (WD-101, WD-017) |
| Animals crossing roads | Rabbit hops out of outer lane to shoulder; tumbleweed crosses; deer roadside with honk-flee (main.js:10912-10920, 6951-7044) | Deer/goats/sheep/camel/fox never enter or cross the road; they are roadside statues with whole-body bob | A proper warned crossing (deer family, sheep with shepherd, ducks) with escape behaviour — WD-099 |
| Snow fog + snowfall | Fogbank (fog 110 m + heavy snow points + packed-snow grip + brake factor), ambient snow always on Snow Peaks, snowcloud event, aurora at night | "Light Snow" weather type is never scheduled (WD-003); no accumulation on road/car | Scheduled light-snowfall phases, snow build-up/melting, tyre tracks that persist |
| Desert sandstorm + dust | Sandstorm (PERFECT — untouched), dust wall, sideways dust, heathaze, dust devils, sand drifts, tumbleweeds, oasis, camels | Dust devils never cross the road; crosswind is constant, gust-free (WD-019, WD-020) | Sand left on road after storm (only if Waleed approves touching anything storm-adjacent — default: skip) |
| Hilly up/down roads | Real hills on desert/forest/snow/highway, grade accel, crest signs, hill HUD chip (js/hills.js, main.js:5414-5434) | City exactly flat; max ~7°; road is always dead straight — no curves anywhere | Curves/bends, steeper mountain grades, switchback feel (WD-103, WD-104) |
| Similar living world every map | 33 world events, per-map whitelists, day/night cycle, ambient particles on 3 maps, traffic everywhere | City/highway share identical weather schedule; generic events dilute map identity; sidewalks empty outside events; no ambient people/birds on most maps | Ambient life layer per map (people, birds, animals) independent of events (WD-066, WD-067) |

---

## A. WEATHER

**WD-001 [major] Weather is up nearly half the run at normal speeds** — Evidence: simulation above; durations 18–35 s + ramps (js/weather.js:84-193) with schedule gaps ~1.5–1.8 km between event starts at 100 km/h, so time-based durations stretch over more metres the faster you drive. Impact: "special" weather becomes the default state; clear-sky driving (the maps' identity) is the minority; banner/chip/grip changes constantly. Fix: scale duration or gaps with speed (distance-capped events), target ≤30% duty at 100 km/h; keep sandstorm cadence/feel as-is and take the reduction from minor/headline spacing on other maps first, checking desert with Waleed before any change there. Risk/effort: M (director-only, needs re-simulation).

**WD-002 [major] Minor weather silently disappears at high speed** — Evidence: sim — at 160 km/h fireflies 0, avalanche 1, fog 5 vs rain 16 per 60 km; drop logic js/weather.js:431-438 discards overdue minors when a headline is due. Impact: fast drivers (and the Storm/Solar Fang owners) never see fireflies/avalanche/fog variety; content built but unseen. Fix: protect one minor per cycle (delay headline instead of dropping minor, or distance-cap headline duration per WD-001). Risk/effort: M.

**WD-003 [major] "Light Snow" (snowfall) is dead content — never scheduled** — Evidence: `generateMore` snow branch pushes only fogbank+avalanche (js/weather.js:268-274); snowfall exists in defs/whitelist/i18n/map-forecast card (js/weather.js:116-124, main.js:12521) and as ambient chip label (main.js:9589-9590) but no schedule entry ever creates it; only a debug force can. Its tip also says "road is a little slippery" while grip is null and the chip says grip OK. Impact: Snow Peaks alternates fogbank/avalanche only; forecast card promises weather that never happens. Fix: schedule snowfall as the gentle minor between fogbanks (also fixes WD-004 for snow); align tip/grip text. Risk/effort: S.

**WD-004 [major] Calm mode = no weather at all on 4 of 5 maps** — Evidence: sim (60 km, 100 km/h): forest/snow/city/highway zero events; only desert heathaze survives. Causes: every forest/city/highway/snow scheduled type is hazard or calmSuppress (fireflies js/weather.js:165), and snowfall is unscheduled (WD-003). Header comment promises "gentle non-hazards may still appear" (js/weather.js:21-22). Impact: accessibility mode removes a headline feature instead of softening it; kids in Calm get a deader world. Fix: add/allow one gentle type per map in Calm (snowfall, fireflies without dusk-darkening, light mist visual-only, heathaze already works). Risk/effort: M.

**WD-005 [minor] City and Highway weather are the identical schedule** — Evidence: shared else-branch (js/weather.js:284-290); sim sequences byte-identical for same seed. Impact: two maps feel the same meteorologically; highway has no identity (no crosswind gusts, no heat shimmer, no storm cells). Fix: differentiate (highway: longer rain, rare gust front; city: shorter showers, fog more common). Risk/effort: S.

**WD-006 [minor] First weather at ~1.5 km — short/slow runs never see it** — Evidence: sim median 1,500 m; at 50 km/h ≈90 s; a kid crashing/ quitting inside 1 km sees no weather system at all. World events start at 350 m by contrast (js/world-events.js:36). Fix: first gentle/headline warning at ~700–900 m (keep hazard fairness: warning + ramp still apply), or a guaranteed gentle moment early. Risk/effort: S. (Desert first sandstorm timing — check with Waleed; a heathaze-first option avoids touching storm cadence.)

**WD-007 [minor] Warning is fixed 4 s of time, not distance/speed-aware** — Evidence: WARNING_SECONDS=4 (js/weather.js:25); at 245 km/h that is 272 m of travel, at 30 km/h 33 m; if the car stops on the trigger point the warning still counts down and weather starts on a stationary car (update is time-driven, js/weather.js:420-475). Impact: inconsistent preparation distance; stopped-car weather feels arbitrary. Fix: warn by max(4 s, ~150 m) and pause warning countdown below ~10 km/h. Risk/effort: S.

**WD-008 [polish] No forecast UI despite director support** — Evidence: `nextEvent()` exists (js/weather.js:496-504) but main.js never reads it; chip only says "Clear skies" (main.js:9592); map card shows 2 static types (main.js:12518-12524) and omits dustdevil/fireflies/avalanche. Impact: weather always feels like an ambush; planning ("rain in 800 m") is a free delight. Fix: chip sub-line or map-card full whitelist + in-run "Rain in ~600 m" when close. Risk/effort: S.

**WD-009 [major] Fog fairness floor is speed-blind** — Evidence: fogFar 110–150 m (js/weather.js:134-189) vs wet top speed ~227 km/h and fogbank stopping distance ~123 m from 160 km/h (see headline numbers); fairness comment only guarantees a car 1.5 s ahead (js/weather.js:17-18), which fails above ~180 km/h vs slow traffic and at any speed vs a stationary barrier/branch. Impact: late-game fast cars can be put in unavoidable-feeling situations in fog/rain. Fix: speed-aware fog floor (fogFar ≥ stopping distance at current speed × margin) or weather speed advisory + stronger top-speed cap in fog. Risk/effort: M.

**WD-010 [minor] Mist and fog are visually the same thing** — Evidence: both particle:'mist' (js/weather.js:175-193) but wxOn only enables dust/snow points (main.js:9750-9752), so neither spawns particles; only fog near/far/colour lerp differs, and fog colour is then lerped 80% toward horizon colour (main.js:9662), washing out the def colour. Impact: two weather types, one look; forest mist has no drifting patches between trees. Fix: enable a slow, large, soft mist point layer (recycled ahead, never at lens) for mist/fog with different density/height. Risk/effort: M.

**WD-011 [minor] Heat haze reads as fast sideways dust, not shimmer** — Evidence: heathaze particle 'dust' mul 0.5 (js/weather.js:99-106) → wx points blown at 14–28 m/s sideways (main.js:4305) plus dust-wall wobble (main.js:9745-9748); no refraction/shimmer on road. Impact: desert "gentle moment" looks like a mini dust storm. Fix: much slower/fainter points + horizon wobble only, or a cheap road-shimmer strip. Risk/effort: S.

**WD-012 [minor] Avalanche is fog + bursts, no slide** — Evidence: def has grip null, no surface (js/weather.js:140-148); visuals are snow points + white burstAt puffs every 0.8 s + blip/vibrate (main.js:9814-9828). No snow wall, no road narrowing, no rumble build-up, nothing crosses the road. Impact: headline snow event under-delivers vs its name/warning. Fix: roadside snow plume mesh sweeping down one side (never burying lanes), growing rumble, sign; keep lanes clear. Risk/effort: M.

**WD-013 [major] Rain doesn't stream with speed** — Evidence: rain drops fall 26 m/s + 2.5 m/s sideways, z never changes relative to camera (main.js:4237-4261); volume follows camera x/z. At 160 km/h real rain should slant/stream toward the car; here it is a falling curtain glued to the camera. Impact: speed sensation and rain realism both suffer; drops hang at fixed depths. Fix: add dz-based z streaming + speed slant, recycle ahead (keep ≥14 m lens clearance, main.js:3824). Risk/effort: S.

**WD-014 [minor] Rain falls through everything** — Evidence: single points volume x±25, y0–28 (main.js:3821-3826), no occlusion by buildings/trees/car; splashes only on road rings (main.js:4484-4522). Impact: rain inside the oasis/bridge/market awnings, through the player car in chase view. Fix: accept for points (cheap) but add splash/spray on car roof + awning drip lines in market; document as known approximation. Risk/effort: M.

**WD-015 [minor] Droplets/wiper are cockpit-only; chase view stays dry** — Evidence: dropletPlane/camWiper visible only in cockpit (main.js:4249-4261); single wiper blade, sine sweep, no wiper sound, droplet texture creep only (main.js:4257-4259). Impact: default chase camera (most kids) gets no "rain on lens" feedback. Fix: very subtle chase lens droplets at high intensity (kid-safe opacity cap) + soft wiper squeak in cockpit. Risk/effort: S.

**WD-016 [minor] Thunder/lightning is a glow with no bolt and no distance logic** — Evidence: exposure/hemi lift ≤10%/16%, 0.9 s pulse, thunderSound at same instant (main.js:9716-9731); also thunder at every rain start (main.js:9813). No sky bolt, no flash-to-rumble delay, never in fog/mist. Impact: fine for kid-safety but reads as a brightness wobble; start-of-rain thunder every time becomes predictable. Fix: distant bolt sprite on horizon (Reduce Motion/Calm off, as now) + delayed rumble; start thunder only sometimes. Risk/effort: S.

**WD-017 [minor] No drying phase after rain** — Evidence: roadWetIntensity follows director intensity down ramp-out then dry (main.js:4224-4236, 4667-4692); puddles hide at wet ≤0.05 (main.js:4583); cleared text says "road drying!" (js/weather.js:160) but grip/sheen end with the event. Impact: abrupt dry road; missed teaching moment (wet grip lingers). Fix: 20–40 s drying tail with fading sheen/puddles and grip easing back. Risk/effort: S.

**WD-018 [minor] Dust devils never cross the road** — Evidence: cones fixed at x −13/+14, z scrolls at 0.35× speed, recycle at z>−25 (main.js:4314-4324, 9779-9789); crosswind applies to car while cones stay roadside. Impact: named hazard is scenery; push feels uncaused. Fix: one devil crosses slowly far ahead with warning already given, escape/no-collision, push only while near it. Risk/effort: M.

**WD-019 [minor] Crosswind is constant and gust-free** — Evidence: crosswindLanePerSec = def × intensity × fixed direction for whole event (js/weather.js:492-495; applied main.js:14080-14083); no gust envelope, no steering-wheel/car-lean feedback, lane assist silently fights it. Impact: feels like invisible constant drift, not wind. Fix: slow gust sine + visible dust streak direction already exists; small car roll. (Sandstorm: do not change its push without Waleed — apply to dustdevil first.) Risk/effort: S.

**WD-020 [minor] Grip chip understates real grip; no brake-distance teaching** — Evidence: chip shows effectiveGrip(roadGrip) (main.js:9583-9585) but physics then blends offroad again via surfaceFactor (main.js:9882-9893), e.g. fogbank chip 60% vs actual factor ~71%; brake-early chip only for fogbank/ice (main.js:9594-9595), not rain/mist. Impact: numbers kids/parents see don't match feel. Fix: show surfaceFactor-based % and brake hint in rain too. Risk/effort: S.

**WD-021 [minor] Loose-patch precedence creates double penalties** — Evidence: on-patch grip wins over weather (main.js:9869-9880) so ice (0.4) in fogbank also keeps brakeFactor 0.55; dirt (0.72) in rain is worse than wet (0.82) so rain adds nothing on dirt. Impact: occasional very slippery moments with no extra warning; inconsistent rules to learn. Fix: take the *better* of patch/weather grip when both apply, or warn via chip when stacked. Risk/effort: S.

**WD-022 [critical] Weather can start during a world hazard — arbitration is one-way** — Evidence: world director defers hazards under weather hazard/warning (js/world-events.js:438-446, main.js:11132-11139), but updateWeatherDirector has no check for an active world hazard (main.js:9800-9852): rain/fog can ramp in over a convoy/construction/branch, and a weather warning banner overwrites the world banner (restored after, main.js:9531-9540) with both warning sounds able to overlap. Impact: the exact unfair stack the arbitration was built to prevent, in reverse. Fix: weather director defers warning while a world hazard is active/warning (wonders/rewards exempt), mirroring world rules. Risk/effort: M.

**WD-023 [major] No auto-headlights in fog/rain/sandstorm; rain-at-night visibility** — Evidence: auto lights only on todCurrent < 0.58 (main.js:6918-6930); weather dims sun (sunScale 0.45–0.65) and closes fog but never requests lights; headlight cones exist (main.js:9705-9710). Impact: kids drive into fog/rain dark with lights off unless they found the toggle. Fix: weather requests lights like dusk does, respecting manual-off. Risk/effort: S.

**WD-024 [minor] Fireflies/daynight fight over time-of-day** — Evidence: fireflies force todTarget 0.25 (main.js:9771-9777), daynight event same (main.js:11046), release logic special-cases each other; dawn after either is ~2.5 s (tod lerp 0.3/s, main.js:14295-14297). Impact: abrupt dawn, possible double-darkening confusion. Fix: single tod owner token with eased return over ~8 s. Risk/effort: S.

**WD-025 [minor] Sandstorm interaction note (storm itself untouched)** — Evidence: during sandstorm, world hazards defer but wonders/rewards still spawn at z=−155 inside 90 m fog (main.js:10983-11095), roost/skid emission is suppressed (main.js:14090, 14198), ambient density is boosted (main.js:9762-9766), cloud drift freezes (main.js:9673-9675), Low fill light goes to 0 (main.js:9643-9644). Impact: wonders pop into view late inside the storm; tyre feedback disappears. Fix: only change the *other* systems (delay wonder spawns until storm clears or spawn closer with fade-in); do not alter storm visuals/push/fog. Risk/effort: S.

**WD-026 [minor] Easy Mode does not soften weather at all** — Evidence: easyMode caps world difficulty stage at 3 (js/world-events.js:205-212) but weather director has no easy input; grip/brake/fog identical. Impact: the accessibility lever kids/parents reach for doesn't help with the slipperiest system. Fix: Easy = gentler grip/brake floors + longer warnings, same visuals. Risk/effort: S.

**WD-027 [minor] Reduce Motion barely touches weather** — Evidence: RM disables lightning, cloud drift, haze wobble, devil sway (main.js:9673-9789) but particle speeds/densities, crosswind, fog ramps unchanged. Impact: motion-sensitive players still get full sideways dust/snow streaming. Fix: RM halves particle velocity/density and crosswind. (Sandstorm RM change needs Waleed's OK.) Risk/effort: S.

**WD-028 [polish] Survival reward only for sandstorm** — Evidence: +10 coins only sandstorm (js/weather.js:321-324); other weather cleared = toast only (main.js:9829-9848). Impact: fogbank (hardest braking) unrewarded. Fix: small coin/XP for any hazard survived crash-free, scaled by type. Risk/effort: S.

**WD-029 [minor] Weather notification stack repeats itself** — Evidence: warning = banner + sound + vibrate + caption + chip (main.js:9515-9530); start = toast + caption with same title/tip + possible first-time tip card (main.js:9808-9828); cleared = toast. With WD-001 duty cycle this is near-constant. Fix: warning banner only; start = chip change + short toast; cleared silent unless bonus. Risk/effort: S.

**WD-030 [minor] Free Drive weather still blinds, just doesn't slip** — Evidence: grip/brake/crosswind disabled (js/weather.js:484-495) but fog/light/particles full strength. Impact: "relax" mode still gets 110 m fog; inconsistent with hazard-visual-only world events. Fix: Free Drive fog floor raised (e.g. ≥180 m) while keeping the look. Risk/effort: S.

## B. WORLD EVENTS

**WD-031 [major] Event active phase alone covers 43–59% of driving time at speed** — Evidence: sim; durations 8–20 s (js/world-events.js:78-137) vs median start gap ~840 m at 100 km/h (~30 s), warning phase on top; global cooldown only 160 m/5 s (js/world-events.js:38-39). Impact: banner is up most of the run; events stop feeling special and compete with driving. Fix: longer gaps at speed (distance+time hybrid), target active ≤30%. Risk/effort: M.

**WD-032 [critical] Slow players' events expire before the actor arrives** — Evidence: actors spawn at z=−155 at event *start* (main.js:10983-10985) and approach at player speed (follow=1, main.js:10869); durations are time-based 8–20 s. At 50 km/h the actor needs 11.2 s to reach the car — longer than rabbit/pigeons/roadrunner (8 s), deer/fox/butterflies/log (10 s); at 30 km/h nothing arrives. End-of-event hides actors still beyond z=−70 (main.js:11096-11110), so warned-about animals simply vanish unseen. Impact: exactly the youngest/slowest kids miss the living world they were promised by the banner. Fix: spawn distance scaled by speed/duration so the actor passes mid-event, or extend active until actor passes (linger logic generalised). Risk/effort: M.

**WD-033 [major] Warning distance and actor distance are unrelated** — Evidence: warnM 80–150 m gates the *start* (js/world-events.js:530-549), then the actor appears at fixed −155 m (or −120 wave, −150 convoy). At 170 km/h total warn-to-arrival ≈5.8 s; at 50 km/h ≈14+ s of banner before anything is visible. Impact: warnings feel either rushed or stale; kids learn to ignore them. Fix: tie spawn z to warnM and current speed (one consistent "in ~4 seconds" promise). Risk/effort: M.

**WD-034 [major] Repetition: 10–13 types per map, top type ~15% of events** — Evidence: sim distinct counts and top-5; per-type cooldowns 1.5–4.2 km (js/world-events.js:78-137) are short in time at speed; only immediate repeat is banned (js/world-events.js:349-368). Impact: same branch/cointrail/snowdrift every ~2–3 minutes; variety exhausts in one long run. Fix: soft anti-repeat window (last 3 types down-weighted), longer cooldowns for hazards, more map-specific types (see F). Risk/effort: M.

**WD-035 [minor] Generic events dilute map identity** — Evidence: 6 all-map events incl. wave/convoy/pacecar/daynight (js/world-events.js:79-87) compete with 4–7 map-specific ones; sim shows cointrail/daynight/pacecar in most maps' top-5. Impact: Snow Peaks and Desert feel alike event-wise. Fix: down-weight generics after stage 2, up-weight map-specific. Risk/effort: S.

**WD-036 [minor] "Wave" is classified as a hazard blocking 2 lanes** — Evidence: wave def hazard/lanesBlocked 2 (js/world-events.js:79) but people stand at |x| 8.4–9.2, never in lanes (main.js:10779-10788). Consequences: Calm mode removes the friendliest event, arbitration defers it under weather, it plays the warning sound. Fix: reclassify wonder, lanesBlocked 0. Risk/effort: S.

**WD-037 [major] Construction/roadworks barrier is pass-through; def overstates blockage** — Evidence: def lanesBlocked 2 (js/world-events.js:116,134) but executor narrows one outer lane (main.js:10836-10847); no collision path exists for barrier/sign/digger — only cones tip softly (main.js:10923-10935). Impact: kids can drive through the barrier mesh; realism and the "slow down" lesson break. Fix: soft bump + slow like branch/cones (never a crash), correct lanesBlocked to 1. Risk/effort: S.

**WD-038 [critical] Free-lane guarantee is checked once, then traffic moves** — Evidence: computeFreeLaneAvailable samples traffic −20…−180 m at warning/start checks (main.js:10272-10285); regular traffic keeps spawning/moving during the event (main.js:14306-14324) with its own stagger guard that knows nothing about the event's blocked lane; executor slice checks are partial (convoy/pacecar only, main.js:11024-11047). Impact: a lane promised free can fill before arrival; combined with a drift/branch/construction lane this can wall the road. Fix: reserve the free lane (traffic spawn/movement guard reads eventActive.freeLane) for the event's approach window. Risk/effort: M.

**WD-039 [major] Convoy/pacecar can silently fizzle** — Evidence: if pickWorldFreeLane returns null, convoy spawns nothing; if all pacecar candidate z are blocked, nothing spawns (main.js:11024-11047) — but banner/sound/duration already fired. Impact: "Convoy Ahead!" with no convoy; trust in warnings drops. Fix: defer event instead of starting empty, or spawn at a guaranteed-clear slice further ahead. Risk/effort: S.

**WD-040 [minor] Pace car is a plain sedan in the centre lane** — Evidence: spawnTrafficAt(0, pz, 'sedan', 55, pace) (main.js:11046); no pace-car livery/lights/sign, fixed 55 km/h regardless of map/stage. Impact: reads as ordinary slow traffic blocking the centre; purpose unclear to kids. Fix: chequered/lights dressing + speed scaled to stage. Risk/effort: S.

**WD-041 [major] Convoy spawns as a same-z truck wall** — Evidence: both non-free lanes get trucks at identical convoyZ, 45 km/h (main.js:11024-11033); crest check only tries −195 alternative. In fog (WD-022) or over a crest this appears late as a wall with one gap. Impact: hardest visual in the game, least readable. Fix: stagger trucks by 15–25 m, hazard blinkers, earlier spawn when fog/crest. Risk/effort: S.

**WD-042 [major] Difficulty scales by distance only and stacks everything** — Evidence: stages at 0/800/2000/4000/7000 m raise traffic frequency+speed, patch chance, hazard weight, and shrink event gaps simultaneously (js/world-events.js:190-196); no response to crashes/skill; weather unaffected by Easy (WD-026). Sim hazard share ~35–44% from early on. Impact: a struggling kid gets the same ramp as a confident one; late run is busy in every system at once. Fix: crash-aware softening (recent crash → stage hold), decouple gap shrink from hazard weight. Risk/effort: M.

**WD-043 [minor] Hazards arrive very early** — Evidence: stage 2 at 800 m unlocks most hazards (minStage 2); 200-seed sim: second event (often ~1.3 km) is already construction/tumbleweed/snowdrift/branch/roadworks in ~10% of runs; tutorial arbitration only while tutorialStep ≥ 0 (main.js:11136). Impact: new players meet lane hazards in their first minute. Fix: minStage 2 → also require ≥1,500 m, or first-hazard grace. Risk/effort: S.

**WD-044 [minor] Deferred events can warn repeatedly** — Evidence: arbitration during warning defers and re-arms (js/world-events.js:438-446, 530-549); each re-warning replays banner/caption/sound/vibrate (main.js:11111-11130), sound cap only 3 s (main.js:10234-10243). Impact: warning spam when weather/traffic conditions toggle. Fix: remember warned-once per pending event; re-warn silently (chip only). Risk/effort: S.

**WD-045 [minor] Wonders ignore weather context** — Evidence: wonders may overlap active weather hazard by design (js/world-events.js:440-445): rainbow in rain/fog, butterflies in rain, eagle in sandstorm, balloons in fog. Impact: illogical, often invisible (spawn −155 in 110 m fog). Fix: context filter (rainbow *after* rain instead — delight; butterflies/eagle clear-weather only). Risk/effort: S.

**WD-046 [major] Daynight event: abrupt dawn, fires at night, city too dark** — Evidence: todTarget 0.25 on start, endMomentEffect is a no-op (main.js:9984-9996, 11046); cycle resumes after, dawn in ~2.5 s; no check that it's currently day; city cycle floor is tod 0.55 (main.js:6904) but event forces 0.25. Impact: jarring light snap, pointless at night. Fix: only fire in daytime phase, ease return over ~8 s, city floor respected. Risk/effort: S.

**WD-047 [minor] Reward placement can fight traffic** — Evidence: cointrail/bonuslane use freeLane sampled at start, coins at −95…−150 m (main.js:11013-11023); traffic can move into that lane before arrival; restarea/market coins in outer lane beside stalls (main.js:11078-11088). Impact: coin line leads kids into traffic. Fix: re-check lane at coin z, or place rewards on shoulder-safe line. Risk/effort: S.

**WD-048 [minor] Ramp hop is unexplained and silent** — Evidence: launch only if |x−lane|<1.7 and >35 km/h (main.js:6981-6992); visual hop 0.85 m, no landing dust/sound, physics unchanged (docs/KNOWN_ISSUES.md extras scope). Impact: kids who miss the speed gate get nothing and don't know why. Fix: landing puff + soft boing/whoosh, tip text mentions speed. Risk/effort: S.

**WD-049 [minor] Log slalom teaches weaving; bridge doesn't narrow** — Evidence: coin zig-zag outer→centre→outer (main.js:6715-6732) while logs sit on shoulders; bridge rails at |x|6.5, road unchanged, rails pass-through (main.js:6735-6779). Impact: reward line encourages swerving; bridge is scenery. Fix: coin line through centre with logs as visual gates; soft rail bump. Risk/effort: S.

**WD-050 [major] lowQuality/reduceMotion event fields are dead config** — Evidence: defs carry lowQuality ('off' butterflies, 'reduced' several) and reduceMotion (js/world-events.js:55-76) but main.js never reads def.lowQuality/def.reduceMotion (grep: only save.settings.reduceMotion). Butterflies still render on Low (points halved, main.js:10801-10805); daynight 'reduced' ignored. Impact: Low/RM players don't get the promised reductions; future editors will trust dead fields. Fix: wire fields into activateActor/updateWorldActors or delete them. Risk/effort: S.

**WD-051 [minor] Event banner repeats at warn and start** — Evidence: warnWorldEvent and startWorldEvent both set same banner + caption (main.js:10995-11001, 11111-11130); banner then stays for whole active duration. With WD-031 duty cycle the road top is rarely clear. Fix: warn = banner; start = brief chip/toast; auto-fade banner after ~4 s. Risk/effort: S.

**WD-052 [polish] No event forecast/history/collection** — Evidence: nextEvent() unused in UI (js/world-events.js:590-602); counts tracked (js/world-events.js:387-395) but never shown. Impact: animals/places seen are not collectible; no anticipation. Fix: "seen" album for wildlife/places + next-event hint in Free Drive. Risk/effort: M.

**WD-053 [minor] Mode weight profiles incomplete** — Evidence: convoy/coinrush/mission/timetrial weighted (js/world-events.js:320-340); checkpoint and daily get default weights; hazards still fire in time trial. Impact: modes feel alike; time-trial fairness varies run to run. Fix: per-mode profiles incl. checkpoint/daily; hazard cap in time trial. Risk/effort: S.

**WD-054 [minor] Daily determinism is only partial** — Evidence: directors/hills seeded from daily code (main.js:9481-9486, 10244-10249) but actor side/lane, traffic, coin patterns use Math.random (e.g. main.js:10792-10795, 7800-7859). Impact: "same world for everyone today" isn't true beyond schedules. Fix: seed actor/traffic choices in daily mode or soften the claim. Risk/effort: M.

## C. WILDLIFE / PEOPLE

**WD-055 [major] Almost nothing actually crosses the road** — Evidence: deer |x|8.6 roadside (main.js:6791-6804), goats/sheep/camel/fox roadside/fenced (main.js:10607-10637, 10718-10738, 10528-10544); only rabbit (outer lane→shoulder) and tumbleweed cross. Waleed asked for animals crossing roads. Impact: headline interactivity is mostly roadside dioramas. Fix: WD-099 crossing events with warning + escape. Risk/effort: M.

**WD-056 [minor] Deer flee is a sideways hop with duplicate warnings** — Evidence: flee at z>−18 or honk in −110…5 window, x slides 8.6→17.6 over 1.6 s with hop (main.js:7024-7043); event banner + deer toast + caption all fire (main.js:7019-7023). No head/leg animation (merged mesh, graze = rotation.x bob). Fix: leg/head sub-mesh or squash-stretch; single notification. Risk/effort: M.

**WD-057 [minor] Rabbit starts in the driving lane** — Evidence: lane = side×3.5, escape driven by actor z −72→−24 (main.js:10912-10920); non-collidable, so a player in that lane watches it hop through the escape arc. Fair (gone by −24 m) but at 170 km/h the 48 m escape takes ~1.0 s. Impact: brief "will I hit it?" stress for kids, contrary to never-hittable promise feel. Fix: start on shoulder edge, escape earlier at speed. Risk/effort: S.

**WD-058 [major] Walkers don't walk** — Evidence: personMesh is one merged mesh with static stride pose (main.js:10311-10342); walk anim = bob + sway + z sine ±2.2 m (main.js:10880-10883); legs/arms never swing; walkers oscillate through each other/stalls; crossing guard holds STOP but nobody crosses. Impact: people read as bobbing statues at close range. Fix: split legs/arms into sub-meshes with swing, or keep people further from road; guard + crossing pair (WD-100). Risk/effort: M.

**WD-059 [major] Animals graze by pitching the whole body** — Evidence: graze anim rotation.x on whole merged quadruped/camel (main.js:10891-10893); head/neck/legs are baked in (main.js:10354-10393). Fox = bob, sheep/goats/camel = pitch. Impact: toy-like motion, undercuts realistic aim. Fix: separate head/neck sub-mesh per species with graze/tail/ear motion; Low animates head only. Risk/effort: M.

**WD-060 [minor] Pigeons and butterflies are coloured dots** — Evidence: pointsCloud 42 grey / 26 orange points, size 0.32–0.34 (main.js:10521-10527, 10659-10665); lift/flutter formulas main.js:10943-10965. No bodies/wings. Impact: at roadside distance they read as particles, not animals. Fix: tiny two-triangle wing flappers (instanced/merged, Low = points). Risk/effort: M.

**WD-061 [minor] Roadrunner/eagle animation quirks** — Evidence: roadrunner z sine ±7 m with instant rotation.y flip (main.js:10894-10897); eagle circles radius 19 m at 25 m height, follow 0.3, wing flap rotation.z (main.js:10852-10855, 10902-10904). Impact: flip pop; eagle can cross the sun/road centre overhead. Fix: eased turn, offset circle to one side. Risk/effort: S.

**WD-062 [minor] Ambient segment animals are frozen duplicates** — Evidence: populateDesert 30% static camel, populateForest 50%+25% static deer baked into clutter (main.js:5954, 6105-6106), never flee/animate; event versions of same species also exist. Impact: statue animals beside animated ones; deer that never move teach wrong expectation. Fix: remove static deer/camel or give clutter versions head-bob via shader-free sub-mesh (cost check on Low). Risk/effort: M.

**WD-063 [major] No animal/place sounds at all** — Evidence: worldSound kinds are horn/warning/chime/sparkle; 'nature' branch exists but no def uses it (main.js:10234-10243; def sound assignment js/world-events.js:66); only forest ambient birds chirp (main.js:9347-9356). Deer/goats/sheep/camel/fox/pigeons/market/restarea are silent. Impact: living world is mute; honk reactions have no animal reply. Fix: soft species/place cues on approach (kid-safe levels, ambBus, caption). Risk/effort: M.

**WD-064 [minor] Honk interacts with only 2 of 33 events** — Evidence: extrasHonk (deer) + worldHonk (wave) only (main.js:10047-10060); goats/sheep/camel/people/traffic ignore horn. Impact: horn button feels dead most of the time. Fix: head-turn/ear-flick/wave-back reactions per actor, traffic flash hazards. Risk/effort: M.

**WD-065 [minor] Tractor wheels spin while parked** — Evidence: wheel anim rotation.x += dt×2.4 (main.js:10908-10909) but tractor sits static on its track at x9.8 (main.js:10739-10771), no driver. Impact: uncanny parked-but-rolling. Fix: slow drive along track (follow<1) or stop wheels + driver figure. Risk/effort: S.

**WD-066 [minor] City sidewalks are empty outside events** — Evidence: people only in citywalkers/market/wave actors; populateCity has buildings/props/parked cars, no pedestrians (main.js:5467-5885). Impact: Sunset City feels uninhabited most of the time — biggest living-world gap by screen time. Fix: ambient walker pool on sidewalks (merged, Low-capped), independent of events. Risk/effort: M.

**WD-067 [minor] No ambient birds/sky life except eagle event** — Evidence: no bird flocks in any populate*; sky life = clouds, balloons/eagle events, aurora. Impact: skies static on forest/highway/desert. Fix: distant bird flock points/mesh per map, weather-aware (none in storm). Risk/effort: S.

**WD-068 [polish] People variety is palette-only** — Evidence: one body mesh, shirt/pants/skin/hair/hat colours (main.js:10311-10342); no children, elders, mobility aids, uniforms beyond guard/handler. Impact: crowd sameness. Fix: scale/hat/bag variants, a kid with adult at market/restarea. Risk/effort: S.

## D. PARTICLES / EFFECTS

**WD-069 [critical] Weather points hang in fixed z-planes, including at the camera** — Evidence: wxPos z = rnd(−90, 15) (main.js:4289-4293); updateWeatherParticles never changes z and never kills near-lens points (main.js:4298-4313); pool position x=G.x, y=roadY, z=0 (main.js:9758-9761), chase camera z≈5.65 (main.js:14623). So dust/snow points sit permanently in the camera plane band, size 0.5–0.6, opacity up to 0.85 — the exact "huge blurry blob at lens" failure ambient/burst pools were fixed for (js/effects.js:37, 158-164). Affects dustdevil/heathaze/fogbank/avalanche/snowfall; sandstorm shares the pool — see WD-025, fix must not change storm look without Waleed. Impact: blobs in front of camera, no streaming motion. Fix: scroll z with dz, recycle far ahead, kill/exclude |z−cameraZ|<6 band for non-sandstorm types first; verify sandstorm separately with Waleed. Risk/effort: S.

**WD-070 [minor] Ambient particles only on 3 maps, fixed depth band** — Evidence: maps particles dust/snow/leaves, city/highway null (data/maps.js:28,42,56,71,85); ambient z −180…−14 recycle (js/effects.js:130-149). Impact: city/highway air is dead still in clear weather. Fix: faint city dust/pollen, highway seeds/leaves at Low-capped density. Risk/effort: S.

**WD-071 [major] Fireflies hang fixed relative to the car** — Evidence: fireflyBase z −120…−14, update only x/y sine, no dz scroll (main.js:9960-9983). For an 18–24 s event the same 70 points hover in formation around the moving car. Impact: obvious treadmill cheat at speed. Fix: scroll/recycle like ambient pool. Risk/effort: S.

**WD-072 [minor] Burst pool is one additive orb for everything** — Evidence: 300 points, size 0.36, additive (js/effects.js:45-55); coins, avalanche, cones, branch, plough all burstAt with colour change only. Impact: avalanche snow glows like coins; no material feel. Fix: per-call size/gravity/blending flag (normal blending for snow/dust). Risk/effort: S.

**WD-073 [minor] Roost lives between car and chase camera** — Evidence: emit at z=1.9, kill z>4.4, camera z≈5.65, point size clamp 56 px (main.js:14124-14127; js/effects.js:86-90, 188). By design, but alpha/size at Low (rate ×0.5, main.js:14116) still fills lower screen in drift/wet. UNVERIFIED on device (docs/KNOWN_ISSUES.md item 2). Fix: device check first; cap size/alpha by camera mode if it obscures. Risk/effort: S.

**WD-074 [minor] Spray only from player rear tyres** — Evidence: roost emission player-only (main.js:14090-14131); traffic has no spray except snowplough bursts (main.js:14408-14410); no front-tyre spray, no mud/snow build-up on car. Impact: wet road feels one-sided; following traffic in rain lacks the key cue. Fix: cheap spray for nearest traffic car in rain/snow. Risk/effort: M.

**WD-075 [minor] Skid pool wraps and Low doesn't disable it** — Evidence: 220 quads every 0.8 m = ~88 m of marks, life 7 s (main.js:4330, 4399-4438); comment says "Off on Low" but applyGraphics sets skidMesh.visible=true always (main.js:11873) and spawning has no quality cap. At 170 km/h pool wraps in <2 s, overwriting still-visible marks. Impact: marks pop/shorten at speed; Low pays update cost (220×4 roadHeightAtZ per frame while alive). Fix: quality-scale spawn rate/life, update comment or behaviour to match. Risk/effort: S.

**WD-076 [minor] Splash rings spawn on sidewalks and too close** — Evidence: x = G.x ±6.2 (beyond road half 6, onto sidewalk/buildings), z −46…−3.5 (main.js:4484-4522); perfect ring texture. Impact: rings on pavement/grass, near-lens rings at −3.5 m. Fix: clamp x to road, z ≤ −6, vary ring scale/alpha. Risk/effort: S.

**WD-077 [minor] Puddles spawn beyond rain fog and are 8-gon ellipses** — Evidence: seed z −185…−120 vs rain fogFar 150 (main.js:4554-4586); PUDDLE_RIM 8; opacity jumps with wet>0.22 seeding chance. Impact: puddles materialise at fog edge; faceted edges at close range. Fix: seed inside fog, rim 12 on Medium+, fade-in per puddle. Risk/effort: S.

**WD-078 [minor] Full-buffer uploads and dead-pool loops every frame** — Evidence: needsUpdate on whole attributes (ambient js/effects.js:146, burst :166, roost :195-199, wx main.js:4311, rain main.js:4248) uploads full buffers even when Low draws 22–30%; burst/roost loops scan all 300/420 slots per frame (js/effects.js:150-200). Impact: wasted bandwidth/CPU on entry phone, exactly where Low matters. Fix: updateRanges for drawn subset, alive-count early-out. Risk/effort: S.

**WD-079 [major] Particles OFF doesn't turn particles off** — Evidence: off gates ambient/wx/roost/splash/puddles/plough (main.js:9752, 14090, 14206-14211, 14408) but burstAt (coins/avalanche/cones/branch), fireflies (main.js:9768-9770), world points (pigeons/butterflies/snowcloud), skid marks and rain streaks (setRainVisuals has no particles check, main.js:4224-4236) still run. Impact: setting promise broken for motion/perf-sensitive players. Fix: one gate helper applied to all pools; rain streaks reduce to minimum readability set or off with fog retained. Risk/effort: S.

**WD-080 [minor] No exhaust vapour / cold-start / brake dust** — Evidence: exhaust flames only nitro/customise (main.js:8235-8247); no vapour in snow, no dust on hard braking on dry asphalt. Impact: missing small life cues, esp. Snow Peaks cold. Fix: faint vapour puffs via roost pool on snow map. Risk/effort: S.

## E. AUDIO

**WD-081 [major] Engine pitch follows speed, not RPM/gear/throttle** — Evidence: freq = 42 + 0.72×kmh capped 260, slope load only (main.js:9087-9100); gear system exists for tach/shift blip (main.js:3935-3955, 14069-14073) but engine note never drops on upshift, never responds to throttle lift. Impact: drone, not an engine; gear shifts are inaudible in the main sound. Fix: drive freq from rpmForKmh + throttle load, keep v1.9.1 soft caps. Risk/effort: M.

**WD-082 [major] Engine is likely inaudible on a phone speaker vs blips/music** — Evidence: engine gain 0.014–0.030 + sub 0.010–0.020 (main.js:9096-9097), fundamental 42–161 Hz at normal speeds, sub sine 21–80 Hz; defaults master 0.7 × engine 0.8 (js/save.js:64) → ~0.008–0.017 at destination, vs coin blip vol 0.18 × sfx 0.8 × master 0.7 ≈ 0.10 (main.js:14239) and music notes ~0.016–0.023 + bass/hats (js/music.js:95-104). Small speakers reproduce little below ~150 Hz. UNVERIFIED by ear (docs/KNOWN_ISSUES.md item 8: no human has listened). Fix: raise harmonic content/gain within soft caps, rebalance against blips; device listening test with Waleed. Risk/effort: M.

**WD-083 [major] No speed wind or tyre/road noise** — Evidence: ambience gain constant per map (main.js:9227-9242), weather bed only in weather (main.js:9327-9335), screech only braking/drift (main.js:9315-9326). Driving 160 km/h sounds like 40 km/h plus pitch. Impact: speed feel and surface feel (sand/ice/dirt/wet) have no audio channel. Fix: speed-scaled filtered noise + surface band (wet hiss, sand crunch, snow hush). Risk/effort: M.

**WD-084 [major] Per-map ambience is one noise bed retuned** — Evidence: AMBIENCE table = bandpass freq/gain + optional drone (main.js:9227-9233); desert 460 Hz vs snow 620 Hz wind are near-identical; city/highway drone; forest birds only. No crickets, distant traffic, sea, farm, city voices. Impact: maps sound alike; menu and driving ambience identical level. Fix: one signature layer per map (city distant horns/traffic, desert sparse wind gusts, snow muffled wind + creaks, highway passing whooshes, forest stream/birds variety). Risk/effort: M.

**WD-085 [minor] Weather audio: same bed, mist/fog silent, rain has no patter** — Evidence: wx noise bandpass, gain = audioGain×0.55×intensity, freq capped 1150 Hz (main.js:9327-9335); mist/fog/fireflies audio 'none' (js/weather.js:165-193); rain = hiss only, no droplet patter on roof, no wiper, no splash. Impact: fog/mist arrivals are silent; rain lacks texture. Fix: soft patter layer in cockpit, faint mist hush, drip tail after rain. Risk/effort: M.

**WD-086 [major] Event sounds are 4 generic blips** — Evidence: WD-063; warn and start both play (cap 3 s), hazard warning identical to weather warning (main.js:9275-9278 vs 10239). Impact: can't tell what/where; warning fatigue. Fix: per-category signature + species/place cues (WD-063), distinct weather vs world warning. Risk/effort: M.

**WD-087 [major] Coin/near-miss sound spam, no throttling** — Evidence: every coin blip vol 0.18 default (main.js:9253-9261, 14239), coin trails/bonus lanes place 7–10 coins 3.4–5 m apart → blip machine-gun; near-miss = blip + whoosh together (main.js:14433); no pitch ladder/cooldown. Impact: harshest recurring sound in game, drowns engine/music. Fix: 60–80 ms throttle with pitch ladder, lower base vol. Risk/effort: S.

**WD-088 [minor] Honk vs event horn vs warning confusion** — Evidence: honk 660→830 triangle (main.js:10050-10051), wave/convoy/pacecar horn 392→523 (main.js:10238), warnings 660→880 (main.js:9276-9277, 10239) — all two-tone blips in same register. Impact: kids can't distinguish own horn from alerts. Fix: distinct timbres/registers per meaning. Risk/effort: S.

**WD-089 [major] Music is one 4-chord loop for everything** — Evidence: C–Am–F–G arpeggio, menu 0.55 s/note, driving 0.28–0.45 s + bass/hats (js/music.js:15-20, 88-108); same on all maps, weather, events (only +0.06/0.12 intensity boost, main.js:11001); notes ring 1.1 s overlapping 2–4 deep. Impact: repetition fatigue over long runs; no map/weather identity. Fix: per-map scale/timbre variants, weather thinning (rain = softer/sparser), event motifs. Risk/effort: M.

**WD-090 [minor] UI sounds double up and tap stinger is unused** — Evidence: document click plays clickSound for every button (main.js:13882-13884); goBackFrom plays 'back' stinger then synthetic .click() also triggers clickSound (main.js:8839-8846); stinger('tap') never called. Mute toggle: muting is silent, unmuting clicks. Impact: double blips on back navigation. Fix: single UI sound path, use tap/back as designed. Risk/effort: S.

**WD-091 [minor] Volume controls: zipper noise, six sliders, no preview** — Evidence: applyVolumes sets gain.value directly (main.js:9243-9252), bindVolume persists on every input event (main.js:13733-13744); master/engine/music/ambience/sfx/ui + musicMuted + mute (index.html:406-413). Impact: clicks while dragging, overwhelming for kids/parents. Fix: setTargetAtTime ramps, debounce persist, grouped simple/advanced. Risk/effort: S.

**WD-092 [major] Audio unlock/resume edge cases UNVERIFIED on device** — Evidence: firstGesture once-only pointer/key (main.js:9123-9129), AC created then resumeAudio on later gestures/visibility (main.js:9221-9226); clickSound can schedule blips while AC still suspended (main.js:13882-13884); sound prompt hidden during play by CSS (css/main.css:3481). iOS silent-switch/WebView behaviour unknown. Impact: possible silent first session or delayed blip burst. Fix: await resume before first sounds, re-show prompt if AC suspended at drive start; verify in installed app. Risk/effort: S.

**WD-093 [minor] Audio never suspends on hide/pause** — Evidence: visibilitychange only resumes (main.js:9226); pause switches music to menu mode and ambience keeps playing (main.js:9343-9346, updateAudio driving flag main.js:9302); engine oscillators run always once created. Impact: battery drain, sound from backgrounded/paused game. Fix: suspend AC on hidden, duck ambience in pause. Risk/effort: S.

**WD-094 [major] Mix has never been listened to; limiter is the only guard** — Evidence: docs/KNOWN_ISSUES.md item 8; master limiter −18 dB threshold ratio 4 (main.js:9141-9145); many simultaneous sources (engine+music+ambience+wx+screech+traffic+blips) with no loudness budget or ducking except music stingers (js/music.js:53-60). Impact: harshness/clipping risk on phone speaker unknown. Fix: recorded mix check at defaults + max volumes, per-bus gain budget. Risk/effort: M.

**WD-095 [minor] Traffic audio is a 52 Hz sine; no pass-by, no sirens, no plough scrape** — Evidence: trafficOsc sine, gain by nearest car <60 m (main.js:9188-9192, 9337-9340); police/ambulance blink silently; snowplough spray silent. Impact: overtakes lack whoosh/doppler cue (also a fairness cue for kids). Fix: pass-by whoosh pan/gain by relative speed, soft plough scrape. Risk/effort: M.

**WD-096 [minor] Captions don't cover ambience/weather/animal cues** — Evidence: showCaption used for warnings/events/honk/crash (104 toast/caption/popup call sites) but not thunder, birds, weather bed changes, music stingers. Impact: deaf/HoH players miss cue layer. Fix: caption thunder/bird/event-sound cues when subtitles on. Risk/effort: S.

## F. LIVING-WORLD / INTERACTIVITY GAPS (individual features)

**WD-097 [major] Falling tree event missing (forest)** — Evidence: only pre-fallen branch/log (main.js:10638-10679, 6695-6732); no lean/creak/fall animation anywhere (grep fall/topple: none). Fix: warned tree falls across shoulder/outer lane edge with leaf/dust burst, centre always free, soft brush only, honk/slow reward. Risk/effort: M.

**WD-098 [minor] Trees never sway; wind is invisible on vegetation** — Evidence: all scenery baked into merged segment clutter (main.js:5135-5190); no vertex sway; rain/wind don't move canopy. Fix: cheap shader sway for foliage bucket scaled by weather, off on Low/RM. Risk/effort: M.

**WD-099 [major] Proper animal crossing missing** — Evidence: WD-055. Fix: deer family / sheep+shepherd / duck line crossing with warning sign, escape acceleration, honk = hurry, slow-down reward, never hittable, free lane guaranteed by escape timing. Risk/effort: M.

**WD-100 [minor] People crossing missing (city)** — Evidence: guard + STOP sign static (main.js:10471-10479), crosswalks painted (main.js:3733-3750) but nobody uses them. Fix: guard stops walkers at kerb, they cross behind/ahead with generous gap, wave thanks. Risk/effort: M.

**WD-101 [major] "Rain coming" has no approaching front** — Evidence: clouds fade under weather (main.js:9670), sky lerps only with intensity (main.js:9650-9657); only desert has a dust wall that grows during warning (main.js:9739-9748). Fix: cloud build-up + horizon darkening during warning phase for rain/fog/snow (warningProgress already available). Risk/effort: M.

**WD-102 [minor] No snow/rain accumulation or melt** — Evidence: road finish/wet sheen only (main.js:4631-4692); snow road static texture; car paint wet only. Fix: snow dusting opacity on road edges/car during fogbank, melt tail after. Risk/effort: M.

**WD-103 [major] Road is always dead straight — no curves on any map** — Evidence: lanes fixed x −3.5/0/3.5, treadmill z only (main.js:100-102, 14172-14180); hills are vertical only. Steering = lane changing. Impact: biggest driving-feel gap vs "hilly up/down roads" request; events/weather carry all variety. Fix: gentle curvature field like hills (seeded, fairness-capped) — large, needs own phase. Risk/effort: L.

**WD-104 [minor] City is exactly flat and hills cap at ~7°** — Evidence: HILL_PROFILES city null, others slopeBound ≤7.24° (js/hills.js:27-38; sim max 7.1°). Impact: "up/down" feel is mild; highway hills are gentle rises. Fix: steeper snow/forest profiles within crest-visibility cap, city slight grades. Risk/effort: M.

**WD-105 [minor] Car can never leave the road** — Evidence: G.x clamped ±4.6 (main.js:14077, 14082), road half-width 6; shoulders/verges unreachable, offroad stat only via patches. Impact: no gravel-shoulder slow, no puddle/ford driving, no recovery feel. Fix: allow shoulder excursion with rumble/slow, guardrails where present. Risk/effort: M.

**WD-106 [minor] Soft props inconsistent: some bump, most pass through** — Evidence: cones tip, tumbleweed bumps, branch brushes (main.js:10923-10942, 7000-7012); barrier/signs/logs/rails/stalls have no interaction. Fix: unified soft-bump for roadside props in lane, never crash. Risk/effort: S.

**WD-107 [minor] Traffic doesn't react to weather/events/honk** — Evidence: traffic speed from stage/easy/slowmo only (main.js:14355-14390); no rain slowing, no event avoidance, no honk response, no indicators. Impact: world feels staged around player only. Fix: weather speed factor, honk hazard-flash, event lane avoidance. Risk/effort: M.

**WD-108 [polish] No discovery/collection for places and wildlife** — Evidence: counts tracked but unshown (WD-052); oasis/restarea give coins only. Fix: album/sticker per species/place first seen, photo prompt. Risk/effort: M.

**WD-109 [polish] Weather control is binary Auto/Calm** — Evidence: settings seg auto/calm only (index.html:461; js/save.js:77). No frequency/intensity, no Free Drive weather picker. Fix: Calm/Auto/Wild + Free Drive picker (whitelist still enforced). Risk/effort: S.

**WD-110 [major] No tests for weather/hills/effects/audio** — Evidence: tests/ contains only world-events.test.mjs (19 tests, pass); weather header claims a 5,000 km whitelist simulation (js/weather.js:5-6) but no such test file exists in repo; hills/effects/music untested. Impact: regressions in fairness/whitelist/duty cycle invisible — several items above (WD-003/004/032) are exactly what sims catch. Fix: port sims like this audit's into tests (whitelist, calm, duty, minor-drop, actor-arrival). Risk/effort: M.

**WD-111 [minor] kids.js contains no kid-safety world logic** — Evidence: js/kids.js is progression/quests/spin/collection only; kid-safety rules live scattered in directors + main.js executors. Impact: audit/maintenance must hunt; new events can miss a rule (cf. WD-036/050). Fix: single EVENT/WX safety checklist in validateEventDefs + executor contract test. Risk/effort: S.

**WD-112 [minor] Urdu coverage of world/weather text is partial** — Evidence: i18n has 68 world.* and 82 wx.* keys (both languages combined counts via grep); docs/KNOWN_ISSUES.md Urdu scope says events cards/toasts/popups largely English fallback. Impact: Urdu players get mixed-language warnings. Fix: translate warning/banner/caption strings first. Risk/effort: M.


---

# Apex Cockpit v1.11.0 — Systems audit fragment (SY)

Scope: saves, settings, progression/economy, PWA/packaging, performance, code
quality. READ-ONLY audit; no game code modified. Evidence is file:line or
command output from 2026-12-16. Paths are relative to
`apex-cockpit-v2/` unless prefixed `app-packaging/`.

Method/evidence base:

- `npm test` PASS (exit 0): syntax ok, `tests/world-events.test.mjs` 19/19,
  ESLint 0 errors / **10 warnings** (listed in SY-107). Node also printed a
  `MODULE_TYPELESS_PACKAGE_JSON` warning (SY-108).
- Sizes: `main.js` 17,135 lines / 957,866 B (gzip 298,630 B);
  `vendor/three.module.min.js` 670,681 B; `css/main.css` 244,013 B;
  `index.html` 93,464 B; precache = 68 entries, 13,816,152 B (script-counted).
- Version parity verified today: `package.json`, `main.js:34`, `sw.js:7`,
  `app-packaging/android/AndroidManifest.xml` (versionCode 1110),
  `app-packaging/pc/package.json` all 1.11.0; `diff -rq` shows
  `app-packaging/www` and `app-packaging/pc/app` byte-identical to the game
  runtime files. APK: `aapt2 dump badging` = com.waliswonders.apexcockpit,
  versionName 1.11.0, minSdk 24, targetSdk 34; `aapt2 dump permissions` =
  package line only (zero permissions); 71 asset files.
- Economy maths computed from data tables (XP curve, upgrade costs, spin EV)
  and two behaviours reproduced in node (weekly-maps quest, spin odds
  mutation, localStorage-throw crash).
- Draw-call evidence is the project's own `docs/TEST_REPORT_v1.11.0.md:79-98`
  (SwiftShader; real itel A60s FPS/heat remains UNVERIFIED there and here).

Severity: critical = save loss / unplayable; major = real player harm or
grind/perf risk; minor = friction/inconsistency; polish = tidy-up.
Risk/effort: S/M/L effort, with save-compat risk noted where relevant.

## Saves & settings

### SY-001 [critical] A future (v6+) save is destroyed by this build
- Evidence: `js/save.js:320-322` tryLoad only accepts `s.v` 1–5; a v6 primary
  and backup both fail, `loadSave()` returns a fresh save, and
  `js/save.js:346` `persistSave()` at import overwrites both slots.
- Impact: downgrade/rollback (older APK, stale PWA cache, imported newer
  file via a second device) silently wipes all progress — breaks the
  never-break-saves rule.
- Fix: if parsed save has `v > SAVE_VERSION`, do not overwrite; keep raw
  bytes under a quarantine key, boot read-only/fresh in memory, tell player.
- Risk/effort: S; must not change v1–v5 loading.

### SY-002 [major] localStorage throwing crashes the whole game at import
- Evidence: `js/save.js:336,340` call `localStorage.getItem` outside the
  try/catch. Reproduced in node: `save read failed …` then uncaught
  `ReferenceError` at `js/save.js:336`.
- Impact: blocked cookies/storage, some WebView/private modes = blank game
  instead of playable-without-saving.
- Fix: wrap all storage access in a safe adapter with in-memory fallback +
  one toast ("saving unavailable here").
- Risk/effort: S.

### SY-003 [major] "Backup" is an identical copy, not the previous good save
- Evidence: `js/save.js:347-356` writes primary then the same JSON to backup
  on every persist.
- Impact: any bad in-memory state (bad import, profile bug, accidental
  reset-then-persist) poisons both slots instantly; backup only helps a torn
  primary write, which localStorage rarely produces.
- Fix: rotate: backup = previous primary content before overwrite (or keep
  a dated snapshot on boot/day change).
- Risk/effort: S; keep keys/schema.

### SY-004 [major] Import overwrites the current save with no confirm or undo
- Evidence: `main.js:13820-13840` file change → `importSaveJSON()` directly;
  `js/save.js:372-380` replaces live save and persists.
- Impact: a kid picking the wrong/old file loses current progress in one tap.
- Fix: show summary (name/level/coins/cars/date) + confirm; stash pre-import
  save under a recovery key with "undo import".
- Risk/effort: S–M.

### SY-005 [major] Import/load validation is shallow; malformed fields survive
- Evidence: `js/save.js:368-370` checks only version/owned/coins;
  `ensureSaveFields()` (`js/save.js:183-306`) leaves e.g. negative/float
  `coins`, `best`, `daily.streak`, `spin.spinsAvailable`, out-of-range
  `roadPass.claimedTiers`, malformed `quests.*` entries, `upgrades` levels
  >5/non-objects (crash risk in `main.js:12244` `Object.values(lv)`),
  most `stats.*` numbers, `bestTimeByMap` values, `custom.*` values.
- Impact: corrupt/hand-edited/shared save can crash screens or create
  negative balances and broken quests instead of being repaired.
- Fix: one sanitiser pass with per-field type/range/enum clamps + tests with
  fuzzed fixtures; never reject a save that can be repaired.
- Risk/effort: M; high value, test against v1–v5 fixtures.

### SY-006 [major] Profile name from an imported save is injected via innerHTML
- Evidence: name not sanitised in `ensureSaveFields` (`js/save.js:278`);
  rendered unescaped at `main.js:16122` and in `value="${save.profile.name}"`
  at `main.js:16142`; 70 `innerHTML` uses in main.js overall.
- Impact: a crafted save file can run script in the game origin (wipe save,
  use `__game` hooks SY-111) when a parent/kid imports a "shared" save.
- Fix: escape helper for all save-derived strings; clamp name charset/length
  on load/import.
- Risk/effort: S–M.

### SY-007 [minor] Several settings are never normalised on load
- Evidence: `js/save.js:208-232` clamps only ambience/ui volumes and some
  enums; `master/engine/music/sfx`, `sensitivity`, `camera`, `controls`,
  `hudScale`, `textSize`, key/gamepad bindings are trusted.
  `refreshSettings()` calls `st.sensitivity.toFixed(1)` (`main.js:11984`) —
  a string value throws.
- Impact: odd imported/old settings can break the Settings screen or audio.
- Fix: extend normalisation to every DEFAULT_SETTINGS key (type + range +
  enum), including duplicate key bindings.
- Risk/effort: S.

### SY-008 [major] Save-write failures are silent
- Evidence: `js/save.js:355-357` catch → `console.warn` only; no player
  message, no export prompt, no retry.
- Impact: quota-full/private-mode players keep playing believing progress is
  saved, then lose everything on close.
- Fix: surface first failure with toast + "download save" action; track
  dirty-since-failure.
- Risk/effort: S.

### SY-009 [minor] persistSave is synchronous, triple-write, and called on slider ticks
- Evidence: `js/save.js:347-357` stringifies whole save + 3 setItem calls;
  volume/sensitivity `input` handlers persist per tick
  (`main.js:13735-13750`); ~70 persistSave call sites.
- Impact: main-thread hitches on entry phone while dragging sliders; wear on
  flash is negligible but jank is not.
- Fix: debounce/coalesce (e.g. 250 ms, flush on hide/beforeunload); skip
  backup write when unchanged.
- Risk/effort: S; keep crash-durability for unlocks/purchases (immediate).

### SY-010 [minor] Two tabs/windows overwrite each other's saves
- Evidence: no `storage` event listener anywhere (grep); both tabs persist
  on `beforeunload`/`visibilitychange` (`main.js:9045-9046`).
- Impact: PWA + browser tab (or two PC windows) — the stale one wins on close.
- Fix: storage-event reload/merge prompt, or a boot lock warning.
- Risk/effort: S–M.

### SY-011 [major] Profile snapshots leak shared progression fields
- Evidence: `PROFILE_SAVE_KEYS` (`main.js:16545`) omits `gems`, `hubMode`,
  `dailyChallenge`, `achievementsSeen`, `weatherSeen`, `challengeSeeds`,
  `_seenScreens`.
- Impact: gems (and daily-challenge best, seen badges) are shared between
  siblings' profiles — one kid spends another's gems.
- Fix: add missing keys; decide explicitly which are device-shared
  (settings) vs per-player, document in code.
- Risk/effort: S; old snapshots default-fill via ensureSaveFields.

### SY-012 [minor] Profile management is cycle-only with duplicate names
- Evidence: `main.js:16526-16532` adds `PRESET_NAMES[n] + ' 2'` (repeats),
  max 5; `switchProfile()` (`main.js:16558-16572`) only cycles; no delete,
  rename-inactive, or pick-from-list.
- Impact: family sharing one phone gets confusing identical players.
- Fix: list picker + rename/delete (with confirm) for inactive profiles.
- Risk/effort: M.

### SY-013 [minor] Export/import file hygiene
- Evidence: fixed filename `apex-cockpit-save.json` (`main.js:13815`), no
  date/version/checksum in file or name; import reads whole file with no
  size cap (`main.js:13822-13840`).
- Impact: multiple backups indistinguishable; a huge wrong file hangs parse.
- Fix: `apex-save-YYYYMMDD-v5.json`, embed exportedAt/appVersion, cap ~2 MB.
- Risk/effort: S.

### SY-014 [major] "RESET DEFAULTS" is one tap, no confirm, and re-arms device defaults
- Evidence: `main.js:13709-13716` replaces all settings instantly (language,
  keys, accessibility included); `gfxProfileVersion` returns to 0 and
  graphics to `high`, so an entry phone renders High until next boot, when
  `applyDeviceGraphicsDefaults` forces Low again.
- Impact: accidental tap loses every preference; temporary High on itel.
- Fix: two-step confirm like full reset; preserve gfxProfileVersion/
  gfxExplicit; re-apply device profile immediately on phones.
- Risk/effort: S.

### SY-015 [minor] Undocumented save fields live outside the schema
- Evidence: `settings.gfxExplicit`, `profile.onboarded`, `profile._pid`,
  `save._seenScreens` are written in main.js (e.g. `main.js:13754,16523,
  11506`) but absent from `DEFAULT_SETTINGS`/`ensureSaveFields`.
- Impact: reset/import/profile semantics for these are accidental; future
  schema work can silently drop them.
- Fix: declare + normalise them in save.js.
- Risk/effort: S.

### SY-016 [major] Device graphics defaults can overwrite a manual choice from an old/imported save
- Evidence: `applyDeviceGraphicsDefaults` (`js/save.js:143-159`) fires
  whenever `gfxProfileVersion` is 0 — true for pre-v1.9 saves and imported
  files — and overwrites graphics/resScale/shadows/bloom/particles even if
  the player had chosen them deliberately.
- Impact: violates "keep manual choice, never silently reset on update" for
  exactly the returning players the stamp was meant to protect.
- Fix: only apply when settings look untouched/default, or ask once.
- Risk/effort: S.

### SY-017 [minor] No "Auto" graphics preset; Auto is a separate toggle
- Evidence: preset seg is LOW/MEDIUM/HIGH/ULTRA (`index.html:387`); adaptive
  is a separate ON/OFF row (`index.html:398`).
- Impact: players hunting for an Auto preset may pick High + Auto-off, or
  Low + Auto and never recover quality (adaptive only steps down from chosen).
- Fix: add AUTO as a preset value (= device default + adaptive) or label the
  toggle "Auto quality (recommended)" and default-highlight it.
- Risk/effort: M (new persisted enum value; normalise old saves).

### SY-018 [minor] 30 fps cap fights the adaptive sampler
- Evidence: capped frames return early and rawDt is rendered-frame time
  (`main.js:14802-14807`); at a 30 cap rawDt ≈33 ms > adaptive drop
  threshold 30 ms (`main.js:11773`) and near Low DRS 34 ms (`main.js:11656`).
- Impact: choosing 30 fps to save battery can also drag quality/resolution
  down unnecessarily.
- Fix: scale sampler thresholds by fpsCap (or sample uncapped headroom).
- Risk/effort: S.

### SY-019 [minor] Import does not re-derive live state
- Evidence: import handler (`main.js:13827-13833`) refreshes settings/menu
  only — current map, loaded car model, `muted` global, hub mode visuals and
  selected-car stats stay from the old save until reload.
- Impact: imported progress looks half-applied; driving uses old car/map.
- Fix: after import, run the same boot-apply path as profile switch
  (`main.js:16569` setMap + loadPlayerCar) and sync mute.
- Risk/effort: S.

### SY-020 [minor] Full reset leaves other persisted keys behind
- Evidence: `wipeSaveKeys()` (`js/save.js:383-389`) removes 3 keys; the
  benchmark flag `apex-cockpit-gfx-checked` (`main.js:11712`) and SW caches
  survive.
- Impact: "reset everything" isn't; benchmark never re-runs for the new
  player on that device.
- Fix: remove all `apex*` keys; optionally offer cache clear.
- Risk/effort: S.

### SY-021 [minor] Daily/quest/streak trust the device clock completely
- Evidence: `todayStr()` local date (`main.js:12342`); no monotonic or
  last-seen guard in daily/quests/streak (`js/kids.js:99-196`).
- Impact: clock changes farm daily rewards/quests; timezone travel shifts
  quest days. Low harm in a kids' offline game, but streaks can also jump.
- Fix: store last-seen timestamp; refuse rewards when clock moves backwards.
- Risk/effort: S.

### SY-022 [minor] Save size is unbounded (ghosts + profile snapshots)
- Evidence: ghost path up to 400 points per map+mode key
  (`main.js:11344-11346`), keys never pruned; up to 5 full profile snapshots
  inside one JSON (`main.js:16545-16552`).
- Impact: slow stringify on every persist (SY-009) and eventual quota failure
  (SY-008) on long-lived saves.
- Fix: cap ghost keys to known map/mode pairs, round coordinates, measure
  save bytes in Settings.
- Risk/effort: S.

### SY-023 [polish] Old saves show every achievement as NEW once
- Evidence: deliberate per `js/save.js:238-245` comment.
- Impact: badge noise for returning players; honest but noisy.
- Fix: seed achievementsSeen from existing achievements on migration.
- Risk/effort: S.

### SY-024 [minor] Migration unlock list can be overwritten before it is shown
- Evidence: `js/save.js:262` `migrationUnlocks = granted` (assign, not
  append); ensureSaveFields also runs on import/profile restore.
- Impact: two grants before `takeMigrationUnlocks()` → first celebration lost
  (cars still owned).
- Fix: append + dedupe.
- Risk/effort: S.

### SY-025 [minor] Level and XP can disagree
- Evidence: `ensureSaveFields` clamps level 1–50 but never derives it from
  xp (`js/save.js:281-283`); `xpProgress` trusts `save.level`
  (`js/kids.js:87-90`) while `awardXp` derives from xp (`js/kids.js:72-85`).
- Impact: imported/legacy save shows wrong level/XP bar until next award.
- Fix: `level = levelForXp(xp)` in ensure (xp is source of truth).
- Risk/effort: S.

### SY-026 [polish] Dead settings persisted forever
- Evidence: `musicVol`, `photoQuality` in DEFAULT_SETTINGS
  (`js/save.js:90`) have zero reads in main.js/js (grep count 0).
- Impact: schema clutter; confusion about which music volume is real
  (`music` vs `musicVol`).
- Fix: drop from defaults; strip on load.
- Risk/effort: S.

## Progression & economy

Coin income reference (from code): pickup 4 coins (`main.js:14230`), pattern
of 5 every 24–40 m (`main.js:14218,6516-6531`), distance 1/100 m
(`main.js:14170-14175`), near-miss 25×combo to x5 (`main.js:14422-14425`),
daily 100–300, quests 50–120, missions 100–400 first-time only. At 20–50%
pickup collection that is roughly 135–320 coins/km before bonuses — the
first extra car (2,500 lifetime) is a few good sessions; the Apex Storm
(25,000) is a long-term goal. That part is broadly fair; the items below are
where the economy breaks or grinds.

### SY-027 [major] Failed missions/time-trials still pay lifetime coins toward car unlocks
- Evidence: `earnRunCoins` raises `stats.totalCoinsEarned` live
  (`main.js:12203-12210`); failure zeroes `G.coins` (`main.js:13209,13219,
  13076`) but never rolls the lifetime meter back.
- Impact: repeatedly failing a mission after collecting coins farms free car
  unlocks with zero wallet earnings; "failed run grants nothing" is false
  for the unlock meter.
- Fix: credit lifetime meter at banking time, or snapshot/rollback on fail.
- Risk/effort: M; careful not to double-count banked paths.

### SY-028 [minor] Free-drive bump deduction also leaves lifetime meter untouched
- Evidence: `main.js:14457-14458` deducts run coins; meter already credited.
- Impact: small inconsistency, same root as SY-027.
- Fix: same banking-time crediting.
- Risk/effort: S (with SY-027).

### SY-029 [major] Revive continues a run whose rewards are already closed
- Evidence: `gameOver()` runs finishRunRewards/awardRunXp/recordRunEnd/bank
  (`main.js:13591-13618`) before `offerRevive()`; guards
  `runRewardsDone`/`runXpEarned`/`runRecorded` then block XP, quests, stats,
  spin and ghost for the post-revive segment.
- Impact: paying up to 500 coins for "another go" earns no XP/quest progress
  for the extra distance — feels broken to a kid who revives and drives far.
- Fix: defer reward closure until revive declined, or reopen guards on revive
  with distance/coin deltas.
- Risk/effort: M.

### SY-030 [major] Weekly "drive all 5 maps" completes from lifetime history
- Evidence: `main.js:11332` feeds lifetime `stats.mapsDriven` keys into
  `questProgressMaps` (`js/kids.js:154-161`). Reproduced in node: fresh
  weekly quest instantly done=true, progress 5.
- Impact: free 350 coins/120 XP every week it appears, no driving required.
- Fix: track maps driven this week (reset with weekly quests).
- Risk/effort: S; save-field addition with default.

### SY-031 [major] Daily "reach 150 km/h" completes from lifetime top speed
- Evidence: `main.js:11336` feeds `stats.topSpeed` (lifetime) into
  `questProgressMax`.
- Impact: auto-completes on any finished run once ever reached 150.
- Fix: feed this run's top speed (track per-run max).
- Risk/effort: S.

### SY-032 [minor] Failed-mission driving earns no quest/XP/streak/spin progress
- Evidence: `showResult(false,…)` skips finishRunRewards/awardRunXp
  (`main.js:13273`); mission/time-trial/checkpoint failure paths
  (`main.js:13206-13228`) never call them, unlike crash game-over.
- Impact: a kid who drives 1.9 km and crashes in a mission gets nothing —
  harsher than endless, discourages missions.
- Fix: grant distance/quest/XP progress on failure; keep reward/run-coins
  forfeiture if desired.
- Risk/effort: S–M.

### SY-033 [minor] Coin quests count pickups, but say "collect N coins"
- Evidence: quest targets 15/30 (`data/quests.js`) progress from
  `G.coinsPicked` (`main.js:11329`); each pickup is 4 wallet coins.
- Impact: progress bar (7/15) disagrees with coins visibly collected (28).
- Fix: rename to "coin pickups" or progress in wallet coins.
- Risk/effort: S.

### SY-034 [major] Road Pass is unreachable early and dead after completion
- Evidence: tier thresholds spread over full level curve
  (`data/progression.js` roadPassXpForTier): tier 1 = 2,123 XP, tier 30 =
  63,700 XP (computed). Run XP = distance/50 + 10/near-miss
  (`main.js:11317`), ~40–60 XP per 2 km run → ~40 runs to tier 1.
  `SEASON` is a fixed constant; claimed tiers never reset.
- Impact: the pass banner promises rewards a new kid won't touch for weeks;
  veterans finish it forever with no new season.
- Fix: front-load tiers (e.g. tier 1 at ~150 XP, geometric), and either
  season-reset with new rewards or label it a lifetime track.
- Risk/effort: M; keep claimed rewards.

### SY-035 [major] Level curve is a multi-hundred-run grind; photo unlock is late
- Evidence: total XP to L50 = 63,700 (computed from `data/progression.js`);
  at ~50 XP/run ≈ 1,274 runs. Photo mode gates at L5 = 700 XP
  (`js/kids.js:243-255`), Road Pass/collection at L3 = 250 XP.
- Impact: headline features and most level rewards are effectively
  adult-grind content in a kids' game.
- Fix: raise run XP (distance/25, mission bonus) and/or flatten curve after
  L10; move photo to L3.
- Risk/effort: M; balance change, keep earned levels.

### SY-036 [major] Upgrades cost 48,000 coins per car, repeated for all 5 cars
- Evidence: baseCosts 400–800, cost = base×(level+1), 6 tracks × 5 levels
  (`data/cars.js` UPGRADES/upgradeCost) = 48,000/car, 240,000 total
  (computed); upgrades are per-car (`save.upgrades[carId]`).
- Impact: maxing even one car costs ~2× the lifetime coins that unlock every
  car (25,000); effects are +2–6%/level, so spend feels unrewarding.
- Fix: halve costs, make some tracks account-wide, or refund/transfer on new
  car; show stat delta per coin.
- Risk/effort: M.

### SY-037 [minor] Skip-ahead pricing is confusing and usually unaffordable
- Evidence: cost = milestone − lifetime earned (`main.js:12200`); wallet can
  rarely cover the gap early because earnings are also the meter.
- Impact: garage shows a buy price kids almost never can pay; reads as a
  paywall despite the free path.
- Fix: present as "earn X more (free)" primary, skip price secondary with
  wallet comparison.
- Risk/effort: S (UI copy).

### SY-038 [major] Shop mystery crate is a trap purchase
- Evidence: crate = 500 coins (`main.js:12876`); spin coin EV = 0.4×100 +
  0.25×250 = 102.5 coins, rest cosmetics with duplicate risk
  (`data/spin.js`); free spin every 500 m+ run, bank cap 3
  (`main.js:11347`).
- Impact: kids spend 500 hard-earned coins for ~100 expected back.
- Fix: price crate ~150, or guarantee non-duplicate/coin floor; show EV-ish
  plain wording.
- Risk/effort: S.

### SY-039 [major] Spin cosmetics can duplicate with no compensation
- Evidence: `spinOnce` picks random paint/sticker/wheels from full lists
  (`js/kids.js:219-230`); `grantReward` dedupes silently (`js/kids.js:58-65`).
- Impact: "You won: Lime Zest paint!" when already owned = wasted spin.
- Fix: pick from unowned first; if all owned, pay coins instead.
- Risk/effort: S.

### SY-040 [minor] Spin mutates the shared odds table; odds text becomes wrong
- Evidence: `spinOnce` assigns `prize.name` on the SPIN_ODDS object
  (`js/kids.js:222-225`). Reproduced: after a paint win, odds line reads
  "15% Lime Zest paint" instead of "15% Random paint colour".
- Impact: displayed odds (a kid-trust feature) lie after first cosmetic win.
- Fix: return a copy `{...prize, name}`.
- Risk/effort: S.

### SY-041 [minor] Several level rewards are duplicates with no compensation
- Evidence: computed from LEVEL_REWARDS — Sunset Orange paint (cycle +
  L5 milestone), Road Star title (L10 milestone + cycle), Grape Purple,
  Golden Hour, Turbo Titan title repeat; `grantReward` dedupes silently and
  level-up card still announces the unlock (`main.js:13253-13262`).
- Impact: milestone levels feel empty.
- Fix: de-duplicate the table or convert duplicates to coins/gems.
- Risk/effort: S.

### SY-042 [minor] Road Pass sticker tiers repeat and duplicate level stickers
- Evidence: computed ROAD_PASS_REWARDS — tiers 22–28 repeat Star/Lightning/
  Flame/Rainbow; all pass stickers also appear as level rewards.
- Impact: late pass tiers (the hardest) pay already-owned stickers.
- Fix: unique pass cosmetics or coin conversion (SY-039).
- Risk/effort: S.

### SY-043 [major] Streak-save tokens do nothing but are sold for 200 coins
- Evidence: streak never resets (`js/kids.js:182-196`); `streak.saves` is
  only incremented (shop `main.js:12903`, weekly grant) and displayed —
  never consumed anywhere (grep).
- Impact: shop sells a useless item to kids; token count is fiction.
- Fix: remove from shop or make streak actually consume tokens (prefer
  removal; never-punish design is good).
- Risk/effort: S.

### SY-044 [minor] Daily calendar amounts stop matching reality after week 1
- Evidence: calendar renders cycle amounts 100…300 by cycle day
  (`main.js:12960-12968`) while actual amount is capped 300 from streak day
  5 (`main.js:12355`); gem day only every 7th streak day.
- Impact: calendar promises +100 on a day that pays +300 (and vice versa
  framing), confusing.
- Fix: render actual next-7-days amounts from dailyInfo logic.
- Risk/effort: S.

### SY-045 [minor] Gem economy is starved early, sinkless late
- Evidence: income 5/level, 10 per 7-day streak, pass tiers 15–40 gems at
  10,617+ XP; shop gem items total 115 (15/15/20/25/40, `main.js:12877-12881`).
- Impact: Gold wheels (40 gems) are months away for a casual kid; after
  L50/pass, gems accumulate with nothing to buy.
- Fix: small gem drip (weekly quest, mission first-clear) + late sinks.
- Risk/effort: M.

### SY-046 [minor] Achievements pay nothing; some are car-/grind-gated
- Evidence: unlock sets timestamp + toast only (`main.js:12221-12232`);
  speed-200 needs Solar Fang/Storm or heavy upgrades (Pocket Rocket max
  165×1.175≈194), mist-master 500 m, mission-master all 25
  (`data/achievements.js`).
- Impact: badge-only for the hardest feats; kids get no coin/XP feedback.
- Fix: small coin/XP payout per rarity; keep badges.
- Risk/effort: S.

### SY-047 [minor] Mission replay pays no completion reward; failure loses run coins
- Evidence: `main.js:13188-13205` first-time-only reward (total first-clear
  pool 5,740 coins, computed); failure zeroes run coins.
- Impact: missions become one-and-done; retrying for fun pays less than
  endless.
- Fix: small repeat reward (e.g. 25%) and bank run coins on failure.
- Risk/effort: S.

### SY-048 [minor] Class Challenge is gated behind the 12,000-coin car and pays the rich
- Evidence: Epic/Legendary only (`main.js:12845-12850`), +25% coins in Coin
  Rush (`main.js:11360-11368`), on top of Coin Rush ×2 and x2 powerup
  stacking (`main.js:14230`).
- Impact: best farming mode locked until late; then it out-earns everything.
- Fix: allow any car at base rate, class bonus as the perk.
- Risk/effort: S.

### SY-049 [minor] Progressive-unlock gates are bypassable
- Evidence: hub buttons gate quests/roadpass/collection
  (`main.js:16486-16489`) but notification actions and Events go straight
  there (`main.js:12822-12823,12864`); shop/events ungated.
- Impact: inconsistent first-run experience; gates are theatre.
- Fix: gate at setState level or drop gates.
- Risk/effort: S.

### SY-050 [polish] Customisation economy is inconsistent
- Evidence: finishes/underglow/spoiler/flame/tint/plates all free instantly
  (`main.js:16330-16345`); paints/wheels/stickers gated behind grind/spin.
- Impact: not harmful (kids like free stuff) but collection value is muddy.
- Fix: keep free, but say so; gate only paints/wheels/stickers consistently.
- Risk/effort: S.

### SY-051 [minor] Collection completion is luck-gated for two items
- Evidence: Racing Yellow paint and Sport wheels have no level/shop/pass
  path — spin-random only (computed from LEVEL_REWARDS + SHOP_ITEMS vs
  PAINTS/WHEEL_STYLES).
- Impact: 38/38 collection can stall on RNG for a long time.
- Fix: add deterministic path (shop/level) for every collection item;
  collectionAudit (`main.js:16284`) already exists — extend it to require a
  non-spin path.
- Risk/effort: S.

### SY-052 [minor] Some daily quests are hard/risky for beginners
- Evidence: reach 150 km/h (Pocket Rocket top 165), 5 near-misses, 30 coin
  pickups in the pool (`data/quests.js`) with no level/car filtering.
- Impact: unachievable quest sits all day; near-miss quests reward risky
  driving (mitigated: traffic only, no real harm).
- Fix: filter pool by level/car top speed; allow one quest reroll/day.
- Risk/effort: S.

### SY-053 [polish] No coin/XP sink or goal after Storm + L50 + pass
- Evidence: sinks are upgrades (SY-036), shop (10 items), revive; no prestige,
  seasonal, or cosmetic coin sink beyond that.
- Impact: endgame wallet grows meaninglessly.
- Fix: rotating cosmetic shop / prestige badge; low priority.
- Risk/effort: M.


## PWA

Precache completeness check (script): 68 entries, all exist; every runtime
file is precached except `assets/screenshots/hub-narrow.webp` (deliberate,
`sw.js:13-15`), `assets/fonts/OFL-LICENSES.md`, and
`vendor/addons/environments/RoomEnvironment.js` (dead, SY-110). Manifest
icon/screenshot declared sizes match actual pixels (192/512/maskable-512,
1024×576 ×2, 720×1280 — verified with PIL). Offline boot after a completed
first visit is sound in design; the risks are size, update skew, and
wrapper duplication.

### SY-054 [major] Precache is 13.8 MB including all five car GLBs
- Evidence: precache total 13,816,152 B (script); `assets/cars/*.glb` =
  9.5 MB of it (`sw.js:58-62`) though boot loads only the selected car
  (`main.js:17050` comment).
- Impact: first-visit install/update download on entry-phone data; cache
  quota eviction risk on low-storage devices; every version bump re-downloads
  unchanged GLBs (new cache name, `sw.js:8`).
- Fix: precache shell + selected/traffic essentials; runtime-cache other cars
  on first garage view; keep GLBs in a separately-versioned cache.
- Risk/effort: M; must keep offline garage promise honest in UI.

### SY-055 [major] cache.addAll is all-or-nothing with no recovery
- Evidence: `sw.js:83-85` single addAll; one 404/network drop fails install,
  old worker (or none) keeps serving, no retry/telemetry.
- Impact: a partially deployed release can strand players on the old version
  or no offline mode, silently.
- Fix: add entries individually, require core shell, log/queue failures;
  verify precache list in release script (already partly done,
  `scripts/build-release-v2.sh` guard).
- Risk/effort: S.

### SY-056 [major] Navigation caching can mix new HTML with old JS
- Evidence: navigate is network-first and writes fresh HTML into the current
  cache (`sw.js:102-116`), while static assets are cache-first
  (`sw.js:121-136`).
- Impact: after a deploy, before the new SW activates, players can run new
  index.html against old main.js/css (missing elements, broken bindings) —
  the classic stale-SW confusion already seen in this project.
- Fix: version-stamp HTML and only cache it under its matching version, or
  serve navigations cache-first and rely on the update toast.
- Risk/effort: M.

### SY-057 [minor] Version identity is manual in 4+ places with no consistency check
- Evidence: `package.json:3`, `main.js:34`, `sw.js:7`, AndroidManifest,
  `pc/package.json:44`; no script asserts they match.
- Impact: forgetting the sw.js bump = players never get the update (cache
  name unchanged); forgetting main.js = wrong version shown.
- Fix: release checklist script that greps all five and fails on mismatch.
- Risk/effort: S.

### SY-058 [minor] No periodic update check; LATER hides the only update path
- Evidence: registration + updatefound only (`index.html:1044-1060`); no
  `reg.update()` interval or on-focus check; LATER just hides toast
  (`index.html:1031`).
- Impact: long-open installed PWA can run an old build for days; no Settings
  "check for updates" recovery.
- Fix: update check on visibilitychange + hourly; keep a Settings row when
  an update is waiting.
- Risk/effort: S.

### SY-059 [minor] Install prompt discoverability depends on browser heuristics
- Evidence: hub install button hidden unless beforeinstallprompt fired or
  iOS (`index.html:941-948`); Settings note is generic when unavailable.
- Impact: on Android Chrome the button may simply never appear for a kid;
  no guidance tailored to that state beyond one sentence.
- Fix: show hub button with menu instructions when prompt is unavailable but
  not installed (after first drive, not first paint).
- Risk/effort: S.

### SY-060 [minor] Manifest polish gaps
- Evidence: `orientation:"any"` though driving is landscape-gated;
  `display_override` includes window-controls-overlay (desktop-only);
  screenshots cover only city/desert/hub; `lang:"en"` with no Urdu variant;
  shortcuts reuse the same icon (`manifest.webmanifest`).
- Impact: install dialog sells less than the game; portrait launch hits the
  rotate gate.
- Fix: orientation landscape for installed app (menus still work), add
  snow/forest/highway screenshots, distinct shortcut icons.
- Risk/effort: S.

### SY-061 [minor] Service worker also runs inside APK/Electron wrappers
- Evidence: game registers `./sw.js` unconditionally (`index.html:1038-1060`);
  wrappers serve the same files from fake origins
  (`app-packaging/android/.../MainActivity.java` HOST intercept;
  `app-packaging/pc/main.js` app:// handler).
- Impact: ~13.8 MB duplicate cache inside the app on the entry phone, plus
  update-toast behaviour that makes no sense for a bundled build.
- Fix: skip SW registration when origin is the wrapper's (apexcockpit.app /
  app://), or a `?wrapper=1` start URL.
- Risk/effort: S.

### SY-062 [polish] Narrow screenshot not precached (install art needs network)
- Evidence: deliberate, `sw.js:13-15`; manifest references it.
- Impact: offline reinstall dialog may lack the phone screenshot. Trivial.
- Fix: accept, or precache the 68 KB file.
- Risk/effort: S.

## Packaging

Current state is good: parity verified (header), zero APK permissions,
same-keystore updates, offline bundles. Risks are key custody, broken
save-transfer inside the APK, and stale-file confusion.

### SY-063 [major] Signing keystore and its password live together, single copy
- Evidence: `app-packaging/android/apex-cockpit-release.keystore` (mode 664)
  beside `keystore-password.txt` (mode 600); REPORT.md says back both up —
  no evidence of an off-machine backup.
- Impact: losing either = no more in-place APK updates ever; players must
  uninstall (saves lost) to update. Leaking both = anyone can sign "updates".
- Fix: encrypted backup in two places (parent-held), tighten keystore mode,
  record cert fingerprint in REPORT (already partly there).
- Risk/effort: S (process, not code).

### SY-064 [minor] build-apk.sh silently generates a NEW keystore if missing
- Evidence: `app-packaging/android/build-apk.sh` keystore block: if absent,
  creates fresh key + password and builds happily; no fingerprint assertion.
- Impact: a rebuild on a clean machine produces an APK Android refuses as an
  update, discovered only by players.
- Fix: fail hard if keystore missing unless `--init-keystore` is passed;
  assert apksigner cert digest equals the known value.
- Risk/effort: S.

### SY-065 [major] Save export/import likely broken inside the Android app
- Evidence: MainActivity sets only a WebViewClient — no WebChromeClient
  (`onShowFileChooser`) and no DownloadListener
  (`app-packaging/android/src/com/waliswonders/apexcockpit/MainActivity.java`).
  Import needs a file chooser (`main.js:13820`); export is a blob download
  (`main.js:13811-13818`). Default Android WebView handles neither.
- Impact: the documented way to move saves between APK and PWA
  (app-packaging/README.md) probably does nothing in the APK. UNVERIFIED on
  device — needs the itel test.
- Fix: implement file-chooser + download handling (or share-sheet export via
  JS bridge with zero permissions).
- Risk/effort: M.

### SY-066 [minor] Android back button exits instead of pausing
- Evidence: `onBackPressed` only walks WebView history; the SPA creates no
  history entries, so back exits the app mid-drive.
- Impact: accidental back = run lost (coins banked only at run end paths).
- Fix: JS bridge / history push per screen so back = pause/back.
- Risk/effort: M.

### SY-067 [minor] No WebView renderer-crash recovery
- Evidence: no `onRenderProcessGone` in MainActivity; game handles
  webglcontextlost (`main.js:135`) but not renderer death under memory
  pressure on entry phones.
- Impact: white/black screen or app death with no friendly recovery.
- Fix: onRenderProcessGone → recreate WebView, reload (save is durable).
- Risk/effort: S.

### SY-068 [minor] Single-density launcher icon, no adaptive icon
- Evidence: one `res/drawable/ic_launcher.png` (512×512); aapt2 badging
  shows densities '160' only; roundIcon = same square.
- Impact: icon may look cropped/blurry in some launchers; no themed-icon
  support.
- Fix: adaptive icon (foreground/background) + mipmap densities.
- Risk/effort: S.

### SY-069 [minor] allowBackup with no data-extraction rules
- Evidence: `AndroidManifest.xml` allowBackup="true", targetSdk 34, no
  `dataExtractionRules`/`fullBackupContent`.
- Impact: saves ride along in device backup/transfer (arguably good), but
  it's an unconsidered default for a kids' app.
- Fix: decide explicitly; document in REPORT.
- Risk/effort: S.

### SY-070 [minor] dist/ keeps every old version plus unpacked trees (1.4 GB)
- Evidence: `du` dist = 1.4G; v1.9.2/v1.10.0/v1.11.0 APK+exe+AppImage plus
  linux-unpacked/win-unpacked side by side; README warns but files remain
  shareable.
- Impact: wrong-file installs (old APK over new = downgrade refusal or stale
  game); disk bloat.
- Fix: archive superseded builds to a dated subfolder with SUPERSEDED note;
  delete unpacked trees after packaging.
- Risk/effort: S.

### SY-071 [minor] PC builds are 109–127 MB, unsigned, portable-only
- Evidence: exe 113,625,388 B (PE32, Nullsoft self-extracting portable),
  AppImage 132,352,862 B, game itself ~14 MB; no NSIS installer (wine
  missing, REPORT.md); SmartScreen warning documented in README.
- Impact: big download/share for families; portable extraction each launch
  is slow and AV-scanned; no Start-menu/desktop shortcut by default.
- Fix: build NSIS on a Windows/wine machine; consider Tauri/WebView2 shell
  later for size (only if free tooling allows).
- Risk/effort: M–L.

### SY-072 [minor] Electron shell gaps
- Evidence: `app-packaging/pc/main.js` — no single-instance lock, window
  size/position not persisted, no fullscreen toggle handling; path check
  `filePath.startsWith(APP_DIR)` admits sibling-prefix paths (…/app2).
- Impact: double-launch opens two games writing one save (SY-010); minor
  local path escape.
- Fix: requestSingleInstanceLock, persist bounds, separator-aware prefix check.
- Risk/effort: S.

### SY-073 [minor] Packaging is a manual copy process with stale docs
- Evidence: www/pc/app are hand-copied release files (REPORT.md process);
  `docs/KNOWN_ISSUES.md:25-27` still says apps lag v1.11.0 though they were
  rebuilt; build scripts hardcode `toolchain/jdk-17.0.21.1+2` and
  `~/Android/Sdk`.
- Impact: next release can silently ship stale www; docs mislead testers.
- Fix: one `package-all.sh` that syncs from the release zip, bumps versions,
  builds APK+exe+AppImage, verifies parity + cert; update KNOWN_ISSUES.
- Risk/effort: M.

### SY-074 [polish] targetSdk 34 will age out
- Evidence: AndroidManifest targetSdk 34; direct-install distribution is
  unaffected today; Play (if ever) requires newer.
- Impact: none now; future store option needs a bump + behaviour retest.
- Fix: bump when packaging next changes; retest WebView defaults.
- Risk/effort: S.

## Performance

Context: Low preset + adaptive + DRS exist and are well-instrumented
(perfState/graphicsState hooks). The concern is absolute cost on the itel
A60s class: project captures show Low City 253 draw calls / 148k triangles /
108 programs, Low Forest 174 calls / 173k tris, phone hub 110 calls
(`docs/TEST_REPORT_v1.11.0.md:79-98`), heap 38–55 MB under SwiftShader.
Real-device FPS/heat is UNVERIFIED.

### SY-075 [major] Draw calls are high for an entry phone, even on Low
- Evidence: Low 169–253 calls by map (TEST_REPORT table); hub alone 110
  calls on phone Low.
- Impact: CPU-bound frame time on a weak SoC; adaptive/DRS then trade away
  resolution/quality to compensate.
- Fix: merge/instance city clutter further (biggest count), audit hub scene
  (why does a menu need 110 calls?), set a Low call budget (~150) in tests.
- Risk/effort: M–L.

### SY-076 [major] 93–108 shader programs on Low
- Evidence: TEST_REPORT programs column; +9 programs in v1.11 alone.
- Impact: compile hitches, program-switch cost, memory on Mali-class GPUs.
- Fix: consolidate material variants (customProgramCacheKey discipline),
  count programs in perf budget.
- Risk/effort: M.

### SY-077 [major] Boot parses ~1.9 MB of JS/CSS before first frame
- Evidence: main.js 957,866 B unminified + three 670,681 B + css 244,013 B +
  index 93,464 B; no code splitting — all screens, i18n (47 KB), icons load
  upfront.
- Impact: slow first paint/interactive on entry phone, especially cold PWA.
- Fix: minify main/css in release build (keep source readable in repo);
  defer garage/photo/leaderboard code if splitting ever happens.
- Risk/effort: M (build step must stay free/simple).

### SY-078 [major] Traffic GLBs load sequentially and block the menu
- Evidence: `loadTraffic()` for-loop with await per file
  (`main.js:7428-7431`); boot Promise.all waits for player car + all traffic
  (`main.js:17050`) before hiding loading.
- Impact: menu waits for 6 models it doesn't show; sequential fetch/parse
  wastes the parallelism the player-car load already uses.
- Fix: parallel load with concurrency cap; show hub after player car, stream
  traffic in background (drive start waits if needed).
- Risk/effort: S–M.

### SY-079 [minor] Model cache never evicts; all 5 cars stay resident
- Evidence: `modelCache` Map (`main.js:8001,8659-8662`) only grows; 9.5 MB
  GLBs + decoded textures after browsing the garage.
- Impact: memory pressure/context loss on 2–3 GB phones during long sessions.
- Fix: keep selected + last-viewed; dispose others' GPU resources.
- Risk/effort: M (shared-material disposal care).

### SY-080 [minor] GLB textures bypass the mobile texture cap
- Evidence: textureCapPx 1024 applies to procedural canvases
  (`main.js:87,256,966,4746`); car GLBs embed 17–22 images each (parsed GLB
  headers), no KTX2/Draco/meshopt (`extensionsUsed` only clearcoat).
- Impact: VRAM/bandwidth cost invisible to the preset system.
- Fix: audit embedded texture sizes; recompress to ≤1024 (≤512 traffic) or
  KTX2 if free tooling allows.
- Risk/effort: M.

### SY-081 [major] Low still pays full composer cost
- Evidence: composer always renders driving scene (`main.js:14861`); Low
  disables bloom/grade but still does RenderPass + OutputPass at DPR≤1.4×
  resScale; direct-render bypass was reverted for taillight brightness
  (`main.js:14853-14860`).
- Impact: extra fullscreen pass + render-target bandwidth on the weakest
  devices — exactly where fill rate is scarcest.
- Fix: revisit direct render with emissive compensation, A/B on device.
- Risk/effort: M.

### SY-082 [minor] Adaptive + DRS double-react to the same slow frames
- Evidence: both samplers run every frame (`main.js:14807-14808`); DRS steps
  resolution down (floor 0.7, Low 0.85), adaptive then drops preset at
  >30 ms; recovery needs 600 good frames (`main.js:11778-11785`).
- Impact: quality can crater (blurry + Low) then recover very slowly;
  oscillation around thresholds.
- Fix: sequence levers (DRS first, adaptive only if DRS floored), faster
  recovery with hysteresis.
- Risk/effort: M.

### SY-083 [minor] Slow devices stay on High for ~10 s before adaptive helps
- Evidence: 5 s warm-up + 90-frame/5 s window (`main.js:11757-11770`);
  first-launch benchmark only helps fresh profiles (`main.js:11723-11740`).
- Impact: returning player who raised quality (or imported a High save)
  gets a slideshow before relief.
- Fix: shorter first window when avg frame >50 ms; remember adaptiveDrop
  per device across sessions (not in save).
- Risk/effort: S.

### SY-084 [minor] Preset/adaptive changes hitch mid-drive
- Evidence: shadow toggle traverses scene+garage setting material
  needsUpdate (`main.js:11847-11850`); facade atlas rebuild on manual preset
  change (`main.js:1057-1069,11880`); MSAA change disposes render targets
  (`main.js:11821-11826`).
- Impact: the moment quality drops to save FPS, a program-rebuild hitch
  lands — worst on the device already struggling.
- Fix: defer shadow/atlas changes to pause/menu; keep DRS as the in-drive
  lever.
- Risk/effort: M.

### SY-085 [minor] Segment recycle allocates merged geometry every 40 m
- Evidence: populate* builds new merged clutter/building geometry and
  disposes old (`main.js` populateCity et al., buildingMesh.geometry.dispose
  + mergeGeometries per recycle); 12 segments × 40 m treadmill
  (`main.js:102,14194-14197`).
- Impact: periodic GC/GPU-upload hitches at speed, worse in City.
- Fix: pool segment variants (prebuilt A/B/C per map) and swap; or spread
  rebuild across frames.
- Risk/effort: M–L.

### SY-086 [minor] Fixed timestep multiplies CPU work exactly when FPS is low
- Evidence: up to MAX_STEPS=7 update(1/60) per rendered frame
  (`main.js:14784-14830`); update includes traffic/coins/weather/HUD logic.
- Impact: at 10 fps the sim does 6–7× work per frame, deepening the hole;
  below ~9 fps game slows instead.
- Fix: cheaper far-traffic/HUD updates at substeps; cap steps by quality.
- Risk/effort: M.

### SY-087 [minor] Per-frame string/DOM work remains in HUD paths
- Evidence: objective innerHTML rebuilt when text changes (per metre),
  assist label array filter/join, replay push/shift, weather chip updates
  (`main.js:14155-14165` area, hudHTML cache exists but values change
  constantly while driving).
- Impact: small but constant GC/layout cost on entry CPU.
- Fix: update objective at 4 Hz; preallocate replay ring.
- Risk/effort: S.

### SY-088 [minor] All 12 segments populated even beyond Low fog cap
- Evidence: SEG_COUNT 12 × 40 m = 480 m (`main.js:102`); Low fog cap 360 m
  (`main.js:11599`); visibility culling hides but populate/merge cost and
  memory remain (`main.js:6247-6330`).
- Impact: wasted build/memory on Low.
- Fix: populate far segments lazily/at lower detail on Low.
- Risk/effort: M.

### SY-089 [minor] CSS backdrop-filter is everywhere; Low override is partial
- Evidence: 53 `backdrop-filter` declarations in css/main.css; gfx-low
  overrides cover panels/HUD chips (`css/main.css:2641,3163,3745`) but not
  every selector that blurs.
- Impact: menu/HUD compositing cost on Medium (entry phone if raised) and
  any Low selector missed.
- Fix: audit remaining blurred selectors under gfx-low; add a CSS test/grep
  budget.
- Risk/effort: S.

### SY-090 [minor] Loading progress numbers are hand-maintained and incomplete
- Evidence: SHELL_BYTES/GLB_BYTES literals (`main.js:7097-7103`); main.js
  entry already stale by 47 B; excludes index/data/js modules/previews.
- Impact: % bar is approximate theatre; drifts every release.
- Fix: generate sizes in release script, or show item count only.
- Risk/effort: S.

### SY-091 [polish] No long-session leak/soak evidence
- Evidence: heap 38–55 MB single captures (TEST_REPORT); no soak test in
  npm test; many pools exist but car/map switching disposal is manual.
- Impact: slow memory growth would only show on a kid's long session.
- Fix: headless soak (map/car cycling + 10 min drive) in verification runs.
- Risk/effort: M.

## Code quality & tests

### SY-092 [major] main.js is a 17k-line monolith with order fragility
- Evidence: 17,135 lines, ~544 top-level functions (script count), globals
  shared across sections; e.g. `lastFrameInfo` is read in frame()
  (`main.js:14866`) but declared after it (`main.js:14870`) — safe only
  because frame() is first called at boot end.
- Impact: every change risks TDZ/ordering bugs; review and testing are hard;
  parse cost SY-077.
- Fix: continue extracting pure systems (economy, settings apply, HUD) into
  js/ modules as was done for save/kids/weather; no big-bang rewrite.
- Risk/effort: L (incremental).

### SY-093 [major] Tests cover only world-events; save/economy/settings untested
- Evidence: `tests/` contains only `world-events.test.mjs` (19 tests);
  kids.js/save.js/progression/quests/spin are pure-ish and explicitly
  "unit-testable" (`js/kids.js:3`) but have zero tests. save.js can't even
  import in node (SY-002).
- Impact: economy/save regressions (SY-027/030/031/040 class) ship silently.
- Fix: node tests for ensureSaveFields migrations, earnCoins/awardXp,
  quests, spin, road pass, device defaults; fixture saves v1–v5.
- Risk/effort: M.

### SY-094 [minor] Lint warnings are tolerated and lint scope is partial
- Evidence: npm test output — 10 warnings: unused `levelReward`,
  `SPIN_ODDS` imports (`main.js:18-19`), unused `DAILY_QUESTS`
  (`js/kids.js:5`), `carReady`, `runQuestSnapshot`, empty block
  (`main.js:10008`), prefer-const ×3. Lint script covers main/js/data only —
  not sw.js, index.html inline script, tests, or packaging JS.
- Impact: warnings normalise ignoring lint; SW/inline code unlinted.
- Fix: fix warnings, add `--max-warnings 0`, extend scope.
- Risk/effort: S.

### SY-095 [minor] package.json lacks type:module; syntax list is manual
- Evidence: node warning on every test run; `syntax` script enumerates 19
  files by hand — a new js/data file is silently unchecked.
- Impact: false confidence; warning noise hides real warnings.
- Fix: add `"type":"module"` (verify tooling), glob the syntax check.
- Risk/effort: S.

### SY-096 [minor] Stale duplicate release script is broken
- Evidence: `scripts/build-release.sh` copies docs/requirements.md,
  design.md, wireframes.md, architecture.md, test-plan.md — none exist in
  the repo (find listing); it would fail under `set -e`.
- Impact: wrong-script releases/confusion; two "release" paths.
- Fix: delete or clearly archive the old script; keep build-release-v2.sh.
- Risk/effort: S.

### SY-097 [minor] Dead code shipped in bundles
- Evidence: `vendor/addons/environments/RoomEnvironment.js` imported nowhere
  (only comments) yet present in www/pc/app/APK/exe; dead settings SY-026;
  unused imports SY-094; `runQuestSnapshot` assigned never read.
- Impact: bundle size, confusion about what's live.
- Fix: remove from repo/bundles; keep vendor list = precache list.
- Risk/effort: S.

### SY-098 [major] Production cheat/debug hooks are exposed on window
- Evidence: `window.__game` (`main.js:16603+`) exposes save object,
  grantCoins, setCoins, setGems, debugSetProgress, awardXp, claimQuest,
  setSpins, etc.; URL params `?car= ?ff= ?speed=` also live.
- Impact: any script (or curious kid with devtools/older sibling) can grant
  everything; amplifies SY-006. Verification value is real, so gate rather
  than delete.
- Fix: enable hooks only with `?debug=1` (and strip in release zip), keep
  read-only state hooks if needed.
- Risk/effort: S–M (verification harness must opt in).

### SY-099 [minor] Console noise and raw error exposure
- Evidence: `console.log('CAR LOADED',…)` every car load (`main.js:8752`);
  boot failure injects `e.message` via innerHTML (`main.js:17133-17135`)
  with no retry button.
- Impact: unprofessional console; a transient GLB failure bricks boot until
  manual reload.
- Fix: remove log; friendly load-failed screen with RETRY.
- Risk/effort: S.

### SY-100 [minor] Traffic load failures are swallowed; player-car failure is fatal
- Evidence: per-file catch + warn (`main.js:7473`), spawn filters missing
  templates (`main.js:7801`) — a missing model silently reduces variety;
  player car load failure rejects boot Promise.all (`main.js:17050,17132`).
- Impact: partial corruption degrades invisibly; single-car failure = no game.
- Fix: surface degraded state in Settings/about; fallback to Pocket Rocket
  if selected car fails.
- Risk/effort: S–M.

### SY-101 [minor] Duplicated truth tables drift
- Evidence: ACH_PROGRESS mirrors achievement tests (`main.js:12266-12290` vs
  data/achievements.js); daily calendar amounts vs dailyInfo (SY-044);
  version strings SY-057; www/pc copies SY-073; collection paths computed in
  three places (kids collectionPct, shop, collectionAudit).
- Impact: UI bars/labels disagree with logic after edits.
- Fix: derive progress from the same definitions; single-source amounts.
- Risk/effort: M.

### SY-102 [minor] Stringly-typed systems with dual representations
- Evidence: quest metric names, hubMode/settings enums as raw strings;
  custom paint stored as name or id (`main.js:11393-11397`); wheels stored
  inside collection.paints as `wheels:<id>` (`js/kids.js:63-65`).
- Impact: typos fail silently; every consumer must know the encodings.
- Fix: constants + one normalisation point (SY-005/007); migrate wheels to
  collection.wheels with back-compat read.
- Risk/effort: M.

### SY-103 [minor] Urdu localisation is partial; most economy text is English-only
- Evidence: i18n covers core UI (`js/i18n.js`); shop items, quest names,
  achievement names (except 4 weather ones), toasts, spin/road-pass text are
  hardcoded English in main.js/data.
- Impact: Urdu mode is a mixed-language game, especially in reward screens
  kids read most.
- Fix: route shop/quest/achievement strings through t() with EN fallback.
- Risk/effort: M.

### SY-104 [polish] Stale comments/docs misdescribe live systems
- Evidence: data/progression.js, data/spin.js, data/quests.js headers say
  "NOT WIRED UP YET" (they are); save backup comment says "same v2 schema"
  (`js/save.js:12`); bloom strength comment vs profile values
  (`main.js:11853` vs `11599-11602`); KNOWN_ISSUES SY-073.
- Impact: future maintainers (human or AI) make wrong assumptions.
- Fix: comment sweep in the same change that touches each file.
- Risk/effort: S.

### SY-105 [minor] No CI, no lockfile, no reproducible-build record
- Evidence: no `.github/`, no `package-lock.json` in game repo (eslint
  `^8.57.0` floats); pc/ has a lockfile, game doesn't.
- Impact: "npm test passed" depends on when/where; release zips aren't
  reproducible or verified automatically.
- Fix: commit lockfile; run npm test + precache/version checks in CI or a
  release script gate.
- Risk/effort: S–M.

### SY-106 [polish] Non-seeded randomness makes perf/economy variance untestable
- Evidence: 373 `Math.random` uses in main.js; segment/traffic content varies
  ±25 draw calls between identical captures (TEST_REPORT investigation).
- Impact: perf regressions hide in content noise; balance testing is fuzzy.
- Fix: seedable RNG for world content (daily challenge already seeds road);
  keep cosmetic randomness free.
- Risk/effort: M.

## Verified-good (no action)

- Save migration v1–v5 in place, wallet/cars never wiped by design;
  lifetime-coins car unlocks with spending never delaying them.
- Manual graphics choice preserved after device-default stamp (except
  SY-014/016 edges); adaptive/DRS never persist over the chosen preset.
- Precache completeness, manifest sizes, version parity, zero APK
  permissions, same-keystore update path — all verified today (header).
- No TODO/FIXME markers in game code (grep); no network calls in game code
  (only a credits URL in Settings text).
- Odds shown before spinning; no real-money anything; streak never punishes.


---

# Apex Cockpit v1.11.0 — Runtime Audit (headless)

Method: local http server + headless Chromium/SwiftShader, seeded saves, `window.__game` hooks + real UI clicks/keys, CDP screenshots eye-checked (172 PNGs in `shots-audit/`, contact sheets `sheet-*.jpg` beside this file). 220 recorded tests across boot/maps/cockpit/hills/weather/events/flow/garage/settings/resize/long-run/save/extra probes. Scripts: `audit-runtime.mjs`, `audit-extra.mjs`; raw data `audit-*.json`, logs `*.log`.
Caveats: SwiftShader frame times (0.7–1.6 s/frame phone, worse desktop) are NOT device fps — only relative. Boot times (19–43 s) are headless/no-cache artifacts, not phone load times. Autopilot (`?auto=1`) crashes are evidence about autopilot/traffic, not player difficulty. Sandstorm observed only, per instruction.

## Metrics (median of 3 samples; chase cam, ~300 m in unless noted)

| Scene | Draw calls | Triangles | Geometries | Textures | Programs | Heap MB | Scene meshes |
|---|---:|---:|---:|---:|---:|---:|---:|
| City phone 1612×720 Low | 234 | 149,737 | 220 | 70 | 108 | 56.0 | 616 |
| Forest phone 1612 Low | 193 | 170,033 | 289 | 80 | 113 | 96.7 | 659 |
| Desert phone 1612 Low | 176 | 127,486 | 292 | 89 | 113 | 68.1 | 645 |
| Snow phone 1612 Low | 180 | 128,637 | 303 | 95 | 113 | 52.1 | 662 |
| Highway phone 1612 Low | 197 | 153,184 | 331 | 111 | 113 | 77.0 | 672 |
| City phone 844×390 Low | 243 | 154,383 | 227 | 69 | 108 | 67.8 | 624 |
| Forest 844 Low | 166 | 162,135 | 277 | 80 | 111 | 91.6 | 642 |
| Desert 844 Low | 165 | 122,209 | 299 | 90 | 113 | 111.1 | 642 |
| Snow 844 Low | 183 | 129,783 | 308 | 96 | 113 | 75.4 | 653 |
| Highway 844 Low | 186 | 150,634 | 328 | 110 | 113 | 93.0 | 663 |
| City desktop 1920 High | 302 | 241,054 | 219 | 82 | 128 | 47.8 | 626 |
| Forest desktop High | 224 | 306,027 | 269 | 92 | 131 | 75.6 | 642 |
| Desert desktop High | 223 | 189,292 | 181 | 58 | 111 | 57.7 | 585 |
| Snow desktop High | 238 | 208,451 | 200 | 65 | 112 | 50.6 | 606 |
| Highway desktop High | 258 | 264,417 | 242 | 85 | 114 | 63.2 | 617 |
| City desktop set-Low | 218 | 151,031 | 202 | 77 | 157 | 44.0 | 593 |
| City desktop set-Medium | 281 | 229,684 | 201 | 77 | 159 | 41.1 | 594 |
| City desktop set-High | 302 | 241,746 | 209 | 79 | 159 | 40.1 | 596 |
| City desktop set-Ultra | 300 | 238,280 | 209 | 80 | 159 | 41.8 | 595 |
| Weather phone Low (13 types) | 131–185 | 98,903–138,266 | 187–308 | 68–126 | 111→168 in-session | 46.8–121.8 | 619–669 |
| Long-run end Forest/City Low | 182 / 230 | 162,864 / 144,007 | 208 / 206 | 47 / 66 | 100 / 110 | 45.1 / 51.8 | 597 / 609 |

Long run (traffic off, autopilot): Forest 25,886 m / 600 sim-s survived, segment gaps exactly 40 m, 11/12 segments visible, heap oscillating ~76→113 MB, geometries flat (136), programs 93→118. City (traffic off) still ended game-over at 6,521 m. With traffic, autopilot crashed City 288–608 m, Forest 1,478 m.

## Error log summary
- Page errors: **0** in all 220 tests. Console errors: **0** except 4× `primary save invalid, trying backup` during corrupt-save boots (expected path, recovered to onboard).
- HTTP ≥400: **0**. Failed requests: **0**. No 404 assets observed.
- Warnings: repeated SwiftShader `GPU stall due to ReadPixels` (screenshot artifact, 4 per browser session).

## Findings
Format: ID · severity · title — evidence · player impact · fix plan · risk/effort.

### State / flow bugs
- RT-001 · major · Settings opened from game-over returns to a dead "paused" run — flow.log + extra `settings-from-gameover` (gameover→settings→paused), `settings-from-gameover-back.png` · Player can resume a finished run / soft-lock confusion · Track settings return state; from gameover/result return there, never `paused` unless run was live · S
- RT-002 · major · `startMission` while already driving (free-drive) keeps old mode/distance — flow-mission mode stayed `freedrive`, dist 446; fresh start is correct (`mission-fresh`) · Mission entered from another mode may not count progress · Reset run state in startMission regardless of current state · S
- RT-003 · major · All 5 garage cars render as the same white hatchback — `garage-*.png` sheet-garage.jpg; paint data differs (Solar Fang #ffc400, Storm #520a0e, Metro #7f9fc0) but all white · Buying/choosing cars feels broken; no visual reward · Apply per-car model/paint in garage turntable (and verify in-drive) · M
- RT-004 · major · Garage car name/stats hidden under right panel at phone size — name rect [509,186,270×25] in extra probe, invisible in `garage-*.png`; stat line clipped under DRIVE at 844 · Player can't see which car/price/stats · Move name/stats into visible area or shrink panel at ≤390 px height · S
- RT-005 · major · Rear-view mirror shows forward view, and stale previous-map frame — cockpit-*.png (mirror = road ahead); `weather-snow-fogbank-cockpit.png` mirror shows desert sunset in snow · Mirror is useless/misleading, looks broken · Render rear camera or remove mirror; invalidate RT on map/weather change · M
- RT-006 · major · Cockpit camera transition passes through rear cabin/seats at low fps — `weather-city-rain-cockpit.png`, `weather-desert-sandstorm-cockpit.png`, `weather-snow-fogbank-cockpit.png` (headrests fill screen 800 ms after switch) · On a slow phone, switching camera = seconds blind inside seats · Snap/fade transition or clamp path outside body; hide interior until settled · M
- RT-007 · major · Cockpit A-pillars + roof occlude ~40% of phone view; side mirrors are blank white/green slabs — sheet-cockpit-phone.jpg, cockpit-*-desk.png · Cockpit nearly unplayable on phone vs chase · Slim pillars, raise eye point, texture mirrors or remove · M
- RT-008 · major · Hub primary actions below fold with no scroll hint at 806×360 & 844×390 — btn-maps/garage/upgrades/daily at y386–423 (viewport 360), roadpass/quests/achievements/collection further; hub-scroll is scrollable (584 vs 246 client) but cards clip at nav, `hub-phone.png` · Kids may never find CHANGE MAP/GARAGE/CLAIM · Compact hub cards to fit 360 px height or add scroll fade/arrow · M
- RT-009 · major · Onboard avatar + helmet pickers below fold, no hint — 16 offscreen controls phone landscape, helmet row clipped portrait; `boot-fresh-phone.png` · First-run kids miss driver customisation · Fit onboard to viewport or scroll cue · S
- RT-010 · major · Rotating to portrait mid-run keeps playing with overlapping HUD; portrait from menu correctly shows TURN YOUR PHONE — resize-390x844/360x806/320x568.png vs portrait-play.png · Accidental rotation = unreadable HUD at speed · Show rotate overlay (and pause) whenever portrait during play · S
- RT-011 · major · Autopilot crashes early and often in City traffic — 288 m (844), 436 m, 608 m, 297 m during settings; traffic density only 2–4 active cars · If autopilot mirrors assist/demo expectations, city traffic spacing/parked cars are harsh · Review parked-car + traffic combined free-lane in city; tune autopilot · M
- RT-012 · minor · Negative coins preserved from save (-5000) — save-negative-coins profile coins -5000 · Corrupt/imported save can strand wallet below zero · Clamp coins/gems ≥0 on load · S
- RT-013 · minor · Future save version (v999) silently wiped to fresh onboard, coins lost — save-future-version · Downgrade/forward-save = total loss without message · Preserve unknown-version save, show notice · S
- RT-014 · minor · No auto-pause on window blur — flow-keys-blur: keys cleared (good) but state stayed `playing` · Alt-tab/notification = crash while away · Pause on blur/visibilitychange during play · S
- RT-015 · minor · fpsCap accepts raw numbers (0/30) via settings path; normalisation only on load — settings-fpsCap-* · Inconsistent cap behaviour until reload · Normalise in applySettings · S
- RT-016 · minor · Garage SELECT button stays enabled/labelled after hook-select; garageIndex desyncs from selected car — garage-select-*.png, idx always 0 in garage-settings phase · UI state can contradict selected car · Sync index + button on selectCar · S
- RT-017 · minor · Unlock toast overlaps score/best on game-over and NEW PERSONAL BEST on results — flow-gameover.png, flow-timetrial-result.png · Rewards hide the numbers kids look for · Queue toasts below panel or delay until panel dismissed · S
- RT-018 · minor · Event toasts centre-top block the road ahead, sometimes two stacked — map-*-phone1612-low.png, hills-forest-up.png · Warnings hide traffic at speed · Move toast lower/side, smaller, shorter · S
- RT-019 · minor · "Tap anywhere for sound!" pill overlaps player chip (hub) and persists into driving HUD — hub-phone.png, map-city-desk-high.png · Permanent clutter, covers profile · Dismiss after first tap/timeout everywhere · S

### Menus / HUD layout
- RT-020 · minor · Settings GRAPHICS controls below fold at phone size, big empty dark panel — hub-phone-settings.png, 14 offscreen controls · First settings screen looks empty/broken · Reduce header/tab height at short viewports · S
- RT-021 · minor · Maps screen: only 2/5 maps visible; hero title "SUNSET CITY" clipped at 844 — hub-phone844-maps.png · Map choice needs scroll, title cut · Compact rows/hero · S
- RT-022 · minor · Modes screen 2/6 cards visible, rest below fold — hub-phone-modes.png · Modes hidden · Compact cards/grid · S
- RT-023 · minor · Missions first mission row clipped; Events weekly section clipped; Shop items clipped (7–8 BUY buttons offscreen) — hub-phone-missions/events/shop.png · Content looks cut off · Panel scroll cue + padding · S
- RT-024 · minor · Profile: name input, helmet picker, add/switch/leaderboard below fold even at desktop 1080 — hub-desk-profile (buttons y1171), hub-phone-profile 13 offscreen · Profile editing hidden · Compact profile layout · S
- RT-025 · minor · Hub mirrored "WELCOME TO SUNSET CITY" banner behind logo; ALL MODES ghost button near-invisible in portrait; bottom-nav labels clipped in portrait — boot-fresh-phone-hub.png, boot-fresh-phone-portrait-hub.png · Looks like a rendering bug; nav unlabelled · Fix banner backface/position; contrast; nav label size · S
- RT-026 · minor · Daily-rewards day-7 "300 GEMS" and STARTER CLASS clipped at 806×360 — hub-phone.png · Reward unreadable · Card padding/height · S
- RT-027 · minor · Notification badge overflows its button (btn-notif scrollWidth 49 > 42) on all hubs — boot domAudit · Badge clipped · Badge position/size · S
- RT-028 · minor · Unlabelled controls: onboard/profile name inputs, 8 helmet buttons (no aria-label) — boot domAudit · Screen-reader kids can't use them · Add aria-labels · S
- RT-029 · minor · Urdu RTL hub works (391/391 keys, dir=rtl) but same clipping, tiny text — hub-urdu-phone.png · Urdu players get cramped hub · Same compact-hub fix, test RTL · S
- RT-030 · polish · Game-over/results panels have large empty bottom half at phone size — map-city-phone844-low.png, flow-timetrial-result.png · Wasted space, stats could be bigger · Scale panel content · S
- RT-031 · polish · Duplicate NITRO (touch button + nitro box) and STEER wheel clipped at bottom in touch HUD — map-*-phone1612-low.png, resize-390x844.png · Congestion · Merge nitro UI, lift wheel · S
- RT-032 · polish · Cockpit HUD drops speed readout (coins/distance only), forcing tiny cluster — cockpit-*-phone.png · Speed hard to read · Keep compact speed pill in cockpit · S

### Driving visuals / world
- RT-033 · major · Rain streaks + wet road visible in calm/clear weather (forest, city, highway; also mist/fireflies/fog) — map-forest-phone1612-low.png, map-city-desk-high.png ("Clear skies"), weather-forest-fireflies.png · Weather state unreadable; roads always look wet · Gate streak/wet visuals strictly on active rain + dry-out timer · M
- RT-034 · minor · City road hyper-reflective sun streak even when clear; car tinted pink — event-*.png city, map-city-phone1612-low.png · Glare hides lane/traffic, paint looks wrong · Tone road env reflection, neutralise grade on car · M
- RT-035 · minor · Speckled glowing spots on car paint (highway/forest) — map-highway-phone844-low.png, event-bonuslane.png · Paint looks damaged/aliens · Env-map intensity/roughness on paint · S
- RT-036 · minor · Detached dark oval shadow blob beside car (desert), brown dust blobs hanging behind car (forest), white spray blobs bottom-frame (snow/rain chase) — map-desert-phone844-low.png, map-forest-phone844-low.png, weather-snow-fogbank.png · Effects block view / look like objects on road · Pool/fade near-camera particles, fix contact-shadow offset · M
- RT-037 · minor · Camera droplet blobs in chase view during rain — weather-city-rain.png, weather-forest-rain.png · Chase view shouldn't have windscreen droplets · Droplets cockpit-only · S
- RT-038 · minor · Forest: sparse flat trees, pale empty horizon, very wide brown road — map-forest-*.png · Emptiest map, cartoonish vs brief · Denser layered treeline, road tint/width, horizon fill · L
- RT-039 · minor · Highway: huge pale cone mountains close to road, blocky trees, retaining-wall slab — map-highway-*.png, hills-highway-up.png · Toy-like backdrop · Mountain scale/colour/texture, wall material · M
- RT-040 · minor · Snow: near-black faceted mountains/trees, road too dark blue vs snow — map-snow-*.png, weather-snow-*.png · Gloomy, low contrast for kids · Lighten alpine palette · M
- RT-041 · minor · Desert: flat mesas, plain arch pillars, road washes to sand colour downhill — map-desert-*.png, hills-desert-down.png (sandstorm itself untouched/observed only) · Flat/empty stretches · Mesa strata/props, road contrast · M
- RT-042 · minor · City: flat orange facades, gibberish neon ("CAPREAN VIEW"), flat orange coin discs on road, blue orb pickup — weather-city-rain.png, map-city-desk-high.png · Placeholder feel · Sign text pass, coin orientation/spin · M
- RT-043 · minor · Hills barely read visually (camera follows road; ground stays flat beside it) despite ±4–6 m profile, slopes to 11.6% — sheet-hills.jpg; numeric carY≡roadY exact, city flat 0 · "Highway Hills" feels flat · Bend ground/scenery with profile, crest sightlines · L
- RT-044 · minor · Event actors tiny/invisible when announced (camel, deer, fox, goats, balloons, butterflies, bridge, branch, convoy trucks, walkers, pigeons, sheep, oasis, ramp, log, market, rest area) — sheet-events1/2.jpg, event-camel-near*.png; forced at z=-55 and driven 3 s, many already behind (actor z +16…+37), so timing partly test-made, but even z=-70 camel is a speck · Wonder/hazard moments missed · Bigger actors, spawn/warn earlier, keep in view longer · M
- RT-045 · minor · Dust devil and avalanche have no visible phenomenon; heat haze no visible shimmer — weather-desert-dustdevil.png, weather-snow-avalanche.png, weather-desert-heathaze.png · Named weather feels absent · Add visible whirl/snowfall wall/shimmer (sandstorm excluded) · M
- RT-046 · minor · Fog (city/highway) barely foggy at full intensity (fogFar 110) yet road stays wet — weather-city-fog.png, weather-highway-fog.png · "Light Fog" chip vs clear view mismatch · Fog density/colour pass · S
- RT-047 · minor · Weather chip text truncated ("Fog + Heav… BRAKE EARLY") — weather-snow-fogbank.png · Hazard label unreadable · Chip width/wrap · S
- RT-048 · minor · Fireflies scene very dark with brown blur blobs; snow-cloud gives car white halo — weather-forest-fireflies.png, event-snowcloud.png · Visibility/effects odd · Lighting/particle pass · M
- RT-049 · polish · Sky gradient banding (city/forest desktop), banner poles hair-thin, festival banners flat — map-city-desk-high.png, map-desert-desk-high.png · Cheap backdrop · Dither/gradient, banner geometry · S
- RT-050 · polish · Traffic sparse in view (2–4 active, often none visible at ~340 m in phone shots) — sheet-maps-phone1612.jpg, traffic-density-city · Endless drive feels empty between events · Spawn distance/density tuning (watch fairness) · M

### Performance / tech
- RT-051 · major · Shader programs accumulate across map/weather/preset cycling in one session: 108→168 (weather), 157–160 after preset cycle, 93→118 long-run — metrics table · Long sessions on entry phone risk jank/memory; compile hitches on switches · Dispose/reuse program variants, cap weather/map combos · M
- RT-052 · minor · Heap peaks >110 MB phone Low (desert 844: 111.1, mist 121.8, highway rain 101.9) with oscillation, no steady leak proven (forest 25.9 km geo flat) — metrics · Entry-phone tab-kill risk in long sessions · Texture/geometry budget audit per map · M
- RT-053 · minor · Every map carries 48 building + 24 palm meshes in scene census (hidden pools) — census all maps · Scene-graph/traversal cost, memory on phone · Detach inactive map pools · M
- RT-054 · minor · DRS/adaptive shrink canvas even in menus (846×377→719×321 in 15 s, dynScale 1→0.85, adaptiveDrop 0→2) — menu-drs extra probe · Menu/garage blurrier than needed; resolution pops on entering drive · Freeze DRS in menus, restore on drive start · S
- RT-055 · minor · Seeded/existing settings overridden once if `gfxProfileVersion` absent: entry-mobile defaults force Low/0.75/no-shadow/no-bloom/particles-low/adaptive-on — adaptiveOn=true despite seeded false; js/save.js applyDeviceGraphicsDefaults · Returning player's chosen settings silently reset · Only apply defaults to genuinely new saves · S
- RT-056 · minor · Ultra ≈ High in City (300 vs 302 calls, 238k vs 242k tris, MSAA 2→4 only) — settings-gfx-* metrics · Ultra preset promises little · Differentiate Ultra (shadows/LOD/particles) or label honestly · M
- RT-057 · minor · Low preset still 165–243 draw calls / 122–170k tris phone; City Low highest calls (234–243) — metrics · Entry-phone frame budget tight · Merge/instance city props, LOD · L
- RT-058 · polish · Far-detail segment detail never visible in samples (detailVis all 0, long-run) — audit-extra series · Dead LOD path or wasted clutter · Verify farDetail toggling · S
- RT-059 · polish · `hillDist` keeps accumulating across runs (5,315 m while run dist ~531 m in probe) — hills-*-probe · Debug/telemetry confusion only · Reset with run · S

### Verified good (no action)
- Pause freezes distance exactly; resume/quit/retry/game-over/results/time-trial/free-drive/mission-fresh all transition correctly; crash→game-over→retry works.
- Weather whitelist refuses rain/snow on desert and bogus types with reasons; all 13 forced weathers reached active, fogFar floors respected (≥90 m sandstorm observed).
- Save/reload persists coins/car/map/settings; export/import round-trips; garbage imports rejected with clear errors; corrupt saves recover via backup to onboard.
- Segment recycling: exact 40 m gaps, no ground/road clipping observed in stills over 25.9 km; hills carY≡roadY, city perfectly flat.
- Free-lane check never violated in sampled long-run/traffic probes (0 violations).
- Urdu i18n complete 391/391 keys, RTL flips.
- No page errors, no 404s, no failed requests anywhere.


---

