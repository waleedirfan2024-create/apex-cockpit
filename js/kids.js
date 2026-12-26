// Apex Cockpit — kids-rebuild gameplay logic (Phase 5).
// Pure functions over the save object (no DOM, no THREE, no network).
// Everything here is offline/local only (R-38). Unit-testable in node.
import { xpForLevel, xpToNextLevel, levelForXp, levelReward, roadPassXpForTier, roadPassReward, ROAD_PASS_TIERS } from '../data/progression.js';
import { WEEKLY_CHALLENGES, pickDailyQuests, questById } from '../data/quests.js';
import { rollSpin, spinOddsText } from '../data/spin.js';

export const PRESET_NAMES = ['Ace', 'Zoom', 'Turbo', 'Nova', 'Blaze', 'Comet', 'Dash', 'Sunny', 'Max', 'Luna'];
export const AVATARS = [
  { id: 'fox', name: 'Fox', color: '#ff8c42', glyph: '🦊' },
  { id: 'rocket', name: 'Rocket', color: '#35d0ff', glyph: '🚀' },
  { id: 'star', name: 'Star', color: '#ffc400', glyph: '⭐' },
  { id: 'shark', name: 'Shark', color: '#7fb3ff', glyph: '🦈' },
  { id: 'panda', name: 'Panda', color: '#f4f6ff', glyph: '🐼' },
  { id: 'robot', name: 'Robot', color: '#b78cff', glyph: '🤖' },
  { id: 'bolt', name: 'Bolt', color: '#ffe14d', glyph: '⚡' },
  { id: 'rainbow', name: 'Rainbow', color: '#ff5d8f', glyph: '🌈' },
];
// Avatar glyphs are preset pictographs for the *player's own* avatar only
// (a chosen character, not a UI icon) — UI icons elsewhere stay SVG.
export function avatarById(id) { return AVATARS.find(a => a.id === id) || AVATARS[0]; }
export const HELMET_COLORS = ['#ff5d8f', '#35d0ff', '#ffc400', '#3ddc84', '#b78cff', '#ff8c42', '#f4f6ff', '#222831'];

export const PAINTS = [
  { id: 'arctic-white', name: 'Arctic White', hex: '#e9e9e6' }, { id: 'sunset-orange', name: 'Sunset Orange', hex: '#ff7a1a' },
  { id: 'ocean-teal', name: 'Ocean Teal', hex: '#0ea5a5' }, { id: 'bubblegum-pink', name: 'Bubblegum Pink', hex: '#ff7fb0' },
  { id: 'lime-zest', name: 'Lime Zest', hex: '#a8e10c' }, { id: 'sky-blue', name: 'Sky Blue', hex: '#4aa8ff' },
  { id: 'grape-purple', name: 'Grape Purple', hex: '#8a4dff' }, { id: 'cherry-red', name: 'Cherry Red', hex: '#e11d2e' },
  { id: 'mint-fresh', name: 'Mint Fresh', hex: '#7fe3b0' }, { id: 'midnight-navy', name: 'Midnight Navy', hex: '#1b2a6b' },
  { id: 'golden-hour', name: 'Golden Hour', hex: '#ffb52e' }, { id: 'racing-yellow', name: 'Racing Yellow', hex: '#ffc400' },
];
export const FINISHES = ['gloss', 'matte', 'metallic', 'chameleon'];
export const WHEEL_STYLES = ['standard', 'sport', 'chrome', 'neon', 'off-road', 'gold'];
export const UNDERGLOW = [null, '#35d0ff', '#ff5d8f', '#ffc400', '#3ddc84', '#b78cff'];
export const PLATES = ['APX 001', 'APX 007', 'ZOOM 1', 'TURBO 2', 'NOVA 3', 'ACE 99', 'STAR 5', 'PIP 42'];
export const STICKERS = ['star', 'lightning-bolt', 'flame', 'rainbow', 'rocket', 'checkered-flag', 'smiley', 'shark', 'crown', 'paw-print'];
export const FLAMES = [null, '#ff7a1a', '#35d0ff', '#ff5d8f', '#3ddc84', '#b78cff'];

// ---- Coins (v1.7.0 Task D) ----
// EVERY coin grant goes through here (or the run-coin path in main.js):
// the wallet AND the lifetime meter (stats.totalCoinsEarned, the car
// unlock meter) rise together. Spending never touches the meter, so
// buying upgrades can no longer delay a car unlock. Before Task D the
// quest / spin / level / Road Pass grants below raised the wallet only
// and silently did not count toward lifetime earnings.
export function earnCoins(save, amount) {
  const n = Math.max(0, Math.floor(amount || 0));
  if (!n) return 0;
  save.coins = Math.max(0, (save.coins || 0) + n);
  save.stats = save.stats || {};
  save.stats.totalCoinsEarned = Math.max(0, save.stats.totalCoinsEarned || 0) + n;
  return n;
}

// ---- XP / levels (R-22) ----
export const DUPLICATE_REWARD_COINS = 75;
export function grantReward(save, reward) {
  if (!reward) return { duplicate: false };
  if (reward.type === 'coins') { earnCoins(save, reward.amount || 0); return { duplicate: false }; }
  // Phase B (V2 hub): gems — second soft currency, earned in play only
  // (level-ups, day-7 daily login, every 5th Road Pass tier). Never bought.
  if (reward.type === 'gems') { save.gems = Math.max(0, (save.gems || 0) + (reward.amount || 0)); return { duplicate: false }; }
  save.collection = save.collection || { stickers: [], paints: [], titles: [] };
  const list = reward.type === 'sticker' ? save.collection.stickers
    : reward.type === 'title' ? save.collection.titles : save.collection.paints;
  // Wheel rewards are unlocked per-car via the customisation list (stored
  // in collection as a paint-like unlock key 'wheels:<id>').
  const key = reward.type === 'wheels' ? 'wheels:' + reward.id : reward.id;
  if (!list.includes(key)) { list.push(key); return { duplicate: false }; }
  // SY-039/041/042: a duplicate cosmetic is never a wasted reward — it
  // converts to coins (counted toward car unlocks like every grant).
  earnCoins(save, DUPLICATE_REWARD_COINS);
  return { duplicate: true, coins: DUPLICATE_REWARD_COINS };
}
export function awardXp(save, amount) {
  if (!(amount > 0)) return { gained: 0, levels: [], level: save.level, xp: save.xp };
  const before = levelForXp(save.xp);
  save.xp = (save.xp || 0) + amount;
  const after = levelForXp(save.xp);
  const levels = [];
  for (let l = before + 1; l <= after; l++) {
    const reward = levelReward(l);
    grantReward(save, reward);
    // Phase B (V2 hub): every level-up also earns 5 gems (second soft
    // currency, play-only). Gems are the premium soft currency; coins stay
    // the everyday one.
    save.gems = Math.max(0, (save.gems || 0) + 5);
    levels.push({ level: l, reward });
  }
  save.level = after;
  return { gained: amount, levels, level: after, xp: save.xp };
}
export function xpProgress(save) {
  const cur = xpForLevel(save.level), next = xpForLevel(Math.min(50, save.level + 1));
  return { level: save.level, xp: save.xp, into: Math.max(0, save.xp - cur), need: Math.max(1, next - cur), nextLevelXp: next };
}
export function nextGoal(save) {
  const p = xpProgress(save);
  if (save.level >= 50) return 'You are at the top — Apex Legend! Keep racing for fun.';
  return `You are ${p.need - p.into} XP from Level ${save.level + 1}.`;
}

// ---- Quests (R-23) ----
export function ensureQuests(save, dateStr) {
  save.quests = save.quests || { daily: [], weekly: [], lastDailyDate: '', lastWeeklyDate: '' };
  if (!Array.isArray(save.quests.graceDaily)) save.quests.graceDaily = [];
  if (!Array.isArray(save.quests.weeklyMaps)) save.quests.weeklyMaps = [];
  // SY-021: a clock set backwards never re-rolls or farms quests.
  if (save.quests.lastDailyDate && dateStr < save.quests.lastDailyDate) return save.quests;
  if (save.quests.lastDailyDate !== dateStr) {
    // Yesterday's completed-but-unclaimed quests stay claimable one extra
    // day (R-23) — never silently lost. Progress-only quests expire.
    save.quests.graceDaily = (save.quests.daily || []).filter(q => q.done && !q.claimed);
    save.quests.daily = pickDailyQuests(dateStr);
    // SY-052: "reach 150 km/h" is not a beginner quest (starter top speed
    // 165, Easy cap ~119) — swap it for a runs quest below level 3.
    if ((save.level || 1) < 3 && save.quests.daily.some(q => q.id === 'dq-speed-150')
        && !save.quests.daily.some(q => q.id === 'dq-runs-3')) {
      save.quests.daily = save.quests.daily.map(q => q.id === 'dq-speed-150'
        ? { id: 'dq-runs-3', progress: 0, done: false, claimed: false } : q);
    }
    save.quests.lastDailyDate = dateStr;
  }
  // Weekly: 2 challenges, refreshed on Monday (ISO week key).
  const d = new Date(dateStr + 'T12:00:00');
  const monday = new Date(d); monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const wk = monday.toISOString().slice(0, 10);
  if (save.quests.lastWeeklyDate !== wk) {
    let seed = 0; for (const ch of wk) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const pool = [...WEEKLY_CHALLENGES]; const picked = [];
    while (picked.length < 2 && pool.length) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; picked.push(pool.splice(seed % pool.length, 1)[0]); }
    save.quests.weekly = picked.map(q => ({ id: q.id, progress: 0, done: false, claimed: false }));
    save.quests.weeklyMaps = []; // SY-030 this week's maps start empty
    save.quests.lastWeeklyDate = wk;
  }
  return save.quests;
}
export function questProgress(save, metric, amount, mapId) {
  if (!(amount > 0)) return [];
  const changed = [];
  const bump = list => {
    for (const q of list || []) {
      if (q.done || q.claimed) continue;
      const def = questById(q.id); if (!def || def.metric !== metric) continue;
      if (def.metric === 'mapDistanceM' && def.map && def.map !== mapId) continue;
      if (def.metric === 'mapsDriven') continue; // handled by questProgressMaps
      q.progress = Math.min(def.target, (q.progress || 0) + amount);
      if (q.progress >= def.target) { q.done = true; changed.push(q.id); }
    }
  };
  bump(save.quests?.daily); bump(save.quests?.weekly);
  return changed;
}
// Max-based progress for "reach X" quests (e.g. topSpeedKmh): the quest
// records the best value ever reached, NOT a sum across runs — two 100 km/h
// runs must not complete a "reach 150 km/h" quest. (Phase 7 fix: the
// dq-speed-150 quest was never fed at all before this.)
export function questProgressMax(save, metric, value) {
  if (!(value > 0)) return [];
  const changed = [];
  const bump = list => {
    for (const q of list || []) {
      if (q.done || q.claimed) continue;
      const def = questById(q.id); if (!def || def.metric !== metric) continue;
      q.progress = Math.min(def.target, Math.max(q.progress || 0, value));
      if (q.progress >= def.target) { q.done = true; changed.push(q.id); }
    }
  };
  bump(save.quests?.daily); bump(save.quests?.weekly);
  return changed;
}
export function questProgressMaps(save, mapIds) {
  // SY-030: weeklyMaps is the week's distinct-map set (reset with the
  // weekly quests), so progress survives across runs/days.
  if (save.quests) {
    const set = new Set(save.quests.weeklyMaps || []);
    for (const m of mapIds || []) set.add(m);
    save.quests.weeklyMaps = [...set];
    mapIds = save.quests.weeklyMaps;
  }
  // Weekly "drive on all 6 maps": progress = distinct maps driven this week.
  for (const q of save.quests?.weekly || []) {
    const def = questById(q.id); if (!def || def.metric !== 'mapsDriven' || q.done) continue;
    q.progress = Math.min(def.target, new Set(mapIds).size);
    if (q.progress >= def.target) q.done = true;
  }
}
export function claimQuest(save, id) {
  const lists = [save.quests?.daily, save.quests?.weekly, save.quests?.graceDaily];
  for (const list of lists) {
    const q = (list || []).find(x => x.id === id);
    if (!q) continue;
    if (!q.done) return { ok: false, reason: 'Not finished yet — keep driving!' };
    if (q.claimed) return { ok: false, reason: 'Already claimed.' };
    const def = questById(id); if (!def) return { ok: false, reason: 'Unknown quest.' };
    q.claimed = true;
    earnCoins(save, def.rewardCoins); // Task D: quest coins count toward car unlocks
    const gems = id.startsWith('wq-') ? 5 : 0; // SY-045 weekly quests drip gems
    if (gems) save.gems = Math.max(0, (save.gems || 0) + gems);
    const xp = awardXp(save, def.rewardXp);
    return { ok: true, reason: `Quest complete! +${def.rewardCoins} coins, +${def.rewardXp} XP${gems ? `, +${gems} gems` : ''}.`, coins: def.rewardCoins, xp: def.rewardXp, gems, levels: xp.levels };
  }
  return { ok: false, reason: 'Quest not found.' };
}
export function questDef(id) { return questById(id); }

// ---- Streak that never punishes (R-25) ----
export function touchStreak(save, todayStr, yesterdayStr) {
  save.streak = save.streak || { count: 0, saves: 1, lastPlayDate: '' };
  const s = save.streak;
  if (s.lastPlayDate === todayStr || (s.lastPlayDate && todayStr < s.lastPlayDate)) return { count: s.count, changed: false }; // SY-021 clock guard
  if (s.lastPlayDate === yesterdayStr) s.count += 1;
  else if (!s.lastPlayDate) s.count = 1;
  else { /* missed days: PAUSE — count unchanged, never reset (R-25) */ }
  // SY-043: streak-save tokens did nothing (the streak never resets, by
  // design) — they are no longer granted or sold. The saves field stays in
  // the schema for old saves; nothing reads it as a currency any more.
  s.lastPlayDate = todayStr;
  return { count: s.count, changed: true };
}

// ---- Road Pass (R-24, same XP as levels — OD-05) ----
export function roadPassTierForXp(xp) {
  let t = 0; while (t < ROAD_PASS_TIERS && xp >= roadPassXpForTier(t + 1)) t++;
  return t;
}
export function claimRoadPass(save, tier) {
  save.roadPass = save.roadPass || { tier: 0, claimedTiers: [] };
  const have = roadPassTierForXp(save.xp || 0);
  if (tier < 1 || tier > ROAD_PASS_TIERS) return { ok: false, reason: 'Unknown tier.' };
  if (tier > have) return { ok: false, reason: `Tier ${tier} is not unlocked yet — keep earning XP!` };
  if (save.roadPass.claimedTiers.includes(tier)) return { ok: false, reason: 'Already claimed.' };
  const reward = roadPassReward(tier);
  const granted = grantReward(save, reward);
  save.roadPass.claimedTiers.push(tier);
  save.roadPass.tier = Math.max(save.roadPass.tier, tier);
  return { ok: true, reason: `Road Pass Tier ${tier}: ${reward.name}${granted.duplicate ? ` (already owned — +${granted.coins} coins instead)` : ''}!`, reward };
}

// ---- Daily spin (R-26) ----
export function spinOnce(save, r = Math.random(), pickRand = Math.random) {
  // SY-040: copy the odds-table entry — mutating it corrupted the shown odds.
  const prize = { ...rollSpin(r) };
  save.collection = save.collection || { stickers: [], paints: [], titles: [] };
  // SY-039: cosmetics are picked from UNOWNED items first; only when the
  // whole group is owned does grantReward convert the duplicate to coins.
  const pickUnowned = (items, ownedKeys, keyOf) => {
    const fresh = items.filter(it => !ownedKeys.includes(keyOf(it)));
    const pool = fresh.length ? fresh : items;
    return pool[Math.floor(pickRand() * pool.length)];
  };
  let granted = { duplicate: false };
  if (prize.type === 'coins') earnCoins(save, prize.amount || 0); // Task D: spin coins count too
  else if (prize.type === 'paint') { const p = pickUnowned(PAINTS, save.collection.paints, x => x.id); granted = grantReward(save, { type: 'paint', id: p.id, name: p.name + ' paint' }); prize.name = p.name + ' paint'; }
  else if (prize.type === 'sticker') { const s = pickUnowned(STICKERS, save.collection.stickers, x => x); granted = grantReward(save, { type: 'sticker', id: s, name: s + ' sticker' }); prize.name = s.replace(/-/g, ' ') + ' sticker'; }
  else if (prize.type === 'wheels') { const w = pickUnowned(WHEEL_STYLES.slice(1), save.collection.paints, x => 'wheels:' + x); granted = grantReward(save, { type: 'wheels', id: w, name: w + ' wheels' }); prize.name = w + ' wheels'; }
  else if (prize.type === 'title') { granted = grantReward(save, { type: 'title', id: 'spin-star', name: 'Spin Star title' }); prize.name = 'Spin Star title'; }
  if (granted.duplicate) prize.name += ` (already owned — +${granted.coins} coins instead)`;
  save.spin = save.spin || { lastSpinDate: '', spinsAvailable: 0 };
  save.spin.spinsAvailable = Math.max(0, (save.spin.spinsAvailable || 0) - 1);
  return prize;
}
export { spinOddsText };

// ---- Revive (R-16) ----
export function reviveCost(distanceM) { return Math.min(500, 50 + Math.floor(Math.max(0, distanceM) / 100) * 10); }

// ---- Progressive unlock (R-13) ----
export function unlocks(save) {
  const totalDist = save.stats?.totalDistance || 0;
  const firstRun = !!save.profile?.firstRunDone;
  const bought = (save.owned || []).length > 1;
  return {
    modes: firstRun,
    quests: firstRun && totalDist >= 500,
    upgrades: save.level >= 2 || bought,
    customise: save.level >= 2 || bought,
    roadpass: save.level >= 3,
    collection: save.level >= 3,
    photo: save.level >= 3, // SY-035 was level 5 (700 XP) — too late for a headline feature
  };
}
export function unlockHint(key) {
  return {
    modes: 'Unlocks after your first drive!',
    quests: 'Unlocks after you drive 500 m!',
    upgrades: 'Unlocks at Level 2 or after your first extra car!',
    customise: 'Unlocks at Level 2 or after your first extra car!',
    roadpass: 'Unlocks at Level 3!',
    collection: 'Unlocks at Level 3!',
    photo: 'Unlocks at Level 3!',
  }[key] || 'Keep driving to unlock!';
}

// ---- Friend challenge seed codes (R-37) ----
// Encodes only road seed + map + mode — no personal data. Format MAP-MODE-XXXX.
const MAP_CODES = { city: 'SUN', desert: 'DES', forest: 'FOR', snow: 'SNO', highway: 'HWY', alpine: 'ALP' }; // v1.15 Alpine Pass seed code (old codes unchanged)
const MODE_CODES = { endless: 'E', mission: 'M', timetrial: 'T', freedrive: 'F' };
export function encodeSeed(mapId, mode, seedNum) {
  const n = (seedNum >>> 0) % 46656; // 36^3
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const code = chars[Math.floor(n / 1296)] + chars[Math.floor(n / 36) % 36] + chars[n % 36];
  return `${MAP_CODES[mapId] || 'SUN'}-${MODE_CODES[mode] || 'E'}${code}`;
}
// v1.15: THE run seed for a code, derived from the decoded fields only.
// The sharer (who generates a code) and the friend (who types it) must
// land on the identical number — the old flow hashed the code string on
// one side and runSeed % 46656 on the other, so they never matched.
export function seedRunSeed(mapId, mode, seed) {
  const str = 'apex-seed:' + mapId + ':' + mode + ':' + ((seed >>> 0) % 46656);
  let x = 2166136261;
  for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619); }
  return x >>> 0;
}
export function decodeSeed(code) {
  const m = /^([A-Z]{3})-([EMTF])([0-9A-Z]{3})$/.exec(String(code || '').trim().toUpperCase());
  if (!m) return null;
  const mapId = Object.keys(MAP_CODES).find(k => MAP_CODES[k] === m[1]);
  const mode = Object.keys(MODE_CODES).find(k => MODE_CODES[k] === m[2]);
  if (!mapId || !mode) return null;
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const seed = chars.indexOf(m[3][0]) * 1296 + chars.indexOf(m[3][1]) * 36 + chars.indexOf(m[3][2]);
  return { mapId, mode, seed };
}

// ---- Collection (R-31) ----
// Phase E (V2 overhaul): the collection is four real groups — paints (12),
// wheels (5), stickers (10) and titles (11) = 38 items. Wheels live in
// save.collection.paints as 'wheels:<id>' keys (see grantReward) and are
// counted in their own group, never as paints. 'spin-star' is an 11th
// title the spin wheel can grant (see spinOnce), so it counts too.
// 'arctic-white' is the factory paint every player starts with — the
// Pocket Rocket ships in it and Customise lists it as owned — so it
// counts as found from the start, not as a prize to chase.
export const COLLECTION_TITLES = [
  'Rookie Racer', 'Road Star', 'Coin Collector', 'Near-Miss Ninja', 'Desert Drifter',
  'Snow Surfer', 'Forest Flyer', 'City Slicker', 'Turbo Titan', 'Apex Legend', 'Spin Star',
];
export const COLLECTION_TOTAL = PAINTS.length + WHEEL_STYLES.length - 1 + STICKERS.length + COLLECTION_TITLES.length; // 12 + 5 + 10 + 11 = 38
export function collectionPct(save) {
  const paints = new Set(save.collection?.paints || []);
  const stickers = new Set(save.collection?.stickers || []);
  const titles = new Set(save.collection?.titles || []);
  const groups = {
    paints: { found: PAINTS.filter(p => p.id === 'arctic-white' || paints.has(p.id)).length, total: PAINTS.length },
    wheels: { found: WHEEL_STYLES.filter(w => w !== 'standard' && paints.has('wheels:' + w)).length, total: WHEEL_STYLES.length - 1 },
    stickers: { found: STICKERS.filter(s => stickers.has(s)).length, total: STICKERS.length },
    titles: { found: COLLECTION_TITLES.filter(t => titles.has(t.toLowerCase().replace(/ /g, '-'))).length, total: COLLECTION_TITLES.length },
  };
  const found = groups.paints.found + groups.wheels.found + groups.stickers.found + groups.titles.found;
  const total = COLLECTION_TOTAL;
  return { found, total, pct: Math.round(100 * found / total), groups };
}
export { xpToNextLevel, levelForXp };
