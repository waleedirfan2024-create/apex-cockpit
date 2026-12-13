// Apex Cockpit — progression data (Phase 3 scaffolding for Phase 5).
// XP curve + per-level rewards for levels 1-50 (R-22, R-24). NOT WIRED UP
// YET: no game code reads this file in Phase 3 — it only defines the
// tables Phase 5 will use (save.xp / save.level already exist in the v3
// schema). Road Pass XP source: same XP as levels (OD-05 default).
// Curve: XP to go from level L to L+1 is 100 + (L-1) * 50, so level 1->2
// costs 100 XP and level 49->50 costs 2,500 XP; total XP to reach level 50
// is 63,700. Rewards cycle coins -> paint -> sticker -> wheel -> title,
// with named milestones at levels 5/10/15/20/25/30/40/50.

// Cumulative XP required to REACH a level (level 1 = 0 XP).
export function xpForLevel(level) {
  const L = Math.max(1, Math.min(50, Math.floor(level) || 1));
  let total = 0;
  for (let l = 1; l < L; l++) total += 100 + (l - 1) * 50;
  return total;
}
export function xpToNextLevel(level) {
  const L = Math.max(1, Math.min(49, Math.floor(level) || 1));
  return 100 + (L - 1) * 50;
}
export function levelForXp(xp) {
  let level = 1;
  while (level < 50 && xp >= xpForLevel(level + 1)) level++;
  return level;
}
export const MAX_LEVEL = 50;

export const PAINT_REWARDS = [
  'Sunset Orange', 'Ocean Teal', 'Bubblegum Pink', 'Lime Zest', 'Sky Blue',
  'Grape Purple', 'Cherry Red', 'Mint Fresh', 'Midnight Navy', 'Golden Hour',
];
export const STICKER_REWARDS = [
  'Star', 'Lightning Bolt', 'Flame', 'Rainbow', 'Rocket', 'Checkered Flag',
  'Smiley', 'Shark', 'Crown', 'Paw Print',
];
export const WHEEL_REWARDS = ['Sport', 'Chrome', 'Neon', 'Off-Road', 'Gold'];
export const TITLE_REWARDS = [
  'Rookie Racer', 'Road Star', 'Coin Collector', 'Near-Miss Ninja', 'Desert Drifter',
  'Snow Surfer', 'Forest Flyer', 'City Slicker', 'Turbo Titan', 'Apex Legend',
];

// Per-level reward (level 1 has none — it is the starting level).
// Milestones override the cycle: L5 paint, L10 title, L15 wheels, L20 paint,
// L25 title, L30 wheels, L40 paint, L50 title 'Apex Legend'.
const MILESTONES = {
  5: { type: 'paint', id: 'sunset-orange', name: 'Sunset Orange paint' },
  10: { type: 'title', id: 'road-star', name: 'Road Star title' },
  15: { type: 'wheels', id: 'neon', name: 'Neon wheels' },
  20: { type: 'paint', id: 'golden-hour', name: 'Golden Hour paint' },
  25: { type: 'title', id: 'turbo-titan', name: 'Turbo Titan title' },
  30: { type: 'wheels', id: 'gold', name: 'Gold wheels' },
  40: { type: 'paint', id: 'grape-purple', name: 'Grape Purple paint' },
  50: { type: 'title', id: 'apex-legend', name: 'Apex Legend title' },
};
export function levelReward(level) {
  if (level < 2 || level > 50) return null;
  if (MILESTONES[level]) return { level, ...MILESTONES[level] };
  // Cycle: coins, paint, sticker, wheels, title (coins scale with level).
  const cycle = ['coins', 'paint', 'sticker', 'wheels', 'title'];
  const kind = cycle[(level - 2) % cycle.length];
  const idx = Math.floor((level - 2) / cycle.length);
  if (kind === 'coins') return { level, type: 'coins', id: 'coins', name: `${100 + level * 10} coins`, amount: 100 + level * 10 };
  if (kind === 'paint') { const n = PAINT_REWARDS[idx % PAINT_REWARDS.length]; return { level, type: 'paint', id: n.toLowerCase().replace(/ /g, '-'), name: `${n} paint` }; }
  if (kind === 'sticker') { const n = STICKER_REWARDS[idx % STICKER_REWARDS.length]; return { level, type: 'sticker', id: n.toLowerCase().replace(/ /g, '-'), name: `${n} sticker` }; }
  if (kind === 'wheels') { const n = WHEEL_REWARDS[idx % WHEEL_REWARDS.length]; return { level, type: 'wheels', id: n.toLowerCase().replace(/ /g, '-'), name: `${n} wheels` }; }
  const n = TITLE_REWARDS[idx % TITLE_REWARDS.length];
  return { level, type: 'title', id: n.toLowerCase().replace(/ /g, '-'), name: `${n} title` };
}
// Full table (levels 2-50) for the Road Pass / rewards screens.
export const LEVEL_REWARDS = [];
for (let l = 2; l <= 50; l++) LEVEL_REWARDS.push(levelReward(l));

// Phase F (V2 overhaul): the season that themes the Road Pass screen and
// the hub banner. One season at a time, named + themed in data (not in
// code strings scattered through main.js). The 30-tier track and rewards
// below are unchanged — the season is a theme, never new rewards.
export const SEASON = { number: 1, name: 'Neon Nights', tagline: 'Sunset streets, neon signs and night drives — earn the whole track before the season turns.', accent: '#ff5da2' };

// Road Pass: 30 free tiers (R-24). Tier T unlocks at the XP of level
// (T mapped across levels 1-50: tier thresholds spread evenly over the
// same XP curve, so pass progress and level progress stay in step).
export const ROAD_PASS_TIERS = 30;
export function roadPassXpForTier(tier) {
  const T = Math.max(1, Math.min(ROAD_PASS_TIERS, Math.floor(tier) || 1));
  return Math.round((xpForLevel(50) * T) / ROAD_PASS_TIERS);
}
export function roadPassReward(tier) {
  // Tiers alternate coins and a cosmetic; every 5th tier is a bigger prize.
  // Phase B (V2 hub): every 5th tier pays gems instead of coins — the
  // second soft currency, earned in play only, never bought.
  if (tier % 5 === 0) return { tier, type: 'gems', id: 'gems', name: `${10 + tier} gems`, amount: 10 + tier };
  if (tier % 2 === 0) { const n = STICKER_REWARDS[(tier / 2 - 1) % STICKER_REWARDS.length]; return { tier, type: 'sticker', id: n.toLowerCase().replace(/ /g, '-'), name: `${n} sticker` }; }
  return { tier, type: 'coins', id: 'coins', name: `${50 + tier * 10} coins`, amount: 50 + tier * 10 };
}
export const ROAD_PASS_REWARDS = [];
for (let t = 1; t <= ROAD_PASS_TIERS; t++) ROAD_PASS_REWARDS.push(roadPassReward(t));
