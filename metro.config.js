const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);

// Ensure SVG files are included as assets
config.resolver.assetExts.push("svg");

module.exports = withNativeWind(config, { input: "./global.css" });
