// Apex Cockpit — vehicle data (Phase 1).
// Every car is a genuine Vinish GLB model (CC BY 4.0, see CREDITS.md).
// Stats here are REAL numbers that drive the physics in main.js:
// topKmh caps speed, accel sets 0-100, handling scales steering response,
// braking sets deceleration, grip scales surface traction, offroad is the
// grip multiplier on loose surfaces (dirt/sand/snow maps, Phase 2+).
// weightKg is a garage display stat only (GP-017) — base accel/braking
// already bake each car's mass in; it is not read by the physics.
//
// v1.7.0 Task D: cars unlock by EARNING coins. `unlockAtCoins` is the
// lifetime-coins-earned milestone (save.stats.totalCoinsEarned) that
// grants the car FREE — spending coins never delays it, because the
// meter only ever goes up. `price` is kept as the optional "skip ahead"
// wallet price for players with spare coins who do not want to wait.
// The two numbers match at zero progress; the actual skip-ahead charge
// is the REMAINING gap (milestone - lifetime coins earned), because a
// full-price charge could never succeed in real play — the wallet can
// never exceed lifetime earnings, so by the time a player held the
// full price the car would already have unlocked free. Paying the gap
// from the wallet is the honest shortcut: you earned most of it, you
// spend spare coins to cover the rest.
export const CARS = [
  {
    class: 'Starter', id: 'pocket_rocket', name: 'Pocket Rocket', model: 'Hot Hatchback',
    file: 'assets/cars/hot-hatchback.glb', price: 0, unlockAtCoins: 0,
    topKmh: 165, zeroTo100: 6.95, accel: 6.1, handling: 1.00, braking: 17,
    grip: 1.00, offroad: 0.55, weightKg: 650,
    length: 4.22, width: 2.10, height: 1.50,
    paint: 0xe9e9e6, paintName: 'Arctic White',
    // Phase F: cockpit eye measured from this car's own GLB — mirror centre
    // (0, 1.31, -0.05), cluster centre (-0.18, 0.95, -0.42), wheel top
    // ~0.97. Eye moved back/up from the wheel formula so the mirror
    // (only 0.35 m ahead of the old eye) sits fully in frame, top-right.
    // Audit C4 spot-check (2026-11-29): this eye ALSO put the mirror
    // under the HUD — at 1280x720 it overlapped the Cockpit button
    // 33x20 px (visually confirmed: the button cuts the mirror's right
    // tip), at 844x390 it grazed the speed chip 37x4 px and the button
    // 2x27 px. Same fix as the Trail Titan: eye toward the car centre
    // (x -0.36 -> -0.28) plus a small lift/back (y 1.16, z 0.54), so the
    // mirror drops and shifts left clear of both HUD elements.
    cockpitEye: { x: -0.28, y: 1.16, z: 0.54 },
    // v1.7.0 Task B: live cluster anchor (carBody space), measured from
    // the Screens cluster quad (x -0.495..-0.225, y 0.902..0.996, z -0.411;
    // centre x -0.36, not the -0.18 in the Phase F note above) and the
    // wheel bbox (centre x -0.36, top y 0.969). Lifted 36 mm above the
    // quad centre so the dials clear the wheel rim, 16 mm toward the
    // driver so the panel sits proud of the baked quad it replaces.
    clusterAnchor: { x: -0.36, y: 0.985, z: -0.395, scale: 1.0, tilt: -0.10 },
    desc: 'The trusty starter hatch. Five doors, light, honest, and everywhere in town.',
    grille: 'POCKET', plate: true,
    // Phase C: APX 001 plate + POCKET grille positions, measured from the
    // Hot Hatchback GLB (model space, front +Z): front plate y 0.346-0.454,
    // z 2.123-2.127; rear plate y 0.747-0.836, z -2.096..-2.036; grille
    // (honeycomb + red line) face at y ~0.55-0.60, z ~2.10. Positions here
    // are distances from the car centre in carBody space (front = -Z).
    // rearDark false: the tailgate is white, so the rear cover is white,
    // not the black band the old retro car had. coverW 0.56 hides the
    // 0.516 m-wide baked plates.
    plates: { frontY: 0.40, frontZ: 2.135, rearY: 0.79, rearZ: 2.104, grilleY: 0.60, grilleZ: 2.11, rearDark: false, coverW: 0.56 },
  },
  {
    class: 'Rare', id: 'metro_cruiser', name: 'Metro Cruiser', model: 'Sport Sedan',
    file: 'assets/cars/sport-sedan.glb', price: 2500, unlockAtCoins: 2500,
    topKmh: 195, zeroTo100: 5.9, accel: 6.3, handling: 1.10, braking: 19,
    grip: 1.05, offroad: 0.50, weightKg: 1380,
    length: 4.81, width: 2.10, height: 1.45,
    paint: 0x5f83ad, paintName: 'Silver Blue',
    // Phase F: mirror centre (0, 1.25, -0.09), cluster (-0.18, 0.95, -0.43).
    cockpitEye: { x: -0.36, y: 1.09, z: 0.52 },
    // v1.7.0 Task B: cluster quad x -0.495..-0.225, y 0.897..0.991,
    // z -0.421 (centre -0.36); wheel centre x -0.36, top y 0.957.
    clusterAnchor: { x: -0.36, y: 0.980, z: -0.405, scale: 1.0, tilt: -0.10 },
    desc: 'Smooth, speedy and city-smart. Glides through traffic like it owns the road.',
    grille: null, plate: false,
  },
  {
    class: 'Rare', id: 'trail_titan', name: 'Trail Titan', model: 'Luxury SUV',
    file: 'assets/cars/luxury-suv.glb', price: 6000, unlockAtCoins: 6000,
    topKmh: 185, zeroTo100: 7.0, accel: 5.7, handling: 0.85, braking: 16,
    grip: 1.00, offroad: 1.00, weightKg: 2600,
    length: 4.96, width: 2.35, height: 1.85,
    paint: 0xf2efe8, paintName: 'Pearl White',
    // Phase F: mirror centre (0, 1.66, -0.14) — 0.39 m above the old eye,
    // so the mirror was entirely out of frame; cluster (-0.19, 1.10, -0.49)
    // sat behind the dash hump / wheel rim. Eye raised and moved back so
    // the mirror is in frame and the cluster clears the rim. 2nd pass:
    // y 1.40 / z 0.38 put the mirror 2 px from the frame top, half-hidden
    // behind the HUD speed chip — y 1.44 / z 0.44 drops it down so it reads
    // clear (its top-right corner still grazes the chip — see RESULTS.md).
    // Audit C4 (2026-11-29): settled-camera projection reproduced it —
    // at 844x390 the mirror overlapped the speed chip 47x23 px, at
    // 1280x720 it cleared the chip by 8 px but overlapped the Cockpit
    // camera button 52x44 px. No HUD move alone avoids it (the mirror is
    // only 0.61 m ahead of the eye, so it spans a huge screen area), so
    // the fix is on the camera side. Attempt 1 (y 1.52 / z 0.60) cleared
    // both HUD elements but pulled the eye so far up/back that the
    // headliner filled the top third of the frame with a bright streak
    // across the windshield. Attempt 2: move the eye toward the car
    // centre instead (x -0.41 -> -0.30) plus a smaller lift/back
    // (y 1.48, z 0.50). The mirror sits 0.67 m ahead, 0.18 m above and
    // only 0.30 m to the right of the eye (was 0.61 / 0.22 / 0.41), so it
    // drops and shifts left, clearing the chip and the camera button at
    // both sizes while the eye stays low/forward enough to keep the
    // windshield slot open. The wheel and cluster stay in frame (the eye
    // is still 0.11 m left of the wheel centre, 0.11 m right of the
    // cluster centre).
    cockpitEye: { x: -0.30, y: 1.48, z: 0.50 },
    // v1.7.0 Task B: cluster quad x -0.524..-0.196, y 1.047..1.141,
    // z -0.481 (centre -0.36, wider quad); wheel centre x -0.41, top
    // y 1.128. Anchor x -0.38 splits quad/wheel centres, lifted to
    // y 1.15 (screenshot: digital number grazed the rim at 1.13);
    // scale 1.10 matches the wider binnacle and the farther eye.
    clusterAnchor: { x: -0.38, y: 1.150, z: -0.465, scale: 1.10, tilt: -0.10 },
    desc: 'Big, bold and unstoppable. Mud, sand or snow — Titan just keeps going.',
    grille: null, plate: false,
  },
  {
    class: 'Epic', id: 'solar_fang', name: 'Solar Fang', model: 'Mid-Engine Supercar',
    file: 'assets/cars/mid-engine-supercar.glb', price: 12000, unlockAtCoins: 12000,
    topKmh: 215, zeroTo100: 3.4, accel: 9.8, handling: 1.25, braking: 22,
    grip: 1.12, offroad: 0.35, weightKg: 1450,
    length: 4.46, width: 2.15, height: 1.16,
    paint: 0xffc400, paintName: 'Racing Yellow',
    // Phase F: mirror centre (0, 1.04, -0.15), cluster (-0.20, 0.75, -0.55),
    // wheel top ~0.78 — the low roof puts the mirror near eye level, so it
    // can only sit mid-upper-right, never high; eye moved so the cluster
    // clears the wheel rim and the A-pillar opens up.
    // 2nd pass: y 1.01 / z 0.40 put the eye behind the low headliner, so
    // the roof band filled the top half of the frame — eye back forward
    // and down (y 0.97 / z 0.32) to reopen the windshield slot.
    cockpitEye: { x: -0.35, y: 0.97, z: 0.32 },
    // v1.7.0 Task B: cluster quad x -0.495..-0.225, y 0.702..0.796,
    // z -0.541 (centre -0.36); wheel centre x -0.35, top y 0.784. The
    // eye is close (z 0.32), so scale 0.95 keeps the same angular size.
    clusterAnchor: { x: -0.35, y: 0.785, z: -0.525, scale: 0.95, tilt: -0.10 },
    desc: 'Bright, sharp and seriously fast. Blink and it\'s already gone.',
    grille: null, plate: false,
  },
  {
    class: 'Legendary', id: 'storm', name: 'Apex Storm', model: 'Grand Tourer',
    file: 'assets/cars/grand-tourer.glb', price: 25000, unlockAtCoins: 25000,
    topKmh: 245, zeroTo100: 3.1, accel: 10.7, handling: 1.20, braking: 21,
    grip: 1.08, offroad: 0.40, weightKg: 1750,
    length: 4.78, width: 2.08, height: 1.33,
    paint: 0x7a1420, paintName: 'Dark Red',
    // Phase F: mirror centre (0, 1.19, -0.02), cluster (-0.18, 0.90, -0.35).
    // 2nd pass: y 1.09 / z 0.55 put the eye under the cream headliner, so
    // it filled the top third of the frame — eye forward and down
    // (y 1.05 / z 0.46) to reopen the windshield slot.
    // Audit C4 spot-check (2026-11-29): at 844x390 the mirror overlapped
    // the Cockpit camera button 34x40 px (1280x720 was clear). Same fix
    // as the Trail Titan/Pocket Rocket: eye toward the car centre (x -0.36 ->
    // -0.28) plus a small lift/back (y 1.08, z 0.50), shifting the mirror
    // left and down clear of the button.
    cockpitEye: { x: -0.28, y: 1.08, z: 0.50 },
    // v1.7.0 Task B: cluster quad x -0.495..-0.225, y 0.847..0.941,
    // z -0.341 (centre -0.36); wheel centre x -0.36, top y 0.917. The
    // dash is closer to the eye, so scale 0.94.
    clusterAnchor: { x: -0.36, y: 0.930, z: -0.325, scale: 0.94, tilt: -0.10 },
    desc: 'The fastest car in Apex Cockpit. Long, low and built for the horizon.',
    grille: null, plate: false,
  },
];

export function carById(id) { return CARS.find(c => c.id === id) || CARS[0]; }

// v1.7.0 Task D: the lifetime-coins milestone for a car (falls back to
// the skip-ahead price for any future car that forgets the field).
export function carUnlockAt(car) {
  return (car && typeof car.unlockAtCoins === 'number') ? car.unlockAtCoins : ((car && car.price) || 0);
}
// The next car the player does not own yet, lowest milestone first —
// the target of every "x / y coins to <car>" progress bar. Null when
// the whole garage is owned. (A car bought ahead out of order simply
// drops out of this list; the next milestone is still the lowest one
// the player has not reached.)
export function nextLockedCar(owned) {
  const have = new Set(owned || []);
  const locked = CARS.filter(c => !have.has(c.id)).sort((a, b) => carUnlockAt(a) - carUnlockAt(b));
  return locked.length ? locked[0] : null;
}

// Phase F (V2 overhaul): car classes / rarity — the same words the
// achievements already use (common/rare/epic/legendary), with Starter as
// the entry class (there is no 'common' car). One class per car, shown in
// the garage + hub car card; Epic/Legendary cars earn a +25% coin bonus in
// Coin Rush (the class event) and gate the Class Challenge.
export const CAR_CLASSES = ['Starter', 'Rare', 'Epic', 'Legendary'];
export function carClass(car) { return (car && car.class) || 'Starter'; }

// Upgrades: 6 tracks, 5 levels each. Costs are per level (level index + 1).
// SY-036: base costs halved in v1.12 (maxing one car = 24,000 coins, was
// 48,000 — twice the lifetime coins that unlock every car).
// Effects are multiplicative and applied in carStats() — the physics in
// main.js reads the effective stats, never the base table directly.
export const UPGRADES = [
  { id: 'engine', name: 'Engine', desc: '+4% acceleration, +2.5% top speed per level', baseCost: 400 },
  { id: 'tires', name: 'Tires', desc: '+4% grip, +off-road grip per level', baseCost: 200 },
  { id: 'brakes', name: 'Brakes', desc: '+6% braking per level', baseCost: 200 },
  { id: 'suspension', name: 'Suspension', desc: '+2% handling, +2% grip per level', baseCost: 250 },
  { id: 'handling', name: 'Handling', desc: '+4% steering response per level', baseCost: 250 },
  { id: 'transmission', name: 'Transmission', desc: '+3% acceleration, +1% top speed per level', baseCost: 300 },
];
export const MAX_UPGRADE_LEVEL = 5;
export function upgradeCost(track, level) { return track.baseCost * (level + 1); }

// Effective stats for a car with the given upgrade levels {engine:0..5, ...}.
export function carStats(car, levels = {}) {
  const lv = id => Math.max(0, Math.min(MAX_UPGRADE_LEVEL, levels[id] || 0));
  const topMul = 1 + 0.025 * lv('engine') + 0.01 * lv('transmission');
  const accMul = 1 + 0.04 * lv('engine') + 0.03 * lv('transmission');
  return {
    topKmh: car.topKmh * topMul,
    topMs: (car.topKmh * topMul) / 3.6,
    accel: car.accel * accMul, // base accel already accounts for weight; weight is shown in the garage
    braking: car.braking * (1 + 0.06 * lv('brakes')),
    handling: car.handling * (1 + 0.04 * lv('handling') + 0.02 * lv('suspension')),
    grip: car.grip * (1 + 0.04 * lv('tires') + 0.02 * lv('suspension')),
    offroad: Math.min(1, car.offroad + 0.03 * lv('tires')), // GP-018 tires are the off-road upgrade path
    zeroTo100: car.zeroTo100 / (accMul * accMul), // GP-016 sim-matched (accel taper compounds)
  };
}
