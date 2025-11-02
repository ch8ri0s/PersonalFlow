import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  test: {
    // Global test configuration
    globals: true,
    environment: 'node', // Default environment

    // Include patterns for test files
    include: [
      'tests/unit/**/*.{test,spec}.{js,ts}',
      'tests/integration/**/*.{test,spec}.{js,ts}',
      'tests/performance/**/*.perf.test.{js,ts}',
      'src/**/*.{test,spec}.{js,ts}',
    ],

    // Exclude patterns
    exclude: [
      'node_modules',
      'dist',
      'dist-electron',
      'coverage',
      'build',
      'release',
      'tests/e2e/**',
      'tests/system/**',
      'cypress/**',
      // Legacy test files
      'tests/unit/ContactService.test.js',
      'tests/unit/schemaValidator.test.js',
      'tests/unit/DatabaseService.test.old.js',
    ],

    // Setup files
    setupFiles: ['./tests/setup/vitest.setup.ts'],

    // Test execution
    testTimeout: process.env.CI ? 30000 : 15000,
    hookTimeout: 10000,
    teardownTimeout: 10000,
    maxConcurrency: process.env.CI ? 1 : 5,

    // Worker configuration - optimized for 16GB RAM with better-sqlite3 compatibility
    pool: 'forks',
    poolOptions: {
      forks: {
        singleFork: false, // Allow multiple workers for better memory management
        isolate: true, // Isolate test environments to prevent memory accumulation
        minForks: 1,
        maxForks: 2, // Limit to 2 workers to control memory usage on 16GB RAM
        execArgv: ['--max-old-space-size=4096'], // 4GB per worker
        // @ts-ignore - memoryLimit is a valid option
        memoryLimit: 3 * 1024 * 1024 * 1024, // Restart worker at 3GB to prevent memory leaks
      },
    },
    isolate: true, // Enable isolation for better cleanup
    fileParallelism: true, // Enable parallel file execution with controlled concurrency

    // Coverage configuration
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary', 'html', 'lcov'],
      reportsDirectory: './coverage',
      include: ['src/**/*.{js,jsx,ts,tsx}'],
      exclude: [
        'src/**/*.d.ts',
        'src/main/index.ts',
        'src/main/preload.ts',
        'src/**/types/**',
        'src/**/__tests__/**',
        'src/**/*.{test,spec}.{js,jsx,ts,tsx}',
        'src/**/index.{js,ts,tsx}',
        'src/renderer/src/main.tsx',
        'src/renderer/dist-electron/**',
        'node_modules/**',
        'dist/**',
        'coverage/**',
        'build/**',
      ],
      thresholds: {
        branches: 60,
        functions: 60,
        lines: 60,
        statements: 60,
      },
    },

    // Reporter configuration
    reporters: process.env.CI ? ['default', 'junit'] : ['default'],
    outputFile: {
      junit: './coverage/junit.xml',
    },

    // Projects for environment-specific configurations
    projects: [
      // Node.js environment for backend/service tests
      {
        test: {
          name: 'node',
          environment: 'node',
          globals: true,
          setupFiles: ['./tests/setup/vitest.setup.ts'],
          include: [
            'tests/unit/services/**/*.{test,spec}.{js,ts}',
            'tests/unit/utils/**/*.{test,spec}.{js,ts}',
            'tests/unit/repositories/**/*.{test,spec}.{js,ts}',
            'tests/unit/database/**/*.{test,spec}.{js,ts}',
            'tests/unit/security/**/*.{test,spec}.{js,ts}',
            'tests/integration/**/*.{test,spec}.{js,ts}',
            'tests/performance/**/*.perf.test.{js,ts}',
            'src/services/**/*.{test,spec}.{js,ts}',
            'src/utils/**/*.{test,spec}.{js,ts}',
            'tests/unit/handlers/**/*.{test,spec}.{js,ts}',
            'tests/unit/ipc/**/*.{test,spec}.{js,ts}',
            'tests/unit/electron/**/*.{test,spec}.{js,ts}',
            'tests/unit/contracts/**/*.{test,spec}.{js,ts}',
            'tests/unit/preload/**/*.{test,spec}.{js,ts}',
            'tests/builders/**/*.{test,spec}.{js,ts}',
            'tests/unit/contactRanking.test.ts',
            'tests/unit/emailParser.test.ts',
            'tests/unit/esModuleTest.test.ts',
            'tests/unit/FormHandling.test.js',
          ],
          exclude: [
            // Exclude React component tests from Node environment
            'tests/integration/**/*.{test,spec}.{jsx,tsx}',
          ],
        },
      },
      // Happy DOM environment for React component tests
      {
        test: {
          name: 'happy-dom',
          environment: 'happy-dom',
          globals: true,
          setupFiles: ['./tests/setup/vitest.setup.ts'],
          include: [
            'tests/unit/components/**/*.{test,spec}.{js,ts,jsx,tsx}',
            'tests/unit/pages/**/*.{test,spec}.{js,ts,jsx,tsx}',
            'tests/unit/renderer/**/*.{test,spec}.{js,ts,jsx,tsx}',
            'tests/unit/hooks/**/*.{test,spec}.{js,ts,jsx,tsx}',
            'src/renderer/**/*.{test,spec}.{js,ts,jsx,tsx}',
            // Include React component integration tests
            'tests/integration/**/*.{test,spec}.{js,ts,jsx,tsx}',
          ],
          exclude: [
            // Exclude database integration tests from happy-dom (they need node environment)
            'tests/integration/contact-update-delete.test.ts',
            'tests/integration/contact-comprehensive-edgecases.test.ts',
            'tests/integration/kg/**/*.test.ts',
          ],
        },
      },
    ],
  },

  // Resolve configuration
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
      '@main': resolve(__dirname, './src/main'),
      '@electron': resolve(__dirname, './src/electron'),
      '@services': resolve(__dirname, './src/services'),
      '@types': resolve(__dirname, './src/types'),
      '@tests': resolve(__dirname, './tests'),
      '@utils': resolve(__dirname, './src/utils'),
      '@database': resolve(__dirname, './src/database'),
      // Renderer-specific aliases for frontend tests
      '@renderer': resolve(__dirname, './src/renderer/src'),
      '@renderer/components': resolve(__dirname, './src/renderer/src/components'),
      '@renderer/hooks': resolve(__dirname, './src/renderer/src/hooks'),
      '@renderer/utils': resolve(__dirname, './src/renderer/src/utils'),
      '@renderer/ui': resolve(__dirname, './src/renderer/src/ui'),
      '@renderer/pages': resolve(__dirname, './src/renderer/src/pages'),
      '@renderer/i18n': resolve(__dirname, './src/renderer/src/i18n'),
      // Handle CSS and asset imports
      '\\.(css|less|scss|sass)$': 'identity-obj-proxy',
      // Mock electron-store
      'electron-store': resolve(__dirname, './src/__mocks__/electron-store.js'),
      // Mock keytar
      keytar: resolve(__dirname, './tests/__mocks__/keytar.js'),
    },
  },

  // Esbuild configuration for TypeScript
  esbuild: {
    target: 'node22',
  },

  // Define global constants
  define: {
    __dirname: 'import.meta.dirname',
    __filename: 'import.meta.filename',
  },
});
