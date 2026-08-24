const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// Migrations are .js modules exporting SQL strings rather than .sql files on
// purpose: a React Native bundle has no filesystem to read them from, and the
// Node check harness has to run the exact same text the phone does.
module.exports = config;
