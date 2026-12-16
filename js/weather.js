// Apex Cockpit — Weather Director (v1.7.0, Task A).
//
// Pure logic only: no THREE, no DOM, no game state. main.js owns every
// visual/audio/HUD effect and reads this director each frame; Node can
// import this file directly for the 5,000 km whitelist simulation.
//
// Design rules enforced here (not left to callers):
//  - Weather is chosen by MAP RULES + DISTANCE driven in the current run
//    (forest rain may also trigger on run time, whichever comes first).
//    There is no wall-clock random weather picker any more.
//  - Per-map whitelist: rain can NEVER start on Desert Dunes or Snow
//    Peaks, snow can never start off Snow Peaks, sandstorms only exist
//    in the desert. force()/setWeather() go through the same check, so
//    an old save, a URL parameter or a debug hook cannot break it.
//  - Phases: forecast -> warning (4 s) -> ramp-in -> active ->
//    ramp-out -> cooldown (>= 25 s) -> forecast. Intensity is a smooth
//    0..1 value main.js lerps fog/particles/light/audio with; nothing
//    snaps. Only one weather event can exist at a time.
//  - Fairness: fogFarFor() raises the fog floor with speed (stopping
//    distance + margin, WD-009); the sandstorm's own fog is untouched.
//  - Arbitration is two-way (WD-022): a weather hazard never warns
//    while a world hazard is warning/active (gentle weather exempt).
//  - Duty cycle (WD-001/002): non-desert events are distance-capped and
//    spaced ~4-5 km so weather stays special (<=~30% at 100 km/h) and
//    minor moments are protected instead of dropped at speed. Desert
//    cadence is unchanged (sandstorm rule).
//  - Settings "Calm" suppresses every hazard (accessibility); gentle
//    non-hazards (heat haze, light snowfall) may still appear.
//  - Free Drive: weather still shows, but it never lowers grip, never
//    weakens braking and never pushes the car sideways.
//  - Seeded schedule: the same seed (Daily Challenge) produces the same
//    weather at the same distances for everyone.

export const WARNING_SECONDS = 4;
export const COOLDOWN_SECONDS = 25;
export const MIN_FOG_FAR = 70; // fairness floor, metres

// Canonical weather types per map. This table IS the whitelist.
export const MAP_WEATHER_RULES = {
  desert: ['sandstorm', 'heathaze', 'dustdevil'],
  snow: ['snowfall', 'fogbank', 'avalanche'],
  forest: ['rain', 'fireflies', 'mist'],
  city: ['rain', 'fog'],
  highway: ['rain', 'fog'],
};

// Friendly aliases (legacy setWeather names + readable variants). An
// alias still has to pass the whitelist for the current map: 'snow'
// means the heavy-snow fog bank and is refused everywhere but Snow Peaks.
const ALIASES = {
  snow: 'fogbank', heavysnow: 'fogbank', 'heavy-snow': 'fogbank',
  fogbank: 'fogbank', 'fog-bank': 'fogbank',
  lightsnow: 'snowfall', 'light-snow': 'snowfall',
  heat: 'heathaze', 'heat-haze': 'heathaze',
  dust: 'dustdevil', 'dust-devil': 'dustdevil', dustdevils: 'dustdevil',
  shower: 'rain', showers: 'rain',
  mist: 'mist', morningmist: 'mist',
};

export function normalizeWeatherType(type) {
  if (typeof type !== 'string') return null;
  const t = type.toLowerCase().trim();
  if (ALIASES[t]) return ALIASES[t];
  for (const list of Object.values(MAP_WEATHER_RULES)) if (list.includes(t)) return t;
  return null;
}

export function weatherAllowed(mapId, type) {
  const t = normalizeWeatherType(type);
  const rules = MAP_WEATHER_RULES[mapId];
  return !!(t && rules && rules.includes(t));
}

// Hard assertion used when an event actually starts: a whitelist breach
// is a programming error and must fail loudly in tests, never silently
// rain on the desert in front of a kid.
export function assertWeatherAllowed(mapId, type) {
  if (!weatherAllowed(mapId, type)) {
    throw new Error(`Weather whitelist breach: "${type}" is not allowed on map "${mapId}"`);
  }
  return normalizeWeatherType(type);
}

// Per-type behaviour. fogNear/fogFar are the fully-ramped targets
// (main.js lerps from the map's own fog). grip is the nominal road grip
// at full intensity (main.js blends it with the car's offroad stat via
// the existing surfaceFactor). crosswind is in lane-widths per second.
export const WEATHER_DEFS = {
  sandstorm: {
    label: 'Sandstorm', icon: '🌪️', title: 'SANDSTORM AHEAD',
    tip: 'Visibility dropping. Hold the wheel steady!',
    hazard: true, surface: 'sand', grip: 0.65,
    fogNear: 15, fogFar: 90, fogColor: 0xd9a86c, skyColor: 0xc98d4e,
    sunScale: 0.45, sunDisc: 0, particle: 'dust', particleMul: 3,
    audio: 'wind', audioGain: 0.16, audioFreq: 420,
    crosswind: 0.15, brakeFactor: 1,
    rampIn: 4, rampOut: 4, durMin: 18, durMax: 25,
    clearedText: 'Storm cleared!',
  },
  heathaze: {
    label: 'Heat Haze', icon: '☀️', title: 'HEAT HAZE',
    tip: 'The road shimmers in the heat. Nice and easy!',
    hazard: false, calmGentle: true, surface: null, grip: null, distCap: 650,
    fogNear: 80, fogFar: 320, fogColor: 0xf2d8a0, skyColor: 0xffe0a8,
    sunScale: 1.05, sunDisc: 1, particle: 'dust', particleMul: 0.5,
    audio: 'wind', audioGain: 0.03, audioFreq: 600,
    crosswind: 0, brakeFactor: 1,
    rampIn: 3, rampOut: 3, durMin: 14, durMax: 20,
    clearedText: 'The haze lifts.',
  },
  dustdevil: {
    label: 'Dust Devil', icon: '🌀', title: 'DUST DEVIL AHEAD',
    tip: 'A spinning dust whirl — steer gently through it!',
    hazard: true, surface: 'sand', grip: 0.8,
    fogNear: 40, fogFar: 220, fogColor: 0xe0b878, skyColor: 0xdcae6e,
    sunScale: 0.8, sunDisc: 0.5, particle: 'dust', particleMul: 1.5,
    audio: 'wind', audioGain: 0.07, audioFreq: 520,
    crosswind: 0.08, brakeFactor: 1, distCap: 600,
    rampIn: 3, rampOut: 3, durMin: 10, durMax: 14,
    clearedText: 'Dust devil gone!',
  },
  snowfall: {
    label: 'Light Snow', icon: '❄️', title: 'LIGHT SNOW',
    tip: 'Soft snow falling — easy driving!',
    hazard: false, calmGentle: true, surface: null, grip: null, distCap: 650,
    fogNear: 60, fogFar: 320, fogColor: 0xc8d8e8, skyColor: 0xb8cadd,
    sunScale: 0.85, sunDisc: 0.6, particle: 'snow', particleMul: 1,
    audio: 'wind', audioGain: 0.03, audioFreq: 800,
    crosswind: 0, brakeFactor: 1,
    rampIn: 3, rampOut: 3, durMin: 14, durMax: 18,
    clearedText: 'Snow eases off.',
  },
  fogbank: {
    label: 'Fog + Heavy Snow', icon: '🌨️', title: 'FOG BANK + HEAVY SNOW',
    tip: 'Brake early, road is slippery!',
    hazard: true, surface: 'packedSnow', grip: 0.6,
    fogNear: 20, fogFar: 110, fogColor: 0xdfe8f2, skyColor: 0xcdd9e6,
    sunScale: 0.55, sunDisc: 0.2, particle: 'snow', particleMul: 2.5,
    audio: 'wind', audioGain: 0.06, audioFreq: 700,
    crosswind: 0, brakeFactor: 0.55, distCap: 900,
    rampIn: 5, rampOut: 5, durMin: 20, durMax: 28,
    clearedText: 'Fog bank cleared — well done!',
  },
  avalanche: {
    label: 'Avalanche', icon: '🏔️', title: 'AVALANCHE AHEAD',
    tip: 'Snow is tumbling down the mountain — stay on the road!',
    hazard: true, surface: null, grip: null,
    fogNear: 35, fogFar: 150, fogColor: 0xe4edf5, skyColor: 0xd4e2ee,
    sunScale: 0.7, sunDisc: 0.4, particle: 'snow', particleMul: 2,
    audio: 'rumble', audioGain: 0.12, audioFreq: 140,
    crosswind: 0, brakeFactor: 1, distCap: 500,
    rampIn: 2, rampOut: 3, durMin: 6, durMax: 9,
    clearedText: 'Avalanche passed — safe!',
  },
  rain: {
    label: 'Rain', icon: '🌧️', title: 'RAIN INCOMING',
    tip: 'Wet road, grip is lower!',
    hazard: true, surface: 'wet', grip: 0.82,
    fogNear: 35, fogFar: 150, fogColor: 0x9db4c4, skyColor: 0x7d94a8,
    sunScale: 0.6, sunDisc: 0.15, particle: 'rain', particleMul: 1,
    audio: 'rain', audioGain: 0.08, audioFreq: 1800,
    crosswind: 0, brakeFactor: 1, distCap: 950,
    rampIn: 4, rampOut: 4, durMin: 18, durMax: 24,
    clearedText: 'Rain cleared — road drying!',
  },
  fireflies: {
    label: 'Fireflies', icon: '✨', title: 'FIREFLIES AT DUSK',
    tip: 'Pretty lights in the trees. Enjoy the drive!',
    hazard: false, calmGentle: true, surface: null, grip: null, distCap: 650,
    fogNear: 40, fogFar: 220, fogColor: 0x2a3a4a, skyColor: 0x24344a,
    sunScale: 0.35, sunDisc: 0, particle: 'fireflies', particleMul: 1,
    audio: 'none', audioGain: 0, audioFreq: 0,
    crosswind: 0, brakeFactor: 1,
    rampIn: 4, rampOut: 4, durMin: 15, durMax: 20,
    clearedText: 'The fireflies drift away.',
  },
  mist: {
    label: 'Morning Mist', icon: '🌫️', title: 'MIST PATCHES AHEAD',
    tip: 'Soft mist between the trees — watch the road!',
    hazard: true, calmGentle: true, surface: null, grip: null, distCap: 650,
    fogNear: 25, fogFar: 120, fogColor: 0xd8e2da, skyColor: 0xc4d2c6,
    sunScale: 0.65, sunDisc: 0.3, particle: 'mist', particleMul: 0.6,
    audio: 'wind', audioGain: 0.018, audioFreq: 900,
    crosswind: 0, brakeFactor: 1,
    rampIn: 5, rampOut: 5, durMin: 14, durMax: 18,
    clearedText: 'Mist cleared!',
  },
  fog: {
    label: 'Light Fog', icon: '🌫️', title: 'LIGHT FOG AHEAD',
    tip: 'Visibility is lower — slow down a little!',
    hazard: true, calmGentle: true, surface: null, grip: null, distCap: 650,
    fogNear: 30, fogFar: 110, fogColor: 0xc9d2dc, skyColor: 0xb4c0cc,
    sunScale: 0.65, sunDisc: 0.3, particle: 'mist', particleMul: 0.9,
    audio: 'wind', audioGain: 0.022, audioFreq: 800,
    crosswind: 0, brakeFactor: 1,
    rampIn: 5, rampOut: 5, durMin: 14, durMax: 18,
    clearedText: 'Fog cleared!',
  },
};

// Fairness assertion at module load: no weather may ever hide the road.
for (const [type, def] of Object.entries(WEATHER_DEFS)) {
  if (def.fogFar < MIN_FOG_FAR) throw new Error(`Weather ${type} fogFar ${def.fogFar} below fairness floor ${MIN_FOG_FAR}`);
}

// Small deterministic RNG (mulberry32) so a seed fully decides the
// schedule — Daily Challenge weather is identical for everyone.
function mulberry32(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createWeatherDirector(opts = {}) {
  const d = {
    mapId: opts.mapId || 'city',
    mode: ['calm','wild'].includes(opts.mode) ? opts.mode : 'auto', // WD-109
    freeDrive: !!opts.freeDrive,
    easyMode: !!opts.easyMode,
    seed: (opts.seed >>> 0) || 1,
    phase: 'forecast', // forecast|warning|ramp-in|active|ramp-out|cooldown
    type: null, def: null,
    phaseT: 0, phaseDur: 0, intensity: 0, warningProgress: 0,
    duration: 0, crosswindDir: 1, forced: false,
    crashedDuring: false, reachedActive: false,
    // One-frame event flags for main.js (reset at each update()).
    justWarned: false, justStarted: false, justEnded: false,
    clearedType: null, bonusPending: 0,
    _rng: mulberry32(1), _schedule: [], _schedIdx: 0, _genAnchor: 0, _genFirst: true, _genCycle: 0,
    _distance: 0, _runTime: 0, _noBonus: false, _speedKmh: 0,
    _warnStartDist: 0, _eventStartDist: 0, drying: 0, _dryT: 0,
  };

  const between = (a, b) => a + d._rng() * (b - a);
  const entry = (type, atDist, atTime = null, durScale = 1) => {
    const def = WEATHER_DEFS[type];
    return {
      type, atDist, atTime,
      duration: between(def.durMin, def.durMax) * durScale,
      crosswindDir: d._rng() < 0.5 ? -1 : 1,
    };
  };

  // Lazily extend the seeded schedule. Patterns keep the headline event
  // on its spec cadence (desert sandstorm every ~2.5–3.5 km after the
  // first at 1.2–1.8 km; snow fog bank ~1.5 km then every ~3 km; forest
  // rain ~90 s or ~1.5 km) with the map's gentler moments in between.
  function generateMore() {
    const first = d._genFirst;
    d._genFirst = false;
    if (d.mapId === 'desert') {
      const sandAt = first ? between(1200, 1800) : d._genAnchor;
      d._schedule.push(entry('sandstorm', sandAt));
      // One gentle moment between storms (alternating), not both: with
      // 18-25 s storms + 25 s cooldowns, two minors per cycle pushed
      // real sandstorm spacing to ~4.7 km in simulation, past the
      // intended 2.5-3.5 km cadence.
      const minor = (d._genCycle++ % 2 === 0) ? 'heathaze' : 'dustdevil';
      d._schedule.push(entry(minor, sandAt + between(1300, 1600)));
      d._genAnchor = sandAt + between(2500, 3500);
    } else if (d.mapId === 'snow') {
      // WD-003/006: gentle light snowfall first (~800 m), then the fog
      // bank; cycles alternate snowfall / avalanche minors so both are
      // seen (WD-002) at a calmer ~4.4 km headline spacing (WD-001).
      if (first) {
        d._schedule.push(entry('snowfall', between(700, 950)));
        const fogAt = between(2100, 2500);
        d._schedule.push(entry('fogbank', fogAt));
        d._genAnchor = fogAt + between(5600, 6200) * (d.mode === 'wild' ? 0.55 : 1); // WD-109
      } else {
        const fogAt = d._genAnchor;
        d._schedule.push(entry('fogbank', fogAt));
        const minor = (d._genCycle++ % 2 === 0) ? 'snowfall' : 'avalanche';
        d._schedule.push(entry(minor, fogAt + between(2700, 3100) * (d.mode === 'wild' ? 0.55 : 1)));
        d._genAnchor = fogAt + between(5600, 6200) * (d.mode === 'wild' ? 0.55 : 1); // WD-109
      }
    } else if (d.mapId === 'forest') {
      // WD-006: a gentle mist/fireflies moment at ~800 m, first rain
      // ~2.2 km (or ~90 s for slow drivers); then ~4.4 km rain spacing
      // with one protected minor between rains (WD-001/002).
      if (first) {
        d._schedule.push(entry('mist', between(700, 950)));
        const rainAt = between(2100, 2500);
        d._schedule.push(entry('rain', rainAt, between(80, 100)));
        d._genAnchor = rainAt + between(5600, 6200) * (d.mode === 'wild' ? 0.55 : 1); // WD-109
      } else {
        const rainAt = d._genAnchor;
        d._schedule.push(entry('rain', rainAt));
        const minor = (d._genCycle++ % 2 === 0) ? 'fireflies' : 'mist';
        d._schedule.push(entry(minor, rainAt + between(2700, 3100) * (d.mode === 'wild' ? 0.55 : 1)));
        d._genAnchor = rainAt + between(5600, 6200) * (d.mode === 'wild' ? 0.55 : 1); // WD-109
      }
    } else if (d.mapId === 'city') {
      // WD-005: city = shorter showers, fog more common.
      if (first) {
        d._schedule.push(entry('fog', between(700, 950), null, 0.8));
        const rainAt = between(2100, 2500);
        d._schedule.push(entry('rain', rainAt, null, 0.75));
        d._genAnchor = rainAt + between(5200, 5800) * (d.mode === 'wild' ? 0.55 : 1); // WD-109
      } else {
        const rainAt = d._genAnchor;
        d._schedule.push(entry('rain', rainAt, null, 0.75));
        d._schedule.push(entry('fog', rainAt + between(2500, 2900) * (d.mode === 'wild' ? 0.55 : 1), null, 0.85));
        d._genAnchor = rainAt + between(5200, 5800) * (d.mode === 'wild' ? 0.55 : 1); // WD-109
      }
    } else { // highway: longer rain fronts, fog rarer (WD-005)
      if (first) {
        d._schedule.push(entry('fog', between(700, 950), null, 0.8));
        const rainAt = between(2300, 2700);
        d._schedule.push(entry('rain', rainAt, null, 1.15));
        d._genAnchor = rainAt + between(5800, 6400) * (d.mode === 'wild' ? 0.55 : 1); // WD-109
      } else {
        const rainAt = d._genAnchor;
        d._schedule.push(entry('rain', rainAt, null, 1.15));
        d._genCycle++; d._schedule.push(entry('fog', rainAt + between(2900, 3300) * (d.mode === 'wild' ? 0.55 : 1), null, 0.8));
        d._genAnchor = rainAt + between(5800, 6400) * (d.mode === 'wild' ? 0.55 : 1); // WD-109
      }
    }
  }
  function ensureSchedule(upToDist) {
    while (d._schedIdx >= d._schedule.length ||
           d._schedule[d._schedule.length - 1].atDist < upToDist) generateMore();
  }
  function nextEntry() {
    ensureSchedule(d._distance + 4000);
    return d._schedule[d._schedIdx] || null;
  }
  function suppressed(def) {
    // WD-004: Calm softens instead of deleting weather — calmGentle
    // types (snowfall, fireflies, mist/fog visual-only, heat haze)
    // still appear; true hazards stay suppressed.
    return d.mode === 'calm' && def.hazard && !def.calmGentle;
  }

  function setPhase(phase, dur) {
    d.phase = phase; d.phaseT = 0; d.phaseDur = dur;
  }
  function startEvent(type, duration, crosswindDir, forced, skipWarning) {
    const t = assertWeatherAllowed(d.mapId, type);
    d.type = t; d.def = WEATHER_DEFS[t];
    d.duration = duration; d.crosswindDir = crosswindDir || 1;
    d.forced = !!forced; d.crashedDuring = false; d.reachedActive = false;
    d._noBonus = false;
    d._warnStartDist = d._distance;
    d._eventStartDist = d._distance;
    d.drying = 0; d._dryT = 0;
    if (skipWarning) {
      setPhase('ramp-in', d.def.rampIn);
      d.justStarted = true;
    } else {
      // WD-026: Easy mode gets a longer, calmer warning.
      setPhase('warning', WARNING_SECONDS + (d.easyMode ? 2 : 0));
      d.justWarned = true;
    }
    updateIntensity();
  }
  function finishEvent() {
    const was = d.type;
    d.justEnded = true; d.clearedType = was;
    // WD-028: surviving any scheduled hazard crash-free earns coins
    // (sandstorm keeps its +10; fog bank/avalanche 8; others 5).
    if (d.reachedActive && !d.crashedDuring && !d.forced && !d._noBonus) {
      const def = WEATHER_DEFS[was];
      if (was === 'sandstorm') d.bonusPending += 10;
      else if (def && def.hazard && !(d.mode === 'calm' && def.calmGentle)) {
        d.bonusPending += (was === 'fogbank' || was === 'avalanche') ? 8 : 5;
      }
    }
    if (was === 'rain') { d.drying = 1; d._dryT = 30; } // WD-017 drying tail
    d.type = null; d.def = null; d.intensity = 0; d.warningProgress = 0;
    setPhase('cooldown', COOLDOWN_SECONDS);
  }
  function updateIntensity() {
    const p = d.phaseDur > 0 ? Math.min(1, d.phaseT / d.phaseDur) : 1;
    if (d.phase === 'warning') { d.warningProgress = p; d.intensity = 0; }
    else if (d.phase === 'ramp-in') { d.warningProgress = 1; d.intensity = p; }
    else if (d.phase === 'active') { d.warningProgress = 1; d.intensity = 1; }
    else if (d.phase === 'ramp-out') { d.warningProgress = 1 - p; d.intensity = 1 - p; }
    else { d.warningProgress = 0; d.intensity = 0; }
  }

  d.reset = (o = {}) => {
    if (o.mapId) d.mapId = o.mapId;
    if (o.mode) d.mode = ['calm','wild'].includes(o.mode) ? o.mode : 'auto';
    if (o.freeDrive !== undefined) d.freeDrive = !!o.freeDrive;
    if (o.easyMode !== undefined) d.easyMode = !!o.easyMode;
    d.seed = ((o.seed !== undefined ? o.seed : d.seed) >>> 0) || 1;
    d._rng = mulberry32(d.seed);
    d._schedule = []; d._schedIdx = 0; d._genAnchor = 0; d._genFirst = true; d._genCycle = 0;
    d.type = null; d.def = null; d.intensity = 0; d.warningProgress = 0;
    d.crashedDuring = false; d.reachedActive = false; d.bonusPending = 0;
    d.justWarned = d.justStarted = d.justEnded = false; d.clearedType = null;
    d._distance = 0; d._runTime = 0; d.drying = 0; d._dryT = 0;
    setPhase('forecast', 0);
    ensureSchedule(4000);
    return d.state();
  };

  // Map/mode changes mid-session. A new map always resets the schedule
  // (and kills any live weather — rain must not follow you to the desert).
  d.configure = (o = {}) => {
    if (o.mapId && o.mapId !== d.mapId) { d.reset({ ...o }); return d.state(); }
    if (o.mode) d.setMode(o.mode);
    if (o.freeDrive !== undefined) d.freeDrive = !!o.freeDrive;
    if (o.easyMode !== undefined) d.easyMode = !!o.easyMode;
    if (o.seed !== undefined && (o.seed >>> 0) !== d.seed) d.reset({ ...o });
    return d.state();
  };

  d.setMode = (mode) => {
    d.mode = ['calm','wild'].includes(mode) ? mode : 'auto'; // WD-109
    // Calm during a hazard: ramp it out gently (never a snap), no bonus.
    if (d.mode === 'calm' && d.type && suppressed(d.def) &&
        d.phase !== 'ramp-out' && d.phase !== 'cooldown') {
      d._noBonus = true;
      if (d.phase === 'warning') { d.type = null; d.def = null; setPhase('forecast', 0); }
      else setPhase('ramp-out', Math.min(d.def.rampOut, 2.5));
      updateIntensity();
    }
    return d.mode;
  };
  d.setFreeDrive = (v) => { d.freeDrive = !!v; return d.freeDrive; };

  // Debug/legacy forcing. Whitelist and Calm still apply — forcing rain
  // on Desert Dunes is refused, always. skipWarning exists only for the
  // legacy setWeather() hook; the director's own force() warns first.
  d.force = (type, o = {}) => {
    const t = normalizeWeatherType(type);
    if (!t) return { ok: false, reason: `Unknown weather "${type}".` };
    if (!weatherAllowed(d.mapId, t)) {
      return { ok: false, reason: `${WEATHER_DEFS[t].label} never happens on this map.` };
    }
    const def = WEATHER_DEFS[t];
    if (suppressed(def)) return { ok: false, reason: 'Weather is set to Calm — hazards are off.' };
    if (d.type && !o.replace) {
      return { ok: false, reason: `${d.def.label} is already happening — one weather at a time.` };
    }
    const dur = o.duration !== undefined
      ? Math.max(2, o.duration)
      : (def.durMin + def.durMax) / 2;
    startEvent(t, dur, o.crosswindDir || 1, true, !!o.skipWarning);
    return { ok: true, reason: t, type: t, phase: d.phase, duration: dur };
  };

  // End live weather. Default is a gentle ramp-out; instant is for run /
  // map resets where the world itself is being rebuilt.
  d.clear = (o = {}) => {
    if (!d.type) { if (o.instant) setPhase('forecast', 0); return { ok: true, reason: 'clear' }; }
    d._noBonus = true;
    if (o.instant) {
      d.type = null; d.def = null; d.intensity = 0; d.warningProgress = 0;
      setPhase('forecast', 0);
    } else if (d.phase === 'warning') {
      d.type = null; d.def = null; setPhase('forecast', 0);
    } else if (d.phase !== 'ramp-out') {
      setPhase('ramp-out', Math.min(d.def.rampOut, 2.5));
      updateIntensity();
    }
    return { ok: true, reason: 'clearing' };
  };

  d.noteCrash = () => { if (d.type) d.crashedDuring = true; };

  d.update = (dt, distance, runTime, ctx = {}) => {
    d.justWarned = d.justStarted = d.justEnded = false;
    d._distance = distance || 0;
    d._runTime = runTime || 0;
    if (ctx.speedKmh !== undefined) d._speedKmh = ctx.speedKmh;
    if (d._dryT > 0 && dt > 0) { d._dryT -= dt; d.drying = Math.max(0, d._dryT / 30); }
    // WD-022: never warn a weather hazard over a world hazard.
    const worldBusy = !!(ctx.worldHazardActive || ctx.worldHazardWarning);
    if (!(dt > 0)) { updateIntensity(); return d; }
    let left = dt;
    // Phase machine; loop so a large dt (simulation, tab catch-up)
    // still walks every phase in order instead of skipping one.
    for (let guard = 0; guard < 8 && left > 0; guard++) {
      if (d.phase === 'forecast') {
        // Consume schedule entries Calm suppresses, so switching back
        // to Auto later does not fire a backlog of overdue hazards.
        let nxt = nextEntry();
        while (nxt && suppressed(WEATHER_DEFS[nxt.type]) &&
               (d._distance >= nxt.atDist || (nxt.atTime !== null && d._runTime >= nxt.atTime))) {
          d._schedIdx++; nxt = nextEntry();
        }
        // WD-002: minors are protected — an overdue minor runs first
        // and the headline behind it is pushed out (MIN_GAP shift
        // below), instead of the minor being silently dropped.
        // Desert keeps the old drop rule exactly: sandstorm cadence
        // must not change (Waleed: storm is perfect, untouched).
        if (d.mapId === 'desert') {
          const MAJOR = { sandstorm: 1 };
          while (nxt && !MAJOR[nxt.type] && d._distance >= nxt.atDist) {
            ensureSchedule(d._distance + 8000);
            const after = d._schedule[d._schedIdx + 1];
            if (!after || !MAJOR[after.type] || after.atDist > d._distance) break;
            d._schedIdx++; nxt = nextEntry();
          }
        }
        if (nxt && (d._distance >= nxt.atDist ||
                    (nxt.atTime !== null && d._runTime >= nxt.atTime))) {
          // WD-022 arbitration: hazard weather waits for the world
          // hazard to clear; gentle weather may still arrive.
          if (worldBusy && WEATHER_DEFS[nxt.type].hazard &&
              !(d.mode === 'calm' && WEATHER_DEFS[nxt.type].calmGentle)) break;
          d._schedIdx++;
          // Preserve headline spacing from the ACTUAL start: if this
          // storm started late (cooldown), push the rest of the
          // schedule out so the next one is still a full gap away
          // instead of bunching up behind it.
          const wildMul = d.mode === 'wild' ? 0.55 : 1; // WD-109
          const MIN_GAP = { sandstorm: 2500, fogbank: 5600 * wildMul, rain: 5400 * wildMul }; // desert unchanged
          if (MIN_GAP[nxt.type]) {
            ensureSchedule(d._distance + 9000);
            for (let i = d._schedIdx; i < d._schedule.length; i++) {
              if (d._schedule[i].type !== nxt.type) continue;
              const shift = (d._distance + MIN_GAP[nxt.type]) - d._schedule[i].atDist;
              if (shift > 0) for (let j = d._schedIdx; j <= i; j++) d._schedule[j].atDist += shift;
              break;
            }
          }
          startEvent(nxt.type, nxt.duration, nxt.crosswindDir, false, false);
          continue; // warning phase consumes the remaining dt below
        }
        break; // still forecasting; distance/time gates the next event
      }
      // WD-007: warning pauses for a stopped car and needs ~100 m of
      // travel (or a 12 s fallback) so preparation distance is fair
      // at any speed. WD-022: it also pauses over a world hazard.
      if (d.phase === 'warning' && d.def && d.def.hazard &&
          (worldBusy || d._speedKmh < 10) && d.phaseT < 12) {
        d.warningProgress = Math.min(0.95, d.phaseT / d.phaseDur);
        break;
      }
      const step = Math.min(left, Math.max(0, d.phaseDur - d.phaseT));
      d.phaseT += step; left -= step;
      if (d.phase === 'warning' && d.phaseT >= d.phaseDur &&
          d._distance - d._warnStartDist < 100 && d.phaseT < 12 && d._speedKmh >= 10) {
        d.warningProgress = 0.95; break; // front still approaching (WD-101)
      }
      // WD-001: distance cap ends long events at speed (never sandstorm).
      if (d.phase === 'active' && d.def && d.def.distCap &&
          d._distance - d._eventStartDist >= d.def.distCap) {
        setPhase('ramp-out', d.def.rampOut); continue;
      }
      if (d.phaseT < d.phaseDur) break;
      if (d.phase === 'warning') {
        d._eventStartDist = d._distance;
        setPhase('ramp-in', d.def.rampIn); d.justStarted = true;
      } else if (d.phase === 'ramp-in') {
        setPhase('active', d.duration); d.reachedActive = true;
      } else if (d.phase === 'active') {
        setPhase('ramp-out', d.def.rampOut);
      } else if (d.phase === 'ramp-out') {
        finishEvent();
      } else if (d.phase === 'cooldown') {
        setPhase('forecast', 0);
      } else break;
    }
    updateIntensity();
    return d;
  };

  // --- Derived driving effects (Free Drive / Calm safe) ---
  d.ambientType = () => (d.mapId === 'snow' ? 'snowfall' : null);
  d.surface = () => (d.def && d.intensity > 0 ? d.def.surface : null);
  // Nominal grip blended from the road's own grip by intensity, so grip
  // eases in with the visuals instead of snapping at the warning's end.
  d.effectiveGrip = (baseGrip) => {
    if (d.freeDrive) return baseGrip;
    // WD-017: wet grip lingers gently while the road dries.
    if ((!d.def || d.def.grip === null || d.intensity <= 0) && d.drying > 0) {
      return baseGrip + (0.9 - baseGrip) * d.drying * 0.5;
    }
    if (!d.def || d.def.grip === null || d.intensity <= 0) return baseGrip;
    // WD-026: Easy mode grip floor is halfway back to dry.
    const target = d.easyMode ? d.def.grip + (1 - d.def.grip) * 0.5 : d.def.grip;
    return baseGrip + (target - baseGrip) * d.intensity;
  };
  d.brakeFactor = () => {
    if (!d.def || d.freeDrive) return 1;
    const f = 1 + (d.def.brakeFactor - 1) * d.intensity;
    return d.easyMode ? Math.max(0.78, f) : f; // WD-026
  };
  d.crosswindLanePerSec = () => {
    if (!d.def || d.freeDrive) return 0;
    // WD-019: dust-devil push gusts slowly; sandstorm push unchanged.
    const gust = d.type === 'sandstorm' ? 1
      : 0.65 + 0.35 * Math.sin(d._runTime * 0.9);
    return d.def.crosswind * d.intensity * d.crosswindDir * gust;
  };
  // WD-009/030/004: speed-aware fog floor. Sandstorm fog is exactly
  // as before; every other type keeps stopping distance + margin.
  d.fogFarFor = (speedKmh) => {
    if (!d.def) return null;
    if (d.type === 'sandstorm') return d.def.fogFar;
    let floor = d.def.fogFar;
    const v = Math.max(0, (speedKmh ?? d._speedKmh) / 3.6);
    floor = Math.max(floor, Math.min(330, (v * v) / (2 * 6.5) * 1.15 + 35));
    if (d.freeDrive) floor = Math.max(floor, 185);
    if (d.mode === 'calm' && d.def.calmGentle) floor = Math.max(floor, 230);
    if (d.easyMode) floor = Math.max(floor, 170);
    return Math.round(floor);
  };
  d.nextEvent = () => {
    const nxt = nextEntry();
    if (!nxt) return null;
    return {
      type: nxt.type, atDist: Math.round(nxt.atDist),
      inDist: Math.max(0, Math.round(nxt.atDist - d._distance)),
      atTime: nxt.atTime === null ? null : +nxt.atTime.toFixed(1),
    };
  };
  d.mapRules = (mapId) => {
    const id = mapId || d.mapId;
    return { map: id, allowed: [...(MAP_WEATHER_RULES[id] || [])] };
  };
  d.state = () => ({
    map: d.mapId, mode: d.mode, freeDrive: d.freeDrive, seed: d.seed,
    phase: d.phase, type: d.type,
    label: d.def ? d.def.label : null,
    hazard: d.def ? d.def.hazard : false,
    intensity: +d.intensity.toFixed(3),
    warningProgress: +d.warningProgress.toFixed(3),
    phaseT: +d.phaseT.toFixed(2), phaseDur: +d.phaseDur.toFixed(2),
    timeLeft: d.phase === 'active' || d.phase === 'ramp-in' || d.phase === 'ramp-out'
      ? +Math.max(0, (d.phase === 'active' ? d.phaseDur - d.phaseT : 0) +
          (d.phase === 'ramp-in' ? d.duration + d.def.rampOut : d.def ? d.def.rampOut : 0)).toFixed(1)
      : 0,
    surface: d.surface(),
    grip: d.def ? d.def.grip : null,
    brakeFactor: +d.brakeFactor().toFixed(3),
    crosswind: +d.crosswindLanePerSec().toFixed(3),
    ambient: d.ambientType(),
    next: d.nextEvent(),
    crashedDuring: d.crashedDuring, drying: +d.drying.toFixed(3),
  });

  d.reset({ mapId: d.mapId, mode: d.mode, freeDrive: d.freeDrive, seed: d.seed });
  return d;
}
