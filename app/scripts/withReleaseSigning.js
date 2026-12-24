const { withAppBuildGradle } = require('expo/config-plugins');

function configure(source) {
  if (source.includes('PSAI_UPLOAD_STORE_FILE')) return source;
  const debugRelease = /(release\s*\{\s*(?:\/\/[^\n]*\n\s*)*)signingConfig signingConfigs\.debug/;
  if (!debugRelease.test(source) || !source.includes('signingConfigs {')) {
    throw new Error('Review Android release signing after the Gradle template change');
  }
  return source.replace(debugRelease, '$1signingConfig signingConfigs.release').replace(
    'signingConfigs {',
    `signingConfigs {
        release {
            storeFile file(System.getenv('PSAI_UPLOAD_STORE_FILE') ?: 'missing-upload-key.p12')
            storePassword System.getenv('PSAI_UPLOAD_PASSWORD')
            keyAlias 'upload'
            keyPassword System.getenv('PSAI_UPLOAD_PASSWORD')
        }`
  );
}

module.exports = (config) =>
  withAppBuildGradle(config, (config) => {
    config.modResults.contents = configure(config.modResults.contents);
    return config;
  });
module.exports.configure = configure;
