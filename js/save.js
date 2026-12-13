// Apex Cockpit — save system (Phase 3: moved out of main.js into js/save.js).
// Keys apex_save_v1 + apex_save_v1_backup, schema v5 (Phase B: gems,
// hubMode, settings.pipTips; old saves v1-v4 migrate). Old saves (v1/v2)
// migrate in place via ensureSaveFields(); wallet, cars, upgrades,
// missions and bests are never wiped. Backup slot: written only after the
// primary write succeeds, so a torn primary write never poisons it.
// This module owns the `save` object: it loads (and persists) it at import
// time, exactly as main.js used to do at its old top-level position.
import { CARS, carUnlockAt } from '../data/cars.js';
import { mapById } from '../data/maps.js';

// ================= SAVE (apex_save_v1; migrates legacy apex_best_m) =================
export const SAVE_KEY = 'apex_save_v1';
export const SAVE_BACKUP_KEY = 'apex_save_v1_backup'; // C9: previous good save, same v2 schema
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
export function suppressPersist() { persistSuppressed = true; }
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
  camera: 'chase', sensitivity: 1.0,
  controls: 'wheel', reduceMotion: false, muted: false, // m9: mute is a persisted setting
  // v1.7.0 Weather Director: weather follows the map + distance driven
  // (Auto), or hazards are off entirely (Calm, accessibility). The old
  // global `rain` toggle is gone — it rained in the desert. Old saves
  // migrate in ensureSaveFields(): `rain` is dropped, weatherMode
  // defaults to 'auto'.
  weatherMode: 'auto', // 'auto' | 'calm'
  // Redesign Phase F: adaptive quality — when on, a slow device steps the
  // EFFECTIVE graphics level down (and back up on recovery) at runtime.
  // The chosen graphics preset is never changed or saved over; the drop
  // is runtime-only and resets on a manual preset change or reload.
  adaptive: true,
  // Phase 3 (kids rebuild): new settings keys (design.md s5). Merged into
  // every save by ensureSaveFields, so old saves pick up the defaults.
  hudScale: 'M', textSize: 'M', colorblind: false, easyMode: false, tilt: false,
  haptics: true, breakReminder: false, musicMuted: false, musicVol: 0.5, photoQuality: 'high',
  // Phase B (V2 hub): Pip is an optional tip helper only — on by default,
  // off hides Pip from the tips ticker and the tutorial bubbles.
  pipTips: true,
  // Phase D (V2 Settings 2.0): every new setting below is real and
  // persisted like the rest. Nested objects (keys, gamepadMap) are always
  // deep-copied on load/reset — never share the DEFAULT_SETTINGS reference.
  resScale: 1, // render resolution multiplier (1 / 0.75 / 0.5)
  shadows: true, bloomOn: true, particles: 'high', // 'high' | 'low' | 'off'
  fpsCap: 'unlimited', // 'unlimited' | '60' | '30'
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
// saved/default preset. Either way gfxProfileVersion is stamped 1, so
// this runs exactly once and never overwrites a manual choice.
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
export function applyDeviceGraphicsDefaults(saveObj, device = {}) {
  if (!saveObj || typeof saveObj !== 'object') return { applied: false, reason: 'no-save' };
  if (!saveObj.settings || typeof saveObj.settings !== 'object') saveObj.settings = {};
  const st = saveObj.settings;
  const version = (typeof st.gfxProfileVersion === 'number' && isFinite(st.gfxProfileVersion))
    ? Math.floor(st.gfxProfileVersion) : 0;
  if (version >= 1) return { applied: false, reason: 'already-set' };
  st.gfxProfileVersion = 1;
  if (!isEntryMobileDevice(device)) return { applied: false, reason: 'desktop' };
  st.graphics = 'low';
  st.resScale = 0.75;
  st.shadows = false;
  st.bloomOn = false;
  st.particles = 'low';
  st.adaptive = true;
  return { applied: true, reason: 'mobile-default' };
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
// Fill every field a newer version expects; v1 saves migrate in place —
// the wallet, cars, upgrades, missions and bests are never wiped.
export function ensureSaveFields(sv) {
  sv = migrateCarIds(sv); // Phase A: v3- ids -> neutral ids, before any defaulting
  sv.v = SAVE_VERSION;
  // m12: a v1 save (or any save) lacking best/coherent numbers used to
  // leave save.best undefined, and Math.max(undefined, dist) is NaN.
  if (typeof sv.coins !== 'number' || !isFinite(sv.coins)) sv.coins = 0;
  if (typeof sv.best !== 'number' || !isFinite(sv.best)) sv.best = 0;
  // Phase B (V2 hub): gems — second soft currency, earned in play only
  // (level-ups, day-7 daily login, every 5th Road Pass tier). Old saves
  // start at 0; nothing else changes.
  if (typeof sv.gems !== 'number' || !isFinite(sv.gems) || sv.gems < 0) sv.gems = 0;
  // Phase B: the hub mode carousel's selected mode (endless | mission |
  // timetrial | freedrive). Unknown values fall back to endless.
  if (!['endless', 'mission', 'timetrial', 'freedrive', 'checkpoint', 'daily', 'convoy', 'coinrush'].includes(sv.hubMode)) sv.hubMode = 'endless';
  sv.upgrades = sv.upgrades || {}; sv.missions = sv.missions || {};
  sv.bestByMap = sv.bestByMap || {}; sv.bestTimeByMap = sv.bestTimeByMap || {};
  for (const k of Object.keys(sv.bestByMap)) {
    if (typeof sv.bestByMap[k] !== 'number' || !isFinite(sv.bestByMap[k])) sv.bestByMap[k] = 0;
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
  const st = sv.settings;
  // v1.7.0: drop the legacy global rain toggle wherever it came from
  // (old save, imported file) and normalise the Weather Director mode.
  delete st.rain;
  if (!['auto', 'calm'].includes(st.weatherMode)) st.weatherMode = 'auto';
  if (!['en', 'ur'].includes(st.language)) st.language = 'en'; // Task G i18n
  // v1.9.0: graphics preset incl. Ultra; unknown values fall back to
  // High. gfxProfileVersion is a non-negative integer (0 = device
  // defaults not applied yet — main.js stamps it at boot, see above).
  if (!['low', 'medium', 'high', 'ultra'].includes(st.graphics)) st.graphics = 'high';
  st.gfxProfileVersion = (typeof st.gfxProfileVersion === 'number' && isFinite(st.gfxProfileVersion) && st.gfxProfileVersion > 0)
    ? Math.floor(st.gfxProfileVersion) : 0;
  st.adaptive = !!st.adaptive;
  if (!['high', 'low', 'off'].includes(st.particles)) st.particles = 'high';
  if (!['unlimited', '60', '30'].includes(st.fpsCap)) st.fpsCap = 'unlimited';
  if (!['kmh', 'mph'].includes(st.speedUnits)) st.speedUnits = 'kmh';
  if (!['S', 'M', 'L'].includes(st.touchSize)) st.touchSize = 'M';
  if (typeof st.resScale !== 'number' || ![1, 0.75, 0.5].includes(st.resScale)) st.resScale = 1;
  for (const k of ['ambience', 'ui']) {
    if (typeof st[k] !== 'number' || !isFinite(st[k])) st[k] = DEFAULT_SETTINGS[k];
    else st[k] = Math.max(0, Math.min(1, st[k]));
  }
  for (const k of ['shadows', 'bloomOn', 'fpsCounter', 'autoAccel', 'highContrast', 'subtitles', 'laneAssist', 'speedLimit', 'headlights']) st[k] = !!st[k];
  st.keys = { ...DEFAULT_SETTINGS.keys, ...(st.keys && typeof st.keys === 'object' ? st.keys : {}) };
  st.gamepadMap = { ...DEFAULT_SETTINGS.gamepadMap, ...(st.gamepadMap && typeof st.gamepadMap === 'object' ? st.gamepadMap : {}) };
  sv.achievements = sv.achievements || {};
  // Phase E (V2 overhaul): achievements the player has already SEEN on the
  // Achievements screen. A freshly unlocked achievement (in achievements
  // but not in achievementsSeen) gets the NEW badge + claim animation once,
  // then it is marked seen. Old saves start with an empty list — every
  // achievement they already hold shows NEW once, which is honest: they
  // never saw the badge before.
  if (!Array.isArray(sv.achievementsSeen)) sv.achievementsSeen = [];
  sv.stats = { ...defaultStats(), ...(sv.stats || {}) };
  sv.stats.mapsDriven = sv.stats.mapsDriven || {};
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
  if (granted.length) migrationUnlocks = granted;
  if (!sv.owned.includes(sv.selected)) sv.selected = 'pocket_rocket';
  sv.daily = { lastClaim: '', streak: 0, ...(sv.daily || {}) };
  // Phase 3 (kids rebuild): v3 fields (design.md s5). Every field gets a
  // default when missing, so v1/v2 saves migrate without losing anything.
  // Phase A (V2): car ids were renamed (see LEGACY_CAR_IDS above);
  // migrateCarIds() at the top of ensureSaveFields() maps old
  // owned/selected/upgrades/custom/ghosts keys to the new ids.
  sv.profile = { name: 'Ace', avatarId: 'fox', helmetColor: '#ff5d8f', createdAt: Date.now(), firstRunDone: false, ...(sv.profile || {}) };
  if (typeof sv.xp !== 'number' || !isFinite(sv.xp) || sv.xp < 0) sv.xp = 0;
  if (typeof sv.level !== 'number' || !isFinite(sv.level) || sv.level < 1) sv.level = 1;
  sv.level = Math.min(50, Math.floor(sv.level));
  sv.roadPass = { tier: 0, claimedTiers: [], ...(sv.roadPass || {}) };
  // Phase F: today's Daily Challenge best ({date, code, mapId, best}).
  // Old saves start empty — no best yet, which the Events screen and the
  // leaderboard show honestly as "no run yet today".
  if (!sv.dailyChallenge || typeof sv.dailyChallenge !== 'object') sv.dailyChallenge = { date: '', code: '', mapId: '', best: 0 };
  if (typeof sv.dailyChallenge.best !== 'number' || !isFinite(sv.dailyChallenge.best)) sv.dailyChallenge.best = 0;
  if (!Array.isArray(sv.roadPass.claimedTiers)) sv.roadPass.claimedTiers = [];
  sv.quests = { daily: [], weekly: [], lastDailyDate: '', lastWeeklyDate: '', ...(sv.quests || {}) };
  if (!Array.isArray(sv.quests.daily)) sv.quests.daily = [];
  if (!Array.isArray(sv.quests.weekly)) sv.quests.weekly = [];
  sv.streak = { count: 0, saves: 1, lastPlayDate: '', ...(sv.streak || {}) };
  sv.spin = { lastSpinDate: '', spinsAvailable: 0, ...(sv.spin || {}) };
  // Per-car customisation defaults = the car's current paint/finish.
  sv.custom = sv.custom || {};
  for (const c of CARS) {
    if (!sv.custom[c.id] || typeof sv.custom[c.id] !== 'object') {
      sv.custom[c.id] = { paint: c.paintName, finish: 'gloss', wheels: 'standard', underglow: null, spoiler: false, plate: 'APX 001', stickers: [], flame: null, tint: 'clear' };
    }
  }
  sv.collection = { stickers: [], paints: [], titles: [], ...(sv.collection || {}) };
  sv.ghosts = sv.ghosts || {};
  sv.profiles = Array.isArray(sv.profiles) ? sv.profiles : [];
  sv.challengeSeeds = { lastSeed: '', ...(sv.challengeSeeds || {}) };
  sv.tutorialDone = !!sv.tutorialDone;
  sv.unlocked = { modes: false, quests: false, upgrades: false, roadpass: false, collection: false, photo: false, ...(sv.unlocked || {}) };
  return sv;
}
export function loadSave() {
  // C9: one bad field (or a torn write) used to wipe the whole save. The
  // primary is now validated first; on failure the backup slot is tried
  // before falling back to a fresh profile, and the player is told.
  const tryLoad = raw => {
    if (!raw) return null;
    let s;
    try { s = JSON.parse(raw); } catch (e) { return null; } // torn write — try the next slot
    if (s && (s.v === 1 || s.v === 2 || s.v === 3 || s.v === 4 || s.v === 5) && Array.isArray(s.owned) && typeof s.coins === 'number') {
      return ensureSaveFields(s);
    }
    return null;
  };
  try {
    // T2 fix (R-48): only warn when a save key EXISTS but is unparseable/
    // invalid. A fresh install (no keys at all) must log zero save warnings.
    const primaryRaw = localStorage.getItem(SAVE_KEY);
    const primary = tryLoad(primaryRaw);
    if (primary) return primary;
    if (primaryRaw !== null) console.warn('primary save invalid, trying backup');
    const backupRaw = localStorage.getItem(SAVE_BACKUP_KEY);
    const backup = tryLoad(backupRaw);
    if (backup) { saveRecovered = 'backup'; return backup; }
    if (backupRaw !== null) console.warn('backup save invalid, no usable save found, starting fresh');
  } catch (e) { console.warn('save read failed', e); }
  // Only report a damaged save when there WAS something to read — a
  // genuine first run (no keys at all) is not damage.
  if (localStorage.getItem(SAVE_KEY) || localStorage.getItem(SAVE_BACKUP_KEY)) saveRecovered = 'fresh';
  // First run (or pre-v1 save): keep the old best-distance key, nothing is lost.
  return ensureSaveFields({
    v: SAVE_VERSION, coins: 0, owned: ['pocket_rocket'], selected: 'pocket_rocket',
    best: +(localStorage.getItem('apex_best_m') || 0), upgrades: {}, missions: {},
    bestByMap: {}, bestTimeByMap: {}, selectedMap: 'city',
  });
}
export const save = loadSave();
// (main.js restores the persisted mute state from save.settings.muted.)
persistSave(); // make the v1 file (and any migration) durable on first boot
export function persistSave() {
  if (persistSuppressed) return;
  try {
    if (save.stats) save.stats.maxWallet = Math.max(save.stats.maxWallet || 0, save.coins);
    const json = JSON.stringify(save);
    localStorage.setItem(SAVE_KEY, json);
    // C9: backup slot — the last good save, written only after the primary
    // write succeeded, so a torn primary write never poisons the backup.
    try { localStorage.setItem(SAVE_BACKUP_KEY, json); } catch (e) { console.warn('backup save write failed', e); }
    localStorage.setItem('apex_best_m', String(save.best)); // keep the legacy key in sync
  } catch (e) { console.warn('save write failed', e); }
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
export function exportSaveJSON() { return JSON.stringify(save); }
export function importSaveJSON(text) {
  let s;
  try { s = JSON.parse(text); } catch (e) { return { ok: false, error: 'That file is not valid JSON.' }; }
  if (!validateSaveObject(s)) return { ok: false, error: 'That file is not an Apex Cockpit save.' };
  const migrated = ensureSaveFields(s);
  for (const k of Object.keys(save)) delete save[k];
  Object.assign(save, migrated);
  persistSave();
  return { ok: true };
}
// Full reset: removes every save key (primary, backup, legacy best) — the
// caller reloads, and the next boot starts at onboarding with a fresh save.
export function wipeSaveKeys() {
  try {
    localStorage.removeItem(SAVE_KEY);
    localStorage.removeItem(SAVE_BACKUP_KEY);
    localStorage.removeItem('apex_best_m');
  } catch (e) { console.warn('save wipe failed', e); }
}
