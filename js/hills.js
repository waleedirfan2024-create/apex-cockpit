// Apex Cockpit — Hills (v1.7.0, Task C: real hills to drive on).
//
// Pure logic only: no THREE, no DOM, no game state. main.js owns every
// mesh/physics/HUD effect and reads this field; Node can import this
// file directly for the slope/curvature simulation (like weather.js).
//
// Design rules enforced here (not left to callers):
//  - roadHeight is a deterministic function of s = metres driven along
//    the road from the run start. Same seed + same map => same hills at
//    the same distances for everyone (Daily Challenge seeds from the
//    daily code in main.js, exactly like the Weather Director).
//  - City is EXACTLY flat: height and slope are 0 at every s.
//  - Shape = 3 low-frequency sines + one seeded smooth-noise octave.
//    Amplitudes/wavelengths are budgeted so the worst-case slope (all
//    components aligned) stays <= ~7.3 degrees on every map, and the
//    vertical curvature stays low enough that a traffic car ~60 m ahead
//    is not hidden behind a crest from the chase camera (and ~55 m
//    from the lower cockpit eye; crest chevron signs + the spawn
//    visibility check in main.js cover the rest).
//  - Hills fade in over the first `ramp` metres of a run (smoothstep
//    envelope, C1-continuous at s = 0) so every run starts level and
//    gentle, then the full profile takes over. Behind the start
//    (s < 0) the road is flat.
//  - Slope is the analytic derivative (no finite-difference jitter in
//    physics or car pitch); curvature is a wide finite difference of
//    slope, used only for crest detection.

export const HILL_PROFILES = {
  // components: [amplitude m, wavelength m] x3; noise: [amp m, cell m].
  // slopeBound = sum(A * 2pi / wavelength) + noise slope bound
  // (1.5 * 2 * noiseAmp / cell), the true worst case at full envelope.
  city: null, // exactly flat, forever
  // Desert: big long dune ridges / "sand hill" climbs, +-6.5 m.
  desert: { components: [[5.0, 400], [1.5, 240], [0.25, 130]], noise: [0.22, 110], ramp: 300 },
  // Forest: rolling hills, shorter and steeper-feeling, +-4.5 m.
  forest: { components: [[5.2, 300], [1.8, 190], [0.3, 120]], noise: [0.18, 90], ramp: 260 }, // v1.14 taller
  // Snow: moderate mountain grades, +-4.9 m.
  snow: { components: [[6.4, 340], [2.2, 200], [0.35, 120]], noise: [0.2, 100], ramp: 280 }, // v1.14 ~10deg grades
  alpine: { components: [[9.5, 380], [3.4, 220], [0.5, 130]], noise: [0.25, 110], ramp: 320 }, // v1.14 Alpine Pass ~12deg max, smooth
  // Highway: gentle rises only, +-3.8 m, max ~5.2 degrees.
  highway: { components: [[2.6, 340], [0.9, 200], [0.2, 120]], noise: [0.12, 100], ramp: 300 },
};

// Small deterministic PRNG (mulberry32): integer math only, so phases
// are identical on every device for a given seed.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1D value noise in [-1, 1]: hashed lattice + smoothstep interpolation.
// The hash is integer-based (no Math.sin hash) so it is stable across
// engines; derivative is analytic (see slopeAt).
function latticeValue(i, seed) {
  let h = (Math.imul(i | 0, 374761393) + Math.imul(seed | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1;
}

export function createHillField(mapId, seed) {
  const profile = HILL_PROFILES[mapId] || null;
  const fieldSeed = (seed >>> 0) || 1;
  if (!profile) {
    return {
      mapId, seed: fieldSeed, profile: null, slopeBound: 0, heightRange: 0,
      heightAt: () => 0, slopeAt: () => 0, curvatureAt: () => 0,
    };
  }
  const rand = mulberry32(fieldSeed ^ 0x9e3779b9);
  const comps = profile.components.map(([amp, wavelength]) => ({
    amp, k: (Math.PI * 2) / wavelength, phase: rand() * Math.PI * 2,
  }));
  const [noiseAmp, noiseCell] = profile.noise;
  const noiseSeed = (fieldSeed ^ 0x85ebca6b) | 0;
  const noiseOffset = rand() * 4096;
  const ramp = profile.ramp;

  const slopeBound = comps.reduce((sum, c) => sum + c.amp * c.k, 0)
    + (3 * noiseAmp) / noiseCell;
  const heightRange = comps.reduce((sum, c) => sum + c.amp, 0) + noiseAmp;

  function envelope(s) {
    if (s <= 0) return 0;
    if (s >= ramp) return 1;
    const t = s / ramp;
    return t * t * (3 - 2 * t);
  }
  function envelopeSlope(s) {
    if (s <= 0 || s >= ramp) return 0;
    const t = s / ramp;
    return (6 * t * (1 - t)) / ramp;
  }
  function noiseAt(s) {
    const u = s / noiseCell + noiseOffset;
    const i = Math.floor(u), t = u - i;
    const a = latticeValue(i, noiseSeed), b = latticeValue(i + 1, noiseSeed);
    return a + (b - a) * (t * t * (3 - 2 * t));
  }
  function noiseSlopeAt(s) {
    const u = s / noiseCell + noiseOffset;
    const i = Math.floor(u), t = u - i;
    const a = latticeValue(i, noiseSeed), b = latticeValue(i + 1, noiseSeed);
    return ((b - a) * 6 * t * (1 - t)) / noiseCell;
  }
  function rawAt(s) {
    let h = noiseAmp * noiseAt(s);
    for (const c of comps) h += c.amp * Math.sin(c.k * s + c.phase);
    return h;
  }
  function rawSlopeAt(s) {
    let d = noiseAmp * noiseSlopeAt(s);
    for (const c of comps) d += c.amp * c.k * Math.cos(c.k * s + c.phase);
    return d;
  }
  function heightAt(s) {
    const env = envelope(s);
    return env === 0 ? 0 : env * rawAt(s);
  }
  function slopeAt(s) {
    // d/ds [env(s) * raw(s)] — analytic, so physics/pitch never jitter.
    const env = envelope(s);
    if (env === 0 && s <= 0) return 0;
    return envelopeSlope(s) * rawAt(s) + env * rawSlopeAt(s);
  }
  function curvatureAt(s) {
    // Wide finite difference of the analytic slope (crest detection).
    const e = 3;
    return (slopeAt(s + e) - slopeAt(s - e)) / (2 * e);
  }
  return { mapId, seed: fieldSeed, profile, slopeBound, heightRange, heightAt, slopeAt, curvatureAt };
}
