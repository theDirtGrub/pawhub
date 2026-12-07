// Version shown in the app and written into exports.
//   version: app.json "version" (semver; bump it per release, see CHANGELOG.md)
//   build:   Android versionCode of a release APK (from scripts/build-apk.sh), "dev" otherwise
import Constants from 'expo-constants';

const extra = Constants.expoConfig?.extra ?? {};

export const APP_VERSION: string = Constants.expoConfig?.version ?? '0.0.0';
export const APP_BUILD: string = typeof extra.buildNumber === 'string' ? extra.buildNumber : 'dev';
/** Release stage shown after the version. Set it to '' when the app leaves testing. */
export const RELEASE_CHANNEL = 'beta';

/** e.g. "v0.2.0-beta (build 2)" */
export const versionLabel = () => `v${APP_VERSION}${RELEASE_CHANNEL ? `-${RELEASE_CHANNEL}` : ''} (build ${APP_BUILD})`;
