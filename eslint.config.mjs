// For more info, see https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import storybook from "eslint-plugin-storybook";

import typescriptEslint from '@typescript-eslint/eslint-plugin';
import typescriptParser from '@typescript-eslint/parser';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import eslintJs from '@eslint/js';

export default [eslintJs.configs.recommended, {
  // Limit lint target files to TypeScript only to avoid TS parser on JS files
  files: ['**/*.ts', '**/*.tsx'],
  languageOptions: {
    parser: typescriptParser,
    parserOptions: {
      project: ['./tsconfig.eslint.json'],
      ecmaVersion: 2020,
      sourceType: 'module',
      ecmaFeatures: {
        jsx: true,
      },
    },
    globals: {
      // Node.js globals
      console: 'readonly',
      process: 'readonly',
      Buffer: 'readonly',
      __dirname: 'readonly',
      __filename: 'readonly',
      module: 'readonly',
      require: 'readonly',
      exports: 'readonly',
      global: 'readonly',
      setTimeout: 'readonly',
      clearTimeout: 'readonly',
      setInterval: 'readonly',
      clearInterval: 'readonly',
      fetch: 'readonly',
      // Browser globals
      window: 'readonly',
      document: 'readonly',
      localStorage: 'readonly',
      navigator: 'readonly',
      location: 'readonly',
      XMLHttpRequest: 'readonly',
      // Electron globals
      Electron: 'readonly',
      // Testing globals
      jest: 'readonly',
      describe: 'readonly',
      it: 'readonly',
      test: 'readonly',
      expect: 'readonly',
      beforeEach: 'readonly',
      afterEach: 'readonly',
      beforeAll: 'readonly',
      afterAll: 'readonly',
      // TypeScript globals
      NodeJS: 'readonly',
      React: 'readonly',
    },
  },
  plugins: {
    '@typescript-eslint': typescriptEslint,
    'react': react,
    'react-hooks': reactHooks,
  },
  rules: {
    // Allow console statements (warn instead of error)
    'no-console': 'warn',
    // Relax unused variables to warnings only
    'no-unused-vars': 'off', // Turn off base rule
    '@typescript-eslint/no-unused-vars': ['warn', { 
      argsIgnorePattern: '^_',
      varsIgnorePattern: '^_',
      caughtErrorsIgnorePattern: '^_',
      destructuredArrayIgnorePattern: '^_'
    }],
    // Relax explicit any usage
    '@typescript-eslint/no-explicit-any': 'off',
    // Allow require imports
    '@typescript-eslint/no-require-imports': 'off',
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    // Disable react prop-types check (using TS)
    'react/prop-types': 'off',
    // React hooks rules
    'react-hooks/rules-of-hooks': 'error',
    'react-hooks/exhaustive-deps': 'warn',
    // Relax undefined globals
    'no-undef': 'warn',
    // Allow control regex (used for validation)
    'no-control-regex': 'warn',
    // Relax private class member rules
    'no-unused-private-class-members': 'warn',
  },
  settings: {
    react: {
      version: 'detect',
    },
  },
}, {
  ignores: [
    'dist*/**',
    'dist-electron*/**',
    'node_modules/**',
    'coverage/**',
    'out/**',
    'public/**',
    'scripts/**',
    'tests/**',
    '**/__tests__/**',
    '**/*.test.*',
    '**/*.config.js',
    '**/build/**',
    '**/release/**',
    // Debug and utility files
    '*.cjs',
    '*.js',
    '**/*.cjs',
    '**/*.js',
    '**/*.jsx',
    'debug/**',
    // Project-specific ignores
    'src/services/agents/**',
    'check-backups.cjs',
    'debug-database-connection.cjs',
    'debug-electron-launch.js',
    'test-contact-methods.cjs',
    'ts-migration-helper.js',
    'diagnose.js',
    'diagnostic-test.js',
    'emergency-patch.js',
    'fix-ui-attributes.js',
    'migrate-to-typescript.js',
    'run-migration.js',
    // Exclude vitest shim from ESLint parser project errors
    'vitest.shims.d.ts',
  ],
}, ...storybook.configs["flat/recommended"]]; 