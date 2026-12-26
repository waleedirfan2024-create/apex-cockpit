// Apex Cockpit — missions (Phase 3).
// 28 missions: 5 per original map + 3 Alpine Pass missions. Every objective is measurable in the endless
// recycled-segment engine — distance, run coins, near-misses, speed held,
// elapsed time, or metres driven on a loose surface — so completion can be
// detected in code every frame (see checkMissionProgress() in main.js).
// No mission asks for a landmark that does not exist.
//
// Types:
//   distance  — drive `target` metres in one run (crash = fail)
//   coins     — collect `target` coin PICKUPS in one run (each pickup is
//               worth 4 wallet coins; the mission counts pickups, not value)
//   nearmiss  — score `target` near-misses in one run (above 60 km/h)
//   speed     — hold >= `target` km/h continuously for `hold` seconds
//   timed     — drive `target` metres within `timeLimit` seconds
//   offroad   — drive `target` metres on the map's loose surface
//               (`surface`: sand | ice | dirt; only counts while the car
//               is actually on a patch of that surface)
//
// Unlock rule (per map, sequential): mission 1 is always available;
// mission N (N>1) unlocks only when mission N-1 on the same map is
// completed. Status is persisted in save.missions[id] = { completed, best }.
export const MISSIONS = [
  // ---- Sunset City: traffic + neon ----
  { id: 'city-1', map: 'city', name: 'First Commute', type: 'distance', target: 1000,
    desc: 'Drive 1 km through Sunset City without crashing.',
    objective: 'Drive 1,000 m', reward: 150 },
  { id: 'city-2', map: 'city', name: 'Neon Nights', type: 'coins', target: 20,
    desc: 'Collect 20 coin pickups under the neon signs in one run.',
    objective: 'Collect 20 coin pickups', reward: 220 },
  { id: 'city-3', map: 'city', name: 'Rush Hour Weave', type: 'nearmiss', target: 2,
    desc: 'Score 2 near-misses in city traffic (above 60 km/h).',
    objective: 'Score 2 near-misses', reward: 300 },
  { id: 'city-4', map: 'city', name: 'City Sprint', type: 'timed', target: 2000, timeLimit: 90,
    desc: 'Cover 2 km of city streets in 90 seconds or less.',
    objective: 'Drive 2,000 m in 90 s', reward: 380 },
  { id: 'city-5', map: 'city', name: 'Downtown Express', type: 'speed', target: 120, hold: 5,
    desc: 'Hold 120 km/h or faster for 5 seconds straight.',
    objective: 'Hold 120 km/h for 5 s', reward: 450 },
  // ---- Desert Dunes: sand + long distance ----
  { id: 'desert-1', map: 'desert', name: 'Dune Run', type: 'distance', target: 1500,
    desc: 'Drive 1.5 km across the desert without crashing.',
    objective: 'Drive 1,500 m', reward: 180 },
  { id: 'desert-2', map: 'desert', name: 'Sand Drifter', type: 'offroad', target: 200, surface: 'sand',
    desc: 'Drive 200 m on blown sand (the pale patches on the road).',
    objective: 'Drive 200 m on sand', reward: 270 },
  { id: 'desert-3', map: 'desert', name: 'Desert Haul', type: 'timed', target: 2500, timeLimit: 120,
    desc: 'Cover 2.5 km of desert road in 2 minutes or less.',
    objective: 'Drive 2,500 m in 120 s', reward: 330 },
  { id: 'desert-4', map: 'desert', name: 'Cactus Coins', type: 'coins', target: 24,
    desc: 'Collect 24 coin pickups among the cacti in one run.',
    objective: 'Collect 24 coin pickups', reward: 300 },
  { id: 'desert-5', map: 'desert', name: 'Mirage Speed', type: 'speed', target: 140, hold: 5,
    desc: 'Hold 140 km/h or faster for 5 seconds straight.',
    objective: 'Hold 140 km/h for 5 s', reward: 450 },
  // ---- Snow Peaks: ice control ----
  { id: 'snow-1', map: 'snow', name: 'First Snow', type: 'distance', target: 1200,
    desc: 'Drive 1.2 km on the frozen mountain road without crashing.',
    objective: 'Drive 1,200 m', reward: 180 },
  { id: 'snow-2', map: 'snow', name: 'Ice Control', type: 'offroad', target: 150, surface: 'ice',
    desc: 'Drive 150 m on ice patches (the glossy pale patches).',
    objective: 'Drive 150 m on ice', reward: 300 },
  { id: 'snow-3', map: 'snow', name: 'Snowbank Slalom', type: 'nearmiss', target: 2,
    desc: 'Score 2 near-misses on the snowy road (above 60 km/h).',
    objective: 'Score 2 near-misses', reward: 300 },
  { id: 'snow-4', map: 'snow', name: 'Blizzard Dash', type: 'timed', target: 2000, timeLimit: 110,
    desc: 'Cover 2 km of snow road in 110 seconds or less.',
    objective: 'Drive 2,000 m in 110 s', reward: 380 },
  { id: 'snow-5', map: 'snow', name: 'Frozen Cruise', type: 'distance', target: 3000,
    desc: 'Drive 3 km through the snow without crashing.',
    objective: 'Drive 3,000 m', reward: 520 },
  // ---- Forest Trail: dirt + collecting ----
  { id: 'forest-1', map: 'forest', name: 'Trailhead', type: 'distance', target: 1200,
    desc: 'Drive 1.2 km down the forest trail without crashing.',
    objective: 'Drive 1,200 m', reward: 180 },
  { id: 'forest-2', map: 'forest', name: 'Dirt Track', type: 'offroad', target: 200, surface: 'dirt',
    desc: 'Drive 200 m on dirt patches (the brown patches on the road).',
    objective: 'Drive 200 m on dirt', reward: 270 },
  { id: 'forest-3', map: 'forest', name: 'Leaf Collector', type: 'coins', target: 28,
    desc: 'Collect 28 coin pickups under the forest canopy in one run.',
    objective: 'Collect 28 coin pickups', reward: 330 },
  { id: 'forest-4', map: 'forest', name: 'Forest Sprint', type: 'timed', target: 2000, timeLimit: 100,
    desc: 'Cover 2 km of forest road in 100 seconds or less.',
    objective: 'Drive 2,000 m in 100 s', reward: 380 },
  { id: 'forest-5', map: 'forest', name: 'Canopy Cruise', type: 'speed', target: 130, hold: 5,
    desc: 'Hold 130 km/h or faster for 5 seconds straight.',
    objective: 'Hold 130 km/h for 5 s', reward: 420 },
  // ---- Highway Hills: high speed + long distance ----
  { id: 'highway-1', map: 'highway', name: 'Open Road', type: 'distance', target: 2000,
    desc: 'Drive 2 km down the open highway without crashing.',
    objective: 'Drive 2,000 m', reward: 220 },
  { id: 'highway-2', map: 'highway', name: 'High-Speed Run', type: 'speed', target: 150, hold: 5,
    desc: 'Hold 150 km/h or faster for 5 seconds straight.',
    objective: 'Hold 150 km/h for 5 s', reward: 450 },
  { id: 'highway-3', map: 'highway', name: 'Long Haul', type: 'distance', target: 4000,
    desc: 'Drive 4 km down the highway without crashing.',
    objective: 'Drive 4,000 m', reward: 600 },
  { id: 'highway-4', map: 'highway', name: 'Traffic Weave', type: 'nearmiss', target: 3,
    desc: 'Score 3 near-misses in highway traffic (above 60 km/h).',
    objective: 'Score 3 near-misses', reward: 520 },
  { id: 'highway-5', map: 'highway', name: 'Coast to Coast', type: 'timed', target: 3000, timeLimit: 120,
    desc: 'Cover 3 km of highway in 2 minutes or less.',
    objective: 'Drive 3,000 m in 120 s', reward: 520 },
  { id: 'alpine-1', map: 'alpine', name: 'Mountain Descent', type: 'distance', target: 2000, reward: 220,
    desc: 'Descend Alpine Pass for 2 km through the hairpins.', objective: 'Drive 2,000 m' },
  { id: 'alpine-2', map: 'alpine', name: 'Hill Climb', type: 'timed', target: 2500, timeLimit: 150, reward: 300,
    desc: 'Climb 2.5 km of Alpine Pass in 150 seconds or less.', objective: 'Drive 2,500 m in 150 s' },
  { id: 'alpine-3', map: 'alpine', name: 'Hairpin Hero', type: 'nearmiss', target: 3, reward: 260,
    desc: 'Score 3 near-misses on Alpine Pass (above 60 km/h).', objective: 'Score 3 near-misses' },

];

export function missionById(id) { return MISSIONS.find(m => m.id === id) || null; }
export function missionsForMap(mapId) { return MISSIONS.filter(m => m.map === mapId); }

// Sequential unlock: mission N needs mission N-1 (same map) completed.
// saveMissions is save.missions: { [id]: { completed: true, best } }.
export function missionStatus(mission, saveMissions = {}) {
  const idx = MISSIONS.findIndex(m => m.id === mission.id);
  const prev = idx > 0 && MISSIONS[idx - 1].map === mission.map ? MISSIONS[idx - 1] : null;
  const done = !!saveMissions[mission.id]?.completed;
  if (done) return 'completed';
  if (!prev || saveMissions[prev.id]?.completed) return 'available';
  return 'locked';
}

// Checkpoints: distance gates every 500 m along the route (the endless
// architecture has no fixed finish line, so a route IS a distance).
export const CHECKPOINT_EVERY_M = 500;
export function checkpointCount(mission) {
  if (mission.type === 'distance' || mission.type === 'timed') return Math.ceil(mission.target / CHECKPOINT_EVERY_M);
  return 0;
}
export function checkpointsPassed(mission, distanceM) {
  return Math.min(checkpointCount(mission), Math.floor(distanceM / CHECKPOINT_EVERY_M));
}

// Time Trial: one route per map — 2,000 m with a checkpoint every 500 m.
export const TIME_TRIAL_DISTANCE_M = 2000;
export const TIME_TRIAL_CHECKPOINTS = TIME_TRIAL_DISTANCE_M / CHECKPOINT_EVERY_M; // 4
