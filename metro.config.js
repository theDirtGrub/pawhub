// Dev-server config. The extra headers and .wasm support only matter for the
// in-browser preview (expo-sqlite's web build needs SharedArrayBuffer); the
// phone app is unaffected.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('wasm');
// The home server (server/) is a separate Node project; keep it out of the app bundle.
config.resolver.blockList = [
  ...[].concat(config.resolver.blockList ?? []),
  new RegExp(`^${path.join(__dirname, 'server').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/.*`),
];
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  middleware(req, res, next);
};

module.exports = config;
