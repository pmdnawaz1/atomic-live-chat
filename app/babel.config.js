module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // Required by react-native-worklets, which react-native-executorch uses
    // to run model generation off the JS thread.
    plugins: ['react-native-worklets/plugin'],
  };
};
