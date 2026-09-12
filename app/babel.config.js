module.exports = function (api) {
  api.cache(true);
  return {
    // babel-preset-expo auto-detects react-native-worklets (used by both
    // react-native-executorch and react-native-reanimated) and injects its
    // babel plugin itself — do not also add it manually here, or it runs
    // twice.
    presets: ['babel-preset-expo'],
  };
};
