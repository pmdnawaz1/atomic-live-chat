module.exports = {
  testMatch: ['<rootDir>/src/**/*.test.ts'],
  // babel-jest picks up babel.config.js (babel-preset-expo handles TS).
  transform: { '^.+\\.[jt]sx?$': 'babel-jest' },
};
