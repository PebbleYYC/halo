// Metro, with the Body map's files bundled as assets: its page (.html), three.js (.bmjs, so Metro doesn't compile it
// as app code) and the anatomy (.bmd). The screen unpacks them with expo-asset and the WebView reads them from disk.
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push("html", "bmjs", "bmd");

module.exports = config;
