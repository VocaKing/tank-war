# Steel Front Android — offline preview V1

## Scope
Built from main snapshot b3c0c78780f530900e9fcd1c5dd0406c317460ae. It bundles the complete Vite distribution,
not the live website. Existing Three.js rendering, Rapier WASM physics, touch
controls, garage, NPC battle and balance configuration remain the source of truth.
The app serves the same /tank-war/ base on the local HTTPS WebViewAssetLoader host.
The native updater uses INTERNET permission for GitHub release metadata and APK downloads. Gameplay remains offline; WebView navigation and resource requests outside the bundled origin are denied. Existing browser localStorage is NOT migrated automatically.

## Build
GitHub Actions "Steel Front Android APK" builds a debug-signed APK on branch
android/offline-v1 and verifies every file in dist is byte-identical inside it.
Download the workflow artifact and extract the APK. Sideload with Android's
installation prompt. No Android Studio needed for installing the APK.

For local development: Node 22, JDK 17, Android SDK 35, Gradle 8.11.1.
At repository root: npm ci && npm run build && node android/verify-web-assets.mjs
Then: gradle -p android :app:assembleDebug
Open android/ in Android Studio to inspect the native project; build dist first.
Gradle distribution can be installed separately; no binary wrapper is included.

## Preview limitations / acceptance
- Android 8+ minimum (API 26), GLES 3 capability required; updated Android System
  WebView and hardware acceleration needed. WebGL2 support is device-dependent.
- This is an offline hybrid app, NOT a C++/Vulkan rewrite.
- Landscape-only, default Low graphics follows existing mobile settings.
- Backgrounding requests a battle pause; resume requires manual unpause.
- Balance import/export uses Android's system document picker. Other browser
  profiles must export/import JSON manually.
- First build is a debug-signed preview. CI debug signing keys can differ between
  runs; uninstall/reinstall may erase app settings. A stable private release key
  is needed for update continuity and distribution. Never commit signing secrets.
- Device QA is required: cold start in airplane mode, all three maps and all 47
  garage entries, both thumb inputs, scope, skills, audio, balance file round trip,
  rotation, screen lock/background/return, 15-minute performance and memory soak.
- No live web deployment or original gameplay change beyond Android-only lifecycle
  and export hooks. This branch is not merged.

## Forged in Steel — native cold-start sequence
A native Canvas animation assembles a faceted steel insignia, reveals the
Steel Front wordmark with a restrained weld-spark/light sweep, then crossfades
into the first rendered garage frame. No video, network, sound or extra GPU
engine is required. Tap or Back skips once the garage reports ready; a slow
startup displays a real waiting message and exposes the WebView after 20 seconds
rather than concealing errors. Android animation scale zero disables the
cinematic timing. This plays on cold start (and renderer recovery), not every
return from the editor or background. Visual and lifecycle QA on a device is
still required.

### FORGE / 02 — cinematic upgrade (preview.3)
Original native vector animation: perspective hangar and shadowed tank motif,
foreground shutter reveal, staggered perspective plate assembly, layered steel
chamfers and milling marks, gold spine lock, deterministic ballistic sparks,
rotating engraved ring and title reflection. The cinematic lasts 3.55 seconds
when the garage is ready, with a 540 ms crossfade, and can be skipped after
readiness. It honors reduced animations; the loading indicator reflects actual
readiness. After the cinematic, waiting redraws are capped at 10 Hz. No new
asset files, permissions, game mechanics or remote dependencies were added.
Native rendering remains subject to on-device visual and performance testing.

## Android preview.4 — radial touch HUD
Circular movement and firing controls, upper-left scope/active-skill annular
sectors and three lower-left equipment sectors (original slots, not hard-coded
repairs), compact ammo top-left, vehicle state bottom-center, and a collapsed
top-right secondary menu (auto-collapse after selection or 5 seconds).
Garage > 自定义战斗按键 / Controls opens a live geometry editor. Each control
(including expanded actions and status) can move and resize independently.
Fire-ring linkage is enabled by default for whole-group move/scale; uncheck to
adjust individually. Save persists normalized positions and scales locally;
Cancel discards changes; Default restores defaults when saved. Layout clamps
to the visible viewport. Original desktop bindings and gameplay unchanged.

## Preview.5 — native update channel
The app checks once after the garage loads and offers a manual Check for Updates
button. Only VocaKing/tank-war public releases tagged android-v<versionCode>
and containing SteelFront-Android.apk with a SHA-256 digest are eligible.
Download is user-approved, cancellable, bounded, restricted to HTTPS GitHub
release hosts, and verified for exact size, SHA-256, package name, version,
and matching installed signing certificate before Android's installer opens.
No silent installation. No connection is required to play.
The automatic signed-release publishing step is inactive until repository
Actions secrets SF_ANDROID_KEYSTORE_B64, SF_ANDROID_STORE_PASSWORD,
SF_ANDROID_KEY_PASSWORD and SF_ANDROID_KEY_ALIAS are configured by the owner.
Keep a secure backup of the key; never commit it. Debug builds do not share a
reliable signing key. Install the permanent-key edition once (uninstall the
old preview if signatures differ, which erases local data; export balance
first). Each future release must increment versionCode. Public download:
https://github.com/VocaKing/tank-war/releases/download/android-v<versionCode>/SteelFront-Android.apk
The signed channel and real-device installation flow require testing after
the key is configured. This is full APK replacement, not differential asset
patching or Google Play's in-app update API.

## Preview.6 — independent mobile graphics controls
Garage > Graphics settings. Performance / Balanced / High / Ultra presets,
independent scene quality, 40–100% native display render scale, 1K/2K terrain
textures where available, 1024–3072 near shadow map, post-processing and render
FPS cap. Mobile no longer uses the fixed 0.85 CSS pixel ratio. Resolution is
bounded by four million pixels and GPU buffer limits. Settings persist locally.
New installs default to medium scene detail; saved scene choices remain.
High scene detail uses the existing richer vegetation/terrain world generation
(including scenery layout differences) and post may be disabled independently.
Resolution and render cap apply to the garage; world settings apply to the next
battle. FPS cap throttles rendering, not simulation. No claim of a measured FPS
or device performance; test on real hardware. No assets removed.

## Preview.7 — showroom-first mobile garage
The mobile main screen now exposes the live 3D canvas by default. Compact
header, selected vehicle identity and three key stats, four navigation
buttons, and a single deploy action. Vehicle library (search and tier
filter), full stats and skills, settings, original ammo/loadout, armor view,
balance editor, graphics, control layout and update checker remain accessible.
The vehicle camera frames the actual model bounding envelope in the free
viewport, and full-screen inspection has a separate return button. The garage
uses an industrial environment, slow auto-orbit until drag, and retains the
original detailed vehicle assets. Native Back closes drawers and dialogs.
No battle mechanics or desktop layout changes intended.
