# Packaging Narrato for macOS, iOS, and Android

The native apps are thin shells around the live deployment
(https://narrato-tau.vercel.app) — every web deploy updates all apps
instantly, no store releases needed for app changes.

| Platform | Tech | Why | Speech support |
| --- | --- | --- | --- |
| macOS | Electron (`desktop/`) | Chromium engine, same stack as Meeting AI | ✅ TTS, character voices · ⚠️ live-translation mic input not supported (Chromium speech service) — on-screen transcript via AI key still works |
| iOS | Capacitor / WKWebView (`ios/`) | Only engine Apple allows | ✅ TTS, character voices · ⚠️ mic speech recognition unsupported in WKWebView (translation tab shows a graceful message) |
| Android | Trusted Web Activity (`android-twa/`) | Runs in real Chrome | ✅ everything — TTS, mic translation, on-device translator |

## macOS (DMG) — built ✅

```bash
cd desktop
npm install
npx electron-builder --mac dmg            # arm64 + x64 DMGs in desktop/dist/
```

Artifacts: `desktop/dist/Narrato-1.0.0-arm64.dmg` (Apple Silicon),
`desktop/dist/Narrato-1.0.0.dmg` (Intel). They're signed with the local dev
certificate but **not notarized** — users right-click → Open on first launch
(same as Meeting AI). To notarize: add `notarize` config with your Apple ID
credentials in `desktop/package.json`.

## iOS (App Store)

The Xcode project is scaffolded in `ios/App/App.xcodeproj` with microphone
and speech-recognition usage descriptions already in Info.plist.

```bash
npx cap sync ios
open ios/App/App.xcodeproj
```

In Xcode: select your team under Signing & Capabilities → build to a device
or Archive → Distribute to App Store Connect. Requires an Apple Developer
account ($99/yr). Note Apple guideline 4.2 (minimum functionality) — web
wrappers are sometimes rejected; emphasize offline reading + native install
value in the review notes.

## Android (Play Store) — one command to build

Uses Bubblewrap (Google's official TWA tool). It offers to download the JDK
and Android SDK automatically on first run:

```bash
cd android-twa
npx @bubblewrap/cli build
```

It generates `app-release-signed.apk` + `app-release-bundle.aab` and an
`assetlinks.json`. Then:

1. Create a keystore when prompted (keep `android.keystore` safe — it's
   gitignored).
2. Copy the generated `assetlinks.json` content into
   `public/.well-known/assetlinks.json` in this repo and redeploy — this
   removes the browser bar by proving you own the site.
3. Upload the `.aab` to the Google Play Console ($25 one-time fee).
