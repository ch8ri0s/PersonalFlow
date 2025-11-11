import js from '@eslint/js';
import typescript from '@typescript-eslint/eslint-plugin';
import typescriptParser from '@typescript-eslint/parser';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import security from 'eslint-plugin-security';
import noSecrets from 'eslint-plugin-no-secrets';
import sonarjs from 'eslint-plugin-sonarjs';

export default [
  // Base configuration for all files
  {
    files: ['**/*.{ts,tsx,js,jsx}'],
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
        console: 'readonly',
        process: 'readonly',
        Buffer: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        module: 'readonly',
        require: 'readonly',
        global: 'readonly',
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        jest: 'readonly',
        describe: 'readonly',
        it: 'readonly',
        expect: 'readonly',
        test: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        beforeAll: 'readonly',
        afterAll: 'readonly',
        setTimeout: 'readonly',
        setInterval: 'readonly',
        clearTimeout: 'readonly',
        clearInterval: 'readonly',
      },
    },
    plugins: {
      '@typescript-eslint': typescript,
      react,
      'react-hooks': reactHooks,
      security,
      'no-secrets': noSecrets,
      sonarjs,
    },
    settings: {
      react: {
        version: 'detect',
      },
    },
    rules: {
      // ESLint recommended rules
      ...js.configs.recommended.rules,

      // Configure base no-unused-vars to be off (TypeScript rule will handle it)
      'no-unused-vars': 'off',

      // TypeScript rules
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'warn', // CHANGED: Enable to improve type safety
      '@typescript-eslint/no-require-imports': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',

      // React rules
      'react/prop-types': 'off',
      'react/jsx-max-depth': ['error', { max: 6 }],
      'react/jsx-max-props-per-line': ['warn', { maximum: 3 }],
      'react/function-component-definition': [
        'error',
        {
          namedComponents: 'arrow-function',
          unnamedComponents: 'arrow-function',
        },
      ],

      // React Hooks rules
      'react-hooks/exhaustive-deps': 'warn',
      'react-hooks/rules-of-hooks': 'error',

      // Maintainability rules
      'max-lines': [
        'error',
        { max: 500, skipComments: true, skipBlankLines: true },
      ],
      'max-lines-per-function': [
        'error',
        { max: 100, skipComments: true, skipBlankLines: true },
      ],
      complexity: ['error', { max: 10 }],
      'max-depth': ['error', { max: 4 }],
      'max-nested-callbacks': ['error', { max: 2 }],
      'max-params': ['error', { max: 5 }],

      // Import rules (simplified for flat config)
      // TODO: Re-enable import rules when eslint-plugin-import supports flat config
      
      // Security rules
      'security/detect-object-injection': 'warn',
      'security/detect-non-literal-fs-filename': 'warn',
      'security/detect-eval-with-expression': 'error',
      'security/detect-no-csrf-before-method-override': 'error',
      'security/detect-buffer-noassert': 'error',
      'security/detect-child-process': 'warn',
      'security/detect-disable-mustache-escape': 'error',
      'security/detect-new-buffer': 'error',
      'security/detect-possible-timing-attacks': 'warn',

      // No secrets rules
      'no-secrets/no-secrets': ['error', { tolerance: 5 }],

      // SonarJS code quality rules
      'sonarjs/no-duplicated-branches': 'error',
      'sonarjs/no-identical-functions': 'error',
      'sonarjs/no-redundant-jump': 'error',
      'sonarjs/no-unused-collection': 'error',
      'sonarjs/prefer-immediate-return': 'warn',
      'sonarjs/cognitive-complexity': ['error', 15],


      // Disallow console statements (use centralized logger instead)
      'no-console': 'error',

      // Disallow legacy duplicate imports
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/ContactService.original',
                '**/GmailAuthenticationService.original',
              ],
              message:
                'Legacy duplicate detected. Use the unified service module instead.',
            },
          ],
        },
      ],
    },
  },

  // Stricter rules for renderer components
  {
    files: ['src/renderer/**/*.tsx'],
    rules: {
      'max-lines': [
        'error',
        { max: 300, skipComments: true, skipBlankLines: true },
      ],
      'max-lines-per-function': [
        'error',
        { max: 80, skipComments: true, skipBlankLines: true },
      ],
      'react/jsx-max-depth': ['error', { max: 5 }],
      complexity: ['error', { max: 8 }],
      'max-depth': ['error', { max: 3 }],
      'max-params': ['error', { max: 4 }],
    },
  },

  // Relaxed rules for shadcn components
  {
    files: ['src/renderer/src/ui/shadcn/**/*'],
    languageOptions: {
      parserOptions: {
        project: null,
      },
    },
    rules: {
      'max-lines': 'off',
      'max-lines-per-function': 'off',
      complexity: 'off',
      'max-depth': 'off',
      'max-params': 'off',
      'react/jsx-max-depth': 'off',
    },
  },

  // Relaxed rules for figma_make components
  {
    files: ['figma_make/**/*'],
    languageOptions: {
      parserOptions: {
        project: null,
      },
    },
    rules: {
      'max-lines': 'off',
      'max-lines-per-function': 'off',
      complexity: 'off',
      'max-depth': 'off',
      'max-params': 'off',
    },
  },

  // Relaxed rules for IPC handler registration files
  {
    files: ['src/electron/handlers/migrated/**/*'],
    rules: {
      'max-lines': ['error', { max: 600, skipComments: true, skipBlankLines: true }],
      'max-lines-per-function': ['error', { max: 600, skipComments: true, skipBlankLines: true }],
      'complexity': ['error', { max: 40 }],
      'sonarjs/cognitive-complexity': ['error', 40],
    },
  },

  // Global ignores (replaces .eslintignore)
  {
    ignores: [
      'figma_export/',
      'figma_export/**/*',
      'figma_make/',
      'figma_make/**/*',
      'cypress/',
      'cypress/**/*',
      'cypress.config.ts',
      'dist*/',
      'dist-electron*/',
      'node_modules/',
      'coverage/',
      'out/',
      'public/',
      'scripts/',
      'tests/',
      '**/__tests__/**',
      '**/*.test.*',
      '**/*.js',
      'src/renderer/src/ui/shadcn/',
      'src/renderer/src/ui/shadcn/**/*',
      'debug/',
      'debug/**/*',
      'tools/',
      'tools/**/*',
      'vitest.shims.d.ts',
      '*.d.ts',
      'release/',
      'release/**/*',
      'src/database/migrations/',
      'src/database/migrations/**/*',
      'src/electron/preload',
      'src/electron/preload/**/*',
      'src/utils/validation.ts',
      'src/utils/test-utils.tsx',
      'my-docs/',
      'my-docs/**/*',
      'Personal CRM Knowledge Graph Application/',
      'Personal CRM Knowledge Graph Application/**/*',
      '.scratch/',
      '.scratch/**/*',
    ],
  },
];
