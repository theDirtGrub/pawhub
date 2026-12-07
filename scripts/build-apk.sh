#!/bin/zsh
# Build a signed release APK locally with Gradle (Android Studio's toolchain).
#
#   scripts/build-apk.sh          beta: "PawHub Beta" for testers (local storage; can pair their own server)
#   scripts/build-apk.sh personal your own build, syncs with the home server
#
# Needs the release key set up in ~/.gradle/gradle.properties (see
# plugins/withReleaseSigning.js). The APK lands in apk/.
set -e
source ~/.zshrc 2>/dev/null || true
cd "${0:A:h}/.."

VARIANT=${1:-beta}
case $VARIANT in
  beta) export APP_VARIANT=beta ;;
  personal) unset APP_VARIANT ;;
  *) echo "usage: scripts/build-apk.sh [beta|personal]"; exit 1 ;;
esac

if ! grep -q '^PAWHUB_STORE_FILE=' ~/.gradle/gradle.properties 2>/dev/null; then
  echo "No release key in ~/.gradle/gradle.properties (PAWHUB_STORE_FILE etc.)."
  echo "Set one up first; see plugins/withReleaseSigning.js."
  exit 1
fi

VERSION=$(node -p "require('./app.json').expo.version")
if ! grep -q "^## \[$VERSION\]" CHANGELOG.md; then
  echo "CHANGELOG.md has no section for $VERSION. Add one (or bump the version in app.json) first."
  exit 1
fi

# Build number (Android versionCode): a counter per variant in ./build-numbers/ that goes up
# by one per successful build. It must only ever go up, or phones refuse the
# update, so never lower it by hand.
LAST=$(cat "build-numbers/$VARIANT" 2>/dev/null || echo 0)
BUILD=$((LAST + 1))
export PAWHUB_VERSION_CODE=$BUILD

CI=1 npx expo prebuild --clean --platform android
(cd android && ./gradlew assembleRelease)

mkdir -p apk
OUT="apk/pawhub-$VARIANT-$VERSION-$BUILD.apk"
cp android/app/build/outputs/apk/release/app-release.apk "$OUT"
echo $BUILD > "build-numbers/$VARIANT"   # only after a successful build
(cd apk && shasum -a 256 "${OUT:t}" > SHA256.txt)   # testers check their download against this
cp CHANGELOG.md apk/CHANGELOG.md   # upload these next to the APK
if [ "$VARIANT" = beta ]; then
  cp docs/HOW-TO-INSTALL.txt apk/HOW-TO-INSTALL.txt
  # Testers who want their own home server get it as a zip next to the APK
  # (never with anyone's settings, data or Tailscale identity in it).
  rm -f apk/pawhub-server.zip
  zip -qr apk/pawhub-server.zip server -x 'server/node_modules/*' 'server/data/*' 'server/.env' 'server/tailscale/state/*' '*.DS_Store'
fi

# Leave android/ set up for your own phone again, so `npx expo run:android` works as before.
if [ "$VARIANT" = beta ]; then
  unset APP_VARIANT PAWHUB_VERSION_CODE
  CI=1 npx expo prebuild --clean --platform android >/dev/null
fi

echo "\nBuilt $OUT (v$VERSION, build $BUILD)"
echo "Upload everything in apk/ (APK, SHA256.txt, CHANGELOG.md, HOW-TO-INSTALL.txt, pawhub-server.zip) to the shared folder."
