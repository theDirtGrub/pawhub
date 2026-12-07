#!/bin/zsh
# One-time: create your release signing key and tell Gradle where it is.
#   - key:      ~/pawhub-keys/pawhub-release.jks
#   - settings: ~/.gradle/gradle.properties (PAWHUB_* lines)
# The password is typed here, never echoed, and never stored in the project.
# BACK UP the .jks file and the password: without them nobody can update the app.
set -e
source ~/.zshrc 2>/dev/null || true

KEYDIR="$HOME/pawhub-keys"
KEY="$KEYDIR/pawhub-release.jks"
PROPS="$HOME/.gradle/gradle.properties"

if [ -f "$KEY" ]; then
  echo "A key already exists at $KEY; not touching it."
  exit 1
fi
if grep -q '^PAWHUB_STORE_FILE=' "$PROPS" 2>/dev/null; then
  echo "$PROPS already has PAWHUB_* settings; not touching it."
  exit 1
fi

while true; do
  read -rs "PW?Choose a password for the signing key (6+ characters): "; echo
  read -rs "PW2?Type it again: "; echo
  [ "$PW" = "$PW2" ] && [ ${#PW} -ge 6 ] && break
  echo "Didn't match or too short; try again."
done

export PW # read by keytool via -storepass:env, so it never shows in the process list
mkdir -p "$KEYDIR" "$HOME/.gradle"
chmod 700 "$KEYDIR"
keytool -genkeypair -storetype PKCS12 -keystore "$KEY" -alias pawhub \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass:env PW -keypass:env PW -dname "CN=PawHub" >/dev/null 2>&1
chmod 600 "$KEY"

{
  echo ""
  echo "# PawHub release signing (scripts/setup-signing.sh)"
  echo "PAWHUB_STORE_FILE=$KEY"
  echo "PAWHUB_STORE_PASSWORD=$PW"
  echo "PAWHUB_KEY_ALIAS=pawhub"
  echo "PAWHUB_KEY_PASSWORD=$PW"
} >> "$PROPS"
chmod 600 "$PROPS"
unset PW PW2

echo ""
echo "Done. Key: $KEY"
echo "Now back up that file AND the password (e.g. in your password manager)."
