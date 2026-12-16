// Apex Cockpit — effects (Phase 6, R-43): particle systems, extracted from main.js.
// Two pools, no DOM, no game state — main.js owns when they run:
//  - ambient: 700-point snow/dust/leaves drift, one shared pool (was inline in main.js).
//  - burst: 300-point pop pool for coin/power-up pickups, velocity + life + per-particle colour.
// Both use a canvas radial glow texture made here, so this module is self-contained.
import * as THREE from 'three';
import { rnd } from './utils.js';

function makeGlowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); return t;
}

const AMBIENT_N = 700;
const BURST_N = 300;
const ROOST_N = 420; // v1.11 P5 tyre spray / dust / snow roost / drift smoke
let glowTex = null;
let ambient = null; // { points, pos, seed }
let burst = null;   // { points, pos, col, vel, life }
let roost = null;   // { points, pos, col, size, alpha, vel, life, ... }
let particlesEnabled = true; // WD-079 master gate (Settings > Particles OFF)
// WD-079: one gate for every pool — burst/roost emission stops and
// live points park immediately, so OFF really means off.
export function setParticlesEnabled(v) {
  particlesEnabled = !!v;
  if (particlesEnabled) return;
  if (ambient) ambient.points.visible = false;
  if (burst) { burst.life.fill(0); burst.alive = 0; for (let i = 0; i < BURST_N; i++) burst.pos[i * 3 + 1] = -100; burst.geo.attributes.position.needsUpdate = true; }
  if (roost) { roost.life.fill(0); roost.alpha.fill(0); for (let i = 0; i < ROOST_N; i++) roost.pos[i * 3 + 1] = -100; roost.geo.attributes.position.needsUpdate = true; roost.geo.attributes.aAlpha.needsUpdate = true; }
}
export function particlesOn() { return particlesEnabled; }

export function initEffects(scene) {
  glowTex = makeGlowTex();
  // --- ambient drift pool ---
  const aPos = new Float32Array(AMBIENT_N * 3);
  const aSeed = new Float32Array(AMBIENT_N);
  for (let i = 0; i < AMBIENT_N; i++) {
    aPos[i * 3] = rnd(-70, 70);
    aPos[i * 3 + 1] = rnd(0, 26);
    aPos[i * 3 + 2] = rnd(-180, -14); // v1.9.1: never near/behind the camera (was -180..40: points at the lens rendered as huge blurry blobs)
    aSeed[i] = rnd(0, 100);
  }
  const aGeo = new THREE.BufferGeometry();
  aGeo.setAttribute('position', new THREE.BufferAttribute(aPos, 3));
  const aMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.4, map: glowTex, transparent: true, opacity: 0.75, depthWrite: false, alphaTest: 0.05 }); // v1.8: softer ambient points
  const aPoints = new THREE.Points(aGeo, aMat);
  aPoints.visible = false; aPoints.frustumCulled = false;
  scene.add(aPoints);
  ambient = { points: aPoints, pos: aPos, seed: aSeed, geo: aGeo };
  // --- burst pop pool (all parked far below the road until spawned) ---
  const bPos = new Float32Array(BURST_N * 3);
  const bCol = new Float32Array(BURST_N * 3);
  const bVel = new Float32Array(BURST_N * 3);
  const bLife = new Float32Array(BURST_N);
  for (let i = 0; i < BURST_N; i++) { bPos[i * 3 + 1] = -100; }
  const bGeo = new THREE.BufferGeometry();
  bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
  bGeo.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
  const bMat = new THREE.PointsMaterial({ size: 0.36, /* v1.9.1: 0.55 at the rear tyres filled the chase view with blurry orbs */ map: glowTex, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
  const bPoints = new THREE.Points(bGeo, bMat);
  bPoints.frustumCulled = false;
  scene.add(bPoints);
  burst = { points: bPoints, pos: bPos, col: bCol, vel: bVel, life: bLife, geo: bGeo, grav: new Float32Array(BURST_N).fill(7), alive: 0 };
  // --- roost pool (v1.11 P5): surface spray thrown from the tyres.
  // One shader Points draw call, normal blending (dust/spray are not
  // light), per-particle size + alpha so puffs grow and fade like real
  // roost instead of the burst pool's additive glow orbs. Particles
  // scroll with the treadmill (dz) and die before the camera plane —
  // the v1.9.1 lesson: nothing may hang in front of the lens.
  const rPos = new Float32Array(ROOST_N * 3);
  const rCol = new Float32Array(ROOST_N * 3);
  const rSize = new Float32Array(ROOST_N);
  const rAlpha = new Float32Array(ROOST_N);
  for (let i = 0; i < ROOST_N; i++) rPos[i * 3 + 1] = -100;
  const rGeo = new THREE.BufferGeometry();
  rGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
  rGeo.setAttribute('aColor', new THREE.BufferAttribute(rCol, 3));
  rGeo.setAttribute('aSize', new THREE.BufferAttribute(rSize, 1));
  rGeo.setAttribute('aAlpha', new THREE.BufferAttribute(rAlpha, 1));
  const rMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { map: { value: glowTex } },
    vertexShader: `attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
      varying vec3 vC; varying float vA;
      void main(){ vC = aColor; vA = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * 260.0 / max(1.0, -mv.z), 1.0, 56.0);
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D map; varying vec3 vC; varying float vA;
      void main(){ float a = texture2D(map, gl_PointCoord).a * vA;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vC, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const rPoints = new THREE.Points(rGeo, rMat);
  rPoints.frustumCulled = false;
  rPoints.renderOrder = 3;
  scene.add(rPoints);
  roost = { points: rPoints, pos: rPos, col: rCol, size: rSize, alpha: rAlpha,
    vel: new Float32Array(ROOST_N * 3), life: new Float32Array(ROOST_N),
    maxLife: new Float32Array(ROOST_N), baseAlpha: new Float32Array(ROOST_N),
    baseSize: new Float32Array(ROOST_N), grow: new Float32Array(ROOST_N),
    grav: new Float32Array(ROOST_N), drag: new Float32Array(ROOST_N),
    floorY: new Float32Array(ROOST_N), head: 0, geo: rGeo };
}

// Ambient drift density (Phase D): the particle setting scales how many
// of the 700 ambient points are drawn (low = 40%), off hides them.
export function setAmbientDensity(frac) {
  if (!ambient) return;
  // v1.8 Phase 7: remember the drawn count so updateEffects only
  // simulates drawn points (Low draws 35% but used to update 100%).
  ambient.drawn = Math.floor(AMBIENT_N * Math.max(0, Math.min(1, frac)));
  ambient.geo.setDrawRange(0, ambient.drawn);
}
export function setAmbientVisible(v) { if (ambient) ambient.points.visible = !!v; }
// v1.7.0 Task C: ambient drift (snow/dust/leaves) rides at road height
// so particles never fall through a hill crest or hover over a dip.
export function setAmbientBaseY(y) { if (ambient) ambient.points.position.y = y; }
export function ambientVisible() { return ambient ? ambient.points.visible : false; }

// Per-map ambient look (snow white / dust tan / leaves gold) — set from setMap().
export function setAmbientStyle(color, size, opacity = 0.75) {
  if (!ambient) return;
  ambient.points.material.color.set(color);
  ambient.points.material.size = size;
  ambient.points.material.opacity = opacity; // v1.8: dust sits fainter than snow
}

// Ambient drift (moved verbatim from main.js updateParticles): kind is the
// map's particle kind ('snow' | 'dust' | leaves). time is G.time.
export function updateEffects(dt, kind, time, dz = 0) { // dz = treadmill scroll this frame (v1.9.1)
  if (ambient && ambient.points.visible) {
    const p = ambient.pos, s = ambient.seed;
    const n = ambient.drawn === undefined ? AMBIENT_N : ambient.drawn;
    for (let i = 0; i < n; i++) {
      let x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
      const sd = s[i];
      if (kind === 'snow') { y -= (1.4 + (sd % 1)) * dt; x += Math.sin(time * 0.8 + sd) * dt * 0.8; }
      else if (kind === 'dust') { x += (4 + (sd % 3)) * dt; y += Math.sin(time + sd) * dt * 0.3; if (y < 0.2) y = 0.2; }
      else { y -= (0.7 + (sd % 0.8)) * dt; x += Math.sin(time * 1.4 + sd) * dt * 1.2; } // leaves
      if (y < 0) y = rnd(18, 26);
      if (x > 75) x = -75; if (x < -75) x = 75;
      z += dz * 0.94; // v1.9.1: drift streams past like the world (slight parallax)
      if (z > -14) z -= 166; // recycle far ahead, never at the lens
      p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
    }
    // WD-078: upload only the drawn subset, not the whole buffer.
    const attr = ambient.geo.attributes.position;
    if (attr.updateRanges) { attr.clearUpdateRanges(); attr.addUpdateRange(0, n * 3); }
    attr.needsUpdate = true;
  }
  if (burst && burst.alive > 0) { // WD-078: dead pool costs nothing
    let any = false;
    for (let i = 0; i < BURST_N; i++) {
      if (burst.life[i] <= 0) continue;
      any = true;
      burst.life[i] -= dt;
      if (burst.life[i] <= 0) { burst.pos[i * 3 + 1] = -100; burst.alive--; continue; }
      burst.vel[i * 3 + 1] -= burst.grav[i] * dt; // WD-072 per-call gravity
      burst.vel[i * 3] *= (1 - 1.5 * dt);
      burst.vel[i * 3 + 2] *= (1 - 1.5 * dt);
      burst.pos[i * 3] += burst.vel[i * 3] * dt;
      burst.pos[i * 3 + 1] += burst.vel[i * 3 + 1] * dt;
      // v1.9.1: bursts scroll with the treadmill world. Before, tyre
      // dust hung motionless between car and chase camera, stacking
      // into a blurry sand mass in front of the player. Kill before
      // the camera plane so a particle can never fill the screen.
      burst.pos[i * 3 + 2] += burst.vel[i * 3 + 2] * dt + dz;
      if (burst.pos[i * 3 + 2] > 3.0) { burst.life[i] = 0; burst.pos[i * 3 + 1] = -100; burst.alive--; }
    }
    if (any) burst.geo.attributes.position.needsUpdate = true;
  }
  if (roost) {
    let any = false;
    for (let i = 0; i < ROOST_N; i++) {
      if (roost.life[i] <= 0) continue;
      any = true;
      roost.life[i] -= dt;
      const o = i * 3;
      if (roost.life[i] <= 0) { roost.pos[o + 1] = -100; roost.alpha[i] = 0; continue; }
      const dragK = Math.max(0, 1 - roost.drag[i] * dt);
      roost.vel[o] *= dragK;
      roost.vel[o + 1] = roost.vel[o + 1] * dragK - roost.grav[i] * dt;
      // Car-frame motion: vz is the backward throw speed at the tyre.
      // Air drag relaxes it toward world-stationary, which in the
      // treadmill frame is +carSpeed (dz/dt) — so dust/spray streams
      // past the car and away, never hanging at the lens. (Adding dz
      // on top of the throw double-counted and killed every particle
      // at the camera plane within a few frames.)
      const carSpeed = dt > 0 ? dz / dt : 0;
      roost.vel[o + 2] += (carSpeed - roost.vel[o + 2]) * Math.min(1, roost.drag[i] * dt);
      roost.pos[o] += roost.vel[o] * dt;
      roost.pos[o + 1] += roost.vel[o + 1] * dt;
      roost.pos[o + 2] += roost.vel[o + 2] * dt;
      if (roost.pos[o + 1] < roost.floorY[i]) { roost.pos[o + 1] = roost.floorY[i]; roost.vel[o + 1] = 0; }
      if (roost.pos[o + 2] > 4.4) { roost.life[i] = 0; roost.pos[o + 1] = -100; roost.alpha[i] = 0; continue; } // kill ~3 m ahead of lens
      const frac = 1 - roost.life[i] / roost.maxLife[i]; // 0 birth -> 1 death
      roost.alpha[i] = roost.baseAlpha[i] * Math.pow(Math.sin(Math.PI * Math.min(1, frac)), 0.65);
      roost.size[i] = roost.baseSize[i] * (1 + roost.grow[i] * frac);
    }
    if (any) {
      roost.geo.attributes.position.needsUpdate = true;
      roost.geo.attributes.aAlpha.needsUpdate = true;
      roost.geo.attributes.aSize.needsUpdate = true;
    }
  }
}

// Emit one roost particle. Style comes from main.js per surface:
// spray = small, ballistic, short-lived; dust = large, buoyant, slow;
// snow = medium, arcing; smoke = grey, rising. Ring-buffer overwrite
// of the oldest slot keeps the pool bounded at any emission rate.
export function emitRoost(x, y, z, o) {
  if (!roost || !particlesEnabled) return; // WD-079
  const i = roost.head;
  roost.head = (roost.head + 1) % ROOST_N;
  const p = i * 3;
  roost.pos[p] = x + (Math.random() - 0.5) * (o.jitter ?? 0.16);
  roost.pos[p + 1] = y + Math.random() * 0.08;
  roost.pos[p + 2] = z + (Math.random() - 0.5) * 0.22;
  roost.vel[p] = o.vx + (Math.random() - 0.5) * (o.vxSpread ?? 0.7);
  roost.vel[p + 1] = o.vy * (0.65 + Math.random() * 0.7);
  roost.vel[p + 2] = o.vz * (0.7 + Math.random() * 0.6);
  const v = 0.86 + Math.random() * 0.24;
  roost.col[p] = ((o.color >> 16) & 255) / 255 * v;
  roost.col[p + 1] = ((o.color >> 8) & 255) / 255 * v;
  roost.col[p + 2] = (o.color & 255) / 255 * v;
  roost.maxLife[i] = roost.life[i] = o.life * (0.75 + Math.random() * 0.5);
  roost.baseAlpha[i] = o.alpha * (0.75 + Math.random() * 0.45);
  roost.baseSize[i] = o.size * (0.7 + Math.random() * 0.6);
  roost.size[i] = roost.baseSize[i];
  roost.alpha[i] = 0;
  roost.grow[i] = o.grow ?? 1.6;
  roost.grav[i] = o.grav ?? 3;
  roost.drag[i] = o.drag ?? 1.4;
  roost.floorY[i] = y - 0.06;
  roost.geo.attributes.aColor.needsUpdate = true;
}

export function roostActive() {
  if (!roost) return 0;
  let n = 0;
  for (let i = 0; i < ROOST_N; i++) if (roost.life[i] > 0) n++;
  return n;
}

// Claim up to n dead burst particles at (x, y, z), coloured hex with a
// little variation, flying out with an upward bias. No-op before init.
export function burstAt(x, y, z, hex, n = 12, opts = {}) {
  if (!burst || !particlesEnabled) return 0; // WD-079
  // WD-072: snow/dust bursts fall slower and spread softer than coins.
  const grav = opts.gravity ?? 7, spread = opts.spread ?? 1, lifeMul = opts.life ?? 1;
  const r = ((hex >> 16) & 255) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255;
  let spawned = 0;
  for (let i = 0; i < BURST_N && spawned < n; i++) {
    if (burst.life[i] > 0) continue;
    burst.life[i] = (0.5 + Math.random() * 0.4) * lifeMul;
    burst.grav[i] = grav; burst.alive++;
    burst.pos[i * 3] = x + (Math.random() - 0.5) * 0.4;
    burst.pos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.3;
    burst.pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.4;
    const a = Math.random() * Math.PI * 2, sp = (2 + Math.random() * 3.5) * spread;
    burst.vel[i * 3] = Math.cos(a) * sp;
    burst.vel[i * 3 + 1] = (2 + Math.random() * 3) * spread;
    burst.vel[i * 3 + 2] = Math.sin(a) * sp;
    const v = 0.85 + Math.random() * 0.15;
    burst.col[i * 3] = r * v; burst.col[i * 3 + 1] = g * v; burst.col[i * 3 + 2] = b * v;
    spawned++;
  }
  burst.geo.attributes.position.needsUpdate = true;
  burst.geo.attributes.color.needsUpdate = true;
  return spawned;
}

export function burstActive() {
  if (!burst) return 0;
  let n = 0;
  for (let i = 0; i < BURST_N; i++) if (burst.life[i] > 0) n++;
  return n;
}

// v1.9.1 read-only probe: proves no ambient/burst point can sit at the lens.
export function particleState() {
  let aMaxZ = -Infinity, bMaxZ = -Infinity, bAlive = 0;
  if (ambient) { const n = ambient.drawn === undefined ? AMBIENT_N : ambient.drawn;
    for (let i = 0; i < n; i++) aMaxZ = Math.max(aMaxZ, ambient.pos[i * 3 + 2]); }
  if (burst) for (let i = 0; i < BURST_N; i++) if (burst.life[i] > 0) { bAlive++; bMaxZ = Math.max(bMaxZ, burst.pos[i * 3 + 2]); }
  let rAlive = 0, rMaxZ = -Infinity;
  if (roost) for (let i = 0; i < ROOST_N; i++) if (roost.life[i] > 0) { rAlive++; rMaxZ = Math.max(rMaxZ, roost.pos[i * 3 + 2]); }
  return { ambientVisible: ambient ? ambient.points.visible : false,
    ambientDrawn: ambient ? (ambient.drawn ?? AMBIENT_N) : 0,
    ambientMaxZ: aMaxZ === -Infinity ? null : +aMaxZ.toFixed(2),
    ambientSize: ambient ? ambient.points.material.size : null,
    burstAlive: bAlive, burstMaxZ: bMaxZ === -Infinity ? null : +bMaxZ.toFixed(2),
    burstSize: burst ? burst.points.material.size : null,
    roostAlive: rAlive, roostMaxZ: rMaxZ === -Infinity ? null : +rMaxZ.toFixed(2) };
}
