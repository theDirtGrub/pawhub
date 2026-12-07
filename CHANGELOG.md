# PawHub changelog

What changed in each version, newest first. This file goes into the shared
folder next to the APK, so testers can see what's new.

Version numbers are MAJOR.MINOR.PATCH, and "beta" means the tester build.
While the number starts with 0, the app is in testing:
- the middle number goes up for new features
- the last number goes up for fixes only

Every build also has a build number that goes up by one each time. You can see
both in the app: on the boot screen and at the bottom of settings.

## [Unreleased]

### Changes
- The server's pairing page now has a single "open in pawhub" button.

## [0.2.0] - 2026-12-07

### Features
- Back up to your own home server (optional). If you run Docker at home, the new
  PawHub server keeps a copy of your pets' records and of the photos and documents you add
  in PawHub. It never touches the rest of your camera roll.
  - Setup: unzip `pawhub-server.zip` from the shared folder and run `./setup.sh`.
    Details are in its README.
  - Pair your phone by scanning the QR code the server shows, or in settings → home server.
  - The app keeps working offline and catches up when it can reach the server.
  - Works on your home Wi-Fi. Add Tailscale later to sync from anywhere.
- The app icon now follows the skin: it turns grey with the grey skin.

## [0.1.0] - 2026-12-07

First beta for friends and family.

### Features
- Pet profiles with a birthday or gotcha day, breed, weight, microchip and notes.
- Photo album per pet:
  - take photos or pick them from the gallery
  - tap a photo to enlarge it, then swipe through the rest
  - add captions and mark favourites
- Training: goals with milestones, a session log, and rewards ranked by what works.
- Toy inventory: see which toys get used and which ones last.
- Records: vet papers, vaccinations and adoption papers, with scanning and expiry reminders.
- Appointments for vet visits, grooming and more.
- Export my data (settings → your data): saves everything, photos included, to one file you can keep.
- Terminal look with a green or grey skin, and five home screen pictures.
- Pick the app icon from the five home screen pictures (settings → app icon).
- `$ cd home` at the bottom of the file tree goes back to the start screen.
- US dates (MM-DD-YYYY) by default; DD-MM-YYYY in settings.

### Good to know
- Everything is stored only on your phone. Uninstalling the app deletes it, so export your data now and then.
- The app can't read an export back in yet.
- Appointments stay in PawHub; they aren't added to your phone's calendar yet.
