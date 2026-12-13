// Apex Cockpit — UI layer (Phase 3: moved out of main.js into js/ui.js).
// The small DOM layer: element lookup ($), show/hide, floating score
// popups and the queued toast system. Pure DOM helpers — no game state.
// (The HUD write cache hudText/hudHTML stays in main.js for now: it shares
// mutable cache state with update().)
export const $ = id => document.getElementById(id);
export function show(el, on) { el.classList.toggle('hidden', !on); }
export function popup(text, small = false) {
  const d = document.createElement('div');
  d.className = 'popup' + (small ? ' small' : '');
  d.textContent = text;
  $('popup-layer').appendChild(d);
  setTimeout(() => d.remove(), 1450);
}
const toastQueue = [];
// Phase 6 (R-39): real confetti — coloured paper pieces, no emoji, no
// images. Fills any .confetti container; pieces fall and are removed.
const CONFETTI_COLORS = ['#ffc400', '#35d0ff', '#ff5d8f', '#3ddc84', '#b78cff', '#ff8c42'];
export function launchConfetti(el, n = 28) {
  if (!el) return;
  el.innerHTML = '';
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
function flushToasts() {
  const layer = $('ach-toast');
  while (toastQueue.length > 0 && layer.children.length < 4) {
    const text = toastQueue.shift();
    const d = document.createElement('div');
    d.className = 'toast-item'; d.textContent = text;
    layer.appendChild(d);
    setTimeout(() => { d.remove(); flushToasts(); }, 4100);
  }
}
export function showToast(text) {
  toastQueue.push(text);
  flushToasts();
}
