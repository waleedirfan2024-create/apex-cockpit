// Apex Cockpit — map data (Phase 3: moved out of main.js into data/maps.js).
// The five environments. Grip lives in SURFACE_GRIP in main.js (keyed by
// road/surface kind) — see the comment inside the MAPS table below.
// ---------- MAPS (Phase 2) ----------
// Each map is a proper 3D environment: its own sky/fog/sun, terrain with
// real height variation beside the road, road surface + grip, scenery,
// particles and distant landmarks. All five are unlocked from the start
// (no map paywall — see DECISION in PROGRESS.md / map select screen).
// v1.8 Phase 1 lighting foundation: exposure/sun/hemi/fill/fog retuned per
// map (rich but not blown out; city road lifted out of near-black, desert/
// snow wash pulled back). `fill` = shadowless opposite-side fill intensity.
// Fog far trimmed slightly for atmospheric perspective — weather-director
// fog lerps and the >=70 m fairness floor are untouched (main.js).
// Grip: the live table is SURFACE_GRIP below (keyed by road/surface kind
// — asphalt, desertroad, snowroad, forestroad, sand, ice, dirt); it is the
// single source of truth, read by currentSurface(). (An earlier per-map
// surfaceGrip field was dead config — never read — and is deleted, so the
// two tables can never drift apart again.)
// loose: {kind, grip, chance} — some segments are covered in a loose
// surface (sand / ice / dirt) where the car's offroad stat matters:
// effective loose grip = grip + (1-grip) * offroad * 0.5, so the Land
// Cruiser (offroad 1.00) really is better off-road than the Pocket Rocket (0.55).
export const MAPS = [
  { id: 'city', name: 'Sunset City', tagline: 'SUNSET CITY · ENDLESS DRIVE',
    desc: 'Sunset streets — neon, palms and art-deco shops.',
    difficulty: 'Easy', loose: null, weather: 'Sunset · Showers & fog', road: 'Asphalt', roadGrip: 1.0,
    // v1.11: Vice-City dusk kept, neon saturation pulled back — violet
    // zenith, mauve mid, amber horizon; fog matches the horizon melt.
    sky: { top: 0x2c2456, mid: 0xb06a8c, hor: 0xf59a52, glow: 0xff8f4d },
    fog: { color: 0xcf9a90, near: 55, far: 350 }, sun: { color: 0xffa668, intensity: 2.35, dir: [-0.30, 0.17, -1] },
    hemi: { sky: 0x7d6fb4, ground: 0x453040, intensity: 0.8 }, exposure: 1.12, fill: 0.38,
    terrain: { color: 0x2b1d33, amp: 0 }, ground: 0x2b1d33, particles: 'dust' }, // WD-070 faint city dust
  { id: 'desert', name: 'Desert Dunes', tagline: 'DESERT DUNES · ENDLESS DRIVE',
    desc: 'Sun-baked dunes, mesas and cacti — sand blows across the road.',
    difficulty: 'Medium', loose: { kind: 'sand', grip: 0.65, chance: 0.35 }, weather: 'Hot · Blowing dust', road: 'Desert road', roadGrip: 0.9,
    sky: { top: 0x1f5fae, mid: 0x7fb2e2, hor: 0xf7d79a, glow: 0xffe2a0 }, // v1.10: deeper azure zenith, warm horizon
    fog: { color: 0xe6c48c, near: 72, far: 460 }, sun: { color: 0xfff0c0, intensity: 2.7, dir: [-0.45, 0.55, -0.6] },
    hemi: { sky: 0xbfe3ff, ground: 0xc98d4e, intensity: 0.66 }, exposure: 1.0, fill: 0.3,
    // Phase E (redesign): taller dune swells (terrainHeight shapes long wind-blown ridges).
    // Redesign Phase E: fog far 380 -> 500 so the mesa landmarks keep their
    // strata colour instead of washing to pale trapezoids at 300+ m.
    terrain: { color: 0xd9a86c, amp: 4.1 }, ground: 0xc98d4e, particles: 'dust' },
  { id: 'snow', name: 'Snow Peaks', tagline: 'SNOW PEAKS · ENDLESS DRIVE',
    desc: 'Frozen mountain road — snowbanks, pines and treacherous ice.',
    difficulty: 'Hard', loose: { kind: 'ice', grip: 0.4, chance: 0.4 }, weather: 'Cold · Snow & fogbanks', road: 'Snow road', roadGrip: 0.85,
    // Phase 4 snow fix: cold blue sky (no warm/pink glow), cooler + darker fog
    // so the mountains keep their shading instead of washing to white, lower
    // exposure so the foreground snow stops blowing out, terrain a touch
    // less pure-white so road / banks / trees stay readable.
    sky: { top: 0x2c4f78, mid: 0x6d92b8, hor: 0xcfe0ef, glow: 0xe2eef8 }, // v1.11: daytime alpine blue, peaks still read against it
    fog: { color: 0x93aec6, near: 66, far: 440 }, sun: { color: 0xdfeaff, intensity: 2.3, dir: [0.35, 0.5, -0.75] },
    hemi: { sky: 0xcfe0ff, ground: 0x7e8c9e, intensity: 0.62 }, exposure: 0.92, fill: 0.34,
    // Redesign Phase E: fog far 360 -> 480 so the ridge peaks keep their
    // rock shading instead of haze-flattening to white triangles.
    terrain: { color: 0xc7d6e4, amp: 15 }, ground: 0xc7d6e4, particles: 'snow' },
  { id: 'forest', name: 'Forest Trail', tagline: 'FOREST TRAIL · ENDLESS DRIVE',
    desc: 'Dense pines, ferns and fallen leaves on a winding dirt road.',
    difficulty: 'Medium', loose: { kind: 'dirt', grip: 0.72, chance: 0.3 }, weather: 'Mild · Rain & mist', road: 'Forest road', roadGrip: 0.95,
    // Phase E: sky/hemi desaturated a touch toward blue-green so the white
    // Pocket Rocket reads whiter under the canopy instead of mint (bug 17 residual).
    // Audit C12 (round 2): round 1 only moved roof G-B +28.5 -> +23.4 —
    // still far from the +/-10 target. The remaining cast is warm-yellow
    // as much as green (R-B was +29 too): the warm sun 0xffe8b0 itself
    // carries G-B +56 in its colour, and the sky/env were still green.
    // So the light goes further toward neutral: sun cooled to 0xfff3dd,
    // sky mid to near-grey-green 0xa6aea6, hemi ground to neutral grey
    // 0x5a5a55, hemi sky 0xdfe3df, fog 0xb9c0b9, env ground 0x565a50.
    // Trees/terrain keep their green albedo (terrain 0x4a7a35, frond
    // textures untouched) — only the light on the car goes neutral.
    sky: { top: 0x1e4a66, mid: 0x7d9cae, hor: 0xdfe4c0, glow: 0xf2dc96 }, // v1.12 VS-097 bluer, less mint // v1.11: natural blue-green canopy sky, warm clearing glow (neutral hemi below keeps white paint true)
    fog: { color: 0x8aa48e, near: 52, far: 320 }, sun: { color: 0xfff3dd, intensity: 2.4, dir: [-0.2, 0.6, -0.75] },
    // FIX GROUP 5 (F4): the white Pocket Rocket's rear bumper still read G-B +11.1
    // (near-neutral paint metric; roof +9.8 / tailgate +9.5 were already in
    // the +/-10 target, and the bright-paint metric was +6.9). The bumper is
    // the most shaded panel — it is lit mainly by upward ground bounce, and
    // hemi ground 0x5a5a55 still carried G-B +5. Neutralising it to
    // 0x5a5a5a (same luminance) takes the green out of that bounce only;
    // sun, sky, fog, env and terrain are untouched (C12 balance preserved).
    hemi: { sky: 0xdfe3df, ground: 0x5a5a5a, intensity: 0.6 }, exposure: 1.04, fill: 0.32, // v1.11: sun modelling over flat wash
    // Phase E: stronger rolling terrain (clearings + undulation read at speed).
    // Redesign Phase E: fog far 260 -> 340 so the treeline ridges keep
    // their green instead of washing to grey domes.
    terrain: { color: 0x43702f, amp: 9 }, ground: 0x5a5a5a, particles: 'leaves' }, // Phase A (A6d): ground 0x565a50 -> neutral 0x5a5a5a — the env-map ground disc (map.ground) was the green bounce onto white paint; terrain green is untouched
  { id: 'highway', name: 'Highway Hills', tagline: 'HIGHWAY HILLS · ENDLESS DRIVE',
    desc: 'Open multi-lane highway through rolling green hills and farms.',
    difficulty: 'Easy', loose: null, weather: 'Clear · Rain fronts', road: 'Asphalt', roadGrip: 1.0,
    sky: { top: 0x2264b4, mid: 0x7ab8e8, hor: 0xf7e8bc, glow: 0xfff0c0 }, // v1.11: clear motorway blue, slightly desaturated
    fog: { color: 0xa8c6de, near: 74, far: 450 }, sun: { color: 0xfff2d0, intensity: 2.6, dir: [-0.35, 0.6, -0.65] },
    hemi: { sky: 0xcfe8ff, ground: 0x5a7a3a, intensity: 0.66 }, exposure: 1.02, fill: 0.3,
    // Phase E: taller rolling hills so the skyline is never a flat plane.
    // Redesign Phase E: amp 2.8 -> 3.2 for more elevation read at speed.
    terrain: { color: 0x528236, amp: 3.5 }, ground: 0x47742c, particles: 'leaves' }, // WD-070 highway seeds/leaves
  { id: 'alpine', name: 'Alpine Pass', tagline: 'ALPINE PASS · MOUNTAIN DRIVE',
    desc: 'Hairpins, cliffs, guard rails and towering snowy peaks.',
    difficulty: 'Hard', loose: { kind: 'ice', grip: 0.4, chance: 0.3 }, weather: 'Cold · Snow & fog', road: 'Mountain road', roadGrip: 0.88,
    sky: { top: 0x1d4e89, mid: 0x6fa8d8, hor: 0xdcecf8, glow: 0xffffff },
    fog: { color: 0xa8c2da, near: 70, far: 520 }, sun: { color: 0xfff4e0, intensity: 2.6, dir: [0.4, 0.55, -0.7] },
    hemi: { sky: 0xd8ecff, ground: 0x6a7a8a, intensity: 0.66 }, exposure: 1.0, fill: 0.36,
    terrain: { color: 0x7d94a8, amp: 22 }, ground: 0x7e96ac, particles: 'snow' },
];
export function mapById(id) { return MAPS.find(m => m.id === id) || MAPS[0]; }
