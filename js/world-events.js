// Apex Cockpit — Dynamic World Events core (v1.9.0).
//
// Pure logic only: no THREE, no DOM, no network, no dependencies.
// main.js (the coordinator) owns every visual/audio/HUD effect and reads
// a director each frame; Node can import this file directly for tests.
//
// Design rules enforced here (not left to callers):
//  - Per-map whitelist: an event can only ever be scheduled or forced on
//    a map listed in its def. force() goes through the same check, so a
//    debug hook or stale save cannot put a camel in Sunset City.
//  - One world event at a time, always warned before it starts
//    (distance-based warnM plus a minimum warning time, with a time
//    fallback so a slow/stopped car is never stuck in warning forever).
//  - Fairness arbitration: a hazard never warns or starts while weather
//    is already hazardous/warning, while the player is invulnerable or
//    in the tutorial, or when no free lane is available for an event
//    that blocks lanes. Wonders/rewards may overlap active weather, but
//    no warning ever overlaps a weather warning. Blocked events are
//    deferred down the road, never dropped on the player unfairly and
//    never silently cancelled.
//  - Calm mode: hazards are never scheduled or forced; wonders and
//    rewards still appear. Free Drive: hazards are visual-only
//    (def.freeDrive === 'visual') and difficulty is capped low.
//  - Kid-safe pacing: first event at >= 350 m, generous distance gaps
//    and per-event cooldowns, no immediate repeats, difficulty ramps
//    in five gentle stages with multipliers blended over 200 m so
//    nothing ever snaps harder.
//  - Deterministic: same seed + same distances/contexts => same events
//    at the same distances (Daily Challenge friendly).

export const MAP_IDS = Object.freeze(['city', 'desert', 'snow', 'forest', 'highway', 'alpine']); // v1.15 Alpine Pass
const ALL_MAPS = MAP_IDS;

export const MIN_FIRST_EVENT_M = 350;   // first event never starts before this
export const MIN_WARN_SECONDS = 2.5;    // warning is shown at least this long
export const MAX_WARN_SECONDS = 8;      // slow/stopped car: start anyway after this
export const GLOBAL_COOLDOWN_M = 260;   // quiet road after every event (metres, WD-031)
export const GLOBAL_COOLDOWN_SECONDS = 8;
export const PATCH_CHANCE_CAP = 0.08;   // loose-patch chance bonus never exceeds this
export const TRAFFIC_SPEED_CAP = 1.25;  // traffic speed multiplier ceiling

// ---------------------------------------------------------------------------
// Event definitions. This table IS the whitelist.
// category: 'hazard' (needs care, blocked in Calm, visual-only in Free
// Drive), 'wonder' (delight, no danger), 'reward' (coins/bonus).
// lanesBlocked is out of 3 lanes and never exceeds 2, so a free lane
// always exists in principle; needsFreeLane events additionally require
// the coordinator to confirm a lane is actually free before they start.
// ---------------------------------------------------------------------------

function def(id, maps, category, minStage, weight, cooldownM, warnM, durationS, lanesBlocked, extra) {
  const hazard = category === 'hazard';
  return Object.freeze(Object.assign({
    id,
    maps: Object.freeze(maps.slice()),
    category,
    minStage,
    weight,
    cooldownM,
    warnM,
    durationS,
    lanesBlocked,
    needsFreeLane: lanesBlocked > 0,
    calmAllowed: !hazard,
    freeDrive: hazard ? 'visual' : 'normal',
    reduceMotion: hazard ? 'gentle' : 'normal',
    lowQuality: 'normal',
    titleKey: 'event.' + id + '.title',
    tipKey: 'event.' + id + '.tip',
    sound: hazard ? 'warning' : (category === 'reward' ? 'chime' : 'sparkle'),
  }, extra || {}));
}

export const EVENT_DEFS = Object.freeze({
  // --- Every map -----------------------------------------------------------
  wave:       def('wave', ALL_MAPS, 'wonder', 1, 6, 2600, 120, 14, 0, { sound: 'horn' }), // WD-036 friendly, never blocks
  cointrail:  def('cointrail', ALL_MAPS, 'reward', 1, 10, 1500, 90, 12, 0),
  bonuslane:  def('bonuslane', ALL_MAPS, 'reward', 1, 6, 2400, 110, 14, 0),
  pacecar:    def('pacecar', ALL_MAPS, 'hazard', 2, 5, 4000, 130, 16, 1, { sound: 'horn' }),
  daynight:   def('daynight', ALL_MAPS, 'wonder', 1, 4, 4200, 120, 20, 0,
    { reduceMotion: 'gentle', lowQuality: 'reduced', sound: 'chime' }),
  convoy:     def('convoy', ALL_MAPS, 'hazard', 3, 5, 4600, 150, 18, 2, { sound: 'horn' }),

  // --- Desert Dunes --------------------------------------------------------
  oasis:      def('oasis', ['desert'], 'wonder', 1, 6, 3000, 110, 14, 0),
  ramp:       def('ramp', ['desert'], 'reward', 1, 6, 2200, 110, 8, 0,
    { reduceMotion: 'gentle' }),
  tumbleweed: def('tumbleweed', ['desert'], 'hazard', 2, 7, 3000, 100, 10, 1),
  camel:      def('camel', ['desert'], 'wonder', 1, 6, 2800, 100, 12, 0,
    { reduceMotion: 'gentle', sound: 'camel' }),
  roadrunner: def('roadrunner', ['desert'], 'wonder', 1, 5, 2400, 80, 8, 0,
    { reduceMotion: 'gentle', lowQuality: 'reduced' }),
  eagle:      def('eagle', ['desert'], 'wonder', 1, 5, 2600, 90, 12, 0,
    { reduceMotion: 'gentle', lowQuality: 'reduced' }),
  sanddrift:  def('sanddrift', ['desert'], 'hazard', 2, 6, 3400, 120, 12, 1,
    { lowQuality: 'reduced' }),

  // --- Forest Trail --------------------------------------------------------
  log:        def('log', ['forest'], 'wonder', 1, 5, 2600, 100, 10, 0),
  bridge:     def('bridge', ['forest'], 'wonder', 1, 6, 3200, 130, 14, 0),
  deer:       def('deer', ['forest'], 'wonder', 1, 6, 2800, 100, 10, 0,
    { reduceMotion: 'gentle', sound: 'deer' }),
  rabbit:     def('rabbit', ['forest'], 'wonder', 1, 5, 2200, 80, 8, 0,
    { reduceMotion: 'gentle', lowQuality: 'reduced', sound: 'nature' }),
  butterflies: def('butterflies', ['forest'], 'wonder', 1, 6, 2000, 80, 12, 0,
    { reduceMotion: 'gentle', lowQuality: 'off' }),
  branch:     def('branch', ['forest'], 'hazard', 2, 6, 3400, 110, 10, 1),

  // --- Snow Peaks ----------------------------------------------------------
  goats:      def('goats', ['snow', 'alpine'], 'wonder', 1, 6, 2800, 100, 12, 0,
    { reduceMotion: 'gentle', sound: 'goat' }),
  fox:        def('fox', ['snow', 'alpine'], 'wonder', 1, 5, 2600, 90, 10, 0,
    { reduceMotion: 'gentle', lowQuality: 'reduced' }),
  snowdrift:  def('snowdrift', ['snow', 'alpine'], 'hazard', 2, 6, 3400, 120, 12, 1,
    { lowQuality: 'reduced' }),
  snowcloud:  def('snowcloud', ['snow', 'alpine'], 'wonder', 1, 5, 3000, 110, 16, 0,
    { reduceMotion: 'gentle', lowQuality: 'reduced' }),

  // --- Sunset City ---------------------------------------------------------
  citywalkers: def('citywalkers', ['city'], 'wonder', 1, 6, 2400, 100, 12, 0,
    { reduceMotion: 'gentle' }),
  construction: def('construction', ['city'], 'hazard', 2, 6, 3600, 140, 16, 1), // WD-037 one outer lane
  market:     def('market', ['city'], 'wonder', 1, 6, 3000, 110, 14, 0),
  pigeons:    def('pigeons', ['city'], 'wonder', 1, 6, 2000, 80, 8, 0,
    { reduceMotion: 'gentle', lowQuality: 'reduced', sound: 'pigeon' }),

  // --- Highway -------------------------------------------------------------
  restarea:   def('restarea', ['highway'], 'reward', 1, 5, 3600, 140, 16, 0),
  balloons:   def('balloons', ['highway'], 'wonder', 1, 5, 3000, 110, 16, 0,
    { reduceMotion: 'gentle', lowQuality: 'reduced' }),
  sheep:      def('sheep', ['highway'], 'wonder', 1, 6, 2800, 100, 12, 0,
    { reduceMotion: 'gentle', sound: 'sheep' }),
  tractor:    def('tractor', ['highway'], 'wonder', 1, 6, 2600, 110, 14, 0,
    { reduceMotion: 'gentle' }),
  roadworks:  def('roadworks', ['highway'], 'hazard', 2, 6, 3600, 140, 16, 1),
  rainbow:    def('rainbow', ['highway'], 'wonder', 1, 4, 4200, 120, 18, 0,
    { lowQuality: 'reduced', sound: 'chime' }),

  // --- Living-world crossings (v1.12 Phase 2, WD-097/099/100) ----------
  // Animals/people cross AHEAD with a warning and always escape in
  // time (never hittable, kid-safe); category wonder = Calm-friendly.
  // The falling tree is a hazard: it lands on the shoulder/outer-lane
  // edge only, centre + far lane always free (needsFreeLane checks).
  fallingtree: def('fallingtree', ['forest'], 'hazard', 2, 6, 4200, 150, 14, 1,
    { sound: 'creak' }),
  deercross:  def('deercross', ['forest'], 'wonder', 1, 6, 3600, 140, 14, 0,
    { reduceMotion: 'gentle', sound: 'deer' }),
  goatcross:  def('goatcross', ['snow', 'alpine'], 'wonder', 1, 6, 3600, 140, 14, 0,
    { reduceMotion: 'gentle', sound: 'goat' }),
  sheepcross: def('sheepcross', ['highway'], 'wonder', 1, 6, 3600, 140, 14, 0,
    { reduceMotion: 'gentle', sound: 'sheep' }),
  camelcross: def('camelcross', ['desert'], 'wonder', 1, 6, 4000, 150, 16, 0,
    { reduceMotion: 'gentle', sound: 'camel' }),
  crosswalk:  def('crosswalk', ['city'], 'wonder', 1, 6, 3600, 130, 14, 0,
    { reduceMotion: 'gentle', sound: 'chime' }),
});

export const EVENT_IDS = Object.freeze(Object.keys(EVENT_DEFS));

// Precomputed per-map candidate lists (module load only; update() and
// picking allocate no arrays).
const MAP_EVENT_IDS = {};
for (const mapId of MAP_IDS) {
  MAP_EVENT_IDS[mapId] = Object.freeze(
    EVENT_IDS.filter(id => EVENT_DEFS[id].maps.indexOf(mapId) !== -1));
}
Object.freeze(MAP_EVENT_IDS);

export function worldEventAllowed(id, mapId) {
  const d = EVENT_DEFS[id];
  return !!d && d.maps.indexOf(mapId) !== -1;
}

// Structural self-check of the table above. Returns {ok, errors:[...]}.
export function validateEventDefs() {
  const errors = [];
  const categories = { hazard: 1, wonder: 1, reward: 1 };
  for (const id of EVENT_IDS) {
    const d = EVENT_DEFS[id];
    if (d.id !== id) errors.push(id + ': id mismatch');
    if (!categories[d.category]) errors.push(id + ': bad category');
    if (!d.maps.length) errors.push(id + ': no maps');
    for (const m of d.maps) if (MAP_IDS.indexOf(m) === -1) errors.push(id + ': unknown map ' + m);
    if (!(d.minStage >= 1 && d.minStage <= 5)) errors.push(id + ': minStage out of range');
    if (!(d.weight > 0)) errors.push(id + ': weight must be > 0');
    if (!(d.cooldownM > 0 && d.warnM >= 60 && d.durationS > 0)) errors.push(id + ': bad timing');
    if (!(d.lanesBlocked >= 0 && d.lanesBlocked <= 2)) errors.push(id + ': lanesBlocked out of range');
    if (d.lanesBlocked > 0 && !d.needsFreeLane) errors.push(id + ': blocks lanes but needsFreeLane false');
    if (d.category === 'hazard') {
      if (d.calmAllowed) errors.push(id + ': hazard must not be calmAllowed');
      if (d.freeDrive !== 'visual') errors.push(id + ': hazard must be visual in Free Drive');
      if (!d.needsFreeLane) errors.push(id + ': hazard must need a free lane');
    } else if (!d.calmAllowed) {
      errors.push(id + ': wonder/reward should be calmAllowed');
    }
    if (!d.titleKey || !d.tipKey || !d.sound) errors.push(id + ': missing titleKey/tipKey/sound');
    // WD-111 kid-safety checklist: crossings are wonders (escape is
    // guaranteed by the executor), hazards always warn >= 100 m.
    if (/cross$/.test(id) && d.category !== 'wonder') errors.push(id + ': crossing must be wonder');
    if (d.category === 'hazard' && d.warnM < 100) errors.push(id + ': hazard warnM < 100');
  }
  for (const mapId of MAP_IDS) {
    if (MAP_EVENT_IDS[mapId].length < 4) errors.push(mapId + ': fewer than 4 events');
  }
  return { ok: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// Difficulty stages. trafficIntervalMul < 1 means traffic spawns MORE
// often (shorter interval) as stages rise — it must decrease gradually,
// never increase. Multipliers blend smoothly over BLEND_M metres after
// each threshold; the integer stage switches at the threshold itself.
// ---------------------------------------------------------------------------

const BLEND_M = 200;

export const DIFFICULTY_STAGES = Object.freeze([
  { stage: 1, fromM: 0,    trafficIntervalMul: 1.00, trafficSpeedMul: 1.00, patchChanceAdd: 0.00, hazardWeightMul: 0.60, rewardMul: 1.00, eventGapMul: 1.15 },
  { stage: 2, fromM: 800,  trafficIntervalMul: 0.94, trafficSpeedMul: 1.05, patchChanceAdd: 0.02, hazardWeightMul: 0.85, rewardMul: 1.05, eventGapMul: 1.05 },
  { stage: 3, fromM: 2000, trafficIntervalMul: 0.88, trafficSpeedMul: 1.10, patchChanceAdd: 0.04, hazardWeightMul: 1.00, rewardMul: 1.10, eventGapMul: 1.00 },
  { stage: 4, fromM: 4000, trafficIntervalMul: 0.82, trafficSpeedMul: 1.16, patchChanceAdd: 0.06, hazardWeightMul: 1.08, rewardMul: 1.15, eventGapMul: 0.98 },
  { stage: 5, fromM: 7000, trafficIntervalMul: 0.76, trafficSpeedMul: 1.22, patchChanceAdd: 0.08, hazardWeightMul: 1.15, rewardMul: 1.20, eventGapMul: 0.95 },
].map(s => Object.freeze(s)));

function stageCapFor(opts) {
  let cap = 5;
  if (opts.mode === 'mission' || opts.mode === 'timetrial') cap = Math.min(cap, 4);
  if (opts.easyMode) cap = Math.min(cap, 3);
  if (opts.freeDrive || opts.mode === 'freedrive') cap = Math.min(cap, 2);
  return cap;
}

function lerp(a, b, t) { return a + (b - a) * t; }

// difficultyAt(distance, {mode, freeDrive, easyMode, calm})
// -> {stage (1..5), capped, trafficIntervalMul, trafficSpeedMul,
//     patchChanceAdd, hazardWeightMul, rewardMul, eventGapMul}
export function difficultyAt(distance, opts) {
  const o = opts || {};
  const d = Math.max(0, +distance || 0);
  let raw = 1;
  for (let i = 0; i < DIFFICULTY_STAGES.length; i++) {
    if (d >= DIFFICULTY_STAGES[i].fromM) raw = i + 1;
  }
  const cap = stageCapFor(o);
  const stage = Math.min(raw, cap);
  const cur = DIFFICULTY_STAGES[stage - 1];
  const prev = stage > 1 ? DIFFICULTY_STAGES[stage - 2] : cur;
  // Blend prev -> cur over the first BLEND_M metres of the stage. When
  // capped, d is already far past the cap threshold, so t saturates at 1
  // and the capped stage's full values apply.
  let t = stage === 1 ? 1 : (d - cur.fromM) / BLEND_M;
  t = t < 0 ? 0 : (t > 1 ? 1 : t);
  t = t * t * (3 - 2 * t); // smoothstep: no sudden change in slope either
  return {
    stage,
    capped: raw > cap,
    trafficIntervalMul: lerp(prev.trafficIntervalMul, cur.trafficIntervalMul, t),
    trafficSpeedMul: Math.min(TRAFFIC_SPEED_CAP, lerp(prev.trafficSpeedMul, cur.trafficSpeedMul, t)),
    patchChanceAdd: Math.min(PATCH_CHANCE_CAP, lerp(prev.patchChanceAdd, cur.patchChanceAdd, t)),
    hazardWeightMul: o.calm ? 0 : lerp(prev.hazardWeightMul, cur.hazardWeightMul, t),
    rewardMul: lerp(prev.rewardMul, cur.rewardMul, t),
    eventGapMul: lerp(prev.eventGapMul, cur.eventGapMul, t),
  };
}

// ---------------------------------------------------------------------------
// Seeded RNG (mulberry32) + string/number seed normalisation.
// ---------------------------------------------------------------------------

function normalizeSeed(seed) {
  if (typeof seed === 'number' && isFinite(seed)) return seed >>> 0;
  const s = String(seed == null ? 'apex-world' : seed);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Director.
// ---------------------------------------------------------------------------

export function createWorldDirector(opts) {
  const o = opts || {};
  let rng = mulberry32(normalizeSeed(o.seed));
  let seedValue = o.seed;
  let lastType = null;              // most recently started type (no repeats)
  const recentTypes = [];           // WD-034 last 3 types, down-weighted
  let pendingWarned = false;        // WD-044 warn once per pending event
  let softUntilM = 0;               // WD-042 crash-aware softening
  let lastCtx = {};                 // last update context (weather etc.)
  let lastSpeedKmh = 0;
  let pendingType = null;           // scheduled type in forecast/warning/cooldown
  let warnT = 0, activeT = 0, cooldownT = 0;
  let cooldownUntilM = 0;
  let startDistance = 0;            // where the active event started
  const lastEndByType = {};         // type -> distance its last run ended

  const d = {
    mapId: MAP_IDS.indexOf(o.mapId) !== -1 ? o.mapId : 'city',
    mode: o.mode || 'endless',
    freeDrive: !!(o.freeDrive || o.mode === 'freedrive'),
    calm: !!o.calm,
    easyMode: !!o.easyMode,
    phase: 'forecast', // forecast | warning | active | cooldown
    type: null,        // warning/active type (null in forecast/cooldown)
    def: null,
    justWarned: false, justRewarned: false, justStarted: false, justEnded: false, clearedType: null,
    stage: 1,
    difficulty: null,
    counts: null,
    lastEventDistance: null, // start distance of the most recent event
    nextAtM: 0,              // distance where the pending event starts
    distance: 0,             // last distance seen by update()
    warningProgress: 0,      // 0..1 through the warning phase
    activeProgress: 0,       // 0..1 through the active phase
  };

  function refreshDifficulty() {
    d.difficulty = difficultyAt(d.distance, d);
    d.stage = d.difficulty.stage;
  }

  function weightOf(defn, diff) {
    let w = defn.weight;
    if (defn.category === 'hazard') w *= diff.hazardWeightMul;
    else if (defn.category === 'reward') w *= diff.rewardMul;
    if (d.mode === 'convoy') {
      if (defn.id === 'convoy') w *= 4;
      else if (defn.id === 'wave') w *= 2.5;
      else if (defn.id === 'pacecar') w *= 1.5;
    } else if (d.mode === 'coinrush') {
      if (defn.id === 'cointrail') w *= 4;
      else if (defn.id === 'bonuslane') w *= 3;
      else if (defn.category === 'hazard') w *= 0.7;
    } else if (d.mode === 'mission' || d.mode === 'timetrial') {
      if (defn.category === 'hazard') w *= 0.8;
      else if (defn.category === 'reward') w *= 1.1;
    }
    if (d.mode === 'checkpoint' || d.mode === 'daily') { // WD-053
      if (defn.category === 'hazard') w *= 0.75;
      else if (defn.category === 'reward') w *= 1.15;
    }
    if (d.mode === 'timetrial' && defn.category === 'hazard') w *= 0.55; // fairness cap
    // WD-035: generic all-map events fade after stage 2 so each map
    // keeps its own identity; map-specific events rise.
    if (defn.maps.length > 1 && diff.stage >= 3) w *= 0.7;
    else if (defn.maps.length === 1 && diff.stage >= 3) w *= 1.25;
    // WD-034: soft anti-repeat window over the last three types.
    const ri = recentTypes.indexOf(defn.id);
    if (ri === 0) w *= 0.2; else if (ri === 1) w *= 0.45; else if (ri === 2) w *= 0.7;
    if (d.distance < softUntilM && defn.category === 'hazard') w *= 0.35; // WD-042
    if (d.freeDrive) w *= defn.category === 'hazard' ? 0.5 : 1.3;
    if (d.easyMode && defn.category === 'hazard') w *= 0.6;
    return w;
  }

  // Weighted pick among this map's events that are legal at the projected
  // start distance. Two passes over the precomputed list, no allocation.
  // Pass 1 excludes the previous type; only if nothing else is legal does
  // pass 2 allow a repeat (still respecting cooldowns).
  function pickType(atM) {
    const ids = MAP_EVENT_IDS[d.mapId];
    const diff = difficultyAt(atM, d);
    for (let pass = 0; pass < 2; pass++) {
      let total = 0;
      for (let i = 0; i < ids.length; i++) {
        const defn = EVENT_DEFS[ids[i]];
        if (!eligible(defn, atM, diff, pass === 0)) continue;
        total += weightOf(defn, diff);
      }
      if (total <= 0) continue;
      let roll = rng() * total;
      for (let i = 0; i < ids.length; i++) {
        const defn = EVENT_DEFS[ids[i]];
        if (!eligible(defn, atM, diff, pass === 0)) continue;
        roll -= weightOf(defn, diff);
        if (roll < 0) return defn.id;
      }
      return ids[ids.length - 1]; // float dust; unreachable in practice
    }
    return null;
  }

  const CONTEXT_BLOCK = { // WD-045 wonders that need clear weather
    butterflies: 1, eagle: 1, balloons: 1, rainbow: 1,
    deercross: 1, goatcross: 1, sheepcross: 1, camelcross: 1, crosswalk: 1,
  };
  function contextBlocked(defn, ctx) {
    if (defn.id === 'daynight' && ctx.isDay === false) return true; // WD-046
    if (defn.id === 'rainbow') return !(ctx.recentRain || !ctx.weatherType);
    if (CONTEXT_BLOCK[defn.id] && ctx.weatherHazard) return true;
    return false;
  }
  function eligible(defn, atM, diff, excludeLast) {
    if (excludeLast && defn.id === lastType) return false;
    if (d.calm && !defn.calmAllowed) return false;
    if (defn.minStage > diff.stage) return false;
    if (defn.category === 'hazard' && atM < 1500) return false; // WD-043 grace
    if (contextBlocked(defn, lastCtx)) return false;
    const lastEnd = lastEndByType[defn.id];
    if (lastEnd != null && atM - lastEnd < defn.cooldownM) return false;
    return true;
  }

  // Schedule the pending event to start at/after fromM + gap.
  function schedule(fromM, first) {
    const gapMul = difficultyAt(fromM, d).eventGapMul;
    // WD-031: longer gaps, scaled with speed so the quiet time between
    // events stays ~30 s+ at any speed (active duty <= ~30%).
    const speedScale = Math.min(1.8, Math.max(1, lastSpeedKmh / 100));
    const soft = fromM < softUntilM ? 1.35 : 1;
    const gap = first
      ? MIN_FIRST_EVENT_M + rng() * 300
      : (750 + rng() * 450) * gapMul * speedScale * soft;
    d.nextAtM = fromM + gap;
    pendingType = pickType(d.nextAtM);
    pendingWarned = false;
    if (!pendingType) {
      // Everything is on cooldown / gated (very defensive): push the
      // start further out and try once more, then fall back to a coin
      // trail, which is legal on every map from stage 1.
      d.nextAtM += 600;
      pendingType = pickType(d.nextAtM) || 'cointrail';
    }
  }

  function startEvent(type, distance) {
    d.type = type;
    d.def = EVENT_DEFS[type];
    d.phase = 'active';
    activeT = 0;
    startDistance = distance;
    d.lastEventDistance = distance;
    lastType = type;
    recentTypes.unshift(type); if (recentTypes.length > 3) recentTypes.pop();
    pendingWarned = false;
    d.justStarted = true;
    d.counts.total++;
    d.counts[d.def.category]++;
    d.counts.byType[type] = (d.counts.byType[type] || 0) + 1;
    d.warningProgress = 1;
    d.activeProgress = 0;
  }

  function endEvent(distance) {
    const was = d.type;
    lastEndByType[was] = distance;
    d.justEnded = true;
    d.clearedType = was;
    d.type = null;
    d.def = null;
    d.activeProgress = 0;
    d.warningProgress = 0;
    d.phase = 'cooldown';
    cooldownT = 0;
    cooldownUntilM = distance + GLOBAL_COOLDOWN_M;
    schedule(distance, false);
  }

  // Cancel warning/active without the justEnded celebration path (calm
  // switched on, clear(), map change). Returns the cancelled type.
  function cancelCurrent() {
    const was = d.type || pendingType;
    if (d.type) lastEndByType[d.type] = d.distance;
    d.type = null;
    d.def = null;
    d.warningProgress = 0;
    d.activeProgress = 0;
    return was;
  }

  // May this event warn/start under the current context?
  function arbitrationBlocked(defn, ctx) {
    if (ctx.weatherWarning) return true; // warnings never overlap
    if (contextBlocked(defn, ctx)) return true; // WD-045/046
    // WD-025: wonders/rewards would pop in inside sandstorm fog — defer
    // them until it clears (the storm itself is never changed).
    if (ctx.sandstorm && defn.category !== 'hazard') return true;
    if (defn.category === 'hazard') {
      if (ctx.weatherHazard || ctx.invulnerable || ctx.tutorial) return true;
      if (defn.needsFreeLane && ctx.freeLaneAvailable === false) return true;
    }
    return false;
  }

  function deferPending(distance) {
    // Push the pending event down the road and re-warn later. The type
    // is kept (forecast stays honest) unless it has become illegal.
    d.phase = 'forecast';
    d.type = null;
    d.def = null;
    warnT = 0;
    d.warningProgress = 0;
    const defn = EVENT_DEFS[pendingType];
    d.nextAtM = distance + (defn ? defn.warnM : 100) + 60 + rng() * 60;
    if (!defn || (d.calm && !defn.calmAllowed) || !worldEventAllowed(pendingType, d.mapId) ||
        contextBlocked(defn, lastCtx)) {
      pendingType = pickType(d.nextAtM) || 'cointrail';
      pendingWarned = false;
    }
  }

  d.reset = function reset(ropts) {
    const r = ropts || {};
    if (r.mapId && MAP_IDS.indexOf(r.mapId) !== -1) d.mapId = r.mapId;
    if (r.mode) d.mode = r.mode;
    if (r.freeDrive != null) d.freeDrive = !!r.freeDrive;
    else if (r.mode) d.freeDrive = r.mode === 'freedrive';
    if (r.calm != null) d.calm = !!r.calm;
    if (r.easyMode != null) d.easyMode = !!r.easyMode;
    if (r.seed != null) seedValue = r.seed;
    rng = mulberry32(normalizeSeed(seedValue));
    lastType = null;
    recentTypes.length = 0; pendingWarned = false; softUntilM = 0; lastCtx = {};
    pendingType = null;
    warnT = activeT = cooldownT = 0;
    for (const k in lastEndByType) delete lastEndByType[k];
    d.phase = 'forecast';
    d.type = null;
    d.def = null;
    d.justWarned = d.justStarted = d.justEnded = false;
    d.clearedType = null;
    d.counts = { total: 0, hazard: 0, wonder: 0, reward: 0, byType: {} };
    d.lastEventDistance = null;
    d.distance = Math.max(0, +r.distance || 0);
    d.warningProgress = 0;
    d.activeProgress = 0;
    refreshDifficulty();
    schedule(d.distance, true);
    return d;
  };

  d.setMap = function setMap(mapId, seed) {
    if (MAP_IDS.indexOf(mapId) === -1) return { ok: false, reason: 'unknown-map', type: null };
    d.mapId = mapId;
    if (seed != null) { seedValue = seed; rng = mulberry32(normalizeSeed(seed)); }
    cancelCurrent();
    d.phase = 'forecast';
    refreshDifficulty();
    schedule(d.distance, true);
    return { ok: true, reason: 'ok', type: pendingType };
  };

  d.setMode = function setMode(mopts) {
    const m = mopts || {};
    if (m.mode) d.mode = m.mode;
    if (m.freeDrive != null) d.freeDrive = !!m.freeDrive;
    else if (m.mode) d.freeDrive = m.mode === 'freedrive';
    if (m.calm != null) d.calm = !!m.calm;
    if (m.easyMode != null) d.easyMode = !!m.easyMode;
    refreshDifficulty();
    // Calm switched on mid-hazard: end it gently right now.
    if (d.calm && d.def && d.def.category === 'hazard') {
      const was = cancelCurrent();
      d.justEnded = true;
      d.clearedType = was;
      d.phase = 'cooldown';
      cooldownT = 0;
      cooldownUntilM = d.distance + GLOBAL_COOLDOWN_M;
      schedule(d.distance, false);
    } else if (pendingType && d.calm && !EVENT_DEFS[pendingType].calmAllowed) {
      pendingType = pickType(Math.max(d.nextAtM, d.distance + 200)) || 'cointrail';
      if (d.phase === 'warning') { d.phase = 'forecast'; d.type = null; d.def = null; warnT = 0; }
    }
    return d;
  };

  // Force a specific event (debug / scripted moments). The map whitelist
  // and Calm still apply. With skipWarning it starts immediately;
  // otherwise it enters the warning phase and update() arbitration can
  // still defer it if conditions turn unfair.
  d.force = function force(id, fopts) {
    const f = fopts || {};
    const defn = EVENT_DEFS[id];
    if (!defn) return { ok: false, reason: 'unknown-event', type: null };
    if (!worldEventAllowed(id, d.mapId)) return { ok: false, reason: 'not-on-map', type: id };
    if (d.calm && !defn.calmAllowed) return { ok: false, reason: 'calm', type: id };
    if (d.phase === 'active' || d.phase === 'warning') {
      return { ok: false, reason: 'busy', type: id };
    }
    const at = f.distance != null ? Math.max(0, +f.distance || 0) : d.distance;
    d.distance = Math.max(d.distance, at);
    pendingType = id;
    d.justWarned = d.justStarted = d.justEnded = false;
    d.clearedType = null;
    refreshDifficulty();
    if (f.skipWarning) {
      d.nextAtM = at;
      startEvent(id, at);
    } else {
      d.nextAtM = at + defn.warnM;
      d.type = id;
      d.def = defn;
      d.phase = 'warning';
      warnT = 0;
      d.justWarned = true; pendingWarned = true;
      d.warningProgress = 0;
    }
    return { ok: true, reason: 'ok', type: id };
  };

  // Cancel whatever is warning/active and go back to a quiet forecast.
  d.clear = function clear() {
    const wasActive = d.phase === 'warning' || d.phase === 'active';
    const was = cancelCurrent();
    d.justWarned = d.justStarted = false;
    d.justEnded = wasActive && !!was;
    d.clearedType = wasActive ? was : null;
    d.phase = 'forecast';
    refreshDifficulty();
    schedule(d.distance, false);
    return { ok: true, reason: 'ok', type: was || null };
  };

  // WD-042: a crash softens the next ~1.5 km (fewer hazards, longer gaps).
  d.noteCrash = function noteCrash() { softUntilM = d.distance + 1500; };
  // WD-039: executor could not place the event fairly — put it back
  // into forecast instead of starting an empty banner.
  d.deferStart = function deferStart() {
    if (d.phase !== 'active') return false;
    pendingType = d.type; pendingWarned = true;
    d.type = null; d.def = null; d.phase = 'forecast';
    d.nextAtM = d.distance + 220 + rng() * 120;
    d.justStarted = false;
    return true;
  };

  d.update = function update(dt, distance, context) {
    const ctx = context || {};
    const step = Math.max(0, +dt || 0);
    d.distance = Math.max(0, +distance || 0);
    if (ctx.speedKmh !== undefined) lastSpeedKmh = ctx.speedKmh;
    lastCtx = ctx;
    d.justWarned = d.justRewarned = d.justStarted = d.justEnded = false;
    d.clearedType = null;
    refreshDifficulty();

    // Bounded transition loop: one big frame (or a test stepping far)
    // can cross several phases, but never loops forever.
    for (let guard = 0; guard < 8; guard++) {
      if (d.phase === 'forecast') {
        if (!pendingType) { schedule(d.distance, false); break; }
        const defn = EVENT_DEFS[pendingType];
        if (d.distance < d.nextAtM - defn.warnM) break;
        if (arbitrationBlocked(defn, ctx)) { deferPending(d.distance); break; }
        d.type = pendingType;
        d.def = defn;
        d.phase = 'warning';
        warnT = 0;
        // WD-044: full warning once; re-warnings after a defer are silent.
        if (pendingWarned) d.justRewarned = true; else d.justWarned = true;
        pendingWarned = true;
        d.warningProgress = 0;
        break; // warning time starts accumulating next frame
      }
      if (d.phase === 'warning') {
        if (arbitrationBlocked(d.def, ctx)) { deferPending(d.distance); break; }
        warnT += step;
        const byDistance = d.distance >= d.nextAtM && warnT >= MIN_WARN_SECONDS;
        const byTime = warnT >= MAX_WARN_SECONDS;
        d.warningProgress = Math.min(1, Math.max(
          warnT / MIN_WARN_SECONDS,
          d.def.warnM > 0 ? 1 - Math.max(0, d.nextAtM - d.distance) / d.def.warnM : 1));
        if (byDistance || byTime) startEvent(d.type, d.distance);
        break;
      }
      if (d.phase === 'active') {
        activeT += step;
        d.activeProgress = Math.min(1, activeT / d.def.durationS);
        // WD-032: slow players keep the event until its actor has
        // actually passed (executor sets ctx.holdActive), capped.
        const hold = ctx.holdActive && activeT < d.def.durationS + 16;
        if (activeT >= d.def.durationS && !hold) endEvent(d.distance);
        break;
      }
      // cooldown
      cooldownT += step;
      if (d.distance >= cooldownUntilM && cooldownT >= GLOBAL_COOLDOWN_SECONDS) {
        d.phase = 'forecast';
        continue;
      }
      break;
    }
    return d;
  };

  // Forecast of the pending event, or null while one is active.
  d.nextEvent = function nextEvent() {
    if (d.phase === 'active' || !pendingType) return null;
    const defn = EVENT_DEFS[pendingType];
    return {
      type: pendingType,
      def: defn,
      category: defn.category,
      atM: d.nextAtM,
      warnAtM: Math.max(0, d.nextAtM - defn.warnM),
      inM: Math.max(0, d.nextAtM - d.distance),
      phase: d.phase,
    };
  };

  d.state = function state() {
    return {
      mapId: d.mapId,
      mode: d.mode,
      freeDrive: d.freeDrive,
      calm: d.calm,
      easyMode: d.easyMode,
      phase: d.phase,
      type: d.type,
      category: d.def ? d.def.category : null,
      stage: d.stage,
      difficulty: Object.assign({}, d.difficulty),
      distance: d.distance,
      nextAtM: d.nextAtM,
      lastEventDistance: d.lastEventDistance,
      eventStartDistance: d.phase === 'active' ? startDistance : null,
      warningProgress: d.warningProgress,
      activeProgress: d.activeProgress,
      timeLeftS: d.phase === 'active' && d.def
        ? Math.max(0, d.def.durationS - activeT) : 0,
      counts: {
        total: d.counts.total, hazard: d.counts.hazard,
        wonder: d.counts.wonder, reward: d.counts.reward,
        byType: Object.assign({}, d.counts.byType),
      },
      next: d.nextEvent(),
    };
  };

  d.reset({ seed: o.seed });
  return d;
}
