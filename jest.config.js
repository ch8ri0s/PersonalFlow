/** @type {import('jest').Config} */
export default {
  // Override test environment for specific patterns
  projects: [
    {
      displayName: 'node',
      testEnvironment: 'node',
      testMatch: [
        '<rootDir>/tests/unit/services/**/*.test.{js,ts}',
        '<rootDir>/tests/unit/utils/**/*.test.{js,ts}',
        '<rootDir>/tests/integration/**/*.test.{js,ts}',
        '<rootDir>/src/services/**/*.test.{js,ts}',
      ],
      setupFilesAfterEnv: ['<rootDir>/tests/setup/testSetup.ts'],
      // Module resolution
      moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/src/$1',
        '^@main/(.*)$': '<rootDir>/src/main/$1',
        '^@electron/(.*)$': '<rootDir>/src/electron/$1',
        '^@services/(.*)$': '<rootDir>/src/services/$1',
        '^@types/(.*)$': '<rootDir>/src/types/$1',
        '^@tests/(.*)$': '<rootDir>/tests/$1',
        '^@utils/(.*)$': '<rootDir>/src/utils/$1',
        '^@database/(.*)$': '<rootDir>/src/database/$1',
        // Shim ServiceManager class for tests
        '^../../src/electron/serviceManager$':
          '<rootDir>/tests/shims/serviceManager.shim.ts',
        // Map integration utils TestDatabaseService to shared mock
        '^\.\./utils/TestDatabaseService$':
          '<rootDir>/tests/__mocks__/TestDatabaseService.ts',
        // Handle CSS and asset imports
        '\\.(css|less|scss|sass)$': 'identity-obj-proxy',
        '\\.(jpg|jpeg|png|gif|eot|otf|webp|svg|ttf|woff|woff2|mp4|webm|wav|mp3|m4a|aac|oga)$':
          '<rootDir>/src/__mocks__/fileMock.js',
        // Fix .js imports that should be .ts
        '^(.+)\\.js$': '$1',
        // Mock electron-store
        '^electron-store$': '<rootDir>/src/__mocks__/electron-store.js',
        // Mock keytar
        '^keytar$': '<rootDir>/tests/__mocks__/keytar.js',
      },
      // Transform configuration - use Babel instead of ts-jest
      transform: {
        '^.+\\.(ts|tsx)$': [
          'babel-jest',
          {
            presets: [
              [
                '@babel/preset-env',
                {
                  targets: { node: 'current' },
                  modules: 'commonjs',
                },
              ],
              '@babel/preset-typescript',
            ],
          },
        ],
        '^.+\\.(js|jsx)$': [
          'babel-jest',
          {
            presets: [
              [
                '@babel/preset-env',
                {
                  targets: { node: 'current' },
                  modules: 'commonjs',
                },
              ],
            ],
          },
        ],
      },
    },
    {
      displayName: 'jsdom',
      testEnvironment: 'jsdom',
      testMatch: [
        '<rootDir>/tests/unit/components/**/*.test.{js,ts,jsx,tsx}',
        '<rootDir>/tests/unit/pages/**/*.test.{js,ts,jsx,tsx}',
        '<rootDir>/src/renderer/**/*.test.{js,ts,jsx,tsx}',
      ],
      setupFilesAfterEnv: ['<rootDir>/tests/setup/testSetup.ts'],
      // Module resolution
      moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/src/$1',
        '^@main/(.*)$': '<rootDir>/src/main/$1',
        '^@electron/(.*)$': '<rootDir>/src/electron/$1',
        '^@services/(.*)$': '<rootDir>/src/services/$1',
        '^@types/(.*)$': '<rootDir>/src/types/$1',
        '^@tests/(.*)$': '<rootDir>/tests/$1',
        '^@utils/(.*)$': '<rootDir>/src/utils/$1',
        '^@database/(.*)$': '<rootDir>/src/database/$1',
        // Shim ServiceManager class for tests
        '^../../src/electron/serviceManager$':
          '<rootDir>/tests/shims/serviceManager.shim.ts',
        // Map integration utils TestDatabaseService to shared mock
        '^\.\./utils/TestDatabaseService$':
          '<rootDir>/tests/__mocks__/TestDatabaseService.ts',
        // Handle CSS and asset imports
        '\\.(css|less|scss|sass)$': 'identity-obj-proxy',
        '\\.(jpg|jpeg|png|gif|eot|otf|webp|svg|ttf|woff|woff2|mp4|webm|wav|mp3|m4a|aac|oga)$':
          '<rootDir>/src/__mocks__/fileMock.js',
        // Fix .js imports that should be .ts
        '^(.+)\\.js$': '$1',
        // Mock electron-store
        '^electron-store$': '<rootDir>/src/__mocks__/electron-store.js',
        // Mock keytar
        '^keytar$': '<rootDir>/tests/__mocks__/keytar.js',
      },
      // Transform configuration - use Babel instead of ts-jest
      transform: {
        '^.+\\.(ts|tsx)$': [
          'babel-jest',
          {
            presets: [
              [
                '@babel/preset-env',
                {
                  targets: { node: 'current' },
                  modules: 'commonjs',
                },
              ],
              '@babel/preset-typescript',
              '@babel/preset-react',
            ],
          },
        ],
        '^.+\\.(js|jsx)$': [
          'babel-jest',
          {
            presets: [
              [
                '@babel/preset-env',
                {
                  targets: { node: 'current' },
                  modules: 'commonjs',
                },
              ],
              '@babel/preset-react',
            ],
          },
        ],
      },
    },
  ],

  // Ignore old and problematic test files
  testPathIgnorePatterns: [
    '/node_modules/',
    '/dist/',
    '/dist-electron/',
    '/coverage/',
    '/build/',
    '/release/',
    '/__tests__.old/',
    '/tests/e2e/',
    '/tests/system/',
    '/cypress/',
    // Temporarily ignore problematic legacy tests
    '/tests/unit/ContactService.test.js',
    '/tests/unit/schemaValidator.test.js',
    '/tests/unit/DatabaseService.test.old.js',
  ],

  // Global setup and teardown
  globalSetup: '<rootDir>/tests/setup/globalSetup.ts',
  globalTeardown: '<rootDir>/tests/setup/globalTeardown.ts',

  // Coverage configuration
  collectCoverageFrom: [
    'src/**/*.{js,jsx,ts,tsx}',
    '!src/**/*.d.ts',
    '!src/main/index.ts',
    '!src/preload.ts',
    '!src/main/preload.ts',
    '!src/**/types/**',
    '!src/**/__tests__/**',
    '!src/**/*.{test,spec}.{js,jsx,ts,tsx}',
    '!src/**/index.{js,ts,tsx}',
    '!src/renderer/src/main.tsx',
    '!src/renderer/dist-electron/**',
    '!**/node_modules/**',
    '!**/dist/**',
    '!**/coverage/**',
    '!**/build/**',
  ],

  coverageThreshold: {
    global: {
      branches: 60,
      functions: 60,
      lines: 60,
      statements: 60,
    },
  },

  coverageReporters: ['text', 'text-summary', 'html', 'lcov'],
  coverageDirectory: 'coverage',

  // Test execution configuration
  maxWorkers: process.env.CI ? 1 : '50%',
  testTimeout: process.env.CI ? 30000 : 15000,
  slowTestThreshold: 5000,

  // Error handling
  errorOnDeprecated: false,
  verbose: process.env.VERBOSE_TESTS === 'true',

  // Module file extensions
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],

  // Transform ignore patterns
  transformIgnorePatterns: [
    'node_modules/(?!(uuid|@testing-library|@babel|@jest|jose|better-sqlite3|electron-store)/)',
  ],

  // Test result reporting
  reporters: [
    'default',
    [
      'jest-junit',
      {
        outputDirectory: 'coverage',
        outputName: 'junit.xml',
      },
    ],
  ],

  // Detect open handles and force exit on CI
  detectOpenHandles: process.env.CI ? true : false,
  forceExit: process.env.CI ? true : false,
};
