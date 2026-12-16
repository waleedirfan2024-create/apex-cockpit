// Apex Cockpit v1.12.0 Phase 2 — weather director + hills tests (WD-110).
// Run: node --test tests/weather-hills.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WEATHER_DEFS, MAP_WEATHER_RULES, createWeatherDirector,
} from '../js/weather.js';
import { createHillField } from '../js/hills.js';

const MAPS = ['city', 'desert', 'snow', 'forest', 'highway'];

function sim(mapId, kmh, { mode = 'auto', km = 60, seed = 7 } = {}) {
  const d = createWeatherDirector({ mapId, mode, seed });
  const v = kmh / 3.6, step = 5, dt = step / v;
  let dist = 0, dutyM = 0, firstWarn = null;
  const counts = {};
  while (dist < km * 1000) {
    dist += step;
    d.update(dt, dist, dist / v, { speedKmh: kmh });
    if (d.intensity > 0.05) dutyM += step;
    if (d.justWarned && firstWarn === null) firstWarn = dist;
    if (d.justStarted) counts[d.type] = (counts[d.type] || 0) + 1;
  }
  return { duty: dutyM / (km * 1000), firstWarn, counts };
}

test('weather whitelist exact per map; force refuses off-map', () => {
  assert.deepEqual(MAP_WEATHER_RULES.desert, ['sandstorm', 'heathaze', 'dustdevil']);
  assert.ok(MAP_WEATHER_RULES.snow.includes('snowfall'));
  for (const m of MAPS) {
    const d = createWeatherDirector({ mapId: m, seed: 1 });
    for (const t of Object.keys(WEATHER_DEFS)) {
      const r = d.force(t, 0);
      assert.equal(r.ok, MAP_WEATHER_RULES[m].includes(t), m + '/' + t);
      d.clear();
    }
  }
});

test('duty cycle calmer off-desert; desert sandstorm cadence preserved', () => {
  for (const m of ['snow', 'forest', 'city', 'highway']) {
    assert.ok(sim(m, 100).duty < 0.34, m + ' 100 duty ' + sim(m, 100).duty);
    assert.ok(sim(m, 160).duty < 0.42, m + ' 160 duty ' + sim(m, 160).duty);
  }
  // Sandstorm untouched: same count band as v1.11.0 baseline sim.
  assert.ok(sim('desert', 100).counts.sandstorm >= 12);
  assert.ok(sim('desert', 160).counts.sandstorm >= 16);
});

test('light snow scheduled; calm weather on every map', () => {
  assert.ok((sim('snow', 100).counts.snowfall || 0) >= 2, 'snowfall scheduled');
  for (const m of MAPS) {
    const r = sim(m, 100, { mode: 'calm' });
    assert.ok(r.duty > 0.02, m + ' calm duty ' + r.duty);
    for (const t of Object.keys(r.counts)) {
      assert.ok(!WEATHER_DEFS[t].hazard || WEATHER_DEFS[t].calmGentle, m + ' calm ' + t);
    }
  }
});

test('first gentle weather early off-desert; minors survive at speed', () => {
  for (const m of ['snow', 'forest', 'city', 'highway']) {
    assert.ok(sim(m, 100).firstWarn <= 1100, m + ' first warn ' + sim(m, 100).firstWarn);
  }
  const f = sim('forest', 160).counts;
  assert.ok((f.mist || 0) + (f.fireflies || 0) >= 2, 'forest minors at 160');
  const sn = sim('snow', 160).counts;
  assert.ok((sn.snowfall || 0) + (sn.avalanche || 0) >= 2, 'snow minors at 160');
});

test('arbitration: hazard weather waits for world hazard', () => {
  const d = createWeatherDirector({ mapId: 'forest', seed: 4 });
  let dist = 0, warnedDuring = false;
  while (dist < 20000) {
    dist += 5;
    d.update(5 / 25, dist, dist / 25, { speedKmh: 90, worldHazardActive: true });
    if (d.justWarned && WEATHER_DEFS[d.type].hazard) warnedDuring = true;
  }
  assert.equal(warnedDuring, false);
});

test('warning pauses when stopped (front approaches, not ambush)', () => {
  const d = createWeatherDirector({ mapId: 'city', seed: 2 });
  let dist = 0, guard = 0;
  while (d.phase !== 'warning' && guard++ < 4000) {
    dist += 5; d.update(0.2, dist, dist / 25, { speedKmh: 90 });
  }
  assert.equal(d.phase, 'warning');
  const p0 = d.warningProgress;
  for (let i = 0; i < 10; i++) d.update(0.2, dist, 0, { speedKmh: 0 }); // stopped 2 s
  assert.ok(d.warningProgress <= p0 + 0.01, 'paused while stopped');
  assert.equal(d.phase, 'warning');
});

test('fog floor speed-aware; sandstorm fog exact; easy/calm floors', () => {
  const d = createWeatherDirector({ mapId: 'snow', seed: 1 });
  d.force('fogbank', {});
  for (let i = 0; i < 200 && d.intensity < 0.99; i++) d.update(0.2, 5000 + i * 10, i, { speedKmh: 160 });
  assert.ok(d.fogFarFor(160) >= 200, '160 fog floor ' + d.fogFarFor(160));
  assert.ok(d.fogFarFor(60) < d.fogFarFor(160));
  const ds = createWeatherDirector({ mapId: 'desert', seed: 1 });
  ds.force('sandstorm', {});
  for (let i = 0; i < 200 && ds.intensity < 0.99; i++) ds.update(0.2, 5000 + i * 10, i, { speedKmh: 160 });
  assert.equal(ds.fogFarFor(160), WEATHER_DEFS.sandstorm.fogFar);
  const dc = createWeatherDirector({ mapId: 'city', mode: 'calm', seed: 1 });
  dc.force('fog', {});
  for (let i = 0; i < 200 && dc.intensity < 0.99; i++) dc.update(0.2, 5000 + i * 10, i, { speedKmh: 120 });
  assert.ok(dc.fogFarFor(120) >= 230);
});

test('drying tail and survival bonus', () => {
  const d = createWeatherDirector({ mapId: 'city', seed: 1 });
  let dist = 0, sawBonus = null, dryingAfter = 0;
  for (let i = 0; i < 4000; i++) {
    dist += 8;
    d.update(0.29, dist, i * 0.29, { speedKmh: 100 });
    if (d.justEnded && d.clearedType === 'rain') { sawBonus = d.bonusPending; dryingAfter = d.drying; break; }
  }
  assert.ok(sawBonus >= 5, 'rain bonus ' + sawBonus);
  assert.ok(dryingAfter > 0, 'drying after rain');
  assert.ok(d.effectiveGrip(1) < 1, 'wet grip lingers');
});

test('hills: city flat, slopes bounded, deterministic', () => {
  for (const m of MAPS) {
    const h = createHillField(m, 12345);
    const h2 = createHillField(m, 12345);
    let maxSlope = 0;
    for (let z = 0; z < 20000; z += 7) {
      assert.ok(Number.isFinite(h.heightAt(z)));
      assert.equal(h.heightAt(z), h2.heightAt(z));
      maxSlope = Math.max(maxSlope, Math.abs(h.slopeAt(z)));
    }
    const deg = Math.atan(maxSlope) * 180 / Math.PI;
    assert.ok(deg <= Math.atan(h.slopeBound) * 180 / Math.PI + 0.01, m + ' slope ' + deg);
    if (m === 'city') assert.equal(deg, 0);
    else assert.ok(deg > 3.5, m + ' hills felt ' + deg);
  }
});

test('wild weather is denser off-desert; desert sandstorm cadence unchanged (WD-109)', () => {
  for (const m of ['snow', 'forest', 'city', 'highway']) {
    const auto = sim(m, 100, { mode: 'auto' });
    const wild = sim(m, 100, { mode: 'wild' });
    assert.ok(wild.duty > auto.duty, m + ' wild duty ' + wild.duty + ' > auto ' + auto.duty);
  }
  const desertAuto = sim('desert', 100, { mode: 'auto' });
  const desertWild = sim('desert', 100, { mode: 'wild' });
  assert.equal(desertWild.counts.sandstorm, desertAuto.counts.sandstorm);
  assert.ok(Math.abs(desertWild.duty - desertAuto.duty) < 0.02, 'desert duty unchanged');
});
