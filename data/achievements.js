// Apex Cockpit — achievements (Phase 4).
// Data-driven list: each entry is checked against a context object built
// from the save (see checkAchievements() in main.js). Unlocks are persisted
// in save.achievements[id] = timestamp, shown with a toast on unlock and
// viewable on the Achievements screen. No achievement needs any new
// gameplay system — every test reads counters the game already keeps.
//
// Phase E (V2 overhaul): every achievement now carries a category
// (driving / progress / collection) and a rarity (common / rare / epic /
// legendary — the same rarity naming Phase F will use for car classes, so
// the words mean the same thing everywhere in the game), plus an SVG icon
// from the one icon set (js/icons.js) instead of an emoji — emoji render
// differently per device, the SVG set does not. The old emoji `icon` field
// is kept as a fallback label only; the screen renders `svg`.
import { ICON_FLAG, ICON_CHECK, ICON_TROPHY, ICON_MAP, ICON_COINS, ICON_CAR, ICON_GEAR, ICON_STAR, ICON_EYE, ICON_GIFT } from '../js/icons.js';

export const ACH_CATEGORIES = {
  driving: 'Driving',
  progress: 'Progress',
  collection: 'Collection',
};
export const ACH_RARITIES = ['common', 'rare', 'epic', 'legendary'];

export const ACHIEVEMENTS = [
  { id: 'first-drive', icon: '🏁', svg: ICON_FLAG, cat: 'driving', rarity: 'common', name: 'First Drive',
    desc: 'Finish your first run of at least 100 m.',
    test: c => c.bestRunDistance >= 100 },
  { id: 'first-mission', icon: '🎯', svg: ICON_CHECK, cat: 'progress', rarity: 'common', name: 'First Mission',
    desc: 'Complete your first mission.',
    test: c => c.missionsDone >= 1 },
  { id: 'mission-five', icon: '🏆', svg: ICON_TROPHY, cat: 'progress', rarity: 'rare', name: 'Mission Runner',
    desc: 'Complete 5 missions.',
    test: c => c.missionsDone >= 5 },
  { id: 'mission-master', icon: '👑', svg: ICON_TROPHY, cat: 'progress', rarity: 'legendary', name: 'Mission Master',
    desc: 'Complete all 28 missions.',
    test: c => c.missionsDone >= 28 }, // v1.15 target raised for Alpine missions; already-earned badge stays earned (unlocks persist)
  { id: 'road-10k', icon: '🛣️', svg: ICON_MAP, cat: 'driving', rarity: 'rare', name: 'Road Tripper',
    desc: 'Drive 10 km in total across all runs.',
    test: c => c.totalDistance >= 10000 },
  { id: 'coin-100', icon: '🪙', svg: ICON_COINS, cat: 'progress', rarity: 'common', name: 'Coin Rush',
    desc: 'Collect 100 coins in a single run.',
    test: c => c.bestRunCoins >= 100 },
  { id: 'coin-hoarder', icon: '💰', svg: ICON_COINS, cat: 'progress', rarity: 'rare', name: 'Coin Hoarder',
    desc: 'Earn 5,000 coins in total.',
    test: c => c.totalCoinsEarned >= 5000 },
  // v1.7.0 Task D: cars unlock free by earning coins (buying ahead is
  // optional), so car achievements test OWNERSHIP, not purchases — a
  // free unlock earns them exactly like a skip-ahead buy. The old
  // 'first-car' id is kept so existing saves keep the badge.
  { id: 'first-car', icon: '🚗', svg: ICON_CAR, cat: 'collection', rarity: 'common', name: 'New Wheels',
    desc: 'Unlock or buy your first extra car.',
    test: c => c.carsOwned >= 2 },
  { id: 'garage-fan-metro', icon: '🚗', svg: ICON_CAR, cat: 'collection', rarity: 'common', name: 'Garage Fan: Metro Cruiser',
    desc: 'Unlock the Metro Cruiser — earn 2,500 lifetime coins, or skip ahead in the garage.',
    test: c => c.ownedCarIds.includes('metro_cruiser') },
  { id: 'garage-fan-titan', icon: '🚙', svg: ICON_CAR, cat: 'collection', rarity: 'rare', name: 'Garage Fan: Trail Titan',
    desc: 'Unlock the Trail Titan — earn 6,000 lifetime coins, or skip ahead in the garage.',
    test: c => c.ownedCarIds.includes('trail_titan') },
  { id: 'garage-fan-solar', icon: '🏎️', svg: ICON_CAR, cat: 'collection', rarity: 'epic', name: 'Garage Fan: Solar Fang',
    desc: 'Unlock the Solar Fang — earn 12,000 lifetime coins, or skip ahead in the garage.',
    test: c => c.ownedCarIds.includes('solar_fang') },
  { id: 'garage-fan-storm', icon: '👑', svg: ICON_CAR, cat: 'collection', rarity: 'legendary', name: 'Garage Fan: Apex Storm',
    desc: 'Unlock the Apex Storm — earn 25,000 lifetime coins, or skip ahead in the garage.',
    test: c => c.ownedCarIds.includes('storm') },
  { id: 'first-upgrade', icon: '🔧', svg: ICON_GEAR, cat: 'collection', rarity: 'common', name: 'Tuned Up',
    desc: 'Buy your first upgrade.',
    test: c => c.upgradesBought >= 1 },
  { id: 'maxed', icon: '⚡', svg: ICON_STAR, cat: 'collection', rarity: 'epic', name: 'Maxed Out',
    desc: 'Take any upgrade track to Lv 5.',
    test: c => c.maxedTracks >= 1 },
  { id: 'near-5', icon: '💨', svg: ICON_EYE, cat: 'driving', rarity: 'common', name: 'Close Shave',
    desc: 'Score 5 near-misses in total.',
    test: c => c.totalNearMisses >= 5 },
  { id: 'speed-200', icon: '🚀', svg: ICON_STAR, cat: 'driving', rarity: 'epic', name: '200 Club',
    desc: 'Reach 200 km/h in any car.',
    test: c => c.topSpeed >= 200 },
  { id: 'all-maps', icon: '🗺️', svg: ICON_MAP, cat: 'driving', rarity: 'epic', name: 'World Tour',
    desc: 'Drive all six maps.',
    test: c => c.mapsDrivenCount >= 6 }, // v1.15 Alpine Pass added; already-earned badge stays earned
  { id: 'daily-3', icon: '🎁', svg: ICON_GIFT, cat: 'progress', rarity: 'common', name: 'Regular',
    desc: 'Claim the daily reward 3 times.',
    test: c => c.dailyClaims >= 3 },
  // v1.7.0 Task H: weather + hills feats. nameKey/descKey localise via
  // js/i18n.js (ach.* keys, EN + UR); name/desc stay the English fallback.
  { id: 'sand-survivor', icon: '🌪️', svg: ICON_EYE, cat: 'driving', rarity: 'rare', name: 'Sand Survivor',
    nameKey: 'ach.sandSurvivor.name', descKey: 'ach.sandSurvivor.desc',
    desc: 'Drive through a whole sandstorm without crashing.',
    test: c => c.sandstormsSurvived >= 1 },
  { id: 'mist-master', icon: '🌫️', svg: ICON_EYE, cat: 'driving', rarity: 'epic', name: 'Mist Master',
    nameKey: 'ach.mistMaster.name', descKey: 'ach.mistMaster.desc',
    desc: 'Drive 500 m in snow fog without hard braking.',
    test: c => c.mistBestM >= 500 },
  { id: 'rain-rider', icon: '🌧️', svg: ICON_STAR, cat: 'driving', rarity: 'rare', name: 'Rain Rider',
    nameKey: 'ach.rainRider.name', descKey: 'ach.rainRider.desc',
    desc: 'Drive 1,000 m in the rain in total.',
    test: c => c.rainDistanceM >= 1000 },
  { id: 'hill-climber', icon: '⛰️', svg: ICON_MAP, cat: 'driving', rarity: 'rare', name: 'Hill Climber',
    nameKey: 'ach.hillClimber.name', descKey: 'ach.hillClimber.desc',
    desc: 'Climb 500 m of hills in total.',
    test: c => c.totalAscentM >= 500 },
];
