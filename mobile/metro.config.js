const { getDefaultConfig } = require("expo/metro-config");

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Keep package exports enabled (required by Expo 58 @expo/metro-runtime for react-native/setup-env)
// while adding .cjs support for Firebase JS SDK v11.
config.resolver.sourceExts.push("cjs");

module.exports = config;
