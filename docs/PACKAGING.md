# Packaging Apex Cockpit

Apex Cockpit v1.9.2 is a plain web app: vanilla JavaScript + Three.js, no
build step, no bundler, no runtime dependencies, no network calls, no ads,
no accounts, no tracking. The same files work in three ways:

1. **As a website** — serve the folder over HTTPS (or `http://localhost`
   for testing) and open `index.html`.
2. **As an installed PWA** — players install it from the browser; it then
   runs full-screen and fully offline (see "Installing the PWA" below).
3. **Wrapped as a native app** — Capacitor (Android/iOS) or Tauri/Electron
   (Windows/macOS/Linux) around the exact same web files (see below).
   The wrappers are *not* part of this project and add no dependencies to
   it; you create them in a separate folder when you want store builds.

> The game must be served over HTTP(S). Opening `index.html` as a
> `file://` URL will not work (ES modules + service worker need a server).
> For a quick local test: `npm run serve` (or
> `python3 -m http.server 8000`), then open <http://localhost:8000>.

---

## Installing the PWA (players)

After one online visit the whole game (~15 MB) is cached by the service
worker, so it plays completely offline afterwards. There is a clear
**INSTALL APP** button on the main menu when the browser offers
installation, and the same entry in **Settings → Profile and data**.

### Android (Chrome / Edge / Samsung Internet)

1. Open the game URL in Chrome.
2. Tap **INSTALL APP — PLAY OFFLINE!** on the main menu (or Chrome's
   ⋮ menu → **Install app** / **Add to Home screen**).
3. Confirm **Install**. Apex Cockpit appears on the home screen and in
   the app drawer, launches full-screen, and works offline.
4. Long-press the icon for the **Play** and **Garage** shortcuts.

### Desktop (Chrome / Edge on Windows, macOS, Linux, ChromeOS)

1. Open the game URL.
2. Click **INSTALL APP** on the main menu, or the install icon in the
   address bar, or ⋮ menu → **Cast, save, and share → Install page as
   app** (wording varies by version).
3. Confirm. The game opens in its own window (window-controls-overlay
   where supported, otherwise standalone) and works offline.
4. Right-click the app icon / taskbar entry for the **Play** and
   **Garage** shortcuts where the OS supports them.

### iPhone / iPad (Safari)

iOS Safari has no install prompt, so the game shows friendly steps
instead — tapping **INSTALL APP** on the main menu opens them:

1. Tap the **Share** button in Safari (square with an arrow pointing up).
2. Scroll down and tap **Add to Home Screen**.
3. Tap **Add**, then launch Apex Cockpit from the home-screen icon.
   It runs full-screen and offline. (Menus work in portrait; driving
   asks you to turn the phone sideways, by design.)

Note: on iOS the save lives in Safari's storage for that home-screen app;
deleting the icon deletes its save. Use **Settings → Download save** for
a backup before removing it. The same is true on Android/desktop if the
app's site data is cleared.

### Firefox

Firefox desktop does not offer PWA installation; the game still runs in
the tab and caches for offline play after the first visit. Firefox for
Android supports **⋮ → Install** / **Add to Home screen** on most
versions.

---

## Offline and update behaviour

- **First visit (online):** the service worker (`sw.js`, cache
  `apex-cockpit-v1.13.0`) precaches the game shell — HTML, CSS, JS,
  Three.js, fonts, icons, map previews, car thumbnails, traffic models
  and the starter car (64 precache entries including `./`, ~5.9 MiB).
  The other four car models runtime-cache on first garage view
  (SY-054), so they are offline after being seen once online; in the
  installable apps every model is bundled from the start.
- **Later visits:** navigations are cache-first from the versioned
  cache (SY-056: a new shell can never pair with old scripts); updates
  arrive via the update toast / next launch. Query-string deep links
  (the Play/Garage shortcuts) work offline too.
- **Updates:** the cache name is versioned (`apex-cockpit-v<APP_VERSION>`
  in `sw.js`). When a new version is deployed and the player next opens
  the game online, the new service worker installs and *waits*. The game
  shows **"Update ready — RELOAD"**; tapping **RELOAD** activates the new
  version and reloads once. Tapping **LATER** keeps playing the old
  version and the update applies on the next launch. A drive is never
  interrupted by a surprise reload, and saves (localStorage) are
  untouched by updates.
- **Saves** are never in the cache; they live in `localStorage`
  (`apex_save_v1`) and survive updates. Export/import is in Settings.

---

## Wrapping with Capacitor (Android APK/AAB + iOS)

Capacitor wraps the same web files in a native shell. Do this in a
**separate folder** — do not add Capacitor to this project. You need
Node.js, and for Android: Android Studio (or the Android SDK + JDK 17);
for iOS: a Mac with Xcode and an Apple Developer account for device /
App Store builds.

```bash
# 1. Create the wrapper project next to (not inside) the game folder
mkdir apex-cockpit-app && cd apex-cockpit-app
npm init -y
npm install @capacitor/core @capacitor/cli
npx cap init "Apex Cockpit" com.example.apexcockpit --web-dir=www

# 2. Copy the game files into www/ (exactly the release file set:
#    index.html, main.js, sw.js, manifest.webmanifest, favicon.ico,
#    css/, js/, data/, vendor/, assets/)
mkdir -p www
cp -r ../apex-cockpit-v2/{index.html,main.js,sw.js,manifest.webmanifest,favicon.ico,css,js,data,vendor,assets} www/

# 3. Add platforms
npm install @capacitor/android @capacitor/ios
npx cap add android
npx cap add ios        # Mac only

# 4. Every time the game files change:
#    re-copy into www/ (step 2), then:
npx cap sync
```

### Android release build (AAB for Play Store, APK for direct install)

```bash
npx cap open android   # opens Android Studio
```

In Android Studio: set the app icon (use `assets/icons/icon-512.png` /
`icon-maskable-512.png` as the source for the adaptive icon), set
`versionCode`/`versionName` in `android/app/build.gradle` (match the game
version, e.g. `versionName "1.9.0"`), then
**Build → Generate Signed App Bundle / APK** and follow the signing
wizard (create a keystore and keep it safe — losing it means you cannot
update the Play Store listing). Choose **Android App Bundle (.aab)** for
the Play Store or **APK** for direct/sideload installs. Command-line
equivalent once signing is configured in `build.gradle`:

```bash
cd android && ./gradlew bundleRelease   # .aab in app/build/outputs/bundle/release/
cd android && ./gradlew assembleRelease # .apk in app/build/outputs/apk/release/
```

Orientation: the manifest allows any orientation (portrait menus,
landscape driving with the in-game rotate gate), so leave the Android
activity orientation unspecified/`fullSensor` rather than locking it.

### iOS release build

```bash
npx cap open ios       # opens Xcode (Mac only)
```

In Xcode: select your Team under **Signing & Capabilities**, set the app
icon from `assets/icons/icon-512.png`, set Version to match the game
(e.g. `1.9.0`) and increment Build for every upload, then
**Product → Archive → Distribute App** for TestFlight/App Store. Leave
supported orientations as portrait + landscape (the game handles the
rotate prompt itself).

Notes for both: the game makes no network requests, needs no permissions,
and stores saves in the webview's local storage, which persists across
app updates but is removed if the app is uninstalled. The service worker
is harmless inside Capacitor (assets are local already).

---

## Wrapping for desktop (Windows / macOS / Linux)

### Option A — Tauri (small binaries, uses the OS webview)

Needs Rust + the platform webview prerequisites from
<https://tauri.app/start/prerequisites/>. In a separate folder:

```bash
npm create tauri-app@latest apex-cockpit-desktop
# choose: vanilla (no frontend framework), then point the frontend
# dist / dev path at a copy of the game files (same set as Capacitor www/)
cd apex-cockpit-desktop
# copy game files into the folder your tauri.conf.json names as
# "frontendDist" (e.g. ../www or ./www), set productName "Apex Cockpit",
# version "1.9.0", and window size ~1280x720 in src-tauri/tauri.conf.json
npm install
npm run tauri build
```

Installers land in `src-tauri/target/release/bundle/` (`.msi`/`.exe` on
Windows, `.dmg`/`.app` on macOS, `.deb`/`.AppImage` on Linux). Build on
each target OS (or CI per OS) — Tauri does not cross-compile installers
from one machine in the general case.

### Option B — Electron (bigger, bundles Chromium)

In a separate folder:

```bash
mkdir apex-cockpit-electron && cd apex-cockpit-electron
npm init -y
npm install --save-dev electron electron-builder
# copy the game files into app/ (same set as Capacitor www/)
```

Minimal `main.js` for the wrapper (not the game's `main.js`):

```js
const { app, BrowserWindow } = require('electron');
app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 1280, height: 720, autoHideMenuBar: true });
  win.loadFile('app/index.html');
});
```

Add to the wrapper's `package.json`:
`"main": "main.js"`, `"scripts": { "start": "electron .", "dist": "electron-builder" }`,
and a `build` section (`appId`, `productName: "Apex Cockpit"`, targets
`nsis` / `dmg` / `AppImage`). Then:

```bash
npm start        # run it
npm run dist     # build installers into dist/
```

Electron note: `file://` loading works for the wrapper because Electron
serves the files locally, but the service worker will not register —
that is fine, everything is already on disk. Saves persist in the app's
user-data directory across updates.

For most players the PWA install (above) is enough on desktop; wrap only
if you need store distribution (Microsoft Store / Mac App Store) or a
single-file download.

---

## Releasing a new version (version bump procedure)

The version lives in a few places that must agree. For a release
(e.g. 1.9.0 → 1.10.0):

1. **`sw.js`** — bump `APP_VERSION`. This is the one that matters for
   players: it names the cache, so installed PWAs pick up the update and
   show the "Update ready — RELOAD" toast. Never ship changed game files
   without bumping it, or offline players keep the old cache.
2. **`package.json`** — set `"version"` to match.
3. **`README.md`** — update the title line and the PWA/cache references
   that describe the current version (leave dated historical test-result
   lines alone).
4. **In-game string** — Settings → Help shows the version
   (`settings-version` in `index.html`, set in `main.js`); update both.
5. **`docs/CHANGELOG.md` / `docs/KNOWN_ISSUES.md`** — add the release
   entry / refresh the header.
6. If files were added/renamed, update the `PRECACHE` list in `sw.js`
   (every runtime asset must be listed) and re-check the total size.
7. Build the release ZIP with `./scripts/build-release-v2.sh` — it
   verifies every precache entry exists in the ZIP and refuses to ship
   `node_modules` or internal docs. Never include `node_modules/`
   (it is git-ignored; eslint is a dev-only dependency for `npm test` —
   run `npm install` once in a dev checkout to get it).
8. Deploy the unzipped folder to any static HTTPS host. Players get the
   update toast on their next online launch; no action needed from them
   beyond tapping RELOAD (or it applies next launch).

Save-format changes are separate: `SAVE_VERSION` in `js/save.js` only
changes when the save schema changes, and old saves must keep migrating.
