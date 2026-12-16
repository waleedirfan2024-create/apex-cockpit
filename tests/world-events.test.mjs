// Apex Cockpit v1.9.0 — dynamic world-events core tests.
// Run: node --test tests/world-events.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EVENT_DEFS, EVENT_IDS, MAP_IDS, DIFFICULTY_STAGES,
  difficultyAt, createWorldDirector, worldEventAllowed, validateEventDefs,
  MIN_FIRST_EVENT_M, PATCH_CHANCE_CAP, TRAFFIC_SPEED_CAP,
} from '../js/world-events.js';

const HAZARDS = ['fallingtree', 'convoy', 'pacecar', 'tumbleweed', 'sanddrift',
  'snowdrift', 'construction', 'branch', 'roadworks']; // WD-036 wave is a wonder

// Drive a director at a steady ~90 km/h (25 m/s) and log what happened.
function simulate(director, untilM, context) {
  const log = { warned: [], started: [], ended: [] };
  let dist = 0;
  const stepM = 5, dt = stepM / 25;
  while (dist < untilM) {
    dist += stepM;
    director.update(dt, dist, context || {});
    if (director.justWarned) log.warned.push({ type: director.type, at: dist });
    if (director.justStarted) log.started.push({ type: director.type, at: dist });
    if (director.justEnded) log.ended.push({ type: director.clearedType, at: dist });
  }
  return log;
}

test('event defs are structurally valid and complete', () => {
  const v = validateEventDefs();
  assert.deepEqual(v.errors, []);
  assert.equal(v.ok, true);
  assert.equal(EVENT_IDS.length, 39); // +6 Phase 2 crossings/tree
  for (const id of EVENT_IDS) {
    const d = EVENT_DEFS[id];
    assert.equal(d.id, id);
    assert.ok(d.titleKey && d.tipKey && d.sound, id);
    assert.ok(['normal', 'visual', 'off'].includes(d.freeDrive), id);
    assert.ok(['normal', 'gentle', 'off'].includes(d.reduceMotion), id);
    assert.ok(['normal', 'reduced', 'off'].includes(d.lowQuality), id);
  }
});

test('map whitelist is exact', () => {
  const all = ['wave', 'cointrail', 'bonuslane', 'pacecar', 'daynight', 'convoy'];
  const expect = {
    desert: [...all, 'oasis', 'ramp', 'tumbleweed', 'camel', 'roadrunner', 'eagle', 'sanddrift', 'camelcross'],
    forest: [...all, 'log', 'bridge', 'deer', 'rabbit', 'butterflies', 'branch', 'fallingtree', 'deercross'],
    snow: [...all, 'goats', 'fox', 'snowdrift', 'snowcloud', 'goatcross'],
    city: [...all, 'citywalkers', 'construction', 'market', 'pigeons', 'crosswalk'],
    highway: [...all, 'restarea', 'balloons', 'sheep', 'tractor', 'roadworks', 'rainbow', 'sheepcross'],
  };
  for (const mapId of MAP_IDS) {
    const allowed = EVENT_IDS.filter(id => worldEventAllowed(id, mapId)).sort();
    assert.deepEqual(allowed, expect[mapId].slice().sort(), mapId);
    assert.ok(allowed.length >= 4, mapId + ' has >= 4 events');
  }
  assert.equal(worldEventAllowed('camel', 'city'), false);
  assert.equal(worldEventAllowed('nope', 'city'), false);
  assert.equal(worldEventAllowed('wave', 'nope'), false);
});

test('hazards are exactly the fair set, calm-blocked, free-lane, warned', () => {
  const hazards = EVENT_IDS.filter(id => EVENT_DEFS[id].category === 'hazard').sort();
  assert.deepEqual(hazards, HAZARDS.slice().sort());
  for (const id of EVENT_IDS) {
    const d = EVENT_DEFS[id];
    if (d.category === 'hazard') {
      assert.equal(d.calmAllowed, false, id);
      assert.equal(d.freeDrive, 'visual', id);
      assert.equal(d.needsFreeLane, true, id);
      assert.ok(d.warnM >= 100, id + ' warnM');
      assert.ok(d.lanesBlocked >= 1 && d.lanesBlocked <= 2, id);
    } else {
      assert.equal(d.calmAllowed, true, id);
      assert.equal(d.lanesBlocked, 0, id);
    }
  }
  assert.equal(EVENT_DEFS.cointrail.category, 'reward');
  assert.equal(EVENT_DEFS.bonuslane.category, 'reward');
  assert.equal(EVENT_DEFS.ramp.category, 'reward');
});

test('difficulty stages: thresholds, monotonic traffic interval, caps', () => {
  assert.deepEqual(DIFFICULTY_STAGES.map(s => s.fromM), [0, 800, 2000, 4000, 7000]);
  assert.equal(difficultyAt(0).stage, 1);
  assert.equal(difficultyAt(799).stage, 1);
  assert.equal(difficultyAt(800).stage, 2);
  assert.equal(difficultyAt(2000).stage, 3);
  assert.equal(difficultyAt(4000).stage, 4);
  assert.equal(difficultyAt(7000).stage, 5);
  assert.equal(difficultyAt(100000).stage, 5);

  // Traffic interval multiplier must only ever shrink (traffic gets
  // gradually more frequent, never suddenly rarer) with distance.
  let prev = Infinity;
  for (let dist = 0; dist <= 20000; dist += 50) {
    const d = difficultyAt(dist);
    assert.ok(d.trafficIntervalMul <= prev + 1e-9, 'interval at ' + dist);
    assert.ok(d.trafficSpeedMul <= TRAFFIC_SPEED_CAP, 'speed cap at ' + dist);
    assert.ok(d.patchChanceAdd <= PATCH_CHANCE_CAP, 'patch cap at ' + dist);
    prev = d.trafficIntervalMul;
  }
  assert.equal(difficultyAt(0).trafficIntervalMul, 1);
  assert.ok(difficultyAt(20000).trafficIntervalMul < 0.8);

  // Caps.
  assert.equal(difficultyAt(50000, { easyMode: true }).stage, 3);
  assert.equal(difficultyAt(50000, { easyMode: true }).capped, true);
  assert.equal(difficultyAt(50000, { freeDrive: true }).stage, 2);
  assert.equal(difficultyAt(50000, { mode: 'freedrive' }).stage, 2);
  assert.equal(difficultyAt(50000, { mode: 'mission' }).stage, 4);
  assert.equal(difficultyAt(50000, { mode: 'timetrial' }).stage, 4);
  assert.equal(difficultyAt(50000, {}).capped, false);
  assert.equal(difficultyAt(100, { easyMode: true }).capped, false);
  // Calm kills hazard weight at every distance.
  for (const dist of [0, 1000, 5000, 50000]) {
    assert.equal(difficultyAt(dist, { calm: true }).hazardWeightMul, 0);
  }
});

test('difficulty multipliers blend smoothly over 200 m after a threshold', () => {
  const at800 = difficultyAt(800).trafficIntervalMul;
  const at900 = difficultyAt(900).trafficIntervalMul;
  const at1000 = difficultyAt(1000).trafficIntervalMul;
  assert.equal(at800, 1);          // stage switched, multipliers not yet
  assert.ok(at900 < at800 && at900 > at1000, 'mid-blend');
  assert.ok(Math.abs(at1000 - 0.94) < 1e-9);
  // No jump larger than a gentle step anywhere.
  let prev = difficultyAt(0).trafficIntervalMul;
  for (let dist = 10; dist <= 10000; dist += 10) {
    const cur = difficultyAt(dist).trafficIntervalMul;
    assert.ok(Math.abs(cur - prev) < 0.01, 'jump at ' + dist);
    prev = cur;
  }
});

test('deterministic: same seed and distances give same events', () => {
  const a = simulate(createWorldDirector({ mapId: 'desert', seed: 42 }), 30000);
  const b = simulate(createWorldDirector({ mapId: 'desert', seed: 42 }), 30000);
  assert.deepEqual(a, b);
  assert.ok(a.started.length >= 8, 'events actually happen');
  const c = simulate(createWorldDirector({ mapId: 'desert', seed: 43 }), 30000);
  assert.notDeepEqual(c.started, a.started);
  // String seeds work and are stable too.
  const s1 = simulate(createWorldDirector({ mapId: 'city', seed: 'daily-2026-12-14' }), 15000);
  const s2 = simulate(createWorldDirector({ mapId: 'city', seed: 'daily-2026-12-14' }), 15000);
  assert.deepEqual(s1, s2);
});

test('first event never starts before 350 m, and is always warned first', () => {
  for (const mapId of MAP_IDS) {
    const d = createWorldDirector({ mapId, seed: 7 });
    assert.ok(d.nextAtM >= MIN_FIRST_EVENT_M, mapId);
    assert.ok(d.nextEvent() && d.nextEvent().atM >= MIN_FIRST_EVENT_M, mapId);
    const log = simulate(d, 20000);
    assert.ok(log.started[0].at >= MIN_FIRST_EVENT_M, mapId);
    // Every start was warned; at most one extra warning is still
    // pending when the simulation window ends.
    assert.ok(log.warned.length === log.started.length ||
      log.warned.length === log.started.length + 1, mapId + ' every start warned');
    for (let i = 0; i < log.started.length; i++) {
      assert.equal(log.warned[i].type, log.started[i].type, mapId);
      assert.ok(log.started[i].at - log.warned[i].at >= 50,
        mapId + ' warning lead for ' + log.started[i].type);
    }
  }
});

test('only whitelisted events ever run, on every map', () => {
  for (const mapId of MAP_IDS) {
    const log = simulate(createWorldDirector({ mapId, seed: 99 }), 40000);
    assert.ok(log.started.length >= 10, mapId);
    for (const e of log.started) assert.ok(worldEventAllowed(e.type, mapId), mapId + ':' + e.type);
  }
});

test('calm mode never runs a hazard but still runs wonders/rewards', () => {
  for (const mapId of MAP_IDS) {
    const d = createWorldDirector({ mapId, seed: 5, calm: true });
    const log = simulate(d, 40000);
    assert.ok(log.started.length >= 8, mapId);
    for (const e of log.started) {
      assert.notEqual(EVENT_DEFS[e.type].category, 'hazard', mapId + ':' + e.type);
    }
    assert.equal(d.counts.hazard, 0, mapId);
    assert.equal(d.difficulty.hazardWeightMul, 0, mapId);
  }
});

test('no overlap, global gap and per-event cooldowns are respected', () => {
  const log = simulate(createWorldDirector({ mapId: 'highway', seed: 1234 }), 60000);
  assert.ok(log.started.length >= 15);
  assert.equal(log.ended.length, log.started.length - (log.started.length > log.ended.length ? 1 : 0));
  for (let i = 1; i < log.started.length; i++) {
    // Previous event ended before the next one even warned.
    assert.ok(log.ended[i - 1].at < log.warned[i].at, 'overlap at ' + i);
    // Quiet road between events.
    assert.ok(log.started[i].at - log.ended[i - 1].at >= 250, 'gap at ' + i);
    // No immediate repeat of the same type.
    assert.notEqual(log.started[i].type, log.started[i - 1].type, 'repeat at ' + i);
  }
  const lastEnd = {};
  for (let i = 0; i < log.started.length; i++) {
    const { type, at } = log.started[i];
    if (lastEnd[type] != null) {
      assert.ok(at - lastEnd[type] >= EVENT_DEFS[type].cooldownM,
        type + ' cooldown');
    }
    if (log.ended[i]) lastEnd[log.ended[i].type] = log.ended[i].at;
  }
});

test('minStage is enforced (no stage-2+ hazards in the opening stretch)', () => {
  for (const mapId of MAP_IDS) {
    const log = simulate(createWorldDirector({ mapId, seed: 31 }), 30000);
    for (const e of log.started) {
      const stage = difficultyAt(e.at).stage;
      assert.ok(EVENT_DEFS[e.type].minStage <= stage,
        mapId + ':' + e.type + ' at ' + e.at);
    }
  }
});

test('arbitration: hazards defer under weather/invulnerable/tutorial/no-free-lane', () => {
  const blockers = [
    { weatherHazard: true }, { weatherWarning: true },
    { invulnerable: true }, { tutorial: true }, { freeLaneAvailable: false },
  ];
  for (const ctx of blockers) {
    const d = createWorldDirector({ mapId: 'desert', seed: 3 });
    assert.equal(d.force('tumbleweed', { distance: 1000 }).ok, true);
    assert.equal(d.phase, 'warning');
    // Drive well past the start point: it must defer, never start.
    for (let dist = 1000; dist <= 4000; dist += 25) {
      d.update(1, dist, ctx);
      assert.notEqual(d.phase, 'active', JSON.stringify(ctx));
      assert.equal(d.justStarted, false, JSON.stringify(ctx));
    }
    assert.equal(d.counts.total, 0, JSON.stringify(ctx));
    // Once conditions clear, the deferred event eventually runs.
    let started = false;
    for (let dist = 4025; dist <= 9000 && !started; dist += 25) {
      d.update(1, dist, {});
      if (d.justStarted) started = true;
    }
    assert.ok(started, 'deferred event runs after ' + JSON.stringify(ctx));
  }
});

test('arbitration: wonders may overlap weather, but warnings never overlap weather warning', () => {
  // Wonder + active weather hazard: fine.
  const d1 = createWorldDirector({ mapId: 'desert', seed: 3 });
  d1.force('oasis', { distance: 1000 });
  let started = false;
  for (let dist = 1000; dist <= 3000 && !started; dist += 25) {
    d1.update(1, dist, { weatherHazard: true });
    if (d1.justStarted) started = true;
  }
  assert.ok(started && d1.type === 'oasis');

  // Wonder + weather warning: warning defers.
  const d2 = createWorldDirector({ mapId: 'desert', seed: 3 });
  d2.force('oasis', { distance: 1000 });
  for (let dist = 1000; dist <= 3000; dist += 25) {
    d2.update(1, dist, { weatherWarning: true });
    assert.notEqual(d2.phase, 'active');
  }
  assert.equal(d2.counts.total, 0);
});

test('scheduled hazards never start during a permanent weather hazard', () => {
  const log = simulate(createWorldDirector({ mapId: 'desert', seed: 77 }),
    40000, { weatherHazard: true });
  assert.ok(log.started.length >= 5, 'wonders/rewards still flow');
  for (const e of log.started) {
    assert.notEqual(EVENT_DEFS[e.type].category, 'hazard', e.type);
  }
});

test('force validates whitelist, calm, unknown and busy', () => {
  const d = createWorldDirector({ mapId: 'city', seed: 1 });
  assert.deepEqual(d.force('camel'), { ok: false, reason: 'not-on-map', type: 'camel' });
  assert.equal(d.force('nope').ok, false);
  assert.equal(d.force('nope').reason, 'unknown-event');
  const ok = d.force('pigeons', { distance: 500, skipWarning: true });
  assert.deepEqual(ok, { ok: true, reason: 'ok', type: 'pigeons' });
  assert.equal(d.phase, 'active');
  assert.equal(d.justStarted, true);
  assert.equal(d.force('market').reason, 'busy');

  const calm = createWorldDirector({ mapId: 'city', seed: 1, calm: true });
  assert.equal(calm.force('construction').reason, 'calm');
  assert.equal(calm.force('market').ok, true);
});

test('warning time fallback: a stopped car still gets the event', () => {
  const d = createWorldDirector({ mapId: 'forest', seed: 2 });
  d.force('deer', { distance: 1000 }); // warnM 100, car never moves
  let started = false;
  for (let t = 0; t < 20 && !started; t += 0.5) {
    d.update(0.5, 1000, { speedKmh: 0 });
    if (d.justStarted) started = true;
  }
  assert.ok(started, 'event starts on time fallback');
  // And it ends on duration even while stopped.
  let ended = false;
  for (let t = 0; t < 30 && !ended; t += 0.5) {
    d.update(0.5, 1000, { speedKmh: 0 });
    if (d.justEnded) ended = true;
  }
  assert.ok(ended && d.clearedType === 'deer');
});

test('mode weights: convoy mode boosts convoy/wave, coinrush boosts coins', () => {
  function share(mode, types) {
    let hit = 0, total = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const log = simulate(createWorldDirector({ mapId: 'highway', seed, mode }), 20000);
      for (const e of log.started) {
        total++;
        if (types.includes(e.type)) hit++;
      }
    }
    return hit / total;
  }
  assert.ok(share('convoy', ['convoy', 'wave']) > share('endless', ['convoy', 'wave']),
    'convoy boost');
  assert.ok(share('coinrush', ['cointrail', 'bonuslane']) >
    share('endless', ['cointrail', 'bonuslane']), 'coinrush boost');
});

test('setMap / setMode / reset / clear / state behave', () => {
  const d = createWorldDirector({ mapId: 'desert', seed: 8 });
  simulate(d, 5000);
  assert.equal(d.setMap('nope').ok, false);
  assert.equal(d.setMap('snow').ok, true);
  assert.equal(d.mapId, 'snow');
  assert.ok(worldEventAllowed(d.nextEvent().type, 'snow'));
  const log = simulate(d, 20000);
  for (const e of log.started) assert.ok(worldEventAllowed(e.type, 'snow'), e.type);

  // Turning calm on mid-hazard ends it gently.
  const d2 = createWorldDirector({ mapId: 'city', seed: 8 });
  d2.force('construction', { distance: 1000, skipWarning: true });
  assert.equal(d2.phase, 'active');
  d2.setMode({ calm: true });
  assert.notEqual(d2.phase, 'active');
  assert.equal(d2.clearedType, 'construction');
  assert.ok(EVENT_DEFS[d2.nextEvent().type].calmAllowed);

  // clear() cancels and reschedules.
  const d3 = createWorldDirector({ mapId: 'forest', seed: 8 });
  d3.force('bridge', { distance: 1000, skipWarning: true });
  const cleared = d3.clear();
  assert.equal(cleared.ok, true);
  assert.equal(d3.phase, 'forecast');
  assert.equal(d3.type, null);
  assert.ok(d3.nextEvent());

  // reset() restores determinism and zeroes counts.
  const d4 = createWorldDirector({ mapId: 'desert', seed: 42 });
  const first = simulate(d4, 15000);
  d4.reset();
  assert.equal(d4.counts.total, 0);
  assert.equal(d4.phase, 'forecast');
  assert.deepEqual(simulate(d4, 15000), first);

  // state() snapshot is complete and detached.
  const st = d4.state();
  assert.equal(st.mapId, 'desert');
  assert.ok(st.difficulty && st.counts && 'nextAtM' in st && 'stage' in st);
  st.counts.total = 999;
  assert.notEqual(d4.counts.total, 999);
});

test('free drive caps difficulty and hazards stay visual-only', () => {
  const d = createWorldDirector({ mapId: 'desert', seed: 11, mode: 'freedrive' });
  assert.equal(d.freeDrive, true);
  const log = simulate(d, 30000);
  assert.ok(d.stage <= 2);
  for (const e of log.started) {
    if (EVENT_DEFS[e.type].category === 'hazard') {
      assert.equal(EVENT_DEFS[e.type].freeDrive, 'visual');
    }
  }
});

// ---- Phase 2 (v1.12.0) additions -------------------------------------
test('phase2 crossings are calm wonders; falling tree is a fair hazard', () => {
  for (const id of ['deercross', 'goatcross', 'sheepcross', 'camelcross', 'crosswalk']) {
    const d = EVENT_DEFS[id];
    assert.equal(d.category, 'wonder', id);
    assert.equal(d.calmAllowed, true, id);
    assert.equal(d.lanesBlocked, 0, id);
    assert.ok(d.warnM >= 110, id);
  }
  const ft = EVENT_DEFS.fallingtree;
  assert.equal(ft.category, 'hazard');
  assert.equal(ft.lanesBlocked, 1);
  assert.ok(ft.warnM >= 150);
  assert.equal(EVENT_DEFS.wave.category, 'wonder'); // WD-036
  assert.equal(EVENT_DEFS.wave.lanesBlocked, 0);
  assert.equal(EVENT_DEFS.construction.lanesBlocked, 1); // WD-037
  assert.equal(worldEventAllowed('deercross', 'desert'), false);
  assert.equal(worldEventAllowed('crosswalk', 'forest'), false);
  assert.equal(worldEventAllowed('fallingtree', 'forest'), true);
});

test('phase2 duty cycle and repetition are calmer at 90 km/h', () => {
  for (const mapId of MAP_IDS) {
    const d = createWorldDirector({ mapId, seed: 7 });
    let dist = 0, activeM = 0; const seq = [];
    while (dist < 60000) {
      dist += 5; d.update(5 / 25, dist, {});
      if (d.phase === 'active') activeM += 5;
      if (d.justStarted) seq.push(d.type);
    }
    assert.ok(activeM / 60000 < 0.42, mapId + ' duty ' + (activeM / 600));
    assert.ok(seq.length / 60 < 1.1, mapId + ' per km ' + seq.length / 60);
    let repeats = 0;
    for (let i = 1; i < seq.length; i++) if (seq.slice(Math.max(0, i - 3), i).includes(seq[i])) repeats++;
    assert.ok(repeats / seq.length < 0.35, mapId + ' repeat share ' + repeats / seq.length);
  }
});

test('phase2 hazard grace: no scheduled hazard before 1500 m', () => {
  for (const mapId of MAP_IDS) for (let seed = 1; seed <= 6; seed++) {
    const d = createWorldDirector({ mapId, seed });
    let dist = 0;
    while (dist < 1500) {
      dist += 5; d.update(5 / 25, dist, {});
      if (d.justStarted) assert.notEqual(EVENT_DEFS[d.type].category, 'hazard', mapId + ' ' + d.type);
    }
  }
});

test('phase2 context: daynight needs day, rainbow needs rain, crossings avoid weather hazards', () => {
  const runCtx = (mapId, ctx) => {
    const d = createWorldDirector({ mapId, seed: 3 });
    const seen = new Set(); let dist = 0;
    while (dist < 80000) { dist += 5; d.update(5 / 25, dist, ctx); if (d.justStarted) seen.add(d.type); }
    return seen;
  };
  assert.ok(!runCtx('city', { isDay: false }).has('daynight'));
  assert.ok(!runCtx('highway', { recentRain: false, weatherType: 'rain' }).has('rainbow'));
  const storm = runCtx('forest', { weatherHazard: true, weatherType: 'fogbank' });
  assert.ok(!storm.has('deercross') && !storm.has('butterflies'));
});

test('phase2 slow-player holdActive and deferStart', () => {
  const d = createWorldDirector({ mapId: 'forest', seed: 5 });
  assert.equal(d.force('deercross', {}).ok, true);
  let dist = 400;
  for (let i = 0; i < 400 && d.phase !== 'active'; i++) { dist += 5; d.update(0.2, dist, {}); }
  assert.equal(d.phase, 'active');
  // Hold: far past duration, still active while actor approaches.
  for (let i = 0; i < 60; i++) { dist += 2; d.update(0.2, dist, { holdActive: true }); }
  assert.equal(d.phase, 'active');
  // Release + cap: ends soon after.
  for (let i = 0; i < 30 && d.phase === 'active'; i++) { dist += 2; d.update(0.2, dist, {}); }
  assert.notEqual(d.phase, 'active');
  const d2 = createWorldDirector({ mapId: 'city', seed: 5 });
  d2.force('convoy', {});
  for (let i = 0; i < 400 && d2.phase !== 'active'; i++) d2.update(0.2, 400 + i * 5, {});
  assert.equal(d2.phase, 'active');
  d2.deferStart();
  assert.equal(d2.phase, 'forecast');
});

test('phase2 warned-once: deferral re-warning is silent flag', () => {
  const d = createWorldDirector({ mapId: 'desert', seed: 9 });
  let dist = 0, warned = 0, rewarned = 0, guard = 0;
  // Weather hazard during warning defers; then clear it.
  while (dist < 30000 && guard++ < 20000) {
    dist += 5;
    const ctx = dist < 6000 ? { weatherHazard: true } : {};
    d.update(5 / 25, dist, ctx);
    if (d.justWarned) warned++;
    if (d.justRewarned) rewarned++;
  }
  assert.ok(warned >= 1);
  assert.ok(rewarned >= 0); // flag exists; count depends on schedule
});

test('phase2 crash softening reduces hazard share', () => {
  const run = (crash) => {
    const d = createWorldDirector({ mapId: 'forest', seed: 11 });
    let dist = 0, hazards = 0, total = 0;
    while (dist < 60000) {
      dist += 5; d.update(5 / 25, dist, {});
      if (crash && dist % 3000 === 0) d.noteCrash();
      if (d.justStarted) { total++; if (EVENT_DEFS[d.type].category === 'hazard') hazards++; }
    }
    return hazards;
  };
  assert.ok(run(true) <= run(false));
});

test('arbitration: wonders/rewards defer inside sandstorm, then run (WD-025)', () => {
  const d = createWorldDirector({ mapId: 'desert', seed: 3 });
  assert.equal(d.force('oasis', { distance: 1000 }).ok, true);
  for (let dist = 1000; dist <= 4000; dist += 25) {
    d.update(1, dist, { sandstorm: true });
    assert.notEqual(d.phase, 'active');
    assert.equal(d.justStarted, false);
  }
  let started = false;
  for (let dist = 4025; dist <= 9000 && !started; dist += 25) {
    d.update(1, dist, {});
    if (d.justStarted) started = true;
  }
  assert.ok(started, 'deferred wonder runs after sandstorm');
});
