/** @type {import('jest').Config} */
export default {
  // Multi-project setup for better organization
  projects: [
    {
      displayName: 'main-process',
      testEnvironment: 'node',
      extensionsToTreatAsEsm: ['.ts', '.tsx'],
      testMatch: [
        '<rootDir>/src/main/**/__tests__/**/*.{js,ts}',
        '<rootDir>/src/main/**/*.{spec,test}.{js,ts}',
        '<rootDir>/tests/unit/main/**/*.{js,ts}',
        '<rootDir>/src/electron/**/__tests__/**/*.{js,ts}',
        '<rootDir>/src/electron/**/*.{spec,test}.{js,ts}',
      ],
      setupFilesAfterEnv: ['<rootDir>/tests/setup/mainSetup.ts'],
      moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/src/$1',
        '^@main/(.*)$': '<rootDir>/src/main/$1',
        '^@electron/(.*)$': '<rootDir>/src/electron/$1',
        '^@services/(.*)$': '<rootDir>/src/services/$1',
        '^@shared/(.*)$': '<rootDir>/src/shared/$1',
        '^@types/(.*)$': '<rootDir>/src/types/$1',
        '^@tests/(.*)$': '<rootDir>/tests/$1',
        '^@utils/(.*)$': '<rootDir>/src/utils/$1',
        // Handle file imports with extensions
        '^(\\.{1,2}/.*)\\.js$': '$1',
      },
      transform: {
        '^.+\\.(ts|tsx)$': ['babel-jest', {
          presets: [
            ['@babel/preset-env', { 
              targets: { node: 'current' },
              modules: 'commonjs'
            }],
            '@babel/preset-typescript',
          ],
        }],
        '^.+\\.(js|jsx)$': ['babel-jest', {
          presets: [
            ['@babel/preset-env', { 
              targets: { node: 'current' },
              modules: 'commonjs'
            }],
          ],
        }],
      },
    },
    {
      displayName: 'renderer-process',
      testEnvironment: 'jsdom',
      extensionsToTreatAsEsm: ['.ts', '.tsx'],
      testMatch: [
        '<rootDir>/src/renderer/**/__tests__/**/*.{js,jsx,ts,tsx}',
        '<rootDir>/src/renderer/**/*.{spec,test}.{js,jsx,ts,tsx}',
        '<rootDir>/tests/unit/renderer/**/*.{js,jsx,ts,tsx}',
      ],
      setupFilesAfterEnv: ['<rootDir>/tests/setup/rendererSetup.ts'],
      moduleNameMapper: {
        '\\.(jpg|jpeg|png|gif|eot|otf|webp|svg|ttf|woff|woff2|mp4|webm|wav|mp3|m4a|aac|oga)$':
          '<rootDir>/src/__mocks__/fileMock.js',
        '\\.(css|less|scss|sass)$': 'identity-obj-proxy',
        '^@/(.*)$': '<rootDir>/src/renderer/src/$1',
        '^@components/(.*)$': '<rootDir>/src/renderer/src/components/$1',
        '^@pages/(.*)$': '<rootDir>/src/renderer/src/pages/$1',
        '^@utils/(.*)$': '<rootDir>/src/renderer/src/utils/$1',
        '^@types/(.*)$': '<rootDir>/src/types/$1',
        '^@services/(.*)$': '<rootDir>/src/services/$1',
        '^@shared/(.*)$': '<rootDir>/src/shared/$1',
        '^@tests/(.*)$': '<rootDir>/tests/$1',
        '^@hooks/(.*)$': '<rootDir>/src/renderer/src/hooks/$1',
        '^@context/(.*)$': '<rootDir>/src/renderer/src/context/$1',
        // Handle file imports with extensions
        '^(\\.{1,2}/.*)\\.js$': '$1',
      },
      transform: {
        '^.+\\.(ts|tsx)$': ['babel-jest', {
          presets: [
            ['@babel/preset-env', { 
              targets: { node: 'current' },
              modules: 'commonjs'
            }],
            ['@babel/preset-react', { runtime: 'automatic' }],
            '@babel/preset-typescript',
          ],
        }],
        '^.+\\.(js|jsx)$': ['babel-jest', {
          presets: [
            ['@babel/preset-env', { 
              targets: { node: 'current' },
              modules: 'commonjs'
            }],
            ['@babel/preset-react', { runtime: 'automatic' }],
          ],
        }],
      },
    },
    {
      displayName: 'services',
      testEnvironment: 'node',
      extensionsToTreatAsEsm: ['.ts', '.tsx'],
      testMatch: [
        '<rootDir>/src/services/**/__tests__/**/*.{js,ts}',
        '<rootDir>/src/services/**/*.{spec,test}.{js,ts}',
        '<rootDir>/tests/unit/services/**/*.{js,ts}',
        '<rootDir>/tests/unit/**/*.{js,ts}',
        '!<rootDir>/src/services/__tests__.old/**/*',
      ],
      setupFilesAfterEnv: ['<rootDir>/tests/setup/servicesSetup.ts'],
      moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/src/$1',
        '^@services/(.*)$': '<rootDir>/src/services/$1',
        '^@shared/(.*)$': '<rootDir>/src/shared/$1',
        '^@types/(.*)$': '<rootDir>/src/types/$1',
        '^@tests/(.*)$': '<rootDir>/tests/$1',
        '^@utils/(.*)$': '<rootDir>/src/utils/$1',
        '^@database/(.*)$': '<rootDir>/src/database/$1',
        // Handle file imports with extensions
        '^(\\.{1,2}/.*)\\.js$': '$1',
      },
      transform: {
        '^.+\\.(ts|tsx)$': ['babel-jest', {
          presets: [
            ['@babel/preset-env', { 
              targets: { node: 'current' },
              modules: 'commonjs'
            }],
            '@babel/preset-typescript',
          ],
        }],
        '^.+\\.(js|jsx)$': ['babel-jest', {
          presets: [
            ['@babel/preset-env', { 
              targets: { node: 'current' },
              modules: 'commonjs'
            }],
          ],
        }],
      },
    },
    {
      displayName: 'integration',
      testEnvironment: 'node',
      extensionsToTreatAsEsm: ['.ts', '.tsx'],
      testMatch: [
        '<rootDir>/tests/integration/**/*.{test,spec}.{js,ts}',
        '!<rootDir>/tests/integration/**/__mocks__/**',
        '!<rootDir>/tests/integration/setup.ts',
      ],
      setupFilesAfterEnv: ['<rootDir>/tests/setup/integrationSetup.ts'],
      moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/src/$1',
        '^@services/(.*)$': '<rootDir>/src/services/$1',
        '^@shared/(.*)$': '<rootDir>/src/shared/$1',
        '^@types/(.*)$': '<rootDir>/src/types/$1',
        '^@tests/(.*)$': '<rootDir>/tests/$1',
        '^@utils/(.*)$': '<rootDir>/src/utils/$1',
        '^@database/(.*)$': '<rootDir>/src/database/$1',
        '^@electron/(.*)$': '<rootDir>/src/electron/$1',
        // Handle file imports with extensions
        '^(\\.{1,2}/.*)\\.js$': '$1',
      },
      transform: {
        '^.+\\.(ts|tsx)$': ['babel-jest', {
          presets: [
            ['@babel/preset-env', { 
              targets: { node: 'current' },
              modules: 'commonjs'
            }],
            '@babel/preset-typescript',
          ],
        }],
        '^.+\\.(js|jsx)$': ['babel-jest', {
          presets: [
            ['@babel/preset-env', { 
              targets: { node: 'current' },
              modules: 'commonjs'
            }],
          ],
        }],
      },
    },
  ],

  // Coverage configuration
  collectCoverageFrom: [
    'src/**/*.{js,jsx,ts,tsx}',
    '!src/**/*.d.ts',
    '!src/main.ts', // Entry point
    '!src/preload.ts', // Preload script
    '!src/main/preload.ts', // Main preload script
    '!src/**/types/**', // Type definitions
    '!src/**/__tests__/**', // Test files
    '!src/**/__tests__.old/**', // Old test files
    '!src/**/*.test.{js,jsx,ts,tsx}', // Test files
    '!src/**/*.spec.{js,jsx,ts,tsx}', // Spec files
    '!src/**/index.{js,ts,tsx}', // Index files (mostly re-exports)
    '!src/renderer/src/main.tsx', // Renderer entry point
    '!src/renderer/dist-electron/**', // Build artifacts
    '!**/node_modules/**', // Node modules
    '!**/dist/**', // Distribution files
    '!**/dist-electron/**', // Electron build output
    '!**/coverage/**', // Coverage reports
    '!**/build/**', // Build artifacts
  ],

  coverageThreshold: {
    global: {
      branches: 70,
      functions: 70,
      lines: 70,
      statements: 70,
    },
    './src/services/': {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80,
    },
    './src/renderer/src/components/': {
      branches: 60,
      functions: 60,
      lines: 60,
      statements: 60,
    },
    // Critical services need higher coverage
    './src/services/DatabaseService.ts': {
      branches: 90,
      functions: 90,
      lines: 90,
      statements: 90,
    },
    './src/services/ContactService.ts': {
      branches: 85,
      functions: 85,
      lines: 85,
      statements: 85,
    },
  },

  coverageReporters: ['text', 'text-summary', 'html', 'lcov', 'clover', 'json-summary'],
  coverageDirectory: 'coverage',
  
  // Ignore patterns for coverage collection
  coveragePathIgnorePatterns: [
    '/node_modules/',
    '/dist/',
    '/dist-electron/',
    '/coverage/',
    '/build/',
    '\\.d\\.ts$',
    '/src/renderer/dist-electron/',
    '/src/main/dist/',
  ],

  // Test execution configuration
  maxWorkers: process.env.CI ? 1 : '50%',
  testTimeout: process.env.CI ? 30000 : 15000,
  slowTestThreshold: 5000,
  
  // Watch mode plugins
  watchPlugins: [
    'jest-watch-typeahead/filename',
    'jest-watch-typeahead/testname',
  ],

  // Module file extensions
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],

  // Transform ignore patterns - handle ES modules in node_modules
  transformIgnorePatterns: [
    'node_modules/(?!(uuid|@testing-library|react|react-dom|@babel|@jest)/)',
  ],

  // Error handling
  errorOnDeprecated: false, // Disable to avoid warnings during migration
  verbose: process.env.CI ? true : false,

  // Test result reporting
  reporters: [
    'default',
    ['jest-junit', {
      outputDirectory: 'coverage',
      outputName: 'junit.xml',
      ancestorSeparator: ' › ',
      uniqueOutputName: 'false',
      suiteNameTemplate: '{displayName}: {filepath}',
      classNameTemplate: '{classname}',
      titleTemplate: '{title}',
    }],
    // Performance reporter for slow tests
    ['<rootDir>/tests/utils/performanceReporter.js', {}],
  ],

  // Global setup and teardown
  globalSetup: '<rootDir>/tests/setup/globalSetup.ts',
  globalTeardown: '<rootDir>/tests/setup/globalTeardown.ts',

  // Detect open handles and force exit on CI
  detectOpenHandles: process.env.CI ? true : false,
  forceExit: process.env.CI ? true : false,
};