module.exports = {
  testMatch: ['<rootDir>/src/**/*.test.ts'],
  // Expo rewrites EXPO_PUBLIC_* reads to this ESM module in development.
  transformIgnorePatterns: ['/node_modules/(?!expo/virtual/env[.]js$)'],
  // babel-jest picks up babel.config.js (babel-preset-expo handles TS).
  transform: { '^.+\\.[jt]sx?$': 'babel-jest' },
};
