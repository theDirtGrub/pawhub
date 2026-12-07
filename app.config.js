// Build variants. app.json holds the base config; this file adjusts it.
//   (default)          your own build: syncs with the home server
//   APP_VARIANT=beta   tester build: separate app id (installs next to yours),
//                      starts in local storage; testers can pair their own server.
//                      Its own link scheme (pawhub-beta://), so pairing links
//                      open the right app when both are installed.
// scripts/build-apk.sh sets APP_VARIANT and PAWHUB_VERSION_CODE (Android
// only installs an update over an older APK when versionCode goes up).
const IS_BETA = process.env.APP_VARIANT === 'beta';

module.exports = ({ config }) => ({
  ...config,
  name: IS_BETA ? 'PawHub Beta' : config.name,
  scheme: IS_BETA ? 'pawhub-beta' : config.scheme,
  ios: { ...config.ios, bundleIdentifier: IS_BETA ? 'com.pawhub.app.beta' : config.ios.bundleIdentifier },
  android: {
    ...config.android,
    package: IS_BETA ? 'com.pawhub.app.beta' : config.android.package,
    versionCode: process.env.PAWHUB_VERSION_CODE ? Number(process.env.PAWHUB_VERSION_CODE) : config.android.versionCode,
  },
  extra: {
    ...config.extra,
    variant: IS_BETA ? 'beta' : 'personal',
    // only present in builds from scripts/build-apk.sh
    ...(process.env.PAWHUB_VERSION_CODE ? { buildNumber: process.env.PAWHUB_VERSION_CODE } : {}),
  },
});
