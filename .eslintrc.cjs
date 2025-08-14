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
  settings: {
    react: {
      version: 'detect',
    },
  },
  plugins: ['@typescript-eslint', 'react', 'react-hooks', 'import'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react/recommended',
    'plugin:react-hooks/recommended',
    'plugin:import/recommended',
    'plugin:import/typescript',
  ],
  rules: {
    // === MAINTAINABILITY RULES ===
    // Component size governance - prevent large components
    'max-lines': ['error', { max: 500, skipComments: true, skipBlankLines: true }],
    'max-lines-per-function': ['error', { max: 100, skipComments: true, skipBlankLines: true }],
    
    // Complexity limits
    'complexity': ['error', { max: 10 }],
    'max-depth': ['error', { max: 4 }],
    'max-nested-callbacks': ['error', { max: 2 }],
    'max-params': ['error', { max: 5 }],
    
    // Import organization and circular dependency prevention
    'import/no-cycles': 'error',
    'import/no-self-import': 'error',
    'import/order': [
      'warn',
      {
        groups: [
          'builtin',
          'external',
          'internal',
          'parent',
          'sibling',
          'index',
        ],
        'newlines-between': 'always',
      },
    ],
    // Disallow legacy duplicate imports and enforce alias-first imports
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: ['**/ContactService.original', '**/GmailAuthenticationService.original'],
            message: 'Legacy duplicate detected. Use the unified service module instead.',
          },
        ],
      },
    ],
    
    // React component quality
    'react/jsx-max-depth': ['error', { max: 6 }],
    'react/jsx-max-props-per-line': ['warn', { maximum: 3 }],
    'react/function-component-definition': [
      'error',
      {
        namedComponents: 'arrow-function',
        unnamedComponents: 'arrow-function',
      },
    ],
    
    // === EXISTING RULES ===
    // Forbid console statements (use centralized logger instead)
    'no-console': 'error',
    // Allow unused variables (warn instead of error)
    '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    // Relax explicit any usage
    '@typescript-eslint/no-explicit-any': 'off',
    // Allow require imports
    '@typescript-eslint/no-require-imports': 'off',
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    // Disable react prop-types check (using TS)
    'react/prop-types': 'off',
    
    // === REACT HOOKS RULES ===
    // Enable exhaustive-deps to catch missing dependencies
    'react-hooks/exhaustive-deps': 'warn',
    
    // === IMPORT PATH ALIASES ENFORCEMENT ===
    // Prefer absolute imports for internal modules
    'import/no-relative-packages': 'error',
    'import/no-relative-parent-imports': 'error',
  },
  overrides: [
    // Disable strict parsing for shadcn components
    {
      files: ['src/renderer/src/ui/shadcn/**/*'],
      parserOptions: {
        project: null,
      },
    },
    // Stricter caps for renderer components to keep them testable and maintainable
    {
      files: ['src/renderer/**/*.tsx'],
      excludedFiles: ['src/renderer/src/ui/shadcn/**/*'],
      rules: {
        'max-lines': ['error', { max: 300, skipComments: true, skipBlankLines: true }],
        'max-lines-per-function': ['error', { max: 80, skipComments: true, skipBlankLines: true }],
        'react/jsx-max-depth': ['error', { max: 5 }],
        'complexity': ['error', { max: 8 }],
        'max-depth': ['error', { max: 3 }],
        'max-params': ['error', { max: 4 }],
      },
    },
    // General TS/TSX caps
    {
      files: ['src/**/*.ts', 'src/**/*.tsx'],
      excludedFiles: ['src/renderer/src/ui/shadcn/**/*'],
      rules: {
        'complexity': ['error', { max: 10 }],
        'max-depth': ['error', { max: 4 }],
        'max-params': ['error', { max: 5 }],
      },
    },
  ],
  ignorePatterns: [
    'figma_export/',
    'figma_export/**/*',
    'cypress/',
    'cypress/**/*',
    'cypress.config.ts',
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
    'src/renderer/src/ui/shadcn/',
    'src/renderer/src/ui/shadcn/**/*',
  ],
};
