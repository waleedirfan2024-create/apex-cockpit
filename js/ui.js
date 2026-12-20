// Apex Cockpit — UI layer (Phase 3: moved out of main.js into js/ui.js).
// The small DOM layer: element lookup ($), show/hide, floating score
// popups and the queued toast system. Pure DOM helpers — no game state.
// (The HUD write cache hudText/hudHTML stays in main.js for now: it shares
// mutable cache state with update().)
//
// v1.12 Phase 4 (UR-002 / UI-126 / UI-127 / UI-128 / UI-180): notifications
// NEVER sit centre-screen over the road. Toasts and popups live in a small
// semi-transparent strip at the TOP EDGE of the screen (see css/main.css
// Phase 4 block), one toast at a time, and a queued toast's timer only
// starts when it actually becomes visible — queued messages can no longer
// expire unseen. Duplicate toasts already waiting are dropped, the queue
// is capped, and every toast is mirrored to a polite aria-live region.
export const $ = id => document.getElementById(id);
export function show(el, on) { el.classList.toggle('hidden', !on); }

// Floating score popups (+25, NEAR MISS, CHECKPOINT…). Top-edge strip,
// at most 3 at once (oldest dropped), short life, dark chip behind the
// text so gold-on-snow stays readable (UI-132).
let _lastPopupAt = 0;
export function popup(text, small = false) {
  const layer = $('popup-layer');
  if (!layer || !text) return;
  // v1.14.1 (owner device feedback): ONE score popup at a time while
  // driving, with a cooldown — coin/near-miss/checkpoint popups were
  // stacking three-deep in front of the road on phones. The score and
  // coin totals stay live in the HUD, so a dropped popup loses nothing.
  const now = performance.now();
  if (document.body.classList.contains('playing') && now - _lastPopupAt < 900) return;
  _lastPopupAt = now;
  while (layer.children.length >= 1) layer.firstChild.remove();
  const d = document.createElement('div');
  d.className = 'popup' + (small ? ' small' : '');
  d.textContent = text;
  layer.appendChild(d);
  const reduce = document.body.classList.contains('reduce-motion');
  // v1.13 Step 1: at high speed (body.driving-fast, set by main.js) score
  // popups clear sooner so the strip empties; Reduce Motion keeps the
  // longer, calmer life — accessibility wins over speed shortening.
  const fast = document.body.classList.contains('driving-fast');
  setTimeout(() => d.remove(), reduce ? 1600 : fast ? 800 : 1100);
}
export function clearPopups() {
  const layer = $('popup-layer');
  if (layer) layer.innerHTML = '';
}

const toastQueue = []; // { text, deferrable } — one at a time, timer on show
let toastShowing = false;
let toastTimer = 0;
let toastRetryTimer = 0;
const TOAST_MAX_QUEUE = 3; // v1.14.1: stale toasts drop instead of reading out for half a minute
// v1.13 Step 1: main.js registers a policy (speed/state aware). It returns
// 'defer' (hold in queue, retry shortly — long/non-critical messages wait
// for a slowdown or the results screen), 'short' (show now, briefer life
// at high speed) or 'show'. No policy = always show (menus, boot).
let toastPolicy = null;
export function setToastPolicy(fn) { toastPolicy = typeof fn === 'function' ? fn : null; }
function toastDuration(text) {
  return Math.max(1900, Math.min(3200, 1500 + String(text).length * 26)); // v1.14.1 shorter
}
function flushToasts() {
  if (toastShowing) return;
  const layer = $('ach-toast');
  if (!layer) { toastQueue.length = 0; return; }
  const item = toastQueue[0];
  if (item === undefined) return;
  let verdict = 'show';
  if (toastPolicy) { try { verdict = toastPolicy(item.text, item) || 'show'; } catch (e) { verdict = 'show'; } }
  if (verdict === 'defer') {
    clearTimeout(toastRetryTimer);
    toastRetryTimer = setTimeout(flushToasts, 800); // re-check speed/state
    return;
  }
  toastQueue.shift();
  toastShowing = true;
  layer.innerHTML = '';
  const d = document.createElement('div');
  d.className = 'toast-item';
  d.textContent = item.text;
  layer.appendChild(d);
  const live = $('toast-live');
  if (live) { live.textContent = ''; requestAnimationFrame(() => { live.textContent = item.text; }); }
  clearTimeout(toastTimer);
  const life = verdict === 'short' ? Math.round(toastDuration(item.text) * 0.6) : toastDuration(item.text);
  toastTimer = setTimeout(() => {
    d.remove();
    toastShowing = false;
    flushToasts();
  }, life);
}
export function showToast(text, opts = {}) {
  if (!text) return;
  const msg = String(text);
  const layer = $('ach-toast');
  if (layer && layer.firstChild && layer.firstChild.textContent === msg) return;
  if (toastQueue.some(q => q.text === msg)) return;
  if (toastQueue.length >= TOAST_MAX_QUEUE) toastQueue.shift();
  toastQueue.push({ text: msg, deferrable: !!opts.deferrable });
  flushToasts();
}
export function toastState() {
  const layer = $('ach-toast');
  return {
    showing: toastShowing && layer && layer.firstChild ? layer.firstChild.textContent : null,
    queued: toastQueue.map(q => q.text),
  };
}
export function clearToasts() {
  toastQueue.length = 0;
  clearTimeout(toastTimer);
  clearTimeout(toastRetryTimer);
  toastShowing = false;
  const layer = $('ach-toast');
  if (layer) layer.innerHTML = '';
}
// Phase 6 (R-39): real confetti — coloured paper pieces, no emoji, no
// images. Fills any .confetti container; pieces fall and are removed.
// v1.12 Phase 4 (UI-017): reduce-motion players get no falling pieces.
const CONFETTI_COLORS = ['#ffc400', '#35d0ff', '#ff5d8f', '#3ddc84', '#b78cff', '#ff8c42'];
export function launchConfetti(el, n = 28) {
  if (!el) return;
  el.innerHTML = '';
  if (document.body.classList.contains('reduce-motion')) return;
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    p.className = 'confetti-piece';
    p.style.left = (Math.random() * 100) + '%';
    p.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    p.style.animationDelay = (Math.random() * 0.6) + 's';
    p.style.animationDuration = (1.6 + Math.random() * 1.2) + 's';
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    el.appendChild(p);
  }
  setTimeout(() => { el.innerHTML = ''; }, 3600);
}
