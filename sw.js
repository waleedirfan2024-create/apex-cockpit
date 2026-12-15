// Apex Cockpit — service worker (R-45: PWA, installable + offline).
// Versioned cache: bump APP_VERSION on every release so a new version
// replaces the old cache instead of sticking. Old caches are deleted on
// activate. Navigation requests are network-first (fresh HTML when online,
// cached shell when offline); same-origin static assets are cache-first
// with a network refresh in the background.
const APP_VERSION = '1.11.0'; // v1.11.0: AAA-graphics overhaul (lighting/Low floor/environments/vehicles/UI/effects)
const CACHE_NAME = 'apex-cockpit-v' + APP_VERSION;

// App shell + assets. Every file the game needs to boot and play offline.
// (Generated from the repo file list; the release script verifies each
// entry exists. Keep in sync when files are added/renamed.)
// NOTE: manifest screenshots (assets/screenshots/, assets/previews/ are
// already here as map previews) are install-dialog art only — the narrow
// screenshot is deliberately NOT precached; the game never loads it.
const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.ico',
  './main.js',
  './css/tokens.css',
  './css/main.css',
  './vendor/three.module.min.js',
  // v1.8 Phase 7: RoomEnvironment.js dropped from precache — nothing
  // imports it (environments are PMREM from the sky shader); it was
  // dead weight in every install. File stays in vendor/ for reference.
  './vendor/addons/loaders/GLTFLoader.js',
  './vendor/addons/postprocessing/EffectComposer.js',
  './vendor/addons/postprocessing/MaskPass.js',
  './vendor/addons/postprocessing/OutputPass.js',
  './vendor/addons/postprocessing/Pass.js',
  './vendor/addons/postprocessing/RenderPass.js',
  './vendor/addons/postprocessing/ShaderPass.js',
  './vendor/addons/postprocessing/UnrealBloomPass.js',
  './vendor/addons/shaders/CopyShader.js',
  './vendor/addons/shaders/LuminosityHighPassShader.js',
  './vendor/addons/shaders/OutputShader.js',
  './vendor/addons/utils/BufferGeometryUtils.js',
  './js/effects.js',
  './js/icons.js',
  './js/i18n.js',
  './js/kids.js',
  './js/music.js',
  './js/save.js',
  './js/ui.js',
  './js/utils.js',
  './js/weather.js',
  './js/hills.js',
  './js/world-events.js',
  './data/achievements.js',
  './data/cars.js',
  './data/maps.js',
  './data/missions.js',
  './data/progression.js',
  './data/quests.js',
  './data/spin.js',
  './assets/fonts/fredoka-latin.woff2',
  './assets/fonts/fredoka-latin-ext.woff2',
  './assets/fonts/rubik-latin.woff2',
  './assets/fonts/rubik-latin-ext.woff2',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/cars/hot-hatchback.glb',
  './assets/cars/sport-sedan.glb',
  './assets/cars/luxury-suv.glb',
  './assets/cars/mid-engine-supercar.glb',
  './assets/cars/grand-tourer.glb',
  './assets/cars/thumbs/pocket_rocket.webp',
  './assets/cars/thumbs/metro_cruiser.webp',
  './assets/cars/thumbs/trail_titan.webp',
  './assets/cars/thumbs/solar_fang.webp',
  './assets/cars/thumbs/storm.webp',
  './assets/traffic/sedan.glb',
  './assets/traffic/taxi.glb',
  './assets/traffic/van.glb',
  './assets/traffic/suv.glb',
  './assets/traffic/truck.glb',
  './assets/traffic/police.glb',
  './assets/traffic/Textures/colormap.png',
  './assets/previews/city.webp',
  './assets/previews/desert.webp',
  './assets/previews/forest.webp',
  './assets/previews/highway.webp',
  './assets/previews/snow.webp',
];

self.addEventListener('install', (event) => {
  // v1.7.0 Task E: do NOT skipWaiting() here. On first install there is
  // no incumbent worker, so this activates straight away. On an UPDATE
  // the new worker waits; the page shows "Update ready — RELOAD" and
  // only the player's tap posts SKIP_WAITING (handler below), so a
  // drive is never interrupted by a surprise reload. If the player
  // taps LATER, the update simply applies on the next launch.
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Let the page ask the waiting worker to take over (update toast RELOAD).
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // game is offline-first; never cache third parties

  if (req.mode === 'navigate') {
    // Network-first for pages: a new release loads when back online;
    // the cached shell is the offline fallback.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true })
          .then((cached) => cached || new Response('Apex Cockpit is offline and not cached yet — connect once to install it.', { status: 504, headers: { 'Content-Type': 'text/plain' } })))
    );
    return;
  }

  // Cache-first for static assets. v1.9.0: the cache name is versioned
  // (APP_VERSION), so precached assets need no background revalidation —
  // that only competed with the game for CPU/network on entry phones.
  // Query variants (?map=) match the precached file via ignoreSearch.
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => new Response('', { status: 504, statusText: 'Offline and not cached' }));
    })
  );
});
