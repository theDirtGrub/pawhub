# building pawhub on this mac with android studio

everything here stays on your mac: no code uploads, and you hold the signing key.
you won't write code in android studio. it provides the android sdk, the java
toolchain and the emulator. the app is still edited and run from this folder.

## 1. install android studio (one time, ~10-15 gb)

1. download the **mac with apple chip** version from https://developer.android.com/studio
   (or in terminal: `brew install --cask android-studio`).
2. open it and pick **standard** setup. accept the sdk licences when asked.
   it downloads the sdk to `~/Library/Android/sdk`.
3. in android studio: **more actions → sdk manager → sdk tools**, make sure these are ticked:
   - android sdk platform-tools
   - android sdk command-line tools (latest)
   - android emulator

## 2. tell the terminal where the tools are (one time)

add these lines to the end of `~/.zshrc`, then open a new terminal window:

```sh
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
export ANDROID_HOME="$HOME/Library/Android/sdk"
export PATH="$PATH:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools"
```

check it worked: `adb version` and `java -version` should both print a version.

## 3. get your phone ready (once per phone)

- s24+: settings → about phone → software information → tap **build number** 7 times.
- pixel: settings → about phone → tap **build number** 7 times.
- then settings → developer options → turn on **usb debugging**.
- plug the phone in with a usb-c data cable and tap **allow** on the phone.
- `adb devices` should list it.

## 4. run it on your phone while developing

```sh
cd ~/Desktop/pawhub/pawhub
npx expo run:android
```

the first run creates an `android/` folder and takes several minutes. later runs are quick.
this is a **debug** build: it loads the code from your mac, so the phone and mac must be on
the same wi-fi (or usb), and edits show up instantly.

## 5. make an apk you can hand to someone (the other pixel)

```sh
npx expo run:android --variant release
```

the file ends up at `android/app/build/outputs/apk/release/app-release.apk`.
send it (airdrop to a mac, google drive, signal, etc.), open it on the phone, allow the
install. this build runs on its own, no mac needed.

**signing key:** set up your own key before you give the apk to anyone (see below).
android only installs an update if it was signed with the same key as the copy already on
the phone. switching keys later means uninstalling, which wipes anything not synced yet.

## 6. emulator (optional)

android studio → **more actions → virtual device manager → create device** → pixel.
start it, then `npx expo run:android` installs onto it like a phone.

## signing key (to set up before sharing)

android studio and the sdk must be installed first. then claude can generate the key and
wire it into the build. store the key file and its password somewhere safe (a password
manager plus a backup): it can't be recovered if lost.
