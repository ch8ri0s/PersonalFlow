// For more info, see https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import storybook from "eslint-plugin-storybook";

import typescriptEslint from '@typescript-eslint/eslint-plugin';
import typescriptParser from '@typescript-eslint/parser';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import eslintJs from '@eslint/js';

export default [eslintJs.configs.recommended, { ignores: ['apps/**'] }, {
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
    // ESLint 10: new rules added to eslint:recommended — turned off because
    // @typescript-eslint/no-unused-vars already covers the same intent, and
    // existing catch patterns use the _prefix convention, not error-reuse.
    'no-useless-assignment': 'off',
    'preserve-caught-error': 'off',
    'no-unassigned-vars': 'off',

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
    // File and function size limits
    'max-lines': ['error', { max: 700, skipBlankLines: true, skipComments: true }],
    'max-lines-per-function': ['error', { max: 650, skipBlankLines: true, skipComments: true }],
    // Naming Convention: Prevent snake_case in frontend code
    // Frontend must use camelCase (firstName, lastName, jobTitle, etc.)
    // Backend uses snake_case (first_name, last_name, job_title, etc.)
    'no-restricted-syntax': [
      'error',
      {
        selector: 'MemberExpression[property.name="first_name"]',
        message: 'Frontend code must use camelCase property "firstName" instead of "first_name". Backend uses snake_case, frontend uses camelCase.',
      },
      {
        selector: 'MemberExpression[property.name="last_name"]',
        message: 'Frontend code must use camelCase property "lastName" instead of "last_name". Backend uses snake_case, frontend uses camelCase.',
      },
      {
        selector: 'MemberExpression[property.name="job_title"]',
        message: 'Frontend code must use camelCase property "jobTitle" instead of "job_title". Backend uses snake_case, frontend uses camelCase.',
      },
      {
        selector: 'MemberExpression[property.name="display_name"]',
        message: 'Frontend code must use camelCase property "displayName" instead of "display_name". Backend uses snake_case, frontend uses camelCase.',
      },
      {
        selector: 'MemberExpression[property.name="avatar_url"]',
        message: 'Frontend code must use camelCase property "avatarUrl" instead of "avatar_url". Backend uses snake_case, frontend uses camelCase.',
      },
      {
        selector: 'MemberExpression[property.name="company_id"]',
        message: 'Frontend code must use camelCase property "companyId" instead of "company_id". Backend uses snake_case, frontend uses camelCase.',
      },
      {
        selector: 'MemberExpression[property.name="user_id"]',
        message: 'Frontend code must use camelCase property "userId" instead of "user_id". Backend uses snake_case, frontend uses camelCase.',
      },
      {
        selector: 'MemberExpression[property.name="is_primary"]',
        message: 'Frontend code must use camelCase property "isPrimary" instead of "is_primary". Backend uses snake_case, frontend uses camelCase.',
      },
      {
        selector: 'MemberExpression[property.name="is_whatsapp"]',
        message: 'Frontend code must use camelCase property "isWhatsapp" instead of "is_whatsapp". Backend uses snake_case, frontend uses camelCase.',
      },
      {
        selector: 'MemberExpression[property.name="contact_id"]',
        message: 'Frontend code must use camelCase property "contactId" instead of "contact_id". Backend uses snake_case, frontend uses camelCase.',
      },
      {
        selector: 'MemberExpression[property.name="created_at"]',
        message: 'Frontend code must use camelCase property "createdAt" instead of "created_at". Backend uses snake_case, frontend uses camelCase.',
      },
      {
        selector: 'MemberExpression[property.name="updated_at"]',
        message: 'Frontend code must use camelCase property "updatedAt" instead of "updated_at". Backend uses snake_case, frontend uses camelCase.',
      },
      {
        selector: 'MemberExpression[property.name="last_contacted"]',
        message: 'Frontend code must use camelCase property "lastContacted" instead of "last_contacted". Backend uses snake_case, frontend uses camelCase.',
      },
      // IPC boundary enforcement — renderer code must use typed IPC clients
      // from @/ipc/clients instead of direct window.kg.* access. Exemptions
      // (clients.ts, window.d.ts, api.ts wrapper, ServiceStatusDebug, tests)
      // are handled by placing eslint-disable comments in those files.
      {
        selector: "MemberExpression[object.name='window'][property.name='kg']",
        message: "Use typed IPC clients from '@/ipc/clients' instead of window.kg.* — see src/renderer/src/ipc/clients.ts",
      },
    ],
  },
  settings: {
    react: {
      version: 'detect',
    },
  },
},
// Plugin boundary enforcement — plugins may only access core services through IPluginContext.
// src/plugins/core/** is exempt (it defines the plugin infrastructure).
{
  files: ['src/plugins/**/*.ts', 'src/plugins/**/*.tsx'],
  ignores: ['src/plugins/core/**'],
  rules: {
    'no-restricted-imports': ['error',
      {
        patterns: [
          { group: ['**/src/services/**'], message: 'Plugins must access services through IPluginContext, not direct imports.' },
          { group: ['**/src/repositories/**'], message: 'Plugins must access repositories through IPluginContext, not direct imports.' },
          { group: ['**/utils/keychain*'], message: 'Plugins must use ctx.secureStorage instead of importing keychain directly.' },
        ],
      },
    ],
  },
},
 {
  ignores: [
    '.worktrees/**',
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