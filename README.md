# PawHub (Android app)

A shared space for everything about your pets: profiles, photos, training, toys, records and
appointments. It runs on Android phones such as the Galaxy S24+ and Pixel, and it looks like a
black hacker terminal.

It's written in TypeScript with React Native 0.88 and the Expo SDK 58 libraries, and it's
built locally with Android Studio's Gradle. Nothing is built in or sent to a cloud service.

## Two builds of the same code

| | App id | Storage |
|---|---|---|
| **PawHub Beta** (for testers) | `com.pawhub.app.beta` | Starts with everything only on the phone. Testers can connect their own home server. |
| **PawHub** (the owner's copy) | `com.pawhub.app` | On the phone, plus sync with the owner's home server. |

Both come from this code. `app.config.js` picks the variant with `APP_VARIANT=beta`, and
`src/lib/storageMode.ts` starts the beta in local mode.

## Your own home server (optional)

[`server/`](server/) is a small Docker server that each household runs for itself. It keeps
the records, plus the photos and documents added in PawHub (not the rest of the camera roll).
The phone stays the working copy and syncs whenever it reaches the server: on home Wi-Fi, or
from anywhere once Tailscale is added. Setup is one command, `./setup.sh`, and pairing is a QR code.
See [server/README.md](server/README.md).

## What's in it

| Area | Features |
|---|---|
| Pets | Several pets, each with a profile, photo, colour, birthday or gotcha day, microchip and notes |
| Photos | Camera or gallery, grid, favourites, captions, a full-screen viewer you can swipe through, share |
| Training | Goals with milestones, a session log (reward used plus a 1–5 rating), and rewards ranked by what works |
| Toys | Inventory by type and a one-tap "played" log; insights on the most-used and longest-lasting toy types |
| Records | Scan paper with the camera or import PDFs and images; categories (vet, vaccine, adoption…) and "due soon" |
| Appointments | Vet visits, grooming and more. Phone calendar sync is built in but switched off (`CALENDAR_SYNC` in `src/lib/calendar.ts`) |
| Your data | "Export my data" saves everything, photos included, into one JSON file through the share sheet |
| Look | Green or grey skin, five block-art home screen pictures, and a launcher icon you can switch between them (in the skin's colour) |
| Home server | Optional self-hosted backup and sync of records, photos and documents (see below) |

## Permissions

- **Camera and photos:** asked for only when you take or pick a photo or scan a document.
- **Calendar:** declared by the calendar library, but never requested while calendar sync is off.
- **Internet:** every React Native app declares it. It's used only to reach your own home server, and only if you connect one. In local mode the sync engine never runs.

## Verify the APK you downloaded

Each beta APK is shared together with a `SHA256.txt` file. On a Mac, check it with:

```bash
shasum -a 256 pawhub-beta-0.1.0-1.apk
```

The output must match `SHA256.txt` exactly. Every APK is also signed with the same certificate,
which shows as `CN=PawHub` (SHA-256 `f5495ec72f33f15c19bb25f56c9e3b979c2b679bde9da9e96dd0d005f217ad9b`).
Android refuses an update signed with any other key.

Each release is tagged in git (for example `v0.1.0-beta.1` = version 0.1.0, build 1), so you can
read exactly the code that went into the APK you have.

## Build it yourself

You need Node.js, and Android Studio for the Android SDK and Java.

```bash
npm install                                       # exact library versions from package-lock.json
npx tsc --noEmit && npx expo lint                 # typecheck and lint
npx expo start --web                              # browser preview at http://localhost:8081
npx expo run:android                              # debug build onto a phone over USB
```

To build a signed release APK:

```bash
scripts/setup-signing.sh      # once: creates your own signing key outside the project
scripts/build-apk.sh beta     # or: scripts/build-apk.sh personal
```

Your APK won't be byte-identical to the published one, and it will carry your own signature, not
the owner's. To check the published APK, compare the checksum and signature as described above.

`android/` isn't in the repo: it is generated from `app.json` and the config plugins on every
build, so never edit it by hand.

## Code map

```
src/app/                   screens (Expo Router: each file is a route)
  index.tsx                terminal home: boot animation, then the pets/ tree
  pair.tsx                 pairing link (pawhub://pair?url=…&code=…) from the server's QR code
  settings.tsx             storage mode, server pairing, skin, icon, dates, export
  pet/new.tsx              create a pet
  pet/[id]/                per-pet tabs: profile, photos, training, toys, records
src/store/                 local SQLite store (offline-first) and the data model
src/lib/
  storageMode.ts           local only vs home server
  sync.tsx, api.ts         sync engine and home server client
  files.ts                 photos and documents on the phone
  exportData.ts            "export my data"
  appIcon.ts               switchable launcher icon
  calendar.ts              phone calendar sync (switched off)
  appInfo.ts               version and build number shown in the app
src/components/            UI kit, splash art, pet form
src/theme.ts               every colour and font (skins)
plugins/                   config plugin that signs release builds with the owner's key
scripts/                   build-apk.sh, setup-signing.sh, make-icons.py
app.config.js              the beta and owner variants
CHANGELOG.md               what changed in each version
docs/HOW-TO-INSTALL.txt    install guide for testers
server/                    the self-hosted home server (Docker); see server/README.md
```
