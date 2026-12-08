# The Android app

open.parlor on Google Play is a **Trusted Web Activity**: a small Android app that opens the parlor
full-screen in Chrome's engine, with no address bar. Everything in it is the live site, so a deploy
of the site is a new version of the app at once; the app itself only needs a new release when its
name, icon, colours or package change.

What's here:

| File | What it is |
| --- | --- |
| `twa-manifest.json` | The app, as [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap) builds it: package `dev.mnix.parlor`, the parlor's colours and icons, notifications on, three shortcuts (Tower of Ryan, open tables, the leaderboard). |
| `configure.mjs` | Points it at the parlor's address (and another package name, if you want one). |
| `.gitignore` | Keeps out what Bubblewrap generates, the builds, and the signing key. |

And in the rest of the repository:

- `packages/server/src/android.ts`: `/.well-known/assetlinks.json`, the site's word that the app is
  its own. Without it Android opens the app with Chrome's bar along the top.
- `packages/web/public/manifest.webmanifest`: an `id`, separate `any` / `maskable` / `monochrome`
  icons (Android 13's themed icons use the monochrome one), categories, and the same shortcuts.

## Before you start

- **Node 18 or later.**
- **Bubblewrap:** `npm install -g @bubblewrap/cli`. The first time it runs it offers to download a
  JDK 17 and the Android command-line tools for itself; say yes unless you already have both.
- **The parlor deployed** on its own address over HTTPS (Railway's, or your own domain). The app
  is tied to that address: choose the one you'll keep.

## Build it

```sh
# 1. Point the app at the parlor (once).
node android/configure.mjs --host parlor.example.com

cd android

# 2. A signing key (once). Keep this file and its password somewhere safe, outside the repository:
#    every update must be signed with it.
keytool -genkeypair -v -keystore parlor-upload.keystore -alias parlor \
  -keyalg RSA -keysize 2048 -validity 10000

# 3. The Android project, from twa-manifest.json (again whenever twa-manifest.json changes).
bubblewrap update

# 4. The app: app-release-bundle.aab (for Google Play) and app-release-signed.apk (to try on a phone).
bubblewrap build
```

## Link the site to the app

Android only shows the app without an address bar once the site vouches for it.

1. The key's fingerprint:
   ```sh
   keytool -list -v -keystore parlor-upload.keystore -alias parlor | grep SHA256
   ```
2. On the server (Railway: the service → **Variables**), then deploy:
   ```
   CARDROOM_ANDROID_PACKAGE=dev.mnix.parlor
   CARDROOM_ANDROID_FINGERPRINTS=AB:CD:...:EF
   ```
3. Check `https://parlor.example.com/.well-known/assetlinks.json` shows the package and fingerprint.

Once the app is on Google Play with **Play App Signing** (the default), Google re-signs it with a key
of its own. Add that one too: Play Console → your app → **Test and release → App integrity → App
signing**, copy the *App signing key certificate* SHA-256, and set both, comma-separated:

```
CARDROOM_ANDROID_FINGERPRINTS=<your upload key>,<Play's app signing key>
```

## Try it on a phone

Turn on USB debugging on an Android phone, plug it in, and:

```sh
adb install app-release-signed.apk
```

Opened with no address bar: linked. With a bar along the top: the asset links aren't right yet
(the address, the package, or a fingerprint; Chrome caches them for a while, so reinstall after
fixing). Worth trying on a real phone, a cheap one if you can:

- Tower of Ryan's 3-D field (it falls back to the flat board if the phone can't keep up).
- The back button inside a game and on its sheets.
- Notifications: Android 13 and later ask for permission the first time.
- A table over wifi, and a run picked up after closing the app.

## A new version of the app

Only for changes to the app itself (name, icons, colours, shortcuts, package). Raise
`appVersionCode` (and `appVersionName`) in `twa-manifest.json`, then `bubblewrap update` and
`bubblewrap build`, and upload the new `.aab`.

## Google Play: what isn't code

- **A developer account** (a one-time fee). A new *personal* account has had to run a closed test
  with at least 12 testers for 14 days before it can publish to everyone; check the Play Console for
  what it asks now. An organisation account doesn't.
- **Content rating questionnaire.** Answer it honestly about the drinking games, the names of some
  games, chat between players, and the shooter. Hiding some of them in the app is an option.
- **People's content.** Players chat, name themselves and draw: Play wants a way to report and
  block (the parlor has reporting and muting) and a privacy policy, linked from the listing.
- **Data safety form.** What's kept: a player cookie, names on the leaderboard, push subscriptions,
  table chat, bug reports. Play asks for a way to have your data deleted.
- **The GPL shooter** (`packages/wasm`): the app only shows the site, so nothing of it is in the
  app's package; if that ever changes, its source must be offered with it.
- **The store listing:** a 512 × 512 icon (`packages/web/public/icons/icon-512.png`), a 1024 × 500
  feature graphic, phone screenshots, and the descriptions.
