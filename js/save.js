// Apex Cockpit — save system (Phase 3: moved out of main.js into js/save.js).
// Keys apex_save_v1 + apex_save_v1_backup, schema v5 (Phase B: gems,
// hubMode, settings.pipTips; old saves v1-v4 migrate). Old saves (v1/v2)
// migrate in place via ensureSaveFields(); wallet, cars, upgrades,
// missions and bests are never wiped. Backup slot: written only after the
// primary write succeeds, so a torn primary write never poisons it.
// This module owns the `save` object: it loads (and persists) it at import
// time, exactly as main.js used to do at its old top-level position.
import { CARS, carUnlockAt, UPGRADES, MAX_UPGRADE_LEVEL } from '../data/cars.js';
import { MAPS, mapById } from '../data/maps.js';
import { levelForXp } from '../data/progression.js';

// ================= SAVE (apex_save_v1; migrates legacy apex_best_m) =================
export const SAVE_KEY = 'apex_save_v1';
export const SAVE_BACKUP_KEY = 'apex_save_v1_backup'; // previous primary contents (rotated on every persist, SY-003)
export const SAVE_QUARANTINE_KEY = 'apex_save_future_quarantine'; // SY-001: raw bytes of a newer-schema save, never overwritten
export const SAVE_PREIMPORT_KEY = 'apex_save_preimport'; // SY-004: undo-import stash
export const SAVE_VERSION = 5; // Phase B (V2 hub): v5 adds gems (second soft
// currency, earned in play only), hubMode (the carousel's selected mode),
// and settings.pipTips (Pip is an optional tip helper only). Old saves
// (v1–v4) migrate in place via ensureSaveFields() — wallet, cars, upgrades,
// missions and bests are never wiped.
// Phase A (V2 overhaul): v4 renames internal car ids from real brand names
// to neutral ids (pocket_rocket, metro_cruiser, trail_titan, solar_fang;
// 'storm' unchanged). Display names were already original. Old saves
// (v1–v3) migrate in place via migrateCarIds() below — wallet, cars,
// upgrades, missions and bests are never wiped.
// Phase 3 (kids rebuild): v3 adds profile, XP/level, Road Pass, quests,
// streak, spin, customisation, collection, ghosts, profiles, challenge seeds,
// tutorial/unlocked flags + new settings/stats keys (design.md s5). tryLoad
// still accepts v1, v2 and v3 — old saves migrate in place, wallet/cars/upgrades/
// missions/bests intact (same rule as the v1->v2 migration).
// Phase A: old -> new internal car id map (v3 and earlier saves only).
export const LEGACY_CAR_IDS = { mehran: 'pocket_rocket', civic: 'metro_cruiser', landcruiser: 'trail_titan', lamborghini: 'solar_fang' };
function migrateCarIds(sv) {
  const mapId = id => LEGACY_CAR_IDS[id] || id;
  const mapKeys = obj => {
    if (!obj || typeof obj !== 'object') return obj;
    const out = {};
    for (const k of Object.keys(obj)) out[mapId(k)] = obj[k];
    return out;
  };
  if (Array.isArray(sv.owned)) sv.owned = [...new Set(sv.owned.map(mapId))];
  if (typeof sv.selected === 'string') sv.selected = mapId(sv.selected);
  sv.upgrades = mapKeys(sv.upgrades);
  sv.custom = mapKeys(sv.custom);
  sv.ghosts = mapKeys(sv.ghosts);
  return sv;
}
let saveRecovered = null;
// Phase D: full reset must survive the reload — persistSave() runs on
// beforeunload, so a wipe followed by reload would re-write the live save
// and undo the wipe. The reset handler suppresses further persists first.
// Declared up here (not next to persistSave) because the module calls
// persistSave() at load time, before the later declarations run.
let persistSuppressed = false;
let _persistTimer = 0, _lastPersistAt = 0; // v1.14 debounce (early: persistSave runs at import)
let _lastPersistJson = null; // SY-009 (declared early: persistSave runs at import)
export function suppressPersist() { persistSuppressed = true; }
// SY-002: every storage touch goes through this adapter. Blocked cookies /
// private mode / some WebViews throw on localStorage access; the game must
// still boot and play (in-memory save) instead of dying at import time.
const _memStore = new Map();
let storageAvailable = true;
let lastWriteError = null;
let writeErrorListener = null;
export function getSaveStorageState() { return { available: storageAvailable, writeFailed: !!lastWriteError, recovered: saveRecovered }; }
export function onSaveWriteError(fn) { writeErrorListener = fn; }
function storageGet(key) {
  try { return localStorage.getItem(key); }
  catch (e) { storageAvailable = false; return _memStore.has(key) ? _memStore.get(key) : null; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, value); _memStore.set(key, value); return true; }
  catch (e) {
    storageAvailable = false; _memStore.set(key, value);
    if (!lastWriteError) { lastWriteError = e; if (writeErrorListener) { try { writeErrorListener(e); } catch (err) { /* listener must not break saving */ } } }
    console.warn('save write failed', e);
    return false;
  }
}
function storageRemove(key) {
  _memStore.delete(key);
  try { localStorage.removeItem(key); } catch (e) { storageAvailable = false; }
}
function storageKeys() {
  const keys = new Set(_memStore.keys());
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k) keys.add(k); } }
  catch (e) { storageAvailable = false; }
  return [...keys];
}
// SY-010: another tab wrote the save — stop this (stale) tab overwriting it.
export function noteExternalSaveChange() { persistSuppressed = true; }
export function getSaveRecovered() { return saveRecovered; } // C9: 'backup' | 'fresh' | null — surfaced to the player at boot
// v1.7.0 Task D: cars granted by the lifetime-coins migration inside
// ensureSaveFields() (boot load, save import, profile restore). The
// caller takes the list once and shows ONE summary celebration card —
// never one card per car, and never again on the next load, because
// the cars are owned (and persisted) from then on.
let migrationUnlocks = [];
export function takeMigrationUnlocks() { const r = migrationUnlocks; migrationUnlocks = []; return r; }
export const DEFAULT_SETTINGS = {
  master: 0.7, engine: 0.8, music: 0.5, sfx: 0.8,
  graphics: 'high', // 'low' | 'medium' | 'high' | 'ultra' (v1.9.0)
  // v1.9.0: 0 = device graphics defaults not applied yet (old saves and
  // fresh installs). main.js calls applyDeviceGraphicsDefaults() once at
  // boot; it stamps 1 either way, so a later manual choice is preserved.
  gfxProfileVersion: 0,
  gfxExplicit: false, // SY-015: player picked a preset by hand (device defaults must not override)
  graphicsAuto: false, // v1.13 Step 3: AUTO preset chosen (detected level in `graphics`; manual pick clears it)
  camera: 'chase', sensitivity: 1.0,
  controls: 'wheel', reduceMotion: false, muted: false, // m9: mute is a persisted setting
  // v1.7.0 Weather Director: weather follows the map + distance driven
  // (Auto), or hazards are off entirely (Calm, accessibility). The old
  // global `rain` toggle is gone — it rained in the desert. Old saves
  // migrate in ensureSaveFields(): `rain` is dropped, weatherMode
  // defaults to 'auto'.
  weatherMode: 'auto', // 'auto' | 'calm' | 'wild' (WD-109)
  // Redesign Phase F: adaptive quality — when on, a slow device steps the
  // EFFECTIVE graphics level down (and back up on recovery) at runtime.
  // The chosen graphics preset is never changed or saved over; the drop
  // is runtime-only and resets on a manual preset change or reload.
  adaptive: true,
  // Phase 3 (kids rebuild): new settings keys (design.md s5). Merged into
  // every save by ensureSaveFields, so old saves pick up the defaults.
  hudScale: 'M', textSize: 'M', colorblind: false, easyMode: false, tilt: false,
  haptics: true, breakReminder: false, musicMuted: false,
  // Phase B (V2 hub): Pip is an optional tip helper only — on by default,
  // off hides Pip from the tips ticker and the tutorial bubbles.
  pipTips: true,
  // Phase D (V2 Settings 2.0): every new setting below is real and
  // persisted like the rest. Nested objects (keys, gamepadMap) are always
  // deep-copied on load/reset — never share the DEFAULT_SETTINGS reference.
  resScale: 1, // render resolution multiplier (1 / 0.75 / 0.5)
  shadows: true, bloomOn: true, aoOn: true, particles: 'high', // 'high' | 'low' | 'off' (aoOn: v1.13 Step 4 AO pass, High/Ultra only)
  fpsCap: 'unlimited', // 'unlimited' | '60' | '30' (v1.15 profile 3: phones default 60, weak phones 30)
  fpsCapExplicit: false, // v1.15: player picked a cap by hand (device defaults must not override)
  shadowsExplicit: false, // v1.15: player toggled shadows by hand (phone default-off must not override)
  fpsCounter: false,
  ambience: 0.8, ui: 0.8, // ambience = per-map ambient loops + birds; ui = button clicks
  keys: { gas: 'KeyW', brake: 'KeyS', left: 'KeyA', right: 'KeyD', nitro: 'KeyN', camera: 'KeyC', pause: 'KeyP', restart: 'KeyR' },
  touchSize: 'M', // 'S' | 'M' | 'L' — scales the on-screen wheel/pedals/buttons
  gamepadMap: { nitro: 0, pause: 9, camera: 2 }, // remappable buttons; steer/gas/brake are fixed (stick + triggers)
  speedUnits: 'kmh', // 'kmh' | 'mph'
  autoAccel: false, highContrast: false, subtitles: false,
  // Phase F (V2 overhaul): driving assists + headlights. laneAssist steers
  // gently toward the lane centre; speedLimit caps top speed at ~72% of
  // the car's top; Easy Mode turns both on automatically. headlights is
  // the persisted headlights state (L key / HUD button toggles it live).
  laneAssist: false, speedLimit: false, headlights: false,
  // v1.12 Phase 3 (UR-001 headache comfort): comfortCam softens FOV
  // speed-kick, steering camera lead and shake (default ON — calmer for
  // everyone, Reduce Motion stays the stronger setting); brightness is
  // an exposure multiplier (0.9 soft / 1 normal / 1.1 bright).
  comfortCam: true, brightness: 1,
  // v1.14: hood camera, cockpit FOV/head-sway, left-handed HUD,
  // manual gears, damage visuals. All default to v1.13 behaviour.
  cockpitFov: 74, headSway: true, leftHanded: false,
  transmission: 'auto', damageFx: true,
  // v1.7.0 Task G: UI language ('en' | 'ur', Urdu is RTL). Core UI is
  // translated (js/i18n.js); deep content falls back to English.
  language: 'en',
};
// v1.9.0: entry-phone graphics defaults. Pure-ish helpers (no DOM, no
// localStorage): main.js gathers the device signals and calls
// applyDeviceGraphicsDefaults(save, device) early at boot, before the
// renderer reads the settings. device = {coarsePointer, smallScreen,
// deviceMemory, hardwareConcurrency, userAgentMobile} — every field is
// optional; missing signals simply do not count as evidence.
// A phone (coarse pointer and/or mobile UA on a small screen, or a
// mobile device reporting little memory / few cores) starts on Low at
// 75% resolution with shadows/bloom off and light particles, so an
// entry Android (e.g. itel A60s) drives smoothly first and can raise
// the preset manually afterwards. Desktops/touch laptops keep the
// saved/default preset. Either way gfxProfileVersion is stamped, so
// this runs once per profile version and never overwrites a manual
// choice. v1.14.2 stamps profile 2: existing AUTO saves on an entry
// phone are re-affirmed onto the smooth Low profile (the old stamp
// meant the lag fix would never reach the players who need it), while
// a manually picked named preset — and manual resolution/particle
// changes made after AUTO — are preserved exactly.
export function isEntryMobileDevice(device = {}) {
  if (!device || typeof device !== 'object') return false;
  const coarse = !!device.coarsePointer;
  const small = !!device.smallScreen;
  const uaMobile = !!device.userAgentMobile;
  const mem = (typeof device.deviceMemory === 'number' && isFinite(device.deviceMemory))
    ? device.deviceMemory : null;
  const cores = (typeof device.hardwareConcurrency === 'number' && isFinite(device.hardwareConcurrency))
    ? device.hardwareConcurrency : null;
  if (!coarse && !uaMobile) return false; // desktop / fine-pointer laptop
  if (small) return true; // phone-sized touch screen
  if (uaMobile && ((mem !== null && mem <= 4) || (cores !== null && cores <= 6))) return true;
  if (coarse && mem !== null && mem <= 3) return true; // low-memory touch device
  return false;
}
// v1.15 profile 3 (mobile smoothness): a phone that never picked a frame
// cap by hand defaults to an even 60 cap (90/120 Hz panels waste battery
// and heat rendering frames the game cannot sustain evenly); a weak
// phone (little reported memory and/or few cores) defaults to an even
// 30 cap, which paces perfectly on 60/90/120 Hz panels and leaves the
// GPU headroom to hold it. Shadows default OFF on phones (the contact-
// blob AO floor already grounds everything; the shadow pass was the
// single biggest fill cost on Medium). A saved manual choice — named
// preset, explicit cap, explicit shadows toggle — is always preserved;
// AUTO saves migrate because AUTO means "the game picks".
export function isWeakMobileDevice(device = {}) {
  if (!isEntryMobileDevice(device)) return false;
  const mem = (typeof device.deviceMemory === 'number' && isFinite(device.deviceMemory))
    ? device.deviceMemory : null;
  const cores = (typeof device.hardwareConcurrency === 'number' && isFinite(device.hardwareConcurrency))
    ? device.hardwareConcurrency : null;
  if (mem !== null && mem <= 3) return true;
  if (cores !== null && cores <= 4) return true;
  if (mem !== null && mem <= 4 && cores !== null && cores <= 6) return true;
  return false;
}
export function isMobileDevice(device = {}) {
  if (!device || typeof device !== 'object') return false;
  return isEntryMobileDevice(device)
    || (!!device.smallScreen && (!!device.coarsePointer || !!device.userAgentMobile))
    || (!!device.userAgentMobile && !!device.coarsePointer);
}
export function defaultFpsCapForDevice(device = {}) {
  if (!isMobileDevice(device)) return 'unlimited'; // desktop keeps the saved/default cap
  return isWeakMobileDevice(device) ? '30' : '60';
}
export function applyDeviceGraphicsDefaults(saveObj, device = {}) {
  if (!saveObj || typeof saveObj !== 'object') return { applied: false, reason: 'no-save' };
  if (!saveObj.settings || typeof saveObj.settings !== 'object') saveObj.settings = {};
  const st = saveObj.settings;
  const version = (typeof st.gfxProfileVersion === 'number' && isFinite(st.gfxProfileVersion))
    ? Math.floor(st.gfxProfileVersion) : 0;
  if (version >= 3) return { applied: false, reason: 'already-set' };
  st.gfxProfileVersion = 3; // v1.15 phone cap + shadows-off migration (see header)
  // v1.15: cap/shadows defaults land on AUTO + untouched saves only.
  // A manual named preset with an untouched cap keeps its saved cap:
  // before fpsCapExplicit existed, a hand-picked UNLIMITED is
  // indistinguishable from the shipped default, so it is preserved.
  const autoOrUntouched = !!st.graphicsAuto
    || (!st.gfxExplicit && st.graphics === 'high' && st.resScale === 1);
  // SY-016 untouched test must run BEFORE the shadows-off default
  // below mutates st.shadows, or a fresh save stops looking untouched.
  const untouched = !st.gfxExplicit && st.graphics === 'high' && st.resScale === 1
    && st.shadows !== false && st.bloomOn !== false && st.particles === 'high';
  let capApplied = false;
  if (isMobileDevice(device) && autoOrUntouched) {
    if (!st.fpsCapExplicit && st.fpsCap === 'unlimited') {
      st.fpsCap = defaultFpsCapForDevice(device);
      capApplied = true;
    }
    if (!st.shadowsExplicit && st.shadows !== false) {
      st.shadows = false; // phone default: contact AO instead of shadow pass
      capApplied = true;
    }
  }
  if (!isEntryMobileDevice(device)) {
    // v1.13 Step 3: an untouched desktop default is AUTO too (main.js
    // re-detects the level at boot); a manual choice is never touched.
    if (!st.gfxExplicit && st.graphics === 'high' && st.resScale === 1) st.graphicsAuto = true;
    return capApplied
      ? { applied: true, reason: 'mobile-cap-default' }
      : { applied: false, reason: 'desktop' };
  }
  // SY-016: an old/imported save whose graphics differ from the shipped
  // defaults was chosen deliberately — never silently overwrite it.
  if (untouched) {
    st.graphicsAuto = true; // v1.13 Step 3: untouched defaults = AUTO (visible in Settings)
    st.graphics = 'low';
    st.resScale = 0.85; // v1.12: Low direct-render funds a sharper start (was 0.75)
    st.shadows = false;
    st.bloomOn = false;
    st.particles = 'low';
    st.adaptive = true;
    return { applied: true, reason: 'mobile-default' };
  }
  // v1.14.2: an existing AUTO save is not a manual preset choice — the
  // player asked the game to pick, and on an entry phone the pick is
  // the smooth Low profile. Re-affirm it so the lag fix reaches saves
  // stamped by profile 1. Fields a player can change after choosing
  // AUTO (resolution other than the old 100%/85% defaults, particles,
  // adaptive, shadows/bloom toggles) are left exactly as they are;
  // only a non-Low detected level (e.g. a save moved from a bigger
  // device) is brought down to Low with its profile fields.
  if (st.graphicsAuto) {
    if (st.graphics !== 'low') {
      st.graphics = 'low';
      if (st.resScale === 1) st.resScale = 0.85;
      st.shadows = false;
      st.bloomOn = false;
      if (st.particles === 'high') st.particles = 'low';
      st.adaptive = true;
    }
    return { applied: true, reason: 'mobile-auto-smooth' };
  }
  return capApplied
    ? { applied: true, reason: 'mobile-cap-default' }
    : { applied: false, reason: 'manual-preserved' };
}
export function defaultStats() {
  return { totalDistance: 0, totalCoinsEarned: 0, totalNearMisses: 0, topSpeed: 0,
    bestRunCoins: 0, bestRunDistance: 0, maxWallet: 0, runs: 0, missionsDone: 0, carsBought: 0,
    upgradesBought: 0, mapsDriven: {}, dailyClaims: 0,
    // Phase 3 (kids rebuild): new stats keys (design.md s5), all 0.
    totalNitroUses: 0, totalPowerups: 0, bestCombo: 0, totalPlayMinutes: 0, photosTaken: 0,
    // v1.7.0 Task G: lifetime weather survived (events finished without
    // a crash during them, metres driven in weather, per-type counts).
    weatherSurvived: 0, weatherDistanceM: 0, weatherByType: {},
    // v1.7.0 Task H: achievement feats (sandstorms/rain survived,
    // best gentle mist streak, rain metres, cumulative hill ascent).
    sandstormsSurvived: 0, rainSurvived: 0, mistBestM: 0,
    rainDistanceM: 0, totalAscentM: 0 };
}

// SY-005/006/007: one sanitiser pass for every loaded/imported/restored
// save. A field that can be repaired is repaired (clamped/coerced), never
// a reason to reject the whole save; strings that reach innerHTML are
// stripped of markup characters here AND escaped at render in main.js.
const _num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
const _int = (v, lo, hi, d = lo) => Math.max(lo, Math.min(hi, Math.floor(_num(v, d))));
export function sanitizeName(v, fallback = 'Ace') {
  const clean = String(v == null ? '' : v).replace(/[<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12);
  return clean || fallback;
}
const _strList = (v, max = 200) => [...new Set((Array.isArray(v) ? v : []).filter(x => typeof x === 'string').map(x => x.slice(0, 64)))].slice(0, max);
const _dateStr = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const AVATAR_IDS = ['fox', 'rocket', 'star', 'shark', 'panda', 'robot', 'bolt', 'rainbow'];
const _hex = (v, d) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : d);
function sanitizeSettings(st) {
  delete st.rain; delete st.musicVol; delete st.photoQuality; // SY-026 dead keys
  for (const k of ['master', 'engine', 'music', 'sfx', 'ambience', 'ui']) {
    st[k] = Math.max(0, Math.min(1, _num(st[k], DEFAULT_SETTINGS[k])));
  }
  st.sensitivity = Math.max(0.5, Math.min(2, _num(st.sensitivity, 1)));
  if (!['chase', 'cockpit', 'hood'].includes(st.camera)) st.camera = 'chase';
  st.cockpitFov = Math.max(62, Math.min(86, _num(st.cockpitFov, 74)));
  if (!['auto', 'manual'].includes(st.transmission)) st.transmission = 'auto';
  for (const k of ['headSway', 'leftHanded', 'damageFx']) st[k] = st[k] !== false && !!st[k] ? true : (k === 'leftHanded' ? !!st[k] : st[k] !== false);
  if (!['wheel', 'buttons'].includes(st.controls)) st.controls = 'wheel';
  if (!['S', 'M', 'L'].includes(st.hudScale)) st.hudScale = 'M';
  if (!['S', 'M', 'L'].includes(st.textSize)) st.textSize = 'M';
  if (!['auto', 'calm', 'wild'].includes(st.weatherMode)) st.weatherMode = 'auto'; // WD-109
  if (!['en', 'ur'].includes(st.language)) st.language = 'en';
  if (!['low', 'medium', 'high', 'ultra'].includes(st.graphics)) st.graphics = 'high';
  st.gfxProfileVersion = _int(st.gfxProfileVersion, 0, 99, 0);
  if (!['high', 'low', 'off'].includes(st.particles)) st.particles = 'high';
  if (!['unlimited', '60', '30'].includes(st.fpsCap)) st.fpsCap = 'unlimited';
  if (!['kmh', 'mph'].includes(st.speedUnits)) st.speedUnits = 'kmh';
  if (!['S', 'M', 'L'].includes(st.touchSize)) st.touchSize = 'M';
  if (![1.25, 1, 0.85, 0.75, 0.5].includes(st.resScale)) st.resScale = 1; // 1.25 = Ultra supersample opt-in (v1.13 Step 4)
  if (![0.9, 1, 1.1].includes(st.brightness)) st.brightness = 1;
  for (const k of ['adaptive', 'shadows', 'bloomOn', 'aoOn', 'fpsCounter', 'autoAccel', 'highContrast',
    'subtitles', 'laneAssist', 'speedLimit', 'headlights', 'reduceMotion', 'muted', 'colorblind',
    'easyMode', 'tilt', 'haptics', 'breakReminder', 'musicMuted', 'pipTips', 'gfxExplicit', 'comfortCam', 'graphicsAuto', 'fpsCapExplicit', 'shadowsExplicit']) st[k] = !!st[k];
  // Key bindings: strings, no duplicates (a duplicate falls back to default).
  st.keys = { ...DEFAULT_SETTINGS.keys, ...(st.keys && typeof st.keys === 'object' ? st.keys : {}) };
  const seenCodes = new Set();
  for (const k of Object.keys(DEFAULT_SETTINGS.keys)) {
    if (typeof st.keys[k] !== 'string' || !st.keys[k] || seenCodes.has(st.keys[k])) st.keys[k] = DEFAULT_SETTINGS.keys[k];
    seenCodes.add(st.keys[k]);
  }
  st.gamepadMap = { ...DEFAULT_SETTINGS.gamepadMap, ...(st.gamepadMap && typeof st.gamepadMap === 'object' ? st.gamepadMap : {}) };
  for (const k of Object.keys(DEFAULT_SETTINGS.gamepadMap)) st.gamepadMap[k] = _int(st.gamepadMap[k], 0, 16, DEFAULT_SETTINGS.gamepadMap[k]);
  return st;
}
function sanitizeQuestList(list) {
  return (Array.isArray(list) ? list : [])
    .filter(q => q && typeof q === 'object' && typeof q.id === 'string')
    .slice(0, 12)
    .map(q => ({ id: q.id.slice(0, 48), progress: Math.max(0, _num(q.progress, 0)), done: !!q.done, claimed: !!q.claimed }));
}

// Fill every field a newer version expects; v1 saves migrate in place —
// the wallet, cars, upgrades, missions and bests are never wiped.
export function ensureSaveFields(sv) {
  sv = migrateCarIds(sv); // Phase A: v3- ids -> neutral ids, before any defaulting
  sv.v = SAVE_VERSION;
  // m12: a v1 save (or any save) lacking best/coherent numbers used to
  // leave save.best undefined, and Math.max(undefined, dist) is NaN.
  sv.coins = _int(sv.coins, 0, 100000000, 0);
  sv.best = _int(sv.best, 0, 100000000, 0);
  delete sv._exportedAt; delete sv._appVersion; // SY-013 export metadata, not save state
  // Phase B (V2 hub): gems — second soft currency, earned in play only
  // (level-ups, day-7 daily login, every 5th Road Pass tier). Old saves
  // start at 0; nothing else changes.
  sv.gems = _int(sv.gems, 0, 1000000, 0);
  // Phase B: the hub mode carousel's selected mode (endless | mission |
  // timetrial | freedrive). Unknown values fall back to endless.
  if (!['endless', 'mission', 'timetrial', 'freedrive', 'checkpoint', 'daily', 'convoy', 'coinrush'].includes(sv.hubMode)) sv.hubMode = 'endless';
  if (!sv.upgrades || typeof sv.upgrades !== 'object' || Array.isArray(sv.upgrades)) sv.upgrades = {};
  for (const car of CARS) {
    const lv = sv.upgrades[car.id];
    if (!lv || typeof lv !== 'object' || Array.isArray(lv)) { delete sv.upgrades[car.id]; continue; }
    for (const track of UPGRADES) lv[track.id] = _int(lv[track.id], 0, MAX_UPGRADE_LEVEL, 0);
    for (const k of Object.keys(lv)) if (!UPGRADES.some(t => t.id === k)) delete lv[k];
  }
  for (const k of Object.keys(sv.upgrades)) if (!CARS.some(c => c.id === k)) delete sv.upgrades[k];
  if (!sv.missions || typeof sv.missions !== 'object' || Array.isArray(sv.missions)) sv.missions = {};
  for (const k of Object.keys(sv.missions)) {
    const m = sv.missions[k];
    if (!m || typeof m !== 'object') { delete sv.missions[k]; continue; }
    m.completed = !!m.completed;
    if (typeof m.best !== 'number' || !isFinite(m.best) || m.best < 0) delete m.best;
  }
  if (!sv.bestByMap || typeof sv.bestByMap !== 'object' || Array.isArray(sv.bestByMap)) sv.bestByMap = {};
  if (!sv.bestTimeByMap || typeof sv.bestTimeByMap !== 'object' || Array.isArray(sv.bestTimeByMap)) sv.bestTimeByMap = {};
  for (const k of Object.keys(sv.bestByMap)) {
    if (!MAPS.some(m => m.id === k)) { delete sv.bestByMap[k]; continue; }
    sv.bestByMap[k] = _int(sv.bestByMap[k], 0, 100000000, 0);
  }
  for (const k of Object.keys(sv.bestTimeByMap)) {
    const v = sv.bestTimeByMap[k];
    if (!MAPS.some(m => m.id === k) || typeof v !== 'number' || !isFinite(v) || v <= 0) delete sv.bestTimeByMap[k];
  }
  // GP-061: per-mode best distances (mission/TT completions record too,
  // and a Free Drive cruise no longer inflates the Endless best).
  if (!sv.bestByMode || typeof sv.bestByMode !== 'object' || Array.isArray(sv.bestByMode)) sv.bestByMode = {};
  for (const k of Object.keys(sv.bestByMode)) {
    if (!['endless','mission','timetrial','freedrive','checkpoint','daily','convoy','coinrush'].includes(k)) { delete sv.bestByMode[k]; continue; }
    sv.bestByMode[k] = _int(sv.bestByMode[k], 0, 100000000, 0);
  }
  sv.selectedMap = mapById(sv.selectedMap).id;
  // v1.7.0 Task D: owned is always a clean list of real car ids (an old
  // buyCar bug could push an unknown id in; duplicates are dropped).
  // The selected car is validated AFTER the milestone grant below, so a
  // selected car the player has now earned stays selected.
  if (!Array.isArray(sv.owned)) sv.owned = [];
  sv.owned = [...new Set(sv.owned.filter(id => CARS.some(c => c.id === id)))];
  if (!sv.owned.includes('pocket_rocket')) sv.owned.unshift('pocket_rocket');
  sv.settings = { ...DEFAULT_SETTINGS, ...(sv.settings || {}) };
  // Phase D: normalise the new settings — unknown enum values fall back
  // to defaults, volumes clamp to 0..1, and the nested key maps are always
  // fresh copies (never the DEFAULT_SETTINGS object itself, which a later
  // rebind would otherwise mutate for every save).
  sanitizeSettings(sv.settings); // SY-007 every settings key normalised
  if (!sv.achievements || typeof sv.achievements !== 'object' || Array.isArray(sv.achievements)) sv.achievements = {};
  for (const k of Object.keys(sv.achievements)) {
    if (typeof sv.achievements[k] !== 'number' || !isFinite(sv.achievements[k])) delete sv.achievements[k];
  }
  // Phase E (V2 overhaul): achievements the player has already SEEN on the
  // Achievements screen. A freshly unlocked achievement (in achievements
  // but not in achievementsSeen) gets the NEW badge + claim animation once,
  // then it is marked seen. Old saves start with an empty list — every
  // achievement they already hold shows NEW once, which is honest: they
  // never saw the badge before.
  // SY-023: a save that predates achievementsSeen has already "seen" its
  // achievements in every way that matters — seed seen from held ones.
  if (!Array.isArray(sv.achievementsSeen)) sv.achievementsSeen = Object.keys(sv.achievements);
  sv.achievementsSeen = _strList(sv.achievementsSeen);
  sv.stats = { ...defaultStats(), ...(sv.stats || {}) };
  if (!sv.stats.mapsDriven || typeof sv.stats.mapsDriven !== 'object' || Array.isArray(sv.stats.mapsDriven)) sv.stats.mapsDriven = {};
  for (const k of Object.keys(sv.stats)) {
    if (k === 'mapsDriven' || k === 'weatherByType') continue;
    sv.stats[k] = Math.max(0, _num(sv.stats[k], 0));
  }
  for (const k of Object.keys(sv.stats.mapsDriven)) {
    if (!MAPS.some(m => m.id === k) || !sv.stats.mapsDriven[k]) delete sv.stats.mapsDriven[k];
    else sv.stats.mapsDriven[k] = true;
  }
  // Task G: sanitise lifetime weather stats + first-time weather tips
  // already seen (weatherSeen[type] = true; old saves start unseen, so
  // each weather teaches once, then never again).
  for (const k of ['weatherSurvived', 'weatherDistanceM', 'sandstormsSurvived', 'rainSurvived', 'mistBestM', 'rainDistanceM', 'totalAscentM']) {
    if (typeof sv.stats[k] !== 'number' || !isFinite(sv.stats[k]) || sv.stats[k] < 0) sv.stats[k] = 0;
  }
  if (!sv.stats.weatherByType || typeof sv.stats.weatherByType !== 'object' || Array.isArray(sv.stats.weatherByType)) sv.stats.weatherByType = {};
  for (const k of Object.keys(sv.stats.weatherByType)) {
    if (typeof sv.stats.weatherByType[k] !== 'number' || !isFinite(sv.stats.weatherByType[k])) delete sv.stats.weatherByType[k];
  }
  if (!sv.weatherSeen || typeof sv.weatherSeen !== 'object' || Array.isArray(sv.weatherSeen)) sv.weatherSeen = {};
  // v1.7.0 Task D: lifetime coins earned is the car-unlock meter.
  // Sanitise it, then backfill from the wallet: coins sitting in the
  // wallet were definitely earned, and older versions forgot to count
  // several grant paths (daily / quest / spin / mission / level coins)
  // toward the lifetime total — a returning player must not lose cars
  // they have effectively already earned. The meter never decreases.
  if (typeof sv.stats.totalCoinsEarned !== 'number' || !isFinite(sv.stats.totalCoinsEarned) || sv.stats.totalCoinsEarned < 0) sv.stats.totalCoinsEarned = 0;
  sv.stats.totalCoinsEarned = Math.max(Math.floor(sv.stats.totalCoinsEarned), Math.floor(sv.coins || 0));
  // Grant every car whose milestone the player has already reached.
  // This is the migration for existing saves AND the safety net for
  // imported / restored-profile saves; live unlocks during play are
  // granted by checkCarUnlocks() in main.js the moment coins land.
  const granted = [];
  for (const car of CARS) {
    if (carUnlockAt(car) <= sv.stats.totalCoinsEarned && !sv.owned.includes(car.id)) {
      sv.owned.push(car.id);
      granted.push(car.id);
    }
  }
  if (granted.length) migrationUnlocks = [...new Set([...migrationUnlocks, ...granted])]; // SY-024 append, never overwrite
  if (!sv.owned.includes(sv.selected)) sv.selected = 'pocket_rocket';
  sv.daily = { lastClaim: '', streak: 0, ...(sv.daily && typeof sv.daily === 'object' ? sv.daily : {}) };
  sv.daily.lastClaim = _dateStr(sv.daily.lastClaim);
  sv.daily.streak = _int(sv.daily.streak, 0, 100000, 0);
  // Phase 3 (kids rebuild): v3 fields (design.md s5). Every field gets a
  // default when missing, so v1/v2 saves migrate without losing anything.
  // Phase A (V2): car ids were renamed (see LEGACY_CAR_IDS above);
  // migrateCarIds() at the top of ensureSaveFields() maps old
  // owned/selected/upgrades/custom/ghosts keys to the new ids.
  sv.profile = { name: 'Ace', avatarId: 'fox', helmetColor: '#ff5d8f', createdAt: Date.now(), firstRunDone: false, onboarded: false, ...(sv.profile && typeof sv.profile === 'object' ? sv.profile : {}) };
  sv.profile.name = sanitizeName(sv.profile.name);
  if (!AVATAR_IDS.includes(sv.profile.avatarId)) sv.profile.avatarId = 'fox';
  sv.profile.helmetColor = _hex(sv.profile.helmetColor, '#ff5d8f');
  sv.profile.createdAt = _int(sv.profile.createdAt, 0, 9999999999999, Date.now());
  sv.profile.firstRunDone = !!sv.profile.firstRunDone;
  sv.profile.onboarded = !!sv.profile.onboarded;
  if (typeof sv.profile._pid !== 'string') delete sv.profile._pid;
  sv.xp = _int(sv.xp, 0, 100000000, 0);
  sv.level = levelForXp(sv.xp); // SY-025 xp is the source of truth
  sv.roadPass = { tier: 0, claimedTiers: [], ...(sv.roadPass && typeof sv.roadPass === 'object' ? sv.roadPass : {}) };
  sv.roadPass.tier = _int(sv.roadPass.tier, 0, 30, 0);
  // Phase F: today's Daily Challenge best ({date, code, mapId, best}).
  // Old saves start empty — no best yet, which the Events screen and the
  // leaderboard show honestly as "no run yet today".
  if (!sv.dailyChallenge || typeof sv.dailyChallenge !== 'object') sv.dailyChallenge = { date: '', code: '', mapId: '', best: 0 };
  sv.dailyChallenge.best = _int(sv.dailyChallenge.best, 0, 100000000, 0);
  sv.dailyChallenge.date = _dateStr(sv.dailyChallenge.date);
  sv.dailyChallenge.code = typeof sv.dailyChallenge.code === 'string' ? sv.dailyChallenge.code.slice(0, 16) : '';
  sv.dailyChallenge.mapId = MAPS.some(m => m.id === sv.dailyChallenge.mapId) ? sv.dailyChallenge.mapId : '';
  sv.roadPass.claimedTiers = [...new Set((Array.isArray(sv.roadPass.claimedTiers) ? sv.roadPass.claimedTiers : [])
    .map(t => _int(t, 0, 30, 0)).filter(t => t >= 1))].sort((a, b) => a - b);
  sv.quests = { daily: [], weekly: [], graceDaily: [], weeklyMaps: [], lastDailyDate: '', lastWeeklyDate: '', ...(sv.quests && typeof sv.quests === 'object' ? sv.quests : {}) };
  sv.quests.daily = sanitizeQuestList(sv.quests.daily);
  sv.quests.weekly = sanitizeQuestList(sv.quests.weekly);
  sv.quests.graceDaily = sanitizeQuestList(sv.quests.graceDaily);
  // SY-030: maps driven THIS week (reset with the weekly quests in kids.js).
  sv.quests.weeklyMaps = [...new Set((Array.isArray(sv.quests.weeklyMaps) ? sv.quests.weeklyMaps : []).filter(id => MAPS.some(m => m.id === id)))];
  sv.quests.lastDailyDate = _dateStr(sv.quests.lastDailyDate);
  sv.quests.lastWeeklyDate = _dateStr(sv.quests.lastWeeklyDate);
  sv.streak = { count: 0, saves: 1, lastPlayDate: '', ...(sv.streak && typeof sv.streak === 'object' ? sv.streak : {}) };
  sv.streak.count = _int(sv.streak.count, 0, 100000, 0);
  sv.streak.saves = _int(sv.streak.saves, 0, 3, 0);
  sv.streak.lastPlayDate = _dateStr(sv.streak.lastPlayDate);
  sv.spin = { lastSpinDate: '', spinsAvailable: 0, ...(sv.spin && typeof sv.spin === 'object' ? sv.spin : {}) };
  sv.spin.lastSpinDate = _dateStr(sv.spin.lastSpinDate);
  sv.spin.spinsAvailable = _int(sv.spin.spinsAvailable, 0, 99, 0);
  // Per-car customisation defaults = the car's current paint/finish.
  if (!sv.custom || typeof sv.custom !== 'object' || Array.isArray(sv.custom)) sv.custom = {};
  for (const c of CARS) {
    if (!sv.custom[c.id] || typeof sv.custom[c.id] !== 'object' || Array.isArray(sv.custom[c.id])) {
      sv.custom[c.id] = { paint: c.paintName, finish: 'gloss', wheels: 'standard', underglow: null, spoiler: false, plate: 'APX 001', stickers: [], flame: null, tint: 'clear' };
    }
    const cu = sv.custom[c.id];
    if (typeof cu.paint !== 'string' || !cu.paint) cu.paint = c.paintName;
    if (!['gloss', 'matte', 'metallic', 'chameleon'].includes(cu.finish)) cu.finish = 'gloss';
    if (!['standard', 'sport', 'chrome', 'neon', 'off-road', 'gold'].includes(cu.wheels)) cu.wheels = 'standard';
    cu.underglow = cu.underglow === null ? null : _hex(cu.underglow, null);
    cu.spoiler = !!cu.spoiler;
    cu.plate = sanitizeName(cu.plate, 'APX 001').slice(0, 12);
    cu.stickers = _strList(cu.stickers, 10);
    cu.flame = cu.flame === null ? null : _hex(cu.flame, null);
    if (!['clear', 'light', 'dark'].includes(cu.tint)) cu.tint = 'clear';
  }
  sv.collection = { stickers: [], paints: [], titles: [], ...(sv.collection && typeof sv.collection === 'object' ? sv.collection : {}) };
  sv.collection.stickers = _strList(sv.collection.stickers);
  sv.collection.paints = _strList(sv.collection.paints);
  sv.collection.titles = _strList(sv.collection.titles);
  if (!sv.ghosts || typeof sv.ghosts !== 'object' || Array.isArray(sv.ghosts)) sv.ghosts = {};
  for (const k of Object.keys(sv.ghosts)) { // SY-022 bounded ghost storage
    // v1.15 alpine ghosts survive sanitising
    if (!/^(city|desert|snow|forest|highway|alpine)_(endless|mission|timetrial|freedrive|checkpoint|daily|convoy|coinrush)$/.test(k)) { delete sv.ghosts[k]; continue; }
    const g = sv.ghosts[k];
    if (!g || typeof g !== 'object' || !Array.isArray(g.path)) { delete sv.ghosts[k]; continue; }
    g.path = g.path.slice(0, 400).map(x => Math.round(Math.max(-6, Math.min(6, _num(x, 0))) * 100) / 100); // SY-022 rounded
    g.distance = _int(g.distance, 0, 100000000, 0);
    g.time = Math.max(0, _num(g.time, 0));
    if (typeof g.step !== 'number' || !isFinite(g.step) || g.step <= 0) delete g.step;
  }
  sv.profiles = (Array.isArray(sv.profiles) ? sv.profiles : []).filter(pr => pr && typeof pr === 'object').slice(0, 4);
  for (const pr of sv.profiles) {
    pr.name = sanitizeName(pr.name, 'Player');
    if (!AVATAR_IDS.includes(pr.avatarId)) pr.avatarId = 'star';
    if (pr.profile && typeof pr.profile === 'object') {
      pr.profile.name = sanitizeName(pr.profile.name, pr.name);
      if (!AVATAR_IDS.includes(pr.profile.avatarId)) pr.profile.avatarId = pr.avatarId;
      pr.profile.helmetColor = _hex(pr.profile.helmetColor, '#ff5d8f');
    }
  }
  sv.challengeSeeds = { lastSeed: '', ...(sv.challengeSeeds && typeof sv.challengeSeeds === 'object' ? sv.challengeSeeds : {}) };
  sv.challengeSeeds.lastSeed = typeof sv.challengeSeeds.lastSeed === 'string' ? sv.challengeSeeds.lastSeed.slice(0, 16) : '';
  sv.tutorialDone = !!sv.tutorialDone;
  sv.unlocked = { modes: false, quests: false, upgrades: false, roadpass: false, collection: false, photo: false, ...(sv.unlocked && typeof sv.unlocked === 'object' ? sv.unlocked : {}) };
  for (const k of Object.keys(sv.unlocked)) sv.unlocked[k] = !!sv.unlocked[k];
  // v1.15: _seenScreens is an OBJECT map ({quests:true}) in main.js, but
  // this sanitiser used to force it to an ARRAY — markSeen() then set
  // properties on the array, JSON.stringify dropped them, and NEW badges
  // came back every reload. Migrate array entries to object keys.
  if (Array.isArray(sv._seenScreens)) {
    const seenObj = {};
    for (const k of _strList(sv._seenScreens, 40)) seenObj[k] = true;
    sv._seenScreens = seenObj;
  } else if (!sv._seenScreens || typeof sv._seenScreens !== 'object') sv._seenScreens = {};
  else {
    const seenObj = {};
    for (const k of Object.keys(sv._seenScreens).slice(0, 40)) {
      if (k && sv._seenScreens[k]) seenObj[k.slice(0, 64)] = true;
    }
    sv._seenScreens = seenObj;
  }
  sv.lastSeenAt = _int(sv.lastSeenAt, 0, 9999999999999, 0); // SY-021 clock guard
  return sv;
}
export function loadSave() {
  // C9: one bad field (or a torn write) used to wipe the whole save. The
  // primary is now validated first; on failure the backup slot is tried
  // before falling back to a fresh profile, and the player is told.
  // SY-001: a save from a NEWER schema (v > SAVE_VERSION) is never
  // overwritten by this build: its raw bytes are quarantined, this session
  // boots fresh in memory with persists suppressed, and the player is told
  // to update the game. Downgrading must not destroy progress.
  const parseRaw = raw => {
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  };
  const tryLoad = raw => {
    const s = parseRaw(raw);
    if (s && [1, 2, 3, 4, 5].includes(s.v) && Array.isArray(s.owned) && typeof s.coins === 'number') {
      return ensureSaveFields(s);
    }
    return null;
  };
  const primaryRaw = storageGet(SAVE_KEY);
  const backupRaw = storageGet(SAVE_BACKUP_KEY);
  const futureRaw = [primaryRaw, backupRaw].find(raw => {
    const s = parseRaw(raw);
    return s && typeof s.v === 'number' && s.v > SAVE_VERSION;
  });
  if (futureRaw) {
    if (!storageGet(SAVE_QUARANTINE_KEY)) storageSet(SAVE_QUARANTINE_KEY, futureRaw);
    saveRecovered = 'future';
    persistSuppressed = true; // read-only session: never overwrite the newer save
    return ensureSaveFields({
      v: SAVE_VERSION, coins: 0, owned: ['pocket_rocket'], selected: 'pocket_rocket',
      best: 0, upgrades: {}, missions: {}, bestByMap: {}, bestTimeByMap: {}, selectedMap: 'city',
    });
  }
  const primary = tryLoad(primaryRaw);
  if (primary) return primary;
  if (primaryRaw !== null) console.warn('primary save invalid, trying backup');
  const backup = tryLoad(backupRaw);
  if (backup) { saveRecovered = 'backup'; return backup; }
  if (backupRaw !== null) console.warn('backup save invalid, no usable save found, starting fresh');
  // Only report a damaged save when there WAS something to read — a
  // genuine first run (no keys at all) is not damage.
  if (primaryRaw || backupRaw) saveRecovered = 'fresh';
  // First run (or pre-v1 save): keep the old best-distance key, nothing is lost.
  return ensureSaveFields({
    v: SAVE_VERSION, coins: 0, owned: ['pocket_rocket'], selected: 'pocket_rocket',
    best: +(storageGet('apex_best_m') || 0), upgrades: {}, missions: {},
    bestByMap: {}, bestTimeByMap: {}, selectedMap: 'city',
  });
}
export const save = loadSave();
// (main.js restores the persisted mute state from save.settings.muted.)
persistSave({ flush: true }); // make the v1 file durable on first boot
export function flushPersistSave() { return persistSave({ flush: true }); }
export function persistSave(opts) {
  // v1.14: coalesce bursts — first write immediate, repeats within
  // 300 ms collapse into ONE trailing write. flush:true (beforeunload,
  // visibility-hidden, import/undo, crash-finalise) writes synchronously.
  const now = Date.now();
  if (!(opts && opts.flush) && _lastPersistAt && now - _lastPersistAt < 300) {
    if (!_persistTimer && typeof setTimeout === 'function') {
      _persistTimer = setTimeout(() => { _persistTimer = 0; persistSave({ flush: true }); }, 300);
    }
    return true;
  }
  if (_persistTimer) { clearTimeout(_persistTimer); _persistTimer = 0; }
  _lastPersistAt = now;
  if (persistSuppressed) return false;
  if (save.stats) save.stats.maxWallet = Math.max(save.stats.maxWallet || 0, save.coins);
  if (!save.lastSeenAt || Date.now() - save.lastSeenAt > 30000) save.lastSeenAt = Date.now(); // SY-021 (v1.14: no churn defeating unchanged-skip)
  let json;
  try { json = JSON.stringify(save); } catch (e) { console.warn('save serialise failed', e); return false; }
  if (json === _lastPersistJson) return true; // SY-009 unchanged: skip the writes
  // SY-003: rotate — the backup slot holds the PREVIOUS primary contents,
  // so a bad in-memory state cannot poison both slots in one persist.
  const prev = storageGet(SAVE_KEY);
  if (prev && prev !== json) storageSet(SAVE_BACKUP_KEY, prev);
  const ok = storageSet(SAVE_KEY, json); // SY-008 failure surfaces via onSaveWriteError
  if (ok) {
    _lastPersistJson = json;
    if (storageGet('apex_best_m') !== String(save.best)) storageSet('apex_best_m', String(save.best));
  }
  return ok;
}

// Phase D (Settings 2.0 — Profile and Data): export / import / full reset.
// Import validates BEFORE touching the live save, so a corrupt file can
// never harm the existing save: the same shape check as tryLoad() in
// loadSave() (schema v1–v5, owned array, numeric coins), then the normal
// migration path (ensureSaveFields) so old-version files load too. The
// imported object replaces the live `save` IN PLACE (the binding is a
// const shared with main.js) and is persisted at once.
export function validateSaveObject(s) {
  return !!(s && [1, 2, 3, 4, 5].includes(s.v) && Array.isArray(s.owned) && typeof s.coins === 'number' && isFinite(s.coins));
}
// SY-004: summary for the confirm dialog, without touching the live save.
export function previewSaveJSON(text) {
  let s;
  try { s = JSON.parse(text); } catch (e) { return { ok: false, error: 'That file is not valid JSON.' }; }
  if (s && typeof s.v === 'number' && s.v > SAVE_VERSION) {
    return { ok: false, error: 'That save is from a newer version of Apex Cockpit — update the game first. Your current save was not touched.' };
  }
  if (!validateSaveObject(s)) return { ok: false, error: 'That file is not an Apex Cockpit save.' };
  const clean = ensureSaveFields(JSON.parse(JSON.stringify(s)));
  return { ok: true, summary: {
    name: clean.profile.name, level: clean.level, coins: clean.coins,
    cars: clean.owned.length, version: s.v, exportedAt: s._exportedAt || null,
  } };
}
export function exportSaveJSON(appVersion) {
  // SY-013: dated metadata inside the file (stripped again on load).
  return JSON.stringify({ ...save, _exportedAt: new Date().toISOString(), _appVersion: appVersion || null });
}
export function importSaveJSON(text) {
  let s;
  try { s = JSON.parse(text); } catch (e) { return { ok: false, error: 'That file is not valid JSON.' }; }
  if (s && typeof s.v === 'number' && s.v > SAVE_VERSION) {
    return { ok: false, error: 'That save is from a newer version of Apex Cockpit — update the game first.' };
  }
  if (!validateSaveObject(s)) return { ok: false, error: 'That file is not an Apex Cockpit save.' };
  // SY-004: stash the current save so the import can be undone.
  try { storageSet(SAVE_PREIMPORT_KEY, JSON.stringify(save)); } catch (e) { /* undo is best-effort */ }
  const migrated = ensureSaveFields(s);
  for (const k of Object.keys(save)) delete save[k];
  Object.assign(save, migrated);
  _lastPersistJson = null;
  persistSave({ flush: true });
  return { ok: true, canUndo: !!storageGet(SAVE_PREIMPORT_KEY) };
}
export function undoImportSave() {
  const raw = storageGet(SAVE_PREIMPORT_KEY);
  if (!raw) return { ok: false, error: 'No import to undo.' };
  let s;
  try { s = JSON.parse(raw); } catch (e) { return { ok: false, error: 'The undo stash is damaged.' }; }
  if (!validateSaveObject(s)) return { ok: false, error: 'The undo stash is not a save.' };
  const restored = ensureSaveFields(s);
  for (const k of Object.keys(save)) delete save[k];
  Object.assign(save, restored);
  _lastPersistJson = null;
  persistSave({ flush: true });
  storageRemove(SAVE_PREIMPORT_KEY);
  return { ok: true };
}
export function hasUndoImport() { return !!storageGet(SAVE_PREIMPORT_KEY); }
// Full reset: removes every Apex key (save slots, legacy best, quarantine,
// undo stash, benchmark flag — SY-020) — the caller reloads, and the next
// boot starts at onboarding with a fresh save.
export function wipeSaveKeys() {
  for (const k of storageKeys()) {
    if (k.startsWith('apex_save') || k.startsWith('apex_best') || k.startsWith('apex-cockpit')) storageRemove(k);
  }
  _lastPersistJson = null;
}
