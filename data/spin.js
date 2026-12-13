// Apex Cockpit — mystery-crate / daily-spin odds (Phase 3 scaffolding for Phase 5).
// NOT WIRED UP YET: no game code reads this file in Phase 3 — it only
// defines the odds table Phase 5 will use (save.spin already exists in the
// v3 schema). Odds are SHOWN to the player before spinning (R-26) — no
// hidden odds, even for free items. Weights sum to 100, so weight = %.
// Prizes are coins or cosmetics the collection screen can show; nothing
// here costs real money and nothing is ever sold.
export const SPIN_ODDS = [
  { prize: 'coins-100', type: 'coins', name: '100 coins', amount: 100, weight: 40 },
  { prize: 'coins-250', type: 'coins', name: '250 coins', amount: 250, weight: 25 },
  { prize: 'paint-random', type: 'paint', name: 'Random paint colour', weight: 15 },
  { prize: 'sticker-random', type: 'sticker', name: 'Random sticker', weight: 12 },
  { prize: 'wheels-random', type: 'wheels', name: 'Random wheel style', weight: 5 },
  { prize: 'title-random', type: 'title', name: 'Random title', weight: 3 },
];
export const SPIN_ODDS_TOTAL = SPIN_ODDS.reduce((a, o) => a + o.weight, 0); // 100
// Human-readable odds line, printed on the spin screen BEFORE spinning.
export function spinOddsText() {
  return SPIN_ODDS.map(o => `${o.weight}% ${o.name}`).join(' · ');
}
// Weighted random roll (0 <= r < 1). Pure function — easy to unit-test.
export function rollSpin(r = Math.random()) {
  let acc = 0;
  for (const o of SPIN_ODDS) { acc += o.weight / SPIN_ODDS_TOTAL; if (r < acc) return o; }
  return SPIN_ODDS[SPIN_ODDS.length - 1];
}
