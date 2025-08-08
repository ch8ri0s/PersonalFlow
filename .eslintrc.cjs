module.exports = {
  parser: '@typescript-eslint/parser',
  parserOptions: {
    project: ['./tsconfig.eslint.json'],
    ecmaVersion: 2020,
    sourceType: 'module',
    ecmaFeatures: {
      jsx: true,
    },
  },
  env: {
    browser: true,
    node: true,
    es2021: true,
    jest: true,
  },
  globals: {
    cy: 'readonly',
    Cypress: 'readonly',
  },
  overrides: [
    {
      files: ['cypress/**/*.ts', 'cypress/**/*.js'],
      env: {
        'cypress/globals': true,
      },
      extends: ['plugin:cypress/recommended'],
    },
  ],
  settings: {
    react: {
      version: 'detect',
    },
  },
  plugins: ['@typescript-eslint', 'react', 'react-hooks', 'cypress'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react/recommended',
    'plugin:react-hooks/recommended',
  ],
  rules: {
    // Allow console statements (warn instead of error)
    'no-console': 'warn',
    // Allow unused variables (warn instead of error)
    '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    // Relax explicit any usage
    '@typescript-eslint/no-explicit-any': 'off',
    // Allow require imports
    '@typescript-eslint/no-require-imports': 'off',
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    // Disable react prop-types check (using TS)
    'react/prop-types': 'off',
  },
  ignorePatterns: [
    'dist*',
    'dist-electron*',
    'node_modules',
    'coverage/',
    'out/',
    'public/',
    'scripts/',
    'tests/',
    '**/__tests__/**',
    '**/*.test.*',
    '**/*.js',
  ],
};
