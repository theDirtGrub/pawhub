# PawHub

A pet care app for Android, styled like a black hacker terminal. It keeps each pet's profile,
photos, training, toys, records and appointments in one place.

PawHub works fully offline on the phone. If you want a backup, it can also sync with a small
server you run at home. Nothing goes to a cloud service.

It's written in TypeScript with React Native and Expo, and it's built locally with Android Studio.

## Features

| Area | What it does |
|---|---|
| Pets | Profile, photo, colour, birthday or gotcha day, breed, weight, microchip and notes |
| Photos | Camera or gallery, captions, favourites, and a full-screen viewer you can swipe through |
| Training | Goals with milestones, a session log, and rewards ranked by what works |
| Toys | Inventory, a one-tap "played" log, and which toy types get used and which last |
| Records | Scan paperwork or import PDFs and images, with categories and "due soon" reminders |
| Appointments | Vet visits, grooming and more (phone calendar sync is built in but switched off for now) |
| Your data | "Export my data" saves everything, photos included, to one file |
| Home server | Optional backup and sync with your own server (see below) |
| Look | Green or grey skin, five home screen pictures, and a matching app icon |

Dates show as MM-DD-YYYY by default; DD-MM-YYYY can be picked in settings.

## Two builds

| Build | App id | Who it's for |
|---|---|---|
| **PawHub Beta** | `com.pawhub.app.beta` | Testers. Starts with everything stored only on the phone; a home server can be connected in settings. |
| **PawHub** | `com.pawhub.app` | The owner's copy. Syncs with the owner's home server. |

Both come from the same code (`app.config.js` picks the build) and can be installed side by side.

## Home server (optional)

The [`server/`](server/) folder is a small Docker server that each household runs for itself.
It keeps your pets' records and the photos and documents you add in PawHub, not the rest of
your camera roll. The phone stays the working copy and syncs whenever it can reach the server:
on home Wi-Fi, or from anywhere if you add Tailscale.

```bash
cd server
./setup.sh
```

The script starts the server and shows a QR code. Scan it with your phone to pair. The full
guide is in [server/README.md](server/README.md). Each beta release also includes the server
as `pawhub-server.zip`.

## Install the beta

Download the APK from the [latest release](../../releases) onto an Android phone running
Android 7 or newer, and open it. `HOW-TO-INSTALL.txt` in the release walks through it.

## Permissions

- **Camera and photos:** asked for only when you take or pick a photo or scan a document.
- **Calendar:** declared, but never requested while calendar sync is off.
- **Internet:** used only to reach your own home server, and only if you connect one.

## Verify the APK

Each release includes a `SHA256.txt`. On a Mac or Linux:

```bash
shasum -a 256 pawhub-beta-*.apk
```

The output must match `SHA256.txt` exactly. Every APK is signed with the same certificate
(`CN=PawHub`, SHA-256 `f5495ec72f33f15c19bb25f56c9e3b979c2b679bde9da9e96dd0d005f217ad9b`), and
Android refuses an update signed with any other key.

Releases are tagged in git as `vVERSION-beta.BUILD` (for example `v0.2.0-beta.2`), so you can
read the exact code behind the APK you have.

## Build it yourself

You need Node.js, and Android Studio for the Android SDK and Java.

```bash
npm install                     # libraries, at the versions in package-lock.json
npx tsc --noEmit && npx expo lint
npx expo start --web            # preview in the browser
npx expo run:android            # debug build onto a phone over USB
```

To build a signed release APK:

```bash
scripts/setup-signing.sh        # once: creates your own signing key outside the project
scripts/build-apk.sh beta       # or: scripts/build-apk.sh personal
```

Your APK will carry your own signature, not the owner's. `android/` is generated on every
build and isn't stored in the repo.

For the server, see "For developers" in [server/README.md](server/README.md).

## Project layout

```
src/app/            screens (each file is a route)
  index.tsx         home screen
  settings.tsx      storage, home server pairing, skin, icon, dates, export
  pair.tsx          opens settings from the server's pairing QR code
  pet/              new pet form and each pet's tabs
src/store/          on-phone database (works offline)
src/lib/            sync, server client, files, export, icon, calendar, dates
src/components/     shared UI pieces
src/theme.ts        colours and fonts for each skin
server/             the home server (Docker)
scripts/            APK build, signing setup, icon drawing
docs/               install guide shipped with each beta
CHANGELOG.md        what changed in each version
```
