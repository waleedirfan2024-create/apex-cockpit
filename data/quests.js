// Apex Cockpit — quest data (Phase 3 scaffolding for Phase 5).
// Daily quest pool + weekly challenge pool (R-23). NOT WIRED UP YET: no
// game code reads this file in Phase 3 — it only defines the pools Phase 5
// will draw from (save.quests already exists in the v3 schema).
// Every quest is achievable in a short session (1-3 min runs): targets are
// small, metrics are things a run already produces (coins, near-misses,
// distance, map driven). Rewards are coins + a little XP.
// Metric names: 'coins' (coins picked in run), 'nearMiss', 'distanceM',
// 'runs' (runs finished), 'mapDistanceM' (distance on a given map),
// 'topSpeedKmh' (reach a speed), 'missions' (missions completed).

export const DAILY_QUESTS = [
  { id: 'dq-coins-15', name: 'Coin Collector', desc: 'Collect 15 coins', metric: 'coins', target: 15, rewardCoins: 50, rewardXp: 20 },
  { id: 'dq-coins-30', name: 'Coin Rush', desc: 'Collect 30 coins', metric: 'coins', target: 30, rewardCoins: 100, rewardXp: 30 },
  { id: 'dq-nearmiss-3', name: 'Close Call', desc: 'Do 3 near-misses', metric: 'nearMiss', target: 3, rewardCoins: 75, rewardXp: 30 },
  { id: 'dq-nearmiss-5', name: 'Near-Miss Ninja', desc: 'Do 5 near-misses', metric: 'nearMiss', target: 5, rewardCoins: 120, rewardXp: 40 },
  { id: 'dq-dist-2km', name: 'Sunday Driver', desc: 'Drive 2 km in total', metric: 'distanceM', target: 2000, rewardCoins: 60, rewardXp: 25 },
  { id: 'dq-dist-5km', name: 'Road Tripper', desc: 'Drive 5 km in total', metric: 'distanceM', target: 5000, rewardCoins: 120, rewardXp: 40 },
  { id: 'dq-city-1km', name: 'City Cruise', desc: 'Drive 1 km in Sunset City', metric: 'mapDistanceM', map: 'city', target: 1000, rewardCoins: 60, rewardXp: 25 },
  { id: 'dq-desert-1km', name: 'Desert Dash', desc: 'Drive 1 km in Desert Dunes', metric: 'mapDistanceM', map: 'desert', target: 1000, rewardCoins: 60, rewardXp: 25 },
  { id: 'dq-snow-1km', name: 'Snow Explorer', desc: 'Drive 1 km in Snow Peaks', metric: 'mapDistanceM', map: 'snow', target: 1000, rewardCoins: 60, rewardXp: 25 },
  { id: 'dq-forest-1km', name: 'Forest Ranger', desc: 'Drive 1 km in Forest Trail', metric: 'mapDistanceM', map: 'forest', target: 1000, rewardCoins: 60, rewardXp: 25 },
  { id: 'dq-speed-150', name: 'Speed Demon', desc: 'Reach 150 km/h', metric: 'topSpeedKmh', target: 150, rewardCoins: 75, rewardXp: 30 },
  { id: 'dq-runs-3', name: 'Three Laps', desc: 'Finish 3 runs', metric: 'runs', target: 3, rewardCoins: 75, rewardXp: 30 },
  { id: 'dq-mission-1', name: 'Mission Ready', desc: 'Complete 1 mission', metric: 'missions', target: 1, rewardCoins: 100, rewardXp: 40 },
];
export const DAILY_QUEST_COUNT = 3; // 3 fresh quests per day (R-23)

export const WEEKLY_CHALLENGES = [
  { id: 'wq-coins-150', name: 'Treasure Hunter', desc: 'Collect 150 coins this week', metric: 'coins', target: 150, rewardCoins: 300, rewardXp: 100 },
  { id: 'wq-nearmiss-25', name: 'Daredevil Week', desc: 'Do 25 near-misses this week', metric: 'nearMiss', target: 25, rewardCoins: 300, rewardXp: 100 },
  { id: 'wq-dist-25km', name: 'Marathon Driver', desc: 'Drive 25 km this week', metric: 'distanceM', target: 25000, rewardCoins: 400, rewardXp: 120 },
  { id: 'wq-maps-5', name: 'World Tour', desc: 'Drive on all 5 maps this week', metric: 'mapsDriven', target: 5, rewardCoins: 350, rewardXp: 120 },
  { id: 'wq-missions-5', name: 'Mission Master', desc: 'Complete 5 missions this week', metric: 'missions', target: 5, rewardCoins: 400, rewardXp: 150 },
  { id: 'wq-runs-15', name: 'Daily Driver', desc: 'Finish 15 runs this week', metric: 'runs', target: 15, rewardCoins: 300, rewardXp: 100 },
];
export const WEEKLY_CHALLENGE_COUNT = 2; // 2 fresh challenges per week

export function questById(id) {
  return DAILY_QUESTS.find(q => q.id === id) || WEEKLY_CHALLENGES.find(q => q.id === id) || null;
}
// Deterministic pick (seeded by date string) so the same day always draws
// the same quests on every device — no server needed.
export function pickDailyQuests(dateStr, count = DAILY_QUEST_COUNT) {
  let seed = 0;
  for (let i = 0; i < dateStr.length; i++) seed = (seed * 31 + dateStr.charCodeAt(i)) >>> 0;
  const pool = [...DAILY_QUESTS];
  const picked = [];
  while (picked.length < count && pool.length) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    picked.push(pool.splice(seed % pool.length, 1)[0]);
  }
  return picked.map(q => ({ id: q.id, progress: 0, done: false, claimed: false }));
}
