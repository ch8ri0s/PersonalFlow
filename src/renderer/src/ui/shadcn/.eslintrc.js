module.exports = {
  root: true,
  ignorePatterns: ['**/*'],
  parser: 'espree',
  parserOptions: {
    ecmaVersion: 2020,
    sourceType: 'module',
  },
  env: {
    browser: true,
    es2021: true,
  },
  rules: {},
};
