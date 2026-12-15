// Apex Cockpit — Sunset City (Three.js redesign slice)
// City map + Pocket Rocket + chase camera. Functionality mirrors the Godot game:
// endless drive, traffic, coins, near-miss, HUD, pause, game over. The work here
// is the LOOK: PBR materials, sunset lighting, bloom, textured streets.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'; // v1.8 Phase 1: colour-grade pass (already in sw.js precache)
import { CARS, carById, carClass, carUnlockAt, nextLockedCar, UPGRADES, upgradeCost, MAX_UPGRADE_LEVEL, carStats } from './data/cars.js';
import { MISSIONS, missionById, missionsForMap, missionStatus, checkpointCount, checkpointsPassed, TIME_TRIAL_DISTANCE_M, TIME_TRIAL_CHECKPOINTS } from './data/missions.js';
import { ACHIEVEMENTS } from './data/achievements.js';
import { MAPS, mapById } from './data/maps.js';
import { save, persistSave, DEFAULT_SETTINGS, getSaveRecovered, takeMigrationUnlocks, ensureSaveFields, SAVE_VERSION, exportSaveJSON, importSaveJSON, wipeSaveKeys, suppressPersist, applyDeviceGraphicsDefaults } from './js/save.js';
import * as KIDS from './js/kids.js';
import { levelReward, roadPassReward, ROAD_PASS_TIERS, LEVEL_REWARDS, SEASON } from './data/progression.js';
import { SPIN_ODDS, spinOddsText } from './data/spin.js';
import { $, show, popup, showToast, launchConfetti } from './js/ui.js';
import { ICON_CAMERA, ICON_EYE, ICON_SOUND_ON, ICON_SOUND_OFF, ICON_GIFT, ICON_PIN, ICON_CLOCK, ICON_SHIELD, ICON_MAGNET, ICON_COINS, ICON_GHOST, ICON_TROPHY, ICON_LOCK, ICON_PAINT, ICON_STAR, ICON_WARN, ICON_COIN, ICON_GEM, ICON_FLAG, ICON_WEATHER, ICON_HILL, PIP_SVG, avatarSvg } from './js/icons.js';
import { t, setLanguage, getLanguage, applyI18n, i18nCoverage } from './js/i18n.js';
import { initMusic } from './js/music.js';
import { rnd, pick, hashStr, srand, fmtTime } from './js/utils.js';
import { initEffects, setAmbientVisible, ambientVisible, setAmbientStyle, setAmbientDensity, setAmbientBaseY, updateEffects, burstAt, burstActive, particleState, emitRoost, roostActive } from './js/effects.js';
import { createWeatherDirector, weatherAllowed, WEATHER_DEFS } from './js/weather.js';
import { createHillField } from './js/hills.js';
import { EVENT_DEFS, DIFFICULTY_STAGES, difficultyAt, createWorldDirector } from './js/world-events.js'; // v1.9.0 world director

// Single source of truth for the displayed build version (Settings line).
// v1.11.0 Phase 2: refreshSettings() used to overwrite it with a stale
// 'v1.9.2' literal. Bumped to 1.11.0 in Phase 6 (with package.json /
// sw.js APP_VERSION / index.html).
const APP_VERSION = '1.11.0';
const params = new URLSearchParams(location.search);
const MODE_PARAM = (params.get('mode') || '').toLowerCase(); // mission | timetrial | freedrive | endless
const MISSION_PARAM = params.get('mission') || ''; // mission id to auto-start (test hook)
const SHOT = params.get('shot') || '';            // menu | drive | street | closeup
const AUTO = params.get('auto') === '1';
const FORCE_TOUCH = params.get('touch') === '1';
const GARAGE_PARAM = params.get('garage') === '1'; // verification: open the garage on load
const SHORTCUT_PARAM = (params.get('shortcut') || '').toLowerCase(); // v1.7.0 Task E: PWA app shortcuts (manifest) — play | garage
const NO_TRAFFIC = params.get('traffic') === '0'; // verification: no traffic spawns (top-speed runs)
const WEBGL_FAIL_PARAM = params.get('webgl') === 'fail'; // verification: simulate a WebGL failure (R-48)
const PREVIEW_CAR = params.get('car') || '';       // verification: drive/preview this car without owning it (never saved)
const MAP_PARAM = (params.get('map') || '').toLowerCase(); // verification: load this map on boot (never saved)
const CAM_PARAM = (params.get('camera') || '').toLowerCase(); // verification: chase | cockpit (persisted as a setting)
const RAIN_PARAM = params.get('rain') === '1'; // verification: ask for rain on boot — the Weather Director still refuses it on maps where rain never happens (desert/snow)
const IS_TOUCH = FORCE_TOUCH || matchMedia('(pointer: coarse)').matches;
// v1.9.0: device signals gathered BEFORE the renderer or any settings UI
// reads the save, so an entry phone (itel A60s class) boots straight into
// its smooth profile instead of rendering High frames first. The decision
// itself lives in js/save.js (applyDeviceGraphicsDefaults, stamped once
// via settings.gfxProfileVersion — a manual choice is never overwritten).
const DEVICE = (() => {
  const coarsePointer = FORCE_TOUCH || matchMedia('(pointer: coarse)').matches;
  const sw = (window.screen && screen.width) || innerWidth;
  const sh = (window.screen && screen.height) || innerHeight;
  const smallScreen = Math.min(sw, sh) <= 500; // phone CSS short edge (~360-430); tablets are coarse-pointer anyway
  const deviceMemory = typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : null;
  const hardwareConcurrency = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null;
  const userAgentMobile = !!(navigator.userAgentData && navigator.userAgentData.mobile)
    || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  const lowMemory = deviceMemory !== null && deviceMemory <= 4;
  // Texture/anisotropy cap class: coarse pointer, phone-sized screen, or
  // low reported memory. Desktops (even small windows) keep full textures.
  const mobileCap = coarsePointer || smallScreen || lowMemory;
  return { coarsePointer, smallScreen, deviceMemory, hardwareConcurrency, userAgentMobile,
    lowMemory, mobileCap, dpr: devicePixelRatio || 1 };
})();
let deviceDefaultResult = null;
try {
  deviceDefaultResult = applyDeviceGraphicsDefaults(save, DEVICE);
  if (deviceDefaultResult && deviceDefaultResult.applied) {
    persistSave();
    // Toast once the HUD exists; wording via i18n when present.
    setTimeout(() => {
      const key = 'settings.mobileDefault';
      const msg = t(key);
      showToast(msg !== key ? msg
        : 'Graphics set for smooth play on this phone — change it any time in Settings.');
    }, 900);
  } else if (deviceDefaultResult) {
    persistSave(); // gfxProfileVersion stamp is durable either way
  }
} catch (e) { deviceDefaultResult = { applied: false, reason: 'error' }; }
function textureCapPx() { return DEVICE.mobileCap ? 1024 : 4096; }
function viewportSize() {
  const vv = window.visualViewport;
  return { w: Math.max(1, Math.round((vv && vv.width) || innerWidth)),
           h: Math.max(1, Math.round((vv && vv.height) || innerHeight)) };
}
function anisotropyCap() { return DEVICE.mobileCap ? 4 : 8; } // mobile 4 / Ultra (and High) 8
let difficultyPatchAdd = 0; // v1.9.0 stage patch-chance bonus (synced per frame; declared early: segment populate runs before the world section)

let currentMap = mapById(MAP_PARAM || 'city'); // boot map; save.selectedMap applied after save loads
// Audit m22: SINGLE source of truth for grip (see MAPS comment above).
const SURFACE_GRIP = { asphalt: 1.0, desertroad: 0.9, snowroad: 0.85, forestroad: 0.95, sand: 0.65, ice: 0.4, dirt: 0.72, wet: 0.82, packedSnow: 0.6 }; // packedSnow: heavy-snow fog bank grip (Weather Director)

const LANES = [-3.5, 0, 3.5];
const ROAD_HALF = 6;
const SEG_LEN = 40, SEG_COUNT = 12, WORLD_LEN = SEG_LEN * SEG_COUNT;

// ================= HILLS (v1.7.0, Task C) =================
// js/hills.js owns the deterministic road-height profile per map (city
// exactly flat). Coordinate system: s = metres along the road from the
// run start. The treadmill world scrolls toward +Z with the player at
// z = 0, so a point at screen z sits at s = hillDist - z, where
// hillDist advances with the treadmill every frame (unlike G.distance,
// which freezes on game over while the car coasts — hillDist keeps the
// baked segment geometry and the height function in agreement always).
// Segment geometry is bent ONCE at populate/recycle time from these
// functions; nothing rebuilds per frame.
let hillField = createHillField(currentMap.id, 20261212);
let hillDist = 0;      // s-coordinate of the player (z = 0)
let hillAmpScale = 1;  // __game.setHillAmplitude test hook (city stays 0)
function roadHeightAtS(s) { return hillField.heightAt(s) * hillAmpScale; }
function roadSlopeAtS(s) { return hillField.slopeAt(s) * hillAmpScale; }
function roadHeightAtZ(z) { return roadHeightAtS(hillDist - z); } // screen z -> height
function roadSlopeAtZ(z) { return roadSlopeAtS(hillDist - z); }
function segS(seg) { return hillDist - seg.position.z; } // s at segment centre
const app = document.getElementById('app');
// R-48: if WebGL cannot start, show the friendly recovery screen (defined
// in index.html) instead of a blank page, then halt the module — nothing
// below can run without a renderer. ?webgl=fail simulates the failure so
// the recovery screen can be verified headlessly.
let renderer = null;
try {
  if (WEBGL_FAIL_PARAM) throw new Error('WebGL unavailable (simulated by ?webgl=fail)');
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false }); // v1.8: stencil unused; MSAA for the composer path is set in applyGraphics()
} catch (e) {
  if (window.__showWebglFail) window.__showWebglFail(e && e.message ? String(e.message) : '');
  throw e;
}
renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); if (window.__showWebglFail) window.__showWebglFail('The graphics ran into a problem and stopped.'); });
// v1.9.0: entry phones can lose the GL context under memory pressure;
// if the browser restores it, reload once (save is durable) instead of
// leaving a dead screen. Session flag prevents a reload loop.
renderer.domElement.addEventListener('webglcontextrestored', () => {
  try {
    if (!sessionStorage.getItem('apex-gl-reloaded')) {
      sessionStorage.setItem('apex-gl-reloaded', '1');
      location.reload();
    }
  } catch (e) { /* storage unavailable: leave the recovery screen up */ }
});
renderer.setPixelRatio(Math.min(devicePixelRatio, save.settings.graphics === 'low' ? 1.4 : save.settings.graphics === 'medium' ? 1.5 : save.settings.graphics === 'ultra' ? 2 : 1.75) * (save.settings.resScale || 1)); // v1.9.0 preset cap from frame one
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.info.autoReset = false; // Phase B: frame stats are snapshotted in frame()
renderer.outputColorSpace = THREE.SRGBColorSpace; // explicit (was the r160 default)
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = currentMap.exposure;
app.appendChild(renderer.domElement);
// PMREM generator for the per-map sky environment (built by buildEnvironment()
// once the sky shader + glow texture exist, and rebuilt on every map switch).
const pmrem = new THREE.PMREMGenerator(renderer);
let envRT = null;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(currentMap.fog.color, currentMap.fog.near, currentMap.fog.far);
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 1200);
camera.position.set(0, 3.1, 7.4);
let garageCamera = null; // created in the garage section below

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
// v1.8 Phase 1 bloom retune: threshold 0.95 -> 1.0 and a tighter radius so
// only genuinely HDR sources (neon, bulbs, taillights, sun disc) bloom —
// sky/glow sprites no longer blow out into white orbs. Strength per preset
// is set in applyGraphics().
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.3, 0.35, 1.0); // v1.11: HDR-only bloom (neon/LED/sun disc), no sky/neon blow-out
composer.addPass(bloom);
composer.addPass(new OutputPass());
// v1.8 Phase 1 colour grade (display-referred, after OutputPass tonemap +
// sRGB): gentle per-map saturation/contrast/tint + vignette + 1-LSB dither.
// One fullscreen quad on Medium+ (v1.9.2: Low skips this pass and puts
// the saved fill-rate into a sharper render resolution instead).
// Values per map in GRADE below, applied in setMap();
// night deepens the vignette slightly via applyWeatherVisuals().
const gradePass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    saturation: { value: 1.05 }, contrast: { value: 1.03 },
    vignette: { value: 0.24 }, tint: { value: new THREE.Vector3(1, 1, 1) },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float saturation; uniform float contrast;
    uniform float vignette; uniform vec3 tint; varying vec2 vUv;
    void main(){
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      col = col * 0.985 + 0.015; // faint lift: shadows never crush to pure black
      col = (col - 0.5) * contrast + 0.5;
      // v1.10 filmic S-curve + split tone (cool shadows, warm highlights)
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.16); // v1.11 gentler S-curve
      float lum0 = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col += (vec3(0.012, 0.02, 0.045) * (1.0 - lum0) + vec3(0.035, 0.018, -0.01) * lum0) * 0.45; // v1.11 softer split tone
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, saturation) * tint;
      float d = distance(vUv, vec2(0.5));
      col *= 1.0 - vignette * smoothstep(0.42, 0.85, d);
      col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
});
composer.addPass(gradePass);
const GRADE = { // per-map grade identity; v1.11 pulled back from v1.10 neon saturation toward tasteful realism
  city:    { sat: 1.08, con: 1.05, vig: 0.3,  tint: [1.02, 0.98, 1.01] },
  desert:  { sat: 1.09, con: 1.04, vig: 0.2,  tint: [1.03, 1.00, 0.95] },
  snow:    { sat: 1.05, con: 1.05, vig: 0.18, tint: [0.97, 1.00, 1.04] },
  forest:  { sat: 1.1,  con: 1.05, vig: 0.24, tint: [0.98, 1.02, 0.97] },
  highway: { sat: 1.09, con: 1.04, vig: 0.19, tint: [1.00, 1.01, 0.98] },
};
// v1.11 Low realism floor: Low has no grade pass, so the grade's lift is
// baked into exposure/sun/hemi per map instead (applied in
// applyWeatherVisuals; never during a sandstorm, whose look is untouched).
const LOW_GRADE = {
  city:    { exp: 1.06, sun: 1.05, hemi: 1.08 },
  desert:  { exp: 1.05, sun: 1.04, hemi: 1.06 },
  snow:    { exp: 1.04, sun: 1.05, hemi: 1.05 },
  forest:  { exp: 1.07, sun: 1.06, hemi: 1.1 },
  highway: { exp: 1.05, sun: 1.04, hemi: 1.06 },
};
let gradeBase = GRADE.city;

// ---------- lights: sun follows the map config (colour/dir/intensity per map)
// v1.8 Phase 1: shadow frustum widened from ±40 m (distant scenery floated
// with no shadows) to a quality-scaled ±60 m High / ±50 m Medium, centred
// ahead of the car (target z=-32 in update()) so coverage reaches ~90 m
// down-road. The larger texel also softens edges naturally (PCFSoft).
// Plus a shadowless fill light from the opposite side so no face ever
// goes pitch-black; fill intensity is per map (data/maps.js `fill`).
const SUN_DIR = new THREE.Vector3(...currentMap.sun.dir).normalize();
const sun = new THREE.DirectionalLight(currentMap.sun.color, currentMap.sun.intensity);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -60; sun.shadow.camera.right = 60;
sun.shadow.camera.top = 60; sun.shadow.camera.bottom = -60;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 420;
sun.shadow.bias = -0.00015; sun.shadow.normalBias = 0.05; // v1.8: acne guard for the larger texel
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(currentMap.hemi.sky, currentMap.hemi.ground, currentMap.hemi.intensity);
scene.add(hemi);
const fill = new THREE.DirectionalLight(currentMap.hemi.sky, currentMap.fill ?? 0.3);
fill.position.set(-SUN_DIR.x * 100, 60, -SUN_DIR.z * 100);
scene.add(fill);

// ---------- canvas texture helpers ----------
function canvasTex(w, h, draw, opts = {}) {
  // v1.9.0 mobile texture cap: no canvas dimension over 1024 on coarse /
  // small / low-memory devices. The painter still draws in design coords
  // (context scaled), so layout/UVs are identical — same realistic art,
  // fewer texels. Desktop/Ultra keep full size.
  const cap = textureCapPx();
  const k = Math.min(1, cap / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d');
  if (k < 1) g.scale(k, k);
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  // Anisotropy: repeating ground textures (glancing angles) up to the
  // device cap (mobile 4, desktop/Ultra 8); signs/props/glow 4x.
  t.anisotropy = Math.min(opts.repeat ? anisotropyCap() : 4, renderer.capabilities.getMaxAnisotropy());
  if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(opts.repeat[0], opts.repeat[1]); }
  return t;
}


// ---------- v1.8 Phase 2a: shared road-surface painting ----------
// One procedural painter for every map's 12 m x 40 m road strip (512x1024,
// was 256 wide): two-tone aggregate, tar seams, repair patches, branching
// cracks, polished tyre bands, crisp worn markings and irregular edge
// drift (sand / snow / dirt tongues). The dash cycle is exactly 5 m
// (128 px, 2.5 m dash + 2.5 m gap) so dashes are continuous across the
// 40 m segment seam, and populateSegment() shifts each segment's road UV
// by a whole number of dash cycles — markings stay aligned while patches
// and cracks land in a different place every segment (no 40 m repeat).
const ROAD_PX_X = 512 / 12; // px per metre across the 12 m strip
function roadX(m) { return (m + 6) * ROAD_PX_X; } // road metres -> canvas x
function paintAggregate(g, w, h, dark, light, n = 34000) {
  for (let i = 0; i < n; i++) {
    const v = Math.random();
    g.fillStyle = v < 0.55 ? dark : light;
    g.globalAlpha = 0.05 + Math.random() * 0.17; // v1.10 finer, calmer asphalt grain
    const sz = Math.random() < 0.85 ? 1.2 : 2.2;
    g.fillRect(Math.random() * w, Math.random() * h, sz, sz);
  }
  g.globalAlpha = 1;
}
function paintRoadWear(g, w, h, opts = {}) {
  // large tonal blotches (sun-faded / damp areas) so the strip is never flat
  for (let i = 0; i < 16; i++) {
    const x = Math.random() * w, y = Math.random() * h, r = rnd(50, 150);
    const gr = g.createRadialGradient(x, y, 4, x, y, r);
    const tone = Math.random() < 0.5 ? '0,0,0' : '255,250,240';
    gr.addColorStop(0, `rgba(${tone},${rnd(0.025, 0.065)})`); gr.addColorStop(1, `rgba(${tone},0)`);
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // repair patches: feathered dark rectangles with a tarred edge
  const patches = opts.patches ?? 6;
  for (let i = 0; i < patches; i++) {
    const px = rnd(24, w - 150), py = Math.random() * h, pw = rnd(70, 140), ph = rnd(50, 120);
    const pg = g.createRadialGradient(px + pw / 2, py + ph / 2, 6, px + pw / 2, py + ph / 2, pw * 0.72);
    pg.addColorStop(0, 'rgba(10,9,8,.5)'); pg.addColorStop(1, 'rgba(10,9,8,0)');
    g.fillStyle = pg; g.fillRect(px - 14, py - 14, pw + 28, ph + 28);
    g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 3; g.strokeRect(px, py, pw, ph);
    g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1; g.strokeRect(px + 3, py + 3, pw - 6, ph - 6);
  }
  // tar seams: long wandering sealed cracks running with the road
  g.lineCap = 'round';
  for (let i = 0; i < (opts.seams ?? 3); i++) {
    let x = rnd(40, w - 40);
    g.strokeStyle = 'rgba(8,7,6,.5)'; g.lineWidth = rnd(3, 5);
    g.beginPath(); g.moveTo(x, -10);
    for (let y = 0; y <= h + 40; y += 64) { x += rnd(-16, 16); g.lineTo(x, y); }
    g.stroke();
  }
  // branching hairline cracks
  g.strokeStyle = 'rgba(0,0,0,.38)'; g.lineWidth = 1.4;
  for (let i = 0; i < (opts.cracks ?? 14); i++) {
    let x = Math.random() * w, y = Math.random() * h;
    g.beginPath(); g.moveTo(x, y);
    for (let j = 0; j < 6; j++) { x += rnd(-26, 26); y += rnd(10, 44); g.lineTo(x, y); }
    g.stroke();
    if (Math.random() < 0.6) { // one branch off the main crack
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-40, 40), y + rnd(8, 30)); g.stroke();
    }
  }
  // potholes: dark crumbled bowl, pale rim, cracks radiating out
  for (let i = 0; i < (opts.potholes ?? 3); i++) {
    const px = rnd(50, w - 50), py = Math.random() * h, pr = rnd(13, 26);
    g.fillStyle = 'rgba(8,7,6,.72)';
    g.beginPath(); g.ellipse(px, py, pr, pr * 0.72, rnd(0, 3), 0, 7); g.fill();
    g.strokeStyle = 'rgba(190,175,150,.4)'; g.lineWidth = 2.5;
    g.beginPath(); g.ellipse(px, py + 2, pr, pr * 0.72, 0, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1.3;
    for (let k = 0; k < 5; k++) {
      const a = rnd(0, Math.PI * 2);
      g.beginPath(); g.moveTo(px + Math.cos(a) * pr, py + Math.sin(a) * pr * 0.7);
      g.lineTo(px + Math.cos(a) * pr * rnd(1.5, 2.2), py + Math.sin(a) * pr * rnd(1.1, 1.7)); g.stroke();
    }
  }
  // transverse expansion joints across the strip
  g.fillStyle = 'rgba(0,0,0,.4)';
  for (let y = 170; y < h; y += 341) g.fillRect(0, y + rnd(-8, 8), w, 3);
  g.fillStyle = 'rgba(255,250,240,.07)';
  for (let y = 173; y < h; y += 341) g.fillRect(0, y, w, 2);
  // oil stains in the lane centres
  for (let i = 0; i < 8; i++) {
    g.fillStyle = 'rgba(6,6,8,.26)';
    g.beginPath();
    g.ellipse(roadX(pick([-3.5, 0, 3.5])) + rnd(-24, 24), Math.random() * h, rnd(14, 40), rnd(9, 22), rnd(0, 3), 0, 7);
    g.fill();
  }
  // polished tyre bands (two per lane) — darker and smoother-looking
  for (const lane of [-3.5, 0, 3.5]) for (const off of [-0.8, 0.8]) {
    const cx = roadX(lane + off);
    const gr = g.createLinearGradient(cx - 26, 0, cx + 26, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(.5, opts.tracks || 'rgba(0,0,0,.24)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(cx - 26, 0, 52, h);
  }
  // edge wear: the outer 0.5 m crumbles darker
  for (const [x0, dir] of [[0, 1], [w, -1]]) {
    const gr = g.createLinearGradient(x0, 0, x0 + dir * 34, 0);
    gr.addColorStop(0, 'rgba(0,0,0,.34)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(Math.min(x0, x0 + dir * 34), 0, 34, h);
  }
}
function paintMarkings(g, w, h, opts = {}) {
  const dashCol = opts.dash || '#f2f0e8';
  const worn = (x, y, mw, mh, col) => {
    g.fillStyle = col; g.fillRect(x, y, mw, mh);
    // paint wear: aggregate shows through the marking
    g.fillStyle = 'rgba(30,28,26,.35)';
    for (let i = 0; i < mh / 3; i++) g.fillRect(x + Math.random() * mw, y + Math.random() * mh, 2, 2);
  };
  // lane dashes at the two lane boundaries (x = +/-1.75 m), 5 m cycle
  for (const m of [-1.75, 1.75]) for (let y = 0; y < h; y += 128)
    worn(roadX(m) - 3.2, y, 6.4, 64, dashCol);
  // centre treatment per map
  if (opts.centre === 'yellow') { // double yellow (desert / snow / forest)
    worn(roadX(-0.19) - 3, 0, 6, h, opts.centreCol || '#e0aa1e');
    worn(roadX(0.19) - 3, 0, 6, h, opts.centreCol || '#e0aa1e');
  } else if (opts.centre === 'motorway') {
    // Highway: no yellow — reflective studs (cat's eyes) between the dashes
    for (const m of [-1.75, 1.75]) for (let y = 96; y < h; y += 128) {
      g.fillStyle = '#dfe6ea'; g.beginPath(); g.arc(roadX(m), y, 4.5, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(roadX(m) - 1, y - 1, 1.8, 0, 7); g.fill();
    }
  }
  // solid edge lines (x = +/-5.55 m)
  worn(roadX(-5.55) - 3.2, 0, 6.4, h, opts.edgeLine || 'rgba(242,240,232,.92)');
  worn(roadX(5.55) - 3.2, 0, 6.4, h, opts.edgeLine || 'rgba(242,240,232,.92)');
  if (opts.rumble) { // grooved rumble strip just inside the edge line
    g.fillStyle = 'rgba(0,0,0,.4)';
    for (const m of [-5.9, 5.9]) for (let y = 6; y < h; y += 26)
      g.fillRect(roadX(m) - 5, y, 10, 7);
  }
}
function paintEdgeDrift(g, w, h, col, shadowCol, reach = 46) {
  // Irregular tongues of sand / snow / dirt blown or ploughed onto the
  // asphalt edges — overlapping ellipses of varying reach, denser right
  // at the edge, so the road melts into its shoulder instead of ending
  // at a hard painted line.
  for (const side of [0, 1]) {
    const edgeX = side === 0 ? 0 : w, dir = side === 0 ? 1 : -1;
    const gr = g.createLinearGradient(edgeX, 0, edgeX + dir * reach, 0);
    gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.6;
    g.fillStyle = gr; g.fillRect(Math.min(edgeX, edgeX + dir * reach), 0, reach, h);
    // long soft tongues running WITH the road (wind/plough direction),
    // low alpha and overlapping — never distinct pale ellipses
    for (let i = 0; i < 150; i++) {
      const d = Math.pow(Math.random(), 1.8) * reach * 1.45; // hug the edge
      const x = edgeX + dir * d, y = Math.random() * h;
      g.fillStyle = Math.random() < 0.22 && shadowCol ? shadowCol : col;
      g.globalAlpha = rnd(0.14, 0.42);
      g.beginPath(); g.ellipse(x, y, rnd(5, 17), rnd(18, 52), rnd(-0.12, 0.12), 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }
}

// Asphalt strip: 12 m wide x 40 m long, double yellow centre, white dashes, tyre wear.
// Phase D: richer wear — patches, manhole covers, drain grates, oil stains —
// plus a slightly lighter base so the road stays readable in the sunset.
const asphaltTex = canvasTex(512, 1024, (g, w, h) => {
  g.fillStyle = '#3e3833'; g.fillRect(0, 0, w, h); // v1.10 deeper dusk asphalt, neon reflections carry it
  paintAggregate(g, w, h, '#1d1a17', '#96887a');
  paintRoadWear(g, w, h, { patches: 6, seams: 3, cracks: 14 });
  // manhole covers (dark ring + slots) — between the lanes, never on a dash
  for (const [mx, my] of [[256, 190], [176, 640], [336, 880]]) {
    g.fillStyle = '#26221f'; g.beginPath(); g.arc(mx, my, 24, 0, 7); g.fill();
    g.strokeStyle = 'rgba(175,168,155,.6)'; g.lineWidth = 3; g.beginPath(); g.arc(mx, my, 20, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 3;
    for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(mx - 13, my + k * 9); g.lineTo(mx + 13, my + k * 9); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,.10)'; g.beginPath(); g.arc(mx - 7, my - 8, 6, 0, 7); g.fill();
  }
  // drain grates along both edges
  for (const gx of [26, w - 26]) for (const gy of [120, 420, 760]) {
    g.fillStyle = '#1c1a18'; g.fillRect(gx - 15, gy, 30, 44);
    g.strokeStyle = 'rgba(160,152,140,.55)'; g.lineWidth = 2;
    for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(gx - 12, gy + 5 + k * 9); g.lineTo(gx + 12, gy + 5 + k * 9); g.stroke(); }
  }
  // gutter channels along both curbs + a tarred utility trench
  for (const gx of [0, w - 22]) {
    g.fillStyle = 'rgba(18,16,14,.42)'; g.fillRect(gx, 0, 22, h);
    g.fillStyle = 'rgba(255,246,224,.10)'; g.fillRect(gx === 0 ? 22 : w - 24, 0, 2, h);
  }
  g.strokeStyle = 'rgba(10,9,8,.6)'; g.lineWidth = 4;
  g.strokeRect(roadX(-4.6), 470, 52, 210);
  g.fillStyle = 'rgba(12,11,10,.28)'; g.fillRect(roadX(-4.6), 470, 52, 210);
  paintMarkings(g, w, h, {});
});
asphaltTex.wrapT = THREE.RepeatWrapping; // per-segment UV shift (populateSegment)
asphaltTex.anisotropy = Math.min(anisotropyCap(), renderer.capabilities.getMaxAnisotropy()); // v1.8 Phase 7: glancing-angle road

// Sidewalk (v1.8 Phase 2b): warm concrete slabs with a tactile paving
// strip + drainage channel at the curb edge (u=0 is the road edge on
// both sides — left shoulder UVs are flipped in makeSegment), utility
// covers, stains and cracks. Tile is 4 m x 6.67 m (repeat [1,6]).
const sidewalkTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#b8a58c'; g.fillRect(0, 0, w, h);
  for (let ty = 0; ty < h; ty += 64) for (let tx = 0; tx < w; tx += 86) {
    const v = rnd(-13, 13);
    g.fillStyle = v > 0 ? `rgba(255,242,214,${v / 200})` : `rgba(64,48,34,${-v / 150})`;
    g.fillRect(tx, ty, 86, 64);
  }
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(70,54,38,${Math.random() * 0.16})` : `rgba(255,246,224,${Math.random() * 0.14})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
  for (let i = 0; i < 8; i++) { // stains
    g.fillStyle = 'rgba(74,58,42,.16)';
    g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(10, 30), rnd(6, 16), rnd(0, 3), 0, 7); g.fill();
  }
  // utility cover (drawn once per tile, offset so it does not grid up)
  g.fillStyle = '#6a6258'; g.beginPath(); g.arc(178, 92, 21, 0, 7); g.fill();
  g.strokeStyle = 'rgba(30,26,22,.7)'; g.lineWidth = 3; g.stroke();
  g.strokeStyle = 'rgba(220,212,196,.5)'; g.lineWidth = 2;
  g.beginPath(); g.arc(178, 92, 14, 0, 7); g.stroke();
  g.beginPath(); g.moveTo(164, 92); g.lineTo(192, 92); g.stroke();
  // slab joints
  g.strokeStyle = 'rgba(74,56,40,.55)'; g.lineWidth = 3;
  for (let y = 0; y <= h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  for (let x = 0; x <= w; x += 86) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  g.strokeStyle = 'rgba(255,246,224,.28)'; g.lineWidth = 1;
  for (let y = 2; y <= h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  // cracks
  g.strokeStyle = 'rgba(40,30,22,.45)'; g.lineWidth = 1.4;
  for (let i = 0; i < 4; i++) {
    g.beginPath(); let x = rnd(50, w), y = Math.random() * h;
    g.moveTo(x, y);
    for (let j = 0; j < 5; j++) { x += rnd(-16, 16); y += rnd(6, 18); g.lineTo(x, y); }
    g.stroke();
  }
  // drainage channel + tactile paving strip at the curb edge
  g.fillStyle = 'rgba(58,46,36,.5)'; g.fillRect(30, 0, 9, h);
  g.fillStyle = 'rgba(255,246,224,.22)'; g.fillRect(39, 0, 2, h);
  g.fillStyle = '#c9a24a'; g.fillRect(0, 0, 30, h);
  g.fillStyle = 'rgba(90,66,20,.55)';
  for (let y = 7; y < h; y += 15) for (const x of [8, 21]) {
    g.beginPath(); g.arc(x, y, 3.4, 0, 7); g.fill();
  }
  g.fillStyle = 'rgba(255,240,200,.35)'; g.fillRect(0, 0, 3, h);
  // building-side shade so the walk melts into the shopfronts
  const gr = g.createLinearGradient(w - 46, 0, w, 0);
  gr.addColorStop(0, 'rgba(50,34,40,0)'); gr.addColorStop(1, 'rgba(50,34,40,.4)');
  g.fillStyle = gr; g.fillRect(w - 46, 0, 46, h);
}, { repeat: [1, 6] });

// Audit C11: forest dirt shoulder — the old shoulder was one flat brown
// plane (sidewalkMat with map=null, colour 0x6a5238), so it read as a wide
// painted band next to the green forest. A real dirt texture: the same
// brown base, but with dark/light soil speckles, leaf litter, small stones
// and soft patch blotches, so it reads as a dirt verge. Forest only —
// desert uses the identical construction in sand colour and reads
// naturally, so desert is untouched.
const dirtShoulderTex = canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = '#6a5238'; g.fillRect(0, 0, w, h);
  // soft patch blotches (darker damp soil / lighter dry dust) — large and
  // high-contrast enough to read at a glancing angle, where the plane is
  // heavily foreshortened and fine speckle vanishes
  for (let i = 0; i < 30; i++) {
    const light = Math.random() < 0.5;
    g.fillStyle = light ? `rgba(195,165,120,${0.22 + Math.random() * 0.18})` : `rgba(38,24,12,${0.25 + Math.random() * 0.2})`;
    g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(12, 46), rnd(8, 26), rnd(0, 3), 0, 7); g.fill();
  }
  // soil speckle
  for (let i = 0; i < 3200; i++) {
    const v = Math.random();
    g.fillStyle = v < 0.45 ? `rgba(45,30,16,${0.3 + Math.random() * 0.35})` : v < 0.85 ? `rgba(155,122,82,${0.3 + Math.random() * 0.35})` : `rgba(215,190,145,${0.35 + Math.random() * 0.3})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
  // leaf litter flecks (forest floor bleeds onto the verge)
  for (let i = 0; i < 260; i++) {
    g.fillStyle = Math.random() < 0.6 ? `rgba(120,110,40,${0.25 + Math.random() * 0.3})` : `rgba(90,120,50,${0.25 + Math.random() * 0.3})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 1 + Math.random() * 2);
  }
  // small stones
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(200,195,180,${0.3 + Math.random() * 0.3})`;
    g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 0, 7); g.fill();
  }
  // faint wheel-worn ruts along the length (darker, near the road edge)
  for (const cx of [14, 30]) {
    const gr = g.createLinearGradient(cx - 12, 0, cx + 12, 0);
    gr.addColorStop(0, 'rgba(40,28,14,0)'); gr.addColorStop(.5, 'rgba(40,28,14,.20)'); gr.addColorStop(1, 'rgba(40,28,14,0)');
    g.fillStyle = gr; g.fillRect(cx - 12, 0, 24, h);
  }
  // v1.8 Phase 2a: grass fringe creeping in from the terrain edge (u=1 —
  // shoulder UVs are flipped on the left in makeSegment so u=0 is always
  // the road edge), so the dirt verge melts into the forest floor.
  const fringe = g.createLinearGradient(w - 44, 0, w, 0);
  fringe.addColorStop(0, 'rgba(74,122,53,0)'); fringe.addColorStop(1, 'rgba(74,122,53,.85)');
  g.fillStyle = fringe; g.fillRect(w - 44, 0, 44, h);
  for (let i = 0; i < 700; i++) {
    const x = w - Math.pow(Math.random(), 1.6) * 52, y = Math.random() * h;
    g.strokeStyle = `rgba(${40 + Math.random() * 40 | 0},${110 + Math.random() * 60 | 0},40,.6)`;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-2, 2), y - rnd(3, 7)); g.stroke();
  }
}, { repeat: [1, 6] });


// v1.8 Phase 2a: textured shoulders for every nature map (desert/snow/
// highway were flat colour planes). The shoulder UVs are flipped on the
// left side in makeSegment() so u=0 is always the road edge: each texture
// is painted road-edge-first (drift/scrape/rumble at x=0) melting into
// terrain at x=w. Repeat [1,6] along the 40 m segment, as before.
function shoulderTexture(paint) {
  return canvasTex(256, 256, paint, { repeat: [1, 6] });
}
const sandShoulderTex = shoulderTexture((g, w, h) => {
  g.fillStyle = '#c9975a'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) { // tonal patches
    g.fillStyle = Math.random() < 0.5 ? 'rgba(240,200,140,.25)' : 'rgba(175,125,70,.25)';
    g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(20, 60), rnd(10, 26), rnd(0, 3), 0, 7); g.fill();
  }
  // wind ripples running across the shoulder
  g.lineWidth = 2;
  for (let i = 0; i < 34; i++) {
    const y = Math.random() * h;
    g.strokeStyle = Math.random() < 0.5 ? 'rgba(150,105,55,.35)' : 'rgba(245,215,160,.4)';
    g.beginPath(); g.moveTo(0, y);
    g.bezierCurveTo(w * 0.3, y + rnd(-7, 7), w * 0.7, y + rnd(-7, 7), w, y + rnd(-5, 5)); g.stroke();
  }
  for (let i = 0; i < 2600; i++) { // sand grain + pebbles
    g.fillStyle = Math.random() < 0.8 ? `rgba(190,145,85,${rnd(0.2, 0.5)})` : `rgba(120,95,70,${rnd(0.3, 0.6)})`;
    g.fillRect(Math.random() * w, Math.random() * h, rnd(1, 3), rnd(1, 3));
  }
  // darker compacted strip where tyres stray off the asphalt
  const gr = g.createLinearGradient(0, 0, 70, 0);
  gr.addColorStop(0, 'rgba(120,85,45,.45)'); gr.addColorStop(1, 'rgba(120,85,45,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 70, h);
});
const snowShoulderTex = shoulderTexture((g, w, h) => {
  g.fillStyle = '#e9eff6'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 30; i++) { // drift shading (blue-grey hollows)
    g.fillStyle = Math.random() < 0.6 ? 'rgba(165,190,220,.22)' : 'rgba(255,255,255,.5)';
    g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(18, 58), rnd(8, 22), rnd(0, 3), 0, 7); g.fill();
  }
  // plough scrape: grey slush streaks along the road edge
  for (let i = 0; i < 46; i++) {
    g.strokeStyle = `rgba(130,150,175,${rnd(0.25, 0.55)})`; g.lineWidth = rnd(2, 5);
    const x = rnd(2, 64), y = Math.random() * h;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-6, 6), y + rnd(30, 90)); g.stroke();
  }
  for (let i = 0; i < 1600; i++) { // sparkle glints
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.95)' : 'rgba(180,210,245,.8)';
    g.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6);
  }
  const gr = g.createLinearGradient(0, 0, 56, 0);
  gr.addColorStop(0, 'rgba(120,140,170,.35)'); gr.addColorStop(1, 'rgba(120,140,170,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 56, h);
});
const grassShoulderTex = shoulderTexture((g, w, h) => {
  g.fillStyle = '#5d8a3c'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 30; i++) { // pasture mottling + dry patches
    g.fillStyle = pick(['rgba(70,120,45,.35)', 'rgba(115,165,70,.3)', 'rgba(160,150,80,.22)']);
    g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(16, 54), rnd(8, 24), rnd(0, 3), 0, 7); g.fill();
  }
  for (let i = 0; i < 2400; i++) { // grass blades
    g.strokeStyle = `rgba(${30 + Math.random() * 50 | 0},${100 + Math.random() * 70 | 0},${30 + Math.random() * 30 | 0},.55)`;
    const x = Math.random() * w, y = Math.random() * h;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-2, 2), y - rnd(3, 7)); g.stroke();
  }
  // gravel hard-shoulder strip at the road edge + rumble grooves
  g.fillStyle = '#7a7d80'; g.fillRect(0, 0, 52, h);
  for (let i = 0; i < 1500; i++) {
    const v = 90 + Math.random() * 80;
    g.fillStyle = `rgba(${v | 0},${v | 0},${v + 4 | 0},.7)`;
    g.fillRect(Math.random() * 52, Math.random() * h, 2, 2);
  }
  g.fillStyle = 'rgba(30,30,32,.55)';
  for (let y = 4; y < h; y += 21) g.fillRect(8, y, 36, 6); // rumble grooves
  const gr = g.createLinearGradient(44, 0, 96, 0); // gravel melts into grass
  gr.addColorStop(0, 'rgba(110,112,105,.8)'); gr.addColorStop(1, 'rgba(110,112,105,0)');
  g.fillStyle = gr; g.fillRect(44, 0, 52, h);
});
const SHOULDER_TEX = { city: sidewalkTex, desert: sandShoulderTex, snow: snowShoulderTex, forest: dirtShoulderTex, highway: grassShoulderTex };

// Curb (v1.8 Phase 2b): concrete segments with joints, a worn painted
// top edge alternating white/amber blocks, stains. Repeats along the
// curb length (BoxGeometry long faces run U along the length).
const curbTex = canvasTex(256, 32, (g, w, h) => {
  g.fillStyle = '#97836c'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(60,45,30,${Math.random() * 0.22})` : `rgba(255,246,224,${Math.random() * 0.16})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
  // painted top edge: alternating worn white / amber blocks
  for (let x = 0; x < w; x += 64) {
    g.fillStyle = (x / 64) % 2 ? 'rgba(232,184,30,.75)' : 'rgba(242,240,232,.8)';
    g.fillRect(x, 0, 64, 7);
    g.fillStyle = 'rgba(70,54,38,.5)';
    for (let i = 0; i < 26; i++) g.fillRect(x + Math.random() * 64, Math.random() * 7, 3, 2);
  }
  g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, h - 6, w, 6); // road-side grime
  g.fillStyle = 'rgba(40,30,22,.65)'; // segment joints
  for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 3, h);
}, { repeat: [10, 1] });

// Art-deco facades: pastel base, pilasters, window rows (some warm-lit), shopfront, roof cap.
const PALETTES = [
  { base: '#a8d8c8', trim: '#5f9d8a', win: '#2c3e50', acc: '#e85d75' },  // mint
  { base: '#f2c9a0', trim: '#c98d54', win: '#3a2f2a', acc: '#2e8b8b' },  // peach
  { base: '#f6e7c8', trim: '#c9a86a', win: '#33414f', acc: '#c23a4a' },  // cream
  { base: '#f2b8c6', trim: '#c97e96', win: '#2f3542', acc: '#2e7d6b' },  // pink
  { base: '#a9c8e8', trim: '#6d93bd', win: '#26303c', acc: '#e8853a' },  // aqua blue
  { base: '#d8b8e0', trim: '#a67fb5', win: '#2e2a38', acc: '#3a9ad9' },  // lilac
];
// Deterministic per-key RNG so a facade variant always looks the same
// wherever it is rolled (no two adjacent buildings share a key — see populateCity).
// Original shop names only — no copied brands.
const SHOP_NAMES = ['PALM GROVE CAFE', 'OCEAN VIEW HOTEL', 'SUNSET CINEMA', 'CORAL BOOKS',
  'STARLIGHT ARCADE', 'TIDE & SAND SURF', 'MANGO JUICE BAR', 'STARLIGHT MOTEL',
  'PALM COURT BAKERY', 'SUNSET RECORDS', 'CORAL CARS', 'NEON PIZZA',
  'APEX TOY SHOP', 'SUNSET ICE CREAM', 'CORAL AQUARIUM', 'PALM MINI GOLF'];

// Art-deco facades (Phase D): pilasters + cornices, varied window shapes
// (arched top floor, tall shop glass, balconies, AC units), a real shopfront
// with a readable sign band + door + awning, and a stepped parapet roofline.
const facadeCache = new Map();
// Task F: drawing split from texture creation so the facade ATLAS
// (below) can render all 90 variants into one canvas without creating
// 90 GPU textures / retaining 90 canvases.
// v1.8 Phase 2b: richer facades. Three architectural styles by variant
// (0 art-deco arched + pilasters, 1 modern banded glass, 2 classic
// shutters + flower boxes), four window states (warm-lit, cool-lit,
// sunset-reflecting, dark) with curtains/blinds, a taller ground-floor
// shopfront (interior shelves, hanging lamps, OPEN door) and stucco
// grain / streaks / base AO. When `eg` is given, the same pass paints
// the emissive layer (lit windows + shop glass + sign letters on
// black) so window glow can follow the day/night cycle through the
// atlas material's emissiveIntensity — no extra draw calls.
function drawFacade(g, w, h, paletteIdx, floors, variant = 0, eg = null) {
  const key = paletteIdx + ':' + floors + ':' + variant;
  const P = PALETTES[paletteIdx % PALETTES.length];
  const R = srand(hashStr(key));
  const shop = SHOP_NAMES[(R() * SHOP_NAMES.length) | 0];
  const awningStyle = variant % 3; // 0 striped, 1 solid, 2 scalloped
  g.fillStyle = P.base; g.fillRect(0, 0, w, h);
  // stucco grain + large soft tonal patches
  for (let i = 0; i < 26; i++) {
    g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,.06)' : 'rgba(60,40,30,.06)';
    g.beginPath(); g.ellipse(R() * w, R() * h, 30 + R() * 90, 16 + R() * 44, R() * 3, 0, 7); g.fill();
  }
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,.10)' : 'rgba(50,35,25,.10)';
    g.fillRect(R() * w, R() * h, 2, 2);
  }
  // subtle vertical shading (edges fall away)
  const vg = g.createLinearGradient(0, 0, w, 0);
  vg.addColorStop(0, 'rgba(0,0,0,.20)'); vg.addColorStop(.12, 'rgba(0,0,0,0)');
  vg.addColorStop(.88, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.20)');
  g.fillStyle = vg; g.fillRect(0, 0, w, h);
  if (variant === 0) { // art-deco pilasters with capitals
    g.fillStyle = P.trim;
    for (let x = 8; x < w; x += 84) {
      g.fillRect(x, 0, 9, h - 92);
      g.fillRect(x - 3, 14, 15, 7);
      g.fillStyle = 'rgba(255,255,255,.20)'; g.fillRect(x + 1, 0, 2, h - 92);
      g.fillStyle = P.trim;
    }
  }
  // roofline: stepped parapet (deco), slab cap (modern), dentil cornice (classic)
  if (variant === 0) {
    g.fillStyle = P.trim;
    g.fillRect(w / 2 - 90, 0, 180, 16); g.fillRect(w / 2 - 55, 0, 110, 30); g.fillRect(w / 2 - 22, 0, 44, 44);
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(w / 2 - 90, 14, 180, 2);
    g.fillStyle = P.acc; g.beginPath(); g.arc(w / 2, 12, 6, 0, 7); g.fill(); // deco medallion
  } else if (variant === 1) {
    g.fillStyle = P.trim; g.fillRect(0, 0, w, 14);
    g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(0, 14, w, 3);
    g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(0, 17, w, 5);
  } else {
    g.fillStyle = P.trim; g.fillRect(0, 0, w, 12);
    for (let x = 6; x < w; x += 22) g.fillRect(x, 12, 10, 8); // dentils
    g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(0, 20, w, 2);
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 22, w, 4);
  }
  // window rows
  const floorH = 96, cols = 6;
  for (let f = 0; f < floors; f++) {
    const y0 = 30 + f * floorH;
    // floor banding: alternate tint + cornice/band above each floor
    if (f % 2 === 1) { g.fillStyle = 'rgba(70,45,35,.07)'; g.fillRect(0, y0 - 16, w, floorH); }
    if (variant === 1) { // modern: deep horizontal slab band
      g.fillStyle = P.trim; g.fillRect(0, y0 - 18, w, 12);
      g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, y0 - 18, w, 2);
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, y0 - 6, w, 4);
    } else {
      g.fillStyle = P.trim; g.fillRect(0, y0 - 12, w, 5);
      g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0, y0 - 7, w, 2);
    }
    const topFloor = f === floors - 1;
    for (let c = 0; c < cols; c++) {
      const ww = variant === 1 ? 60 : 50, wh = topFloor && variant === 0 ? 60 : 56;
      const x0 = 22 + c * 80 + (variant === 1 ? -4 : 0), y = y0;
      const roll = R();
      const state = roll < 0.36 ? 'warm' : roll < 0.46 ? 'cool' : roll < 0.68 ? 'sunset' : 'dark';
      const balcony = !topFloor && f > 0 && R() < 0.3;
      const ac = !balcony && R() < 0.32;
      const curtain = R() < 0.45, blinds = !curtain && R() < 0.3;
      // frame + sill shadow + top reveal (window sits IN the wall)
      g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x0 - 4, y + wh + 4, ww + 8, 5);
      g.fillStyle = 'rgba(0,0,0,.34)'; g.fillRect(x0 - 4, y - 7, ww + 8, 4);
      g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(x0 - 4, y + wh + 4, ww + 8, 2);
      g.fillStyle = P.trim; g.fillRect(x0 - 4, y - 4, ww + 8, wh + 8);
      const glass = (ctx, style) => {
        ctx.fillStyle = style;
        if (topFloor && variant === 0) {
          ctx.beginPath(); ctx.moveTo(x0, y + wh); ctx.lineTo(x0, y + 15);
          ctx.arc(x0 + ww / 2, y + 15, ww / 2, Math.PI, 0); ctx.lineTo(x0 + ww, y + wh); ctx.closePath(); ctx.fill();
        } else ctx.fillRect(x0, y, ww, wh);
      };
      if (state === 'warm' || state === 'cool') {
        const warm = state === 'warm';
        const gr = g.createLinearGradient(0, y, 0, y + wh);
        gr.addColorStop(0, warm ? '#ffedbe' : '#d8ecff');
        gr.addColorStop(1, warm ? '#eda452' : '#7fb2d9');
        glass(g, gr);
        if (eg) glass(eg, warm ? '#c07a2e' : '#4a6a8a');
        // interior hint: lamp dot + picture frame silhouette
        g.fillStyle = 'rgba(120,70,20,.55)';
        g.beginPath(); g.arc(x0 + ww * (0.3 + R() * 0.4), y + wh * 0.32, 4, 0, 7); g.fill();
        g.fillRect(x0 + 6, y + wh * 0.55, ww * 0.34, wh * 0.3);
      } else if (state === 'sunset') { // sky reflection: pink-to-amber gradient + diagonal sheen
        const gr = g.createLinearGradient(x0, y, x0 + ww, y + wh);
        gr.addColorStop(0, '#f9c784'); gr.addColorStop(0.5, '#e87a9a'); gr.addColorStop(1, '#6a4a8a');
        glass(g, gr);
        g.fillStyle = 'rgba(255,255,255,.28)';
        g.beginPath(); g.moveTo(x0 + ww * 0.15, y + wh); g.lineTo(x0 + ww * 0.55, y);
        g.lineTo(x0 + ww * 0.8, y); g.lineTo(x0 + ww * 0.4, y + wh); g.closePath(); g.fill();
      } else {
        const gr = g.createLinearGradient(0, y, 0, y + wh);
        gr.addColorStop(0, P.win); gr.addColorStop(1, '#161c26');
        glass(g, gr);
        g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(x0, y, ww, 9); g.fillRect(x0, y, 8, wh);
        g.fillStyle = 'rgba(200,220,240,.16)'; // sky reflection diagonal
        g.beginPath(); g.moveTo(x0 + ww * 0.1, y + wh); g.lineTo(x0 + ww * 0.5, y);
        g.lineTo(x0 + ww * 0.72, y); g.lineTo(x0 + ww * 0.32, y + wh); g.closePath(); g.fill();
      }
      if (curtain) { // half-drawn curtain, one side
        g.fillStyle = state === 'warm' ? 'rgba(255,246,224,.85)' : 'rgba(232,226,214,.55)';
        const cw = ww * (0.3 + R() * 0.25);
        if (R() < 0.5) g.fillRect(x0, y, cw, wh); else g.fillRect(x0 + ww - cw, y, cw, wh);
        g.fillStyle = 'rgba(0,0,0,.12)';
        for (let lx = 4; lx < cw; lx += 7) g.fillRect(x0 + lx, y, 2, wh);
      } else if (blinds) {
        g.fillStyle = 'rgba(240,238,230,.5)';
        for (let ly = y + 4; ly < y + wh * 0.6; ly += 7) g.fillRect(x0 + 2, ly, ww - 4, 3);
      }
      // mullions
      g.strokeStyle = 'rgba(20,16,12,.45)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x0 + ww / 2, y); g.lineTo(x0 + ww / 2, y + wh); g.stroke();
      if (variant !== 1) { g.beginPath(); g.moveTo(x0, y + wh / 2); g.lineTo(x0 + ww, y + wh / 2); g.stroke(); }
      if (variant === 2) { // classic shutters
        g.fillStyle = P.acc;
        g.fillRect(x0 - 16, y, 11, wh); g.fillRect(x0 + ww + 5, y, 11, wh);
        g.fillStyle = 'rgba(0,0,0,.25)';
        for (let ly = y + 6; ly < y + wh - 4; ly += 8) { g.fillRect(x0 - 15, ly, 9, 2); g.fillRect(x0 + ww + 6, ly, 9, 2); }
      }
      // weather streak under the sill
      g.fillStyle = 'rgba(60,45,35,.14)'; g.fillRect(x0 + 4, y + wh + 9, ww - 8, 12);
      if (balcony) {
        g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x0 - 9, y + wh + 6, ww + 18, 6);
        g.fillStyle = P.trim; g.fillRect(x0 - 9, y + wh + 4, ww + 18, 5);
        if (variant === 1) { // glass balcony front
          g.fillStyle = 'rgba(170,220,240,.5)'; g.fillRect(x0 - 9, y + wh + 9, ww + 18, 16);
          g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x0 - 9, y + wh + 9, ww + 18, 2);
        } else {
          g.strokeStyle = 'rgba(20,16,12,.85)'; g.lineWidth = 2;
          for (let bx = x0 - 7; bx <= x0 + ww + 7; bx += 9) {
            g.beginPath(); g.moveTo(bx, y + wh + 9); g.lineTo(bx, y + wh + 24); g.stroke();
          }
          g.beginPath(); g.moveTo(x0 - 9, y + wh + 24); g.lineTo(x0 + ww + 9, y + wh + 24); g.stroke();
          // flower box on the rail
          g.fillStyle = '#6a4a2e'; g.fillRect(x0 - 4, y + wh + 20, ww + 8, 7);
          for (let fx = x0; fx < x0 + ww; fx += 9) {
            g.fillStyle = ['#e85d75', '#ffc400', '#ff8c5a', '#7dff9a'][(R() * 4) | 0];
            g.beginPath(); g.arc(fx + 3, y + wh + 19, 3.4, 0, 7); g.fill();
          }
        }
      }
      if (ac) { // AC unit under the window
        g.fillStyle = '#9aa0a4'; g.fillRect(x0 + 8, y + wh + 8, 34, 15);
        g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x0 + 8, y + wh + 8, 34, 3);
        g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x0 + 10, y + wh + 14); g.lineTo(x0 + 40, y + wh + 14); g.stroke();
        g.beginPath(); g.moveTo(x0 + 10, y + wh + 19); g.lineTo(x0 + 40, y + wh + 19); g.stroke();
      }
    }
  }
  // ground-floor shopfront: sign band, tall glass, door, awning valance
  const sy = h - 92;
  g.fillStyle = P.trim; g.fillRect(0, sy - 30, w, 4); // band cap
  g.fillStyle = '#33241c'; g.fillRect(0, sy - 26, w, 26); // sign band
  g.fillStyle = P.acc; g.fillRect(0, sy - 3, w, 3); // accent underline
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let fs = 19;
  g.font = `bold ${fs}px Arial`;
  while (fs > 12 && g.measureText(shop).width > w - 70) { fs -= 1; g.font = `bold ${fs}px Arial`; }
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillText(shop, w / 2 + 1.5, sy - 10.5); // letter shadow
  g.fillStyle = '#ffe9bd';
  g.fillText(shop, w / 2, sy - 12);
  if (eg) { eg.font = g.font; eg.textAlign = 'center'; eg.textBaseline = 'middle'; eg.fillStyle = '#8a6a34'; eg.fillText(shop, w / 2, sy - 12); }
  // star studs flanking the name
  g.fillStyle = P.acc;
  for (const sx of [26, w - 26]) { g.beginPath(); g.arc(sx, sy - 13, 5, 0, 7); g.fill(); }
  g.fillStyle = '#4a3428'; g.fillRect(0, sy, w, 92);
  // display glass with a warm interior: shelves, counter, hanging lamps
  const ig = g.createLinearGradient(0, sy, 0, sy + 92);
  ig.addColorStop(0, '#ffdf9e'); ig.addColorStop(1, '#c47a34');
  g.fillStyle = ig; g.fillRect(12, sy + 8, w - 24, 72);
  if (eg) { eg.fillStyle = '#9a6224'; eg.fillRect(12, sy + 8, w - 24, 72); }
  g.fillStyle = 'rgba(120,70,30,.35)'; g.fillRect(12, sy + 8, w - 24, 14); // interior back-wall shade
  g.fillStyle = 'rgba(255,240,200,.28)'; g.fillRect(12, sy + 74, w - 24, 6); // polished floor sheen
  for (let x = 20; x < w - 30; x += 62) { // shelf silhouettes + jars
    g.fillStyle = 'rgba(90,50,20,.75)';
    g.fillRect(x, sy + 34, 48, 4); g.fillRect(x, sy + 54, 48, 4);
    for (let jx = x + 3; jx < x + 44; jx += 11) {
      g.fillStyle = ['rgba(160,60,50,.8)', 'rgba(60,120,90,.8)', 'rgba(70,90,160,.8)', 'rgba(200,150,50,.85)'][(R() * 4) | 0];
      g.fillRect(jx, sy + 24 + R() * 4, 7, 10);
      g.fillRect(jx, sy + 44 + R() * 4, 7, 10);
    }
  }
  g.fillStyle = 'rgba(70,40,18,.85)'; g.fillRect(12, sy + 66, w - 24, 14); // counter
  for (let x = 52; x < w; x += 104) { // hanging lamps
    g.strokeStyle = 'rgba(60,35,15,.8)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x, sy + 8); g.lineTo(x, sy + 20); g.stroke();
    g.fillStyle = '#fff3c8'; g.beginPath(); g.arc(x, sy + 24, 5, 0, 7); g.fill();
    if (eg) { eg.fillStyle = '#c89038'; eg.beginPath(); eg.arc(x, sy + 24, 5, 0, 7); eg.fill(); }
  }
  g.fillStyle = 'rgba(255,255,255,.22)'; // glass sheen
  g.beginPath(); g.moveTo(60, sy + 80); g.lineTo(170, sy + 8); g.lineTo(230, sy + 8); g.lineTo(120, sy + 80); g.closePath(); g.fill();
  // mullion pilasters between bays
  g.fillStyle = '#3a2a20';
  for (let x = 12; x <= w - 12; x += 62) g.fillRect(x - 3, sy + 4, 7, 80);
  g.fillRect(0, sy + 80, w, 12); // kick plate
  g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(0, sy + 80, w, 2);
  // door bay (first bay): glass door, OPEN sign, step
  g.fillStyle = '#2c2118'; g.fillRect(18, sy + 4, 44, 88);
  const dg = g.createLinearGradient(0, sy, 0, sy + 92);
  dg.addColorStop(0, '#cfe8ee'); dg.addColorStop(1, '#7fa8b8');
  g.fillStyle = dg; g.fillRect(23, sy + 9, 34, 56);
  if (eg) { eg.fillStyle = '#5a4a28'; eg.fillRect(23, sy + 9, 34, 56); }
  g.fillStyle = '#fff'; g.fillRect(27, sy + 16, 26, 12);
  g.fillStyle = '#c23a4a'; g.font = 'bold 9px Arial'; g.fillText('OPEN', 40, sy + 22);
  g.fillStyle = '#ffd98a'; g.fillRect(50, sy + 42, 4, 14); // handle
  g.fillStyle = '#8a7a68'; g.fillRect(14, sy + 90, 52, 2);
  // awning valance over the shopfront (the 3D slab is baked geometry)
  if (awningStyle === 0) {
    for (let x = 0; x < w; x += 44) {
      g.fillStyle = ((x / 44) | 0) % 2 ? P.acc : '#f7ead0';
      g.fillRect(x, sy - 1, 44, 11);
    }
  } else if (awningStyle === 1) {
    g.fillStyle = P.acc; g.fillRect(0, sy - 1, w, 11);
    g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(0, sy + 8, w, 2);
  } else {
    g.fillStyle = P.acc; g.fillRect(0, sy - 1, w, 9);
    for (let x = 0; x < w; x += 28) { g.beginPath(); g.arc(x + 14, sy + 8, 14, 0, Math.PI); g.fill(); }
  }
  // base AO so the building grounds into the sidewalk
  const ao = g.createLinearGradient(0, h - 46, 0, h);
  ao.addColorStop(0, 'rgba(30,18,24,0)'); ao.addColorStop(1, 'rgba(30,18,24,.42)');
  g.fillStyle = ao; g.fillRect(0, h - 46, w, 46);
}
function facadeTex(paletteIdx, floors, variant = 0) {
  const key = paletteIdx + ':' + floors + ':' + variant;
  if (facadeCache.has(key)) return facadeCache.get(key);
  const t = canvasTex(512, 96 * floors + 122, (g, w, h) => drawFacade(g, w, h, paletteIdx, floors, variant));
  // Bound the cache: a long drive rolls new variants forever; past 48 the
  // texture is used uncached (its material is disposed on repopulate).
  if (facadeCache.size < 48) facadeCache.set(key, t);
  return t;
}
// Task F facade atlas: all 90 palette/floor/variant facades in ONE
// texture (4096x4096, 8 cols x 12 rows of 512x341 cells where the GPU
// allows; 2048x4096 fallback) + one roof-colour cell. Buildings in a
// segment merge into a single mesh sampling this atlas: 8 draw calls
// per segment (4 buildings x facade/roof groups) -> 1, and the shadow
// pass likewise. Built lazily on first city populate (~90 canvas
// draws, once); UVs are inset 2px so mips never bleed between cells.
const FACADE_ATLAS = { cols: 8, cellW: 512, cellH: 341, height: 4096, scale: 1, variants: 3, tex: null, mat: null };
// v1.8 Phase 7 texture-memory audit: the 4096x4096 diffuse atlas +
// 2048x2048 emissive twin are ~106 MiB of GPU memory with mips — by far
// the largest texture cost in the game (city scene total ~150 MiB vs
// ~30 MiB on other maps). The atlas now scales with the CHOSEN preset
// (High 4096 / Medium 3072 / Low 2048; emissive stays half), cutting
// Medium to ~60 MiB and Low to ~27 MiB. Chosen, not effective: an
// adaptive step-down must never trigger a 90-facade repaint mid-drive;
// a manual preset change rebuilds once (rebuildFacadeAtlasIfNeeded).
function facadeAtlasScale() {
  const q = save.settings.graphics;
  let scale = q === 'low' ? 0.5 : q === 'medium' ? 0.75 : 1; // high + ultra full atlas
  // v1.9.0: on mobile-cap devices the atlas (4096 design) is capped to
  // 1024x1024 — UVs are normalised cell coords, so buildings keep the
  // exact same realistic facades, just softer texels and ~1/16 the VRAM
  // of the Ultra atlas. This is the single biggest phone memory saving.
  if (DEVICE.mobileCap) scale = Math.min(scale, textureCapPx() / 4096);
  return scale;
}
function facadeAtlasCell(paletteIdx, floors, variant) {
  // v1.11: cell index follows the atlas variant count (see
  // ensureFacadeAtlas) — on the 1024 px mobile atlas only variant 0 is
  // stored, so each stored facade gets ~2.7x the texels at identical
  // texture memory; per-building tint/height/setback still vary the street.
  const v = FACADE_ATLAS.variants;
  const i = ((paletteIdx % 6) * 5 + (floors - 2)) * v + (variant % v);
  return [i % FACADE_ATLAS.cols, Math.floor(i / FACADE_ATLAS.cols)];
}
function facadeRoofCell() { return 30 * FACADE_ATLAS.variants; } // first cell after the facades
// v1.8 Phase 2b: the atlas also carries an EMISSIVE twin (lit windows,
// shop glass, sign letters on black — painted by drawFacade's eg pass)
// so window glow follows day/night via material.emissiveIntensity, and
// a row of solid-colour strips inside the roof cell that baked trim
// geometry (parapets, cornices, 3D awnings) samples, tinted per
// building through vertex colours. Still ONE material / one draw call
// per segment for every building + back-row tower + trim piece.
const FACADE_SOLIDS = ['#4a3a4e', '#efe4ce', '#33363f', '#9a8f80', '#f2ead8', '#5a6a7a'];
function ensureFacadeAtlas() {
  if (FACADE_ATLAS.tex) return FACADE_ATLAS;
  const scale = facadeAtlasScale();
  FACADE_ATLAS.scale = scale;
  // v1.11 Low/mobile sharpness: at scale <= 0.25 the atlas is 1024x1024
  // and 90 facades meant 128x85 px cells — the blurry near buildings in
  // the baseline shots. Store ONE variant per palette/floor (30 cells,
  // 5 cols x 7 rows = 204x146 px cells) instead: same 1024x1024 memory,
  // far sharper shopfronts/windows where the driver actually looks.
  FACADE_ATLAS.variants = scale <= 0.25 ? 1 : 3;
  const cells = facadeRoofCell() + 1;
  FACADE_ATLAS.cols = FACADE_ATLAS.variants === 1 ? 5
    : renderer.capabilities.maxTextureSize < 4096 ? 4 : 8;
  FACADE_ATLAS.height = Math.round(4096 * scale);
  const rows = Math.ceil(cells / FACADE_ATLAS.cols);
  FACADE_ATLAS.cellW = Math.floor((4096 * scale) / FACADE_ATLAS.cols);
  FACADE_ATLAS.cellH = Math.floor(FACADE_ATLAS.height / rows);
  const c = document.createElement('canvas');
  c.width = FACADE_ATLAS.cols * FACADE_ATLAS.cellW;
  c.height = FACADE_ATLAS.height;
  const g = c.getContext('2d');
  // Emissive twin at HALF resolution: window glow is soft by nature,
  // and a second 4096x4096 texture would double the atlas GPU memory.
  const ec = document.createElement('canvas');
  ec.width = c.width / 2; ec.height = c.height / 2;
  const eg = ec.getContext('2d');
  eg.fillStyle = '#000'; eg.fillRect(0, 0, ec.width, ec.height);
  eg.setTransform(0.5, 0, 0, 0.5, 0, 0); // draw in diffuse-atlas coords
  // v1.8 Phase 7: paint at atlas scale (design coords stay 512-wide via
  // transform) so a Medium/Low rebuild paints 56%/25% of the pixels.
  // v1.11: paint each facade at its full cell resolution (design coords
  // scaled to the cell), not at atlas scale — the old path painted a
  // 128 px-wide facade and stretched it into the cell.
  const tmp = document.createElement('canvas'); tmp.width = FACADE_ATLAS.cellW; tmp.height = FACADE_ATLAS.cellH;
  const tg = tmp.getContext('2d');
  const etmp = document.createElement('canvas'); etmp.width = FACADE_ATLAS.cellW; etmp.height = FACADE_ATLAS.cellH;
  const etg = etmp.getContext('2d');
  for (let pal = 0; pal < 6; pal++) for (let fl = 2; fl <= 6; fl++) for (let v = 0; v < FACADE_ATLAS.variants; v++) {
    const designH = 96 * fl + 122;
    tg.setTransform(FACADE_ATLAS.cellW / 512, 0, 0, FACADE_ATLAS.cellH / designH, 0, 0);
    etg.setTransform(FACADE_ATLAS.cellW / 512, 0, 0, FACADE_ATLAS.cellH / designH, 0, 0);
    etg.fillStyle = '#000'; etg.fillRect(0, 0, 512, designH);
    drawFacade(tg, 512, designH, pal, fl, v, etg);
    const [cx, cy] = facadeAtlasCell(pal, fl, v);
    g.drawImage(tmp, cx * FACADE_ATLAS.cellW, cy * FACADE_ATLAS.cellH, FACADE_ATLAS.cellW, FACADE_ATLAS.cellH);
    eg.drawImage(etmp, cx * FACADE_ATLAS.cellW, cy * FACADE_ATLAS.cellH, FACADE_ATLAS.cellW, FACADE_ATLAS.cellH);
  }
  // Roof/solid cell (index 90): six solid strips (roof, pale trim, dark
  // metal, concrete, awning cloth, blue-grey) + roof colour elsewhere
  // so mips never bleed a facade into trim geometry.
  const roofRow = Math.floor(facadeRoofCell() / FACADE_ATLAS.cols);
  const rx = (facadeRoofCell() % FACADE_ATLAS.cols) * FACADE_ATLAS.cellW, ry = roofRow * FACADE_ATLAS.cellH;
  g.fillStyle = FACADE_SOLIDS[0];
  g.fillRect(rx, ry, c.width - rx, FACADE_ATLAS.cellH);
  g.fillRect(0, ry + FACADE_ATLAS.cellH, c.width, c.height);
  const stripW = FACADE_ATLAS.cellW / FACADE_SOLIDS.length;
  FACADE_SOLIDS.forEach((col, i) => { g.fillStyle = col; g.fillRect(rx + i * stripW, ry, stripW, FACADE_ATLAS.cellH); });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(anisotropyCap(), renderer.capabilities.getMaxAnisotropy()); // v1.11 full device anisotropy: street facades are glancing-angle surfaces
  const et = new THREE.CanvasTexture(ec);
  et.colorSpace = THREE.SRGBColorSpace;
  et.anisotropy = t.anisotropy;
  FACADE_ATLAS.tex = t;
  FACADE_ATLAS.mat = new THREE.MeshStandardMaterial({
    map: t, emissiveMap: et, emissive: 0xffffff, emissiveIntensity: 0.4,
    vertexColors: true, roughness: 0.7, metalness: 0.02, envMapIntensity: 0.5, // v1.11 masonry/glass mix, not mirror towers
  }); // v1.8 Phase 2b: window glow follows day/night (applyWeatherVisuals)
  return FACADE_ATLAS;
}
// v1.8 Phase 7: rebuild the atlas at the chosen preset's scale after a
// MANUAL preset change (called from applyGraphics; adaptive drops keep
// the chosen scale, so this no-ops for them).
function rebuildFacadeAtlasIfNeeded() {
  if (!FACADE_ATLAS.tex || FACADE_ATLAS.scale === facadeAtlasScale()) return;
  const old = FACADE_ATLAS.mat;
  FACADE_ATLAS.tex = null; FACADE_ATLAS.mat = null;
  ensureFacadeAtlas();
  if (old) { if (old.map) old.map.dispose(); if (old.emissiveMap) old.emissiveMap.dispose(); old.dispose(); }
  if (citySkylineTowers) citySkylineTowers.material = FACADE_ATLAS.mat;
  // Building UVs are normalised cell coordinates (scale-invariant), so
  // existing segment meshes only need the new material — no repopulate,
  // no city reshuffle when the player changes preset mid-session.
  for (const seg of segments) {
    if (seg.userData.buildingMesh) seg.userData.buildingMesh.material = FACADE_ATLAS.mat;
  }
}
// UVs for one facade cell. vLo/vHi crop vertically (setback tiers sample
// only the window rows, never a second shopfront); roof/floor faces
// sample the roof solid strip.
function facadeAtlasUV(geo, paletteIdx, floors, variant, vLo = 0, vHi = 1) {
  const [cx, cy] = facadeAtlasCell(paletteIdx, floors, variant);
  const W = FACADE_ATLAS.cols * FACADE_ATLAS.cellW, H = FACADE_ATLAS.height;
  const inset = 2;
  const u0 = (cx * FACADE_ATLAS.cellW + inset) / W, u1 = ((cx + 1) * FACADE_ATLAS.cellW - inset) / W;
  // Canvas row cy is top-down; UV v is bottom-up.
  const v1 = 1 - (cy * FACADE_ATLAS.cellH + inset) / H, v0 = 1 - ((cy + 1) * FACADE_ATLAS.cellH - inset) / H;
  const roofRow = Math.floor(facadeRoofCell() / FACADE_ATLAS.cols);
  const roofU = ((facadeRoofCell() % FACADE_ATLAS.cols) * FACADE_ATLAS.cellW + FACADE_ATLAS.cellW / 12) / W;
  const roofV = 1 - (roofRow * FACADE_ATLAS.cellH + FACADE_ATLAS.cellH / 2) / H;
  const uv = geo.attributes.uv, nor = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(nor.getY(i)) > 0.5) uv.setXY(i, roofU, roofV); // roof/floor faces
    else uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + (vLo + uv.getY(i) * (vHi - vLo)) * (v1 - v0));
  }
  return geo;
}
// Point every UV at one solid strip (baked trim geometry).
function facadeSolidUV(geo, strip) {
  const W = FACADE_ATLAS.cols * FACADE_ATLAS.cellW, H = FACADE_ATLAS.height;
  const roofRow = Math.floor(facadeRoofCell() / FACADE_ATLAS.cols);
  const u = ((facadeRoofCell() % FACADE_ATLAS.cols) * FACADE_ATLAS.cellW + (strip + 0.5) * FACADE_ATLAS.cellW / FACADE_SOLIDS.length) / W;
  const v = 1 - (roofRow * FACADE_ATLAS.cellH + FACADE_ATLAS.cellH / 2) / H;
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
  return geo;
}
// Per-building vertex tint (warm/cool variation, dusky back row) with a
// baked base-AO gradient. Call BEFORE scaling/translating the box, so
// local y is -0.5..0.5. Values may exceed 1 slightly for a sunset rim.
function facadeTint(geo, r, gg, b, baseAO = 0.7) { // v1.11 firmer baked base AO (Low has no shadow map)
  const pos = geo.attributes.position, n = pos.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const f = Math.max(0, Math.min(1, pos.getY(i) + 0.5));
    const ao = baseAO + (1 - baseAO) * Math.min(1, f * 2.6); // v1.11 AO zone reaches higher up the wall
    arr[i * 3] = r * ao; arr[i * 3 + 1] = gg * ao; arr[i * 3 + 2] = b * ao;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
// Palm trunk bark.
const barkTex = canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = '#7a5233'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(${40 + Math.random() * 60 | 0},${25 + Math.random() * 40 | 0},${15 + Math.random() * 25 | 0},${0.25 + Math.random() * 0.4})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 4 + Math.random() * 14);
  }
  g.strokeStyle = 'rgba(40,22,10,.5)'; g.lineWidth = 2;
  for (let y = 0; y < h; y += 26) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 6); g.stroke(); }
}, { repeat: [2, 2] });

// Neon sign text (glowing, transparent background).
function neonTex(text, color) {
  return canvasTex(512, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = 'italic 900 74px "Segoe Script", "Brush Script MT", cursive';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = color; g.shadowBlur = 34;
    g.strokeStyle = color; g.lineWidth = 3;
    g.strokeText(text, w / 2, h / 2 + 4);
    g.fillStyle = '#ffffff';
    g.shadowBlur = 18;
    g.fillText(text, w / 2, h / 2 + 4);
  });
}
const NEON_SIGNS = [
  ['OCEAN VIEW', '#ff5da2'], ['HOTEL', '#39d5ff'], ['CAFE', '#ffb52e'],
  ['PALMS', '#7dff9a'], ['NEON', '#ff5da2'], ['BAR', '#c99aff'],
  ['MOTEL', '#39d5ff'], ['PIZZA', '#ffb52e'], ['SURF', '#7dff9a'],
];

// Palm frond (drooping leaflets) + soft glow sprite.
const frondTex = canvasTex(128, 256, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = '#2e7d32'; g.lineWidth = 7; g.lineCap = 'round';
  g.beginPath(); g.moveTo(w / 2, 0); g.quadraticCurveTo(w / 2 + 14, h * 0.5, w / 2 + 26, h); g.stroke();
  for (let i = 0; i < 30; i++) {
    const t = i / 29, y = 8 + t * (h - 30), len = 58 * (1 - t * 0.5);
    const grad = g.createLinearGradient(0, 0, len, 0);
    grad.addColorStop(0, '#46a854'); grad.addColorStop(0.75, '#2e8b3a'); grad.addColorStop(1, '#8a9a3a');
    g.strokeStyle = grad; g.lineWidth = 3.4;
    g.beginPath(); g.moveTo(w / 2 + t * 22, y); g.quadraticCurveTo(w / 2 + t * 22 - len * 0.55, y + 12, w / 2 + t * 22 - len, y + 30); g.stroke();
    g.beginPath(); g.moveTo(w / 2 + t * 22, y); g.quadraticCurveTo(w / 2 + t * 22 + len * 0.55, y + 12, w / 2 + t * 22 + len, y + 30); g.stroke();
  }
});
const glowTex = canvasTex(128, 128, (g, w, h) => {
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
});

// Distant skyline silhouette with lit windows (Phase D): distinct landmark
// towers — stepped art-deco crown, spire with beacon, twin slabs, domed tower.
const skylineTex = canvasTex(1024, 256, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  const R = srand(20261213); // deterministic skyline, same every load
  const tower = (x, bw, bh, shade, winAlpha) => {
    const kind = (R() * 5) | 0;
    g.fillStyle = shade;
    if (kind === 1) { // stepped art-deco crown
      g.fillRect(x, h - bh, bw, bh);
      g.fillRect(x + bw * 0.18, h - bh - 22, bw * 0.64, 22);
      g.fillRect(x + bw * 0.32, h - bh - 38, bw * 0.36, 16);
    } else if (kind === 2) { // spire + red beacon
      g.fillRect(x, h - bh, bw, bh);
      g.beginPath(); g.moveTo(x + bw / 2 - 6, h - bh); g.lineTo(x + bw / 2, h - bh - 42); g.lineTo(x + bw / 2 + 6, h - bh); g.closePath(); g.fill();
      g.fillStyle = '#ff4a5a'; g.beginPath(); g.arc(x + bw / 2, h - bh - 44, 3.5, 0, 7); g.fill();
      g.fillStyle = shade;
    } else if (kind === 3) { // twin slabs
      const hw = bw * 0.44;
      g.fillRect(x, h - bh, hw, bh); g.fillRect(x + bw - hw, h - bh * 0.82, hw, bh * 0.82);
      g.fillRect(x, h - 14, bw, 14);
    } else if (kind === 4) { // domed tower
      g.fillRect(x, h - bh, bw, bh);
      g.beginPath(); g.arc(x + bw / 2, h - bh, bw * 0.32, Math.PI, 0); g.fill();
    } else {
      g.fillRect(x, h - bh, bw, bh);
    }
    // crown light strip
    g.fillStyle = `rgba(255,214,130,${winAlpha})`;
    g.fillRect(x + 3, h - bh + 2, bw - 6, 2.5);
    for (let wy = h - bh + 9; wy < h - 8; wy += 11) // v1.11 lit-window grid
      for (let wx = x + 6; wx < x + bw - 7; wx += 9) {
        if (R() < 0.42) continue; // dark windows
        g.fillStyle = R() < 0.78 ? `rgba(255,214,130,${winAlpha})` : `rgba(180,220,255,${winAlpha * 0.9})`;
        g.fillRect(wx, wy, 3.4, 5);
      }
  };
  // far layer: paler + taller (atmospheric perspective), then near layer
  let x = -20;
  while (x < w) { const bw = 46 + R() * 64; tower(x, bw, 120 + R() * 125, '#5a3a72', 0.55); x += bw + 4 + R() * 18; }
  const haze = g.createLinearGradient(0, h - 70, 0, h); // street-level haze melt
  haze.addColorStop(0, 'rgba(207,154,144,0)'); haze.addColorStop(1, 'rgba(207,154,144,.5)');
  g.fillStyle = haze; g.fillRect(0, h - 70, w, 70);
  x = 0;
  while (x < w) {
    const bw = 36 + R() * 54;
    tower(x, bw, 64 + R() * 150, ['#3a2350', '#2e1c44', '#453060', '#33204e'][(R() * 4) | 0], 0.95);
    x += bw + 2 + R() * 14;
  }
}, { repeat: [6, 1] });

// ---------- sunset sky dome + sun (colours come from the current map) ----------
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: {
    sunDir: { value: SUN_DIR },
    top: { value: new THREE.Color(currentMap.sky.top) },
    mid: { value: new THREE.Color(currentMap.sky.mid) },
    hor: { value: new THREE.Color(currentMap.sky.hor) },
    glow: { value: new THREE.Color(currentMap.sky.glow) },
    sunDisc: { value: 1 }, // Weather Director fades the disc out (sandstorm/fog)
    fx: { value: 1 }, // Task F: 0 on Low (no sun-ray streak), 1 Medium/High
    // v1.8 Phase 2a per-map atmosphere identity (set in setMap): horizon
    // haze strength + a low tinted band (desert heat glow, snow pale
    // winter light, forest green ambience, highway clear elevation).
    haze: { value: 0.32 },
    band: { value: new THREE.Color(0xff8c40) },
    bandAmt: { value: 0.12 },
    night: { value: 0 }, // v1.10: star field fades in with the day/night cycle
  },
  vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    varying vec3 vDir; uniform vec3 sunDir; uniform vec3 top; uniform vec3 mid; uniform vec3 hor; uniform vec3 glow; uniform float sunDisc; uniform float fx; uniform float haze; uniform vec3 band; uniform float bandAmt; uniform float night;
    void main(){
      vec3 d = normalize(vDir);
      float h = clamp(d.y, -0.05, 1.0);
      // v1.10: deeper, more cinematic gradient — saturated zenith,
      // glowing horizon band, less grey wash between.
      vec3 col = mix(hor, mid, smoothstep(0.0, 0.2, h)); // v1.11 wider, more natural gradient steps
      col = mix(col, top, smoothstep(0.14, 0.6, h));
      col = mix(col, top * 0.82, smoothstep(0.55, 1.0, h) * 0.55);
      // v1.10 procedural cirrus: thin wind-streaked bands high in the
      // sky (two sine-warped layers), tinted by the horizon colour.
      float cir = sin(d.x * 9.0 + sin(d.z * 5.0) * 2.2 + d.y * 26.0) * 0.5
                + sin(d.z * 13.0 - d.x * 4.0 + d.y * 40.0) * 0.5;
      float cirMask = smoothstep(0.18, 0.42, h) * (1.0 - smoothstep(0.55, 0.9, h));
      col += mix(hor, vec3(1.0), 0.55) * smoothstep(0.55, 0.95, cir) * cirMask * 0.065 * (0.5 + 0.5 * fx); // v1.11 softer cirrus, present (halved) on Low too
      // v1.10 stars: hash sparkle that only appears as night falls.
      if (night > 0.02 && d.y > 0.04) {
        vec3 sp = floor(d * 220.0);
        float sh = fract(sin(dot(sp, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float star = smoothstep(0.997, 1.0, sh) * night * smoothstep(0.04, 0.3, d.y);
        col += vec3(0.85, 0.92, 1.0) * star * 0.75;
      }
      // v1.8 Phase 1: atmospheric haze hugging the horizon (melts the
      // skyline/landmarks into the sky) + a gentle below-horizon falloff
      // so dips in the road never reveal a bright sky band under terrain.
      col = mix(col, hor, exp(-max(d.y, 0.0) * 7.0) * haze);
      col = mix(col, band, exp(-abs(d.y - 0.035) * 10.0) * bandAmt); // v1.8 Phase 2a identity band
      col *= 1.0 - smoothstep(0.0, -0.05, d.y) * 0.25;
      float s = max(dot(d, sunDir), 0.0);
      // v1.8: glow/halo/streak/disc all pulled back — the old values blew
      // out to a white blob through bloom on snow/forest/highway.
      col += glow * (pow(s, 32.0) * 0.34 + pow(s, 5.0) * 0.055) * sunDisc; // v1.11 calmer sun halo, no white blob
      // Task F cheap god-ray feel (NOT volumetric): a wide halo plus a
      // horizontal light streak through the sun, strongest near the
      // horizon (sunrise/sunset). One extra pow in the sky shader only.
      float horizonBand = exp(-abs(d.y - sunDir.y) * 9.0);
      col += glow * (pow(s, 6.0) * 0.08 + pow(s, 90.0) * horizonBand * 0.34) * sunDisc * fx; // v1.11 subtler streak
      col += vec3(1.0, 0.9, 0.65) * smoothstep(0.9995, 0.9998, s) * 2.6 * sunDisc;
      // Task F: 1-LSB hash dither so the smooth gradient does not band
      // on 8-bit phone panels.
      col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
      gl_FragColor = vec4(col, 1.0);
      // Redesign Phase F: the sky MUST carry the same tone-mapping +
      // sRGB conversion every standard material gets. Without these
      // chunks the sky was written raw on a direct render (darker) while
      // OutputPass converted it on the composer path (same-frame pixel
      // diff: sky band 35/255 before the fix, 0.98 after). In the
      // composer path these chunks are no-ops (render targets are
      // linear, tone mapping is screen-only), so the shipped look is
      // unchanged — they are kept for correctness, not for a bypass.
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), skyMat));

// Distant skyline ring (city only — other maps get their own landmarks below).
const skylineMesh = new THREE.Mesh(
  new THREE.CylinderGeometry(380, 380, 110, 48, 1, true),
  new THREE.MeshBasicMaterial({ map: skylineTex, transparent: true, fog: false, side: THREE.DoubleSide, depthWrite: false }));
skylineMesh.position.y = 42; skylineMesh.renderOrder = -2; scene.add(skylineMesh);
// v1.8 Phase 2b: layered distant towers — one merged mesh sampling the
// facade atlas (dusky vertex tint), standing inside the fog on both
// sides + far ahead so the street canyon ends in a real skyline with
// atmospheric perspective, like the Phase 2a nature landmarks. Built
// lazily on first city selection (atlas cost paid once, city only).
let citySkylineTowers = null;
function ensureCitySkyline() {
  if (citySkylineTowers) return citySkylineTowers;
  ensureFacadeAtlas();
  const R = srand(987654);
  const parts = [];
  const tower = (x, z, w, d, h, tint) => {
    const pal = (R() * 6) | 0, variant = (R() * 3) | 0;
    const g = new THREE.BoxGeometry(1, 1, 1);
    facadeAtlasUV(g, pal, 6, variant);
    facadeTint(g, tint[0], tint[1], tint[2], 0.6);
    g.scale(w, h, d);
    g.translate(x, h / 2 - 1, z);
    parts.push(g);
    const cap = new THREE.BoxGeometry(w + 0.8, 0.9, d + 0.8);
    facadeSolidUV(cap, 1);
    facadeTint(cap, tint[0] * 0.9, tint[1] * 0.9, tint[2] * 0.95, 1);
    cap.translate(x, h - 0.6, z);
    parts.push(cap);
    if (R() < 0.38) { // antenna mast + beacon block
      const ant = new THREE.BoxGeometry(0.5, 9 + R() * 7, 0.5);
      facadeSolidUV(ant, 2); facadeTint(ant, tint[0], tint[1], tint[2], 1);
      ant.translate(x, h + 4, z); parts.push(ant);
    }
    if (R() < 0.4) { // setback crown
      const cg = new THREE.BoxGeometry(1, 1, 1);
      facadeAtlasUV(cg, pal, 6, variant, 0.45, 0.99);
      facadeTint(cg, tint[0] * 1.05, tint[1] * 1.05, tint[2], 0.85);
      const ch = 7 + R() * 10;
      cg.scale(w * 0.62, ch, d * 0.62);
      cg.translate(x, h + ch / 2 - 1, z);
      parts.push(cg);
    }
  };
  for (const side of [-1, 1]) {
    for (let z = -70; z > -350; z -= 34 + R() * 26) {
      const dist = 74 + R() * 85;
      const h = 42 + R() * 58;
      const fade = Math.min(1, Math.abs(z) / 330);
      tower(side * dist, z, 17 + R() * 15, 17 + R() * 15, h,
        [0.58 - fade * 0.14, 0.52 - fade * 0.1, 0.72 - fade * 0.05]);
    }
  }
  for (let x = -260; x <= 260; x += 38 + R() * 30) {
    if (Math.abs(x) < 42) continue; // keep the road vanishing point open
    tower(x, -330 - R() * 55, 20 + R() * 18, 20 + R() * 14, 58 + R() * 55, [0.46, 0.43, 0.64]);
  }
  citySkylineTowers = new THREE.Mesh(mergeGeometries(parts), FACADE_ATLAS.mat);
  citySkylineTowers.frustumCulled = false;
  scene.add(citySkylineTowers);
  return citySkylineTowers;
}

// Soft clouds (tinted per map in setMap). Task F: ONE merged mesh with
// per-cloud vertex alpha instead of 10 sprites (10 draw calls -> 1).
// Planes face +Z (the driver always looks -Z); the glow texture gives
// the soft edge a sprite had.
// v1.8 Phase 1: procedural multi-puff cloud sprite (was the plain radial
// glow texture — flat ellipses). Overlapping soft puffs with a flatter
// base read as a cloud silhouette; still one merged mesh / one draw call.
const cloudTex = canvasTex(256, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  const puff = (x, y, r, a) => {
    const gr = g.createRadialGradient(x, y, 1, x, y, r);
    gr.addColorStop(0, `rgba(255,255,255,${a})`);
    gr.addColorStop(0.55, `rgba(255,255,255,${a * 0.45})`);
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  };
  puff(70, 82, 52, 0.75); puff(118, 64, 62, 0.9); puff(168, 74, 54, 0.8);
  puff(205, 88, 38, 0.6); puff(42, 92, 34, 0.55); puff(140, 92, 58, 0.7);
  puff(100, 48, 36, 0.65); puff(160, 52, 32, 0.55);
}, { repeat: [1, 1] }); // v1.11 RepeatWrapping so the drift offset wraps seamlessly (edges are ~transparent)
let cloudBase = 0.9; // v1.8 Phase 2a: per-map cloud cover (set in setMap, weather/night scale it)
const cloudMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, fog: false,
  // v1.11: uDrift slowly scrolls the puff texture (moving clouds, still
  // one merged mesh / one draw call); the fragment shades each puff
  // darker at its base and brighter at its sunlit top instead of one
  // flat tint. Drift advances in applyWeatherVisuals (weather-aware:
  // frozen in a sandstorm, still under Reduce Motion).
  uniforms: { map: { value: cloudTex }, color: { value: new THREE.Color(0xf2b8c4) }, opacity: { value: 1 }, uDrift: { value: 0 } },
  vertexShader: 'attribute float aAlpha; varying vec2 vUv; varying float vA; void main(){ vUv = uv; vA = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D map; uniform vec3 color; uniform float opacity; uniform float uDrift; varying vec2 vUv; varying float vA;
    void main(){ vec4 t = texture2D(map, vec2(fract(vUv.x + uDrift), vUv.y));
    vec3 col = color * mix(0.8, 1.07, vUv.y);
    gl_FragColor = vec4(col, t.a * vA * opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`,
});
{
  const parts = [];
  for (let i = 0; i < 14; i++) {
    const g = new THREE.PlaneGeometry(rnd(110, 240), rnd(26, 52));
    g.rotateZ(rnd(-0.035, 0.035)); // v1.11 no two cloud planes share an axis
    g.translate(rnd(-340, 340), rnd(85, 200), rnd(-430, -90));
    const alpha = new Float32Array(g.attributes.position.count).fill(rnd(0.3, 0.55));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    parts.push(g);
  }
  // v1.11 high wispy layer: wide, thin, faint — sky depth for ~12 tris.
  for (let i = 0; i < 6; i++) {
    const g = new THREE.PlaneGeometry(rnd(260, 420), rnd(14, 26));
    g.rotateZ(rnd(-0.05, 0.05));
    g.translate(rnd(-320, 320), rnd(150, 240), rnd(-460, -260));
    const alpha = new Float32Array(g.attributes.position.count).fill(rnd(0.12, 0.22));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    parts.push(g);
  }
  // mergeGeometries is imported further down (module imports hoist, so
  // the binding is live here — same pattern as the WORLD section).
  const cloudMesh = new THREE.Mesh(mergeGeometries(parts), cloudMat);
  cloudMesh.frustumCulled = false;
  cloudMesh.renderOrder = -1;
  scene.add(cloudMesh);
}
// Task F: soft sun glow sprite (cheap sunrise/sunset halo, no
// volumetrics). Positioned/opacity driven in applyWeatherVisuals;
// hidden on Low. One draw call, additive, depth-tested so buildings
// and hills correctly occlude it.
const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
  map: glowTex, color: 0xffb070, transparent: true, opacity: 0.55,
  blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
sunGlow.scale.set(215, 215, 1); // v1.8: was 340 — a giant blown orb through bloom
sunGlow.position.copy(SUN_DIR).multiplyScalar(620);
scene.add(sunGlow);

// ---------- Phase B: per-map sky environment (IBL) ----------
// Instead of one studio RoomEnvironment for every map, the environment map
// is rendered from the map's own sky dome + ground + sun disc, so paint,
// glass and chrome reflect the actual scene (pink sunset in the city, cold
// blue on snow, harsh bright sky in the desert). Rebuilt on map switch only.
// Audit m23: the assets buildEnvironment() creates per map switch are kept
// here so the NEXT rebuild can dispose them. Only envRT was disposed before;
// the cloned sky shader material, sky sphere, ground disc + material and
// sun-disc sprite material were dropped without disposal on every switch.
// (glowTex is shared — never disposed.)
let _envAssets = [];
let _envRingAssets = []; // v1.8: horizon-ring geo/mats, disposed with the rest
function buildEnvironment(map) {
  for (const a of _envAssets) a.dispose();
  for (const a of _envRingAssets) a.dispose();
  _envAssets = []; _envRingAssets = [];
  const envScene = new THREE.Scene();
  const skyMatClone = skyMat.clone();
  const skyGeo = new THREE.SphereGeometry(100, 32, 16);
  const sky = new THREE.Mesh(skyGeo, skyMatClone);
  sky.material.uniforms.top.value.set(map.sky.top);
  sky.material.uniforms.mid.value.set(map.sky.mid);
  sky.material.uniforms.hor.value.set(map.sky.hor);
  sky.material.uniforms.glow.value.set(map.sky.glow);
  sky.material.uniforms.sunDir.value.copy(SUN_DIR);
  envScene.add(sky);
  const groundGeo = new THREE.CircleGeometry(400, 32);
  const groundMat = new THREE.MeshBasicMaterial({ color: map.ground });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -2;
  envScene.add(ground);
  const sunDiscMat = new THREE.SpriteMaterial({
    map: glowTex, color: map.sun.color, transparent: true, opacity: 0.65, depthWrite: false }); // v1.11 less sun blow-out in paint/glass reflections
  const sunDisc = new THREE.Sprite(sunDiscMat);
  sunDisc.position.copy(SUN_DIR).multiplyScalar(90);
  sunDisc.scale.set(34, 34, 1); // v1.11: tighter sun reflection, less white blow-out on paint/glass
  envScene.add(sunDisc);
  // v1.8 Phase 1: horizon reflection ring — eight soft vertical quads
  // alternating the map's horizon/glow colours, so paint, glass and chrome
  // pick up varied horizon reflections (city neon wash, desert glare)
  // instead of one flat gradient. Env-scene only: zero per-frame cost.
  const ringGeo = new THREE.PlaneGeometry(46, 15);
  const ringMats = [map.sky.hor, map.sky.glow].map(c => new THREE.MeshBasicMaterial({
    map: glowTex, color: c, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide })); // v1.11 horizon ring is a hint, not a neon wash
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const quad = new THREE.Mesh(ringGeo, ringMats[i % 2]);
    quad.position.set(Math.sin(a) * 88, 5, Math.cos(a) * 88);
    quad.lookAt(0, 5, 0);
    envScene.add(quad);
  }
  _envRingAssets = [ringGeo, ...ringMats];
  const rt = pmrem.fromScene(envScene, 0.04);
  if (envRT) envRT.dispose();
  envRT = rt;
  scene.environment = rt.texture;
  _envAssets = [skyMatClone, skyGeo, groundGeo, groundMat, sunDiscMat];
  // The garage picks the same texture up at its own creation (below) and
  // again in setMap(); it cannot be touched here — garageScene is declared
  // later in this module and is still in its temporal dead zone at boot.
}
buildEnvironment(currentMap);

// ---------- Phase B: ground/terrain textures (never flat colour) ----------
// Speckled noise over the map's own terrain colour: grass, sand, snow and
// dirt all read as a surface instead of a painted plane. One texture per
// map, cached; the far ground reuses the same canvas at a wider repeat.
const terrainTexCache = new Map();
function terrainTexture(map, repeat) {
  const key = map.id + ':' + repeat[0] + 'x' + repeat[1];
  if (terrainTexCache.has(key)) return terrainTexCache.get(key);
  const base = new THREE.Color(map.terrain.color);
  // v1.8 Phase 2a: 512px ground textures (was 256) with per-map surface
  // character — sand ripples + pebbles, snow drift shading + sparkle,
  // forest grass/clover/leaf litter, highway pasture with mow bands.
  // Large blotches are drawn wrapped (9 offsets) so tiles have no seams;
  // macro variation that breaks the tiling at distance comes from the
  // vertex tint in displaceTerrain().
  const t = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#' + base.getHexString(); g.fillRect(0, 0, w, h);
    const blob = (x, y, rx, ry, rot, col) => {
      g.fillStyle = col;
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
        g.beginPath(); g.ellipse(x + ox, y + oy, rx, ry, rot, 0, 7); g.fill();
      }
    };
    // macro tonal blotches in the map's own hue
    for (let i = 0; i < 42; i++) {
      const v = 0.72 + Math.random() * 0.56; // v1.10 stronger macro variation
      const c = base.clone().multiplyScalar(v);
      blob(Math.random() * w, Math.random() * h, rnd(40, 130), rnd(24, 70), rnd(0, 3),
        `rgba(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0},${rnd(0.22, 0.4)})`); // v1.10
    }
    // fine flecks of the same hue
    for (let i = 0; i < 15000; i++) {
      const v = 0.68 + Math.random() * 0.64; // v1.10
      const c = base.clone().multiplyScalar(v);
      g.fillStyle = `rgba(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0},${0.22 + Math.random() * 0.38})`;
      g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2.4, 1 + Math.random() * 2.4);
    }
    if (map.id === 'desert') {
      // wind ripples: paired light crest / dark trough sine rows
      for (let row = 0; row < 26; row++) {
        const y0 = (row / 26) * h + rnd(-6, 6), amp = rnd(4, 9), per = rnd(90, 170), ph = rnd(0, 6);
        for (const [dy, col, lw] of [[2.5, 'rgba(150,105,55,.32)', 2.4], [-1.5, 'rgba(248,220,165,.42)', 2]]) {
          g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
          for (let x = 0; x <= w; x += 8) {
            const y = y0 + dy + Math.sin((x / per) * Math.PI * 2 + ph) * amp;
            if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
          }
          g.stroke();
        }
      }
      for (let i = 0; i < 700; i++) { // pebbles + dry grit
        g.fillStyle = pick(['rgba(140,110,80,.6)', 'rgba(110,85,60,.6)', 'rgba(235,205,155,.55)']);
        g.beginPath(); g.arc(Math.random() * w, Math.random() * h, rnd(1, 3), 0, 7); g.fill();
      }
      for (let i = 0; i < 90; i++) { // pebble clusters with shadow side
        const x = Math.random() * w, y = Math.random() * h;
        for (let k = 0; k < 5; k++) {
          g.fillStyle = 'rgba(120,90,58,.55)';
          g.beginPath(); g.arc(x + rnd(-9, 9), y + rnd(-5, 5) + 1.5, rnd(1.6, 3.4), 0, 7); g.fill();
          g.fillStyle = 'rgba(240,210,160,.6)';
          g.beginPath(); g.arc(x + rnd(-9, 9), y + rnd(-5, 5), rnd(1.2, 2.6), 0, 7); g.fill();
        }
      }
      for (let i = 0; i < 60; i++) { // sparse dry scrub dots
        const x = Math.random() * w, y = Math.random() * h;
        g.fillStyle = 'rgba(110,105,60,.5)';
        for (let k = 0; k < 6; k++) g.fillRect(x + rnd(-7, 7), y + rnd(-4, 4), 2.4, 2.4);
      }
    }
    if (map.id === 'snow') {
      // drift mounds: bright crest with a blue shadow crescent below
      for (let i = 0; i < 46; i++) {
        const x = Math.random() * w, y = Math.random() * h, rx = rnd(30, 95), ry = rx * rnd(0.28, 0.42), rot = rnd(-0.3, 0.3);
        blob(x, y + ry * 0.55, rx, ry, rot, 'rgba(150,180,215,.20)');
        blob(x, y, rx, ry, rot, 'rgba(255,255,255,.34)');
      }
      // sastrugi: faint wind-carved streaks
      g.lineWidth = 1.6;
      for (let i = 0; i < 70; i++) {
        const x = Math.random() * w, y = Math.random() * h, len = rnd(30, 90);
        g.strokeStyle = Math.random() < 0.5 ? 'rgba(160,190,225,.28)' : 'rgba(255,255,255,.4)';
        g.beginPath(); g.moveTo(x, y);
        g.quadraticCurveTo(x + len / 2, y + rnd(-6, 6), x + len, y + rnd(-4, 4)); g.stroke();
      }
      for (let i = 0; i < 2600; i++) { // sparkle
        g.fillStyle = Math.random() < 0.6 ? 'rgba(255,255,255,.95)' : 'rgba(185,215,250,.85)';
        g.fillRect(Math.random() * w, Math.random() * h, 1.7, 1.7);
      }
    }
    if (map.id === 'forest' || map.id === 'highway') {
      if (map.id === 'highway') { // mow bands across the pasture
        g.save(); g.translate(w / 2, h / 2); g.rotate(0.5);
        for (let x = -w; x < w; x += 64) {
          g.fillStyle = 'rgba(255,255,230,.055)'; g.fillRect(x, -h, 32, h * 2);
          g.fillStyle = 'rgba(20,50,15,.06)'; g.fillRect(x + 32, -h, 32, h * 2);
        }
        g.restore();
      }
      for (let i = 0; i < (map.id === 'forest' ? 30 : 24); i++) // clover / lush patches
        blob(Math.random() * w, Math.random() * h, rnd(22, 70), rnd(14, 40), rnd(0, 3),
          pick(['rgba(46,105,40,.30)', 'rgba(95,155,60,.26)', 'rgba(60,130,55,.28)']));
      for (let i = 0; i < (map.id === 'highway' ? 6200 : 4600); i++) { // grass blades
        g.strokeStyle = `rgba(${24 + Math.random() * 46 | 0},${95 + Math.random() * 75 | 0},${24 + Math.random() * 34 | 0},.55)`;
        const x = Math.random() * w, y = Math.random() * h;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-2.4, 2.4), y - rnd(3, 8)); g.stroke();
      }
      if (map.id === 'forest') {
        for (let i = 0; i < 22; i++) // leaf-litter drifts under the trees
          blob(Math.random() * w, Math.random() * h, rnd(20, 62), rnd(12, 34), rnd(0, 3),
            pick(['rgba(150,100,40,.30)', 'rgba(120,80,30,.30)', 'rgba(170,130,60,.24)', 'rgba(95,70,35,.28)']));
        g.strokeStyle = 'rgba(70,50,30,.5)'; g.lineWidth = 2; // twigs + root shadows
        for (let i = 0; i < 130; i++) {
          const x = Math.random() * w, y = Math.random() * h, a = rnd(0, Math.PI * 2), l = rnd(9, 30);
          g.beginPath(); g.moveTo(x, y);
          g.quadraticCurveTo(x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5 + rnd(-4, 4),
            x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
        }
        for (let i = 0; i < 500; i++) { // individual fallen leaves
          g.fillStyle = pick(['rgba(180,120,40,.6)', 'rgba(140,90,30,.6)', 'rgba(200,150,60,.55)']);
          g.fillRect(Math.random() * w, Math.random() * h, rnd(3, 6), rnd(2, 4));
        }
      } else {
        for (let i = 0; i < 16; i++) // dry summer patches
          blob(Math.random() * w, Math.random() * h, rnd(24, 66), rnd(14, 36), rnd(0, 3), 'rgba(175,160,90,.20)');
        for (let i = 0; i < 260; i++) { // wildflower dots (kid-safe colour)
          g.fillStyle = pick(['rgba(255,255,255,.85)', 'rgba(255,215,80,.85)', 'rgba(255,150,190,.8)']);
          g.beginPath(); g.arc(Math.random() * w, Math.random() * h, rnd(1.4, 2.6), 0, 7); g.fill();
        }
      }
    }
  }, { repeat });
  terrainTexCache.set(key, t);
  return t;
}
// Shared fine-noise bump for terrain (surface relief under low sun).
const terrainBumpTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) {
    const v = 90 + Math.random() * 90;
    g.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},.55)`;
    g.fillRect(Math.random() * w, Math.random() * h, rnd(1, 4), rnd(1, 4));
  }
  for (let i = 0; i < 60; i++) {
    const v = 100 + Math.random() * 60;
    g.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},.3)`;
    g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(10, 34), rnd(6, 18), rnd(0, 3), 0, 7); g.fill();
  }
}, { repeat: [14, 5] });

// Far ground (fog + terrain hide its edge). Colour follows the map.
// v1.9.1 BUG FIX (Waleed, real phone: "the ground comes in front"):
// this used to be ONE FLAT plane whose height followed only three
// sampled road heights (car / 40 m behind / 60 m ahead) minus 0.3 m.
// On a crest the road 100-200 m ahead dips metres below that plane,
// so the sheet sliced across the descending road and covered it
// (simulated worst case: 9.38 m above the road on Desert, 5-6.5 m on
// Snow/Forest/Highway). It is now a subdivided ribbon whose rows
// follow the actual road-height profile along its whole length,
// always below the road and below the side-terrain valleys, so it
// can never cover the road, the car or the view. Same single draw
// call (+~250 triangles); rows refresh only after 0.5 m of travel.
// v1.8 Phase 1 PBR conventions (shared materials; Phase 2/3 apply the same
// ladder): matte terrain/props roughness 0.85-1.0, metalness 0,
// envMapIntensity 0.25-0.4; painted/metal props roughness 0.3-0.5,
// metalness 0.3-0.6, env 0.6-0.9; glass/water/ice roughness <=0.15, env
// 1.2-1.7. envMapIntensity is the main anti-plastic lever with the PMREM
// sky env — matte surfaces still need a little sky bounce.
const farGroundMat = new THREE.MeshStandardMaterial({ color: currentMap.ground, bumpMap: terrainBumpTex, bumpScale: 1.0, roughness: 1, metalness: 0, envMapIntensity: 0.18 }); // v1.11
const farGroundGeo = new THREE.PlaneGeometry(1400, 1400, 1, 128);
farGroundGeo.rotateX(-Math.PI / 2); // local z = along-road, y = up
const farGround = new THREE.Mesh(farGroundGeo, farGroundMat);
farGround.receiveShadow = true;
farGround.frustumCulled = false; // rows displace; never cull the horizon
scene.add(farGround);
let farGroundLastDist = Infinity, farGroundLastMap = '';
let farRoadStrip = null; // v1.9.1: road continuation to the horizon (created with roadMat)
const farGroundRows = []; // {z, y} per ribbon row, for groundState()
function farGroundOffset() {
  // Below the road AND below the deepest side-terrain valley
  // (terrainHeight dips to about base - 0.25*amp): amp*0.28 + 0.25
  // keeps >=0.24 m clearance everywhere; flat City keeps its -0.05.
  const amp = currentMap.terrain.amp;
  return amp > 0 ? amp * 0.28 + 0.25 : 0.05;
}
function updateFarGround(force = false) {
  if (!force && currentMap.id === farGroundLastMap
      && Math.abs(hillDist - farGroundLastDist) < 0.5) return;
  farGroundLastDist = hillDist; farGroundLastMap = currentMap.id;
  const off = farGroundOffset();
  const pos = farGroundGeo.attributes.position;
  farGroundRows.length = 0;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const y = roadHeightAtZ(z) - off;
    pos.setY(i, y);
    if (i % 2 === 0) farGroundRows.push({ z, y }); // 2 verts per row
  }
  pos.needsUpdate = true;
  farGroundGeo.computeVertexNormals();
  if (farRoadStrip) { // v1.9.1: strip rows follow the same profile
    const sp = farRoadStrip.geometry.attributes.position;
    for (let i = 0; i < sp.count; i++) sp.setY(i, roadHeightAtZ(farRoadStrip.position.z + sp.getZ(i)) - 0.03);
    sp.needsUpdate = true;
    farRoadStrip.geometry.computeVertexNormals();
  }
}
updateFarGround(true);
// v1.9.1 read-only probe: worst far-ground-over-road clearance over
// the visible road (z +60..-460, ribbon interpolated between rows)
// plus the worst segment-terrain vertex over the road corridor.
function groundState() {
  let maxOver = -Infinity, worstZ = 0;
  const rows = farGroundRows;
  for (let z = 60; z >= -460; z -= 5) {
    let y = rows.length ? rows[rows.length - 1].y : 0;
    for (let i = 0; i + 1 < rows.length; i++) {
      if (z >= rows[i].z && z <= rows[i + 1].z) { // rows ascend in z
        const t = (z - rows[i].z) / Math.max(0.001, rows[i + 1].z - rows[i].z);
        y = rows[i].y + (rows[i + 1].y - rows[i].y) * t;
        break;
      }
    }
    const over = y - roadHeightAtZ(z);
    if (over > maxOver) { maxOver = over; worstZ = z; }
  }
  let terrainOver = -Infinity;
  for (const seg of segments) {
    const tp = seg.userData.terrain.geometry.attributes.position;
    for (let i = 0; i < tp.count; i++) {
      if (Math.abs(tp.getX(i)) > 6.2) continue;
      const over = tp.getY(i) - roadHeightAtZ(seg.position.z + tp.getZ(i));
      if (over > terrainOver) terrainOver = over;
    }
  }
  return { map: currentMap.id, offset: +farGroundOffset().toFixed(2),
    maxOverRoad: +maxOver.toFixed(3), worstZ,
    terrainOverRoad: +terrainOver.toFixed(3), rows: rows.length };
}

// ================= WORLD =================
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------- per-map road textures (same 12 m × 40 m strip, different surface) ----------
function roadTexture(base, opts = {}) {
  const t = canvasTex(512, 1024, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    paintAggregate(g, w, h, opts.aggDark || '#16130f', opts.aggLight || '#96887a', opts.aggN ?? 26000);
    paintRoadWear(g, w, h, opts);
    if (opts.leaves) { // fallen leaves gathered in the tyre bands + edges
      for (let i = 0; i < 900; i++) {
        const edgeBias = Math.random() < 0.55;
        const x = edgeBias ? (Math.random() < 0.5 ? rnd(0, 90) : rnd(w - 90, w)) : Math.random() * w;
        g.fillStyle = pick(['rgba(180,120,40,.55)', 'rgba(140,90,30,.55)', 'rgba(200,150,60,.5)', 'rgba(90,110,40,.55)', 'rgba(160,70,35,.45)']);
        g.save(); g.translate(x, Math.random() * h); g.rotate(rnd(0, 3));
        g.fillRect(0, 0, rnd(4, 9), rnd(2, 5)); g.restore();
      }
    }
    if (opts.iceSheen) { // polished icy patches on the cleared snow road
      for (let i = 0; i < 12; i++) {
        const x = rnd(60, w - 60), y = Math.random() * h;
        const gr = g.createRadialGradient(x, y, 4, x, y, rnd(40, 90));
        gr.addColorStop(0, 'rgba(170,200,230,.20)'); gr.addColorStop(1, 'rgba(170,200,230,0)');
        g.fillStyle = gr; g.fillRect(x - 95, y - 95, 190, 190);
      }
    }
    if (opts.slush) { // grey slush streaks churned in the tyre bands
      for (const lane of [-3.5, 0, 3.5]) for (const off of [-0.8, 0.8])
        for (let i = 0; i < 26; i++) {
          g.fillStyle = `rgba(168,192,218,${rnd(0.1, 0.3)})`;
          g.beginPath();
          g.ellipse(roadX(lane + off) + rnd(-16, 16), Math.random() * h, rnd(7, 15), rnd(26, 70), 0, 0, 7);
          g.fill();
        }
    }
    if (opts.sandStreaks) { // wind-blown sand sheets crossing the asphalt
      for (let i = 0; i < 22; i++) {
        g.fillStyle = `rgba(216,168,104,${rnd(0.1, 0.26)})`;
        g.beginPath();
        g.ellipse(Math.random() * w, Math.random() * h, rnd(50, 130), rnd(7, 16), rnd(-0.24, 0.24), 0, 7);
        g.fill();
      }
    }
    paintMarkings(g, w, h, opts);
    // drift LAST so sand/snow/dirt tongues lap over the edge lines
    if (opts.drift) paintEdgeDrift(g, w, h, opts.drift, opts.driftShadow, opts.driftReach ?? 46);
  });
  t.wrapT = THREE.RepeatWrapping; // per-segment UV shift (populateSegment)
  t.anisotropy = Math.min(anisotropyCap(), renderer.capabilities.getMaxAnisotropy()); // glancing-angle road
  return t;
}
// v1.8 Phase 2a per-map road character: desert = sun-bleached asphalt with
// sand drifted over the edges; snow = dark cleared asphalt (never white)
// with snow tongues + icy sheen; forest = dark leaf-strewn asphalt with
// dirt edges; highway = proper motorway (white markings only, cat's-eye
// studs, rumble grooves, no yellow centre).
const desertRoadTex = roadTexture('#65503a', { centre: 'yellow', centreCol: '#d8b45a', dash: '#efe4cc',
  aggDark: '#3a2c1c', aggLight: '#c8a878', tracks: 'rgba(52,36,16,.30)', cracks: 20, seams: 4,
  drift: 'rgba(216,168,104,.88)', driftShadow: 'rgba(170,124,68,.85)', driftReach: 54, sandStreaks: true, potholes: 4 });
const snowRoadTex = roadTexture('#343c46', { centre: 'yellow', centreCol: '#e8b81e', dash: '#f4f8fc',
  aggDark: '#14181e', aggLight: '#9ab2c4', tracks: 'rgba(16,24,36,.36)', cracks: 8, seams: 2, iceSheen: true,
  drift: 'rgba(238,244,250,.95)', driftShadow: 'rgba(168,192,218,.9)', driftReach: 52, slush: true, potholes: 2 });
const forestRoadTex = roadTexture('#2f2b25', { centre: 'yellow', centreCol: '#cfa83a', dash: '#e8e2d2', leaves: true,
  aggDark: '#171310', aggLight: '#7a6a52', tracks: 'rgba(34,22,10,.32)', cracks: 12,
  drift: 'rgba(96,74,46,.9)', driftShadow: 'rgba(58,42,24,.9)', driftReach: 44 });
const highwayRoadTex = roadTexture('#2c2f34', { centre: 'motorway', dash: '#f6f6f2', rumble: true,
  aggDark: '#101214', aggLight: '#8a929a', tracks: 'rgba(0,0,0,.20)', cracks: 6, seams: 2, patches: 4, potholes: 2 });
const ROAD_TEX = { city: null, desert: desertRoadTex, snow: snowRoadTex, forest: forestRoadTex, highway: highwayRoadTex }; // city keeps asphaltTex

// ---------- terrain height noise (value noise, smooth, deterministic per world pos) ----------
function hash2(ix, iz) { const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453; return s - Math.floor(s); }
function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz) * 2 - 1;
}
function terrainHeight(x, wz, amp) {
  // Task C: wz is screen z (existing callers); s is the along-road
  // coordinate. The corridor (|x| < 8: road + shoulders) sits exactly
  // on the road height, and the side terrain blends UP from that same
  // base instead of from a hard 0 — so dunes/hills beside the road
  // rise and fall with the road and nothing floats or sinks at the
  // shoulder. Noise is sampled in s (world-fixed), so adjacent
  // segments agree at their shared edge whenever they were baked.
  const s = hillDist - wz;
  const base = roadHeightAtS(s);
  const ax = Math.abs(x);
  if (ax < 8) return base;
  const ramp = Math.min(1, (ax - 8) / 9); // smooth rise from the shoulder
  // Phase E: per-map shaping. Desert dunes are long wind-blown swells
  // (low-frequency noise dominates, crest lines run across the wind);
  // forest/highway keep rolling mid-frequency hills; snow keeps the
  // sharper default mix. All callers share this function, so objects
  // placed with scatterOnTerrain() sit on the same heights the mesh shows.
  let n;
  if (currentMap.id === 'desert') {
    n = valueNoise(x * 0.02, s * 0.02) * 0.72 + valueNoise(x * 0.09 + 7, s * 0.09) * 0.28;
    const crest = Math.sin(s * 0.045 + valueNoise(x * 0.03, s * 0.01) * 2.2) * 0.22;
    n = n * 0.85 + crest * 0.35;
  } else if (currentMap.id === 'forest') {
    n = valueNoise(x * 0.035, s * 0.035) * 0.7 + valueNoise(x * 0.12 + 40, s * 0.12) * 0.3;
  } else if (currentMap.id === 'snow') {
    // v1.8 Phase 2a: smooth drift undulation with occasional sharper banks
    n = valueNoise(x * 0.03, s * 0.03) * 0.75 + valueNoise(x * 0.1 + 21, s * 0.1) * 0.25;
    n += Math.max(0, valueNoise(x * 0.055 + 63, s * 0.02)) * 0.35;
  } else if (currentMap.id === 'highway') {
    // v1.8 Phase 2a: rocky elevation character — ridged noise gives the
    // hills crests and cut faces instead of smooth pasture domes
    const ridge = 1 - Math.abs(valueNoise(x * 0.04 + 17, s * 0.04));
    n = valueNoise(x * 0.035, s * 0.035) * 0.55 + (ridge - 0.55) * 0.65 + valueNoise(x * 0.13 + 40, s * 0.13) * 0.22;
  } else {
    n = valueNoise(x * 0.045, s * 0.045) * 0.65 + valueNoise(x * 0.11 + 40, s * 0.11) * 0.35;
  }
  return base + Math.max(0, n) * amp * ramp + n * amp * 0.25 * ramp;
}
// Task C: 10 length subdivisions (was 6) so the terrain bend follows
// the road profile smoothly; same draw calls, a few hundred more verts.
const terrainGeoBase = new THREE.PlaneGeometry(150, SEG_LEN, 40, 12); // v1.8 Phase 2a: denser mesh — smoother hills + finer vertex tint/AO (+~7k tris total)
terrainGeoBase.rotateX(-Math.PI / 2);
// v1.8 Phase 1 baked vertex AO (cheap AO approximation — no SSAO pass):
// displaceTerrain() writes a grayscale vertex colour per terrain vertex —
// valleys and steep faces darker, crests full brightness — so rolling
// terrain keeps its modelling even where the shadow map does not reach.
terrainGeoBase.setAttribute('color', new THREE.BufferAttribute(
  new Float32Array(terrainGeoBase.attributes.position.count * 3).fill(1), 3));
const terrainMat = new THREE.MeshStandardMaterial({ color: currentMap.terrain.color, bumpMap: terrainBumpTex, bumpScale: 1.2, roughness: 1, metalness: 0, envMapIntensity: 0.24, vertexColors: true }); // v1.11
function displaceTerrain(mesh, segZ, amp) {
  const pos = mesh.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, terrainHeight(pos.getX(i), segZ + pos.getZ(i), amp) - 0.06);
  }
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
  mesh.geometry.computeBoundingSphere(); // v1.9.1: displaced bounds
  const col = mesh.geometry.attributes.color, nor = mesh.geometry.attributes.normal;
  // v1.8 Phase 2a: macro vertex tint (dry/lush, warm/cool patches at
  // ~30 m scale) multiplied by the baked AO — breaks the ground-texture
  // tiling at distance for zero extra draw calls. World-fixed noise, so
  // adjacent segments agree at their shared edge.
  const TINT = {
    desert: [[0.86, 0.76, 0.62], [1.07, 1.0, 0.88]],
    snow: [[0.90, 0.95, 1.06], [1.03, 1.03, 1.02]],
    forest: [[0.78, 0.92, 0.74], [1.06, 1.09, 0.90]],
    highway: [[0.82, 0.94, 0.76], [1.08, 1.08, 0.88]],
    city: [[1, 1, 1], [1, 1, 1]],
  }[currentMap.id] || [[1, 1, 1], [1, 1, 1]];
  for (let i = 0; i < pos.count; i++) {
    const rel = amp > 0 ? Math.max(0, Math.min(1, (pos.getY(i) + 0.06 - roadHeightAtZ(segZ + pos.getZ(i))) / amp)) : 1;
    // v1.11 baked AO: deeper valley/slope shading (the Low shadow-map
    // substitute) + a contact strip where terrain meets the shoulder.
    const edge = 0.87 + 0.13 * Math.max(0, Math.min(1, (Math.abs(pos.getX(i)) - 10) / 6));
    const ao = (0.72 + 0.28 * rel) * (0.78 + 0.22 * Math.max(0, nor.getY(i))) * edge;
    const sCoord = hillDist - (segZ + pos.getZ(i));
    const m = 0.5 + 0.5 * valueNoise(pos.getX(i) * 0.03 + 9, sCoord * 0.03);
    const m2 = 0.5 + 0.5 * valueNoise(pos.getX(i) * 0.011 + 47, sCoord * 0.011);
    const mixv = Math.max(0, Math.min(1, m * 0.65 + m2 * 0.55 - 0.1));
    col.setXYZ(i,
      ao * (TINT[0][0] + (TINT[1][0] - TINT[0][0]) * mixv),
      ao * (TINT[0][1] + (TINT[1][1] - TINT[0][1]) * mixv),
      ao * (TINT[0][2] + (TINT[1][2] - TINT[0][2]) * mixv));
  }
  col.needsUpdate = true;
}

// ---------- vertex-colour scenery: one mesh per object (merged parts, painted) ----------
// v1.10 surface detail: two procedural multiply textures break the
// flat-colour primitive look that read as cartoon. grainTex adds fine
// surface grain to every vertex-colour prop; leafTex dapples foliage
// with clustered leaf light/shade. Both tile, both near-white so the
// baked vertex colours keep their hue; zero extra draw calls (the
// foliage clutter bucket below is one more merged mesh per segment).
const grainTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) {
    const v = 165 + Math.random() * 90;
    g.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},${0.25 + Math.random() * 0.4})`;
    g.fillRect(Math.random() * w, Math.random() * h, rnd(1, 3), rnd(1, 3));
  }
  for (let i = 0; i < 90; i++) { // soft blotches
    const v = 175 + Math.random() * 70;
    g.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},.18)`;
    g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(8, 30), rnd(5, 16), rnd(0, 3), 0, 7); g.fill();
  }
}, { repeat: [3, 3] });
const leafTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#c9c9c9'; g.fillRect(0, 0, w, h);
  // clustered leaf dapple: dark pockets, mid leaves, sunlit tips
  for (let c = 0; c < 260; c++) {
    const cx = Math.random() * w, cy = Math.random() * h;
    for (let i = 0; i < 14; i++) {
      const v = 70 + Math.random() * 185;
      g.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},${0.35 + Math.random() * 0.45})`;
      g.save();
      g.translate(cx + rnd(-16, 16), cy + rnd(-16, 16));
      g.rotate(rnd(0, Math.PI));
      g.beginPath(); g.ellipse(0, 0, rnd(3, 7), rnd(1.6, 3.2), 0, 0, 7); g.fill();
      g.restore();
    }
  }
  for (let i = 0; i < 500; i++) { // bright leaf glints
    g.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.5})`;
    g.fillRect(Math.random() * w, Math.random() * h, rnd(1.5, 3.5), rnd(1, 2));
  }
}, { repeat: [2, 2] });
const vertMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: grainTex, bumpMap: grainTex, bumpScale: 0.45, roughness: 0.88, metalness: 0, envMapIntensity: 0.3 }); // v1.11 matte scenery, grain detail kept
const foliageMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: leafTex, bumpMap: leafTex, bumpScale: 0.8, roughness: 0.94, metalness: 0, envMapIntensity: 0.26 }); // v1.11 leaves are not glossy
const vertMatShiny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.65, envMapIntensity: 0.75 }); // v1.11 galvanised steel: metallic, not chrome-plastic
function paint(geo, hex) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
function merged(parts) {
  // v1.11 Phase 4: rounded-box (extrude, non-indexed) parts may mix with
  // indexed box/cylinder parts in vehicle detail merges — normalise first.
  if (parts.some(g => !g.index) && parts.some(g => g.index))
    parts = parts.map(g => g.index ? g.toNonIndexed() : g);
  const g = mergeGeometries(parts);
  if (!g) throw new Error('mergeGeometries failed: indexed and non-indexed parts must not be mixed in one mesh');
  g.computeVertexNormals(); return g;
}
function coneAt(r, h, x, y, z, hex) { const g = new THREE.ConeGeometry(r, h, 8); g.translate(x, y, z); return paint(g, hex); }
function boxAt(w, h, d, x, y, z, hex) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return paint(g, hex); }
function cylAt(rt, rb, h, x, y, z, hex, seg = 8) { const g = new THREE.CylinderGeometry(rt, rb, h, seg); g.translate(x, y, z); return paint(g, hex); }
function sphAt(r, x, y, z, hex, sx = 1, sy = 1, sz = 1) { const g = new THREE.SphereGeometry(r, 8, 6); g.scale(sx, sy, sz); g.translate(x, y, z); return paint(g, hex); }
// v1.8 Phase 2a geometry helpers: organic jitter + vertex-colour gradients
// so merged clutter reads as modelled forms (foliage depth, rock strata,
// snow shading) instead of flat-colour primitives. All zero extra draw
// calls — the detail is baked into the same merged segment mesh.
// Quality-scaled scatter: Low thins small ground cover (grass/ferns/rocks)
// and foliage detail; trees/landmarks keep their count so each map keeps
// its identity on every preset. Read at populate/recycle time.
function vegDetail() { const q = save.settings.graphics; return q === 'low' ? 0 : q === 'medium' ? 1 : 2; } // high + ultra full scatter
function scatterCount(n) { return Math.max(1, Math.round(n * [0.55, 0.8, 1][vegDetail()])); }
function hash3(x, y, z, seed) {
  const v = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed * 17.17) * 43758.5453;
  return v - Math.floor(v);
}
// Displace vertices radially from the geometry origin (call BEFORE
// translating into place). Hash is position-based, so duplicated seam
// vertices move together and the mesh never tears.
function jitterRadial(geo, amt, seed = 1) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const len = Math.sqrt(x * x + y * y + z * z) || 1;
    const d = (hash3(x, y, z, seed) - 0.5) * 2 * amt;
    pos.setXYZ(i, x + (x / len) * d, y + (y / len) * d * 0.7, z + (z / len) * d);
  }
  pos.needsUpdate = true;
  return geo;
}
// Vertex-colour gradient between two heights, with per-vertex variation.
const _gc1 = new THREE.Color(), _gc2 = new THREE.Color();
function paintGradient(geo, y0, y1, hexBot, hexTop, vary = 0.06) {
  _gc1.set(hexBot); _gc2.set(hexTop);
  const pos = geo.attributes.position, n = pos.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const f = Math.max(0, Math.min(1, (pos.getY(i) - y0) / Math.max(0.001, y1 - y0)));
    const v = 1 + (hash3(pos.getX(i), pos.getY(i), pos.getZ(i), 7) - 0.5) * 2 * vary;
    arr[i * 3] = (_gc1.r + (_gc2.r - _gc1.r) * f) * v;
    arr[i * 3 + 1] = (_gc1.g + (_gc2.g - _gc1.g) * f) * v;
    arr[i * 3 + 2] = (_gc1.b + (_gc2.b - _gc1.b) * f) * v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
// Horizontal rock strata bands with a wobbling boundary (mesas/buttes).
function paintStrata(geo, y0, y1, bands) {
  const cols = bands.map(b => new THREE.Color(b));
  const pos = geo.attributes.position, n = pos.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const wob = Math.sin(Math.atan2(z, x) * 3 + y * 0.35) * 0.06;
    const f = Math.max(0, Math.min(0.999, (y - y0) / Math.max(0.001, y1 - y0) + wob));
    const c = cols[Math.floor(f * cols.length)];
    const v = (1 + (hash3(x, y, z, 11) - 0.5) * 0.16) * (0.86 + hash3(Math.round(Math.atan2(z, x) * 9), 0, 12, 13) * 0.24); // varnish streaks
    arr[i * 3] = c.r * v; arr[i * 3 + 1] = c.g * v; arr[i * 3 + 2] = c.b * v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
// v1.11 Phase 3 silhouette helpers. clusterAt: a jittered icosahedron
// leaf/rock clump (20 tris, flat facets + leaf dapple) replacing the
// 56-90 tri smooth sphere lobes — the saving funds MORE, smaller,
// offset clumps with gaps, which is what breaks the lollipop read.
// mergeVertices makes the polyhedron indexed so it merges with the
// indexed cone/cylinder/box parts in the same clutter bucket.
function clusterAt(r, x, y, z, hexBot, hexTop, sx = 1, sy = 1, sz = 1, seed = 1) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(r, 0));
  g.scale(sx, sy, sz);
  jitterRadial(g, r * 0.16, seed * 13.7 + x * 3.1 + z * 5.3);
  g.rotateY(hash3(x, y, z, seed) * Math.PI * 2);
  { // spherical UVs so the leaf-dapple texture breaks up the facets
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, Math.atan2(pos.getZ(i), pos.getX(i)) / (Math.PI * 2) + 0.5,
        pos.getY(i) / (2 * r * sy) + 0.5);
    }
    uv.needsUpdate = true;
  }
  paintGradient(g, -r * sy, r * sy, hexBot, hexTop, 0.2);
  g.translate(x, y, z);
  return g;
}
// Tapered limb/branch between two points (open-ended: ends hide inside
// the trunk/canopy/body it joins). 5-6 sides = 10-12 tris.
function limbAt(x0, y0, z0, x1, y1, z1, r0, r1, hex, seg = 5) {
  const from = new THREE.Vector3(x0, y0, z0), to = new THREE.Vector3(x1, y1, z1);
  const len = from.distanceTo(to);
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
  paintGradient(g, -len / 2, len / 2, new THREE.Color(hex).multiplyScalar(0.72).getHex(), hex, 0.05);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0), to.sub(from).normalize()));
  g.translate(x0, y0, z0);
  return g;
}
// Low-seg rounded ball for people/animals (sphere 7x5, gradient shaded).
function ballAt(r, x, y, z, hex, sx = 1, sy = 1, sz = 1) {
  const g = new THREE.SphereGeometry(r, 7, 5);
  g.scale(sx, sy, sz);
  paintGradient(g, -r * sy, r * sy,
    new THREE.Color(hex).multiplyScalar(0.74).getHex(),
    new THREE.Color(hex).multiplyScalar(1.14).getHex(), 0.04);
  g.translate(x, y, z);
  return g;
}
// One irregular pine tier: capped 10-side cone whose bottom ring droops
// and flares unevenly per vertex (branch-layer silhouette, never a
// smooth Christmas-tree cone), apex nudged off-axis, dark underside ->
// lit top, patchy snow settled on the upper surface when snowy.
function pineTierAt(r, h, x, y, z, gBot, gTop, seed, snowy) {
  const g = new THREE.ConeGeometry(r, h, 9, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
    const ang = Math.atan2(vz, vx);
    if (vy < -h * 0.3) { // bottom ring: uneven droop + flare
      const k = 1 + (hash3(Math.cos(ang) * 3, 0, Math.sin(ang) * 3, seed) - 0.5) * 0.42;
      pos.setX(i, vx * k); pos.setZ(i, vz * k);
      pos.setY(i, vy - hash3(Math.sin(ang) * 4, 1, Math.cos(ang) * 4, seed) * h * 0.34);
    } else if (vy > h * 0.3) { // apex off-axis
      pos.setX(i, vx + (hash3(seed, 2, 3, 4) - 0.5) * r * 0.3);
      pos.setZ(i, vz + (hash3(seed, 5, 6, 7) - 0.5) * r * 0.3);
    }
  }
  pos.needsUpdate = true;
  paintGradient(g, -h / 2, h / 2, gBot, gTop, 0.17);
  if (snowy) { // snow settles patchily on top, green shows through
    const col = g.attributes.color, snow = new THREE.Color(0xeef4fa);
    for (let i = 0; i < pos.count; i++) {
      const f = Math.max(0, Math.min(1, (pos.getY(i) / h + 0.5 - 0.42) * 2.1));
      const patch = hash3(pos.getX(i) * 2, pos.getY(i), pos.getZ(i) * 2, seed + 9);
      const m = f * (patch > 0.32 ? 0.92 : 0.25);
      col.setXYZ(i,
        col.getX(i) + (snow.r - col.getX(i)) * m,
        col.getY(i) + (snow.g - col.getY(i)) * m,
        col.getZ(i) + (snow.b - col.getZ(i)) * m);
    }
    col.needsUpdate = true;
  }
  g.rotateY(hash3(seed, 8, 9, 10) * Math.PI * 2);
  g.translate(x, y, z);
  return g;
}


function makePine(variant, snowy) {
  // v1.11 Phase 3: 5-7 irregular drooping tiers (pineTierAt) over a
  // visible tapered trunk with root flare and a few bare lower branch
  // stubs — a layered conifer silhouette, never stacked smooth cones.
  // Snow is painted patchily onto tier tops (no separate drape cones).
  const h = [4.2, 5.6, 7.2, 8.6][variant % 4];
  const greens = [[0x14361a, 0x2f7030], [0x1a4520, 0x3a7d34], [0x11301a, 0x29632c], [0x1e4c24, 0x438c34]];
  const [gBot, gTop] = greens[variant % 4];
  const narrow = variant % 4 === 3 ? 0.68 : variant % 4 === 1 ? 0.88 : 1;
  const detail = vegDetail();
  const lean = rnd(-0.035, 0.035);
  const trunk = new THREE.CylinderGeometry(0.09, 0.26, h * 0.46, 7);
  paintGradient(trunk, -h * 0.23, h * 0.23, 0x352612, 0x644628, 0.09);
  trunk.translate(0, h * 0.23, 0);
  const flare = new THREE.ConeGeometry(0.46, 0.55, 7);
  paint(flare, 0x43301e); flare.translate(0, 0.16, 0);
  const parts = [trunk, flare];
  // bare branch stubs below the lowest tier (dead lower branches)
  const stubs = detail === 0 ? 2 : 4;
  for (let i = 0; i < stubs; i++) {
    const a = (i / stubs) * Math.PI * 2 + rnd(-0.5, 0.5), sy = h * rnd(0.2, 0.32);
    parts.push(limbAt(0, sy, 0, Math.cos(a) * h * 0.17, sy - h * 0.035, Math.sin(a) * h * 0.17, 0.045, 0.018, 0x4e3a26));
  }
  const tiers = 5 + detail + (variant % 2);
  const maxR = h * 0.31 * narrow;
  for (let i = 0; i < tiers; i++) {
    const f = tiers === 1 ? 0 : i / (tiers - 1);
    const ty = h * (0.34 + f * 0.54);
    const tr = Math.max(h * 0.045, maxR * Math.pow(1 - f, 0.72) * rnd(0.9, 1.1));
    const th = h * 0.34 * (1 - f * 0.3);
    // lower tiers darker (self-shaded), upper tiers catch the light
    const bot = new THREE.Color(gBot).multiplyScalar(0.8 + f * 0.35).getHex();
    const top = new THREE.Color(gTop).multiplyScalar(0.85 + f * 0.3).getHex();
    parts.push(pineTierAt(tr, th, rnd(-0.09, 0.09) + lean * ty, ty, rnd(-0.09, 0.09), bot, top, variant * 31 + i * 7 + h, snowy));
  }
  // leader spike, snow-tipped on snowy pines
  parts.push(pineTierAt(h * 0.05 * narrow, h * 0.2, lean * h * 0.95, h * 0.95, 0, gBot, snowy ? 0xdfeaf4 : gTop, variant * 17 + 3, snowy));
  const m = new THREE.Mesh(merged(parts), foliageMat);
  m.userData.bucket = 'foliage';
  m.scale.set(rnd(0.85, 1.2), rnd(0.85, 1.3), rnd(0.85, 1.2));
  m.rotation.y = rnd(0, Math.PI * 2);
  m.rotation.z = lean;
  m.castShadow = true;
  return m;
}

function makeCactus(variant = 0) {
  // v1.8 Phase 2a: three desert forms with rounded caps, gradients and
  // flowers — saguaro with elbow arms, ribbed barrel cluster, prickly
  // pear with fruit. Kid-safe colour pop, never spiky-scary.
  const ribbed = (g, ribs = 9, amt = 0.055) => { // vertical cactus ribs
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), a = Math.atan2(z, x);
      const k = 1 + Math.sin(a * ribs) * amt;
      pos.setX(i, x * k); pos.setZ(i, z * k);
    }
    pos.needsUpdate = true; return g;
  };
  const flower = (x, y, z) => {
    const f = new THREE.ConeGeometry(0.14, 0.22, 6);
    paint(f, pick([0xff8fb0, 0xffc21c, 0xff7a5c]));
    f.translate(x, y, z);
    return f;
  };
  if (variant % 3 === 1) { // barrel cluster
    const parts = [];
    for (const [x, z, r] of [[0, 0, 0.7], [0.75, 0.25, 0.5], [-0.65, 0.3, 0.45]]) {
      const b = new THREE.SphereGeometry(r, 10, 6);
      b.scale(1, 0.82, 1); ribbed(b, 11, 0.05);
      jitterRadial(b, r * 0.05, x * 9 + z * 4);
      paintGradient(b, -r * 0.82, r * 0.82, 0x2e5e28, pick([0x55883e, 0x4a8a3a, 0x63984a]), 0.08);
      b.translate(x, r * 0.62, z);
      parts.push(b, flower(x, r * 1.42, z));
    }
    const m = new THREE.Mesh(merged(parts), foliageMat);
    m.userData.bucket = 'foliage';
    m.scale.setScalar(rnd(0.8, 1.3)); m.castShadow = true;
    return m;
  }
  if (variant % 3 === 2) { // prickly pear: flattened pads + fruit dots
    const parts = [];
    for (let i = 0; i < 6; i++) {
      const pad = new THREE.SphereGeometry(0.55, 8, 6);
      pad.scale(1, 1.25, 0.22);
      jitterRadial(pad, 0.05, i * 7 + 2);
      paintGradient(pad, -0.68, 0.68, 0x26542a, pick([0x3f7a38, 0x4c8038, 0x376e34]), 0.1);
      pad.rotateZ(rnd(-0.7, 0.7)); pad.rotateY(rnd(0, Math.PI));
      pad.translate(rnd(-0.7, 0.7), 0.55 + rnd(0, 0.9), rnd(-0.4, 0.4));
      parts.push(pad);
    }
    for (let i = 0; i < 4; i++) {
      const fruit = new THREE.SphereGeometry(0.09, 6, 5);
      paint(fruit, 0xd84a6a);
      fruit.translate(rnd(-0.8, 0.8), rnd(0.9, 1.7), rnd(-0.45, 0.45));
      parts.push(fruit);
    }
    const m = new THREE.Mesh(merged(parts), foliageMat);
    m.userData.bucket = 'foliage';
    m.scale.setScalar(rnd(0.9, 1.4)); m.castShadow = true;
    return m;
  }
  // saguaro: gradient trunk, rounded caps, elbow arms, flower crown
  const parts = [];
  const trunk = ribbed(new THREE.CylinderGeometry(0.27, 0.36, 2.6, 12), 10, 0.06);
  paintGradient(trunk, -1.3, 1.3, 0x2a5e2a, 0x4a8a3a, 0.07);
  trunk.translate(0, 1.3, 0);
  parts.push(trunk);
  const cap = new THREE.SphereGeometry(0.27, 9, 6);
  paintGradient(cap, -0.27, 0.27, 0x3d7a3a, 0x57a83a);
  cap.translate(0, 2.6, 0);
  parts.push(cap, flower(0, 2.95, 0));
  for (const [side, ay, ah] of [[1, 1.5, 1.15], [-1, 1.12, 0.85]]) {
    const elbow = new THREE.SphereGeometry(0.21, 8, 6);
    paint(elbow, 0x357a32); elbow.translate(side * 0.72, ay, 0);
    const horiz = new THREE.CylinderGeometry(0.19, 0.19, 0.72, 8);
    paint(horiz, 0x357a32); horiz.rotateZ(Math.PI / 2); horiz.translate(side * 0.38, ay, 0);
    const vert = ribbed(new THREE.CylinderGeometry(0.18, 0.2, ah, 10), 8, 0.06);
    paintGradient(vert, -ah / 2, ah / 2, 0x2e6b2e, 0x4a8a3a);
    vert.translate(side * 0.72, ay + ah / 2, 0);
    const acap = new THREE.SphereGeometry(0.18, 8, 6);
    paint(acap, 0x57a83a); acap.translate(side * 0.72, ay + ah, 0);
    parts.push(elbow, horiz, vert, acap);
  }
  const m = new THREE.Mesh(merged(parts), foliageMat);
  m.userData.bucket = 'foliage';
  m.scale.setScalar(rnd(0.8, 1.4)); m.castShadow = true;
  return m;
}
function makeAgave() {
  // Blue-green rosette: pointed leaves radiating from a low centre.
  const parts = [];
  for (let i = 0; i < 12; i++) {
    const leaf = new THREE.ConeGeometry(0.2, rnd(1.05, 1.45), 4);
    leaf.scale(1, 1, 0.28);
    paintGradient(leaf, -0.65, 0.65, 0x3d6a5c, pick([0x6a9c86, 0x5c8c7a, 0x7aa892]));
    leaf.rotateX(0.9 + rnd(-0.25, 0.25));
    leaf.rotateY((i / 12) * Math.PI * 2 + rnd(-0.2, 0.2));
    leaf.translate(0, 0.42, 0);
    parts.push(leaf);
  }
  const m = new THREE.Mesh(merged(parts), foliageMat);
  m.userData.bucket = 'foliage';
  m.scale.setScalar(rnd(0.8, 1.3)); m.castShadow = true;
  return m;
}

// ---------- Phase E builders: varied trees, undergrowth, dunes, drifts ----------
// All return a single merged vertex-colour mesh, so a whole segment's worth
// can be baked into ONE merged clutter mesh (see clutterBuilder below) —
// the Phase D pattern, applied to the other four maps.

function makeBroadleaf(variant = 0) {
  // v1.11 Phase 3: branched trunk (branches on EVERY preset — they are
  // 10 tris each) carrying 9-14 small offset leaf clusters in two
  // layers with real gaps and per-cluster colour variation, instead of
  // a few big smooth lobes merging into one lollipop mass on Low.
  const h = [3.6, 4.6, 5.8][variant % 3];
  const detail = vegDetail();
  const lean = rnd(-0.05, 0.05);
  const trunk = new THREE.CylinderGeometry(0.12, 0.32, h * 0.5, 7);
  paintGradient(trunk, -h * 0.25, h * 0.25, 0x352612, 0x644628, 0.09);
  trunk.translate(0, h * 0.25, 0);
  const flare = new THREE.ConeGeometry(0.55, 0.6, 7);
  paint(flare, 0x43301e); flare.translate(0, 0.18, 0);
  const parts = [trunk, flare];
  // root toes gripping the ground
  for (let i = 0; i < 2; i++) {
    const a = (i / 2) * Math.PI * 2 + rnd(-0.4, 0.4);
    parts.push(limbAt(0, 0.32, 0, Math.cos(a) * 0.62, 0.02, Math.sin(a) * 0.62, 0.09, 0.03, 0x4e3a26));
  }
  const lobeCols = [[0x143c1c, 0x3f8c3e], [0x1a4a20, 0x528c30], [0x11341a, 0x337a34], [0x1e4c22, 0x5c9c38], [0x2a521e, 0x7a9c34]];
  const clusters = [9, 12, 15][detail] + (variant % 3);
  const centres = [];
  for (let i = 0; i < clusters; i++) {
    const a = (i / clusters) * Math.PI * 2 + rnd(-0.55, 0.55);
    const rr = rnd(0.2, 1.25) * (h / 4.6);
    const cy = h * (0.54 + rnd(0, 0.42)) + (rr < 0.5 ? h * 0.1 : 0);
    centres.push([Math.cos(a) * rr + lean * cy, cy, Math.sin(a) * rr]);
  }
  centres.push([lean * h * 0.92, h * 0.94, 0]);
  // main branches from the trunk fork out to the outer clusters
  const forkY = h * 0.46;
  const nBr = detail === 0 ? 3 : 5;
  for (let i = 0; i < nBr; i++) {
    const [cx, cy, cz] = centres[(i * 2 + 1) % (centres.length - 1)];
    const mx = cx * 0.45, mz = cz * 0.45, my = forkY + (cy - forkY) * 0.45;
    parts.push(limbAt(lean * forkY, forkY, 0, mx, my, mz, 0.085, 0.05, 0x54402a));
    parts.push(limbAt(mx, my, mz, cx * 0.92, cy - 0.18, cz * 0.92, 0.05, 0.022, 0x5e4a30));
  }
  centres.forEach(([cx, cy, cz], i) => {
    const [bot, top] = pick(lobeCols);
    const r = rnd(0.46, 0.82) * (h / 4.6);
    parts.push(clusterAt(r, cx, cy, cz, bot, top, rnd(1.0, 1.3), rnd(0.78, 1.0), rnd(0.95, 1.25), i * 3 + variant));
  });
  const m = new THREE.Mesh(merged(parts), foliageMat);
  m.userData.bucket = 'foliage';
  m.scale.set(rnd(0.9, 1.4), rnd(0.9, 1.5), rnd(0.9, 1.4));
  m.rotation.y = rnd(0, Math.PI * 2);
  m.rotation.z = lean;
  m.castShadow = true;
  return m;
}


function makeFern() {
  // v1.11 Phase 3: tapered drooping fronds (flattened open cones) in
  // two rings over a dark centre clump — reads as undergrowth, not
  // green boxes. Detail tail: drops beyond the far LOD limit.
  const parts = [clusterAt(0.3, 0, 0.22, 0, 0x1a421e, 0x357a30, 1.25, 0.6, 1.25, 5)];
  const ring = (count, len, tilt, bot, top) => {
    for (let i = 0; i < count; i++) {
      const frond = new THREE.ConeGeometry(0.17, len, 4, 1, true);
      frond.scale(1, 1, 0.32);
      frond.translate(0, len / 2, 0);
      paintGradient(frond, 0, len, bot, top, 0.12);
      frond.rotateX(tilt + rnd(-0.16, 0.16));
      frond.rotateY((i / count) * Math.PI * 2 + rnd(-0.3, 0.3));
      frond.translate(0, 0.08, 0);
      parts.push(frond);
    }
  };
  ring(vegDetail() === 0 ? 6 : 9, 1.15, 0.78, 0x1e4c22, 0x4c9c3a);
  if (vegDetail() > 0) ring(4, 0.82, 0.38, 0x265c28, 0x66aa42);
  const m = new THREE.Mesh(merged(parts), foliageMat);
  m.userData.bucket = 'foliage';
  m.scale.setScalar(rnd(0.8, 1.35));
  m.rotation.y = rnd(0, Math.PI * 2);
  m.castShadow = true;
  return m;
}

function makeGrassTuft() {
  // v1.8 Phase 2a: denser gradient blades, count scaled by quality.
  const parts = [];
  const n = [5, 7, 9][vegDetail()];
  for (let i = 0; i < n; i++) {
    const bh = rnd(0.45, 0.78);
    const blade = new THREE.ConeGeometry(0.055, bh, 4, 1, true); // open: half the tris, base never seen
    blade.translate(0, bh / 2, 0);
    paintGradient(blade, 0, bh, 0x335e28, pick([0x749c42, 0x8fae4e, 0x5c8a36, 0xa8a856]));
    blade.rotateZ(rnd(-0.28, 0.28));
    blade.rotateX(rnd(-0.2, 0.2));
    blade.translate(rnd(-0.24, 0.24), 0, rnd(-0.24, 0.24));
    parts.push(blade);
  }
  const m = new THREE.Mesh(merged(parts), foliageMat);
  m.userData.bucket = 'foliage';
  return m;
}
function makeLeafLitter(n = 40) {
  // Fallen leaves scattered on the road surface (flat quads, autumn colours).
  const parts = [];
  const cols = [0xb47828, 0x8c5a1e, 0xc8963c, 0x6a7a28, 0x9a6a20];
  for (let i = 0; i < n; i++) {
    const q = new THREE.PlaneGeometry(rnd(0.14, 0.24), rnd(0.1, 0.18));
    q.rotateX(-Math.PI / 2 + rnd(-0.15, 0.15));
    q.rotateY(rnd(0, Math.PI * 2));
    q.translate(rnd(-5.5, 5.5), 0.03, rnd(-19, 19));
    paint(q, pick(cols));
    parts.push(q);
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.receiveShadow = true;
  return m;
}

function makeSnowRock() {
  // v1.11 Phase 3: jittered rock cluster with a patchy snow cap sunk
  // into its top (not a smooth white dome).
  const r = rnd(0.5, 1.0);
  const parts = [
    clusterAt(r, 0, r * 0.4, 0, 0x4c545e, pick([0x8a949e, 0x7c868f, 0x98a2aa]), 1.2, 0.78, 1.05, r * 31),
    clusterAt(r * 0.72, rnd(-0.14, 0.14), r * 0.78, rnd(-0.14, 0.14), 0xb9cde2, 0xf6fafc, 1.25, 0.4, 1.1, r * 17),
  ];
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.scale.set(rnd(0.85, 1.5), rnd(0.75, 1.05), rnd(0.85, 1.4));
  m.rotation.y = rnd(0, Math.PI * 2);
  m.castShadow = true;
  return m;
}


function makeSnowDrift(len = 5) {
  // v1.11 Phase 3: plough bank of overlapping jittered snow mounds
  // (cluster geometry, blue-shadowed bases, bright crests) with a
  // dirty slush toe where the plough scraped the road edge.
  const parts = [];
  const n = 5;
  for (let i = 0; i < n; i++) {
    const r = rnd(0.7, 1.2);
    parts.push(clusterAt(r, (i - (n - 1) / 2) * len / n, r * 0.34, rnd(-0.32, 0.32),
      0xa9c0da, 0xf8fbfc, 1.3, 0.55, 1.05, i * 23 + len));
  }
  parts.push(clusterAt(len * 0.42, 0, 0.1, 0.72, 0x8fa4ba, 0xc4d4e4, 1, 0.22, 0.5, len * 3)); // slush toe
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.rotation.y = rnd(-0.15, 0.15);
  m.castShadow = true;
  return m;
}


function makeDune(size = 1) {
  // v1.11 Phase 3: wind-shaped dune — asymmetric profile (gentle
  // windward slope, steep slip face), offset crest ridge, colour by
  // face so the crest line reads in flat desert light. Sandstorm
  // system/parameters untouched; this is scenery only.
  const r = rnd(6, 10), sx = rnd(1.25, 1.8), sy = rnd(0.24, 0.34);
  const body = new THREE.SphereGeometry(r, 11, 7);
  body.scale(sx, sy, 1);
  const pos = body.attributes.position, col = new Float32Array(pos.count * 3);
  const lit = new THREE.Color(0xe8bc7c), mid = new THREE.Color(0xd2a05e), shade = new THREE.Color(0xa8763e);
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i); const z = pos.getZ(i);
    // slip face: pull the +x flank in and down, crest shifts windward
    const fx = x / (r * sx);
    if (fx > 0.15) { y *= 1 - (fx - 0.15) * 0.55; x *= 0.92; }
    y += Math.max(0, 1 - Math.abs(fx + 0.18) * 2.4) * r * sy * 0.35; // crest ridge
    pos.setXYZ(i, x, y, z);
    const f = Math.max(0, Math.min(1, y / (r * sy) * 0.5 + 0.5));
    const c = shade.clone().lerp(mid, f).lerp(lit, Math.max(0, f - 0.55) * 1.6);
    if (fx > 0.2) c.lerp(shade, 0.35); // slip face in shade
    const v = 1 + (hash3(x, y, z, 7) - 0.5) * 0.07;
    col[i * 3] = c.r * v; col[i * 3 + 1] = c.g * v; col[i * 3 + 2] = c.b * v;
  }
  pos.needsUpdate = true;
  body.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(merged([body]), vertMat);
  m.rotation.y = rnd(0, Math.PI);
  m.scale.setScalar(size * rnd(0.85, 1.15));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function makeButte() {
  // v1.11 Phase 3: elongated eroded butte — strata tiers stretched
  // along one axis, offset caprock slab, talus boulders at the foot.
  const r = rnd(2.2, 3.6), h = rnd(3.5, 6);
  const bands = [0x8a5228, 0xb87c42, 0x9c6030, 0xc98d4e, 0xa86838];
  const parts = [];
  const talus = new THREE.ConeGeometry(r * 1.5, h * 0.24, 11);
  talus.scale(1.55, 1, 1);
  jitterRadial(talus, r * 0.1, r * 3);
  paintGradient(talus, -h * 0.12, h * 0.12, 0x8a5c34, 0xc9975a, 0.12);
  talus.translate(0, h * 0.07, 0);
  parts.push(talus);
  const tiers = [[1.0, 1.18, 0.34, 0.17], [0.82, 0.98, 0.26, 0.47], [0.64, 0.8, 0.22, 0.71], [0.46, 0.6, 0.18, 0.91]];
  tiers.forEach(([rt, rb, hf, yf], i) => {
    const tier = new THREE.CylinderGeometry(r * rt, r * rb, h * hf, 11, 1);
    tier.scale(1.55 - i * 0.08, 1, 1);
    jitterRadial(tier, r * 0.08, r * 19 + i * 7);
    paintStrata(tier, -h * hf / 2, h * hf / 2, bands);
    tier.translate(rnd(-0.3, 0.3), h * yf, rnd(-0.25, 0.25));
    parts.push(tier);
  });
  for (let i = 0; i < 3; i++) { // fallen talus blocks
    const br = rnd(0.3, 0.6);
    parts.push(clusterAt(br, rnd(-r * 1.7, r * 1.7), br * 0.4, rnd(0.6, 1.4) * (Math.random() < 0.5 ? -1 : 1),
      0x6e4a2c, 0xa8763e, 1.2, 0.75, 1, i * 7 + r));
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.rotation.y = rnd(0, Math.PI * 2);
  m.castShadow = true;
  return m;
}

function makeHayBale() {
  // v1.8 Phase 2a: gradient straw with two wrap bands.
  const parts = [];
  const body = new THREE.CylinderGeometry(0.7, 0.7, 1.2, 12);
  body.rotateX(Math.PI / 2); // lie on its side
  paintGradient(body, -0.7, 0.7, 0xa8843a, pick([0xe8c86a, 0xd8b45a, 0xf0d078]), 0.09);
  parts.push(body);
  for (const z of [-0.34, 0.34]) {
    const band = new THREE.CylinderGeometry(0.715, 0.715, 0.09, 12);
    band.rotateX(Math.PI / 2);
    paint(band, 0x8a6a2e);
    band.translate(0, 0, z);
    parts.push(band);
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.rotation.y = rnd(0, Math.PI * 2);
  m.castShadow = true;
  return m;
}
function makeFenceRun(len = 24) {
  // v1.8 Phase 2a: varied posts with caps, segmented rails with slight
  // sag/offset per bay, wood tones varied per piece.
  const parts = [];
  const woods = [0x6a5238, 0x7a5e40, 0x5e4830, 0x86684a];
  for (let z = -len / 2; z <= len / 2; z += 3) {
    const ph = rnd(1.02, 1.2);
    const post = boxAt(0.15, ph, 0.15, rnd(-0.03, 0.03), ph / 2, z, pick(woods));
    parts.push(post);
    parts.push(boxAt(0.2, 0.07, 0.2, 0, ph + 0.02, z, pick(woods))); // cap
  }
  for (let z = -len / 2 + 1.5; z < len / 2; z += 3) {
    parts.push(boxAt(0.07, 0.13, 3.05, 0.02, rnd(0.9, 0.97), z, pick(woods)));
    parts.push(boxAt(0.07, 0.13, 3.05, 0.02, rnd(0.5, 0.57), z, pick(woods)));
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}
// Small wooden road signs with original text (cached textures).
const roadSignTexCache = new Map();
function roadSignTex(lines, bg = '#f2e6c8', fg = '#3a2e22') {
  const key = lines.join('|') + bg;
  if (roadSignTexCache.has(key)) return roadSignTexCache.get(key);
  const t = canvasTex(384, 192, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    // plank seams + weathering so the board reads as painted wood
    g.strokeStyle = 'rgba(0,0,0,.14)'; g.lineWidth = 2;
    for (let y = h / 3; y < h; y += h / 3) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (let i = 0; i < 500; i++) {
      g.fillStyle = `rgba(60,45,30,${Math.random() * 0.12})`;
      g.fillRect(Math.random() * w, Math.random() * h, rnd(2, 7), 1.6);
    }
    g.strokeStyle = fg; g.lineWidth = 9; g.strokeRect(7, 7, w - 14, h - 14);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const n = lines.length;
    lines.forEach((line, i) => {
      let size = n === 1 ? 64 : 52;
      g.font = `900 ${size}px Arial`;
      while (size > 24 && g.measureText(line).width > w - 36) { size -= 2; g.font = `900 ${size}px Arial`; }
      g.fillText(line, w / 2, h * (i + 0.5) / n + 2);
    });
    // corner bolts
    g.fillStyle = 'rgba(40,36,32,.8)';
    for (const [bx, by] of [[20, 20], [w - 20, 20], [20, h - 20], [w - 20, h - 20]]) {
      g.beginPath(); g.arc(bx, by, 5, 0, 7); g.fill();
    }
  });
  roadSignTexCache.set(key, t);
  return t;
}
function makeRoadSign(lines, w = 2.6, h = 1.3, bg, fg) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6), poleMat);
  post.position.y = 1.2; post.castShadow = true;
  const boardMat = new THREE.MeshStandardMaterial({ map: roadSignTex(lines, bg, fg), roughness: 0.7, side: THREE.DoubleSide });
  boardMat.userData.ownMat = true; // Phase I: disposed by clearScenery (texture stays cached)
  const board = new THREE.Mesh(new THREE.PlaneGeometry(w, h), boardMat);
  board.position.y = 2.4; board.castShadow = true;
  g.add(post, board);
  return g;
}
// Audit m23 follow-up: only 3 (base, row) field combos exist, so cache
// them — fieldTex() used to build a FRESH canvas texture on every highway
// populate, and the field material was never tagged ownMat, so each map
// switch leaked ~1 GPU texture per ploughed field (measured: textures
// still creeping +1-2 per switch cycle after the buildEnvironment fix).
const fieldTexCache = new Map();
function fieldTex(base, row) {
  const key = base + ':' + row;
  if (fieldTexCache.has(key)) return fieldTexCache.get(key);
  // v1.8 Phase 2a: ploughed field at 512px — furrow rows with lit crests
  // and shadowed troughs, tonal patches and crop speckle.
  const t = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,240,200,.10)' : 'rgba(30,25,10,.12)';
      g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(40, 120), rnd(24, 60), rnd(0, 3), 0, 7); g.fill();
    }
    for (let y = 0; y < h; y += 26) {
      g.fillStyle = row; g.fillRect(0, y, w, 12); // trough
      g.fillStyle = 'rgba(255,246,220,.20)'; g.fillRect(0, y + 12, w, 4); // crest light
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, y + 22, w, 4);
    }
    for (let i = 0; i < 7000; i++) {
      g.fillStyle = Math.random() < 0.6 ? `rgba(0,0,0,${rnd(0.05, 0.2)})` : `rgba(255,250,230,${rnd(0.05, 0.16)})`;
      g.fillRect(Math.random() * w, Math.random() * h, rnd(1.5, 3.5), rnd(1.5, 3.5));
    }
  }, { repeat: [2, 2] });
  fieldTexCache.set(key, t);
  return t;
}
// v1.8 Phase 2a: mountains/mesas/hills are built as vertex-colour parts
// and merged into ONE mesh per map (was 4-24 meshes per landmark group).
// Flat shading comes from non-indexed geometry + merged() normals.
// Rock faces get a dark-base gradient with snow creeping down gullies
// above an irregular snowline — never a smooth white triangle.

// v1.11 Phase 3: landmarks are elongated RIDGES built from stations
// along X with a shaped cross-section (front slope -> crest -> back
// slope), seeded multi-peak profiles, per-vertex rock/strata/snow
// colour with gully streaks — replacing the cone mountains (beige
// pyramids on Highway), trapezoid mesas and dome hills. Still ONE
// merged non-indexed mesh per map, similar triangle count.
function ridgeProfile(seed, peaks = 3, floor = 0.14) {
  const pk = [];
  for (let i = 0; i < peaks; i++)
    pk.push([0.18 + hash3(seed, i, 1, 2) * 0.64, 0.13 + hash3(seed, i, 3, 4) * 0.17,
      0.55 + hash3(seed, i, 5, 6) * 0.45]);
  pk.push([0.5, 0.34, 0.72]); // broad massif under the peaks
  return t => {
    let v = floor;
    for (const [c, w, a] of pk) v = Math.max(v, a * Math.exp(-Math.pow((t - c) / w, 2)));
    const taper = Math.min(1, Math.min(t, 1 - t) / 0.09); // ends settle to the plain
    return v * (0.25 + 0.75 * taper);
  };
}
function ridgeParts(parts, x, z, width, depth, height, baseY, profile, section, colorAt, seed, stations = 17) {
  const grid = [];
  for (let i = 0; i < stations; i++) {
    const t = i / (stations - 1), sx = x + (t - 0.5) * width;
    const sh = profile(t) * height;
    const row = [];
    for (let j = 0; j < section.length; j++) {
      const [zf, yf] = section[j];
      const edge = j === 0 || j === section.length - 1;
      const jz = edge ? 0 : (hash3(i, j, seed, 21) - 0.5) * depth * 0.09;
      const jy = edge ? 0 : (hash3(i, j, seed, 22) - 0.5) * height * 0.045;
      row.push([sx + (hash3(i, j, seed, 23) - 0.5) * width * 0.012,
        baseY + sh * yf + jy, z + zf * depth + jz, t, j, sh]);
    }
    grid.push(row);
  }
  const pos = [], col = [], uv = [];
  const tri = (a, b, c) => {
    for (const v of [a, b, c]) {
      pos.push(v[0], v[1], v[2]);
      const cc = colorAt(v[0], v[1], v[2], v[3], v[4], v[5]);
      col.push(cc.r, cc.g, cc.b);
      uv.push(v[0] * 0.012, v[1] * 0.012);
    }
  };
  for (let i = 0; i < stations - 1; i++)
    for (let j = 0; j < section.length - 1; j++) {
      const a = grid[i][j], b = grid[i + 1][j], c = grid[i][j + 1], d = grid[i + 1][j + 1];
      tri(a, b, c); tri(b, d, c);
    }
  // end caps fanning to a base point so ridge ends are never hollow
  for (const i of [0, stations - 1]) {
    const row = grid[i], mid = row[Math.floor(row.length / 2)];
    const base = [mid[0], baseY - 2, mid[2], mid[3], mid[4], mid[5]];
    for (let j = 0; j < row.length - 1; j++)
      if (i === 0) tri(base, row[j + 1], row[j]); else tri(base, row[j], row[j + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  g.computeVertexNormals(); // mergeGeometries needs matching attributes
  parts.push(g);
  return profile;
}
const MOUNTAIN_SECTION = [[1.18, 0], [0.9, 0.15], [0.68, 0.37], [0.48, 0.59], [0.27, 0.81], [0.09, 0.96], [0, 1], [-0.24, 0.79], [-0.5, 0.51], [-0.8, 0.23], [-1.08, 0]];
function mountainParts(parts, x, z, r, h, rockHex, snowHex, seed, snowLine = 0.52) {
  const rock = new THREE.Color(rockHex), rockDark = rock.clone().multiplyScalar(0.5);
  const rockWarm = rock.clone().lerp(new THREE.Color(0x33424f), 0.35); // cool slate: warm sun/hemi must not turn peaks beige
  const snow = new THREE.Color(snowHex), snowShade = snow.clone().multiplyScalar(0.8);
  const colorAt = (vx, vy, vz, t, j) => {
    const f = Math.max(0, Math.min(1, (vy + 5) / h));
    // gully streaks: whole station columns darken like drainage lines
    const streak = 0.78 + hash3(Math.round(t * 34), 0, seed, 31) * 0.34;
    const base = rockDark.clone().lerp(rockWarm, Math.min(1, f * 1.5)).multiplyScalar(streak);
    // snow only high, patchy, and preferring benches over steep faces
    const bench = [0, 0.15, 0.3, 0.45, 0.65, 0.9, 1, 0.65, 0.4, 0.2, 0][j] || 0.35;
    const line = snowLine + (hash3(Math.round(t * 22), j, seed, 32) - 0.5) * 0.16;
    const snowF = Math.max(0, Math.min(1, (f - line) * 5)) * bench;
    return base.lerp(snowShade.clone().lerp(snow, f), snowF);
  };
  ridgeParts(parts, x, z, r * 2.65, r * 0.82, h, -5, ridgeProfile(seed, 3), MOUNTAIN_SECTION, colorAt, seed, 19);
  // darker foothill ridge in front: layered depth, no snow
  const foot = rock.clone().lerp(new THREE.Color(0x2a4030), 0.5);
  ridgeParts(parts, x + r * 0.18, z + r * 0.62, r * 3.0, r * 0.55, h * 0.3, -5,
    ridgeProfile(seed + 40, 4, 0.2), MOUNTAIN_SECTION,
    (vx, vy) => foot.clone().multiplyScalar(0.62 + Math.max(0, Math.min(1, (vy + 5) / (h * 0.3))) * 0.55),
    seed + 40, 15);
}
const MESA_SECTION = [[1.3, 0], [0.98, 0.09], [0.8, 0.3], [0.74, 0.52], [0.62, 0.67], [0.56, 0.87], [0.53, 1], [-0.53, 1], [-0.59, 0.82], [-0.71, 0.54], [-0.87, 0.29], [-1.12, 0.08], [-1.34, 0]];
function mesaParts(parts, x, z, r, h, bands, seed) {
  const cols = bands.map(b => new THREE.Color(b));
  const talus = cols[1].clone().lerp(new THREE.Color(0xd9a86c), 0.45);
  const cap = cols[0].clone().multiplyScalar(0.82);
  const colorAt = (vx, vy, vz, t, j) => {
    const f = Math.max(0, Math.min(0.999, (vy + 3) / h));
    const wob = Math.sin(t * 21 + seed) * 0.025 + (hash3(Math.round(t * 26), j, seed, 41) - 0.5) * 0.05;
    const c = cols[Math.floor(Math.max(0, Math.min(0.999, f + wob)) * cols.length)].clone();
    // desert-varnish streaks running down the cliff faces
    c.multiplyScalar(0.72 + hash3(Math.round(t * 38), 0, seed, 42) * 0.42);
    if (f < 0.16) c.lerp(talus, (0.16 - f) / 0.16 * 0.5); // sandy talus apron
    if (f > 0.93) c.lerp(cap, (f - 0.93) / 0.07 * 0.8); // dark caprock rim
    return c;
  };
  const prof = t => {
    const taper = Math.min(1, Math.min(t, 1 - t) / 0.1);
    return (0.84 + hash3(Math.round(t * 9), seed, 1, 43) * 0.16) * (0.3 + 0.7 * taper);
  };
  ridgeParts(parts, x, z, r * 2.7, r * 0.78, h, -3, prof, MESA_SECTION, colorAt, seed, 17);
}
const HILL_SECTION = [[1.25, 0], [0.98, 0.2], [0.72, 0.48], [0.44, 0.76], [0.16, 0.94], [0, 1], [-0.2, 0.92], [-0.5, 0.68], [-0.82, 0.36], [-1.12, 0.1], [-1.3, 0]];
function hillParts(parts, x, z, r, hScale, botHex, topHex, seed, treeCount = 0, treeHex = 0x1e4d26) {
  const H = r * hScale * 1.08, baseY = -r * hScale * 0.3;
  const bot = new THREE.Color(botHex), top = new THREE.Color(topHex);
  const dry = top.clone().lerp(new THREE.Color(0x8a8a4a), 0.4);
  const colorAt = (vx, vy, vz, t, j) => {
    const f = Math.max(0, Math.min(1, (vy - baseY) / H));
    const patch = hash3(Math.round(t * 14), j, seed, 51);
    const c = bot.clone().lerp(top, Math.pow(f, 0.8));
    if (patch > 0.72) c.lerp(dry, 0.35); // dry grass patches
    return c.multiplyScalar(0.82 + patch * 0.3);
  };
  const profile = ridgeParts(parts, x, z, r * 2.9, r * 0.85, H, baseY,
    ridgeProfile(seed, 4, 0.3), HILL_SECTION, colorAt, seed, 17);
  // treeline: two-tier mini pines along the crest + dots on the front
  // slope, following the same profile so nothing floats or sinks.
  const treeBot = new THREE.Color(treeHex).multiplyScalar(0.7).getHex();
  const treeTop = new THREE.Color(treeHex).multiplyScalar(1.5).getHex();
  for (let i = 0; i < treeCount; i++) {
    const t = 0.06 + (i / Math.max(1, treeCount - 1)) * 0.88 + rnd(-0.015, 0.015);
    const tx = x + (t - 0.5) * r * 2.9, crestY = baseY + profile(t) * H;
    const th = rnd(15, 27), tz = z + rnd(-r * 0.05, r * 0.1);
    parts.push(pineTierAt(th * 0.34, th * 0.62, tx, crestY + th * 0.16, tz, treeBot, treeTop, seed + i, false).toNonIndexed());
    parts.push(pineTierAt(th * 0.22, th * 0.55, tx, crestY + th * 0.52, tz, treeBot, treeTop, seed + i + 50, false).toNonIndexed());
  }
  for (let i = 0; i < treeCount; i++) { // slope forest texture
    const t = rnd(0.08, 0.92), tx = x + (t - 0.5) * r * 2.9;
    const th = rnd(11, 20);
    const ty = baseY + profile(t) * H * rnd(0.45, 0.72);
    parts.push(pineTierAt(th * 0.36, th, tx, ty, z + r * rnd(0.3, 0.55), treeBot, treeTop, seed + i + 90, false).toNonIndexed());
  }
}
// v1.11 atmospheric perspective: distant landmarks sit at 300-450 m,
// i.e. 90-100% fog on Low's 360 m cap, so they washed to pale cut-outs
// against a saturated sky. Their material scales the fog factor to
// 55% — still hazed with distance/weather (fog colour/near/far are the
// live uniforms), but the mesa strata / peak rock / ridge green keeps
// readable colour inside the fog cap. One extra shader program total.
const landmarkMat = (() => {
  const m = vertMat.clone();
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>',
      '#ifdef USE_FOG\n float fogFactor = smoothstep( fogNear, fogFar, vFogDepth ) * 0.26; // v1.11 P3: live fog colour is warm cream; strata/rock must not wash beige\n' +
      ' gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );\n#endif');
  };
  m.customProgramCacheKey = () => 'landmark-fog26';
  return m;
})();
function landmarkMesh(parts) {
  const m = new THREE.Mesh(merged(parts), landmarkMat);
  m.frustumCulled = false;
  return m;
}
function makeShack() {
  // v1.8 Phase 2a: weathered roadside shack — plank walls, striped awning,
  // porch, crates and a barrel. The sign board is separate (makeRoadSign).
  const parts = [
    boxAt(4.2, 2.4, 3.2, 0, 1.2, 0, 0x9a7a5a),
    boxAt(4.6, 0.18, 3.6, 0, 2.5, 0, 0x6a4a3a),
    boxAt(4.7, 0.12, 0.5, 0, 2.62, 0, 0x7e5a42), // roof ridge cap
    boxAt(0.9, 1.7, 0.1, -0.8, 0.85, 1.62, 0x4a3428),
    boxAt(0.9, 0.9, 0.1, 1.0, 1.5, 1.62, 0x3a4a5a),
    boxAt(1.0, 1.0, 0.06, 1.0, 1.5, 1.6, 0xd8c8a8), // window frame
    boxAt(0.9, 0.9, 0.1, 1.0, 1.5, -1.62, 0x2e3a4a),
    boxAt(1.8, 0.1, 1.2, 0, 0.05, 2.0, 0x7a5a3a),
    boxAt(0.12, 2.4, 0.12, -1.5, 1.2, 2.4, 0x5a4632),
    boxAt(0.12, 2.4, 0.12, 1.5, 1.2, 2.4, 0x5a4632),
    boxAt(0.4, 0.9, 0.4, 1.5, 2.9, -0.8, 0x6a4a3a),
    boxAt(0.62, 0.62, 0.62, 2.15, 0.31, 1.5, 0x8a6a44), // crates
    boxAt(0.5, 0.5, 0.5, 2.1, 0.87, 1.45, 0x9a7a52),
    cylAt(0.3, 0.3, 0.85, -2.15, 0.43, 1.4, 0x7a4a32, 10), // barrel
    cylAt(0.32, 0.32, 0.08, -2.15, 0.72, 1.4, 0x5e3826, 10),
  ];
  // plank seams on the front wall
  for (let x = -1.8; x <= 1.8; x += 0.6) parts.push(boxAt(0.05, 2.4, 0.04, x, 1.2, 1.61, 0x7e6248));
  // striped awning over the porch
  for (let i = 0; i < 6; i++) {
    const stripe = boxAt(0.62, 0.06, 1.5, -1.55 + i * 0.62, 2.28, 2.05, i % 2 ? 0xf2e6c8 : 0xc96a2e);
    parts.push(stripe);
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}

function makeRock(hex = 0x8a8078) {
  // v1.11 Phase 3: strongly jittered anisotropic boulder cluster —
  // main rock + companion stones, shaded base, sunlit top, sunk into
  // the ground so it never floats. 20 tris per stone.
  const r = rnd(0.5, 1.1);
  const top = new THREE.Color(hex).multiplyScalar(1.24).getHex();
  const bot = new THREE.Color(hex).multiplyScalar(0.55).getHex();
  const parts = [clusterAt(r, 0, r * 0.46, 0, bot, top, rnd(0.95, 1.3), rnd(0.82, 1.05), rnd(0.85, 1.2), r * 41)];
  const n = vegDetail() === 0 ? 1 : 2;
  for (let i = 0; i < n; i++) {
    const r2 = r * rnd(0.3, 0.55), a = rnd(0, Math.PI * 2);
    parts.push(clusterAt(r2, Math.cos(a) * r * rnd(0.9, 1.3), r2 * 0.35, Math.sin(a) * r * rnd(0.8, 1.15),
      bot, hex, 1.15, 0.7, 1, r2 * 53 + i));
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.rotation.y = rnd(0, Math.PI * 2);
  m.castShadow = true;
  return m;
}


function makeBush(hex = 0x4a7a35, dry = false) {
  // v1.11 Phase 3: 3-5 offset leaf clusters over visible twiggy stems;
  // dry desert scrub is straw-coloured and sparse, never a green blob.
  const parts = [];
  const bot = new THREE.Color(hex).multiplyScalar(0.5).getHex();
  const top = new THREE.Color(hex).multiplyScalar(1.32).getHex();
  const n = vegDetail() === 2 ? 5 : vegDetail() === 1 ? 4 : 3;
  for (let i = 0; i < n; i++) {
    const r = rnd(0.36, 0.66);
    const cx = (i - (n - 1) / 2) * 0.42 + rnd(-0.18, 0.18), cz = rnd(-0.34, 0.34);
    parts.push(limbAt(0, 0.02, 0, cx, r * 0.62, cz, 0.035, 0.015, dry ? 0x6a5a34 : 0x4e3a26));
    parts.push(clusterAt(r, cx, r * 0.78 + rnd(0, 0.16), cz, bot, top, 1.3, 0.68, 1.1, i * 11 + hex % 97));
  }
  if (!dry && vegDetail() === 2) for (let i = 0; i < 4; i++)
    parts.push(ballAt(0.055, rnd(-0.8, 0.8), rnd(0.5, 0.9), rnd(-0.45, 0.45),
      pick([0xe87a9a, 0xf2c84a, 0xe86a5c])));
  const m = new THREE.Mesh(merged(parts), foliageMat);
  m.userData.bucket = 'foliage';
  m.rotation.y = rnd(0, Math.PI * 2);
  m.scale.setScalar(rnd(0.85, 1.3));
  m.castShadow = true;
  return m;
}

function makeLog() {
  // v1.8 Phase 2a: fallen log — bark gradient, pale cut ends with rings,
  // a branch stub and moss patches.
  const parts = [];
  const body = new THREE.CylinderGeometry(0.3, 0.37, 3.2, 9);
  body.rotateZ(Math.PI / 2);
  paintGradient(body, -0.37, 0.37, 0x3d2c1c, 0x6e5236, 0.1);
  body.translate(0, 0.34, 0);
  parts.push(body);
  for (const sx of [-1, 1]) {
    const end = new THREE.CircleGeometry(0.3, 10);
    paint(end, 0xd8bc8e);
    end.rotateY(sx > 0 ? Math.PI / 2 : -Math.PI / 2);
    end.translate(sx * 1.61, 0.34, 0);
    const ring = new THREE.CircleGeometry(0.17, 10);
    paint(ring, 0xb08c5a);
    ring.rotateY(sx > 0 ? Math.PI / 2 : -Math.PI / 2);
    ring.translate(sx * 1.62, 0.34, 0);
    parts.push(end, ring);
  }
  const stub = new THREE.CylinderGeometry(0.05, 0.09, 0.7, 6);
  paint(stub, 0x5a4632);
  stub.rotateZ(0.7); stub.translate(0.6, 0.75, 0.1);
  parts.push(stub);
  for (let i = 0; i < 3; i++)
    parts.push(clusterAt(rnd(0.16, 0.26), rnd(-1.2, 1.2), 0.6, rnd(-0.18, 0.18), 0x26542a, 0x4c8c36, 1.4, 0.42, 1, i * 5 + 2));
  parts.push(limbAt(-0.9, 0.5, 0.1, -1.5, 0.95, 0.45, 0.06, 0.02, 0x5a4632)); // broken branch
  parts.push(limbAt(1.1, 0.45, -0.1, 1.65, 0.8, -0.4, 0.05, 0.018, 0x54402a));
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}

function makeStump() {
  // v1.11 forest floor: cut stump with growth rings, root toes, moss.
  const parts = [];
  const body = new THREE.CylinderGeometry(0.34, 0.46, 0.62, 9);
  paintGradient(body, -0.31, 0.31, 0x3d2c1c, 0x6e5236, 0.1);
  body.translate(0, 0.31, 0);
  parts.push(body);
  const top = new THREE.CircleGeometry(0.34, 11);
  paint(top, 0xd8bc8e); top.rotateX(-Math.PI / 2); top.translate(0, 0.625, 0);
  parts.push(top);
  for (const rr of [0.22, 0.12]) {
    const ring = new THREE.RingGeometry(rr - 0.025, rr, 11);
    paint(ring, 0xb08c5a); ring.rotateX(-Math.PI / 2); ring.translate(0, 0.63, 0);
    parts.push(ring);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rnd(-0.4, 0.4);
    parts.push(limbAt(0, 0.3, 0, Math.cos(a) * 0.78, 0.02, Math.sin(a) * 0.78, 0.11, 0.035, 0x4e3a26));
  }
  parts.push(clusterAt(0.24, 0.3, 0.58, 0.18, 0x26542a, 0x4c8c36, 1.3, 0.45, 1.1, 9));
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.rotation.y = rnd(0, Math.PI * 2);
  m.castShadow = true;
  return m;
}
function makeFallenBranch() {
  // v1.11 forest floor: dead branch with twigs and a few leaf clumps.
  const parts = [limbAt(-1.5, 0.14, 0, 1.5, 0.2, rnd(-0.3, 0.3), 0.09, 0.035, 0x5a4632, 6)];
  for (let i = 0; i < 5; i++) {
    const x = -1.1 + i * 0.55;
    parts.push(limbAt(x, 0.18, 0, x + rnd(-0.3, 0.5), rnd(0.45, 0.75), rnd(-0.55, 0.55), 0.035, 0.012, 0x644c34));
    if (i % 2 === 0) parts.push(clusterAt(rnd(0.2, 0.32), x + rnd(-0.2, 0.3), 0.55, rnd(-0.4, 0.4),
      0x2c5424, 0x5c9440, 1.3, 0.6, 1.1, i * 5 + 1));
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.rotation.y = rnd(0, Math.PI * 2);
  m.castShadow = true;
  return m;
}
function makeSnowBush() {
  // v1.11 snow scrub: dark twiggy stems, sparse needles, snow load.
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rnd(-0.5, 0.5);
    const cx = Math.cos(a) * rnd(0.25, 0.55), cz = Math.sin(a) * rnd(0.25, 0.55);
    parts.push(limbAt(0, 0.02, 0, cx, rnd(0.5, 0.8), cz, 0.035, 0.014, 0x3d3428));
    parts.push(clusterAt(rnd(0.28, 0.42), cx, rnd(0.55, 0.85), cz, 0x24402e, 0x3d6a4a, 1.25, 0.65, 1.1, i * 9 + 4));
    parts.push(clusterAt(rnd(0.2, 0.3), cx, rnd(0.78, 1.0), cz, 0xb9cde2, 0xf6fafc, 1.3, 0.4, 1.15, i * 13 + 6));
  }
  const m = new THREE.Mesh(merged(parts), foliageMat);
  m.userData.bucket = 'foliage';
  m.rotation.y = rnd(0, Math.PI * 2);
  m.castShadow = true;
  return m;
}
function makeRockCutting() {
  // v1.8 Phase 2a highway: rocky cutting face beside the motorway —
  // jittered strata slabs with a grass cap, talus boulders and pines on
  // top. Placed at |x| >= 18 so it never intrudes on the road or hides
  // traffic; bakes into clutter (no extra draw call).
  const parts = [];
  const bands = [0x5e5648, 0x7a6e5a, 0x665c4c, 0x8a7a62, 0x71634e];
  for (let i = 0; i < 5; i++) {
    const hh = rnd(4.5, 7.5), ww = rnd(5, 7.5);
    const slab = new THREE.BoxGeometry(ww, hh, 7.5, 1, 2, 1);
    jitterRadial(slab, 0.55, i * 31 + hh);
    paintStrata(slab, -hh / 2, hh / 2, bands);
    slab.rotateY(rnd(-0.16, 0.16));
    slab.translate(rnd(-0.8, 0.8), hh / 2 - 0.6, (i - 2) * 7 + rnd(-1, 1));
    parts.push(slab);
    // grass cap on each slab top
    parts.push(clusterAt(ww * 0.42, rnd(-0.6, 0.6), hh - 0.6, (i - 2) * 7, 0x2c5424, 0x5c9440, 1.15, 0.2, 1.5, i * 3 + hh));
  }
  for (let i = 0; i < 6; i++) { // talus boulders at the foot
    const r = rnd(0.4, 0.95);
    parts.push(clusterAt(r, rnd(-3.6, -2.3), r * 0.38, rnd(-16, 16), 0x453d33, 0x84745c, 1.2, 0.75, 1, i * 43));
  }
  for (let i = 0; i < 3; i++) { // pines on top
    const th = rnd(3.4, 5), tz = rnd(-14, 14);
    const trunk = cylAt(0.09, 0.15, 1.1, 0.6, 6.4, tz, 0x5a4632, 6);
    parts.push(trunk);
    for (let t = 0; t < 4; t++)
      parts.push(pineTierAt(th * 0.32 * Math.pow(1 - t / 4, 0.7), th * 0.36, 0.6, 6.85 + t * th * 0.22, tz, 0x1a4520, 0x3f8c42, i * 13 + t * 7, false));
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function makeSnowFence(len = 22) {
  // Slatted snow fence (windbreak) — posts + gapped horizontal slats.
  const parts = [];
  for (let z = -len / 2; z <= len / 2; z += 2.75)
    parts.push(boxAt(0.12, 1.5, 0.12, 0, 0.75, z, 0x7a5a3a));
  for (const y of [0.45, 0.8, 1.15, 1.42])
    parts.push(boxAt(0.05, 0.17, len, 0.06, y, 0, pick([0xa86838, 0x9a5f30, 0xb5763f])));
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}
function makeDelineator(reflector = 0xff6a1c) {
  // Roadside delineator post with a bright reflector facing the driver.
  const parts = [
    boxAt(0.11, 1.05, 0.11, 0, 0.52, 0, 0xe8e8e4),
    boxAt(0.15, 0.2, 0.05, 0, 0.92, 0.07, reflector),
    boxAt(0.13, 0.12, 0.13, 0, 0.06, 0, 0x8a8a86),
  ];
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}
function makeMileMarker() {
  // Small green highway distance marker (vertex-colour, bakes to clutter).
  const parts = [
    cylAt(0.045, 0.045, 1.5, 0, 0.75, 0, 0x8a9096, 6),
    boxAt(0.52, 0.72, 0.06, 0, 1.55, 0, 0x1e5c2e),
    boxAt(0.4, 0.16, 0.07, 0, 1.72, 0, 0xf2f2f2),
    boxAt(0.28, 0.13, 0.07, 0, 1.42, 0, 0xf2f2f2),
  ];
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}
function makeMushrooms() {
  // Cute forest-floor mushroom cluster (kid-safe colour pop).
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const x = rnd(-0.4, 0.4), z = rnd(-0.4, 0.4), hh = rnd(0.22, 0.42);
    parts.push(cylAt(0.05, 0.07, hh, x, hh / 2, z, 0xf2e6c8, 6));
    const cap = new THREE.SphereGeometry(rnd(0.14, 0.22), 8, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    paintGradient(cap, 0, 0.2, pick([0xc23a2e, 0xd8542e, 0xb47828]), 0xe86a4a);
    cap.translate(x, hh, z);
    parts.push(cap);
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  return m;
}
function makeDryGrass() {
  // Straw-coloured desert grass tuft.
  const parts = [];
  const n = [5, 6, 8][vegDetail()];
  for (let i = 0; i < n; i++) {
    const bh = rnd(0.4, 0.7);
    const blade = new THREE.ConeGeometry(0.05, bh, 4, 1, true);
    blade.translate(0, bh / 2, 0);
    paintGradient(blade, 0, bh, 0x8a6a34, pick([0xd8b45a, 0xc8a84a, 0xe8c86a]));
    blade.rotateZ(rnd(-0.35, 0.35));
    blade.translate(rnd(-0.22, 0.22), 0, rnd(-0.22, 0.22));
    parts.push(blade);
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  return m;
}
function makeFarmhouse(barn = false) {
  // Phase E: proper gable roof (triangular-prism geometry, ridge along the
  // depth) instead of the old pyramid cone, plus framed windows, porch and
  // chimney so the house reads as a house, not a box with a party hat.
  const wall = barn ? 0x9a3a2e : 0xf2e6c8, roof = barn ? 0x5a3a2e : 0x8a4a3a;
  const roofGeo = new THREE.CylinderGeometry(2.6, 2.6, 4.2, 3, 1);
  // 3-sided cylinder: rotateX lays the prism along Z (triangle in XY,
  // apex down), rotateZ(PI) flips the apex up, then flatten to gable pitch.
  roofGeo.rotateX(Math.PI / 2); roofGeo.rotateZ(Math.PI); roofGeo.scale(1.08, 0.42, 1);
  paint(roofGeo, roof);
  const parts = [
    boxAt(4.5, 2.6, 3.6, 0, 1.3, 0, wall),
    roofGeo,
    boxAt(0.5, 1.0, 0.5, 1.4, 3.6, 0.8, 0x6a4a3a), // chimney
    boxAt(0.9, 1.6, 0.1, 0, 0.8, 1.82, 0x4a3428), // door
    boxAt(1.0, 1.0, 0.08, -1.4, 1.5, 1.82, 0xf8f8f0), // window frames
    boxAt(1.0, 1.0, 0.08, 1.4, 1.5, 1.82, 0xf8f8f0),
    boxAt(0.8, 0.8, 0.1, -1.4, 1.5, 1.84, 0x2e3a4a), // window glass
    boxAt(0.8, 0.8, 0.1, 1.4, 1.5, 1.84, 0x2e3a4a),
    boxAt(0.25, 1.0, 0.08, -2.05, 1.5, 1.82, 0x3a5a3a), // shutters
    boxAt(0.25, 1.0, 0.08, -0.75, 1.5, 1.82, 0x3a5a3a),
    boxAt(0.25, 1.0, 0.08, 0.75, 1.5, 1.82, 0x3a5a3a),
    boxAt(0.25, 1.0, 0.08, 2.05, 1.5, 1.82, 0x3a5a3a),
    boxAt(2.2, 0.12, 1.0, 0, 1.75, 2.1, 0x6a4a3a), // porch roof
    boxAt(0.12, 1.7, 0.12, -1.0, 0.9, 2.5, 0x5a4632), // porch posts
    boxAt(0.12, 1.7, 0.12, 1.0, 0.9, 2.5, 0x5a4632),
  ];
  // roofGeo is already positioned by its own transform chain: lift it onto the walls.
  roofGeo.translate(0, 3.15, 0);
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}
function makePowerPole() {
  // v1.8 Phase 2a: crossarm braces, insulator knobs, occasional
  // transformer can. Wire heights (6.9 / 6.2 m) unchanged.
  const parts = [
    cylAt(0.09, 0.14, 7.5, 0, 3.75, 0, 0x5a4632, 7),
    boxAt(2.2, 0.13, 0.13, 0, 6.9, 0, 0x6a5238),
    boxAt(1.6, 0.13, 0.13, 0, 6.2, 0, 0x6a5238),
  ];
  for (const s of [-1, 1]) { // diagonal braces under the top crossarm
    const brace = new THREE.BoxGeometry(0.07, 1.25, 0.07);
    paint(brace, 0x4a3826);
    brace.rotateZ(s * 0.72);
    brace.translate(s * 0.52, 6.42, 0);
    parts.push(brace);
  }
  for (const x of [-0.95, 0, 0.95]) parts.push(cylAt(0.06, 0.075, 0.22, x, 7.06, 0, 0x8a4a3a, 6)); // insulators
  for (const x of [-0.65, 0.65]) parts.push(cylAt(0.06, 0.075, 0.22, x, 6.36, 0, 0x8a4a3a, 6));
  if (Math.random() < 0.4) { // transformer can
    parts.push(cylAt(0.34, 0.34, 0.95, 0.42, 5.4, 0, 0x7e8a92, 10));
    parts.push(cylAt(0.37, 0.37, 0.1, 0.42, 5.9, 0, 0x5e6a72, 10));
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}
function makeGuardrail(len = SEG_LEN) {
  // v1.8 Phase 2a: W-beam profile (two rails + bright top edge strip),
  // posts with spacer blocks, alternating amber/white reflectors.
  const parts = [
    boxAt(0.06, 0.27, len, 0, 0.82, 0, 0xc2c7cc),
    boxAt(0.05, 0.07, len, -0.015, 0.99, 0, 0xe2e7ec), // top highlight edge
    boxAt(0.06, 0.23, len, 0, 0.5, 0, 0x9aa0a6),
    boxAt(0.04, 0.06, len, 0.01, 0.66, 0, 0x7e858e), // shadow groove between beams
  ];
  for (let z = -len / 2 + 2; z <= len / 2 - 2; z += 4) {
    parts.push(boxAt(0.13, 0.78, 0.13, 0.14, 0.39, z, 0x5a5e64));
    parts.push(boxAt(0.16, 0.3, 0.1, 0.07, 0.72, z, 0x6e747c)); // spacer block
  }
  let ri = 0;
  for (let z = -len / 2 + 4; z <= len / 2 - 4; z += 8, ri++)
    parts.push(boxAt(0.03, 0.13, 0.26, -0.05, 0.82, z, ri % 2 ? 0xf2f2f2 : 0xffc21c));
  // Guardrails are galvanised steel — the shiny vertex-colour material
  // gives them a real metal glint in the sun.
  const m = new THREE.Mesh(merged(parts), vertMatShiny);
  return m;
}
const gantryTexCache = new Map();
function gantryTex(text) {
  // v1.8 Phase 2a: proper motorway sign — green board, white border,
  // yellow exit tab, direction arrow, text shrunk to fit (never clipped,
  // never garbled; original place names only).
  if (gantryTexCache.has(text)) return gantryTexCache.get(text);
  const t = canvasTex(768, 192, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#24703a'); grad.addColorStop(1, '#17542a');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(6, 6, w - 12, h - 12);
    // exit tab (only when the text names an exit/rest area)
    const isExit = /EXIT|REST/.test(text);
    if (isExit) {
      g.fillStyle = '#ffc21c'; g.fillRect(w - 208, 14, 186, 46);
      g.fillStyle = '#1a1a1a'; g.font = '900 32px Arial';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text.startsWith('EXIT') ? 'EXIT ONLY' : 'SERVICES', w - 115, 38);
    }
    // direction arrow, bottom-right
    g.fillStyle = '#fff';
    const ax = w - 86, ay = h - 52;
    g.beginPath();
    g.moveTo(ax - 34, ay - 11); g.lineTo(ax + 12, ay - 11); g.lineTo(ax + 12, ay - 26);
    g.lineTo(ax + 42, ay); g.lineTo(ax + 12, ay + 26); g.lineTo(ax + 12, ay + 11);
    g.lineTo(ax - 34, ay + 11); g.closePath(); g.fill();
    g.textAlign = 'left'; g.textBaseline = 'middle';
    let size = 74;
    g.font = `900 ${size}px Arial`;
    while (size > 34 && g.measureText(text).width > w - 190) { size -= 2; g.font = `900 ${size}px Arial`; }
    g.fillStyle = '#fff';
    g.fillText(text, 36, h / 2 + 4);
    // reflective sheen diagonal
    const sheen = g.createLinearGradient(0, 0, w, h);
    sheen.addColorStop(0, 'rgba(255,255,255,.14)'); sheen.addColorStop(0.4, 'rgba(255,255,255,0)');
    g.fillStyle = sheen; g.fillRect(0, 0, w, h);
  });
  gantryTexCache.set(text, t);
  return t;
}
function makeGantry(text) {
  // v1.8 Phase 2a: truss gantry — twin chords with diagonal lattice,
  // tapered legs on concrete feet, larger sign board. Legs at x +/-7.2
  // (off the road, behind the guardrails); sign underside ~4.4 m.
  const g = new THREE.Group();
  const steel = 0x8a9096, steelDark = 0x6a7076;
  const parts = [
    boxAt(0.42, 6.6, 0.42, -7.2, 3.3, 0, steelDark),
    boxAt(0.42, 6.6, 0.42, 7.2, 3.3, 0, steelDark),
    boxAt(1.1, 0.5, 1.1, -7.2, 0.25, 0, 0x9a968e), // concrete feet
    boxAt(1.1, 0.5, 1.1, 7.2, 0.25, 0, 0x9a968e),
    boxAt(15.4, 0.3, 0.3, 0, 6.55, 0, steel), // top chord
    boxAt(15.4, 0.3, 0.3, 0, 5.55, 0, steel), // bottom chord
    boxAt(8.6, 2.15, 0.12, -0.6, 5.35, 0.22, steelDark), // sign backing (merged: no multi-material draw calls)
    boxAt(15.4, 0.09, 0.09, 0, 5.38, 0.18, 0x35d0ff), // v1.10 futuristic LED light strip
    boxAt(8.7, 0.09, 0.09, -0.6, 6.46, 0.3, 0x35d0ff), // sign top edge glow trim
    boxAt(0.09, 6.6, 0.09, -7.2, 3.3, 0.24, 0x1a7a9e), // leg accent strips
    boxAt(0.09, 6.6, 0.09, 7.2, 3.3, 0.24, 0x1a7a9e),
  ];
  for (let x = -7.2; x < 7.2; x += 1.2) { // lattice diagonals + verticals
    const diag = new THREE.BoxGeometry(0.11, 1.45, 0.11);
    paint(diag, steel);
    diag.rotateZ(0.72);
    diag.translate(x + 0.6, 6.05, 0);
    parts.push(diag);
    parts.push(boxAt(0.11, 1.0, 0.11, x, 6.05, 0, steelDark));
  }
  const frame = new THREE.Mesh(merged(parts), vertMatShiny);
  frame.castShadow = true;
  const signMat = new THREE.MeshStandardMaterial({ map: gantryTex(text), emissive: 0xffffff, emissiveMap: gantryTex(text), emissiveIntensity: 0.38, roughness: 0.45, envMapIntensity: 0.6 }); // v1.10 backlit sign
  signMat.userData.ownMat = true; // disposed by clearScenery
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 2.15), signMat);
  sign.position.set(-0.6, 5.35, 0.3);
  sign.castShadow = true;
  g.add(frame, sign);
  return g;
}
// Traffic-light lamp materials (shared). v1.8 Phase 2b: the cycle is
// animated in applyWeatherVisuals (long green, brief amber/red —
// visual only, no gameplay effect; held green under reduceMotion).
const tlRedMat = new THREE.MeshStandardMaterial({ color: 0x881111, emissive: 0xff2a22, emissiveIntensity: 0.25 });
const tlAmberMat = new THREE.MeshStandardMaterial({ color: 0xaa7711, emissive: 0xffb52e, emissiveIntensity: 0.25 });
const tlGreenMat = new THREE.MeshStandardMaterial({ color: 0x22ff66, emissive: 0x22ff66, emissiveIntensity: 2.5 });
function makeTrafficLight(dir = 1) {
  const g = new THREE.Group();
  const parts = [
    cylAt(0.16, 0.22, 0.5, 0, 0.25, 0, 0x23262e, 8), // base flare
    cylAt(0.075, 0.1, 5.2, 0, 2.6, 0, 0x2c2f3a, 8),
    cylAt(0.12, 0.12, 0.16, 0, 1.1, 0, 0x3a3e4a, 8), // collar
    boxAt(1.85, 0.13, 0.13, dir * 0.92, 5.14, 0, 0x2c2f3a), // arm (dir: toward road)
    boxAt(0.09, 0.55, 0.09, dir * 1.75, 4.92, 0, 0x2c2f3a), // hanger
    boxAt(0.56, 1.34, 0.06, dir * 1.75, 4.6, -0.16, 0xe8b81e), // yellow backplate
    boxAt(0.46, 1.24, 0.34, dir * 1.75, 4.6, 0, 0x1c1e24), // housing
    // pedestrian signal box on the pole (orange hand / white walker squares)
    boxAt(0.34, 0.62, 0.22, 0, 2.7, 0.16, 0x1c1e24),
    boxAt(0.2, 0.2, 0.04, 0, 2.86, 0.29, 0xff7a2e),
    boxAt(0.2, 0.2, 0.04, 0, 2.54, 0.29, 0xf2f6f2),
    boxAt(0.3, 0.5, 0.06, 0, 1.75, 0.14, 0x3a3e4a), // control cabinet
  ];
  for (const ly of [4.98, 4.6, 4.22]) { // visor hoods + lamp rims
    parts.push(boxAt(0.36, 0.07, 0.34, dir * 1.75, ly + 0.17, 0.3, 0x14161c));
    parts.push(boxAt(0.36, 0.3, 0.05, dir * 1.75, ly, 0.19, 0x14161c));
  }
  const frame = new THREE.Mesh(merged(parts), vertMat);
  g.add(frame);
  const lampGeo = new THREE.SphereGeometry(0.135, 8, 6);
  const red = new THREE.Mesh(lampGeo, tlRedMat); red.position.set(dir * 1.75, 4.98, 0.2);
  const amber = new THREE.Mesh(lampGeo, tlAmberMat); amber.position.set(dir * 1.75, 4.6, 0.2);
  const green = new THREE.Mesh(lampGeo, tlGreenMat); green.position.set(dir * 1.75, 4.22, 0.2);
  g.add(red, amber, green);
  return g;
}
function makeOverpass(signText = 'SUNSET BLVD') {
  // v1.8 Phase 2a: concrete bridge deck with longitudinal beams, round
  // column pairs with capitals, parapet + railing, amber edge stripe and
  // a boxed sign board. Deck underside 6.2 m — every vehicle clears it.
  const parts = [
    boxAt(24, 0.75, 6.2, 0, 6.6, 0, 0xa39a8c), // deck
    boxAt(24, 0.5, 0.5, 0, 6.05, 1.9, 0x8a8174), // under-beams
    boxAt(24, 0.5, 0.5, 0, 6.05, -1.9, 0x8a8174),
    boxAt(24, 0.5, 0.5, 0, 6.05, 0, 0x938a7c),
    boxAt(24, 0.72, 0.28, 0, 7.32, 2.95, 0xb0a696), // parapets
    boxAt(24, 0.72, 0.28, 0, 7.32, -2.95, 0xb0a696),
    boxAt(24, 0.14, 0.34, 0, 6.28, 3.02, 0xd8a820), // amber deck stripes
    boxAt(24, 0.14, 0.34, 0, 6.28, -3.02, 0xd8a820),
    boxAt(1.3, 0.55, 5.9, -9.5, 6.05, 0, 0x9a9184), // capitals
    boxAt(1.3, 0.55, 5.9, 9.5, 6.05, 0, 0x9a9184),
  ];
  for (const sx of [-9.5, 9.5]) for (const sz of [-1.9, 1.9]) {
    const col = new THREE.CylinderGeometry(0.42, 0.5, 6.1, 10);
    paintGradient(col, -3.05, 3.05, 0x7e7668, 0xa39a8c, 0.05);
    col.translate(sx, 3.05, sz);
    parts.push(col);
    parts.push(boxAt(1.25, 0.4, 1.25, sx, 0.2, sz, 0x8a8174)); // footing
  }
  for (let x = -11; x <= 11; x += 2.2) { // railing posts + top rail
    parts.push(boxAt(0.09, 0.55, 0.09, x, 7.95, 2.95, 0x6a6258));
    parts.push(boxAt(0.09, 0.55, 0.09, x, 7.95, -2.95, 0x6a6258));
  }
  parts.push(boxAt(24, 0.09, 0.12, 0, 8.22, 2.95, 0x7e7668));
  parts.push(boxAt(24, 0.09, 0.12, 0, 8.22, -2.95, 0x7e7668));
  parts.push(boxAt(6.4, 1.6, 0.12, 0, 5.85, 3.1, 0x6a6258)); // sign backing (merged)
  const grp = new THREE.Group();
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true; m.receiveShadow = true;
  grp.add(m);
  const signMat = new THREE.MeshStandardMaterial({ map: gantryTex(signText), roughness: 0.5, envMapIntensity: 0.55 });
  signMat.userData.ownMat = true; // disposed by clearScenery
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.6), signMat);
  sign.position.set(0, 5.85, 3.18);
  sign.castShadow = true;
  grp.add(sign);
  return grp;
}

// ---------- Phase D: city street furniture + landscaping (all merged,
// one mesh each, shared vertex-colour material — no new draw-call blow-up) ----------
// v1.8 Phase 2b: street furniture rebuilt with the Phase 2a language
// (gradient/jittered foliage, slats, caps, colour pops). Every builder
// returns one merged vertex-colour mesh that bakes into the segment
// clutter — richer props, zero extra draw calls.

function makeStreetTree() {
  // v1.11 Phase 3: branched trunk in a tree pit carrying 7-9 offset
  // leaf clusters with gaps (was 4-5 smooth lobes = dark lollipop on
  // Low). Branches on every preset; occasional muted blossom tree.
  const blossom = Math.random() < 0.12;
  const cols = blossom ? [[0x7c4258, 0xe8a8c0], [0x6e3a52, 0xda94b2]]
    : [[0x1a4520, 0x57aa4e], [0x1e5226, 0x66a244], [0x173f1e, 0x4c9c4a]];
  const trunk = new THREE.CylinderGeometry(0.12, 0.27, 2.7, 7);
  paintGradient(trunk, -1.35, 1.35, 0x352612, 0x644628, 0.09);
  trunk.translate(0, 1.35, 0);
  const parts = [trunk,
    boxAt(1.5, 0.09, 1.5, 0, 0.045, 0, 0x43301e),
    boxAt(1.66, 0.07, 0.14, 0, 0.06, -0.78, 0x5e4c3a),
    boxAt(1.66, 0.07, 0.14, 0, 0.06, 0.78, 0x5e4c3a),
    boxAt(0.14, 0.07, 1.66, -0.78, 0.06, 0, 0x5e4c3a),
    boxAt(0.14, 0.07, 1.66, 0.78, 0.06, 0, 0x5e4c3a)];
  for (const [gx, gz] of [[-0.72, -0.72], [0.72, -0.72], [-0.72, 0.72], [0.72, 0.72]])
    parts.push(cylAt(0.035, 0.035, 0.85, gx, 0.43, gz, 0x2c2f3a, 5));
  parts.push(boxAt(1.5, 0.05, 0.05, 0, 0.82, -0.72, 0x2c2f3a));
  parts.push(boxAt(1.5, 0.05, 0.05, 0, 0.82, 0.72, 0x2c2f3a));
  const n = vegDetail() === 0 ? 7 : 9;
  const centres = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd(-0.5, 0.5);
    const rr = rnd(0.25, 1.05), cy = rnd(2.95, 4.3);
    centres.push([Math.cos(a) * rr, cy, Math.sin(a) * rr]);
  }
  centres.push([0, 4.5, 0]);
  for (let i = 0; i < 4; i++) {
    const [cx, cy, cz] = centres[(i * 2) % (centres.length - 1)];
    parts.push(limbAt(0, 2.45, 0, cx * 0.85, cy - 0.22, cz * 0.85, 0.07, 0.028, 0x54402a));
  }
  centres.forEach(([cx, cy, cz], i) => {
    const [bot, top] = pick(cols);
    parts.push(clusterAt(rnd(0.55, 0.9), cx, cy, cz, bot, top, 1.15, 0.92, 1.05, i * 7 + 3));
  });
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.scale.set(rnd(0.9, 1.15), rnd(0.92, 1.25), rnd(0.9, 1.15));
  m.castShadow = true;
  return m;
}

function makePlanter() {
  const parts = [
    boxAt(1.7, 0.52, 0.66, 0, 0.26, 0, 0x9a7a5e),
    boxAt(1.82, 0.09, 0.78, 0, 0.56, 0, 0x6a5a4a),
    boxAt(1.56, 0.06, 0.52, 0, 0.6, 0, 0x3d2c1c), // soil
  ];
  for (const fx of [-0.55, 0, 0.55]) {
    parts.push(clusterAt(0.34, fx, 0.78, 0, 0x1a4520, 0x4c9c4a, 1.25, 0.62, 1, fx * 10 + 4));
    for (let i = 0; i < 4; i++) // flower pops (boxes: tri-cheap at this size)
      parts.push(boxAt(0.1, 0.09, 0.1, fx + rnd(-0.3, 0.3), rnd(0.88, 1.0), rnd(-0.18, 0.18),
        pick([0xe85d75, 0xffc400, 0xff8c5a, 0xf2a8c8])));
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}

function makeBikeRack() {
  // v1.11 Phase 3 street furniture: inverted-U bike stands on a pad.
  const parts = [boxAt(2.2, 0.07, 0.9, 0, 0.035, 0, 0x8a7a68)];
  for (let i = 0; i < 3; i++) {
    const x = -0.75 + i * 0.75;
    parts.push(cylAt(0.035, 0.035, 0.78, x, 0.39, -0.3, 0x3a9ad9, 6));
    parts.push(cylAt(0.035, 0.035, 0.78, x, 0.39, 0.3, 0x3a9ad9, 6));
    const top = new THREE.CylinderGeometry(0.035, 0.035, 0.64, 6);
    paint(top, 0x2e7ab8); top.rotateX(Math.PI / 2); top.translate(x, 0.78, 0);
    parts.push(top);
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}
function makeBench() {
  const parts = [];
  for (let i = 0; i < 3; i++) // seat slats with gaps
    parts.push(boxAt(1.9, 0.06, 0.13, 0, 0.48, -0.16 + i * 0.16, i === 1 ? 0x8a5f38 : 0x7a5233));
  for (let i = 0; i < 3; i++) { // back slats, slight recline
    const slat = new THREE.BoxGeometry(1.9, 0.13, 0.05);
    paint(slat, i === 1 ? 0x8a5f38 : 0x7a5233);
    slat.rotateX(-0.16);
    slat.translate(0, 0.72 + i * 0.19, -0.27 - i * 0.03);
    parts.push(slat);
  }
  for (const sx of [-0.82, 0.82]) { // cast-iron ends + armrests
    parts.push(boxAt(0.09, 0.48, 0.5, sx, 0.24, 0, 0x23262e));
    parts.push(boxAt(0.09, 0.62, 0.09, sx, 0.79, -0.3, 0x23262e));
    parts.push(boxAt(0.09, 0.06, 0.55, sx, 0.68, -0.02, 0x2c2f3a));
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}
function makeBin() {
  const parts = [
    cylAt(0.3, 0.26, 0.82, 0, 0.41, 0, 0x2e6b4a, 12),
    cylAt(0.34, 0.32, 0.1, 0, 0.87, 0, 0x1e4630, 12),
    cylAt(0.31, 0.31, 0.07, 0, 0.68, 0, 0xffc400, 12), // gold band
    boxAt(0.42, 0.09, 0.08, 0, 0.55, 0.28, 0x14261a), // slot
  ];
  for (let i = 0; i < 8; i++) { // vertical ribs
    const a = (i / 8) * Math.PI * 2;
    parts.push(boxAt(0.045, 0.7, 0.045, Math.cos(a) * 0.3, 0.42, Math.sin(a) * 0.3, 0x24553a));
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}
function makeHydrant() {
  const parts = [
    cylAt(0.15, 0.19, 0.62, 0, 0.36, 0, 0xd63a2e, 10),
    sphAt(0.16, 0, 0.72, 0, 0xd63a2e, 1, 0.75, 1),
    cylAt(0.07, 0.07, 0.1, 0, 0.86, 0, 0xf2c14e, 6), // top nut
    cylAt(0.2, 0.22, 0.12, 0, 0.06, 0, 0xa82a20, 10),
    boxAt(0.34, 0.07, 0.34, 0, 0.035, 0, 0x8a1e1e),
  ];
  for (const sx of [-1, 1]) { // side caps with silver rims
    const cap = new THREE.CylinderGeometry(0.095, 0.095, 0.14, 8);
    paint(cap, 0xf2c14e);
    cap.rotateZ(Math.PI / 2);
    cap.translate(sx * 0.2, 0.48, 0);
    parts.push(cap);
  }
  const front = new THREE.CylinderGeometry(0.11, 0.11, 0.12, 8);
  paint(front, 0xf2c14e);
  front.rotateX(Math.PI / 2);
  front.translate(0, 0.42, 0.18);
  parts.push(front);
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}
function makeNewsstand() {
  const parts = [
    boxAt(1.7, 1.35, 1.05, 0, 0.68, 0, 0x3a5a7a),
    boxAt(2.0, 0.1, 1.4, 0, 1.52, 0, 0xc23a4a), // red roof slab
    boxAt(1.7, 0.3, 0.08, 0, 1.32, 0.56, 0xf2ead8), // sign board
    boxAt(1.5, 0.08, 0.5, 0, 0.62, 0.62, 0x2a4a6a), // counter shelf
  ];
  // magazine rack: rows of bright covers
  const covers = [0xe85d75, 0xffc400, 0x35d0ff, 0x3ddc84, 0xff8c5a, 0xb78cff];
  for (let row = 0; row < 2; row++) for (let i = 0; i < 5; i++)
    parts.push(boxAt(0.24, 0.34, 0.04, -0.56 + i * 0.28, 0.92 + row * 0.0 + (row ? -0.42 : 0), 0.56, covers[(i + row * 3) % covers.length]));
  for (const sx of [-0.78, 0.78]) parts.push(cylAt(0.04, 0.04, 1.5, sx, 0.75, 0.62, 0x2c2f3a, 6));
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}
function makePostBox() {
  // Friendly red post box with a domed top and slot.
  const parts = [
    cylAt(0.3, 0.32, 1.05, 0, 0.55, 0, 0xc22e3a, 12),
    sphAt(0.3, 0, 1.08, 0, 0xc22e3a, 1, 0.55, 1),
    cylAt(0.33, 0.33, 0.09, 0, 0.95, 0, 0x8a1e28, 12),
    boxAt(0.36, 0.07, 0.08, 0, 0.82, 0.28, 0x2a1418), // slot
    boxAt(0.3, 0.22, 0.04, 0, 0.55, 0.3, 0xf2ead8), // collection plate
    cylAt(0.36, 0.38, 0.12, 0, 0.06, 0, 0x8a1e28, 12),
  ];
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}
function makeBusStop() {
  // Shelter: posts, curved-look roof, glass back + side, bench, ad panel.
  // The BUS sign plane is added separately in populateCity (text).
  const parts = [];
  for (const [px, pz] of [[-1.5, -0.55], [1.5, -0.55], [-1.5, 0.55], [1.5, 0.55]])
    parts.push(cylAt(0.055, 0.055, 2.5, px, 1.25, pz, 0x2e6b8a, 7));
  const roof = new THREE.BoxGeometry(3.5, 0.1, 1.55);
  paintGradient(roof, -0.05, 0.05, 0x2a5a7a, 0x3a9ad9);
  roof.rotateX(0.07);
  roof.translate(0, 2.56, 0);
  parts.push(roof);
  parts.push(boxAt(3.5, 0.16, 0.08, 0, 2.42, 0.74, 0xffc400)); // gold fascia
  parts.push(boxAt(3.0, 1.7, 0.05, 0, 1.25, -0.55, 0x9fd4e8)); // glass back (pale)
  parts.push(boxAt(0.05, 1.7, 1.1, -1.5, 1.25, 0, 0x9fd4e8)); // glass side
  parts.push(boxAt(3.0, 0.07, 0.07, 0, 2.12, -0.55, 0x2e6b8a));
  parts.push(boxAt(3.0, 0.07, 0.07, 0, 0.42, -0.55, 0x2e6b8a));
  for (let i = 0; i < 3; i++) parts.push(boxAt(2.6, 0.06, 0.13, 0, 0.55, -0.34 + i * 0.16, 0x8a5f38));
  for (const sx of [-1.1, 1.1]) parts.push(boxAt(0.08, 0.55, 0.45, sx, 0.28, -0.18, 0x23262e));
  // ad panel at the end: sunset gradient blocks (no text — kid art)
  parts.push(boxAt(0.08, 1.7, 0.95, 1.62, 1.15, 0, 0x23262e));
  parts.push(boxAt(0.05, 0.55, 0.8, 1.66, 1.68, 0, 0xff8c5a));
  parts.push(boxAt(0.05, 0.55, 0.8, 1.66, 1.12, 0, 0xd96a8a));
  parts.push(boxAt(0.05, 0.5, 0.8, 1.66, 0.6, 0, 0x5a4a8a));
  parts.push(sphAt(0.17, 1.7, 1.62, 0, 0xffd98a, 0.35, 1, 1)); // sun disc
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}
function makeBollard() {
  const parts = [
    cylAt(0.09, 0.11, 0.85, 0, 0.43, 0, 0x2c2f3a, 7),
    coneAt(0.1, 0.14, 0, 0.92, 0, 0x2c2f3a),
    cylAt(0.1, 0.1, 0.14, 0, 0.68, 0, 0xf2ead8, 7), // reflective band
    cylAt(0.14, 0.16, 0.08, 0, 0.04, 0, 0x1c1e24, 7),
  ];
  return new THREE.Mesh(merged(parts), vertMat);
}
function makeCone() {
  const parts = [
    coneAt(0.21, 0.62, 0, 0.36, 0, 0xe86a2e),
    cylAt(0.13, 0.16, 0.14, 0, 0.36, 0, 0xf2ead8, 7), // white band
    boxAt(0.42, 0.05, 0.42, 0, 0.025, 0, 0xc2541e),
  ];
  return new THREE.Mesh(merged(parts), vertMat);
}
// Rooftop props — sit on building roofs (v1.8 Phase 2b: + vent, solar
// panel, rooftop garden; antenna gains a red beacon).
function makeRoofProp(kind) {
  let parts;
  if (kind === 'tank') {
    parts = [
      cylAt(0.72, 0.72, 1.5, 0, 1.05, 0, 0xa8875e, 9),
      coneAt(0.88, 0.62, 0, 2.1, 0, 0x6a5a42),
      cylAt(0.74, 0.74, 0.12, 0, 1.55, 0, 0x8a6a42, 9), // hoop bands
      cylAt(0.74, 0.74, 0.12, 0, 0.62, 0, 0x8a6a42, 9),
    ];
    for (const [lx, lz] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]])
      parts.push(boxAt(0.12, 0.75, 0.12, lx, 0.38, lz, 0x5a4a3a));
    parts.push(boxAt(1.3, 0.08, 0.08, 0, 0.45, -0.55, 0x5a4a3a));
    parts.push(boxAt(1.3, 0.08, 0.08, 0, 0.45, 0.55, 0x5a4a3a));
  } else if (kind === 'antenna') {
    parts = [
      cylAt(0.04, 0.08, 3.4, 0, 1.7, 0, 0x6a6e74, 6),
      boxAt(1.5, 0.06, 0.06, 0, 3.05, 0, 0x6a6e74),
      boxAt(1.1, 0.06, 0.06, 0, 2.55, 0, 0x6a6e74),
      boxAt(0.06, 0.06, 0.8, 0, 3.05, 0, 0x6a6e74),
      boxAt(0.55, 0.55, 0.55, 0, 0.28, 0, 0x7a7e84),
      boxAt(0.17, 0.17, 0.17, 0, 3.48, 0, 0xff3a4a), // beacon
    ];
  } else if (kind === 'vent') {
    parts = [
      cylAt(0.3, 0.36, 0.75, 0, 0.38, 0, 0x9aa0a4, 10),
      sphAt(0.44, 0, 0.82, 0, 0x7a7e84, 1, 0.55, 1), // mushroom cap
      cylAt(0.38, 0.38, 0.08, 0, 0.72, 0, 0x4a4e52, 10),
    ];
  } else if (kind === 'solar') {
    const panel = new THREE.BoxGeometry(2.2, 0.08, 1.5);
    paint(panel, 0x2456a8);
    panel.rotateX(-0.42);
    panel.translate(0, 0.72, 0);
    parts = [panel,
      boxAt(0.09, 0.55, 0.09, -0.9, 0.28, 0.45, 0x6a6e74),
      boxAt(0.09, 0.55, 0.09, 0.9, 0.28, 0.45, 0x6a6e74),
      boxAt(0.09, 0.95, 0.09, -0.9, 0.48, -0.45, 0x6a6e74),
      boxAt(0.09, 0.95, 0.09, 0.9, 0.48, -0.45, 0x6a6e74)];
    for (let i = -1; i <= 1; i++) { // cell grid lines
      const line = new THREE.BoxGeometry(0.05, 0.1, 1.5);
      paint(line, 0x7fb2e8);
      line.rotateX(-0.42);
      line.translate(i * 0.72, 0.73, 0);
      parts.push(line);
    }
  } else if (kind === 'garden') {
    parts = [
      boxAt(2.4, 0.45, 1.4, 0, 0.23, 0, 0x8a7a68),
      boxAt(2.24, 0.08, 1.24, 0, 0.48, 0, 0x3d2c1c),
      clusterAt(0.55, -0.7, 0.75, 0, 0x1a4520, 0x4c9c4a, 1.3, 0.65, 1.1, 3),
      clusterAt(0.5, 0.1, 0.8, 0.2, 0x1e5226, 0x5c9440, 1.3, 0.65, 1.1, 5),
      clusterAt(0.45, 0.8, 0.72, -0.15, 0x173f1e, 0x3f8c42, 1.3, 0.65, 1.1, 7),
    ];
    for (let i = 0; i < 6; i++)
      parts.push(boxAt(0.12, 0.1, 0.12, rnd(-1, 1), rnd(0.9, 1.05), rnd(-0.45, 0.45),
        pick([0xe85d75, 0xffc400, 0xff8c5a])));
  } else { // AC unit
    parts = [
      boxAt(1.5, 0.85, 1.05, 0, 0.43, 0, 0x9aa0a4),
      cylAt(0.34, 0.34, 0.1, -0.32, 0.9, 0, 0x4a4e52, 9),
      cylAt(0.34, 0.34, 0.1, 0.38, 0.9, 0, 0x4a4e52, 9),
      boxAt(1.6, 0.08, 1.15, 0, 0.88, 0, 0x7a7e84),
      boxAt(1.52, 0.5, 0.05, 0, 0.45, 0.54, 0x6a6e74), // grille face
    ];
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}
// Street-name blades + stop signs (canvas textures, cached; original names only).
const STREET_NAMES = ['OCEAN DR', 'PALM AVE', 'SUNSET BLVD', 'CORAL WAY', 'NEON ST', 'TIDE ST', 'MANGO LN', 'STARLIGHT AVE'];
const signTexCache = new Map();
function streetSignTex(text) {
  if (signTexCache.has(text)) return signTexCache.get(text);
  const t = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#1e5c2e'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(3, 3, w - 6, h - 6);
    // Phase J: shrink the font until the text fits — the old fixed 34px
    // clipped the longest name, STARLIGHT AVE (269px in a 256px canvas).
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = 34;
    g.font = `bold ${size}px Arial`;
    while (size > 22 && g.measureText(text).width > w - 10) { size -= 2; g.font = `bold ${size}px Arial`; }
    g.fillText(text, w / 2, h / 2 + 1);
  });
  signTexCache.set(text, t);
  return t;
}
const stopSignTex = canvasTex(128, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#c22e2e';
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + i * Math.PI / 4;
    const px = 64 + Math.cos(a) * 58, py = 64 + Math.sin(a) * 58;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.closePath(); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 5; g.stroke();
  g.fillStyle = '#fff'; g.font = 'bold 30px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('STOP', 64, 66);
});
const signMatCache = new Map();
function streetSignMat(text) {
  if (!signMatCache.has(text)) signMatCache.set(text, new THREE.MeshStandardMaterial({ map: streetSignTex(text), roughness: 0.6, side: THREE.DoubleSide }));
  return signMatCache.get(text);
}
// v1.8 Phase 2b: kid-friendly direction finger signs + bus stop sign
// (original places only, legible, cached like the street blades).
const DIR_SIGNS = ['BEACH \u2192', '\u2190 ZOO', 'PIER \u2192', '\u2190 PARK', 'AQUARIUM \u2192', '\u2190 MINI GOLF'];
const dirSignCache = new Map();
function dirSignMat(text) {
  if (!dirSignCache.has(text)) {
    const t = canvasTex(384, 80, (g, w, h) => {
      g.fillStyle = '#14532d'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      let size = 42;
      g.font = `bold ${size}px Arial`;
      while (size > 26 && g.measureText(text).width > w - 24) { size -= 2; g.font = `bold ${size}px Arial`; }
      g.fillText(text, w / 2, h / 2 + 2);
    });
    dirSignCache.set(text, new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, side: THREE.DoubleSide }));
  }
  return dirSignCache.get(text);
}
let busSignMatCache = null;
function busSignMat() {
  if (!busSignMatCache) {
    const t = canvasTex(192, 256, (g, w, h) => {
      g.fillStyle = '#14532d'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(5, 5, w - 10, h - 10);
      // simple bus pictogram
      g.fillStyle = '#ffc400';
      g.fillRect(36, 34, 120, 92);
      g.fillStyle = '#bfe6f2'; g.fillRect(48, 48, 96, 34);
      g.fillStyle = '#23262e';
      g.beginPath(); g.arc(64, 132, 13, 0, 7); g.fill();
      g.beginPath(); g.arc(128, 132, 13, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 54px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('BUS', w / 2, 196);
    });
    busSignMatCache = new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, side: THREE.DoubleSide });
  }
  return busSignMatCache;
}
// v1.8 Phase 2b: stop / direction / bus signs share ONE atlas so a
// segment's signs merge into a single mesh (up to 3 calls -> 1).
const SIGN_ATLAS = { tex: null, mat: null };
function ensureSignAtlas() {
  if (SIGN_ATLAS.tex) return SIGN_ATLAS;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  g.drawImage(stopSignTex.image, 0, 0, 256, 256);
  DIR_SIGNS.forEach((text, i) => g.drawImage(dirSignMat(text).map.image, 256, i * 80, 384, 80));
  g.drawImage(busSignMat().map.image, 640, 0, 192, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(anisotropyCap(), renderer.capabilities.getMaxAnisotropy());
  SIGN_ATLAS.tex = t;
  SIGN_ATLAS.mat = new THREE.MeshStandardMaterial({
    map: t, transparent: true, alphaTest: 0.08, roughness: 0.55, side: THREE.DoubleSide });
  return SIGN_ATLAS;
}
function signAtlasUV(geo, cell) {
  const cells = {
    stop: [0, 0, 256, 256], bus: [640, 0, 192, 256],
  };
  const [x, y, w, h] = typeof cell === 'number' ? [256, cell * 80, 384, 80] : cells[cell];
  const inset = 2, W = 1024, H = 512;
  const u0 = (x + inset) / W, u1 = (x + w - inset) / W;
  const v1 = 1 - (y + inset) / H, v0 = 1 - (y + h - inset) / H;
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return geo;
}
const signBladeGeo = new THREE.PlaneGeometry(2.4, 0.6);
// Task F merged front+back blade (see makeSegment). mergeGeometries is
// imported in the WORLD section below; module imports hoist.
const signBladePairGeo = (() => {
  const front = signBladeGeo.clone();
  const back = signBladeGeo.clone();
  back.rotateY(Math.PI); back.translate(0, 0, -0.02);
  return mergeGeometries([front, back]);
})();
const signStopGeo = new THREE.PlaneGeometry(0.85, 0.85);
const busSignPairGeo = (() => {
  const front = new THREE.PlaneGeometry(0.75, 1.0);
  const back = new THREE.PlaneGeometry(0.75, 1.0);
  back.rotateY(Math.PI); back.translate(0, 0, -0.02);
  return mergeGeometries([front, back]);
})();
// Billboards with original art (never copied brands).
const BILLBOARDS = [
  { name: 'SUNSET CINEMA', sub: 'NOW SHOWING', sky: ['#ff995c', '#c74f99'], accent: '#ffd98a' },
  { name: 'OCEAN VIEW', sub: 'ROOMS · POOL · PALMS', sky: ['#2a6fc0', '#39d5ff'], accent: '#ffffff' },
  { name: 'NEON NIGHTS', sub: 'LIVE MUSIC', sky: ['#210d52', '#ff5da2'], accent: '#7dff9a' },
  { name: 'PALM GROVE', sub: 'FRESH JUICE · CAFE', sky: ['#ff8c40', '#ffb52e'], accent: '#2e7d32' },
  { name: 'APEX COINS', sub: 'COLLECT THEM ALL!', sky: ['#3a2a7a', '#7a3a9a'], accent: '#ffc400', art: 'coin' },
  { name: 'SUNSET ZOO', sub: 'SAY HI TO THE LIONS', sky: ['#2e8b6b', '#7ac74f'], accent: '#fff2dc', art: 'lion' },
];
const billboardTexCache = new Map();
function billboardTex(variant) {
  if (billboardTexCache.has(variant)) return billboardTexCache.get(variant);
  const B = BILLBOARDS[variant % BILLBOARDS.length];
  const t = canvasTex(512, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, B.sky[0]); gr.addColorStop(1, B.sky[1]);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    // sun + palm silhouettes
    g.fillStyle = B.accent; g.beginPath(); g.arc(w * 0.78, h * 0.34, 34, 0, 7); g.fill();
    g.strokeStyle = 'rgba(20,16,12,.85)'; g.lineWidth = 8; g.lineCap = 'round';
    for (const px of [70, 440]) {
      g.beginPath(); g.moveTo(px, h); g.lineTo(px, h - 90); g.stroke();
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI * (0.15 + i * 0.14);
        g.beginPath(); g.moveTo(px, h - 90); g.lineTo(px + Math.cos(a) * 62, h - 90 + Math.sin(a) * 42); g.stroke();
      }
    }
    if (B.art === 'coin') { // big gold coin with a star, coin sparkles
      g.fillStyle = '#ffc400'; g.beginPath(); g.arc(w * 0.8, h * 0.36, 44, 0, 7); g.fill();
      g.strokeStyle = '#c98d1e'; g.lineWidth = 6; g.beginPath(); g.arc(w * 0.8, h * 0.36, 34, 0, 7); g.stroke();
      g.fillStyle = '#fff2dc';
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 11 : 24;
        const px = w * 0.8 + Math.cos(a) * r, py = h * 0.36 + Math.sin(a) * r;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath(); g.fill();
      for (const [sx, sy] of [[70, 60], [120, 150], [430, 170]]) {
        g.fillStyle = '#ffc400'; g.beginPath(); g.arc(sx, sy, 13, 0, 7); g.fill();
        g.strokeStyle = '#c98d1e'; g.lineWidth = 3; g.beginPath(); g.arc(sx, sy, 9, 0, 7); g.stroke();
      }
    } else if (B.art === 'lion') { // friendly lion face: mane + muzzle
      g.fillStyle = '#e8853a';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        g.beginPath(); g.arc(w * 0.8 + Math.cos(a) * 40, h * 0.38 + Math.sin(a) * 40, 17, 0, 7); g.fill();
      }
      g.fillStyle = '#f7c873'; g.beginPath(); g.arc(w * 0.8, h * 0.38, 38, 0, 7); g.fill();
      g.fillStyle = '#fff2dc'; g.beginPath(); g.ellipse(w * 0.8, h * 0.38 + 16, 18, 13, 0, 0, 7); g.fill();
      g.fillStyle = '#3a2a20';
      g.beginPath(); g.arc(w * 0.8 - 14, h * 0.38 - 8, 4.5, 0, 7); g.fill();
      g.beginPath(); g.arc(w * 0.8 + 14, h * 0.38 - 8, 4.5, 0, 7); g.fill();
      g.beginPath(); g.ellipse(w * 0.8, h * 0.38 + 9, 7, 5, 0, 0, 7); g.fill();
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    let bfs = 54;
    g.font = `900 ${bfs}px Arial`;
    while (bfs > 34 && g.measureText(B.name).width > w - 56) { bfs -= 3; g.font = `900 ${bfs}px Arial`; }
    g.fillStyle = '#fff';
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 10;
    g.fillText(B.name, w / 2, h * 0.52);
    g.font = 'bold 26px Arial'; g.fillStyle = B.accent;
    g.fillText(B.sub, w / 2, h * 0.74);
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(4, 4, w - 8, h - 8);
  });
  billboardTexCache.set(variant, t);
  return t;
}
const billboardMatCache = new Map();
function billboardMat(variant) {
  if (!billboardMatCache.has(variant)) billboardMatCache.set(variant, new THREE.MeshStandardMaterial({ map: billboardTex(variant), roughness: 0.7, emissive: 0xffffff, emissiveMap: billboardTex(variant), emissiveIntensity: 0.25 }));
  return billboardMatCache.get(variant);
}
const billboardGeo = new THREE.PlaneGeometry(7, 3.5);
// Crosswalk: zebra stripes + stop line, laid over the road at cross streets.
const crosswalkTex = canvasTex(512, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  // zebra stripes running with the traffic flow, paint-worn
  for (let x = 14; x < w - 20; x += 58) {
    g.fillStyle = 'rgba(242,240,232,.94)';
    g.fillRect(x, 18, 32, h - 36);
    g.fillStyle = 'rgba(40,36,32,.4)';
    for (let i = 0; i < 90; i++) g.fillRect(x + Math.random() * 32, 18 + Math.random() * (h - 36), 2.4, 2.4);
    g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x, 18, 32, 3);
  }
  g.fillStyle = 'rgba(242,240,232,.9)';
  g.fillRect(0, 0, w, 11); // stop lines (both ends — cross traffic both ways)
  g.fillRect(0, h - 11, w, 11);
  g.fillStyle = 'rgba(40,36,32,.35)';
  for (let i = 0; i < 260; i++) g.fillRect(Math.random() * w, Math.random() < 0.5 ? Math.random() * 11 : h - 11 + Math.random() * 11, 3, 2);
});
const crosswalkMat = new THREE.MeshStandardMaterial({ map: crosswalkTex, transparent: true, depthWrite: false, roughness: 0.55, emissive: 0xffffff, emissiveMap: crosswalkTex, emissiveIntensity: 0.07 }); // v1.8 Phase 2b: lit by scene, faint self-glow keeps it legible at night
const crosswalkGeo = new THREE.PlaneGeometry(12, 3.4);

// ---------- distant landmarks (one group per map, toggled by setMap) ----------
function landmarkGroup(build) { const g = new THREE.Group(); build(g); g.visible = false; scene.add(g); return g; }
const desertLandmarks = landmarkGroup(g => {
  // v1.8 Phase 2a: two mesa layers — a nearer saturated layer that reads
  // as stratified rock through the haze, and a paler far layer for depth
  // (atmospheric perspective). One merged mesh for the whole group.
  const parts = [];
  const nearBands = [0x462008, 0x9a5a28, 0x5a2c0e, 0xb26c32, 0x6a3612]; // v1.11 P3 deep strata, survive fog+sun
  const farBands = [0x8a5c36, 0xa87848, 0x96683c, 0xb88854, 0x9c7042];
  let seed = 1;
  for (const [x, z, r, h] of [[-215, -255, 62, 52], [185, -285, 78, 64], [-330, -190, 52, 40], [300, -215, 48, 44], [95, -310, 88, 68], [-105, -330, 70, 56]])
    mesaParts(parts, x, z, r, h, nearBands, seed += 3);
  for (const [x, z, r, h] of [[-300, -420, 110, 78], [260, -440, 125, 88], [20, -460, 140, 92]])
    mesaParts(parts, x, z, r, h, farBands, seed += 3);
  g.add(landmarkMesh(parts));
});
const snowLandmarks = landmarkGroup(g => {
  // v1.8 Phase 2a: layered ridge peaks with dark rock faces and irregular
  // snowlines, brought inside the fog so the rock actually reads; a paler
  // far range behind for depth. One merged mesh.
  const parts = [];
  let seed = 11;
  for (const [x, z, r, h] of [[-225, -245, 118, 175], [190, -262, 140, 205], [-88, -278, 98, 145], [305, -215, 105, 155], [-350, -185, 88, 125], [52, -292, 128, 190]])
    mountainParts(parts, x, z, r, h, pick([0x2e3944, 0x28323e, 0x36424e]), 0xe4eef8, seed += 7, 0.76); // v1.10 nearer, darker rock, higher snowline
  for (const [x, z, r, h] of [[-320, -430, 165, 235], [300, -450, 180, 255], [10, -470, 190, 265]])
    mountainParts(parts, x, z, r, h, 0x5e6a76, 0xe8f0f8, seed += 7, 0.5);
  g.add(landmarkMesh(parts));
});
const forestLandmarks = landmarkGroup(g => {
  // v1.8 Phase 2a: layered tree-covered ridges inside the fog (the old
  // hills sat beyond fog-far and rendered as grey domes), with conifer
  // treeline silhouettes on the crests. One merged mesh.
  const parts = [];
  let seed = 23;
  for (const [x, z, r, bot, top] of [[-235, -232, 132, 0x10281a, 0x24522c], [198, -246, 152, 0x0e2416, 0x204a28], [-50, -268, 138, 0x12301c, 0x2a5c32], [328, -192, 112, 0x10281a, 0x24522c]])
    hillParts(parts, x, z, r, 0.34, bot, top, seed += 3, 19); // v1.10 nearer, deeper ridges, denser treeline
  for (const [x, z, r] of [[-300, -385, 175], [280, -400, 190], [0, -420, 200]])
    hillParts(parts, x, z, r, 0.3, 0x2c4c38, 0x48704e, seed += 3, 10, 0x274a32);
  g.add(landmarkMesh(parts));
});
const highwayLandmarks = landmarkGroup(g => {
  // v1.8 Phase 2a: rolling green hills with treelines in front, rocky
  // snow-capped peaks behind — elevated motorway vista, layered depth.
  const parts = [];
  let seed = 31;
  for (const [x, z, r, bot, top] of [[-248, -258, 148, 0x22461c, 0x447434], [235, -280, 162, 0x274e20, 0x4c8438], [-78, -292, 138, 0x1f4018, 0x3f6e2e], [350, -212, 118, 0x22461c, 0x447434]])
    hillParts(parts, x, z, r, 0.3, bot, top, seed += 3, 13, 0x22461f); // v1.10
  for (const [x, z, r, h] of [[-225, -302, 105, 150], [265, -312, 122, 178], [25, -348, 150, 205]])
    mountainParts(parts, x, z, r, h, 0x16222f, 0xcfe2f6, seed += 7, 0.92); // v1.11 dark blue-grey rock, snow on crests only (was beige pyramids)
  g.add(landmarkMesh(parts));
});
const LANDMARKS = { city: null, desert: desertLandmarks, snow: snowLandmarks, forest: forestLandmarks, highway: highwayLandmarks };

// ---------- particles (dust / snow / leaves — one Points system, per-map behaviour) ----------
// Phase 6 (R-43): particle pools live in js/effects.js now (ambient drift
// + burst pops). The glow texture below is still used by the light pools.
initEffects(scene);

// ---------- Rain layer (owned by the Weather Director, v1.7.0) ----------
// Falling streaks + wet road + windshield droplets + a thin wiper that
// sweeps while it rains and parks out of view when dry. Rain ONLY ever
// runs where the map whitelist allows it (forest/city/highway) and only
// via the director — never in Desert Dunes or Snow Peaks, whatever an
// old save, ?rain=1 or a debug hook asks for.
scene.add(camera); // the camera carries the droplet plane + wiper as children
const RAIN_N = 900;
let rainDrawn = RAIN_N; // v1.8 Phase 7: drawn subset (setRainVisuals)
const rainGeo = new THREE.BufferGeometry();
const rainPos = new Float32Array(RAIN_N * 3);
for (let i = 0; i < RAIN_N; i++) {
  rainPos[i * 3] = rnd(-25, 25);
  rainPos[i * 3 + 1] = rnd(0, 28);
  rainPos[i * 3 + 2] = rnd(-34, -6); // v1.9.1: group sits at camera.z-8, so drops stay >=14 m ahead of the lens (was up to 12 m behind it: giant blurry streaks)
}
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const streakTex = canvasTex(16, 64, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, 'rgba(190,215,235,0)'); gr.addColorStop(0.5, 'rgba(190,215,235,.8)');
  gr.addColorStop(1, 'rgba(190,215,235,0)');
  g.fillStyle = gr; g.fillRect(6, 0, 4, h);
});
const rainMat = new THREE.PointsMaterial({ color: 0xbfd4e8, size: 1.15, /* v1.9.1: was 1.6 */ map: streakTex, transparent: true, opacity: 0.5, depthWrite: false });
const rainGroup = new THREE.Group();
const rainPoints = new THREE.Points(rainGeo, rainMat);
rainPoints.frustumCulled = false;
rainGroup.add(rainPoints);
rainGroup.visible = false;
scene.add(rainGroup);
let rainOn = false;
// Windshield droplets (cockpit only): a camera-attached plane just in front
// of the lens, so the drops stay on the glass while the world moves.
const dropletTex = canvasTex(256, 256, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * w, y = Math.random() * h, r = 1.5 + Math.random() * 5;
    g.fillStyle = 'rgba(200,220,240,.28)';
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1;
    g.beginPath(); g.arc(x, y, r, Math.PI * 1.1, Math.PI * 1.7); g.stroke();
  }
  for (let i = 0; i < 14; i++) { // a few drops running down the glass
    const x = Math.random() * w, y = Math.random() * h;
    g.strokeStyle = 'rgba(200,220,240,.35)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-2, 2), y + rnd(18, 42)); g.stroke();
  }
});
dropletTex.wrapT = THREE.RepeatWrapping; // Task F: slow downward creep
const dropletPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.9),
  new THREE.MeshBasicMaterial({ map: dropletTex, transparent: true, opacity: 0.4, depthWrite: false }));
dropletPlane.position.set(0, -0.02, -0.55);
dropletPlane.visible = false;
camera.add(dropletPlane);
// Thin wiper on the windshield (cockpit only, rain only). The GLB wiper is
// hidden in the cockpit (see loadPlayerCar) because the model parks it high
// across the glass; this one sweeps while it rains and is hidden when dry.
const camWiper = new THREE.Group();
{
  const bladeGeo = new THREE.BoxGeometry(0.55, 0.035, 0.012);
  bladeGeo.translate(0.275, 0, 0); // pivot at the wiper's left end
  const blade = new THREE.Mesh(bladeGeo, new THREE.MeshBasicMaterial({ color: 0x14161a }));
  camWiper.add(blade);
  camWiper.position.set(-0.42, -0.32, -0.52);
  camWiper.visible = false;
  camera.add(camWiper);
}
// Phase F: cockpit fill spotlight (cockpit only). In the city sunset the
// interior gets almost no direct light, so the steering wheel reads
// dark-on-dark while the sky env that lights it is pink. A small warm
// spot on the camera, aimed down at the wheel/dash, lifts the wheel,
// cluster surround and seats without touching the chase view or the road
// ahead (narrow cone, distance 2.6, decay 1.6 — the headliner above and
// the road ahead sit outside the cone / past its range). Visibility
// follows cockpitShouldHide() via refreshCockpitVisibility().
const cockpitFill = new THREE.SpotLight(0xffe2b8, 1.25, 3.4, 1.15, 1.0, 1.2); // v1.8 Phase 3: 3.2 -> 1.25, wider/softer — the old hotspot blew out the vents and wheel spokes while the dash stayed black; lifted interior materials do the rest.
cockpitFill.position.set(0, 0.12, 0.18);
const cockpitFillTarget = new THREE.Object3D();
cockpitFillTarget.position.set(0, -0.35, -1);
cockpitFill.target = cockpitFillTarget;
cockpitFill.visible = false;
camera.add(cockpitFill, cockpitFillTarget);
// ---------- LIVE instrument cluster (v1.7.0 Task B: ONE gauge set) ----------
// The cockpit used to show three speed readouts at once: the baked GLB
// dial (needle frozen at 0), this live canvas cluster glued to the camera
// at one offset for every car, and the HTML HUD speed chip. Now exactly
// one gauge set is visible per camera mode:
//   cockpit: this live cluster only — anchored per car on carBody (so it
//     pitches/rolls with the dash and steering wheel instead of swimming
//     with the camera), the baked cluster quad is dropped from the
//     Screens mesh draw range, and the HUD speed number/bar are hidden
//     (body.cockpit-view, css/main.css; coins/score/distance stay).
//   chase: the HUD speed chip only — this plane is hidden, never floating.
// Anchors (data/cars.js clusterAnchor) are measured from each GLB's own
// Screens cluster quad + steering-wheel bbox, in carBody space (front
// -Z): the baked quad centre is x -0.36 on every car (the old per-car
// comments saying -0.18 were half the real value), y/z per car below.
// The mirror is a real low-resolution rear view: a second camera behind
// the car (looking back down the road) rendered into a 256x128 target
// each frame the cockpit is visible, shown on a camera-attached plane
// where the model's mirror sits (top-right). The mirror pass reuses the
// main render's shadow maps (autoUpdate off during the pass) and the
// frame() draw-call snapshot is taken after the mirror pass, so the
// published draw-call count stays comparable to the pre-Phase-A baseline.
const clusterCanvas = document.createElement('canvas');
clusterCanvas.width = 512; clusterCanvas.height = 256;
const clusterCtx = clusterCanvas.getContext('2d');
const clusterTex = new THREE.CanvasTexture(clusterCanvas);
clusterTex.colorSpace = THREE.SRGBColorSpace;
clusterTex.anisotropy = 4; // dial text is viewed at an angle; keep it crisp
const clusterPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.23),
  new THREE.MeshBasicMaterial({ map: clusterTex, transparent: true, toneMapped: false }));
clusterPlane.visible = false;
clusterPlane.renderOrder = 3; // after the dash/glass transparents; depth test still lets the wheel occlude it
// Parked on the camera only until the first loadPlayerCar() re-parents it
// onto carBody at the car's clusterAnchor (carBody is declared later).
camera.add(clusterPlane);
let clusterAnchor = null; // active car's anchor (data/cars.js), for hooks
let screensMeshes = []; // driving car's Screens meshes (baked cluster quad toggle)
let bakedClusterVisible = true;
// Gear bands as fractions of the car's effective top speed, so every car
// uses all 6 gears across its own range (the old fixed 28 km/h steps put
// the 245 km/h Storm in 6th from 140 km/h). G.gear (shift sound) and the
// tachometer share gearForKmh(), so what you hear is what the dial shows.
const GEAR_TOP_FRAC = [0.18, 0.32, 0.48, 0.65, 0.82, 1.0];
function gearForKmh(kmh, topKmh) {
  const top = topKmh > 0 ? topKmh : 165;
  for (let i = 0; i < GEAR_TOP_FRAC.length; i++) if (kmh <= GEAR_TOP_FRAC[i] * top) return i + 1;
  return 6;
}
// RPM follows the gear: it climbs toward the redline as speed approaches
// that gear's top speed, then DROPS on the upshift (ratio of the two gear
// tops), instead of the old single linear ramp to top speed.
function rpmForKmh(kmh, topKmh) {
  const top = topKmh > 0 ? topKmh : 165;
  const gear = gearForKmh(kmh, top);
  const gearTop = GEAR_TOP_FRAC[gear - 1] * top;
  const ratio = gearTop > 0 ? kmh / gearTop : 0;
  return { gear, rpm: Math.max(900, Math.min(7400, 900 + 5900 * ratio)) };
}
// Dial maximum: the car's effective top speed (upgrades included, via
// stats.topKmh) rounded UP to the next 20 in the displayed unit, so a
// 245 km/h car gets a 260 dial and never pegs at 240. Nitro overspeed
// can still pass the top of the dial — the needle clamps, the digital
// number (identical to the HUD number) stays exact.
function clusterDialMax(topKmh) {
  const dispTop = save.settings.speedUnits === 'mph' ? topKmh * 0.621371 : topKmh;
  let max = Math.ceil(dispTop / 20) * 20;
  if (max <= dispTop) max += 20;
  return Math.max(60, max);
}
function computeClusterState() {
  const kmh = G.kmh || 0, top = (stats && stats.topKmh) || 165;
  const disp = displaySpeed(kmh);
  const dialMax = clusterDialMax(top);
  const gearRpm = rpmForKmh(kmh, top);
  const gear = gearRpm.gear;
  // Task C: engine load — the tach climbs on a hill at the same road
  // speed (and eases downhill), like a real car working harder.
  const load = Math.max(-0.3, Math.min(0.4, (G.slope || 0) * 4));
  const rpm = Math.max(900, Math.min(7600, gearRpm.rpm * (1 + load * 0.35)));
  const nitroReady = NITRO.charge >= 100 && NITRO.cooldown <= 0;
  const nitroActive = NITRO.active > 0;
  const frac = Math.max(0, Math.min(1, disp.value / dialMax));
  const rpmFrac = Math.max(0, Math.min(1, rpm / 8000));
  return {
    kmh: Math.round(kmh), disp: disp.value, unit: disp.unit, dialMax,
    topKmh: Math.round(top), gear, rpm: Math.round(rpm),
    speedDeg: +(frac * 270).toFixed(1), rpmDeg: +(rpmFrac * 270).toFixed(1),
    nitroReady, nitroActive, nitroCharge: Math.round(NITRO.charge),
    slope: +(G.slope || 0).toFixed(4), roadY: +(G.roadY || 0).toFixed(2),
    visible: clusterPlane.visible,
  };
}
let clusterNeedle = { speedDeg: 0, rpmDeg: 0, kmh: 0, rpm: 0 };
let clusterLastDrawAt = 0, clusterLastKey = '';
// Redraw at most 30 Hz and only when a displayed value actually changed
// (speed number, RPM to the nearest 50, gear, nitro lamp/charge bucket,
// dial max/unit, high-contrast). v1.8 Phase 6: premium dial rendering —
// glass binnacle, bezel rings, value arcs, Fredoka numerals, tapered
// needles, gear pill and a nitro charge ring — same values and angles
// as before (needle = digital = HUD, exactly).
function drawCluster(force = false) {
  const st = computeClusterState();
  clusterNeedle = st;
  const hc = !!(save.settings && save.settings.highContrast);
  const key = [st.disp, st.unit, st.dialMax, Math.round(st.rpm / 50), st.gear,
    st.nitroActive ? 'A' : st.nitroReady ? 'R' : '-',
    Math.round(st.nitroCharge / 10), hc ? 'HC' : ''].join('|');
  const now = performance.now();
  if (!force && (key === clusterLastKey || now - clusterLastDrawAt < 33)) return;
  clusterLastKey = key; clusterLastDrawAt = now;
  const g = clusterCtx, W = 512, H = 256;
  g.clearRect(0, 0, W, H);
  const rr = (x, y, w, h, r) => {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  };
  // Binnacle housing: dark glass panel behind both dials + gear/nitro,
  // so the cluster reads as part of the dash, not two floating circles.
  const px = 14, py = 10, pw = W - 28, ph = H - 20, pr = 34;
  const housing = g.createLinearGradient(0, py, 0, py + ph);
  if (hc) { housing.addColorStop(0, '#05070f'); housing.addColorStop(1, '#05070f'); }
  else {
    housing.addColorStop(0, 'rgba(30,40,78,.96)');
    housing.addColorStop(0.55, 'rgba(11,15,34,.97)');
    housing.addColorStop(1, 'rgba(7,9,24,.98)');
  }
  rr(px, py, pw, ph, pr); g.fillStyle = housing; g.fill();
  g.strokeStyle = hc ? '#ffd34d' : 'rgba(160,200,255,.5)'; g.lineWidth = hc ? 3.5 : 2.5; g.stroke();
  if (!hc) { // top glass highlight + soft centre glow
    g.save(); rr(px, py, pw, ph, pr); g.clip();
    const sheen = g.createLinearGradient(0, py, 0, py + 70);
    sheen.addColorStop(0, 'rgba(255,255,255,.14)'); sheen.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sheen; g.fillRect(px, py, pw, 70);
    const glow = g.createRadialGradient(256, 118, 10, 256, 118, 190);
    glow.addColorStop(0, 'rgba(53,208,255,.13)'); glow.addColorStop(1, 'rgba(53,208,255,0)');
    g.fillStyle = glow; g.fillRect(px, py, pw, ph);
    g.restore();
  }
  const A0 = Math.PI * 0.75, SWEEP = Math.PI * 1.5;
  const dial = (cx, value, max, label, unit, step, redFrom, arcCols) => {
    g.save(); g.translate(cx, 120); // dial centre lifted so digital/unit clear the wheel rim
    const frac = Math.max(0, Math.min(1, value / max));
    // Face + bezel rings.
    const face = g.createRadialGradient(0, -18, 12, 0, 0, 104);
    if (hc) { face.addColorStop(0, '#0a0d1c'); face.addColorStop(1, '#04060e'); }
    else { face.addColorStop(0, '#1b2749'); face.addColorStop(0.7, '#0d1430'); face.addColorStop(1, '#060a1c'); }
    g.fillStyle = face; g.beginPath(); g.arc(0, 0, 103, 0, 7); g.fill();
    g.strokeStyle = hc ? '#ffffff' : 'rgba(190,220,255,.55)'; g.lineWidth = 3;
    g.beginPath(); g.arc(0, 0, 103, 0, 7); g.stroke();
    g.strokeStyle = hc ? 'rgba(255,211,77,.8)' : 'rgba(53,208,255,.35)'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(0, 0, 97, 0, 7); g.stroke();
    // Value arc: dim track, then the filled sweep in the dial's colours.
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(255,255,255,.15)'; g.lineWidth = 9;
    g.beginPath(); g.arc(0, 0, 90, A0, A0 + SWEEP); g.stroke();
    if (frac > 0.004) {
      const grad = g.createLinearGradient(-90, 60, 90, -60);
      grad.addColorStop(0, arcCols[0]); grad.addColorStop(0.55, arcCols[1]); grad.addColorStop(1, arcCols[2]);
      g.strokeStyle = grad; g.lineWidth = 9;
      g.beginPath(); g.arc(0, 0, 90, A0, A0 + SWEEP * frac); g.stroke();
    }
    if (redFrom !== null) { // redline zone on the tach
      g.strokeStyle = '#ff3b30'; g.lineWidth = 5;
      g.beginPath(); g.arc(0, 0, 90, A0 + SWEEP * redFrom / max, A0 + SWEEP); g.stroke();
    }
    // Ticks + numerals.
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let v = 0; v <= max; v += step / 2) {
      const major = v % step === 0;
      const a = A0 + (v / max) * SWEEP;
      const r1 = major ? 76 : 81;
      g.strokeStyle = major ? '#ffffff' : 'rgba(198,207,238,.65)';
      g.lineWidth = major ? 4 : 2; g.lineCap = 'round';
      g.beginPath();
      g.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      g.lineTo(Math.cos(a) * 84, Math.sin(a) * 84);
      g.stroke();
      if (major) {
        g.fillStyle = hc ? '#ffffff' : '#dbe7ff';
        g.font = `600 ${max > 200 ? 15 : 18}px Fredoka, Arial, sans-serif`;
        g.fillText(String(v), Math.cos(a) * 63, Math.sin(a) * 63);
      }
    }
    // Tapered needle with a short tail + hub.
    const ang = A0 + frac * SWEEP;
    const ca = Math.cos(ang), sa = Math.sin(ang), pa = ang + Math.PI / 2;
    g.fillStyle = '#ff453a';
    g.beginPath();
    g.moveTo(ca * 78, sa * 78);
    g.lineTo(Math.cos(pa) * 4.6 - ca * 16, Math.sin(pa) * 4.6 - sa * 16);
    g.lineTo(-Math.cos(pa) * 4.6 - ca * 16, -Math.sin(pa) * 4.6 - sa * 16);
    g.closePath(); g.fill();
    g.fillStyle = '#0b1026'; g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill();
    g.strokeStyle = hc ? '#ffd34d' : '#35d0ff'; g.lineWidth = 2.6;
    g.beginPath(); g.arc(0, 0, 11, 0, 7); g.stroke();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, 0, 3.6, 0, 7); g.fill();
    // Digital readout (identical to the HUD number) + unit pill.
    g.fillStyle = '#ffffff'; g.font = '700 40px Fredoka, Arial, sans-serif';
    g.fillText(label, 0, 40);
    g.font = '700 14px Fredoka, Arial, sans-serif';
    const uw = Math.max(52, g.measureText(unit).width + 22);
    rr(-uw / 2, 56, uw, 23, 11.5);
    g.fillStyle = hc ? '#ffd34d' : 'rgba(53,208,255,.2)'; g.fill();
    g.strokeStyle = hc ? '#ffd34d' : 'rgba(127,230,255,.55)'; g.lineWidth = 1.4; g.stroke();
    g.fillStyle = hc ? '#241a05' : '#a8e9ff';
    g.fillText(unit, 0, 68);
    g.restore();
  };
  dial(136, st.disp, st.dialMax, st.disp, st.unit, 20, null, ['#35d0ff', '#3ddc84', '#ffc400']);
  dial(376, st.rpm / 1000, 8, (st.rpm / 1000).toFixed(1), 'x1000 RPM', 1, 6.5, ['#35d0ff', '#ffb52e', '#ff453a']);
  // Centre column: brand, gear pill, nitro lamp with charge ring.
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = hc ? '#ffd34d' : 'rgba(168,233,255,.75)';
  g.font = '700 13px Fredoka, Arial, sans-serif';
  g.fillText('A P E X', 256, 34);
  g.fillStyle = hc ? '#ffffff' : '#97a3c8'; g.font = '700 14px Fredoka, Arial, sans-serif';
  g.fillText('GEAR', 256, 58);
  rr(228, 70, 56, 52, 14);
  g.fillStyle = hc ? '#05070f' : 'rgba(255,255,255,.07)'; g.fill();
  g.strokeStyle = hc ? '#ffffff' : 'rgba(160,200,255,.45)'; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#ffffff'; g.font = '700 42px Fredoka, Arial, sans-serif';
  g.fillText(String(st.gear), 256, 97);
  const lamp = st.nitroActive ? '#ffb52e' : st.nitroReady ? '#3ddc84' : '#46587c';
  if (st.nitroActive || st.nitroReady) { // halo, no shadowBlur cost
    const halo = g.createRadialGradient(256, 152, 4, 256, 152, 34);
    halo.addColorStop(0, st.nitroActive ? 'rgba(255,181,46,.55)' : 'rgba(61,220,132,.5)');
    halo.addColorStop(1, 'rgba(255,181,46,0)');
    g.fillStyle = halo; g.beginPath(); g.arc(256, 152, 34, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 5; g.lineCap = 'round';
  g.beginPath(); g.arc(256, 152, 19, 0, 7); g.stroke();
  if (st.nitroCharge > 0) {
    g.strokeStyle = lamp;
    g.beginPath(); g.arc(256, 152, 19, -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * Math.min(1, st.nitroCharge / 100)); g.stroke();
  }
  g.fillStyle = lamp; g.beginPath(); g.arc(256, 152, 11, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2;
  g.beginPath(); g.arc(256, 152, 11, 0, 7); g.stroke();
  g.fillStyle = st.nitroActive || st.nitroReady ? lamp : '#97a3c8';
  g.font = '700 16px Fredoka, Arial, sans-serif';
  g.fillText(st.nitroActive ? 'BOOST!' : 'NITRO', 256, 190);
  clusterTex.needsUpdate = true;
}
// NOTE: drawCluster() is NOT called here — `stats`/`NITRO` are declared
// later in this module (TDZ at this point); it is first called from
// refreshCockpitVisibility() when the cockpit becomes visible, and then
// every frame from update() while the cluster is visible (throttled
// inside drawCluster itself).
// How many speed/RPM gauge sets the driver can see right now. Counted
// from live state, never assumed: the live cluster plane, the HTML HUD
// speed number, and (in the driving cockpit) the baked GLB cluster quad.
function gaugeVisibility() {
  const hudEl = document.getElementById('hud');
  const valEl = document.querySelector('#hud-speed .val');
  const hud = !!(hudEl && valEl && !hudEl.classList.contains('hidden') &&
    getComputedStyle(valEl).display !== 'none');
  const live = clusterPlane.visible;
  const baked = cockpitShouldHide() && bakedClusterVisible;
  return { live, hud, baked, count: (live ? 1 : 0) + (hud ? 1 : 0) + (baked ? 1 : 0) };
}
const mirrorRT = new THREE.WebGLRenderTarget(256, 128);
mirrorRT.texture.colorSpace = THREE.SRGBColorSpace; // v1.11 Phase 4: linear RT sampled as display = black slab
const mirrorCam = new THREE.PerspectiveCamera(55, 2, 0.1, 900); // far must clear the r=700 sky sphere or the mirror sky is black
const mirrorGroup = new THREE.Group();
let interiorMirrorMesh = null; // Phase A (A5): the model's own interior Mirror_Case mesh (set in loadPlayerCar); the live mirror is aimed at it and the case is hidden in the cockpit
{
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.19),
    new THREE.MeshBasicMaterial({ color: 0x0c0e12, toneMapped: false }));
  frame.position.z = -0.002;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.305, 0.155),
    new THREE.MeshBasicMaterial({ map: mirrorRT.texture, toneMapped: false }));
  mirrorGroup.add(frame, glass);
}
mirrorGroup.position.set(0.34, 0.26, -0.82); // Phase A: aligned onto the model's own mirror (was 0.30/0.30 — the dark case showed below the live view)
mirrorGroup.visible = false;
camera.add(mirrorGroup);
let mirrorFrame = 0;
const _mirrorHidden = [mirrorGroup, clusterPlane, dropletPlane, camWiper];
const _mirrorWas = [false, false, false, false];
function renderMirror() {
  if (!mirrorGroup.visible) return;
  // Task F: the mirror re-renders the whole scene — at 60 fps that
  // doubles cockpit GPU work for a 256x128 texture. Refresh at
  // 30 Hz High / 20 Hz Medium / 10 Hz Low; the texture simply holds
  // between refreshes (imperceptible in a rear-view mirror).
  const mq = effectiveQuality(); const interval = mq === 'ultra' || mq === 'high' ? 2 : mq === 'medium' ? 3 : 6; // v1.9.0 ultra mirrors like high
  if (++mirrorFrame % interval !== 0) return;
  // The car sits at z = 0 (the world moves around it); the rear camera
  // sits just behind the rear bumper and looks back down the road, so the
  // player car itself is never in the mirror — only road + traffic behind.
  mirrorCam.position.set(G.x, G.roadY + 1.7, 4.5);
  mirrorCam.lookAt(G.x, roadHeightAtZ(30) + 1.0, 30); // Task C
  for (let i = 0; i < _mirrorHidden.length; i++) { _mirrorWas[i] = _mirrorHidden[i].visible; _mirrorHidden[i].visible = false; }
  const shadowAuto = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false; // reuse the main pass's shadow maps
  renderer.setRenderTarget(mirrorRT);
  renderer.render(scene, mirrorCam);
  renderer.setRenderTarget(null);
  renderer.shadowMap.autoUpdate = shadowAuto;
  for (let i = 0; i < _mirrorHidden.length; i++) _mirrorHidden[i].visible = _mirrorWas[i];
  renderer.info.reset(); // keep the published draw-call count = main pass only
}
function setRain(on) {
  if (on && !weatherAllowed(currentMap.id, 'rain')) {
    // Hard whitelist gate: no rain particles, wet road, droplets or
    // wipers on a map where rain never happens. Force everything dry.
    rainOn = false; rainGroup.visible = false;
    dropletPlane.visible = false; camWiper.visible = false;
    setRoadWet(false);
    return { ok: false, reason: `Rain never happens on ${currentMap.name}.` };
  }
  if (on) {
    // Route through the director so grip/fog/audio/HUD stay in sync.
    // Legacy hook semantics: rain starts now (ramp-in), no 4 s warning.
    const r = weatherDirector.force('rain', { replace: true, skipWarning: true });
    if (!r.ok) return r;
    syncWeatherState();
    return { ok: true, reason: 'Rain on — wet road, droplets and wipers.' };
  }
  if (weatherDirector.type === 'rain') weatherDirector.clear({ instant: true }); // legacy off = off now
  rainOn = false; rainGroup.visible = false;
  dropletPlane.visible = false; camWiper.visible = false;
  setRoadWet(false);
  syncWeatherState();
  return { ok: true, reason: 'Rain off — dry road.' };
}
// Raw rain visuals, driven by director intensity in applyWeatherVisuals.
// Never call this to "turn rain on" — setRain()/the director own that.
function setRainVisuals(intensity) {
  const on = intensity > 0.02 && weatherAllowed(currentMap.id, 'rain');
  rainOn = on;
  rainGroup.visible = on;
  if (on) {
    rainMat.opacity = 0.5 * intensity;
    const rq = effectiveQuality(); const rainCap = rq === 'low' ? 0.3 : rq === 'medium' ? 0.7 : 1; // v1.9.2 Low cap; high + ultra full rain
    rainDrawn = Math.floor(RAIN_N * Math.min(1, intensity) * rainCap); // Task F particle cap
    rainGeo.setDrawRange(0, rainDrawn);
  }
  setRoadWet(on, false, intensity); // Task F: sheen follows rain intensity
  if (!on) { dropletPlane.visible = false; camWiper.visible = false; }
}
function updateRain(dt) {
  if (!rainOn) return;
  // The rain volume follows the camera so it never runs out of drops.
  rainGroup.position.set(camera.position.x, G.roadY, camera.position.z - 8); // Task C
  for (let i = 0; i < rainDrawn; i++) { // v1.8 Phase 7: simulate drawn drops only
    let y = rainPos[i * 3 + 1] - 26 * dt;
    let x = rainPos[i * 3] + 2.5 * dt;
    if (y < 0) { y = rnd(24, 28); x = rnd(-25, 25); }
    if (x > 25) x = -25;
    rainPos[i * 3] = x; rainPos[i * 3 + 1] = y;
  }
  rainGeo.attributes.position.needsUpdate = true;
  const cockpit = save.settings.camera === 'cockpit' && (G.state === 'playing' || G.state === 'paused');
  dropletPlane.visible = cockpit;
  camWiper.visible = cockpit;
  if (cockpit) {
    // Task F: droplet density follows rain intensity; drops creep
    // down the glass (texture offset, no geometry work). Low keeps
    // them static + fainter.
    const inten = weatherDirector.intensity;
    dropletPlane.material.opacity = (effectiveQuality() === 'low' ? 0.22 : 0.3) + 0.3 * inten;
    if (effectiveQuality() !== 'low' && !save.settings.reduceMotion) dropletTex.offset.y -= dt * 0.02 * (0.5 + inten);
  }
  if (cockpit) camWiper.rotation.z = -0.55 + Math.sin(G.time * 2.4) * 0.55; // sweep
}
// ---------- Weather Director visuals (v1.7.0) ----------
// Distant dust wall: one big gradient billboard on the horizon that
// grows during a sandstorm warning and fills the sky as it arrives.
// Also reused (pale, faint) as the heat-haze horizon shimmer.
const dustWallTex = canvasTex(256, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  const gr = g.createLinearGradient(0, h, 0, 0);
  gr.addColorStop(0, 'rgba(216,164,96,.95)');
  gr.addColorStop(0.55, 'rgba(206,150,84,.55)');
  gr.addColorStop(1, 'rgba(206,150,84,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) { // ragged dust puffs along the top
    g.fillStyle = `rgba(222,176,110,${0.05 + Math.random() * 0.12})`;
    g.beginPath(); g.arc(Math.random() * w, h * (0.25 + Math.random() * 0.6), 6 + Math.random() * 22, 0, 7); g.fill();
  }
});
const dustWall = new THREE.Mesh(new THREE.PlaneGeometry(560, 130),
  new THREE.MeshBasicMaterial({ map: dustWallTex, transparent: true, opacity: 0, depthWrite: false, fog: false }));
dustWall.position.set(0, 42, -300);
dustWall.visible = false;
scene.add(dustWall);
// Weather particle pool: sideways dust (sandstorm x3 feel), heavy snow,
// avalanche spray. One preallocated Points cloud, recoloured per type;
// draw range follows intensity so density ramps instead of snapping.
const WX_N = 1000;
let wxDrawn = WX_N; // v1.8 Phase 7: drawn subset (applyWeatherVisuals)
const wxGeo = new THREE.BufferGeometry();
const wxPos = new Float32Array(WX_N * 3);
for (let i = 0; i < WX_N; i++) {
  wxPos[i * 3] = rnd(-45, 45); wxPos[i * 3 + 1] = rnd(0, 26); wxPos[i * 3 + 2] = rnd(-90, 15);
}
wxGeo.setAttribute('position', new THREE.BufferAttribute(wxPos, 3));
const wxMat = new THREE.PointsMaterial({ color: 0xe8c890, size: 0.55, map: glowTex, transparent: true, opacity: 0.8, depthWrite: false });
const wxPoints = new THREE.Points(wxGeo, wxMat);
wxPoints.visible = false; wxPoints.frustumCulled = false;
scene.add(wxPoints);
function updateWeatherParticles(dt) {
  if (!wxPoints.visible) return;
  const kind = weatherDirector.def ? weatherDirector.def.particle : null;
  const inten = weatherDirector.intensity;
  for (let i = 0; i < wxDrawn; i++) { // v1.8 Phase 7: simulate drawn points only
    let x = wxPos[i * 3], y = wxPos[i * 3 + 1]; const z = wxPos[i * 3 + 2];
    if (kind === 'snow') { y -= (3.2 + (i % 5) * 0.5) * dt; x += Math.sin(G.time * 1.6 + i) * dt * 2.2; }
    else { x += (14 + (i % 7) * 2.4) * dt * weatherDirector.crosswindDir; y += Math.sin(G.time * 2 + i * 0.7) * dt * 1.4; } // dust blown sideways
    if (y < 0.1) y = rnd(16, 26);
    if (x > 48) x = -48; if (x < -48) x = 48;
    wxPos[i * 3] = x; wxPos[i * 3 + 1] = y; wxPos[i * 3 + 2] = z;
  }
  wxGeo.attributes.position.needsUpdate = true;
  wxMat.opacity = 0.85 * inten;
}
// Dust devils: two translucent spinning cones at the roadside.
const dustDevils = [];
for (let i = 0; i < 2; i++) {
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 0.5, 13, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xe0b878, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  cone.position.set(i === 0 ? -13 : 14, 6.5, -70 - i * 45);
  cone.visible = false;
  scene.add(cone);
  dustDevils.push(cone);
}


// Task F tyre skid marks: one pooled ribbon mesh (220 quads, ring
// buffer, per-vertex alpha shader — 1 draw call). Marks are laid
// while drifting / braking hard with steering / sliding on ice, scroll
// with the treadmill world, drape over hills, and fade over ~6 s.
// Off on Low (applyGraphics hides the mesh; spawning also skips).
const SKID_MAX = 220, SKID_LIFE = 7; // v1.11 P5 longer, softer fade
const skidPos = new Float32Array(SKID_MAX * 4 * 3);
const skidAlpha = new Float32Array(SKID_MAX * 4);
const skidCol = new Float32Array(SKID_MAX * 4 * 3); // v1.11 P5 per-surface track tint
const skidAge = new Float32Array(SKID_MAX).fill(SKID_LIFE + 1);
const skidStrength = new Float32Array(SKID_MAX);
let skidHead = 0, skidDistAcc = 0;
let roostAcc = 0, roostSide = 1; // v1.11 P5 roost emission accumulator
let _lightningT = 9, _lightningPulse = 0; // v1.11 P5 gentle storm glow timers
const skidPrev = [{ x: 0, z: 1.55 }, { x: 0, z: 1.55 }];
const skidGeo = new THREE.BufferGeometry();
skidGeo.setAttribute('position', new THREE.BufferAttribute(skidPos, 3));
skidGeo.setAttribute('aAlpha', new THREE.BufferAttribute(skidAlpha, 1));
skidGeo.setAttribute('aColor', new THREE.BufferAttribute(skidCol, 3));
{
  const idx = [];
  for (let i = 0; i < SKID_MAX; i++) {
    const a = i * 4;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    for (let v = 0; v < 4; v++) skidPos[(a + v) * 3 + 1] = -50; // parked underground
  }
  skidGeo.setIndex(idx);
}
const skidMesh = new THREE.Mesh(skidGeo, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: 'attribute float aAlpha; attribute vec3 aColor; varying float vA; varying vec3 vC; void main(){ vA = aAlpha; vC = aColor; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying float vA; varying vec3 vC;
    void main(){ gl_FragColor = vec4(vC, vA);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`,
}));
skidMesh.frustumCulled = false;
skidMesh.renderOrder = 1;
scene.add(skidMesh);
function skidActiveCount() {
  let n = 0;
  for (let i = 0; i < SKID_MAX; i++) if (skidAge[i] < SKID_LIFE) n++;
  return n;
}
// v1.11 P5 track tint by surface: dark rubber on asphalt, pale
// disturbed sand/snow, brown dirt — tracks read as displaced surface,
// not black paint everywhere.
const SKID_TINT = { asphalt: [0.045, 0.045, 0.055], wet: [0.03, 0.035, 0.045],
  desertroad: [0.16, 0.12, 0.08], sand: [0.62, 0.48, 0.30],
  snowroad: [0.55, 0.62, 0.72], ice: [0.75, 0.83, 0.92], packedSnow: [0.68, 0.75, 0.85],
  forestroad: [0.10, 0.08, 0.05], dirt: [0.30, 0.22, 0.13] };
function spawnSkidQuad(x0, z0, x1, z1, strength, kind) {
  const i = skidHead;
  skidHead = (skidHead + 1) % SKID_MAX;
  skidAge[i] = 0; skidStrength[i] = strength;
  let dx = x1 - x0, dz = z1 - z0;
  const len = Math.hypot(dx, dz) || 1;
  dx /= len; dz /= len;
  const hw = 0.13 + 0.07 * Math.min(1, strength); // drift lays a wider mark
  const px = -dz * hw, pz = dx * hw; // half tyre width, perpendicular
  const base = i * 12;
  const verts = [x0 - px, z0 - pz, x0 + px, z0 + pz, x1 - px, z1 - pz, x1 + px, z1 + pz];
  const tint = SKID_TINT[kind] || SKID_TINT.asphalt;
  for (let v = 0; v < 4; v++) {
    skidPos[base + v * 3] = verts[v * 2];
    skidPos[base + v * 3 + 1] = roadHeightAtZ(verts[v * 2 + 1]) + 0.03;
    skidPos[base + v * 3 + 2] = verts[v * 2 + 1];
    skidCol[base + v * 3] = tint[0]; skidCol[base + v * 3 + 1] = tint[1]; skidCol[base + v * 3 + 2] = tint[2];
  }
  skidGeo.attributes.aColor.needsUpdate = true;
}
// Called from update() after the treadmill move. dz = metres the
// world scrolled this step; active/strength from drift/brake/surface.
function updateSkids(dt, dz, active, strength, kind) {
  const wheelsX = [G.x - 0.8, G.x + 0.8];
  for (const prev of skidPrev) prev.z += dz; // prev points scroll with the world
  if (active && skidMesh.visible) {
    skidDistAcc += dz;
    if (skidDistAcc >= 0.8) {
      skidDistAcc = 0;
      for (let w = 0; w < 2; w++) {
        spawnSkidQuad(skidPrev[w].x, skidPrev[w].z, wheelsX[w], 1.55, strength, kind);
        skidPrev[w].x = wheelsX[w]; skidPrev[w].z = 1.55;
      }
    }
  } else {
    skidDistAcc = 0;
    for (let w = 0; w < 2; w++) { skidPrev[w].x = wheelsX[w]; skidPrev[w].z = 1.55; }
  }
  let dirty = false;
  for (let i = 0; i < SKID_MAX; i++) {
    if (skidAge[i] >= SKID_LIFE) continue;
    skidAge[i] += dt;
    dirty = true;
    const fade = Math.max(0, 1 - skidAge[i] / SKID_LIFE);
    const a = 0.62 * Math.pow(fade, 1.35) * skidStrength[i]; // holds, then melts away
    for (let v = 0; v < 4; v++) {
      skidAlpha[i * 4 + v] = a;
      const o = (i * 4 + v) * 3;
      skidPos[o + 2] += dz;
      skidPos[o + 1] = skidAge[i] >= SKID_LIFE ? -50 : roadHeightAtZ(skidPos[o + 2]) + 0.03;
    }
  }
  if (dirty) {
    skidGeo.attributes.position.needsUpdate = true;
    skidGeo.attributes.aAlpha.needsUpdate = true;
  }
}


// v1.11 P5 rain splash rings: pooled flat quads (1 draw call) that
// expand + fade on the wet road where drops land, scroll with the
// treadmill and drape over hills. Spawned ahead of the car only, so
// nothing ever pops at the lens. Preset/intensity capped by caller.
const SPLASH_MAX = 56, SPLASH_LIFE = 0.55;
const splashPos = new Float32Array(SPLASH_MAX * 4 * 3);
const splashUv = new Float32Array(SPLASH_MAX * 4 * 2);
const splashAlpha = new Float32Array(SPLASH_MAX * 4);
const splashAge = new Float32Array(SPLASH_MAX).fill(SPLASH_LIFE + 1);
const splashXZ = new Float32Array(SPLASH_MAX * 2);
const splashR = new Float32Array(SPLASH_MAX);
let splashHead = 0, splashAcc = 0;
const splashGeo = new THREE.BufferGeometry();
splashGeo.setAttribute('position', new THREE.BufferAttribute(splashPos, 3));
splashGeo.setAttribute('uv', new THREE.BufferAttribute(splashUv, 2));
splashGeo.setAttribute('aAlpha', new THREE.BufferAttribute(splashAlpha, 1));
{
  const idx = [];
  for (let i = 0; i < SPLASH_MAX; i++) {
    const a = i * 4;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    const uvs = [0, 0, 1, 0, 0, 1, 1, 1];
    for (let v = 0; v < 4; v++) { splashPos[(a + v) * 3 + 1] = -50; splashUv[(a + v) * 2] = uvs[v * 2]; splashUv[(a + v) * 2 + 1] = uvs[v * 2 + 1]; }
  }
  splashGeo.setIndex(idx);
}
const splashTex = canvasTex(64, 64, (g) => {
  g.clearRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(215,232,248,.95)'; g.lineWidth = 4;
  g.beginPath(); g.arc(32, 32, 26, 0, 7); g.stroke();
  g.strokeStyle = 'rgba(215,232,248,.4)'; g.lineWidth = 2;
  g.beginPath(); g.arc(32, 32, 17, 0, 7); g.stroke();
});
const splashMesh = new THREE.Mesh(splashGeo, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { map: { value: splashTex } },
  vertexShader: 'attribute float aAlpha; varying float vA; varying vec2 vUv; void main(){ vA = aAlpha; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D map; varying float vA; varying vec2 vUv;
    void main(){ vec4 t = texture2D(map, vUv); gl_FragColor = vec4(t.rgb, t.a * vA);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`,
}));
splashMesh.frustumCulled = false;
splashMesh.renderOrder = 2;
splashMesh.visible = false;
scene.add(splashMesh);
function splashActiveCount() { let n = 0; for (let i = 0; i < SPLASH_MAX; i++) if (splashAge[i] < SPLASH_LIFE) n++; return n; }
function updateSplashes(dt, dz, rate) { // rate = rings/sec (0 = dry)
  if (rate > 0) {
    splashAcc += rate * dt;
    while (splashAcc >= 1) {
      splashAcc -= 1;
      const i = splashHead; splashHead = (splashHead + 1) % SPLASH_MAX;
      splashAge[i] = 0;
      splashXZ[i * 2] = G.x + rnd(-6.2, 6.2);
      splashXZ[i * 2 + 1] = rnd(-46, -3.5); // ahead of the car, never at the lens
      splashR[i] = rnd(0.16, 0.34);
    }
  } else splashAcc = 0;
  let dirty = false, any = false;
  for (let i = 0; i < SPLASH_MAX; i++) {
    if (splashAge[i] >= SPLASH_LIFE) continue;
    any = true; dirty = true;
    splashAge[i] += dt;
    splashXZ[i * 2 + 1] += dz;
    const f = Math.min(1, splashAge[i] / SPLASH_LIFE);
    const r = splashR[i] * (0.35 + 1.5 * f);
    const a = 0.5 * (1 - f) * (splashAge[i] >= SPLASH_LIFE ? 0 : 1);
    const x = splashXZ[i * 2], z = splashXZ[i * 2 + 1];
    const y = roadHeightAtZ(z) + 0.045;
    const base = i * 12;
    const verts = [x - r, z - r, x + r, z - r, x - r, z + r, x + r, z + r];
    for (let v = 0; v < 4; v++) {
      splashPos[base + v * 3] = verts[v * 2];
      splashPos[base + v * 3 + 1] = splashAge[i] >= SPLASH_LIFE ? -50 : y;
      splashPos[base + v * 3 + 2] = verts[v * 2 + 1];
      splashAlpha[i * 4 + v] = a;
    }
  }
  splashMesh.visible = any;
  if (dirty) { splashGeo.attributes.position.needsUpdate = true; splashGeo.attributes.aAlpha.needsUpdate = true; }
}

// v1.11 P5 puddles: pooled glossy ellipse decals (1 draw call) that
// spawn far ahead in rain, scroll past and recycle. The low-roughness
// standard material catches the sky/lamp env like standing water on
// top of the wet-road sheen. Parked underground when dry.
const PUDDLE_MAX = 30, PUDDLE_RIM = 8;
const puddlePos = new Float32Array(PUDDLE_MAX * (PUDDLE_RIM + 1) * 3);
const puddleState = []; // {x,z,rx,rz,active}
for (let i = 0; i < PUDDLE_MAX; i++) puddleState.push({ x: 0, z: 0, rx: 1, rz: 1, active: false });
const puddleGeo = new THREE.BufferGeometry();
puddleGeo.setAttribute('position', new THREE.BufferAttribute(puddlePos, 3));
{ // flat up-normals: a standard material without normals shades NaN,
  // which bloom then smears into a black rectangle (found in evidence)
  const n = new Float32Array(PUDDLE_MAX * (PUDDLE_RIM + 1) * 3);
  for (let i = 0; i < n.length; i += 3) n[i + 1] = 1;
  puddleGeo.setAttribute('normal', new THREE.BufferAttribute(n, 3));
}
{
  const idx = [];
  for (let i = 0; i < PUDDLE_MAX; i++) {
    const c = i * (PUDDLE_RIM + 1);
    for (let v = 0; v < PUDDLE_RIM; v++) idx.push(c, c + 1 + ((v + 1) % PUDDLE_RIM), c + 1 + v);
    for (let v = 0; v <= PUDDLE_RIM; v++) puddlePos[(c + v) * 3 + 1] = -50;
  }
  puddleGeo.setIndex(idx);
}
const puddleMat = new THREE.MeshStandardMaterial({ color: 0x647b96, roughness: 0.04,
  metalness: 0.05, envMapIntensity: 1.6, transparent: true, opacity: 0,
  depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
const puddleMesh = new THREE.Mesh(puddleGeo, puddleMat);
puddleMesh.frustumCulled = false;
puddleMesh.renderOrder = 1;
puddleMesh.visible = false;
scene.add(puddleMesh);
function puddleActiveCount() { return puddleState.filter(p => p.active).length; }
function updatePuddles(dt, dz, wet) { // wet = roadWetIntensity 0..1
  puddleMat.opacity = 0.08 + 0.26 * wet; // sheen patch, never a black blob
  let any = false;
  for (let i = 0; i < PUDDLE_MAX; i++) {
    const p = puddleState[i];
    if (!p.active) {
      if (wet > 0.22 && Math.random() < dt * 1.6) { // seed ahead in the rain fog
        p.active = true; p.x = rnd(-3.6, 3.6); p.z = rnd(-185, -120);
        p.rx = rnd(0.7, 1.4); p.rz = rnd(1.2, 2.4);
      } else continue;
    }
    p.z += dz;
    if (p.z - p.rz > 16) { // behind the camera: recycle ahead or park
      if (wet > 0.22) { p.x = rnd(-3.6, 3.6); p.z = rnd(-185, -140); p.rx = rnd(0.7, 1.4); p.rz = rnd(1.2, 2.4); }
      else { p.active = false; const c = i * (PUDDLE_RIM + 1); for (let v = 0; v <= PUDDLE_RIM; v++) puddlePos[(c + v) * 3 + 1] = -50; continue; }
    }
    any = true;
    const c = i * (PUDDLE_RIM + 1);
    puddlePos[c * 3] = p.x; puddlePos[c * 3 + 1] = roadHeightAtZ(p.z) + 0.025; puddlePos[c * 3 + 2] = p.z;
    for (let v = 0; v < PUDDLE_RIM; v++) {
      const a = (v / PUDDLE_RIM) * Math.PI * 2;
      const x = p.x + Math.cos(a) * p.rx, z = p.z + Math.sin(a) * p.rz;
      puddlePos[(c + 1 + v) * 3] = x;
      puddlePos[(c + 1 + v) * 3 + 1] = roadHeightAtZ(z) + 0.025; // drape over hills
      puddlePos[(c + 1 + v) * 3 + 2] = z;
    }
  }
  puddleMesh.visible = any && wet > 0.05;
  if (any) puddleGeo.attributes.position.needsUpdate = true;
}

// Road roughness variation (light grey noise: 0.75–1.0, so dry asphalt stays
// matte) + the wet-road state used by the rain layer (Phase B).
const roadRoughTex = canvasTex(256, 256, (g, w, h) => {
  // v1.11 wider roughness contrast: polished wheel tracks / damp patches
  // (darker = smoother) inside matte aggregate, so the sheen breaks up
  // like real asphalt instead of one mirror streak.
  g.fillStyle = '#dedede'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) {
    const v = 118 + Math.random() * 62;
    g.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},.5)`;
    g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(14, 52), rnd(26, 90), 0, 0, 7); g.fill();
  }
  for (let i = 0; i < 4000; i++) {
    const v = 165 + Math.random() * 90;
    g.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},.6)`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
}, { repeat: [1, 8] });
// v1.8 Phase 2a: the roughness noise doubles as a bump map (aggregate
// relief under the sun/headlights). Wet-rain sheen still comes from
// setRoadWet() roughness/env values — bump only breaks the reflection up.
const roadMat = new THREE.MeshStandardMaterial({ map: asphaltTex, roughnessMap: roadRoughTex, bumpMap: roadRoughTex, bumpScale: 0.35, roughness: 0.9, metalness: 0.02, envMapIntensity: 0.45 }); // v1.11 asphalt is a dielectric: near-zero metalness kills the coloured mirror
// v1.9.1 far road strip: one draw call of road from z-380 to the
// horizon, draped on the hill profile, so the road never visibly
// ends/pops where segments recycle or fog-cull (downhill sight-lines
// showed the far road piece appearing/disappearing). Sits 3 cm under
// segment roads where they overlap.
{
  const stripGeo = new THREE.PlaneGeometry(ROAD_HALF * 2, 360, 1, 72);
  stripGeo.rotateX(-Math.PI / 2);
  const uv = stripGeo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 9);
  farRoadStrip = new THREE.Mesh(stripGeo, roadMat);
  farRoadStrip.position.z = -560;
  farRoadStrip.frustumCulled = false;
  farRoadStrip.receiveShadow = false;
  scene.add(farRoadStrip);
  updateFarGround(true);
}
// Redesign Phase E: per-map road FINISH (visual only — grip lives in
// SURFACE_GRIP and is untouched). The sample's wet sunset street is the
// bar for the city, so city asphalt keeps a permanent wet-look sheen
// (low roughness + high env reflection, slightly darkened); snow roads
// read icy-glossy, desert/forest stay matte. The roughnessMap (0.75–1.0)
// multiplies these values, so the sheen varies along the road instead of
// reading as a flat mirror. Wet rain values (below) override the finish.
const ROAD_FINISH = {
  // v1.11 sheen rebalance: dry roads are mostly matte with a grazing
  // hint of sky; the wet look now belongs to rain (setRoadWet) and the
  // city's dusk dampness, not a permanent mirror.
  city: { roughness: 0.64, metalness: 0.04, envMapIntensity: 0.62, color: 0xe2e2e2 },
  desert: { roughness: 0.95, metalness: 0.02, envMapIntensity: 0.3, color: 0xffffff },
  snow: { roughness: 0.62, metalness: 0.03, envMapIntensity: 0.65, color: 0xffffff }, // icy gloss without mirror-white
  forest: { roughness: 0.8, metalness: 0.02, envMapIntensity: 0.45, color: 0xffffff }, // damp forest road
  highway: { roughness: 0.72, metalness: 0.03, envMapIntensity: 0.6, color: 0xffffff }, // sky sheen on motorway
};
let roadWet = false, roadWetIntensity = 0;
// v1.11 Phase 4: wet-paint sheen. Live vehicle paint materials (player +
// traffic variants) register their dry roughness/env; rain lowers roughness
// and lifts env so paint reads soaked, dry restores the exact finish.
// Value-only writes, no program rebuilds; list is capped/pruned on register.
const wetPaintMats = [];
function registerWetPaint(mat) {
  if (!mat || mat.userData._wetBase) return mat;
  mat.userData._wetBase = { rough: mat.roughness, env: mat.envMapIntensity };
  wetPaintMats.push(mat);
  if (wetPaintMats.length > 48) wetPaintMats.splice(0, wetPaintMats.length - 48);
  return mat;
}
function applyWetPaint(inten) {
  for (const m of wetPaintMats) {
    const b = m.userData._wetBase; if (!b) continue;
    m.roughness = b.rough + (Math.min(b.rough, 0.14) - b.rough) * inten;
    m.envMapIntensity = b.env * (1 + 0.45 * inten);
    if (m.clearcoatRoughness !== undefined) m.clearcoatRoughness = Math.max(0.03, (m.userData._wetCc ?? (m.userData._wetCc = m.clearcoatRoughness)) * (1 - 0.5 * inten));
  }
}
const _wetCol = new THREE.Color();
// Task F: wet sheen scales with rain intensity (env reflection +
// roughness + darkening + brighter lamp pools), so light rain looks
// damp and heavy rain looks soaked. Dry restores the per-map finish
// exactly. Value-only changes per frame — no program rebuilds.
function setRoadWet(wet, force = false, intensity = 1) {
  const inten = wet ? Math.max(0, Math.min(1, intensity)) : 0;
  if (roadWet === wet && !force && Math.abs(inten - roadWetIntensity) < 0.02) return;
  const toggled = roadWet !== wet;
  roadWet = wet; roadWetIntensity = inten;
  const f = ROAD_FINISH[currentMap.id] || ROAD_FINISH.city;
  if (wet) {
    roadMat.roughness = f.roughness + (0.28 - f.roughness) * inten; // v1.11 soaked but not a mirror
    roadMat.metalness = f.metalness + (0.1 - f.metalness) * inten;
    roadMat.envMapIntensity = f.envMapIntensity + 0.3 * inten; // wet reflections carry lamp/neon colour at grazing angles
    roadMat.color.copy(_wetCol.set(f.color)).lerp(_wetCol.set(0x7d7d7d), inten); // wet asphalt goes darker
    // v1.8 Phase 2b: sidewalks/curbs go wet too (darker + reflective);
    // lamp-pool opacity is owned by applyWeatherVisuals (day/night x wet).
    sidewalkMat.roughness = 0.92 - 0.47 * inten;
    sidewalkMat.color.setScalar(1 - 0.22 * inten);
    curbMat.roughness = 0.92 - 0.4 * inten;
    curbMat.color.setScalar(1 - 0.18 * inten);
  } else {
    roadMat.roughness = f.roughness; roadMat.metalness = f.metalness;
    roadMat.envMapIntensity = f.envMapIntensity; roadMat.color.set(f.color);
    sidewalkMat.roughness = 0.92; sidewalkMat.color.set(0xffffff);
    curbMat.roughness = 0.92; curbMat.color.set(0xffffff);
  }
  applyWetPaint(inten); // v1.11 Phase 4: vehicle paint soaks with the road
  if (toggled || force) roadMat.needsUpdate = true;
}
const sidewalkMat = new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 0.92, metalness: 0, envMapIntensity: 0.26 });
const curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.92, envMapIntensity: 0.3 });
const trunkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.95, envMapIntensity: 0.25 });
const frondMat = new THREE.MeshStandardMaterial({ map: frondTex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.85, envMapIntensity: 0.35 });
const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c2f3a, roughness: 0.5, metalness: 0.55, envMapIntensity: 0.6 }); // v1.11 painted metal
const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe9b0, emissive: 0xffc46b, emissiveIntensity: 2.4 }); // v1.8: still blooms (>1.0 threshold), no white blob
const poolMat = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffb45e, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }); // v1.8: 0.30 -> 0.2, pools glow instead of orbing
const neonCache = new Map();
function neonMat(text, color) {
  const key = text + '|' + color;
  if (!neonCache.has(key)) {
    neonCache.set(key, new THREE.MeshBasicMaterial({
      map: neonTex(text, color), transparent: true, side: THREE.DoubleSide, fog: true,
      color: new THREE.Color(2.2, 2.2, 2.2), depthWrite: false })); // v1.8: neon HDR 3.0 -> 2.2, glow without blow-out
  }
  return neonCache.get(key);
}
// Vertical blade sign (sticks out from the facade, readable driving down the street).
function neonBladeTex(text, color) {
  return canvasTex(128, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.save();
    g.translate(w / 2, h / 2); g.rotate(-Math.PI / 2);
    g.font = 'italic 900 110px "Segoe Script", "Brush Script MT", cursive';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = color; g.shadowBlur = 42;
    g.strokeStyle = color; g.lineWidth = 8;
    g.strokeText(text, 0, 0);
    g.fillStyle = '#ffffff'; g.shadowBlur = 22;
    g.fillText(text, 0, 0);
    g.restore();
  });
}
function neonBladeMat(text, color) {
  const key = 'blade|' + text + '|' + color;
  if (!neonCache.has(key)) {
    neonCache.set(key, new THREE.MeshBasicMaterial({
      map: neonBladeTex(text, color), transparent: true, side: THREE.DoubleSide, fog: true,
      color: new THREE.Color(3.4, 3.4, 3.4), depthWrite: false }));
  }
  return neonCache.get(key);
}
// Soft radial glow sprite (halo behind a neon blade so it reads from far down the street).
// Reuses the glowTex radial gradient defined above (lamp glow).
// Task F neon atlas: the 9 wall signs (512x128) and 9 blade signs
// (128x512) in one 1536x896 canvas, so a segment's 2 wall neons +
// blade merge into ONE mesh (3 calls -> 1). HDR colour 3.2 keeps the
// bloom pop the separate materials had (3.0 wall / 3.4 blade).
const NEON_ATLAS = { tex: null, mat: null, scale: 1 };
function ensureNeonAtlas() {
  if (NEON_ATLAS.tex) return NEON_ATLAS;
  // v1.9.0: 1536x896 design, capped to <=1024 wide on mobile (UVs below
  // are normalised, so signs keep their exact layout/art).
  const k = Math.min(1, textureCapPx() / 1536);
  NEON_ATLAS.scale = k;
  const c = document.createElement('canvas');
  c.width = Math.round(1536 * k); c.height = Math.round(896 * k);
  const g = c.getContext('2d');
  g.scale(k, k);
  NEON_SIGNS.forEach(([text, color], i) => {
    g.drawImage(neonTex(text, color).image, (i % 3) * 512, Math.floor(i / 3) * 128);
    g.drawImage(neonBladeTex(text, color).image, i * 128, 384);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); // v1.8 Phase 7: was uncapped (16x on some GPUs)
  NEON_ATLAS.tex = t;
  NEON_ATLAS.mat = new THREE.MeshBasicMaterial({
    map: t, transparent: true, side: THREE.DoubleSide, fog: true,
    color: new THREE.Color(1.9, 1.9, 1.9), depthWrite: false }); // v1.8 Phase 2b: HDR follows day/night (was flat 3.2 — white blobs at sunset)
  return NEON_ATLAS;
}
function neonAtlasUV(geo, signIdx, blade) {
  const W = 1536, H = 896, inset = 2;
  let x, y, w, h;
  if (blade) { x = signIdx * 128; y = 384; w = 128; h = 512; }
  else { x = (signIdx % 3) * 512; y = Math.floor(signIdx / 3) * 128; w = 512; h = 128; }
  const u0 = (x + inset) / W, u1 = (x + w - inset) / W;
  const v1 = 1 - (y + inset) / H, v0 = 1 - (y + h - inset) / H;
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return geo;
}

// ---- palm (2 draw calls: merged fronds + merged trunk/nuts) ----
// Phase D: fuller crown — 14 fronds in two rings (outer drooping ring of 9,
// inner more-upright ring of 5) instead of one flat ring of 10.
const frondGeo = (() => {
  const parts = [];
  const ring = (count, len, droop, tilt, yOff) => {
    for (let i = 0; i < count; i++) {
      const g = new THREE.PlaneGeometry(1.5, len, 2, 4); // v1.11 tapered, V-folded frond
      g.translate(0, len / 2, 0);
      const pos = g.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const y = pos.getY(v), t = y / len;
        pos.setX(v, pos.getX(v) * (1 - t * 0.82)); // taper to the tip
        pos.setZ(v, -Math.pow(t, 2) * droop + Math.abs(pos.getX(v)) * 0.34); // droop + V-fold
      }
      g.computeVertexNormals();
      g.rotateX(-Math.PI / 2 + tilt);
      g.rotateY((i / count) * Math.PI * 2 + rnd(-0.15, 0.15));
      g.translate(0, yOff, 0);
      parts.push(g);
    }
  };
  ring(8, 3.5, 1.45, 0.52, 0);
  ring(5, 2.7, 0.72, 0.16, 0.35);
  ring(3, 1.9, 0.3, -0.18, 0.62); // v1.8 Phase 2b: upright spear leaves
  return mergeGeometries(parts);
})();
const trunkGeo = (() => {
  // v1.8 Phase 2b: gently curving segmented trunk (alternating radii
  // read as rings), root flare, coconut cluster + dead-frond skirt.
  // Tri-trimmed: this geometry is instanced 24x and shadow-cast.
  const parts = [];
  let x = 0;
  for (let i = 0; i < 5; i++) {
    const segH = 1.72, r = 0.3 - i * 0.032 + (i % 2 ? 0.028 : 0);
    const seg = new THREE.CylinderGeometry(r - 0.03, r, segH, 7, 1, true); // open: caps hide inside the next ring
    seg.translate(x, i * segH + segH / 2, 0);
    parts.push(seg);
    x += i * 0.11; // increasing lean toward the crown
  }
  const flare = new THREE.ConeGeometry(0.55, 0.6, 8);
  flare.translate(0, 0.25, 0);
  parts.push(flare);
  for (let i = 0; i < 5; i++) {
    const nut = new THREE.SphereGeometry(0.17, 5, 4);
    nut.translate(x + rnd(-0.3, 0.3), 8.35, rnd(-0.3, 0.3));
    parts.push(nut);
  }
  const skirt = new THREE.ConeGeometry(0.62, 0.9, 8, 1, true);
  skirt.rotateX(Math.PI);
  skirt.translate(x, 7.95, 0);
  parts.push(skirt);
  return mergeGeometries(parts);
})();
function makePalm() {
  // Task F: palm groups are DATA only (position/rotation/scale); the
  // visible fronds/trunks are two InstancedMeshes for all 24 palms
  // (48 draw calls + shadow calls -> 2 + 2). See syncCityInstances().
  const palm = new THREE.Group();
  const fronds = new THREE.Mesh(frondGeo, frondMat);
  fronds.position.set(0.95, 8.45, 0); fronds.visible = false;
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.visible = false;
  palm.add(fronds, trunk);
  palm.rotation.z = rnd(-0.05, 0.05);
  palm.rotation.y = rnd(0, Math.PI * 2);
  palm.scale.setScalar(rnd(0.9, 1.15)); // Phase D: palms vary in height
  return palm;
}

// ---- streetlight (Phase I: pole+arm+head merged into one mesh — same
// poleMat on all three, so one draw + one shadow call instead of three) ----
// Task F: shared lamp geometries; per-segment lamp groups are data
// only — frame/bulb/pool/glow render as 4 InstancedMeshes for all
// 12 lamps (48 calls -> 4). The street-name blade stays per segment
// (its text differs) as one merged front+back mesh.
// v1.8 Phase 2b: detailed lamp — flared base, tapered pole with
// collars, three-segment curved arm, finned head housing. Bulb stays
// at (1.55, 5.96) so syncCityInstances() coordinates are unchanged.
const lampFrameGeo = merged([
  cylAt(0.17, 0.24, 0.55, 0, 0.28, 0, 0x23262e, 7),
  cylAt(0.055, 0.1, 6.2, 0, 3.1, 0, 0x2c2f3a, 7),
  cylAt(0.11, 0.11, 0.14, 0, 1.15, 0, 0x3a3e4a, 7),
  cylAt(0.09, 0.09, 0.12, 0, 4.4, 0, 0x3a3e4a, 7), // street-blade collar height
  boxAt(0.62, 0.09, 0.09, 0.3, 6.22, 0, 0x2c2f3a),
  boxAt(0.62, 0.09, 0.09, 0.88, 6.3, 0, 0x2c2f3a),
  boxAt(0.55, 0.09, 0.09, 1.38, 6.26, 0, 0x2c2f3a),
  boxAt(0.68, 0.13, 0.3, 1.55, 6.14, 0, 0x23262e), // head housing
  boxAt(0.6, 0.05, 0.24, 1.55, 6.24, 0, 0x3a3e4a), // cooling fin plate
  boxAt(0.5, 0.05, 0.22, 1.55, 6.06, 0, 0xf2e2b8), // diffuser rim
]);
const lampBulbGeo = new THREE.SphereGeometry(0.11, 7, 5);
const lampPoolGeo = new THREE.PlaneGeometry(7, 7);
const lampGlowGeo = new THREE.PlaneGeometry(1.7, 1.7); // v1.8: was 2.4 — the giant city orb at close range
const lampGlowMat = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffc46b, transparent: true, opacity: 0.45, depthWrite: false, fog: true, blending: THREE.AdditiveBlending }); // v1.8: 0.75 -> 0.45 additive
function makeStreetlight() {
  const g = new THREE.Group();
  const frame = new THREE.Mesh(lampFrameGeo, poleMat);
  frame.visible = false;
  const bulb = new THREE.Mesh(lampBulbGeo, bulbMat);
  bulb.position.set(1.55, 5.96, 0); bulb.visible = false;
  const pool = new THREE.Mesh(lampPoolGeo, poolMat);
  pool.rotation.x = -Math.PI / 2; pool.position.set(1.6, 0.03, 0); pool.visible = false;
  g.add(frame, bulb, pool);
  return g;
}

// ---- road segment ----
// Task C: road/shoulder/curb geometries carry 10 length subdivisions
// and are CLONED per segment so each segment's strip can be bent to
// the hill profile at populate time (bendSegment below). Pre-rotated
// flat (local z along the road) so bending is a plain y displacement.
// Same meshes, same draw calls as the old shared flat geometry.
const roadGeo = new THREE.PlaneGeometry(ROAD_HALF * 2, SEG_LEN, 1, 10);
roadGeo.rotateX(-Math.PI / 2);
const walkGeo = new THREE.PlaneGeometry(4, SEG_LEN, 1, 10);
walkGeo.rotateX(-Math.PI / 2);
const curbGeo = new THREE.BoxGeometry(0.3, 0.26, SEG_LEN, 1, 1, 10);
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
// Phase G: 2 material groups instead of 6 — BoxGeometry builds its faces in
// order +x, -x, +y, -y, +z, -z (6 groups of 6 indices). The index buffer is
// reordered to [px, nx, pz, nz, py, ny] so facade + ends share group 0 and
// the roof is group 1. End faces take the facade texture (squeezed to the
// building depth — windows read narrower, still plausible), which drops one
// draw call per building in the main pass and one in the shadow pass, and
// retires the sideTex end material entirely.
{
  const idx = boxGeo.index.array;
  const order = [...idx.slice(0, 12), ...idx.slice(24, 36), ...idx.slice(12, 24)];
  boxGeo.setIndex(order);
}
boxGeo.clearGroups();
boxGeo.addGroup(0, 24, 0);   // +x / -x / +z / -z faces -> facade
boxGeo.addGroup(24, 12, 1);  // +y / -y faces -> roof
const neonGeo = new THREE.PlaneGeometry(5.6, 1.4);

const segments = [];
function makeSegment() {
  const seg = new THREE.Group();
  const road = new THREE.Mesh(roadGeo.clone(), roadMat);
  road.receiveShadow = true;
  seg.add(road);
  seg.userData.road = road;
  // Task F: both shoulders merge into ONE mesh, both curbs into ONE
  // (4 calls/segment -> 2). bendSegment still drapes them by local z;
  // each plane keeps its own 0-1 UVs so textures are unchanged.
  const walkParts = [], curbParts = [];
  for (const s of [-1, 1]) {
    const wg = walkGeo.clone();
    // v1.8 Phase 2a: flip the left shoulder's U so u=0 is the ROAD edge on
    // both sides — shoulder textures paint road-edge detail at x=0
    // (rumble/scrape/drift) melting into terrain at x=w.
    if (s < 0) { const uv = wg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); }
    wg.translate(s * 8.3, 0, 0); walkParts.push(wg);
    const cg = curbGeo.clone(); cg.translate(s * 6.15, 0, 0); curbParts.push(cg);
  }
  const walk = new THREE.Mesh(mergeGeometries(walkParts), sidewalkMat);
  walk.position.y = 0.1; walk.receiveShadow = true;
  const curb = new THREE.Mesh(mergeGeometries(curbParts), curbMat);
  curb.position.y = 0.13;
  // Task C: remember flat vertex heights so bendSegment is idempotent
  // (a bent top vertex can sit below y=0 in a dip).
  curb.userData.baseY = Float32Array.from(curb.geometry.attributes.position.array.filter((_, i) => i % 3 === 1));
  seg.add(walk, curb);
  seg.userData.walks = [walk];
  seg.userData.curbs = [curb];
  seg.userData.buildings = [];
  seg.userData.palms = [];
  seg.userData.clutter = []; // Phase E: merged clutter meshes (disposed on repopulate)
  seg.userData.cityProps = []; // Phase D: clutter mesh, billboards, signs, crosswalks (cleared on repopulate)
  seg.userData.neons = [];
  // 2 buildings per side
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) {
    // Task F: proxy only — visible buildings are the per-segment
    // merged atlas mesh built in populateCity (see facade atlas).
    const b = new THREE.Mesh(boxGeo, []);
    b.visible = false;
    b.position.set(s * 15, 5, -10 + i * 20);
    seg.add(b); seg.userData.buildings.push({ mesh: b, side: s });
  }
  // palms: two per segment, staggered along both sidewalks
  // (street trees join them — see the merged clutter mesh in populateCity)
  const palmSpots = [[-1, -14], [1, 6]];
  for (const [s, z] of palmSpots) {
    const p = makePalm();
    p.position.set(s * 8.6, 0.1, z);
    seg.add(p); seg.userData.palms.push(p);
  }
  // streetlight, alternating side
  const lamp = makeStreetlight();
  lamp.position.set(-9.2, 0.1, 0);
  lamp.rotation.y = 0; // arm +x toward road from left side
  // street-name blade on the lamp pole (Phase D; text assigned in populateCity)
  // Phase J: blade is offset +1.3 m from the pole (toward the road in lamp-local
  // space — the lamp group rotates PI on the right side, so local +x always
  // points roadward). Centred on the pole, the 0.09 m pole crossed the middle
  // of the text and hid the "G" of MANGO LN ("MAN O LN" in screenshots).
  // Phase A (A6b): the blade is TWO planes back-to-back (front + a copy
  // rotated PI, 2 cm behind). The material is DoubleSide, so from behind
  // the driver used to read the mirrored back of the single plane
  // ('OCEAN DR' reversed — same class as the old 'STARLIGHT AVE' nit);
  // now each side shows the front face of its own plane, reading correctly.
  // Task F: front+back planes merged into ONE geometry/mesh (the back
  // plane is pre-rotated PI with its own UVs, so both sides still read
  // correctly — 2 calls/segment -> 1).
  const lampBlade = new THREE.Mesh(signBladePairGeo, streetSignMat('OCEAN DR'));
  lampBlade.position.set(1.3, 4.4, 0);
  lamp.add(lampBlade);
  seg.add(lamp); seg.userData.lamp = lamp; seg.userData.lampSide = -1; seg.userData.lampBlade = lampBlade;
  // v1.8 Phase 2b: a second lamp on the opposite sidewalk, staggered
  // half a segment — both sides lit every 40 m. Instanced like the
  // first (syncCityInstances), so still zero extra draw calls.
  const lamp2 = makeStreetlight();
  lamp2.position.set(9.2, 0.1, -20);
  lamp2.rotation.y = Math.PI;
  seg.add(lamp2);
  seg.userData.lamps = [lamp, lamp2];
  // neon slots (2 flat wall signs per segment + 1 blade sign).
  // Task F: proxies only — visible signs are the per-segment merged
  // neon-atlas mesh built in populateCity. The blade glow sprite is a
  // segment child (distance-culled in updateSegmentVisibility).
  for (let i = 0; i < 2; i++) {
    const n = new THREE.Mesh(neonGeo, neonMat('OCEAN VIEW', '#ff5da2'));
    n.visible = false;
    seg.add(n); seg.userData.neons.push(n);
  }
  const blade = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 4.0), neonBladeMat('HOTEL', '#39d5ff'));
  blade.visible = false;
  const bladeGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0x39d5ff, transparent: true, opacity: 0.32,
    blending: THREE.AdditiveBlending, depthWrite: false }));
  bladeGlow.scale.set(3.6, 4.6, 1); // v1.8 Phase 2b: smaller halo, opacity follows day/night
  seg.add(bladeGlow);
  blade.userData.glow = bladeGlow;
  seg.add(blade); seg.userData.blade = blade; seg.userData.bladeGlow = bladeGlow;
  // Height-varied terrain beside the road (displaced per map on populate).
  const terrain = new THREE.Mesh(terrainGeoBase.clone(), terrainMat);
  terrain.receiveShadow = true;
  seg.add(terrain); seg.userData.terrain = terrain;
  // Per-map scenery (cleared + rebuilt on every populate).
  const scenery = new THREE.Group(); seg.add(scenery); seg.userData.scenery = scenery;
  // Loose-surface patch on the road (sand / ice / dirt overlay).
  // Task C: pre-rotated + subdivided so bendSegment can drape the
  // loose-surface patch over the hill (scale is x/z now, not x/y).
  const patchGeo = new THREE.PlaneGeometry(1, 1, 1, 8);
  patchGeo.rotateX(-Math.PI / 2);
  const patch = new THREE.Mesh(patchGeo, sandPatchMat);
  patch.position.y = 0.02; patch.visible = false; patch.receiveShadow = true; patch.renderOrder = 1; // v1.9.1 feathered alpha
  seg.add(patch); seg.userData.patch = patch;
  seg.userData.surface = 'asphalt'; seg.userData.patchX0 = -6; seg.userData.patchX1 = 6;
  scene.add(seg);
  return seg;
}
// Loose-surface patch materials (canvas noise, not flat colour).
function featherPatch(g, w, h) { // v1.9.1: melt patch edges into the road
  g.globalCompositeOperation = 'destination-out';
  const fx = g.createLinearGradient(0, 0, w, 0);
  fx.addColorStop(0, 'rgba(0,0,0,1)'); fx.addColorStop(0.22, 'rgba(0,0,0,0)');
  fx.addColorStop(0.78, 'rgba(0,0,0,0)'); fx.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = fx; g.fillRect(0, 0, w, h);
  const fy = g.createLinearGradient(0, 0, 0, h);
  fy.addColorStop(0, 'rgba(0,0,0,1)'); fy.addColorStop(0.18, 'rgba(0,0,0,0)');
  fy.addColorStop(0.82, 'rgba(0,0,0,0)'); fy.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = fy; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
}
const sandPatchMat = new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#d9a86c'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5200; i++) { g.fillStyle = `rgba(${150 + Math.random() * 70 | 0},${110 + Math.random() * 50 | 0},60,${0.10 + Math.random() * 0.18})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  g.strokeStyle = 'rgba(120,85,40,.12)';
  for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(0, Math.random() * h); g.bezierCurveTo(w * 0.3, Math.random() * h, w * 0.7, Math.random() * h, w, Math.random() * h); g.stroke(); }
  featherPatch(g, w, h);
}), transparent: true, depthWrite: false, roughness: 1, envMapIntensity: 0.2 });
const dirtPatchMat = new THREE.MeshStandardMaterial({ map: canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#5a4632'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(${40 + Math.random() * 80 | 0},${28 + Math.random() * 55 | 0},18,${0.25 + Math.random() * 0.4})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(180,120,40,.5)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 1); }
  featherPatch(g, w, h);
}), transparent: true, depthWrite: false, roughness: 1, envMapIntensity: 0.2 });
const icePatchMat = new THREE.MeshStandardMaterial({ map: canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#cfe4f2'; g.fillRect(0, 0, w, h);
  // Phase E: pale blue veins under the surface so the patch reads as ice, not paint.
  for (let i = 0; i < 5; i++) {
    g.fillStyle = 'rgba(120,160,200,.20)';
    g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(16, 40), rnd(6, 14), rnd(0, 3), 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1;
  for (let i = 0; i < 14; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let j = 0; j < 4; j++) { x += rnd(-20, 20); y += rnd(4, 20); g.lineTo(x, y); } g.stroke(); }
  // Task H: bright cyan glints so the sheet reads as slippery ice at speed.
  g.strokeStyle = 'rgba(140,220,255,.95)'; g.lineWidth = 2;
  for (let i = 0; i < 7; i++) { g.beginPath(); const gx = Math.random() * w, gy = Math.random() * h; g.moveTo(gx, gy); g.lineTo(gx + rnd(14, 34), gy + rnd(3, 9)); g.stroke(); }
  g.strokeStyle = 'rgba(90,130,170,.55)'; g.lineWidth = 1;
  for (let i = 0; i < 6; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let j = 0; j < 3; j++) { x += rnd(-24, 24); y += rnd(6, 22); g.lineTo(x, y); } g.stroke(); }
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.4})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  featherPatch(g, w, h);
}), transparent: true, depthWrite: false, color: 0xaecbe4, roughness: 0.12, metalness: 0.05, envMapIntensity: 1.25, emissive: 0x1e5a8a, emissiveIntensity: 0.12 }); // v1.11 ice sheen, not chrome // v1.8 Phase 2a: tinted so the sheet reads as ice, not a white slab in fog // Task H: blue shimmer (pulsed in applyWeatherVisuals)
const barrierMat = new THREE.MeshStandardMaterial({ color: 0xd8542e, roughness: 0.7 });
const barrierWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.7 });
function clearScenery(seg) {
  // Phase I: scenery children are built FRESH on every repopulate (traffic-
  // light + overpass merged geometry, gantry/road-sign planes, barrier
  // boxes, light-shaft planes) — dispose their geometries here, or GPU
  // memory grows ~1 geometry per recycled segment for the whole session
  // (measured: city geometries 231 -> 291 over 60 s of driving). Shared
  // materials (poleMat, barrierMat, vertMat, ...) are never disposed;
  // per-call materials are tagged userData.ownMat at creation and disposed.
  while (seg.userData.scenery.children.length) {
    const child = seg.userData.scenery.children[0];
    seg.userData.scenery.remove(child);
    child.traverse(o => {
      if (!o.isMesh) return;
      if (o.geometry) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (m && m.userData && m.userData.ownMat) m.dispose();
    });
  }
}
// ---------- Phase E: merged clutter (Phase D pattern, for the other maps) ----------
// All vertex-colour scenery in a segment bakes into ONE mesh per material
// (1 draw + 1 shadow call per segment instead of one mesh per prop).
// Clutter meshes are tracked per segment and their geometry disposed on
// repopulate — call clearClutter() at the top of every populate* function,
// including populateCity (a segment can switch maps).
// v1.11 contact shadows / baked AO: every grounded prop records a soft
// dark ellipse (footprint from its baked bounding box) into its segment's
// contactBlobs list at populate time. ONE InstancedMesh renders all of
// them (plus traffic + parked cars) — the Low shadow-map substitute that
// stops trees/props/buildings floating, for a single draw call total.
// Strong on Low, gentler where the real shadow map exists (applyGraphics).
function recordContactBlob(seg, geo, placeY) {
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  const sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z;
  const info = { sx, sy, sz, detail: sy < 1.6 && Math.max(sx, sz) < 3.4 };
  // Reject: flat decals (leaf litter, wires), buried mounds (dunes),
  // floating things (balloon basket is far below its placement point),
  // and huge footprints (arch spans, dune fields) whose ellipse would
  // read as a painted patch. Long thin things (fences) keep a strip.
  const thin = Math.min(sx, sz) < 2.6;
  if (sy < 0.28 || b.min.y < placeY - 0.9) return info;
  if ((sx > 17 || sz > 17) && !(thin && Math.max(sx, sz) < 26)) return info; // fences yes, 40 m guardrails no
  if (!seg.userData.contactBlobs) seg.userData.contactBlobs = [];
  seg.userData.contactBlobs.push({
    x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2,
    y: Math.max(b.min.y, placeY - 0.75) + 0.04,
    sx: Math.min(18, sx * 1.18 + 0.35), sz: Math.min(18, sz * 1.18 + 0.35),
    strength: Math.max(0.28, Math.min(0.48, 0.48 - sy * 0.022)),
    off: Math.max(0.15, Math.min(1.4, sy * 0.14)), // shadow falls away from the sun
  });
  return info;
}
function clearClutter(seg) {
  for (const m of seg.userData.clutter || []) {
    if (m.userData.ownGeo) m.geometry.dispose();
    seg.remove(m);
  }
  seg.userData.clutter = [];
}
function clutterBuilder(seg) {
  // v1.11 far LOD without pop or extra calls: each bucket's parts are
  // ordered silhouette-first, small-detail-last in the merged index
  // buffer, so updateSegmentVisibility() can drop just the detail tail
  // (grass, ferns, furniture, delineators — sub-pixel beyond ~72% fog)
  // with geometry.setDrawRange(). Same mesh, same draw call, fewer
  // triangles far away; trees/dunes/guardrails (the silhouette) stay
  // until the fog limit exactly as the v1.9.1 no-pop fix requires.
  const stdParts = { sil: [], det: [] }, shinyParts = { sil: [], det: [] },
    foliageParts = { sil: [], det: [] };
  const bake = (mesh, x, y, z, ry = 0, rx = 0) => {
    // Caller rotation ADDS to any random rotation the builder already set
    // (e.g. a dune's long-axis direction), it never replaces it.
    mesh.position.set(x, y, z); mesh.rotation.y += ry; mesh.rotation.x += rx; mesh.updateMatrix();
    mesh.geometry.applyMatrix4(mesh.matrix);
    // Task C: drape the prop over the hill — each vertex shifts by the
    // road-height change between its z and the prop centre z (whose y
    // the caller already placed on terrain/road height). Long props
    // (guardrails, fences, wires, leaf litter) bend with the slope
    // instead of floating/sinking at their ends; small props shear by
    // a few cm, invisible. Still one merged mesh per segment.
    const pos = mesh.geometry.attributes.position;
    const centreH = roadHeightAtZ(seg.position.z + z);
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, pos.getY(i) + roadHeightAtZ(seg.position.z + pos.getZ(i)) - centreH);
    }
    return mesh.geometry;
  };
  const put = (bucket, geo, placeY) => {
    const info = recordContactBlob(seg, geo, placeY);
    bucket[info.detail ? 'det' : 'sil'].push(geo);
  };
  return {
    // vertex-colour props (vertMat; foliage-tagged builders -> foliageMat)
    add(mesh, x, y, z, ry = 0, rx = 0) {
      put(mesh.userData.bucket === 'foliage' ? foliageParts : stdParts, bake(mesh, x, y, z, ry, rx), y);
    },
    // galvanised-steel props (vertMatShiny) — guardrails
    addShiny(mesh, x, y, z, ry = 0) { put(shinyParts, bake(mesh, x, y, z, ry, 0), y); },
    build() {
      for (const [bucket, mat] of [[stdParts, vertMat], [foliageParts, foliageMat], [shinyParts, vertMatShiny]]) {
        const parts = [...bucket.sil, ...bucket.det];
        if (!parts.length) continue;
        const m = new THREE.Mesh(merged(parts), mat);
        m.castShadow = true; m.receiveShadow = true;
        m.userData.ownGeo = true;
        // v1.11 drawRange LOD boundary (see above): index count of the
        // silhouette head; the detail tail drops beyond the detail limit.
        m.userData.lodDetailStart = bucket.sil.reduce((a, g) => a + (g.index ? g.index.count : g.attributes.position.count), 0);
        m.userData.lodFull = m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count;
        m.userData.lodOn = true;
        seg.add(m); seg.userData.clutter.push(m);
      }
    },
  };
}
function scatterOnTerrain(seg, clutter, mesh, x, z, amp, ry = 0) {
  // Place a clutter prop on the terrain height at its world position.
  clutter.add(mesh, x, terrainHeight(x, seg.position.z + z, amp), z, ry);
}
function setCityVisible(seg, on) {
  // Task F: building/neon proxies stay hidden; the merged atlas
  // meshes carry visibility. Palm/lamp groups are data for the
  // instanced meshes (their children stay hidden either way).
  if (seg.userData.buildingMesh) seg.userData.buildingMesh.visible = on;
  if (seg.userData.neonMesh) seg.userData.neonMesh.visible = on;
  if (seg.userData.bladeGlow) seg.userData.bladeGlow.visible = on;
  for (const p of seg.userData.palms) p.visible = on;
  for (const p of seg.userData.cityProps || []) p.visible = on;
  for (const l of seg.userData.lamps || [seg.userData.lamp]) l.visible = on;
  for (const c of seg.userData.curbs || []) c.visible = on; // concrete curbs are city-only
}
function clearCityProps(seg) {
  for (const p of seg.userData.cityProps || []) {
    if (p.userData.ownGeo) p.geometry.dispose(); // merged clutter geometry is per-populate
    seg.remove(p);
  }
  seg.userData.cityProps = [];
}
function setPatch(seg, kind, width, length, cx = 0, cz = 0) {
  const patch = seg.userData.patch;
  if (!kind) { patch.visible = false; seg.userData.patchX0 = -6; seg.userData.patchX1 = 6; return; }
  patch.material = kind === 'sand' ? sandPatchMat : kind === 'ice' ? icePatchMat : dirtPatchMat;
  patch.scale.set(width, 1, length); // Task C: pre-rotated geometry, length is z
  patch.position.set(cx, 0.02, cz);
  patch.visible = true;
  seg.userData.patchX0 = cx - width / 2; seg.userData.patchX1 = cx + width / 2;
}

// Task C: bend one segment's road strip (road + shoulders + curbs +
// loose patch) to the hill profile. Called once per populate/recycle
// — never per frame. Lane markings live in the road texture, so they
// follow the bend for free. Adjacent segments share edge heights
// because both sample the same height function at the shared s.
function bendSegment(seg) {
  const segZ = seg.position.z;
  const bend = (mesh, yOff, zScale = 1, zOff = 0) => {
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, yOff + roadHeightAtZ(segZ + zOff + pos.getZ(i) * zScale));
    }
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  };
  bend(seg.userData.road, 0);
  for (const w of seg.userData.walks) bend(w, 0); // mesh y = 0.1 adds the step
  for (const c of seg.userData.curbs) {
    // Box: displace relative to the box centre height so its thickness
    // is preserved (vertices carry their own +/-0.13 y).
    const pos = c.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, c.userData.baseY[i] + roadHeightAtZ(segZ + pos.getZ(i)));
    }
    pos.needsUpdate = true;
    c.geometry.computeVertexNormals();
  }
  const patch = seg.userData.patch;
  bend(patch, 0, patch.scale.z, patch.position.z); // mesh y = 0.02 lifts it off the road
  // v1.9.1: bent geometry needs fresh culling bounds, else a raised
  // segment can frustum-cull while still on screen at a crest.
  seg.userData.road.geometry.computeBoundingSphere();
  patch.geometry.computeBoundingSphere();
  for (const w of seg.userData.walks) w.geometry.computeBoundingSphere();
}

// ---------- Phase 6 (R-42): roadside life (vertex-colour, merged like the trees) ----------
const BALLOON_COLORS = [0xff5d8f, 0x35d0ff, 0xffc400, 0x3ddc84, 0xb78cff];
// v1.8 Phase 2b: striped festival balloon — gore stripes painted by
// angle into the vertex colours, equator band, ropes + woven basket.
// Placed higher/further out in populateCity so it reads above the
// rooftops (verified visible in screenshots).
function makeBalloon() {
  const base = new THREE.Color(pick(BALLOON_COLORS));
  const cream = new THREE.Color(0xfff2dc);
  const env = new THREE.SphereGeometry(1.7, 14, 10);
  env.scale(1, 1.16, 1);
  const pos = env.attributes.position, arr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const stripe = Math.floor((Math.atan2(z, x) + Math.PI) / (Math.PI / 6)) % 2 === 0;
    const c = Math.abs(y) < 0.22 ? cream : stripe ? base : cream;
    const shade = 0.82 + 0.28 * Math.max(0, y / 1.7 + 0.4);
    arr[i * 3] = c.r * shade; arr[i * 3 + 1] = c.g * shade; arr[i * 3 + 2] = c.b * shade;
  }
  env.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  const parts = [env,
    cylAt(0.36, 0.22, 0.42, 0, -1.98, 0, 0x5a4632, 9), // throat
    boxAt(0.36, 0.32, 0.36, 0, -2.34, 0, 0x3a3e4a), // burner block
    boxAt(0.78, 0.6, 0.78, 0, -2.88, 0, 0x9a6f3e), // basket
    boxAt(0.84, 0.12, 0.84, 0, -2.62, 0, 0x7a5530), // basket rim
    boxAt(0.8, 0.1, 0.8, 0, -2.96, 0, 0x7a5530), // weave band
  ];
  for (const [rx, rz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) {
    const rope = new THREE.CylinderGeometry(0.022, 0.022, 0.85, 4);
    paint(rope, 0x333333);
    rope.translate(0, 0.42, 0);
    rope.rotateZ(rx > 0 ? -0.32 : 0.32);
    rope.rotateX(rz > 0 ? 0.32 : -0.32);
    rope.translate(rx * 0.75, -2.6, rz * 0.75);
    parts.push(rope);
  }
  return new THREE.Mesh(merged(parts), vertMat);
}
const bannerTexCache = new Map();
function bannerTex(text) {
  if (bannerTexCache.has(text)) return bannerTexCache.get(text);
  const t = canvasTex(512, 64, (g, w, h) => {
    const cols = ['#ff5d8f', '#ffc400', '#35d0ff', '#3ddc84', '#b78cff'];
    for (let i = 0; i < 8; i++) { g.fillStyle = cols[i % cols.length]; g.fillRect(i * 64, 0, 64, h); }
    g.fillStyle = 'rgba(11,16,32,.85)'; g.fillRect(0, 10, w, 44);
    g.fillStyle = '#fff'; g.font = 'bold 30px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 1);
  });
  bannerTexCache.set(text, t); return t;
}
function makeBanner(text, poles = true) {
  // Poles + a canvas-texture banner across the road (car passes under it:
  // plane at y 4.6, poles at x +/-6.8, just off the road). The plane geometry
  // is fresh per banner (clearScenery disposes it on repopulate); the cached
  // texture material is shared and never disposed.
  const g = new THREE.Group();
  // Phase 6 (R-47): tag the per-banner material so clearScenery disposes
  // it on repopulate (was: a fresh material per banner, never disposed).
  const mat = _ownMat(new THREE.MeshStandardMaterial({ map: bannerTex(text), roughness: 0.8, side: THREE.DoubleSide }));
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(13, 1.1), mat);
  plane.position.y = 4.6;
  g.add(plane);
  // v1.8 Phase 2b: the city bakes banner poles into segment clutter
  // (poles=false there); nature maps keep the standalone poles.
  if (poles) for (const s of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 5.2, 6), poleMat);
    pole.position.set(s * 6.8, 2.6, 0);
    g.add(pole);
  }
  return g;
}

function makeDeer() {
  // v1.11 Phase 3: rounded body/chest/rump, angled neck, tapered
  // legs with hooves, ears, branched antlers, flank spots.
  const B = 0x8a6a42, L = 0x644628, W = 0xf2ead8;
  const parts = [
    ballAt(0.42, 0, 1.08, -0.05, B, 0.72, 0.82, 1.55),      // body
    ballAt(0.34, 0, 1.12, 0.42, B, 0.78, 0.88, 1),          // chest
    ballAt(0.36, 0, 1.14, -0.48, 0x7c5c38, 0.76, 0.86, 1),  // rump
    limbAt(0, 1.28, 0.55, 0, 1.78, 0.82, 0.15, 0.1, B, 6),  // neck
    ballAt(0.17, 0, 1.9, 0.92, B, 0.78, 0.9, 1.35),         // head
    ballAt(0.1, 0, 1.82, 1.18, 0x6e5230, 0.8, 0.75, 1.2),   // muzzle
    ballAt(0.09, 0, 1.32, -0.78, W, 0.8, 1.25, 0.55),        // white tail
  ];
  for (const sx of [-1, 1]) for (const zz of [0.42, -0.45]) {
    parts.push(limbAt(sx * 0.19, 0.92, zz, sx * 0.2, 0.48, zz + (zz > 0 ? 0.04 : -0.05), 0.085, 0.05, L, 6));
    parts.push(limbAt(sx * 0.2, 0.48, zz + (zz > 0 ? 0.04 : -0.05), sx * 0.2, 0.05, zz, 0.05, 0.035, L, 6));
    parts.push(ballAt(0.055, sx * 0.2, 0.04, zz + 0.03, 0x3d2c1c, 0.9, 0.6, 1.3)); // hoof
  }
  for (const sx of [-1, 1]) { // ears + branched antlers
    const ear = ballAt(0.11, sx * 0.19, 2.04, 0.8, B, 1.25, 0.42, 0.7);
    parts.push(ear);
    parts.push(limbAt(sx * 0.08, 2.02, 0.84, sx * 0.2, 2.52, 0.66, 0.032, 0.014, L));
    parts.push(limbAt(sx * 0.14, 2.28, 0.75, sx * 0.3, 2.46, 0.82, 0.02, 0.01, L));
    parts.push(limbAt(sx * 0.18, 2.42, 0.7, sx * 0.24, 2.64, 0.6, 0.016, 0.008, L));
    for (let i = 0; i < 3; i++)
      parts.push(ballAt(0.05, sx * 0.3, rnd(1.02, 1.3), rnd(-0.45, 0.35), W, 0.35, 0.8, 0.8));
  }
  return new THREE.Mesh(merged(parts), vertMat);
}


function makeCamel() {
  // v1.11 Phase 3: rounded body + hump, curved two-part neck, tapered
  // legs with knees, saddle blanket, ears, tufted tail.
  const T = 0xc9a06a, L = 0xa8824e;
  const parts = [
    ballAt(0.52, 0, 1.38, -0.05, T, 0.74, 0.82, 1.85),     // body
    ballAt(0.42, 0, 1.42, 0.62, T, 0.78, 0.85, 1),         // chest
    ballAt(0.44, 0, 1.86, -0.22, T, 0.82, 0.85, 1.15),     // hump
    boxAt(0.8, 0.13, 0.98, 0, 2.02, -0.22, 0xb83a46),      // saddle blanket
    boxAt(0.82, 0.09, 0.3, 0, 1.94, -0.22, 0xe8b83a),
    limbAt(0, 1.55, 0.78, 0, 2.05, 1.02, 0.17, 0.12, T, 6), // neck lower
    limbAt(0, 2.05, 1.02, 0, 2.34, 1.28, 0.12, 0.09, T, 6), // neck upper
    ballAt(0.16, 0, 2.4, 1.42, T, 0.78, 0.85, 1.5),        // head
    ballAt(0.1, 0, 2.32, 1.68, L, 0.8, 0.72, 1.2),         // muzzle
    ballAt(0.06, -0.13, 2.56, 1.3, L, 1, 1.2, 0.6),        // ears
    ballAt(0.06, 0.13, 2.56, 1.3, L, 1, 1.2, 0.6),
    limbAt(0, 1.5, -0.95, 0, 0.85, -1.08, 0.045, 0.025, L), // tail
    ballAt(0.07, 0, 0.8, -1.1, 0x6e5230, 0.9, 1.4, 0.9),   // tail tuft
  ];
  for (const sx of [-1, 1]) for (const zz of [0.62, -0.68]) {
    parts.push(limbAt(sx * 0.24, 1.12, zz, sx * 0.25, 0.58, zz + (zz > 0 ? 0.05 : -0.06), 0.11, 0.065, L, 6));
    parts.push(limbAt(sx * 0.25, 0.58, zz + (zz > 0 ? 0.05 : -0.06), sx * 0.25, 0.06, zz, 0.065, 0.045, L, 6));
    parts.push(ballAt(0.075, sx * 0.25, 0.05, zz + 0.05, 0x8a6a42, 1.1, 0.55, 1.5)); // foot pad
  }
  return new THREE.Mesh(merged(parts), vertMat);
}

// Task C: crest warning sign — yellow board, two black chevrons
// pointing up ("steep hill / blind crest ahead"). Vertex-colour merged
// so it bakes into the segment clutter mesh: zero extra draw calls.
function makeCrestSign() {
  const parts = [
    cylAt(0.05, 0.05, 1.6, 0, 0.8, 0, 0x8a8a92, 6),
    boxAt(1.05, 1.05, 0.07, 0, 2.05, 0, 0xffc21c),
    boxAt(1.15, 0.09, 0.05, 0, 2.62, 0, 0x222222),
    boxAt(1.15, 0.09, 0.05, 0, 1.48, 0, 0x222222),
  ];
  for (const cy of [2.28, 1.86]) for (const s of [-1, 1]) {
    const bar = new THREE.BoxGeometry(0.52, 0.13, 0.04);
    bar.rotateZ(s * 0.72); // two bars meet at the top: a chevron ^
    bar.translate(s * 0.19, cy, 0.06);
    parts.push(paint(bar, 0x222222));
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}
// Place at most one crest sign per segment, ~45 m before a real crest
// (slope flips + to -, approach grade > 5.5%, drop beyond > 1.2 m).
// The sign itself must land inside this segment; the crest may be in
// the next one. Baked into clutter (no extra draw call).
function addCrestSign(seg, clutter) {
  if (currentMap.id === 'city') return;
  const s0 = segS(seg);
  let prevSlope = roadSlopeAtS(s0 - 20);
  for (let s = s0 - 17.5; s <= s0 + 75; s += 2.5) {
    const slope = roadSlopeAtS(s);
    if (prevSlope > 0 && slope <= 0) {
      const approach = roadSlopeAtS(s - 30);
      const drop = roadHeightAtS(s) - roadHeightAtS(s + 50);
      const signS = s - 45;
      if (approach > 0.055 && drop > 1.2 && signS >= s0 - 18 && signS <= s0 + 18) {
        clutter.add(makeCrestSign(), 7.7, roadHeightAtS(signS), s0 - signS);
        return;
      }
    }
    prevSlope = slope;
  }
}
// Task C desert flavour: occasional rock arch spanning the road
// (beam underside ~5.2 m up — banners already span at 4.6 m, so every
// vehicle clears it). Bakes into clutter like the crest sign.
function makeRockArch() {
  // v1.8 Phase 2a: stratified jittered pillars + layered beam with cap
  // rocks. Beam underside ~5.4 m — every vehicle clears it.
  const parts = [];
  const bands = [0x8a4a28, 0xb5763f, 0x9a5f30, 0xc98d4e];
  for (const s of [-1, 1]) {
    const pillar = new THREE.CylinderGeometry(0.85, 1.3, 5.6, 10, 3);
    jitterRadial(pillar, 0.16, s * 7);
    paintStrata(pillar, -2.8, 2.8, bands);
    pillar.translate(s * 7.7, 2.8, 0);
    parts.push(pillar);
    const shoulder = new THREE.CylinderGeometry(0.6, 0.9, 1.7, 9);
    jitterRadial(shoulder, 0.12, s * 11);
    paintStrata(shoulder, -0.85, 0.85, bands);
    shoulder.translate(s * 7.7, 5.9, 0);
    parts.push(shoulder);
  }
  const beam = new THREE.BoxGeometry(16.6, 1.2, 1.6, 6, 1, 1);
  jitterRadial(beam, 0.14, 5);
  paintStrata(beam, -0.6, 0.6, bands);
  beam.translate(0, 6.5, 0);
  parts.push(beam);
  const cap = new THREE.BoxGeometry(10.5, 0.8, 1.8, 4, 1, 1);
  jitterRadial(cap, 0.16, 9);
  paintGradient(cap, -0.4, 0.4, 0xa86838, 0xd9a86c, 0.08);
  cap.translate(0, 7.45, 0);
  parts.push(cap);
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true;
  return m;
}

function populateCity(seg) {
  setCityVisible(seg, true);
  displaceTerrain(seg.userData.terrain, seg.position.z, 0);
  setPatch(seg, null);
  seg.userData.surface = 'asphalt';
  // Buildings: varied heights (2–6 floors), lot depths, frontages and
  // setbacks, with a facade variant per building; no two buildings in
  // one segment share the same palette+floors+variant key, so adjacent
  // facades never repeat.
  // v1.8 Phase 2b BUG FIX: the centre used depth/2 while scale.x was
  // width, so front faces landed at |x| 4.5–13.2 (median 9.0 — on the
  // sidewalk, 4% inside the road) and the stored frontX sat ~2.8 m
  // BEHIND the real face, burying every neon/blade sign inside the
  // building. The front face now sits exactly at the sidewalk back
  // edge (10.3) plus a small forecourt setback.
  let lastKey = '';
  for (const { mesh, side } of seg.userData.buildings) {
    let palette = (Math.random() * PALETTES.length) | 0;
    const floors = 2 + ((Math.random() * 5) | 0);
    const variant = (Math.random() * 3) | 0;
    let key = palette + ':' + floors + ':' + variant;
    if (key === lastKey) { palette = (palette + 1) % PALETTES.length; key = palette + ':' + floors + ':' + variant; }
    lastKey = key;
    const height = 3.4 + (floors - 1) * 3.0 + 0.6;
    const width = rnd(11, 16), depth = rnd(12.5, 17.5); // lot depth (x) / street frontage (z)
    const off = rnd(0, 2.2);
    mesh.scale.set(width, height, depth);
    mesh.position.set(side * (10.3 + off + width / 2), height / 2, mesh.position.z);
    mesh.userData.frontX = side * (10.3 + off);
    // Task F: no per-building material/texture any more (the Phase I
    // uncached-facade texture leak class is gone with them) — the
    // merged atlas mesh below is the only building draw.
    mesh.userData.facadeKey = key;
    mesh.userData.palette = palette; mesh.userData.floors = floors;
    mesh.userData.height = height; mesh.userData.variant = variant;
    // v1.8 Phase 2b: warm/cool per-building tint + setback tier roll
    const warm = rnd(-0.05, 0.09);
    mesh.userData.tint = [1 + warm, 1 + warm * 0.35, 1 - warm * 0.8];
    mesh.userData.setback = floors >= 5 && Math.random() < 0.65;
  }
  for (const n of seg.userData.neons) {
    const b = pick(seg.userData.buildings);
    const signIdx = (Math.random() * NEON_SIGNS.length) | 0;
    n.userData.signIdx = signIdx; // Task F: atlas cell for the merged mesh
    const side = b.side;
    n.position.set(b.mesh.userData.frontX - side * 0.18, rnd(3.8, 5.6), b.mesh.position.z + rnd(-4, 4));
    n.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
  }
  {
    const b = pick(seg.userData.buildings);
    const signIdx = (Math.random() * NEON_SIGNS.length) | 0;
    const blade = seg.userData.blade;
    blade.userData.signIdx = signIdx;
    blade.userData.glow.material.color.set(NEON_SIGNS[signIdx][1]);
    const side = b.side;
    blade.position.set(b.mesh.userData.frontX - side * 0.95, 5.2, b.mesh.position.z + (b.mesh.scale.z / 2) * (Math.random() < 0.5 ? 1 : -1));
    blade.userData.shown = Math.random() < 0.95; // Redesign Phase E: was 0.85
    seg.userData.bladeGlow.position.copy(blade.position);
    seg.userData.bladeGlow.visible = blade.userData.shown;
  }
  // Task F merged city meshes: 4 buildings -> 1 atlas mesh, 2 wall
  // neons + blade -> 1 atlas mesh. Geometries are per-populate and
  // disposed on the next populate (never shared).
  {
    ensureFacadeAtlas(); ensureNeonAtlas();
    const bParts = [];
    // v1.8 Phase 2b: trim geometry (cornice slab, parapet rim, 3D
    // awning + valance, plinth) bakes into the same merged atlas mesh
    // via the solid strips + vertex tints — buildings gain real depth
    // for zero extra draw calls.
    const trimBox = (w, h, d, x, y, z, strip, tint, rz = 0) => {
      const g = new THREE.BoxGeometry(w, h, d);
      facadeSolidUV(g, strip);
      facadeTint(g, tint[0], tint[1], tint[2], 1);
      if (rz) g.rotateZ(rz);
      g.translate(x, y, z);
      bParts.push(g);
    };
    const hexTint = (hex, mul = 1) => {
      const c = new THREE.Color(hex);
      return [c.r * mul, c.g * mul, c.b * mul];
    };
    for (const { mesh, side } of seg.userData.buildings) {
      const u = mesh.userData, P = PALETTES[u.palette % PALETTES.length];
      const g = boxGeo.clone();
      g.clearGroups();
      facadeAtlasUV(g, u.palette, u.floors, u.variant);
      facadeTint(g, u.tint[0], u.tint[1], u.tint[2]);
      g.scale(mesh.scale.x, mesh.scale.y, mesh.scale.z);
      g.translate(mesh.position.x, mesh.position.y, mesh.position.z);
      bParts.push(g);
      const fx = u.frontX, cx = mesh.position.x, cz = mesh.position.z;
      const W = mesh.scale.x, D = mesh.scale.z, H = u.height;
      // plinth + cornice slab + parapet rim
      trimBox(W + 0.24, 0.5, D + 0.24, cx, 0.25, cz, 3, hexTint(P.trim, 0.75));
      trimBox(W + 0.4, 0.34, D + 0.4, cx, H - 0.05, cz, 1, hexTint(P.trim, 1.15));
      trimBox(0.28, 0.62, D, fx + side * 0.14, H + 0.28, cz, 1, hexTint(P.trim, 1.05));
      trimBox(0.28, 0.62, D, cx + side * (W / 2 - 0.14), H + 0.28, cz, 1, hexTint(P.trim, 0.9));
      trimBox(W, 0.62, 0.28, cx, H + 0.28, cz - D / 2 + 0.14, 1, hexTint(P.trim, 0.97));
      trimBox(W, 0.62, 0.28, cx, H + 0.28, cz + D / 2 - 0.14, 1, hexTint(P.trim, 0.97));
      // 3D shop awning: sloped slab + valance over the storefront,
      // accent-tinted cloth strip; outer edge stays over the sidewalk
      const glassTop = H * 92 / (96 * u.floors + 122); // shopfront glass top in world units
      const awnY = Math.max(2.42, glassTop + 0.24); // below the sign band, above the glass
      trimBox(1.15, 0.09, D * 0.94, fx - side * 0.52, awnY, cz, 4, hexTint(P.acc, 1.05), side * 0.38);
      trimBox(0.07, 0.34, D * 0.94, fx - side * 1.06, awnY - 0.36, cz, 4, hexTint(P.acc, 0.88));
      // v1.11 Phase 3 facade depth in the same merged mesh: floor
      // ledges, bay fins, real balcony slabs + rails, entrance canopy.
      for (let f = 1; f < u.floors; f++) {
        const ly = 3.55 + f * 3.0;
        if (ly < H - 0.5) trimBox(0.24, 0.15, D * 0.98, fx - side * 0.07, ly, cz, 1, hexTint(P.trim, 1.02));
      }
      if (u.variant !== 1) for (const off of [-D / 4, D / 4])
        trimBox(0.2, Math.max(1, H - 3.9), 0.26, fx - side * 0.06, (H + 3.7) / 2, cz + off, 1, hexTint(P.trim, 0.94));
      if (u.floors >= 3) for (let f = 1; f < u.floors - 1; f++) {
        if (Math.random() < 0.55) continue;
        const by = 3.55 + f * 3.0 - 1.15, bz = cz + pick([-D * 0.28, 0, D * 0.28]);
        trimBox(0.9, 0.13, 2.3, fx - side * 0.48, by, bz, 1, hexTint(P.trim, 0.9));
        trimBox(0.06, 0.58, 2.3, fx - side * 0.9, by + 0.35, bz, 2, [0.16, 0.17, 0.2]);
        trimBox(0.9, 0.07, 0.06, fx - side * 0.48, by + 0.62, bz - 1.12, 2, [0.16, 0.17, 0.2]);
        trimBox(0.9, 0.07, 0.06, fx - side * 0.48, by + 0.62, bz + 1.12, 2, [0.16, 0.17, 0.2]);
      }
      trimBox(1.05, 0.1, 2.7, fx - side * 0.55, 2.78, cz - D * 0.3, 4, hexTint(P.acc, 0.95), side * 0.14);
      trimBox(0.09, 2.7, 0.09, fx - side * 1.0, 1.35, cz - D * 0.3 - 1.2, 2, [0.2, 0.2, 0.24]);
      trimBox(0.09, 2.7, 0.09, fx - side * 1.0, 1.35, cz - D * 0.3 + 1.2, 2, [0.2, 0.2, 0.24]);
      // setback upper tier on tall buildings (window-rows UV crop)
      if (u.setback) {
        const tw = W * 0.66, td = D * 0.72, th = rnd(2.6, 4.2);
        const tx = cx + side * W * 0.1;
        const tg = boxGeo.clone();
        tg.clearGroups();
        facadeAtlasUV(tg, u.palette, 6, u.variant, 0.42, 0.99);
        facadeTint(tg, u.tint[0] * 1.04, u.tint[1] * 1.02, u.tint[2], 0.92);
        tg.scale(tw, th, td);
        tg.translate(tx, H + th / 2, cz);
        bParts.push(tg);
        trimBox(tw + 0.36, 0.3, td + 0.36, tx, H + th - 0.02, cz, 1, hexTint(P.trim, 1.15));
        u.tierTop = H + th; u.tierX = tx;
      } else { u.tierTop = H; u.tierX = cx; }
    }
    // Back-row towers: one per side behind the front row, dusky tint,
    // taller than the street wall — skyline depth inside the fog for
    // the same single draw call. Stored for rooftop props below.
    seg.userData.backRow = [];
    for (const side of [-1, 1]) {
      const palette = (Math.random() * PALETTES.length) | 0;
      const variant = (Math.random() * 3) | 0;
      const W = rnd(13, 18), D = rnd(18, 26), H = rnd(24, 44);
      const cx = side * rnd(28, 34), cz = rnd(-13, 13);
      const g = boxGeo.clone();
      g.clearGroups();
      facadeAtlasUV(g, palette, 6, variant);
      facadeTint(g, 0.66, 0.6, 0.78, 0.55); // atmospheric dusk wash
      g.scale(W, H, D);
      g.translate(cx, H / 2, cz);
      bParts.push(g);
      trimBox(W + 0.4, 0.4, D + 0.4, cx, H - 0.05, cz, 1, [0.42, 0.38, 0.52]);
      if (Math.random() < 0.65) { // stepped crown tier (skyline variety)
        const ch = rnd(3.5, 7), cg = boxGeo.clone();
        cg.clearGroups();
        facadeAtlasUV(cg, palette, 6, variant, 0.45, 0.99);
        facadeTint(cg, 0.6, 0.55, 0.72, 0.8);
        cg.scale(W * 0.62, ch, D * 0.62);
        cg.translate(cx, H + ch / 2, cz);
        bParts.push(cg);
        trimBox(W * 0.62 + 0.3, 0.3, D * 0.62 + 0.3, cx, H + ch - 0.02, cz, 1, [0.42, 0.38, 0.52]);
      }
      seg.userData.backRow.push({ x: cx, z: cz, h: H });
    }
    // v1.11 building contact AO: a soft dark footprint at each front-row
    // building's base (offset away from the sun in the sync), so the
    // street wall sits ON the sidewalk on Low instead of floating.
    for (const { mesh } of seg.userData.buildings) {
      seg.userData.contactBlobs.push({
        x: mesh.position.x, z: mesh.position.z, y: 0.14,
        sx: mesh.scale.x * 1.05, sz: mesh.scale.z * 1.05, strength: 0.5, off: 1.1,
      });
    }
    if (!seg.userData.buildingMesh) {
      seg.userData.buildingMesh = new THREE.Mesh(new THREE.BufferGeometry(), FACADE_ATLAS.mat);
      seg.userData.buildingMesh.castShadow = true;
      seg.userData.buildingMesh.receiveShadow = true;
      seg.add(seg.userData.buildingMesh);
    }
    seg.userData.buildingMesh.geometry.dispose();
    seg.userData.buildingMesh.geometry = mergeGeometries(bParts);
    seg.userData.buildingMesh.visible = true;
    const nParts = [];
    for (const n of seg.userData.neons) {
      const g = neonGeo.clone();
      neonAtlasUV(g, n.userData.signIdx, false);
      g.rotateY(n.rotation.y);
      g.translate(n.position.x, n.position.y, n.position.z);
      nParts.push(g);
    }
    if (seg.userData.blade.userData.shown) {
      const g = new THREE.PlaneGeometry(1.8, 4.0);
      neonAtlasUV(g, seg.userData.blade.userData.signIdx, true);
      const bp = seg.userData.blade.position;
      g.translate(bp.x, bp.y, bp.z);
      nParts.push(g);
    }
    if (!seg.userData.neonMesh) {
      seg.userData.neonMesh = new THREE.Mesh(new THREE.BufferGeometry(), NEON_ATLAS.mat);
      seg.add(seg.userData.neonMesh);
    }
    seg.userData.neonMesh.geometry.dispose();
    seg.userData.neonMesh.geometry = mergeGeometries(nParts);
    seg.userData.neonMesh.visible = true;
    seg.userData.neonMesh.userData.lodFar = true; // v1.11 signs drop beyond ~88% fog (sub-pixel, no pop)
  }
  const lampSide = Math.random() < 0.5 ? -1 : 1;
  seg.userData.lamp.position.x = lampSide * 9.2;
  seg.userData.lamp.rotation.y = lampSide < 0 ? 0 : Math.PI;
  seg.userData.lamps[1].position.x = -lampSide * 9.2; // opposite sidewalk
  seg.userData.lamps[1].rotation.y = lampSide < 0 ? Math.PI : 0;
  // The blade is a child of the lamp group: counter-rotate it on the right
  // side or the driver reads its mirrored back (DoubleSide shows the back).
  seg.userData.lampBlade.rotation.y = lampSide < 0 ? 0 : Math.PI;
  seg.userData.lampBlade.material = streetSignMat(pick(STREET_NAMES));
  // City depth extras (per segment, randomised):
  clearScenery(seg);
  clearCityProps(seg);
  clearClutter(seg); // Phase E: a segment switching in from another map must drop its clutter
  // Merged clutter mesh (Phase D): street trees + rooftop props + sidewalk
  // furniture baked into ONE mesh per segment (one draw + one shadow call),
  // instead of one mesh per prop. Builders return fresh geometry each call,
  // so the transform is baked straight into it.
  const clutterParts = { sil: [], det: [] }; // v1.11 silhouette/detail LOD order (see clutterBuilder)
  const addClutter = (mesh, x, y, z, ry = 0) => {
    mesh.position.set(x, y, z); mesh.rotation.y = ry; mesh.updateMatrix();
    mesh.geometry.applyMatrix4(mesh.matrix);
    const info = recordContactBlob(seg, mesh.geometry, y);
    clutterParts[info.detail ? 'det' : 'sil'].push(mesh.geometry);
  };
  // v1.11 palm + streetlight contact blobs (instanced props, fixed spots)
  for (const p of seg.userData.palms) seg.userData.contactBlobs.push({
    x: p.position.x, z: p.position.z, y: 0.14, sx: 3.4, sz: 3.4, strength: 0.34, off: 0.9 });
  for (const l of seg.userData.lamps) seg.userData.contactBlobs.push({
    x: l.position.x, z: l.position.z, y: 0.14, sx: 0.95, sz: 0.95, strength: 0.42, off: 0.5 });
  // street trees on the opposite sidewalk corners from the palms
  // (v1.8 Phase 2b: two per segment — palms + blossom trees keep the
  // sidewalks leafy; a third cost ~5k tris across visible segments).
  for (const [s, z] of [[1, -14], [-1, 16]]) addClutter(makeStreetTree(), s * 8.8, 0.1, z, rnd(0, Math.PI * 2));
  // v1.8 Phase 2b: rooftop props on EVERY building (water tank / AC /
  // antenna / vent / solar / garden) + one on a back-row tower —
  // skyline silhouette detail, still one merged clutter mesh.
  seg.userData.buildings.forEach((b, bi) => {
    const u = b.mesh.userData;
    if (vegDetail() > 0 || bi % 2 === 0) addClutter(makeRoofProp(pick(['tank', 'ac', 'antenna', 'vent', 'solar', 'garden'])),
      u.tierX + rnd(-2, 2), u.tierTop, b.mesh.position.z + rnd(-4, 4), rnd(0, Math.PI * 2));
    if (Math.random() < 0.25) addClutter(makeRoofProp(pick(['ac', 'vent'])),
      b.mesh.position.x + b.side * rnd(2.5, 4.5), u.height, b.mesh.position.z + rnd(-5, 5), rnd(0, Math.PI * 2));
  });
  if (seg.userData.backRow && Math.random() < 0.8) {
    const br = pick(seg.userData.backRow);
    addClutter(makeRoofProp(pick(['tank', 'antenna'])), br.x, br.h, br.z + rnd(-4, 4));
  }
  // v1.8 Phase 2b: decide the segment's features BEFORE the clutter
  // build so poles/rails/frames bake into the merged clutter mesh
  // instead of costing their own draw calls.
  const crossCz = Math.random() < 0.33 ? rnd(-12, 12) : null; // cross street + zebra
  const bannerZ = Math.random() < 0.3 ? rnd(-12, 12) : null;
  const busSide = Math.random() < 0.34 ? (Math.random() < 0.5 ? -1 : 1) : 0;
  const busZ = pick([-15, -4, 8, 15]);
  // sidewalk furniture (never on the road): 4 pieces + post box in the
  // rotation, spread along the segment, clear of palm/tree spots
  const occupied = { '-1': [-14, 16], '1': [6, -14] }; // palm + street-tree spots
  if (busSide) occupied[String(busSide)].push(busZ);
  const kinds = [makePlanter, makeBench, makeBin, makeHydrant, makeNewsstand, makePostBox, makeBikeRack]
    .sort(() => Math.random() - 0.5).slice(0, vegDetail() === 0 ? 3 : 4);
  const zSlots = [-17, -9, -2, 4, 11, 17].sort(() => Math.random() - 0.5);
  for (const make of kinds) {
    const s = Math.random() < 0.5 ? -1 : 1;
    const z = zSlots.find(z => !occupied[String(s)].some(oz => Math.abs(oz - z) < 3)) ?? zSlots[0];
    occupied[String(s)].push(z);
    // benches/newsstands face the road; small props rotate freely
    const ry = (make === makeBench || make === makeNewsstand) ? (s < 0 ? Math.PI / 2 : -Math.PI / 2) : rnd(0, Math.PI * 2);
    addClutter(make(), s * rnd(8.6, 9.5), 0.1, z, ry);
  }
  // bus stop shelter + sign pole (sign plane added after the build)
  if (busSide) {
    addClutter(makeBusStop(), busSide * 8.9, 0.1, busZ, -busSide * Math.PI / 2);
    addClutter(new THREE.Mesh(merged([cylAt(0.045, 0.045, 3.1, 0, 1.55, 0, 0x2c2f3a, 7)]), vertMat),
      busSide * 7.3, 0.1, busZ + 2.4);
  }
  // bollards along one curb + an occasional cone cluster (sidewalk only)
  {
    const bs = Math.random() < 0.5 ? -1 : 1;
    const nB = vegDetail() === 0 ? 3 : 4;
    for (let i = 0; i < nB; i++) addClutter(makeBollard(), bs * 6.78, 0.1, -16 + i * (32 / (nB - 1)));
    if (Math.random() < 0.25) {
      const cs = -bs, cz2 = rnd(-14, 14);
      for (let i = 0; i < 3; i++) addClutter(makeCone(), cs * rnd(6.6, 7.1), 0.1, cz2 + i * 1.1, rnd(0, 3));
    }
  }
  // cross-street corners: pedestrian railings + kerb ramps + sign poles
  if (crossCz !== null) {
    for (const s of [-1, 1]) for (const dz of [-7.5, 7.5]) {
      // railing run along the sidewalk edge, gap at the crossing itself
      const railParts = [];
      for (let i = 0; i < 4; i++) railParts.push(cylAt(0.04, 0.04, 1.0, 0, 0.5, -1.8 + i * 1.2, 0x2e6b8a, 6));
      railParts.push(boxAt(0.06, 0.07, 3.9, 0, 0.98, 0, 0x3a9ad9));
      railParts.push(boxAt(0.06, 0.06, 3.9, 0, 0.55, 0, 0x2e6b8a));
      addClutter(new THREE.Mesh(merged(railParts), vertMat), s * 6.78, 0.1, crossCz + dz);
      // kerb ramp wedge down to the zebra
      const ramp = new THREE.BoxGeometry(1.3, 0.12, 1.5);
      paint(ramp, 0xa08a6e);
      ramp.rotateX(dz > 0 ? 0.16 : -0.16);
      addClutter(new THREE.Mesh(ramp, vertMat), s * 6.95, 0.06, crossCz + (dz > 0 ? 2.6 : -2.6));
    }
    addClutter(new THREE.Mesh(merged([cylAt(0.045, 0.045, 2.5, 0, 1.25, 0, 0x2c2f3a, 7)]), vertMat), -6.95, 0.1, crossCz + 5.5);
    addClutter(new THREE.Mesh(merged([cylAt(0.045, 0.045, 3.0, 0, 1.5, 0, 0x2c2f3a, 7)]), vertMat), 7.35, 0.1, crossCz - 5.5);
  }
  // banner poles bake into clutter (banner plane stays in scenery)
  if (bannerZ !== null) for (const s of [-1, 1])
    addClutter(new THREE.Mesh(merged([
      cylAt(0.09, 0.11, 5.2, 0, 2.6, 0, 0x2c2f3a, 8),
      sphAt(0.14, 0, 5.28, 0, 0xffc400),
    ]), vertMat), s * 6.8, 0, bannerZ);
  // billboard frame/posts on the tallest roof (board plane after build)
  const bbTall = Math.random() < 0.38
    ? seg.userData.buildings.reduce((a, b) => (b.mesh.userData.height > a.mesh.userData.height ? b : a)) : null;
  const bbZ = bbTall ? bbTall.mesh.position.z + rnd(-3, 3) : 0;
  if (bbTall) {
    const side = bbTall.side, fx = bbTall.mesh.userData.frontX - side * 0.55;
    const top = bbTall.mesh.userData.height;
    const frameParts = [
      boxAt(0.16, 2.2, 0.16, 0, 1.1, -2.6, 0x3a3e4a),
      boxAt(0.16, 2.2, 0.16, 0, 1.1, 2.6, 0x3a3e4a),
      boxAt(0.14, 0.14, 7.3, 0, 3.78, 0, 0x3a3e4a), // top rail
      boxAt(0.14, 0.14, 7.3, 0, 0.14, 0, 0x3a3e4a), // bottom rail
      boxAt(0.1, 3.7, 0.12, 0, 1.95, -3.55, 0x3a3e4a),
      boxAt(0.1, 3.7, 0.12, 0, 1.95, 3.55, 0x3a3e4a),
      boxAt(0.5, 0.1, 0.1, -side * 0.3, 3.95, -2.2, 0x23262e), // spotlight arms
      boxAt(0.5, 0.1, 0.1, -side * 0.3, 3.95, 2.2, 0x23262e),
      boxAt(0.24, 0.16, 0.3, -side * 0.55, 3.9, -2.2, 0x14161c), // spotlight cans
      boxAt(0.24, 0.16, 0.3, -side * 0.55, 3.9, 2.2, 0x14161c),
    ];
    addClutter(new THREE.Mesh(merged(frameParts), vertMat), fx, top, bbZ);
  }
  // Task F bug fix: balloon joins the clutter BEFORE it is merged
  // (it was added after the build and silently never appeared).
  // v1.8 Phase 2b: higher + further out so it clears the rooftops.
  if (Math.random() < (vegDetail() === 0 ? 0.3 : 0.5)) addClutter(makeBalloon(), (Math.random() < 0.5 ? -1 : 1) * rnd(10.5, 15.5), rnd(15.5, 20), rnd(-16, 16), rnd(0, Math.PI * 2));
  {
    const parts = [...clutterParts.sil, ...clutterParts.det];
    if (parts.length) {
      const clutter = new THREE.Mesh(merged(parts), vertMat);
      clutter.castShadow = true;
      clutter.receiveShadow = true;
      clutter.userData.ownGeo = true;
      clutter.userData.lodDetailStart = clutterParts.sil.reduce((a, g) => a + (g.index ? g.index.count : g.attributes.position.count), 0);
      clutter.userData.lodFull = clutter.geometry.index ? clutter.geometry.index.count : clutter.geometry.attributes.position.count;
      clutter.userData.lodOn = true;
      seg.add(clutter); seg.userData.cityProps.push(clutter);
    }
  }
  // segment signs (bus / stop / direction) merge into ONE atlas mesh
  const signParts = [];
  if (busSide) {
    const g = busSignPairGeo.clone();
    signAtlasUV(g, 'bus');
    g.translate(busSide * 7.3, 2.6, busZ + 2.4);
    signParts.push(g);
  }
  // billboard on the tallest building's roof, facing the road
  if (bbTall) {
    const bb = new THREE.Mesh(billboardGeo, billboardMat((Math.random() * BILLBOARDS.length) | 0));
    const side = bbTall.side;
    bb.position.set(bbTall.mesh.userData.frontX - side * 0.55, bbTall.mesh.userData.height + 1.95, bbZ);
    bb.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    seg.add(bb); seg.userData.cityProps.push(bb);
  }
  if (crossCz !== null) { // cross street: side road, traffic lights, zebra, signs
    const cz = crossCz;
    const side = new THREE.Mesh(new THREE.PlaneGeometry(30, 8), roadMat);
    side.rotation.x = -Math.PI / 2; side.position.set(0, 0.015, cz); side.receiveShadow = true;
    seg.userData.scenery.add(side);
    // v1.8 Phase 2b: heads over the road edge, lamps facing the driver
    // (the old rotation.y=PI showed the driver the backplate).
    const tl = makeTrafficLight(-1);
    tl.position.set(7.6, 0.1, cz + 5);
    seg.userData.scenery.add(tl);
    if (Math.random() < 0.35) {
      const tl2 = makeTrafficLight(1);
      tl2.position.set(-7.6, 0.1, cz - 5);
      seg.userData.scenery.add(tl2);
    }
    const cw = new THREE.Mesh(crosswalkGeo, crosswalkMat);
    cw.rotation.x = -Math.PI / 2; cw.position.set(0, 0.02, cz);
    cw.userData.lodFar = true; // v1.11
    seg.add(cw); seg.userData.cityProps.push(cw);
    const stopG = signStopGeo.clone();
    signAtlasUV(stopG, 'stop');
    stopG.translate(-6.95, 2.35, cz + 5.5);
    signParts.push(stopG);
    const dirG = signBladePairGeo.clone();
    signAtlasUV(dirG, (Math.random() * DIR_SIGNS.length) | 0);
    dirG.scale(1.12, 1.05, 1);
    dirG.translate(7.35, 2.8, cz - 5.5);
    signParts.push(dirG);
  }
  if (signParts.length) {
    ensureSignAtlas();
    const signs = new THREE.Mesh(mergeGeometries(signParts), SIGN_ATLAS.mat);
    signs.userData.ownGeo = true;
    signs.userData.lodFar = true; // v1.11
    seg.add(signs); seg.userData.cityProps.push(signs);
  }
  // Phase 6 (R-42): festival banners spanning the road on some segments
  // (poles baked into clutter above; plane + text here).
  if (bannerZ !== null) { const b = makeBanner(pick(['APEX RACE DAY', 'SUNSET FESTIVAL', 'WELCOME TO SUNSET CITY']), false); b.position.set(0, 0, bannerZ); seg.userData.scenery.add(b); }
  if (Math.random() < 0.18) { // bridge / overpass the car drives under
    const op = makeOverpass();
    op.position.set(0, 0, rnd(-10, 10));
    seg.userData.scenery.add(op);
  }
}
function populateDesert(seg) {
  setCityVisible(seg, false);
  displaceTerrain(seg.userData.terrain, seg.position.z, currentMap.terrain.amp);
  clearScenery(seg);
  clearClutter(seg);
  // Task C flavour: loose sand collects on steep dune faces.
  const slopeC = roadSlopeAtS(segS(seg));
  const sandChance = currentMap.loose.chance + difficultyPatchAdd + (Math.abs(slopeC) > 0.07 ? 0.30 : Math.abs(slopeC) < 0.02 ? -0.10 : 0);
  const sandy = Math.random() < sandChance;
  seg.userData.surface = sandy ? 'sand' : 'desertroad';
  // Sand blown across part of the road (asphalt edges stay visible).
  setPatch(seg, sandy ? 'sand' : null, rnd(6.5, 8.5), rnd(20, 30), rnd(-1.5, 1.5), rnd(-5, 5)); // v1.9.1: was 9-11 x 39 full-road sheet
  const amp = currentMap.terrain.amp;
  const clutter = clutterBuilder(seg);
  // Dune crests: large smooth wind-shaped mounds layered beside the road.
  // Near-road dunes are shrunk so no mound crosses the shoulder.
  for (const s of [-1, 1]) {
    const nD = 2 + ((Math.random() * 2) | 0); // Redesign Phase E: was 1–2, now 2–3 per side
    for (let i = 0; i < nD; i++) {
      const x = s * rnd(14, 52), z = rnd(-19, 19);
      // v1.9.1: cap by worst-case mound extent (r 10 x sx 1.8 x scale
      // 1.15 = 20.7 m half-width at size 1) so the dune edge always
      // stays beyond x=10.8 — clear of road AND shoulder at any
      // rotation (old cap let it reach x=6.8).
      const size = Math.max(0.12, Math.min(1, (Math.abs(x) - 10.8) / 21));
      clutter.add(makeDune(size), x, terrainHeight(x, seg.position.z + z, amp) - 0.4, z);
    }
  }
  // One layered near-road butte per segment at most.
  if (Math.random() < 0.45) {
    const s = Math.random() < 0.5 ? -1 : 1;
    scatterOnTerrain(seg, clutter, makeButte(), s * rnd(18, 40), rnd(-14, 14), amp);
  }
  // Vegetation: three cactus forms + agave + dry bushes; no two adjacent
  // cacti share a form.
  let lastC = -1;
  for (const s of [-1, 1]) {
    const nC = 1 + ((Math.random() * 2) | 0);
    for (let i = 0; i < nC; i++) {
      let v = (Math.random() * 3) | 0;
      if (v === lastC) v = (v + 1) % 3;
      lastC = v;
      scatterOnTerrain(seg, clutter, makeCactus(v), s * rnd(10, 45), rnd(-19, 19), amp);
    }
    if (Math.random() < 0.6) scatterOnTerrain(seg, clutter, makeAgave(), s * rnd(10, 38), rnd(-19, 19), amp);
    // v1.8 Phase 2a: quality-scaled ground cover (rocks/bushes/dry grass)
    for (let i = 0; i < scatterCount(4); i++) scatterOnTerrain(seg, clutter, makeRock(0x9a7a55), s * rnd(10, 55), rnd(-19, 19), amp);
    for (let i = 0; i < scatterCount(2); i++) scatterOnTerrain(seg, clutter, makeBush(0xa08c56, true), s * rnd(10, 40), rnd(-19, 19), amp);
    for (let i = 0; i < scatterCount(5); i++) scatterOnTerrain(seg, clutter, makeDryGrass(), s * rnd(8.5, 30), rnd(-19, 19), amp);
    for (let i = 0; i < scatterCount(2); i++) scatterOnTerrain(seg, clutter, makeRock(0xa8825a), s * rnd(8, 15), rnd(-19, 19), amp);
  }
  if (Math.random() < 0.35) scatterOnTerrain(seg, clutter, makeBush(0x7a6a42, true),
    (Math.random() < 0.5 ? -1 : 1) * rnd(9, 16), rnd(-16, 16), amp); // dead scrub near the road
  // Delineator posts edging the road through the dunes (both sides).
  if (Math.random() < 0.65) for (const s of [-1, 1])
    for (let z = -16; z <= 16; z += 16)
      clutter.add(makeDelineator(0xffc21c), s * 6.7, roadHeightAtZ(seg.position.z + z), z);
  // Weathered roadside shack + fence, one side (22% of segments).
  if (Math.random() < 0.22) {
    const s = Math.random() < 0.5 ? -1 : 1;
    const sx = s * rnd(17, 26), sz = rnd(-10, 10);
    scatterOnTerrain(seg, clutter, makeShack(), sx, sz, amp, s > 0 ? -Math.PI / 2 : Math.PI / 2);
    clutter.add(makeFenceRun(12), s * 12.5, terrainHeight(s * 12.5, seg.position.z + sz + 8, amp), sz + 8);
    const sign = makeRoadSign(pick([['DESERT FUEL', 'GAS · 2 MI'], ["SANDY'S SHACK", 'COLD DRINKS']]), 2.8, 1.4, '#c96a2e', '#fff2e0');
    sign.position.set(s * 13.5, terrainHeight(s * 13.5, seg.position.z + sz + 6, amp), sz + 6);
    seg.userData.scenery.add(sign);
  }
  // Phase 6 (R-42): a camel wanders the dunes (before build() — it bakes in).
  if (Math.random() < 0.3) scatterOnTerrain(seg, clutter, makeCamel(), (Math.random() < 0.5 ? -1 : 1) * rnd(12, 30), rnd(-16, 16), amp);
  // Task C: occasional rock arch over the road + crest warning sign.
  if (Math.random() < 0.08) { const az = rnd(-14, 14); clutter.add(makeRockArch(), 0, roadHeightAtZ(seg.position.z + az), az); }
  addCrestSign(seg, clutter);
  clutter.build();
  // Festival banners span the road (scenery, not clutter — added after build).
  if (Math.random() < 0.25) { const b = makeBanner(pick(['DESERT RALLY', 'OASIS FESTIVAL'])); const bz = rnd(-12, 12); b.position.set(0, roadHeightAtZ(seg.position.z + bz), bz); seg.userData.scenery.add(b); }
}
function populateSnow(seg) {
  setCityVisible(seg, false);
  displaceTerrain(seg.userData.terrain, seg.position.z, currentMap.terrain.amp);
  clearScenery(seg);
  clearClutter(seg);
  seg.userData.surface = 'snowroad';
  // Task C flavour: ice sheets form on downhills (brake early!).
  const slopeC = roadSlopeAtS(segS(seg));
  const iceChance = currentMap.loose.chance + difficultyPatchAdd + (slopeC < -0.05 ? 0.22 : slopeC > 0.05 ? -0.12 : 0);
  if (Math.random() < iceChance) {
    const w = rnd(5, 8), cx = rnd(-2.5, 2.5);
    seg.userData.surface = 'ice';
    setPatch(seg, 'ice', w, rnd(14, 26), cx, rnd(-8, 8));
  } else setPatch(seg, null);
  const amp = currentMap.terrain.amp;
  const clutter = clutterBuilder(seg);
  // Plough banks: lumpy drift clusters edging the road (not flat slabs).
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) {
    const dz2 = rnd(-18, 18);
    // v1.9.1: rotate the bank to run ALONG the road (it was built
    // lengthwise across it — a 7 m bank at x=8 reached x=3.7, into
    // the outer lane). At x=8.4 rotated it reaches only x=6.93.
    clutter.add(makeSnowDrift(rnd(4, 7)), s * 8.4, roadHeightAtZ(seg.position.z + dz2), dz2, Math.PI / 2);
  }
  // Extra drifts further out.
  for (const s of [-1, 1]) {
    if (Math.random() < 0.7) { // Redesign Phase E: was 0.5 — more drift banks edging the road
      const x = s * rnd(12, 30), z = rnd(-18, 18);
      clutter.add(makeSnowDrift(rnd(3, 6)), x, terrainHeight(x, seg.position.z + z, amp) - 0.2, z, Math.PI / 2); // v1.9.1: along-road, like the plough banks
    }
  }
  // Snow-covered pines, four forms, never the same variant twice in a row.
  let lastV = -1;
  for (const s of [-1, 1]) {
    const n = 4 + ((Math.random() * 3) | 0); // Redesign Phase E: was 3–5, now 4–6 per side
    for (let i = 0; i < n; i++) {
      let v = (Math.random() * 4) | 0;
      if (v === lastV) v = (v + 1) % 4;
      lastV = v;
      scatterOnTerrain(seg, clutter, makePine(v, true), s * rnd(11, 50), rnd(-19, 19), amp);
    }
    for (let i = 0; i < scatterCount(3); i++) scatterOnTerrain(seg, clutter, makeSnowRock(), s * rnd(11, 45), rnd(-19, 19), amp);
    for (let i = 0; i < scatterCount(2); i++) scatterOnTerrain(seg, clutter, makeSnowBush(), s * rnd(10, 34), rnd(-19, 19), amp);
  }
  // Slatted snow fence on one side (windbreak), set back from the drifts.
  if (Math.random() < 0.4) {
    const s = Math.random() < 0.5 ? -1 : 1;
    clutter.add(makeSnowFence(24), s * 11.5, terrainHeight(s * 11.5, seg.position.z, amp), 0);
  }
  // Delineator posts along the road edges (orange reflectors catch the
  // light and mark the cleared road against the snowbanks).
  if (Math.random() < 0.75) {
    const sides = Math.random() < 0.5 ? [-1, 1] : [Math.random() < 0.5 ? -1 : 1];
    for (const s of sides) for (let z = -15; z <= 15; z += 10)
      clutter.add(makeDelineator(0xff6a1c), s * 6.6, roadHeightAtZ(seg.position.z + z), z);
  }
  addCrestSign(seg, clutter);
  clutter.build();
  if (Math.random() < 0.55) { // striped barrier beside the road
    const s = Math.random() < 0.5 ? -1 : 1;
    const bar = new THREE.Group();
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.35, 0.08), barrierMat);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.35, 0.08), barrierWhiteMat);
    b1.position.y = 0.9; b2.position.y = 0.55;
    const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.12), barrierMat);
    leg1.position.set(-1, 0.45, 0); const leg2 = leg1.clone(); leg2.position.x = 1;
    bar.add(b1, b2, leg1, leg2);
    const barZ = rnd(-14, 14);
    bar.position.set(s * 7.6, roadHeightAtZ(seg.position.z + barZ), barZ); bar.rotation.y = s > 0 ? 0 : Math.PI;
    seg.userData.scenery.add(bar);
  }
}
function populateForest(seg) {
  setCityVisible(seg, false);
  displaceTerrain(seg.userData.terrain, seg.position.z, currentMap.terrain.amp);
  clearScenery(seg);
  clearClutter(seg);
  // Task C flavour: mud/dirt collects in the dips between hills.
  const sC = segS(seg);
  const hC = roadHeightAtS(sC), hAvg = (roadHeightAtS(sC - 50) + roadHeightAtS(sC + 50)) / 2;
  const dirtChance = currentMap.loose.chance + difficultyPatchAdd + (hC < hAvg - 0.8 ? 0.28 : hC > hAvg + 0.8 ? -0.14 : 0);
  const dirty = Math.random() < dirtChance;
  seg.userData.surface = dirty ? 'dirt' : 'forestroad';
  setPatch(seg, dirty ? 'dirt' : null, rnd(7, 9), rnd(16, 28), rnd(-1, 1), rnd(-6, 6)); // v1.9.1: was 10-12 wide
  const amp = currentMap.terrain.amp;
  const clutter = clutterBuilder(seg);
  // Fallen leaves scattered on the road.
  clutter.add(makeLeafLitter(40), 0, roadHeightAtZ(seg.position.z), 0);
  // Mixed woodland: pines + broadleafs, no adjacent identical form.
  // One side in four is a small clearing (few trees, more undergrowth).
  const clearingSide = Math.random() < 0.25 ? (Math.random() < 0.5 ? -1 : 1) : 0;
  let lastKey = '';
  for (const s of [-1, 1]) {
    const sparse = s === clearingSide;
    const nP = sparse ? 1 : 4 + ((Math.random() * 2) | 0); // Redesign Phase E: was 3–4
    for (let i = 0; i < nP; i++) {
      let v = (Math.random() * 4) | 0;
      let key = 'p' + v;
      if (key === lastKey) { v = (v + 1) % 4; key = 'p' + v; }
      lastKey = key;
      scatterOnTerrain(seg, clutter, makePine(v, false), s * rnd(10, 48), rnd(-19, 19), amp);
    }
    const nB = sparse ? 1 : 3 + ((Math.random() * 2) | 0); // Redesign Phase E: was 2–3
    for (let i = 0; i < nB; i++) {
      let v = (Math.random() * 3) | 0;
      let key = 'b' + v;
      if (key === lastKey) { v = (v + 1) % 3; key = 'b' + v; }
      lastKey = key;
      scatterOnTerrain(seg, clutter, makeBroadleaf(v), s * rnd(11, 42), rnd(-19, 19), amp);
    }
    // v1.8 Phase 2a: quality-scaled undergrowth (Low thins ground cover,
    // the tree canopy — the forest's identity — stays).
    for (let i = 0; i < scatterCount(5); i++) scatterOnTerrain(seg, clutter, makeFern(), s * rnd(9, 22), rnd(-19, 19), amp);
    for (let i = 0; i < scatterCount(6); i++) scatterOnTerrain(seg, clutter, makeGrassTuft(), s * rnd(8.5, 26), rnd(-19, 19), amp);
    // Grass tufts ON the dirt shoulder (x 7–10) break up the verge band.
    for (let i = 0; i < scatterCount(2); i++) scatterOnTerrain(seg, clutter, makeGrassTuft(), s * rnd(7, 10), rnd(-19, 19), amp);
    for (let i = 0; i < scatterCount(3); i++) scatterOnTerrain(seg, clutter, makeBush(pick([0x4a7a35, 0x5a8a3a, 0x3d6a2e])), s * rnd(9, 30), rnd(-19, 19), amp);
    for (let i = 0; i < scatterCount(2); i++) scatterOnTerrain(seg, clutter, makeRock(0x7a7568), s * rnd(10, 40), rnd(-19, 19), amp);
    if (Math.random() < 0.5) scatterOnTerrain(seg, clutter, makeMushrooms(), s * rnd(8.5, 16), rnd(-19, 19), amp);
  }
  // Forest floor detail tail: stumps, fallen branches, verge stones.
  if (Math.random() < 0.5) scatterOnTerrain(seg, clutter, makeStump(),
    (Math.random() < 0.5 ? -1 : 1) * rnd(9, 20), rnd(-16, 16), amp);
  if (Math.random() < 0.45) scatterOnTerrain(seg, clutter, makeFallenBranch(),
    (Math.random() < 0.5 ? -1 : 1) * rnd(8.5, 18), rnd(-16, 16), amp);
  for (const s of [-1, 1])
    for (let i = 0; i < scatterCount(2); i++)
      scatterOnTerrain(seg, clutter, makeRock(0x6e6a5e), s * rnd(7.6, 11), rnd(-19, 19), amp);
  // Fallen log with cut ends + moss (25% of segments).
  if (Math.random() < 0.25) {
    const s = Math.random() < 0.5 ? -1 : 1;
    scatterOnTerrain(seg, clutter, makeLog(), s * rnd(10, 18), rnd(-14, 14), amp, rnd(0, Math.PI));
  }
  // Reflector delineators where the trail bends through the trees.
  if (Math.random() < 0.45) for (const s of [-1, 1])
    for (let z = -16; z <= 16; z += 16)
      clutter.add(makeDelineator(0xf2f2f2), s * 6.7, roadHeightAtZ(seg.position.z + z), z);
  // Wooden fence along one verge (30%) and a trail sign (25%).
  if (Math.random() < 0.3) {
    const s = Math.random() < 0.5 ? -1 : 1;
    clutter.add(makeFenceRun(24), s * 9.5, terrainHeight(s * 9.5, seg.position.z, amp), 0);
  }
  // Phase 6 (R-42): deer graze in the clearings, off the road.
  if (Math.random() < 0.5) scatterOnTerrain(seg, clutter, makeDeer(), (Math.random() < 0.5 ? -1 : 1) * rnd(10, 20), rnd(-16, 16), amp);
  if (Math.random() < 0.25) scatterOnTerrain(seg, clutter, makeDeer(), (Math.random() < 0.5 ? -1 : 1) * rnd(12, 24), rnd(-16, 16), amp);
  addCrestSign(seg, clutter);
  clutter.build();
  if (Math.random() < 0.25) {
    const s = Math.random() < 0.5 ? -1 : 1;
    const sz = rnd(-14, 14);
    const sign = makeRoadSign(pick([['PINE TRAIL'], ['FOREST TRAIL', '2 MI'], ['DEER CROSSING']]));
    sign.position.set(s * 8.8, terrainHeight(s * 8.8, seg.position.z + sz, amp), sz);
    seg.userData.scenery.add(sign);
  }
  // Light shafts: translucent warm planes slanting through the canopy.
  if (Math.random() < 0.9) { // Redesign Phase E: was 0.75 — the canopy light is the forest's signature
    const nShafts = Math.random() < 0.45 ? 2 : 1; // was 0.3
    for (let i = 0; i < nShafts; i++) {
      const shaftMat = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffe9a0, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      shaftMat.userData.ownMat = true; // Phase I: disposed by clearScenery
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(3, 14), shaftMat);
      shaft.userData.farDetail = true; // v1.8 Phase 7: additive overdraw, invisible through far fog
      const shaftZ = rnd(-14, 14);
      shaft.position.set(rnd(-4, 4), 5 + roadHeightAtZ(seg.position.z + shaftZ), shaftZ);
      shaft.rotation.set(0.3, rnd(0, 3), 0.35);
      seg.userData.scenery.add(shaft);
    }
  }
}
const GANTRY_TEXTS = ['EXIT 12 · DOWNTOWN', 'REST AREA 1 mi', 'CITY CENTRE 2 mi', 'NORTH 45 · SOUTH 12'];
function populateHighway(seg) {
  setCityVisible(seg, false);
  displaceTerrain(seg.userData.terrain, seg.position.z, currentMap.terrain.amp);
  clearScenery(seg);
  clearClutter(seg);
  seg.userData.surface = 'asphalt';
  setPatch(seg, null);
  const amp = currentMap.terrain.amp;
  const clutter = clutterBuilder(seg);
  // Guardrails (shiny steel) + power poles + wires, both sides. The wires
  // run the full segment at the crossarm heights (6.9 / 6.2 m), so they
  // read as one continuous line from pole to pole across segments.
  for (const s of [-1, 1]) {
    clutter.addShiny(makeGuardrail(), s * 6.9, roadHeightAtZ(seg.position.z), 0);
    scatterOnTerrain(seg, clutter, makePowerPole(), s * 10.5, rnd(-10, 10), amp);
    for (const wy of [6.9, 6.2]) {
      const wireGeo = cylAt(0.02, 0.02, SEG_LEN, 0, 0, 0, 0x2a2a2a, 4);
      wireGeo.rotateX(Math.PI / 2);
      clutter.add(new THREE.Mesh(wireGeo, vertMat), s * 10.5, wy + roadHeightAtZ(seg.position.z), 0);
    }
    // Roadside trees with variation.
    const nT = 3 + ((Math.random() * 2) | 0);
    for (let i = 0; i < nT; i++) {
      scatterOnTerrain(seg, clutter, makeBroadleaf((Math.random() * 3) | 0), s * rnd(12, 30), rnd(-19, 19), amp);
    }
    if (Math.random() < 0.55) scatterOnTerrain(seg, clutter, makePine((Math.random() * 4) | 0, false), s * rnd(14, 36), rnd(-19, 19), amp);
    // v1.8 Phase 2a: verge planting outside the guardrail.
    for (let i = 0; i < scatterCount(2); i++) scatterOnTerrain(seg, clutter, makeBush(pick([0x4a7a35, 0x5a8a3a])), s * rnd(8.5, 14), rnd(-19, 19), amp);
    for (let i = 0; i < scatterCount(3); i++) scatterOnTerrain(seg, clutter, makeGrassTuft(), s * rnd(8, 16), rnd(-19, 19), amp);
    if (Math.random() < 0.7) scatterOnTerrain(seg, clutter, makeRock(0x7a7568), s * rnd(11, 34), rnd(-19, 19), amp);
  }
  // Raised cat's-eye studs on the lane lines (detail tail).
  {
    const studParts = [];
    for (const mx of [-1.75, 1.75]) for (let z = -15; z <= 15; z += 10)
      studParts.push(boxAt(0.16, 0.05, 0.22, mx, 0.025, z, 0xf2f2ea));
    clutter.add(new THREE.Mesh(merged(studParts), vertMat), 0, roadHeightAtZ(seg.position.z), 0);
  }
  if (Math.random() < 0.35) { // field hedge line
    const s = Math.random() < 0.5 ? -1 : 1;
    for (let z = -15; z <= 15; z += 5)
      scatterOnTerrain(seg, clutter, makeBush(pick([0x3d6a2e, 0x4a7a35])), s * rnd(12.5, 14), z + rnd(-1, 1), amp);
  }
  // Rocky cutting face on one side (38%): the hills the motorway was cut
  // through. Set back at |x| 19 — clear of road, guardrail and sight lines.
  if (Math.random() < 0.38) {
    const s = Math.random() < 0.5 ? -1 : 1;
    clutter.add(makeRockCutting(), s * 19, terrainHeight(s * 19, seg.position.z, amp) - 0.4, 0, s > 0 ? Math.PI : 0);
  }
  // Mile markers + delineators (motorway furniture, bakes into clutter).
  if (Math.random() < 0.6) {
    const s = Math.random() < 0.5 ? -1 : 1, mz = rnd(-16, 16);
    clutter.add(makeMileMarker(), s * 7.6, roadHeightAtZ(seg.position.z + mz), mz);
  }
  if (Math.random() < 0.5) for (const s of [-1, 1])
    for (let z = -16; z <= 16; z += 16)
      clutter.add(makeDelineator(0xf2f2f2), s * 6.55, roadHeightAtZ(seg.position.z + z), z);
  if (Math.random() < 0.35) {
    const gantry = makeGantry(pick(GANTRY_TEXTS));
    const gz = rnd(-10, 10);
    gantry.position.set(0, roadHeightAtZ(seg.position.z + gz), gz);
    seg.userData.scenery.add(gantry);
  }
  if (Math.random() < 0.25) { // overpass the car drives under (highway sign)
    const op = makeOverpass('ROUTE 45');
    const oz = rnd(-10, 10);
    op.position.set(0, roadHeightAtZ(seg.position.z + oz), oz);
    seg.userData.scenery.add(op);
  }
  if (Math.random() < 0.22) { // legible roadside direction sign
    const s = Math.random() < 0.5 ? -1 : 1;
    const sz = rnd(-14, 14);
    const sign = makeRoadSign(pick([['ROUTE 45', 'NORTH'], ['REST AREA', '1 MI'], ['HILLTOP', '2 MI'], ['EXIT 12', 'DOWNTOWN']]),
      3.0, 1.5, '#1e5c2e', '#ffffff');
    sign.position.set(s * 9.2, terrainHeight(s * 9.2, seg.position.z + sz, amp), sz);
    seg.userData.scenery.add(sign);
  }
  if (Math.random() < 0.35) { // farmhouse or barn in the fields
    const s = Math.random() < 0.5 ? -1 : 1;
    const x = s * rnd(20, 34);
    const house = makeFarmhouse(Math.random() < 0.5);
    scatterOnTerrain(seg, clutter, house, x, rnd(-14, 14), amp, rnd(0, Math.PI * 2));
    for (let i = 0; i < 2; i++) { // hay bales by the house
      const bx = x + rnd(-6, 6), bz = rnd(-14, 14);
      clutter.add(makeHayBale(), bx, terrainHeight(bx, seg.position.z + bz, amp) + 0.7, bz);
    }
  }
  if (Math.random() < 0.45) { // ploughed field with crop rows, following the terrain (Redesign Phase E: was 0.4)
    const s = Math.random() < 0.5 ? -1 : 1;
    const x = s * rnd(22, 38), z = rnd(-12, 12);
    const [base, row] = pick([['#8a6a3a', '#5a4020'], ['#6a8a3a', '#4a6a2a'], ['#a88a4a', '#8a6a30']]);
    const field = new THREE.Mesh(new THREE.PlaneGeometry(20, 24),
      _ownMat(new THREE.MeshStandardMaterial({ map: fieldTex(base, row), roughness: 1 })));
    field.rotation.x = -Math.PI / 2 + Math.atan(roadSlopeAtZ(seg.position.z + z)); // Task C: lie along the hill
    field.position.set(x, terrainHeight(x, seg.position.z + z, amp) + 0.08, z);
    field.receiveShadow = true;
    seg.userData.scenery.add(field);
    for (let i = 0; i < 3; i++) { // hay bales in the field
      const bx = x + rnd(-8, 8), bz = z + rnd(-9, 9);
      clutter.add(makeHayBale(), bx, terrainHeight(bx, seg.position.z + bz, amp) + 0.7, bz);
    }
  }
  addCrestSign(seg, clutter);
  clutter.build();
  // Phase 6 (R-42): festival banners span the highway on some segments.
  if (Math.random() < 0.3) { const b = makeBanner(pick(['APEX GRAND TOUR', 'HIGHWAY FESTIVAL'])); const bz = rnd(-12, 12); b.position.set(0, roadHeightAtZ(seg.position.z + bz), bz); seg.userData.scenery.add(b); }
}
// Task F distance culling: a segment whose nearest edge is beyond the
// fog far plane is 100% fog colour — hiding it is invisible and saves
// every draw call in it (city/forest fog far 340 hides ~2 segments;
// weather fog that closes in hides more, and they reappear inside the
// fog as it clears, so there is never a visible pop). The blade glow
// sprite additionally culls beyond 210 m (a soft halo that far away
// is sub-pixel through the fog).
let _segVisZ = -1e9, _segVisFog = -1e9;
function updateSegmentVisibility(force = false) {
  // v1.9.2: this scanned every segment's clutter/scenery children every
  // frame. Visibility only changes as segments scroll past the fog
  // limit, so 4 m / 3 m-fog granularity is invisible and far cheaper.
  // populateSegment() forces it (a recycled segment teleports). Keyed
  // to a segment's z, not G.distance: populateSegment runs during boot
  // before G exists.
  const scrollZ = segments.length ? segments[0].position.z : 0;
  if (!force && Math.abs(scrollZ - _segVisZ) < 4 &&
      Math.abs(scene.fog.far - _segVisFog) < 3) return;
  _segVisZ = scrollZ; _segVisFog = scene.fog.far;
  // v1.9.1: clutter follows the segment limit; hill maps get a
  // +60 m margin (nearest edge 40 m past 100% fog) because downhill
  // sight-lines silhouette the far piece against the sky. Before,
  // far-detail clutter hid at 80% of fog range — measured popping
  // in/out at only 58-76% fog on Desert/Forest, exactly Waleed's
  // downhill "piece of road shows, then suddenly disappears".
  // Flat City keeps the old limit (no sight-line, saves ~40 calls).
  const limit = -(scene.fog.far + (currentMap.terrain.amp > 0 ? SEG_LEN * 1.5 : SEG_LEN / 2));
  // v1.11 pop-free far LOD (replaces the disabled v1.8 whole-clutter
  // hide that popped at 58-76% fog downhill, v1.9.1): only the small-
  // detail tail of each merged clutter mesh drops, beyond ~72% of the
  // fog range (segment centre; nearest detail is then ~65% fogged and
  // a few px tall), via drawRange — silhouette clutter, road, terrain
  // and buildings keep the v1.9.1 segment limit above, so nothing with
  // a readable outline ever pops. Neon/sign/crosswalk meshes drop
  // beyond ~88% fog. Weather fog only shrinks fog.far, which pulls
  // both limits inside the fog, never outside it.
  const fogSpan = Math.max(1, scene.fog.far - scene.fog.near);
  const detailLimit = -(scene.fog.near + fogSpan * 0.72 + SEG_LEN / 2);
  const farLimit = -(scene.fog.near + fogSpan * 0.88 + SEG_LEN / 2);
  for (const seg of segments) {
    const v = seg.position.z > limit;
    if (seg.visible !== v) seg.visible = v;
    const detail = seg.position.z > detailLimit;
    const far = seg.position.z > farLimit;
    for (const m of seg.userData.clutter || []) {
      if (m.userData.lodDetailStart !== undefined && m.userData.lodOn !== detail) {
        m.userData.lodOn = detail;
        m.geometry.setDrawRange(0, detail ? m.userData.lodFull : m.userData.lodDetailStart);
      }
    }
    for (const m of seg.userData.cityProps || []) {
      if (m.userData.lodDetailStart !== undefined && m.userData.lodOn !== detail) {
        m.userData.lodOn = detail;
        m.geometry.setDrawRange(0, detail ? m.userData.lodFull : m.userData.lodDetailStart);
      }
      if (m.userData.lodFar) m.visible = currentMap.id === 'city' && far;
    }
    if (seg.userData.neonMesh && currentMap.id === 'city') seg.userData.neonMesh.visible = far;
    for (const m of seg.userData.scenery.children) {
      if (m.userData.farDetail && m.visible !== detail) m.visible = detail;
    }
    if (seg.userData.bladeGlow && currentMap.id === 'city') {
      seg.userData.bladeGlow.visible = !!seg.userData.blade.userData.shown &&
        seg.position.z > -210 && seg.position.z < 40;
    }
  }
}
function populateSegment(seg, randomize) {
  // v1.8 Phase 2a: shift this segment's road texture by a whole number of
  // 5 m dash cycles (128/1024 of the strip). Markings stay continuous
  // across segment seams; patches/cracks/drift land elsewhere each
  // segment, killing the visible 40 m texture repeat.
  {
    const uv = seg.userData.road.geometry.attributes.uv;
    const pos = seg.userData.road.geometry.attributes.position;
    const shift = ((Math.random() * 8) | 0) * 0.125;
    // base v from local z (bendSegment only moves y): v = (20 - z) / 40
    for (let i = 0; i < uv.count; i++) uv.setY(i, (20 - pos.getZ(i)) / SEG_LEN + shift);
    uv.needsUpdate = true;
  }
  // Task F: city terrain is flat and sits UNDER the far-ground plane
  // (amp 0, y -0.06 vs farGround -0.05) — it was never visible in the
  // city, only drawn. Other maps keep their displaced terrain.
  seg.userData.terrain.visible = currentMap.id !== 'city';
  seg.userData.contactBlobs = []; // v1.11 rebuilt by the populate* call below
  if (currentMap.id === 'desert') populateDesert(seg);
  else if (currentMap.id === 'snow') populateSnow(seg);
  else if (currentMap.id === 'forest') populateForest(seg);
  else if (currentMap.id === 'highway') populateHighway(seg);
  else populateCity(seg);
  bendSegment(seg); // Task C: drape road/shoulders/curbs/patch over the hill
  updateSegmentVisibility(true); // v1.9.2: recycled segment teleports — never throttle this
}
for (let i = 0; i < SEG_COUNT; i++) {
  const seg = makeSegment();
  seg.position.z = 40 - i * SEG_LEN;
  populateSegment(seg, true);
  segments.push(seg);
}
// Task F instanced city dressing: all palms (24) and lamps (12) in
// 6 draw calls total instead of ~96. Matrices sync from the segment
// data groups each frame (preallocated temps, no allocation); fog-
// culled segments get zero-scale instances. City only.
const palmFrondInst = new THREE.InstancedMesh(frondGeo, frondMat, SEG_COUNT * 2);
const palmTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, SEG_COUNT * 2);
const lampFrameInst = new THREE.InstancedMesh(lampFrameGeo, poleMat, SEG_COUNT * 2);
const lampBulbInst = new THREE.InstancedMesh(lampBulbGeo, bulbMat, SEG_COUNT * 2);
const lampPoolInst = new THREE.InstancedMesh(lampPoolGeo, poolMat, SEG_COUNT * 2);
const lampGlowInst = new THREE.InstancedMesh(lampGlowGeo, lampGlowMat, SEG_COUNT * 2);
for (const im of [palmFrondInst, palmTrunkInst, lampFrameInst, lampBulbInst, lampPoolInst, lampGlowInst]) {
  im.frustumCulled = false;
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(im);
}
palmFrondInst.castShadow = true;
palmTrunkInst.castShadow = true;
lampFrameInst.castShadow = true;
const _im = new THREE.Matrix4(), _im2 = new THREE.Matrix4();
const _iq = new THREE.Quaternion(), _ie = new THREE.Euler();
const _ip = new THREE.Vector3(), _is = new THREE.Vector3();
function syncCityInstances() {
  const city = currentMap.id === 'city';
  palmFrondInst.visible = palmTrunkInst.visible = lampFrameInst.visible =
    lampBulbInst.visible = lampPoolInst.visible = lampGlowInst.visible = city;
  if (!city) return;
  let pi = 0;
  for (let i = 0; i < SEG_COUNT; i++) {
    const seg = segments[i];
    const shown = seg.visible;
    for (const palm of seg.userData.palms) {
      if (shown && palm.visible) {
        _ie.set(palm.rotation.x, palm.rotation.y, palm.rotation.z);
        _iq.setFromEuler(_ie);
        _ip.set(palm.position.x, palm.position.y, seg.position.z + palm.position.z);
        _im.compose(_ip, _iq, palm.scale);
        palmTrunkInst.setMatrixAt(pi, _im);
        _im2.makeTranslation(0.95, 8.45, 0); // crown follows the trunk lean (v1.8 Phase 2b)
        _im.multiply(_im2);
        palmFrondInst.setMatrixAt(pi, _im);
      } else {
        _im.makeScale(0, 0, 0);
        palmTrunkInst.setMatrixAt(pi, _im);
        palmFrondInst.setMatrixAt(pi, _im);
      }
      pi++;
    }
    for (let li = 0; li < 2; li++) {
      const lamp = seg.userData.lamps[li];
      const idx = i * 2 + li;
      const lz = seg.position.z + lamp.position.z;
      if (shown && lamp.visible) {
        const dir = Math.cos(lamp.rotation.y); // arm points roadward: +1 left, -1 right
        _ie.set(0, lamp.rotation.y, 0); _iq.setFromEuler(_ie);
        _is.set(1, 1, 1);
        _ip.set(lamp.position.x, lamp.position.y, lz);
        _im.compose(_ip, _iq, _is);
        lampFrameInst.setMatrixAt(idx, _im);
        _ip.set(lamp.position.x + dir * 1.55, lamp.position.y + 5.96, lz);
        _im.compose(_ip, _iq, _is);
        lampBulbInst.setMatrixAt(idx, _im);
        // v1.8 Phase 2b: elliptical pool stretched along the road
        _ie.set(-Math.PI / 2, 0, 0); _iq.setFromEuler(_ie);
        _is.set(1.05, 1.55, 1);
        _ip.set(lamp.position.x + dir * 1.6, lamp.position.y + 0.03, lz);
        _im.compose(_ip, _iq, _is);
        lampPoolInst.setMatrixAt(idx, _im);
        // Glow billboards toward the camera like the old sprite did.
        _is.set(1, 1, 1);
        _ip.set(lamp.position.x + dir * 1.55, lamp.position.y + 5.96, lz);
        _im.compose(_ip, camera.quaternion, _is);
        lampGlowInst.setMatrixAt(idx, _im);
      } else {
        _im.makeScale(0, 0, 0);
        lampFrameInst.setMatrixAt(idx, _im);
        lampBulbInst.setMatrixAt(idx, _im);
        lampPoolInst.setMatrixAt(idx, _im);
        lampGlowInst.setMatrixAt(idx, _im);
      }
    }
  }
  palmFrondInst.instanceMatrix.needsUpdate = true;
  palmTrunkInst.instanceMatrix.needsUpdate = true;
  lampFrameInst.instanceMatrix.needsUpdate = true;
  lampBulbInst.instanceMatrix.needsUpdate = true;
  lampPoolInst.instanceMatrix.needsUpdate = true;
  lampGlowInst.instanceMatrix.needsUpdate = true;
}
syncCityInstances();

// ================= COINS =================
const coinGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.06, 20);
coinGeo.rotateX(Math.PI / 2);
const coinMat = new THREE.MeshStandardMaterial({ color: 0xffc93c, metalness: 0.9, roughness: 0.22, emissive: 0x664400, emissiveIntensity: 0.55, envMapIntensity: 1.0 });
const coins = [];
for (let i = 0; i < 28; i++) {
  // Task F: coin entries are data dummies; one InstancedMesh draws
  // all 28 (was one mesh/draw call per active coin).
  const c = new THREE.Object3D();
  c.visible = false;
  coins.push({ mesh: c, active: false });
}
const coinInst = new THREE.InstancedMesh(coinGeo, coinMat, coins.length);
coinInst.frustumCulled = false;
coinInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(coinInst);
function syncCoins() {
  for (let i = 0; i < coins.length; i++) {
    const c = coins[i];
    if (c.active && c.mesh.visible) {
      _ie.set(0, c.mesh.rotation.y, 0); _iq.setFromEuler(_ie);
      _is.set(1, 1, 1);
      _im.compose(c.mesh.position, _iq, _is);
    } else _im.makeScale(0, 0, 0);
    coinInst.setMatrixAt(i, _im);
  }
  coinInst.instanceMatrix.needsUpdate = true;
}
syncCoins();
let coinSpawnDist = 40;
// Phase 5: road power-up pool (R-15) — 6 reusable meshes, type set at spawn.
const powerups = [];
{
  const puGeo = new THREE.SphereGeometry(0.45, 12, 10);
  const PU_COLORS = { shield: 0x35d0ff, magnet: 0xff5d8f, x2: 0xffc400, slowmo: 0xb78cff, ghost: 0xf4f6ff, repair: 0xff9f1a };
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x35d0ff, emissive: 0x35d0ff, emissiveIntensity: 0.9, roughness: 0.3 });
    const m = new THREE.Mesh(puGeo, mat); m.visible = false; scene.add(m);
    powerups.push({ mesh: m, active: false, type: 'shield', color: PU_COLORS });
  }
}
let powerupSpawnDist = 120;
// Phase F: speed boost pads + bonus gates — pooled road features, like
// coins/power-ups. A pad is a flat glowing strip (no collision, drive
// over it for a speed kick); a gate is a gold frame across ONE lane
// (posts at the lane edges, no collision — missing it costs nothing, so
// it can never block a lane or break fairness).
const boostPads = [];
{
  const padGeo = new THREE.PlaneGeometry(3, 7);
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x35d0ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
    const m = new THREE.Mesh(padGeo, mat); m.rotation.x = -Math.PI / 2; m.position.y = 0.05; m.visible = false; scene.add(m);
    boostPads.push({ mesh: m, active: false, lane: 0 });
  }
}
const bonusGates = [];
{
  const postMat = new THREE.MeshStandardMaterial({ color: 0xffc400, emissive: 0xffc400, emissiveIntensity: 0.7, roughness: 0.4 });
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group();
    for (const sd of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3, 0.3), postMat); post.position.set(sd * 1.9, 1.5, 0); g.add(post); }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.5, 0.3), postMat); bar.position.set(0, 3, 0); g.add(bar);
    g.visible = false; scene.add(g);
    bonusGates.push({ mesh: g, active: false, lane: 0 });
  }
}
let padSpawnDist = 300, gateSpawnDist = 500;
const BOOST = { active: 0 }; // seconds of boost-pad speed kick remaining
function spawnBoostPad(z) {
  const slot = boostPads.find(p => !p.active); if (!slot) return;
  const lane = pick(LANES); slot.lane = lane; slot.active = true;
  slot.mesh.position.set(lane, roadHeightAtZ(z) + 0.05, z); slot.mesh.visible = true;
}
function spawnBonusGate(z) {
  const slot = bonusGates.find(g => !g.active); if (!slot) return;
  const lane = pick(LANES); slot.lane = lane; slot.active = true;
  slot.mesh.position.set(lane, roadHeightAtZ(z), z); slot.mesh.visible = true;
}
function spawnPowerup(z) {
  const slot = powerups.find(p => !p.active); if (!slot) return;
  const types = ['shield', 'shield', 'magnet', 'x2', 'slowmo', 'ghost', 'repair']; // shield weighted (revive); repair is rare
  const type = types[Math.floor(Math.random() * types.length)];
  slot.type = type; slot.active = true;
  const c = slot.color[type];
  slot.mesh.material.color.set(c); slot.mesh.material.emissive.set(c);
  slot.mesh.position.set(pick(LANES), roadHeightAtZ(z) + 0.8, z); slot.mesh.visible = true;
}
function spawnCoinPattern(z) {
  const lane = pick(LANES);
  const kind = Math.random();
  let n = 0;
  for (const c of coins) {
    if (c.active) continue;
    if (kind < 0.6) { // straight line of 5 in one lane (Task C: trail follows the slope)
      c.mesh.position.set(lane, roadHeightAtZ(z - n * 3.2) + 0.55, z - n * 3.2);
    } else { // zig-zag across lanes
      c.mesh.position.set(LANES[n % 3], roadHeightAtZ(z - n * 3.4) + 0.55, z - n * 3.4);
    }
    c.arcY = 0;
    c.mesh.visible = true; c.active = true;
    if (++n >= 5) break;
  }
}


// ================= TASK H EXTRAS (v1.7.0) =================
// Pooled, procedural, map-specific roadside life. Every feature is ONE
// pre-built group (1-2 merged meshes) reused forever — no per-frame
// allocation, no new assets, nothing to precache. Spawned by run
// distance on their own map only; Low quality hides the aurora and the
// plough spray and caps tumbleweeds at one. Kid-safe by construction:
// ramps give a gentle visual hop (physics untouched, car stays glued
// to the hill profile), tumbleweeds only rustle and slow you a touch,
// logs sit on the shoulder, and the deer never enters the road.
const EXTRAS = {
  next: { oasis: 300, ramp: 650, weed: 450, log: 350, bridge: 850, deer: 550 },
  counts: { oasis: 0, ramp: 0, weed: 0, log: 0, bridge: 0, deer: 0, plough: 0, weedBumps: 0, deerHonks: 0, jumps: 0 },
  air: { t: 1, dur: 1, h: 0 }, // t>=dur = grounded
  mistStreakM: 0, mistHardBrakes: 0, prevRoadY: null,
  dnOffset: 0, dnHoldTod: null, dnHoldUntil: -1, dnAutoLights: false, dnLightsManualOff: false,
  auroraForce: false,
};
function extrasLow() { return effectiveQuality() === 'low'; }
function spawnCoinArc(lane, z, n = 6, peak = 1.5, step = 4) {
  let placed = 0;
  for (const c of coins) {
    if (c.active) continue;
    const f = n > 1 ? placed / (n - 1) : 0;
    c.mesh.position.set(lane, roadHeightAtZ(z - placed * step) + 0.55, z - placed * step);
    c.arcY = Math.sin(f * Math.PI) * peak; // read by the coin update loop
    c.mesh.visible = true; c.active = true;
    if (++placed >= n) break;
  }
  return placed;
}
function spawnCoinTrail(lane, z, n = 5, step = 4) {
  let placed = 0;
  for (const c of coins) {
    if (c.active) continue;
    c.mesh.position.set(lane, roadHeightAtZ(z - placed * step) + 0.55, z - placed * step);
    c.arcY = 0;
    c.mesh.visible = true; c.active = true;
    if (++placed >= n) break;
  }
  return placed;
}
// --- Desert: sand ramp (visual wedge + gentle hop + coin arc) ---
const rampState = { active: false, lane: 3.5, z: 0, prevZ: 0, launched: false };
const rampGroup = (() => {
  const parts = [];
  // Stepped wedge: three sand slabs rising toward -Z, striped lip.
  parts.push(boxAt(3.2, 0.35, 7.5, 0, 0.18, 0, 0xd9a86c));
  parts.push(boxAt(3.2, 0.7, 5.0, 0, 0.35, -1.2, 0xe2b878));
  parts.push(boxAt(3.2, 1.05, 2.6, 0, 0.52, -2.4, 0xecc284));
  const lip = new THREE.BoxGeometry(3.3, 0.16, 0.5);
  lip.rotateX(-0.5); lip.translate(0, 1.12, -3.6);
  parts.push(paint(lip, 0xff8c42));
  for (const s of [-1, 1]) { // marker flags
    parts.push(cylAt(0.04, 0.04, 1.6, s * 1.8, 0.8, 3.4, 0x8a6a3a, 5));
    parts.push(boxAt(0.55, 0.35, 0.05, s * 1.55, 1.45, 3.4, 0xff5d8f));
  }
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true; m.receiveShadow = true;
  const g = new THREE.Group(); g.add(m); g.visible = false; scene.add(g);
  return g;
})();
function spawnRamp(z = -300, lane = null) {
  if (rampState.active) return false;
  const ln = lane !== null ? lane : pick([-3.5, 3.5]);
  // Never dress a lane a traffic car is about to drive through.
  if (trafficPool.some(t => t.active && Math.abs(t.group.position.x - ln) < 1.5 && Math.abs(t.z - z) < 45)) return false;
  rampState.active = true; rampState.lane = ln; rampState.z = z; rampState.prevZ = z; rampState.launched = false;
  rampGroup.position.set(ln, roadHeightAtZ(z), z);
  rampGroup.visible = true;
  spawnCoinArc(ln, z + 8, 6, 1.7, 4.5);
  EXTRAS.counts.ramp++;
  return true;
}
// --- Desert: oasis (palms + pond roadside, coin trail on the near lane) ---
const oasisState = { active: false, side: 1, z: 0 };
const oasisGroup = (() => {
  const parts = [];
  const palm = (x, z, h, lean) => {
    const trunk = new THREE.CylinderGeometry(0.14, 0.24, h, 6);
    trunk.rotateZ(lean); trunk.translate(x, h / 2, z);
    parts.push(paint(trunk, 0x8a6a42));
    const tx = x - Math.sin(lean) * h * 0.9;
    for (let i = 0; i < 9; i++) { // long thin drooping blades
      const frond = new THREE.ConeGeometry(0.15, 3.6, 5);
      frond.scale(1, 1, 0.22);
      paintGradient(frond, -1.8, 1.8, 0x265c28, i % 2 ? 0x4c9c42 : 0x3d8a3a, 0.1);
      frond.translate(0, 1.55, 0);
      frond.rotateZ(1.14 + rnd(-0.16, 0.2)); frond.rotateY(i * Math.PI / 4.5 + rnd(-0.15, 0.15));
      frond.translate(tx, h + 0.3, z);
      parts.push(frond);
    }
    for (let i = 0; i < 5; i++) { // upright spear leaves
      const frond = new THREE.ConeGeometry(0.12, 2.2, 5);
      frond.scale(1, 1, 0.22);
      paintGradient(frond, -1.1, 1.1, 0x2a6c34, 0x5cae4c, 0.1);
      frond.translate(0, 0.95, 0);
      frond.rotateZ(0.55 + rnd(-0.1, 0.1)); frond.rotateY(i * Math.PI / 2.5 + 0.4);
      frond.translate(tx, h + 0.45, z);
      parts.push(frond);
    }
    parts.push(sphAt(0.22, tx, h - 0.15, z, 0x6a4a2a));
  };
  palm(-2.6, -1.5, 5.2, 0.14); palm(2.4, 1.8, 4.4, -0.18); palm(0.4, -3.6, 6.0, 0.06);
  const bank = new THREE.TorusGeometry(3.25, 0.42, 6, 18); // damp sand rim
  bank.rotateX(Math.PI / 2); bank.scale(1, 0.72, 0.45);
  paintGradient(bank, -0.2, 0.2, 0xa87c48, 0xd9b47c, 0.08);
  bank.translate(0, 0.02, 0);
  parts.push(bank);
  for (let i = 0; i < 9; i++) { // reeds + rocks around the pond
    const a = i / 9 * Math.PI * 2;
    const rx = Math.cos(a) * 3.5, rz = Math.sin(a) * 2.6;
    parts.push(limbAt(rx, 0, rz, rx + rnd(-0.25, 0.25), rnd(0.9, 1.4), rz + rnd(-0.25, 0.25), 0.035, 0.014, 0x4a8a3a));
    parts.push(clusterAt(0.16, rx, 0.72, rz, 0x2c6a2e, 0x5ca848, 0.6, 1.8, 0.6, i * 5));
    parts.push(clusterAt(rnd(0.3, 0.5), Math.cos(a + 0.4) * 4.1, 0.16, Math.sin(a + 0.4) * 3.1,
      0x7a6a52, 0xa8987c, 1.2, 0.62, 1, i * 7));
  }
  const grove = new THREE.Mesh(merged(parts), vertMat);
  grove.castShadow = true;
  const pondGeo = new THREE.CircleGeometry(3.1, 20);
  pondGeo.rotateX(-Math.PI / 2); pondGeo.scale(1, 1, 0.72);
  const pond = new THREE.Mesh(pondGeo, new THREE.MeshStandardMaterial({
    color: 0x2e9ac8, roughness: 0.08, metalness: 0.25, envMapIntensity: 1.4,
    emissive: 0x0a3a52, emissiveIntensity: 0.5 }));
  pond.position.y = 0.06; pond.receiveShadow = true;
  const g = new THREE.Group(); g.add(grove, pond); g.visible = false; scene.add(g);
  return g;
})();
function spawnOasis(z = -300, side = null) {
  if (oasisState.active) return false;
  const sd = side !== null ? side : (Math.random() < 0.5 ? -1 : 1);
  oasisState.active = true; oasisState.side = sd; oasisState.z = z;
  oasisGroup.position.set(sd * 14.5, roadHeightAtZ(z), z);
  oasisGroup.scale.setScalar(1.35);
  oasisGroup.visible = true;
  spawnCoinTrail(sd * 3.5, z + 10, 5, 4.5); // reward the lane nearest the water
  EXTRAS.counts.oasis++;
  return true;
}
// --- Desert: tumbleweeds (soft, pooled, one crossing at a time) ---
const weedMat = new THREE.MeshStandardMaterial({ color: 0xb98a4e, roughness: 1, wireframe: true });
const weeds = [];
for (let i = 0; i < 3; i++) {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.48, 1), weedMat);
  m.visible = false; scene.add(m);
  weeds.push({ mesh: m, active: false, x: 0, z: 0, vx: 0, bumped: false, hop: 0 });
}
function spawnTumbleweed(z = -170, fromSide = null, vx = null) {
  const cap = extrasLow() ? 1 : 2;
  let weedActive = 0; for (const w of weeds) if (w.active) weedActive++;
  if (weedActive >= cap) return false;
  const w = weeds.find(v => !v.active);
  if (!w) return false;
  const sd = fromSide !== null ? fromSide : (Math.random() < 0.5 ? -1 : 1);
  w.active = true; w.bumped = false; w.hop = 0;
  w.x = sd * 9.5; w.z = z; w.vx = vx !== null ? vx : -sd * rnd(1.8, 2.6);
  w.mesh.position.set(w.x, roadHeightAtZ(z) + 0.48, z);
  w.mesh.visible = true;
  EXTRAS.counts.weed++;
  return true;
}
// --- Forest: fallen-log slalom (shoulder logs, centre always free) ---
const logState = { active: false, z: 0 };
const logGroup = (() => {
  const parts = [];
  const log = (x, z, ry) => {
    const g = new THREE.CylinderGeometry(0.34, 0.4, 3.4, 8);
    g.rotateZ(Math.PI / 2); g.rotateY(ry); g.translate(x, 0.36, z);
    parts.push(paint(g, 0x5a4632));
    const cap = new THREE.CylinderGeometry(0.3, 0.3, 0.08, 8);
    cap.rotateZ(Math.PI / 2); cap.rotateY(ry);
    cap.translate(x + Math.cos(ry) * 1.72, 0.36, z - Math.sin(ry) * 1.72);
    parts.push(paint(cap, 0xc9a06a)); // pale cut end
    parts.push(sphAt(0.16, x - 0.6, 0.72, z + 0.3, 0xd23c3c, 1, 0.6, 1)); // toadstool
    parts.push(cylAt(0.3, 0.38, 0.5, x + (x > 0 ? 1.6 : -1.6), 0.25, z - 2.2, 0x6a5238, 8)); // stump
  };
  log(-6.4, 14, 0.25); log(6.4, 0, -0.25); log(-6.4, -14, 0.2);
  const m = new THREE.Mesh(merged(parts), vertMat);
  m.castShadow = true; m.receiveShadow = true;
  const g = new THREE.Group(); g.add(m); g.visible = false; scene.add(g);
  return g;
})();
function spawnLogSlalom(z = -300) {
  if (logState.active) return false;
  logState.active = true; logState.z = z;
  logGroup.position.set(0, roadHeightAtZ(z), z);
  logGroup.visible = true;
  // Coin zig-zag threads the slalom (outer -> centre -> outer).
  const lanes = [3.5, 0, -3.5, 0, 3.5];
  let placed = 0;
  for (const c of coins) {
    if (c.active) continue;
    const cz = z + 14 - placed * 7;
    c.mesh.position.set(lanes[placed], roadHeightAtZ(cz) + 0.55, cz);
    c.arcY = 0; c.mesh.visible = true; c.active = true;
    if (++placed >= lanes.length) break;
  }
  EXTRAS.counts.log++;
  return true;
}
// --- Forest: wooden bridge over a stream (rails + water at the sides;
// the road itself is unchanged, so hills/physics never notice) ---
const bridgeState = { active: false, z: 0 };
const bridgeGroup = (() => {
  const parts = [];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) parts.push(boxAt(0.22, 1.15, 0.22, s * 6.5, 0.58, -12 + i * 6, 0x6a4a2a));
    parts.push(boxAt(0.18, 0.16, 26, s * 6.5, 1.18, 0, 0x8a6238)); // top rail
    parts.push(boxAt(0.14, 0.12, 26, s * 6.5, 0.68, 0, 0x7a5630)); // mid rail
    parts.push(boxAt(1.1, 0.18, 26, s * 6.35, 0.09, 0, 0x9a7444)); // deck edge
    for (let i = 0; i < 6; i++) parts.push(boxAt(1.14, 0.2, 0.3, s * 6.35, 0.1, -11 + i * 4.4, 0x6a4a2a)); // plank seams
  }
  for (const s of [-1, 1]) { // stream banks: rocks + reeds at the water edge
    for (let i = 0; i < 7; i++) {
      const bx = s * rnd(7.5, 12), bz = rnd(-7, 7), br = rnd(0.3, 0.7);
      parts.push(clusterAt(br, bx, br * 0.3 - 0.1, bz, 0x55504a, 0x8a8478, 1.2, 0.7, 1, i * 7 + s));
      parts.push(limbAt(bx, -0.1, bz + 0.5, bx + rnd(-0.2, 0.2), rnd(0.8, 1.3), bz + rnd(0.3, 0.7), 0.03, 0.012, 0x4a7a3a));
      parts.push(clusterAt(0.22, bx, 0.55, bz + 0.55, 0x2c5424, 0x5c9440, 1, 1.1, 1, i * 3 + s));
    }
  }
  const wood = new THREE.Mesh(merged(parts), vertMat);
  wood.castShadow = true; wood.receiveShadow = true;
  const waterParts = [];
  for (const s of [-1, 1]) {
    const p = new THREE.PlaneGeometry(28, 15);
    p.rotateX(-Math.PI / 2); p.translate(s * 20, -0.12, 0);
    waterParts.push(paint(p, 0x2a6ea8));
    for (let i = 0; i < 5; i++) { // foam streaks drifting with the current
      const f = new THREE.PlaneGeometry(rnd(2.5, 5), 0.22);
      f.rotateX(-Math.PI / 2);
      f.translate(s * rnd(9, 26), -0.09, rnd(-6, 6));
      waterParts.push(paint(f, 0xcfe4f2));
    }
  }
  const water = new THREE.Mesh(merged(waterParts),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0.3, envMapIntensity: 1.2, emissive: 0x0a2e44, emissiveIntensity: 0.6 }));
  const g = new THREE.Group(); g.add(wood, water); g.visible = false; scene.add(g);
  return g;
})();
function spawnBridge(z = -320) {
  if (bridgeState.active) return false;
  bridgeState.active = true; bridgeState.z = z;
  bridgeGroup.position.set(0, roadHeightAtZ(z), z);
  bridgeGroup.visible = true;
  EXTRAS.counts.bridge++;
  return true;
}
// --- Forest: deer crossing (roadside only; honk = happy hop away) ---
const deerState = { active: false, side: 1, z: 0, fled: false, fleeT: 0, warned: false };
const deerGroup = (() => {
  const g = new THREE.Group();
  const deer = makeDeer();
  deer.name = 'extras-deer';
  const sign = makeRoadSign(['DEER', 'CROSSING'], 2.4, 1.2, '#ffc21c', '#222222');
  sign.position.set(0, 0, 26); // warning sign nearer the player than the deer
  g.add(deer, sign); g.visible = false; scene.add(g);
  return g;
})();
function spawnDeer(z = -170, side = null) {
  if (deerState.active) return false;
  const sd = side !== null ? side : (Math.random() < 0.5 ? -1 : 1);
  deerState.active = true; deerState.side = sd; deerState.z = z;
  deerState.fled = false; deerState.fleeT = 0; deerState.warned = false;
  const deer = deerGroup.children[0];
  deer.position.set(sd * 8.6, 0, 0);
  deer.rotation.set(0, sd > 0 ? -0.7 : 0.7, 0);
  deerGroup.children[1].position.x = sd * 7.7;
  deerGroup.position.set(0, roadHeightAtZ(z), z);
  deerGroup.visible = true;
  EXTRAS.counts.deer++;
  return true;
}
function extrasHonk() {
  if (!deerState.active || deerState.fled) return false;
  if (deerState.z < -110 || deerState.z > 5) return false;
  deerState.fled = true; deerState.fleeT = 0;
  EXTRAS.counts.deerHonks++;
  popup(t('extra.deerThanks'), true);
  showCaption(t('extra.deerThanks'));
  return true;
}
// --- Snow: aurora ribbons (one additive canvas-texture plane) ---
const auroraMat = new THREE.MeshBasicMaterial({
  map: canvasTex(512, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let band = 0; band < 3; band++) {
      const grad = g.createLinearGradient(0, band * 26, 0, band * 26 + 74);
      const cols = [['rgba(60,255,170,0)', 'rgba(60,255,170,.55)', 'rgba(60,200,255,0)'],
        ['rgba(120,255,200,0)', 'rgba(120,255,200,.35)', 'rgba(180,120,255,0)'],
        ['rgba(80,220,255,0)', 'rgba(80,220,255,.28)', 'rgba(80,220,255,0)']][band];
      grad.addColorStop(0, cols[0]); grad.addColorStop(0.45, cols[1]); grad.addColorStop(1, cols[2]);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(0, 44 + band * 22);
      for (let x = 0; x <= w; x += 16) g.lineTo(x, 44 + band * 22 + Math.sin(x * 0.014 + band * 1.7) * 17);
      for (let x = w; x >= 0; x -= 16) g.lineTo(x, 104 + band * 8 + Math.sin(x * 0.014 + band * 1.7) * 17);
      g.closePath(); g.fill();
    }
  }),
  transparent: true, opacity: 0, depthWrite: false, fog: false,
  blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
const auroraMesh = new THREE.Mesh(new THREE.PlaneGeometry(760, 190), auroraMat);
auroraMesh.position.set(0, 165, -430);
auroraMesh.visible = false; auroraMesh.frustumCulled = false;
scene.add(auroraMesh);
// --- Snow: plough blade (shared geometry, attached per traffic slot) ---
const ploughBladeGeo = (() => {
  const parts = [];
  const blade = new THREE.BoxGeometry(2.7, 0.95, 0.14);
  blade.rotateY(0.5); blade.rotateX(-0.18); blade.translate(0, 0.55, 0);
  parts.push(paint(blade, 0xff7a1c));
  const edge = new THREE.BoxGeometry(2.7, 0.16, 0.16);
  edge.rotateY(0.5); edge.translate(0, 0.12, 0.05);
  parts.push(paint(edge, 0x333a44));
  for (const s of [-1, 1]) parts.push(boxAt(0.12, 0.12, 0.9, s * 0.6, 0.45, 0.5, 0x555f6a));
  parts.push(boxAt(0.5, 0.22, 0.22, 0, 1.35, 0.75, 0xffc21c)); // beacon block
  return merged(parts);
})();
function attachPlough(slot) {
  if (!slot._ploughBlade) {
    slot._ploughBlade = new THREE.Mesh(ploughBladeGeo, vertMat);
    slot._ploughBlade.castShadow = true;
  }
  slot._ploughBlade.position.set(0, 0, -(slot.halfLen + 0.55));
  slot.group.add(slot._ploughBlade);
  EXTRAS.counts.plough++;
}
function extrasAirY() {
  const a = EXTRAS.air;
  if (a.t >= a.dur) return 0;
  const f = a.t / a.dur;
  const scale = save.settings.camera === 'cockpit' ? 0.4 : 1; // dash stays readable
  return Math.sin(f * Math.PI) * a.h * scale;
}
function extrasAirPitch() {
  const a = EXTRAS.air;
  if (a.t >= a.dur) return 0;
  return -Math.sin((a.t / a.dur) * Math.PI) * 0.10; // nose up, then level
}
function clearExtras() {
  rampState.active = false; rampGroup.visible = false;
  oasisState.active = false; oasisGroup.visible = false;
  logState.active = false; logGroup.visible = false;
  bridgeState.active = false; bridgeGroup.visible = false;
  deerState.active = false; deerGroup.visible = false;
  for (const w of weeds) { w.active = false; w.mesh.visible = false; }
  EXTRAS.air.t = EXTRAS.air.dur;
  EXTRAS.auroraForce = false;
  auroraMesh.visible = false;
}
function resetExtrasForRun() {
  clearExtras();
  EXTRAS.next = { oasis: 300, ramp: 650, weed: 450, log: 350, bridge: 850, deer: 550 };
  EXTRAS.mistStreakM = 0; EXTRAS.prevRoadY = null;
  EXTRAS.dnOffset = 0; EXTRAS.dnHoldTod = null; EXTRAS.dnHoldUntil = -1;
  EXTRAS.dnAutoLights = false; EXTRAS.dnLightsManualOff = false;
}
// Day/night: smooth distance cycle, ~7 km per full day on every map.
// City keeps its sunset identity (never darker than tod 0.55); other
// maps bottom out at 0.32 — dim, never too dark to drive. The event /
// fireflies / test-hook holds always win over the cycle.
const DN_CYCLE_M = 7000;
function dayNightTodAt(dist) {
  const phase = (((dist + EXTRAS.dnOffset) % DN_CYCLE_M) + DN_CYCLE_M) % DN_CYCLE_M / DN_CYCLE_M;
  let tod;
  if (phase < 0.45) tod = 1;
  else if (phase < 0.60) { const f = (phase - 0.45) / 0.15; tod = 1 - 0.68 * (f * f * (3 - 2 * f)); }
  else if (phase < 0.85) tod = 0.32;
  else { const f = (phase - 0.85) / 0.15; tod = 0.32 + 0.68 * (f * f * (3 - 2 * f)); }
  if (currentMap.id === 'city') tod = 0.55 + 0.45 * (tod - 0.32) / 0.68;
  return { phase, tod };
}
function updateDayNight() {
  if (G.state !== 'playing' && G.state !== 'paused') return;
  const held = EXTRAS.dnHoldTod !== null && G.distance < EXTRAS.dnHoldUntil;
  if (!held && EXTRAS.dnHoldTod !== null) EXTRAS.dnHoldTod = null;
  const wxOwns = typeof _wxTodOwned !== 'undefined' && _wxTodOwned;
  const eventOwns = !!(eventActive && eventActive.type === 'daynight' && eventActive.effectStarted);
  if (held) todTarget = EXTRAS.dnHoldTod;
  else if (!wxOwns && !eventOwns) todTarget = dayNightTodAt(G.distance).tod;
  // Headlights auto-on at dusk, auto-off at dawn — only the ones WE
  // turned on; a manual off at night is respected until daylight.
  if (todCurrent < 0.58 && !save.settings.headlights && !EXTRAS.dnLightsManualOff) {
    save.settings.headlights = true; EXTRAS.dnAutoLights = true;
    applyHeadlights(); persistSave();
    popup(t('extra.lightsAuto'), true);
    showCaption(t('extra.lightsAuto'));
  } else if (todCurrent > 0.85) {
    EXTRAS.dnLightsManualOff = false;
    if (EXTRAS.dnAutoLights && save.settings.headlights) {
      save.settings.headlights = false; EXTRAS.dnAutoLights = false;
      applyHeadlights(); persistSave();
    }
  }
}
// Achievement tracking that needs per-frame data (mist streak, rain
// metres, cumulative ascent). Lifetime totals live in save.stats and
// are sanitised/migrated in js/save.js; unlock tests in
// data/achievements.js read them via buildAchievementContext().
function trackExtrasAchievements(dz, brake) {
  const st = save.stats;
  const wx = weatherDirector;
  if (wx.type === 'fogbank' && wx.intensity > 0.05) {
    if (brake && G.kmh > 40) { // hard braking breaks the gentle streak
      if (EXTRAS.mistStreakM > 50) EXTRAS.mistHardBrakes++;
      EXTRAS.mistStreakM = 0;
    } else {
      EXTRAS.mistStreakM += dz;
      if (EXTRAS.mistStreakM > (st.mistBestM || 0)) st.mistBestM = Math.floor(EXTRAS.mistStreakM);
    }
  } else if (wx.type !== 'fogbank') EXTRAS.mistStreakM = 0;
  if (wx.type === 'rain' && wx.intensity > 0.05) st.rainDistanceM = (st.rainDistanceM || 0) + dz;
  if (EXTRAS.prevRoadY !== null) {
    const rise = G.roadY - EXTRAS.prevRoadY;
    if (rise > 0 && rise < 2) st.totalAscentM = (st.totalAscentM || 0) + rise;
  }
  EXTRAS.prevRoadY = G.roadY;
}
function updateExtras(dt, dz, playing, brake) {
  // Aurora follows the car; snow + dark only, faded by heavy weather.
  const auroraOn = currentMap.id === 'snow' && !extrasLow() &&
    (EXTRAS.auroraForce || todCurrent < 0.55);
  auroraMesh.visible = auroraOn;
  if (auroraOn) {
    const wxFade = weatherDirector.type === 'fogbank' ? 1 - weatherDirector.intensity * 0.85 : 1;
    const target = (EXTRAS.auroraForce ? 0.85 : Math.max(0, (0.55 - todCurrent) / 0.23)) * 0.8 * wxFade;
    auroraMat.opacity += (target - auroraMat.opacity) * Math.min(1, dt * 2);
    auroraMesh.position.set(G.x * 0.6, G.roadY + 165, -430);
    if (!save.settings.reduceMotion) auroraMesh.position.x += Math.sin(G.time * 0.07) * 26;
  }
  if (!playing) return;
  trackExtrasAchievements(dz, brake);
  if (EXTRAS.air.t < EXTRAS.air.dur) EXTRAS.air.t += dt;
  // v1.9.0: oasis/ramp/tumbleweed/log/bridge/deer are scheduled by the
  // World Director now (warned, arbitrated, per-map whitelist). This
  // function only moves/animates the pooled groups once spawned.
  // Treadmill movement + life.
  if (rampState.active) {
    rampState.prevZ = rampState.z;
    rampState.z += dz;
    rampGroup.position.set(rampState.lane, roadHeightAtZ(rampState.z), rampState.z);
    if (!rampState.launched && rampState.prevZ < 0 && rampState.z >= 0 &&
        Math.abs(G.x - rampState.lane) < 1.7 && G.kmh > 35) {
      rampState.launched = true;
      EXTRAS.air.t = 0;
      EXTRAS.air.dur = Math.max(0.55, Math.min(1.1, 17 / Math.max(8, G.speedMs)));
      EXTRAS.air.h = 0.85;
      EXTRAS.counts.jumps++;
      popup(t('extra.wheee'), true);
      burstAt(G.x, G.roadY + 0.3, 1.5, 0xd9a86c, 10);
    }
    if (rampState.z > 30) { rampState.active = false; rampGroup.visible = false; }
  }
  if (oasisState.active) {
    oasisState.z += dz;
    oasisGroup.position.set(oasisState.side * 14.5, roadHeightAtZ(oasisState.z), oasisState.z);
    if (oasisState.z > 35) { oasisState.active = false; oasisGroup.visible = false; }
  }
  for (const w of weeds) {
    if (!w.active) continue;
    w.z += dz;
    w.x += w.vx * dt;
    if (w.hop > 0) w.hop = Math.max(0, w.hop - dt * 2.2);
    const hopY = Math.sin(w.hop * Math.PI) * 0.7;
    w.mesh.position.set(w.x, roadHeightAtZ(w.z) + 0.48 + hopY, w.z);
    w.mesh.rotation.z -= w.vx * dt / 0.48;
    w.mesh.rotation.x += dt * 1.5;
    if (!w.bumped && Math.abs(w.z) < 1.7 && Math.abs(w.x - G.x) < 1.15) {
      w.bumped = true;
      EXTRAS.counts.weedBumps++;
      G.speedMs *= 0.97; G.kmh = G.speedMs * 3.6; // a rustle, not a crash
      w.vx = (w.x >= G.x ? 1 : -1) * 3.2; w.hop = 1;
      popup(t('extra.tumbleweed'), true);
      showCaption(t('extra.tumbleweed'));
      burstAt(w.x, G.roadY + 0.6, 0, 0xb98a4e, 8);
    }
    if (w.z > 25 || Math.abs(w.x) > 16) { w.active = false; w.mesh.visible = false; }
  }
  if (logState.active) {
    logState.z += dz;
    logGroup.position.set(0, roadHeightAtZ(logState.z), logState.z);
    if (logState.z > 40) { logState.active = false; logGroup.visible = false; }
  }
  if (bridgeState.active) {
    bridgeState.z += dz;
    bridgeGroup.position.set(0, roadHeightAtZ(bridgeState.z), bridgeState.z);
    if (bridgeState.z > 45) { bridgeState.active = false; bridgeGroup.visible = false; }
  }
  if (deerState.active) {
    deerState.z += dz;
    deerGroup.position.set(0, roadHeightAtZ(deerState.z), deerState.z);
    const deer = deerGroup.children[0];
    if (!deerState.warned && deerState.z > -165) {
      deerState.warned = true;
      showToast(t('extra.deerWarn'));
      showCaption(t('extra.deerWarn'));
    }
    if (!deerState.fled && deerState.z > -18) { // always escapes, honk or not
      deerState.fled = true; deerState.fleeT = 0;
    }
    if (deerState.fled) {
      deerState.fleeT += dt;
      const f = Math.min(1, deerState.fleeT / 1.6);
      deer.position.x = deerState.side * (8.6 + f * 9);
      deer.position.y = Math.abs(Math.sin(deerState.fleeT * 7)) * 0.55 * (1 - f);
      deer.rotation.y = deerState.side > 0 ? -Math.PI / 2 : Math.PI / 2;
    } else if (!save.settings.reduceMotion) {
      deer.rotation.x = Math.sin(G.time * 1.6) * 0.05; // gentle graze bob
    }
    if (deerState.z > 40) { deerState.active = false; deerGroup.visible = false; }
  }
}
function extrasState() {
  const dn = dayNightTodAt(G.distance);
  return {
    map: currentMap.id, counts: { ...EXTRAS.counts },
    ramp: { active: rampState.active, lane: rampState.lane, z: +rampState.z.toFixed(1), launched: rampState.launched },
    oasis: { active: oasisState.active, side: oasisState.side, z: +oasisState.z.toFixed(1) },
    weeds: weeds.filter(w => w.active).map(w => ({ x: +w.x.toFixed(1), z: +w.z.toFixed(1), bumped: w.bumped })),
    log: { active: logState.active, z: +logState.z.toFixed(1) },
    bridge: { active: bridgeState.active, z: +bridgeState.z.toFixed(1) },
    deer: { active: deerState.active, side: deerState.side, z: +deerState.z.toFixed(1), fled: deerState.fled,
      x: deerState.active ? +deerGroup.children[0].position.x.toFixed(1) : null },
    aurora: { visible: auroraMesh.visible, opacity: +auroraMat.opacity.toFixed(3) },
    airY: +extrasAirY().toFixed(3),
    dayNight: { phase: +dn.phase.toFixed(3), cycleTod: +dn.tod.toFixed(3), tod: +todCurrent.toFixed(3),
      todTarget: +todTarget.toFixed(3), cycleM: DN_CYCLE_M, autoLights: EXTRAS.dnAutoLights,
      headlights: !!save.settings.headlights },
    track: { mistStreakM: Math.floor(EXTRAS.mistStreakM), mistHardBrakes: EXTRAS.mistHardBrakes,
      mistBestM: save.stats.mistBestM || 0, rainDistanceM: Math.floor(save.stats.rainDistanceM || 0),
      totalAscentM: Math.floor(save.stats.totalAscentM || 0),
      sandstormsSurvived: save.stats.sandstormsSurvived || 0 },
  };
}
function forceExtra(kind, opts = {}) {
  // v1.9.0: routed through the World Director so the per-map whitelist
  // and Calm rules apply to test hooks too. Aurora/clear stay legacy
  // (aurora is ambient snow dressing, not a scheduled world event).
  if (kind === 'aurora') { EXTRAS.auroraForce = true; return { ok: currentMap.id === 'snow', ...extrasState() }; }
  if (kind === 'clear') {
    clearExtras(); clearWorldActors();
    const was = worldDirector.type;
    worldDirector.clear();
    if (was) endWorldEvent(was);
    eventActive = null;
    return { ok: true, ...extrasState() };
  }
  const id = kind === 'weed' ? 'tumbleweed' : kind;
  if (!EVENT_DEFS[id]) return { ok: false, reason: 'unknown-extra', ...extrasState() };
  const r = forceWorldEvent(id, {
    z: opts.z !== undefined ? opts.z : -60,
    side: opts.side, lane: opts.lane, vx: opts.vx,
    skipWarning: true, replace: true,
  });
  return { ok: r.ok, reason: r.reason, ...extrasState(), world: worldState() };
}

// ================= TRAFFIC =================
const TRAFFIC_FILES = ['sedan', 'taxi', 'van', 'suv', 'truck', 'police'];
// R-46: REAL load progress (bytes, not a spinner). The app shell (three.js,
// main.js, css, Latin fonts) is already loaded by the time this module runs,
// so it counts as done from the start; each GLB adds its real on-disk size
// as the LoadingManager finishes it. Sizes are exact bytes (stat, 2026-11-30).
const SHELL_BYTES = 670681 + 957913 + 244013 + 12148 + 47025 + 29732 + 35348; // three + main + css + tokens + i18n + fonts (stat 2026-12-15, v1.11 Phase 5; update if main.js/css change)
const GLB_BYTES = {
  'assets/traffic/sedan.glb': 172216, 'assets/traffic/taxi.glb': 175608, 'assets/traffic/van.glb': 175664,
  'assets/traffic/suv.glb': 207572, 'assets/traffic/truck.glb': 176360, 'assets/traffic/police.glb': 195336,
  'assets/cars/hot-hatchback.glb': 1958228, 'assets/cars/sport-sedan.glb': 1688700,
  'assets/cars/luxury-suv.glb': 1724692, 'assets/cars/mid-engine-supercar.glb': 2689868,
  'assets/cars/grand-tourer.glb': 1724448,
};
const loadManager = new THREE.LoadingManager();
let loadBytesTotal = SHELL_BYTES, loadBytesDone = SHELL_BYTES, loadItemsDone = 0, loadItemsTotal = 0;
function updateLoadBar() {
  const bar = document.getElementById('loading-bar'), pct = document.getElementById('loading-pct'), txt = document.getElementById('loading-text');
  const p = loadBytesTotal > 0 ? Math.min(100, Math.round(loadBytesDone / loadBytesTotal * 100)) : 0;
  if (bar) { bar.classList.add('real'); bar.style.width = p + '%'; }
  if (pct) pct.textContent = p + '%';
  if (txt) txt.textContent = `LOADING ${(currentMap && currentMap.name ? currentMap.name : 'SUNSET CITY').toUpperCase()}… ${(loadBytesDone / 1048576).toFixed(1)} / ${(loadBytesTotal / 1048576).toFixed(1)} MB`;
}
// The manager also tracks each GLB's embedded textures (blob: URLs, size 0
// here) and fires once per .glb URL TWICE (fetch + parse), so bytes are
// counted once per URL only — otherwise the bar overshoots 100%.
const _countedLoadUrls = new Set();
loadManager.onProgress = (url, loaded, total) => {
  if (window.__ready) return; // boot only — later car loads must not rewind the bar
  loadItemsDone = loaded; loadItemsTotal = total;
  if (!_countedLoadUrls.has(url)) { _countedLoadUrls.add(url); loadBytesDone += (GLB_BYTES[url] || 0); }
  updateLoadBar();
};
const trafficTemplates = new Map(); // name -> {scene, scale, wheels}
// v1.8 Phase 3: traffic polish. The Kenney GLBs share one colormap
// material (paint, glass, tyres and lamps painted in one atlas), so the
// pass is: tuned PBR response on that material, subtle paint-tint
// variants for the plain vehicles (police/taxi keep their identity), one
// merged emissive-look light detail mesh per vehicle (head/tail lamps,
// taxi sign), a blinking police light bar, and shadow casting (traffic
// never cast shadows before — cars floated at noon).
const trafficLightMat = new THREE.MeshBasicMaterial({ vertexColors: true });
trafficLightMat.color.setScalar(1.15); // v1.11 gentle HDR pop, under bloom blow-out
const trafficBlinkMats = { red: [], blue: [] }; // police + ambulance bars
let _trafficVariantCycle = 0;

// v1.11 Phase 4: traffic surface classification. The Kenney GLBs share ONE
// colormap material (paint/glass/tyres/chrome painted in one atlas), so a
// single roughness/metalness cannot read as a real car. This shader patch
// classifies each fragment by its atlas colour — smoked glass glossy,
// paint clearcoat-sheen, tyres matte, chrome metallic, trim satin — and
// tames the toy saturation. Same geometry, same draw calls, one program
// for every traffic material (customProgramCacheKey). Roughness scales
// with the material uniform so registerWetPaint() rain sheen still works.
function trafficSurface(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        // returns vec3(roughness, metalness, glassFlag)
        vec3 apexTrafficClass(vec3 c) {
          float mx = max(c.r, max(c.g, c.b));
          float mn = min(c.r, min(c.g, c.b));
          float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
          float sat = mx - mn;
          if (c.b - c.r > 0.17 && lum > 0.42) return vec3(0.07, 0.0, 1.0);   // pale-blue glass
          if (lum < 0.055) return vec3(0.95, 0.0, 0.0);                        // tyre / near-black
          if (sat > 0.16) return vec3(0.33, 0.22, 0.0);                        // paint
          if (lum > 0.42) return vec3(0.30, 0.55, 0.0);                        // white paint / chrome
          if (c.b - c.r > 0.035 && lum < 0.34) return vec3(0.16, 0.08, 0.4);   // grey-blue glass/trim
          return vec3(0.58, 0.12, 0.0);                                        // trim
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec3 tc = diffuseColor.rgb;
          vec3 cls = apexTrafficClass(tc);
          float lum = dot(tc, vec3(0.2126, 0.7152, 0.0722));
          tc = mix(tc, vec3(lum), 0.10) * 0.97;                 // de-toy saturation
          tc *= mix(vec3(1.0), vec3(0.42, 0.50, 0.62), cls.z); // smoke the glass
          diffuseColor.rgb = tc;
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = apexTrafficClass(diffuseColor.rgb).x * (roughness / 0.38);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = apexTrafficClass(diffuseColor.rgb).y;`);
  };
  mat.customProgramCacheKey = () => 'apexTrafficColormap';
  return mat;
}

// v1.11 Phase 4: real paint-colour variants. The old tint multipliers
// tinted glass and tyres with the paint. Instead: find the model's paint
// hue from its own body triangles (area-weighted atlas sampling), then
// recolour ONLY the atlas texels those paint triangles sample (masked,
// lightness preserved) into silver / deep blue / burgundy / green / white
// variants at 256px (palette art, no visible loss; ~0.25 MB each).
// Police/taxi keep identity. Any failure falls back to the base material.
function trafficPaintVariants(name, baseMat, scene3) {
  if (name === 'police' || name === 'taxi' || !baseMat.map || !baseMat.map.image) return [baseMat];
  try {
    const S = 256;
    const cv = document.createElement('canvas'); cv.width = cv.height = S;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(baseMat.map.image, 0, 0, S, S);
    const img = g.getImageData(0, 0, S, S);
    const px = (u, v) => {
      const x = Math.max(0, Math.min(S - 1, (u * S) | 0));
      const y = Math.max(0, Math.min(S - 1, (v * S) | 0));
      const i = (y * S + x) * 4;
      return [img.data[i], img.data[i + 1], img.data[i + 2]];
    };
    const hueOf = ([r, gg, b]) => {
      const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), d = mx - mn;
      if (!d) return -1;
      const h = mx === r ? ((gg - b) / d) % 6 : mx === gg ? (b - r) / d + 2 : (r - gg) / d + 4;
      return (h * 60 + 360) % 360;
    };
    const body = scene3.getObjectByName('body');
    if (!body || !body.geometry.attributes.uv) return [baseMat];
    const pos = body.geometry.attributes.position, uv = body.geometry.attributes.uv;
    const idx = body.geometry.index ? body.geometry.index.array : null;
    const triCount = (idx ? idx.length : pos.count) / 3;
    const hueArea = new Float32Array(36);
    const paintTris = [];
    const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      const u = (uv.getX(i0) + uv.getX(i1) + uv.getX(i2)) / 3;
      const v = (uv.getY(i0) + uv.getY(i1) + uv.getY(i2)) / 3;
      const c = px(u, v);
      const mx = Math.max(...c), mn = Math.min(...c);
      if (mx - mn < 55 || mx < 60) continue; // paint is the saturated colour
      va.fromBufferAttribute(pos, i0); vb.fromBufferAttribute(pos, i1); vc.fromBufferAttribute(pos, i2);
      const area = ab.subVectors(vb, va).cross(ac.subVectors(vc, va)).length() / 2;
      const h = hueOf(c);
      if (h < 0) continue;
      hueArea[Math.floor(h / 10) % 36] += area;
      paintTris.push({ u, v, h, area });
    }
    let best = -1, bestArea = 0;
    for (let i = 0; i < 36; i++) if (hueArea[i] > bestArea) { bestArea = hueArea[i]; best = i; }
    if (best < 0 || bestArea < 0.25) return [baseMat];
    const paintHue = best * 10 + 5;
    const hueDist = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
    // mask of texels sampled by paint triangles (dilated discs)
    const mask = new Uint8Array(S * S);
    let lumSum = 0, lumArea = 0;
    for (const t of paintTris) {
      if (hueDist(t.h, paintHue) > 32) continue;
      const cx = t.u * S, cy = t.v * S, R = 5;
      for (let y = Math.max(0, cy - R | 0); y < Math.min(S, cy + R); y++)
        for (let x = Math.max(0, cx - R | 0); x < Math.min(S, cx + R); x++)
          if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= R * R) mask[y * S + x] = 1;
      const c = px(t.u, t.v);
      lumSum += (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) * t.area; lumArea += t.area;
    }
    const paintLum = Math.max(40, lumSum / Math.max(0.001, lumArea));
    const targets = {
      sedan: [0xc9ced4, 0x3a5f8a, 0x8a2a30], suv: [0xe8e6e0, 0x454c56, 0x74402a],
      van: [0xe4e7ea, 0x8a929c, 0x2f5a44], truck: [0xd8dde2, 0x8a4a28, 0x3a5273],
    }[name] || [0xc9ced4, 0x2e4a6b, 0x6e1f24];
    const variants = [baseMat];
    for (const hex of targets) {
      const tc = { r: ((hex >> 16) & 255) / 255, g: ((hex >> 8) & 255) / 255, b: (hex & 255) / 255 }; // raw sRGB bytes (THREE.Color would linearise + double-darken)
      const out = new ImageData(new Uint8ClampedArray(img.data), S, S);
      for (let i = 0; i < S * S; i++) {
        if (!mask[i]) continue;
        const j = i * 4;
        const c = [img.data[j], img.data[j + 1], img.data[j + 2]];
        const mx = Math.max(...c), mn = Math.min(...c);
        if (mx - mn < 40 || hueDist(hueOf(c), paintHue) > 38) continue;
        const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        const k = Math.max(0.25, Math.min(1.5, lum / paintLum));
        out.data[j] = Math.min(255, tc.r * 255 * k);
        out.data[j + 1] = Math.min(255, tc.g * 255 * k);
        out.data[j + 2] = Math.min(255, tc.b * 255 * k);
      }
      const c2 = document.createElement('canvas'); c2.width = c2.height = S;
      c2.getContext('2d').putImageData(out, 0, 0);
      const tex = new THREE.CanvasTexture(c2);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = baseMat.map.flipY;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.anisotropy = 4;
      const m = baseMat.clone();
      m.map = tex;
      trafficSurface(m);
      registerWetPaint(m);
      variants.push(m);
    }
    return variants;
  } catch (e) {
    console.warn('traffic paint variants failed', name, e);
    return [baseMat];
  }
}

// v1.11 Phase 4: merged vehicle detail — bumpers, grille + chrome slats,
// lamp housings with LED strips, plates, side skirts, mirrors, handles,
// wheel-arch trim, exhaust. Three meshes per vehicle: standard-material
// trim (LOD-hidden beyond 115 m), basic-material lamps, and a brake-lamp
// mesh whose material each pool slot owns (brightens when following).
// Parked cars merge these by material (brake shares the lamp material
// until a live slot claims it), so the curb cost stays one extra call.
function addTrafficDetails(scene3, name, box, size, wheels) {
  const w = size.x, h = size.y, l = size.z;
  const y0 = box.min.y, front = box.max.z, rear = box.min.z;
  const trim = [], lamps = [], brake = [];
  const DARK = 0x1b1d22, CHROME = 0x9aa4ae;
  // bumpers + lower valance
  trim.push(boxAt(w * 0.94, h * 0.15, 0.07, 0, y0 + h * 0.15, front + 0.005, DARK));
  trim.push(boxAt(w * 0.94, h * 0.15, 0.07, 0, y0 + h * 0.15, rear - 0.005, DARK));
  // grille with chrome slats
  trim.push(boxAt(w * 0.52, h * 0.14, 0.05, 0, y0 + h * 0.35, front + 0.01, 0x12141a));
  for (const fy of [0.32, 0.38]) trim.push(boxAt(w * 0.46, h * 0.018, 0.02, 0, y0 + h * fy, front + 0.04, CHROME));
  // plates (white + dark registration stripe)
  for (const [z, dir] of [[front + 0.045, 1], [rear - 0.045, -1]]) {
    trim.push(boxAt(w * 0.3, h * 0.1, 0.02, 0, y0 + h * 0.21, z, 0xe9edf0));
    trim.push(boxAt(w * 0.2, h * 0.035, 0.012, 0, y0 + h * 0.21, z + dir * 0.012, 0x2a3442));
  }
  for (const side of [-1, 1]) {
    // headlamp housing + LED strip + amber indicator
    trim.push(boxAt(w * 0.26, h * 0.12, 0.05, side * w * 0.32, y0 + h * 0.41, front + 0.005, 0x101216));
    lamps.push(boxAt(w * 0.21, h * 0.045, 0.03, side * w * 0.32, y0 + h * 0.42, front + 0.035, 0xfff3d0));
    lamps.push(boxAt(w * 0.05, h * 0.07, 0.03, side * w * 0.455, y0 + h * 0.40, front + 0.035, 0xff9a1a));
    // tail lamp housing + brake strip (slot-owned material brightens it)
    trim.push(boxAt(w * 0.26, h * 0.12, 0.05, side * w * 0.32, y0 + h * 0.43, rear - 0.005, 0x14090a));
    brake.push(boxAt(w * 0.22, h * 0.065, 0.03, side * w * 0.32, y0 + h * 0.44, rear - 0.035, 0xe01008));
    // side skirt, door handles, mirror on a stalk
    trim.push(boxAt(0.05, h * 0.1, l * 0.6, side * (w / 2 + 0.002), y0 + h * 0.1, 0, DARK));
    for (const fz of [-0.14, 0.14]) trim.push(boxAt(0.03, h * 0.03, l * 0.07, side * (w / 2 + 0.008), y0 + h * 0.54, fz * l, CHROME));
    trim.push(boxAt(0.14, 0.035, 0.035, side * (w / 2 + 0.05), y0 + h * 0.63, front - l * 0.3, DARK));
    trim.push(boxAt(0.07, h * 0.11, 0.16, side * (w / 2 + 0.13), y0 + h * 0.64, front - l * 0.3, DARK));
    trim.push(boxAt(0.02, h * 0.09, 0.13, side * (w / 2 + 0.13), y0 + h * 0.64, front - l * 0.3 - 0.085, 0x8fb4cc));
  }
  // wheel-arch trim over each wheel (torus half, outer face)
  for (const wh of wheels || []) {
    const wb = new THREE.Box3().setFromObject(wh);
    const ws = new THREE.Vector3(); wb.getSize(ws);
    const c = new THREE.Vector3(); wb.getCenter(c);
    const arch = new THREE.TorusGeometry(ws.y / 2 + 0.035, 0.032, 6, 14, Math.PI);
    arch.rotateY(Math.PI / 2);
    arch.translate(Math.sign(c.x || 1) * (w / 2 - 0.01), c.y, c.z);
    trim.push(paint(arch, DARK));
  }
  if (name === 'suv' || name === 'van') { // roof rails
    for (const side of [-1, 1]) trim.push(boxAt(0.05, 0.045, l * 0.55, side * w * 0.34, box.max.y + 0.025, -l * 0.04, 0x2c3138));
  }
  { // exhaust tip, rear right
    const ex = new THREE.CylinderGeometry(0.045, 0.05, 0.16, 10);
    ex.rotateX(Math.PI / 2);
    ex.translate(w * 0.3, y0 + h * 0.09, rear - 0.05);
    trim.push(paint(ex, 0x6d747c));
  }
  if (name === 'taxi') {
    trim.push(boxAt(size.x * 0.46, 0.05, 0.28, 0, box.max.y + 0.025, 0, DARK)); // sign base
    lamps.push(boxAt(size.x * 0.42, 0.16, 0.24, 0, box.max.y + 0.13, 0, 0xffc400)); // roof sign
    lamps.push(boxAt(size.x * 0.42, 0.05, 0.25, 0, box.max.y + 0.13, 0, 0x22242a));
  }
  const detail = new THREE.Mesh(merged(trim), trafficBodyMat);
  detail.name = 'VehicleDetail';
  detail.receiveShadow = true;
  scene3.add(detail);
  const lampMesh = new THREE.Mesh(merged(lamps), trafficLightMat);
  lampMesh.name = 'VehicleLights';
  scene3.add(lampMesh);
  const brakeMesh = new THREE.Mesh(merged(brake), trafficLightMat);
  brakeMesh.name = 'VehicleBrake';
  scene3.add(brakeMesh);
  if (name === 'police') {
    // Friendly light bar on a dark base: red/blue halves blink alternately
    // (steady under reduceMotion). Separate meshes so each half can pulse.
    const base = new THREE.Mesh(new THREE.BoxGeometry(size.x * 0.78, 0.05, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.6, metalness: 0.2 }));
    base.position.set(0, box.max.y + 0.03, 0);
    scene3.add(base);
    for (const [side, hex, list] of [[-1, 0xff2a22, trafficBlinkMats.red], [1, 0x2a6bff, trafficBlinkMats.blue]]) {
      const mat = new THREE.MeshBasicMaterial({ color: hex });
      list.push(mat);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(size.x * 0.34, 0.11, 0.32), mat);
      bar.name = 'PoliceBar';
      bar.position.set(side * size.x * 0.19, box.max.y + 0.11, 0);
      scene3.add(bar);
    }
  }
}
function applyTrafficVariant(model, tpl) {
  if (!tpl.paintMats || tpl.paintMats.length < 2) return;
  const mat = tpl.paintMats[_trafficVariantCycle++ % tpl.paintMats.length];
  model.traverse(o => { if (o.isMesh && (o.name === 'body' || o.name === 'grill')) o.material = mat; });
}
// v1.11 Phase 4: bind a spawned model to its pool slot — wheels, detail
// LOD mesh, and the slot-owned brake material.

// v1.11 Phase 4: merge each wheel pair into one axle mesh (both wheels
// spin together), saving 2 draw calls per live vehicle to offset the
// detail/brake meshes. Geometry is baked into parent space, then
// re-centred on the axle so rotation.x spins in place. Proportions and
// wheel positions are unchanged.
function mergeWheelAxles(wheels) {
  const groups = [];
  for (const w of wheels) {
    w.updateMatrix();
    const pos = new THREE.Vector3().setFromMatrixPosition(w.matrix);
    let g = groups.find((x) => Math.abs(x.z - pos.z) < 0.35);
    if (!g) { g = { z: pos.z, items: [] }; groups.push(g); }
    g.items.push({ w, pos });
  }
  const axles = [];
  for (const g of groups) {
    const cy = g.items.reduce((a, i) => a + i.pos.y, 0) / g.items.length;
    const cz = g.items.reduce((a, i) => a + i.pos.z, 0) / g.items.length;
    const parts = g.items.map(({ w }) => {
      const geo = w.geometry.clone();
      geo.applyMatrix4(w.matrix);
      geo.translate(0, -cy, -cz);
      return geo;
    });
    const axle = new THREE.Mesh(merged(parts), g.items[0].w.material);
    axle.name = 'WheelAxle';
    axle.position.set(0, cy, cz);
    axle.castShadow = true; axle.receiveShadow = true;
    axles.push(axle);
  }
  return axles;
}
function bindTrafficSlot(slot, model) {
  slot.wheels = [];
  slot._detail = null;
  model.traverse(o => {
    if (/wheel/i.test(o.name)) slot.wheels.push(o);
    else if (o.name === 'VehicleDetail') slot._detail = o;
    else if (o.name === 'VehicleBrake') o.material = slot.brakeMat;
  });
  slot._brakeLevel = 0;
}

const trafficPool = [];
const loader = new GLTFLoader(loadManager);
async function loadTraffic() {
  for (const name of TRAFFIC_FILES) {
    try {
      const gltf = await loader.loadAsync(`assets/traffic/${name}.glb`);
      const scene3 = gltf.scene;
      const box = new THREE.Box3().setFromObject(scene3);
      const size = new THREE.Vector3(); box.getSize(size);
      const scale = Math.min(1.85 / size.x, 4.3 / size.z, 1.6 / size.y);
      const wheels = [];
      scene3.traverse(o => { if (/wheel/i.test(o.name)) wheels.push(o); });
      // v1.8 Phase 3: tuned colormap response + shadows + light details.
      let paintMats = null;
      scene3.traverse(o => {
        if (!o.isMesh) return;
        o.castShadow = true; o.receiveShadow = true;
        const m = o.material;
        if (m && !paintMats) {
          // v1.11 Phase 4: classified surfaces (glass/paint/tyre/chrome)
          // + real paint-colour variants; env/roughness are the wet-sheen
          // bases the shader scales from.
          m.roughness = 0.38; m.metalness = 0.0; m.envMapIntensity = 0.78;
          trafficSurface(m);
          registerWetPaint(m);
          paintMats = trafficPaintVariants(name, m, scene3);
        }
      });
      addTrafficDetails(scene3, name, box, size, wheels);
      // v1.11 P4: axle-merged wheels in the cached template (clones share
      // the merged geometry; spin/bind code just sees 2 wheel meshes).
      for (const axle of mergeWheelAxles(wheels)) scene3.add(axle);
      for (const w of wheels) if (w.parent) w.parent.remove(w);
      // Audit m25: each traffic vehicle's ACTUAL wheel radius (from its
      // first wheel's scaled bounding-box height, like the player car in
      // styleCarModel) — the old hardcoded 0.32 m spun every vehicle's
      // wheels at the wrong rate.
      let wheelRadius = 0.32;
      if (wheels.length) {
        const bb = new THREE.Box3().setFromObject(wheels[0]);
        const ws = new THREE.Vector3(); bb.getSize(ws);
        wheelRadius = THREE.MathUtils.clamp(ws.y / 2 * scale, 0.22, 0.5);
      }
      // Audit C2: keep the SCALED footprint — collision must use each
      // vehicle's real size, not fixed constants (see update()).
      trafficTemplates.set(name, { scene: scene3, scale, wheels, wheelRadius, paintMats,
        size: { x: size.x * scale, y: size.y * scale, z: size.z * scale } });
    } catch (e) { console.warn('traffic load failed:', name, e); }
  }
  registerPrimitiveTraffic(); // Phase 6 (R-42): bus / tuk-tuk / bike / ambulance
  for (let i = 0; i < 8; i++) {
    const g = new THREE.Group(); g.visible = false; scene.add(g);
    trafficPool.push({ group: g, model: null, wheels: [], active: false, speedKmh: 60, passed: false, z: 0,
      brakeMat: new THREE.MeshBasicMaterial({ vertexColors: true }), _brakeLevel: 0, _detail: null,
      // Audit C2: per-vehicle half-extents, set from the template at spawn.
      // Defaults are the largest legal traffic footprint (1.85 w / 4.3 l).
      // Audit m25: per-vehicle wheel radius, set from the template at spawn.
      halfLen: 2.15, halfWidth: 0.925, wheelRadius: 0.32 });
  }
}

// ---------- Phase 6 (R-42): primitive traffic types (no new downloads) ----------
// Procedural vehicles so the road has more variety than the six Kenney GLBs.
// v1.11 Phase 4: primitive traffic rebuilt to read as real vehicles —
// rounded plan-view bodies (extruded rounded rects), gradient paint,
// separate smoked-glass mesh, lamp/brake meshes like the GLB traffic,
// wheel-arch trim, mirrors, plates, and hub-and-spoke wheels. Same
// footprints/collision sizes as before; front faces +Z; wheels named
// Wheel_* so they spin with the rest of traffic. Merged per material:
// body + glass + lamps + brake = 4 calls + wheels.
const trafficBodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.18, envMapIntensity: 0.82 });
registerWetPaint(trafficBodyMat); // rain sheen on primitive paint too
const trafficGlassMat = new THREE.MeshStandardMaterial({ color: 0x14202e, roughness: 0.07, metalness: 0.0, envMapIntensity: 1.15 });
const trafficWheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.3, envMapIntensity: 0.45 });
// Rounded plan-view slab: rounded-rect shape (width x depth) extruded to
// height h, centred at (x, y, z). Kills the sharp toy-box corners.
function rboxAt(w, h, d, x, y, z, hex, r = 0.14) {
  const rr = Math.min(r, w / 2 - 0.01, d / 2 - 0.01);
  const sh = new THREE.Shape();
  const hw = w / 2, hd = d / 2;
  sh.moveTo(-hw + rr, -hd);
  sh.lineTo(hw - rr, -hd); sh.quadraticCurveTo(hw, -hd, hw, -hd + rr);
  sh.lineTo(hw, hd - rr); sh.quadraticCurveTo(hw, hd, hw - rr, hd);
  sh.lineTo(-hw + rr, hd); sh.quadraticCurveTo(-hw, hd, -hw, hd - rr);
  sh.lineTo(-hw, -hd + rr); sh.quadraticCurveTo(-hw, -hd, -hw + rr, -hd);
  const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.02, h - 0.06), bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1, curveSegments: 5 });
  g.rotateX(-Math.PI / 2); // shape plane -> XZ, extrusion -> +Y
  paintGradient(g, 0, h, new THREE.Color(hex).multiplyScalar(0.78).getHex(), hex, 0.03);
  g.translate(x, y - h / 2, z);
  return g;
}
function gboxAt(w, h, d, x, y, z, hex) { // gradient-shaded box (paint panels)
  const g = new THREE.BoxGeometry(w, h, d);
  paintGradient(g, -h / 2, h / 2, new THREE.Color(hex).multiplyScalar(0.76).getHex(), hex, 0.03);
  g.translate(x, y, z);
  return g;
}
function archAt(x, y, z, r, hex = 0x1b1d22) {
  const g = new THREE.TorusGeometry(r, 0.045, 6, 14, Math.PI);
  g.rotateY(Math.PI / 2);
  g.translate(x, y, z);
  return paint(g, hex);
}
function _trafficWheel(x, z, slot, r = 0.35, w = 0.24) {
  const parts = [];
  const tyre = new THREE.CylinderGeometry(r, r, w, 18);
  tyre.rotateZ(Math.PI / 2); // axle along X
  parts.push(paint(tyre, 0x17181c));
  const hub = new THREE.CylinderGeometry(r * 0.36, r * 0.36, w + 0.03, 12);
  hub.rotateZ(Math.PI / 2);
  parts.push(paint(hub, 0xa7aeb6));
  for (let i = 0; i < 5; i++) { // spokes
    const sp = new THREE.BoxGeometry(w * 0.8, r * 1.3, r * 0.2);
    sp.rotateX((i / 5) * Math.PI * 2);
    parts.push(paint(sp, 0x7c848e));
  }
  const m = new THREE.Mesh(merged(parts), trafficWheelMat);
  m.position.set(x, r, z); m.castShadow = true; m.name = 'Wheel_' + slot;
  return m;
}
// parts: {body, glass, lamps, brake} geometry arrays; extras: loose meshes
// (light bars). Brake mesh shares the lamp material until a pool slot
// claims it (parked merge stays cheap), exactly like the GLB traffic.
function _trafficGroup(parts, wheels, extras, size) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(merged(parts.body), trafficBodyMat);
  body.name = 'VehicleBody'; // silhouette mesh: never LOD-hidden (GLB trim detail is)
  body.castShadow = true; body.receiveShadow = true;
  g.add(body);
  if (parts.glass && parts.glass.length) {
    const glass = new THREE.Mesh(merged(parts.glass), trafficGlassMat);
    glass.name = 'VehicleGlass';
    g.add(glass);
  }
  if (parts.lamps && parts.lamps.length) {
    const lamps = new THREE.Mesh(merged(parts.lamps), trafficLightMat);
    lamps.name = 'VehicleLights';
    g.add(lamps);
  }
  if (parts.brake && parts.brake.length) {
    const brake = new THREE.Mesh(merged(parts.brake), trafficLightMat);
    brake.name = 'VehicleBrake';
    g.add(brake);
  }
  for (const axle of mergeWheelAxles(wheels)) g.add(axle); // v1.11 P4 axle merge
  for (const e of (extras || [])) g.add(e);
  g.userData.size = size;
  return g;
}
function makeBus() {
  const BLUE = 0x2f6db3, DARK = 0x1b1d22;
  const body = [
    rboxAt(2.5, 1.55, 10.5, 0, 1.18, 0, BLUE, 0.32),              // lower body
    rboxAt(2.44, 0.5, 10.3, 0, 2.72, 0, 0xdfe6ee, 0.3),          // roof cap
    gboxAt(2.52, 0.22, 10.5, 0, 0.5, 0, 0x24507f),                // skirt band
    gboxAt(2.52, 0.14, 10.5, 0, 1.86, 0, 0xf2b33d),               // side stripe
    boxAt(1.7, 0.34, 0.08, 0, 2.62, 5.26, 0x101216),              // destination board
    boxAt(2.3, 0.3, 0.1, 0, 0.62, 5.26, DARK),                    // front bumper
    boxAt(2.3, 0.3, 0.1, 0, 0.62, -5.26, DARK),                   // rear bumper
    boxAt(0.62, 0.2, 0.04, 0, 0.95, 5.28, 0xe9edf0),              // plate
    boxAt(0.62, 0.2, 0.04, 0, 0.95, -5.28, 0xe9edf0),
    rboxAt(1.5, 0.22, 3.2, 0, 3.06, -0.6, 0xc8d2dc, 0.2),         // roof AC pod
  ];
  for (const side of [-1, 1]) {
    body.push(archAt(side * 1.24, 0.42, 3.4, 0.5));
    body.push(archAt(side * 1.24, 0.42, -3.4, 0.5));
    body.push(boxAt(0.3, 0.04, 0.04, side * 1.32, 2.3, 5.0, DARK));       // mirror stalk
    body.push(boxAt(0.08, 0.42, 0.2, side * 1.42, 2.18, 5.0, DARK));      // mirror
    body.push(boxAt(0.04, 1.7, 0.05, side * 1.26, 1.35, 4.35, 0x24507f)); // door seam
  }
  const glass = [
    gboxAt(2.46, 0.85, 9.7, 0, 2.28, -0.25, 0xffffff),            // window band (glass mat colour)
    boxAt(2.2, 0.95, 0.08, 0, 2.2, 5.22, 0xffffff),               // windshield
    boxAt(2.0, 0.8, 0.08, 0, 2.25, -5.22, 0xffffff),              // rear window
  ];
  // window pillars over the glass band
  for (let i = 0; i < 6; i++) for (const side of [-1, 1])
    body.push(boxAt(0.05, 0.85, 0.09, side * 1.24, 2.28, -4.4 + i * 1.7, BLUE));
  const lamps = [
    boxAt(1.3, 0.16, 0.04, 0, 2.62, 5.31, 0xffb52e),              // destination text glow
    boxAt(0.52, 0.24, 0.06, -0.82, 1.05, 5.28, 0xfff3d0),
    boxAt(0.52, 0.24, 0.06, 0.82, 1.05, 5.28, 0xfff3d0),
    boxAt(0.24, 0.18, 0.06, -1.14, 1.05, 5.28, 0xff9a1a),
    boxAt(0.24, 0.18, 0.06, 1.14, 1.05, 5.28, 0xff9a1a),
  ];
  const brake = [
    boxAt(0.4, 0.34, 0.06, -1.0, 1.15, -5.28, 0xe01008),
    boxAt(0.4, 0.34, 0.06, 1.0, 1.15, -5.28, 0xe01008),
  ];
  const wheels = [_trafficWheel(-1.05, 3.4, 'FL', 0.42, 0.3), _trafficWheel(1.05, 3.4, 'FR', 0.42, 0.3), _trafficWheel(-1.05, -3.4, 'RL', 0.42, 0.3), _trafficWheel(1.05, -3.4, 'RR', 0.42, 0.3)];
  return _trafficGroup({ body, glass, lamps, brake }, wheels, null, { x: 2.5, y: 3.3, z: 10.5 });
}
function makeTukTuk() {
  const YEL = 0xf0b41c, DARK = 0x1b1d22;
  const body = [
    rboxAt(1.3, 0.62, 2.3, 0, 0.58, 0, YEL, 0.3),                 // tub body
    rboxAt(1.24, 0.34, 1.5, 0, 1.28, -0.32, 0x23262e, 0.34),      // canopy
    gboxAt(1.32, 0.16, 2.32, 0, 0.34, 0, 0xc78f10),               // lower band
    boxAt(0.9, 0.1, 0.5, 0, 0.82, -0.62, 0x5a3a28),               // bench seat
    ballAt(0.3, 0, 1.02, 0.28, 0x2a4a8f, 0.85, 1.15, 0.7),        // driver torso
    ballAt(0.17, 0, 1.42, 0.3, 0xd23c3c, 1, 1.05, 1),             // helmet
    limbAt(-0.2, 1.05, 0.32, -0.3, 0.92, 0.78, 0.055, 0.045, 0x2a4a8f),
    limbAt(0.2, 1.05, 0.32, 0.3, 0.92, 0.78, 0.055, 0.045, 0x2a4a8f),
    boxAt(0.66, 0.05, 0.08, 0, 0.94, 0.8, DARK),                  // handlebar
    archAt(-0.64, 0.3, -0.8, 0.36), archAt(0.64, 0.3, -0.8, 0.36),
    boxAt(0.44, 0.14, 0.04, 0, 0.42, -1.17, 0xe9edf0),            // plate
  ];
  const glass = [boxAt(1.08, 0.52, 0.05, 0, 1.12, 0.72, 0xffffff)]; // windshield
  glass[0].rotateX(0); // (kept upright: tuk-tuk screens are near-vertical)
  const lamps = [
    ballAt(0.11, 0, 0.68, 1.16, 0xfff3d0, 1.25, 1, 0.5),          // headlamp
    boxAt(0.16, 0.1, 0.05, -0.5, 0.62, 1.14, 0xff9a1a),
    boxAt(0.16, 0.1, 0.05, 0.5, 0.62, 1.14, 0xff9a1a),
  ];
  const brake = [boxAt(0.5, 0.14, 0.05, 0, 0.66, -1.17, 0xe01008)];
  const wheels = [_trafficWheel(0, 0.85, 'F', 0.28, 0.14), _trafficWheel(-0.55, -0.8, 'RL', 0.28, 0.16), _trafficWheel(0.55, -0.8, 'RR', 0.28, 0.16)];
  return _trafficGroup({ body, glass, lamps, brake }, wheels, null, { x: 1.4, y: 1.7, z: 2.5 });
}
function makeBike() {
  const DARK = 0x1b1d22;
  const body = [
    ballAt(0.24, 0, 0.82, 0.18, 0xc22e2e, 0.72, 0.8, 1.7),        // fuel tank
    gboxAt(0.3, 0.12, 0.62, 0, 0.88, -0.38, DARK),                // seat
    limbAt(0, 0.42, 0.05, 0, 0.8, 0.42, 0.07, 0.055, 0x3a3f47),   // frame spine
    limbAt(-0.07, 0.34, 0.7, -0.07, 0.98, 0.52, 0.035, 0.03, 0x9aa4ae), // forks
    limbAt(0.07, 0.34, 0.7, 0.07, 0.98, 0.52, 0.035, 0.03, 0x9aa4ae),
    limbAt(0.14, 0.4, -0.1, 0.16, 0.42, -0.72, 0.05, 0.065, 0xb9c1ca),  // exhaust
    ballAt(0.3, 0, 1.18, -0.18, 0x2a4a8f, 0.95, 1.2, 0.75),       // rider torso
    ballAt(0.19, 0, 1.58, -0.08, 0xf0b41c, 1, 1.05, 1.1),         // helmet
    boxAt(0.3, 0.09, 0.05, 0, 1.58, 0.1, 0x14202e),               // visor
    limbAt(-0.24, 1.3, -0.05, -0.3, 1.02, 0.48, 0.06, 0.05, 0x2a4a8f), // arms
    limbAt(0.24, 1.3, -0.05, 0.3, 1.02, 0.48, 0.06, 0.05, 0x2a4a8f),
    limbAt(-0.18, 0.98, -0.3, -0.22, 0.55, 0.12, 0.075, 0.06, 0x23262e), // legs
    limbAt(0.18, 0.98, -0.3, 0.22, 0.55, 0.12, 0.075, 0.06, 0x23262e),
    boxAt(0.62, 0.05, 0.07, 0, 1.02, 0.5, DARK),                  // handlebar
    archAt(0, 0.34, 0.7, 0.4, 0xc22e2e),                          // front mudguard
  ];
  const lamps = [ballAt(0.1, 0, 0.9, 0.62, 0xfff3d0, 1.1, 1, 0.55)];
  const brake = [boxAt(0.2, 0.12, 0.05, 0, 0.82, -0.7, 0xe01008)];
  const wheels = [_trafficWheel(0, 0.7, 'F', 0.33, 0.09), _trafficWheel(0, -0.7, 'R', 0.33, 0.11)];
  return _trafficGroup({ body, glass: [], lamps, brake }, wheels, null, { x: 0.8, y: 1.7, z: 2.0 });
}
function makeAmbulance() {
  const WHITE = 0xeef0f2, RED = 0xc81e28, DARK = 0x1b1d22;
  const body = [
    rboxAt(2.2, 1.7, 3.4, 0, 1.62, -0.75, WHITE, 0.22),           // patient box
    rboxAt(2.14, 1.05, 1.9, 0, 1.02, 1.55, WHITE, 0.3),           // cab
    rboxAt(2.16, 0.34, 5.0, 0, 0.42, 0, 0xd4d9de, 0.18),          // lower band
    gboxAt(2.24, 0.24, 5.02, 0, 0.98, 0, RED),                    // side stripe
    boxAt(1.5, 0.34, 0.08, 0, 0.72, 2.52, DARK),                  // grille
    boxAt(2.1, 0.26, 0.1, 0, 0.4, 2.52, DARK),                    // bumpers
    boxAt(2.1, 0.26, 0.1, 0, 0.4, -2.52, DARK),
    boxAt(0.56, 0.18, 0.04, 0, 0.62, -2.56, 0xe9edf0),            // rear plate
    boxAt(0.05, 1.5, 0.05, 0, 1.62, -2.47, 0xb9c1ca),             // rear door seam
  ];
  for (const side of [-1, 1]) {
    body.push(boxAt(0.06, 0.72, 0.26, side * 1.12, 1.72, -0.7, RED));   // red crosses
    body.push(boxAt(0.06, 0.26, 0.72, side * 1.12, 1.72, -0.7, RED));
    body.push(archAt(side * 1.09, 0.4, 1.6, 0.48));
    body.push(archAt(side * 1.09, 0.4, -1.6, 0.48));
    body.push(boxAt(0.26, 0.04, 0.04, side * 1.2, 1.62, 2.15, DARK));   // mirrors
    body.push(boxAt(0.07, 0.34, 0.18, side * 1.3, 1.52, 2.15, DARK));
  }
  const glass = [
    boxAt(1.9, 0.72, 0.07, 0, 1.62, 2.42, 0xffffff),              // windshield
    gboxAt(2.22, 0.55, 1.5, 0, 1.66, 1.55, 0xffffff),             // cab side glass
    boxAt(0.05, 0.5, 0.9, -1.11, 1.95, -1.7, 0xffffff),           // box windows
    boxAt(0.05, 0.5, 0.9, 1.11, 1.95, -1.7, 0xffffff),
    boxAt(0.7, 0.55, 0.05, -0.5, 1.95, -2.46, 0xffffff),          // rear door windows
    boxAt(0.7, 0.55, 0.05, 0.5, 1.95, -2.46, 0xffffff),
  ];
  const lamps = [
    boxAt(0.5, 0.26, 0.06, -0.78, 0.82, 2.54, 0xfff3d0),
    boxAt(0.5, 0.26, 0.06, 0.78, 0.82, 2.54, 0xfff3d0),
    boxAt(0.2, 0.18, 0.06, -1.02, 0.82, 2.54, 0xff9a1a),
    boxAt(0.2, 0.18, 0.06, 1.02, 0.82, 2.54, 0xff9a1a),
  ];
  const brake = [
    boxAt(0.34, 0.5, 0.06, -0.92, 1.05, -2.54, 0xe01008),
    boxAt(0.34, 0.5, 0.06, 0.92, 1.05, -2.54, 0xe01008),
  ];
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.06, 0.34),
    new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.6, metalness: 0.2 }));
  barBase.position.set(0, 2.52, 1.1);
  const barR = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.3), new THREE.MeshBasicMaterial({ color: 0xff2a22 }));
  trafficBlinkMats.red.push(barR.material);
  barR.position.set(-0.3, 2.62, 1.1);
  const barB = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.3), new THREE.MeshBasicMaterial({ color: 0x2244ff }));
  trafficBlinkMats.blue.push(barB.material);
  barB.position.set(0.3, 2.62, 1.1);
  const wheels = [_trafficWheel(-0.95, 1.6, 'FL', 0.4, 0.28), _trafficWheel(0.95, 1.6, 'FR', 0.4, 0.28), _trafficWheel(-0.95, -1.6, 'RL', 0.4, 0.28), _trafficWheel(0.95, -1.6, 'RR', 0.4, 0.28)];
  return _trafficGroup({ body, glass, lamps, brake }, wheels, [barBase, barR, barB], { x: 2.2, y: 2.8, z: 5.2 });
}
const PRIMITIVE_TRAFFIC = { bus: makeBus, tuktuk: makeTukTuk, bike: makeBike, ambulance: makeAmbulance };
function registerPrimitiveTraffic() {
  for (const [name, build] of Object.entries(PRIMITIVE_TRAFFIC)) {
    const g = build();
    trafficTemplates.set(name, { scene: g, scale: 1, wheels: [], wheelRadius: 0.32, size: g.userData.size });
  }
}
// Weighted spawn pool: the six GLBs plus the four primitives (bikes rare,
// buses common enough to notice).
const TRAFFIC_WEIGHTS = ['sedan', 'sedan', 'taxi', 'taxi', 'van', 'suv', 'truck', 'police', 'bus', 'bus', 'tuktuk', 'tuktuk', 'bike', 'ambulance'];

// Parked cars along the curb (city only; hidden on other maps by setMap).
const parkedCars = [];
// Task F: parked cars never move their wheels, so each GLB clone
// (10-20 meshes) merges by material into a handful of meshes.
// Geometry is baked relative to the model root; the returned group
// carries the same transform + collision userData as the clone did.
function mergeStaticModel(model) {
  model.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const byMat = new Map();
  model.traverse(o => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    // Multi-material GLB meshes keep their groups: fall back to the
    // unmerged clone for that car rather than risk a broken merge.
    if (mats.length !== 1) { byMat.set(null, null); return; }
    let g = o.geometry.clone();
    if (g.index) g = g.toNonIndexed();
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name); // v1.8: keep vertex colours (traffic light details)
    }
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const key = mats[0];
    if (!byMat.has(key)) byMat.set(key, []);
    byMat.get(key).push(g);
  });
  if (byMat.has(null) || !byMat.size) return model;
  const group = new THREE.Group();
  for (const [mat, parts] of byMat) {
    const mergedGeo = parts.length === 1 ? parts[0] : mergeGeometries(parts);
    if (!mergedGeo) return model;
    const mesh = new THREE.Mesh(mergedGeo, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.position.copy(model.position);
  group.rotation.copy(model.rotation);
  group.scale.copy(model.scale);
  group.userData = model.userData;
  return group;
}
function addParkedCars() {
  const names = [...trafficTemplates.keys()];
  if (!names.length) return;
  segments.forEach((seg, i) => {
    if (i % 2 !== 0) return; // Phase D: parked on every other segment (was every 3rd)
    const names = [...trafficTemplates.keys()];
    const addOne = (side) => {
      const tpl = trafficTemplates.get(pick(names));
      const model = tpl.scene.clone();
      applyTrafficVariant(model, tpl); // v1.8 Phase 3: paint variety at the curb
      model.scale.setScalar(tpl.scale);
      model.rotation.y = Math.PI + rnd(-0.03, 0.03); // parked facing the same way as traffic
      model.position.set(side * 4.9, 0, rnd(-14, 14));
      // Audit C1: parked cars need their real footprint for collision
      // (update() reads these — same approach as traffic).
      model.userData.parkedHalfLen = tpl.size.z / 2;
      model.userData.parkedHalfWidth = tpl.size.x / 2;
      const parked = mergeStaticModel(model); // Task F merged by material
      seg.add(parked);
      parkedCars.push(parked);
    };
    addOne(i % 4 === 0 ? -1 : 1);
    if (Math.random() < 0.25) addOne(i % 4 === 0 ? 1 : -1); // second car, opposite curb
  });
}
function spawnTraffic(z) {
  const names = TRAFFIC_WEIGHTS.filter(n => trafficTemplates.has(n));
  if (!names.length) return;
  const slot = trafficPool.find(t => !t.active);
  if (!slot) return;
  // avoid same-lane pileups near the spawn point
  // Audit m2: if every lane tried is blocked, SKIP the spawn this tick —
  // never spawn on top of another car (was: spawn in the last-picked lane
  // anyway after 6 failed tries).
  let lane = pick(LANES), tries = 0;
  while (trafficPool.some(t => t.active && Math.abs(t.group.position.x - lane) < 1 && Math.abs(t.z - z) < 60)) {
    if (++tries >= 6) return;
    lane = pick(LANES);
  }
  // Phase F fairness: cars in DIFFERENT lanes must be staggered >= 45 m
  // in z at spawn, so they can never enter the 85 m approach window
  // together (at most 2 of 3 lanes occupied at once — a free lane always
  // exists). A parked car near the spawn z blocks its lane for this spawn,
  // so traffic + a parked car can never close the last lane together.
  tries = 0;
  while (tries < 6) {
    const crossBlocked = trafficPool.some(t => t.active && Math.abs(t.group.position.x - lane) >= 1 && Math.abs(t.z - z) < 45);
    // Phase F fairness (convoy bot found a 3-lane wall at z=-85): a parked
    // car blocks a spawn within 20 m at ANY lane — the old check only
    // blocked the parked car's own lane, so traffic could spawn 5 m from a
    // parked car in another lane and the two would drift into the approach
    // window together with a third car. 20 m (not 50): parked pairs sit
    // ~85 m apart, so a 50 m exclusion covered the whole spawn window and
    // stopped ALL city traffic spawning (PF-04 regression, maxActive 0).
    // The runtime cross-lane cap freezes any gap that converges below 20 m,
    // so a 20 m spawn floor is what the invariant needs.
    const parkedBlocked = currentMap.id === 'city' && parkedCars.some(m => {
      const pz = (m.parent ? m.parent.position.z : 0) + m.position.z;
      return (Math.abs(pz - z) < 50 && Math.abs(m.position.x - lane) < 2.2) || Math.abs(pz - z) < 20;
    });
    if (!crossBlocked && !parkedBlocked) break;
    if (++tries >= 6) return;
    lane = pick(LANES); z = rnd(-340, -300);
  }
  // Task H: on Snow Peaks some trucks are snowploughs (truck GLB +
  // procedural blade, slower, snow spray in update()).
  const name = (currentMap.id === 'snow' && trafficTemplates.has('truck') && Math.random() < 0.22)
    ? 'snowplough' : pick(names);
  const tpl = trafficTemplates.get(name === 'snowplough' ? 'truck' : name);
  slot.group.clear();
  const model = tpl.scene.clone();
  applyTrafficVariant(model, tpl);
  model.scale.setScalar(tpl.scale);
  model.rotation.y = Math.PI; // Kenney cars face +Z natively; we drive toward -Z
  slot.group.add(model);
  slot.halfLen = tpl.size.z / 2; slot.halfWidth = tpl.size.x / 2; // Audit C2
  slot.wheelRadius = tpl.wheelRadius || 0.32; // Audit m25
  bindTrafficSlot(slot, model); // v1.11 P4 wheels/detail/brake binding
  slot.group.position.set(lane + rnd(-0.3, 0.3), roadHeightAtZ(z), z);
  slot.speedKmh = name === 'snowplough' ? rnd(38, 52) : rnd(45, 95);
  if (name === 'snowplough') { slot.halfLen += 0.55; attachPlough(slot); }
  slot._effSpeed = slot.speedKmh; // Audit m30: effective (following-capped) speed, recomputed each frame
  slot.active = true; slot.passed = false; slot.z = z; slot._type = name;
  slot.group.visible = true;
}

// ================= PLAYER CAR (Vinish GLB per car, see data/cars.js) =================
const carGroup = new THREE.Group();
const carBody = new THREE.Group(); // GLB scene goes here, rotated so front faces -Z
carGroup.add(carBody);
scene.add(carGroup);
// Phase B: soft contact (blob) shadow under the player car. The sun shadow
// alone is too soft/distant to ground the car on bright surfaces — on snow
// the white car floated. This dark ellipse follows the car and keeps the
// contact point readable on every map.
const blobShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({
    map: canvasTex(128, 128, (g, w, h) => {
      const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
      gr.addColorStop(0, 'rgba(0,0,0,.72)'); gr.addColorStop(0.55, 'rgba(0,0,0,.4)'); // v1.10 firmer grounding
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }), transparent: true, depthWrite: false, opacity: 0.6 }));
blobShadow.rotation.x = -Math.PI / 2; blobShadow.position.y = 0.02;
scene.add(blobShadow);
// v1.11 instanced contact shadows: every segment prop/building blob
// recorded at populate time (recordContactBlob) + traffic + parked cars,
// rendered as ONE InstancedMesh / one draw call on every preset.
// Per-instance alpha (instanceColor.r) carries blob strength x preset
// factor x distance fade, computed in syncContactShadows() with
// preallocated temps — no per-frame allocation. This is the baked-AO
// floor that replaces the shadow map on Low (strong) and tightens
// grounding under the real shadows on Medium+ (gentler).
const CONTACT_MAX = 640;
const contactMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: {
    map: { value: canvasTex(128, 128, (g, w, h) => {
      const gr = g.createRadialGradient(64, 64, 3, 64, 64, 63);
      gr.addColorStop(0, 'rgba(0,0,0,.88)'); gr.addColorStop(0.55, 'rgba(0,0,0,.46)');
      gr.addColorStop(0.82, 'rgba(0,0,0,.15)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }) },
    uPreset: { value: 1 }, // Low 1 / Medium .72 / High .6 / Ultra .55 (applyGraphics)
    uNight: { value: 1 },  // contact darkening eases at night (applyWeatherVisuals)
  },
  vertexShader: `varying vec2 vUv; varying float vA;
    void main(){ vUv = uv; vA = instanceColor.r;
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D map; uniform float uPreset; uniform float uNight;
    varying vec2 vUv; varying float vA;
    void main(){ float a = texture2D(map, vUv).a * vA * uPreset * uNight;
      if (a < 0.004) discard;
      gl_FragColor = vec4(vec3(0.015, 0.012, 0.02), a); }`,
});
const contactGeo = new THREE.PlaneGeometry(1, 1);
contactGeo.rotateX(-Math.PI / 2);
const contactInst = new THREE.InstancedMesh(contactGeo, contactMat, CONTACT_MAX);
contactInst.frustumCulled = false;
contactInst.renderOrder = 2; // above road patches/crosswalks, below glow sprites
contactInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
{
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const black = new THREE.Color(0, 0, 0);
  for (let i = 0; i < CONTACT_MAX; i++) { contactInst.setMatrixAt(i, zero); contactInst.setColorAt(i, black); }
  contactInst.instanceColor.setUsage(THREE.DynamicDrawUsage);
}
scene.add(contactInst);
let contactCount = 0; // live instances last sync (graphicsState hook)
const _cm = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _cp = new THREE.Vector3(), _cs = new THREE.Vector3();
const _cc = new THREE.Color();
function syncContactShadows() {
  // Shadow offset direction: away from the sun, horizontal component.
  const hl = Math.hypot(SUN_DIR.x, SUN_DIR.z) || 1;
  const ox = -SUN_DIR.x / hl, oz = -SUN_DIR.z / hl;
  let n = 0;
  const put = (x, y, z, sx, sz, strength, off) => {
    if (n >= CONTACT_MAX || z < -235 || z > 45) return;
    const fade = Math.max(0, Math.min(1, (235 + z) / 75)); // melt into fog, never a dark patch in haze
    if (fade <= 0.01) return;
    _cp.set(x + ox * off, y, z + oz * off);
    _cs.set(sx, 1, sz);
    _cm.compose(_cp, _cq, _cs);
    contactInst.setMatrixAt(n, _cm);
    contactInst.setColorAt(n, _cc.setRGB(strength * fade, 0, 0));
    n++;
  };
  for (const seg of segments) {
    if (!seg.visible) continue;
    const blobs = seg.userData.contactBlobs;
    if (!blobs) continue;
    for (const b of blobs) put(b.x, b.y, seg.position.z + b.z, b.sx, b.sz, b.strength, b.off);
  }
  for (const slot of trafficPool) {
    if (!slot.active || !slot.group.visible) continue;
    const gp = slot.group.position;
    put(gp.x, gp.y + 0.035, gp.z, slot.halfWidth * 2 + 0.75, slot.halfLen * 2 + 0.75, 0.62, 0.35); // v1.11 P4 firmer vehicle grounding
  }
  if (currentMap.id === 'city') {
    for (const car of parkedCars) {
      if (!car.visible || !car.parent || !car.parent.visible) continue;
      put(car.position.x, 0.035, car.parent.position.z + car.position.z,
        (car.userData.parkedHalfWidth || 0.95) * 2 + 0.7,
        (car.userData.parkedHalfLen || 2.2) * 2 + 0.7, 0.6, 0.4);
    }
  }
  // v1.11 Phase 3: grounded world actors join the same instanced
  // contact layer (people/animals/stalls never float on Low).
  if (typeof WORLD_ACTORS !== 'undefined') for (const id in WORLD_ACTORS) {
    const a = WORLD_ACTORS[id];
    if (!a.active || !a.group.visible) continue;
    const gp = a.group.position, mx = a.group.scale.x || 1;
    if (a.blobs) for (const [bx, bz, sx, sz, st] of a.blobs)
      put(gp.x + bx * mx, gp.y + 0.045, gp.z + bz, sx, sz, st || 0.42, 0.3);
    if ((id === 'rabbit' || id === 'roadrunner') && a.anim[0]) {
      const o = a.anim[0].obj;
      put(gp.x + o.position.x, gp.y + 0.045, gp.z + o.position.z, 0.85, 1.05, 0.4, 0.2);
    }
    if (id === 'construction' || id === 'roadworks') {
      for (const c of a.cones) put(c.position.x, gp.y + 0.04, gp.z + c.userData.localZ, 0.7, 0.7, 0.36, 0.15);
      const dig = a.group.children[a.cones.length + 2];
      if (dig) put(dig.position.x, gp.y + 0.04, gp.z + dig.position.z, 2.4, 3.4, 0.5, 0.4);
    }
  }
  if (typeof deerGroup !== 'undefined' && deerGroup.visible) {
    const d = deerGroup.children[0];
    put(d.position.x, deerGroup.position.y + 0.045, deerGroup.position.z, 1.15, 1.9, 0.44, 0.3);
  }
  contactCount = n;
  contactInst.count = n;
  contactInst.visible = n > 0;
  contactInst.instanceMatrix.needsUpdate = true;
  if (contactInst.instanceColor) contactInst.instanceColor.needsUpdate = true;
}
// Extras (plates, grille text, headlight beams) live on carBody, NOT carGroup:
// carBody pitches/rolls with the visual suspension, so plates must move with it
// — when they were on carGroup, braking pitch let the baked plate peek out.
const carExtras = new THREE.Group();
carBody.add(carExtras);
let wheels = { FL: null, FR: null, RL: null, RR: null };
let steeringWheel = null, steeringBaseQuat = null;
let carModelRoot = null; // GLB clone in the driving scene (garage clones are separate)
let cockpitEye = { x: -0.31, y: 1.09, z: 0.36 }; // driver's eye, recomputed per car
let wheelRadius = 0.3;
let carReady = false;
const modelCache = new Map(); // car id -> loaded gltf (shared by driving scene + garage)

// Audit C3: the APX 001 plate + POCKET grille textures are identical on
// every car flip, so they are built once and reused — rebuilding them per
// flip leaked a CanvasTexture (and its GPU upload) every time.
let _plateTexCache = null, _pocketTexCache = null;
function plateTex() {
  if (_plateTexCache) return _plateTexCache;
  _plateTexCache = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#f4f6f2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1e7a34'; g.fillRect(0, 0, 34, h); // green strip (green-strip style)
    g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(17, 16, 7, 0, 7); g.fill();
    g.fillStyle = '#14304a'; g.font = 'bold 34px Arial'; g.textAlign = 'center';
    g.fillText('APX 001', 148, 44);
    g.strokeStyle = '#14304a'; g.lineWidth = 3; g.strokeRect(1, 1, w - 2, h - 2);
  });
  return _plateTexCache;
}
function pocketTex() {
  if (_pocketTexCache) return _pocketTexCache;
  _pocketTexCache = canvasTex(256, 48, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    // Phase C: pure-white letters with a dark outline — on the Hot
    // Hatchback the text sits on the dark honeycomb grille, and the old
    // light-grey fill washed out to a ghost.
    g.fillStyle = '#ffffff'; g.strokeStyle = 'rgba(20,20,24,.85)'; g.lineWidth = 3;
    g.font = 'bold 36px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.strokeText('P O C K E T', w / 2, h / 2);
    g.fillText('P O C K E T', w / 2, h / 2);
  });
  return _pocketTexCache;
}
// Audit C3: disposal helper for car loads. A cloned GLB SHARES its geometry
// and most materials with the cached model (modelCache) — those must NEVER
// be disposed, or the cached car breaks. Only assets created per load are
// disposed: paint materials (styleCarModel builds a fresh MeshPhysicalMaterial
// per clone), plate/cover/grille/beam materials + their PlaneGeometries, and
// the garage reflection's merged geometry. Creators tag those assets with
// userData.ownMat / userData.ownGeo; this helper disposes exactly the tagged
// ones (material.dispose() never touches a shared .map texture, so the cached
// plate textures and the shared glow texture survive).
function _ownMat(m) { m.userData.ownMat = true; return m; }
function _ownGeo(g) { g.userData.ownGeo = true; return g; }
function disposeOwnedAssets(root) {
  if (!root) return;
  root.traverse(o => {
    if (!o.isMesh && !o.isSprite) return;
    if (o.geometry && o.geometry.userData && o.geometry.userData.ownGeo) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) if (m && m.userData && m.userData.ownMat) m.dispose();
  });
}
function addCarPlates(car, target = carExtras, modelSpace = false) {
  if (!car.plate) return; // only the Pocket Rocket gets APX 001 plates + POCKET grille text
  const plate = plateTex();
  // Phase 5 cockpit fix (2nd pass): these plate materials are added AFTER
  // styleCarModel runs, so they never got its envMapIntensity clamp — they
  // kept env 1.0 and the white front plate glowed through the windshield
  // at the bottom of the cockpit frame. Tone them down like everything else.
  const pm = _ownMat(new THREE.MeshStandardMaterial({ map: plate, roughness: 0.4, metalness: 0.2, envMapIntensity: 0.3 }));
  // Phase C: plate/grille positions come from the car's `plates` config
  // (data/cars.js), measured from that car's GLB (model space, front +Z).
  // Defaults are the old retro car's values. A body-colour/dark cover
  // slightly larger than the baked plate sits just proud of it, then the
  // LEA plate sits on the cover — one plate, guaranteed.
  const P = car.plates || {};
  const frontY = P.frontY ?? 0.418, frontZ = P.frontZ ?? 1.806;
  const rearY = P.rearY ?? 0.803, rearZ = P.rearZ ?? 1.812;
  const grilleY = P.grilleY ?? 0.64, grilleZ = P.grilleZ ?? 1.85;
  const rearDark = P.rearDark ?? true, coverW = P.coverW ?? 0.50;
  const coverMat = _ownMat(new THREE.MeshStandardMaterial({ color: car._customPaint !== undefined ? car._customPaint : car.paint, roughness: 0.4, metalness: 0.05, envMapIntensity: 0.4 }));
  const darkCoverMat = _ownMat(new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.5, metalness: 0.1, envMapIntensity: 0.3 }));
  // Rear: on the old car the baked plate sat on a black trunk band, so the
  // cover was black to blend in; on the Hot Hatchback the tailgate is
  // white, so the rear cover is white (rearDark false).
  // `modelSpace` (garage: the extras are children of the model, so front is
  // +Z and the planes face outward unrotated) vs carBody space (driving:
  // front is -Z, front planes are rotated PI). The garage never added the
  // plates before — the showroom car showed the baked "HATCH 73" plate.
  const s = modelSpace ? 1 : -1; // front direction in the target's space
  const rearCover = new THREE.Mesh(_ownGeo(new THREE.PlaneGeometry(0.56, 0.20)), rearDark ? darkCoverMat : coverMat);
  rearCover.position.set(0, rearY, s * -(rearZ - 0.006));
  if (modelSpace) rearCover.rotation.y = Math.PI;
  const rear = new THREE.Mesh(_ownGeo(new THREE.PlaneGeometry(0.50, 0.15)), pm);
  rear.position.set(0, rearY, s * -rearZ);
  if (modelSpace) rear.rotation.y = Math.PI;
  // Front: baked plate is on the white bumper, so the cover is body white.
  const frontCover = new THREE.Mesh(_ownGeo(new THREE.PlaneGeometry(coverW, 0.16)), coverMat);
  frontCover.position.set(0, frontY, s * (frontZ - 0.006));
  const front = new THREE.Mesh(_ownGeo(new THREE.PlaneGeometry(0.46, 0.14)), pm);
  front.position.set(0, frontY, s * frontZ);
  if (!modelSpace) front.rotation.y = Math.PI;
  const grille = new THREE.Mesh(_ownGeo(new THREE.PlaneGeometry(0.72, 0.13)),
    _ownMat(new THREE.MeshBasicMaterial({ map: pocketTex(), transparent: true })));
  grille.position.set(0, grilleY, s * grilleZ);
  if (!modelSpace) grille.rotation.y = Math.PI;
  target.add(rearCover, rear, frontCover, front, grille);
}
let headlightBeams = []; // additive beam planes (hidden in cockpit — they flood the view)
let headlightCones = []; // Task F volumetric-look cones (additive, no real light)
function headlightConesVisible() { return headlightCones.some(c => c.visible); }
function addHeadlightBeams(car) {
  // Soft additive cones, no extra real lights. Sized from the car's own width/length.
  headlightBeams = [];
  headlightCones = [];
  const beamMat = _ownMat(new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffe9b0, transparent: true, opacity: 0.032, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); // v1.11 P4 faint pool, not solid slabs
  for (const s of [-1, 1]) {
    const beam = new THREE.Mesh(_ownGeo(new THREE.PlaneGeometry(1.1, 5.5)), beamMat);
    beam.rotation.x = -Math.PI / 2; beam.rotation.z = s * 0.08;
    beam.position.set(s * car.width * 0.26, 0.32, -(car.length / 2) - 2.75);
    beam.visible = !!save.settings.headlights && !cockpitShouldHide(); // Phase F: beams only with headlights on
    headlightBeams.push(beam);
    carExtras.add(beam);
    // Task F: open cone from the lamp forward (apex at the lamp, base
    // 9 m ahead). Opacity is driven by darkness/fog/rain in
    // applyWeatherVisuals; hidden on Low and in cockpit (floods view).
    const coneGeo = new THREE.ConeGeometry(0.8, 9, 20, 1, true);
    coneGeo.rotateX(Math.PI / 2); // apex toward +Z (the lamp), base forward
    const cone = new THREE.Mesh(_ownGeo(coneGeo), _ownMat(new THREE.MeshBasicMaterial({
      color: 0xffe9b0, transparent: true, opacity: 0.08,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide, fog: false })));
    cone.position.set(s * car.width * 0.26, 0.55, -(car.length / 2) - 4.5);
    cone.visible = false;
    headlightCones.push(cone);
    carExtras.add(cone);
  }
  applyHeadlights();
}
// Phase C: point the driver-side instrument cluster at the top-left cell of
// the model's own baked screens atlas (round black speedo + red-needle
// tachometer, "0 km/h" + P) instead of whichever cell that car shipped
// with (beige speedo on the old retro car, digital cluster on the
// sedan/SUV). The atlas is identical in every Vinish car (md5
// 9dca117b586a4549a60bbdca88f7ed69), the Screens mesh is always two
// side-by-side quads (8 verts, split cleanly in x), and the centre display
// keeps its nav-map cell untouched. The dial face is still a baked texture,
// so the needles do not move -- the live speed is the HUD speedometer, as
// before. Idempotent: re-running maps the cell onto itself.
function remapClusterUVs(mesh) {
  const g = mesh.geometry;
  if (!g || !g.attributes.uv || !g.attributes.position || g.userData._clusterRemapped) return;
  const pos = g.attributes.position, uv = g.attributes.uv;
  let xMin = Infinity, xMax = -Infinity;
  for (let i = 0; i < pos.count; i++) { xMin = Math.min(xMin, pos.getX(i)); xMax = Math.max(xMax, pos.getX(i)); }
  const midX = (xMin + xMax) / 2;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, n = 0;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getX(i) < midX) continue; n++;
    u0 = Math.min(u0, uv.getX(i)); u1 = Math.max(u1, uv.getX(i));
    v0 = Math.min(v0, uv.getY(i)); v1 = Math.max(v1, uv.getY(i));
  }
  if (!n || u1 - u0 < 0.05 || v1 - v0 < 0.05) return;
  const TU0 = 0.002, TU1 = 0.498, TV0 = 0.002, TV1 = 0.248;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getX(i) < midX) continue;
    uv.setXY(i, TU0 + (uv.getX(i) - u0) / (u1 - u0) * (TU1 - TU0),
                TV0 + (uv.getY(i) - v0) / (v1 - v0) * (TV1 - TV0));
  }
  uv.needsUpdate = true;
  g.userData._clusterRemapped = true;
}


// v1.8 Phase 3: driving-car light/exhaust extras. Glow sprites are small
// and opacity-driven (no bloom blobs); exhaust flames are soft additive
// cones in the customise flame colour when one is chosen, otherwise a
// friendly nitro blue. All live on carExtras so they pitch/roll with the
// body, and all hide in the cockpit (refreshCockpitVisibility).
let carLightMats = null; // {ledFront, brake, caliper, amber} of the driving car
let brakeGlowSprites = [], headGlowSprites = [], exhaustFlames = [];
let _caliperHeat = 0, _flameLevel = 0;
function addVehicleExtras(car) {
  brakeGlowSprites = []; headGlowSprites = []; exhaustFlames = [];
  const glow = (color, x, y, z, scale) => {
    const sp = new THREE.Sprite(_ownMat(new THREE.SpriteMaterial({
      map: glowTex, color, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false })));
    sp.position.set(x, y, z); sp.scale.setScalar(scale); sp.visible = false;
    carExtras.add(sp);
    return sp;
  };
  for (const side of [-1, 1]) {
    brakeGlowSprites.push(glow(0xff2a18, side * car.width * 0.33, car.height * 0.55, car.length / 2 + 0.06, 0.6));
    headGlowSprites.push(glow(0xffe9b0, side * car.width * 0.32, car.height * 0.48, -(car.length / 2 + 0.06), 0.85));
    const flameGeo = new THREE.ConeGeometry(0.1, 0.6, 12, 1, true);
    flameGeo.rotateX(Math.PI / 2); // apex rearward (+Z), base at the exhaust tip
    const flame = new THREE.Mesh(_ownGeo(flameGeo), _ownMat(new THREE.MeshBasicMaterial({
      color: 0x35b6ff, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })));
    flame.position.set(side * car.width * 0.27, 0.3, car.length / 2 + 0.3);
    flame.visible = false;
    carExtras.add(flame);
    exhaustFlames.push(flame);
  }
}
function updateVehicleLights(dt, brake, gas, playing) {
  const night = 1 - todCurrent;
  const headOn = !!save.settings.headlights;
  const k = Math.min(1, dt * 14); // fast attack, no per-frame allocation
  if (carLightMats) {
    if (carLightMats.ledFront) {
      const target = headOn ? 1.9 : 0.65 + 0.4 * night; // DRL signature by day, full with headlights (v1.11 P4)
      carLightMats.ledFront.emissiveIntensity += (target - carLightMats.ledFront.emissiveIntensity) * k;
    }
    if (carLightMats.brake) {
      const target = (brake && playing) ? 3.2 : (headOn || night > 0.4) ? 1.0 : 0.3; // v1.11 P4: dim lens by day, clear brake step
      carLightMats.brake.emissiveIntensity += (target - carLightMats.brake.emissiveIntensity) * k;
    }
    if (carLightMats.amber) {
      // Indicator: blinks on the steering side's lamp material while the
      // player steers hard; steady under Reduce Motion (no flashing).
      const indicating = playing && Math.abs(G.steer) > 0.38;
      const on = save.settings.reduceMotion ? indicating
        : indicating && (G.time * 1.6) % 1 < 0.55;
      const target = on ? 2.0 : 0.3;
      carLightMats.amber.emissiveIntensity += (target - carLightMats.amber.emissiveIntensity) * Math.min(1, dt * 18);
    }
    if (carLightMats.caliper) {
      _caliperHeat = THREE.MathUtils.clamp(
        _caliperHeat + ((brake && playing && G.kmh > 40) ? dt * 0.3 : -dt * 0.07), 0, 1);
      carLightMats.caliper.emissiveIntensity = _caliperHeat * 0.55;
    }
  }
  const hide = cockpitShouldHide();
  const brakeGlow = hide ? 0 : (brake && playing) ? 0.38 : (headOn || night > 0.4) ? 0.1 : 0; // v1.11
  for (const sp of brakeGlowSprites) {
    sp.material.opacity += (brakeGlow - sp.material.opacity) * k;
    sp.visible = sp.material.opacity > 0.02;
  }
  const headGlow = hide || !headOn ? 0 : 0.16 + 0.3 * night;
  for (const sp of headGlowSprites) {
    sp.material.opacity += (headGlow - sp.material.opacity) * k;
    sp.visible = sp.material.opacity > 0.02;
  }
  // Exhaust: nitro burst (blue, or the customise flame colour) and a
  // gentler flame while accelerating when a flame colour is chosen.
  const flameCol = save.custom?.[currentCar.id]?.flame;
  const nitro = NITRO.active > 0;
  const flameOn = playing && !hide && (nitro || (flameCol && gas && G.kmh > 15));
  _flameLevel += ((flameOn ? 1 : 0) - _flameLevel) * Math.min(1, dt * 10);
  const flicker = save.settings.reduceMotion ? 1 : 0.85 + 0.3 * Math.sin(G.time * 47) * Math.sin(G.time * 31 + 1.7);
  for (const f of exhaustFlames) {
    f.visible = _flameLevel > 0.03;
    if (!f.visible) continue;
    f.material.color.set(flameCol || 0x35b6ff);
    f.material.opacity = _flameLevel * (nitro ? 0.75 : 0.45);
    const len = _flameLevel * flicker * (nitro ? 1.5 : 0.9);
    f.scale.set(1, 1, Math.max(0.05, len));
  }
}

// v1.7.0 Task B: the Screens mesh is two quads sharing one material —
// the driver cluster quad (local +X side; world -X after the PI rotation)
// and the centre nav display. Clone the geometry for the driving car
// (the cached GLB geometry is shared with the garage, where the parked
// baked dial stays correct) and reorder the index centre-first, so the
// cockpit can drop just the frozen cluster quad from the draw range
// while the centre screen keeps rendering.
function prepareScreensMeshes(model) {
  screensMeshes = [];
  model.traverse(o => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (!mats.some(m => m && /^Screens$/i.test(m.name))) return;
    o.geometry = _ownGeo(o.geometry.clone());
    const pos = o.geometry.attributes.position;
    let xMin = Infinity, xMax = -Infinity;
    for (let i = 0; i < pos.count; i++) { xMin = Math.min(xMin, pos.getX(i)); xMax = Math.max(xMax, pos.getX(i)); }
    const midX = (xMin + xMax) / 2;
    const src = o.geometry.index ? [...o.geometry.index.array]
      : Array.from({ length: pos.count }, (_, i) => i);
    const centre = [], cluster = [];
    for (let i = 0; i + 2 < src.length; i += 3) {
      const cx = (pos.getX(src[i]) + pos.getX(src[i + 1]) + pos.getX(src[i + 2])) / 3;
      (cx > midX ? cluster : centre).push(src[i], src[i + 1], src[i + 2]);
    }
    if (centre.length && cluster.length) {
      o.geometry.setIndex([...centre, ...cluster]);
      o.userData._screensCentreCount = centre.length;
      o.userData._screensTotalCount = centre.length + cluster.length;
    }
    screensMeshes.push(o);
  });
}
function setBakedClusterVisible(v) {
  bakedClusterVisible = v;
  for (const o of screensMeshes) {
    if (o.userData._screensTotalCount === undefined) continue;
    o.geometry.setDrawRange(0, v ? o.userData._screensTotalCount : o.userData._screensCentreCount);
  }
}
// v1.7.0 Task B: anchor the live cluster on carBody at this car's
// measured dash position (data/cars.js clusterAnchor), facing the
// driver's eye. On carBody it pitches/rolls with the dash and wheel;
// camera-attached it swam against both. Yaw is derived from the eye so
// the dials face the driver on cars whose eye sits off the cluster axis.
function applyClusterAnchor(car) {
  const a = car.clusterAnchor || { x: cockpitEye.x - 0.08, y: cockpitEye.y - 0.18, z: cockpitEye.z - 0.94, scale: 1, tilt: -0.10 };
  clusterAnchor = { ...a };
  carBody.add(clusterPlane); // re-parent (carBody.clear() dropped it on car switch)
  clusterPlane.position.set(a.x, a.y, a.z);
  clusterPlane.scale.setScalar(a.scale || 1);
  clusterPlane.rotation.set(a.tilt !== undefined ? a.tilt : -0.10,
    Math.atan2(cockpitEye.x - a.x, cockpitEye.z - a.z), 0);
}

// Phase C (Garage 2.0): window tint — colour + env response per level.
// v1.8 Phase 3: clear is a proper dark automotive glass (was 0x2a3542 at
// GLB opacity 0.42, which washed pale against snow/desert and gave light
// cars no contrast). Opacity rises with tint level so the interior reads
// as a hint through the glass, never a fishbowl and never a black slab.
const TINTS = {
  clear: { color: 0x111a26, env: 1.0, opacity: 0.52, label: 'Clear' }, // v1.11 P4 smoked glass: interior hints through, sky reflects
  light: { color: 0x16202e, env: 1.05, opacity: 0.66, label: 'Light' },
  medium: { color: 0x101926, env: 0.85, opacity: 0.74, label: 'Medium' },
  dark: { color: 0x0a111c, env: 0.6, opacity: 0.84, label: 'Dark' },
};

// ================= v1.8 Phase 3: vehicle material system =================
// The Vinish GLBs are richly detailed: one Body group of ~52 single-
// material primitives (Paint/Gap/Glass/Chrome/lamps/interior...), four
// Wheel groups of 10 primitives each, a 2-primitive Steering_Wheel.
// Rendered as-is that is ~94 meshes and ~85 shadow casters for the player
// car alone. This system restyles every primitive into a small set of
// shared, clean materials and MERGES the static flat-colour primitives
// into vertex-colour buckets (matte / satin / metal / brake / rim...),
// keeping separate only what must move, glow, hide in the cockpit, or
// carry its own texture. Result: ~43 meshes per car, same geometry, same
// anchors, and materials the garage (Phase 4) can reuse as-is.
//
// Every material is cloned per instance (ownMat) — the cached GLB
// materials are never mutated, so the driving car and the garage car can
// hold different light states, and brake-light animation cannot leak
// into the showroom. Merged bucket geometry is ownGeo; textured
// primitives keep their shared cached geometry.

// Paint: real automotive response. The old gloss finish used metalness
// 0.5, which tints the specular reflection with the paint colour and
// halves the diffuse — under the garage's cyan rim light, Racing Yellow
// (#ffc400) reflected cyan x yellow = lime green. A dielectric basecoat
// (metalness ~0.08) under a neutral clearcoat keeps the colour true in
// every map and in the showroom; metallic/chameleon keep their character
// through env reflection and iridescence instead of a hue shift (the old
// chameleon offsetHSL(+0.03) also pushed yellow toward green).
function makePaintMaterial(hex, finish) {
  const col = new THREE.Color(hex);
  const lum = 0.299 * col.r + 0.587 * col.g + 0.114 * col.b; // linear-space luminance proxy
  const low = effectiveQuality() === 'low';
  const m = low
    ? new THREE.MeshStandardMaterial({ color: col })
    : new THREE.MeshPhysicalMaterial({ color: col });
  m.name = 'Paint';
  // v1.11 Phase 4: finishes tuned per type — metallic keeps flake sparkle
  // through env + clearcoat at lower metalness so the hue stays true in
  // garage and game; matte is satin (real matte wraps still sheen at
  // grazing angles); gloss roughness up a step so white paint holds panel
  // modelling under the showroom key instead of blowing to flat white.
  if (finish === 'matte') {
    m.metalness = 0.0; m.roughness = 0.62;
    if (m.clearcoat !== undefined) { m.clearcoat = 0.08; m.clearcoatRoughness = 0.55; }
    m.envMapIntensity = 0.38;
  } else if (finish === 'metallic') {
    m.metalness = 0.55; m.roughness = 0.34;
    if (m.clearcoat !== undefined) { m.clearcoat = 0.9; m.clearcoatRoughness = 0.12; }
    m.envMapIntensity = 1.05;
  } else if (finish === 'chameleon') {
    m.metalness = 0.5; m.roughness = 0.28;
    if (m.clearcoat !== undefined) {
      m.clearcoat = 1.0; m.clearcoatRoughness = 0.08;
      m.iridescence = 0.55; m.iridescenceIOR = 1.3;
    }
    m.envMapIntensity = 1.0;
  } else { // gloss (default)
    m.metalness = 0.12; m.roughness = 0.31;
    if (m.clearcoat !== undefined) { m.clearcoat = 1.0; m.clearcoatRoughness = 0.09; }
    // Near-white paint picks up the sky tint through the env map (mint in
    // the forest, pink in the city) and camouflages against snow/desert;
    // a gentler env response + the dark glass/trim/arches around it keep
    // light cars readable. Dark paint needs the env to define its shape.
    m.envMapIntensity = lum > 0.55 ? 0.5 : lum > 0.25 ? 0.66 : lum > 0.08 ? 0.85 : 1.0; // v1.11 P4: light paint holds modelling, dark paint needs env for shape
  }
  return _ownMat(m);
}

// Flat-colour restyle table: GLB material name -> [bucket, sRGB hex].
// Buckets share one material each; the hex is baked as a vertex colour.
// Near-black GLB colours are lifted a step so panel gaps, arches and the
// interior read as shaped trim instead of black slabs, while staying
// dark enough to contrast light paint.
const VEHICLE_FLAT = {
  Gap: ['matte', 0x17181d], Arch: ['matte', 0x101114], Under: ['matte', 0x1b1d21],
  Chassis: ['matte', 0x22252b], Dark: ['matte', 0x191b1f], Handle_Cup: ['matte', 0x24262c],
  Speaker: ['matte', 0x26282e], Belt: ['matte', 0x2a2c31], Carpet: ['matte', 0x4a443d],
  Headliner: ['matte', 0x8f887d], Headliner_Dark: ['matte', 0x53545b], Pad: ['matte', 0x33302b],
  Lamp_Black: ['matte', 0x141519], Lamp_Wall: ['matte', 0x1d1f24], Plate_Back: ['matte', 0x1a1b1f],
  Screen_Edge: ['matte', 0x101216],
  Piano: ['satin', 0x363a42], Grille_Frame: ['satin', 0x22242a], Belt_Red: ['satin', 0xa31621],
  Wood: ['satin', 0x6b4a2f],
  Chrome: ['metal', 0xc9d2da], Steel: ['metal', 0x8b939c], Cast: ['metal', 0x6d747c],
  Satin: ['metal', 0xa7aeb6], Alu: ['metal', 0xb4bcc4], Exhaust: ['metal', 0x9a8f82],
  Pedal: ['metal', 0x7c828a], Spring: ['metal', 0x3c4046], Damper: ['metal', 0x565c64],
  Projector: ['metal', 0x9fb6c8], Reflector: ['metal', 0x8a2018],
  Frit: ['hide', 0x0c0d10], Seal: ['hide', 0x17181c], Wiper: ['hide', 0x1e2024],
  Caliper_Red: ['caliper', 0xc01818], Caliper_Yellow: ['caliper', 0xe8a812],
  Caliper_Black: ['caliper', 0x2c2e33],
  LED_Red: ['brake', 0xe01a10], Lamp_Red: ['brake', 0x8f0f0a],
  Lens_Red: ['brake', 0x6e0d09], Lamp_RedDark: ['brake', 0x380806], // v1.11 P4 deep lens reds; emissive does the glow
  Disc: ['brakeMetal', 0xaab2ba], Disc_Hat: ['brakeMetal', 0x565c64], DarkWheel: ['brakeMetal', 0x1c1e22],
};
const VEHICLE_BUCKETS = {
  matte: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.35 }),
  satin: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.25, envMapIntensity: 0.55 }),
  metal: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.9, envMapIntensity: 0.8 }),
  hide: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.0, envMapIntensity: 0.3 }),
  // Brake bucket: tail/brake lamp parts share one emissive material so
  // updateVehicleLights() can brighten the whole rear lamp on braking.
  brake: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.1, envMapIntensity: 0.7, emissive: 0xd81408, emissiveIntensity: 0.4 }), // v1.11 P4 lens, not a glowing slab (brightens on brake)
  // Calipers glow faintly with brake heat (subtle, kid-friendly).
  caliper: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.2, envMapIntensity: 0.55, emissive: 0xff4400, emissiveIntensity: 0 }),
  brakeMetal: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.9, envMapIntensity: 0.75 }), // v1.11 P4 drilled-steel disc read
};
const _vcTmp = new THREE.Color();
// Clone a primitive's geometry for a bucket: non-indexed position/normal
// plus a constant vertex colour, with the mesh's local transform baked.
function bucketGeometry(mesh, hex) {
  let g = mesh.geometry.clone();
  if (g.index) { const ni = g.toNonIndexed(); g.dispose(); g = ni; }
  for (const a of Object.keys(g.attributes)) {
    if (a !== 'position' && a !== 'normal') g.deleteAttribute(a);
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  mesh.updateMatrix();
  g.applyMatrix4(mesh.matrix);
  _vcTmp.setHex(hex); // sRGB hex -> linear working space, as vertex colours expect
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = _vcTmp.r; col[i * 3 + 1] = _vcTmp.g; col[i * 3 + 2] = _vcTmp.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function mergeBucket(parent, parts, material, name, castShadow) {
  if (!parts.length) return null;
  const geo = parts.length === 1 ? parts[0] : mergeGeometries(parts);
  if (!geo) { for (const p of parts) p.dispose(); return null; }
  if (parts.length > 1) for (const p of parts) p.dispose();
  const mesh = new THREE.Mesh(_ownGeo(geo), material);
  mesh.name = name;
  mesh.castShadow = castShadow; mesh.receiveShadow = true;
  mesh.userData._castsShadow = castShadow;
  parent.add(mesh);
  return mesh;
}

// Textured interior/exterior primitives keep their GLB maps + normal maps
// (leather, tartan, carbon, grille mesh...). The old code multiplied the
// texture by a mid-tone colour, which only darkened it further — the
// near-black cockpit. Colour multipliers at/above 1 lift the baked
// texture instead; env response stays low so nothing blows out.
function restyleTextured(m, name, inSteering) {
  m.envMapIntensity = 0.25; m.metalness = 0.0;
  // A whisper of emissive lifts the interior blacks uniformly (the dash
  // faces away from the sun in every map) without a visible glow; the
  // colour multipliers stay near 1 so light trim textures (vents, wheel
  // spokes) do not blow out under the cockpit fill.
  if (name === 'Plastic') { m.color.setRGB(1.15, 1.17, 1.22); m.roughness = 0.8; m.emissive.setHex(0x14161a); }
  else if (name === 'Trim') { const k = inSteering ? 0.62 : 0.82; m.color.setRGB(k, k, k * 1.05); m.roughness = 0.85; m.emissive.setHex(0x101216); }
  else if (name === 'Skin') { m.color.setRGB(1.05, 1.0, 0.94); m.roughness = 0.8; m.emissive.setHex(0x1c1a17); }
  else if (/^Seat/.test(name)) { m.color.setRGB(1.4, 1.33, 1.22); m.roughness = 0.88; m.emissive.setHex(0x120f0c); }
  else if (name === 'Carbon') { m.color.setRGB(1.15, 1.15, 1.2); m.roughness = 0.32; m.metalness = 0.35; m.envMapIntensity = 0.9; }
  else if (name === 'Mesh_Hex' || name === 'Mesh_Chrome') { m.color.setRGB(0.9, 0.92, 0.98); m.roughness = 0.55; m.metalness = 0.45; m.envMapIntensity = 0.6; }
  else if (name === 'Plate') { m.color.setRGB(1, 1, 1); m.roughness = 0.4; m.metalness = 0.1; m.envMapIntensity = 0.35; }
  else { m.roughness = 0.85; }
  if (m.emissive && m.emissiveIntensity === 0) m.emissiveIntensity = 1;
  return m;
}

// Paint + lights pass shared by the driving car and the garage showroom car.
function styleCarModel(model, car) {
  const paintHex = car._customPaint !== undefined ? car._customPaint : car.paint;
  const tint = TINTS[car._customTint] || TINTS.clear;
  const lights = { ledFront: null, brake: null, caliper: null, amber: null };
  const paintMats = []; // v1.11 Phase 4: wet-sheen registry (driving car)
  // Collect first: merging removes primitives from their parents.
  const prims = [];
  model.traverse(o => { if (o.isMesh) prims.push(o); });
  const body = model.getObjectByName('Body') || model;
  const buckets = {}; // bucketKey -> {parent, parts[], material}
  const bucketFor = (key, parent) => {
    const id = key + '|' + parent.uuid;
    if (!buckets[id]) buckets[id] = { key, parent, parts: [], material: key === 'rim' ? null : _ownMat(VEHICLE_BUCKETS[key]()) };
    return buckets[id];
  };
  // Rim tint/shade: the lightest alloy primitive sets the factory tint;
  // every rim part bakes a grey shade so two-tone rims survive merging
  // and wheel styles retint the whole rim through the material colour.
  let rimTint = new THREE.Color(0xc8ccd2), rimTintLum = -1;
  for (const o of prims) {
    const n = (o.material && o.material.name) || '';
    if (/^Alloy/.test(n) && o.material.color) {
      const c = o.material.color;
      const lum = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
      if (lum > rimTintLum) { rimTintLum = lum; rimTint = c.clone(); }
    }
  }
  const rimMats = [];
  for (const o of prims) {
    const src = o.material;
    const name = (src && src.name) || '';
    const parent = o.parent || model;
    const inWheel = /^Wheel_/.test(parent.name || '');
    const inSteering = parent.name === 'Steering_Wheel';
    o.castShadow = true; o.receiveShadow = true;
    if (/^Paint/i.test(name)) {
      o.material = makePaintMaterial(paintHex, car._customFinish);
      paintMats.push(o.material);
      o.userData._cockpitHide = true; // exterior shell hidden in cockpit
    } else if (/^Glass/i.test(name)) {
      const dark = /_Dark$/i.test(name);
      const m = effectiveQuality() === 'low'
        ? new THREE.MeshStandardMaterial()
        : new THREE.MeshPhysicalMaterial({ clearcoat: 1.0, clearcoatRoughness: 0.05 });
      m.name = 'Glass';
      m.color.setHex(tint.color);
      m.roughness = 0.06; m.metalness = 0.0; // v1.11 P4 automotive glass: dielectric, sharp env reflection
      m.transparent = true;
      m.opacity = dark ? Math.min(0.9, tint.opacity + 0.22) : tint.opacity;
      m.envMapIntensity = tint.env;
      m.side = THREE.DoubleSide;
      o.material = _ownMat(m);
      o.castShadow = false; // glass must not darken the interior shadow
      o.userData._cockpitHide = true;
    } else if (/^Screens$/i.test(name)) {
      // Centre nav screen (the baked cluster quad is draw-ranged out in
      // the cockpit by prepareScreensMeshes — exactly one gauge set).
      // Emissive pulled back from the old 0.55: readable, not a white
      // rectangle floating in a dark dash.
      const m = src.clone(); m.name = 'Screens';
      m.emissive.setHex(0xa8c4dc); m.emissiveIntensity = 0.38;
      m.roughness = 0.35; m.envMapIntensity = 0.15;
      o.material = _ownMat(m);
      o.castShadow = false;
      remapClusterUVs(o);
    } else if (/^Mirror$/i.test(name)) {
      const m = src.clone(); m.name = 'Mirror';
      m.color.setHex(0xaebfcc); m.metalness = 1.0; m.roughness = 0.04; m.envMapIntensity = 1.1; // v1.11 P4 mirror glass
      o.material = _ownMat(m);
    } else if (/^Mirror_Case$/i.test(name)) {
      // Side-mirror housings + the interior mirror case (hidden in the
      // cockpit, where the live mirror plane replaces it). Dark satin
      // housing — a contrast accent on light cars, not a chrome blob.
      const m = src.clone(); m.name = 'Mirror_Case';
      m.color.setHex(0x2c3138); m.metalness = 0.3; m.roughness = 0.45; m.envMapIntensity = 0.5;
      o.material = _ownMat(m);
    } else if (/^LED$/i.test(name)) {
      // Front LED strip/projector glow: daytime-running level by day,
      // full with headlights (updateVehicleLights drives the intensity).
      const m = src.clone(); m.name = 'LED';
      m.color.setHex(0xf5f2e6); m.emissive.setHex(0xfff3d6); m.emissiveIntensity = 1.25; // v1.10 LED signature
      m.roughness = 0.25; m.envMapIntensity = 0.5;
      o.material = _ownMat(m); o.castShadow = false;
      lights.ledFront = o.material;
    } else if (/^Lamp_Amber$/i.test(name)) {
      const m = src.clone(); m.name = 'Lamp_Amber';
      m.color.setHex(0xd97c10); m.emissive.setHex(0xff9a1a); m.emissiveIntensity = 0.35;
      m.roughness = 0.3; m.envMapIntensity = 0.5;
      o.material = _ownMat(m); o.castShadow = false;
      lights.amber = o.material;
    } else if (/^Lens(_Smoke)?$/i.test(name)) {
      // Headlight lens cover: clear/smoked polycarbonate over the LED and
      // projector detail — reflective, never emissive (the old code made
      // the whole lens glow white at 2.6).
      const m = src.clone(); m.name = name;
      const smoke = /_Smoke$/i.test(name);
      m.color.setHex(smoke ? 0x3a4149 : 0xdfe9f2);
      m.transparent = true; m.opacity = smoke ? 0.55 : 0.28;
      m.roughness = 0.05; m.metalness = 0.0; m.envMapIntensity = 1.3;
      if (m.emissive) { m.emissive.setHex(0x000000); m.emissiveIntensity = 0; }
      o.material = _ownMat(m); o.castShadow = false;
    } else if (/^(Tyre|Tread_\w+|Sidewall)$/i.test(name)) {
      // Rubber with its baked tread/sidewall maps + normal maps; a small
      // colour lift so the sidewall lettering and tread blocks read
      // against dark arches instead of merging into one black disc.
      const m = src.clone(); m.name = name;
      m.color.setRGB(1.03, 1.03, 1.06); // v1.11 P4 rubber stays near-black; sidewall detail reads via its maps
      m.roughness = 0.96; m.metalness = 0.0; m.envMapIntensity = 0.14;
      o.material = _ownMat(m);
    } else if (inWheel && (/^Alloy/.test(name) || name === 'Cap' || name === 'Bolt')) {
      // Rim bucket per wheel (see rimTint above). Shade from the part's
      // own luminance relative to the tint; bolts sit mid-grey.
      const c = src.color || rimTint;
      const lum = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
      const shade = name === 'Bolt' ? 0.55
        : THREE.MathUtils.clamp(rimTintLum > 0 ? lum / rimTintLum : 1, 0.16, 1);
      const b = bucketFor('rim', parent); // material created after the loop (per-car tint)
      b.parts.push(bucketGeometry(o, new THREE.Color(shade, shade, shade).getHex()));
      parent.remove(o);
      continue;
    } else if (VEHICLE_FLAT[name] || (inWheel && name === 'Dark')) {
      const [key, hex] = inWheel && name === 'Dark' ? VEHICLE_FLAT.DarkWheel
        : inSteering && name === 'Chrome' ? ['satin', 0x8a9099] // wheel hub: brushed, not blown white
        : VEHICLE_FLAT[name];
      // Wheel primitives (brake discs) must stay in their wheel group so
      // they spin; body primitives merge into the Body group.
      const b = bucketFor(key, (inWheel || inSteering) ? parent : body);
      b.parts.push(bucketGeometry(o, hex));
      parent.remove(o);
      continue;
    } else if (src && (src.map || src.normalMap)) {
      const m = src.clone(); m.name = name;
      o.material = _ownMat(restyleTextured(m, name, inSteering));
      if (/^(Trim|Skin|Seat\w*|Plastic)$/.test(name)) o.castShadow = false; // interior-only
    } else {
      // Unknown flat primitive: keep it, cloned and tamed, rather than
      // dropping geometry a future model might add.
      const m = src ? src.clone() : new THREE.MeshStandardMaterial({ color: 0x888888 });
      m.name = name || 'VehiclePart';
      if (m.envMapIntensity === undefined || m.envMapIntensity === 1) m.envMapIntensity = 0.5;
      o.material = _ownMat(m);
    }
    o.userData._castsShadow = o.castShadow;
  }
  // Rim bucket material is created here (not via VEHICLE_BUCKETS) because
  // its colour is the per-car factory tint / customise wheel style.
  for (const b of Object.values(buckets)) {
    if (b.key === 'rim') {
      const m = new THREE.MeshStandardMaterial({
        vertexColors: true, color: rimTint.clone(),
        metalness: 0.85, roughness: 0.38, envMapIntensity: 0.85 }); // v1.11 P4 machined alloy, not chrome mirror
      m.name = 'Alloy'; // customParts() hook reads the Alloy material
      applyWheelStyle(m, car._wheelStyle || 'standard', rimTint);
      b.material = _ownMat(m);
      rimMats.push(m);
    }
    // v1.8 Phase 7 shadow-caster audit: brake discs / rims / calipers sit
    // inside the tyre's shadow silhouette — casting them cost ~21k shadow
    // tris + 8-12 shadow calls per frame for no visible shadow change.
    const cast = b.key !== 'brake' && b.key !== 'brakeMetal' && b.key !== 'rim' && b.key !== 'caliper';
    const mesh = mergeBucket(b.parent, b.parts, b.material, 'Vehicle_' + b.key, cast);
    if (!mesh) continue;
    if (b.key === 'hide') mesh.userData._cockpitHide = true;
    if (b.key === 'brake') lights.brake = b.material;
    if (b.key === 'caliper') lights.caliper = b.material;
  }
  const found = { FL: null, FR: null, RL: null, RR: null };
  for (const k of ['FL', 'FR', 'RL', 'RR']) {
    const w = model.getObjectByName('Wheel_' + k);
    if (w) { w.rotation.order = 'YXZ'; found[k] = w; }
  }
  let sw = null, swQuat = null, radius = 0.3;
  const swNode = model.getObjectByName('Steering_Wheel');
  if (swNode) { sw = swNode; swQuat = swNode.quaternion.clone(); }
  if (found.FL) {
    const bb = new THREE.Box3().setFromObject(found.FL);
    const s = new THREE.Vector3(); bb.getSize(s);
    radius = Math.max(0.22, s.y / 2);
  }
  return { wheels: found, steeringWheel: sw, steeringBaseQuat: swQuat, wheelRadius: radius, lights, rimMats, paintMats };
}
async function loadCarModel(car) {
  if (!modelCache.has(car.id)) modelCache.set(car.id, await loader.loadAsync(car.file));
  return modelCache.get(car.id);
}
async function loadPlayerCar(car) {
  applyCustomToCar(car);
  currentCar = car;
  stats = carStats(car, save.upgrades[car.id] || {});
  // Audit C3: dispose the previous car's per-load assets BEFORE clearing —
  // clear() alone drops the references without freeing GPU memory (paint
  // materials, plate/beam planes). Shared GLB geometry/materials are
  // untouched (disposeOwnedAssets only frees tagged ownMat/ownGeo assets).
  disposeOwnedAssets(carModelRoot);
  disposeOwnedAssets(carExtras);
  carModelRoot = null;
  carBody.clear();
  carBody.add(carExtras); // clear() removes children; re-attach the extras group
  carExtras.clear();
  wheels = { FL: null, FR: null, RL: null, RR: null };
  steeringWheel = null; steeringBaseQuat = null;
  const gltf = await loadCarModel(car);
  const model = gltf.scene.clone();
  const styled = styleCarModel(model, car);
  applyCustomParts(model, car);
  wheels = styled.wheels;
  carLightMats = styled.lights; // v1.8 Phase 3: brake/DRL/caliper animation
  for (const m of styled.paintMats || []) registerWetPaint(m); // v1.11 P4 wet paint
  applyWetPaint(roadWetIntensity);
  steeringWheel = styled.steeringWheel;
  steeringBaseQuat = styled.steeringBaseQuat;
  wheelRadius = styled.wheelRadius;
  model.rotation.y = Math.PI; // Vinish front is +Z; we drive toward -Z
  carBody.add(model);
  carModelRoot = model;
  // Phase B: size the contact shadow to this car.
  blobShadow.scale.set(car.width + 1.1, car.length + 1.1, 1); // v1.10 // v1.8: was (length, width) — ellipse lay sideways
  // Phase 5 (R-29): neon underglow — a soft coloured glow plane under the car.
  const ug = save.custom?.[car.id]?.underglow;
  if (ug) {
    const ugGeo = _ownGeo(new THREE.PlaneGeometry(car.width + 1.2, car.length + 1.2));
    const ugMat = _ownMat(new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(ug), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
    const ugMesh = new THREE.Mesh(ugGeo, ugMat);
    ugMesh.rotation.x = -Math.PI / 2; ugMesh.position.y = 0.06;
    carExtras.add(ugMesh);
  }
  // Cockpit camera: styleCarModel flags the exterior shell (paint, glass,
  // frit/seal/wiper bucket) with _cockpitHide; the interior stays visible.
  // Phase A (A5): the model's own interior rear-view mirror (Mirror_Case)
  // is hidden in the cockpit — the live mirror plane replaces it. Found by
  // the GEOMETRY bounding-box centre in world space, not by name or mesh
  // origin alone: the GLB bakes the geometry into the vertices, so every
  // mesh's local origin is (0,0,0) and getWorldPosition is useless. The
  // interior case is narrow (0.24 m), near the centreline, high up
  // (centre ~ (0, 1.31, -0.07)); the side-mirror glass ('Mirror') is one
  // 2.07 m-wide mesh and the side housings sit at |x| ~ 1 m, so the
  // width + centreline + height tests keep them visible. x is measured
  // relative to the car (G.x is 0 at load, but subtract it anyway so a
  // mid-run reload can't mis-mark).
  interiorMirrorMesh = null;
  model.updateMatrixWorld(true);
  model.traverse(o => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const name = (mats[0] && mats[0].name) || '';
    if (!/^Mirror_Case$/i.test(name)) return;
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
    const c = bb.getCenter(new THREE.Vector3());
    const sz = bb.getSize(new THREE.Vector3());
    const relX = c.x - carGroup.position.x;
    if (Math.abs(relX) < 0.3 && c.y > 1.1 && sz.x < 0.5) { o.userData._cockpitHide = true; interiorMirrorMesh = o; }
  });
  // Driver's eye: just behind + above the steering wheel (model space -> world:
  // the model is rotated PI about Y, so local (x,z) maps to world (-x,-z)).
  // Phase F: per-car eye from the car's own `cockpitEye` (data/cars.js),
  // measured from that GLB's mirror/cluster/wheel positions. The wheel
  // formula below (eye 0.34 above the wheel, 0.55 behind it) puts the
  // rear-view mirror — only ~0.35 m ahead of the eye and 0.36 m to its
  // right — at the top-right frame edge, half out of frame (and above the
  // frame entirely on the Trail Titan, whose mirror sits 0.39 m above
  // the old eye). The formula stays as the fallback for cars without one.
  if (car.cockpitEye) cockpitEye = { ...car.cockpitEye };
  else if (steeringWheel) {
    const sp = steeringWheel.position;
    cockpitEye = { x: -sp.x, y: sp.y + 0.34, z: -sp.z + 0.55 };
  } else cockpitEye = { x: -0.31, y: 1.13, z: 0.36 };
  prepareScreensMeshes(model); // v1.7.0: baked cluster quad toggle (cockpit hides it)
  applyClusterAnchor(car); // v1.7.0: live cluster anchored to this car's dash
  refreshCockpitVisibility();
  addCarPlates(car);
  addHeadlightBeams(car);
  addVehicleExtras(car); // v1.8 Phase 3: brake/head glow + exhaust flames
  carReady = true;
  console.log('CAR LOADED', car.id, 'wheels=', Object.values(wheels).map(w => !!w).join(','), 'wheelRadius=', wheelRadius.toFixed(3), 'topKmh=', stats.topKmh.toFixed(0));
}

// ================= INPUT =================
const keys = new Set();
// Phase D (Settings 2.0 — key rebinding): the driving keys live in
// save.settings.keys (persisted, defaults W A S D / N / C / P / R). The
// arrow keys always work alongside the bound keys for gas/brake/steer.
// keyDown(action) is the only place driving input reads the map, so a
// rebind takes effect everywhere at once. Escape stays hard-wired to
// pause/back and can never be bound.
const KEY_ACTIONS = ['gas', 'brake', 'left', 'right', 'nitro', 'camera', 'pause', 'restart'];
const KEY_ARROWS = { gas: ['ArrowUp'], brake: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'] };
function keyCodeFor(action) {
  const m = save.settings.keys || {};
  return m[action] || DEFAULT_SETTINGS.keys[action];
}
function keyDown(action) {
  if (keys.has(keyCodeFor(action))) return true;
  return (KEY_ARROWS[action] || []).some(c => keys.has(c));
}
function keyLabel(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'SPACE', Escape: 'ESC', ShiftLeft: 'L-SHIFT', ShiftRight: 'R-SHIFT', ControlLeft: 'L-CTRL', ControlRight: 'R-CTRL' }[code] || code;
}
// Rebind capture: while capturingAction is set, the next keydown is
// swallowed (capture phase, before the game handler) and becomes the new
// binding. Reserved keys are refused; a key already bound to another
// action swaps the two bindings, so no action is ever left unbound.
let capturingAction = null;
const KEY_RESERVED = ['Escape', 'Space', 'Enter', 'Tab'];
function tryBindKey(action, code) {
  if (KEY_RESERVED.includes(code)) { showToast(`${keyLabel(code)} is reserved and cannot be bound.`); return false; }
  const m = { ...save.settings.keys };
  const other = KEY_ACTIONS.find(a => a !== action && m[a] === code);
  if (other) { m[other] = m[action]; showToast(`${keyLabel(code)} was ${other} — swapped with ${action}.`); }
  m[action] = code;
  save.settings.keys = m;
  persistSave(); refreshSettings();
  return true;
}
addEventListener('keydown', e => {
  if (!capturingAction) return;
  e.preventDefault(); e.stopPropagation();
  const action = capturingAction; capturingAction = null;
  tryBindKey(action, e.code);
}, true);
// Phase 4 (R-08): keyboard menu navigation — arrows move focus between the
// visible buttons of the current screen, Enter/Space activates the focused
// button natively, Esc goes back (or pauses while driving).
const BACK_BUTTON = { garage: 'btn-garage-back', upgrades: 'btn-upgrades-back', maps: 'btn-maps-back', modes: 'btn-modes-back', missions: 'btn-missions-back', ttmaps: 'btn-tt-back', settings: 'btn-settings-back', achievements: 'btn-ach-back', result: 'btn-result-menu', gameover: 'btn-go-menu', rotate: 'btn-rotate-back', profile: 'btn-profile-back', quests: 'btn-quests-back', roadpass: 'btn-roadpass-back', collection: 'btn-collection-back', customise: 'btn-customise-back', spin: 'btn-spin-back', photo: 'btn-photo-back', onboard: 'btn-onboard-done', events: 'btn-events-back', shop: 'btn-shop-back', leaderboard: 'btn-lb-back' };
function visibleScreenButtons() {
  // Task G: with stacked overlays (results + car-unlock card, level-up
  // over results) focus must stay in the TOP one — highest z-index,
  // latest in DOM order on a tie — never on a button hidden underneath.
  const overlays = [...document.querySelectorAll('.overlay:not(.hidden)')];
  overlays.sort((a, b) => (parseInt(getComputedStyle(a).zIndex) || 0) - (parseInt(getComputedStyle(b).zIndex) || 0));
  const scope = overlays[overlays.length - 1] || document;
  return [...scope.querySelectorAll('button, input, [role=button]')].filter(el => {
    if (el.disabled) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  });
}
function moveMenuFocus(dir) {
  const btns = visibleScreenButtons();
  if (!btns.length) return;
  let i = btns.indexOf(document.activeElement);
  i = i < 0 ? (dir > 0 ? 0 : btns.length - 1) : (i + dir + btns.length) % btns.length;
  btns[i].focus({ preventScroll: true });
  // Task G: keep the focused control on screen in scrolling panels.
  btns[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function goBackFrom(state) {
  // Phase B: Esc closes the notifications panel first when it is open.
  const np = $('notif-panel');
  if (np && !np.classList.contains('hidden')) { toggleNotifPanel(false); return; }
  // Phase G: same for the replay highlight overlay — Esc closes it first
  // and stays on the game-over/result screen; a second Esc goes back.
  // Before this, Esc from the overlay went to the menu (BACK_BUTTON)
  // while the overlay stayed visible on top of it (pg-a11y PG-A4).
  const rp = $('replay');
  if (rp && !rp.classList.contains('hidden')) { rp.classList.add('hidden'); return; }
  if (musicCtl) musicCtl.stinger('back'); // R-41: back blip
  if (state === 'paused') { setState('playing'); return; }
  if (state === 'playing') { togglePause(); return; }
  if (state === 'rotate') { pendingDrive = null; setState(rotateReturn); return; }
  const id = BACK_BUTTON[state];
  if (id) $(id).click();
  else if (state !== 'menu') setState('menu');
}
// Phase 4 (R-08): gamepad menu navigation — D-pad / left stick moves focus,
// A (0) activates, B (1) goes back, Start (9) pauses. Menu nav only in
// this phase; gamepad driving is Phase 5. (Real hardware UNVERIFIED.)
// Phase D: nitro / camera / pause buttons are remappable
// (save.settings.gamepadMap); steer + triggers are fixed — that is how
// gamepads report them. padCapturing holds the action awaiting a button
// press; padConnected drives the Settings status line.
let padPrev = { buttons: [], t: 0 };
let padCapturing = null, padConnected = false;
const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'BACK', 'START', 'LS', 'RS', 'D-UP', 'D-DOWN', 'D-LEFT', 'D-RIGHT'];
function padLabel(i) { return `BUTTON ${i}${PAD_NAMES[i] ? ` (${PAD_NAMES[i]})` : ''}`; }
function pollGamepad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const p = pads && [...pads].find(x => x && x.connected);
  const connected = !!p;
  if (connected !== padConnected) {
    padConnected = connected;
    const st = $('gamepad-status');
    if (st) st.textContent = connected ? `Gamepad connected: ${p.id.slice(0, 48)}` : 'No gamepad detected — connect one and press any button.';
  }
  if (!p) return;
  const now = performance.now();
  const pressed = i => !!(p.buttons[i] && p.buttons[i].pressed);
  const was = i => !!padPrev.buttons[i];
  const edge = i => pressed(i) && !was(i);
  // Phase D: remap capture — the first pressed button becomes the binding.
  if (padCapturing) {
    for (let i = 0; i < p.buttons.length; i++) {
      if (pressed(i)) {
        const action = padCapturing; padCapturing = null;
        save.settings.gamepadMap = { ...save.settings.gamepadMap, [action]: i };
        persistSave(); refreshSettings();
        showToast(`${action} is now ${padLabel(i)}.`);
        break;
      }
    }
    padPrev.buttons = p.buttons.map(b => b.pressed);
    return;
  }
  const gm = save.settings.gamepadMap || {};
  if (G.state !== 'playing' && G.state !== 'paused' && now - padPrev.t > 220) {
    const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    const ae = document.activeElement;
    const onRange = ae && ae.tagName === 'INPUT' && ae.type === 'range';
    // Task G: programmatic focus may not match :focus-visible, so gamepad
    // navigation gets its own always-visible focus ring (body.gamepad-nav).
    if (pressed(12) || pressed(13) || pressed(14) || pressed(15) || Math.abs(ax) > 0.5 || Math.abs(ay) > 0.5) {
      document.body.classList.add('gamepad-nav');
    }
    if (onRange && (pressed(14) || pressed(15) || Math.abs(ax) > 0.5)) {
      // Left/right adjusts a focused slider instead of moving focus.
      const step = (parseFloat(ae.step) || 1) * ((pressed(15) || ax > 0.5) ? 1 : -1);
      ae.value = Math.max(parseFloat(ae.min || 0), Math.min(parseFloat(ae.max || 100), parseFloat(ae.value) + step));
      ae.dispatchEvent(new Event('input', { bubbles: true }));
      padPrev.t = now;
    } else if (pressed(14) || pressed(12) || ay < -0.5 || ax < -0.5) { moveMenuFocus(-1); padPrev.t = now; }
    else if (pressed(15) || pressed(13) || ay > 0.5 || ax > 0.5) { moveMenuFocus(1); padPrev.t = now; }
  }
  // Menu A/B stay on buttons 0/1 unless the player remapped pause or
  // camera onto them — then the remap wins and menu nav uses the arrows.
  if (G.state !== 'playing' && G.state !== 'paused' && edge(0) && gm.pause !== 0 && gm.camera !== 0) {
    const ae = document.activeElement;
    if (ae && ae.tagName === 'BUTTON') ae.click();
  }
  if (G.state !== 'playing' && G.state !== 'paused' && edge(1) && gm.pause !== 1 && gm.camera !== 1) goBackFrom(G.state);
  if (edge(gm.pause ?? 9)) togglePause();
  if (edge(gm.camera ?? 2) && (G.state === 'playing' || G.state === 'paused')) toggleCamera();
  if (G.state === 'playing') {
    // Phase 5 (R-20): gamepad driving — left stick/D-pad steer, RT gas, LT brake, A nitro.
    const ax = p.axes[0] || 0;
    if (Math.abs(ax) > 0.12) input.steer = ax;
    if (p.buttons[7]) input.gas = p.buttons[7].value > 0.3;
    if (p.buttons[6]) input.brake = p.buttons[6].value > 0.3;
    if (edge(gm.nitro ?? 0)) tryNitro();
  }
  padPrev.buttons = p.buttons.map(b => b.pressed);
}
setInterval(pollGamepad, 120);
addEventListener('pointerdown', () => document.body.classList.remove('gamepad-nav'), true); // Task G: mouse/touch focus needs no gamepad ring
addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'Escape' || e.code === keyCodeFor('pause')) togglePause();
  if (e.code === 'Escape' && G.state !== 'playing' && G.state !== 'paused') goBackFrom(G.state);
  if ((e.code === 'ArrowDown' || e.code === 'ArrowRight') && G.state !== 'playing' && G.state !== 'paused') moveMenuFocus(1);
  if ((e.code === 'ArrowUp' || e.code === 'ArrowLeft') && G.state !== 'playing' && G.state !== 'paused') moveMenuFocus(-1);
  if (e.code === keyCodeFor('restart') && (G.state === 'playing' || G.state === 'gameover' || G.state === 'result')) retryLastRun();
  if (e.code === keyCodeFor('camera') && (G.state === 'playing' || G.state === 'paused')) toggleCamera();
  if (e.code === keyCodeFor('nitro') && G.state === 'playing') tryNitro();
  if (e.code === 'KeyH' && G.state === 'playing') honk(); // Phase F: horn (fixed key, not rebindable)
  if (e.code === 'KeyL' && (G.state === 'playing' || G.state === 'paused')) toggleHeadlights(); // Phase F: headlights
  // Enter/Space with nothing focused starts a run from the menu (old
  // behaviour); with a button focused the browser activates it natively.
  if ((e.code === 'Enter' || e.code === 'Space') && G.state === 'menu' && document.activeElement === document.body) playHubMode();
  // Space on a focused button: the keydown above is preventDefaulted (it
  // used to scroll), so activate here — otherwise Space would do nothing.
  if (e.code === 'Space' && document.activeElement && document.activeElement.tagName === 'BUTTON' && G.state !== 'playing') document.activeElement.click();
});
addEventListener('keyup', e => keys.delete(e.code));

const input = { steer: 0, gas: false, brake: false, wheelActive: false, handbrake: false }; // Phase F: handbrake (touch DRIFT button)
// v1.9.2: a real steering wheel, not a yellow button. The SVG rotor
// (leather rim, stitching, metal spokes, hub) rotates with G.steer in
// update(); dragging turns it by ANGLE around its centre, like holding
// a rim — top dragged right steers right, bottom dragged right steers
// left. Release springs back through the existing G.steer lerp.
const wheelEl = document.getElementById('wheel');
const wheelRotorEl = wheelEl.querySelector('.wheel-rotor');
let wheelPointerId = null, wheelCentreX = 0, wheelCentreY = 0;
let wheelStartAngle = 0, wheelStartX = 0, wheelStartSteer = 0, wheelAngular = true;
function wheelAngle(e) { return Math.atan2(e.clientY - wheelCentreY, e.clientX - wheelCentreX); }
wheelEl.addEventListener('pointerdown', e => {
  e.preventDefault();
  const r = wheelEl.getBoundingClientRect();
  wheelCentreX = r.left + r.width / 2; wheelCentreY = r.top + r.height / 2;
  wheelPointerId = e.pointerId;
  wheelStartX = e.clientX;
  wheelStartAngle = wheelAngle(e);
  // Start from the wheel's CURRENT visual angle (G.steer), not a stale
  // input value left over from the last release.
  wheelStartSteer = G.steer;
  input.steer = G.steer;
  // A grab very near the hub has no reliable angle — fall back to the
  // old horizontal drag for that touch.
  wheelAngular = Math.hypot(e.clientX - wheelCentreX, e.clientY - wheelCentreY) > r.width * 0.16;
  input.wheelActive = true;
  wheelEl.setPointerCapture(e.pointerId);
});
wheelEl.addEventListener('pointermove', e => {
  if (!input.wheelActive || e.pointerId !== wheelPointerId) return;
  e.preventDefault();
  if (wheelAngular) {
    let d = wheelAngle(e) - wheelStartAngle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    // Full lock = 135 degrees of rim travel, matching the rotor.
    input.steer = THREE.MathUtils.clamp(
      wheelStartSteer + d / (Math.PI * 0.75) * save.settings.sensitivity, -1, 1);
  } else {
    input.steer = THREE.MathUtils.clamp(
      wheelStartSteer + (e.clientX - wheelStartX) / (55 / save.settings.sensitivity), -1, 1);
  }
});
const wheelEnd = e => {
  if (e && e.pointerId !== undefined && e.pointerId !== wheelPointerId) return;
  input.wheelActive = false;
  wheelPointerId = null;
  input.steer = 0; // G.steer lerps home — the visible spring-back
};
wheelEl.addEventListener('pointerup', wheelEnd);
wheelEl.addEventListener('pointercancel', wheelEnd);
let _wheelShownSteer = null;
function refreshSteeringWheel() {
  if (_wheelShownSteer !== null && Math.abs(G.steer - _wheelShownSteer) < 0.0015) return;
  _wheelShownSteer = G.steer;
  if (wheelRotorEl) wheelRotorEl.style.transform = `rotate(${(G.steer * 135).toFixed(2)}deg)`;
  wheelEl.setAttribute('aria-valuenow', String(Math.round(G.steer * 100)));
}
function bindPedal(id, prop) {
  const el = document.getElementById(id);
  const on = e => { e.preventDefault(); input[prop] = true; el.classList.add('on'); };
  const off = () => { input[prop] = false; el.classList.remove('on'); };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointerleave', off);
  el.addEventListener('pointercancel', off);
}
bindPedal('gas', 'gas'); bindPedal('brake', 'brake');
const _nitroEl = document.getElementById('btn-nitro');
if (_nitroEl) _nitroEl.addEventListener('click', () => tryNitro());
const _nitroTouch = document.getElementById('nitro-touch');
if (_nitroTouch) _nitroTouch.addEventListener('pointerdown', e => { e.preventDefault(); tryNitro(); });
// Touch "Buttons" scheme: ◀ ▶ instead of the drag wheel (Settings -> Controls).
let steerBtnVal = 0;
function bindSteerBtn(id, val) {
  const el = document.getElementById(id);
  const on = e => { e.preventDefault(); steerBtnVal = val; el.classList.add('on'); };
  const off = () => { if (steerBtnVal === val) steerBtnVal = 0; el.classList.remove('on'); };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointerleave', off);
  el.addEventListener('pointercancel', off);
}
bindSteerBtn('steer-left', -1); bindSteerBtn('steer-right', 1);
// Audit m3: Alt-tabbing (or hiding the tab) with a key / pedal held used to
// leave it stuck — the car kept accelerating with no input. Losing focus or
// visibility now releases everything held.
function clearHeldInput() {
  keys.clear();
  input.steer = 0; input.gas = false; input.brake = false; input.wheelActive = false;
  wheelPointerId = null;
  steerBtnVal = 0;
}
addEventListener('blur', clearHeldInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) clearHeldInput(); });
// m27: flush the save when the tab is closed or hidden, so settings / stats
// / owned state changed mid-run survive a tab close or crash. This persists
// the save only — it never banks run coins (a crashed run is a lost run).
addEventListener('beforeunload', () => persistSave());
document.addEventListener('visibilitychange', () => { if (document.hidden) persistSave(); });
// Phase 5 (R-20): tilt steering — off by default; gamma (side tilt) steers.
let tiltGamma0 = null;
addEventListener('deviceorientation', e => {
  if (!save.settings.tilt || G.state !== 'playing' || e.gamma === null) return;
  if (tiltGamma0 === null) tiltGamma0 = e.gamma;
  input.steer = THREE.MathUtils.clamp((e.gamma - tiltGamma0) / 25, -1, 1);
  input.wheelActive = true;
});

// ================= AUDIO (procedural WebAudio — no external files) =================
// Buses: master -> destination; engine / sfx / music feed into master, so the
// four volume settings really scale what they claim to. Ambience is per-map
// (city hum, desert/snow wind, forest birds, highway drone) — all procedural
// noise/filter/oscillator based, kept subtle. Audio still starts only after
// a user gesture, as browsers require.
let AC = null, masterGain, engineBus, sfxBus, musicBus, ambBus, uiBus;
let musicCtl = null; // Phase 6 (R-41): dynamic music controller (js/music.js)
let engOsc, engOsc2, engFilter, engFilter2, engGain, engGain2, masterLimiter;
let noiseBuf = null, ambSrc, ambFilter, ambGain, ambOsc, ambOscGain, ambLfo, ambLfoGain;
let screechSrc, screechFilter, screechGain, trafficOsc, trafficGain;
let wxSrc, wxFilter, wxGain, wxLfo, wxLfoGain; // Weather Director audio bed (wind howl / rain / rumble)
let muted = false, userGestured = false, birdTimer = 5;
const ENGINE_TONE = { pocket_rocket: 1.0, metro_cruiser: 1.08, trail_titan: 0.85, solar_fang: 1.4, storm: 1.32 };
// Per-car engine character — each car still sounds distinct (tone +
// filter base follow its stats), but v1.9.1 replaced the sound itself:
// Waleed reported the old sawtooth+square engine hurt his head. Every
// car now uses the same soft limited-harmonic waveform (see
// initAudio); only pitch/filter character differs, compressed so the
// high-revving cars stay pleasant on a phone speaker.
const ENGINE_PROFILE = {
  pocket_rocket: { tone: 1.0, wave: 'soft', filter: 300 },
  metro_cruiser: { tone: 1.04, wave: 'soft', filter: 340 },
  trail_titan: { tone: 0.9, wave: 'soft', filter: 240 },
  solar_fang: { tone: 1.18, wave: 'soft', filter: 420 },
  storm: { tone: 1.13, wave: 'soft', filter: 390 },
};
// v1.9.1 pure engine model (also the verification probe): pitch,
// filter and gains are capped so no speed/RPM/load combination can
// produce the old piercing drone. Fundamental <= ~250 Hz, lowpass
// <= ~1 kHz with no resonance peak, gains about half the old sum.
function engineModel(kmh, slope = 0, carId = null, driving = true) {
  const prof = engineProfile(carId || 'pocket_rocket');
  const load = Math.max(-0.3, Math.min(0.4, (slope || 0) * 4)); // uphill strain
  const freq = Math.min(260, (42 + Math.max(0, kmh) * 0.72) * prof.tone * (1 + load * 0.10));
  const speedRatio = Math.max(0, Math.min(1, kmh / 220));
  return {
    wave: 'soft', tone: prof.tone,
    freq: +freq.toFixed(1), subFreq: +(freq * 0.5).toFixed(1),
    filterFreq: Math.round(Math.min(1000, prof.filter + Math.max(0, kmh) * 2.6 + load * 140)),
    filterQ: 0.55,
    gain: driving ? +(0.014 + speedRatio * 0.016).toFixed(4) : 0,
    subGain: driving ? +(0.010 + speedRatio * 0.010).toFixed(4) : 0,
  };
}
function engineAudioState() {
  return {
    hasAudio: !!AC, wave: 'soft',
    freq: engOsc ? +engOsc.frequency.value.toFixed(1) : null,
    subFreq: engOsc2 ? +engOsc2.frequency.value.toFixed(1) : null,
    filterFreq: engFilter ? Math.round(engFilter.frequency.value) : null,
    filterQ: engFilter ? engFilter.Q.value : null,
    gain: engGain ? +engGain.gain.value.toFixed(4) : null,
    subGain: engGain2 ? +engGain2.gain.value.toFixed(4) : null,
    screechFreq: screechFilter ? Math.round(screechFilter.frequency.value) : null,
    screechQ: screechFilter ? screechFilter.Q.value : null,
    screechGain: screechGain ? +screechGain.gain.value.toFixed(4) : null,
    limiter: !!masterLimiter,
    model: engineModel(G.kmh, G.slope, currentCar.id, G.state === 'playing'),
  };
}
function engineProfile(carId) { return ENGINE_PROFILE[carId] || ENGINE_PROFILE.pocket_rocket; }
// Phase F: gear-shift sound — a short pitch dip on every upshift.
function gearShiftSound() { blip(190, 130, 0.12, 'triangle', 0.045); } // v1.9.1: soft, was sawtooth
// Phase 6 (R-41): muted-safe start — no audio plays until the first tap/key.
// The first gesture both unlocks the AudioContext and dismisses the
// "Tap for sound" prompt.
function firstGesture() {
  userGestured = true;
  const p = $('sound-prompt'); if (p) p.classList.add('hidden');
  initAudio();
}
addEventListener('pointerdown', firstGesture, { once: true });
addEventListener('keydown', firstGesture, { once: true });
function makeNoiseBuffer() {
  const len = AC.sampleRate * 2, buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}
function initAudio() {
  if (AC || !userGestured) return; // browsers block AudioContext without a gesture
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    // v1.9.1: gentle master limiter so engine+music+effects stacking
    // can never peak into harshness on a phone speaker.
    masterLimiter = AC.createDynamicsCompressor();
    masterLimiter.threshold.value = -18; masterLimiter.knee.value = 18;
    masterLimiter.ratio.value = 4; masterLimiter.attack.value = 0.004;
    masterLimiter.release.value = 0.24;
    masterLimiter.connect(AC.destination);
    masterGain = AC.createGain(); masterGain.connect(masterLimiter);
    engineBus = AC.createGain(); engineBus.connect(masterGain);
    sfxBus = AC.createGain(); sfxBus.connect(masterGain);
    musicBus = AC.createGain(); musicBus.connect(masterGain);
    // Phase D: ambience and UI clicks get their own buses (and their own
    // volume settings) instead of sharing music/sfx. Ambience = per-map
    // loops + forest birds; UI = button clicks only. Both feed master, so
    // the master slider and the mute switch still scale everything.
    ambBus = AC.createGain(); ambBus.connect(masterGain);
    uiBus = AC.createGain(); uiBus.connect(masterGain);
    noiseBuf = makeNoiseBuffer();
    // Engine v1.9.1 (soft redesign — the old saw+square drone hurt
    // Waleed's head): limited-harmonic waveform (fundamental + gentle
    // 2nd/3rd/4th, nothing above) + sine sub, each with its own gain,
    // through TWO lowpass stages in series (24 dB/oct, Q 0.55 = no
    // resonance peak). Pitch/filter/gain caps live in engineModel().
    engOsc = AC.createOscillator();
    const softWave = AC.createPeriodicWave(
      new Float32Array([0, 0, 0, 0, 0]),
      new Float32Array([0, 1, 0.42, 0.16, 0.05]));
    engOsc.setPeriodicWave(softWave); engOsc.frequency.value = 44;
    engOsc2 = AC.createOscillator(); engOsc2.type = 'sine'; engOsc2.frequency.value = 22;
    engFilter = AC.createBiquadFilter(); engFilter.type = 'lowpass'; engFilter.frequency.value = 300; engFilter.Q.value = 0.55;
    engFilter2 = AC.createBiquadFilter(); engFilter2.type = 'lowpass'; engFilter2.frequency.value = 300; engFilter2.Q.value = 0.55;
    engGain = AC.createGain(); engGain.gain.value = 0;
    engGain2 = AC.createGain(); engGain2.gain.value = 0;
    engOsc.connect(engGain); engGain.connect(engFilter);
    engOsc2.connect(engGain2); engGain2.connect(engFilter);
    engFilter.connect(engFilter2); engFilter2.connect(engineBus);
    engOsc.start(); engOsc2.start();
    // braking screech: looped noise through a high bandpass, gain driven per frame
    screechSrc = AC.createBufferSource(); screechSrc.buffer = noiseBuf; screechSrc.loop = true;
    screechFilter = AC.createBiquadFilter(); screechFilter.type = 'bandpass'; screechFilter.frequency.value = 1500; screechFilter.Q.value = 0.8; // v1.9.1: was 2600 Hz Q1.5 (piercing)
    screechGain = AC.createGain(); screechGain.gain.value = 0;
    screechSrc.connect(screechFilter); screechFilter.connect(screechGain); screechGain.connect(sfxBus);
    screechSrc.start();
    // traffic hum: low sine whose gain follows the nearest traffic car
    trafficOsc = AC.createOscillator(); trafficOsc.type = 'sine'; trafficOsc.frequency.value = 52;
    trafficGain = AC.createGain(); trafficGain.gain.value = 0;
    trafficOsc.connect(trafficGain); trafficGain.connect(sfxBus);
    trafficOsc.start();
    // per-map ambience: looped noise through a bandpass + a low drone osc,
    // with a slow LFO wandering the filter (wind). Gains stay subtle.
    ambSrc = AC.createBufferSource(); ambSrc.buffer = noiseBuf; ambSrc.loop = true;
    ambFilter = AC.createBiquadFilter(); ambFilter.type = 'bandpass'; ambFilter.Q.value = 0.8;
    ambGain = AC.createGain(); ambGain.gain.value = 0;
    ambOsc = AC.createOscillator(); ambOsc.type = 'sine'; ambOsc.frequency.value = 55;
    ambOscGain = AC.createGain(); ambOscGain.gain.value = 0;
    ambLfo = AC.createOscillator(); ambLfo.type = 'sine'; ambLfo.frequency.value = 0.07;
    ambLfoGain = AC.createGain(); ambLfoGain.gain.value = 120;
    ambLfo.connect(ambLfoGain); ambLfoGain.connect(ambFilter.frequency);
    ambSrc.connect(ambFilter); ambFilter.connect(ambGain); ambGain.connect(ambBus);
    ambOsc.connect(ambOscGain); ambOscGain.connect(ambBus);
    ambSrc.start(); ambOsc.start(); ambLfo.start();
    // Weather bed: looped noise through a bandpass whose gain/filter
    // follow director intensity in updateAudio (sandstorm howl with a
    // slow LFO wobble, rain hiss, avalanche rumble). Silent when calm.
    wxSrc = AC.createBufferSource(); wxSrc.buffer = noiseBuf; wxSrc.loop = true;
    wxFilter = AC.createBiquadFilter(); wxFilter.type = 'bandpass'; wxFilter.frequency.value = 500; wxFilter.Q.value = 0.7;
    wxGain = AC.createGain(); wxGain.gain.value = 0;
    wxLfo = AC.createOscillator(); wxLfo.type = 'sine'; wxLfo.frequency.value = 0.13;
    wxLfoGain = AC.createGain(); wxLfoGain.gain.value = 0;
    wxLfo.connect(wxLfoGain); wxLfoGain.connect(wxFilter.frequency);
    wxSrc.connect(wxFilter); wxFilter.connect(wxGain); wxGain.connect(ambBus);
    wxSrc.start(); wxLfo.start();
    setAmbience(currentMap.id);
    applyVolumes();
    musicCtl = initMusic(AC, musicBus, sfxBus, noiseBuf); // Phase 6 (R-41): dynamic music
    resumeAudio(); // m10: a freshly created context can start suspended
  } catch (e) { console.warn('audio unavailable', e); }
}
// m10: browsers suspend the AudioContext when the tab is backgrounded (and
// sometimes on first creation); without a resume, audio stays silent when
// the player comes back. Resume on every user gesture and when the tab
// becomes visible again.
function resumeAudio() {
  if (AC && AC.state === 'suspended') AC.resume().catch(() => {});
}
addEventListener('pointerdown', resumeAudio);
addEventListener('keydown', resumeAudio);
document.addEventListener('visibilitychange', () => { if (!document.hidden) resumeAudio(); });
const AMBIENCE = { // v1.9.1: wind/hum beds softened with the engine
  city: { filter: 220, gain: 0.032, osc: 55, oscGain: 0.018 },
  desert: { filter: 460, gain: 0.034, osc: 0, oscGain: 0 },
  snow: { filter: 620, gain: 0.038, osc: 0, oscGain: 0 },
  forest: { filter: 850, gain: 0.02, osc: 0, oscGain: 0 },
  highway: { filter: 260, gain: 0.03, osc: 48, oscGain: 0.026 },
};
function setAmbience(mapId) {
  if (!AC) return;
  const a = AMBIENCE[mapId] || AMBIENCE.city;
  const t = AC.currentTime;
  ambFilter.frequency.setTargetAtTime(a.filter, t, 0.5);
  ambGain.gain.setTargetAtTime(a.gain, t, 0.5);
  ambOsc.frequency.setTargetAtTime(a.osc || 55, t, 0.5);
  ambOscGain.gain.setTargetAtTime(a.oscGain, t, 0.5);
}
function applyVolumes() {
  if (!AC) return;
  const st = save.settings;
  masterGain.gain.value = muted ? 0 : st.master;
  engineBus.gain.value = st.engine;
  musicBus.gain.value = st.musicMuted ? 0 : st.music;
  sfxBus.gain.value = st.sfx;
  ambBus.gain.value = st.ambience;
  uiBus.gain.value = st.ui;
}
function blip(f0, f1, dur, type = 'sine', vol = 0.18, bus = null) {
  if (!AC || muted) return;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, AC.currentTime);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), AC.currentTime + dur);
  g.gain.setValueAtTime(vol, AC.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + dur);
  o.connect(g); g.connect(bus || sfxBus); o.start(); o.stop(AC.currentTime + dur);
}
function clickSound() { blip(620, 880, 0.06, 'sine', 0.10, uiBus); } // Phase D: clicks are the UI channel
function whoosh() {
  if (!AC || muted) return;
  const src = AC.createBufferSource(); src.buffer = noiseBuf;
  const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.1;
  f.frequency.setValueAtTime(420, AC.currentTime);
  f.frequency.exponentialRampToValueAtTime(1350, AC.currentTime + 0.28); // v1.9.1: was 2600
  const g = AC.createGain();
  g.gain.setValueAtTime(0.10, AC.currentTime); // v1.9.1: was 0.22
  g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + 0.3);
  src.connect(f); f.connect(g); g.connect(sfxBus); src.start(); src.stop(AC.currentTime + 0.32);
}
// Weather warning: friendly two-tone alert (never a scary klaxon).
function weatherWarningSound() {
  blip(660, 660, 0.16, 'sine', 0.14);
  setTimeout(() => blip(880, 880, 0.22, 'sine', 0.14), 190);
}
// Soft distant thunder when rain ramps in: lowpassed noise swell.
function thunderSound() {
  if (!AC || muted) return;
  const src = AC.createBufferSource(); src.buffer = noiseBuf;
  const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 140;
  const g = AC.createGain();
  g.gain.setValueAtTime(0.0001, AC.currentTime);
  g.gain.exponentialRampToValueAtTime(0.11, AC.currentTime + 0.35); // v1.9.1 softened
  g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + 1.8);
  src.connect(f); f.connect(g); g.connect(ambBus);
  src.start(); src.stop(AC.currentTime + 1.9);
}
function crashSound() {
  if (!AC || muted) return;
  const len = AC.sampleRate * 0.4, buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = AC.createBufferSource(); src.buffer = buf;
  const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
  const g = AC.createGain(); g.gain.value = 0.32; // v1.9.1: was 0.5
  src.connect(f); f.connect(g); g.connect(sfxBus); src.start();
  blip(150, 42, 0.5, 'sine', 0.26); // v1.9.1: was 0.4
}
function updateAudio(dt = 1 / 60) {
  if (!AC) return;
  const driving = G.state === 'playing';
  // Phase F: per-car engine character (wave + filter base from the car's
  // real profile, not just the pitch multiplier).
  // v1.9.1 soft engine: capped model + smoothed parameters (no
  // zipper steps, no resonant peak, no piercing harmonics).
  const em = engineModel(G.kmh, G.slope, currentCar.id, driving);
  const at = AC.currentTime;
  engOsc.frequency.setTargetAtTime(em.freq, at, 0.07);
  engOsc2.frequency.setTargetAtTime(em.subFreq, at, 0.07);
  engFilter.frequency.setTargetAtTime(em.filterFreq, at, 0.09);
  if (engFilter2) engFilter2.frequency.setTargetAtTime(em.filterFreq, at, 0.09);
  engGain.gain.setTargetAtTime(em.gain, at, 0.08);
  engGain2.gain.setTargetAtTime(em.subGain, at, 0.08);
  // Phase F: tire squeal — braking hard at speed, or drifting. The band
  // is lower on loose surfaces (sand/ice/dirt squeal duller than asphalt).
  const braking = driving && (keyDown('brake') || input.brake) && G.kmh > 40;
  const loose = G.surface === 'sand' || G.surface === 'ice' || G.surface === 'dirt';
  // Snow-skid: braking hard in the fog bank / on ice slides with a
  // duller tyre-slide band than dry asphalt squeal.
  const snowSkid = braking && (weatherDirector.type === 'fogbank' || G.surface === 'ice' || G.surface === 'packedSnow');
  screechFilter.frequency.setTargetAtTime(snowSkid ? 720 : loose ? 950 : 1500, AC.currentTime, 0.06); // v1.9.1 softened bands
  const squealTarget = driving && DRIFT.active ? (loose ? 0.02 : 0.03)
    : braking ? Math.min(0.035, 0.028 * (G.kmh / 200 + 0.4)) : 0; // v1.9.1: ~1/3 old gain
  screechGain.gain.setTargetAtTime(squealTarget, AC.currentTime, 0.08);
  // Weather bed gain/filter follow the director (smooth setTargetAtTime
  // ramps, so audio never snaps either).
  if (wxGain) {
    const def = weatherDirector.def;
    const target = (driving && def && def.audio !== 'none') ? def.audioGain * 0.55 * weatherDirector.intensity : 0; // v1.9.1 softened weather bed
    wxGain.gain.setTargetAtTime(target, AC.currentTime, 0.4);
    if (def && def.audioFreq) wxFilter.frequency.setTargetAtTime(Math.min(def.audioFreq, 1150), AC.currentTime, 0.6); // v1.9.1: rain hiss capped
    wxLfoGain.gain.setTargetAtTime(weatherDirector.type === 'sandstorm' ? 90 * weatherDirector.intensity : 0, AC.currentTime, 0.6); // v1.9.1 gentler howl wobble
  }
  // traffic hum follows the nearest traffic car
  let nearest = Infinity;
  if (driving) for (const t of trafficPool) if (t.active) nearest = Math.min(nearest, Math.abs(t.z));
  trafficGain.gain.setTargetAtTime(driving && nearest < 60 ? 0.028 * (1 - nearest / 60) : 0, AC.currentTime, 0.2); // v1.9.1 softened
  // Phase 6 (R-41): dynamic music — calm menu loop, intensity rises with
  // speed + combo while driving. Music has its own mute + volume (see
  // applyVolumes: musicBus is separate from sfxBus).
  if (musicCtl) {
    const intensity = driving ? Math.min(1, (G.kmh / stats.topKmh) * 0.7 + (G.combo / 5) * 0.3 + (DRIFT.active ? 0.15 : 0) + (NITRO.active > 0 ? 0.15 : 0) + (typeof worldMusicBoost === 'number' ? worldMusicBoost : 0)) : 0; // + world-event term
    musicCtl.tick(dt, driving ? 'driving' : 'menu', intensity);
  }
  // forest birds: occasional chirps while driving or on the menu
  if (currentMap.id === 'forest' && (driving || G.state === 'menu')) {
    birdTimer -= dt; // m21: real frame time, not a fixed 1/60 — the old
    // decrement ran fast at high fps and slow at low fps
    if (birdTimer <= 0) {
      birdTimer = 4 + Math.random() * 5;
      blip(2100, 2700, 0.12, 'sine', 0.026, ambBus); // v1.9.1 softer birds
      setTimeout(() => blip(2400, 3000, 0.1, 'sine', 0.02, ambBus), 140);
    }
  }
}

muted = !!save.settings.muted; // m9: restore the persisted mute state
// Current car + its effective stats (base table + upgrades). The preview
// param overrides the driven car for screenshots only — it never touches save.
let currentCar = carById(PREVIEW_CAR || save.selected);
let stats = carStats(currentCar, save.upgrades[currentCar.id] || {});

const G = {
  state: 'loading', speedMs: 0, kmh: 0, x: 0, steer: 0,
  distance: 0, coins: 0, coinsPicked: 0, distCoins: 0, score: 0, combo: 1, comboTimer: 0, nearTotal: 0,
  best: save.best, time: 0, surface: 'asphalt', surfaceFactor: 1, mapId: 'city',
  // Phase 3 — game modes. mode: 'endless' | 'mission' | 'timetrial' | 'freedrive'.
  // Endless is the default and its rules are unchanged.
  mode: 'endless', mission: null, runTime: 0, frame: 0,
  nearMisses: 0, looseDist: 0, speedHold: 0, invuln: 0,
  // Phase F (V2 overhaul): new-mode run state. coinMul doubles coin
  // pickups in Coin Rush; checkpoint fields drive Checkpoint Rush;
  // padsHit/gatesHit count the new road features; classBonus is the
  // Epic/Legendary Coin Rush bonus banked by finishRunRewards; gear is
  // the current gear (1..6) for the gear-shift sound.
  coinMul: 1, cpNext: 500, timeLeft: 0, cpCount: 0,
  roadY: 0, slope: 0, gradeAccel: 0, // Task C: hill state under the car
  padsHit: 0, gatesHit: 0, classBonus: 0, gear: 1,
};
// --- surface grip (Phase 2): the road under the car decides traction.
// The segment containing z=0 holds the current surface; ice patches only
// count when the car is actually on the patch (x within its bounds).
// Loose surfaces blend in the car's offroad stat, so the Trail Titan
// (offroad 1.00) keeps far more grip on sand/ice than the Pocket Rocket (0.55).
let surfaceOverride = null; // test hook: 'sand' | 'ice' | 'dirt' | null
// ================= WEATHER DIRECTOR (v1.7.0, Task A) =================
// js/weather.js owns ALL weather decisions (map whitelist + distance
// schedule + phases). This section owns the effects: fog/light/sky
// lerps, rain/dust/snow visuals, HUD banner + chip, warning sound and
// haptics, survival bonus. WEATHER is a live read-only view kept for
// existing hooks (weatherState/modeState); the director is the truth.
const weatherDirector = createWeatherDirector({
  mapId: currentMap.id,
  mode: save.settings.weatherMode,
  seed: (Math.random() * 4294967296) >>> 0,
});
const WEATHER = { type: null, surface: null, grip: null, intensity: 0, phase: 'forecast' };
// Task G: localised weather words (js/i18n.js wx.* keys; English falls
// back to the Weather Director defs, so the two can never disagree in en).
const wxName = type => t('wx.' + type + '.name');
const wxTitle = type => t('wx.' + type + '.title');
const wxTip = type => t('wx.' + type + '.tip');
const wxCleared = type => t('wx.' + type + '.cleared');
// Task G: per-run weather record for the results screen ("weather
// survived"). Events count when they start; survived counts events that
// finished after reaching active without a crash during them; distance
// accrues while intensity is meaningfully up. Lifetime totals land in
// save.stats via recordRunEnd(). Reset with the run (resetWeatherForRun).
let runWeather = null;
function freshRunWeather() {
  return { events: 0, survived: 0, distanceM: 0, types: [], _prevDist: 0, _countedType: null };
}
runWeather = freshRunWeather();
function runWeatherState() {
  return { events: runWeather.events, survived: runWeather.survived,
    distanceM: Math.floor(runWeather.distanceM), types: [...runWeather.types] };
}
function weatherSurvivedHTML() {
  const w = runWeatherState();
  const icon = ICON_WEATHER[w.types[0]] || ICON_WEATHER.clear;
  const text = w.survived > 0
    ? t('result.weather', { n: w.survived, types: w.types.map(wxName).join(', '), m: w.distanceM.toLocaleString() })
    : t('result.weatherNone');
  return icon + '<span>' + text + '</span>';
}
function refreshResultWeather() {
  for (const id of ['result-weather', 'go-weather']) {
    const el = $(id); if (el) el.innerHTML = weatherSurvivedHTML();
  }
}
// Task G: first-time weather tutorial tip. One small card the first time
// each weather type actually starts, persisted in save.weatherSeen so it
// never repeats (even across reloads). Non-blocking: only its close
// button takes pointer events, it auto-dismisses, and it never shows in
// Calm mode (hazards are off there; gentle weather must not nag either —
// the tip waits for the first Auto encounter) or outside a drive. Pip
// fronts the card only when Pip tips are on.
let weatherTipTimer = null;
function hideWeatherTip() {
  const el = $('weather-tip'); if (el) el.classList.add('hidden');
  if (weatherTipTimer) { clearTimeout(weatherTipTimer); weatherTipTimer = null; }
}
function maybeShowWeatherTip(type) {
  if (!type || G.state !== 'playing') return false;
  if (save.settings.weatherMode === 'calm') return false;
  save.weatherSeen = save.weatherSeen || {};
  if (save.weatherSeen[type]) return false;
  save.weatherSeen[type] = true;
  persistSave(); // seen is durable at once — a crash cannot re-teach it
  const el = $('weather-tip'); if (!el) return true;
  const pip = $('weather-tip-pip');
  if (pip) pip.innerHTML = save.settings.pipTips ? PIP_SVG : '';
  const ic = $('weather-tip-icon');
  if (ic) ic.innerHTML = ICON_WEATHER[type] || '';
  $('weather-tip-text').textContent = t('wx.' + type + '.first');
  const close = $('btn-weather-tip-close');
  if (close) close.textContent = t('wx.tipDismiss');
  el.classList.remove('hidden');
  if (weatherTipTimer) clearTimeout(weatherTipTimer);
  weatherTipTimer = setTimeout(hideWeatherTip, 9000); // auto-dismiss
  return true;
}
let _wxStormShown = false, _wxTodOwned = false, _wxChipKey = '', _wxAvalancheT = 0;
const _wxBaseCol = new THREE.Color(), _wxTmpCol = new THREE.Color();
function syncWeatherState() {
  WEATHER.type = weatherDirector.type;
  WEATHER.surface = weatherDirector.surface();
  WEATHER.grip = weatherDirector.def ? weatherDirector.def.grip : null;
  WEATHER.intensity = weatherDirector.intensity;
  WEATHER.phase = weatherDirector.phase;
  const storm = (weatherDirector.type === 'sandstorm' || weatherDirector.type === 'dustdevil' ||
    weatherDirector.type === 'heathaze') && weatherDirector.intensity > 0;
  if (storm !== _wxStormShown) {
    _wxStormShown = storm;
    stormDust = storm;
    applyAmbientVisibility(storm);
  }
}
function weatherSeedForRun() {
  // Daily Challenge: seeded from the daily code so everyone gets the
  // same weather at the same distances. Other modes: fresh each run.
  if (G.mode === 'daily') return hashStr(dailyChallengeCode() + ':' + currentMap.id);
  return (Math.random() * 4294967296) >>> 0;
}
function resetWeatherForRun() {
  weatherDirector.reset({
    mapId: currentMap.id, mode: save.settings.weatherMode,
    freeDrive: G.mode === 'freedrive', seed: weatherSeedForRun(),
  });
  _wxTodOwned = false;
  runWeather = freshRunWeather(); // Task G: results weather record
  hideWeatherTip();
  syncWeatherState();
  applyWeatherVisuals(0);
  hideWeatherBanner();
  refreshWeatherChip(true);
}
// Task C: fresh hills each run. Daily Challenge seeds from the daily
// code (same hills at the same distances for everyone, like weather);
// other modes get a fresh seed. hillDist rewinds to 0 and every
// segment re-bakes, so the run always starts level (envelope in
// js/hills.js) with geometry and height function in agreement.
function resetHillsForRun() {
  const seed = G.mode === 'daily'
    ? hashStr(dailyChallengeCode() + ':hills:' + currentMap.id)
    : (Math.random() * 4294967296) >>> 0;
  hillField = createHillField(currentMap.id, seed);
  hillDist = 0;
  G.roadY = 0; G.slope = 0; G.gradeAccel = 0;
  for (const seg of segments) populateSegment(seg, true);
  updateFarGround(true); // v1.9.1: ribbon re-drapes on the fresh profile
}
function showWeatherWarning() {
  const def = weatherDirector.def;
  if (!def) return;
  const banner = $('hud-event');
  if (banner) {
    banner.innerHTML = `<span class="weather-banner-icon" aria-hidden="true">${ICON_WEATHER[weatherDirector.type] || ''}</span>` +
      `<span class="weather-banner-title">${wxTitle(weatherDirector.type)}</span>` +
      `<span class="weather-banner-tip">${wxTip(weatherDirector.type)}</span>`;
    banner.classList.add('weather-warning');
    banner.classList.remove('hidden');
  }
  weatherWarningSound();
  vibrate([60, 40, 60]); // respects the haptics setting
  showCaption(`${wxTitle(weatherDirector.type)} — ${wxTip(weatherDirector.type)}`);
  refreshWeatherChip(true);
}
function hideWeatherBanner() {
  const banner = $('hud-event');
  if (!banner) return;
  banner.classList.remove('weather-warning');
  // Restore a road-event banner if one is still running underneath.
  if (eventActive && eventActive.banner) {
    banner.textContent = eventActive.banner;
    banner.classList.remove('hidden');
  } else banner.classList.add('hidden');
}
function weatherForce(type, opts = {}) {
  if (opts.replace) runWeather._countedType = null; // a replaced event is a new event
  const r = weatherDirector.force(type, opts);
  if (r.ok) {
    syncWeatherState();
    if (weatherDirector.phase === 'warning') showWeatherWarning();
    else {
      noteWeatherStarted(weatherDirector.type);
      maybeShowWeatherTip(weatherDirector.type);
      refreshWeatherChip(true);
    }
  }
  return r;
}
// Legacy hook, kept working with director rules: starts now (ramp-in,
// no warning) but STILL refuses weather the map forbids (rain in the
// desert, snow in the city) and honours Calm. Duration is honoured.
function setWeather(type, dur = 12) {
  if (!type) { clearWeather(); return { ok: true, reason: 'clear' }; }
  return weatherForce(type, { replace: true, skipWarning: true, duration: dur });
}
function clearWeather() {
  weatherDirector.clear({ instant: true });
  runWeather._countedType = null;
  syncWeatherState();
  applyWeatherVisuals(0);
  hideWeatherBanner();
  refreshWeatherChip(true);
}
function refreshWeatherChip(force = false) {
  const chip = $('hud-weather');
  if (!chip) return;
  const playing = G.state === 'playing' || G.state === 'paused';
  if (!playing) { chip.classList.add('hidden'); _wxChipKey = ''; return; }
  const d = weatherDirector, def = d.def;
  let icon, name, frac, gripText;
  if (def && d.phase !== 'cooldown') {
    icon = ICON_WEATHER[d.type] || '';
    name = d.phase === 'warning' ? t('hud.soon', { name: wxName(d.type) }) : wxName(d.type);
    frac = d.phase === 'warning' ? d.warningProgress
      : d.phase === 'ramp-in' ? d.intensity
      : d.phase === 'active' ? 1 - (d.phaseDur > 0 ? d.phaseT / d.phaseDur : 0)
      : d.intensity;
    gripText = def.grip !== null && !d.freeDrive
      ? t('hud.grip', { n: Math.round(d.effectiveGrip(currentMap.roadGrip) * 100) })
      : t('hud.gripOk');
  } else if (d.phase === 'cooldown') {
    icon = ICON_WEATHER.clearing; name = t('hud.clearing'); frac = 1 - d.phaseT / d.phaseDur; gripText = t('hud.gripOk');
  } else if (d.ambientType() === 'snowfall') {
    icon = ICON_WEATHER.snowfall; name = wxName('snowfall'); frac = 0; gripText = t('hud.gripOk');
  } else {
    icon = ICON_WEATHER.clear; name = t('hud.clearSkies'); frac = 0; gripText = t('hud.gripOk');
  }
  const brakeEarly = playing && !d.freeDrive &&
    (d.brakeFactor() < 0.9 || G.surface === 'ice' || G.surface === 'packedSnow');
  // v1.9.2: phone HUD hides the non-essential "Clear skies / grip OK"
  // chip entirely; active weather, clearing, ambient snow and any
  // BRAKE EARLY state still show (css/main.css keys off data-state).
  chip.dataset.state = brakeEarly ? 'brake'
    : (def && d.phase !== 'cooldown') ? 'active'
    : d.phase === 'cooldown' ? 'clearing'
    : d.ambientType() === 'snowfall' ? 'ambient' : 'clear';
  const key = `${icon}|${name}|${Math.round(frac * 20)}|${gripText}|${brakeEarly}`;
  if (!force && key === _wxChipKey) return;
  _wxChipKey = key;
  chip.classList.remove('hidden');
  $('hud-weather-icon').innerHTML = icon; // Task G: SVG, not emoji
  $('hud-weather-name').textContent = name;
  $('hud-weather-fill').style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%';
  $('hud-weather-grip').textContent = gripText;
  $('hud-weather-brake').classList.toggle('hidden', !brakeEarly);
}
// Lerp every visual value from the map's own day values toward the
// weather target by director intensity. Called every frame; allocates
// nothing (preallocated colours above).
function applyWeatherVisuals(dt) {
  if (!todDay) return;
  const d = weatherDirector, def = d.def, inten = d.intensity;
  const night = 1 - todCurrent;
  // Fog: near/far/colour.
  const fogNear = def ? currentMap.fog.near + (def.fogNear - currentMap.fog.near) * inten : currentMap.fog.near;
  const baseFogFar = effectiveFogFar(currentMap.fog.far); // v1.9.2 Low draw cap
  const fogFar = def ? baseFogFar + (Math.min(def.fogFar, baseFogFar) - baseFogFar) * inten : baseFogFar;
  scene.fog.near = fogNear;
  scene.fog.far = Math.max(70, fogFar); // fairness floor, always
  _wxBaseCol.copy(todDay.fog).lerp(NIGHT_SKY.fog, night);
  if (def) _wxBaseCol.lerp(_wxTmpCol.set(def.fogColor), inten);
  scene.fog.color.copy(_wxBaseCol);
  // Light: sun/hemi/exposure dim or soften with the weather.
  const sunScale = def ? 1 + (def.sunScale - 1) * inten : 1;
  // v1.11 Low realism floor: Low has no grade pass/bloom/shadows, so the
  // grade's richness is baked into sun/hemi/exposure per map (LOW_GRADE)
  // and the fill light runs at 55% for modelling. A sandstorm keeps the
  // exact pre-v1.11 Low values (fill 0, +3% exposure) — untouched.
  const lowQ = effectiveQuality() === 'low';
  const storm = d.type === 'sandstorm';
  const lg = lowQ && !storm ? (LOW_GRADE[currentMap.id] || LOW_GRADE.city) : null;
  sun.intensity = todDay.sunI * (0.3 + 0.7 * todCurrent) * sunScale * (lg ? lg.sun : 1);
  hemi.intensity = todDay.hemiI * (0.35 + 0.65 * todCurrent) * (1 + (sunScale - 1) * 0.5) * (lg ? lg.hemi : 1);
  fill.intensity = (todDay.fill ?? 0.3) * (0.4 + 0.6 * todCurrent) * (1 + (sunScale - 1) * 0.5) *
    (lowQ ? (storm ? 0 : 0.55) : 1); // v1.11 fill modelling on Low (see applyGraphics)
  renderer.toneMappingExposure = todDay.exposure * (0.7 + 0.3 * todCurrent) * (1 + (sunScale - 1) * 0.25) *
    (lg ? lg.exp : lowQ ? 1.03 : 1);
  contactMat.uniforms.uNight.value = 0.55 + 0.45 * todCurrent; // v1.11 contact AO eases at night
  // Sky colours + sun disc.
  const skyMix = inten * 0.55;
  skyMat.uniforms.top.value.copy(todDay.top).lerp(NIGHT_SKY.top, night);
  skyMat.uniforms.mid.value.copy(todDay.mid).lerp(NIGHT_SKY.mid, night);
  skyMat.uniforms.hor.value.copy(todDay.hor).lerp(NIGHT_SKY.hor, night);
  if (def && skyMix > 0) {
    _wxTmpCol.set(def.skyColor);
    skyMat.uniforms.top.value.lerp(_wxTmpCol, skyMix);
    skyMat.uniforms.mid.value.lerp(_wxTmpCol, skyMix);
    skyMat.uniforms.hor.value.lerp(_wxTmpCol, skyMix);
  }
  skyMat.uniforms.sunDisc.value = def ? 1 + (def.sunDisc - 1) * inten : 1;
  skyMat.uniforms.night.value = night * (1 - 0.8 * inten); // v1.10 stars hide under weather
  // Task F: fog colour blends toward the horizon colour so distant
  // scenery melts into the sky instead of ending in a fog-colour band.
  scene.fog.color.lerp(skyMat.uniforms.hor.value, 0.8); // v1.9.1: was 0.3 — fogged road silhouetted against sky, then popped when culled
  // Task F sun glow sprite follows the sun direction + weather disc.
  sunGlow.position.set(G.x + SUN_DIR.x * 620, G.roadY + SUN_DIR.y * 620, SUN_DIR.z * 620);
  sunGlow.material.color.copy(sun.color);
  // v1.8: 0.55 -> 0.34 base, and high midday suns (desert/forest/highway)
  // get a much fainter halo than the low city sunset — no white sky blob.
  const glowElev = Math.max(0.35, Math.min(1, 1.15 - SUN_DIR.y));
  sunGlow.material.opacity = 0.28 * glowElev * skyMat.uniforms.sunDisc.value * (0.3 + 0.7 * todCurrent); // v1.11
  // v1.8: clouds fade at night and under heavy weather; grade vignette
  // deepens slightly at night. Value-only writes, no allocation.
  cloudMat.uniforms.opacity.value = cloudBase * (0.35 + 0.65 * todCurrent) * (1 - 0.55 * inten);
  // v1.11 moving clouds: slow drift, faster under weather fronts; frozen
  // in a sandstorm (untouched) and under Reduce Motion.
  if (!storm && !save.settings.reduceMotion) {
    cloudMat.uniforms.uDrift.value = (cloudMat.uniforms.uDrift.value + dt * 0.0016 * (1 + inten)) % 1;
  }
  // v1.11 subtle speed feel (Medium+ grade pass only; Low has no pass):
  // vignette deepens a touch with speed, never enough to hide the road.
  const speedVig = save.settings.reduceMotion ? 0 : Math.min(1, G.kmh / 180) * 0.07;
  gradePass.uniforms.vignette.value = gradeBase.vig * (1 + 0.3 * night) + speedVig;
  gradePass.uniforms.saturation.value = gradeBase.sat * (1 - 0.07 * night);
  // Task H ice shimmer pulse (shared material, no allocation).
  icePatchMat.emissiveIntensity = save.settings.reduceMotion ? 0.14 : 0.12 + 0.05 * Math.sin(G.time * 2.6); // v1.11 calmer shimmer
  // v1.8 Phase 2b city glow follows the day/night cycle: window
  // emissive, neon HDR, lamp bulbs/glow/pools, billboard self-light
  // and the skyline tint all compose with dusk/night/rain instead of
  // sitting at one flat sunset value. Value writes only.
  // v1.11 tasteful night: windows/neon/lamps glow, they do not blow out.
  if (FACADE_ATLAS.mat) FACADE_ATLAS.mat.emissiveIntensity = 0.26 + 0.78 * night;
  if (NEON_ATLAS.mat) NEON_ATLAS.mat.color.setScalar(1.75 + 0.85 * night);
  bulbMat.emissiveIntensity = 1.5 + 1.1 * night;
  lampGlowMat.opacity = 0.16 + 0.34 * night;
  poolMat.opacity = Math.min(0.52, (0.08 + 0.2 * night) * (1 + 1.05 * roadWetIntensity)); // v1.11 P5 wet pools stretch, capped
  skylineMesh.material.color.setRGB(1 - 0.42 * night, 1 - 0.48 * night, 1 - 0.32 * night);
  for (const m of billboardMatCache.values()) m.emissiveIntensity = 0.15 + 0.42 * night; // v1.11
  if (currentMap.id === 'city') {
    const glowO = 0.08 + 0.16 * night; // v1.11
    for (const seg of segments) if (seg.userData.bladeGlow) seg.userData.bladeGlow.material.opacity = glowO;
  }
  // Traffic-light cycle (visual only): long green, brief amber/red.
  {
    const phase = save.settings.reduceMotion ? 0 : G.time % 11;
    const lit = phase < 6.5 ? 2 : phase < 7.5 ? 1 : 0; // 2 green, 1 amber, 0 red
    tlRedMat.emissiveIntensity = lit === 0 ? 2.6 : 0.22;
    tlAmberMat.emissiveIntensity = lit === 1 ? 2.6 : 0.22;
    tlGreenMat.emissiveIntensity = lit === 2 ? 2.5 : 0.22;
  }
  // Task F headlight cone strength: faint by day, strong at
  // dusk/night, in fog, or in rain.
  if (headlightCones.length) {
    const fogF = Math.max(0, Math.min(1, 1 - (scene.fog.far - 70) / 300));
    const coneO = 0.012 + 0.045 * Math.max(1 - todCurrent, fogF, d.type === 'rain' ? inten : 0); // v1.11 P4 softer headlight cones
    for (const cone of headlightCones) cone.material.opacity = coneO;
  }
  // Rain layer (whitelist re-checked inside setRainVisuals).
  setRainVisuals(d.type === 'rain' ? inten : 0);
  // v1.11 P5 thunderstorm presentation: in heavy rain only, a rare
  // soft distant lightning glow (sky/exposure lift, never a white
  // flash) with the existing soft thunder. Kid-safe caps: <= +10%
  // exposure, slow pulses, off under Reduce Motion and Calm.
  if (d.type === 'rain' && inten > 0.55 && !save.settings.reduceMotion && save.settings.weatherMode !== 'calm') {
    _lightningT -= dt;
    if (_lightningT <= 0) { _lightningT = 13 + Math.random() * 15; _lightningPulse = 0.9; thunderSound(); }
  }
  if (_lightningPulse > 0) {
    _lightningPulse = Math.max(0, _lightningPulse - dt);
    const lp = Math.sin(Math.min(1, (0.9 - _lightningPulse) / 0.9) * Math.PI);
    renderer.toneMappingExposure *= 1 + 0.1 * lp * inten;
    hemi.intensity *= 1 + 0.16 * lp * inten;
  }
  // v1.11 P5 headlight road pool: a touch stronger at night / in rain
  // so the lit patch reads on wet asphalt (value-only, no new light).
  if (headSpot && headSpot.visible) headSpot.intensity = 205 + 75 * Math.max(night, d.type === 'rain' ? inten : 0);
  // Dust wall / heat-haze shimmer on the horizon.
  let wallOpacity = 0;
  if (d.type === 'sandstorm') wallOpacity = Math.min(0.82, 0.3 * d.warningProgress + 0.55 * inten);
  else if (d.type === 'heathaze') wallOpacity = 0.12 * inten * (save.settings.reduceMotion ? 1 : 0.8 + 0.2 * Math.sin(G.time * 2.2));
  dustWall.visible = wallOpacity > 0.01;
  if (dustWall.visible) {
    dustWall.material.opacity = wallOpacity;
    dustWall.material.color.set(d.type === 'heathaze' ? 0xffe4b0 : 0xffffff);
    const grow = 0.55 + 0.45 * Math.max(d.warningProgress, inten);
    // Task F heat-haze shimmer: the horizon wall wobbles sideways and
    // breathes (cheap sprite motion, no shader distortion pass).
    const haze = d.type === 'heathaze' && !save.settings.reduceMotion;
    dustWall.scale.set(haze ? 1 + 0.02 * Math.sin(G.time * 3.1) : 1, grow, 1);
    dustWall.position.x = G.x + (haze ? Math.sin(G.time * 1.7) * 3.5 : 0);
    dustWall.position.y = G.roadY + 42 * grow; // Task C: horizon wall rides the hill
  }
  // Weather particles (dust sideways / heavy snow / avalanche spray).
  const wxKind = def ? def.particle : null;
  const wxOn = inten > 0.02 && (wxKind === 'dust' || wxKind === 'snow');
  wxPoints.visible = wxOn && save.settings.particles !== 'off';
  if (wxOn) {
    wxMat.color.set(wxKind === 'snow' ? 0xffffff : 0xe8c890);
    wxMat.size = wxKind === 'snow' ? 0.5 : 0.6;
    const frac = Math.min(1, (def.particleMul / (wxKind === 'snow' ? 2.5 : 3))) * inten;
    wxDrawn = Math.floor(WX_N * Math.max(0.05, frac) * particleQualityFactor()); // Task F particle cap
    wxGeo.setDrawRange(0, wxDrawn);
    wxPoints.position.x = G.x;
    wxPoints.position.y = G.roadY; // Task C
    updateWeatherParticles(dt);
    // Ambient pool density follows too (sandstorm dust x3 feel).
    if (save.settings.particles !== 'off') {
      const base = (save.settings.particles === 'low' ? 0.4 : 1) * particleQualityFactor();
      setAmbientDensity(Math.min(1, base * (1 + (def.particleMul - 1) * inten)));
    }
  }
  // Fireflies + dusk (forest): tod lerps via the existing day/night path.
  const flies = d.type === 'fireflies' && inten > 0.02;
  fireflyPoints.visible = flies;
  if (flies) fireflyMat.opacity = 0.9 * inten;
  if (d.type === 'fireflies' && (d.phase === 'ramp-in' || d.phase === 'active')) {
    todTarget = 0.25; _wxTodOwned = true;
  } else if (_wxTodOwned && !(eventActive && eventActive.type === 'daynight')) {
    _wxTodOwned = false; // Task H: day/night cycle resumes (no forced day)
  }
  // Dust devils at the roadside.
  const devils = d.type === 'dustdevil' && inten > 0.02;
  for (let i = 0; i < dustDevils.length; i++) {
    const cone = dustDevils[i];
    cone.visible = devils;
    if (!devils) continue;
    cone.material.opacity = 0.34 * inten;
    cone.rotation.y += dt * 7;
    if (!save.settings.reduceMotion) cone.position.x = (i === 0 ? -13 : 14) + Math.sin(G.time * 0.9 + i * 2.4) * 2.5;
    cone.position.z += G.speedMs * dt * 0.35;
    cone.position.y = roadHeightAtZ(cone.position.z) + 6.5; // Task C
    if (cone.position.z > -25) cone.position.z = -150 - i * 30;
  }
}
// Advance the director while driving and fire the one-shot effects.
function noteWeatherStarted(type) {
  // A forced start already counted this event; the director's own
  // justStarted for the same event must not double-count it.
  if (!type || runWeather._countedType === type) return;
  runWeather._countedType = type;
  runWeather.events++;
  if (!runWeather.types.includes(type)) runWeather.types.push(type);
}
function updateWeatherDirector(dt) {
  weatherDirector.setFreeDrive(G.mode === 'freedrive');
  weatherDirector.update(dt, G.distance, G.runTime);
  const d = weatherDirector;
  // Task G: metres driven in weather (distance delta while it is up).
  const distDelta = Math.max(0, G.distance - runWeather._prevDist);
  runWeather._prevDist = G.distance;
  if (d.type && d.intensity > 0.05) runWeather.distanceM += distDelta;
  if (d.justWarned) { runWeather._countedType = null; showWeatherWarning(); }
  if (d.justStarted) {
    noteWeatherStarted(d.type);
    maybeShowWeatherTip(d.type);
    hideWeatherBanner();
    if (d.type === 'rain') thunderSound();
    if (d.type === 'avalanche') {
      for (let i = 0; i < 4; i++) { const bz = rnd(-80, -30); burstAt(rnd(-4, 4), roadHeightAtZ(bz) + rnd(2, 5), bz, 0xffffff, 30); }
      blip(120, 55, 0.6, 'sine', 0.2); vibrate(60);
    }
    showToast(`${wxName(d.type)} — ${wxTip(d.type)}`); // words only: toasts are textContent
    showCaption(`${wxName(d.type)} — ${wxTip(d.type)}`);
  }
  if (d.type === 'avalanche' && d.phase === 'active') {
    _wxAvalancheT -= dt;
    if (_wxAvalancheT <= 0) {
      _wxAvalancheT = 0.8;
      const az = rnd(-90, -40);
      burstAt(rnd(-16, 16), roadHeightAtZ(az) + rnd(2, 7), az, 0xffffff, 24);
    }
  }
  if (d.justEnded) {
    const def = WEATHER_DEFS[d.clearedType];
    // Task G: survived = reached the weather and finished it crash-free.
    if (def && d.reachedActive && !d.crashedDuring) {
      runWeather.survived++;
      // Task H achievements: lifetime weather feats.
      if (d.clearedType === 'sandstorm') save.stats.sandstormsSurvived = (save.stats.sandstormsSurvived || 0) + 1;
      if (d.clearedType === 'rain') save.stats.rainSurvived = (save.stats.rainSurvived || 0) + 1;
      checkAchievements();
    }
    runWeather._countedType = null;
    if (def) showToast(wxCleared(d.clearedType));
    if (d.bonusPending > 0) {
      const bonus = d.bonusPending; d.bonusPending = 0;
      earnRunCoins(bonus); // Task D: storm bonus counts toward car unlocks
      popup(`STORM CLEARED +${bonus} coins!`, true);
      showCaption(`Storm cleared! Plus ${bonus} coins.`);
      blip(700, 1400, 0.25, 'sine', 0.12);
    }
  }
  syncWeatherState();
  applyWeatherVisuals(dt);
  if (d.justWarned || d.justStarted || d.justEnded || G.frame % 10 === 0) refreshWeatherChip();
}
function currentSurface() {
  if (surfaceOverride) return { kind: surfaceOverride, grip: SURFACE_GRIP[surfaceOverride] };
  let seg = null;
  for (const s of segments) if (Math.abs(s.position.z) <= SEG_LEN / 2) { seg = s; break; }
  if (!seg) return { kind: 'asphalt', grip: 1 };
  let kind = seg.userData.surface || 'asphalt';
  // Loose patches only count when the car is actually on the patch
  // (x within its bounds) — otherwise it's the map's normal road.
  const ROAD_OF_LOOSE = { sand: 'desertroad', ice: 'snowroad', dirt: 'forestroad' };
  const onLoosePatch = !!ROAD_OF_LOOSE[kind] && G.x >= seg.userData.patchX0 && G.x <= seg.userData.patchX1;
  if (ROAD_OF_LOOSE[kind] && !onLoosePatch) kind = ROAD_OF_LOOSE[kind];
  const baseGrip = SURFACE_GRIP[kind] ?? 1;
  // v1.9.0 drift events: warned sand/snow drift grip while actually on
  // it (never Free Drive/Calm — worldSurfaceOverride enforces that).
  const drift = (typeof worldSurfaceOverride === 'function') ? worldSurfaceOverride() : null;
  if (drift && !onLoosePatch) return drift;
  // Weather Director: a live event imposes its surface on road kinds
  // (rain -> wet 0.82, sandstorm -> sand 0.65, fog bank -> packedSnow
  // 0.6), blended in by intensity so grip eases with the visuals.
  // A loose patch the car is actually on (ice/sand/dirt) keeps its own
  // grip; Free Drive weather never lowers grip at all.
  const wxSurface = weatherDirector.surface();
  if (wxSurface && !onLoosePatch && G.mode !== 'freedrive') {
    const grip = weatherDirector.effectiveGrip(baseGrip);
    return { kind: weatherDirector.intensity > 0.5 ? wxSurface : kind, grip };
  }
  if (roadWet && kind === 'asphalt' && G.mode !== 'freedrive') return { kind: 'wet', grip: SURFACE_GRIP.wet };
  return { kind, grip: baseGrip };
}
function surfaceFactor(surf) {
  const g = surf.grip;
  if (g >= 1) return 1;
  // Audit m12: the blend uses the EFFECTIVE offroad stat (stats.offroad,
  // from carStats in data/cars.js) — the old code read currentCar.offroad
  // directly, so stats.offroad was dead and no upgrade path could ever
  // reach it. Values are unchanged for unupgraded cars (stats.offroad is
  // the car's own offroad value).
  return g + (1 - g) * stats.offroad * 0.5;
}
// Run coins are banked into the persistent wallet when a run ends
// (crash, quit to menu, or restart) — never lost, never double-counted.
function bankRunCoins() {
  if (G.coins > 0) { save.coins += G.coins; G.coins = 0; persistSave(); }
}
// Record one finished run in the lifetime stats (distance, runs, best run
// coins). Guarded so a run is never counted twice (e.g. game over, then
// MAIN MENU on the same run). resetRun() clears the flag for the next run.
let runRecorded = false;
function recordRunEnd() {
  if (runRecorded || G.distance <= 0) return;
  runRecorded = true;
  save.stats.runs++;
  save.stats.totalDistance += Math.floor(G.distance);
  // m7: longest single run, so "First Drive" can require one run >= 100 m.
  save.stats.bestRunDistance = Math.max(save.stats.bestRunDistance || 0, Math.floor(G.distance));
  save.stats.bestRunCoins = Math.max(save.stats.bestRunCoins || 0, G.coins);
  // Task G: lifetime weather survived (per-run record -> save stats).
  const rw = runWeatherState();
  save.stats.weatherSurvived = (save.stats.weatherSurvived || 0) + rw.survived;
  save.stats.weatherDistanceM = (save.stats.weatherDistanceM || 0) + rw.distanceM;
  save.stats.weatherByType = save.stats.weatherByType || {};
  for (const ty of rw.types) save.stats.weatherByType[ty] = (save.stats.weatherByType[ty] || 0) + 1;
  persistSave();
  checkAchievements();
}

// ================= PHASE 5 (kids rebuild): nitro, power-ups, events, tutorial, XP/quests =================
// All Phase 5 run state lives here (reset in resetRun / startRun paths).
const NITRO = { charge: 0, active: 0, cooldown: 0 }; // charge 0..100, active/cooldown seconds
const PU = { shield: 0, magnet: 0, x2: 0, slowmo: 0, ghost: 0 }; // active timers (s)
const PU_KEYS = Object.keys(PU); // v1.9.0: no Object.keys() allocation per frame
const PU_DEFS = {
  shield: { name: 'Shield', icon: ICON_SHIELD, color: '#35d0ff', dur: 30, desc: 'Absorbs one crash!' },
  magnet: { name: 'Coin Magnet', icon: ICON_MAGNET, color: '#ff5d8f', dur: 12, desc: 'Coins fly to you!' },
  x2: { name: '2x Coins', icon: ICON_COINS, color: '#ffc400', dur: 15, desc: 'Double coins!' },
  slowmo: { name: 'Slow-Mo Dodge', icon: ICON_CLOCK, color: '#b78cff', dur: 8, desc: 'Traffic slows down!' },
  ghost: { name: 'Ghost', icon: ICON_GHOST, color: '#f4f6ff', dur: 6, desc: 'Pass through traffic!' },
  // Phase F: Repair Token — a HELD extra life, not a timed power-up.
  // It sits in the HUD as a count (REPAIR x1) and is spent the moment it
  // absorbs a crash. Distinct from Shield (a 30 s timed power-up): the
  // shield saves you while it is active; the token saves you whenever,
  // once, and is then gone.
  repair: { name: 'Repair Token', icon: ICON_SHIELD, color: '#ff9f1a', dur: 0, desc: 'Extra life — absorbs one crash!' },
};
let REPAIR_COUNT = 0; // held repair tokens this run (reset in resetRun)
let reviveUsed = false, reviveOffered = false, consecutiveCrashes = 0;
let runXpEarned = 0, runQuestSnapshot = null;
let eventActive = null; // v1.9.0 mirror of the World Director's live event {type, t, warnT, effectStarted, freeLane, banner}
// Phase 6 (R-42): gradual day/night + per-map moments. todCurrent 1 = day,
// 0.25 = night; the value lerps toward todTarget in update() (~3 s for a
// full transition), so visibility never drops suddenly. todDay is captured
// in setMap() from the map's own sky/sun/fog values.
let todCurrent = 1, todTarget = 1, todDay = null, stormDust = false;
const NIGHT_SKY = { top: new THREE.Color(0x0b1020), mid: new THREE.Color(0x1a2340), hor: new THREE.Color(0x2a1a3a), fog: new THREE.Color(0x0b1020) };
function applyTimeOfDay(f) {
  if (!todDay) return;
  sun.intensity = todDay.sunI * (0.3 + 0.7 * f);
  hemi.intensity = todDay.hemiI * (0.35 + 0.65 * f);
  fill.intensity = (todDay.fill ?? 0.3) * (0.4 + 0.6 * f); // v1.8
  renderer.toneMappingExposure = todDay.exposure * (0.7 + 0.3 * f); // v1.8: matches applyWeatherVisuals
  skyMat.uniforms.top.value.copy(todDay.top).lerp(NIGHT_SKY.top, 1 - f);
  skyMat.uniforms.mid.value.copy(todDay.mid).lerp(NIGHT_SKY.mid, 1 - f);
  skyMat.uniforms.hor.value.copy(todDay.hor).lerp(NIGHT_SKY.hor, 1 - f);
  scene.fog.color.copy(todDay.fog).lerp(NIGHT_SKY.fog, 1 - f);
}
// Forest fireflies: one small additive Points cloud around the road,
// visible only during the fireflies moment.
const FIREFLY_N = 70;
const fireflyGeo = new THREE.BufferGeometry();
const fireflyPos = new Float32Array(FIREFLY_N * 3);
const fireflyBase = new Float32Array(FIREFLY_N * 3);
const fireflyPhase = new Float32Array(FIREFLY_N);
for (let i = 0; i < FIREFLY_N; i++) {
  fireflyBase[i * 3] = rnd(-14, 14); fireflyBase[i * 3 + 1] = rnd(0.5, 4); fireflyBase[i * 3 + 2] = rnd(-120, -14); // v1.9.1: never at the lens
  fireflyPhase[i] = rnd(0, 6.28);
}
fireflyGeo.setAttribute('position', new THREE.BufferAttribute(fireflyPos, 3));
const fireflyMat = new THREE.PointsMaterial({ color: 0xc8ff7a, size: 0.4, map: glowTex, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
const fireflyPoints = new THREE.Points(fireflyGeo, fireflyMat);
fireflyPoints.visible = false; fireflyPoints.frustumCulled = false;
scene.add(fireflyPoints);
function updateFireflies() {
  if (!fireflyPoints.visible) return;
  fireflyPoints.position.y = G.roadY; // Task C
  for (let i = 0; i < FIREFLY_N; i++) {
    fireflyPos[i * 3] = fireflyBase[i * 3] + Math.sin(G.time * 0.7 + fireflyPhase[i]) * 0.8;
    fireflyPos[i * 3 + 1] = fireflyBase[i * 3 + 1] + Math.sin(G.time * 1.3 + fireflyPhase[i] * 2) * 0.4;
    fireflyPos[i * 3 + 2] = fireflyBase[i * 3 + 2];
  }
  fireflyGeo.attributes.position.needsUpdate = true;
}
function startMomentEffect(type) {
  // v1.7.0: weather moments (avalanche / sandstorm / fireflies) moved
  // into the Weather Director — they are distance-scheduled per map,
  // not rolled here. Day/night is the one remaining generic moment.
  if (type === 'daynight') { todTarget = 0.25; }
}
function endMomentEffect(type) {
  // Task H: day/night cycle resumes on its own after the moment.
}
let ghostPath = [], ghostSampleT = 0, ghostOn = false;
let ghostMesh = null;
let playMinutesAcc = 0, breakShown = false;
let tutorialStep = -1; // -1 = off; 0..5 steps
const TUT = { _braked: false };
const TUT_STEPS = [
  // Phase D: the key names in the tutorial text follow the player's
  // bindings (they are functions, evaluated when the step is shown).
  { text: () => `Steer with ${keyLabel(keyCodeFor('left'))} / ${keyLabel(keyCodeFor('right'))} or the arrow keys — give it a try!`, check: () => Math.abs(G.steer) > 0.4 || keyDown('left') || keyDown('right') },
  { text: () => `Hold ${keyLabel(keyCodeFor('gas'))} (or GAS) to speed up!`, check: () => G.kmh > 25 },
  { text: () => `Tap ${keyLabel(keyCodeFor('brake'))} (or BRAKE) to slow down!`, check: () => TUT._braked },
  { text: 'Drive over a coin to collect it!', check: () => G.coinsPicked > 0 },
  { text: 'Zoom past a car closely for a near miss!', check: () => G.nearMisses > 0 },
  { text: () => `Press ${keyLabel(keyCodeFor('nitro'))} (or NITRO) for a boost!`, check: () => NITRO.active > 0 || save.stats.totalNitroUses > 0 },
];
function vibrate(ms) { if (save.settings.haptics && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} } }
function nitroFill(n) { NITRO.charge = Math.min(100, NITRO.charge + n); refreshNitroHud(); }
// Phase D: subtitles for sound cues (Settings > Accessibility). A short
// caption over the HUD for near-misses, power-ups, nitro and crashes —
// the same moments that play a sound. Auto-hides after ~2 s; nothing is
// shown while the setting is off.
let captionTimer = 0;
function showCaption(text) {
  if (!save.settings.subtitles) return;
  const el = $('sound-captions'); if (!el) return;
  el.textContent = text; el.classList.remove('hidden');
  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => el.classList.add('hidden'), 2200);
}
// Phase F: drift (handbrake = hold Shift, or the DRIFT touch button).
// While drifting the score grows with speed; releasing the handbrake
// banks it into run coins (50 pts = 1 coin). Crashing while drifting
// loses the unbanked score — the risk in the risk/reward. The live score
// shows in the HUD drift chip; the banked total is in the run results.
const DRIFT = { score: 0, banked: 0, active: false, debugHold: false };
function handbrakeHeld() { return keys.has('ShiftLeft') || keys.has('ShiftRight') || !!input.handbrake || DRIFT.debugHold; }
function bankDrift() {
  if (DRIFT.score < 50) { DRIFT.score = 0; return 0; }
  const coins = Math.floor(DRIFT.score / 50);
  DRIFT.score = 0; DRIFT.banked += coins;
  earnRunCoins(coins); // Task D: drift coins count toward car unlocks
  popup(`DRIFT +${coins} coins!`, true); blip(620, 1050, 0.2, 'triangle', 0.06); // v1.9.1 soft
  refreshDriftHud();
  return coins;
}
function refreshDriftHud() {
  const el = $('hud-drift'); if (!el) return;
  const show = DRIFT.active || DRIFT.score > 0;
  el.classList.toggle('hidden', !show);
  if (show) el.textContent = `DRIFT ${Math.floor(DRIFT.score)} pts` + (DRIFT.banked > 0 ? ` · banked ${DRIFT.banked}` : '');
}
// Phase F: horn (H key + HUD button). Two-tone, audible + a caption, and
// it counts — the HUD button and the key are the same honk().
let honkCount = 0;
function honk() {
  if (G.state !== 'playing') return { ok: false, reason: 'Not driving.' };
  initAudio(); honkCount++;
  blip(660, 660, 0.18, 'triangle', 0.08); // v1.9.1 soft (was square)
  setTimeout(() => blip(830, 830, 0.15, 'triangle', 0.065), 70);
  showCaption('Honk!'); popup('HONK!', true);
  const deerReacted = extrasHonk(); // Task H: friendly deer hop
  const waveReacted = worldHonk(); // v1.9.0: wave-event people wave back
  return { ok: true, count: honkCount, deerReacted, waveReacted };
}
// Phase F: headlights (L key + HUD button + persisted setting). A real
// spotlight on the car + the beam planes, so the change is visible in
// chase AND cockpit at night/dusk. Off by default; the setting persists.
let headSpot = null;
function ensureHeadSpot() {
  if (headSpot) return;
  headSpot = new THREE.SpotLight(0xfff0d0, 0, 90, 0.46, 0.65, 1.15); // v1.11 P4 defined pool, soft edge
  headSpot.position.set(0, 0.65, -1.6); // v1.11 P4 at the lamps: cabin/dash no longer blown out
  const tgt = new THREE.Object3D(); tgt.position.set(0, 0, -30);
  carGroup.add(tgt); headSpot.target = tgt; carGroup.add(headSpot);
}
function applyHeadlights() {
  const on = !!save.settings.headlights;
  ensureHeadSpot();
  headSpot.intensity = on ? 240 : 0; // v1.11 P4 road pool reads at night/rain, near field not white
  headSpot.visible = on; // v1.9.2: an intensity-0 spotlight still costs a light slot
  for (const b of headlightBeams) b.visible = on && !cockpitShouldHide();
  // Task F cones: only with lights on, Medium/High, chase view.
  for (const c of headlightCones) c.visible = on && !cockpitShouldHide(); // v1.8: cones kept on Low (2 cheap additive planes)
  const chip = $('hud-lights'); if (chip) { chip.classList.toggle('hidden', !on); if (on) chip.textContent = t('hud.lightsOn'); }
  const btn = $('btn-lights'); if (btn) btn.classList.toggle('on', on);
  const pb = $('btn-pause-lights'); if (pb) pb.textContent = on ? 'LIGHTS: ON' : 'LIGHTS: OFF';
  return on;
}
function toggleHeadlights() {
  // Task H: a manual off at night stops the dusk auto-on until daylight.
  if (save.settings.headlights && todCurrent < 0.58) EXTRAS.dnLightsManualOff = true;
  if (!save.settings.headlights) { EXTRAS.dnAutoLights = false; EXTRAS.dnLightsManualOff = false; }
  save.settings.headlights = !save.settings.headlights;
  persistSave(); applyHeadlights();
  showToast(save.settings.headlights ? 'Headlights on.' : 'Headlights off.');
  return save.settings.headlights;
}
function tryNitro() {
  if (G.state !== 'playing') return { ok: false, reason: 'Not driving.' };
  if (NITRO.cooldown > 0) { showToast(`Nitro cooling down — ${NITRO.cooldown.toFixed(1)} s left.`); refreshNitroHud(); return { ok: false, reason: 'cooling down' }; }
  if (NITRO.charge < 100) { showToast(`Nitro needs a full meter — ${Math.floor(NITRO.charge)}%. Near-misses fill it!`); return { ok: false, reason: 'not full' }; }
  NITRO.charge = 0; NITRO.active = 2.5; NITRO.cooldown = 5;
  blip(850, 1450, 0.5, 'sine', 0.055); // v1.9.1: gentle turbo whistle (was 1400->2600 @0.12)
  save.stats.totalNitroUses = (save.stats.totalNitroUses || 0) + 1;
  addShake(0.14, 0.5); // R-39: nitro shake (off under Reduce Motion)
  if (!save.settings.reduceMotion) document.body.classList.add('nitro-on');
  whoosh(); blip(180, 720, 0.4, 'triangle', 0.08); vibrate(60); // v1.9.1 soft nitro
  showCaption('Nitro boost!');
  if (tutorialStep === 5) advanceTutorial();
  refreshNitroHud(); persistSave();
  return { ok: true, reason: 'Nitro!' };
}
function refreshNitroHud() {
  const f = $('nitro-fill'); if (f) f.style.width = NITRO.charge + '%';
  const b = $('btn-nitro'); if (b) { b.classList.toggle('cooling', NITRO.cooldown > 0); b.classList.toggle('ready', NITRO.charge >= 100 && NITRO.cooldown <= 0 && NITRO.active <= 0); b.classList.toggle('active', NITRO.active > 0); b.textContent = NITRO.cooldown > 0 ? 'COOLING' : NITRO.charge >= 100 ? 'NITRO READY!' : 'NITRO'; }
  const cd = $('nitro-cd'); if (cd) { cd.classList.toggle('hidden', NITRO.cooldown <= 0); if (NITRO.cooldown > 0) cd.textContent = `COOLDOWN ${NITRO.cooldown.toFixed(1)}s`; }
}
function givePowerup(type) {
  const def = PU_DEFS[type]; if (!def) return { ok: false, reason: 'Unknown power-up.' };
  if (type === 'repair') {
    REPAIR_COUNT++;
    save.stats.totalPowerups = (save.stats.totalPowerups || 0) + 1;
    if (musicCtl) musicCtl.stinger('powerup'); else blip(900, 1800, 0.25, 'sine', 0.15);
    popup('REPAIR TOKEN! Extra life held.', true);
    showToast('Repair Token — absorbs your next crash!');
    showCaption('Repair Token — extra life!');
    vibrate(40); refreshPowerupHud(); persistSave();
    return { ok: true, reason: 'Repair Token' };
  }
  PU[type] = def.dur;
  save.stats.totalPowerups = (save.stats.totalPowerups || 0) + 1;
  if (musicCtl) musicCtl.stinger('powerup'); else blip(900, 1800, 0.25, 'sine', 0.15); // R-41: sparkle sweep
  popup(`${def.name}!`, true); // R-40: popup is text-only; the SVG icon lives in the HUD chip showToast(`${def.name}: ${def.desc}`);
  showCaption(`${def.name} — ${def.desc}`);
  vibrate(40); refreshPowerupHud(); persistSave();
  return { ok: true, reason: def.name };
}
function refreshPowerupHud() {
  const el = $('hud-powerups'); if (!el) return;
  el.innerHTML = Object.keys(PU).filter(k => PU[k] > 0).map(k => {
    const d = PU_DEFS[k];
    return `<div class="pu-chip" style="border-color:${d.color}">${d.icon} ${d.name} ${Math.ceil(PU[k])}s</div>`;
  }).join('') + (REPAIR_COUNT > 0 ? `<div class="pu-chip" style="border-color:#ff9f1a">${ICON_SHIELD} Repair Token x${REPAIR_COUNT}</div>` : '');
}
function refreshComboHud() {
  const m = $('hud-combo-meter'); if (!m) return;
  m.style.display = G.combo > 1 ? 'block' : 'none';
  $('hud-combo-fill').style.width = (G.combo / 5 * 100) + '%';
  $('hud-combo-label').textContent = `COMBO x${G.combo} — ${Math.max(0, G.comboTimer).toFixed(1)}s`;
  document.body.classList.toggle('combo-glow', G.combo >= 3);
}
// --- Road variety events (R-18): always leave one clearly free lane + >=1.5 s warning ---
// Task C fairness: is a traffic car at screen z visible from the
// driver's eye, or hidden just over a crest? Samples the sight line
// (eye 1.2 m above the road here, traffic roof 1.5 m there) against
// the road profile between. Close event spawns (convoy/pace car)
// prefer a visible spot so a wall never appears from nowhere; the
// regular 300 m+ spawns are beyond fog/crests by design and become
// visible with >= ~55 m to spare thanks to the curvature cap in
// js/hills.js, plus crest chevron signs warn of blind crests.
function visibleFromPlayer(z) {
  if (currentMap.id === 'city' || z >= -15) return true;
  const eyeY = roadHeightAtS(hillDist) + 1.2;
  const topY = roadHeightAtZ(z) + 1.5;
  const steps = Math.max(4, Math.floor(-z / 10));
  for (let i = 1; i < steps; i++) {
    const t = i / steps, zz = z * t;
    if (roadHeightAtZ(zz) > eyeY + (topY - eyeY) * t + 0.25) return false;
  }
  return true;
}
// ================= WORLD DIRECTOR (v1.9.0) =================
// js/world-events.js owns scheduling/arbitration/difficulty (pure logic);
// this section owns every visual, sound and HUD effect. One event at a
// time, always warned first, a free lane always exists, animals and
// pedestrians are NEVER in a lane or hittable, and every actor is a
// pooled pre-built group (merged vertex-colour meshes, realistic muted
// materials — the same art language as the rest of the world, no cartoon
// fallback on Low; Low simply animates fewer sub-groups).
const worldDirector = createWorldDirector({
  mapId: currentMap.id, mode: G.mode,
  freeDrive: G.mode === 'freedrive',
  calm: save.settings.weatherMode === 'calm',
  easyMode: !!save.settings.easyMode,
  seed: (Math.random() * 4294967296) >>> 0,
});
let currentDifficulty = worldDirector.difficulty;
let worldStageSeen = 1;
let worldFreeLane = 0;
let worldMusicBoost = 0;
let worldSoundAt = 0;
let pendingWorldOpts = null;
let worldSurface = null; // {kind, lane, actor} drift grip override (warned only)
const _worldCtx = { weatherWarning: false, weatherHazard: false, invulnerable: false, tutorial: false, freeLaneAvailable: true };
const WORLD_FALLBACK = {
  wave: ['Wave Hello!', 'People are waving — honk back!'],
  cointrail: ['Coin Trail!', 'Follow the shiny coins.'],
  bonuslane: ['Bonus Lane!', 'This lane is full of coins.'],
  pacecar: ['Pace Car Ahead', 'Follow the pace car, keep a safe gap.'],
  daynight: ['Day Turns to Night', 'Lights on, eyes open!'],
  convoy: ['Convoy Ahead', 'Big trucks together — one lane stays open.'],
  oasis: ['Oasis!', 'Water and palms by the road.'],
  ramp: ['Ramp Ahead!', 'Line up straight and enjoy the jump.'],
  tumbleweed: ['Tumbleweed!', 'A rolling bush is crossing — steer gently.'],
  log: ['Logs Ahead', 'Logs rest on the shoulders — centre stays free.'],
  bridge: ['Bridge Ahead', 'Cross slowly, stay in your lane.'],
  deer: ['Deer Crossing', 'A deer is near — slow down and honk gently.'],
  citywalkers: ['People Walking', 'Walkers on the sidewalk — give them space.'],
  construction: ['Construction Ahead', 'One lane narrows — slow down, watch the cones.'],
  market: ['Market Day!', 'Stalls on the sidewalk — drive slowly.'],
  pigeons: ['Pigeons!', 'A flock is taking off — keep steady.'],
  camel: ['Camel Caravan', 'Camels rest by the road — give them room.'],
  roadrunner: ['Roadrunner!', 'A speedy bird races on the shoulder.'],
  eagle: ['Eagle Above', 'An eagle soars overhead.'],
  sanddrift: ['Sand Drift', 'Sand on one lane — steer gently, it is slippery.'],
  goats: ['Goats Ahead', 'Goats graze beside the road.'],
  fox: ['Fox Spotted!', 'A fox watches from the snow.'],
  snowdrift: ['Snow Drift', 'Deep snow on one lane — steer smoothly.'],
  snowcloud: ['Snow Cloud', 'A snowy cloud drifts beside the road.'],
  rabbit: ['Rabbit!', 'A rabbit hops away from the outer lane.'],
  butterflies: ['Butterflies!', 'Butterflies dance by the road.'],
  branch: ['Fallen Branch', 'A branch lies in the outer lane — centre is free.'],
  restarea: ['Rest Area', 'A calm stop with coins by the road.'],
  balloons: ['Hot-Air Balloons!', 'Balloons float above the highway.'],
  sheep: ['Sheep Ahead', 'Sheep graze safely behind their fence.'],
  tractor: ['Tractor Ahead', 'A tractor works on its own track.'],
  roadworks: ['Roadworks Ahead', 'One lane is being repaired — slow down.'],
  rainbow: ['Rainbow!', 'Drive under the colours.'],
};
function worldText(id) {
  const def = EVENT_DEFS[id];
  let title = t('world.' + id + '.title');
  if (title === 'world.' + id + '.title' && def) title = t(def.titleKey);
  if (title === (def && def.titleKey) || title === 'world.' + id + '.title')
    title = (WORLD_FALLBACK[id] || [id])[0];
  let tip = t('world.' + id + '.tip');
  if (tip === 'world.' + id + '.tip' && def) tip = t(def.tipKey);
  if (tip === (def && def.tipKey) || tip === 'world.' + id + '.tip')
    tip = (WORLD_FALLBACK[id] || ['', ''])[1];
  return { title, tip };
}
function worldSound(kind) {
  const now = performance.now();
  if (now - worldSoundAt < 3000) return; // overlap cap: one event sound per 3 s
  worldSoundAt = now;
  if (kind === 'horn') { blip(392, 392, 0.16, 'triangle', 0.055); setTimeout(() => blip(523, 523, 0.18, 'triangle', 0.055), 170); } // v1.9.1 soft horn
  else if (kind === 'warning') { blip(660, 660, 0.15, 'sine', 0.11); setTimeout(() => blip(880, 880, 0.2, 'sine', 0.11), 180); }
  else if (kind === 'chime') { blip(880, 1320, 0.22, 'sine', 0.1); }
  else if (kind === 'nature') { blip(2300, 3100, 0.11, 'sine', 0.045, ambBus); setTimeout(() => blip(2700, 3400, 0.1, 'sine', 0.04, ambBus), 140); }
  else blip(1180, 1760, 0.2, 'sine', 0.07); // sparkle
}
function worldSeedForRun() {
  // Daily: deterministic from the daily code + map (same world for
  // everyone today); every other mode gets a fresh seed per run.
  if (G.mode === 'daily') return hashStr(dailyChallengeCode() + ':world:' + currentMap.id);
  return (Math.random() * 4294967296) >>> 0;
}
function resetWorldForRun() {
  clearWorldActors();
  eventActive = null; pendingWorldOpts = null; worldSurface = null;
  worldStageSeen = 1; worldMusicBoost = 0;
  worldDirector.reset({
    mapId: currentMap.id, mode: G.mode, freeDrive: G.mode === 'freedrive',
    calm: save.settings.weatherMode === 'calm', easyMode: !!save.settings.easyMode,
    seed: worldSeedForRun(), distance: 0,
  });
  currentDifficulty = worldDirector.difficulty;
  difficultyPatchAdd = currentDifficulty.patchChanceAdd;
  const b = $('hud-event');
  if (b && weatherDirector.phase !== 'warning') b.classList.add('hidden');
}
function syncWorldMode() {
  worldDirector.setMode({
    mode: G.mode, freeDrive: G.mode === 'freedrive',
    calm: save.settings.weatherMode === 'calm', easyMode: !!save.settings.easyMode,
  });
  if (worldDirector.justEnded && worldDirector.clearedType) endWorldEvent(worldDirector.clearedType);
  currentDifficulty = worldDirector.difficulty;
}
function computeFreeLaneAvailable() {
  // A lane counts as free when no traffic occupies it in the approach
  // window. Parked cars sit at the kerb (|x| ~4.9) and never close the
  // centre, so traffic is the honest signal here; executors re-check
  // parked cars at their exact spawn slice before placing anything.
  for (const lane of LANES) {
    let blocked = false;
    for (const tr of trafficPool) {
      if (tr.active && Math.abs(tr.group.position.x - lane) < 1.6 && tr.z < -20 && tr.z > -180) { blocked = true; break; }
    }
    if (!blocked) return true;
  }
  return false;
}
function pickWorldFreeLane(z) {
  const clearNear = (lane, zz, d) => {
    if (trafficPool.some(tr => tr.active && Math.abs(tr.group.position.x - lane) < 1 && Math.abs(tr.z - zz) < d)) return false;
    if (currentMap.id === 'city' && parkedCars.some(m => {
      const pz = (m.parent ? m.parent.position.z : 0) + m.position.z;
      return Math.abs(pz - zz) < d && Math.abs(m.position.x - lane) < 2.2;
    })) return false;
    return true;
  };
  const clear = LANES.filter(l => clearNear(l, z, 30));
  if (clear.includes(0)) return 0;
  return clear.length ? clear[0] : null;
}
function rewardCoins(base) {
  const mul = currentDifficulty ? currentDifficulty.rewardMul : 1;
  return Math.max(1, Math.round(base * mul));
}

// ---------- pooled actor builders (merged, realistic materials) ----------
function wMesh(parts, mat) {
  const m = new THREE.Mesh(merged(parts), mat || vertMat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function personMesh(shirt, pants, skin, hair, hat) {
  // v1.11 Phase 3: proportioned rounded figure — tapered torso with
  // shoulders, neck, two-segment arms/legs in a walking stride,
  // rounded shoes. Face-less by design (kid-safe, distance-read).
  const parts = [
    ballAt(0.21, 0, 1.14, 0, shirt, 0.95, 1.45, 0.68),     // torso
    ballAt(0.2, 0, 1.4, 0, shirt, 1.15, 0.62, 0.72),       // shoulders
    ballAt(0.19, 0, 0.86, 0, pants, 1.0, 0.72, 0.75),      // hips
    cylAt(0.055, 0.065, 0.14, 0, 1.52, 0, skin, 6),        // neck
    ballAt(0.145, 0, 1.68, 0, skin, 0.9, 1.08, 0.96),      // head
    ballAt(0.15, 0, 1.75, -0.02, hair, 0.94, 0.72, 0.98),  // hair cap
    ballAt(0.09, 0, 1.62, -0.1, hair, 1.0, 1.1, 0.6),      // hair back
  ];
  for (const sx of [-1, 1]) {
    const stride = sx * 0.3; // opposite arm/leg swing
    const hip = [sx * 0.1, 0.84, 0], knee = [sx * 0.11, 0.46, stride * 0.55], ankle = [sx * 0.11, 0.07, stride];
    parts.push(limbAt(...hip, ...knee, 0.082, 0.06, pants, 6));
    parts.push(limbAt(...knee, ...ankle, 0.06, 0.042, pants, 6));
    parts.push(ballAt(0.075, sx * 0.11, 0.045, stride + 0.07, 0x2c2c30, 0.95, 0.55, 1.9)); // shoe
    const sho = [sx * 0.24, 1.42, 0], elb = [sx * 0.3, 1.1, -stride * 0.5], hand = [sx * 0.3, 0.84, -stride * 0.85];
    parts.push(limbAt(...sho, ...elb, 0.062, 0.05, shirt, 6));
    parts.push(limbAt(...elb, ...hand, 0.048, 0.038, skin, 6));
    parts.push(ballAt(0.052, ...hand, skin, 0.9, 1.15, 0.9));
  }
  if (hat) {
    parts.push(ballAt(0.16, 0, 1.82, 0, hat, 1, 0.62, 1));
    parts.push(cylAt(0.27, 0.28, 0.03, 0, 1.79, 0, hat, 10)); // brim
  }
  return wMesh(parts);
}


function armMesh(sleeve, skin) {
  // Separate waving arm, pivoted at the shoulder (two segments).
  const parts = [
    limbAt(0, 0, 0, 0.05, 0.3, 0, 0.062, 0.05, sleeve, 6),
    limbAt(0.05, 0.3, 0, 0.02, 0.56, 0, 0.048, 0.038, skin, 6),
    ballAt(0.055, 0.02, 0.62, 0, skin, 0.9, 1.2, 0.9),
  ];
  return wMesh(parts);
}


function quadruped(body, dark, scale, opts = {}) {
  // v1.11 Phase 3: rounded body/chest/rump, angled neck, tapered
  // legs, curved tail — goats/fox/sheep read as animals, not boxes.
  const parts = [
    ballAt(0.4, 0, 0.82, -0.04, body, 0.72, 0.8, 1.5),
    ballAt(0.32, 0, 0.86, 0.38, body, 0.78, 0.86, 1),
    ballAt(0.33, 0, 0.88, -0.42, body, 0.76, 0.84, 1),
    limbAt(0, 0.98, 0.5, 0, 1.22, 0.72, 0.14, 0.1, body, 6), // neck
    ballAt(0.17, 0, 1.3, 0.84, body, 0.8, 0.92, 1.3),       // head
    ballAt(0.1, 0, 1.22, 1.08, dark, 0.82, 0.75, 1.25),     // muzzle
    ballAt(0.045, 0, 1.26, 1.2, 0x2c2018),                  // nose
  ];
  for (const sx of [-1, 1]) {
    const ear = new THREE.ConeGeometry(0.07, 0.22, 5);
    ear.scale(1, 1, 0.55); paint(ear, dark);
    ear.rotateZ(sx * -0.35); ear.translate(sx * 0.14, 1.52, 0.72);
    parts.push(ear);
    for (const zz of [0.36, -0.38]) {
      parts.push(limbAt(sx * 0.18, 0.68, zz, sx * 0.19, 0.34, zz + (zz > 0 ? 0.03 : -0.04), 0.08, 0.052, dark, 6));
      parts.push(limbAt(sx * 0.19, 0.34, zz + (zz > 0 ? 0.03 : -0.04), sx * 0.19, 0.05, zz, 0.052, 0.038, dark, 6));
      parts.push(ballAt(0.05, sx * 0.19, 0.04, zz + 0.03, 0x33261a, 0.95, 0.6, 1.35));
    }
  }
  // curved tail: two tapered segments (bushy for the fox)
  const tailR = opts.tail ? 0.11 : 0.05;
  parts.push(limbAt(0, 0.98, -0.68, 0, 0.78, -0.92, tailR, tailR * 0.8, opts.tail || dark, 6));
  parts.push(limbAt(0, 0.78, -0.92, 0, 0.52, -1.02, tailR * 0.8, tailR * 0.45, opts.tail || dark, 6));
  if (opts.horns) for (const sx of [-1, 1]) {
    parts.push(limbAt(sx * 0.1, 1.46, 0.74, sx * 0.2, 1.72, 0.58, 0.038, 0.024, 0xd8cfb8));
    parts.push(limbAt(sx * 0.2, 1.72, 0.58, sx * 0.22, 1.78, 0.4, 0.024, 0.01, 0xcabfa4));
  }
  if (opts.wool) for (let i = 0; i < 8; i++)
    parts.push(clusterAt(0.27, (i % 3 - 1) * 0.19, 1.04 + (i % 2) * 0.13, (Math.floor(i / 3) - 1) * 0.34,
      0xd8d0bc, 0xf6f1e2, 1.05, 0.82, 1.05, i * 7 + 2));
  if (opts.beard) parts.push(ballAt(0.08, 0, 1.02, 1.02, 0xe8e2d2, 0.8, 1.7, 0.8));
  const m = wMesh(parts);
  m.scale.setScalar(scale);
  return m;
}

function coneMesh() {
  const parts = [
    boxAt(0.52, 0.06, 0.52, 0, 0.03, 0, 0x3a3a3e),
    coneAt(0.26, 0.72, 0, 0.42, 0, 0xe86a1c),
    cylAt(0.155, 0.19, 0.16, 0, 0.46, 0, 0xf4f4f0, 10), // reflective band
  ];
  return wMesh(parts);
}
function barrierMesh(len) {
  const parts = [];
  for (let i = 0; i < 4; i++)
    parts.push(boxAt(len / 4, 0.32, 0.08, -len / 2 + len / 8 + i * len / 4, 0.85, 0, i % 2 ? 0xf4f4f0 : 0xe86a1c));
  for (const sx of [-1, 1]) {
    parts.push(boxAt(0.1, 0.9, 0.1, sx * (len / 2 - 0.15), 0.45, 0, 0x555a60));
    parts.push(boxAt(0.5, 0.07, 0.34, sx * (len / 2 - 0.15), 0.035, 0, 0x3a3e44));
  }
  parts.push(boxAt(len, 0.09, 0.06, 0, 0.42, 0, 0x8a8f96));
  return wMesh(parts);
}
function pointsCloud(n, color, size, opacity) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color, size, map: glowTex, transparent: true,
    opacity, depthWrite: false, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return { pts, pos, geo, n };
}
function stallMesh(awning, goods) {
  const parts = [
    boxAt(2.6, 0.95, 1.15, 0, 0.48, 0, 0x8a6a44),          // counter
    boxAt(2.7, 0.09, 1.25, 0, 0.99, 0, 0x6e5436),
  ];
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    parts.push(cylAt(0.045, 0.045, 2.35, sx * 1.28, 1.18, sz * 0.58, 0x5a4630, 6));
  const roof = new THREE.BoxGeometry(3.0, 0.07, 1.7);
  roof.rotateX(0.16); roof.translate(0, 2.42, 0);
  parts.push(paint(roof, awning));
  for (let i = 0; i < 5; i++) // striped awning bands
    parts.push(boxAt(0.34, 0.05, 1.72, -1.2 + i * 0.6, 2.47, 0, i % 2 ? 0xf2ead8 : awning));
  for (let i = 0; i < 8; i++) // crates of produce
    parts.push(sphAt(0.16, -1.05 + (i % 4) * 0.62, 1.16, i < 4 ? -0.28 : 0.3, goods[i % goods.length], 1, 0.8, 1));
  parts.push(boxAt(0.55, 0.4, 0.55, 1.65, 0.2, 0.3, 0x9a7a4e)); // side crate
  parts.push(boxAt(0.5, 0.36, 0.5, -1.62, 0.18, -0.2, 0x8a6a44));
  return wMesh(parts);
}

const WORLD_ACTORS = {};
function registerActor(id, group, opts = {}) {
  group.visible = false;
  scene.add(group);
  WORLD_ACTORS[id] = {
    id, group, active: false, linger: false, z: -160, side: 1, lane: 3.5,
    t: 0, baseX: 0, baseY: 0, follow: opts.follow || 1, // treadmill factor
    anim: opts.anim || [], extras: opts.extras || [], cones: opts.cones || [],
    points: opts.points || null, onUpdate: opts.onUpdate || null, blobs: opts.blobs || null, // v1.11 actor contact shadows
    surfaceKind: opts.surfaceKind || null,
  };
  return WORLD_ACTORS[id];
}
function actorAnim(obj, kind, phase = 0) {
  return { obj, kind, phase, baseY: obj.position.y, baseX: obj.position.x, baseZ: obj.position.z };
}

// --- city: walkers on the sidewalk + crossing guard at the kerb ---
{
  const g = new THREE.Group(); const anim = [];
  const folks = [
    [7.9, -6, 0x3a6ea8, 0x33383f, 0xc89878, 0x2a2018, 0], [8.7, 2, 0xa84a3a, 0x4a4238, 0x8a5a3c, 0x14100c, 0],
    [-8.2, -2, 0x4a7a4e, 0x2e3440, 0xe0b090, 0x5a4028, 0], [-7.8, 7, 0x746a8a, 0x3c3630, 0xb07850, 0x201812, 0],
  ];
  for (const [x, z, sh, pa, sk, ha] of folks) {
    const p = personMesh(sh, pa, sk, ha, 0);
    p.position.set(x, 0.12, z); p.rotation.y = x > 0 ? Math.PI : 0;
    g.add(p); anim.push(actorAnim(p, 'walk', Math.abs(x) + z));
  }
  const guard = personMesh(0xd8c832, 0x2e3440, 0xc89878, 0x2a2018, 0xd8c832); // hi-vis
  guard.position.set(7.5, 0.12, 10); guard.rotation.y = -Math.PI / 2;
  const gArm = armMesh(0xd8c832, 0xc89878);
  gArm.position.set(7.5, 1.5, 9.72); gArm.rotation.z = -0.5;
  const sign = makeRoadSign(['STOP'], 0.62, 0.62, '#c02a2a', '#ffffff');
  sign.scale.setScalar(0.62); sign.position.set(7.5, 0.1, 10.45);
  g.add(guard, gArm, sign);
  anim.push(actorAnim(gArm, 'wave', 0));
  registerActor('citywalkers', g, { anim, extras: [g.children[2], g.children[3]], blobs: [[7.9, -6, 0.8, 0.8], [8.7, 2, 0.8, 0.8], [-8.2, -2, 0.8, 0.8], [-7.8, 7, 0.8, 0.8], [7.5, 10, 0.8, 0.8]] });
}
// --- city: construction narrowing ONE outer lane ---
function buildRoadworks(id, signLines, barrierLen) {
  const g = new THREE.Group(); const cones = [];
  for (let i = 0; i < 6; i++) {
    const c = coneMesh();
    c.userData.tipped = 0; c.userData.localZ = 14 - i * 5.2;
    cones.push(c); g.add(c);
  }
  const barrier = barrierMesh(barrierLen);
  barrier.position.set(0, 0, -16);
  const sign = makeRoadSign(signLines, 2.2, 1.1, '#e86a1c', '#ffffff');
  sign.position.set(0, 0, 22);
  const digger = wMesh([ // parked mini-excavator silhouette on the shoulder
    boxAt(1.7, 0.5, 2.6, 0, 0.45, 0, 0x33383e), boxAt(1.5, 0.75, 1.9, 0, 1.05, -0.2, 0xd8a41c),
    boxAt(1.1, 1.0, 1.1, -0.15, 1.9, -0.55, 0x2e3a44), boxAt(0.34, 0.3, 2.5, 0.35, 1.75, 1.15, 0xd8a41c),
    boxAt(0.3, 1.5, 0.34, 0.35, 1.05, 2.3, 0xc29418), boxAt(0.85, 0.5, 0.6, 0.35, 0.3, 2.55, 0x555a60),
  ]);
  digger.position.set(0, 0, -9);
  g.add(barrier, sign, digger);
  return registerActor(id, g, { cones, extras: [digger] });
}
buildRoadworks('construction', ['ROAD', 'WORKS'], 3.1);
buildRoadworks('roadworks', ['ROAD', 'WORKS'], 3.1);
// --- city: market stalls on the sidewalk ---
{
  const g = new THREE.Group(); const anim = [];
  const s1 = stallMesh(0xa83a3a, [0xe86a1c, 0xd8b83a, 0x7a9a3a, 0xc23a4a]);
  s1.position.set(8.6, 0.12, -5); s1.rotation.y = -Math.PI / 2;
  const s2 = stallMesh(0x2e6e8a, [0xf2ead8, 0xe8a83a, 0x9a4a6e, 0x4a8a5a]);
  s2.position.set(8.6, 0.12, 4.5); s2.rotation.y = -Math.PI / 2;
  const s3 = stallMesh(0x4a7a4e, [0xd84a3a, 0xf0d060, 0x6ea84a, 0xe88ab0]);
  s3.position.set(-8.6, 0.12, 0); s3.rotation.y = Math.PI / 2;
  const shopper = personMesh(0x8a6a9a, 0x33383f, 0xe0b090, 0x3a2818, 0);
  shopper.position.set(7.6, 0.12, -4); shopper.rotation.y = Math.PI / 2;
  const keeper = personMesh(0xd8d2c4, 0x5a4a38, 0x8a5a3c, 0x14100c, 0xa83a3a);
  keeper.position.set(9.4, 0.12, 4.5); keeper.rotation.y = -Math.PI / 2;
  g.add(s1, s2, s3, shopper, keeper);
  anim.push(actorAnim(shopper, 'bob', 1));
  registerActor('market', g, { anim, extras: [s3], blobs: [[8.6, -5, 1.9, 3.4, 0.5], [8.6, 4.5, 1.9, 3.4, 0.5], [-8.6, 0, 1.9, 3.4, 0.5], [7.6, -4, 0.8, 0.8], [9.4, 4.5, 0.8, 0.8]] });
}
// --- city: pigeons scattering from the sidewalk ---
{
  const g = new THREE.Group();
  const pc = pointsCloud(42, 0x9aa2ae, 0.32, 0.95);
  g.add(pc.pts);
  registerActor('pigeons', g, { points: pc });
}
// --- desert: camel caravan resting roadside ---
{
  const g = new THREE.Group(); const anim = [];
  for (let i = 0; i < 3; i++) {
    const c = makeCamel();
    c.position.set(11.5 + (i % 2) * 2.2, 0, -7 + i * 6.5);
    c.rotation.y = -0.5 + i * 0.22; c.castShadow = true;
    g.add(c); anim.push(actorAnim(c, 'graze', i * 1.7));
  }
  const handler = personMesh(0xe8e0cc, 0x7a6248, 0x8a5a3c, 0x201812, 0xf2ead8);
  handler.position.set(9.8, 0, 1); handler.rotation.y = -0.8;
  g.add(handler);
  registerActor('camel', g, { anim, extras: [g.children[2]], blobs: [[11.5, -7, 1.5, 2.6, 0.46], [13.7, -0.5, 1.5, 2.6, 0.46], [11.5, 6, 1.5, 2.6, 0.46], [9.8, 1, 0.8, 0.8]] });
}
// --- desert: roadrunner on the shoulder ---
{
  const g = new THREE.Group();
  const bird = wMesh([
    sphAt(0.22, 0, 0.52, 0, 0x8a7a5e, 0.8, 0.85, 1.5),
    sphAt(0.13, 0, 0.78, 0.34, 0x6e5e46),
    coneAt(0.05, 0.3, 0, 0.76, 0.56, 0x3a3428),
    ballAt(0.09, 0, 0.98, 0.26, 0x4a6e8a, 0.55, 2.6, 0.9), // crest
    ballAt(0.16, 0, 0.82, -0.46, 0x5e4e38, 0.32, 1.9, 0.85), // cocked tail
    cylAt(0.02, 0.02, 0.42, -0.08, 0.21, 0.05, 0xd8a860, 5),
    cylAt(0.02, 0.02, 0.42, 0.08, 0.21, -0.08, 0xd8a860, 5),
  ]);
  bird.position.set(7.8, 0, 0);
  g.add(bird);
  registerActor('roadrunner', g, { anim: [actorAnim(bird, 'runner', 0)] });
}
// --- desert: eagle circling overhead ---
{
  const g = new THREE.Group(); const anim = [];
  const body = wMesh([
    sphAt(0.34, 0, 0, 0, 0x4a3826, 0.75, 0.7, 1.6),
    sphAt(0.2, 0, 0.08, 0.55, 0xf2ead8),
    coneAt(0.09, 0.3, 0, 0.02, 0.82, 0xe8b83a),
    boxAt(0.55, 0.06, 0.5, 0, 0, -0.62, 0xf2ead8),
  ]);
  g.add(body);
  for (const sx of [-1, 1]) {
    const wingGeo = new THREE.BoxGeometry(2.1, 0.06, 0.66, 3, 1, 1); // tapered wing + feather tips
    { const wp = wingGeo.attributes.position;
      for (let v = 0; v < wp.count; v++) {
        const fx = (wp.getX(v) / 2.1 + 0.5);
        wp.setZ(v, wp.getZ(v) * (1 - fx * 0.45) - fx * 0.18);
        wp.setY(v, wp.getY(v) + fx * fx * 0.16); // dihedral lift
      } }
    paint(wingGeo, 0x54402a); wingGeo.translate(sx * 1.05, 0, -0.05);
    if (sx < 0) wingGeo.scale(-1, 1, 1);
    const wingParts = [wingGeo];
    for (let fi = 0; fi < 3; fi++)
      wingParts.push(ballAt(0.16, sx * (2.05 + fi * 0.14), 0.16, -0.3 + fi * 0.14, 0x3e2e20, 1.7, 0.22, 0.55));
    const wing = wMesh(wingParts);
    g.add(wing); anim.push(actorAnim(wing, sx < 0 ? 'wingL' : 'wingR', 0));
  }
  registerActor('eagle', g, { anim, follow: 0.3 });
}
// --- drifts (sand / snow) partially covering ONE outer lane ---
function buildDrift(id, kind, colA, colB) {
  const g = new THREE.Group();
  const parts = [];
  for (let i = 0; i < 9; i++) {
    const m = new THREE.SphereGeometry(1, 9, 6);
    m.scale(1.7 - Math.abs(i - 4) * 0.14, 0.32, 2.6);
    jitterRadial(m, 0.1, i * 3 + 1);
    paintGradient(m, -0.3, 0.35, colB, colA);
    m.translate((i % 3 - 1) * 0.55, 0.02, -12 + i * 3);
    parts.push(m);
  }
  const drift = wMesh(parts);
  drift.castShadow = false;
  const sign = makeRoadSign(kind === 'sand' ? ['SAND'] : ['SNOW', 'DRIFT'], 1.9, 0.95, '#ffc21c', '#222222');
  sign.position.set(0, 0, 19);
  g.add(drift, sign);
  return registerActor(id, g, { surfaceKind: kind });
}
buildDrift('sanddrift', 'sand', 0xe8c890, 0xc9a468);
buildDrift('snowdrift', 'packedSnow', 0xf4f8fc, 0xc8d8e8);
// --- snow: goats + fox + snow cloud ---
{
  const g = new THREE.Group(); const anim = [];
  for (let i = 0; i < 3; i++) {
    const goat = quadruped(0xe8e2d4, 0x9a8a72, 0.92, { horns: true, beard: true });
    goat.position.set(10.5 + i * 1.8, 0.4 + (i % 2) * 0.5, -5 + i * 4.5);
    goat.rotation.y = -0.9 + i * 0.4;
    g.add(goat); anim.push(actorAnim(goat, 'graze', i * 2.1));
  }
  registerActor('goats', g, { anim, extras: [g.children[2]], blobs: [[10.5, -5, 1, 1.6], [12.3, -0.5, 1, 1.6], [14.1, 4, 1, 1.6]] });
}
{
  const g = new THREE.Group(); const anim = [];
  const fox = quadruped(0xc96a2e, 0x8a4418, 0.78, { tail: 0xf2ead8 });
  fox.position.set(9.2, 0, 0); fox.rotation.y = -0.7;
  g.add(fox); anim.push(actorAnim(fox, 'bob', 0.5));
  registerActor('fox', g, { anim, blobs: [[9.2, 0, 0.95, 1.5]] });
}
{
  const g = new THREE.Group();
  const parts = [];
  for (let i = 0; i < 6; i++)
    parts.push(sphAt(2.6 - Math.abs(i - 2.5) * 0.35, (i - 2.5) * 2.4, (i % 2) * 0.7, (i % 3 - 1) * 1.2, 0xe8eef4, 1.25, 0.62, 1));
  const cloud = new THREE.Mesh(merged(parts),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, transparent: true, opacity: 0.92, envMapIntensity: 0.2 }));
  cloud.position.set(17, 13, 0);
  const pc = pointsCloud(90, 0xffffff, 0.3, 0.9);
  pc.pts.position.set(17, 0, 0);
  g.add(cloud, pc.pts);
  registerActor('snowcloud', g, { points: pc, follow: 0.55 });
}
// --- forest: rabbit, butterflies, fallen branch ---
{
  const g = new THREE.Group(); const anim = [];
  const rabbit = wMesh([
    sphAt(0.3, 0, 0.36, 0, 0x9a8a76, 0.85, 0.9, 1.25),
    sphAt(0.19, 0, 0.58, 0.36, 0xa89880),
    ballAt(0.11, -0.09, 0.94, 0.28, 0x8a7a64, 0.55, 2.1, 0.32),
    ballAt(0.11, 0.09, 0.94, 0.28, 0x8a7a64, 0.55, 2.1, 0.32),
    ballAt(0.07, -0.09, 0.94, 0.32, 0xd8a8a8, 0.4, 1.7, 0.2),
    ballAt(0.07, 0.09, 0.94, 0.32, 0xd8a8a8, 0.4, 1.7, 0.2),
    sphAt(0.11, 0, 0.42, -0.4, 0xf2ead8),
    ballAt(0.11, -0.16, 0.07, -0.16, 0x8a7a64, 0.75, 0.5, 1.8),
    ballAt(0.11, 0.16, 0.07, -0.16, 0x8a7a64, 0.75, 0.5, 1.8),
  ]);
  g.add(rabbit);
  anim.push(actorAnim(rabbit, 'rabbit', 0));
  registerActor('rabbit', g, { anim });
}
{
  const g = new THREE.Group();
  const pc = pointsCloud(26, 0xe8a83a, 0.34, 0.95);
  g.add(pc.pts);
  registerActor('butterflies', g, { points: pc });
}
{
  const g = new THREE.Group();
  const parts = [];
  const limb = new THREE.CylinderGeometry(0.13, 0.2, 3.4, 7);
  limb.rotateZ(Math.PI / 2); limb.rotateY(0.35); limb.translate(0, 0.2, 0);
  parts.push(paint(limb, 0x5a4632));
  for (let i = 0; i < 5; i++) {
    const twig = new THREE.CylinderGeometry(0.035, 0.06, 1.1, 5);
    twig.rotateZ(0.9 + i * 0.22); twig.translate(-1.3 + i * 0.65, 0.42, (i % 2 ? 0.3 : -0.25));
    parts.push(paint(twig, 0x6a5238));
    parts.push(sphAt(0.34, -1.35 + i * 0.68, 0.55, (i % 2 ? 0.42 : -0.36), i % 2 ? 0x4a7a38 : 0x5e8a42, 1.2, 0.6, 1));
  }
  const branch = wMesh(parts);
  const sign = makeRoadSign(['BRANCH'], 1.8, 0.8, '#ffc21c', '#222222');
  sign.position.set(0, 0, 18);
  g.add(branch, sign);
  registerActor('branch', g, {});
}
// --- highway: rest area, balloons, sheep, tractor, rainbow ---
{
  const g = new THREE.Group(); const anim = [];
  const hut = wMesh([
    boxAt(5.2, 2.7, 3.6, 0, 1.35, 0, 0xe4dcc8), boxAt(5.7, 0.28, 4.1, 0, 2.85, 0, 0x7a4a34),
    boxAt(1.1, 2.0, 0.1, -1.4, 1.0, 1.82, 0x4a3a2c), boxAt(1.5, 1.0, 0.1, 1.1, 1.65, 1.82, 0x9ac4d8),
    boxAt(5.3, 0.5, 0.12, 0, 2.42, 1.84, 0x2e6e4e),
  ]);
  hut.position.set(13.5, 0, -3);
  const sign = makeRoadSign(['REST', 'AREA'], 2.6, 1.3, '#2e6e4e', '#ffffff');
  sign.position.set(8.6, 0, 9);
  const bench = wMesh([boxAt(2.0, 0.1, 0.55, 0, 0.48, 0, 0x8a6a44),
    boxAt(2.0, 0.5, 0.09, 0, 0.82, -0.26, 0x8a6a44),
    boxAt(0.12, 0.48, 0.5, -0.85, 0.24, 0, 0x3a3e44), boxAt(0.12, 0.48, 0.5, 0.85, 0.24, 0, 0x3a3e44)]);
  bench.position.set(9.6, 0, 2); bench.rotation.y = -Math.PI / 2;
  const table = wMesh([boxAt(1.9, 0.09, 1.0, 0, 0.78, 0, 0x9a7a4e),
    boxAt(1.9, 0.08, 0.34, 0, 0.46, 0.72, 0x8a6a44), boxAt(1.9, 0.08, 0.34, 0, 0.46, -0.72, 0x8a6a44),
    boxAt(0.12, 0.78, 0.9, -0.7, 0.39, 0, 0x6e5436), boxAt(0.12, 0.78, 0.9, 0.7, 0.39, 0, 0x6e5436)]);
  table.position.set(10.4, 0, -8.5);
  const person = personMesh(0x3a7a8a, 0x4a4238, 0xc89878, 0x2a2018, 0xd8b83a);
  person.position.set(9.2, 0, 2.8); person.rotation.y = -1.2;
  g.add(hut, sign, bench, table, person);
  anim.push(actorAnim(person, 'bob', 2));
  registerActor('restarea', g, { anim, extras: [table], blobs: [[13.5, -3, 6, 4.4, 0.5], [9.6, 2, 1.2, 2.4], [10.4, -8.5, 2.3, 1.6], [9.2, 2.8, 0.8, 0.8]] });
}
{
  const g = new THREE.Group(); const anim = [];
  const spots = [[-22, 21, -14], [25, 25, 2], [-30, 28, 16]];
  for (let i = 0; i < spots.length; i++) {
    const b = makeBalloon();
    b.scale.setScalar(2.6);
    b.position.set(spots[i][0], spots[i][1], spots[i][2]);
    g.add(b); anim.push(actorAnim(b, 'float', i * 2.2));
  }
  registerActor('balloons', g, { anim, extras: [g.children[2]], follow: 0.25 });
}
{
  const g = new THREE.Group(); const anim = [];
  const fenceParts = [];
  for (let i = 0; i < 9; i++) fenceParts.push(boxAt(0.12, 1.05, 0.12, 0, 0.52, -14 + i * 3.5, 0x8a7a5e));
  fenceParts.push(boxAt(0.07, 0.12, 29, 0, 0.92, 0, 0x9a8a6a));
  fenceParts.push(boxAt(0.07, 0.12, 29, 0, 0.5, 0, 0x9a8a6a));
  const fence = wMesh(fenceParts);
  fence.position.set(8.6, 0, 0);
  g.add(fence);
  for (let i = 0; i < 5; i++) {
    const sheep = quadruped(0xe9e2d0, 0x4a4038, 0.85, { wool: true });
    sheep.position.set(11 + (i % 3) * 1.9, 0, -8 + i * 3.8);
    sheep.rotation.y = -0.6 + i * 0.35;
    g.add(sheep); anim.push(actorAnim(sheep, 'graze', i * 1.4));
  }
  registerActor('sheep', g, { anim, extras: [g.children[4], g.children[5]], blobs: [[11, -8, 1.1, 1.7], [12.9, -4.2, 1.1, 1.7], [14.8, -0.4, 1.1, 1.7], [11, 3.4, 1.1, 1.7], [12.9, 7.2, 1.1, 1.7]] });
}
{
  const g = new THREE.Group(); const anim = [];
  const tractor = new THREE.Group();
  const body = wMesh([
    boxAt(1.5, 0.85, 2.9, 0, 1.05, 0.25, 0x3e7a34),       // bonnet + chassis
    boxAt(1.45, 1.25, 1.35, 0, 2.0, -0.75, 0x2e3a34),     // cab frame
    boxAt(1.3, 0.95, 1.2, 0, 2.05, -0.75, 0x9ac4d8),      // cab glass
    boxAt(1.6, 0.16, 1.5, 0, 2.72, -0.75, 0x356b2c),      // cab roof
    cylAt(0.07, 0.07, 0.85, 0.5, 1.95, 0.95, 0x33383e, 7),// exhaust stack
    boxAt(1.3, 0.5, 0.5, 0, 0.72, -1.85, 0x8a6a44),       // rear hitch block
  ]);
  tractor.add(body);
  const wheelGeoB = new THREE.CylinderGeometry(0.78, 0.78, 0.42, 14); wheelGeoB.rotateZ(Math.PI / 2);
  const wheelGeoS = new THREE.CylinderGeometry(0.46, 0.46, 0.32, 12); wheelGeoS.rotateZ(Math.PI / 2);
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x22242a, roughness: 0.95 });
  for (const [x, y, z, geo] of [[-0.85, 0.78, -0.95, wheelGeoB], [0.85, 0.78, -0.95, wheelGeoB],
      [-0.72, 0.46, 1.25, wheelGeoS], [0.72, 0.46, 1.25, wheelGeoS]]) {
    const w = new THREE.Mesh(geo, tyreMat);
    w.position.set(x, y, z); w.castShadow = true;
    tractor.add(w); anim.push(actorAnim(w, 'wheel', y));
  }
  tractor.position.set(9.8, 0, 0);
  const track = wMesh([boxAt(2.6, 0.04, 46, 0, 0.02, 0, 0x7a6248),
    boxAt(0.5, 0.05, 46, -0.85, 0.03, 0, 0x66523a), boxAt(0.5, 0.05, 46, 0.85, 0.03, 0, 0x66523a)]);
  track.position.set(9.8, 0, 0); track.castShadow = false;
  g.add(track, tractor);
  registerActor('tractor', g, { anim, blobs: [[9.8, 0, 2.5, 4.2, 0.5]] });
}
{
  const g = new THREE.Group();
  const cols = [0xe84a3a, 0xe88a2e, 0xf0d040, 0x4aa84e, 0x3a7ac2, 0x7a4a9a];
  const parts = [];
  for (let i = 0; i < cols.length; i++) {
    const arc = new THREE.TorusGeometry(40 - i * 1.15, 0.55, 6, 40, Math.PI);
    parts.push(paint(arc, cols[i]));
  }
  const bow = new THREE.Mesh(merged(parts), new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.5, fog: false, depthWrite: false }));
  bow.position.set(0, 0, 0);
  g.add(bow);
  registerActor('rainbow', g, { follow: 0.18 });
}
// --- wave: friendly people roadside, arms up (never in lanes) ---
{
  const g = new THREE.Group(); const anim = [];
  const spots = [[8.4, -8, 0xc25a3a], [9.2, 3, 0x3a6ea8], [-8.4, -3, 0x4a8a5a], [-9.2, 8, 0xd8a83a]];
  for (const [x, z, shirt] of spots) {
    const p = personMesh(shirt, 0x3c4048, 0xc89878, 0x2a2018, 0);
    p.position.set(x, 0, z); p.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2;
    const arm = armMesh(shirt, 0xc89878);
    arm.position.set(x, 1.42, z + (x > 0 ? -0.26 : 0.26));
    g.add(p, arm); anim.push(actorAnim(arm, 'wave', Math.abs(z)));
  }
  registerActor('wave', g, { anim, extras: [g.children[4], g.children[5], g.children[6], g.children[7]], blobs: [[8.4, -8, 0.8, 0.8], [9.2, 3, 0.8, 0.8], [-8.4, -3, 0.8, 0.8], [-9.2, 8, 0.8, 0.8]] });
}

function activateActor(id, opts = {}) {
  const a = WORLD_ACTORS[id];
  if (!a) return false;
  a.active = true; a.linger = false; a.t = 0;
  a.side = opts.side !== undefined && opts.side !== null ? Math.sign(opts.side) || 1
    : (Math.random() < 0.5 ? -1 : 1);
  a.lane = opts.lane !== undefined && opts.lane !== null ? opts.lane : a.side * 3.5;
  a.z = opts.z !== undefined && opts.z !== null ? opts.z : -155;
  const low = effectiveQuality() === 'low';
  for (const ex of a.extras) ex.visible = !low; // Low: fewer animated/extra groups
  for (const c of a.cones) { c.userData.tipped = 0; c.rotation.set(0, 0, 0); }
  if (a.points) {
    const n = a.points.n;
    a.points.geo.setDrawRange(0, low ? Math.floor(n / 2) : n);
    seedWorldPoints(a);
  }
  placeActor(a, 0);
  a.group.visible = true;
  if (a.surfaceKind) worldSurface = { kind: a.surfaceKind, lane: a.lane, actor: a };
  return true;
}
function seedWorldPoints(a) {
  const pos = a.points.pos;
  for (let i = 0; i < a.points.n; i++) {
    if (a.id === 'pigeons') {
      pos[i * 3] = a.side * (7.6 + Math.random() * 1.6);
      pos[i * 3 + 1] = 0.25 + Math.random() * 0.3;
      pos[i * 3 + 2] = -6 + Math.random() * 12;
    } else if (a.id === 'butterflies') {
      pos[i * 3] = a.side * (5.6 + Math.random() * 4);
      pos[i * 3 + 1] = 0.7 + Math.random() * 1.8;
      pos[i * 3 + 2] = -14 + Math.random() * 28;
    } else { // snowcloud fall volume (local to the cloud group offset)
      pos[i * 3] = -7 + Math.random() * 14;
      pos[i * 3 + 1] = Math.random() * 12;
      pos[i * 3 + 2] = -8 + Math.random() * 16;
    }
  }
  a.points.geo.attributes.position.needsUpdate = true;
}
function placeActor(a, dt) {
  // Road-anchored actors sit on the hill profile; sky actors float.
  const sky = a.id === 'eagle' || a.id === 'balloons' || a.id === 'rainbow' || a.id === 'snowcloud';
  let x = 0, y = roadHeightAtZ(a.z);
  if (a.id === 'construction' || a.id === 'roadworks') {
    // Cones taper across the ONE outer lane; barrier closes it far ahead;
    // sign + digger sit on the shoulder. Centre + other lane stay free.
    const lane = a.lane, side = Math.sign(lane) || 1;
    for (let i = 0; i < a.cones.length; i++) {
      const c = a.cones[i];
      const f = i / (a.cones.length - 1);
      c.position.set(side * (5.3 - f * 3.1), 0, c.userData.localZ);
      if (c.userData.tipped > 0) c.rotation.z = Math.min(1, c.userData.tipped) * 1.35 * side;
    }
    a.group.children[a.cones.length].position.x = lane;              // barrier
    a.group.children[a.cones.length + 1].position.x = side * 7.2;    // sign
    a.group.children[a.cones.length + 2].position.x = side * 9.6;    // digger
  } else if (a.surfaceKind || a.id === 'branch') {
    x = a.lane;
    if (a.group.children[1]) a.group.children[1].position.x = Math.sign(a.lane || 1) * 3.6; // sign to shoulder
  } else if (a.id === 'rabbit') {
    x = 0; // rabbit mesh itself moves (see updateWorldActors)
  } else if (a.id === 'eagle') {
    const ang = a.t * (save.settings.reduceMotion ? 0.12 : 0.32);
    x = Math.cos(ang) * 19; y = roadHeightAtZ(a.z) + 25 + Math.sin(a.t * 0.7) * 1.6;
    a.group.rotation.y = -ang;
  } else if (sky) {
    y = a.id === 'rainbow' ? roadHeightAtZ(a.z) : roadHeightAtZ(a.z) + 2;
  }
  // Side-mirrored roadside actors: built for +x, flip by scale for -x.
  const mirrored = ['camel', 'goats', 'fox', 'sheep', 'tractor', 'restarea', 'market', 'citywalkers', 'snowcloud'].includes(a.id);
  a.group.scale.x = mirrored ? a.side : 1;
  a.group.position.set(x, y, a.z);
  if (!sky) a.group.rotation.x = Math.atan(roadSlopeAtZ(a.z)) * 0.9;
}
function updateWorldActors(dt, dz) {
  const low = effectiveQuality() === 'low';
  const rm = save.settings.reduceMotion ? 0.25 : 1; // gentle/still under Reduce Motion
  for (const id in WORLD_ACTORS) {
    const a = WORLD_ACTORS[id];
    if (!a.active) continue;
    a.t += dt;
    a.z += dz * a.follow;
    // Animations: Low animates at most 2 sub-groups per actor.
    const animCap = low ? 2 : a.anim.length;
    for (let i = 0; i < a.anim.length && i < animCap; i++) {
      const an = a.anim[i], o = an.obj, ph = an.phase;
      if (an.kind === 'walk') {
        o.position.y = an.baseY + Math.abs(Math.sin(a.t * 5.2 * rm + ph)) * 0.055 * rm;
        o.rotation.z = Math.sin(a.t * 5.2 * rm + ph) * 0.045 * rm;
        o.position.z = an.baseZ + Math.sin(a.t * 0.32 * rm + ph) * 2.2;
      } else if (an.kind === 'wave') {
        o.rotation.z = (-0.55 + Math.sin(a.t * 6 * rm + ph) * 0.5 * rm) * (o.position.x >= 0 ? -1 : 1);
      } else if (an.kind === 'bob') {
        o.position.y = an.baseY + Math.sin(a.t * 2.1 * rm + ph) * 0.035 * rm;
        o.rotation.y += Math.sin(a.t * 0.9 * rm + ph) * 0.0016 * rm;
      } else if (an.kind === 'graze') {
        o.rotation.x = Math.max(0, Math.sin(a.t * 0.8 * rm + ph)) * 0.14 * rm;
        o.position.y = an.baseY + Math.sin(a.t * 1.7 * rm + ph) * 0.02 * rm;
      } else if (an.kind === 'runner') {
        o.position.y = an.baseY + Math.abs(Math.sin(a.t * 13 * rm)) * 0.09 * rm;
        o.position.z = an.baseZ + Math.sin(a.t * 0.85 * rm) * 7;
        o.rotation.y = Math.cos(a.t * 0.85 * rm) >= 0 ? 0 : Math.PI;
      } else if (an.kind === 'wingL' || an.kind === 'wingR') {
        const flap = Math.sin(a.t * 2.6 * rm) * 0.34 * rm;
        o.rotation.z = an.kind === 'wingL' ? flap : -flap;
      } else if (an.kind === 'float') {
        o.position.y = an.baseY + Math.sin(a.t * 0.45 * rm + ph) * 1.1 * rm;
        o.position.x = an.baseX + Math.sin(a.t * 0.16 * rm + ph) * 1.6 * rm;
      } else if (an.kind === 'wheel') {
        o.rotation.x += dt * 2.4 * rm;
      } else if (an.kind === 'rabbit') {
        // Starts in the outer lane, hops to the shoulder well before the
        // car arrives — never in the centre, never hittable.
        const escape = THREE.MathUtils.clamp((a.z + 72) / 48, 0, 1); // 0 far -> 1 close
        const hop = Math.abs(Math.sin(a.t * 7 * rm)) * 0.32 * rm;
        o.position.x = a.lane + (a.side * 7.4 - a.lane) * escape;
        o.position.y = hop;
        o.rotation.y = a.side > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
    }
    if (a.points) updateWorldPoints(a, dt, rm);
    // Cone tips: soft, non-collidable — a rustle and a tiny slow, no crash.
    for (const c of a.cones) {
      if (c.userData.tipped > 0) { c.userData.tipped = Math.min(1, c.userData.tipped + dt * 3); continue; }
      const cz = a.z + c.userData.localZ;
      if (G.state === 'playing' && Math.abs(cz) < 1.6 && Math.abs(G.x - c.position.x) < 1.05) {
        c.userData.tipped = 0.01;
        G.speedMs *= 0.985; G.kmh = G.speedMs * 3.6;
        burstAt(c.position.x, G.roadY + 0.5, 0, 0xe86a1c, low ? 4 : 8);
        popup('Cone down — gently!', true);
        showCaption('You tipped a cone — no harm done.');
        worldSound('sparkle');
      }
    }
    if (a.id === 'branch' && G.state === 'playing' && !a._brushed &&
        Math.abs(a.z) < 1.8 && Math.abs(G.x - a.lane) < 1.5) {
      a._brushed = true;
      if (G.mode !== 'freedrive') { G.speedMs *= 0.96; G.kmh = G.speedMs * 3.6; }
      burstAt(G.x, G.roadY + 0.5, 0, 0x5e8a42, low ? 5 : 10);
      popup('Leaves everywhere!', true);
      showCaption('You brushed the branch — centre lane was free.');
    }
    placeActor(a, dt);
    if (a.z > 42) { a.active = false; a.linger = false; a.group.visible = false; if (worldSurface && worldSurface.actor === a) worldSurface = null; }
  }
  // Water shimmer (cheap material sine — no shader risk): oasis pond +
  // bridge stream breathe gently; still under Reduce Motion.
  if (!save.settings.reduceMotion) {
    const shimmer = 0.45 + Math.sin(G.time * 1.7) * 0.16;
    if (oasisGroup.visible && oasisGroup.children[1]) oasisGroup.children[1].material.emissiveIntensity = shimmer;
    if (bridgeGroup.visible && bridgeGroup.children[1]) bridgeGroup.children[1].material.emissiveIntensity = 0.5 + Math.sin(G.time * 1.4 + 1) * 0.15;
  }
}
function updateWorldPoints(a, dt, rm) {
  const pos = a.points.pos;
  const n = a.points.geo.drawRange.count === Infinity ? a.points.n : a.points.geo.drawRange.count;
  for (let i = 0; i < n; i++) {
    if (a.id === 'pigeons') {
      // Scatter up and away from the road as the car nears; gentle under RM.
      const lift = THREE.MathUtils.clamp((a.z + 82) / 58, 0, 1);
      pos[i * 3] += a.side * dt * (1.5 + (i % 5) * 0.5) * lift * rm;
      pos[i * 3 + 1] += dt * (2.2 + (i % 4) * 0.7) * lift * rm + Math.sin(a.t * 9 + i) * dt * 0.6 * rm;
      pos[i * 3 + 2] += dt * (1 + (i % 3)) * lift * rm;
    } else if (a.id === 'butterflies') {
      pos[i * 3] += Math.sin(a.t * 2.2 * rm + i * 1.7) * dt * 1.1 * rm;
      pos[i * 3 + 1] += Math.cos(a.t * 3.1 * rm + i * 2.3) * dt * 0.8 * rm;
      if (pos[i * 3 + 1] < 0.4) pos[i * 3 + 1] = 0.4;
      if (pos[i * 3 + 1] > 3.2) pos[i * 3 + 1] = 3.2;
    } else { // snowcloud snowfall beside the road
      pos[i * 3 + 1] -= dt * (1.6 + (i % 4) * 0.4) * (rm < 1 ? 0.5 : 1);
      pos[i * 3] += Math.sin(a.t * 1.3 + i) * dt * 0.7;
      if (pos[i * 3 + 1] < 0) pos[i * 3 + 1] = 12;
    }
  }
  a.points.geo.attributes.position.needsUpdate = true;
}
function clearWorldActors() {
  for (const id in WORLD_ACTORS) {
    const a = WORLD_ACTORS[id];
    a.active = false; a.linger = false; a.group.visible = false; a._brushed = false;
  }
  worldSurface = null;
}
function worldSurfaceOverride() {
  // Drift grip applies ONLY while actually on the drift, after its
  // warning, and never in Free Drive / Calm (visual-only there).
  if (!worldSurface || G.mode === 'freedrive' || save.settings.weatherMode === 'calm') return null;
  const a = worldSurface.actor;
  if (!a.active || Math.abs(a.z) > 14 || Math.abs(G.x - worldSurface.lane) > 1.8) return null;
  return { kind: worldSurface.kind, grip: SURFACE_GRIP[worldSurface.kind] ?? 0.65 };
}

// ---------- event executors ----------
function startWorldEvent(type, opts = {}) {
  const def = EVENT_DEFS[type];
  const z = opts.z !== undefined && opts.z !== null ? opts.z : -155;
  const side = opts.side !== undefined && opts.side !== null ? Math.sign(opts.side) || 1
    : (Math.random() < 0.5 ? -1 : 1);
  let freeLane = pickWorldFreeLane(z);
  if (freeLane === null) freeLane = 0;
  worldFreeLane = freeLane;
  const text = worldText(type);
  eventActive = { type, t: def ? def.durationS : 12, warnT: 0, effectStarted: true,
    freeLane, banner: text.title + ' — ' + text.tip };
  const banner = $('hud-event');
  if (banner && weatherDirector.phase !== 'warning') {
    banner.textContent = eventActive.banner;
    banner.classList.remove('hidden');
  }
  showCaption(eventActive.banner);
  worldSound(def ? def.sound : 'sparkle');
  worldMusicBoost = def && def.category === 'hazard' ? 0.12 : 0.06;
  switch (type) {
    case 'wave':
      activateActor('wave', { z: Math.max(z, -120), side });
      break;
    case 'cointrail':
      spawnCoinTrail(freeLane, -95, rewardCoins(8), 5);
      spawnCoinPattern(-150);
      break;
    case 'bonuslane': {
      let n = 0; const want = rewardCoins(7);
      for (const c of coins) {
        if (c.active) continue;
        const cz = -100 - n * 3.4;
        c.mesh.position.set(freeLane, roadHeightAtZ(cz) + 0.55, cz);
        c.arcY = 0; c.mesh.visible = true; c.active = true;
        if (++n >= want) break;
      }
      break;
    }
    case 'convoy': {
      // Preserved fairness: trucks only in the two non-free lanes, at a
      // slice where the free lane is verifiably clear (traffic + parked).
      let convoyZ = -150;
      if (!visibleFromPlayer(convoyZ) && pickWorldFreeLane(-195) !== null) convoyZ = -195;
      const fl = pickWorldFreeLane(convoyZ);
      if (fl !== null) {
        worldFreeLane = fl; eventActive.freeLane = fl;
        for (const lane of LANES) if (lane !== fl) spawnTrafficAt(lane, convoyZ, 'truck', 45);
      }
      break;
    }
    case 'pacecar': {
      const blockedAt = zz => trafficPool.some(tr => tr.active && Math.abs(tr.z - zz) < 25 && Math.abs(tr.group.position.x) >= 1)
        || (currentMap.id === 'city' && parkedCars.some(m => {
          const ppz = (m.parent ? m.parent.position.z : 0) + m.position.z;
          return Math.abs(ppz - zz) < 25;
        }));
      const candidates = [-120, -150, -90, -180];
      let pz = candidates.find(zz => !blockedAt(zz) && visibleFromPlayer(zz));
      if (pz === undefined) pz = candidates.find(zz => !blockedAt(zz));
      if (pz !== undefined) spawnTrafficAt(0, pz, 'sedan', 55, true);
      break;
    }
    case 'daynight':
      todTarget = 0.25; startMomentEffect('daynight');
      break;
    case 'oasis': spawnOasis(z, side); break;
    case 'ramp': spawnRamp(z, opts.lane !== undefined && opts.lane !== null ? opts.lane : side * 3.5); break;
    case 'tumbleweed': {
      spawnTumbleweed(Math.max(z, -170), side, opts.vx);
      if (effectiveQuality() !== 'low') spawnTumbleweed(Math.max(z, -170) - 35, -side);
      break;
    }
    case 'log': spawnLogSlalom(z); break;
    case 'bridge': spawnBridge(z); break;
    case 'deer': spawnDeer(Math.max(z, -170), side); break;
    case 'construction': case 'roadworks': {
      const lane = opts.lane !== undefined && opts.lane !== null ? opts.lane : side * 3.5;
      worldFreeLane = 0; eventActive.freeLane = 0; // centre + other outer lane free
      activateActor(type, { z, side: Math.sign(lane) || 1, lane });
      break;
    }
    case 'sanddrift': case 'snowdrift': case 'branch': {
      const lane = opts.lane !== undefined && opts.lane !== null ? opts.lane : side * 3.5;
      worldFreeLane = 0; eventActive.freeLane = 0;
      const a = WORLD_ACTORS[type];
      if (a) a._brushed = false;
      activateActor(type, { z, side: Math.sign(lane) || 1, lane });
      if (type === 'branch') spawnCoinTrail(0, z + 16, rewardCoins(5), 5); // reward the free centre
      break;
    }
    case 'rabbit': {
      const lane = side * 3.5;
      worldFreeLane = 0; eventActive.freeLane = 0;
      activateActor('rabbit', { z, side, lane });
      break;
    }
    case 'restarea':
      activateActor('restarea', { z, side });
      spawnCoinTrail(side * 3.5, z + 14, rewardCoins(6), 4.5);
      spawnPowerup(z - 25);
      break;
    case 'market':
      activateActor('market', { z, side });
      spawnCoinTrail(side * 3.5, z + 12, rewardCoins(4), 4.5);
      break;
    default:
      // citywalkers, pigeons, camel, roadrunner, eagle, goats, fox,
      // snowcloud, butterflies, balloons, sheep, tractor, rainbow
      activateActor(type, { z, side, lane: opts.lane });
      break;
  }
  return eventActive;
}
function endWorldEvent(type) {
  const a = WORLD_ACTORS[type];
  if (a && a.active) {
    // Let a close actor finish passing instead of popping out; a far
    // one (slow player) hides in the fog.
    if (a.z > -70) a.linger = true;
    else { a.active = false; a.group.visible = false; }
  }
  if (worldSurface && worldSurface.actor === a) worldSurface = null;
  if (type === 'daynight') endMomentEffect('daynight');
  worldMusicBoost = 0;
  if (eventActive && eventActive.type === type) eventActive = null;
  const b = $('hud-event');
  if (b && weatherDirector.phase !== 'warning') b.classList.add('hidden');
}
function warnWorldEvent(type) {
  const def = EVENT_DEFS[type];
  const text = worldText(type);
  eventActive = { type, t: def ? def.durationS : 12, warnT: 2.5, effectStarted: false,
    freeLane: worldFreeLane, banner: text.title + ' — ' + text.tip };
  const banner = $('hud-event');
  const bannerShown = !!(banner && weatherDirector.phase !== 'warning');
  if (bannerShown) {
    banner.textContent = eventActive.banner;
    banner.classList.remove('hidden');
  }
  // v1.9.2: no duplicate toast under the same banner (it stacked two
  // identical pills over the road on Waleed's phone). The caption below
  // still carries the words for subtitles/screen-reader users; if a
  // weather warning owns the banner, the toast is the notification.
  if (!bannerShown) showToast(eventActive.banner);
  showCaption(eventActive.banner);
  worldSound(def && def.category === 'hazard' ? 'warning' : (def ? def.sound : 'sparkle'));
  if (def && def.category === 'hazard') vibrate([40, 30, 40]);
}
function updateWorldDirector(dt, dz) {
  const wxDef = weatherDirector.def;
  _worldCtx.weatherWarning = weatherDirector.phase === 'warning';
  _worldCtx.weatherHazard = !!(wxDef && wxDef.hazard
    && (weatherDirector.intensity > 0.05 || weatherDirector.phase === 'ramp-in' || weatherDirector.phase === 'active'));
  _worldCtx.invulnerable = G.invuln > 0;
  _worldCtx.tutorial = tutorialStep >= 0;
  _worldCtx.freeLaneAvailable = computeFreeLaneAvailable();
  worldDirector.update(dt, G.distance, _worldCtx);
  currentDifficulty = worldDirector.difficulty;
  difficultyPatchAdd = currentDifficulty.patchChanceAdd;
  if (worldDirector.justWarned && worldDirector.type) warnWorldEvent(worldDirector.type);
  if (worldDirector.justStarted && worldDirector.type) {
    const opts = pendingWorldOpts || {};
    pendingWorldOpts = null;
    startWorldEvent(worldDirector.type, opts);
  }
  if (worldDirector.justEnded && worldDirector.clearedType) endWorldEvent(worldDirector.clearedType);
  // Friendly stage-up note — never over a weather warning/hazard or an
  // event warning; deferred until the road is calm.
  if (worldDirector.stage > worldStageSeen) {
    const busy = _worldCtx.weatherWarning || _worldCtx.weatherHazard || worldDirector.phase === 'warning';
    if (!busy && G.distance > 0) {
      worldStageSeen = worldDirector.stage;
      let msg = t('world.stage.tip', { n: worldDirector.stage });
      if (msg === 'world.stage.tip') msg = `Stage ${worldDirector.stage} — keep driving, you are doing great!`;
      showToast(msg); showCaption(msg); worldSound('chime');
    }
  } else if (worldDirector.stage < worldStageSeen) worldStageSeen = worldDirector.stage;
  if (eventActive) {
    if (worldDirector.phase === 'warning') eventActive.warnT = Math.max(0, eventActive.warnT - dt);
    else if (worldDirector.phase === 'active' && worldDirector.def)
      eventActive.t = Math.max(0, worldDirector.def.durationS * (1 - worldDirector.activeProgress));
  }
  updateWorldActors(dt, dz);
}
function forceWorldEvent(id, opts = {}) {
  if (!EVENT_DEFS[id]) return { ok: false, reason: 'unknown-event', type: id, state: worldState() };
  if (opts.replace && (worldDirector.phase === 'warning' || worldDirector.phase === 'active')) {
    const was = worldDirector.type;
    worldDirector.clear();
    if (was) endWorldEvent(was);
  }
  pendingWorldOpts = { z: opts.z, side: opts.side, lane: opts.lane, vx: opts.vx };
  const r = worldDirector.force(id, { distance: opts.distance !== undefined ? opts.distance : G.distance, skipWarning: !!opts.skipWarning });
  if (!r.ok) { pendingWorldOpts = null; return { ...r, state: worldState() }; }
  if (worldDirector.justWarned) warnWorldEvent(id);
  if (worldDirector.justStarted) {
    const o = pendingWorldOpts || {}; pendingWorldOpts = null;
    startWorldEvent(id, o);
  }
  return { ok: true, reason: 'ok', type: id, state: worldState() };
}
function worldState() {
  const st = worldDirector.state();
  const a = st.type ? WORLD_ACTORS[st.type] : null;
  return {
    ...st,
    eventActive: eventActive ? { ...eventActive } : null,
    freeLane: worldFreeLane,
    freeLaneAvailable: computeFreeLaneAvailable(),
    actor: a ? { id: a.id, active: a.active, z: +a.z.toFixed(1), side: a.side, lane: a.lane } : null,
    extrasCounts: { ...EXTRAS.counts },
  };
}
function difficultyState() {
  const diff = difficultyAt(G.distance, {
    mode: G.mode, freeDrive: G.mode === 'freedrive',
    calm: save.settings.weatherMode === 'calm', easyMode: !!save.settings.easyMode,
  });
  return { ...diff, distance: Math.floor(G.distance), stages: DIFFICULTY_STAGES,
    trafficIntervalMul: +diff.trafficIntervalMul.toFixed(3),
    trafficSpeedMul: +Math.min(1.25, diff.trafficSpeedMul).toFixed(3) };
}
function spawnEvent() {
  // Legacy hook, now routed through the World Director (whitelist, Calm
  // and free-lane rules all apply). Picks a legacy road event by mode.
  if (worldDirector.phase === 'warning' || worldDirector.phase === 'active') return eventActive;
  const types = ['wave', 'cointrail', 'bonuslane', 'pacecar', 'daynight', 'convoy'];
  if (G.mode === 'convoy') types.push('convoy', 'convoy', 'wave');
  if (G.mode === 'coinrush') types.push('cointrail', 'bonuslane', 'cointrail');
  let type = types[Math.floor(Math.random() * types.length)];
  if (save.settings.weatherMode === 'calm' && EVENT_DEFS[type].category === 'hazard') type = 'cointrail';
  forceWorldEvent(type, { skipWarning: true });
  return eventActive;
}
function worldHonk() {
  if (eventActive && eventActive.type === 'wave' && eventActive.effectStarted) {
    popup('They waved back!', true);
    showCaption('You honked — everyone waved back!');
    burstAt(G.x, G.roadY + 1.2, -6, 0xffc93c, 10);
    return true;
  }
  return false;
}

function spawnTrafficAt(lane, z, name, speedKmh, pace = false) {
  const slot = trafficPool.find(t => !t.active); if (!slot) return;
  const tpl = trafficTemplates.get(name === 'snowplough' ? 'truck' : name) || trafficTemplates.get('sedan'); if (!tpl) return;
  slot.group.clear();
  const model = tpl.scene.clone(); applyTrafficVariant(model, tpl); model.scale.setScalar(tpl.scale); model.rotation.y = Math.PI;
  slot.group.add(model);
  slot.halfLen = tpl.size.z / 2; slot.halfWidth = tpl.size.x / 2; slot.wheelRadius = tpl.wheelRadius || 0.32;
  if (name === 'snowplough') { slot.halfLen += 0.55; attachPlough(slot); }
  bindTrafficSlot(slot, model);
  slot.group.position.set(lane, roadHeightAtZ(z), z); slot.speedKmh = speedKmh || rnd(45, 95); slot._effSpeed = slot.speedKmh;
  slot.active = true; slot.passed = false; slot.z = z; slot.group.visible = true; slot._pace = pace; slot._type = name;
}
// --- Crash handling (R-15/R-16): shield absorbs exactly one crash; ghost passes through ---
function handleCrash() {
  if (PU.ghost > 0) return 'ghost'; // passes through — no crash at all
  weatherDirector.noteCrash(); // a real crash forfeits the storm bonus
  if (PU.shield > 0) {
    PU.shield = 0; G.invuln = 2.5; refreshPowerupHud();
    popup('SHIELD SAVED YOU!'); showToast('Shield absorbed the crash — keep going!');
    showCaption('Shield absorbed the crash!');
    blip(500, 1500, 0.3, 'sine', 0.15); vibrate(80);
    return 'absorbed';
  }
  if (REPAIR_COUNT > 0) {
    REPAIR_COUNT--; G.invuln = 2.5; refreshPowerupHud();
    popup('REPAIR TOKEN SAVED YOU!'); showToast('Repair Token absorbed the crash — it is spent now.');
    showCaption('Repair Token absorbed the crash!');
    blip(500, 1500, 0.3, 'sine', 0.15); vibrate(80);
    return 'absorbed';
  }
  showCaption('Crash!');
  return 'fatal';
}
function reviveCostNow() { return KIDS.reviveCost(G.distance); }
function offerRevive() {
  reviveOffered = !reviveUsed;
  const btn = $('btn-revive');
  if (btn) {
    const cost = reviveCostNow();
    const afford = save.coins >= cost;
    btn.classList.toggle('hidden', !reviveOffered);
    btn.textContent = afford ? `ANOTHER GO — ${cost} coins` : `ANOTHER GO — ${cost} coins (you have ${save.coins})`;
    btn.disabled = !afford;
  }
  const pip = $('go-pip');
  if (pip) pip.textContent = 'That was a big one — want another go?';
  const easy = $('go-easy-offer');
  if (easy) easy.classList.toggle('hidden', !(consecutiveCrashes >= 2 && !save.settings.easyMode));
}
function reviveRun() {
  if (reviveUsed || !reviveOffered) return { ok: false, reason: 'No revive left this run.' };
  const cost = reviveCostNow();
  if (save.coins < cost) return { ok: false, reason: `Not enough coins — revive costs ${cost}, you have ${save.coins}.` };
  save.coins -= cost; reviveUsed = true; reviveOffered = false;
  for (const t of trafficPool) if (t.active && Math.abs(t.z) < 40) { t.active = false; t.group.visible = false; }
  G.speedMs = 8; G.kmh = 29; G.invuln = 3;
  persistSave(); setState('playing');
  showToast('Back on the road — good luck!');
  return { ok: true, reason: 'Revived!' };
}
// --- Tutorial (R-10) ---
function startTutorial() {
  tutorialStep = 0; TUT._braked = false;
  $('tutorial').classList.remove('hidden');
  updateTutorialBubble();
  showToast('Tutorial — under 60 seconds! Follow the hints.');
}
function updateTutorialBubble() {
  if (tutorialStep < 0 || tutorialStep >= TUT_STEPS.length) { $('tutorial').classList.add('hidden'); return; }
  $('tutorial-text').textContent = typeof TUT_STEPS[tutorialStep].text === 'function' ? TUT_STEPS[tutorialStep].text() : TUT_STEPS[tutorialStep].text;
  $('tutorial-progress').textContent = `Step ${tutorialStep + 1} of 6`;
  // Phase B (V2 hub): Pip appears in tutorial hint bubbles ONLY when the
  // Pip-tips toggle is on — the tutorial still teaches by doing either way.
  const pf = document.querySelector('#tutorial .pip-face');
  if (pf) pf.style.display = save.settings.pipTips ? '' : 'none';
  $('tutorial').classList.remove('hidden');
}
function advanceTutorial() {
  tutorialStep++;
  if (tutorialStep >= TUT_STEPS.length) { endTutorial(true); return; }
  blip(700, 1100, 0.12); updateTutorialBubble();
}
function endTutorial(done) {
  tutorialStep = -1; $('tutorial').classList.add('hidden');
  if (done) { save.tutorialDone = true; persistSave(); showToast('Tutorial done — nice driving!'); }
}
// --- XP / results (R-22/R-27) ---
let runRewardsDone = false;
function awardRunXp() {
  if (runXpEarned > 0) return { gained: 0, levels: [], level: save.level, xp: save.xp };
  const xp = Math.floor(G.distance / 50) + G.nearMisses * 10 + (G.mission ? 30 : 0);
  const r = KIDS.awardXp(save, xp); // level rewards may pay coins (kids.js counts them)
  runXpEarned = xp;
  noteCoinsEarned(); // Task D: a level-reward coin grant can cross a milestone
  return r;
}
function finishRunRewards() {
  if (runRewardsDone) return;
  runRewardsDone = true;
  // Quests: distance + coins + near-misses + runs + missions, then streak.
  KIDS.ensureQuests(save, todayStr());
  KIDS.questProgress(save, 'distanceM', Math.floor(G.distance));
  KIDS.questProgress(save, 'coins', G.coinsPicked);
  KIDS.questProgress(save, 'nearMiss', G.nearMisses);
  KIDS.questProgress(save, 'runs', 1);
  if (save.stats.mapsDriven) KIDS.questProgressMaps(save, Object.keys(save.stats.mapsDriven).filter(k => save.stats.mapsDriven[k]));
  if (G.mission) KIDS.questProgress(save, 'missions', 1);
  if (G.mapId) KIDS.questProgress(save, 'mapDistanceM', Math.floor(G.distance), G.mapId);
  // Phase 7: "reach a top speed" quests are max-based, not cumulative.
  KIDS.questProgressMax(save, 'topSpeedKmh', Math.floor(save.stats.topSpeed || 0));
  KIDS.touchStreak(save, todayStr(), yesterdayStr());
  save.profile.firstRunDone = true;
  const u = KIDS.unlocks(save); Object.assign(save.unlocked, u);
  // Ghost: keep the best run per map+mode (R-34).
  const key = currentMap.id + '_' + G.mode;
  const prev = save.ghosts[key];
  if (G.distance > 100 && (!prev || G.distance > prev.distance)) {
    save.ghosts[key] = { path: ghostPath.slice(0, 400), distance: Math.floor(G.distance), time: +G.runTime.toFixed(1) };
  }
  // Spin: a good run (500 m+) earns one spin (R-26), max 3 banked.
  if (G.distance >= 500) save.spin.spinsAvailable = Math.min(3, (save.spin.spinsAvailable || 0) + 1);
  // Phase F: bank any unbanked drift score (a clean run end keeps it; a
  // crash discards it — gameOver() zeroes DRIFT.score first).
  if (DRIFT.score >= 50) bankDrift();
  // Phase F: Daily Challenge — today's best, for the local leaderboard.
  if (G.mode === 'daily' && G.distance > 0) {
    const code = dailyChallengeCode();
    const prev = save.dailyChallenge && save.dailyChallenge.date === todayStr() ? (save.dailyChallenge.best || 0) : 0;
    save.dailyChallenge = { date: todayStr(), code, mapId: currentMap.id, best: Math.max(prev, Math.floor(G.distance)) };
  }
  // Phase F: class event — Epic & Legendary cars earn +25% run coins in
  // Coin Rush. The bonus lands in the wallet on top of the banked run
  // coins (bankRunCoins runs after this, on G.coins only).
  G.classBonus = 0;
  if (G.mode === 'coinrush') {
    const cls = carClass(currentCar);
    if (cls === 'Epic' || cls === 'Legendary') {
      G.classBonus = Math.floor(G.coins * 0.25);
      // Task D: the class bonus is earned coins — it counts toward the
      // lifetime meter (it did not before). Mid-run, so the card queues.
      if (G.classBonus > 0) grantWalletCoins(G.classBonus);
    }
  }
  persistSave();
}
function showBreakReminderIfDue() {
  if (save.settings.breakReminder && playMinutesAcc >= 30 && !breakShown) {
    breakShown = true; playMinutesAcc = 0;
    $('break-reminder').classList.remove('hidden');
  }
}
function applyCustomToCar(car) {
  // Paint + finish are applied at model load via styleCarModel override:
  // the custom paint hex is stored on the car object at load time.
  const c = save.custom?.[car.id];
  if (!c) { car._customPaint = undefined; car._customFinish = undefined; car._wheelStyle = 'standard'; car._customTint = 'clear'; return; }
  // Defaults store the paint NAME ('Racing Yellow'), the swatches store
  // the id ('racing-yellow') — accept both, and clear a stale custom
  // paint when the saved value no longer resolves.
  const paint = KIDS.PAINTS.find(p => p.id === c.paint || p.name === c.paint);
  car._customPaint = paint ? parseInt(paint.hex.slice(1), 16) : undefined;
  car._customFinish = c.finish;
  car._wheelStyle = c.wheels || 'standard';
  car._customTint = c.tint || 'clear'; // Phase C (Garage 2.0): window tint
}
// Phase 6 leftover (b): wheel styles / spoiler / stickers really change the 3D car.
// Wheels: the rim primitives merge into one shaded mesh per wheel
// (styleCarModel); a style retints that mesh's material, and 'standard'
// restores the car's factory rim tint exactly.
// Spoiler + stickers are cheap primitive/canvas extras parented to the
// model (model space: front +Z, rear -Z), so they work in drive AND in the
// garage turntable, and disposeOwnedAssets frees them on car switch.
const WHEEL_STYLE_PROPS = {
  sport: { color: 0x2b2f36, metalness: 0.85, roughness: 0.3, emissive: 0x000000, emissiveIntensity: 0 },
  chrome: { color: 0xe8edf2, metalness: 1.0, roughness: 0.1, emissive: 0x000000, emissiveIntensity: 0 },
  neon: { color: 0x0a2a33, metalness: 0.4, roughness: 0.35, emissive: 0x00e5ff, emissiveIntensity: 1.6 },
  'off-road': { color: 0x1a1a1a, metalness: 0.1, roughness: 0.9, emissive: 0x000000, emissiveIntensity: 0 },
  gold: { color: 0xd4af37, metalness: 1.0, roughness: 0.25, emissive: 0x000000, emissiveIntensity: 0 },
};
function applyWheelStyle(mat, style, factoryTint) {
  // v1.8 Phase 3: the rim is one merged mesh per wheel with baked shade
  // vertex colours; the style lives entirely in this material. 'standard'
  // restores the car's factory rim tint (the lightest alloy primitive).
  const p = WHEEL_STYLE_PROPS[style];
  if (!p) {
    if (factoryTint) mat.color.copy(factoryTint);
    mat.metalness = 0.85; mat.roughness = 0.32; mat.envMapIntensity = 0.9;
    if (mat.emissive) mat.emissive.setHex(0x000000);
    mat.emissiveIntensity = 0;
    return;
  }
  mat.color.setHex(p.color); mat.metalness = p.metalness; mat.roughness = p.roughness;
  mat.envMapIntensity = style === 'chrome' || style === 'gold' ? 1.15 : 0.9;
  if (mat.emissive) mat.emissive.setHex(p.emissive);
  mat.emissiveIntensity = p.emissiveIntensity;
}
// Sticker art: tiny vector drawings on a 128 px canvas (no images, no emoji).
// Textures are cached per id and shared — never disposed (10 x 128 px).
const _stickerTexCache = {};
function stickerTexture(id) {
  if (_stickerTexCache[id]) return _stickerTexCache[id];
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'); x.lineJoin = 'round'; x.lineCap = 'round';
  const poly = pts => { x.beginPath(); x.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) x.lineTo(p[0], p[1]); x.closePath(); x.fill(); };
  let ok = true;
  if (id === 'star') { // 5-point star
    x.fillStyle = '#ffc93c'; x.strokeStyle = '#e09f00'; x.lineWidth = 4;
    const pts = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 24 : 56; pts.push([64 + r * Math.cos(a), 64 + r * Math.sin(a)]); }
    poly(pts); x.stroke();
  } else if (id === 'lightning-bolt') {
    x.fillStyle = '#ffd500'; x.strokeStyle = '#e09f00'; x.lineWidth = 4;
    poly([[76, 8], [34, 74], [58, 74], [48, 120], [94, 52], [68, 52]]); x.stroke();
  } else if (id === 'flame') {
    x.fillStyle = '#ff6b1a'; poly([[64, 10], [92, 58], [96, 84], [78, 116], [50, 116], [32, 84], [38, 56]]);
    x.fillStyle = '#ffd500'; poly([[64, 56], [80, 82], [76, 104], [52, 104], [48, 82]]);
  } else if (id === 'rainbow') {
    x.lineWidth = 13; const cols = ['#ff4d4d', '#ffc93c', '#37c978', '#3aa0ff'];
    cols.forEach((col, i) => { x.strokeStyle = col; x.beginPath(); x.arc(64, 108, 78 - i * 13, Math.PI, 0); x.stroke(); });
  } else if (id === 'rocket') {
    x.fillStyle = '#f2f5f7'; poly([[64, 10], [84, 52], [84, 88], [44, 88], [44, 52]]);
    x.fillStyle = '#ff4d4d'; poly([[64, 10], [74, 34], [54, 34]]); poly([[44, 78], [28, 104], [44, 92]]); poly([[84, 78], [100, 104], [84, 92]]);
    x.fillStyle = '#3aa0ff'; x.beginPath(); x.arc(64, 56, 10, 0, 7); x.fill();
    x.fillStyle = '#ff9f1a'; poly([[52, 88], [76, 88], [64, 118]]);
  } else if (id === 'checkered-flag') {
    x.fillStyle = '#22252a'; x.fillRect(14, 14, 100, 12); x.fillRect(14, 92, 100, 12);
    for (let r = 0; r < 4; r++) for (let q = 0; q < 5; q++) { x.fillStyle = (r + q) % 2 ? '#f2f5f7' : '#22252a'; x.fillRect(14 + q * 20, 26 + r * 16.5, 20, 16.5); }
    x.strokeStyle = '#8a6d3b'; x.lineWidth = 6; x.beginPath(); x.moveTo(14, 14); x.lineTo(14, 122); x.stroke();
  } else if (id === 'smiley') {
    x.fillStyle = '#ffd500'; x.beginPath(); x.arc(64, 64, 52, 0, 7); x.fill();
    x.fillStyle = '#22252a'; x.beginPath(); x.arc(46, 52, 8, 0, 7); x.arc(82, 52, 8, 0, 7); x.fill();
    x.strokeStyle = '#22252a'; x.lineWidth = 7; x.beginPath(); x.arc(64, 66, 28, 0.25, Math.PI - 0.25); x.stroke();
  } else if (id === 'shark') {
    x.fillStyle = '#7d9bb5'; poly([[16, 96], [58, 44], [76, 84], [104, 52], [112, 96]]);
    x.fillStyle = '#f2f5f7'; poly([[16, 96], [112, 96], [100, 108], [30, 108]]);
    x.fillStyle = '#22252a'; x.beginPath(); x.arc(58, 76, 5, 0, 7); x.fill();
  } else if (id === 'crown') {
    x.fillStyle = '#ffc93c'; x.strokeStyle = '#e09f00'; x.lineWidth = 4;
    poly([[20, 100], [20, 44], [44, 72], [64, 28], [84, 72], [108, 44], [108, 100]]); x.stroke();
    x.fillStyle = '#ff4d6d'; [[38, 84], [64, 84], [90, 84]].forEach(p => { x.beginPath(); x.arc(p[0], p[1], 6, 0, 7); x.fill(); });
  } else if (id === 'paw-print') {
    x.fillStyle = '#ff7ab8';
    x.beginPath(); x.ellipse(64, 84, 26, 20, 0, 0, 7); x.fill();
    [[36, 52], [56, 38], [76, 38], [94, 52]].forEach(p => { x.beginPath(); x.arc(p[0], p[1], 11, 0, 7); x.fill(); });
  } else ok = false;
  if (!ok) return null;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  _stickerTexCache[id] = tex; return tex;
}
function applyCustomParts(model, car) {
  const c = save.custom?.[car.id];
  for (const child of [...model.children]) if (child.name === 'CustomSpoiler' || child.name.startsWith('CustomSticker')) model.remove(child);
  if (!c) return;
  if (c.spoiler) {
    const g = new THREE.Group(); g.name = 'CustomSpoiler';
    const mat = makePaintMaterial(car._customPaint !== undefined ? car._customPaint : car.paint, car._customFinish);
    const wing = new THREE.Mesh(_ownGeo(new THREE.BoxGeometry(car.width * 0.85, 0.05, 0.38)), mat);
    wing.castShadow = true; g.add(wing);
    const supGeo = _ownGeo(new THREE.BoxGeometry(0.07, 0.16, 0.07));
    for (const sx of [-car.width * 0.3, car.width * 0.3]) { const s = new THREE.Mesh(supGeo, mat); s.position.set(sx, -0.1, 0); g.add(s); }
    g.position.set(0, car.height * 0.94, -(car.length / 2) + 0.18);
    model.add(g);
  }
  // Stickers ride on the rear face (chase view) — max 2, so the tailgate stays readable.
  (c.stickers || []).slice(0, 2).forEach((id, i) => {
    const tex = stickerTexture(id); if (!tex) return;
    const mesh = new THREE.Mesh(_ownGeo(new THREE.PlaneGeometry(0.3, 0.3)), _ownMat(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })));
    mesh.name = 'CustomSticker' + i; mesh.rotation.y = Math.PI;
    mesh.position.set(i === 0 ? -0.5 : 0.5, car.height * 0.45, -(car.length / 2) - 0.015);
    model.add(mesh);
  });
}
function refreshNewBadges() {
  const seen = save._seenScreens || (save._seenScreens = {});
  for (const [id, key] of [['badge-quests', 'quests'], ['badge-roadpass', 'roadpass'], ['badge-collection', 'collection']]) {
    const el = $(id); if (!el) continue;
    const u = KIDS.unlocks(save);
    el.classList.toggle('hidden', !u[key] || !!seen[key]);
  }
}
function markSeen(key) { save._seenScreens = save._seenScreens || {}; save._seenScreens[key] = true; persistSave(); refreshNewBadges(); }

const hud = $('hud'), menuEl = $('menu'), pauseEl = $('pause'), overEl = $('gameover'), touchEl = $('touch');
const garageEl = $('garage'), upgradesEl = $('upgrades'), mapselectEl = $('mapselect');
const settingsEl = $('settings'), achEl = $('achievements');
const rotateEl = $('rotate');
let settingsReturn = 'menu'; // where the settings DONE button goes back to
let upgradesReturn = 'garage'; // where the upgrades BACK button goes back to
// Phase 4 (R-05): rotate gate — driving is landscape-only. Any drive start
// in portrait shows the gate instead of starting; rotating to landscape
// auto-starts the pending drive. BACK returns to the screen it came from.
let rotateReturn = 'menu';
let pendingDrive = null;
function isPortrait() { return innerWidth < innerHeight; }
function driveGate(fn) {
  if (!isPortrait()) return false;
  pendingDrive = fn;
  if (G.state !== 'rotate') rotateReturn = G.state;
  setState('rotate');
  return true;
}
$('btn-rotate-back').onclick = () => { pendingDrive = null; setState(rotateReturn); };
let upgradesCarId = null; // car shown on the upgrades screen (defaults to selected)

// ---------- Phase 4: camera mode (chase default, cockpit optional) ----------
function cockpitShouldHide() {
  return save.settings.camera === 'cockpit' && (G.state === 'playing' || G.state === 'paused');
}
function refreshCockpitVisibility() {
  const hide = cockpitShouldHide();
  if (carModelRoot) carModelRoot.traverse(o => {
    if (o.userData._cockpitHide) o.visible = !hide;
    // Phase I: in cockpit the car skips the shadow pass. The sun is always
    // ahead of the driver on every map (all sun dirs have -z), so the car's
    // own shadow falls behind/under the car and is never visible through
    // the windshield — the blob contact shadow under the car stays. Saves
    // ~80 shadow calls in cockpit; chase restores the recorded value.
    if (o.isMesh && o.userData._castsShadow !== undefined) o.castShadow = hide ? false : o.userData._castsShadow;
  });
  for (const b of headlightBeams) b.visible = !!save.settings.headlights && !hide; // Phase F: beams follow the headlights toggle
  if (hide) for (const sp of [...brakeGlowSprites, ...headGlowSprites, ...exhaustFlames]) sp.visible = false; // v1.8 Phase 3
  cockpitFill.visible = hide; // Phase F: warm fill light, cockpit only
  // v1.7.0 Task B: exactly ONE gauge set. Cockpit = live cluster only:
  // the baked GLB cluster quad drops out of the Screens draw range (the
  // centre nav screen stays) and the HUD speed number/bar hide via the
  // body class (coins/score/distance remain). Chase = HUD chip only:
  // the cluster plane hides and the baked quad is restored for the
  // exterior/menu/garage views, where a parked "0" is correct.
  clusterPlane.visible = hide;
  setBakedClusterVisible(!hide);
  document.body.classList.toggle('cockpit-view', hide);
  mirrorGroup.visible = hide; // Phase A (A5): real rear-view mirror
  if (hide) drawCluster(true);
}
function refreshCameraButton() {
  const b = $('btn-camera');
  if (!b) return;
  const cockpit = save.settings.camera === 'cockpit';
  // Phase G: words, not just an emoji — the button must read as a camera
  // switch at a glance, including on touch.
  b.innerHTML = cockpit ? `${ICON_EYE} ${t('hud.cameraCockpit')}` : `${ICON_CAMERA} ${t('hud.cameraChase')}`; // R-40: SVG, not emoji
  b.title = cockpit ? 'Camera: Cockpit (C)' : 'Camera: Chase (C)';
  b.style.borderColor = cockpit ? 'rgba(255,181,46,.9)' : '';
  const pb = $('btn-pause-camera');
  if (pb) pb.textContent = cockpit ? 'CAMERA: COCKPIT' : 'CAMERA: CHASE';
}
function setCameraMode(mode) {
  if (mode !== 'chase' && mode !== 'cockpit') return { ok: false, reason: 'Unknown camera mode.' };
  save.settings.camera = mode;
  persistSave();
  refreshCockpitVisibility();
  refreshCameraButton();
  return { ok: true, reason: mode === 'cockpit' ? 'Cockpit camera on — dashboard view.' : 'Chase camera on.' };
}
function toggleCamera() { return setCameraMode(save.settings.camera === 'cockpit' ? 'chase' : 'cockpit'); }

// ---------- Phase 4: settings (all functional + persistent) ----------
// Redesign Phase F: adaptive quality. The presets stay exactly as the
// player chose them (applyGraphics used to read save.settings.graphics
// directly); the sampler in frame() only ever moves `adaptiveDrop`, and
// effectiveQuality() folds it in. A manual preset change resets the drop,
// turning adaptive off resets it too, and the drop is never persisted.
const QUALITY_LEVELS = ['low', 'medium', 'high', 'ultra']; // v1.9.0 ladder
// One profile table drives every preset-scaled system so Low/Medium/High/
// Ultra can never drift apart. Low is the SAME realistic art, lighter:
// capped DPR, no shadow pass/bloom/MSAA, thinner particles — never a
// cartoon fallback. Ultra is the PC showcase (full DPR, 4x MSAA at
// desktop DPR, wider shadow frustum, stronger bloom).
const QUALITY_PROFILE = {
  // v1.9.2 Low rebalance: DPR cap 1.25 -> 1.4 and a 360 m fog/draw cap,
  // paid for by thinner particles, no fill light and no grade pass.
  // Entry-phone default (75% resScale) starts at 1.05x CSS px instead
  // of 0.9375x, and DRS can no longer crush it to ~0.66x (see dynSample).
  low:    { dprCap: 1.4,  shadowSize: 0,    shadowExtent: 0,  bloom: 0,    particles: 0.22, mirror: 6, fogFarCap: 360 },
  medium: { dprCap: 1.5,  shadowSize: 1024, shadowExtent: 50, bloom: 0.22, particles: 0.7,  mirror: 3, fogFarCap: Infinity },
  high:   { dprCap: 1.75, shadowSize: 2048, shadowExtent: 60, bloom: 0.3, particles: 1,    mirror: 2, fogFarCap: Infinity },
  ultra:  { dprCap: 2,    shadowSize: 2048, shadowExtent: 75, bloom: 0.36, particles: 1,    mirror: 2, fogFarCap: Infinity },
};
function qualityProfile(q) { return QUALITY_PROFILE[q] || QUALITY_PROFILE.high; }
// v1.9.2: Low caps clear-weather fog far at 360 m (Desert/Snow/Highway
// were 430-450 m). Segments beyond fog are already culled, so this is a
// pure draw-distance saving; the far road strip, far ground and landmark
// silhouettes still close the horizon, and weather fog (always nearer)
// plus the 70 m fairness floor are untouched.
function effectiveFogFar(far) {
  const cap = qualityProfile(effectiveQuality()).fogFarCap;
  return Math.min(far, cap || far);
}
function msaaSamples(q) {
  if (q === 'low') return 0;
  if (q === 'medium') return (DEVICE.coarsePointer && DEVICE.smallScreen) ? 0 : 2;
  if (q === 'ultra') return devicePixelRatio >= 1.75 ? 2 : 4; // dense pixels need less MSAA
  return 2; // high
}
let adaptiveDrop = 0;
let adaptiveBaseQuality = null;
// Task F dynamic resolution scaling (DRS): the FIRST auto-quality
// lever, before the preset ladder above. When Auto quality is on and
// frames stay slower than ~22 ms, the render scale steps down 10% at
// a time (floor 70% of the user's own resolution scale — it multiplies
// resScale, never replaces it, and the chosen preset is untouched);
// it recovers 5% at a time only after sustained fast frames (<13 ms).
// Turning Auto quality off restores 100% at once. Runtime-only, never
// persisted — a manual preset/resolution change also resets it.
let dynScale = 1;
let dynFrames = 0, dynSumMs = 0, dynWindowMs = 0, dynGoodWindows = 0;
let dynStartAt = 0, dynCooldownUntil = 0, dynAvgMs = 0;
function dynSample(rawDt) {
  if (!save.settings.adaptive) {
    if (dynScale !== 1) { dynScale = 1; dynGoodWindows = 0; applyGraphics(); }
    return;
  }
  const now = performance.now();
  if (!dynStartAt) dynStartAt = now;
  if (now - dynStartAt < 3000 || !(rawDt > 0)) return; // boot warm-up
  dynSumMs += Math.min(rawDt, 0.25) * 1000;
  dynWindowMs += Math.min(rawDt, 1) * 1000;
  if (++dynFrames < 45 && dynWindowMs < 1500) return;
  dynAvgMs = dynSumMs / dynFrames;
  dynSumMs = 0; dynFrames = 0; dynWindowMs = 0;
  if (now < dynCooldownUntil) return;
  // v1.9.2: Low targets a stable ~30 fps instead of chasing 45 fps.
  // The old 22 ms trigger fired on any 30 fps phone and, with the 0.7
  // floor, crushed the entry-phone default to ~0.66x CSS px — Waleed's
  // blocky car. Low now steps down only above 34 ms, recovers below
  // 24 ms, and never goes under 0.85 (entry default floor ~0.89x CSS
  // px). Medium+ keep the sharper 22/13 ms behaviour and 0.7 floor.
  const lowQ = effectiveQuality() === 'low';
  const dynDownMs = lowQ ? 34 : 22;
  const dynUpMs = lowQ ? 24 : 13;
  const dynFloor = lowQ ? 0.85 : 0.7;
  if (dynScale < dynFloor) { // quality dropped to Low mid-drive
    dynScale = dynFloor; dynCooldownUntil = now + 2500; applyGraphics(); return;
  }
  if (dynAvgMs > dynDownMs && dynScale > dynFloor) {
    dynScale = Math.max(dynFloor, Math.round((dynScale - 0.05) * 100) / 100);
    dynGoodWindows = 0; dynCooldownUntil = now + 2500;
    applyGraphics();
  } else if (dynAvgMs < dynUpMs && dynScale < 1) {
    if (++dynGoodWindows >= 4) { // sustained headroom only
      dynScale = Math.min(1, Math.round((dynScale + 0.05) * 100) / 100);
      dynGoodWindows = 0; dynCooldownUntil = now + 2500;
      applyGraphics();
    }
  } else if (dynAvgMs >= dynUpMs + 3) dynGoodWindows = 0;
}
// Task F frame-time ring for perfState() (avg/p95). Preallocated.
const frameMsRing = new Float32Array(180);
let frameMsIdx = 0, frameMsCount = 0, framesRendered = 0, tabHidden = false;
function perfState() {
  const n = frameMsCount;
  let avg = 0, p95 = 0;
  if (n > 0) {
    const vals = Array.from(frameMsRing.slice(0, n)).sort((a, b) => a - b);
    avg = vals.reduce((a, b) => a + b, 0) / n;
    p95 = vals[Math.min(n - 1, Math.floor(n * 0.95))];
  }
  return {
    fps: avg > 0 ? Math.round(1000 / avg) : 0,
    frameMsAvg: +avg.toFixed(2), frameMsP95: +p95.toFixed(2),
    drawCalls: lastFrameInfo.calls, triangles: lastFrameInfo.triangles,
    renderScale: +((save.settings.resScale || 1) * dynScale).toFixed(3),
    dpr: renderer.getPixelRatio(), quality: effectiveQuality(),
    chosenQuality: save.settings.graphics,
    dynamicRes: { scale: dynScale, enabled: !!save.settings.adaptive, avgMs: +dynAvgMs.toFixed(1) },
    adaptiveDrop, hiddenPaused: tabHidden, framesRendered,
    device: { ...DEVICE }, deviceDefault: deviceDefaultResult,
    textureCapPx: textureCapPx(), anisotropyCap: anisotropyCap(),
    msaa: composer.renderTarget1.samples, bloomStrength: bloom.strength,
    shadowSize: renderer.shadowMap.enabled ? sun.shadow.mapSize.x : 0,
    mirrorInterval: (effectiveQuality() === 'ultra' || effectiveQuality() === 'high') ? 2 : effectiveQuality() === 'medium' ? 3 : 6,
    skidMarks: skidActiveCount(), headlightCones: headlightConesVisible(),
    sunGlow: sunGlow.visible, benchmark: benchState(),
    fogFar: +scene.fog.far.toFixed(1), gradeEnabled: gradePass.enabled,
    fillLight: fill.visible, headSpotVisible: !!(headSpot && headSpot.visible),
  };
}
// Task F first-launch weak-device check: on a FRESH profile only
// (never onboarded, no distance driven — existing players are never
// touched), sample the first seconds of menu/drive frames once per
// device. If they average slower than ~34 ms and the player has not
// explicitly chosen a graphics preset, select Low once + toast.
// Explicit choices (Settings UI or the setSetting hook) cancel it.
let benchEligible = null, benchDone = false, benchFrames = 0, benchSumMs = 0, benchStartAt = 0;
function benchFlag(get) {
  try {
    if (get) return localStorage.getItem('apex-cockpit-gfx-checked') === '1';
    localStorage.setItem('apex-cockpit-gfx-checked', '1');
  } catch (e) { /* private mode: benchmark simply never persists */ }
  return false;
}
function benchState() { return { eligible: !!benchEligible, done: benchDone, frames: benchFrames }; }
function benchCancel() { benchDone = true; benchFlag(false); }
function benchSample(rawDt) {
  if (benchDone || !(rawDt > 0)) return;
  // v1.9.0: the device-default profile (or an explicit manual choice)
  // already decided — the benchmark must never fight it.
  if (save.settings.gfxExplicit || (deviceDefaultResult && deviceDefaultResult.applied)) { benchDone = true; benchFlag(false); return; }
  if (benchEligible === null) {
    benchEligible = !save.profile.onboarded && !(save.stats.totalDistance > 0) && !benchFlag(true);
    if (!benchEligible) { benchDone = true; return; }
  }
  if (!save.settings.adaptive) { benchDone = true; benchFlag(false); return; }
  const now = performance.now();
  if (!benchStartAt) { benchStartAt = now; return; }
  if (now - benchStartAt < 1000) return; // skip boot jank
  benchFrames++; benchSumMs += Math.min(rawDt, 0.25) * 1000;
  if (benchFrames < 30 || now - benchStartAt < 3500) return;
  benchDone = true; benchFlag(false);
  const avg = benchSumMs / benchFrames;
  if (avg > 34 && save.settings.graphics !== 'low') {
    save.settings.graphics = 'low';
    persistSave(); applySettings(); refreshSettings();
    showToast('Graphics set to LOW so the game runs smoothly on this device — change it any time in Settings.');
  }
}
let adaptiveFrames = 0, adaptiveSumMs = 0, adaptiveAvgMs = 0, adaptiveGoodFrames = 0, adaptiveWindowMs = 0;
let adaptiveStartAt = 0, adaptiveWarmUntil = 0;
function effectiveQuality() {
  // Phase F fix (attempt 2): the drop steps DOWN the ladder (High ->
  // Medium -> Low). The first version ADDED the drop to the index, which
  // clamped at High — the drop counter moved but nothing ever rendered
  // differently (verified: drop 1 with effective still 'high').
  let i = QUALITY_LEVELS.indexOf(save.settings.graphics);
  if (i < 0) i = 2; // unknown preset renders High, never crashes the ladder
  return QUALITY_LEVELS[Math.max(0, i - adaptiveDrop)]; // ultra->high->medium->low; saved preset untouched
}
function adaptiveSample(rawDt) {
  // rawDt is real frame time (seconds), not the clamped game dt.
  if (!save.settings.adaptive) return;
  const now = performance.now();
  if (!adaptiveStartAt) adaptiveStartAt = now;
  if (now - adaptiveStartAt < 5000 || now < adaptiveWarmUntil) return; // boot + post-change warm-up
  if (!(rawDt > 0)) return;
  // Phase F fix (attempt 1): a >250 ms frame used to be SKIPPED as a
  // "hitch" — but on a truly slow device every frame is >250 ms, so the
  // sampler never fired at all (verified: 20 s of ~1 fps SwiftShader
  // left the drop at 0). Clamp instead: one tab-switch spike adds at
  // most ~2.8 ms to a 90-frame average, while genuinely slow frames
  // still count toward the drop.
  adaptiveSumMs += Math.min(rawDt, 0.25) * 1000;
  adaptiveWindowMs += Math.min(rawDt, 1) * 1000;
  // Evaluate after 90 frames OR 5 s of frames, whichever comes first —
  // a pure frame-count window would take 90 s to fire at 1 fps.
  if (++adaptiveFrames < 90 && adaptiveWindowMs < 5000) return;
  adaptiveAvgMs = adaptiveSumMs / adaptiveFrames;
  adaptiveSumMs = 0; adaptiveFrames = 0; adaptiveWindowMs = 0;
  if (adaptiveAvgMs > 30 && adaptiveDrop < QUALITY_LEVELS.length - 1) {
    adaptiveDrop++;
    adaptiveGoodFrames = 0;
    adaptiveWarmUntil = now + 2000;
    applyGraphics(); // re-applies at the new effective level
  } else if (adaptiveAvgMs < 15 && adaptiveDrop > 0) {
    adaptiveGoodFrames += 90; // sustained smooth frames only — one good window is not enough
    if (adaptiveGoodFrames >= 600) {
      adaptiveDrop--;
      adaptiveGoodFrames = 0;
      adaptiveWarmUntil = now + 2000;
      applyGraphics();
    }
  } else adaptiveGoodFrames = 0;
}
function applyGraphics() {
  // A manual preset change starts the adaptive ladder over at the new preset.
  if (adaptiveBaseQuality !== save.settings.graphics) {
    adaptiveBaseQuality = save.settings.graphics;
    adaptiveDrop = 0; adaptiveGoodFrames = 0;
    dynScale = 1; dynGoodWindows = 0; // Task F: manual preset change resets DRS too
  }
  if (!save.settings.adaptive) { adaptiveDrop = 0; dynScale = 1; }
  const q = effectiveQuality();
  if (q === 'low' && dynScale < 0.85) dynScale = 0.85; // v1.9.2 DRS floor
  // Phase D: resolution scale multiplies the preset's pixel ratio (a real
  // render-resolution change, not a CSS scale — renderer + composer both).
  // Task F: DRS multiplies the user's scale (never replaces it); the
  // total is clamped so it can never go unreadably soft or above DPR 2.
  const scale = (save.settings.resScale || 1) * dynScale;
  const prof = qualityProfile(q);
  // v1.9.2 DPR caps Low 1.4 / Medium 1.5 / High 1.75 / Ultra 2, times
  // resScale x DRS, floored at 0.6 so the phone default stays readable.
  const pr = Math.max(0.6, Math.min(2, Math.min(devicePixelRatio, prof.dprCap) * scale));
  renderer.setPixelRatio(pr);
  composer.setPixelRatio(pr);
  const vp = viewportSize();
  composer.setSize(vp.w, vp.h);
  // v1.8 Phase 1 AA fix: the composer render targets had NO MSAA samples,
  // so renderer antialias:true never applied to the driving view (only the
  // direct-render garage was antialiased). Quality-scaled samples on the
  // composer targets: High 4x, Medium 2x, Low 0 (pixel ratio 1 floor).
  // v1.8 Phase 7: at DPR ~2 (most phones) 4x MSAA doubles the already
  // 4x pixel count for edge quality the dense pixels already provide —
  // High drops to 2x there (still antialiased, half the MSAA bandwidth).
  // Keyed to device DPR, not the DRS-scaled ratio, so DRS stepping down
  // never flips samples back up mid-drive.
  const samples = msaaSamples(q); // Low 0, Medium 2 (0 coarse+small), High 2, Ultra 4 (2 at DPR>=1.75)
  if (composer.renderTarget1.samples !== samples) {
    composer.renderTarget1.samples = samples;
    composer.renderTarget2.samples = samples;
    composer.renderTarget1.dispose();
    composer.renderTarget2.dispose();
  }
  // Phase D: shadows and bloom are their own toggles now, on top of the
  // preset (Low still forces both off — the preset is the perf floor;
  // v1.8 softens that cliff below instead of re-adding the shadow pass).
  const shadows = q !== 'low' && save.settings.shadows !== false;
  const size = prof.shadowSize || 2048;
  const extent = prof.shadowExtent || 60; // ultra widens to ±75 m
  if (sun.shadow.camera.right !== extent) {
    sun.shadow.camera.left = -extent; sun.shadow.camera.right = extent;
    sun.shadow.camera.top = extent; sun.shadow.camera.bottom = -extent;
    sun.shadow.camera.updateProjectionMatrix();
  }
  if (renderer.shadowMap.enabled !== shadows || (shadows && sun.shadow.mapSize.x !== size)) {
    renderer.shadowMap.enabled = shadows;
    sun.castShadow = shadows;
    if (shadows) {
      sun.shadow.mapSize.set(size, size);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    // Toggling shadows needs material programs rebuilt.
    scene.traverse(o => { if (o.isMesh) o.material.needsUpdate = true; });
    garageScene.traverse(o => { if (o.isMesh) o.material.needsUpdate = true; });
  }
  bloom.enabled = q !== 'low' && save.settings.bloomOn !== false;
  bloom.strength = prof.bloom; // Medium .24 / High .32 / Ultra .38 (Low: pass disabled)
  // v1.9.2 cheaper Low, sharper pixels: no colour-grade fullscreen pass
  // and no fill directional light (sun + hemisphere + sky IBL remain, so
  // the realistic look holds). The saved fill-rate funds DPR cap 1.4.
  gradePass.enabled = q !== 'low';
  // v1.11: the fill light now stays ON at every preset (intensity is
  // scaled in applyWeatherVisuals: 55% on Low, 0 in a Low sandstorm so
  // that look is unchanged). Faces turned from the sun keep modelling
  // on the itel instead of going flat; keeping the light in the shader
  // also removes the program rebuild the old visible-toggle caused.
  fill.visible = true;
  contactMat.uniforms.uPreset.value = q === 'low' ? 1 : q === 'medium' ? 0.72 : q === 'ultra' ? 0.55 : 0.6;
  // v1.11 shadow quality per preset: texel size differs (1024 over
  // +-50 m vs 2048 over +-60/75 m), so bias/normalBias follow it —
  // less acne on Medium, tighter contact on High/Ultra.
  sun.shadow.bias = q === 'medium' ? -0.00025 : -0.00015;
  sun.shadow.normalBias = q === 'medium' ? 0.07 : q === 'ultra' ? 0.04 : 0.05;
  // v1.8 Low-cliff softening: Low keeps reduced versions of the cheap
  // atmosphere (sun glow, sky streak, skid ribbons, ambient particles at
  // 35%, headlight cones, colour grade, stronger contact blob) — only the
  // expensive shadow pass + bloom stay off.
  skyMat.uniforms.fx.value = q === 'low' ? 0.45 : 1;
  sunGlow.visible = true;
  sunGlow.scale.setScalar(q === 'low' ? 115 : q === 'ultra' ? 230 : 215); // v1.9.2 less additive overdraw on Low
  if (skidMesh) skidMesh.visible = true;
  blobShadow.material.opacity = q === 'low' ? 0.9 : q === 'medium' ? 0.7 : q === 'ultra' ? 0.55 : 0.6;
  // v1.8 Phase 7: backdrop-blur follows the EFFECTIVE quality, not just
  // the chosen preset — an adaptive drop to Low now also sheds the
  // panel/HUD blur (applySettings sets the same class from the chosen
  // preset; this runs after it and wins). Atlas scale follows the
  // chosen preset only (see facadeAtlasScale).
  document.body.classList.toggle('gfx-low', q === 'low');
  rebuildFacadeAtlasIfNeeded();
  applyHeadlights(); // Task F: headlight cones follow quality too
  applyAmbientVisibility();
  updateSegmentVisibility(true); // v1.9.2: Low fog cap changes culling now
}
// Phase D: one place decides ambient-particle visibility + density, so
// the preset, the particles setting, map changes and weather events can
// never disagree. 'off' always wins (even a forced sandstorm); 'low'
// draws 40% of the points; the Low preset hides them for performance.
// Task F: particle budget by quality (Medium draws 70% of ambient).
function particleQualityFactor() { return qualityProfile(effectiveQuality()).particles; } // v1.9.2 Low 22% / Medium 70% / High+Ultra 100%
function applyAmbientVisibility(force = false) {
  const on = save.settings.particles !== 'off' && (force || !!currentMap.particles); // v1.8: Low shows reduced ambient instead of none
  setAmbientVisible(on);
  setAmbientDensity((save.settings.particles === 'low' ? 0.4 : 1) * particleQualityFactor());
}
function refreshTouchControls() {
  const buttons = save.settings.controls === 'buttons';
  $('wheel').style.display = buttons ? 'none' : '';
  const sb = $('steer-btns');
  if (sb) sb.classList.toggle('hidden', !buttons);
}
// Phase D: speed display — the HUD speedometer, the cockpit cluster and
// the hub car card all show the chosen unit; the sim always runs in km/h.
function displaySpeed(kmh) {
  if (save.settings.speedUnits === 'mph') return { value: Math.round(kmh * 0.621371), unit: 'MPH' };
  return { value: Math.round(kmh), unit: 'KM/H' };
}
function fmtSpeed(kmh) { const d = displaySpeed(kmh); return `${d.value} ${d.unit === 'MPH' ? 'mph' : 'km/h'}`; }
let _appliedLanguage = null;
function applySettings() {
  // Task G i18n: language + dir on <html>, static tagged strings, then
  // the dynamic refreshers below (camera button, weather chip) read t().
  // On an actual language change, re-render the dynamic core screens so
  // nothing stays in the old language behind the settings panel.
  const langChanged = _appliedLanguage !== save.settings.language;
  _appliedLanguage = save.settings.language;
  setLanguage(save.settings.language);
  applyI18n(langChanged);
  if (langChanged) {
    const lt = document.getElementById('loading-tip');
    if (lt) lt.textContent = t('tip.' + loadTipIdx);
    refreshMenu();
    if (G.state === 'maps') refreshMapSelect();
    if (G.state === 'garage') refreshGarage();
    refreshResultWeather();
    refreshUnlockProgress();
  }
  applyVolumes();
  if (musicBus) musicBus.gain.value = save.settings.musicMuted ? 0 : save.settings.music;
  // Redesign Phase E: the reduce-motion setting also drives a body class
  // so CSS animations/transitions can switch off with it (see index.html).
  document.body.classList.toggle('reduce-motion', !!save.settings.reduceMotion);
  // Phase 4 (R-07/R-09): HUD scale, text size and colour-blind mode are
  // body classes (tokens in css/tokens.css); all three persist in the save.
  document.body.classList.toggle('hud-s', save.settings.hudScale === 'S');
  document.body.classList.toggle('hud-l', save.settings.hudScale === 'L');
  document.body.classList.toggle('text-s', save.settings.textSize === 'S');
  document.body.classList.toggle('text-l', save.settings.textSize === 'L');
  document.body.classList.toggle('colorblind', !!save.settings.colorblind);
  // Phase D: high contrast + touch size are body classes too; the FPS
  // chip shows only while its setting is on; the HUD unit label follows
  // the speed-units setting.
  document.body.classList.toggle('high-contrast', !!save.settings.highContrast);
  // v1.8 Phase 5: Low preset drops menu backdrop blur (priciest menu effect).
  document.body.classList.toggle('gfx-low', save.settings.graphics === 'low');
  document.body.classList.toggle('touch-s', save.settings.touchSize === 'S');
  document.body.classList.toggle('touch-l', save.settings.touchSize === 'L');
  const fc = $('fps-counter'); if (fc) fc.classList.toggle('hidden', !save.settings.fpsCounter);
  const su = $('speed-unit'); if (su) su.textContent = displaySpeed(0).unit;
  // Phase D: turning subtitles off hides any caption already on screen.
  if (!save.settings.subtitles) { const cap = $('sound-captions'); if (cap) cap.classList.add('hidden'); }
  // m9: the mute button must reflect the restored state on boot, not just
  // after a toggle.
  const mb = $('btn-mute');
  if (mb) mb.innerHTML = muted ? ICON_SOUND_OFF : ICON_SOUND_ON; // R-40: SVG speaker
  const pmb = $('btn-pause-mute');
  if (pmb) pmb.textContent = muted ? 'SOUND: OFF' : 'SOUND: ON';
  applyGraphics();
  refreshTouchControls();
  refreshCameraButton();
  refreshCockpitVisibility();
  applyHeadlights(); // Phase F: persisted headlights state
  // v1.7.0 Weather Director: Auto = map-aware distance weather;
  // Calm = no hazards (ramps any live hazard out gently). There is no
  // global rain toggle any more — rain follows the map whitelist.
  weatherDirector.setMode(save.settings.weatherMode);
  syncWorldMode(); // v1.9.0: Calm/Easy reach the World Director too
  syncWeatherState();
  applyWeatherVisuals(0);
  refreshWeatherChip(true);
}
function refreshSettings() {
  const st = save.settings;
  const setRange = (id, valId, v) => { const el = $(id); if (!el) return; el.value = Math.round(v * 100); $(valId).textContent = Math.round(v * 100) + '%'; };
  setRange('set-master', 'set-master-val', st.master);
  setRange('set-engine', 'set-engine-val', st.engine);
  setRange('set-music', 'set-music-val', st.music);
  setRange('set-ambience', 'set-ambience-val', st.ambience);
  setRange('set-sfx', 'set-sfx-val', st.sfx);
  setRange('set-ui', 'set-ui-val', st.ui);
  $('set-sens').value = st.sensitivity;
  $('set-sens-val').textContent = st.sensitivity.toFixed(1) + '×';
  for (const [id, key] of [['set-graphics', 'graphics'], ['set-camera', 'camera'], ['set-controls', 'controls'], ['set-hudscale', 'hudScale'], ['set-textsize', 'textSize'], ['set-particles', 'particles'], ['set-fpscap', 'fpsCap'], ['set-touchsize', 'touchSize'], ['set-speedunits', 'speedUnits'], ['set-weather', 'weatherMode'], ['set-language', 'language']]) {
    for (const b of document.querySelectorAll('#' + id + ' button')) b.classList.toggle('active', b.dataset.v === String(st[key]));
  }
  // Resolution scale is numeric in the save; the seg stores it as a string.
  for (const b of document.querySelectorAll('#set-resscale button')) b.classList.toggle('active', parseFloat(b.dataset.v) === st.resScale);
  const cbBtn = $('set-colorblind');
  if (cbBtn) cbBtn.textContent = st.colorblind ? t('common.on') : t('common.off');
  $('set-motion').textContent = st.reduceMotion ? t('common.on') : t('common.off');
  // Phase D: the mute row on this screen mirrors the persisted muted
  // setting (same value the HUD button toggles).
  const muteBtn = $('set-mute');
  if (muteBtn) muteBtn.innerHTML = st.muted ? `${ICON_SOUND_OFF} ${t('settings.muted')}` : `${ICON_SOUND_ON} ${t('settings.soundOn')}`; // R-40: SVG speaker
  const noteKey = 'settings.note' + st.graphics[0].toUpperCase() + st.graphics.slice(1);
  $('set-graphics-note').textContent = (t(noteKey) !== noteKey ? t(noteKey)
    : st.graphics === 'ultra' ? 'Pixel ratio up to 2, widest shadows, strongest glow — best on a powerful device.'
    : t('settings.noteHigh'))
  // Redesign Phase F: say so honestly when adaptive quality has stepped
  // the effective level below the chosen preset (runtime-only, never saved).
  + (adaptiveDrop > 0 ? t('settings.noteAutoLowered', { q: t('settings.' + effectiveQuality()).toUpperCase() }) : '')
  + (dynScale < 1 ? t('settings.noteDynRes', { n: Math.round(dynScale * 100) }) : '');
  // Redesign Phase F: the adaptive toggle mirrors the persisted setting.
  const adBtn = $('set-adaptive');
  if (adBtn) adBtn.textContent = st.adaptive ? t('common.on') : t('common.off');
  for (const [id, key] of [['set-easymode', 'easyMode'], ['set-tilt', 'tilt'], ['set-haptics', 'haptics'], ['set-break', 'breakReminder'], ['set-musicmuted', 'musicMuted'], ['set-piptips', 'pipTips'],
    ['set-shadows', 'shadows'], ['set-bloom', 'bloomOn'], ['set-fpscounter', 'fpsCounter'], ['set-autoaccel', 'autoAccel'], ['set-highcontrast', 'highContrast'], ['set-subtitles', 'subtitles'],
    ['set-laneassist', 'laneAssist'], ['set-speedlimit', 'speedLimit'], ['set-headlights', 'headlights']]) {
    const b = $(id); if (b) b.textContent = st[key] ? t('common.on') : t('common.off');
  }
  // Phase D: key bindings show their current key (or PRESS A KEY… while
  // capturing); gamepad buttons show their current button + name.
  for (const a of KEY_ACTIONS) {
    const b = $('keybind-' + a);
    if (b) {
      b.textContent = capturingAction === a ? 'PRESS A KEY…' : keyLabel(keyCodeFor(a));
      b.classList.toggle('capturing', capturingAction === a);
    }
  }
  const gm = st.gamepadMap || {};
  for (const a of ['nitro', 'camera', 'pause']) {
    const b = $('padbind-' + a);
    if (b) {
      b.textContent = padCapturing === a ? 'PRESS A BUTTON…' : padLabel(gm[a] ?? DEFAULT_SETTINGS.gamepadMap[a]);
      b.classList.toggle('capturing', padCapturing === a);
    }
  }
  const pl = $('set-profile-line');
  if (pl) pl.textContent = t('settings.profileLine', { name: save.profile.name, level: save.level, coins: save.coins.toLocaleString() });
  updateFullscreenBtn();
  const ver = $('settings-version');
  if (ver) ver.textContent = `Apex Cockpit v${APP_VERSION} — save format v${SAVE_VERSION} · free, offline, no ads, no purchases, no accounts, no tracking.`;
}
function updateFullscreenBtn() {
  const b = $('set-fullscreen');
  if (b) b.textContent = document.fullscreenElement ? t('settings.exitFullscreen') : t('settings.enterFullscreen');
}

// ---------- Phase 4: toasts, achievements, daily reward ----------
// m19: toasts are queued, not dropped — the old cap of 2 silently deleted
// the oldest toast, so 3+ simultaneous achievement unlocks lost one. Up to
// 4 show at once; the rest wait in the queue and appear as slots free up.

// ---------- v1.7.0 Task D: cars unlock by earning coins ----------
// Lifetime coins earned (save.stats.totalCoinsEarned) is the unlock
// meter: crossing a car's unlockAtCoins milestone grants it FREE, the
// moment the coins land. Spending never lowers the meter, so upgrades
// can no longer delay a car. Buying ahead with wallet coins stays as
// an optional skip (buyCar). Celebration timing, kid-safe: crossed in
// the menus -> the full card at once; crossed mid-run -> a non-blocking
// toast + popup while driving, then the full card at the next safe
// moment (pause, results, game over, back at the menu). Cars granted
// by save migration (older save / import / profile restore) get ONE
// summary card listing them all — never a stack of cards, and never
// again on later loads because they are owned and persisted at once.
let pendingUnlockIds = []; // granted mid-run, full card still owed
let unlockCardIds = [];    // cars on the celebration card right now
let unlockCardFromPause = false;
function lifetimeCoins() { return Math.max(0, Math.floor(save.stats.totalCoinsEarned || 0)); }
function unlockState() {
  const total = lifetimeCoins();
  const next = nextLockedCar(save.owned);
  const card = $('car-unlock');
  return {
    totalCoinsEarned: total, owned: [...save.owned], selected: save.selected,
    next: next ? { id: next.id, name: next.name, at: carUnlockAt(next), remaining: Math.max(0, carUnlockAt(next) - total), skipCost: skipAheadCost(next) } : null,
    pending: [...pendingUnlockIds],
    cardVisible: !!card && !card.classList.contains('hidden'),
    cardCars: [...unlockCardIds],
  };
}
// Grant every car whose milestone is already reached. Idempotent: a
// car bought ahead is already owned, so crossing its milestone later
// grants nothing and can never duplicate it.
function grantEarnedCars() {
  const total = lifetimeCoins();
  const granted = [];
  for (const car of CARS) {
    if (carUnlockAt(car) <= total && !save.owned.includes(car.id)) {
      save.owned.push(car.id);
      granted.push(car);
    }
  }
  if (granted.length) persistSave(); // an unlock is durable immediately
  return granted;
}
// "1,840 / 2,500 coins to Metro Cruiser" — the same real numbers on the
// hub car card, in the garage, and on both end-of-run screens.
function refreshUnlockProgress() {
  const total = lifetimeCoins();
  const next = nextLockedCar(save.owned);
  const html = next
    ? t('result.nextCar', { name: next.name, have: total.toLocaleString(), at: carUnlockAt(next).toLocaleString() }).replace(next.name, `<b>${next.name}</b>`) +
      `<div class="prog"><i style="width:${Math.min(100, Math.round(100 * total / Math.max(1, carUnlockAt(next))))}%"></i></div>`
    : t('result.allCars');
  for (const id of ['hub-next-car', 'garage-next-car', 'result-next-car', 'go-next-car']) {
    const el = $(id);
    if (!el) continue;
    el.innerHTML = html;
    el.classList.toggle('all-unlocked', !next);
  }
}
function showUnlockCelebration(cars, opts = {}) {
  if (!cars.length) return;
  unlockCardIds = cars.map(c => c.id);
  unlockCardFromPause = G.state === 'paused';
  const top = cars[cars.length - 1]; // SELECT / DRIVE act on the newest car
  $('car-unlock-title').textContent = cars.length > 1
    ? 'NEW CARS UNLOCKED!'
    : `NEW CAR UNLOCKED — ${top.name}!`;
  const wrap = $('car-unlock-cars');
  wrap.className = 'unlock-cars' + (cars.length > 1 ? ' multi' : '');
  wrap.innerHTML = cars.map(car =>
    `<div class="unlock-car"><img src="assets/cars/thumbs/${car.id}.webp" alt="${car.name} in the showroom" onerror="this.style.display='none'"><b>${car.name}</b><span>${carClass(car).toUpperCase()} CLASS</span></div>`).join('');
  $('car-unlock-body').innerHTML = opts.summary
    ? `Your lifetime coins already earned ${cars.length > 1 ? 'these cars' : 'this car'} — ${cars.length > 1 ? "they're" : "it's"} yours, FREE! Find ${cars.length > 1 ? 'them' : 'it'} in the garage.`
    : `You earned ${carUnlockAt(top).toLocaleString()} lifetime coins — the <b>${top.name}</b> is yours, FREE! Spending coins never slows this down.`;
  $('btn-unlock-select').textContent = cars.length > 1 ? `SELECT ${top.name.toUpperCase()}` : 'SELECT';
  $('btn-unlock-drive').innerHTML = cars.length > 1 ? `&#9654; DRIVE ${top.name.toUpperCase()}` : '&#9654; DRIVE';
  const el = $('car-unlock');
  el.classList.remove('hidden');
  el.classList.add('celebrate'); // spring pop, same as level-up
  launchConfetti($('car-unlock-confetti'), 44);
  if (musicCtl) musicCtl.stinger('levelup'); // fanfare (ducks music)
  else { blip(523, 784, 0.15); setTimeout(() => blip(659, 988, 0.15), 150); setTimeout(() => blip(784, 1175, 0.25), 300); }
  vibrate([40, 40, 40]);
  refreshUnlockProgress();
  if (G.state === 'garage') refreshGarage();
  if (G.state === 'menu') refreshMenu();
}
function hideUnlockCelebration() {
  $('car-unlock').classList.add('hidden');
  unlockCardIds = [];
  unlockCardFromPause = false;
}
$('btn-unlock-close').onclick = () => { hideUnlockCelebration(); clickSound(); };
$('btn-unlock-select').onclick = async () => {
  const id = unlockCardIds[unlockCardIds.length - 1];
  const fromPause = unlockCardFromPause;
  hideUnlockCelebration();
  if (!id) return;
  const r = await selectCar(id); // loads the model; already-selected is fine
  showToast(r.ok ? r.reason : `${carById(id).name} is yours — find it in the garage!`);
  if (G.state === 'garage') refreshGarage();
  refreshMenu();
  if (fromPause && G.state === 'paused') { /* stay paused; DRIVE resumes */ }
};
$('btn-unlock-drive').onclick = async () => {
  const id = unlockCardIds[unlockCardIds.length - 1];
  const fromPause = unlockCardFromPause;
  hideUnlockCelebration();
  if (!id) return;
  await selectCar(id);
  // From pause, DRIVE means "drive it now" without throwing the run
  // away: the new car takes over and the run resumes. Everywhere else
  // it starts a fresh drive in the new car (the garage DRIVE flow).
  if (fromPause && G.state === 'paused') setState('playing');
  else startRun();
};
// Called after EVERY lifetime-coin increase. Grants crossed milestones
// at once; only the celebration waits for a safe moment.
function noteCoinsEarned() {
  const granted = grantEarnedCars();
  refreshUnlockProgress();
  if (!granted.length) return granted;
  checkAchievements({ silent: true }); // the card is the moment; no toast stack
  if (G.state === 'playing') {
    for (const car of granted) if (!pendingUnlockIds.includes(car.id)) pendingUnlockIds.push(car.id);
    showToast(`NEW CAR UNLOCKED — ${granted.map(c => c.name).join(', ')}! Yours FREE — see it at the end of the run.`);
    popup('NEW CAR UNLOCKED!', true);
    blip(659, 1175, 0.25, 'sine', 0.14);
  } else {
    const ids = [...pendingUnlockIds];
    pendingUnlockIds = [];
    for (const car of granted) if (!ids.includes(car.id)) ids.push(car.id);
    showUnlockCelebration(ids.map(id => carById(id)));
  }
  return granted;
}
// Safe-moment flush: pause / results / game over / menu. Also re-checks
// the meter, so a grant path that raised lifetime coins without calling
// noteCoinsEarned() still unlocks here instead of being lost.
function flushUnlockCelebration() {
  if (G.state === 'playing') return;
  const granted = grantEarnedCars();
  const ids = [...pendingUnlockIds];
  pendingUnlockIds = [];
  for (const car of granted) if (!ids.includes(car.id)) ids.push(car.id);
  if (ids.length) {
    checkAchievements({ silent: true });
    showUnlockCelebration(ids.map(id => carById(id)));
  } else refreshUnlockProgress();
}
// Skip-ahead charge: the remaining lifetime gap, paid from the wallet
// (full price at zero progress). See data/cars.js for why a flat full
// price would be a dead button.
function skipAheadCost(car) { return Math.max(1, carUnlockAt(car) - lifetimeCoins()); }
// The two coin doors. Run coins bank into the wallet at run end;
// wallet coins land at once. Both raise the lifetime meter and check
// for a crossed milestone. Spending paths never call these.
function earnRunCoins(amount) {
  const n = Math.max(0, Math.floor(amount || 0));
  if (!n) return 0;
  G.coins += n;
  save.stats.totalCoinsEarned = lifetimeCoins() + n;
  noteCoinsEarned();
  return n;
}
function grantWalletCoins(amount) {
  const n = KIDS.earnCoins(save, amount);
  if (!n) return [];
  return noteCoinsEarned();
}

function checkAchievements(opts = {}) {
  const ctx = buildAchievementContext();
  let unlockedAny = false;
  for (const a of ACHIEVEMENTS) {
    if (save.achievements[a.id]) continue;
    let ok = false;
    try { ok = a.test(ctx); } catch (e) { console.warn('achievement test failed', a.id, e); }
    if (ok) {
      save.achievements[a.id] = Date.now();
      unlockedAny = true;
      // Task D: car unlocks celebrate with their own card, so their
      // achievements grant silently (they still show NEW on the
      // Achievements screen) instead of stacking toasts over the card.
      if (!opts.silent) { showToast(`${achName(a)} — ${achDesc(a)}`); popup(`${achName(a)}`, true); }
    }
  }
  if (unlockedAny) persistSave();
}
// Phase D: the achievement context (real lifetime counters) is built once
// here and shared by checkAchievements() (the unlock tests) and
// refreshAchievements() (the progress bars) — the screen can never disagree
// with the unlocks, because both read the same numbers.
function buildAchievementContext() {
  const st = save.stats;
  const maxedTracks = Object.values(save.upgrades).reduce((n, lv) => n + Object.values(lv).filter(v => v >= MAX_UPGRADE_LEVEL).length, 0);
  return {
    runs: st.runs || 0, missionsDone: st.missionsDone || 0,
    totalDistance: st.totalDistance || 0, totalCoinsEarned: st.totalCoinsEarned || 0,
    totalNearMisses: st.totalNearMisses || 0, topSpeed: st.topSpeed || 0,
    bestRunCoins: st.bestRunCoins || 0, bestRunDistance: st.bestRunDistance || 0, maxWallet: st.maxWallet || 0,
    carsBought: st.carsBought || 0, upgradesBought: st.upgradesBought || 0,
    // Task D: car achievements test ownership (free unlock or skip-ahead buy).
    carsOwned: save.owned.length, ownedCarIds: [...save.owned],
    maxedTracks, mapsDrivenCount: Object.keys(st.mapsDriven || {}).length,
    bestTimeCount: Object.keys(save.bestTimeByMap).length,
    dailyClaims: st.dailyClaims || 0,
    // Task H feats (live streak counts too, so Mist Master can unlock mid-fog).
    sandstormsSurvived: st.sandstormsSurvived || 0,
    mistBestM: Math.max(st.mistBestM || 0, Math.floor(EXTRAS.mistStreakM)),
    rainDistanceM: Math.floor(st.rainDistanceM || 0),
    totalAscentM: Math.floor(st.totalAscentM || 0),
  };
}
// Phase D: real progress toward each achievement — [current, goal, label].
// The fraction drives the bar; the label shows the real numbers. Every
// entry mirrors its achievement's test() in data/achievements.js, so a bar
// hits 100% exactly when the test passes.
const ACH_PROGRESS = {
  'first-drive': c => [c.bestRunDistance, 100, `${c.bestRunDistance.toLocaleString()} / 100 m in one run`],
  'first-mission': c => [c.missionsDone, 1, `${c.missionsDone} / 1 mission`],
  'mission-five': c => [c.missionsDone, 5, `${c.missionsDone} / 5 missions`],
  'mission-master': c => [c.missionsDone, 25, `${c.missionsDone} / 25 missions`],
  'road-10k': c => [c.totalDistance, 10000, `${c.totalDistance.toLocaleString()} / 10,000 m driven`],
  'coin-100': c => [c.bestRunCoins, 100, `${c.bestRunCoins} / 100 coins in one run`],
  'coin-hoarder': c => [c.totalCoinsEarned, 5000, `${c.totalCoinsEarned.toLocaleString()} / 5,000 coins earned`],
  'first-car': c => [Math.max(0, c.carsOwned - 1), 1, `${Math.max(0, c.carsOwned - 1)} / 1 extra car`],
  'garage-fan-metro': c => [c.ownedCarIds.includes('metro_cruiser') ? 1 : 0, 1, c.ownedCarIds.includes('metro_cruiser') ? 'Metro Cruiser unlocked' : 'Earn 2,500 lifetime coins'],
  'garage-fan-titan': c => [c.ownedCarIds.includes('trail_titan') ? 1 : 0, 1, c.ownedCarIds.includes('trail_titan') ? 'Trail Titan unlocked' : 'Earn 6,000 lifetime coins'],
  'garage-fan-solar': c => [c.ownedCarIds.includes('solar_fang') ? 1 : 0, 1, c.ownedCarIds.includes('solar_fang') ? 'Solar Fang unlocked' : 'Earn 12,000 lifetime coins'],
  'garage-fan-storm': c => [c.ownedCarIds.includes('storm') ? 1 : 0, 1, c.ownedCarIds.includes('storm') ? 'Apex Storm unlocked' : 'Earn 25,000 lifetime coins'],
  'first-upgrade': c => [c.upgradesBought, 1, `${c.upgradesBought} / 1 upgrade bought`],
  'maxed': c => [c.maxedTracks, 1, `${c.maxedTracks} / 1 track maxed`],
  'near-5': c => [c.totalNearMisses, 5, `${c.totalNearMisses} / 5 near-misses`],
  'speed-200': c => [c.topSpeed, 200, `${c.topSpeed} / 200 km/h reached`],
  'all-maps': c => [c.mapsDrivenCount, 5, `${c.mapsDrivenCount} / 5 maps driven`],
  'daily-3': c => [c.dailyClaims, 3, `${c.dailyClaims} / 3 daily rewards`],
  'sand-survivor': c => [c.sandstormsSurvived, 1, c.sandstormsSurvived >= 1 ? 'Sandstorm survived' : 'Survive a Desert Dunes sandstorm'],
  'mist-master': c => [c.mistBestM, 500, `${c.mistBestM.toLocaleString()} / 500 m gentle in snow fog`],
  'rain-rider': c => [c.rainDistanceM, 1000, `${c.rainDistanceM.toLocaleString()} / 1,000 m in rain`],
  'hill-climber': c => [c.totalAscentM, 500, `${c.totalAscentM.toLocaleString()} / 500 m climbed`],
};
// Task H: localised achievement names/descriptions where keys exist.
function achName(a) { return a.nameKey ? t(a.nameKey) : a.name; }
function achDesc(a) { return a.descKey ? t(a.descKey) : a.desc; }
function achievementProgress(a, ctx) {
  const fn = ACH_PROGRESS[a.id];
  if (!fn) return { frac: save.achievements[a.id] ? 1 : 0, label: '' };
  const [cur, goal, label] = fn(ctx);
  return { frac: Math.max(0, Math.min(1, cur / goal)), label };
}
// Phase E: category filter for the Achievements screen (all / driving /
// progress / collection). Module-level so the choice survives re-renders.
let achFilter = 'all';
function refreshAchievements() {
  const done = ACHIEVEMENTS.filter(a => save.achievements[a.id]).length;
  $('ach-count').textContent = `${done} / ${ACHIEVEMENTS.length} unlocked`;
  const bar = $('ach-bar');
  if (bar) bar.style.width = Math.round(100 * done / ACHIEVEMENTS.length) + '%';
  // Phase E: filter chips (counts are real, from the same save counters).
  const filters = $('ach-filters');
  if (filters) {
    const cats = ['all', 'driving', 'progress', 'collection'];
    filters.innerHTML = cats.map(c => {
      const n = c === 'all' ? ACHIEVEMENTS.length : ACHIEVEMENTS.filter(a => a.cat === c).length;
      const d = c === 'all' ? done : ACHIEVEMENTS.filter(a => a.cat === c && save.achievements[a.id]).length;
      const label = c === 'all' ? 'ALL' : c.toUpperCase();
      return `<button class="chip-btn${achFilter === c ? ' sel' : ''}" data-achcat="${c}">${label} ${d}/${n}</button>`;
    }).join('');
    for (const b of filters.querySelectorAll('[data-achcat]')) b.onclick = () => { achFilter = b.dataset.achcat; refreshAchievements(); };
  }
  const ctx = buildAchievementContext();
  const seen = save.achievementsSeen || [];
  const shown = ACHIEVEMENTS.filter(a => achFilter === 'all' || a.cat === achFilter);
  $('ach-list').innerHTML = shown.map(a => {
    const un = save.achievements[a.id];
    const date = un ? new Date(un).toLocaleDateString() : '';
    const p = achievementProgress(a, ctx);
    const pct = Math.round(p.frac * 100);
    // Phase E: a freshly unlocked achievement (unlocked but never shown on
    // this screen) gets the NEW badge + a one-time claim animation; it is
    // marked seen below, so the animation fires exactly once.
    const isNew = !!un && !seen.includes(a.id);
    return `<div class="ach-row${un ? '' : ' locked'}${isNew ? ' ach-new' : ''}" data-ach="${a.id}"><div class="ic">${a.svg || a.icon}</div>
      <div class="a-info"><b>${achName(a)}${isNew ? ' <span class="pill gold">NEW!</span>' : ''}</b><span>${achDesc(a)}</span><span class="a-num">${p.label}</span></div>
      <div class="a-meta"><span class="rarity rarity-${a.rarity}">${a.rarity.toUpperCase()}</span><span class="a-cat">${a.cat.toUpperCase()}</span></div>
      <div class="a-status" style="color:${un ? '#7dff9a' : '#ffb3b3'}">${un ? '✓ UNLOCKED' + (date ? ' · ' + date : '') : 'LOCKED'}</div>
      <div class="a-prog"><i style="width:${pct}%"></i></div></div>`;
  }).join('') || '<div class="sub">No achievements in this category.</div>';
  // Mark everything shown as seen (persist only when something changed).
  const newlySeen = ACHIEVEMENTS.filter(a => save.achievements[a.id] && !seen.includes(a.id)).map(a => a.id);
  if (newlySeen.length) {
    save.achievementsSeen = [...seen, ...newlySeen];
    persistSave();
  }
}
// Daily reward: local calendar day. Streak grows on consecutive days and
// PAUSES on a missed day — it never resets (R-25, kids rebuild). Amount:
// 100 + 50/day of streak, capped at 300.
function todayStr(d = new Date()) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function yesterdayStr() { const d = new Date(); d.setDate(d.getDate() - 1); return todayStr(d); }
function dailyInfo() {
  const claimedToday = save.daily.lastClaim === todayStr();
  // R-25: a missed day pauses the streak (keeps the stored number), it
  // never resets to 1. A brand-new player (no lastClaim) starts at day 1.
  let nextStreak;
  if (claimedToday) nextStreak = save.daily.streak;
  else if (save.daily.lastClaim === yesterdayStr()) nextStreak = save.daily.streak + 1;
  else if (!save.daily.lastClaim) nextStreak = 1;
  else nextStreak = Math.max(save.daily.streak, 1);
  return { claimedToday, streak: save.daily.streak, nextStreak, amount: 100 + Math.min(nextStreak - 1, 4) * 50 };
}
function claimDaily() {
  const info = dailyInfo();
  if (info.claimedToday) return { ok: false, reason: 'Daily reward already claimed — come back tomorrow!' };
  const unlocked = grantWalletCoins(info.amount); // Task D: daily coins count toward car unlocks
  // Phase B (V2 hub): every 7th streak day also pays 10 gems — the second
  // soft currency, earned in play only, never bought.
  const gemBonus = info.nextStreak % 7 === 0 ? 10 : 0;
  if (gemBonus) save.gems = (save.gems || 0) + gemBonus;
  save.daily = { lastClaim: todayStr(), streak: info.nextStreak };
  save.stats.dailyClaims = (save.stats.dailyClaims || 0) + 1;
  persistSave();
  checkAchievements();
  refreshMenu();
  return { ok: true, reason: `Daily reward claimed: +${info.amount} coins${gemBonus ? ' + 10 gems' : ''} (day ${info.nextStreak})!`, amount: info.amount, gems: gemBonus, streak: info.nextStreak, unlocked: unlocked.map(c => c.id) };
}

const modesEl = $('modes'), missionsEl = $('missions'), ttmapsEl = $('ttmaps'), resultEl = $('result');
let missionTabMap = currentMap.id; // mission-select tab (defaults to the selected map)
let lastRun = null; // { kind: 'mission'|'timetrial'|'endless'|'freedrive', missionId, mapId } — what RETRY replays
// ---------- MAPS: apply a map to the whole world (sky, fog, sun, road, terrain, scenery) ----------
function setMap(id, opts = {}) {
  const map = mapById(id);
  currentMap = map;
  G.mapId = map.id;
  // Task C: hill profile follows the map (city = flat); seed and
  // hillDist carry over, and the segment rebuild below re-bends
  // every road strip to the new profile.
  hillField = createHillField(map.id, hillField.seed);
  // sky / fog / light
  skyMat.uniforms.top.value.set(map.sky.top);
  skyMat.uniforms.mid.value.set(map.sky.mid);
  skyMat.uniforms.hor.value.set(map.sky.hor);
  skyMat.uniforms.glow.value.set(map.sky.glow);
  // v1.8 Phase 2a atmosphere identity per map (weather + day/night still
  // compose on top in applyWeatherVisuals): desert heat-haze horizon and
  // sparse wisps, snow pale overcast, forest green dappled ambience,
  // highway clear elevated air with the least haze.
  const SKY_ID = {
    city: { haze: 0.34, band: 0xf08a4c, amt: 0.16, cloud: 0.95 }, // v1.11 dusk glow without the neon wash
    desert: { haze: 0.46, band: 0xffc98a, amt: 0.36, cloud: 0.62 }, // unchanged (sandstorm backdrop)
    snow: { haze: 0.4, band: 0xdceaf6, amt: 0.24, cloud: 1.0 },
    forest: { haze: 0.3, band: 0xb4c496, amt: 0.2, cloud: 0.88 },
    highway: { haze: 0.18, band: 0xcfe4f2, amt: 0.12, cloud: 0.85 },
  }[map.id];
  skyMat.uniforms.haze.value = SKY_ID.haze;
  skyMat.uniforms.band.value.set(SKY_ID.band);
  skyMat.uniforms.bandAmt.value = SKY_ID.amt;
  cloudBase = SKY_ID.cloud;
  scene.fog.color.set(map.fog.color);
  scene.fog.near = map.fog.near; scene.fog.far = effectiveFogFar(map.fog.far); // v1.9.2
  SUN_DIR.set(...map.sun.dir).normalize();
  sun.color.set(map.sun.color); sun.intensity = map.sun.intensity;
  hemi.color.set(map.hemi.sky); hemi.groundColor.set(map.hemi.ground); hemi.intensity = map.hemi.intensity;
  fill.color.set(map.hemi.sky); fill.intensity = map.fill ?? 0.3; // v1.8: per-map fill
  fill.position.set(-SUN_DIR.x * 100, 60, -SUN_DIR.z * 100);
  renderer.toneMappingExposure = map.exposure;
  // v1.8 Phase 1: per-map colour grade (night adjustments in applyWeatherVisuals).
  gradeBase = GRADE[map.id] || GRADE.city;
  gradePass.uniforms.contrast.value = gradeBase.con;
  gradePass.uniforms.saturation.value = gradeBase.sat;
  gradePass.uniforms.vignette.value = gradeBase.vig;
  gradePass.uniforms.tint.value.set(gradeBase.tint[0], gradeBase.tint[1], gradeBase.tint[2]);
  // Phase 6 (R-42): capture the map's day values for the day/night lerp.
  todDay = { sunI: map.sun.intensity, hemiI: map.hemi.intensity, fill: map.fill ?? 0.3, exposure: map.exposure,
    top: new THREE.Color(map.sky.top), mid: new THREE.Color(map.sky.mid), hor: new THREE.Color(map.sky.hor),
    fog: new THREE.Color(map.fog.color) };
  todCurrent = 1; todTarget = 1; stormDust = false; fireflyPoints.visible = false;
  clearExtras(); EXTRAS.dnOffset = -G.distance; EXTRAS.dnHoldTod = null; // Task H: new map starts in daylight
  // v1.9.0: world events never follow you across maps (whitelist).
  clearWorldActors(); eventActive = null; pendingWorldOpts = null;
  worldDirector.setMap(map.id, worldSeedForRun());
  worldDirector.setMode({ mode: G.mode, freeDrive: G.mode === 'freedrive',
    calm: save.settings.weatherMode === 'calm', easyMode: !!save.settings.easyMode });
  currentDifficulty = worldDirector.difficulty;
  // v1.7.0: the director resets for the new map — live weather never
  // follows you across maps (rain forced on the city cannot leak into
  // Desert Dunes). Same-map boot (applySettings -> setMap) keeps a
  // ?rain=1 rain that the whitelist allows.
  if (weatherDirector.mapId !== map.id) {
    weatherDirector.reset({ mapId: map.id, mode: save.settings.weatherMode,
      freeDrive: G.mode === 'freedrive', seed: weatherSeedForRun() });
    _wxTodOwned = false;
  } else {
    weatherDirector.setMode(save.settings.weatherMode);
  }
  if (!weatherAllowed(map.id, 'rain')) setRainVisuals(0);
  syncWeatherState();
  // Phase B: the environment map follows the map (sky IBL, not a studio room).
  // The garage keeps its own neutral studio env (set at its creation).
  buildEnvironment(map);
  // ground + road + shoulders (Phase B: textured terrain, never flat colour)
  farGroundMat.map = terrainTexture(map, [52, 52]); // v1.10 finer horizon ground
  farGroundMat.color.set(0xffffff);
  farGroundMat.needsUpdate = true;
  updateFarGround(true); // v1.9.1: new map = new hill profile/offset
  terrainMat.map = terrainTexture(map, [9, 3]); // v1.10: ~17x13 m tiles, finer ground detail
  terrainMat.color.set(0xffffff);
  terrainMat.needsUpdate = true;
  roadMat.map = ROAD_TEX[map.id] || asphaltTex;
  roadMat.needsUpdate = true;
  // Re-apply the per-map road finish (wet only while director rain is
  // actually falling on a rain map — never on desert/snow).
  setRoadWet(rainOn && weatherAllowed(map.id, 'rain'), true);
  // Phase E: shoulders read as terrain, not pavement — forest gets a dirt
  // shoulder, highway a grass verge (city keeps its sidewalk texture).
  // Audit C11: the forest shoulder is now the dirt texture above, not a
  // flat brown colour — the texture carries the brown, so the colour is
  // white (like the city sidewalk); desert/snow/highway are unchanged.
  // v1.8 Phase 2a: every map has a textured shoulder now (sand / packed
  // snow / dirt+grass fringe / gravel+grass verge; city sidewalk as before).
  sidewalkMat.map = SHOULDER_TEX[map.id] || sidewalkTex;
  sidewalkMat.color.set(0xffffff);
  sidewalkMat.needsUpdate = true;
  // landmarks + particles
  skylineMesh.visible = map.id === 'city';
  if (map.id === 'city') ensureCitySkyline().visible = true;
  else if (citySkylineTowers) citySkylineTowers.visible = false;
  const cloudColor = { city: 0xeeb4c2, desert: 0xffe8c0, snow: 0xdfe8f2, forest: 0xeef2e2, highway: 0xffffff }[map.id]; // v1.11 (desert unchanged)
  cloudMat.uniforms.color.value.set(cloudColor); // Task F: merged clouds, one material
  for (const car of parkedCars) car.visible = map.id === 'city';
  for (const [mid, grp] of Object.entries(LANDMARKS)) if (grp) grp.visible = mid === map.id;
  applyAmbientVisibility(); // Phase D: preset + particles setting + map, one rule
  // v1.8: smaller ambient points — snow at 0.5 was huge white blobs at the camera.
  if (map.particles === 'dust') setAmbientStyle(0xe0bc82, 0.2, 0.5);
  if (map.particles === 'snow') setAmbientStyle(0xffffff, 0.32, 0.8);
  if (map.particles === 'leaves') setAmbientStyle(0xb8903a, 0.18, 0.6);
  applyWeatherVisuals(0);
  refreshWeatherChip(true);
  // rebuild every segment for this map
  for (const seg of segments) populateSegment(seg, true);
  syncCityInstances(); // Task F: instanced palms/lamps follow the map
  setAmbience(map.id);
  if (opts.persist !== false) { save.selectedMap = map.id; persistSave(); }
  if (G.state === 'menu') refreshMenu();
  refreshMapSelect();
}
// Loading transition for map selection: never leave the player in an empty scene.
async function selectMap(id) {
  const loading = $('loading');
  $('loading-text').textContent = t('loading.map', { name: mapById(id).name.toUpperCase() });
  loading.classList.remove('hidden');
  await new Promise(r => setTimeout(r, 350)); // let the overlay paint first
  setMap(id);
  try { renderer.compile(scene, camera); } catch (e) { /* best-effort warm-up */ } // Task F
  // Plain timeout, not requestAnimationFrame: under software rendering a
  // frame can take seconds, and the transition must never hang on it.
  await new Promise(r => setTimeout(r, 400));
  loading.classList.add('hidden');
  setState('menu');
}
// Phase C: map-select preview state — the hero shows this map; PLAY loads
// it via selectMap(). Reset to the current map every time the screen opens.
let mapPreviewId = 'city';
// Task G: map-card weather forecast — the headline weather each map can
// actually produce (same whitelist as the Weather Director: desert
// sandstorm, forest rain, snow fog/heavy snow, city + highway rain/fog),
// shown as SVG icons with localised names, plus a hills indicator
// (city is exactly flat; the other four have drivable hills, Task C).
const MAP_FORECAST = {
  desert: ['sandstorm', 'heathaze'],
  forest: ['rain', 'mist'],
  snow: ['fogbank', 'snowfall'],
  city: ['rain', 'fog'],
  highway: ['rain', 'fog'],
};
function mapForecastHTML(mapId) {
  const types = MAP_FORECAST[mapId] || [];
  const hills = mapId !== 'city';
  return `<span class="mr-forecast" role="img" aria-label="${t('maps.forecast')}: ${types.map(wxName).join(', ')}">` +
    types.map(ty => `<span class="mr-wx" title="${wxName(ty)}">${ICON_WEATHER[ty]}<span>${wxName(ty)}</span></span>`).join('') +
    `<span class="mr-wx mr-hills" title="${hills ? t('maps.hills') : t('maps.flat')}">${ICON_HILL}<span>${hills ? t('maps.hills') : t('maps.flat')}</span></span></span>`;
}
function updateMapHero() {
  const m = mapById(mapPreviewId);
  const img = $('map-hero-img');
  const done = missionsForMap(m.id).filter(x => save.missions[x.id]?.completed).length;
  const hazard = m.loose ? `${ICON_WARN} ${t('maps.patches', { kind: m.loose.kind[0].toUpperCase() + m.loose.kind.slice(1) })}` : t('maps.noLoose'); // R-40: SVG warning
  // Cross-fade the hero image; the text swaps at once with a small rise.
  img.style.opacity = '0';
  setTimeout(() => { img.src = `assets/previews/${m.id}.webp`; img.alt = `${m.name} preview`; img.style.opacity = '1'; }, 180);
  $('map-hero-kicker').textContent = `${m.name.toUpperCase()} · ${m.weather.toUpperCase()}`;
  $('map-hero-name').textContent = m.name;
  $('map-hero-desc').textContent = m.desc;
  $('map-hero-chips').innerHTML =
    `<span class="gold">${t('diff.' + m.difficulty.toLowerCase()).toUpperCase()}</span><span class="map-hero-forecast">${mapForecastHTML(m.id)}</span><span>${m.road} · ${t('hud.grip', { n: Math.round(m.roadGrip * 100) })}</span><span>${hazard}</span>`;
  $('map-hero-stats').innerHTML =
    `<div>${t('maps.bestDistance')}<b>${(save.bestByMap[m.id] || 0).toLocaleString()} m</b></div>` +
    `<div>${t('maps.missions')}<b>${t('maps.doneOf', { n: done })}</b></div>` +
    `<div>${t('maps.status')}<b>${m.id === currentMap.id ? t('maps.selected') : t('maps.unlocked')}</b></div>`;
  $('map-hero-badge').textContent = m.id === currentMap.id ? t('maps.selectedBadge') : t('common.unlocked');
  const info = document.querySelector('.map-hero-info');
  if (info) { info.classList.remove('swap'); void info.offsetWidth; info.classList.add('swap'); }
  for (const row of $('map-grid').children) {
    row.classList.toggle('selected', row.dataset.map === m.id);
    row.querySelector('.mr-best').textContent = t('common.best', { m: (save.bestByMap[row.dataset.map] || 0).toLocaleString() });
  }
}
function refreshMapSelect() {
  const grid = $('map-grid');
  if (!grid) return;
  mapPreviewId = currentMap.id;
  if (grid.dataset.lang !== getLanguage()) { grid.innerHTML = ''; grid.dataset.lang = getLanguage(); }
  if (!grid.children.length) {
    for (const m of MAPS) {
      const row = document.createElement('button');
      row.className = 'map-row'; row.dataset.map = m.id;
      row.setAttribute('role', 'option');
      row.innerHTML = `<span class="mr-dot"></span><img loading="eager" decoding="async" src="assets/previews/${m.id}.webp" alt="${m.name} preview" onerror="this.style.display='none'">
        <span class="mr-info"><b>${m.name}</b><span>${t('diff.' + m.difficulty.toLowerCase())}</span>${mapForecastHTML(m.id)}</span>
        <span class="mr-best">${t('common.best', { m: 0 })}</span>`;
      row.onclick = () => { mapPreviewId = m.id; updateMapHero(); };
      grid.appendChild(row);
    }
  }
  updateMapHero();
}
$('btn-maps-play').onclick = () => selectMap(mapPreviewId);
$('btn-maps').onclick = () => setState('maps');
$('btn-maps-back').onclick = () => setState('menu');
function setState(s) {
  const prev = G.state;
  G.state = s;
  document.body.classList.toggle('playing', s === 'playing');
  document.body.classList.toggle('paused', s === 'paused');
  show(hud, s === 'playing' || s === 'paused');
  show(touchEl, (s === 'playing' || s === 'paused') && IS_TOUCH);
  show(menuEl, s === 'menu');
  show(pauseEl, s === 'paused');
  show(overEl, s === 'gameover');
  show(garageEl, s === 'garage');
  show(upgradesEl, s === 'upgrades');
  show(mapselectEl, s === 'maps');
  show(modesEl, s === 'modes');
  show(missionsEl, s === 'missions');
  show(ttmapsEl, s === 'ttmaps');
  show(resultEl, s === 'result');
  show(settingsEl, s === 'settings');
  show(achEl, s === 'achievements');
  show(rotateEl, s === 'rotate');
  show($('onboard'), s === 'onboard');
  show($('profile'), s === 'profile');
  show($('quests'), s === 'quests');
  show($('roadpass'), s === 'roadpass');
  show($('collection'), s === 'collection');
  show($('customise'), s === 'customise');
  show($('spin'), s === 'spin');
  show($('photo'), s === 'photo');
  show($('levelup'), s === 'levelup');
  show($('break-reminder'), s === 'break-reminder');
  show($('events'), s === 'events'); // Phase B (V2 hub)
  show($('shop'), s === 'shop'); // Phase B (V2 hub)
  show($('leaderboard'), s === 'leaderboard'); // Phase E (V2 overhaul)
  // Phase E: the "Tap for sound" pill is fixed at top:60px and would cover
  // a panel title. Reaching a panel means the player has navigated — mouse/
  // touch/keyboard navigation already fired firstGesture, but gamepad
  // navigation fires no pointerdown/keydown, so hide the pill here instead
  // of letting it float over the title. 'menu' keeps it (the prompt's job
  // is to invite the first tap on the menu) and 'playing' keeps it (the
  // drive HUD; a run only starts after a gesture in normal play).
  if (s !== 'menu' && s !== 'playing') { const sp = $('sound-prompt'); if (sp) sp.classList.add('hidden'); }
  if (s !== 'menu') { const np = $('notif-panel'); if (np) np.classList.add('hidden'); }
  refreshTouchControls();
  if (s === 'menu') refreshMenu();
  if (s === 'garage') openGarage();
  if (s === 'upgrades') refreshUpgrades();
  if (s === 'maps') refreshMapSelect();
  if (s === 'modes') refreshModes();
  if (s === 'missions') refreshMissions();
  if (s === 'ttmaps') refreshTimeTrialMaps();
  if (s === 'settings') { refreshSettings(); showSettingsTab(settingsTab); }
  if (s === 'achievements') refreshAchievements();
  if (s === 'profile') refreshProfile();
  if (s === 'quests') refreshQuests();
  if (s === 'roadpass') refreshRoadPass();
  if (s === 'collection') refreshCollection();
  if (s === 'customise') refreshCustomise();
  if (s === 'spin') refreshSpin();
  if (s === 'onboard') refreshOnboard();
  if (s === 'garage' || s === 'upgrades' || s === 'customise' || s === 'photo') {
    // Phase C: the showroom car must exist and be framed for this state
    // (customise/photo are left-framed; entering photo from results can
    // find an empty turntable on a fresh session).
    if ((s === 'customise' || s === 'photo') && !turntable.children.length) showGarageCar(garageCar());
    reframeGarageCamera();
  }
  // Phase C: leaving photo mode restores the showroom camera + lighting
  // (FOV, canvas filter and time-of-day are photo-only).
  if (prev === 'photo' && s !== 'photo') resetPhotoView();
  if (s === 'events') refreshEvents(); // Phase B (V2 hub)
  if (s === 'shop') refreshShop(); // Phase B (V2 hub)
  if (s === 'leaderboard') refreshLeaderboard(); // Phase E (V2 overhaul)
  if (s === 'paused') {
    // Pause screen shows where the run stands; timers are frozen while
    // paused (frame() skips update() in the paused state).
    const modeName = { endless: 'Endless Drive', mission: G.mission ? G.mission.name : 'Mission', timetrial: 'Time Trial', freedrive: 'Free Drive' }[G.mode] || 'Endless Drive';
    $('pause-info').textContent = `${modeName} · ${currentMap.name} — ${Math.floor(G.distance).toLocaleString()} m · ${G.coins} coins · timers paused`;
    // Phase E: live run stats on the pause screen (distance / coins /
    // speed / time so far — the same numbers the HUD shows, frozen).
    $('pause-dist').textContent = Math.floor(G.distance).toLocaleString() + ' m';
    $('pause-coins').textContent = String(G.coins);
    $('pause-speed').textContent = Math.round(G.kmh) + ' km/h';
    $('pause-time').textContent = fmtTime(G.runTime);
  }
  refreshCockpitVisibility();
  markScrollable(); // Phase A (A8): scrollable lists get a bottom fade hint
  // Phase 4 (R-08): keyboard users land on the first control of the new
  // screen (fine-pointer devices; touch users are unaffected).
  if (matchMedia('(pointer:fine)').matches) {
    const firstBtn = document.querySelector('.overlay:not(.hidden) button:not(:disabled)');
    if (firstBtn) firstBtn.focus({ preventScroll: true });
  }
}
// Phase A (A8): scroll hint — a list that scrolls gets a bottom fade
// (.has-scroll, see css/main.css) so the player can see there is more
// below. Called on every screen change; scroll listeners clear the fade
// once the user reaches the bottom. Also runs on resize.
function markScrollable() {
  const check = el => {
    if (!el) return;
    const scrolls = el.scrollHeight > el.clientHeight + 2;
    el.classList.toggle('has-scroll', scrolls && el.scrollTop + el.clientHeight < el.scrollHeight - 2);
  };
  document.querySelectorAll('.overlay:not(.hidden) .panel-body').forEach(el => { check(el); });
  const nav = document.querySelector('#menu:not(.hidden) .menu-nav');
  if (nav) check(nav);
  const hs = document.querySelector('#menu:not(.hidden) .hub-scroll'); // Phase B: hub HOME scrolls
  if (hs) check(hs);
  const gp = document.querySelector('#garage:not(.hidden) .g-panel');
  if (gp) check(gp);
}
for (const sel of ['.panel-body', '.menu-nav']) {
  document.addEventListener('scroll', e => {
    const t = e.target;
    if (t && t.classList && (t.classList.contains('panel-body') || t.classList.contains('menu-nav') || t.classList.contains('g-panel'))) {
      t.classList.toggle('has-scroll', t.scrollHeight > t.clientHeight + 2 && t.scrollTop + t.clientHeight < t.scrollHeight - 2);
    }
  }, true);
}
// v1.9.0: resize handling is consolidated into the single handler below
// (it calls markScrollable) — no second listener to drift out of sync.
// ================= Phase B (V2 hub): tips, mode carousel, performance =================
// One tip list feeds both the hub ticker and the loading screen — never a
// fake timer: the loading bar is real byte progress (updateLoadBar), the
// tips just rotate while it is visible.
// Task G: tips are i18n keys (tip.0 … tip.11 in js/i18n.js, incl. two
// weather tips); the same list feeds the hub ticker + loading screen.
const HUB_TIPS = Array.from({ length: 12 }, (_, i) => 'tip.' + i);
let hubTipIdx = 0;
function rotateHubTip() {
  hubTipIdx = (hubTipIdx + 1) % HUB_TIPS.length;
  const el = $('hub-tip-text'); if (el) el.textContent = t(HUB_TIPS[hubTipIdx]);
}
let loadTipIdx = 0;
function rotateLoadTip() {
  const el = document.getElementById('loading-tip');
  if (!el || document.getElementById('loading').classList.contains('hidden')) return;
  loadTipIdx = (loadTipIdx + 1) % HUB_TIPS.length;
  el.textContent = t(HUB_TIPS[loadTipIdx]);
}
// Tips start rotating as soon as the module loads (the loading screen is
// already visible); the intervals check visibility / state on each tick.
document.getElementById('loading-tip').textContent = t(HUB_TIPS[0]);
setInterval(rotateLoadTip, 3000);
setInterval(() => { if (G.state === 'menu') rotateHubTip(); }, 6000);

// The mode carousel is data-driven — adding a mode is one entry here
// (Phase F adds Checkpoint Rush etc. the same way). PLAY starts the
// selected mode; mission/timetrial open their pick screens instead.
const HUB_MODES = [
  { id: 'endless', name: 'Endless Drive', desc: 'Dodge traffic, collect coins, chase your best distance.', tag: 'ON YOUR SELECTED MAP' },
  { id: 'mission', name: 'Mission Mode', desc: '25 missions across 5 maps — earn coin rewards.', tag: '25 MISSIONS' },
  { id: 'timetrial', name: 'Time Trial', desc: 'Race 2 km against the clock, through 4 checkpoints.', tag: '2 KM · 4 CHECKPOINTS' },
  { id: 'freedrive', name: 'Free Drive', desc: 'Relaxed driving — no timer, no crash-ends-run.', tag: 'NO PRESSURE' },
  // Phase F: four new real modes (all playable, all in the carousel).
  { id: 'checkpoint', name: 'Checkpoint Rush', desc: 'Beat the clock — 60 s to start, +15 s at every 500 m checkpoint. Reach 2 km!', tag: '60 S · +15 S PER CHECKPOINT' },
  { id: 'daily', name: 'Daily Challenge', desc: "Today's seeded road — the same road for everyone, every day. Your best is on the local leaderboard.", tag: 'SEEDED ROAD · TODAY ONLY' },
  { id: 'convoy', name: 'Convoy Dodge', desc: 'Heavy traffic — trucks in pairs, but one lane always stays open. How far can you get?', tag: 'HEAVY TRAFFIC · FREE LANE GUARANTEED' },
  { id: 'coinrush', name: 'Coin Rush', desc: 'Dense coin routes, tighter traffic, double coin pickups. Epic & Legendary cars earn +25% more.', tag: 'DOUBLE COINS · TIGHT TRAFFIC' },
];
function hubModeDef(id) { return HUB_MODES.find(m => m.id === id) || HUB_MODES[0]; }
function setHubMode(id, opts = {}) {
  const m = hubModeDef(id);
  save.hubMode = m.id;
  if (opts.persist !== false) persistSave();
  const nm = $('hub-mode-name'); if (nm) nm.textContent = t('mode.' + m.id + '.name');
  const ds = $('hub-mode-desc'); if (ds) ds.textContent = t('mode.' + m.id + '.desc');
  const tg = $('hub-mode-tag'); if (tg) tg.textContent = t('mode.' + m.id + '.tag');
  const pm = $('hub-play-mode'); if (pm) pm.textContent = t('mode.' + m.id + '.name').toUpperCase();
  return m;
}
function cycleHubMode(dir) {
  const i = HUB_MODES.findIndex(m => m.id === save.hubMode);
  setHubMode(HUB_MODES[(i + dir + HUB_MODES.length) % HUB_MODES.length].id);
  clickSound();
}
function playHubMode() {
  const m = hubModeDef(save.hubMode);
  if (m.id === 'mission') { if (guardUnlock('modes')) { missionTabMap = currentMap.id; setState('missions'); } return; }
  if (m.id === 'timetrial') { if (guardUnlock('modes')) setState('ttmaps'); return; }
  if (m.id === 'freedrive') { startFreeDrive(); return; }
  if (m.id === 'daily') { playDailyChallenge(); return; }
  if (['checkpoint', 'convoy', 'coinrush'].includes(m.id)) { if (guardUnlock('modes')) startMode(m.id); return; }
  startRun();
}
// Performance rating for the hub car card: 0–100 from top speed (50%),
// 0–100 time (30%) and handling (20%), with a class letter. Same inputs
// as the garage (carStats with the car's upgrades), so the card can never
// disagree with the garage numbers.
function performanceRating(car, levels = {}) {
  const eff = carStats(car, levels);
  const top = Math.max(0, Math.min(1, (eff.topKmh - 120) / 140));
  const acc = Math.max(0, Math.min(1, (9 - eff.zeroTo100) / 5));
  const han = Math.max(0, Math.min(1, (eff.handling - 0.75) / 0.5));
  const score = Math.round(100 * (0.5 * top + 0.3 * acc + 0.2 * han));
  const cls = score >= 85 ? 'S' : score >= 70 ? 'A' : score >= 55 ? 'B' : score >= 35 ? 'C' : 'D';
  return { score, cls };
}

// Notifications: every unclaimed reward in one place. The bell badge is
// the count; each item opens the screen (or claims) it belongs to.
function unclaimedNotifications() {
  const items = [];
  const d = dailyInfo();
  if (!d.claimedToday) items.push({ id: 'daily', icon: ICON_GIFT, text: `Daily reward ready: +${d.amount} coins${d.nextStreak % 7 === 0 ? ' + 10 gems' : ''} (day ${d.nextStreak})`, action: 'daily' });
  KIDS.ensureQuests(save, todayStr());
  for (const q of [...(save.quests.daily || []), ...(save.quests.weekly || []), ...(save.quests.graceDaily || [])]) {
    if (q.done && !q.claimed) {
      const def = KIDS.questDef(q.id);
      if (def) items.push({ id: 'quest-' + q.id, icon: ICON_TROPHY, text: `Quest complete: ${def.name} — claim ${def.rewardCoins} coins`, action: 'quests' });
    }
  }
  const have = KIDS.roadPassTierForXp(save.xp || 0);
  const unclaimed = [];
  for (let t = 1; t <= have; t++) if (!(save.roadPass.claimedTiers || []).includes(t)) unclaimed.push(t);
  if (unclaimed.length) items.push({ id: 'roadpass', icon: ICON_TROPHY, text: `${unclaimed.length} Road Pass reward${unclaimed.length > 1 ? 's' : ''} to claim (up to Tier ${unclaimed[unclaimed.length - 1]})`, action: 'roadpass' });
  if ((save.spin.spinsAvailable || 0) > 0) items.push({ id: 'spin', icon: ICON_GIFT, text: `${save.spin.spinsAvailable} mystery crate spin${save.spin.spinsAvailable === 1 ? '' : 's'} waiting`, action: 'spin' });
  return items;
}
function refreshHubBadges() {
  const setBadge = (id, n) => { const el = $(id); if (!el) return; el.textContent = String(n); el.classList.toggle('hidden', !(n > 0)); };
  KIDS.ensureQuests(save, todayStr());
  const unclaimedQuests = [...(save.quests.daily || []), ...(save.quests.weekly || []), ...(save.quests.graceDaily || [])].filter(q => q.done && !q.claimed).length;
  setBadge('badge-nav-missions', unclaimedQuests);
  setBadge('badge-nav-events', save.spin.spinsAvailable || 0);
  setBadge('notif-badge', unclaimedNotifications().length);
}
function toggleNotifPanel(force) {
  const p = $('notif-panel');
  const open = force !== undefined ? force : p.classList.contains('hidden');
  if (open) {
    const items = unclaimedNotifications();
    $('notif-list').innerHTML = items.length ? items.map(it =>
      `<button class="notif-item" data-notif="${it.action}">${it.icon}<span>${it.text}</span></button>`).join('')
      : `<div class="notif-empty">${t('hub.notifEmpty')}</div>`;
    for (const b of document.querySelectorAll('#notif-list [data-notif]')) b.onclick = () => { notifAction(b.dataset.notif); };
    p.classList.remove('hidden');
  } else p.classList.add('hidden');
  $('btn-notif').setAttribute('aria-expanded', String(!p.classList.contains('hidden')));
}
function notifAction(action) {
  toggleNotifPanel(false);
  if (action === 'daily') { const r = claimDaily(); showToast(r.reason); refreshMenu(); return; }
  if (action === 'quests') { setState('quests'); return; }
  if (action === 'roadpass') { setState('roadpass'); return; }
  if (action === 'spin') { setState('spin'); return; }
}

// Events: the daily challenge is today's seeded road (same code for
// everyone — share it to race a friend), plus weekly challenges and the
// mystery crate. All real, all free, all earned in play.
function dailyChallengeCode() {
  let seed = 0; const ds = todayStr();
  for (const ch of ds) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  return KIDS.encodeSeed(currentMap.id, 'endless', seed);
}
async function playDailyChallenge() {
  const code = dailyChallengeCode();
  const d = KIDS.decodeSeed(code);
  if (!d) return;
  save.challengeSeeds.lastSeed = code; persistSave();
  if (d.mapId !== currentMap.id) await selectMap(d.mapId);
  startMode('daily'); // Phase F: the Daily Challenge is a real mode now —
  // the run records its best to save.dailyChallenge (local leaderboard).
}
// Phase F: the class-gated event. Only Epic & Legendary cars may play;
// anything else gets an honest reason, not a dead button.
function playClassChallenge() {
  const car = carById(save.selected);
  const cls = carClass(car);
  if (cls !== 'Epic' && cls !== 'Legendary') return { ok: false, reason: `Class Challenge needs an Epic or Legendary car — ${car.name} is ${cls}.` };
  return startMode('coinrush');
}
function refreshEvents() {
  const code = dailyChallengeCode();
  const d = KIDS.decodeSeed(code);
  const weekly = (save.quests.weekly || []).length;
  $('events-list').innerHTML =
    `<div class="quest-card"><span>${ICON_FLAG}</span><div style="flex:1"><b>Daily Challenge — ${mapById(d.mapId).name}</b><br><span>Today's seeded road · code <b>${code}</b> · same road for everyone today. Share the code to race a friend!${(save.dailyChallenge || {}).date === todayStr() && (save.dailyChallenge.best || 0) > 0 ? ` Your best today: <b>${save.dailyChallenge.best.toLocaleString()} m</b>.` : ' No run yet today.'}</span></div><button class="btn gold small" id="btn-ev-daily">PLAY</button></div>` +
    (() => { const cls = carClass(carById(save.selected)); const ok = cls === 'Epic' || cls === 'Legendary';
      return `<div class="quest-card"><span>${ICON_TROPHY}</span><div style="flex:1"><b>Class Challenge — Epic &amp; Legendary</b><br><span>Coin Rush with +25% coins for Epic &amp; Legendary cars. Your car: ${carById(save.selected).name} (${cls}).</span></div><button class="btn gold small" id="btn-ev-class" ${ok ? '' : 'disabled'}>${ok ? 'PLAY' : 'NEEDS EPIC+'}</button></div>`; })() +
    `<div class="quest-card"><span>${ICON_TROPHY}</span><div style="flex:1"><b>Weekly Challenges</b><br><span>${weekly} challenge${weekly === 1 ? '' : 's'} this week — finish them for coins and XP.</span></div><button class="btn small" id="btn-ev-weekly">VIEW</button></div>` +
    `<div class="quest-card"><span>${ICON_GIFT}</span><div style="flex:1"><b>Mystery Crate</b><br><span>${save.spin.spinsAvailable || 0} spin${(save.spin.spinsAvailable || 0) === 1 ? '' : 's'} waiting — finish a 500 m+ run to earn more.</span></div><button class="btn gold small" id="btn-ev-spin">${(save.spin.spinsAvailable || 0) > 0 ? 'OPEN CRATE' : 'NO SPINS'}</button></div>`;
  $('btn-ev-daily').onclick = () => playDailyChallenge();
  const evc = $('btn-ev-class'); if (evc) evc.onclick = () => { const r = playClassChallenge(); if (!r.ok) showToast(r.reason); };
  $('btn-ev-weekly').onclick = () => setState('quests');
  $('btn-ev-spin').onclick = () => setState('spin');
}

// Shop (earn-only): coins and gems earned in play buy paints, wheels,
// stickers, spins and streak-save tokens. No real money, no purchase UI
// of any kind. Purchases land in the collection / spin / streak systems
// the game already has — the shop adds no new currency or inventory.
const SHOP_ITEMS = [
  { id: 'crate', kind: 'spin', name: 'Mystery Crate', desc: 'One spin on the prize wheel — coins, paints, stickers or wheels.', price: 500, cur: 'coins' },
  { id: 'paint-midnight-navy', kind: 'paint', ref: 'midnight-navy', name: 'Midnight Navy paint', desc: 'Deep navy paint for any car. Apply it in Customise.', price: 15, cur: 'gems' },
  { id: 'paint-golden-hour', kind: 'paint', ref: 'golden-hour', name: 'Golden Hour paint', desc: 'Warm gold paint for any car. Apply it in Customise.', price: 15, cur: 'gems' },
  { id: 'paint-grape-purple', kind: 'paint', ref: 'grape-purple', name: 'Grape Purple paint', desc: 'Rich purple paint for any car. Apply it in Customise.', price: 20, cur: 'gems' },
  { id: 'wheels-neon', kind: 'wheels', ref: 'neon', name: 'Neon wheels', desc: 'Glowing neon wheel style. Apply it in Customise.', price: 25, cur: 'gems' },
  { id: 'wheels-gold', kind: 'wheels', ref: 'gold', name: 'Gold wheels', desc: 'Solid gold wheel style. Apply it in Customise.', price: 40, cur: 'gems' },
  { id: 'sticker-crown', kind: 'sticker', ref: 'crown', name: 'Crown sticker', desc: 'A crown sticker for your car. Apply it in Customise.', price: 300, cur: 'coins' },
  { id: 'sticker-shark', kind: 'sticker', ref: 'shark', name: 'Shark sticker', desc: 'A shark sticker for your car. Apply it in Customise.', price: 300, cur: 'coins' },
  { id: 'sticker-rocket', kind: 'sticker', ref: 'rocket', name: 'Rocket sticker', desc: 'A rocket sticker for your car. Apply it in Customise.', price: 250, cur: 'coins' },
  { id: 'streak-save', kind: 'streak', name: 'Streak-save token', desc: 'One extra streak-save token (max 3 held).', price: 200, cur: 'coins' },
];
function shopOwned(item) {
  if (item.kind === 'paint') return (save.collection.paints || []).includes(item.ref);
  if (item.kind === 'wheels') return (save.collection.paints || []).includes('wheels:' + item.ref);
  if (item.kind === 'sticker') return (save.collection.stickers || []).includes(item.ref);
  if (item.kind === 'streak') return (save.streak.saves || 0) >= 3;
  return false;
}
function buyShopItem(id) {
  const item = SHOP_ITEMS.find(x => x.id === id);
  if (!item) return { ok: false, reason: 'Unknown item.' };
  if (item.kind !== 'spin' && item.kind !== 'streak' && shopOwned(item)) return { ok: false, reason: 'Already owned.' };
  if (item.kind === 'streak' && (save.streak.saves || 0) >= 3) return { ok: false, reason: 'Already holding 3 streak-save tokens (max).' };
  const bal = item.cur === 'gems' ? (save.gems || 0) : save.coins;
  if (bal < item.price) return { ok: false, reason: `Not enough ${item.cur} — ${item.name} costs ${item.price} ${item.cur}.` };
  if (item.cur === 'gems') save.gems -= item.price; else save.coins -= item.price;
  if (item.kind === 'spin') { save.spin.spinsAvailable = (save.spin.spinsAvailable || 0) + 1; }
  else if (item.kind === 'paint') { save.collection.paints.push(item.ref); }
  else if (item.kind === 'wheels') { save.collection.paints.push('wheels:' + item.ref); }
  else if (item.kind === 'sticker') { save.collection.stickers.push(item.ref); }
  else if (item.kind === 'streak') { save.streak.saves = (save.streak.saves || 0) + 1; }
  persistSave(); refreshMenu();
  return { ok: true, reason: `${item.name} — yours!` };
}
function refreshShop() {
  $('shop-coins').textContent = save.coins;
  $('shop-gems').textContent = save.gems || 0;
  $('shop-list').innerHTML = SHOP_ITEMS.map(item => {
    const owned = item.kind === 'spin' ? false : shopOwned(item);
    const afford = (item.cur === 'gems' ? (save.gems || 0) : save.coins) >= item.price;
    const priceHtml = item.cur === 'gems' ? `${ICON_GEM} ${item.price}` : `${ICON_COIN} ${item.price}`;
    // v1.8 Phase 5: a real tile per item — the paint's own colour for
    // paints, a kind icon otherwise (same SVG set as everywhere else).
    const paint = item.kind === 'paint' ? KIDS.PAINTS.find(x => x.id === item.ref) : null;
    const tile = paint
      ? `<span class="shop-ic shop-swatch" style="background:${paint.hex}" aria-hidden="true"></span>`
      : `<span class="shop-ic" aria-hidden="true">${item.kind === 'spin' ? ICON_GIFT : item.kind === 'sticker' ? ICON_STAR : item.kind === 'streak' ? ICON_SHIELD : ICON_PAINT}</span>`;
    return `<div class="shop-item">${tile}<div class="shop-info"><b>${item.name}</b><span>${item.desc}</span></div><span class="shop-price">${priceHtml}</span>${owned ? '<span style="color:#7dff9a;font-weight:800;font-size:13px;">OWNED</span>' : `<button class="btn gold small" data-shop="${item.id}" ${afford ? '' : 'disabled'}>BUY</button>`}</div>`;
  }).join('');
  for (const b of document.querySelectorAll('#shop [data-shop]')) b.onclick = () => { const r = buyShopItem(b.dataset.shop); showToast(r.reason); if (r.ok) { clickSound(); refreshShop(); } };
}

// Menu shows the selected car + the persistent wallet (not run coins).
// Phase B (V2 hub): top bar (player chip, coins, gems, bell, gear), HOME
// cards (map, car + performance rating, daily calendar, Road Pass banner,
// quest strip), tips ticker and bottom-nav reward badges.
function refreshMenu() {
  const car = carById(save.selected);
  const eff = carStats(car, save.upgrades[car.id] || {});
  $('menu-coins').textContent = save.coins;
  const mg = $('menu-gems'); if (mg) mg.textContent = save.gems || 0;
  // Player chip: avatar, name, level, XP bar.
  const av = KIDS.avatarById(save.profile.avatarId);
  const avEl = $('hub-avatar'); if (avEl) { avEl.innerHTML = avatarSvg(av.id); avEl.style.color = av.color; } // v1.11 P5 SVG avatar, same save id
  const nm = $('hub-player-name'); if (nm) nm.textContent = save.profile.name;
  const lv = $('hub-player-level'); if (lv) lv.textContent = t('common.level', { n: save.level });
  const xpP = KIDS.xpProgress(save);
  const xf = $('hub-xp-fill'); if (xf) xf.style.width = Math.round(100 * xpP.into / xpP.need) + '%';
  // Map card.
  const mi = $('hub-map-img'); if (mi) { mi.src = `assets/previews/${currentMap.id}.webp`; mi.alt = `${currentMap.name} preview`; }
  const mn = $('hub-map-name'); if (mn) mn.textContent = currentMap.name;
  const mm = $('hub-map-meta'); if (mm) mm.textContent = `${t('common.best', { m: (save.bestByMap[currentMap.id] || 0).toLocaleString() })} · ${t('diff.' + currentMap.difficulty.toLowerCase())}`;
  // Car card + performance rating.
  const ci = $('hub-car-img'); if (ci) { ci.src = `assets/cars/thumbs/${car.id}.webp`; ci.alt = `${car.name} in the showroom`; ci.style.display = ''; }
  const cn = $('hub-car-name'); if (cn) cn.textContent = car.name;
  const cm = $('hub-car-meta'); if (cm) cm.innerHTML = `${t('hub.topSpeed')} <b>${fmtSpeed(eff.topKmh)}</b> &middot; 0&ndash;100 <b>${eff.zeroTo100.toFixed(1)} s</b>`;
  refreshUnlockProgress(); // Task D: progress to the next free car
  const pr = performanceRating(car, save.upgrades[car.id] || {});
  const rt = $('hub-car-rating'); if (rt) rt.textContent = t('hub.performance', { n: pr.score, c: pr.cls });
  // Phase F: the car's rarity class (Starter / Rare / Epic / Legendary).
  const cc = $('hub-car-class'); if (cc) cc.textContent = t('hub.class', { c: carClass(car).toUpperCase() });
  const rf = $('hub-car-rating-fill'); if (rf) rf.style.width = pr.score + '%';
  // Daily calendar: 7-day cycle, day 7 pays gems.
  const d = dailyInfo();
  const cycleDay = (((d.claimedToday ? d.streak : d.nextStreak) - 1) % 7) + 1;
  const cal = $('hub-calendar');
  if (cal) {
    cal.innerHTML = [1, 2, 3, 4, 5, 6, 7].map(i => {
      const claimed = i < cycleDay || (i === cycleDay && d.claimedToday);
      const amt = 100 + Math.min(i - 1, 4) * 50;
      return `<div class="cal-day${claimed ? ' claimed' : ''}${i === cycleDay ? ' today' : ''}${i === 7 ? ' gem-day' : ''}">${i}<small>${claimed ? '✓' : i === 7 ? amt + ' ' + t('hub.gemsSmall') : '+' + amt}</small></div>`;
    }).join('');
  }
  const cs = $('hub-cal-streak'); if (cs) cs.textContent = t('hub.dailyStreak', { n: d.nextStreak });
  const db = $('btn-daily');
  db.innerHTML = d.claimedToday ? t('hub.dailyDone') : `${ICON_GIFT} ${t('hub.claimCoins', { n: d.amount })}${d.nextStreak % 7 === 0 ? ' + 10 ' + t('common.gems') : ''}`;
  db.classList.toggle('claimable', !d.claimedToday);
  // Road Pass banner.
  const have = KIDS.roadPassTierForXp(save.xp || 0);
  const pt = $('hub-pass-text'); if (pt) pt.textContent = `Season ${SEASON.number}: ${SEASON.name} · ${t('hub.passText', { n: have, total: ROAD_PASS_TIERS, xp: save.xp.toLocaleString() })}`;
  const pf = $('hub-pass-fill'); if (pf) pf.style.width = Math.round(100 * have / ROAD_PASS_TIERS) + '%';
  // Quest strip (first 3 daily quests, with CLAIM buttons).
  KIDS.ensureQuests(save, todayStr());
  const mq = $('hub-quest-list');
  if (mq) {
    mq.innerHTML = save.quests.daily.slice(0, 3).map(q => {
      const def = KIDS.questDef(q.id);
      return `<div class="quest-card"><span>${q.done ? '✓' : '○'}</span><div style="flex:1"><b>${def ? def.name : q.id}</b><br><span>${def ? def.desc : ''} — ${q.progress}/${def ? def.target : '?'}</span></div>${q.done && !q.claimed ? `<button class="btn gold small" data-claim="${q.id}">${t('common.claim')}</button>` : ''}</div>`;
    }).join('') || `<div class="sub">${t('hub.noQuests')}</div>`;
    for (const b of mq.querySelectorAll('[data-claim]')) b.onclick = () => { const r = KIDS.claimQuest(save, b.dataset.claim); persistSave(); noteCoinsEarned(); showToast(r.reason); refreshMenu(); };
  }
  const lm = $('hub-links-meta');
  if (lm) {
    const done = MISSIONS.filter(m => save.missions[m.id]?.completed).length;
    const pct = KIDS.collectionPct(save);
    lm.textContent = t('hub.linksMeta', { done, ach: ACHIEVEMENTS.filter(a => save.achievements[a.id]).length, achTotal: ACHIEVEMENTS.length, pct: pct.pct });
  }
  // Tips ticker — Pip only when the toggle is on.
  const pipOn = !!save.settings.pipTips;
  const hp = $('hub-pip'); if (hp) hp.style.display = pipOn ? '' : 'none';
  const tl = $('hub-tip-label'); if (tl) tl.textContent = pipOn ? t('common.pipTip') : t('common.tip');
  const ht = $('hub-tip-text'); if (ht) ht.textContent = t('tip.' + hubTipIdx);
  // Carousel reflects the saved mode.
  setHubMode(save.hubMode, { persist: false });
  // Progressive unlocks (same gates as before; buttons stay visible but
  // dimmed with a hint until unlocked).
  const u = KIDS.unlocks(save);
  const gate = (btnId, key) => { const b = $(btnId); if (!b) return; b.style.opacity = u[key] ? '' : '0.6'; b.title = u[key] ? '' : KIDS.unlockHint(key); };
  gate('btn-modes', 'modes'); gate('btn-menu-quests', 'quests'); gate('btn-menu-roadpass', 'roadpass'); gate('btn-menu-collection', 'collection');
  refreshHubBadges();
  refreshNewBadges();
  document.querySelector('#menu .tag').textContent = currentMap.tagline;
}

function resetRun() {
  runRecorded = false;
  G.speedMs = 0; G.kmh = 0; G.x = 0; G.steer = 0; G.distance = 0;
  G.coins = 0; G.coinsPicked = 0; G.distCoins = 0; G.score = 0; G.combo = 1; G.comboTimer = 0; G.nearTotal = 0;
  G.runTime = 0; G.nearMisses = 0; G.looseDist = 0; G.speedHold = 0; G.invuln = 0;
  for (const t of trafficPool) { t.active = false; t.group.visible = false; }
  for (const c of coins) { c.active = false; c.mesh.visible = false; }
  for (const pu of powerups) { pu.active = false; pu.mesh.visible = false; }
  coinSpawnDist = 40; powerupSpawnDist = 120;
  NITRO.charge = 0; NITRO.active = 0; NITRO.cooldown = 0;
  for (const k of PU_KEYS) PU[k] = 0;
  // Phase F: reset the new run state (repair tokens, drift, boost,
  // pads/gates, weather, replay buffer). Mode params (coinMul, timeLeft)
  // are set by startMode() AFTER resetRun(), so defaults here are safe.
  REPAIR_COUNT = 0; DRIFT.score = 0; DRIFT.banked = 0; DRIFT.active = false;
  BOOST.active = 0; padSpawnDist = 300; gateSpawnDist = 500;
  resetWeatherForRun(); // v1.7.0: distance schedule restarts each run
  resetExtrasForRun(); // Task H: pooled extras + day/night restart with the run
  resetWorldForRun(); // v1.9.0: world director + actors restart (daily seed in Daily)
  resetHillsForRun(); // Task C: fresh seeded hills, level start
  for (const pd of boostPads) { pd.active = false; pd.mesh.visible = false; }
  for (const gt of bonusGates) { gt.active = false; gt.mesh.visible = false; }
  REPLAY_BUF.length = 0; replayImg = null; replaySampleT = 0;
  G.coinMul = 1; G.cpNext = 500; G.timeLeft = 0; G.cpCount = 0;
  G.padsHit = 0; G.gatesHit = 0; G.classBonus = 0; G.gear = 1;
  refreshDriftHud();
  reviveUsed = false; reviveOffered = false; runXpEarned = 0; runRewardsDone = false;
  ghostPath = []; ghostSampleT = 0; // eventActive cleared by resetWorldForRun
  document.body.classList.remove('nitro-on', 'combo-glow');
  refreshNitroHud(); refreshPowerupHud(); refreshComboHud();
  // Audit m4: a fresh run must not spawn traffic on frame one, and must not
  // inherit auto-gas from a previous run / test hook.
  trafficTimer = rnd(2.0, 3.5);
  autoGas = false;
  $('popup-layer').innerHTML = '';
}
// Phase F: the four new modes share one start path. Checkpoint Rush is
// timed (60 s, +15 s per 500 m checkpoint, finish at 2 km); Daily is the
// seeded road for today; Convoy is heavy traffic with a guaranteed free
// lane; Coin Rush doubles coin pickups with tighter traffic. All four
// crash like Endless (gameOver) except Checkpoint, which also ends on the
// clock — see checkModeProgress().
function startMode(modeId) {
  if (!['checkpoint', 'daily', 'convoy', 'coinrush'].includes(modeId)) return { ok: false, reason: 'Unknown mode.' };
  if (driveGate(() => startMode(modeId))) return { ok: false, reason: 'Turn your phone sideways to drive!', gated: true };
  initAudio();
  G.mode = modeId; G.mission = null;
  loadGhostForRun();
  bankRunCoins();
  save.stats.mapsDriven[currentMap.id] = true; persistSave(); checkAchievements();
  lastRun = { kind: modeId, mapId: currentMap.id };
  resetRun();
  G.coinMul = modeId === 'coinrush' ? 2 : 1;
  G.cpNext = 500; G.cpCount = 0;
  G.timeLeft = modeId === 'checkpoint' ? 60 : 0;
  if (modeId === 'daily') save.challengeSeeds.lastSeed = dailyChallengeCode();
  setState('playing');
  showToast({ checkpoint: 'Checkpoint Rush — 60 seconds, +15 s per checkpoint, reach 2 km!', daily: "Daily Challenge — today's seeded road. Good luck!", convoy: 'Convoy Dodge — heavy traffic, one lane always open!', coinrush: 'Coin Rush — double coins, tighter traffic!' }[modeId]);
  return { ok: true, reason: `${hubModeDef(modeId).name} started.` };
}
function checkpointComplete() {
  if (musicCtl) musicCtl.stinger('success');
  recordRunEnd();
  const runCoins = G.coins;
  bankRunCoins();
  persistSave(); checkAchievements();
  showResult(true, 'CHECKPOINT RUSH — COMPLETE', `2 km in ${fmtTime(G.runTime)} — every checkpoint hit!`, 0, G.runTime, true, runCoins);
}
function checkpointFailed() {
  G.coins = 0; // failed run grants nothing (same rule as a failed mission)
  recordRunEnd();
  showResult(false, 'CHECKPOINT RUSH — TIME UP', `You covered ${Math.floor(G.distance)} m of 2,000 m before the clock ran out.`, 0, undefined, undefined, 0);
}
function startRun() { // Endless Drive — the original mode, rules unchanged
  if (driveGate(startRun)) return; // R-05: portrait shows the rotate gate
  initAudio();
  loadGhostForRun();
  if (!save.tutorialDone && !save.profile.firstRunDone) setTimeout(startTutorial, 400);
  bankRunCoins(); // bank any unbanked coins from a previous run before resetting
  save.stats.mapsDriven[currentMap.id] = true; persistSave(); checkAchievements();
  G.mode = 'endless'; G.mission = null;
  lastRun = { kind: 'endless', mapId: currentMap.id };
  resetRun();
  setState('playing');
}
// ---------- Phase 3: modes + missions ----------
// Mission progress text, live, for the HUD objective box.
function missionProgressText(m) {
  if (!m) return '';
  switch (m.type) {
    case 'distance': case 'timed': return `${Math.floor(G.distance)} / ${m.target} m`;
    case 'coins': return `${G.coinsPicked} / ${m.target} coins`;
    case 'nearmiss': return `${G.nearMisses} / ${m.target} near-misses`;
    case 'speed': return `Hold ${m.target} km/h — ${G.speedHold.toFixed(1)} / ${m.hold} s`;
    case 'offroad': return `${Math.floor(G.looseDist)} / ${m.target} m on ${m.surface}`;
  }
  return '';
}
// Phase C: objective progress as a fraction (0..1) for the HUD bar —
// null when the mode has no goal (Free Drive). All values are live.
function modeProgressFrac() {
  if (G.mode === 'mission' && G.mission) {
    const m = G.mission;
    switch (m.type) {
      case 'distance': case 'timed': return Math.min(1, G.distance / m.target);
      case 'coins': return Math.min(1, G.coinsPicked / m.target);
      case 'nearmiss': return Math.min(1, G.nearMisses / m.target);
      case 'speed': return Math.min(1, G.speedHold / m.hold);
      case 'offroad': return Math.min(1, G.looseDist / m.target);
    }
  }
  if (G.mode === 'timetrial') return Math.min(1, G.distance / TIME_TRIAL_DISTANCE_M);
  if (G.mode === 'checkpoint') return Math.min(1, G.distance / 2000);
  if (G.mode === 'endless' || G.mode === 'daily' || G.mode === 'convoy' || G.mode === 'coinrush') return Math.min(1, G.distance / 5000);
  return null;
}
function objBarHTML() {
  const f = modeProgressFrac();
  return f === null ? '' : `<div class="obj-bar"><i style="width:${Math.round(f * 100)}%"></i></div>`;
}
async function startMission(id) {
  const m = missionById(id);
  if (!m) return { ok: false, reason: 'Unknown mission.' };
  if (driveGate(() => startMission(id))) return { ok: false, reason: 'Turn your phone sideways to drive!', gated: true };
  if (missionStatus(m, save.missions) === 'locked') return { ok: false, reason: `${m.name} is locked — finish the previous mission on ${mapById(m.map).name} first.` };
  initAudio();
  bankRunCoins();
  // Audit m26: a mission runs on its own map, and switching maps rebuilds
  // the PMREM environment synchronously — on a slow device that hitch hit
  // with NO feedback. Route it through selectMap() (the same loading
  // overlay + paint delay the map-select UI uses) instead of raw setMap().
  // Same-map starts skip the overlay entirely (no await delay).
  if (currentMap.id !== m.map) await selectMap(m.map); // mission runs on its own map
  save.stats.mapsDriven[currentMap.id] = true; persistSave(); checkAchievements();
  G.mode = 'mission'; G.mission = m;
  lastRun = { kind: 'mission', missionId: m.id, mapId: m.map };
  resetRun();
  setState('playing');
  return { ok: true, reason: `${m.name} started.` };
}
function startTimeTrial(mapId) {
  if (driveGate(() => startTimeTrial(mapId))) return; // R-05
  const map = mapById(mapId);
  initAudio();
  bankRunCoins();
  if (currentMap.id !== map.id) setMap(map.id);
  save.stats.mapsDriven[currentMap.id] = true; persistSave(); checkAchievements();
  G.mode = 'timetrial'; G.mission = null;
  lastRun = { kind: 'timetrial', mapId: map.id };
  resetRun();
  setState('playing');
}
function startFreeDrive(mapId) {
  if (driveGate(() => startFreeDrive(mapId))) return; // R-05
  const map = mapById(mapId || currentMap.id);
  initAudio();
  bankRunCoins();
  if (currentMap.id !== map.id) setMap(map.id);
  save.stats.mapsDriven[currentMap.id] = true; persistSave(); checkAchievements();
  G.mode = 'freedrive'; G.mission = null;
  lastRun = { kind: 'freedrive', mapId: map.id };
  resetRun();
  setState('playing');
}
function retryLastRun() {
  if (!lastRun) { startRun(); return; }
  if (lastRun.kind === 'mission') startMission(lastRun.missionId);
  else if (lastRun.kind === 'timetrial') startTimeTrial(lastRun.mapId);
  else if (lastRun.kind === 'freedrive') startFreeDrive(lastRun.mapId);
  else if (['checkpoint', 'daily', 'convoy', 'coinrush'].includes(lastRun.kind)) startMode(lastRun.kind);
  else startRun();
}
// Mission / time-trial completion + failure. Rewards are granted ONLY on
// completion; a failed run grants nothing (not even the run coins — they
// are lost, which is why bankRunCoins() is NOT called on failure).
function missionComplete() {
  if (musicCtl) musicCtl.stinger('success'); // R-41: success arpeggio
  const m = G.mission;
  // DECISION (Phase 4): a replayed mission pays its run coins but NOT the
  // completion reward again — the reward is a first-time bonus only.
  const firstTime = !save.missions[m.id]?.completed;
  const reward = firstTime ? m.reward : 0;
  if (firstTime) {
    save.missions[m.id] = { completed: true, best: +(G.runTime.toFixed(1)) };
    grantWalletCoins(reward); // Task D: mission reward counts toward car unlocks (card queues to results)
    save.stats.missionsDone++;
  } else {
    save.missions[m.id].best = Math.min(save.missions[m.id].best ?? Infinity, +(G.runTime.toFixed(1)));
  }
  recordRunEnd();
  const runCoins = G.coins; // C8: capture BEFORE bankRunCoins() zeroes it
  bankRunCoins(); // run coins land in the wallet too, on top of the reward
  persistSave();
  checkAchievements();
  showResult(true, `${m.name} — COMPLETE`,
    firstTime ? `Reward +${reward} coins added to your wallet.` : 'Already completed — no repeat reward, but your run coins were banked.',
    reward, undefined, undefined, runCoins);
}
function missionFailed(why) {
  // run coins are NOT banked: a failed mission grants nothing.
  // m6: zero G.coins BEFORE recordRunEnd(), or the lost coins would be
  // snapshotted into save.stats.bestRunCoins as if they had been earned.
  G.coins = 0;
  recordRunEnd();
  showResult(false, `${G.mission ? G.mission.name : 'Time Trial'} — FAILED`, why, 0, undefined, undefined, 0);
}
function timeTrialComplete() {
  if (musicCtl) musicCtl.stinger('success'); // R-41: success arpeggio
  const t = G.runTime;
  const prev = save.bestTimeByMap[currentMap.id];
  const isBest = prev === undefined || t < prev;
  if (isBest) { save.bestTimeByMap[currentMap.id] = +t.toFixed(2); persistSave(); }
  recordRunEnd();
  const runCoins = G.coins; // C8: capture BEFORE bankRunCoins() zeroes it
  bankRunCoins();
  showResult(true, `TIME TRIAL — ${currentMap.name.toUpperCase()} COMPLETE`,
    isBest ? `New best time for ${currentMap.name}!` : `Best time for ${currentMap.name}: ${fmtTime(prev)}.`, 0, t, isBest, runCoins);
}
function timeTrialFailed(why) {
  G.coins = 0; // failed run grants nothing (m6: zero BEFORE recordRunEnd)
  recordRunEnd();
  showResult(false, 'TIME TRIAL — FAILED', why, 0, undefined, undefined, 0);
}
function loadGhostForRun() {
  const key = currentMap.id + '_' + (G.mode || 'endless');
  const g = save.ghosts[key];
  ghostOn = !!(g && g.path && g.path.length > 10);
  if (ghostOn && !ghostMesh) {
    ghostMesh = new THREE.Mesh(new THREE.BoxGeometry(2, 1.2, 4),
      new THREE.MeshBasicMaterial({ color: 0x35d0ff, transparent: true, opacity: 0.35, depthWrite: false }));
    scene.add(ghostMesh);
  }
  if (ghostMesh) ghostMesh.visible = ghostOn;
  return ghostOn;
}
function updateGhostMesh() {
  if (!ghostOn || !ghostMesh) return;
  const key = currentMap.id + '_' + G.mode;
  const g = save.ghosts[key]; if (!g) return;
  const idx = Math.min(g.path.length - 1, Math.floor(G.distance / 25)); // path sampled every ~0.5 s
  // Ghost z: ahead/behind by the distance gap between ghost run and this run.
  const ghostDist = (idx / Math.max(1, g.path.length - 1)) * g.distance;
  const dz = ghostDist - G.distance;
  ghostMesh.position.set(g.path[idx] || 0, roadHeightAtZ(-dz) + 0.6, -dz); // Task C
  ghostMesh.visible = Math.abs(dz) < 80;
}
function showLevelUp(levels) {
  const el = $('levelup'); if (!el || !levels.length) return;
  const last = levels[levels.length - 1];
  $('levelup-title').textContent = `LEVEL ${last.level}!`;
  $('levelup-body').innerHTML = levels.map(l => `You unlocked <b>${l.reward ? l.reward.name : 'a reward'}</b>!`).join('<br>') +
    `<br><span style="color:#ffd98a">Keep racing — Level ${last.level} rewards are yours!</span>`; // Phase B: no Pip on level-up (Pip is a tip helper only)
  el.classList.remove('hidden');
  el.classList.add('celebrate'); // R-39: spring pop
  launchConfetti($('levelup-confetti')); // R-39: real confetti pieces
  if (musicCtl) musicCtl.stinger('levelup'); // R-41: fanfare (ducks music -6 dB)
  else { blip(523, 784, 0.15); setTimeout(() => blip(659, 988, 0.15), 150); setTimeout(() => blip(784, 1175, 0.2), 300); }
  vibrate([40, 40, 40]);
}
function showResult(done, title, sub, reward, timeOverride, isBest, runCoins) {
  if (tutorialStep >= 0) endTutorial(false);
  captureReplayImage(); // Phase F: the highlight frame for the replay view
  // Phase E: capture the XP position BEFORE the run's rewards land, so
  // the XP bar can animate from the old fill to the new one.
  const xpBefore = KIDS.xpProgress(save);
  let xpR = { levels: [] };
  if (done) { finishRunRewards(); xpR = awardRunXp(); if (xpR.levels.length) setTimeout(() => showLevelUp(xpR.levels), 600); }
  const xpAfter = KIDS.xpProgress(save);
  const titleEl = $('result-title'); // v1.8 bug fix: was `const t`, shadowing i18n t() below
  titleEl.textContent = title;
  titleEl.className = done ? 'done' : 'failed';
  $('result-sub').textContent = sub + (isBest === false ? '' : '');
  $('result-dist').textContent = Math.floor(G.distance) + ' m';
  $('result-time').textContent = fmtTime(timeOverride !== undefined ? timeOverride : G.runTime);
  // C8: callers pass the run-coin total captured before banking; fall back
  // to the live G.coins only for callers that never banked (failed runs
  // pass 0 explicitly). Never read G.coins after bankRunCoins() here.
  const totalCoins = runCoins !== undefined ? runCoins : G.coins;
  $('result-coins').textContent = totalCoins;
  $('result-reward').textContent = done && reward > 0 ? `+${reward}` : (done && timeOverride !== undefined && isBest ? 'NEW BEST' : '—');
  $('btn-result-retry').textContent = t('result.driveAgain');
  refreshResultWeather(); // Task G: weather survived this run
  // Phase E (V2 overhaul): animated breakdown (one row per line, staggered
  // in), run stars, reward pop-ups, animated XP fill, personal-best banner.
  const distM = Math.floor(G.distance);
  const bd = $('result-breakdown');
  if (bd) bd.innerHTML = breakdownRowsHTML(reward, totalCoins);
  const stars = $('result-stars');
  if (stars) stars.innerHTML = starsHTML(runStars(done)) + `<span class="res-stars-note">${runStarsNote(done)}</span>`;
  const rp = $('result-rewards');
  if (rp) {
    const gems = xpR.levels.length * 5;
    rp.innerHTML = `<span class="reward-pop" style="animation-delay:.9s">${ICON_COIN} +${totalCoins.toLocaleString()} coins</span>` +
      (reward ? `<span class="reward-pop" style="animation-delay:1.05s">Mission reward +${reward}</span>` : '') +
      (gems ? `<span class="reward-pop" style="animation-delay:1.2s">${ICON_GEM} +${gems} gems</span>` : '') +
      (runXpEarned ? `<span class="reward-pop" style="animation-delay:1.35s">+${runXpEarned} XP</span>` : '');
  }
  animateXpFill($('result-xp-fill'), $('result-xp-text'), xpBefore, xpAfter);
  const isPB = isBest || (distM > 0 && distM >= (save.bestByMap[currentMap.id] || 0));
  const pb = $('result-pb');
  if (pb) {
    pb.classList.toggle('hidden', !isPB);
    if (isPB) { pb.innerHTML = `${ICON_STAR} NEW PERSONAL BEST! ${ICON_STAR}`; launchConfetti($('result-confetti')); $('result').classList.add('celebrate'); }
    else $('result').classList.remove('celebrate');
  }
  const ng = $('result-nextgoal'); if (ng) ng.textContent = KIDS.nextGoal(save);
  const spinBtn = $('btn-result-spin'); if (spinBtn) spinBtn.textContent = (save.spin.spinsAvailable > 0) ? t('result.spinN', { n: save.spin.spinsAvailable }) : t('result.spin');
  setState('result');
  flushUnlockCelebration(); // Task D: a car crossed mid-run celebrates here
  showBreakReminderIfDue();
}
// Phase E (V2 overhaul): run stars + animated breakdown, shared by the
// results screen and the crash (game-over) screen.
// Stars measure the run, never the mission: 1 for a 500 m+ run, 1 for 3+
// near-misses, 1 for finishing without crashing. A crashed endless run can
// earn at most 2 stars.
function runStars(done) {
  let n = 0;
  if (G.distance >= 500) n++;
  if (G.nearMisses >= 3) n++;
  if (done) n++;
  return Math.min(3, n);
}
function runStarsNote(done) {
  const parts = [];
  if (G.distance >= 500) parts.push('500 m+');
  if (G.nearMisses >= 3) parts.push('3+ near-misses');
  if (done) parts.push('finished clean');
  return parts.length ? 'Earned: ' + parts.join(' · ') : 'Drive 500 m, score 3 near-misses or finish clean to earn stars.';
}
function starsHTML(n) {
  return [1, 2, 3].map(i => `<span class="star${i <= n ? ' on' : ''}" aria-hidden="true">★</span>`).join('');
}
// One staggered row per breakdown line, from the real run counters. The
// per-line coin notes are the source of each part (distance 1 coin/100 m,
// pickups 4 coins each, near-miss bonuses); the final row is the banked
// total, which is the number that actually lands in the wallet.
function breakdownRowsHTML(reward, totalCoins, includeScore) {
  const distM = Math.floor(G.distance);
  const rows = [];
  // Game over keeps the score line the old breakdown led with (score =
  // distance + run coins x10); the mission result has no score, so it
  // starts at Distance.
  if (includeScore) rows.push(['Score', `${G.score.toLocaleString()}`, 'distance + run coins × 10']);
  rows.push(
    ['Distance', `${distM.toLocaleString()} m`, `+${Math.floor(distM / 100)} coins`],
    ['Coins picked', `${G.coinsPicked}`, `+${G.coinsPicked * 4} coins`],
    ['Near-misses', `${G.nearMisses}`, `+${G.nearTotal.toLocaleString()} coins`],
    ['Best combo', `x${Math.max(1, save.stats.bestCombo || 1)}`, ''],
    ['Run XP', `+${runXpEarned} XP`, ''],
  );
  if (reward) rows.push(['Mission reward', `+${reward} coins`, '']);
  rows.push(['Total run coins', `${totalCoins.toLocaleString()}`, 'banked to your wallet']);
  return rows.map((r, i) => `<div class="rb-row" style="animation-delay:${0.15 + i * 0.12}s"><span>${r[0]}</span><b>${r[1]}</b><span class="rb-sub">${r[2]}</span></div>`).join('');
}
// Animate an XP bar from the pre-run fraction to the post-run fraction.
// Phase E: this is driven by a JS interval, NOT by a CSS transition or
// requestAnimationFrame. Two reasons: (a) in headless SwiftShader rAF fires
// ~once per 2 s and the compositor clock barely advances, so a CSS width
// transition never visibly progresses there (diagnosed 2026-12-02: style
// reached 50% but the rendered width stayed 0 for 4.5 s); (b) the same stall
// happens on any starved frame loop, so the timer-driven fill also works on
// a slow device. 30 steps over 1.2 s. Reduce Motion jumps straight to the
// final width. A previous fill is cancelled first, so two results in a row
// cannot fight over the same bar.
function animateXpFill(fillEl, textEl, before, after) {
  if (!fillEl || !textEl) return;
  const beforePct = Math.round(100 * before.into / before.need);
  const afterPct = Math.round(100 * after.into / after.need);
  textEl.textContent = `Level ${after.level} — ${after.into} / ${after.need} XP to Level ${Math.min(50, after.level + 1)}`;
  if (fillEl._xpTimer) { clearInterval(fillEl._xpTimer); fillEl._xpTimer = null; }
  fillEl.style.transition = 'none';
  if (save.settings.reduceMotion || beforePct === afterPct) { fillEl.style.width = afterPct + '%'; return; }
  const steps = 30, durMs = 1200;
  let i = 0;
  fillEl.style.width = beforePct + '%';
  fillEl._xpTimer = setInterval(() => {
    i++;
    const f = Math.min(1, i / steps);
    fillEl.style.width = (beforePct + (afterPct - beforePct) * f).toFixed(1) + '%';
    if (i >= steps) { clearInterval(fillEl._xpTimer); fillEl._xpTimer = null; }
  }, durMs / steps);
}
// Live detection, run every frame while playing (see update()).
function checkModeProgress(dt) {
  if (G.mode === 'mission' && G.mission) {
    const m = G.mission;
    if (m.type === 'distance' && G.distance >= m.target) { missionComplete(); return true; }
    if (m.type === 'coins' && G.coinsPicked >= m.target) { missionComplete(); return true; }
    if (m.type === 'nearmiss' && G.nearMisses >= m.target) { missionComplete(); return true; }
    if (m.type === 'speed' && G.speedHold >= m.hold) { missionComplete(); return true; }
    if (m.type === 'offroad' && G.looseDist >= m.target) { missionComplete(); return true; }
    if (m.type === 'timed') {
      if (G.distance >= m.target) { missionComplete(); return true; }
      if (G.runTime >= m.timeLimit) { missionFailed(`Time ran out — you covered ${Math.floor(G.distance)} m of ${m.target} m in ${m.timeLimit} s.`); return true; }
    }
  }
  if (G.mode === 'timetrial') {
    if (G.distance >= TIME_TRIAL_DISTANCE_M) { timeTrialComplete(); return true; }
  }
  if (G.mode === 'checkpoint') {
    if (G.distance >= G.cpNext) {
      G.cpNext += 500; G.cpCount++; G.timeLeft += 15;
      popup(`CHECKPOINT ${G.cpCount}! +15s`, true); blip(700, 1400, 0.25, 'sine', 0.15);
      showToast(`Checkpoint ${G.cpCount} — +15 seconds!`);
      showCaption(`Checkpoint ${G.cpCount} — +15 seconds!`);
    }
    if (G.distance >= 2000) { checkpointComplete(); return true; }
    if (G.timeLeft <= 0) { checkpointFailed(); return true; }
  }
  return false;
}
// Phase C: modes screen is live now — the Endless preview follows the
// selected map, and each card shows its real current stat (best distance,
// missions done, best time, maps driven). Images are real rendered frames.
function refreshModes() {
  const img = $('mode-img-endless');
  if (img) { img.src = `assets/previews/${currentMap.id}.webp`; img.alt = `Endless Drive on ${currentMap.name}`; }
  $('mode-stat-endless').textContent = `Best on ${currentMap.name}: ${(save.bestByMap[currentMap.id] || 0).toLocaleString()} m`;
  const done = MISSIONS.filter(m => save.missions[m.id]?.completed).length;
  $('mode-stat-mission').textContent = `${done} / 25 missions complete`;
  const best = save.bestTimeByMap[currentMap.id];
  $('mode-stat-timetrial').textContent = best !== undefined ? `Best on ${currentMap.name}: ${fmtTime(best)}` : `No time yet on ${currentMap.name}`;
  const driven = MAPS.filter(m => save.stats.mapsDriven[m.id]).length;
  $('mode-stat-freedrive').textContent = `${driven} / 5 maps driven`;
  // Phase F: the four new modes show their real current stat.
  $('mode-stat-checkpoint').textContent = '60 s start · +15 s per checkpoint · 2 km to finish';
  const dc = save.dailyChallenge || {};
  $('mode-stat-daily').textContent = dc.date === todayStr() && dc.best > 0 ? `Today's road · code ${dailyChallengeCode()} · your best today ${dc.best.toLocaleString()} m` : `Today's road · code ${dailyChallengeCode()} · no run yet today`;
  $('mode-stat-convoy').textContent = 'Heavy traffic · one lane always open';
  $('mode-stat-coinrush').textContent = 'Double coin pickups · Epic & Legendary cars +25%';
}
function refreshMissions() {
  const tabs = $('mission-tabs');
  tabs.innerHTML = '';
  for (const m of MAPS) {
    const b = document.createElement('button');
    b.className = 'tab-btn' + (m.id === missionTabMap ? ' active' : '');
    const done = missionsForMap(m.id).filter(x => save.missions[x.id]?.completed).length;
    // Phase E: each map tab shows its stars — one star per completed
    // mission on that map, out of 5. A star is earned by completing the
    // mission (first-time reward already claimed with it).
    b.textContent = `${m.name} (${done}/5) ★${done}/5`;
    b.onclick = () => { missionTabMap = m.id; refreshMissions(); };
    tabs.appendChild(b);
  }
  const list = $('mission-list');
  list.innerHTML = '';
  // Phase D: overall mission progress — real counts from the save. Rewards
  // earned = sum of completed missions' rewards; still to earn = the rest.
  const doneAll = MISSIONS.filter(m => save.missions[m.id]?.completed).length;
  const earned = MISSIONS.filter(m => save.missions[m.id]?.completed).reduce((n, m) => n + m.reward, 0);
  const remaining = MISSIONS.filter(m => !save.missions[m.id]?.completed).reduce((n, m) => n + m.reward, 0);
  const mc = $('msn-count'), mr = $('msn-rewards'), mb = $('msn-bar');
  if (mc) mc.innerHTML = `<b>${doneAll} / 25</b> missions complete · <b>★ ${doneAll} / 25</b> stars`;
  if (mr) mr.textContent = `Rewards claimed ${earned.toLocaleString()} · still to earn ${remaining.toLocaleString()} coins`;
  if (mb) mb.style.width = Math.round(100 * doneAll / 25) + '%';
  // Phase E: tiered cards — the five missions on a map are tiers 1–5 in
  // order (sequential unlock, same rule as before). Each card shows its
  // tier, its star (gold when earned, outline when available, lock when
  // locked), the requirement, the reward and the claim state. Tiered cards
  // were picked over a map-style path because the missions unlock strictly
  // in sequence — a path would imply free navigation between nodes, which
  // the game does not offer; the cards make the order and the gate honest.
  const mapMissions = missionsForMap(missionTabMap);
  for (let idx = 0; idx < mapMissions.length; idx++) {
    const m = mapMissions[idx];
    const st = missionStatus(m, save.missions);
    const row = document.createElement('div');
    row.className = 'mission-row mission-card' + (st === 'locked' ? ' locked' : st === 'completed' ? ' done' : '');
    const best = save.missions[m.id]?.completed ? ` ✓ Done${m.type === 'timed' ? ' in ' + fmtTime(save.missions[m.id].best) : ''}` : '';
    const statusTxt = st === 'completed' ? '✓ COMPLETED' : st === 'available' ? 'AVAILABLE' : `${ICON_LOCK} LOCKED`;
    const statusCol = st === 'completed' ? '#7dff9a' : st === 'available' ? '#ffd34d' : '#ffb3b3';
    const star = st === 'completed'
      ? '<span class="m-star earned" aria-label="Star earned">★</span>'
      : st === 'available'
        ? '<span class="m-star" aria-label="Star not earned yet">☆</span>'
        : `<span class="m-star" aria-label="Locked">${ICON_LOCK}</span>`;
    // Phase D: the row bar is completion, not partial progress — the save
    // stores completion + best time only, so a row is 100% when completed
    // and 0% otherwise. Nothing is faked; the reward chip shows whether
    // the first-time reward was already claimed (first-time-only rule).
    const pct = st === 'completed' ? 100 : 0;
    row.innerHTML = `<div class="m-tier">TIER ${idx + 1}</div>${star}
      <div class="m-info"><b>${m.name}${best}</b><span>${m.desc}</span></div>
      <div class="m-obj">${m.objective}</div>
      <div class="m-reward">${st === 'completed' ? `✓ ${m.reward} claimed` : `● ${m.reward}`}</div>
      <div class="m-status" style="color:${statusCol}">${statusTxt}</div>
      <div class="m-prog"><i style="width:${pct}%"></i></div>`;
    const btn = document.createElement('button');
    btn.className = 'btn small';
    btn.textContent = st === 'completed' ? 'PLAY AGAIN' : 'PLAY';
    btn.disabled = st === 'locked';
    btn.title = st === 'locked' ? 'Finish the previous mission on this map first' : '';
    btn.onclick = () => startMission(m.id);
    row.appendChild(btn);
    list.appendChild(row);
  }
}
function refreshTimeTrialMaps() {
  const list = $('tt-list');
  list.innerHTML = '';
  for (const m of MAPS) {
    const best = save.bestTimeByMap[m.id];
    const row = document.createElement('div');
    row.className = 'tt-row';
    row.innerHTML = `<img class="tt-thumb" loading="eager" decoding="async" src="assets/previews/${m.id}.webp" alt="${m.name} preview" onerror="this.style.display='none'"><div class="m-info"><b>${m.name}</b><span>${m.desc} 2 km, 4 checkpoints.</span></div>
      <div class="m-best">${best !== undefined ? 'Best: ' + fmtTime(best) : 'No time yet'}</div>`;
    const btn = document.createElement('button');
    btn.className = 'btn small';
    btn.textContent = 'RACE';
    btn.onclick = () => startTimeTrial(m.id);
    row.appendChild(btn);
    list.appendChild(row);
  }
}
$('btn-modes').onclick = () => { if (guardUnlock('modes')) setState('modes'); }; // locked: toast hint, not a dead button (P5-27)
$('btn-modes-back').onclick = () => setState('menu');
$('btn-missions-back').onclick = () => setState('modes');
$('btn-tt-back').onclick = () => setState('modes');
$('mode-endless').onclick = () => startRun();
// Phase F: the four new mode cards on the modes screen.
$('mode-checkpoint').onclick = () => startMode('checkpoint');
$('mode-daily').onclick = () => playDailyChallenge();
$('mode-convoy').onclick = () => startMode('convoy');
$('mode-coinrush').onclick = () => startMode('coinrush');
$('mode-mission').onclick = () => { missionTabMap = currentMap.id; setState('missions'); };
$('mode-timetrial').onclick = () => setState('ttmaps');
$('mode-freedrive').onclick = () => startFreeDrive();
$('btn-result-retry').onclick = () => retryLastRun();
$('btn-result-garage').onclick = () => { resetRun(); setState('garage'); };
$('btn-result-menu').onclick = () => { resetRun(); setState('menu'); };
function togglePause() {
  if (G.state === 'playing') { setState('paused'); flushUnlockCelebration(); } // Task D: pause is a safe moment
  else if (G.state === 'paused') setState('playing');
}
// Phase F: post-run replay highlight — the last 5 s of the run as a
// ring buffer (sampled every 0.25 s) plus one captured frame (PNG) taken
// at the moment the run ends. A GIF needs an offline encoder, which is
// NOT vendored — the highlight ships as a viewable replay + a PNG save
// (see docs/phase-F-report.md for the decision).
let replayImg = null;
const REPLAY_BUF = []; // [{t, dist, kmh, x}] — last 20 samples = 5 s
let replaySampleT = 0;
function captureReplayImage() {
  try {
    // Render once first: with preserveDrawingBuffer off, toDataURL only
    // sees the last presented frame — rendering synchronously here makes
    // the capture the run's actual final frame, not a stale/blank buffer.
    try { composer.render(); } catch (e) { /* composer not ready yet */ }
    replayImg = renderer.domElement.toDataURL('image/png');
  } catch (e) { replayImg = null; }
  return replayImg;
}
function replayState() {
  const first = REPLAY_BUF[0], last = REPLAY_BUF[REPLAY_BUF.length - 1];
  return { hasImage: !!replayImg, imgLen: replayImg ? replayImg.length : 0,
    samples: REPLAY_BUF.length,
    startKmh: first ? +first.kmh.toFixed(1) : 0, endKmh: last ? +last.kmh.toFixed(1) : 0,
    startDist: first ? Math.floor(first.dist) : 0, endDist: last ? Math.floor(last.dist) : 0,
    mode: G.mode, driftBanked: DRIFT.banked };
}
function showReplay() {
  const st = replayState();
  const img = $('replay-img');
  if (img) { img.src = replayImg || ''; img.alt = replayImg ? 'Replay highlight frame' : 'No replay frame captured'; }
  const tx = $('replay-stats');
  if (tx) tx.textContent = st.samples > 0
    ? `${hubModeDef(G.mode).name} — last 5 s: ${st.startDist} m at ${st.startKmh} km/h → ${st.endDist} m at ${st.endKmh} km/h · drift banked ${st.driftBanked} coins`
    : 'No replay data for this run yet.';
  const dl = $('btn-replay-download');
  if (dl) dl.disabled = !replayImg;
  $('replay').classList.remove('hidden');
}
function gameOver() {
  // Phase F: a crash loses the unbanked drift score (the drift risk).
  DRIFT.score = 0; DRIFT.active = false;
  captureReplayImage();
  crashSound();
  addShake(0.55, 0.7); // R-39: crash shake (off under Reduce Motion)
  consecutiveCrashes++;
  if (tutorialStep >= 0) endTutorial(false);
  // Phase E: XP position before the run's rewards, for the animated fill.
  const xpBefore = KIDS.xpProgress(save);
  finishRunRewards();
  const xpR = awardRunXp();
  if (xpR.levels.length) setTimeout(() => showLevelUp(xpR.levels), 600);
  const xpAfter = KIDS.xpProgress(save);
  const prevBest = save.best;
  const dist = Math.floor(G.distance);
  const isNewBest = dist > prevBest && dist > 0;
  save.best = Math.max(prevBest, dist);
  save.bestByMap[currentMap.id] = Math.max(save.bestByMap[currentMap.id] || 0, dist);
  G.best = save.best;
  $('go-score').textContent = G.score;
  $('go-dist').textContent = dist + ' m';
  $('go-coins').textContent = G.coins;
  $('go-best').textContent = G.best + ' m';
  $('go-newbest').classList.toggle('hidden', !isNewBest);
  // Phase E: the same animated breakdown + stars + XP fill as the results
  // screen (a crash still earns distance/coin/near-miss credit). Score =
  // distance + run coins x10 (run coins include pickups, near-miss bonuses
  // and distance coins); the run coins were banked to the wallet.
  const goStars = $('go-stars');
  if (goStars) goStars.innerHTML = starsHTML(runStars(false)) + `<span class="res-stars-note">${runStarsNote(false)}</span>`;
  const goBd = $('go-breakdown');
  if (goBd) goBd.innerHTML = breakdownRowsHTML(0, G.coins, true);
  animateXpFill($('go-xp-fill'), $('go-xp-text'), xpBefore, xpAfter);
  if (isNewBest) launchConfetti($('go-confetti'));
  refreshResultWeather(); // Task G: weather survived this run
  recordRunEnd();
  bankRunCoins(); // run coins land in the wallet now
  setState('gameover');
  offerRevive();
  flushUnlockCelebration(); // Task D: a car crossed mid-run celebrates here
  showBreakReminderIfDue();
}
$('btn-play').onclick = playHubMode; // Phase B: PLAY starts the carousel's selected mode
$('btn-menu-missions').onclick = () => { missionTabMap = currentMap.id; setState('missions'); };
$('btn-menu-cars').onclick = () => setState('garage'); // Cars = the garage car view
// Audit m28: the duplicate menu GARAGE button was removed from index.html;
// btn-menu-cars above is the single Garage entry now.
$('btn-retry').onclick = startRun;
$('btn-restart').onclick = () => retryLastRun(); // restarts the current mode/mission, not just endless
$('btn-resume').onclick = () => setState('playing');
$('btn-pause').onclick = togglePause;
// Phase 7: quitting mid-run keeps everything the run earned — the same
// end-of-run bookkeeping gameOver() does (quests, XP, streak, unlocks,
// ghost, spin, personal best), minus the results screen (the player chose
// to leave). Both guards (runRewardsDone, runXpEarned) make a second call
// a no-op, so quitting from the game-over screen cannot double-award.
// Before this, quit only banked coins and recorded the run in stats.
function quitToMenu() {
  finishRunRewards();
  awardRunXp();
  if (G.distance > 0) {
    save.best = Math.max(save.best, Math.floor(G.distance));
    save.bestByMap[currentMap.id] = Math.max(save.bestByMap[currentMap.id] || 0, Math.floor(G.distance));
    G.best = save.best;
  }
  recordRunEnd(); bankRunCoins(); resetRun(); setState('menu');
  flushUnlockCelebration(); // Task D: quitting mid-run still celebrates the unlock
}
$('btn-quit').onclick = quitToMenu;
$('btn-go-menu').onclick = quitToMenu;
$('btn-garage-back').onclick = () => setState('menu');
// Phase B (V2 hub): bottom nav + top bar + carousel bindings.
$('btn-nav-home').onclick = () => setState('menu');
$('btn-nav-events').onclick = () => setState('events');
$('btn-nav-shop').onclick = () => setState('shop');
$('btn-player-chip').onclick = () => setState('profile');
$('btn-top-settings').onclick = () => { settingsReturn = 'menu'; setState('settings'); };
$('btn-notif').onclick = () => { clickSound(); toggleNotifPanel(); };
$('btn-notif-close').onclick = () => toggleNotifPanel(false);
$('btn-hub-garage').onclick = () => setState('garage');
$('hub-mode-prev').onclick = () => cycleHubMode(-1);
$('hub-mode-next').onclick = () => cycleHubMode(1);
$('hub-mode-card').onclick = () => { if (guardUnlock('modes')) setState('modes'); };
$('btn-events-back').onclick = () => setState('menu');
$('btn-shop-back').onclick = () => setState('menu');

$('btn-camera').onclick = () => { if (G.state === 'playing' || G.state === 'paused') toggleCamera(); };
// v1.9.2: secondary controls live in Pause on a phone (the driving HUD
// keeps only pause/camera/horn/drift), but they are the same actions.
$('btn-pause-camera').onclick = () => { if (G.state === 'playing' || G.state === 'paused') toggleCamera(); };
$('btn-pause-lights').onclick = () => toggleHeadlights();
$('btn-pause-mute').onclick = () => toggleMute();
$('btn-weather-tip-close').onclick = () => hideWeatherTip(); // Task G first-time weather tip
// Phase F: horn (H) + headlights (L) HUD buttons + the DRIFT touch
// button (hold = handbrake, same as Shift on keyboard).
$('btn-horn').onclick = () => honk();
$('btn-lights').onclick = () => toggleHeadlights();
{
  const db = $('btn-drift');
  if (db) {
    db.addEventListener('pointerdown', e => { e.preventDefault(); input.handbrake = true; });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) db.addEventListener(ev, () => { input.handbrake = false; });
  }
}
// Phase F: replay highlight — view the last 5 s after a run, save the frame as a PNG.
$('btn-result-replay').onclick = () => showReplay();
$('btn-go-replay').onclick = () => showReplay();
$('btn-replay-close').onclick = () => $('replay').classList.add('hidden');
$('btn-replay-download').onclick = () => {
  if (!replayImg) return;
  const a = document.createElement('a'); a.href = replayImg;
  a.download = `apex-replay-${Date.now()}.png`; a.click();
};
$('btn-daily').onclick = () => { const r = claimDaily(); showToast(r.reason); refreshMenu(); };
$('btn-menu-upgrades').onclick = () => openUpgrades(save.selected, 'menu');
$('btn-menu-ach').onclick = () => setState('achievements');
$('btn-menu-settings').onclick = () => { settingsReturn = 'menu'; setState('settings'); };
$('btn-ach-back').onclick = () => setState('menu');
$('btn-settings-back').onclick = () => setState(settingsReturn);
$('btn-pause-settings').onclick = () => { settingsReturn = 'paused'; setState('settings'); };
document.addEventListener('fullscreenchange', updateFullscreenBtn);
$('set-fullscreen').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen().catch(() => showToast('Fullscreen is not available here.'));
};
$('btn-settings-reset').onclick = () => {
  // Phase D: deep-copy the nested key maps — a shallow spread would share
  // the DEFAULT_SETTINGS.keys / gamepadMap objects, and the next rebind
  // would mutate the defaults for every save.
  save.settings = { ...DEFAULT_SETTINGS, keys: { ...DEFAULT_SETTINGS.keys }, gamepadMap: { ...DEFAULT_SETTINGS.gamepadMap } };
  muted = false; // m9: reset also unmutes (DEFAULT_SETTINGS.muted is false)
  persistSave(); applySettings(); refreshSettings();
  showToast('Settings reset to defaults.');
};
// Phase D (Settings 2.0): tab switching — one visible tab page at a time;
// the panel body scrolls back to the top on every switch. settingsTab
// remembers the last tab within the session; opening Settings always
// shows it.
let settingsTab = 'graphics';
function showSettingsTab(tab) {
  settingsTab = tab;
  for (const b of document.querySelectorAll('.set-tab')) {
    const on = b.dataset.stab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  }
  for (const p of document.querySelectorAll('.set-tabpage')) p.classList.toggle('hidden', p.dataset.stabpage !== tab);
  const body = document.querySelector('#settings .panel-body');
  if (body) body.scrollTop = 0;
}
for (const b of document.querySelectorAll('.set-tab')) b.onclick = () => showSettingsTab(b.dataset.stab);
function bindVolume(id, valId, key) {
  $(id).addEventListener('input', () => {
    save.settings[key] = $(id).value / 100;
    $(valId).textContent = $(id).value + '%';
    persistSave(); applyVolumes();
  });
}
bindVolume('set-master', 'set-master-val', 'master');
bindVolume('set-engine', 'set-engine-val', 'engine');
bindVolume('set-music', 'set-music-val', 'music');
bindVolume('set-ambience', 'set-ambience-val', 'ambience');
bindVolume('set-sfx', 'set-sfx-val', 'sfx');
bindVolume('set-ui', 'set-ui-val', 'ui');
$('set-sens').addEventListener('input', () => {
  save.settings.sensitivity = parseFloat($('set-sens').value);
  $('set-sens-val').textContent = save.settings.sensitivity.toFixed(1) + '×';
  persistSave();
});
function bindSeg(id, key) {
  for (const b of document.querySelectorAll('#' + id + ' button')) {
    b.onclick = () => {
      if (key === 'graphics') { benchCancel(); save.settings.gfxExplicit = true; } // explicit choice wins over device default + benchmark
      save.settings[key] = b.dataset.v;
      persistSave(); applySettings(); refreshSettings();
    };
  }
}
bindSeg('set-graphics', 'graphics');
bindSeg('set-camera', 'camera');
bindSeg('set-controls', 'controls');
bindSeg('set-hudscale', 'hudScale');
bindSeg('set-textsize', 'textSize');
bindSeg('set-particles', 'particles');
bindSeg('set-fpscap', 'fpsCap');
bindSeg('set-touchsize', 'touchSize');
bindSeg('set-speedunits', 'speedUnits');
bindSeg('set-weather', 'weatherMode'); // v1.7.0: Auto / Calm
bindSeg('set-language', 'language'); // Task G: English / Urdu (RTL)
// Phase D: resolution scale is numeric in the save (1 / 0.75 / 0.5).
for (const b of document.querySelectorAll('#set-resscale button')) {
  b.onclick = () => {
    save.settings.resScale = parseFloat(b.dataset.v);
    persistSave(); applySettings(); refreshSettings();
  };
}
// Phase D: boolean toggles — same pattern as the existing ones (flip,
// persist, apply, refresh). Shadows/bloom/fpsCounter/autoAccel/
// highContrast/subtitles are all real: see applyGraphics / applySettings.
for (const [id, key] of [['set-shadows', 'shadows'], ['set-bloom', 'bloomOn'], ['set-fpscounter', 'fpsCounter'], ['set-autoaccel', 'autoAccel'], ['set-highcontrast', 'highContrast'], ['set-subtitles', 'subtitles'], ['set-laneassist', 'laneAssist'], ['set-speedlimit', 'speedLimit'], ['set-headlights', 'headlights']]) {
  $(id).onclick = () => {
    save.settings[key] = !save.settings[key];
    persistSave(); applySettings(); refreshSettings();
  };
}
// Phase D: key rebinding — tap a binding to arm capture (the capture
// keydown handler at the top of the INPUT section does the rest).
for (const b of document.querySelectorAll('.keybind')) {
  b.onclick = () => {
    capturingAction = capturingAction === b.dataset.action ? null : b.dataset.action;
    refreshSettings();
  };
}
// Phase D: gamepad remapping — tap to arm capture; pollGamepad() assigns
// the next pressed button. Without a gamepad the button still arms, and
// the status line says so.
for (const b of document.querySelectorAll('.padbind')) {
  b.onclick = () => {
    padCapturing = padCapturing === b.dataset.action ? null : b.dataset.action;
    refreshSettings();
    if (padCapturing && !padConnected) showToast('No gamepad detected — connect one, then press a button.');
  };
}
// Phase D (Profile and Data): save export / import / full reset.
$('btn-export-save').onclick = () => {
  const blob = new Blob([exportSaveJSON()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'apex-cockpit-save.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  showToast('Save downloaded — keep it as a backup.');
};
$('btn-import-save').onclick = () => $('import-save-file').click();
$('import-save-file').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    const r = importSaveJSON(String(reader.result || ''));
    const note = $('import-note');
    if (r.ok) {
      applySettings(); refreshSettings(); refreshMenu();
      if (note) note.textContent = 'Save imported — your progress, cars and settings are now the imported ones.';
      showToast('Save imported.');
      const mig = takeMigrationUnlocks(); // Task D: imported lifetime coins may earn cars
      if (mig.length) { checkAchievements({ silent: true }); showUnlockCelebration(mig.map(id => carById(id)), { summary: true }); }
    } else {
      if (note) note.textContent = `Import failed: ${r.error} Your current save was not touched.`;
      showToast(`Import failed: ${r.error}`);
    }
  };
  reader.readAsText(f);
  e.target.value = '';
});
let fullResetArmed = false, fullResetTimer = 0;
$('btn-full-reset').onclick = () => {
  // Two-step confirm: the first tap arms (5 s window), the second wipes
  // every save key and reloads to the first-run screen.
  if (!fullResetArmed) {
    fullResetArmed = true;
    $('btn-full-reset').textContent = 'TAP AGAIN TO CONFIRM';
    clearTimeout(fullResetTimer);
    fullResetTimer = setTimeout(() => { fullResetArmed = false; const b = $('btn-full-reset'); if (b) b.textContent = 'RESET ALL DATA'; }, 5000);
    return;
  }
  fullResetArmed = false;
  wipeSaveKeys();
  suppressPersist(); // Phase D: beforeunload would re-persist the live save and undo the wipe
  location.reload();
};
$('btn-set-profile').onclick = () => setState('profile');
// Phase 4 (R-09): colour-blind mode is a boolean toggle like reduce-motion.
$('set-colorblind').onclick = () => {
  save.settings.colorblind = !save.settings.colorblind;
  persistSave(); applySettings(); refreshSettings();
};
$('set-motion').onclick = () => {
  save.settings.reduceMotion = !save.settings.reduceMotion;
  persistSave(); applySettings(); refreshSettings(); // applySettings syncs the body.reduce-motion class
};
// Redesign Phase F: adaptive quality toggle — a persisted setting like the
// others (same persist path via applySettings). Turning it off resets any
// runtime drop at once (see applyGraphics); turning it on starts sampling.
$('set-adaptive').onclick = () => {
  save.settings.adaptive = !save.settings.adaptive;
  persistSave(); applySettings(); refreshSettings();
};
// Phase D: mute is a persisted setting (DEFAULT_SETTINGS.muted) — it now
// has a row on the Settings screen too, not just the HUD button. Same
// value, same persist path, same applyVolumes() via applySettings().
function toggleMute() {
  muted = !muted;
  save.settings.muted = muted;
  persistSave(); applySettings(); refreshSettings();
  const mb = $('btn-mute');
  if (mb) mb.innerHTML = muted ? ICON_SOUND_OFF : ICON_SOUND_ON;
}
$('set-mute').onclick = () => toggleMute();
// UI click sound on every button (initialises audio on the first gesture).
document.addEventListener('click', e => {
  if (e.target.closest('button')) { initAudio(); clickSound(); }
});
$('btn-mute').onclick = () => toggleMute();
// Task F distortion guard: vertical FOV adapts to aspect so no screen
// shape stretches or crops the world. Ultrawide (>2.05) eases the
// vertical FOV down (the horizontal field would otherwise fisheye at
// the edges); portrait/narrow (<1.25) opens it up so the car and road
// stay framed in menus (driving itself is landscape-gated). The canvas
// itself is always exactly innerWidth x innerHeight at the clamped
// pixel ratio — renderer, composer and camera aspect move together.
function aspectAdjustedFov(base) {
  const a = innerWidth / Math.max(1, innerHeight);
  if (a < 1.25) return Math.min(80, base + (1.25 - a) * 20);
  if (a > 2.05) return Math.max(54, base - (a - 2.05) * 16);
  return base;
}
let lastDevicePixelRatio = devicePixelRatio;
let _resizeRaf = 0;
// v1.9.0 SINGLE resize path for window resize, orientationchange and
// visualViewport (mobile URL-bar show/hide): renderer, composer + bloom,
// driving camera, garage camera and the droplet lens all move together
// from the same measured size, so nothing stretches or crops. Bursts
// (rotation fires several events) coalesce into one rAF application.
function handleResize() {
  _resizeRaf = 0;
  const vv = window.visualViewport;
  const w = Math.max(1, Math.round((vv && vv.width) || innerWidth));
  const h = Math.max(1, Math.round((vv && vv.height) || innerHeight));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h); // resizes bloom + grade targets with the composer
  if (bloom.setSize) bloom.setSize(w, h);
  // Moving to a display with a different DPR (or browser zoom) re-applies
  // the clamped pixel ratio to renderer AND composer.
  if (devicePixelRatio !== lastDevicePixelRatio) {
    lastDevicePixelRatio = devicePixelRatio;
    applyGraphics();
  }
  // Windshield droplets + cockpit cluster lens cover any aspect.
  const da = Math.max(0.55, Math.min(1.7, (w / h) / 1.78));
  dropletPlane.scale.set(da, 1, 1);
  if (typeof markScrollable === 'function') markScrollable();
  // Phone rotated to landscape while the rotate gate is showing — the
  // pending drive starts automatically, no extra tap.
  if (G.state === 'rotate' && !isPortrait() && pendingDrive) {
    const fn = pendingDrive; pendingDrive = null; fn();
  }
  if (garageCamera) {
    garageCamera.aspect = w / h;
    if (G.state !== 'photo') garageCamera.fov = aspectAdjustedFov(50);
    garageCamera.updateProjectionMatrix();
    // Framing follows the aspect (rotate/resize in the showroom re-aims;
    // photo keeps the player's own zoom/framing).
    if (G.state === 'garage' || G.state === 'upgrades' || G.state === 'customise') reframeGarageCamera();
  }
}
function queueResize() { if (!_resizeRaf) _resizeRaf = requestAnimationFrame(handleResize); }
addEventListener('resize', queueResize);
addEventListener('orientationchange', queueResize);
if (window.visualViewport) visualViewport.addEventListener('resize', queueResize);

// ================= MAIN LOOP =================
const clock = new THREE.Clock();
const _steerQ = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);
let autoGas = false, trafficTimer = 0;
const _trafficAhead = []; // reused traffic pre-pass scratch (no per-frame alloc)
const _autoBlocked = new Set(); // reused autopilot scratch

function autoDrive(dt) {
  // Gentle autopilot for screenshots / demo: hold speed, dodge traffic, chase coins.
  autoGas = true;
  let targetLane = G.x;
  const blocked = _autoBlocked; blocked.clear();
  for (const t of trafficPool) if (t.active && t.z < -8 && t.z > -70) blocked.add(Math.round(t.group.position.x));
  let bestLane = LANES[0], bestScore = -1e9;
  for (const lx of LANES) {
    let sc = -Math.abs(lx - G.x) * 0.4;
    if (blocked.has(Math.round(lx))) sc -= 10;
    for (const c of coins) if (c.active && c.z < -10 && c.z > -80 && Math.abs(c.mesh.position.x - lx) < 1.5) sc += 3;
    if (sc > bestScore) { bestScore = sc; bestLane = lx; }
  }
  targetLane = bestLane;
  const want = THREE.MathUtils.clamp((targetLane - G.x) * 0.55, -1, 1);
  G.steer += (want - G.steer) * Math.min(1, dt * 3);
}

function update(dt) {
  G.time += dt;
  const playing = G.state === 'playing';
  // Weather Director: distance-scheduled phases (warning/ramps/active/
  // cooldown). Runs before physics so grip + braking see this frame.
  if (playing) updateWeatherDirector(dt);
  // --- current surface under the car (drives grip this frame)
  const surf = currentSurface();
  G.surface = surf.kind;
  G.surfaceFactor = surfaceFactor(surf);
  // Task C: hill state under the car. gradeAccel = g*sin(slope) scaled
  // to 0.8 for a felt-but-kid-friendly pull (max ~1.0 m/s^2 on the
  // steepest desert face vs ~6 m/s^2 engine accel): uphill slows you,
  // downhill speeds you up, and it composes with braking/coasting
  // exactly like real gravity — including on top of the Weather
  // Director brakeFactor (heavy-snow fog x0.55 still applies).
  G.roadY = roadHeightAtS(hillDist);
  G.slope = roadSlopeAtS(hillDist);
  G.gradeAccel = playing ? -7.85 * G.slope / Math.sqrt(1 + G.slope * G.slope) : 0;
  // --- input -> speed / steering
  const gas = playing && (keyDown('gas') || input.gas || autoGas || save.settings.autoAccel);
  const brake = playing && (keyDown('brake') || input.brake);
  let steerTarget = 0;
  let assistActive = false; // Phase F: lane assist counts as steering input for the m24 lerp
  if (playing) {
    if (keyDown('left')) steerTarget -= 1;
    if (keyDown('right')) steerTarget += 1;
    if (input.wheelActive) steerTarget = input.steer;
    if (steerBtnVal !== 0) steerTarget = steerBtnVal;
    steerTarget = THREE.MathUtils.clamp(steerTarget * save.settings.sensitivity, -1, 1);
    // Phase F: lane assist (Settings > Gameplay, or on with Easy Mode) —
    // a gentle nudge toward the nearest lane centre when the player is
    // not actively steering. It never overrides a real steering input.
    // (Bug fix: the m24 "one lerp" below steers toward 0 whenever there is
    // no input — so the assist's steerTarget was computed and then ignored.
    // assistActive is now part of the lerp decision, so the car actually
    // steers toward the lane centre while the assist is on.)
    assistActive = (save.settings.laneAssist || save.settings.easyMode) && !keyDown('left') && !keyDown('right') && steerBtnVal === 0 && !input.wheelActive;
    if (assistActive) {
      let centre = LANES[0];
      for (let i = 1; i < LANES.length; i++) if (Math.abs(LANES[i] - G.x) < Math.abs(centre - G.x)) centre = LANES[i];
      steerTarget = THREE.MathUtils.clamp(steerTarget + THREE.MathUtils.clamp((centre - G.x) * 0.5, -0.4, 0.4), -1, 1);
    }
  }
  // Audit m24: ONE lerp per frame. Before, a released wheel got two lerps
  // toward 0 in the same frame (the steerTarget lerp at rate 5, which is
  // already 0 with no input, PLUS a second recentre lerp at rate 4), so it
  // re-centred ~2x as fast as intended — and a held touch steer button got
  // pulled toward 0 by the second lerp at the same time. Now: steering
  // input lerps toward the target at rate 5, no input lerps toward 0 once
  // at rate 4.
  const noSteerInput = !input.wheelActive && steerBtnVal === 0 && !keyDown('left') && !keyDown('right') && !assistActive && !(AUTO && playing);
  if (AUTO && playing) autoDrive(dt);
  else if (noSteerInput) G.steer += (0 - G.steer) * Math.min(1, dt * 4 * stats.handling);
  else G.steer += (steerTarget - G.steer) * Math.min(1, dt * 5 * stats.handling);
  // Physics come from the selected car's effective stats (data/cars.js + upgrades),
  // scaled by the surface under the car (asphalt 1.0, sand 0.65, ice 0.4, dirt 0.72
  // — blended with the car's offroad stat, see surfaceFactor()).
  // Audit m13: the effective top speed scales with surface grip —
  // topMsEff = topMs * (0.5 + 0.5 * surfaceFactor), so on full-grip
  // asphalt the top speed is unchanged, while ice (Pocket Rocket factor 0.565)
  // caps at ~129 km/h instead of the asphalt 165. The 0.5 floor keeps a
  // loose surface drivable instead of crawling, and the accel taper below
  // uses the same effective top so the car actually approaches it.
  // Phase F: boost pads kick top speed +15% while active; the speed
  // limit (Settings > Gameplay, or on with Easy Mode) caps it at 72%.
  // Task C: downhill raises the effective top speed (up to ~+11% on
  // the steepest face) so gravity can actually push you past it;
  // uphill the grade term below bleeds speed instead.
  const topMsEff = stats.topMs * (0.5 + 0.5 * G.surfaceFactor) * (NITRO.active > 0 ? 1.28 : 1) * (BOOST.active > 0 ? 1.15 : 1) * ((save.settings.speedLimit || save.settings.easyMode) ? 0.72 : 1) * (1 + Math.max(0, -G.slope) * 0.85);
  if (brake && G.kmh > 30) TUT._braked = true;
  // Nitro timers (R-14): 2.5 s burst, then 5 s cooldown; charge fills from near-misses.
  if (NITRO.active > 0) { NITRO.active -= dt; if (NITRO.active <= 0) { NITRO.active = 0; document.body.classList.remove('nitro-on'); refreshNitroHud(); } }
  if (NITRO.cooldown > 0) { NITRO.cooldown -= dt; if (NITRO.cooldown <= 0) { NITRO.cooldown = 0; refreshNitroHud(); } }
  if (BOOST.active > 0) BOOST.active -= dt;
  // Power-up timers (R-15)
  for (let i = 0; i < PU_KEYS.length; i++) { const k = PU_KEYS[i]; if (PU[k] > 0) { PU[k] -= dt; if (PU[k] <= 0) { PU[k] = 0; refreshPowerupHud(); } } }
  if (playing) playMinutesAcc += dt / 60;
  // Ghost recording (R-34): sample player x every 0.5 s of distance.
  if (playing) { ghostSampleT += dt; if (ghostSampleT > 0.5) { ghostSampleT = 0; ghostPath.push(+G.x.toFixed(2)); } }
  const accel = gas ? stats.accel * stats.grip * G.surfaceFactor * Math.max(0.25, 1 - G.speedMs / topMsEff) : 0;
  // Audit m12: the grip stat (tires/suspension upgrades) now also scales
  // braking and lateral grip — before, it only scaled acceleration, so a
  // tire upgrade never shortened a stop or held the road better. The
  // (0.5 + 0.5 * grip) / (0.7 + 0.3 * grip) blends keep grip 1.00 cars
  // exactly unchanged (factor 1.0) and give a Lv 5 tire car ~+10% braking
  // and ~+6% lateral response.
  // Weather braking: heavy snow (director brakeFactor 0.55 at full
  // intensity) and ice patches stop much slower — brake early! Free
  // Drive never weakens braking.
  const wxBrake = G.mode === 'freedrive' ? 1
    : Math.min(weatherDirector.brakeFactor(), surf.kind === 'ice' ? 0.55 : 1);
  const decel = brake ? stats.braking * (0.5 + 0.5 * G.surfaceFactor) * (0.5 + 0.5 * stats.grip) * wxBrake : (gas ? 0 : 0.9 + G.speedMs * 0.012);
  G.speedMs = Math.max(0, Math.min(topMsEff, G.speedMs + (accel - decel + G.gradeAccel) * dt)); // no rollback at standstill: clamp holds 0
  G.kmh = G.speedMs * 3.6;
  // Phase F: gear shifts (1..6 across this car's top speed) — an upshift plays
  // the gear-shift sound. Drift: handbrake + speed + steering. While
  // drifting the score grows with speed and the car slides wide; letting
  // go banks it (50 pts = 1 coin).
  if (playing) {
    const gear = gearForKmh(G.kmh, stats.topKmh); // v1.7.0: per-car gear bands, shared with the tachometer
    if (gear > G.gear && G.kmh > 10) gearShiftSound();
    G.gear = gear;
  }
  // lateral movement (faster steering at speed, scaled by the car's handling
  // and by surface grip — ice and sand slide wide)
  const latSpeed = 8.2 * stats.handling * (0.6 + 0.4 * G.surfaceFactor) * (0.7 + 0.3 * stats.grip) * THREE.MathUtils.clamp(G.speedMs / 12, 0, 1);
  G.x = THREE.MathUtils.clamp(G.x + G.steer * latSpeed * dt, -4.6, 4.6);
  // Sandstorm crosswind: gentle sideways push, capped at 0.15 lane
  // widths/sec (lane = 3.5 m) at full intensity; off in Free Drive.
  if (playing && weatherDirector.crosswindLanePerSec() !== 0) {
    G.x = THREE.MathUtils.clamp(G.x + weatherDirector.crosswindLanePerSec() * 3.5 * dt, -4.6, 4.6);
  }
  // v1.11 P5 road interaction: tyre spray / dust / snow roost / drift
  // smoke from the rear tyres, styled per surface (js/effects.js roost
  // pool — normal blending, growing/fading puffs, treadmill-scrolled,
  // killed before the camera). Rate scales with speed, steering and
  // sliding; preset + particles setting + Reduce Motion + Calm cap it.
  // A sandstorm emits NOTHING new — the storm look is untouched.
  if (playing && save.settings.particles !== 'off' && weatherDirector.type !== 'sandstorm' && G.speedMs > 6) {
    const kind = surf.kind;
    const wet = roadWetIntensity;
    const slide = DRIFT.active ? 1 : Math.min(1, Math.abs(G.steer) * 0.8 + (brake ? 0.35 : 0));
    const spd = Math.min(1, (G.speedMs - 6) / 26); // 0 at ~22 km/h, full ~115 km/h
    let style = null, rate = 0;
    if (wet > 0.12 || kind === 'wet') { // rain spray: fine, ballistic, pale
      style = { color: 0xaec6d8, size: 0.34, alpha: 0.5, life: 0.62, vy: 1.7, vz: 2.2, grav: 6.5, drag: 0.55, grow: 2.2 };
      rate = (26 + 70 * spd) * Math.max(wet, 0.35) * (0.65 + 0.6 * slide);
    } else if (kind === 'sand' || kind === 'desertroad') { // desert dust: big, buoyant
      const loose = kind === 'sand';
      style = { color: loose ? 0xd9a86c : 0xc9a06a, size: 0.85, alpha: loose ? 0.34 : 0.2, life: 1.5, vy: 1.15, vz: 1.2, grav: -0.55, drag: 0.8, grow: 2.6 };
      rate = (loose ? 30 + 55 * spd : 7 + 20 * spd) * (0.55 + 0.8 * slide);
    } else if (kind === 'dirt' || (kind === 'forestroad' && Math.abs(G.x) > 3.6)) { // dirt / forest edge
      const loose = kind === 'dirt';
      style = { color: 0x8a6a42, size: 0.7, alpha: loose ? 0.36 : 0.22, life: 1.25, vy: 1.3, vz: 1.4, grav: -0.2, drag: 0.85, grow: 2.4 };
      rate = (loose ? 26 + 48 * spd : 9 + 18 * spd) * (0.55 + 0.8 * slide);
    } else if (kind === 'ice' || kind === 'packedSnow' || kind === 'snowroad') { // snow roost
      const loose = kind !== 'snowroad';
      style = { color: 0xeef4fb, size: 0.62, alpha: loose ? 0.55 : 0.34, life: 0.95, vy: 2.1, vz: 2.4, grav: 4.2, drag: 0.7, grow: 2.3 };
      rate = (loose ? 30 + 58 * spd : 10 + 26 * spd) * (0.5 + 0.9 * slide);
    } else if (DRIFT.active) { // asphalt drift smoke
      style = { color: 0x9aa0a8, size: 0.8, alpha: 0.4, life: 1.3, vy: 1.5, vz: 1.6, grav: -0.7, drag: 0.85, grow: 2.8 };
      rate = 34 + 44 * spd;
    }
    if (style && rate > 0) {
      const q = effectiveQuality();
      rate *= q === 'low' ? 0.5 : q === 'medium' ? 0.75 : q === 'ultra' ? 1.12 : 1; // Low still reads, capped
      if (save.settings.particles === 'low') rate *= 0.5;
      if (save.settings.reduceMotion) rate *= 0.45;
      if (save.settings.weatherMode === 'calm') rate *= 0.7;
      roostAcc += rate * dt;
      while (roostAcc >= 1) {
        roostAcc -= 1;
        roostSide = -roostSide;
        emitRoost(G.x + roostSide * 0.8, G.roadY + 0.14, 1.9,
          { ...style, vx: roostSide * (0.55 + slide * 1.5) - G.steer * 1.6, vxSpread: 0.8 });
      }
    } else roostAcc = 0;
  } else roostAcc = 0;
  if (playing) {
    const drifting = handbrakeHeld() && G.kmh > 50 && Math.abs(G.steer) > 0.35;
    if (drifting) {
      if (!DRIFT.active) { DRIFT.active = true; refreshDriftHud(); }
      DRIFT.score += G.kmh * dt * 0.6;
      G.x = THREE.MathUtils.clamp(G.x + G.steer * latSpeed * dt * 0.25, -4.6, 4.6); // slide wide
      if (Math.floor(DRIFT.score) % 25 === 0) refreshDriftHud();
    } else if (DRIFT.active) { DRIFT.active = false; bankDrift(); }
  }
  // Audit m14: distance/score FREEZE the moment the run is no longer
  // playing. update() keeps running in gameover/result states while the
  // car coasts to a stop, and the old code kept accruing distance (and
  // drifting the live score) after gameOver() had already banked and
  // displayed the run — coast metres were never counted, they just drifted.
  // Freezing here (rather than counting the coast) keeps the game-over
  // display, the banked coins and the live score all showing the same run.
  if (playing) {
    G.distance += G.speedMs * dt;
    G.score = Math.floor(G.distance) + G.coins * 10; // C6: near-miss bonuses are
    // wallet coins now (see below), so they already flow into the score via
    // G.coins — adding nearTotal on top would count them twice.
  }
  if (playing) {
    G.runTime += dt;
    if (G.mode === 'checkpoint') G.timeLeft -= dt; // Phase F: the Rush clock
    // Phase F: replay ring buffer — one sample every 0.25 s, last 20 = 5 s.
    replaySampleT += dt;
    if (replaySampleT >= 0.25) { replaySampleT = 0; REPLAY_BUF.push({ t: G.runTime, dist: G.distance, kmh: G.kmh, x: G.x }); if (REPLAY_BUF.length > 20) REPLAY_BUF.shift(); }
    save.stats.topSpeed = Math.max(save.stats.topSpeed || 0, G.kmh);
    if (G.invuln > 0) G.invuln -= dt;
    // metres actually driven on a loose surface (only while on the patch)
    if (surf.kind === 'sand' || surf.kind === 'ice' || surf.kind === 'dirt') G.looseDist += G.speedMs * dt;
    // speed missions: hold >= target continuously (resets the moment you drop below)
    if (G.mode === 'mission' && G.mission && G.mission.type === 'speed') {
      if (G.kmh >= G.mission.target) G.speedHold += dt; else G.speedHold = 0;
    }
    // C7: distance coins — 1 wallet coin per 100 m driven in the run,
    // credited live to the run coins (banked with them at run end, like
    // pickups). G.distCoins is the count already credited this run, so a
    // frame never pays twice and pausing pays nothing extra.
    const dc = Math.floor(G.distance / 100);
    if (dc > G.distCoins) {
      const add = dc - G.distCoins;
      G.distCoins = dc;
      earnRunCoins(add); // Task D: distance coins count toward car unlocks
      // m6: no live bestRunCoins update here — recordRunEnd() owns it.
    }
  }
  if (G.comboTimer > 0) { G.comboTimer -= dt; if (G.comboTimer <= 0) { G.combo = 1; refreshComboHud(); } }
  if (playing && tutorialStep >= 0 && tutorialStep < TUT_STEPS.length && TUT_STEPS[tutorialStep].check()) advanceTutorial();

  // --- treadmill: world scrolls toward +Z (hillDist with it, Task C)
  const dz = G.speedMs * dt;
  hillDist += dz;
  // Refresh after the move so car/camera/blob sit exactly on the road
  // this frame (physics above used the pre-move slope, one frame old).
  G.roadY = roadHeightAtS(hillDist);
  G.slope = roadSlopeAtS(hillDist);
  for (const seg of segments) {
    seg.position.z += dz;
    if (seg.position.z > 60) { seg.position.z -= WORLD_LEN; populateSegment(seg, true); }
  }
  updateSegmentVisibility(); // Task F fog-distance culling
  syncCityInstances(); // Task F instanced palms/lamps follow segments
  syncContactShadows(); // v1.11 one instanced contact-AO layer follows segments/traffic
  // Task F skid marks: drift, hard braking with steering, or sliding
  // on ice/wet at speed. Strength scales the ribbon alpha.
  const skidOn = playing && G.kmh > 35 && weatherDirector.type !== 'sandstorm' &&
    (DRIFT.active || (brake && Math.abs(G.steer) > 0.45) ||
     (brake && (surf.kind === 'ice' || surf.kind === 'packedSnow' || surf.kind === 'wet')) ||
     ((surf.kind === 'sand' || surf.kind === 'dirt' || surf.kind === 'ice') && Math.abs(G.steer) > 0.55));
  updateSkids(dt, dz, skidOn, DRIFT.active ? 1 : 0.7, surf.kind);
  // v1.11 P5 rain read: splash rings + puddles follow wetness, capped
  // by preset and the particles setting; calm/reduce-motion soften.
  {
    const q = effectiveQuality();
    let splashRate = roadWetIntensity > 0.12 && save.settings.particles !== 'off'
      ? 46 * roadWetIntensity * (q === 'low' ? 0.35 : q === 'medium' ? 0.7 : 1) : 0;
    if (save.settings.particles === 'low') splashRate *= 0.5;
    if (save.settings.reduceMotion || save.settings.weatherMode === 'calm') splashRate *= 0.6;
    updateSplashes(dt, dz, playing ? splashRate : 0);
    updatePuddles(dt, dz, save.settings.particles === 'off' ? 0 : roadWetIntensity);
  }
  // --- coins (only move/collect while driving)
  coinSpawnDist -= G.speedMs * dt;
  if (playing && coinSpawnDist <= 0) { spawnCoinPattern(-320); coinSpawnDist = G.mode === 'coinrush' ? rnd(14, 24) : rnd(24, 40); }
  for (const c of coins) {
    if (!c.active) continue;
    if (playing) c.mesh.position.z += dz;
    c.mesh.position.y = roadHeightAtZ(c.mesh.position.z) + 0.55 + (c.arcY || 0); // Task C + Task H coin arcs
    c.mesh.rotation.y += dt * 4;
    if (playing && PU.magnet > 0 && Math.abs(c.mesh.position.z) < 9 && Math.abs(c.mesh.position.x - G.x) < 9) {
      // Coin Magnet (R-15): coins home to the car at range. The pull must
      // beat the treadmill (dz) or a coin just hovers ahead of the car.
      c.mesh.position.z -= dz;
      c.mesh.position.x += (G.x - c.mesh.position.x) * Math.min(1, dt * 10);
      c.mesh.position.z += (0 - c.mesh.position.z) * Math.min(1, dt * 10);
    }
    if (playing && Math.abs(c.mesh.position.z) < 2.2 && Math.abs(c.mesh.position.x - G.x) < 1.3) {
      c.active = false; c.mesh.visible = false;
      const val = (PU.x2 > 0 ? 8 : 4) * G.coinMul; // Phase F: Coin Rush doubles pickups
      G.coinsPicked += 1; // C5: missions count PICKUPS, not coin value
      earnRunCoins(val); // Task D: pickups count toward car unlocks
      nitroFill(2);
      if (tutorialStep === 3) advanceTutorial();
      // m6: bestRunCoins is NOT updated live here — recordRunEnd() is the
      // sole writer, snapshotting G.coins at run end. A live update would
      // let a failed run's lost coins inflate the best even after the
      // fail path zeroes G.coins before recordRunEnd().
      blip(880 * (PU.x2 > 0 ? 1.2 : 1), 1320, 0.12); popup(`+${val}`, true);
      burstAt(G.x, G.roadY + 0.7, 0, 0xffc93c, 14); vibrate(10); // R-39: coin burst + haptic tick
    } else if (c.mesh.position.z > 20) { c.active = false; c.mesh.visible = false; }
  }
  syncCoins(); // Task F instanced coins
  // --- power-ups (R-15): spawn ahead, collect on touch, show timer in HUD ---
  powerupSpawnDist -= G.speedMs * dt;
  if (playing && powerupSpawnDist <= 0) { spawnPowerup(-300); powerupSpawnDist = rnd(180, 320); }
  for (const pu of powerups) {
    if (!pu.active) continue;
    if (playing) pu.mesh.position.z += dz;
    pu.mesh.position.y = roadHeightAtZ(pu.mesh.position.z) + 0.8; // Task C
    pu.mesh.rotation.y += dt * 3;
    if (playing && Math.abs(pu.mesh.position.z) < 2.2 && Math.abs(pu.mesh.position.x - G.x) < 1.4) {
      pu.active = false; pu.mesh.visible = false;
      burstAt(pu.mesh.position.x, G.roadY + 0.9, 0, PU_DEFS[pu.type] ? parseInt(PU_DEFS[pu.type].color.slice(1), 16) : 0xffffff, 16);
      givePowerup(pu.type);
    } else if (pu.mesh.position.z > 20) { pu.active = false; pu.mesh.visible = false; }
  }
  // --- Phase F: boost pads + bonus gates (spawn ahead, collect on touch) ---
  padSpawnDist -= G.speedMs * dt;
  if (playing && padSpawnDist <= 0) { spawnBoostPad(-300); padSpawnDist = rnd(320, 420); }
  gateSpawnDist -= G.speedMs * dt;
  if (playing && gateSpawnDist <= 0) { spawnBonusGate(-300); gateSpawnDist = rnd(450, 600); }
  for (const pd of boostPads) {
    if (!pd.active) continue;
    if (playing) pd.mesh.position.z += dz;
    pd.mesh.position.y = roadHeightAtZ(pd.mesh.position.z) + 0.05; // Task C: lie on the slope
    pd.mesh.rotation.x = -Math.PI / 2 + Math.atan(roadSlopeAtZ(pd.mesh.position.z));
    if (playing && Math.abs(pd.mesh.position.z) < 2.5 && Math.abs(pd.mesh.position.x - G.x) < 1.6) {
      pd.active = false; pd.mesh.visible = false;
      BOOST.active = 2; G.speedMs = Math.min(G.speedMs + 6, stats.topMs * 1.15);
      G.padsHit++; popup('BOOST!', true); blip(420, 950, 0.3, 'triangle', 0.07); burstAt(G.x, G.roadY + 0.7, 0, 0x35d0ff, 14); // v1.9.1 soft boost
    } else if (pd.mesh.position.z > 20) { pd.active = false; pd.mesh.visible = false; }
  }
  for (const gt of bonusGates) {
    if (!gt.active) continue;
    if (playing) gt.mesh.position.z += dz;
    gt.mesh.position.y = roadHeightAtZ(gt.mesh.position.z); // Task C
    gt.mesh.rotation.x = Math.atan(roadSlopeAtZ(gt.mesh.position.z));
    if (playing && Math.abs(gt.mesh.position.z) < 2.5 && Math.abs(gt.mesh.position.x - G.x) < 1.6) {
      gt.active = false; gt.mesh.visible = false;
      G.gatesHit++;
      earnRunCoins(25); // Task D: bonus gates count toward car unlocks
      popup('+25 BONUS GATE!', true); blip(900, 1800, 0.2); burstAt(G.x, G.roadY + 0.9, 0, 0xffc400, 16);
    } else if (gt.mesh.position.z > 20) { gt.active = false; gt.mesh.visible = false; }
  }
  // --- v1.9.0 World Director: distance-scheduled, warned, arbitrated
  // against weather/invulnerability/tutorial/free-lane. Replaces the old
  // Math.random event timer. Actors treadmill inside updateWorldActors.
  if (playing) updateWorldDirector(dt, dz);
  else if (dz > 0) updateWorldActors(dt, dz); // lingering actors finish passing on coast
  updateExtras(dt, dz, playing, brake); // Task H pooled extras + tracking
  updateDayNight(); // Task H distance day/night cycle (holds/events win)
  // Phase 6 (R-42): gradual day/night — the value lerps toward its target,
  // so a sunset or a sandstorm dim never snaps the visibility.
  if (todCurrent !== todTarget) {
    todCurrent += THREE.MathUtils.clamp(todTarget - todCurrent, -dt * 0.3, dt * 0.3);
    applyTimeOfDay(todCurrent);
  }
  if (playing) applyWeatherVisuals(0); // weather fog/light wins over tod
  updateFireflies();
  // --- traffic (frozen on the menu street shot; sparse in Free Drive)
  trafficTimer -= dt;
  if (trafficTimer <= 0 && playing && !NO_TRAFFIC) {
    // Phase F: Convoy Dodge is heavy traffic (7 max, fast spawns), Coin
    // Rush is tighter (6 max); both keep the spawn fairness guard.
    let maxTraffic = G.mode === 'freedrive' ? 3 : G.mode === 'convoy' ? 7 : G.mode === 'coinrush' ? 6 : 5;
    // v1.9.0 stages 4-5 add ONE car only where the free-lane spawn guard
    // keeps it fair (never Free Drive/mission/time-trial/checkpoint, and
    // Convoy is already at the pool-safe ceiling).
    if (currentDifficulty && currentDifficulty.stage >= 4
        && (G.mode === 'endless' || G.mode === 'daily' || G.mode === 'coinrush')) maxTraffic += 1;
    let active = 0; for (const t of trafficPool) if (t.active) active++; // no filter alloc in the spawn tick
    if (active < maxTraffic) spawnTraffic(rnd(-340, -300));
    const baseTimer = G.mode === 'freedrive' ? rnd(2.0, 3.5) : G.mode === 'convoy' ? rnd(0.7, 1.4) : G.mode === 'coinrush' ? rnd(0.8, 1.6) : rnd(0.9, 2.0);
    // v1.9.0: interval SHORTENS with stage (trafficIntervalMul < 1). The
    // old factor lengthened it with distance — difficulty ran backwards.
    trafficTimer = baseTimer * (save.settings.easyMode ? 1.5 : 1)
      * (currentDifficulty ? currentDifficulty.trafficIntervalMul : 1);
  }
  // Audit m30: same-lane following — a traffic car must never catch up
  // and pass through the car ahead in its lane. Before the pre-pass, a
  // faster car (up to 95 km/h) closed on a slower one (45 km/h) at ~4.8 m/s
  // until they overlapped. Now each car's EFFECTIVE speed is capped at the
  // effective speed of the nearest car ahead in the same lane once the gap
  // closes to 35 m, so the gap stops shrinking (it never reaches the 30 m
  // spawn-separation floor). Computed front-to-back so a whole platoon
  // chains correctly; the nominal speedKmh is untouched, so a car resumes
  // its own speed as soon as the car ahead is gone (despawned past the
  // player or in another lane). No despawn/pop-in, no crash, no stop.
  {
    // v1.9.0: reused scratch array (was filter()+sort alloc every frame).
    const aheadFirst = _trafficAhead; aheadFirst.length = 0;
    for (const t of trafficPool) if (t.active) aheadFirst.push(t);
    aheadFirst.sort((a, b) => a.z - b.z);
    // Phase F fairness (run-7 bot: pace-car hole): the difficulty ramp /
    // Easy / slow-mo multipliers used to be applied in the movement loop
    // AFTER this pre-pass, but pace cars skip the ramp — so a car capped
    // at a pace car's 55 km/h ran at 55 x 1.25 = 68.75 while the pace car
    // stayed at 55, closing 3.8 m/s until three lanes shared one slice.
    // _effSpeed is now the FINAL speed (multipliers folded in here), so a
    // capped car can never outrun the obstacle it follows.
    const rampAll = Math.min(1.25, currentDifficulty ? currentDifficulty.trafficSpeedMul : 1); // v1.9.0 stage speed, hard cap 1.25
    const slowAll = (save.settings.easyMode ? 0.8 : 1) * (PU.slowmo > 0 ? 0.5 : 1);
    // Phase F fairness (round 5, bot dumps 2026-12-03): the wall is a
    // parked pair sweeping past a CENTRE-lane car. A parked car approaches
    // the player at the player's speed — faster than any traffic car — so
    // it closes on a centre car ahead of it at the car's own road speed
    // and the slice reads all 3 lanes for ~1 s (dump: centre truck /
    // tuktuk / bike + parked cars at x +/-4.9). The old fix (cap ANY car
    // within 20 m behind a parked car to 0) worked for fairness but froze
    // side-lane traffic too (P6-25: Easy traffic read 10.1 km/h). The
    // precise fix: freeze ONLY centre-lane cars (|x| < 1) the moment a
    // parked car gets within 20 m behind them (eff 0 = the car approaches
    // at exactly the player's speed, so the gap is pinned and the pair
    // can never reach the car's z). A side-lane car shares its lane with
    // the parked car on its side, so it occupies no new lane and is never
    // frozen — P6-25's side-lane sedan keeps driving. City only: parked
    // cars are invisible but still positioned on other maps.
    // NOTE: parked cars are deliberately NOT in the traffic-vs-traffic
    // caps above — only this lane-selective freeze touches them.
    for (const t of aheadFirst) {
      let eff = t._pace ? t.speedKmh : t.speedKmh * rampAll * slowAll;
      for (const o of aheadFirst) {
        if (o === t || o.z >= t.z) continue; // o is ahead (smaller z = further down the road)
        if (Math.abs(o.group.position.x - t.group.position.x) < 1 && t.z - o.z < 35 && o._effSpeed < eff) eff = o._effSpeed;
        else if (Math.abs(o.group.position.x - t.group.position.x) >= 1 && t.z - o.z < 20 && o._effSpeed < eff) eff = o._effSpeed;
      }
      if (currentMap.id === 'city' && Math.abs(t.group.position.x) < 1) {
        for (const m of parkedCars) {
          const pz = (m.parent ? m.parent.position.z : 0) + m.position.z;
          if (pz < t.z && t.z - pz < 20) { eff = 0; break; }
        }
      }
      t._effSpeed = eff;
    }
  }
  // v1.8 Phase 3: police/ambulance light bars alternate (steady under
  // reduceMotion). Shared template materials — value writes only.
  {
    const phase = save.settings.reduceMotion ? -1 : Math.floor(G.time * 2.2) % 2;
    for (const m of trafficBlinkMats.red) m.color.setHex(0xff2a22).multiplyScalar(phase === 0 ? 1.7 : phase === 1 ? 0.5 : 1.1);
    for (const m of trafficBlinkMats.blue) m.color.setHex(0x2a6bff).multiplyScalar(phase === 1 ? 1.7 : phase === 0 ? 0.5 : 1.1);
  }
  for (const t of trafficPool) {
    if (!t.active) continue;
    if (G.state === 'menu') continue;
    const prevZ = t.z;
    // _effSpeed is already the final speed (ramp / Easy / slow-mo folded
    // into the pre-pass, so the following caps compare final speeds —
    // see the pace-car hole note above). Pace cars keep their own speed.
    const effSpeedKmh = t._effSpeed ?? t.speedKmh;
    t.z += (G.speedMs - effSpeedKmh / 3.6) * dt;
    t.group.position.z = t.z;
    t.group.position.y = roadHeightAtZ(t.z); // Task C: traffic rides the hills
    t.group.rotation.x = Math.atan(roadSlopeAtZ(t.z)) * 0.92;
    for (const w of t.wheels) w.rotation.x += (effSpeedKmh / 3.6 / (t.wheelRadius || 0.32)) * dt; // Audit m25: actual wheel radius
    // v1.11 Phase 4: brake lamps brighten when the following cap slows
    // this vehicle below its own speed (or freezes it); detail trim is
    // distance-LOD'd so far traffic costs no extra call on Low.
    if (t.brakeMat) {
      const braking = effSpeedKmh < t.speedKmh * 0.9 ? 1 : 0;
      t._brakeLevel += (braking - t._brakeLevel) * Math.min(1, dt * 10);
      const idle = todCurrent < 0.55 ? 0.95 : 0.72;
      t.brakeMat.color.setScalar(idle + 1.25 * t._brakeLevel); // bright but stays red (no orange clip)
    }
    if (t._detail) t._detail.visible = Math.abs(t.z) < 90;
    // Task H plough snow spray off the blade (pooled bursts; off on Low).
    if (playing && t._type === 'snowplough' && !extrasLow() && save.settings.particles !== 'off' && Math.random() < dt * 7) {
      burstAt(t.group.position.x + 1.7, t.group.position.y + 0.45, t.z - t.halfLen, 0xe8f2fa, 2);
    }
    const dx = t.group.position.x - G.x;
    if (playing && prevZ < 0 && t.z >= 0) {
      const gap = Math.abs(dx);
      // Audit m1: the near-miss band must start STRICTLY above this
      // vehicle's collision threshold (player half-width + traffic
      // half-width) — the old fixed 1.35 m floor sat below the 1.40 m
      // collision line, so a pass at gap 1.35–1.40 m awarded +25 AND crashed.
      const latThresh = currentCar.width / 2 + t.halfWidth;
      if (gap > latThresh && gap < 2.5 && G.kmh > 60) {
        const bonus = 25 * G.combo;
        nitroFill(25);
        // C6: the near-miss bonus is wallet coins (25 x combo), not score
        // only. nearTotal is kept as a lifetime tally for the breakdown;
        // it is NOT added to the score (score already includes G.coins x10).
        earnRunCoins(bonus); // Task D: near-miss coins count toward car unlocks
        G.nearTotal += bonus; G.nearMisses++; G.combo = Math.min(5, G.combo + 1); G.comboTimer = 4;
        // Phase E: best combo is a live lifetime stat (profile screen) —
        // track it the moment the combo grows, not at run end (by then the
        // combo timer may already have decayed it back to x1).
        save.stats.bestCombo = Math.max(save.stats.bestCombo || 0, G.combo);
        // m6: no live bestRunCoins update here — recordRunEnd() owns it.
        save.stats.totalNearMisses = (save.stats.totalNearMisses || 0) + 1;
        popup(`+${bonus} NEAR MISS x${bonus / 25}!`); blip(300 * (1 + G.combo * 0.12), 760 * (1 + G.combo * 0.12), 0.25, 'triangle', 0.06); whoosh(); // v1.9.1 soft vibrate(30);
        showCaption(`Near miss! +${bonus} coins.`);
        if (tutorialStep === 4) advanceTutorial();
        refreshComboHud();
      }
    }
    // Audit C2: collision box from each traffic vehicle's ACTUAL scaled
    // dimensions — the old fixed 1.6 m half-length + 0.35 m lateral margin
    // was ~0.55 m too small on both axes, so cars visibly interpenetrated
    // before a crash registered.
    if (playing && G.invuln <= 0 && Math.abs(t.z) < currentCar.length / 2 + t.halfLen && Math.abs(dx) < currentCar.width / 2 + t.halfWidth) {
      const crash = handleCrash();
      if (crash === 'ghost') { /* Ghost passes through traffic (R-15) */ }
      else if (crash === 'absorbed') { t.active = false; t.group.visible = false; }
      else if (G.mode === 'freedrive') {
        // Free Drive: a bump just slows you down and costs a few run coins — never ends the run.
        if (G.invuln <= 0) {
          G.speedMs = Math.min(G.speedMs, 8.3); G.kmh = G.speedMs * 3.6;
          const lost = Math.min(5, G.coins); G.coins -= lost;
          popup(lost > 0 ? `BUMP! -${lost} coins` : 'BUMP!', true); crashSound();
          showCaption('Bump — traffic hit!');
          G.invuln = 2; t.active = false; t.group.visible = false;
        }
      } else if (G.mode === 'mission') { missionFailed('You crashed into traffic.'); return; }
      else if (G.mode === 'timetrial') { timeTrialFailed('You crashed into traffic.'); return; }
      else { gameOver(); return; }
    }
    if (t.z > 30) { t.active = false; t.group.visible = false; }
  }
  // --- Audit C1: parked cars (city only) — they were never in any collision
  // path, so the player drove straight through them. Same AABB approach as
  // traffic, with each parked car's real footprint; world z is the segment's
  // treadmill offset plus the car's local z. Same consequences as traffic.
  if (playing && currentMap.id === 'city') {
    for (const model of parkedCars) {
      if (!model.visible) continue;
      const pz = model.parent.position.z + model.position.z;
      const pdx = model.position.x - G.x;
      if (G.invuln <= 0 && Math.abs(pz) < currentCar.length / 2 + model.userData.parkedHalfLen &&
          Math.abs(pdx) < currentCar.width / 2 + model.userData.parkedHalfWidth) {
        const crash = handleCrash();
        if (crash === 'ghost') { /* pass through */ }
        else if (crash === 'absorbed') { /* shield saved you; parked car stays */ }
        else if (G.mode === 'freedrive') {
          if (G.invuln <= 0) {
            G.speedMs = Math.min(G.speedMs, 8.3); G.kmh = G.speedMs * 3.6;
            const lost = Math.min(5, G.coins); G.coins -= lost;
            popup(lost > 0 ? `BUMP! -${lost} coins` : 'BUMP!', true); crashSound();
            showCaption('Bump — parked car hit!');
            G.invuln = 2;
          }
        } else if (G.mode === 'mission') { missionFailed('You crashed into a parked car.'); return; }
        else if (G.mode === 'timetrial') { timeTrialFailed('You crashed into a parked car.'); return; }
        else { gameOver(); return; }
      }
    }
  }
  // --- Phase 3: live mission / time-trial detection (completes or fails the run)
  if (playing && checkModeProgress(dt)) return;
  // --- car visuals
  if (G.state !== 'menu' || (SHOT !== 'street' && SHOT !== 'closeup')) carGroup.position.x = G.x;
  const spin = (G.speedMs / wheelRadius) * dt;
  for (const k of ['FL', 'FR', 'RL', 'RR']) {
    const w = wheels[k]; if (!w) continue;
    w.rotation.x += spin;
    if (k === 'FL' || k === 'FR') w.rotation.y = -G.steer * 0.42;
  }
  // Steering wheel turns with the steering (base quaternion * local-Z spin).
  if (steeringWheel && steeringBaseQuat) {
    _steerQ.setFromAxisAngle(_zAxis, -G.steer * 0.55);
    steeringWheel.quaternion.copy(steeringBaseQuat).multiply(_steerQ);
  }
  updateVehicleLights(dt, brake, gas, playing); // v1.8 Phase 3
  // Task C: body pitches with the road slope (nose up uphill) plus the
  // accel/brake suspension squat. The live cluster is anchored on
  // carBody, so it pitches with the dash exactly as before.
  const pitch = THREE.MathUtils.clamp(-accel * 0.004 + (brake ? 0.02 : 0), -0.035, 0.035) + Math.atan(G.slope) * 0.92 + extrasAirPitch();
  const roll = THREE.MathUtils.clamp(G.steer * 0.035, -0.04, 0.04);
  carBody.rotation.x += (pitch - carBody.rotation.x) * Math.min(1, dt * 5);
  carBody.rotation.z += (roll - carBody.rotation.z) * Math.min(1, dt * 5);
  refreshSteeringWheel(); // v1.9.2: real wheel rotor follows steering + springs back
  // --- sun follows the car (shadows stay under/behind it)
  sun.position.set(G.x + SUN_DIR.x * 170, G.roadY + SUN_DIR.y * 170, SUN_DIR.z * 170);
  sun.target.position.set(G.x, G.roadY, -32); // v1.8: shadow frustum centred ahead of the car
  sun.target.updateMatrixWorld();
  // Phase B: contact shadow stays glued under the car (Task C: on the
  // road surface, tilted with the slope).
  blobShadow.position.set(G.x, G.roadY + 0.02, 0);
  blobShadow.rotation.x = -Math.PI / 2 + Math.atan(G.slope);
  updateFarGround(); // v1.9.1: ribbon follows the road profile (throttled)
  setAmbientBaseY(G.roadY);
  updateGhostMesh();
  // --- camera
  // The menu idle bob (below) must never leak into a run.
  // Task C: the car sits exactly on the road height everywhere.
  if (G.state !== 'menu') carGroup.position.y = G.roadY + extrasAirY(); // Task H ramp hop (visual only)
  // Phase F: FOV eases toward its target instead of snapping, so switching
  // chase <-> cockpit glides (62 cockpit vs 65-72 chase) instead of jumping.
  let targetFov = camera.fov;
  if (SHOT === 'street') {
    camera.position.set(0, G.roadY + 2.6, 18);
    camera.lookAt(0, G.roadY + 1.0, -60);
    targetFov = 62;
  } else if (SHOT === 'rear') {
    camera.position.set(1.0, G.roadY + 1.1, 5.2);
    camera.lookAt(0, G.roadY + 0.6, 0);
    targetFov = 50;
  } else if (SHOT === 'blade') {
    // debug: stare at the first visible blade sign
    const b = segments.flatMap(s => [s.userData.blade]).find(x => x && x.visible);
    if (b) {
      const wp = new THREE.Vector3();
      b.getWorldPosition(wp);
      camera.position.set(wp.x + 2, wp.y, wp.z + 12);
      camera.lookAt(wp.x, wp.y, wp.z);
      targetFov = 55;
    }
  } else if (SHOT === 'closeup') {
    camera.position.set(3.4, G.roadY + 1.5, -5.4);
    camera.lookAt(0, G.roadY + 0.75, 0.4);
    targetFov = 50;
  } else if (G.state === 'menu' || SHOT === 'menu') {
    // Redesign Phase B: cinematic showcase — a slow front-three-quarter
    // sweep (never a dead rear/front view), low camera, gentle vertical
    // drift; reduceMotion parks at the fixed hero angle. The car faces -Z,
    // so the camera sits on the -Z (front) side.
    const ta = save.settings.reduceMotion ? 0.55 : 0.55 + Math.sin(G.time * 0.10) * 0.45;
    const orbitR = 6.8 + (currentCar.length - 3.59) * 0.5; // longer cars need a wider orbit
    camera.position.set(Math.sin(ta) * orbitR,
      G.roadY + (save.settings.reduceMotion ? 1.9 : 1.9 + Math.sin(G.time * 0.5) * 0.08),
      -Math.cos(ta) * orbitR);
    camera.lookAt(0, G.roadY + 0.85, 0);
    // Idle animation (menu only, no physics): gentle suspension breathing.
    carGroup.position.y = G.roadY + (save.settings.reduceMotion ? 0 : Math.sin(G.time * 1.4) * 0.012);
    targetFov = 52;
  } else if (save.settings.camera === 'cockpit' && (G.state === 'playing' || G.state === 'paused')) {
    // Cockpit: driver's eye inside the car — dashboard + steering wheel in
    // view, road ahead through the (hidden) windshield. The exterior shell
    // is hidden by refreshCockpitVisibility() so it never blocks the view.
    const k = 1 - Math.exp(-dt * 10); // v1.11 frame-rate-independent ease
    camera.position.x += (G.x + cockpitEye.x - camera.position.x) * k;
    // Task C: eye height is glued to the road (no vertical lag, or the
    // dash would swallow the eye on a climb); look-ahead aims at the
    // road height 20 m ahead so crests read naturally.
    camera.position.y = G.roadY + cockpitEye.y;
    camera.position.z += (cockpitEye.z - camera.position.z) * k;
    camera.lookAt(G.x * 0.85, roadHeightAtZ(-20) + 0.82, -20);
    targetFov = 60; // v1.11 less cockpit distortion
  } else {
    // Phase F: chase sits closer than before (z 5.9 -> 5.4 + 0.45/len-m,
    // y 2.7 -> 2.55 + 0.15/len-m, per car length) so the short Pocket Rocket no
    // longer frames distantly, and y/z now ease like x instead of
    // snapping — switching chase <-> cockpit glides instead of jumping.
    // v1.11 professional chase framing: a touch lower and further back
    // (car reads at correct scale, more road/traffic visible ahead),
    // lateral follow with a hint of steering lead, look target further
    // down-road for a stable horizon, frame-rate-independent easing so
    // 30 fps Low and 120 Hz PC feel identical. Speed feel is FOV +
    // grade vignette only — no motion blur/DOF (visibility first).
    const k = 1 - Math.exp(-dt * 4.5);
    const tx = G.x * 0.62 + G.steer * 0.35;
    camera.position.x += (tx - camera.position.x) * k;
    // Task C: chase height follows the road (faster vertical ease so a
    // climb never leaves the camera buried in the crest behind).
    camera.position.y += (G.roadY + 2.42 + (currentCar.length - 3.59) * 0.15 - camera.position.y) * (1 - Math.exp(-dt * 7));
    camera.position.z += (5.65 + (currentCar.length - 3.59) * 0.45 - camera.position.z) * k;
    // Ground clamp: never sink into a crest behind the car.
    const camFloor = roadHeightAtZ(camera.position.z) + 1.35;
    if (camera.position.y < camFloor) camera.position.y = camFloor;
    camera.lookAt(G.x * 0.85, roadHeightAtZ(-14) + 0.92, -14);
    targetFov = 63.5 + (G.kmh / stats.topKmh) * 6.5;
    if (NITRO.active > 0) targetFov += 3; // nitro FOV kick (cheap motion feel)
  }
  targetFov = aspectAdjustedFov(targetFov); // Task F: no stretch/crop at any aspect
  if (save.settings.reduceMotion) targetFov = Math.min(targetFov, 65); // R-39: no FOV kick
  camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-dt * 6)); // v1.11
  // Phase 6 (R-39): screen shake, applied after lookAt so it offsets the
  // settled camera; decays linearly. Reduce Motion disables it.
  if (shakeT > 0) {
    shakeT -= dt;
    if (!save.settings.reduceMotion) {
      const sh = shakeAmp * Math.max(0, shakeT / shakeDur);
      camera.position.x += (Math.random() - 0.5) * sh;
      camera.position.y += (Math.random() - 0.5) * sh * 0.6;
      camera.rotation.z += (Math.random() - 0.5) * sh * 0.03;
    }
  }
  // Redesign Phase F: rebuilding the projection matrix every frame is
  // wasted work once the eased FOV has settled (it moves <0.01 deg/frame
  // then). Only rebuild when it actually moved; resize still rebuilds
  // directly in its own handler.
  if (Math.abs(camera.fov - lastAppliedFov) > 0.01) { lastAppliedFov = camera.fov; camera.updateProjectionMatrix(); }
  // --- HUD (Phase 5 layout — per mode: top-left objective + live progress,
  // top-centre checkpoint progress + timer only where relevant, top-right speed)
  if (G.state === 'playing' || G.state === 'paused') {
    // Redesign Phase F: cached HUD writes — the old block rewrote
    // textContent / innerHTML on EVERY frame, so the objective chip's
    // innerHTML was rebuilt and style-recalculated 60x/s even when
    // nothing had changed. Values are only written when they change;
    // the strings the player sees are identical.
    hudText('speed-val', 'speed', displaySpeed(G.kmh).value);
    if (clusterPlane.visible) drawCluster(); // Phase A (A5): live needles
    // v1.8 Phase 6: coin pill pops when the count goes UP (pickup).
    // Change-only, like every HUD write here; reduceMotion kills the
    // animation via the global body.reduce-motion rule.
    if (typeof hudCache.coins === 'number' && G.coins > hudCache.coins) {
      const pill = document.querySelector('.hud-stat-coins');
      if (pill) { pill.classList.remove('pop'); void pill.offsetWidth; pill.classList.add('pop'); }
    }
    hudText('coin-val', 'coins', G.coins);
    // v1.8 Phase 7: format only when the number actually changed
    // (toLocaleString + string building ran every frame before).
    if (hudCache.scoreN !== G.score) { hudCache.scoreN = G.score; hudText('score-val', 'score', G.score.toLocaleString()); }
    const distM = Math.floor(G.distance);
    if (hudCache.distN !== distM) { hudCache.distN = distM; hudText('dist-val', 'dist', distM.toLocaleString() + ' m'); }
    // Phase C: speed bar (0% at standstill → 100% at this car's top speed)
    // and the map/navigation chip (current map + mode, top-left).
    const barPct = (Math.min(100, (G.kmh / stats.topKmh) * 100) * 2 | 0) / 2; // 0.5% buckets
    if (hudCache.bar !== barPct) { hudCache.bar = barPct; $('speed-bar').style.width = barPct.toFixed(1) + '%'; }
    const modeName = HUD_MODE_NAMES[G.mode] || 'Endless'; // v1.8 Phase 7: hoisted (was an object literal per frame)
    // Task C: hill chip — only on a meaningful grade, under the
    // weather chip (see #hud-hill in css/main.css, incl. short screens).
    const hillEl = $('hud-hill');
    if (hillEl) {
      const pct = Math.round(Math.abs(G.slope) * 100);
      const hillKey = Math.abs(G.slope) > 0.035 ? (G.slope > 0 ? 'U' : 'D') + pct : '';
      if (hudCache.hill !== hillKey) {
        hudCache.hill = hillKey;
        hillEl.classList.toggle('hidden', !hillKey);
        if (hillKey) hillEl.textContent = t(G.slope > 0 ? 'hud.uphill' : 'hud.downhill', { n: pct });
      }
    }
    // Phase F: assist chip — lane assist / speed limit, live while driving.
    const assistEl = $('hud-assist');
    if (assistEl) {
      const aOn = save.settings.laneAssist || save.settings.easyMode;
      const lOn = save.settings.speedLimit || save.settings.easyMode;
      // v1.8 Phase 7: change-only writes (this rebuilt the string and
      // rewrote textContent every frame while assist was on).
      const assistKey = (aOn ? 'A' : '') + (lOn ? 'L' + Math.floor(stats.topKmh * 0.72) : '') + save.settings.language;
      if (hudCache.assist !== assistKey) {
        hudCache.assist = assistKey;
        assistEl.classList.toggle('hidden', !aOn && !lOn);
        if (aOn || lOn) assistEl.textContent = [aOn ? t('hud.laneAssist') : '', lOn ? t('hud.speedLimit', { n: Math.floor(stats.topKmh * 0.72) }) : ''].filter(Boolean).join(' · ');
      }
    }
    hudHTML('hud-map', 'map', `${ICON_PIN} <b>${currentMap.name}</b> · ${modeName}`);
    const objEl = $('hud-objective'), timerEl = $('hud-timer'), missionEl = $('hud-mission');
    if (G.mode === 'mission' && G.mission) {
      const m = G.mission;
      const cps = checkpointCount(m);
      if (cps > 0) {
        hudText('hud-mission', 'mission', `${m.name} · Checkpoint ${checkpointsPassed(m, G.distance)}/${cps}`);
        missionEl.classList.remove('hidden');
      } else missionEl.classList.add('hidden');
      hudHTML('hud-objective', 'obj', `${m.name} — ${m.objective}<br><span class="obj-prog">${missionProgressText(m)}</span>${objBarHTML()}`);
      objEl.classList.remove('hidden');
      if (m.type === 'timed') { hudHTML('hud-timer', 'timer', `${ICON_CLOCK} ` + fmtTime(Math.max(0, m.timeLimit - G.runTime))); timerEl.classList.remove('hidden'); }
      else timerEl.classList.add('hidden');
    } else if (G.mode === 'timetrial') {
      hudText('hud-mission', 'mission', `Time Trial · Checkpoint ${Math.min(TIME_TRIAL_CHECKPOINTS, Math.floor(G.distance / 500))}/${TIME_TRIAL_CHECKPOINTS}`);
      missionEl.classList.remove('hidden');
      hudHTML('hud-objective', 'obj', `Time Trial — ${currentMap.name}<br><span class="obj-prog">${Math.floor(G.distance).toLocaleString()} / ${TIME_TRIAL_DISTANCE_M.toLocaleString()} m</span>${objBarHTML()}`);
      objEl.classList.remove('hidden');
      hudHTML('hud-timer', 'timer', `${ICON_CLOCK} ` + fmtTime(G.runTime));
      timerEl.classList.remove('hidden');
    } else if (G.mode === 'freedrive') {
      missionEl.classList.add('hidden');
      hudHTML('hud-objective', 'obj', `Free Drive — ${currentMap.name}<br><span class="obj-prog">Relax — bumps only slow you down</span>`);
      objEl.classList.remove('hidden');
      timerEl.classList.add('hidden');
    } else if (G.mode === 'checkpoint') {
      hudText('hud-mission', 'mission', `Checkpoint Rush · Checkpoint ${G.cpCount}/4`);
      missionEl.classList.remove('hidden');
      hudHTML('hud-objective', 'obj', `Checkpoint Rush — ${currentMap.name}<br><span class="obj-prog">${Math.floor(G.distance).toLocaleString()} / 2,000 m · next checkpoint ${G.cpNext} m</span>${objBarHTML()}`);
      objEl.classList.remove('hidden');
      hudHTML('hud-timer', 'timer', `${ICON_CLOCK} ` + fmtTime(Math.max(0, G.timeLeft)));
      timerEl.classList.remove('hidden');
    } else if (G.mode === 'daily' || G.mode === 'convoy' || G.mode === 'coinrush') {
      missionEl.classList.add('hidden');
      const label = G.mode === 'daily' ? `Daily Challenge — ${dailyChallengeCode()}` : G.mode === 'convoy' ? `Convoy Dodge — ${currentMap.name}` : `Coin Rush — ${currentMap.name} · double coins`;
      hudHTML('hud-objective', 'obj', `${label}<br><span class="obj-prog">${(G.distance / 1000).toFixed(1)} / 5.0 km</span>${objBarHTML()}`);
      objEl.classList.remove('hidden');
      timerEl.classList.add('hidden');
    } else {
      missionEl.classList.add('hidden');
      // Phase G: the progress line used to repeat the goal ("Drive 5 km in
      // one run — 0.1 / 5.0 km") and wrapped to a 3rd line on phones. The
      // first line already names the mode, so the second line is just the
      // numbers — the chip now reads on 2 lines at every size.
      hudHTML('hud-objective', 'obj', `Endless Drive — ${currentMap.name}<br><span class="obj-prog">${(G.distance / 1000).toFixed(1)} / 5.0 km</span>${objBarHTML()}`);
      objEl.classList.remove('hidden');
      timerEl.classList.add('hidden');
    }
    // v1.9.2: on a phone the objective card auto-hides once the run is
    // under way (css/main.css .hud-objective-faded, phone landscape
    // only — desktop keeps it). Mission/time-trial/checkpoint objectives
    // carry live targets, so they stay as the compact strip.
    const objFade = !['mission', 'timetrial', 'checkpoint'].includes(G.mode) &&
      (G.runTime > 7 || G.distance > 250);
    if (hudCache.objFade !== objFade) {
      hudCache.objFade = objFade;
      objEl.classList.toggle('hud-objective-faded', objFade);
    }
    const comboEl = $('hud-combo');
    if (hudCache.comboOp !== (G.combo > 1 ? 1 : 0)) { hudCache.comboOp = G.combo > 1 ? 1 : 0; comboEl.style.opacity = hudCache.comboOp; }
    if (typeof hudCache.comboVal === 'number' && G.combo > hudCache.comboVal && G.combo > 1) {
      comboEl.classList.remove('pop'); void comboEl.offsetWidth; comboEl.classList.add('pop');
    }
    hudCache.comboVal = G.combo;
    hudText('hud-combo', 'combo', t('hud.combo', { n: G.combo }));
  }
  updateEffects(dt, stormDust ? 'dust' : currentMap.particles, G.time, dz); // v1.9.1: dz scrolls ambient/burst with the world // R-42: sandstorm forces dust
  updateRain(dt);
  updateAudio(dt);
  if (playing && (++G.frame % 30 === 0)) checkAchievements();
}

// Redesign Phase F: HUD write cache (see the HUD block in update()) +
// last applied camera FOV (see the camera block in update()).
const hudCache = {};
const HUD_MODE_NAMES = { endless: 'Endless', mission: 'Mission', timetrial: 'Time Trial', freedrive: 'Free Drive', checkpoint: 'Checkpoint Rush', daily: 'Daily Challenge', convoy: 'Convoy Dodge', coinrush: 'Coin Rush' };
function hudText(id, key, value) { if (hudCache[key] !== value) { hudCache[key] = value; $(id).textContent = value; } }
function hudHTML(id, key, value) { if (hudCache[key] !== value) { hudCache[key] = value; $(id).innerHTML = value; } }
let lastAppliedFov = -1;
let lastFrameNow = 0;
// Phase D: frame-rate cap + FPS counter. lastCapRender is the last
// rendered frame; capped frames skip sim + render (the fixed timestep
// consumes the accumulated real time on the next rendered frame).
let lastCapRender = 0, fpsFrames = 0, fpsAccumMs = 0;
// Phase 6 (R-39): screen shake — crash (big) and nitro (small). Reduce
// Motion turns it off entirely; see the camera block in update().
let shakeT = 0, shakeDur = 1, shakeAmp = 0;
function addShake(amp, dur) { shakeAmp = Math.max(shakeAmp, amp); shakeDur = dur; shakeT = Math.max(shakeT, dur); }
// Fixed timestep (Phase 3, R-44 — fixes T10). The old loop clamped dt at
// 0.05 s, so below 20 fps the sim ran slower than real time (slow-motion
// on slow phones). Now real time accumulates and the sim advances in
// exact 1/60 s slices, so physics is frame-rate independent: a 6 s
// full-throttle run covers the same distance at 10 fps as at 60 fps.
// MAX_STEPS caps the catch-up per rendered frame (7 steps = 0.117 s of
// sim): at ~9 fps and above the sim keeps up exactly; below that it
// slows gracefully instead of spiralling (too many steps per frame).
// Leftover debt beyond the cap is dropped, never banked. Rendering still
// happens once per frame. stepSim()/zeroTo100() keep calling update(1/60)
// directly, so the harness measures the same step the loop now uses.
const STEP = 1 / 60, MAX_STEPS = 7;
let simAccumulator = 0;
function stepOnce(dt) {
  if (G.state === 'garage' || G.state === 'upgrades' || G.state === 'customise' || G.state === 'photo') updateGarage(dt);
  else if (G.state !== 'paused') update(dt);
}
// Task F: pause rendering while the tab is hidden. rAF already stops
// in a hidden tab on real browsers; this explicit flag also covers
// synthetic visibilitychange + embedded webviews that keep rAF alive,
// and resets the clocks so returning never produces a time jump.
document.addEventListener('visibilitychange', () => {
  tabHidden = document.hidden;
  if (tabHidden) { lastFrameNow = 0; clock.getDelta(); }
});
function frame() {
  requestAnimationFrame(frame);
  if (tabHidden || document.hidden) { lastFrameNow = 0; clock.getDelta(); return; }
  // Redesign Phase F: raw frame time for the adaptive-quality sampler
  // (the sim dt below hides real slowness by design — that path is
  // unaffected by the fixed timestep).
  const nowMs = performance.now();
  // Phase D: frame-rate cap — skip sim + render until the cap interval
  // has passed. lastFrameNow still advances, so the adaptive sampler
  // measures the real rendered frame time, not the display refresh.
  const capMs = save.settings.fpsCap === '30' ? 1000 / 30 : save.settings.fpsCap === '60' ? 1000 / 60 : 0;
  if (capMs > 0 && nowMs - lastCapRender < capMs) return; // v1.9.0: do NOT advance lastFrameNow — adaptive/DRS must see true rendered frame time under a cap
  lastCapRender = nowMs;
  const rawDt = lastFrameNow ? (nowMs - lastFrameNow) / 1000 : 0.016;
  lastFrameNow = nowMs;
  adaptiveSample(rawDt);
  dynSample(rawDt); // Task F dynamic resolution
  benchSample(rawDt); // Task F first-launch weak-device check
  frameMsRing[frameMsIdx] = Math.min(rawDt, 0.25) * 1000; // Task F perf ring
  frameMsIdx = (frameMsIdx + 1) % frameMsRing.length;
  if (frameMsCount < frameMsRing.length) frameMsCount++;
  // Phase D: FPS counter — smoothed over 500 ms. Task F: always
  // accumulate so the Settings live readout works too; DOM writes
  // happen at most twice a second and only when the value changed.
  if (rawDt > 0) {
    fpsFrames++; fpsAccumMs += rawDt * 1000;
    if (fpsAccumMs >= 500) {
      const fps = Math.round(fpsFrames / (fpsAccumMs / 1000));
      if (save.settings.fpsCounter) { const el = $('fps-val'); if (el && el.textContent !== String(fps)) el.textContent = String(fps); }
      const live = $('set-fps-live');
      if (live) { const t = fps + ' FPS'; if (live.textContent !== t) live.textContent = t; }
      fpsFrames = 0; fpsAccumMs = 0;
    }
  }
  simAccumulator += Math.min(clock.getDelta(), 0.25);
  let steps = 0;
  while (simAccumulator >= STEP && steps < MAX_STEPS) { stepOnce(STEP); simAccumulator -= STEP; steps++; }
  if (simAccumulator >= STEP) simAccumulator = 0; // drop uncatchable debt
  renderer.info.reset();
  if (G.state === 'garage' || G.state === 'upgrades' || G.state === 'customise' || G.state === 'photo') {
    renderer.render(garageScene, garageCamera);
  } else {
    // Phase A (A5): aim the live mirror at the model's own mirror (per car —
    // the Trail Titan's sits higher than the Pocket Rocket's). The plane stays
    // at a readable 0.82 m depth; only its direction follows the case, whose
    // own mesh is hidden in the cockpit (see loadPlayerCar).
    if (cockpitShouldHide() && interiorMirrorMesh) {
      // BBox centre, not the mesh origin (baked geometry — origin is 0,0,0).
      // Task F: cached bbox + preallocated temps (was clone+Vector3/frame).
      if (!interiorMirrorMesh.userData._mirrorBB) {
        interiorMirrorMesh.geometry.computeBoundingBox();
        interiorMirrorMesh.userData._mirrorBB = interiorMirrorMesh.geometry.boundingBox.clone();
      }
      interiorMirrorMesh.updateWorldMatrix(true, false);
      _mirrorBB.copy(interiorMirrorMesh.userData._mirrorBB).applyMatrix4(interiorMirrorMesh.matrixWorld);
      _mirrorBB.getCenter(_mirrorC);
      camera.updateMatrixWorld();
      const lp = camera.worldToLocal(_mirrorC);
      if (lp.z < -0.05) { const t = -0.82 / lp.z; mirrorGroup.position.set(lp.x * t, lp.y * t, -0.82); }
    }
    renderMirror(); // Phase A (A5): rear view into the mirror texture (cockpit only)
    // Redesign Phase F: a Low direct-render bypass (renderer.render
    // instead of composer.render, bloom already off) was tried and
    // REVERTED — the same-frame pixel diff was small overall (1.31/255)
    // but the hero car's HDR taillights (emissive 2.2) came out dimmer
    // and amber instead of bright red on the direct path, a visible
    // regression on the phone preset. The composer stays the only
    // driving-scene path; the sky-chunk fix below is kept (it is a no-op
    // on the composer path and makes the sky correct on any direct render).
    composer.render();
  }
  // Phase B: snapshot this frame's real draw calls / triangles (the
  // composer renders scene + bloom + output passes; info without a snapshot
  // only ever showed the last fullscreen quad: 1 call, 1 triangle).
  lastFrameInfo.calls = renderer.info.render.calls; lastFrameInfo.triangles = renderer.info.render.triangles; // mutate, no per-frame object
  framesRendered++; // Task F: hidden-tab pause evidence
  if (!window.__ready) window.__ready = true;
}
let lastFrameInfo = { calls: 0, triangles: 0 };
const _mirrorBB = new THREE.Box3();
const _mirrorC = new THREE.Vector3(); // Task F mirror-aim temps

// ================= GARAGE (3D showroom) =================
// v1.8 Phase 4: premium showroom. The old room's backdrop wall + light
// strips sat at z=-9 — BEHIND the showroom camera (which looks from
// (+x,-z) toward the origin), so the car floated in a dark void with a
// floor disc. The room is now a full cylindrical studio around the
// turntable: paneled wall with neon bands, light pillars, ceiling
// strips, a raised smoked-glass plinth (the coloured car reflection
// lives under the glass), and key/fill/rim lighting. All procedural,
// merged where possible: the whole room is ~10 draw calls.
const garageScene = new THREE.Scene();
garageScene.background = new THREE.Color(0x0a0e22);
garageScene.fog = new THREE.Fog(0x0a0e22, 17, 40);
// Phase B: the showroom has its OWN neutral environment (dark studio with
// white/cyan/amber strip lights) instead of the map's sky — with the city
// sunset as the env, the floor and the white paint all turned pink.
{
  const envScene = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x181c2a, side: THREE.BackSide }));
  envScene.add(room);
  const strip = (color, x, y, z, s) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 1, depthWrite: false }));
    sp.position.set(x, y, z); sp.scale.set(s, s * 0.4, 1); envScene.add(sp);
  };
  strip(0xffffff, 0, 18, 0, 26);    // soft key from above
  // v1.11 Phase 4: elongated ceiling-panel strips — these are what streak
  // along the bonnet/roof in a real showroom reflection.
  for (const z of [-12, 0, 12]) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xf4f8ff, transparent: true, opacity: 0.9, depthWrite: false }));
    sp.position.set(0, 20, z); sp.scale.set(34, 3.2, 1); envScene.add(sp);
  }
  for (const x of [-22, 22]) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xdcebf8, transparent: true, opacity: 0.55, depthWrite: false }));
    sp.position.set(x, 7, 0); sp.scale.set(3, 16, 1); envScene.add(sp);
  }
  strip(0x8fc8e8, -20, 8, -10, 14); // cool rim (v1.8 Phase 3: desaturated — saturated cyan turned Racing Yellow lime)
  strip(0xf4f8ff, 18, 6, -14, 16);  // neutral fill from the camera side (v1.8 Phase 4)
  strip(0x2a3550, 0, -16, 0, 22);   // faint floor bounce so lower doors never go black
  // Phase J: the warm rim strip was REMOVED (was 14, halved to 7 in attempt 1,
  // then removed in attempt 2) — halving it only reduced the gold wash on the
  // hoods; removing it changed nothing further visible, and the showroom
  // still reads well (the gold floor ring keeps the warm accent). The
  // remaining gold band on the doors/lower bumper is NOT the strip and NOT
  // the ring: the Audit C10 isolation test (2026-11-29) proved it was the
  // warm back spot, which has now been removed (see garageSpot below).
  const rt = pmrem.fromScene(envScene, 0.04);
  garageScene.environment = rt.texture;
}
garageCamera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 100);
// Phase C (Garage 2.0): photo mode re-lights the showroom for time of day.
let garageHemi = null, garageKeySpot = null, garageRimSpot = null, garageFill = null;
garageHemi = new THREE.HemisphereLight(0xc4d6ff, 0x141a2e, 0.42); // v1.11 P4
garageScene.add(garageHemi);
function garageSpot(color, intensity, x, y, z, shadow = false) {
  const s = new THREE.SpotLight(color, intensity, 34, 0.62, 0.6, 1.1);
  s.position.set(x, y, z);
  s.target.position.set(0, 0.6, 0);
  // Phase I: only the key light casts a shadow. Three shadow-casting spots
  // re-rendered the car (+ its reflection) three times — ~280 shadow calls
  // for one showroom car. The rim/back lights still light the paint; only
  // their (barely visible, on a dark floor) shadows are gone.
  s.castShadow = shadow;
  s.shadow.mapSize.set(2048, 2048); // v1.8 Phase 4: quality-scaled in updateGarage
  s.shadow.bias = -0.0004;
  s.shadow.normalBias = 0.02;
  s.shadow.camera.near = 2; s.shadow.camera.far = 24;
  garageScene.add(s, s.target);
  return s;
}
garageKeySpot = garageSpot(0xffffff, 225, 5, 8.5, 5, true); // key (shadow) — v1.11 P4: white paint keeps panel modelling
garageRimSpot = garageSpot(0x8fc8e8, 130, -6, 6, -4);      // cool rim, desaturated for paint colour accuracy
// v1.11 Phase 4: overhead softbox spot (the ceiling light panels) — top
// surfaces get a defined highlight pool like a luxury showroom.
const garageTopSpot = garageSpot(0xf2f7ff, 95, 0, 9.6, 1.5);
garageTopSpot.angle = 0.72; garageTopSpot.penumbra = 0.9;
// v1.8 Phase 4: neutral fill from the camera side so the hero 3/4 face
// is modelled, not flat — directional, shadowless, no colour cast
// (Audit C10: warm light on white paint caused the gold band; the fill
// stays near-white and the warm accent lives in emissive set dressing).
garageFill = new THREE.DirectionalLight(0xe8f1ff, 0.3); // v1.11 P4
garageFill.position.set(-2, 3, -8);
garageScene.add(garageFill, garageFill.target);
// Audit C10 — ROOT CAUSE FOUND by isolation test (2026-11-29): hiding
// ring2 alone left the gold band unchanged (Pocket Rocket gold pixels 144 -> 125,
// Trail Titan 453 -> 378 — just turntable rotation), while hiding THIS
// warm back spot alone removed it entirely (144 -> 1, 453 -> 0). The spot
// was the cause, not the gold floor ring and not the env strip (Phase J
// had already removed the strip and halved this spot, 80 -> 40, with no
// visible change). So the spot is REMOVED, not dimmed again. The warm
// accent survives via the amber backdrop strip + halo and the gold floor
// ring, both verified innocent; the white key + cool rim still light the car.
let garageWallMat = null, garageFloorMat = null, garagePlinthMat = null;
let garageTrimMat = null, garageFloorGlowMat = null; // v1.11 P4 per-car accent
const garageGlowSprites = []; let garageDust = null, garageBlob = null, garageStageRing = null;
{
  // ---- cylindrical studio wall: gradient + panel seams + neon bands,
  // painted once, repeated 3x around. Standard material so the key/fill
  // shade it and photo time-of-day can tint it.
  const wallTex = canvasTex(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#070a1a'); gr.addColorStop(0.42, '#141c3e');
    gr.addColorStop(0.72, '#1a2450'); gr.addColorStop(1, '#090d20'); // v1.11 P4 deeper charcoal-blue
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    // soft architectural glow pools behind the car (one per repeat)
    for (const cx of [0.25, 0.75]) {
      const glow = g.createRadialGradient(w * cx, h * 0.66, 10, w * cx, h * 0.66, 300);
      glow.addColorStop(0, 'rgba(80,180,255,.30)'); glow.addColorStop(0.55, 'rgba(80,140,255,.10)');
      glow.addColorStop(1, 'rgba(80,140,255,0)');
      g.fillStyle = glow; g.fillRect(0, 0, w, h);
    }
    // panel seams: verticals + two horizontals, with a lit edge
    g.strokeStyle = 'rgba(4,6,16,.55)'; g.lineWidth = 3;
    for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * w / 8, 0); g.lineTo(i * w / 8, h); g.stroke(); }
    for (const fy of [0.3, 0.86]) { g.beginPath(); g.moveTo(0, h * fy); g.lineTo(w, h * fy); g.stroke(); }
    g.strokeStyle = 'rgba(180,215,255,.10)'; g.lineWidth = 1;
    for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * w / 8 + 3, 0); g.lineTo(i * w / 8 + 3, h); g.stroke(); }
    // per-panel shade variation so the wall never reads as one flat slab
    for (let i = 0; i < 8; i++) {
      g.fillStyle = `rgba(255,255,255,${(i % 3) * 0.018})`;
      g.fillRect(i * w / 8, 0, w / 8, h);
    }
    // v1.11 Phase 4: architectural insets — recessed panel frames with a
    // top light-wash, vertical light slots and a floor-level cove glow.
    // Varied widths/positions per repeat hide the 3x tiling.
    for (const [fx, fw] of [[0.04, 0.3], [0.42, 0.2], [0.68, 0.28]]) {
      const x = fx * w, pw = fw * w, y = h * 0.34, ph = h * 0.5;
      g.fillStyle = 'rgba(6,9,24,.55)'; g.fillRect(x, y, pw, ph);
      const wash = g.createLinearGradient(0, y, 0, y + ph);
      wash.addColorStop(0, 'rgba(150,200,255,.16)'); wash.addColorStop(0.5, 'rgba(120,170,255,.04)'); wash.addColorStop(1, 'rgba(0,0,0,.12)');
      g.fillStyle = wash; g.fillRect(x, y, pw, ph);
      g.strokeStyle = 'rgba(170,215,255,.22)'; g.lineWidth = 2; g.strokeRect(x, y, pw, ph);
      g.fillStyle = 'rgba(190,228,255,.85)'; g.fillRect(x + pw / 2 - 2, y + 14, 4, ph - 28); // light slot
      g.fillStyle = 'rgba(90,180,255,.18)'; g.fillRect(x + pw / 2 - 9, y + 14, 18, ph - 28);
    }
    const cove = g.createLinearGradient(0, h * 0.84, 0, h);
    cove.addColorStop(0, 'rgba(80,180,255,0)'); cove.addColorStop(1, 'rgba(80,180,255,.20)');
    g.fillStyle = cove; g.fillRect(0, h * 0.84, w, h * 0.16);
    // neon bands (cyan main + thin gold above) with a soft halo pass
    const band = (fy, thick, col, halo) => {
      g.fillStyle = halo; g.fillRect(0, h * fy - thick * 3, w, thick * 7);
      g.fillStyle = col; g.fillRect(0, h * fy, w, thick);
    };
    band(0.585, 5, 'rgba(120,225,255,.95)', 'rgba(53,208,255,.14)');
    band(0.552, 2, 'rgba(255,205,90,.9)', 'rgba(255,181,46,.10)');
  }, { repeat: [3, 1] });
  garageWallMat = new THREE.MeshStandardMaterial({
    map: wallTex, roughness: 0.92, metalness: 0.05, envMapIntensity: 0.3, side: THREE.BackSide });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 10.6, 64, 1, true), garageWallMat);
  wall.position.y = 4.75; // base at the outer floor (-0.55)
  garageScene.add(wall);
  // ceiling disc + merged emissive set dressing (light pillars, neon
  // rings, ceiling strips) — ONE basic-material draw call for all of it.
  const ceiling = new THREE.Mesh(new THREE.CircleGeometry(16, 48),
    new THREE.MeshStandardMaterial({ color: 0x11162e, roughness: 0.95, metalness: 0.05, envMapIntensity: 0.2 }));
  ceiling.rotation.x = Math.PI / 2; ceiling.position.y = 10.05;
  garageScene.add(ceiling);
  const dressParts = [];
  // v1.11 Phase 4: architectural light columns (dark frame + emissive
  // core) instead of thin sticks; ceiling light-panel grid; hairline
  // cove rings. All one merged basic-material call, as before.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const warm = i % 3 === 2;
    const frame = new THREE.BoxGeometry(0.42, 7.2, 0.22);
    frame.rotateY(-a);
    frame.translate(Math.sin(a) * 15.3, 3.05, Math.cos(a) * 15.3);
    dressParts.push(paint(frame, 0x141a30));
    const core = new THREE.BoxGeometry(0.13, 6.7, 0.1);
    core.rotateY(-a);
    core.translate(Math.sin(a) * 15.16, 3.0, Math.cos(a) * 15.16);
    dressParts.push(paint(core, warm ? 0xd8a84e : 0x9fd4f2));
  }
  const neonRing = new THREE.TorusGeometry(15.45, 0.028, 8, 96);
  neonRing.rotateX(Math.PI / 2); neonRing.translate(0, 3.95, 0);
  dressParts.push(paint(neonRing, 0x2e9fd8));
  const goldRing = new THREE.TorusGeometry(15.45, 0.016, 8, 96);
  goldRing.rotateX(Math.PI / 2); goldRing.translate(0, 4.2, 0);
  dressParts.push(paint(goldRing, 0xb98a2e));
  for (const z of [-4.6, 0, 4.6]) for (const x of [-4.8, 0, 4.8]) {
    const panel = new THREE.BoxGeometry(3.4, 0.07, 1.25); // ceiling light panel
    panel.translate(x, 9.92, z);
    dressParts.push(paint(panel, 0xeaf3fc));
    const rim = new THREE.BoxGeometry(3.55, 0.05, 1.4);
    rim.translate(x, 9.97, z);
    dressParts.push(paint(rim, 0x232c4a));
  }
  const dressing = new THREE.Mesh(merged(dressParts),
    new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })); // dressing
  garageScene.add(dressing);
  // soft halo sprites on the two pillars flanking the hero view
  for (const [x, z, color] of [[-11.5, 10.2, 0x39d5ff], [11.5, 10.2, 0xffb52e]]) {
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color, transparent: true, opacity: 0.16, depthWrite: false }));
    halo.position.set(x, 3.2, z); halo.scale.set(4.5, 8, 1);
    garageScene.add(halo);
    garageGlowSprites.push(halo);
  }
  // ---- outer floor: polished dark concrete ring around the plinth
  const floorTex = canvasTex(1024, 1024, (g, w, h) => {
    const gr = g.createRadialGradient(512, 512, 60, 512, 512, 512);
    gr.addColorStop(0, '#232a4a'); gr.addColorStop(0.4, '#161c38');
    gr.addColorStop(0.75, '#0e1330'); gr.addColorStop(1, '#090d20');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5200; i++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.045})`;
      g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    // expansion joints + faint concentric guide rings
    g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      g.beginPath(); g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4, h); g.stroke();
      g.beginPath(); g.moveTo(0, i * h / 4); g.lineTo(w, i * h / 4); g.stroke();
    }
    g.strokeStyle = 'rgba(120,190,255,.10)'; g.lineWidth = 3;
    for (const r of [150, 250, 370]) { g.beginPath(); g.arc(512, 512, r, 0, Math.PI * 2); g.stroke(); }
  });
  garageFloorMat = new THREE.MeshStandardMaterial({
    map: floorTex, roughness: 0.12, metalness: 0.55, envMapIntensity: 1.0 }); // v1.11 P4 polished dark concrete
  const floor = new THREE.Mesh(new THREE.RingGeometry(3.5, 16, 64, 1), garageFloorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.55;
  floor.receiveShadow = true;
  garageScene.add(floor);
  // ---- raised plinth: opaque side wall, smoked-glass top. The mirrored
  // car reflection sits UNDER the glass (visible through it, tinted by
  // it); a dark backing disc deep inside the plinth gives it depth.
  const plinthSide = new THREE.Mesh(new THREE.CylinderGeometry(3.55, 3.38, 0.55, 64, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x10162c, roughness: 0.28, metalness: 0.7, envMapIntensity: 0.95 })); // v1.11 P4 machined plinth side
  plinthSide.position.y = -0.275;
  garageScene.add(plinthSide);
  garageTrimMat = new THREE.MeshBasicMaterial({ color: 0x35d0ff, transparent: true, opacity: 0.6 });
  const plinthTrim = new THREE.Mesh(new THREE.TorusGeometry(3.56, 0.018, 8, 80), garageTrimMat); // v1.11 P4 hairline accent
  plinthTrim.rotation.x = Math.PI / 2; plinthTrim.position.y = -0.02;
  garageScene.add(plinthTrim);
  garagePlinthMat = new THREE.MeshStandardMaterial({
    color: 0x0d1428, roughness: 0.05, metalness: 0.8, envMapIntensity: 1.3,
    transparent: true, opacity: 0.52, depthWrite: false }); // v1.11 P4 smoked glass, reflection reads through
  const plinthTop = new THREE.Mesh(new THREE.CircleGeometry(3.55, 64), garagePlinthMat);
  plinthTop.rotation.x = -Math.PI / 2; plinthTop.position.y = 0.004;
  plinthTop.receiveShadow = true;
  plinthTop.renderOrder = 2;
  garageScene.add(plinthTop);
  const backing = new THREE.Mesh(new THREE.CircleGeometry(3.55, 48),
    new THREE.MeshBasicMaterial({ color: 0x05070f }));
  backing.rotation.x = -Math.PI / 2; backing.position.y = -2.1;
  garageScene.add(backing);
  // turntable guide rings on the glass (cyan main, gold outer)
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.78, 2.84, 72),
    new THREE.MeshBasicMaterial({ color: 0x39d5ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })); // v1.11 P4 hairline stage ring
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.012; ring.renderOrder = 4;
  garageScene.add(ring);
  garageStageRing = ring;
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(3.32, 3.355, 72),
    new THREE.MeshBasicMaterial({ color: 0xffb52e, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }));
  ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.012; ring2.renderOrder = 4;
  garageScene.add(ring2);
  // v1.11 Phase 4: fake floor reflections — additive light streaks running
  // from the plinth toward the light columns (one merged mesh, accent
  // tinted per car). The real planar reflection stays the mirrored car
  // under the plinth glass; this sells the polished outer floor.
  {
    const streaks = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const warm = i % 3 === 2;
      const g = new THREE.PlaneGeometry(0.5, 9.5);
      g.rotateX(-Math.PI / 2);
      g.rotateY(-a);
      g.translate(Math.sin(a) * 8.6, 0, Math.cos(a) * 8.6);
      streaks.push(paint(g, warm ? 0x8a6a34 : 0x2e6d96));
    }
    garageFloorGlowMat = new THREE.MeshBasicMaterial({
      vertexColors: true, map: glowTex, transparent: true, opacity: 0.34,
      blending: THREE.AdditiveBlending, depthWrite: false });
    const glow = new THREE.Mesh(merged(streaks), garageFloorGlowMat);
    glow.position.y = -0.53;
    glow.renderOrder = 1;
    garageScene.add(glow);
  }
  // contact blob under the car (sized per car in showGarageCar) — grounds
  // the car on Low where the shadow map is off, softens it on High.
  garageBlob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: glowTex, color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false }));
  garageBlob.rotation.x = -Math.PI / 2; garageBlob.position.y = 0.01;
  garageBlob.renderOrder = 3;
  garageScene.add(garageBlob);
  // drifting dust motes in the key light (one Points call, High/Medium)
  const dustCount = 260, dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const a = Math.random() * Math.PI * 2, r = 1 + Math.random() * 6.5;
    dustPos[i * 3] = Math.cos(a) * r;
    dustPos[i * 3 + 1] = 0.2 + Math.random() * 4.6;
    dustPos[i * 3 + 2] = Math.sin(a) * r;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  garageDust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    map: glowTex, color: 0xbfe0ff, size: 0.045, transparent: true, opacity: 0.4,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  garageScene.add(garageDust);
}
const turntable = new THREE.Group();
garageScene.add(turntable);
let garageIndex = Math.max(0, CARS.findIndex(c => c.id === (PREVIEW_CAR || save.selected)));
let garageCarId = null;
let lastDragAt = 0;
function garageCar() { return CARS[garageIndex]; }
// v1.8 Phase 4: showroom framing. The car is the hero: closer than the
// old framing (distance ~1.52x car length, was ~2.1x), centred on the
// plinth (the old code shifted the TURNTABLE +1.5 m but left the rings
// at the origin, so the car sat off-centre on its own stage), and
// offset on screen by moving the look point — right when a panel docks
// right (garage info / customise / photo), centred in portrait with the
// car in the upper stage above the sheet. Distance scales with car
// length (Titan vs Pocket Rocket) and aspect, so nothing distorts or
// crops at 844x390 or 390x844.
function garageFrame(car) {
  const aspect = innerWidth / Math.max(1, innerHeight);
  const portrait = aspect < 0.85;
  const sidePanel = G.state === 'customise' || G.state === 'photo';
  let tx = 0.5, ty = 0.47; // target screen position of the car centre
  if (portrait) { tx = 0.5; ty = sidePanel ? 0.28 : 0.31; }
  else if (sidePanel) { tx = aspect > 1.9 ? 0.30 : 0.27; ty = 0.48; }
  else if (G.state === 'upgrades') { tx = 0.5; ty = 0.5; }
  else { tx = aspect > 1.9 ? 0.36 : 0.385; ty = 0.455; }
  if (!portrait && innerHeight < 500) { ty = 0.47; if (!sidePanel && G.state === 'garage') tx = 0.33; }
  let dist = car.length * 1.42; // v1.11 P4 hero framing
  if (portrait) dist *= 1.38;
  else if (aspect < 1.25) dist *= 1.28;
  else if (aspect > 2.05) dist *= 0.94;
  if (sidePanel && !portrait) dist *= 1.06; // whole car clear of the panel
  const centre = new THREE.Vector3(0, car.height * 0.42, 0);
  const dir = new THREE.Vector3(0.60, 0, -0.80).normalize(); // hero front 3/4
  const camY = Math.max(1.22, car.height * 0.85) * (portrait ? 1.15 : 1); // v1.11 P4 lower, more premium angle
  const camPos = centre.clone().addScaledVector(dir, dist);
  camPos.y = camY;
  const tanV = Math.tan(THREE.MathUtils.degToRad(aspectAdjustedFov(50)) / 2);
  const tanH = tanV * aspect;
  const fwd = centre.clone().sub(camPos).normalize();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
  const offR = (0.5 - tx) * 2 * tanH * dist;
  const offY = (ty - 0.5) * 2 * tanV * dist;
  const camLook = centre.clone().addScaledVector(right, offR);
  camLook.y += offY;
  camPos.addScaledVector(right, offR);
  camPos.y += offY * 0.55;
  return { camPos, camLook };
}
// Re-aim the showroom camera for the current state without rebuilding
// the car (used when entering customise/photo from the tabs, and on
// resize so the framing follows the aspect ratio).
function reframeGarageCamera() {
  if (G.state !== 'photo') {
    garageCamera.fov = aspectAdjustedFov(50);
    garageCamera.aspect = innerWidth / Math.max(1, innerHeight);
    garageCamera.updateProjectionMatrix();
  }
  const fr = garageFrame(garageCar());
  garageCamTarget = { pos: fr.camPos, look: fr.camLook };
}
// v1.8 Phase 4: loading placeholder — a soft procedural silhouette of
// the incoming car (capsule body/cabin + wheels, sized from the car's
// real dimensions) plus a DOM shimmer card, so the turntable is never
// an empty void while the GLB loads.
let garageSilhouette = null;
function buildGarageSilhouette(car) {
  const group = new THREE.Group();
  group.name = 'GarageSilhouette';
  const mat = _ownMat(new THREE.MeshStandardMaterial({
    color: 0x10182e, roughness: 0.4, metalness: 0.3,
    emissive: 0x081c34, emissiveIntensity: 0.4, transparent: true, opacity: 0.94 })); // v1.11 P4 calmer loading silhouette
  const dark = _ownMat(new THREE.MeshStandardMaterial({
    color: 0x0c1226, roughness: 0.6, metalness: 0.2,
    emissive: 0x0a2440, emissiveIntensity: 0.6, transparent: true, opacity: 0.94 }));
  const bodyR = car.height * 0.30;
  const body = new THREE.Mesh(_ownGeo(new THREE.CapsuleGeometry(bodyR, car.length * 0.60, 6, 14)), mat);
  body.geometry.rotateX(Math.PI / 2);
  body.scale.set(car.width / (bodyR * 2), 0.55, 1);
  body.position.y = car.height * 0.36;
  group.add(body);
  const cabinR = car.height * 0.26;
  const cabin = new THREE.Mesh(_ownGeo(new THREE.CapsuleGeometry(cabinR, car.length * 0.30, 6, 14)), dark);
  cabin.geometry.rotateX(Math.PI / 2);
  cabin.scale.set((car.width * 0.72) / (cabinR * 2), 0.85, 1);
  cabin.position.set(0, car.height * 0.68, car.length * 0.03);
  group.add(cabin);
  const wheelGeo = _ownGeo(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 20));
  wheelGeo.rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const wheel = new THREE.Mesh(wheelGeo, dark);
    wheel.position.set(sx * car.width * 0.42, 0.34, sz * car.length * 0.32);
    group.add(wheel);
  }
  group.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return group;
}
function setGarageLoading(car, on) {
  const el = $('garage-loading');
  if (!el) return;
  el.classList.toggle('hidden', !on);
  if (on) {
    $('garage-loading-name').textContent = car.name;
    const img = $('garage-loading-img');
    img.src = `assets/cars/thumbs/${car.id}.webp`;
    img.alt = '';
  }
}
let garageModel = null, garageFlames = [], garageReflMat = null;
let garageRevealT = 1, garageRotTarget = null, garageShownCarId = null;
function garageReflOpacity() {
  const q = effectiveQuality();
  return q === 'ultra' ? 0.68 : q === 'high' ? 0.6 : q === 'medium' ? 0.5 : 0.38; // v1.11 P4
}
// v1.11 Phase 4: per-car showroom accent — stage ring, plinth trim and
// floor streaks take the car's paint hue (custom paint included), so each
// car gets its own backdrop mood; locked cars glow gold (the reward read).
function setGarageAccent(car) {
  const locked = !save.owned.includes(car.id);
  const col = new THREE.Color(locked ? 0xffb52e
    : (car._customPaint !== undefined ? car._customPaint : car.paint));
  const hsl = {}; col.getHSL(hsl);
  if (!locked && hsl.s < 0.18) col.setHex(hsl.l > 0.6 ? 0x39d5ff : 0xffb52e); // white/black paint: house accent
  else col.setHSL(hsl.h, Math.max(0.55, hsl.s), Math.min(0.62, Math.max(0.45, hsl.l)));
  if (garageStageRing) garageStageRing.material.color.copy(col);
  if (garageTrimMat) garageTrimMat.color.copy(col);
  if (garageFloorGlowMat) garageFloorGlowMat.color.copy(col).lerp(new THREE.Color(0xffffff), 0.35);
}
async function showGarageCar(car) {
  const changed = garageShownCarId !== car.id;
  garageCarId = car.id;
  applyCustomToCar(car);
  setGarageAccent(car);
  if (!modelCache.has(car.id)) {
    // First view of this car: silhouette + shimmer card immediately,
    // camera already gliding to the new car's framing.
    disposeOwnedAssets(turntable);
    garageHighlightMesh = null;
    turntable.clear();
    garageModel = null; garageFlames = []; garageReflMat = null;
    garageSilhouette = buildGarageSilhouette(car);
    turntable.add(garageSilhouette);
    setGarageLoading(car, true);
    const fr = garageFrame(car);
    if (!garageCamInit) { garageCamera.position.copy(fr.camPos); garageCamera.lookAt(fr.camLook); garageCamInit = true; garageCamBase = fr.camPos.clone(); }
    garageCamTarget = { pos: fr.camPos, look: fr.camLook };
  }
  let gltf;
  try {
    gltf = await loadCarModel(car);
  } catch (e) {
    if (garageCarId === car.id) setGarageLoading(car, false);
    console.warn('garage car load failed', e);
    return;
  }
  if (garageCarId !== car.id) return; // user flipped to another car while loading
  setGarageLoading(car, false);
  // Audit C3: dispose the previous showroom car's per-load assets (paint
  // materials, plates, merged reflection geometry) before clearing.
  // v1.8 Phase 4: the swap happens only once the new model is ready, so
  // a customise change on the same car never flashes an empty stage.
  disposeOwnedAssets(turntable);
  garageHighlightMesh = null; // the old ring went with the old model
  turntable.clear();
  garageSilhouette = null;
  const model = gltf.scene.clone();
  styleCarModel(model, car);
  applyCustomParts(model, car);
  applyGarageHighlight(model, car); // Phase C: upgrade-track highlight ring
  model.rotation.y = Math.PI;
  turntable.add(model);
  garageModel = model;
  garageShownCarId = car.id;
  // Phase C: the showroom car gets the same APX 001 plates + POCKET grille
  // as the driven car (in model space, so they turn with the turntable).
  // Before this the garage showed the model's baked "HATCH 73" plate.
  { const gExtras = new THREE.Group(); addCarPlates(car, gExtras, true); model.add(gExtras); }
  // v1.8 Phase 4: coloured floor reflection. Phase I merged the car
  // into ONE flat-blue silhouette (and the opaque floor hid most of
  // it); now every part bakes its real material/vertex colour, faded
  // with height, and the merged mesh sits under the smoked-glass
  // plinth top — a red car reflects red, a yellow car yellow. Tiny
  // parts (<24 tris: bolts, badges) are skipped; they never read in a
  // reflection and dropping them trims the merged triangle count.
  const reflMat = _ownMat(new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: garageReflOpacity(),
    side: THREE.DoubleSide, depthWrite: false }));
  garageReflMat = reflMat;
  try {
    model.updateMatrixWorld(true);
    const invRoot = model.matrixWorld.clone().invert();
    const reflParts = [];
    const tmpCol = new THREE.Color();
    model.traverse(o => {
      if (!o.isMesh || o.name === 'GarageHighlight') return;
      // v1.8 Phase 7: the reflection sits under smoked glass, height-faded.
      // Interior-only parts (never casters: seats/trim/dash) and brake
      // discs (hidden behind rims) never read in it — skipping them cut
      // the merged reflection from ~54k to ~31k tris (Pocket Rocket).
      if (!o.castShadow || o.name === 'Vehicle_brakeMetal') return;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (mat && mat.blending === THREE.AdditiveBlending) return;
      const src = o.geometry;
      const tris = (src.index ? src.index.count : src.attributes.position.count) / 3;
      if (tris < 24) return;
      let g = src.clone();
      for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'color') g.deleteAttribute(a);
      g.applyMatrix4(new THREE.Matrix4().copy(invRoot).multiply(o.matrixWorld));
      if (g.index) { const ni = g.toNonIndexed(); g.dispose(); g = ni; }
      const pos = g.attributes.position;
      if (!g.attributes.color) {
        tmpCol.set(mat && mat.color ? mat.color.getHex() : 0x8fb8d8);
        const arr = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) { arr[i * 3] = tmpCol.r; arr[i * 3 + 1] = tmpCol.g; arr[i * 3 + 2] = tmpCol.b; }
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      } else if (mat && mat.color && mat.vertexColors) {
        // bucket materials multiply vertex colour by material colour
        const col = g.attributes.color;
        for (let i = 0; i < pos.count; i++) {
          col.setXYZ(i, col.getX(i) * mat.color.r, col.getY(i) * mat.color.g, col.getZ(i) * mat.color.b);
        }
      }
      // fade with height: contact parts reflect strongest, roof barely
      const col = g.attributes.color;
      for (let i = 0; i < pos.count; i++) {
        const f = (0.1 + 0.9 * Math.exp(-Math.max(0, pos.getY(i)) * 1.35)) * 0.88; // v1.11 P4 smoked, contact-strong
        col.setXYZ(i, col.getX(i) * f, col.getY(i) * f, col.getZ(i) * f);
      }
      reflParts.push(g);
    });
    const reflGeo = _ownGeo(merged(reflParts));
    for (const part of reflParts) part.dispose();
    const refl = new THREE.Mesh(reflGeo, reflMat);
    refl.name = 'GarageReflection';
    refl.scale.y = -0.92; // v1.11 P4 slight squash = glass depth
    refl.position.y = -0.015;
    refl.renderOrder = 1; // under the glass plinth top (renderOrder 2)
    model.add(refl);
  } catch (e) {
    console.warn('garage reflection merge failed, using clone fallback', e);
    const clone = model.clone();
    clone.scale.y = -0.96;
    clone.position.y = -0.015;
    const flat = _ownMat(new THREE.MeshBasicMaterial({
      color: 0x8fb8d8, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    clone.traverse(o => { if (o.isMesh) { o.material = flat; o.castShadow = false; o.receiveShadow = false; } });
    clone.renderOrder = 1;
    turntable.add(clone);
  }
  // v1.8 Phase 4: customise previews that never showed in the garage —
  // underglow pool + exhaust flame colour, so every customise category
  // is visible on the showroom car the moment it is picked.
  garageFlames = [];
  const cust = save.custom?.[car.id];
  if (cust?.underglow) {
    const ug = new THREE.Mesh(
      _ownGeo(new THREE.PlaneGeometry(car.width + 1.3, car.length + 1.3)),
      _ownMat(new THREE.MeshBasicMaterial({
        map: glowTex, color: new THREE.Color(cust.underglow), transparent: true,
        opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })));
    ug.name = 'GarageUnderglow';
    ug.rotation.x = -Math.PI / 2;
    ug.position.y = 0.02;
    ug.renderOrder = 5;
    model.add(ug);
  }
  if (cust?.flame) {
    for (const side of [-1, 1]) {
      const flameGeo = new THREE.ConeGeometry(0.09, 0.55, 12, 1, true);
      flameGeo.rotateX(-Math.PI / 2); // apex rearward (model rear is -Z)
      const flame = new THREE.Mesh(_ownGeo(flameGeo), _ownMat(new THREE.MeshBasicMaterial({
        color: new THREE.Color(cust.flame), transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })));
      flame.name = 'GarageFlame';
      flame.position.set(side * car.width * 0.27, 0.3, -(car.length / 2 + 0.26));
      model.add(flame);
      garageFlames.push(flame);
    }
  }
  if (garageBlob) garageBlob.scale.set(car.width + 1.6, car.length + 1.6, 1);
  // Reveal: gentle scale settle + ease back to the hero angle when the
  // CAR changed (a customise rebuild of the same car keeps the angle
  // the player dragged to). reduceMotion: instant, no motion.
  const rm = save.settings.reduceMotion;
  garageRevealT = rm ? 1 : 0;
  model.scale.setScalar(rm ? 1 : 0.97);
  model.position.y = rm ? 0 : -0.05; // v1.11 P4 settle rise on car switch
  if (changed && !dragging && !rm) {
    garageRotTarget = Math.round(turntable.rotation.y / (Math.PI * 2)) * Math.PI * 2;
  }
  const fr = garageFrame(car);
  if (!garageCamInit) { garageCamera.position.copy(fr.camPos); garageCamera.lookAt(fr.camLook); garageCamInit = true; garageCamBase = fr.camPos.clone(); }
  garageCamTarget = { pos: fr.camPos, look: fr.camLook };
}
let garageCamTarget = null;
let garageCamInit = false;
let garageCamBase = null;
const _gFwd = new THREE.Vector3(), _gRight = new THREE.Vector3(), _gUp = new THREE.Vector3(0, 1, 0);
// Drag to rotate the turntable; auto-rotate when idle for 3 s.
let dragging = false, dragX = 0;
// Phase C: the drag-start listener is on the WINDOW, not the canvas —
// the garage overlay sits above the canvas, so a canvas pointerdown
// could never fire (verified: with auto-rotate off, dragging did
// nothing). Clicks that start on a panel, button, thumb or tab are
// ignored so the controls keep working. Covers garage / upgrades /
// customise / photo (the showroom states).
const SHOWROOM_STATES = ['garage', 'upgrades', 'customise', 'photo'];
addEventListener('pointerdown', e => {
  if (!SHOWROOM_STATES.includes(G.state)) return;
  if (e.target && e.target.closest && e.target.closest('button, a, input, select, textarea, .panel, .g-panel, .topbar, #garage-thumbs, #garage-rotate, .arrow-btn, .garage-tabs')) return;
  dragging = true; dragX = e.clientX;
});
addEventListener('pointermove', e => {
  if (!dragging || !SHOWROOM_STATES.includes(G.state)) return;
  turntable.rotation.y += (e.clientX - dragX) * 0.008;
  dragX = e.clientX; lastDragAt = performance.now();
});
addEventListener('pointerup', () => { dragging = false; });
// Phase C: photo zoom — wheel (and pinch below) dollies the showroom
// camera toward/away from its look target. Wheel over the panel scrolls
// the panel instead (the listener ignores it).
function photoDolly(factor) {
  if (G.state !== 'photo') return;
  const target = garageCamTarget ? garageCamTarget.look : new THREE.Vector3(0, 0.7, 0);
  const dir = garageCamera.position.clone().sub(target);
  const len = THREE.MathUtils.clamp(dir.length() * factor, 3.5, 14);
  dir.setLength(len);
  const np = target.clone().add(dir);
  garageCamera.position.copy(np);
  if (garageCamTarget) garageCamTarget.pos.copy(np);
  if (garageCamBase) garageCamBase.copy(np);
  garageCamera.lookAt(target);
}
addEventListener('wheel', e => {
  if (G.state !== 'photo') return;
  if (e.target && e.target.closest && e.target.closest('.panel')) return;
  e.preventDefault();
  photoDolly(1 + Math.sign(e.deltaY) * 0.12);
}, { passive: false });
// Phase C: pinch zoom in photo mode — two pointers on the showroom
// background; the distance ratio dollies the camera. Pinch takes over
// from drag while two pointers are down.
const _pinchPts = new Map();
addEventListener('pointerdown', e => {
  if (G.state !== 'photo') return;
  if (e.target && e.target.closest && e.target.closest('button, a, input, select, textarea, .panel, .g-panel, .topbar, #garage-thumbs, #garage-rotate, .arrow-btn, .garage-tabs')) return;
  _pinchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (_pinchPts.size === 2) dragging = false;
});
addEventListener('pointermove', e => {
  if (!_pinchPts.has(e.pointerId)) return;
  const old = _pinchPts.get(e.pointerId);
  _pinchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (_pinchPts.size !== 2 || G.state !== 'photo') return;
  const other = [..._pinchPts.values()].find(p => p !== _pinchPts.get(e.pointerId));
  if (!other) return;
  const prevD = Math.hypot(old.x - other.x, old.y - other.y);
  const newD = Math.hypot(e.clientX - other.x, e.clientY - other.y);
  if (prevD > 10 && newD > 10) photoDolly(prevD / newD);
});
addEventListener('pointerup', e => _pinchPts.delete(e.pointerId));
addEventListener('pointercancel', e => _pinchPts.delete(e.pointerId));
// v1.8 Phase 4: quality-scaled showroom dressing. Checked once per
// frame in updateGarage (string compare) so preset/adaptive changes
// apply without wiring into applyGraphics (which is defined before the
// garage scene exists). Low: no dust/halos, stronger contact blob
// (shadow map is off), fainter reflection. Shadow map size follows the
// preset like the driving sun (High 2048 / Medium 1024).
let garageQualitySeen = '';
function applyGarageQuality() {
  const q = effectiveQuality();
  const size = q === 'low' ? 1024 : qualityProfile(q).shadowSize; // ultra/high 2048, medium 1024
  if (garageKeySpot && garageKeySpot.shadow.mapSize.x !== size) {
    garageKeySpot.shadow.mapSize.set(size, size);
    if (garageKeySpot.shadow.map) { garageKeySpot.shadow.map.dispose(); garageKeySpot.shadow.map = null; }
  }
  if (garageDust) garageDust.visible = q !== 'low' && save.settings.particles !== 'off';
  for (const halo of garageGlowSprites) halo.visible = q !== 'low';
  if (garageBlob) garageBlob.material.opacity = q === 'low' ? 0.58 : q === 'medium' ? 0.46 : q === 'ultra' ? 0.36 : 0.4;
  if (garageReflMat) garageReflMat.opacity = garageReflOpacity();
}
let garageDriftT = 0;
function updateGarage(dt) {
  const qKey = effectiveQuality() + '/' + save.settings.particles;
  if (qKey !== garageQualitySeen) { garageQualitySeen = qKey; applyGarageQuality(); }
  const now = performance.now();
  const rm = save.settings.reduceMotion;
  if (dragging) garageRotTarget = null; // player takes over: no fighting the drag
  if (garageRotTarget !== null && !dragging) {
    // Car-switch transition: ease back to the hero angle.
    const d = garageRotTarget - turntable.rotation.y;
    if (rm || Math.abs(d) < 0.002) { turntable.rotation.y = garageRotTarget; garageRotTarget = null; }
    else turntable.rotation.y += d * Math.min(1, dt * 3.2);
  } else if (!dragging && !rm && now - lastDragAt > 3000) {
    turntable.rotation.y += dt * 0.25; // auto-rotate when idle for 3 s
  }
  // Reveal settle after a car swap.
  if (garageRevealT < 1 && garageModel) {
    garageRevealT = Math.min(1, garageRevealT + dt / 0.55);
    const e = 1 - Math.pow(1 - garageRevealT, 3);
    garageModel.scale.setScalar(0.97 + 0.03 * e);
    garageModel.position.y = -0.05 * (1 - e);
  }
  // Loading silhouette breathes; the stage ring pulses while loading.
  if (garageSilhouette && !rm) {
    const s = 1 + Math.sin(now / 280) * 0.012;
    garageSilhouette.scale.set(s, 1, s);
  }
  if (garageStageRing) {
    garageStageRing.material.opacity = garageSilhouette && !rm
      ? 0.35 + 0.3 * Math.sin(now / 240) : 0.55; // v1.11 P4 hairline ring
  }
  if (garageDust && garageDust.visible && !rm) garageDust.rotation.y += dt * 0.012;
  for (const f of garageFlames) {
    f.material.opacity = rm ? 0.5 : 0.42 + 0.16 * Math.sin(now / 90 + f.position.x * 10);
  }
  // Phase C: the upgrade highlight ring pulses, then expires (8 s).
  if (garageHighlightMesh) {
    garageHighlightMesh.material.opacity = 0.55 + 0.35 * Math.sin(now / 180);
    if (now > garageHighlightUntil) {
      garageHighlightMesh.geometry.dispose();
      garageHighlightMesh.material.dispose();
      garageHighlightMesh.parent?.remove(garageHighlightMesh);
      garageHighlightMesh = null;
      garageHighlightTrack = null;
      selectedTrack = null;
      if (G.state === 'upgrades') refreshUpgrades();
    }
  }
  // Camera glide to the framed position + a gentle idle drift (parallax)
  // that pauses while dragging, for 4 s after a drag, in photo mode
  // (the player is composing a shot) and under reduceMotion.
  if (garageCamTarget) {
    if (!garageCamBase) garageCamBase = garageCamera.position.clone();
    const k = Math.min(1, dt * 4);
    garageCamBase.lerp(garageCamTarget.pos, k);
    garageDriftT += dt;
    const driftOn = !rm && !dragging && G.state !== 'photo' && now - lastDragAt > 4000;
    const dx = driftOn ? Math.sin(garageDriftT * 0.16) * 0.11 : 0;
    const dy = driftOn ? Math.sin(garageDriftT * 0.11 + 1.3) * 0.05 : 0;
    _gFwd.copy(garageCamTarget.look).sub(garageCamBase).normalize();
    _gRight.crossVectors(_gFwd, _gUp).normalize();
    garageCamera.position.copy(garageCamBase).addScaledVector(_gRight, dx);
    garageCamera.position.y += dy;
    garageCamera.lookAt(garageCamTarget.look.x, garageCamTarget.look.y, garageCamTarget.look.z);
  }
}
// ---- garage economy: buy / select (all failures explain why) ----
function buyCar(id) {
  // m5: validate the id against the car list FIRST — carById() falls back
  // to the Pocket Rocket for unknown ids, so without this check buyCar('bogus')
  // priced the Pocket Rocket but pushed 'bogus' into save.owned.
  if (!CARS.some(c => c.id === id)) return { ok: false, reason: `Unknown car: ${id}.` };
  const car = carById(id);
  if (save.owned.includes(id)) return { ok: false, reason: `${car.name} is already owned.` };
  // Task D: buying is the optional skip-ahead. The free path is earning
  // carUnlockAt() lifetime coins — say both numbers honestly.
  const cost = skipAheadCost(car);
  if (save.coins < cost) return { ok: false, reason: `Not enough coins to skip ahead — you have ${save.coins.toLocaleString()}, skipping to ${car.name} costs ${cost.toLocaleString()} (the rest of its ${carUnlockAt(car).toLocaleString()} lifetime coins; you're at ${lifetimeCoins().toLocaleString()}). Keep earning and it's FREE!` };
  save.coins -= cost; // spending never lowers the lifetime meter
  save.owned.push(id);
  save.stats.carsBought = (save.stats.carsBought || 0) + 1;
  persistSave();
  refreshGarage(); refreshMenu(); refreshUnlockProgress();
  checkAchievements();
  return { ok: true, reason: `${car.name} is yours — nice skip ahead!`, cost };
}
async function selectCar(id) {
  const car = carById(id);
  if (!save.owned.includes(id)) return { ok: false, reason: `${car.name} is locked — earn ${carUnlockAt(car).toLocaleString()} lifetime coins to unlock it FREE (you're at ${lifetimeCoins().toLocaleString()}), or skip ahead in the garage.` };
  if (save.selected === id && currentCar.id === id) return { ok: false, reason: `${car.name} is already selected.` };
  save.selected = id;
  persistSave();
  await loadPlayerCar(car); // the selected car is the car driven in-game
  refreshGarage(); refreshMenu();
  return { ok: true, reason: `${car.name} selected — this is the car you will drive.` };
}
function garageMsg(text, good) {
  const el = $('garage-msg');
  el.textContent = text;
  el.style.color = good ? '#7dff9a' : '#ffb3b3';
  // v1.8 Phase 4: the message sits under the sticky DRIVE button, so
  // scroll the panel to it — a buy/select result must never be off-fold.
  if (text) {
    const panel = garageEl.querySelector('.g-panel');
    if (panel) panel.scrollTop = panel.scrollHeight;
  }
}
function statBar(label, value, max, display, delta) {
  return `<div class="bar-row"><span>${label}</span><div class="bar"><i style="width:${Math.round(100 * Math.min(1, value / max))}%"></i></div><b>${display}</b>${delta ? `<span class="bar-delta ${delta.cls}">${delta.txt}</span>` : ''}</div>`;
}
// Phase C (Garage 2.0): compare-to-current delta for one stat — ▲ better
// than the selected car, ▼ worse (invert flips "lower is better", e.g.
// 0–100). Null when viewing the selected car itself (no comparison).
function vsDelta(viewed, selected, decimals, invert) {
  if (selected === null || selected === undefined) return null;
  let d = viewed - selected; if (invert) d = -d;
  if (Math.abs(d) < 0.5 * Math.pow(10, -decimals)) return { txt: '±0', cls: '' };
  return { txt: (d > 0 ? '▲ +' : '▼ ') + Math.abs(d).toFixed(decimals), cls: d > 0 ? 'up' : 'down' };
}
function refreshGarage() {
  const car = garageCar();
  const owned = save.owned.includes(car.id);
  const selected = save.selected === car.id;
  $('garage-coins').textContent = save.coins.toLocaleString();
  $('garage-car-name').textContent = car.name;
  // FIX GROUP 5 (F1): non-breaking spaces between number and unit so the
  // model line never wraps mid-unit ("4.22 m × 2.10 / m"). It may still wrap
  // at the " · " separators, which is clean.
  $('garage-car-model').textContent = `${car.model} · ${car.paintName} · ${car.length.toFixed(2)} m × ${car.width.toFixed(2)} m`;
  $('garage-car-desc').textContent = car.desc;
  // Phase C: performance rating + class on the CARS tab — the same
  // performanceRating() as the hub car card, so they can never disagree.
  const pr = performanceRating(car, carLevels(car.id));
  $('garage-rating').innerHTML = `${t('hub.performance', { n: pr.score, c: pr.cls })}<div class="prog"><i style="width:${pr.score}%"></i></div>`;
  // Phase F: rarity class tag (Starter / Rare / Epic / Legendary).
  // v1.8 Phase 4: the pill colour follows the class (was always common grey).
  const gc = $('garage-car-class');
  if (gc) {
    gc.textContent = t('hub.class', { c: carClass(car).toUpperCase() });
    const cls = carClass(car).toLowerCase();
    gc.className = 'rarity rarity-' + (cls === 'starter' ? 'common' : cls);
  }
  const eff = carStats(car, carLevels(car.id)); // garage bars show UPGRADED stats
  // Phase C: stat bars compare the viewed car against the selected car.
  const selCar = carById(save.selected);
  const selEff = selCar.id === car.id ? null : carStats(selCar, carLevels(selCar.id));
  const sv = k => (selEff ? selEff[k] : null);
  const svPct = k => (selEff ? selEff[k] * 100 : null);
  $('garage-stats').innerHTML =
    statBar('Top speed', eff.topKmh, 250, eff.topKmh.toFixed(0) + ' km/h', vsDelta(eff.topKmh, sv('topKmh'), 0)) +
    statBar('0–100', 12 - eff.zeroTo100, 9, eff.zeroTo100.toFixed(2) + ' s', vsDelta(eff.zeroTo100, sv('zeroTo100'), 2, true)) +
    statBar('Accel', eff.accel, 12, eff.accel.toFixed(1) + ' m/s²', vsDelta(eff.accel, sv('accel'), 1)) +
    statBar('Handling', eff.handling, 1.3, (eff.handling * 100).toFixed(0) + '%', vsDelta(eff.handling * 100, svPct('handling'), 0)) +
    statBar('Braking', eff.braking, 24, eff.braking.toFixed(1) + ' m/s²', vsDelta(eff.braking, sv('braking'), 1)) +
    statBar('Off-road', eff.offroad, 1, Math.round(eff.offroad * 100) + '%', vsDelta(eff.offroad * 100, svPct('offroad'), 0));
  // Phase A (A2): the left car list is GONE — it duplicated the bottom
  // thumbnail strip (same five cars, same picker). The thumbs + ‹ › arrows
  // are the only car-selection controls now.
  // No power bar: carStats() has no power figure, and the stats shown must
  // stay real — acceleration (m/s²) is the honest power-adjacent number.
  const statusEl = $('garage-status');
  statusEl.textContent = selected ? t('garage.selectedCar')
    : owned ? t('garage.ownedCar')
    : t('garage.lockedCar', { at: carUnlockAt(car).toLocaleString(), have: lifetimeCoins().toLocaleString() });
  // v1.8 Phase 4: state pill colour + stage lock badge + this car's own
  // unlock progress (the garage-next-car line below tracks the NEXT
  // locked car, which is a different car when browsing further ahead).
  statusEl.className = 'status ' + (selected ? 'is-selected' : owned ? 'is-owned' : 'is-locked');
  const lockBadge = $('garage-lock-badge');
  if (lockBadge) {
    lockBadge.classList.toggle('hidden', owned);
    if (!owned) $('garage-lock-badge-text').textContent = t('garage.freeAt', { n: carUnlockAt(car).toLocaleString() });
  }
  const unlockBar = $('garage-unlock-bar');
  if (unlockBar) {
    unlockBar.classList.toggle('hidden', owned);
    if (!owned) {
      const at = carUnlockAt(car), have = lifetimeCoins();
      const pct = Math.min(100, Math.round(100 * have / Math.max(1, at)));
      unlockBar.innerHTML = `<div class="gub-head"><span>${have.toLocaleString()} / ${at.toLocaleString()}</span><b>${pct}%</b></div>` +
        `<div class="prog"><i style="width:${pct}%"></i></div>`;
    }
  }
  refreshUnlockProgress(); // Task D: progress to the next free car
  // v1.8 Phase 4: while browsing a locked car its own unlock bar above
  // is the progress that matters; the next-car line would duplicate it.
  const nextCarEl = $('garage-next-car');
  if (nextCarEl) nextCarEl.style.display = owned ? '' : 'none';
  const buyBtn = $('btn-garage-buy'), selBtn = $('btn-garage-select');
  buyBtn.classList.toggle('hidden', owned);
  buyBtn.textContent = owned ? '' : t('garage.skipAhead', { n: skipAheadCost(car).toLocaleString() });
  selBtn.classList.toggle('hidden', !owned);
  selBtn.textContent = selected ? t('garage.selectedBtn') : t('garage.select');
  selBtn.disabled = selected;
  for (const el of document.querySelectorAll('#garage-thumbs .thumb')) {
    const id = el.dataset.car;
    el.classList.toggle('active', id === car.id);
    el.classList.toggle('locked', !save.owned.includes(id));
    el.classList.toggle('is-selected', save.selected === id);
    const tag = el.querySelector('span');
    if (tag) tag.textContent = save.selected === id ? t('common.selected')
      : save.owned.includes(id) ? t('garage.ownedTag')
      : t('garage.freeAt', { n: carUnlockAt(carById(id)).toLocaleString() });
  }
}
function openGarage() {
  garageIndex = Math.max(0, CARS.findIndex(c => c.id === (PREVIEW_CAR || save.selected)));
  // Phase 4 (R-06): the portrait stats sheet always starts collapsed.
  garageEl.classList.remove('sheet-open');
  const sb = $('btn-garage-stats');
  if (sb) { sb.textContent = t('garage.stats'); sb.setAttribute('aria-expanded', 'false'); }
  refreshGarage();
  showGarageCar(garageCar());
}
// Phase 4 (R-06): portrait garage stats sheet toggle (collapsed by default).
$('btn-garage-stats').onclick = () => {
  const open = garageEl.classList.toggle('sheet-open');
  const b = $('btn-garage-stats');
  b.textContent = open ? t('garage.statsOpen') : t('garage.stats');
  b.setAttribute('aria-expanded', String(open));
};
function stepGarage(dir) {
  garageIndex = (garageIndex + dir + CARS.length) % CARS.length;
  garageMsg('', true);
  refreshGarage();
  showGarageCar(garageCar());
}
$('garage-prev').onclick = () => stepGarage(-1);
$('garage-next').onclick = () => stepGarage(1);
for (const el of document.querySelectorAll('#garage-thumbs .thumb')) {
  el.onclick = () => {
    garageIndex = Math.max(0, CARS.findIndex(c => c.id === el.dataset.car));
    garageMsg('', true);
    refreshGarage();
    showGarageCar(garageCar());
  };
}
// Redesign Phase B: rotation controls (drag + auto-rotate still work).
$('garage-rot-l').onclick = () => { turntable.rotation.y -= 0.6; lastDragAt = performance.now(); };
$('garage-rot-r').onclick = () => { turntable.rotation.y += 0.6; lastDragAt = performance.now(); };
$('btn-garage-select').onclick = async () => { const r = await selectCar(garageCar().id); garageMsg(r.reason, r.ok); };
$('btn-garage-buy').onclick = () => { const r = buyCar(garageCar().id); garageMsg(r.reason, r.ok); if (!r.ok && musicCtl) musicCtl.stinger('error'); };
// Phase C (Garage 2.0): one tab bar shared by the four garage screens.
// Each screen's .garage-tabs div carries its own active tab (data-tab);
// the buttons navigate between the screens — the old g-actions UPGRADES /
// CUSTOMISE / PHOTO buttons are gone, the tabs replace them.
const GARAGE_TABS = [
  { id: 'cars', label: 'CARS' },
  { id: 'performance', label: 'PERFORMANCE' },
  { id: 'customise', label: 'CUSTOMISE' },
  { id: 'photo', label: 'PHOTO' },
];
function garageTabGo(id) {
  if (id === 'cars') { setState('garage'); return; }
  if (id === 'performance') { openUpgrades(garageCar().id, 'garage'); return; }
  if (id === 'customise') { if (guardUnlock('customise')) setState('customise'); return; }
  if (id === 'photo') { if (guardUnlock('photo')) takePhoto(); return; }
}
function buildGarageTabs() {
  for (const wrap of document.querySelectorAll('.garage-tabs')) {
    const active = wrap.dataset.tab;
    wrap.innerHTML = GARAGE_TABS.map(t =>
      `<button class="tab-btn${t.id === active ? ' active' : ''}" role="tab" aria-selected="${t.id === active}" data-gtab="${t.id}">${t.label}</button>`).join('');
    for (const b of wrap.querySelectorAll('[data-gtab]')) b.onclick = () => { clickSound(); garageTabGo(b.dataset.gtab); };
  }
}
buildGarageTabs();
$('btn-upg-prev').onclick = () => stepUpgradesCar(-1);
$('btn-upg-next').onclick = () => stepUpgradesCar(1);
$('btn-upgrades-back').onclick = () => setState(upgradesReturn);
$('btn-upg-buyall').onclick = () => {
  const r = buyAllUpgrades();
  const el = $('upgrades-msg');
  el.textContent = r.reason;
  el.style.color = r.ok ? '#7dff9a' : '#ffb3b3';
  if (!r.ok && musicCtl) musicCtl.stinger('error');
};
$('btn-garage-play').onclick = async () => {
  const car = garageCar();
  if (!save.owned.includes(car.id)) {
    garageMsg(`${car.name} is locked — earn ${carUnlockAt(car).toLocaleString()} lifetime coins to unlock it FREE (you're at ${lifetimeCoins().toLocaleString()}), or skip ahead above.`, false);
    return;
  }
  if (save.selected !== car.id) await selectCar(car.id);
  startRun();
};

// ---- upgrades (Phase 4: full screen, per car, real previews + bars) ----
function carLevels(id) { return save.upgrades[id] || (save.upgrades[id] = {}); }
function upgradesCar() { return carById(upgradesCarId || save.selected); }
function openUpgrades(carId, from = 'garage') {
  upgradesCarId = carById(carId || save.selected).id;
  upgradesReturn = from === 'menu' ? 'menu' : 'garage';
  // Audit m17: clear any stale message (e.g. a locked-car error from the
  // previous car) — refreshUpgrades() also clears, so every entry path is
  // covered, not just the step arrows.
  $('upgrades-msg').textContent = '';
  setState('upgrades');
}
function stepUpgradesCar(dir) {
  const i = CARS.findIndex(c => c.id === upgradesCar().id);
  upgradesCarId = CARS[(i + dir + CARS.length) % CARS.length].id;
  $('upgrades-msg').textContent = '';
  refreshUpgrades();
}
// v1.8 Phase 4: before/after bar for an upgrade row — current fill plus
// the gold segment the next level would add, on the track's primary
// stat, computed from the same carStats() as the text preview.
function upgradeBarHTML(track, car, level) {
  const lv = carLevels(car.id);
  const cur = carStats(car, { ...lv, [track.id]: level });
  const nxt = carStats(car, { ...lv, [track.id]: Math.min(MAX_UPGRADE_LEVEL, level + 1) });
  const pick = s => track.id === 'tires' ? [s.grip, 1.3]
    : track.id === 'brakes' ? [s.braking, 26]
    : track.id === 'suspension' || track.id === 'handling' ? [s.handling, 1.4]
    : [s.topKmh, 250];
  const [cv, max] = pick(cur), [nv] = pick(nxt);
  const curPct = Math.min(100, 100 * cv / max);
  const nextPct = Math.max(0, Math.min(100, 100 * nv / max) - curPct);
  return `<div class="upg-bar" aria-hidden="true"><i class="cur" style="width:${curPct.toFixed(1)}%"></i>` +
    (nextPct > 0 ? `<i class="next" style="left:${curPct.toFixed(1)}%;width:${nextPct.toFixed(1)}%"></i>` : '') + '</div>';
}
// Exact next-level effect, computed from the real stats (not the blurb).
function previewFor(track, car, level) {
  const lv = carLevels(car.id);
  const cur = carStats(car, { ...lv, [track.id]: level });
  const nxt = carStats(car, { ...lv, [track.id]: level + 1 });
  switch (track.id) {
    case 'engine': return `Top ${cur.topKmh.toFixed(0)} → <b>${nxt.topKmh.toFixed(0)} km/h</b> · 0–100 ${cur.zeroTo100.toFixed(2)} → <b>${nxt.zeroTo100.toFixed(2)} s</b>`;
    case 'tires': return `Grip ${cur.grip.toFixed(2)} → <b>${nxt.grip.toFixed(2)}</b>`;
    case 'brakes': return `Braking ${cur.braking.toFixed(1)} → <b>${nxt.braking.toFixed(1)} m/s²</b>`;
    case 'suspension': return `Handling ${cur.handling.toFixed(2)} → <b>${nxt.handling.toFixed(2)}</b> · Grip ${cur.grip.toFixed(2)} → <b>${nxt.grip.toFixed(2)}</b>`;
    case 'handling': return `Handling ${cur.handling.toFixed(2)} → <b>${nxt.handling.toFixed(2)}</b>`;
    case 'transmission': return `Top ${cur.topKmh.toFixed(0)} → <b>${nxt.topKmh.toFixed(0)} km/h</b> · 0–100 ${cur.zeroTo100.toFixed(2)} → <b>${nxt.zeroTo100.toFixed(2)} s</b>`;
  }
  return '';
}
function buyUpgrade(trackId, carId) {
  const car = carById(carId || currentCar.id);
  const track = UPGRADES.find(u => u.id === trackId);
  if (!track) return { ok: false, reason: 'Unknown upgrade.' };
  if (!save.owned.includes(car.id)) return { ok: false, reason: `${car.name} is locked — earn ${carUnlockAt(car).toLocaleString()} lifetime coins to unlock it FREE, or skip ahead in the garage.` };
  const levels = carLevels(car.id);
  const level = levels[trackId] || 0;
  if (level >= MAX_UPGRADE_LEVEL) return { ok: false, reason: `${track.name} is already maxed (Lv ${MAX_UPGRADE_LEVEL}).` };
  const cost = upgradeCost(track, level);
  if (save.coins < cost) return { ok: false, reason: `Not enough coins — ${track.name} Lv ${level + 1} costs ${cost.toLocaleString()}, you have ${save.coins.toLocaleString()}.` };
  save.coins -= cost;
  levels[trackId] = level + 1;
  save.stats.upgradesBought = (save.stats.upgradesBought || 0) + 1;
  persistSave();
  if (car.id === currentCar.id) stats = carStats(currentCar, levels); // effective stats update immediately
  refreshUpgrades();
  if (G.state === 'garage') refreshGarage();
  checkAchievements();
  return { ok: true, reason: `${track.name} upgraded to Lv ${level + 1} on the ${car.name}!` };
}
function refreshUpgrades() {
  const car = upgradesCar();
  const owned = save.owned.includes(car.id);
  // Audit m17: opening (or refreshing) the screen clears the previous
  // car's message — a locked-Storm error must not carry onto the Pocket Rocket.
  $('upgrades-msg').textContent = '';
  const levels = carLevels(car.id);
  const eff = carStats(car, levels);
  $('upgrades-title').textContent = 'UPGRADES';
  $('upg-car-name').textContent = car.name;
  const statusEl = $('upg-car-status');
  statusEl.textContent = owned
    ? (save.selected === car.id ? 'OWNED · SELECTED — this is the car you drive' : 'OWNED')
    : `LOCKED — FREE at ${carUnlockAt(car).toLocaleString()} lifetime coins (you're at ${lifetimeCoins().toLocaleString()})`;
  statusEl.style.color = owned ? '#7dff9a' : '#ffb3b3';
  $('upgrades-coins').textContent = save.coins.toLocaleString();
  // Phase D: the side column shows the car itself (the real rendered
  // showroom thumb, same asset as the garage) and a tuning summary — total
  // levels owned on this car plus the real stock → current top speed and
  // 0–100, both computed from carStats(), never typed in.
  const img = $('upg-car-img');
  if (img) { img.style.display = ''; img.src = `assets/cars/thumbs/${car.id}.webp`; img.alt = `${car.name} in the showroom`; }
  const totalLv = UPGRADES.reduce((n, t) => n + (levels[t.id] || 0), 0);
  const maxed = UPGRADES.filter(t => (levels[t.id] || 0) >= MAX_UPGRADE_LEVEL).length;
  const stock = carStats(car, {});
  const sumEl = $('upg-summary');
  if (sumEl) sumEl.innerHTML = `Tuning: <b>${totalLv} / 30</b> levels &middot; ${maxed} track${maxed === 1 ? '' : 's'} maxed<br>Top speed ${stock.topKmh.toFixed(0)} &rarr; <b>${eff.topKmh.toFixed(0)} km/h</b> &middot; 0&ndash;100 ${stock.zeroTo100.toFixed(2)} &rarr; <b>${eff.zeroTo100.toFixed(2)} s</b>`;
  $('upg-bars').innerHTML =
    statBar('Top speed', eff.topKmh, 250, eff.topKmh.toFixed(0) + ' km/h') +
    statBar('0–100', 12 - eff.zeroTo100, 9, eff.zeroTo100.toFixed(2) + ' s') +
    statBar('Handling', eff.handling, 1.4, (eff.handling * 100).toFixed(0) + '%') +
    statBar('Braking', eff.braking, 26, eff.braking.toFixed(1) + ' m/s²') +
    statBar('Grip', eff.grip, 1.3, (eff.grip * 100).toFixed(0) + '%');
  $('upgrades-list').innerHTML = UPGRADES.map(track => {
    const level = levels[track.id] || 0;
    const maxed = level >= MAX_UPGRADE_LEVEL;
    const cost = maxed ? 0 : upgradeCost(track, level);
    const pips = '●'.repeat(level) + '○'.repeat(MAX_UPGRADE_LEVEL - level);
    // Phase C: every next-level preview shows the LIVE performance-rating
    // change too (same performanceRating() as the hub + garage, before and
    // after this one level).
    const curR = performanceRating(car, levels);
    const nxtR = maxed ? curR : performanceRating(car, { ...levels, [track.id]: level + 1 });
    const next = maxed ? 'MAXED — no further levels' : `Next: ${previewFor(track, car, level)} · Rating ${curR.score} → <b>${nxtR.score}</b>`;
    const btnTxt = !owned ? 'LOCKED' : maxed ? 'MAXED' : `BUY ${cost.toLocaleString()}`;
    const selected = selectedTrack === track.id;
    const view = selected ? `<span class="upg-view">Part highlighted in the showroom — <button class="btn ghost small" data-view="${track.id}">VIEW IN SHOWROOM</button></span>` : '';
    return `<div class="upg-row${selected ? ' selected' : ''}" data-track-row="${track.id}">
      <div class="upg-info"><b>${track.name} <span style="color:#ffd98a">Lv ${level}</span></b><span>${track.desc}</span><span class="upg-prev">${next}</span>${view}</div>
      <div class="upg-pips">${pips}</div>
      <button class="btn gold small" data-track="${track.id}">${btnTxt}</button>
      ${upgradeBarHTML(track, car, level)}
    </div>`;
  }).join('');
  for (const b of document.querySelectorAll('#upgrades-list [data-track]')) {
    b.onclick = () => {
      const r = buyUpgrade(b.dataset.track, car.id);
      const el = $('upgrades-msg');
      el.textContent = r.reason;
      el.style.color = r.ok ? '#7dff9a' : '#ffb3b3';
      if (!r.ok && musicCtl) musicCtl.stinger('error'); // R-41: soft error buzz
    };
  }
  // Phase C: clicking a row (not its BUY button) selects the track — the
  // row highlights and the part is marked in the showroom (see the ring).
  for (const row of document.querySelectorAll('#upgrades-list .upg-row')) {
    row.onclick = e => { if (e.target.closest('button')) return; selectUpgradeTrack(row.dataset.trackRow); };
  }
  for (const v of document.querySelectorAll('#upgrades-list [data-view]')) {
    v.onclick = () => { setState('garage'); };
  }
  // Phase C: BUY ALL shows the exact total before buying (same greedy
  // pass as the purchase — affordable next levels in track order).
  const ba = $('btn-upg-buyall');
  const prev = buyAllPreview(car.id);
  ba.textContent = prev.count > 0 ? `BUY ALL NEXT LEVELS — ${prev.total.toLocaleString()} coins (${prev.count} track${prev.count === 1 ? '' : 's'})` : 'BUY ALL — NOTHING AFFORDABLE';
  ba.disabled = prev.count === 0 || !owned;
  ba.title = owned ? '' : 'Unlock the car first — earn lifetime coins or skip ahead in the garage';
  $('btn-upgrades-back').textContent = upgradesReturn === 'menu' ? '‹ BACK TO MENU' : '‹ BACK TO GARAGE';
}
// Phase C (Garage 2.0): buy the next level of every track the player can
// afford, in track order, one click, no confirmation. Skips maxed tracks
// and tracks that cost more than the coins left after the earlier buys.
function buyAllUpgrades(carId) {
  const car = carById(carId || upgradesCar().id);
  if (!save.owned.includes(car.id)) return { ok: false, reason: `${car.name} is locked — earn ${carUnlockAt(car).toLocaleString()} lifetime coins to unlock it FREE, or skip ahead in the garage.`, bought: [], total: 0, skipped: [] };
  const levels = carLevels(car.id);
  const bought = [], skipped = [];
  let total = 0;
  for (const track of UPGRADES) {
    const level = levels[track.id] || 0;
    if (level >= MAX_UPGRADE_LEVEL) { skipped.push(track.id); continue; }
    const cost = upgradeCost(track, level);
    if (save.coins - total < cost) { skipped.push(track.id); continue; }
    levels[track.id] = level + 1;
    total += cost;
    bought.push(track.id);
    save.stats.upgradesBought = (save.stats.upgradesBought || 0) + 1;
  }
  if (!bought.length) return { ok: false, reason: 'Nothing affordable — every next level is maxed or costs more than you have.', bought, total: 0, skipped };
  save.coins -= total;
  persistSave();
  if (car.id === currentCar.id) stats = carStats(currentCar, levels);
  refreshUpgrades();
  if (G.state === 'garage') refreshGarage();
  checkAchievements();
  return { ok: true, reason: `Bought ${bought.length} upgrade${bought.length > 1 ? 's' : ''} for ${total.toLocaleString()} coins!`, bought, total, skipped };
}
// The total the BUY ALL button shows (same greedy pass, no purchase).
function buyAllPreview(carId) {
  const car = carById(carId || upgradesCar().id);
  if (!save.owned.includes(car.id)) return { total: 0, count: 0 };
  const levels = carLevels(car.id);
  let total = 0, count = 0, remaining = save.coins;
  for (const track of UPGRADES) {
    const level = levels[track.id] || 0;
    if (level >= MAX_UPGRADE_LEVEL) continue;
    const cost = upgradeCost(track, level);
    if (remaining < cost) continue;
    remaining -= cost; total += cost; count++;
  }
  return { total, count };
}
// Phase C: the selected upgrade track — its part gets a pulsing gold ring
// on the showroom car (applied in showGarageCar, so it survives car flips).
let selectedTrack = null;
let garageHighlightTrack = null;
let garageHighlightMesh = null;
let garageHighlightUntil = 0;
function selectUpgradeTrack(trackId) {
  selectedTrack = selectedTrack === trackId ? null : trackId;
  garageHighlightTrack = selectedTrack;
  if (selectedTrack) {
    garageHighlightUntil = performance.now() + 8000;
    // The showroom shows the car being tuned, so the ring lands on it.
    garageIndex = Math.max(0, CARS.findIndex(c => c.id === upgradesCar().id));
  }
  refreshUpgrades();
}
// Ring position per track, in model space (front +Z, rear −Z — same
// convention as the spoiler/stickers in applyCustomParts).
function highlightPos(track, car) {
  switch (track) {
    case 'engine': return { x: 0, y: car.height * 0.72, z: car.length * 0.30, rx: 0, ry: 0 };
    case 'tires': return { x: -car.width * 0.52, y: 0.34, z: car.length * 0.30, rx: 0, ry: Math.PI / 2 };
    case 'brakes': return { x: car.width * 0.52, y: 0.34, z: car.length * 0.30, rx: 0, ry: Math.PI / 2 };
    case 'suspension': return { x: car.width * 0.52, y: 0.30, z: -car.length * 0.05, rx: 0, ry: Math.PI / 2 };
    case 'handling': return { x: 0, y: car.height * 0.55, z: car.length * 0.34, rx: 0, ry: 0 };
    case 'transmission': return { x: 0, y: 0.32, z: 0, rx: Math.PI / 2, ry: 0 };
    default: return { x: 0, y: car.height * 0.6, z: 0, rx: 0, ry: 0 };
  }
}
function applyGarageHighlight(model, car) {
  if (!garageHighlightTrack) return;
  // The deadline can pass while the ring was never built (the player sat
  // in upgrades past 8 s) — drop it instead of flashing a stale ring.
  if (performance.now() > garageHighlightUntil) { garageHighlightTrack = null; selectedTrack = null; return; }
  const p = highlightPos(garageHighlightTrack, car);
  const ring = new THREE.Mesh(_ownGeo(new THREE.TorusGeometry(0.5, 0.045, 12, 40)),
    _ownMat(new THREE.MeshBasicMaterial({ color: 0xffc400, transparent: true, opacity: 0.9 })));
  ring.name = 'GarageHighlight';
  ring.position.set(p.x, p.y, p.z);
  ring.rotation.set(p.rx, p.ry, 0);
  model.add(ring);
  garageHighlightMesh = ring;
}


// ================= PHASE 5 SCREENS =================
function guardUnlock(key) {
  const u = KIDS.unlocks(save);
  if (u[key]) return true;
  showToast(KIDS.unlockHint(key));
  return false;
}
function refreshOnboard() {
  const names = $('onboard-names');
  names.innerHTML = KIDS.PRESET_NAMES.map(n => `<button class="name-pick${save.profile.name === n ? ' sel' : ''}" data-name="${n}">${n}</button>`).join('');
  for (const b of names.querySelectorAll('[data-name]')) b.onclick = () => { save.profile.name = b.dataset.name; $('onboard-name-input').value = b.dataset.name; refreshOnboard(); };
  const avs = $('onboard-avatars');
  avs.innerHTML = KIDS.AVATARS.map(a => `<button class="avatar-pick${save.profile.avatarId === a.id ? ' sel' : ''}" data-av="${a.id}"><span class="glyph" style="color:${a.color}">${avatarSvg(a.id)}</span><span>${a.name}</span></button>`).join('');
  for (const b of avs.querySelectorAll('[data-av]')) b.onclick = () => { save.profile.avatarId = b.dataset.av; refreshOnboard(); };
  const hel = $('onboard-helmets');
  hel.innerHTML = KIDS.HELMET_COLORS.map(c => `<button class="helmet-pick${save.profile.helmetColor === c ? ' sel' : ''}" data-c="${c}" style="background:${c}" aria-label="Helmet colour ${c}"></button>`).join('');
  for (const b of hel.querySelectorAll('[data-c]')) b.onclick = () => { save.profile.helmetColor = b.dataset.c; refreshOnboard(); };
  $('onboard-name-input').value = save.profile.name || '';
}
// Phase E: profile badges = the Epic and Legendary achievements this
// player has actually unlocked. Anything less is not a badge; if none are
// unlocked yet the row says so honestly instead of showing empty slots.
function profileBadgesHTML() {
  const badges = ACHIEVEMENTS.filter(a => (a.rarity === 'epic' || a.rarity === 'legendary') && save.achievements[a.id]);
  if (!badges.length) return '<span class="sub">No badges yet — unlock an Epic or Legendary achievement to earn one!</span>';
  return badges.map(a => `<span class="badge rarity-${a.rarity}">${a.svg || ''} ${a.name}</span>`).join('');
}
function refreshProfile() {
  const av = KIDS.avatarById(save.profile.avatarId);
  const xpP = KIDS.xpProgress(save);
  const bests = Object.entries(save.bestByMap || {}).map(([m, d]) => `${mapById(m).name}: ${d.toLocaleString()} m`).join(' · ') || 'No runs yet';
  // Phase E: favourite car = the car with the most upgrade levels bought
  // (a real number from the save); ties go to the car currently selected.
  // No per-car distance is tracked, so nothing is invented here.
  let favCar = carById(save.selected), favLevels = -1;
  for (const c of CARS) {
    const lv = Object.values(save.upgrades[c.id] || {}).reduce((n, v) => n + v, 0);
    if (lv > favLevels) { favLevels = lv; favCar = c; }
  }
  const st = save.stats;
  $('profile-body').innerHTML = `<div class="profile-avatar" style="color:${av.color}">${avatarSvg(av.id)}</div>
    <div style="font-size:22px;font-weight:800">${save.profile.name} <span style="color:${save.profile.helmetColor}">●</span></div>
    <div>Level ${save.level} · ${xpP.into} / ${xpP.need} XP to Level ${Math.min(50, save.level + 1)}</div>
    <div class="xp-bar"><i style="width:${Math.round(100 * xpP.into / xpP.need)}%"></i></div>
    <div>Best distance: ${save.best.toLocaleString()} m · Coins: ${save.coins.toLocaleString()} · Runs: ${save.stats.runs || 0}</div>
    <div style="font-size:13px;color:var(--text-dim)">${bests}</div>
    <h3>YOUR STATS</h3>
    <div id="profile-stats" class="stats prof-stats">
      <div><div class="k">TOTAL DISTANCE</div><div class="v" id="prof-total-dist">${(st.totalDistance || 0).toLocaleString()} m</div></div>
      <div><div class="k">BEST COMBO</div><div class="v" id="prof-best-combo">x${st.bestCombo || 1}</div></div>
      <div><div class="k">NEAR MISSES</div><div class="v" id="prof-near-misses">${st.totalNearMisses || 0}</div></div>
      <div><div class="k">FAVOURITE CAR</div><div class="v" id="prof-fav-car" style="font-size:18px;">${favCar.name}</div></div>
    </div>
    <div class="sub" id="prof-fav-note">Favourite = most upgraded car${favLevels > 0 ? ` (${favLevels} upgrade level${favLevels === 1 ? '' : 's'})` : ' — no upgrades bought yet, showing your selected car'}.</div>
    <h3>BADGES</h3>
    <div id="profile-badges" class="badge-row">${profileBadgesHTML()}</div>
    <h3>LEVEL REWARDS — 1 TO 50</h3>
    <div class="sub">Rewards are granted the moment you level up. Claimed rows are yours; upcoming rows show what is next.</div>
    <div id="profile-levels" class="level-list">${LEVEL_REWARDS.map(r => {
      const claimed = r.level <= save.level;
      const cur = r.level === save.level;
      return `<div class="level-row${claimed ? ' claimed' : ''}${cur ? ' current' : ''}"><span class="lv">LV ${r.level}</span><span class="lv-name">${r.name}</span><span class="lv-state">${claimed ? '✓ CLAIMED' : 'UPCOMING'}</span></div>`;
    }).join('')}</div>
    <div class="set-row"><label>Change name</label><input type="text" id="profile-name-input" maxlength="12" value="${save.profile.name}"><button class="btn ghost small" id="btn-profile-name">SAVE NAME</button></div>
    <div class="set-row"><label>Helmet colour</label><div>${KIDS.HELMET_COLORS.map(c => `<button class="helmet-pick${save.profile.helmetColor === c ? ' sel' : ''}" data-c="${c}" style="background:${c}"></button>`).join('')}</div></div>`;
  const saveName = $('btn-profile-name');
  if (saveName) saveName.onclick = () => { const v = $('profile-name-input').value.trim(); if (v) { save.profile.name = v.slice(0, 12); persistSave(); showToast(`Name saved: ${save.profile.name}`); refreshProfile(); refreshMenu(); } };
  for (const b of document.querySelectorAll('#profile-body [data-c]')) b.onclick = () => { save.profile.helmetColor = b.dataset.c; persistSave(); refreshProfile(); };
  // Local leaderboard (R-35): this device's profiles, sorted by best distance.
  const all = [{ name: save.profile.name, avatarId: save.profile.avatarId, best: save.best, coins: save.coins, current: true },
    ...(save.profiles || []).map(pr => ({ name: pr.name, avatarId: pr.avatarId, best: pr.best || 0, coins: pr.coins || 0 }))];
  all.sort((a, b) => b.best - a.best);
  $('profile-leaderboard').innerHTML = `<h3>LEADERBOARD — THIS DEVICE</h3>` + all.map((pr, i) =>
    `<div class="quest-card"><span>${i + 1}.</span><span class="avatar-inline" style="color:${KIDS.avatarById(pr.avatarId).color}">${avatarSvg(pr.avatarId)}</span><div style="flex:1"><b>${pr.name}${pr.current ? ' (you)' : ''}</b><br><span>Best ${pr.best.toLocaleString()} m · ${pr.coins.toLocaleString()} coins</span></div></div>`).join('');
}
// Phase E (V2 overhaul): Local Leaderboard — per map AND per mode, built
// only from this device's players. Every profile snapshot carries its own
// bestByMap / bestTimeByMap / missions (see PROFILE_SAVE_KEYS), so each
// map/mode cell is a real recorded best; a legacy second player without
// those fields simply has no runs there. No network, no fake entries: a
// map/mode with no runs yet shows an honest empty state.
let lbMode = 'endless', lbMap = 'all';
const LB_MODES = [['endless', 'ENDLESS'], ['timetrial', 'TIME TRIAL'], ['missions', 'MISSIONS'], ['daily', 'DAILY']];
function allLocalPlayers() {
  const cur = { name: save.profile.name, avatarId: save.profile.avatarId, current: true,
    best: save.best, coins: save.coins,
    bestByMap: save.bestByMap || {}, bestTimeByMap: save.bestTimeByMap || {}, missions: save.missions || {} };
  const others = (save.profiles || []).map(pr => ({ name: pr.name, avatarId: pr.avatarId, current: false,
    best: pr.best || 0, coins: pr.coins || 0,
    bestByMap: pr.bestByMap || {}, bestTimeByMap: pr.bestTimeByMap || {}, missions: pr.missions || {} }));
  return [cur, ...others];
}
// Ranked rows for one mode + map. `value` is null when that player has no
// run on this map/mode yet — nulls sort last and are never shown as a score.
function leaderboardRows(mode, mapId) {
  // Phase F: Daily Challenge — the current player's best TODAY (only
  // today's run counts; other profiles have no daily best on this device).
  if (mode === 'daily') {
    const d = save.dailyChallenge || {};
    return allLocalPlayers()
      .filter(pr => pr.current && d.date === todayStr() && (d.best || 0) > 0 && (mapId === 'all' || d.mapId === mapId))
      .map(pr => ({ ...pr, value: d.best, label: `${d.best.toLocaleString()} m` }));
  }
  const rows = allLocalPlayers().map(pr => {
    if (mode === 'endless') {
      const v = mapId === 'all' ? (pr.best || 0) : (pr.bestByMap[mapId] || 0);
      return { ...pr, value: v > 0 ? v : null, label: v > 0 ? `${v.toLocaleString()} m` : null };
    }
    if (mode === 'timetrial') {
      const times = mapId === 'all' ? Object.values(pr.bestTimeByMap) : [pr.bestTimeByMap[mapId]];
      const best = times.filter(t => typeof t === 'number').sort((a, b) => a - b)[0];
      return { ...pr, value: best !== undefined ? best : null, label: best !== undefined ? fmtTime(best) : null };
    }
    // missions: completed missions on this map (ids are `<map>-<n>`), or all 25.
    const ids = MISSIONS.filter(m => mapId === 'all' || m.map === mapId).map(m => m.id);
    const n = ids.filter(id => pr.missions[id]?.completed).length;
    return { ...pr, value: n > 0 ? n : null, label: n > 0 ? `${n} / ${ids.length}` : null };
  });
  const withRuns = rows.filter(r => r.value !== null);
  if (mode === 'timetrial') withRuns.sort((a, b) => a.value - b.value);
  else withRuns.sort((a, b) => b.value - a.value);
  return withRuns;
}
function refreshLeaderboard() {
  const mf = $('lb-mode-filters');
  if (mf) {
    mf.innerHTML = LB_MODES.map(([id, label]) => `<button class="chip-btn${lbMode === id ? ' sel' : ''}" data-lbmode="${id}">${label}</button>`).join('');
    for (const b of mf.querySelectorAll('[data-lbmode]')) b.onclick = () => { lbMode = b.dataset.lbmode; refreshLeaderboard(); };
  }
  const pf = $('lb-map-filters');
  if (pf) {
    const maps = [['all', 'ALL MAPS'], ...MAPS.map(m => [m.id, m.name.toUpperCase()])];
    pf.innerHTML = maps.map(([id, label]) => `<button class="chip-btn${lbMap === id ? ' sel' : ''}" data-lbmap="${id}">${label}</button>`).join('');
    for (const b of pf.querySelectorAll('[data-lbmap]')) b.onclick = () => { lbMap = b.dataset.lbmap; refreshLeaderboard(); };
  }
  const rows = leaderboardRows(lbMode, lbMap);
  const modeLabel = (LB_MODES.find(m => m[0] === lbMode) || [])[1] || lbMode.toUpperCase();
  const mapLabel = lbMap === 'all' ? 'All maps' : (mapById(lbMap) || {}).name || lbMap;
  const list = $('lb-list');
  if (!list) return;
  if (!rows.length) {
    list.innerHTML = `<div class="lb-empty">No runs on ${mapLabel} in ${modeLabel} yet — be the first! Your best run will appear here.</div>`;
    return;
  }
  list.innerHTML = rows.map((r, i) => {
    return `<div class="lb-row"><span class="lb-rank rank-${i + 1}">${i + 1}</span><span class="avatar-inline" style="color:${KIDS.avatarById(r.avatarId).color}">${avatarSvg(r.avatarId)}</span><div style="flex:1"><b>${r.name}${r.current ? ' (you)' : ''}</b><br><span>${modeLabel} · ${mapLabel}</span></div><b class="lb-value">${r.label}</b></div>`;
  }).join('');
}
function questCardHTML(q, list) {
  const def = KIDS.questDef(q.id); if (!def) return '';
  const pct = Math.min(100, Math.round(100 * q.progress / def.target));
  const ring = `<svg class="quest-ring" viewBox="0 0 44 44"><circle cx="22" cy="22" r="18" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="5"/><circle cx="22" cy="22" r="18" fill="none" stroke="${q.done ? '#3ddc84' : '#35d0ff'}" stroke-width="5" stroke-dasharray="${(pct / 100 * 113).toFixed(1)} 113" transform="rotate(-90 22 22)"/></svg>`;
  return `<div class="quest-card">${ring}<div style="flex:1"><b>${def.name}</b><br><span>${def.desc} — ${q.progress}/${def.target} · +${def.rewardCoins} coins, +${def.rewardXp} XP</span></div>${q.done && !q.claimed ? `<button class="btn gold small" data-claim="${q.id}">CLAIM</button>` : q.claimed ? '<span>✓ CLAIMED</span>' : ''}</div>`;
}
function refreshQuests() {
  KIDS.ensureQuests(save, todayStr());
  $('quest-streak').innerHTML = `Streak: <b>${save.streak.count} day${save.streak.count === 1 ? '' : 's'}</b> — missing a day pauses it, never resets it. Streak-save tokens: ${save.streak.saves}/3.`;
  $('quest-list').innerHTML = save.quests.daily.map(q => questCardHTML(q)).join('') || '<div class="sub">No quests today — come back tomorrow!</div>';
  $('quest-weekly').innerHTML = save.quests.weekly.map(q => questCardHTML(q)).join('');
  const grace = save.quests.graceDaily || [];
  $('quest-grace').innerHTML = grace.length ? `<h3>YESTERDAY — STILL CLAIMABLE</h3>` + grace.map(q => questCardHTML(q)).join('') : '';
  for (const b of document.querySelectorAll('#quests [data-claim]')) b.onclick = () => { const r = KIDS.claimQuest(save, b.dataset.claim); persistSave(); noteCoinsEarned(); showToast(r.reason); if (r.ok) { blip(700, 1100, 0.15); } refreshQuests(); refreshMenu(); };
}
function refreshRoadPass() {
  const have = KIDS.roadPassTierForXp(save.xp || 0);
  // Phase F: the season themes the screen — name + tagline up top, then
  // the real 30-tier track (same rewards as before, no invented tiers).
  $('roadpass-list').innerHTML = `<div class="sub" id="roadpass-season">Season ${SEASON.number} — ${SEASON.name} · ${SEASON.tagline}</div><div class="sub">You are at Tier ${have} / ${ROAD_PASS_TIERS} · ${save.xp.toLocaleString()} XP</div>` +
    Array.from({ length: ROAD_PASS_TIERS }, (_, i) => i + 1).map(t => {
      const r = roadPassReward(t);
      const claimed = (save.roadPass.claimedTiers || []).includes(t);
      const unlocked = t <= have;
      return `<div class="quest-card"><span>${claimed ? '✓' : unlocked ? '○' : ICON_LOCK}</span><div style="flex:1"><b>Tier ${t}</b><br><span>${r.name}</span></div>${unlocked && !claimed ? `<button class="btn gold small" data-tier="${t}">CLAIM</button>` : claimed ? '<span>CLAIMED</span>' : ''}</div>`;
    }).join('');
  for (const b of document.querySelectorAll('#roadpass [data-tier]')) b.onclick = () => { const r = KIDS.claimRoadPass(save, +b.dataset.tier); persistSave(); noteCoinsEarned(); showToast(r.reason); refreshRoadPass(); };
}
function refreshCollection() {
  const pct = KIDS.collectionPct(save);
  $('collection-pct').innerHTML = `<div style="font-size:18px;font-weight:800">Collection ${pct.pct}% — ${pct.found} / ${pct.total} found</div>
    <div class="sub">Found items show in full colour. Not-found items show as a silhouette — the hint under each group says where it comes from.</div>`;
  // Phase E: four groups (paints / wheels / stickers / titles) with a
  // per-group count and an honest "where it comes from" hint. A found item
  // shows its real look (paint swatch, sticker glyph, trophy); a missing
  // item shows a grey silhouette (?) and its name, never a fake preview.
  const paintSwatch = p => (save.collection.paints || []).includes(p.id) || p.id === 'arctic-white'
    ? `<span class="coll-swatch" style="background:${p.hex}"></span>` : '<span class="coll-swatch missing">?</span>';
  const item = (name, id, found, inner) => `<div class="coll-item${found ? '' : ' missing'}"><span class="glyph">${inner}</span><span>${name}</span></div>`;
  const paints = (save.collection.paints || []);
  const stickers = (save.collection.stickers || []);
  const titles = (save.collection.titles || []);
  const g = pct.groups;
  $('collection-list').innerHTML =
    `<h3>PAINTS — ${g.paints.found} / ${g.paints.total}</h3><div class="sub">Earned from level rewards, the spin wheel and the shop (gems).</div>` +
    KIDS.PAINTS.map(p => item(p.name, p.id, p.id === 'arctic-white' || paints.includes(p.id), paintSwatch(p))).join('') +
    `<h3>WHEELS — ${g.wheels.found} / ${g.wheels.total}</h3><div class="sub">Earned from level rewards, the spin wheel and the shop (gems).</div>` +
    KIDS.WHEEL_STYLES.filter(w => w !== 'standard').map(w => item(w, 'wheels:' + w, paints.includes('wheels:' + w), paints.includes('wheels:' + w) ? '◉' : '?')).join('') +
    `<h3>STICKERS — ${g.stickers.found} / ${g.stickers.total}</h3><div class="sub">Earned from level rewards, Road Pass tiers, the spin wheel and the shop (coins).</div>` +
    KIDS.STICKERS.map(sid => item(sid.replace(/-/g, ' '), sid, stickers.includes(sid), stickers.includes(sid) ? ICON_STAR : '?')).join('') +
    `<h3>TITLES — ${g.titles.found} / ${g.titles.total}</h3><div class="sub">Earned from level rewards — and Spin Star only from the spin wheel.</div>` +
    KIDS.COLLECTION_TITLES.map(t => { const id = t.toLowerCase().replace(/ /g, '-'); return item(t, id, titles.includes(id), titles.includes(id) ? ICON_TROPHY : '?'); }).join('');
}
// Phase E: collection obtainability audit — every collection item must be
// obtainable through a real path in the game (level reward, shop, spin
// wheel or Road Pass). Returns the items with NO path at all, so a test can
// fail the build if the collection ever disagrees with what the garage and
// shop actually grant.
function collectionAudit() {
  const levelIds = new Set();
  for (const r of LEVEL_REWARDS) {
    if (r.type === 'paint' || r.type === 'sticker' || r.type === 'title') levelIds.add(r.id);
    if (r.type === 'wheels') levelIds.add('wheels:' + r.id);
  }
  const shopIds = new Set();
  for (const item of SHOP_ITEMS) {
    if (item.kind === 'paint') shopIds.add(item.ref);
    if (item.kind === 'wheels') shopIds.add('wheels:' + item.ref);
    if (item.kind === 'sticker') shopIds.add(item.ref);
  }
  const roadPassIds = new Set();
  for (let t = 1; t <= ROAD_PASS_TIERS; t++) {
    const r = roadPassReward(t);
    if (r.type === 'sticker') roadPassIds.add(r.id);
  }
  const pathFor = id => {
    const paths = [];
    if (id === 'arctic-white') paths.push('factory paint');
    if (levelIds.has(id)) paths.push('level reward');
    if (shopIds.has(id)) paths.push('shop');
    if (roadPassIds.has(id)) paths.push('road pass');
    if (id.startsWith('wheels:')) paths.push('spin wheel');
    else if (KIDS.PAINTS.some(p => p.id === id) || KIDS.STICKERS.includes(id)) paths.push('spin wheel');
    if (id === 'spin-star') paths.push('spin wheel');
    return paths;
  };
  const all = [
    ...KIDS.PAINTS.map(p => p.id),
    ...KIDS.WHEEL_STYLES.filter(w => w !== 'standard').map(w => 'wheels:' + w),
    ...KIDS.STICKERS,
    ...KIDS.COLLECTION_TITLES.map(t => t.toLowerCase().replace(/ /g, '-')),
  ];
  const missing = all.filter(id => pathFor(id).length === 0);
  return { total: all.length, missing, items: all.map(id => ({ id, paths: pathFor(id) })) };
}
function refreshCustomise() {
  const car = garageCar();
  const c = save.custom[car.id] = save.custom[car.id] || { paint: car.paintName, finish: 'gloss', wheels: 'standard', underglow: null, spoiler: false, plate: 'APX 001', stickers: [], flame: null, tint: 'clear' };
  if (c.tint === undefined) c.tint = 'clear'; // Phase C: old saves lack tint
  const ownedPaints = ['arctic-white', ...(save.collection.paints || []).filter(x => !x.startsWith('wheels:'))];
  const ownedWheels = ['standard', ...(save.collection.paints || []).filter(x => x.startsWith('wheels:')).map(x => x.slice(7))];
  const row = (label, inner) => `<div class="custom-row"><b>${label}</b>${inner}</div>`;
  $('customise-body').innerHTML = `<div class="sub">Customising the <b>${car.name}</b> — changes show on the car right away and are saved.</div>` +
    row('Paint', KIDS.PAINTS.filter(p => ownedPaints.includes(p.id)).map(p => `<button class="swatch${(c.paint === p.id || c.paint === p.name) ? ' sel' : ''}" data-paint="${p.id}" style="background:${p.hex}" title="${p.name}" aria-label="${p.name}"></button>`).join('') + `<span class="custom-note"><b>${(KIDS.PAINTS.find(p => p.id === c.paint || p.name === c.paint) || {}).name || car.paintName}</b> · ${ownedPaints.length} paints owned — earn more from levels and spins!</span>`) +
    row('Finish', KIDS.FINISHES.map(f => `<button class="chip-btn${c.finish === f ? ' sel' : ''}" data-finish="${f}">${f}</button>`).join('')) +
    row('Wheels', ownedWheels.map(w => `<button class="chip-btn${c.wheels === w ? ' sel' : ''}" data-wheels="${w}">${w}</button>`).join('')) +
    row('Underglow', `<button class="chip-btn${!c.underglow ? ' sel' : ''}" data-glow="">OFF</button>` + KIDS.UNDERGLOW.filter(Boolean).map(g => `<button class="swatch${c.underglow === g ? ' sel' : ''}" data-glow="${g}" style="background:${g}"></button>`).join('')) +
    row('Spoiler', `<button class="chip-btn${c.spoiler ? ' sel' : ''}" data-spoiler="1">${c.spoiler ? 'ON ✓' : 'OFF'}</button>`) +
    row('Plate', KIDS.PLATES.map(pl => `<button class="chip-btn${c.plate === pl ? ' sel' : ''}" data-plate="${pl}">${pl}</button>`).join('') + `<span style="font-size:13px">Preset plates only — keeps it safe.</span>`) +
    row('Stickers', KIDS.STICKERS.filter(sid => (save.collection.stickers || []).includes(sid)).map(sid => `<button class="chip-btn${c.stickers.includes(sid) ? ' sel' : ''}" data-sticker="${sid}">${sid.replace(/-/g, ' ')}</button>`).join('') || '<span style="font-size:13px">No stickers yet — earn them from levels!</span>') +
    row('Exhaust flame', `<button class="chip-btn${!c.flame ? ' sel' : ''}" data-flame="">OFF</button>` + KIDS.FLAMES.filter(Boolean).map(f => `<button class="swatch${c.flame === f ? ' sel' : ''}" data-flame="${f}" style="background:${f}"></button>`).join('')) +
    row('Window tint', Object.entries(TINTS).map(([id, t]) => `<button class="chip-btn${(c.tint || 'clear') === id ? ' sel' : ''}" data-tint="${id}">${t.label}</button>`).join('') + `<span style="font-size:13px">Darkens the windows — shows on the car right away.</span>`);
  const apply = async () => { persistSave(); applyCustomToCar(car); await showGarageCar(car); };
  for (const b of document.querySelectorAll('#customise [data-paint]')) b.onclick = () => { c.paint = b.dataset.paint; apply(); refreshCustomise(); };
  for (const b of document.querySelectorAll('#customise [data-finish]')) b.onclick = () => { c.finish = b.dataset.finish; apply(); refreshCustomise(); };
  for (const b of document.querySelectorAll('#customise [data-wheels]')) b.onclick = () => { c.wheels = b.dataset.wheels; apply(); refreshCustomise(); };
  for (const b of document.querySelectorAll('#customise [data-glow]')) b.onclick = () => { c.underglow = b.dataset.glow || null; apply(); refreshCustomise(); };
  for (const b of document.querySelectorAll('#customise [data-spoiler]')) b.onclick = () => { c.spoiler = !c.spoiler; apply(); refreshCustomise(); };
  for (const b of document.querySelectorAll('#customise [data-plate]')) b.onclick = () => { c.plate = b.dataset.plate; apply(); refreshCustomise(); };
  for (const b of document.querySelectorAll('#customise [data-sticker]')) b.onclick = () => { const i = c.stickers.indexOf(b.dataset.sticker); if (i >= 0) c.stickers.splice(i, 1); else c.stickers.push(b.dataset.sticker); apply(); refreshCustomise(); };
  for (const b of document.querySelectorAll('#customise [data-flame]')) b.onclick = () => { c.flame = b.dataset.flame || null; apply(); refreshCustomise(); };
  for (const b of document.querySelectorAll('#customise [data-tint]')) b.onclick = () => { c.tint = b.dataset.tint; apply(); refreshCustomise(); };
}
// Phase C (Garage 2.0): reset one car's look to its factory defaults.
function resetCustomise(carId) {
  const car = carById(carId || garageCar().id);
  save.custom[car.id] = { paint: car.paintName, finish: 'gloss', wheels: 'standard', underglow: null, spoiler: false, plate: 'APX 001', stickers: [], flame: null, tint: 'clear' };
  persistSave();
  applyCustomToCar(car);
  showGarageCar(car);
  if (G.state === 'customise') refreshCustomise();
  return { ok: true, reason: `${car.name} is back to its factory look.` };
}
function refreshSpin(keepResult) {
  $('spin-odds').textContent = 'Odds before you open: ' + spinOddsText() + '. Free — no payments, ever. Spins left: ' + (save.spin.spinsAvailable || 0);
  if (!keepResult) $('spin-result').textContent = '';
  $('btn-spin-open').disabled = (save.spin.spinsAvailable || 0) <= 0;
  $('btn-spin-open').textContent = (save.spin.spinsAvailable || 0) > 0 ? 'OPEN CRATE' : 'NO SPINS — DRIVE 500 m+ TO EARN ONE';
}
function openSpin() {
  if ((save.spin.spinsAvailable || 0) <= 0) { showToast('No spins left — finish a 500 m+ run to earn one!'); return { ok: false, reason: 'No spins.' }; }
  const prize = KIDS.spinOnce(save);
  persistSave();
  noteCoinsEarned(); // Task D: a coin prize can cross a car milestone
  $('spin-result').textContent = `You won: ${prize.name}!`;
  blip(700, 1400, 0.3); refreshSpin(true);
  return { ok: true, prize };
}
// Phase C (Garage 2.0): photo mode — free camera (drag orbit, wheel/pinch
// zoom), FOV, filters, time of day. The filter is a live CSS filter on
// the canvas AND baked into the saved PNG via a 2D canvas.
const PHOTO_FILTERS = {
  none: 'none',
  vivid: 'saturate(1.6) contrast(1.12)',
  warm: 'sepia(0.35) saturate(1.3)',
  mono: 'grayscale(1) contrast(1.05)',
  // Task H: weather-look filters (auto-picked in takePhoto when the
  // player has not chosen a filter and weather is live).
  rainy: 'saturate(0.75) contrast(1.08) brightness(0.92) hue-rotate(-8deg)',
  snowy: 'saturate(0.55) contrast(1.05) brightness(1.12)',
  sandy: 'sepia(0.45) saturate(1.25) contrast(1.05) brightness(1.03)',
};
const PHOTO_WEATHER_FILTER = { rain: 'rainy', fogbank: 'snowy', snowfall: 'snowy', sandstorm: 'sandy', heathaze: 'sandy' };
// v1.8 Phase 4: 'day' IS the showroom default (resetPhotoView restores
// it exactly); sunset/night also tint the studio wall/floor/fill so the
// whole room re-lights, not just the car.
const PHOTO_TOD = {
  day: { bg: 0x080c1e, hemiSky: 0xc4d6ff, hemiGround: 0x141a2e, hemiInt: 0.42, keyColor: 0xffffff, keyInt: 225, rimColor: 0x8fc8e8, rimInt: 130, fillColor: 0xe8f1ff, fillInt: 0.3, wall: 0xffffff, floor: 0xffffff }, // v1.11 P4 = showroom default rig
  sunset: { bg: 0x33122e, hemiSky: 0xffb0a0, hemiGround: 0x241018, hemiInt: 0.5, keyColor: 0xff9a5c, keyInt: 300, rimColor: 0xff5d8f, rimInt: 220, fillColor: 0xffd9c4, fillInt: 0.32, wall: 0xd8a8b8, floor: 0xc9a4ae },
  night: { bg: 0x04050d, hemiSky: 0x8fb0ff, hemiGround: 0x0a0c18, hemiInt: 0.28, keyColor: 0x9db8ff, keyInt: 150, rimColor: 0x35d0ff, rimInt: 260, fillColor: 0xa8c4ff, fillInt: 0.2, wall: 0x5a6ea8, floor: 0x54648f },
};
let photoFilter = 'none', photoFov = 50, photoTod = 'day';
function applyPhotoEnv() {
  const t = PHOTO_TOD[photoTod] || PHOTO_TOD.day;
  garageScene.background.setHex(t.bg);
  garageScene.fog.color.setHex(t.bg);
  if (garageHemi) { garageHemi.color.setHex(t.hemiSky); garageHemi.groundColor.setHex(t.hemiGround); garageHemi.intensity = t.hemiInt; }
  if (garageKeySpot) { garageKeySpot.color.setHex(t.keyColor); garageKeySpot.intensity = t.keyInt; }
  if (garageRimSpot) { garageRimSpot.color.setHex(t.rimColor); garageRimSpot.intensity = t.rimInt; }
  if (garageFill) { garageFill.color.setHex(t.fillColor); garageFill.intensity = t.fillInt; }
  if (garageWallMat) garageWallMat.color.setHex(t.wall);
  if (garageFloorMat) garageFloorMat.color.setHex(t.floor);
}
function setPhotoTimeOfDay(mode) {
  if (!PHOTO_TOD[mode]) return false;
  photoTod = mode;
  applyPhotoEnv();
  for (const b of document.querySelectorAll('#photo-tod [data-tod]')) b.classList.toggle('sel', b.dataset.tod === mode);
  return true;
}
function setPhotoFilter(id) {
  if (!PHOTO_FILTERS[id]) return false;
  photoFilter = id;
  renderer.domElement.style.filter = PHOTO_FILTERS[id];
  for (const b of document.querySelectorAll('#photo-filters [data-filter]')) b.classList.toggle('sel', b.dataset.filter === id);
  return true;
}
function setPhotoFov(v) {
  photoFov = Math.max(30, Math.min(70, Math.round(v)));
  garageCamera.fov = photoFov;
  garageCamera.updateProjectionMatrix();
  const el = $('photo-fov-val'); if (el) el.textContent = photoFov + '°';
  const inp = $('photo-fov'); if (inp) inp.value = String(photoFov);
  return photoFov;
}
// Restore the showroom camera + lighting when leaving photo mode.
function resetPhotoView() {
  photoFilter = 'none'; photoTod = 'day'; photoFov = 50;
  renderer.domElement.style.filter = '';
  garageCamera.fov = 50;
  garageCamera.updateProjectionMatrix();
  applyPhotoEnv();
  const inp = $('photo-fov'); if (inp) inp.value = '50';
  const fv = $('photo-fov-val'); if (fv) fv.textContent = '50°';
  for (const b of document.querySelectorAll('#photo-filters [data-filter]')) b.classList.toggle('sel', b.dataset.filter === 'none');
  for (const b of document.querySelectorAll('#photo-tod [data-tod]')) b.classList.toggle('sel', b.dataset.tod === 'day');
}
async function takePhoto() {
  try {
    // Task H: match the photo look to live weather unless a filter was chosen.
    if (photoFilter === 'none' && weatherDirector.type && PHOTO_WEATHER_FILTER[weatherDirector.type]) {
      setPhotoFilter(PHOTO_WEATHER_FILTER[weatherDirector.type]);
    }
    const inGarage = ['garage', 'upgrades', 'customise', 'photo'].includes(G.state);
    renderer.render(inGarage ? garageScene : scene, inGarage ? garageCamera : camera);
    // Phase C: bake the current photo filter into the PNG (the live
    // preview is the same filter as a CSS filter on the canvas).
    const src = renderer.domElement;
    const cv = document.createElement('canvas'); cv.width = src.width; cv.height = src.height;
    const g = cv.getContext('2d');
    g.filter = PHOTO_FILTERS[photoFilter] || 'none';
    g.drawImage(src, 0, 0);
    const url = cv.toDataURL('image/png');
    $('photo-img').src = url;
    $('btn-photo-download').href = url;
    save.stats.photosTaken = (save.stats.photosTaken || 0) + 1;
    persistSave();
    setState('photo');
    return { ok: true };
  } catch (e) { showToast('Photo could not be captured here.'); return { ok: false, reason: String(e) }; }
}
function makeScoreCard() {
  // Local canvas -> PNG download (R-36). No network request is made.
  const cv = document.createElement('canvas'); cv.width = 640; cv.height = 360;
  const g = cv.getContext('2d');
  g.fillStyle = '#0b1020'; g.fillRect(0, 0, 640, 360);
  g.fillStyle = '#ffc400'; g.font = 'bold 44px Fredoka, sans-serif'; g.fillText('APEX COCKPIT', 32, 64);
  g.fillStyle = '#f4f6ff'; g.font = 'bold 28px Rubik, sans-serif';
  const av = KIDS.avatarById(save.profile.avatarId);
  g.fillText(`${av.glyph} ${save.profile.name} — Level ${save.level}`, 32, 116);
  g.fillText(`${carById(save.selected).name} · ${currentMap.name}`, 32, 156);
  g.fillStyle = '#35d0ff'; g.font = 'bold 34px Rubik, sans-serif';
  g.fillText(`Best distance: ${save.best.toLocaleString()} m`, 32, 210);
  g.fillText(`Coins: ${save.coins.toLocaleString()} · Runs: ${save.stats.runs || 0}`, 32, 256);
  g.fillStyle = '#aab3d0'; g.font = '16px Rubik, sans-serif';
  g.fillText('Made locally in Apex Cockpit — no upload, just your score.', 32, 320);
  const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = 'apex-cockpit-score-card.png'; a.click();
  return { ok: true };
}
// --- Phase 5 bindings ---
$('btn-menu-quests').onclick = () => { if (guardUnlock('quests')) { markSeen('quests'); setState('quests'); } };
$('btn-menu-profile').onclick = () => setState('profile');
$('btn-menu-roadpass').onclick = () => { if (guardUnlock('roadpass')) { markSeen('roadpass'); setState('roadpass'); } };
$('btn-menu-collection').onclick = () => { if (guardUnlock('collection')) { markSeen('collection'); setState('collection'); } };
$('btn-quests-back').onclick = () => setState('menu');
$('btn-profile-back').onclick = () => setState('menu');
$('btn-roadpass-back').onclick = () => setState('menu');
$('btn-collection-back').onclick = () => setState('menu');
$('btn-customise-back').onclick = () => setState('garage');
$('btn-customise-reset').onclick = () => { const r = resetCustomise(); showToast(r.reason); };
$('btn-spin-back').onclick = () => setState('menu');
$('btn-photo-back').onclick = () => setState('garage');
$('btn-photo-capture').onclick = () => { takePhoto(); };
$('photo-fov').oninput = e => setPhotoFov(+e.target.value);
for (const b of document.querySelectorAll('#photo-filters [data-filter]')) b.onclick = () => setPhotoFilter(b.dataset.filter);
for (const b of document.querySelectorAll('#photo-tod [data-tod]')) b.onclick = () => setPhotoTimeOfDay(b.dataset.tod);
$('btn-levelup-ok').onclick = () => { $('levelup').classList.add('hidden'); };
$('btn-break-ok').onclick = () => { $('break-reminder').classList.add('hidden'); };
$('btn-break-keep').onclick = () => { $('break-reminder').classList.add('hidden'); showToast('No problem — have fun!'); };
$('btn-revive').onclick = () => { const r = reviveRun(); showToast(r.reason); };
$('btn-easy-offer').onclick = () => { save.settings.easyMode = true; persistSave(); applySettings(); refreshSettings(); showToast('Easy Mode on — slower traffic, wider gaps.'); };
$('btn-tutorial-skip').onclick = () => endTutorial(false);
$('btn-replay-tutorial').onclick = () => { save.tutorialDone = false; persistSave(); setState('menu'); startRun(); setTimeout(startTutorial, 500); };
// PWA install (R-45, v1.7.0 Task E): the install flow (deferred prompt,
// iOS steps card, installed-state hiding) is owned by the plain PWA
// script in index.html so it works before/without this module. The hub
// and Settings buttons are already bound there; this keeps a friendly
// toast for the 'unavailable' case if the binding order ever changes.
if (window.__pwaRefreshInstallUI) window.__pwaRefreshInstallUI();
$('btn-result-spin').onclick = () => setState('spin');
$('btn-spin-open').onclick = () => openSpin();
$('btn-result-photo').onclick = () => { if (guardUnlock('photo')) takePhoto(); };
$('btn-result-card').onclick = () => { const r = makeScoreCard(); showToast(r.ok ? 'Score card downloading!' : 'Could not make the score card.'); };
$('btn-onboard-done').onclick = () => {
  const typed = $('onboard-name-input').value.trim();
  if (typed) save.profile.name = typed.slice(0, 12);
  save.profile.createdAt = Date.now();
  save.profile.onboarded = true;
  persistSave(); setState('menu'); showToast(`Welcome, ${save.profile.name}!`);
};
$('btn-add-profile').onclick = () => {
  if ((save.profiles || []).length >= 4) { showToast('This device already has 5 players — that is the limit.'); return; }
  const n = KIDS.PRESET_NAMES[(save.profiles || []).length % KIDS.PRESET_NAMES.length];
  save.profiles = save.profiles || [];
  save.profiles.push({ id: 'p' + Date.now(), name: n + ' 2', avatarId: 'star', best: 0, coins: 0 });
  persistSave(); refreshProfile(); showToast('New player added — switch to play as them!');
};
// Phase 6 leftover (c): TRUE per-profile saves (R-35). Every player field
// travels in the snapshot — cars, upgrades, quests, Road Pass, customisation,
// collection, ghosts, stats, achievements, daily/streak — not just coins/best/
// XP/level. Settings stay SHARED (device preferences, not player progress).
// The live `save` object is mutated in place (never replaced) so every
// module holding the import keeps working. A pre-fix snapshot (only
// name/avatar/best/coins/xp/level) restores its missing fields from fresh
// defaults, so switching to an old second player starts them clean instead
// of inheriting the first player's cars.
const PROFILE_SAVE_KEYS = ['coins', 'best', 'xp', 'level', 'owned', 'selected', 'selectedMap', 'upgrades', 'missions', 'bestByMap', 'bestTimeByMap', 'roadPass', 'quests', 'streak', 'spin', 'custom', 'collection', 'ghosts', 'stats', 'achievements', 'daily', 'unlocked', 'tutorialDone'];
const _deepClone = v => JSON.parse(JSON.stringify(v));
function snapshotProfile() {
  const snap = { id: save.profile._pid || 'main', profile: _deepClone(save.profile) };
  for (const k of PROFILE_SAVE_KEYS) snap[k] = _deepClone(save[k]);
  return snap;
}
function freshPlayerDefaults() {
  const f = ensureSaveFields({ v: SAVE_VERSION, coins: 0, owned: ['pocket_rocket'], selected: 'pocket_rocket', best: 0, upgrades: {}, missions: {}, bestByMap: {}, bestTimeByMap: {}, selectedMap: 'city' });
  const d = {}; for (const k of PROFILE_SAVE_KEYS) d[k] = _deepClone(f[k]); return d;
}
function restoreProfile(snap) {
  const fresh = freshPlayerDefaults();
  for (const k of PROFILE_SAVE_KEYS) save[k] = _deepClone(snap[k] !== undefined ? snap[k] : fresh[k]);
  if (snap.profile) { save.profile = _deepClone(snap.profile); save.profile._pid = snap.id || save.profile._pid; }
  else { save.profile.name = snap.name; save.profile.avatarId = snap.avatarId; save.profile._pid = snap.id; }
  ensureSaveFields(save); // fills anything an old snapshot lacks, keeps invariants
}
function switchProfile() {
  save.profiles = save.profiles || [];
  if (!save.profiles.length) { showToast('No other player yet — add one first!'); return false; }
  const cur = snapshotProfile();
  const next = save.profiles.shift();
  save.profiles.push(cur);
  const prevName = save.profile.name;
  restoreProfile(next);
  persistSave(); refreshProfile(); refreshMenu();
  const mig = takeMigrationUnlocks(); // Task D: this player's lifetime coins may earn cars
  if (mig.length) { checkAchievements({ silent: true }); showUnlockCelebration(mig.map(id => carById(id)), { summary: true }); }
  setMap(save.selectedMap); loadPlayerCar(carById(save.selected)); // re-derive car + map for this player
  showToast(`Switched from ${prevName} to ${save.profile.name}!`);
  return true;
}
$('btn-switch-profile').onclick = switchProfile;
$('btn-profile-leaderboard').onclick = () => setState('leaderboard'); // Phase E: profile -> leaderboard
$('btn-lb-back').onclick = () => setState('profile'); // Phase E: leaderboard -> profile
$('btn-seed').onclick = () => { const code = KIDS.encodeSeed(currentMap.id, G.mode || 'endless', (save.best * 7 + 12345) % 46656); save.challengeSeeds.lastSeed = code; persistSave(); showToast(`Your seed code: ${code} — share it with a friend!`); $('seed-note').textContent = `Your seed code: ${code} (map ${currentMap.name}, mode ${G.mode}).`; };
$('btn-seed-apply').onclick = () => {
  const code = $('set-seed-input').value.trim().toUpperCase();
  const d = KIDS.decodeSeed(code);
  if (!d) { $('seed-note').textContent = 'That seed code does not look right — try e.g. SUN-E9IX.'; return; }
  save.challengeSeeds.lastSeed = code; persistSave();
  $('seed-note').textContent = `Seed ${code} loaded — same road as your friend on ${mapById(d.mapId).name}!`;
  setMap(d.mapId); setState('menu');
};
// Modes button respects the progressive unlock too (R-13).
const _modesBtn = $('btn-modes');
if (_modesBtn) _modesBtn.onclick = () => { if (guardUnlock('modes')) setState('modes'); };
// Settings toggles (R-19/R-20/R-28 + music mute).
const _bindToggle = (id, key, label) => { const b = $(id); if (!b) return; b.onclick = () => { save.settings[key] = !save.settings[key]; persistSave(); applySettings(); refreshSettings(); showToast(`${label} ${save.settings[key] ? 'on' : 'off'}.`); }; };
_bindToggle('set-easymode', 'easyMode', 'Easy Mode');
_bindToggle('set-tilt', 'tilt', 'Tilt steering');
// Phase 6 leftover (a): tilt calibration — zeroes the current hold angle.
const tiltCal = document.getElementById('btn-tilt-calibrate');
if (tiltCal) tiltCal.addEventListener('click', () => { tiltGamma0 = null; showToast('Tilt calibrated — hold your phone like you drive!'); });
_bindToggle('set-haptics', 'haptics', 'Haptics');
_bindToggle('set-break', 'breakReminder', 'Break reminder');
_bindToggle('set-musicmuted', 'musicMuted', 'Music muted');
_bindToggle('set-piptips', 'pipTips', 'Pip tips'); // Phase B: Pip is an optional tip helper only

// ================= BOOT =================
window.__game = {
  G, input, carGroup, camera, startRun, setState, isPortrait, gameOver, togglePause, // Task D test hooks: run-end / pause unlock-card flush
  get rotateOpen() { return G.state === 'rotate'; }, wheels: () => wheels,
  segments, scene, trafficPool, coins, parkedCars, save, CARS, MAPS, mapById,
  keysHeld: () => [...keys],
  get trafficTimer() { return trafficTimer; },
  get autoGas() { return autoGas; },
  get garageScene() { return garageScene; },
  get turntable() { return turntable; },
  get currentCar() { return currentCar; },
  get currentMap() { return currentMap; },
  get stats() { return stats; },
  get mode() { return G.mode; },
  get mission() { return G.mission; },
  get lastRun() { return lastRun; },
  MISSIONS, missionById, missionStatus, fmtTime,
  startMission, startTimeTrial, startFreeDrive, retryLastRun,
  missionProgressText, checkModeProgress,
  // Test hook: set live run counters (distance / coins / nearMisses /
  // looseDist / speedHold / runTime). Detection still runs in update(),
  // so a forced counter only completes a mission if the game then ticks.
  debugSetProgress: o => {
    if (o.distance !== undefined) G.distance = o.distance;
    if (o.coins !== undefined) G.coins = o.coins;
    if (o.coinsPicked !== undefined) G.coinsPicked = o.coinsPicked;
    if (o.distCoins !== undefined) G.distCoins = o.distCoins;
    if (o.nearMisses !== undefined) G.nearMisses = o.nearMisses;
    if (o.looseDist !== undefined) G.looseDist = o.looseDist;
    if (o.speedHold !== undefined) G.speedHold = o.speedHold;
    if (o.runTime !== undefined) G.runTime = o.runTime;
    // speed missions: the live tracker resets the hold the moment speed
    // drops below target, so a hold test must also hold the speed up.
    if (o.speedMs !== undefined) { G.speedMs = o.speedMs; G.kmh = o.speedMs * 3.6; }
  },
  get garageIndex() { return garageIndex; },
  buyCar, selectCar, buyUpgrade, buyAllUpgrades, buyAllPreview, selectUpgradeTrack, resetCustomise,
  // Task D: lifetime-coins car unlocks. grantCoins goes through the real
  // wallet grant path (meter + milestone check + celebration), so tests
  // exercise the same code a daily/quest/mission reward uses.
  unlockState,
  grantCoins: n => { const granted = grantWalletCoins(n); persistSave(); refreshMenu(); if (G.state === 'garage') refreshGarage(); return { ...unlockState(), granted: granted.map(c => c.id) }; },
  checkCarUnlocks: () => noteCoinsEarned().map(c => c.id),
  garageHighlight: () => ({ track: garageHighlightTrack, ring: !!garageHighlightMesh }),
  photoState: () => ({ filter: photoFilter, fov: photoFov, tod: photoTod,
    camDist: garageCamTarget ? +garageCamera.position.distanceTo(garageCamTarget.look).toFixed(2) : null,
    canvasFilter: renderer.domElement.style.filter || 'none',
    bg: garageScene.background ? '#' + garageScene.background.getHexString() : null }),
  setPhotoFilter, setPhotoFov, setPhotoTimeOfDay, photoDolly,
  refreshGarage, openGarage, openUpgrades,
  get upgradesCarId() { return upgradesCarId; },
  carStats, upgradeCost, UPGRADES, MAX_UPGRADE_LEVEL,
  ACHIEVEMENTS, checkAchievements, claimDaily, dailyInfo,
  // Phase B (V2 hub): hub state + shop/events/notifications hooks.
  hubState: () => ({ mode: save.hubMode, coins: save.coins, gems: save.gems || 0,
    notifs: unclaimedNotifications().length,
    badges: { missions: (document.getElementById('badge-nav-missions') || {}).textContent || '',
      events: (document.getElementById('badge-nav-events') || {}).textContent || '' },
    rating: performanceRating(carById(save.selected), save.upgrades[save.selected] || {}),
    tip: (document.getElementById('hub-tip-text') || {}).textContent || '',
    pipVisible: (() => { const p = document.getElementById('hub-pip'); return !!p && getComputedStyle(p).display !== 'none'; })(),
    calendarDays: document.querySelectorAll('#hub-calendar .cal-day').length,
    calendarClaimed: document.querySelectorAll('#hub-calendar .cal-day.claimed').length,
    passTier: KIDS.roadPassTierForXp(save.xp || 0),
    questsShown: document.querySelectorAll('#hub-quest-list .quest-card').length,
    loadingTip: (document.getElementById('loading-tip') || {}).textContent || '' }),
  setHubMode: id => setHubMode(id),
  playHubMode, cycleHubMode,
  notifications: () => unclaimedNotifications(),
  toggleNotif: open => toggleNotifPanel(open),
  shopItems: () => SHOP_ITEMS.map(i => ({ ...i, owned: i.kind === 'spin' ? false : shopOwned(i) })),
  buyShopItem, shopState: () => ({ coins: save.coins, gems: save.gems || 0, spins: save.spin.spinsAvailable || 0, paints: [...(save.collection.paints || [])], stickers: [...(save.collection.stickers || [])] }),
  dailyChallenge: () => ({ code: dailyChallengeCode(), decoded: KIDS.decodeSeed(dailyChallengeCode()) }),
  playDailyChallenge,
  // Phase F (V2 overhaul) hooks.
  startMode, playClassChallenge,
  modeState: () => ({ mode: G.mode, coinMul: G.coinMul, cpNext: G.cpNext, cpCount: G.cpCount, timeLeft: +G.timeLeft.toFixed(1),
    padsHit: G.padsHit, gatesHit: G.gatesHit, classBonus: G.classBonus, gear: G.gear,
    dailyBest: (save.dailyChallenge || {}).best || 0, dailyDate: (save.dailyChallenge || {}).date || '',
    boostActive: +BOOST.active.toFixed(2), weather: WEATHER.type, surface: G.surface, surfaceFactor: +G.surfaceFactor.toFixed(3) }),
  carClasses: () => CARS.map(c => ({ id: c.id, name: c.name, class: carClass(c) })),
  carClass: carId => carClass(carById(carId)),
  season: () => ({ ...SEASON }),
  driftState: () => ({ score: Math.floor(DRIFT.score), banked: DRIFT.banked, active: DRIFT.active }),
  setDriftHold: v => { DRIFT.debugHold = !!v; return DRIFT.debugHold; },
  bankDrift,
  honk, honkCount: () => honkCount,
  toggleHeadlights, applyHeadlights,
  headlightState: () => ({ on: !!save.settings.headlights, beamsVisible: headlightBeams.map(b => b.visible), conesVisible: headlightCones.map(c => c.visible), coneOpacity: headlightCones.length ? +headlightCones[0].material.opacity.toFixed(3) : null, spotIntensity: headSpot ? headSpot.intensity : null }),
  weatherState: () => ({ type: WEATHER.type, surface: WEATHER.surface, rain: rainOn, wet: roadWet, storm: stormDust, fogNear: scene.fog.near, fogFar: scene.fog.far,
    phase: weatherDirector.phase, intensity: +weatherDirector.intensity.toFixed(3),
    mode: save.settings.weatherMode, brakeFactor: +weatherDirector.brakeFactor().toFixed(3) }),
  setWeather, clearWeather,
  // v1.7.0 Task C hill hooks. roadHeightAt(z) takes SCREEN z (player
  // at 0, ahead negative) like every other z in the game;
  // roadHeightAtDist(s) takes metres along the road from run start.
  // setHillAmplitude scales the profile live (rebakes segments; city
  // stays exactly 0 at any scale).
  roadHeightAt: z => roadHeightAtZ(z),
  roadSlopeAt: z => roadSlopeAtZ(z),
  roadHeightAtDist: s => roadHeightAtS(s),
  roadSlopeAtDist: s => roadSlopeAtS(s),
  setHillAmplitude: x => {
    hillAmpScale = Math.max(0, Math.min(2, +x || 0));
    for (const seg of segments) populateSegment(seg, true);
    updateFarGround(true);
    return hillAmpScale;
  },
  hillState: () => ({ map: currentMap.id, seed: hillField.seed, hillDist: +hillDist.toFixed(2),
    ampScale: hillAmpScale, roadY: +G.roadY.toFixed(3), slope: +G.slope.toFixed(4),
    gradeAccel: +G.gradeAccel.toFixed(3), carY: +carGroup.position.y.toFixed(3),
    slopeBoundDeg: +(hillField.slopeBound * hillAmpScale * 180 / Math.PI).toFixed(2),
    heightRange: +(hillField.heightRange * hillAmpScale).toFixed(2) }),
  // v1.7.0 Weather Director hooks. force() warns first (4 s) and
  // refuses weather the map forbids; mapRules() is the whitelist.
  // Task G hooks: i18n, first-time weather tip, per-run weather record,
  // map forecast table.
  i18nState: () => ({ language: getLanguage(), dir: document.documentElement.dir,
    lang: document.documentElement.lang, ...i18nCoverage() }),
  setLanguage: id => { save.settings.language = id; persistSave(); applySettings(); refreshSettings(); return getLanguage(); },
  weatherTipState: () => { const el = $('weather-tip'); return {
    visible: !!el && !el.classList.contains('hidden'),
    text: ($('weather-tip-text') || {}).textContent || '',
    seen: { ...(save.weatherSeen || {}) } }; },
  runWeather: () => runWeatherState(),
  mapForecast: () => Object.fromEntries(MAPS.map(m => [m.id, [...(MAP_FORECAST[m.id] || [])]])),
  weatherDirector: {
    state: () => weatherDirector.state(),
    force: (type, opts) => weatherForce(type, opts || {}),
    mapRules: (mapId) => weatherDirector.mapRules(mapId),
    clear: () => { clearWeather(); return weatherDirector.state(); },
  },
  repairState: () => ({ held: REPAIR_COUNT }),
  giveRepair: () => givePowerup('repair'),
  spawnBoostPad, spawnBonusGate,
  padsState: () => boostPads.map(pd => ({ active: pd.active, lane: pd.lane, z: +pd.mesh.position.z.toFixed(1) })),
  gatesState: () => bonusGates.map(gt => ({ active: gt.active, lane: gt.lane, z: +gt.mesh.position.z.toFixed(1) })),
  replayState, replayImage: () => replayImg, showReplay,
  parkedState: () => currentMap.id === 'city'
    ? parkedCars.map(m => ({ z: +(((m.parent ? m.parent.position.z : 0) + m.position.z)).toFixed(1), x: +m.position.x.toFixed(1) })).sort((a, b) => a.z - b.z)
    : [],
  // Fairness probe: lanes occupied by moving traffic AND parked cars.
  // The honest condition is per-z-slice, not per-window: obstacles 30 m
  // apart are passed one after another, so the check scans 5 m slices
  // across the approach window (z -90..-5) and reports the WORST slice
  // (the most lanes blocked at any single point). A free lane must exist
  // in every slice — a 3-lane wall at one point is a violation.
  freeLaneCheck: () => {
    const obs = [];
    for (const t of trafficPool) if (t.active && t.z > -90 && t.z < -5) obs.push({ z: t.z, lane: Math.round(t.group.position.x / 3.5) });
    if (currentMap.id === 'city') for (const m of parkedCars) {
      const pz = (m.parent ? m.parent.position.z : 0) + m.position.z;
      if (pz > -90 && pz < -5) obs.push({ z: pz, lane: Math.round(m.position.x / 3.5) });
    }
    let worst = new Set(), worstZ = 0;
    for (let z = -90; z <= -5; z += 5) {
      const sl = new Set(obs.filter(o => Math.abs(o.z - z) < 6).map(o => o.lane));
      if (sl.size > worst.size) { worst = sl; worstZ = z; }
    }
    return { occupied: [...worst].sort(), worstZ, freeLanes: [-1, 0, 1].filter(l => !worst.has(l)), free: worst.size < 3, obstacles: obs.length };
  },
  performanceRating: (carId, levels) => performanceRating(carById(carId), levels || {}),
  setGems: n => { save.gems = Math.max(0, n | 0); persistSave(); refreshMenu(); return save.gems; },
  ambientVisible: () => ambientVisible(),
  debugSetDaily: d => { save.daily.lastClaim = d; persistSave(); refreshMenu(); },
  get saveVersion() { return save.v; },
  // v1.7.0 Task E: PWA state for tests (install prompt / iOS / standalone / update waiting).
  pwaState: () => (window.__pwaState ? { ...window.__pwaState(), shortcut: SHORTCUT_PARAM } : { shortcut: SHORTCUT_PARAM }),
  setCameraMode, toggleCamera,
  get cameraMode() { return save.settings.camera; },
  get rain() { return rainOn; },
  get settings() { return save.settings; },
  setSetting: (k, v) => { if (k === 'graphics') { benchCancel(); save.settings.gfxExplicit = true; } if (k in save.settings) { save.settings[k] = v; if (k === 'muted') muted = !!v; persistSave(); applySettings(); refreshSettings(); } return save.settings; },
  applySettings, applyGraphics, applyVolumes,
  // Phase D (Settings 2.0) test hooks.
  keyMap: () => ({ ...save.settings.keys }),
  keyDown, keyCodeFor, keyLabel, tryBindKey,
  setKeyBinding: (action, code) => { const ok = tryBindKey(action, code); return { ok, map: { ...save.settings.keys } }; },
  gamepadMap: () => ({ ...(save.settings.gamepadMap || {}) }),
  setGamepadBinding: (action, i) => { save.settings.gamepadMap = { ...save.settings.gamepadMap, [action]: i }; persistSave(); refreshSettings(); return { ...save.settings.gamepadMap }; },
  padState: () => ({ connected: padConnected, capturing: padCapturing, map: { ...(save.settings.gamepadMap || {}) } }),
  showSettingsTab, settingsTab: () => settingsTab,
  settingsTabs: () => [...document.querySelectorAll('.set-tab')].map(b => ({ id: b.dataset.stab, active: b.classList.contains('active') })),
  displaySpeed: kmh => displaySpeed(kmh),
  speedUnits: () => save.settings.speedUnits,
  showCaption, captionState: () => { const el = $('sound-captions'); return { visible: !!el && !el.classList.contains('hidden'), text: el ? el.textContent : '' }; },
  fpsState: () => ({ cap: save.settings.fpsCap, counter: !!save.settings.fpsCounter, val: ($('fps-val') || {}).textContent || null, counterVisible: !!$('fps-counter') && !$('fps-counter').classList.contains('hidden') }),
  exportSave: () => exportSaveJSON(),
  importSave: text => { const r = importSaveJSON(text); if (r.ok) { const mig = takeMigrationUnlocks(); if (mig.length) { checkAchievements({ silent: true }); showUnlockCelebration(mig.map(id => carById(id)), { summary: true }); } refreshMenu(); } return r; },
  wipeSave: () => { wipeSaveKeys(); return true; },
  resetAllData: () => { wipeSaveKeys(); suppressPersist(); location.reload(); },
  audioInit: () => { userGestured = true; initAudio(); return !!AC; },
  audioResume: () => { resumeAudio(); return AC ? AC.state : 'no-context'; },
  audioSuspend: () => { if (AC) return AC.suspend(); return Promise.resolve('no-context'); }, // m10 test hook
  audioTick: dt => { updateAudio(dt); return +birdTimer.toFixed(3); }, // m21 test hook
  engineAudioState, engineModel, groundState, particleState, // v1.9.1 read-only probes
  segmentState: () => ({ fogFar: scene.fog.far, fogNear: scene.fog.near,
    segs: segments.map(sg => ({ z: +sg.position.z.toFixed(1), visible: sg.visible,
      detail: (sg.userData.clutter || []).filter(m => m.userData.farDetail).map(m => m.visible) })) }),
  audioState: () => ({ hasAudio: !!AC, muted, audioState: AC ? AC.state : 'no-context', birdTimer: +birdTimer.toFixed(2), master: save.settings.master, engine: save.settings.engine,
    music: save.settings.music, sfx: save.settings.sfx, ambience: save.settings.ambience, ui: save.settings.ui,
    masterGain: masterGain ? +masterGain.gain.value.toFixed(3) : null,
    engineBus: engineBus ? +engineBus.gain.value.toFixed(3) : null,
    musicBus: musicBus ? +musicBus.gain.value.toFixed(3) : null,
    sfxBus: sfxBus ? +sfxBus.gain.value.toFixed(3) : null,
    ambBus: ambBus ? +ambBus.gain.value.toFixed(3) : null,
    uiBus: uiBus ? +uiBus.gain.value.toFixed(3) : null,
    ambienceMap: currentMap.id, engineTone: ENGINE_TONE[currentCar.id], engineProfile: engineProfile(currentCar.id), gear: G.gear, squealFreq: screechFilter ? screechFilter.frequency.value : null }),
  graphicsState: () => ({ quality: save.settings.graphics, pixelRatio: renderer.getPixelRatio(),
    bloom: bloom.enabled, shadows: renderer.shadowMap.enabled,
    resScale: save.settings.resScale, bloomOn: !!save.settings.bloomOn, shadowsOn: !!save.settings.shadows,
    particles: save.settings.particles, ambientVisible: ambientVisible(), fpsCap: save.settings.fpsCap, fpsCounter: !!save.settings.fpsCounter,
    // Phase I: 0 when shadows are off (was a stale 2048 on Low — the sun
    // shadow map size from the previous preset, with no visual effect).
    shadowSize: renderer.shadowMap.enabled ? sun.shadow.mapSize.x : 0,
    // Redesign Phase F: the chosen preset vs the level actually rendered
    // (adaptive step-down is runtime-only and never changes `quality`).
    effective: effectiveQuality(), adaptiveDrop, adaptiveOn: !!save.settings.adaptive,
    adaptiveAvgMs: +adaptiveAvgMs.toFixed(1),
    // v1.9.0: ultra ladder + device-default evidence for verification.
    levels: [...QUALITY_LEVELS], dprCap: qualityProfile(effectiveQuality()).dprCap,
    deviceDpr: devicePixelRatio, msaa: composer.renderTarget1.samples,
    bloomStrength: bloom.strength, shadowExtent: sun.shadow.camera.right,
    textureCapPx: textureCapPx(), anisotropyCap: anisotropyCap(),
    facadeAtlasScale: facadeAtlasScale(),
    facadeAtlasSize: FACADE_ATLAS.tex ? [FACADE_ATLAS.tex.image.width, FACADE_ATLAS.tex.image.height] : null,
    neonAtlasSize: NEON_ATLAS.tex ? [NEON_ATLAS.tex.image.width, NEON_ATLAS.tex.image.height] : null,
    device: { ...DEVICE }, deviceDefault: deviceDefaultResult,
    gfxProfileVersion: save.settings.gfxProfileVersion, gfxExplicit: !!save.settings.gfxExplicit,
    // v1.11 Phase 2 evidence: contact-AO instances live, fill state,
    // facade variant layout, far-LOD detail limit (m).
    contactBlobs: contactCount, fillIntensity: +fill.intensity.toFixed(3),
    facadeVariants: FACADE_ATLAS.variants, appVersion: APP_VERSION,
    lodDetailLimitM: Math.round(scene.fog.near + Math.max(1, scene.fog.far - scene.fog.near) * 0.72),
    dynScale }),
  // Redesign Phase F: adaptive-quality state + test hooks. setAdaptiveDrop
  // forces a runtime drop (used by the harness to prove the ladder moves
  // the real render settings); adaptiveSimulate feeds synthetic frame
  // times through the REAL sampler so the drop AND the recovery path can
  // be verified headlessly, where every real frame is slow.
  adaptive: () => ({ on: !!save.settings.adaptive, drop: adaptiveDrop, effective: effectiveQuality(), avgMs: +adaptiveAvgMs.toFixed(1) }),
  setAdaptiveDrop: n => { adaptiveDrop = Math.max(0, Math.min(QUALITY_LEVELS.length - 1, n | 0)); adaptiveGoodFrames = 0; applyGraphics(); return adaptiveDrop; },
  adaptiveSimulate: (ms, frames) => { for (let i = 0; i < frames; i++) { adaptiveWarmUntil = 0; adaptiveSample(ms / 1000); } return { drop: adaptiveDrop, effective: effectiveQuality(), avgMs: +adaptiveAvgMs.toFixed(1) }; },
  // Task F: perfState + synthetic slow/fast frames through the REAL
  // DRS + adaptive samplers (warm-ups/cooldowns cleared per frame, the
  // same pattern as adaptiveSimulate) so drop AND recovery verify
  // headlessly, where every real frame is slow.
  perfState,
  benchmarkSimulate: (ms, frames) => {
    if (benchEligible === null) benchEligible = true; // test-only: force eligibility
    benchStartAt = performance.now() - 10000;
    for (let i = 0; i < frames; i++) benchSample(ms / 1000);
    return { ...benchState(), graphics: save.settings.graphics };
  },
  perfSimulate: (ms, frames) => {
    dynStartAt = performance.now() - 10000;
    for (let i = 0; i < frames; i++) { dynCooldownUntil = 0; adaptiveWarmUntil = 0; dynSample(ms / 1000); adaptiveSample(ms / 1000); }
    return perfState();
  },
  // Phase B verification hooks.
  rendererInfo: () => ({ calls: lastFrameInfo.calls, triangles: lastFrameInfo.triangles,
    geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
    programs: renderer.info.programs ? renderer.info.programs.length : null, // v1.8 Phase 7
    heapMB: (performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null),
    envMap: !!scene.environment }),
  setRain, rainState: () => ({ rain: rainOn, wet: roadWet, dropletsVisible: dropletPlane.visible, wiperVisible: camWiper.visible,
    allowed: weatherAllowed(currentMap.id, 'rain'), map: currentMap.id }),
  cockpitEye: () => ({ ...cockpitEye }),
  // Phase A (A5): live cluster needle angles (deg, 0 = rest) + mirror state.
  clusterNeedle: () => ({ ...clusterNeedle }),
  // v1.7.0 Task B: one-gauge verification. cockpitGauges() counts the
  // gauge sets visible to the driver right now (1 in cockpit, 1 in
  // chase, 0 in menus); clusterState() exposes needle/gear/RPM/dial max
  // computed from the same state the canvas draws.
  cockpitGauges: () => gaugeVisibility().count,
  clusterState: () => ({ ...computeClusterState(), gauges: gaugeVisibility(),
    anchor: clusterAnchor ? { ...clusterAnchor } : null,
    parent: clusterPlane.parent === carBody ? 'carBody' : clusterPlane.parent === camera ? 'camera' : 'other',
    bakedClusterVisible }),
  mirrorState: () => ({ visible: mirrorGroup.visible, hasTexture: !!mirrorRT.texture, rtSize: [mirrorRT.width, mirrorRT.height] }),
  // Phase 6 (R-39): camera state for juice verification (shake spread, FOV kick).
  cameraState: () => ({ x: +camera.position.x.toFixed(3), y: +camera.position.y.toFixed(3), fov: camera.fov }),
  cockpitHiddenCount: () => { let n = 0; if (carModelRoot) carModelRoot.traverse(o => { if (o.userData._cockpitHide && !o.visible) n++; }); return n; },
  toast: showToast,
  setMap, selectMap, refreshMapSelect, startRun,
  sceneCensus: () => {
    const counts = { meshes: 0, scenery: 0, clutter: 0, buildings: 0, palms: 0, other: 0 };
    const texSet = new Set(), geoSet = new Set();
    scene.traverse(o => {
      if (!o.isMesh) return;
      counts.meshes++;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mt of mats) if (mt && mt.map) texSet.add(mt.map);
      if (o.geometry) geoSet.add(o.geometry);
    });
    for (const seg of segments) {
      counts.scenery += seg.userData.scenery ? seg.userData.scenery.children.length : 0;
      counts.clutter += (seg.userData.clutter || []).length;
      counts.buildings += (seg.userData.buildings || []).length;
      counts.palms += (seg.userData.palms || []).length;
    }
    counts.other = counts.meshes - counts.scenery - counts.clutter - counts.buildings - counts.palms;
    return { ...counts, distinctTexInScene: texSet.size, distinctGeoInScene: geoSet.size, segments: segments.length };
  },
  surfaceInfo: () => ({ map: currentMap.id, ...currentSurface(), factor: surfaceFactor(currentSurface()) }),
  // Phase 6 (R-47): bounded-cache sizes for soak diagnostics.
  facadeTex, // Task F: legacy per-facade texture API (atlas is the render path)
  cacheSizes: () => ({ facade: facadeCache.size, neon: neonCache.size,
    terrain: terrainTexCache.size, cars: modelCache.size, traffic: trafficTemplates.size }),
  forceSurface: k => { surfaceOverride = k; },
  setCoins: n => { save.coins = n; persistSave(); refreshMenu(); },
  reloadCar: id => loadPlayerCar(carById(id)),
  steeringWheel: () => steeringWheel,
  // Verification helper: full-throttle 0-100 km/h time (s) for the loaded car,
  // stepping the simulation without rendering. Needs ?traffic=0 (no crashes).
  // Verification helper: step the simulation N seconds without rendering
  // (same update() the frame loop calls; autopilot only when ?auto=1).
  stepSim: (seconds) => {
    const n = Math.round(seconds * 60);
    for (let i = 0; i < n && G.state === 'playing'; i++) update(1 / 60);
    return { state: G.state, mode: G.mode, distance: +G.distance.toFixed(1), kmh: +G.kmh.toFixed(1), coins: G.coins, coinsPicked: G.coinsPicked, distCoins: G.distCoins, nearMisses: G.nearMisses, nearTotal: G.nearTotal, score: G.score, runTime: +G.runTime.toFixed(2) };
  },
  keysHeld: () => [...keys], // Phase F: which physical keys the page thinks are held
  // ---- Phase 6 test hooks ----
  loadProgress: () => ({ done: loadBytesDone, total: loadBytesTotal, pct: loadBytesTotal ? Math.round(loadBytesDone / loadBytesTotal * 100) : 0, itemsDone: loadItemsDone, itemsTotal: loadItemsTotal }),
  musicState: () => musicCtl ? { ...musicCtl.state(), musicMuted: !!save.settings.musicMuted, musicVol: save.settings.music, sfxVol: save.settings.sfx } : { hasMusic: false, mode: 'off', intensity: 0, ducked: false, musicMuted: !!save.settings.musicMuted, musicVol: save.settings.music, sfxVol: save.settings.sfx },
  musicDuck: () => { if (musicCtl) musicCtl.duck(1500); return musicCtl ? musicCtl.state().ducked : false; },
  musicStinger: (k) => { if (musicCtl) musicCtl.stinger(k); return !!musicCtl; },
  soundPromptVisible: () => { const p = $('sound-prompt'); return !!p && !p.classList.contains('hidden'); },
  shake: () => ({ t: +shakeT.toFixed(2), amp: shakeAmp }),
  debugShake: (amp, dur) => { addShake(amp, dur); return { t: shakeT, amp: shakeAmp }; },
  burstActive: () => burstActive(),
  roostState: () => ({ roost: roostActive(), splash: splashActiveCount(), puddles: puddleActiveCount(), particles: particleState() }), // v1.11 P5 road-interaction probe
  debugBurst: (x, y, z, hex, n) => burstAt(x, y, z, hex, n),
  launchConfetti: (n) => { launchConfetti($('levelup-confetti'), n); return document.querySelectorAll('#levelup-confetti .confetti-piece').length; },
  debugLevelUp: () => { showLevelUp([{ level: save.level + 1, reward: { name: 'Sunset Orange paint' } }]); return { shown: !$('levelup').classList.contains('hidden'), pip: !!document.querySelector('#levelup-body .pip-face'), confetti: document.querySelectorAll('#levelup-confetti .confetti-piece').length, celebrate: $('levelup').classList.contains('celebrate') }; },
  webglFailShown: () => !document.getElementById('webgl-fail').classList.contains('hidden'),
  nitro: () => ({ charge: NITRO.charge, active: NITRO.active, cooldown: NITRO.cooldown }),
  setNitroCharge: n => { NITRO.charge = n; refreshNitroHud(); return NITRO.charge; },
  tryNitro, givePowerup, powerups: () => ({ ...PU }),
  setPowerup: (t, sec) => { if (t === 'repair') { REPAIR_COUNT = Math.max(0, sec | 0); refreshPowerupHud(); return REPAIR_COUNT; } PU[t] = sec; refreshPowerupHud(); return PU[t]; }, // Phase F: repair lives in REPAIR_COUNT, not PU — the test hook sets the held count, so tests can clear it before a forced crash exactly like shield/ghost (p7 P7-25)
  spawnEvent, eventState: () => eventActive,
  // v1.9.0 World Director hooks.
  worldState, forceWorldEvent, difficultyState,
  worldDefs: () => EVENT_DEFS, difficultyStages: () => DIFFICULTY_STAGES,
  momentState: () => ({ event: eventActive ? eventActive.type : null, warnT: eventActive ? +eventActive.warnT.toFixed(2) : null, effectStarted: !!(eventActive && eventActive.effectStarted), tod: +todCurrent.toFixed(2), todTarget, storm: stormDust, fireflies: fireflyPoints.visible, weather: weatherDirector.type, weatherPhase: weatherDirector.phase, sunIntensity: +sun.intensity.toFixed(2) }),
  trafficTypes: () => [...trafficTemplates.keys()],
  spawnTrafficAt: (lane, z, name, kmh) => { spawnTrafficAt(lane, z, name, kmh || 60); const t = trafficPool.find(t => t.active && t._type === name); return t ? { type: t._type, halfLen: +t.halfLen.toFixed(2), halfWidth: +t.halfWidth.toFixed(2), z: +t.z.toFixed(1) } : null; },
  trafficActive: () => trafficPool.filter(t => t.active).map(t => ({ type: t._type, z: +t.z.toFixed(1), x: +t.group.position.x.toFixed(1), speed: t.speedKmh, effSpeed: +(t._effSpeed != null ? t._effSpeed : t.speedKmh).toFixed(1) })), // Phase F fairness probe: x + effSpeed added so a violation dump can name the lane and speed of every car in the worst slice
  // Phase 6 (R-42): clear the traffic pool (test hook — spawnEvent's
  // convoy/pace-car rolls spawn real traffic immediately, so a test that
  // loops spawnEvent must clear the strays before measuring).
  clearTraffic: () => { for (const t of trafficPool) { t.active = false; t.group.visible = false; } return true; },
  setTimeOfDay: f => { todTarget = Math.max(0.15, Math.min(1, f));
    EXTRAS.dnHoldTod = todTarget; EXTRAS.dnHoldUntil = G.distance + 2000; return todTarget; },
  // Task H extras hooks.
  extrasState, forceExtra,
  dayNightState: () => extrasState().dayNight,
  setDayNightPhase: ph => { const p = ((+ph % 1) + 1) % 1;
    EXTRAS.dnOffset = p * DN_CYCLE_M - G.distance; EXTRAS.dnHoldTod = null;
    todTarget = dayNightTodAt(G.distance).tod; return extrasState().dayNight; },
  spawnSnowplough: (lane, z) => { spawnTrafficAt(lane, z, 'snowplough', 45);
    const t = trafficPool.find(v => v.active && v._type === 'snowplough');
    return t ? { type: t._type, halfLen: +t.halfLen.toFixed(2), z: +t.z.toFixed(1), blade: !!t._ploughBlade } : null; },
  calibrateTilt: () => { tiltGamma0 = null; },
  switchProfile: () => switchProfile(),
  speedKmh: () => G.kmh, distanceM: () => G.distance,
  profileState: () => ({ name: save.profile.name, avatarId: save.profile.avatarId, coins: save.coins, best: save.best, xp: save.xp, level: save.level, owned: [...save.owned], selected: save.selected, selectedMap: save.selectedMap, profiles: (save.profiles || []).length, upgrades: JSON.parse(JSON.stringify(save.upgrades)) }),
  // v1.8 Phase 3: vehicle material/light state for verification.
  vehicleState: () => {
    let meshes = 0, cast = 0, paint = null;
    if (carModelRoot) carModelRoot.traverse(o => {
      if (!o.isMesh) return;
      meshes++; if (o.castShadow) cast++;
      if (!paint && o.material && o.material.name === 'Paint') {
        paint = { hex: o.material.color.getHexString(), metalness: o.material.metalness,
          roughness: o.material.roughness, clearcoat: o.material.clearcoat ?? null,
          envMapIntensity: o.material.envMapIntensity, physical: o.material.isMeshPhysicalMaterial === true };
      }
    });
    return { car: currentCar && currentCar.id, meshes, casters: cast, paint,
      finish: currentCar && currentCar._customFinish, wheelStyle: currentCar && currentCar._wheelStyle,
      tint: currentCar && currentCar._customTint,
      ledFront: carLightMats && carLightMats.ledFront ? +carLightMats.ledFront.emissiveIntensity.toFixed(2) : null,
      brake: carLightMats && carLightMats.brake ? +carLightMats.brake.emissiveIntensity.toFixed(2) : null,
      caliper: carLightMats && carLightMats.caliper ? +carLightMats.caliper.emissiveIntensity.toFixed(2) : null,
      brakeGlow: brakeGlowSprites.length ? +brakeGlowSprites[0].material.opacity.toFixed(2) : null,
      flame: +_flameLevel.toFixed(2) };
  },
  customParts: () => {
    if (!carModelRoot) return null;
    let alloy = null, alloyProps = null;
    carModelRoot.traverse(o => { if (!alloy && o.isMesh && o.material && o.material.name === 'Alloy') { alloy = o.material.color.getHexString(); alloyProps = { metalness: o.material.metalness, roughness: o.material.roughness, emissive: o.material.emissive ? o.material.emissive.getHexString() : null, emissiveIntensity: o.material.emissiveIntensity }; } });
    return { spoiler: !!carModelRoot.getObjectByName('CustomSpoiler'), stickers: carModelRoot.children.filter(o => o.name.startsWith('CustomSticker')).length, alloy, alloyProps, wheelStyle: currentCar && currentCar._wheelStyle };
  },
  tiltZero: () => tiltGamma0,
  tiltSteer: () => input.steer,
  tutorial: () => ({ step: tutorialStep, done: save.tutorialDone }),
  startTutorial, advanceTutorial, endTutorial,
  revive: reviveRun, reviveCost: reviveCostNow, reviveState: () => ({ used: reviveUsed, offered: reviveOffered }),
  setReviveUsed: v => { reviveUsed = !!v; },
  awardXp: n => { const r = KIDS.awardXp(save, n); persistSave(); noteCoinsEarned(); return r; },
  xpState: () => KIDS.xpProgress(save),
  quests: () => { KIDS.ensureQuests(save, todayStr()); return save.quests; },
  questProgress: (m, n, mapId) => KIDS.questProgress(save, m, n, mapId),
  claimQuest: id => { const r = KIDS.claimQuest(save, id); persistSave(); noteCoinsEarned(); return r; },
  streak: () => KIDS.touchStreak(save, todayStr(), yesterdayStr()),
  roadPass: () => ({ tier: KIDS.roadPassTierForXp(save.xp || 0), claimed: save.roadPass.claimedTiers }),
  claimRoadPass: t => { const r = KIDS.claimRoadPass(save, t); persistSave(); noteCoinsEarned(); return r; },
  spin: () => ({ available: save.spin.spinsAvailable || 0, odds: spinOddsText() }),
  openSpin,
  setSpins: n => { save.spin.spinsAvailable = n; persistSave(); return n; },
  custom: () => save.custom,
  setCustom: (carId, patch) => { save.custom[carId] = { ...save.custom[carId], ...patch }; persistSave(); applyCustomToCar(carById(carId)); return save.custom[carId]; },
  collection: () => KIDS.collectionPct(save),
  collectionAudit,
  leaderboard: (mode, mapId) => leaderboardRows(mode || lbMode, mapId || lbMap),
  setLbFilter: (mode, mapId) => { if (mode) lbMode = mode; if (mapId) lbMap = mapId; if (G.state === 'leaderboard') refreshLeaderboard(); return { mode: lbMode, map: lbMap }; },
  achievements: () => ACHIEVEMENTS.map(a => ({ id: a.id, cat: a.cat, rarity: a.rarity, name: achName(a), unlocked: !!save.achievements[a.id] })),
  levelRewards: () => LEVEL_REWARDS.map(r => ({ ...r, claimed: r.level <= save.level })),
  ghosts: () => save.ghosts,
  ghostOn: () => ghostOn,
  seed: () => KIDS.encodeSeed(currentMap.id, G.mode || 'endless', 12345),
  decodeSeed: code => KIDS.decodeSeed(code),
  unlocks: () => KIDS.unlocks(save),
  simulateNearMiss: () => { const bonus = 25 * G.combo; const lvl = G.combo; earnRunCoins(bonus); G.nearTotal += bonus; G.nearMisses++; G.combo = Math.min(5, G.combo + 1); G.comboTimer = 4; save.stats.bestCombo = Math.max(save.stats.bestCombo || 0, G.combo); nitroFill(25); popup(`+${bonus} NEAR MISS x${lvl}!`); refreshComboHud(); return { bonus, combo: G.combo }; },
  debugSetCombo: n => { G.combo = n; G.comboTimer = 4; refreshComboHud(); return G.combo; },
  setTutorialDone: v => { save.tutorialDone = !!v; persistSave(); return save.tutorialDone; },
  profile: () => ({ name: save.profile.name, avatarId: save.profile.avatarId, level: save.level, xp: save.xp }),
  setProfile: (name, avatarId) => { if (name) save.profile.name = name; if (avatarId) save.profile.avatarId = avatarId; persistSave(); refreshMenu(); return save.profile; },
  takePhoto, makeScoreCard,
  crashCount: () => consecutiveCrashes,
  setCrashes: n => { consecutiveCrashes = n; return n; },
  finishRunRewards, awardRunXp,
  zeroTo100: () => {
    resetRun(); setState('playing'); autoGas = true;
    let t = 0;
    while (G.kmh < 100 && t < 30 && G.state === 'playing') { update(1 / 60); t += 1 / 60; }
    autoGas = false;
    return +t.toFixed(2);
  },
};
// R-46: the boot total = shell + the 6 traffic GLBs + the selected car GLB
// (other cars load lazily in the garage, not at boot). The bar switches
// from its sliding animation to real byte progress from here on.
loadBytesTotal = SHELL_BYTES + TRAFFIC_FILES.reduce((s, n) => s + (GLB_BYTES[`assets/traffic/${n}.glb`] || 0), 0) + (GLB_BYTES[currentCar.file] || 0);
loadItemsTotal = TRAFFIC_FILES.length + 1;
updateLoadBar();
Promise.all([loadPlayerCar(currentCar), loadTraffic()]).then(() => {
  addParkedCars();
  // C9: tell the player (not just the console) if their save was recovered
  // from backup or had to be rebuilt from scratch.
  if (getSaveRecovered() === 'backup') showToast('Your save was damaged — restored from backup.');
  else if (getSaveRecovered() === 'fresh') showToast('Your save data was damaged and could not be recovered — started fresh.');
  // ?camera= sets the camera setting on boot (persisted like any setting).
  if (CAM_PARAM === 'cockpit' || CAM_PARAM === 'chase') { save.settings.camera = CAM_PARAM; persistSave(); }
  applySettings();
  // Apply the saved map (unless ?map= overrode it for a test — never saved).
  if (!MAP_PARAM) setMap(save.selectedMap, { persist: false });
  else setMap(currentMap.id, { persist: false });
  // ?rain=1 is a test hook, not a saved setting. It asks the director
  // for rain AFTER the real map is known; on Desert Dunes / Snow Peaks
  // the whitelist refuses and the road stays dry.
  if (RAIN_PARAM) setRain(true);
  $('loading').classList.add('hidden');
  if (!userGestured) { const sp = $('sound-prompt'); if (sp) sp.classList.remove('hidden'); } // R-41: muted-safe prompt
  // Phase 3 boot params: ?mode=mission&mission=<id> | ?mode=timetrial |
  // ?mode=freedrive | ?mode=mission (opens the mission list). ?map= still
  // picks the boot map; a mission always runs on its own map.
  if (MISSION_PARAM) {
    // Audit m26: startMission() is async (it awaits the map-loading overlay
    // when the mission is on another map) — handle its promise here.
    startMission(MISSION_PARAM).then(r => {
      if (!r.ok && !r.gated) { // e.g. a locked mission (?mission=city-2 with nothing done yet):
        // never strand the player on the loading state — open the mission list
        const m = missionById(MISSION_PARAM);
        if (m) missionTabMap = m.map;
        setState('missions');
      }
    });
  }
  else if (MODE_PARAM === 'timetrial') startTimeTrial(MAP_PARAM || save.selectedMap);
  else if (MODE_PARAM === 'freedrive') startFreeDrive(MAP_PARAM || save.selectedMap);
  else if (['checkpoint', 'daily', 'convoy', 'coinrush'].includes(MODE_PARAM)) startMode(MODE_PARAM); // Phase F: new modes by URL
  else if (MODE_PARAM === 'mission') { missionTabMap = currentMap.id; setState('missions'); }
  else if (SHORTCUT_PARAM === 'garage' || GARAGE_PARAM) { setState('garage'); } // PWA shortcut: Garage
  else if (SHORTCUT_PARAM === 'play') { if (!save.profile.onboarded) setState('onboard'); else playHubMode(); } // PWA shortcut: Play (rotate gate still applies in portrait)
  else if (SHOT === 'drive' || AUTO) { startRun(); }
  else if (SHOT === 'street' || SHOT === 'closeup') {
    setState('menu');
    carGroup.position.set(SHOT === 'street' ? -1.2 : 0, 0, SHOT === 'street' ? -3 : 0);
    carGroup.rotation.y = SHOT === 'street' ? 0.3 : 0;
    // park a few traffic cars + coins in view for the street shot
    spawnTraffic(-60); spawnTraffic(-110);
    spawnCoinPattern(-40);
    if (SHOT === 'closeup') {
      // unrotated sedan beside the player car (orientation probe: which way does it face?)
      const tpl = trafficTemplates.get('sedan');
      if (tpl) {
        const m = tpl.scene.clone(); m.scale.setScalar(tpl.scale);
        m.position.set(-3.4, 0, -3.5); scene.add(m);
      }
    }
    G.speedMs = 0;
  } else if (!save.profile.onboarded) { setState('onboard'); }
  else setState('menu');
  // Task D: an older save whose lifetime coins already reached a car
  // milestone was granted those cars during load (js/save.js). Show ONE
  // summary card — or, if a boot param dropped straight into a drive,
  // queue it like any mid-run unlock. Owned now, so it never re-fires.
  const migUnlocks = takeMigrationUnlocks();
  if (migUnlocks.length) {
    checkAchievements({ silent: true });
    if (G.state === 'playing') {
      pendingUnlockIds.push(...migUnlocks);
      showToast(`NEW CARS UNLOCKED — ${migUnlocks.map(id => carById(id).name).join(', ')}! Yours FREE — see them at the end of the run.`);
    } else showUnlockCelebration(migUnlocks.map(id => carById(id)), { summary: true });
  }
  refreshUnlockProgress();
  if (AUTO && !SHOT) { /* auto without shot still starts driving */ }
  // verification fast-forward: advance the simulation without rendering
  const ff = parseFloat(params.get('ff') || '0');
  if (ff > 0) { for (let i = 0; i < Math.min(ff * 60, 3600); i++) update(1 / 60); }
  const startKmh = parseFloat(params.get('speed') || '0');
  if (startKmh > 0) { G.speedMs = startKmh / 3.6; G.kmh = startKmh; }
  // Task F warm-up: compile driving + garage shader programs while
  // the loading screen is still up, so menu->garage->drive transitions
  // do not hitch on first-render program compilation.
  try { renderer.compile(scene, camera); renderer.compile(garageScene, garageCamera); } catch (e) { /* compile is best-effort */ }
  frame();
}).catch(e => {
  console.error('LOAD FAILED', e);
  document.querySelector('#loading .box').innerHTML = 'FAILED TO LOAD<br><span style="font-size:13px;opacity:.8">' + e.message + '</span>';
});
