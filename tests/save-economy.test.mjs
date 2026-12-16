// Apex Cockpit v1.12.0 Phase 1 — save migration + economy unit tests
// (SY-093). Run: node --test tests/save-economy.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ensureSaveFields, previewSaveJSON, importSaveJSON, undoImportSave,
  hasUndoImport, exportSaveJSON, applyDeviceGraphicsDefaults,
  sanitizeName, save, SAVE_VERSION,
} from '../js/save.js';
import {
  earnCoins, grantReward, awardXp, spinOnce, ensureQuests,
  questProgressMaps, DUPLICATE_REWARD_COINS, PAINTS,
} from '../js/kids.js';
import { roadPassXpForTier } from '../data/progression.js';
import { UPGRADES, MAX_UPGRADE_LEVEL, upgradeCost } from '../data/cars.js';
import { SPIN_ODDS } from '../data/spin.js';

test('old v1 save migrates with progress intact', () => {
  const sv = ensureSaveFields({ v: 1, coins: 500, best: 1234, owned: ['mehran', 'civic'], selected: 'civic' });
  assert.equal(sv.v, SAVE_VERSION);
  assert.equal(sv.coins, 500);
  assert.equal(sv.best, 1234);
  assert.ok(sv.owned.includes('pocket_rocket'));
  assert.ok(sv.owned.includes('metro_cruiser'));
  assert.equal(sv.selected, 'metro_cruiser');
});

test('malformed save is sanitised, not trusted (SY-005/006)', () => {
  const sv = ensureSaveFields({
    v: 3, coins: -50, gems: 'lots', owned: ['bogus'],
    profile: { name: '<img src=x onerror=alert(1)>' },
    settings: { sensitivity: 'fast', master: 9, keys: { gas: 'KeyW', brake: 'KeyW' } },
    upgrades: { pocket_rocket: { engine: 99, warp: 3 }, ghost_car: { engine: 2 } },
    xp: 1000, level: 99,
  });
  assert.equal(sv.coins, 0);
  assert.equal(sv.gems, 0);
  assert.ok(!sv.profile.name.includes('<'));
  assert.equal(sv.settings.sensitivity, 1);
  assert.equal(sv.settings.master, 1);
  assert.notEqual(sv.settings.keys.brake, sv.settings.keys.gas);
  assert.equal(sv.upgrades.pocket_rocket.engine, MAX_UPGRADE_LEVEL);
  assert.equal(sv.upgrades.pocket_rocket.warp, undefined);
  assert.equal(sv.upgrades.ghost_car, undefined);
  assert.equal(sv.level, 6); // derived from xp, stored level ignored
});

test('sanitizeName strips markup and caps length', () => {
  assert.equal(sanitizeName('  A<b>ce  '), 'Abce');
  assert.equal(sanitizeName(''), 'Ace');
  assert.equal(sanitizeName('x'.repeat(40)).length, 12);
});

test('future save preview is rejected with update message (SY-001)', () => {
  const r = previewSaveJSON(JSON.stringify({ v: SAVE_VERSION + 1, coins: 5 }));
  assert.equal(r.ok, false);
  assert.match(r.error, /newer version/);
});

test('export/import round-trip with undo (SY-004)', () => {
  const before = save.coins;
  const text = exportSaveJSON('1.12.0');
  const preview = previewSaveJSON(text);
  assert.equal(preview.ok, true);
  assert.equal(preview.summary.coins, before);
  const other = JSON.stringify({ v: SAVE_VERSION, coins: 777, owned: ['pocket_rocket'], profile: { name: 'Zoom' } });
  const r = importSaveJSON(other);
  assert.equal(r.ok, true);
  assert.equal(save.coins, 777);
  assert.equal(hasUndoImport(), true);
  const u = undoImportSave();
  assert.equal(u.ok, true);
  assert.equal(save.coins, before);
});

test('device graphics defaults preserve manual choice (SY-016)', () => {
  const entryPhone = { coarsePointer: true, smallScreen: true, userAgentMobile: true };
  const manual = ensureSaveFields({ v: SAVE_VERSION, settings: { graphics: 'medium' } });
  const r1 = applyDeviceGraphicsDefaults(manual, entryPhone);
  assert.equal(r1.applied, false);
  assert.equal(manual.settings.graphics, 'medium');
  const fresh = ensureSaveFields({ v: SAVE_VERSION });
  const r2 = applyDeviceGraphicsDefaults(fresh, entryPhone);
  assert.equal(r2.applied, true);
  assert.equal(fresh.settings.graphics, 'low');
  assert.equal(fresh.settings.resScale, 0.85); // v1.12 Phase 3 sharper entry default
});

test('comfort settings default + sanitise (v1.12 UR-001)', () => {
  const sv = ensureSaveFields({ v: SAVE_VERSION });
  assert.equal(sv.settings.comfortCam, true);
  assert.equal(sv.settings.brightness, 1);
  const bad = ensureSaveFields({ v: SAVE_VERSION, settings: { comfortCam: 'yes', brightness: 7, resScale: 0.85 } });
  assert.equal(bad.settings.comfortCam, true); // coerced boolean
  assert.equal(bad.settings.brightness, 1); // invalid falls back
  assert.equal(bad.settings.resScale, 0.85); // new scale survives sanitise
  const soft = ensureSaveFields({ v: SAVE_VERSION, settings: { comfortCam: false, brightness: 0.9 } });
  assert.equal(soft.settings.comfortCam, false);
  assert.equal(soft.settings.brightness, 0.9);
});

test('earnCoins credits wallet and lifetime meter together', () => {
  const sv = ensureSaveFields({ v: SAVE_VERSION });
  earnCoins(sv, 120);
  assert.equal(sv.coins, 120);
  assert.equal(sv.stats.totalCoinsEarned, 120);
  earnCoins(sv, -50); // negative grants are ignored
  assert.equal(sv.coins, 120);
});

test('duplicate cosmetic converts to coins (SY-039)', () => {
  const sv = ensureSaveFields({ v: SAVE_VERSION });
  const paint = PAINTS.find(p => p.id !== 'factory') || PAINTS[1];
  const first = grantReward(sv, { type: 'paint', id: paint.id, name: paint.name });
  assert.equal(first.duplicate, false);
  const coinsBefore = sv.coins;
  const second = grantReward(sv, { type: 'paint', id: paint.id, name: paint.name });
  assert.equal(second.duplicate, true);
  assert.equal(sv.coins, coinsBefore + DUPLICATE_REWARD_COINS);
});

test('spin does not mutate the odds table (SY-040)', () => {
  const sv = ensureSaveFields({ v: SAVE_VERSION });
  const before = JSON.stringify(SPIN_ODDS);
  // Force the paint slot: pick r inside the paint band, deterministic pick.
  const total = SPIN_ODDS.reduce((a, o) => a + o.weight, 0);
  let acc = 0, r = 0;
  for (const o of SPIN_ODDS) { if (o.type === 'paint') { r = (acc + o.weight / 2) / total; break; } acc += o.weight; }
  const prize = spinOnce(sv, r, () => 0);
  assert.equal(prize.type, 'paint');
  assert.equal(JSON.stringify(SPIN_ODDS), before);
});

test('awardXp levels up from xp curve', () => {
  const sv = ensureSaveFields({ v: SAVE_VERSION });
  const r = awardXp(sv, 1000);
  assert.equal(sv.level, 6);
  assert.ok(Array.isArray(r.levels) && r.levels.length >= 5);
});

test('road pass tier 1 is reachable in a session (SY-034)', () => {
  assert.equal(roadPassXpForTier(1), 150);
  assert.ok(roadPassXpForTier(30) < 30000);
});

test('maxing one car costs 24,000 coins (SY-036)', () => {
  let total = 0;
  for (const track of Object.values(UPGRADES)) {
    for (let lvl = 0; lvl < MAX_UPGRADE_LEVEL; lvl++) total += upgradeCost(track, lvl);
  }
  assert.equal(total, 24000);
});

test('weekly maps quest tracks distinct maps (SY-030)', () => {
  const sv = ensureSaveFields({ v: SAVE_VERSION });
  ensureQuests(sv, '2026-12-16');
  assert.ok(Array.isArray(sv.quests.weeklyMaps));
  questProgressMaps(sv, ['city', 'desert', 'city']);
  assert.deepEqual([...sv.quests.weeklyMaps].sort(), ['city', 'desert']);
});

test('bestByMode + wild weather + ghost bounds sanitise (GP-061/WD-109/SY-022)', () => {
  const sv = ensureSaveFields({
    v: SAVE_VERSION,
    bestByMode: { endless: 1234.9, bogus: 999, convoy: -5 },
    settings: { weatherMode: 'wild' },
    ghosts: {
      city_endless: { path: [0.123456, -3.98765, 99], best: 1000 },
      bogus_mode: { path: [0], best: 1 },
      city_bogus: { path: [0], best: 1 },
    },
  });
  assert.equal(sv.bestByMode.endless, 1234);
  assert.equal(sv.bestByMode.bogus, undefined);
  assert.equal(sv.bestByMode.convoy, 0);
  assert.equal(sv.settings.weatherMode, 'wild');
  assert.deepEqual(Object.keys(sv.ghosts), ['city_endless']);
  assert.deepEqual(sv.ghosts.city_endless.path, [0.12, -3.99, 6]);
  const bad = ensureSaveFields({ v: SAVE_VERSION, settings: { weatherMode: 'stormy' } });
  assert.equal(bad.settings.weatherMode, 'auto');
});
