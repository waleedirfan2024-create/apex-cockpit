// Apex Cockpit — local SVG icon set (Phase 6, R-40).
// One consistent icon language for the whole UI: inline SVG, currentColor,
// no emoji glyphs (which render differently per device). Icons are plain
// strings so innerHTML templates can use them; textContent-only spots
// (popups, toasts) use words instead — never raw SVG markup as text.
// All icons are 24x24, stroke-based unless noted; size via the .ic CSS class.
const S = (inner, fill = false) =>
  `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

export const ICON_CAMERA = S('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>');
export const ICON_PLAY = S('<path d="M8 5v14l11-7z"/>', true); // Phase G: filled play triangle for mode cards (was a ▶ text glyph)
export const ICON_EYE = S('<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/>');
export const ICON_SOUND_ON = S('<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none"/><path d="M16 9a4 4 0 0 1 0 6"/><path d="M18.5 6.5a8 8 0 0 1 0 11"/>');
export const ICON_SOUND_OFF = S('<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none"/><path d="M16 9l5 6M21 9l-5 6"/>');
export const ICON_GIFT = S('<rect x="4" y="10" width="16" height="10" rx="1"/><path d="M12 10v10M4 14h16"/><path d="M12 10s-4.5.3-4.5-2.3C7.5 5.4 10.5 5 12 10zm0 0s4.5.3 4.5-2.3C16.5 5.4 13.5 5 12 10z"/>');
export const ICON_PIN = S('<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>');
export const ICON_CLOCK = S('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>');
export const ICON_SUN = S('<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8"/>');
export const ICON_SHIELD = S('<path d="M12 3l7 3v5c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6z"/><path d="M9 12l2 2 4-4"/>');
export const ICON_MAGNET = S('<path d="M6 4v7a6 6 0 0 0 12 0V4"/><path d="M6 4h4v4H6zM14 4h4v4h-4z" fill="currentColor" stroke="none"/>');
export const ICON_COINS = S('<circle cx="9" cy="9" r="5.5"/><path d="M14.5 14.5a5.5 5.5 0 1 1 5 5.5"/>');
// Phase A (A6c): a real gold coin — used for the wallet / HUD coin counters
// (the old white ● dot read as a bullet, not a coin). Explicit gold fills so
// it stays gold whatever text colour surrounds it.
export const ICON_COIN = `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#ffd34d" stroke="#b97a00" stroke-width="1.5"/><circle cx="12" cy="12" r="6" fill="none" stroke="#b97a00" stroke-width="1.5"/><circle cx="12" cy="12" r="2" fill="#b97a00"/></svg>`;
export const ICON_GHOST = S('<path d="M6 20v-7a6 6 0 0 1 12 0v7l-2-1.6-2 1.6-2-1.6L10 20l-2-1.6z"/>');
export const ICON_TROPHY = S('<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 5H4a3 3 0 0 0 3 4M17 5h3a3 3 0 0 1-3 4M12 14v3M8.5 20h7M10 17h4"/>');
export const ICON_LOCK = S('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>');
export const ICON_PAINT = S('<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.4-2.2-.6-1.1.1-2.3 1.6-2.3H17a4 4 0 0 0 4-4c0-5-4-9.5-9-9.5z"/><circle cx="7.5" cy="11.5" r="1" fill="currentColor" stroke="none"/><circle cx="11" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="9.5" r="1" fill="currentColor" stroke="none"/>');
export const ICON_STAR = S('<path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.7 6.6 19.8l1.1-6.1L3.2 9.4l6.1-.8z"/>', true);
export const ICON_WARN = S('<path d="M12 3L2 20h20z"/><path d="M12 10v4M12 17.5v.5"/>');
export const ICON_CHECK = S('<path d="M4 12.5l5 5L20 6.5"/>');

// Phase B (V2 hub): navigation + currency icons, same 24x24 stroke style.
// Gem: faceted crystal (cyan fill, darker stroke) — the second soft
// currency, visually distinct from the gold coin. Bell/gear/home/user/map/
// bag/flag/calendar/chev are the hub top bar + bottom nav icon set.
export const ICON_GEM = `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10l3.5 5L12 20 3.5 9z" fill="#35d0ff" stroke="#1ea8d8" stroke-width="1.5" stroke-linejoin="round"/><path d="M3.5 9h17M12 20L8.5 9 12 4l3.5 5z" fill="none" stroke="#0b1020" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
export const ICON_BELL = S('<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2.5h-15z"/><path d="M10 21a2.2 2.2 0 0 0 4 0"/>');
export const ICON_GEAR = S('<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>');
export const ICON_HOME = S('<path d="M3.5 11L12 3.5 20.5 11v8.5a1.5 1.5 0 0 1-1.5 1.5h-4v-6h-6v6H5A1.5 1.5 0 0 1 3.5 19.5z"/>');
export const ICON_USER = S('<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>');
export const ICON_MAP = S('<path d="M9 4L3 6.5v13L9 17l6 2.5L21 17V4l-6 2.5z"/><path d="M9 4v13M15 6.5v13"/>');
export const ICON_BAG = S('<path d="M5 8h14l-1.2 12a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M8.5 10V6.5a3.5 3.5 0 0 1 7 0V10"/>');
export const ICON_FLAG = S('<path d="M6 21V4"/><path d="M6 4.5h11.5l-2.5 3.5 2.5 3.5H6"/>');
export const ICON_CALENDAR = S('<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>');
export const ICON_CHEV_L = S('<path d="M14.5 5.5L8 12l6.5 6.5"/>');
export const ICON_CHEV_R = S('<path d="M9.5 5.5L16 12l-6.5 6.5"/>');
export const ICON_CAR = S('<path d="M4 12l1.5-4.5A2 2 0 0 1 7.4 6h9.2a2 2 0 0 1 1.9 1.5L20 12v5h-2.5M4 12v5h2.5M4 12h16"/><circle cx="8" cy="17" r="1.8"/><circle cx="16" cy="17" r="1.8"/>');

// Pip the mascot (same art as the inline SVGs in index.html, with the
// waving arm) — used where Pip is injected from JS (level-up screen).
export const PIP_SVG = `<span class="pip-face" aria-hidden="true"><svg viewBox="0 0 64 64" width="44" height="44"><circle cx="32" cy="34" r="22" fill="#35d0ff"/><circle cx="32" cy="34" r="22" fill="none" stroke="#0b1020" stroke-width="3"/><circle cx="24" cy="30" r="3.5" fill="#0b1020" class="pip-eye"/><circle cx="40" cy="30" r="3.5" fill="#0b1020" class="pip-eye"/><path d="M24 42 Q32 48 40 42" stroke="#0b1020" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M14 18 L20 28 L10 26 Z" fill="#35d0ff"/><path d="M50 18 L44 28 L54 26 Z" fill="#35d0ff"/><path class="pip-arm" d="M52 40 Q60 34 58 24" stroke="#0b1020" stroke-width="3" fill="none" stroke-linecap="round"/></svg></span>`;

// v1.7.0 Task G: weather + forecast icons — one SVG per Weather Director
// type, replacing the emoji glyphs the HUD banner/chip used to show
// (emoji render differently per device; these match the icon language).
// Decision (Task G audit): plain text symbols that render as text on
// every device (▲ ▼ ★ ☆ ✓ ▶ ↻ ‹ › ←) stay as text; pictographic emoji
// in the UI become SVG. The player's chosen avatar glyph is the one
// exception — it is a chosen character, not a UI icon (see js/kids.js).
export const ICON_WX_RAIN = S('<path d="M7 15a4.5 4.5 0 1 1 .8-8.9A5.5 5.5 0 0 1 18.5 8 3.8 3.8 0 0 1 17.5 15z"/><path d="M8 18l-1 2.5M12.5 18l-1 2.5M17 18l-1 2.5"/>');
export const ICON_WX_FOG = S('<path d="M6 10a4.5 4.5 0 1 1 .8-8.9A5.5 5.5 0 0 1 17.5 3 3.8 3.8 0 0 1 16.5 10z"/><path d="M4 14h16M6 18h12M8 22h8"/>');
export const ICON_WX_SNOW = S('<path d="M12 3v18M5 6l14 12M19 6L5 18M12 3l-2 2.5M12 3l2 2.5M12 21l-2-2.5M12 21l2-2.5"/>');
export const ICON_WX_HEAVY_SNOW = S('<path d="M7 13a4.5 4.5 0 1 1 .8-8.9A5.5 5.5 0 0 1 18.5 6 3.8 3.8 0 0 1 17.5 13z"/><path d="M8 16.5v.5M12 18.5v.5M16 16.5v.5M10 21v.5M14.5 21v.5"/>');
export const ICON_WX_WIND = S('<path d="M3 8h9.5a2.8 2.8 0 1 0-2.8-2.8M2 12.5h14.5a2.8 2.8 0 1 1-2.8 2.8M4 17h6"/>');
export const ICON_WX_DUSTDEVIL = S('<path d="M6 4h12M8 8h9M9.5 12h6M10.5 16h4M11.5 20h2.5"/>');
export const ICON_WX_HEAT = S('<circle cx="12" cy="8" r="3.2"/><path d="M12 2v1.8M5.5 8H3.7M20.3 8h-1.8M7.4 3.4L6.2 2.2M16.6 3.4l1.2-1.2"/><path d="M4 16c2-1.6 4-1.6 6 0s4 1.6 6 0 3-1.3 4-.6M4 20.5c2-1.6 4-1.6 6 0s4 1.6 6 0 3-1.3 4-.6"/>');
export const ICON_WX_AVALANCHE = S('<path d="M3 20L10 7l3.5 5L16 8.5 21 20z"/><path d="M10 7l-1.2 2.4M13.5 12l-1 2M8 13l-1.2 2"/>');
export const ICON_WX_FIREFLIES = S('<path d="M12 4l1.2 3L16 8.2 13.2 9.4 12 12.4 10.8 9.4 8 8.2 10.8 7z"/><circle cx="5.5" cy="16.5" r="1.3" fill="currentColor" stroke="none"/><circle cx="18.5" cy="15" r="1.3" fill="currentColor" stroke="none"/><circle cx="12" cy="19.5" r="1.3" fill="currentColor" stroke="none"/>');
export const ICON_WX_CLEARING = S('<circle cx="8" cy="8" r="3"/><path d="M8 2.5v1.6M2.5 8h1.6M4.1 4.1L3 3M11.9 4.1L13 3"/><path d="M10 20.5a3.8 3.8 0 0 1-.6-7.5A5 5 0 0 1 19 14.5a3.4 3.4 0 0 1-1 6z"/>');
export const ICON_HILL = S('<path d="M3 19c4-7 7-10 10-10 3.5 0 5.5 3.5 8 10z"/><path d="M3 19h18"/>');
// Weather Director type -> icon. 'clear'/'clearing' are chip-only states.
export const ICON_WEATHER = {
  sandstorm: ICON_WX_WIND, heathaze: ICON_WX_HEAT, dustdevil: ICON_WX_DUSTDEVIL,
  snowfall: ICON_WX_SNOW, fogbank: ICON_WX_HEAVY_SNOW, avalanche: ICON_WX_AVALANCHE,
  rain: ICON_WX_RAIN, fireflies: ICON_WX_FIREFLIES, mist: ICON_WX_FOG, fog: ICON_WX_FOG,
  clear: ICON_SUN, clearing: ICON_WX_CLEARING,
};

// v1.11 P5: player avatars as one SVG set in the same icon language
// (the emoji glyphs rendered differently per device and read as a
// kids-app tell next to the realistic wheel/showroom). Save data keeps
// the same avatarId values; js/kids.js glyphs remain only as a text
// fallback (score-card canvas). Colour comes from currentColor, set
// from the avatar's own colour by the caller.
const AV = (inner) => `<svg class="ic avatar-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
export const AVATAR_SVG = {
  fox: AV('<path d="M5 3l3.5 4L12 5.5 15.5 7 19 3l-.8 8.2c-.5 4.7-3 7.6-6.2 9.3-3.2-1.7-5.7-4.6-6.2-9.3z"/><path d="M8.8 12.2h.01M15.2 12.2h.01" stroke-width="2.6"/><path d="M10.4 16.4c.5.5 2.7.5 3.2 0"/>'),
  rocket: AV('<path d="M12 2.5c2.8 1.8 4.2 5 4.2 8.6l-4.2 3.4-4.2-3.4c0-3.6 1.4-6.8 4.2-8.6z"/><circle cx="12" cy="8.6" r="1.9"/><path d="M7.8 11.5L4.6 15l3.4.4M16.2 11.5l3.2 3.5-3.4.4M10.2 17.8c.4 1.4 1 2.5 1.8 3.4.8-.9 1.4-2 1.8-3.4"/>'),
  star: AV('<path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.7 6.6 19.8l1.1-6.1L3.2 9.4l6.1-.8z"/>'),
  shark: AV('<path d="M3 15.5c3.5-1 6-3.4 7.6-6.8.5 2 .3 3.7-.6 5.3 3-.4 6.4.2 10 1.5-3.8 2.9-8.2 4.2-12.4 3.6C5.6 18.8 4 17.4 3 15.5z"/><path d="M16.8 14.6h.01" stroke-width="2.6"/><path d="M7 18.8c.6 1.2 1.6 2 2.8 2.4"/>'),
  panda: AV('<circle cx="6" cy="6" r="2.6"/><circle cx="18" cy="6" r="2.6"/><circle cx="12" cy="13" r="7.5"/><ellipse cx="8.8" cy="12.2" rx="1.5" ry="1.9" transform="rotate(-18 8.8 12.2)"/><ellipse cx="15.2" cy="12.2" rx="1.5" ry="1.9" transform="rotate(18 15.2 12.2)"/><path d="M10.6 16.6c.4.5 2.4.5 2.8 0"/>'),
  robot: AV('<rect x="5" y="8" width="14" height="10.5" rx="2.5"/><path d="M12 8V4.8M9 4.8h6"/><circle cx="12" cy="4" r="1" fill="currentColor" stroke="none"/><path d="M9.2 12.6h.01M14.8 12.6h.01" stroke-width="2.8"/><path d="M9.5 15.8h5M5 12.5H3.4M20.6 12.5H19"/>'),
  bolt: AV('<path d="M13 2.5L5 13.5h5L9.5 21.5 19 10h-5.4z"/>'),
  rainbow: AV('<path d="M4 19a8 8 0 0 1 16 0"/><path d="M7.2 19a4.8 4.8 0 0 1 9.6 0"/><path d="M10.4 19a1.6 1.6 0 0 1 3.2 0"/><path d="M2.5 19h19"/>'),
};
export function avatarSvg(id) { return AVATAR_SVG[id] || AVATAR_SVG.fox; }
