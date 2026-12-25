// Apex Cockpit — service worker (R-45: PWA, installable + offline).
// Versioned cache: bump APP_VERSION on every release so a new version
// replaces the old cache instead of sticking. Old caches are deleted on
// activate. Navigation is cache-first from the versioned cache (SY-056:
// network-first HTML + cache-first JS could pair a new shell with old
// scripts); updates arrive via the update toast / next launch.
const APP_VERSION = '1.14.3'; // v1.14.2 lag fix: Low/Medium pixel caps, faster DRS/adaptive, draw-call LOD, recycle-spike trims (sandstorm untouched)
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
  // dead weight in every install. The file itself was later removed
  // from vendor/ entirely (v1.12.0, SY-097) — no such file ships.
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
  // SY-054: only the starter car is precached (~7.8 MB saved on install);
  // other cars runtime-cache on first garage view (fetch handler below),
  // so they are offline after being seen once online.
  './assets/cars/hot-hatchback.glb',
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
  // SY-055: per-file adds — one 404 must not fail the whole install.
  // The core shell (index + main) is required; optional assets that fail
  // are logged and runtime-cached later instead.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const results = await Promise.allSettled(PRECACHE.map((u) => cache.add(u)));
    const failed = PRECACHE.filter((u, i) => results[i].status === 'rejected');
    if (failed.length) console.warn('Apex SW: optional precache misses:', failed);
    const core = ['./index.html', './main.js'];
    if (core.some((u) => failed.includes(u))) throw new Error('core shell failed to cache');
  })());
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
    // SY-056: cache-first navigation from the versioned cache, so HTML
    // and JS always come from the same release. A waiting update is
    // offered via the update toast and applies on reload/next launch.
    event.respondWith(
      caches.match('./index.html', { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
            }
            return res;
          })
          .catch(() => new Response('Apex Cockpit is offline and not cached yet — connect once to install it.', { status: 504, headers: { 'Content-Type': 'text/plain' } }));
      })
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
