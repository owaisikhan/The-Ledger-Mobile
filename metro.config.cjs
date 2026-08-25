const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// expo-sqlite's web build imports a .wasm file. Android and iOS use the native
// SQLite and never touch it, but Metro resolves every platform's imports when
// it bundles for the web, and without this the export fails on a file it does
// not consider an asset. Harmless on native; required to render these screens
// in a browser, which is how they get looked at during development.
config.resolver.assetExts = [...config.resolver.assetExts, "wasm"];

module.exports = config;
