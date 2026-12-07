// app.json holds the app's config; this file only adds what differs per build.
//
//   release APK (scripts/build-apk.sh sets PAWHUB_VERSION_CODE):
//     "PawHub Beta", com.pawhub.app.beta, the app testers install
//   development build (npx expo run:android, the web preview):
//     "PawHub Dev", com.pawhub.app.dev, link scheme pawhub-dev://
//     Debug builds are signed with a different key than release APKs, so with
//     the same app id Android would refuse them or offer to uninstall the real
//     app (and its data). A separate id lets both sit side by side.
//
// Android only installs an update over an older APK when versionCode goes up;
// build-apk.sh raises it by one per build (build-numbers/beta).
const IS_RELEASE = !!process.env.PAWHUB_VERSION_CODE;

module.exports = ({ config }) =>
  IS_RELEASE
    ? {
        ...config,
        android: { ...config.android, versionCode: Number(process.env.PAWHUB_VERSION_CODE) },
        extra: { ...config.extra, buildNumber: process.env.PAWHUB_VERSION_CODE },
      }
    : {
        ...config,
        name: 'PawHub Dev',
        scheme: 'pawhub-dev',
        ios: { ...config.ios, bundleIdentifier: 'com.pawhub.app.dev' },
        android: { ...config.android, package: 'com.pawhub.app.dev' },
      };
