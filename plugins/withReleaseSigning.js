// Signs release builds with the owner's own key, read from Gradle properties
// kept OUTSIDE the project (~/.gradle/gradle.properties):
//
//   PAWHUB_STORE_FILE=/Users/<you>/pawhub-keys/pawhub-release.jks
//   PAWHUB_STORE_PASSWORD=...
//   PAWHUB_KEY_ALIAS=pawhub
//   PAWHUB_KEY_PASSWORD=...
//
// Without those properties, release builds fall back to the debug key (fine
// on your own phone, but never share such an APK: updates would not install).
// android/ is generated, so this patch is re-applied on every prebuild.
const { withAppBuildGradle } = require('expo/config-plugins');

const SIGNING = `
        release {
            if (findProperty('PAWHUB_STORE_FILE')) {
                storeFile file(findProperty('PAWHUB_STORE_FILE'))
                storePassword findProperty('PAWHUB_STORE_PASSWORD')
                keyAlias findProperty('PAWHUB_KEY_ALIAS')
                keyPassword findProperty('PAWHUB_KEY_PASSWORD')
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (src.includes('PAWHUB_STORE_FILE')) return cfg;

    // 1. Add a release signing config after the debug one.
    const debugBlock = /(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/;
    if (!debugBlock.test(src)) throw new Error('withReleaseSigning: signingConfigs.debug not found in app/build.gradle');
    src = src.replace(debugBlock, `$1${SIGNING}`);

    // 2. Use it for release builds when the key is configured.
    const releaseUse = /(release\s*\{[^{}]*?)signingConfig signingConfigs\.debug/;
    if (!releaseUse.test(src)) throw new Error('withReleaseSigning: release signingConfig not found in app/build.gradle');
    src = src.replace(
      releaseUse,
      "$1signingConfig findProperty('PAWHUB_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
    );

    cfg.modResults.contents = src;
    return cfg;
  });
};
