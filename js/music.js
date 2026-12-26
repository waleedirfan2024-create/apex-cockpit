// Apex Cockpit — dynamic music (Phase 6, R-41). Procedural WebAudio only,
// no audio files. One controller, created from initAudio() in main.js.
//
//  - Menu: calm pad arpeggio, C–Am–F–G, one soft note every ~0.55 s.
//  - Driving: the same chords, faster, plus a bass pulse and hat ticks;
//    intensity (0..1, from speed + combo) sets the beat rate and the
//    layer gains, so the music audibly rises with speed and combo.
//  - Ducking: music sources feed a musicLevel node (0.5 = -6 dB) in front
//    of the musicBus; stingers duck it for ~0.7 s, then it restores.
//  - Stingers: kid-friendly procedural sounds (tap/back/success/level-up/
//    error/power-up). Coin/nitro/crash keep their existing main.js sounds.
// Scheduling is lookahead-based on AC.currentTime; tick() runs every frame
// from updateAudio() but only schedules notes when one is due.
const CHORDS = [
  { tones: [261.63, 329.63, 392.00], bass: 130.81 }, // C
  { tones: [220.00, 261.63, 329.63], bass: 110.00 }, // Am
  { tones: [174.61, 220.00, 261.63], bass: 87.31 },  // F
  { tones: [196.00, 246.94, 293.66], bass: 98.00 },  // G
];
const STINGERS = {
  success: [[523.25, 0], [659.25, 0.09], [783.99, 0.18]],
  levelup: [[523.25, 0], [659.25, 0.12], [783.99, 0.24], [1046.50, 0.36]],
};

export function initMusic(AC, musicBus, sfxBus, noiseBuf) {
  if (!AC || !musicBus || !sfxBus) return null;
  const musicLevel = AC.createGain(); musicLevel.gain.value = 1;
  musicLevel.connect(musicBus);
  let mode = 'menu', intensity = 0, transpose = 1, thin = 0; // WD-089 map/weather colour
  let nextNoteAt = 0, chordIdx = 0, stepInChord = 0;
  let duckUntil = 0, duckTimer = null, notesScheduled = 0;

  function note(freq, at, dur, vol, type = 'triangle', bus = musicLevel) {
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    o.connect(g); g.connect(bus);
    o.start(at); o.stop(at + dur + 0.1);
    notesScheduled++;
  }
  function hat(at, vol) {
    if (!noiseBuf || vol <= 0.001) return;
    const src = AC.createBufferSource(); src.buffer = noiseBuf;
    const f = AC.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 4200; // v1.9.1 softer hats
    const g = AC.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.04);
    src.connect(f); f.connect(g); g.connect(musicLevel);
    src.start(at); src.stop(at + 0.06);
  }
  function duck(ms = 700) {
    // -6 dB while a stinger plays, then back up.
    musicLevel.gain.setTargetAtTime(0.5, AC.currentTime, 0.05);
    duckUntil = AC.currentTime + ms / 1000;
    if (duckTimer) clearTimeout(duckTimer);
    duckTimer = setTimeout(() => musicLevel.gain.setTargetAtTime(1.0, AC.currentTime, 0.1), ms);
  }
  function stinger(kind) {
    if (kind === 'tap') { note(660, AC.currentTime, 0.07, 0.10, 'sine', sfxBus); note(880, AC.currentTime + 0.04, 0.06, 0.08, 'sine', sfxBus); return; }
    if (kind === 'back') { note(440, AC.currentTime, 0.08, 0.10, 'sine', sfxBus); note(330, AC.currentTime + 0.05, 0.09, 0.08, 'sine', sfxBus); return; }
    if (kind === 'error') { // soft low buzz, never harsh
      const o = AC.createOscillator(), g = AC.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(140, AC.currentTime); // v1.9.1 soft
      o.frequency.exponentialRampToValueAtTime(90, AC.currentTime + 0.25);
      g.gain.setValueAtTime(0.045, AC.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + 0.28);
      o.connect(g); g.connect(sfxBus); o.start(); o.stop(AC.currentTime + 0.3);
      return;
    }
    if (kind === 'powerup') { // sparkle sweep
      const o = AC.createOscillator(), g = AC.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(600, AC.currentTime);
      o.frequency.exponentialRampToValueAtTime(1500, AC.currentTime + 0.3); // WD-094 no piercing sweep
      g.gain.setValueAtTime(0.09, AC.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + 0.32);
      o.connect(g); g.connect(sfxBus); o.start(); o.stop(AC.currentTime + 0.35);
      duck(700);
      return;
    }
    const seq = STINGERS[kind];
    if (!seq) return;
    duck(900);
    for (const [freq, off] of seq) note(freq, AC.currentTime + off, off === seq[seq.length - 1][1] ? 0.5 : 0.22, 0.15, 'sine', sfxBus);
  }
  // WD-089: each map gets its own key colour; heavy weather thins
  // the arrangement (sparser, softer, no hats).
  const MAP_TRANSPOSE = { city: 1, desert: 0.891, snow: 1.122, forest: 0.944, highway: 1.059, alpine: 1.189 }; // v1.15 alpine = brighter major-third lift
  function setColour(mapId, weatherType, weatherIntensity) {
    transpose = MAP_TRANSPOSE[mapId] || 1;
    thin = (weatherType === 'rain' || weatherType === 'fogbank' || weatherType === 'sandstorm')
      ? Math.min(1, weatherIntensity || 0) : 0;
  }
  function tick(_dt, newMode, newIntensity) {
    mode = newMode; intensity = Math.max(0, Math.min(1, newIntensity));
    if (AC.state !== 'running') return;
    const now = AC.currentTime;
    if (nextNoteAt < now) nextNoteAt = now + 0.05;
    // Lookahead: schedule notes up to 0.25 s ahead.
    while (nextNoteAt < now + 0.25) {
      const chord = CHORDS[chordIdx];
      const tone = chord.tones[stepInChord % chord.tones.length] * transpose;
      const gap = (mode === 'driving' ? 0.45 - 0.17 * intensity : 0.55) * (1 + 0.55 * thin);
      const vol = (mode === 'driving' ? 0.045 + 0.02 * intensity : 0.05) * (1 - 0.35 * thin);
      note(tone, nextNoteAt, 1.1, vol, thin > 0.4 ? 'sine' : 'triangle');
      stepInChord++;
      if (stepInChord % chord.tones.length === 0) chordIdx = (chordIdx + 1) % CHORDS.length;
      if (mode === 'driving') {
        // Bass pulse on each chord change + hat ticks between notes.
        if (stepInChord % chord.tones.length === 1) note(chord.bass * transpose, nextNoteAt, 0.5, (0.035 + 0.05 * intensity) * (1 - 0.3 * thin), 'triangle'); // v1.9.1 soft bass (was sawtooth)
        if (thin < 0.4) hat(nextNoteAt + gap / 2, 0.022 * intensity); // v1.9.1 softer hats
      }
      nextNoteAt += gap;
    }
  }
  function state() {
    return { hasMusic: true, mode, intensity: +intensity.toFixed(2),
      ducked: AC.currentTime < duckUntil, notesScheduled,
      musicBusGain: musicBus.gain ? +musicBus.gain.value.toFixed(3) : null,
      levelGain: +musicLevel.gain.value.toFixed(3) };
  }
  return { tick, duck, stinger, state, setColour };
}
