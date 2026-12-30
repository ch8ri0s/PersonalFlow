import { defineConfig } from 'vite';
import { resolve } from 'path';

// PR "Integration (related)" sets PF_EXCLUDE_PERF=1: wall-clock perf budgets
// (e.g. entity-update-latency's NFR1 5 ms p95) fail on load on the shared
// self-hosted runners, not on regressions. Perf files keep their CI home in
// nightly-tests.yml (`npm run test:perf`), which leaves the variable unset.
// The vitest CLI `--exclude` flag does not reach project-level includes, so
// the switch has to live here.
const NODE_DB_PERF_GLOB = 'tests/performance/**/*.perf.test.{js,ts}';
const excludePerf = process.env.PF_EXCLUDE_PERF === '1';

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
      'tests/unit/DatabaseService.test.old.js',
    ],

    // Global setup (runs once before all projects)
    globalSetup: './tests/setup/global-setup.ts',

    // Test execution
    testTimeout: process.env.CI ? 30000 : 15000,
    hookTimeout: 10000,
    teardownTimeout: 10000,
    maxConcurrency: process.env.CI ? 1 : 5,

    // Ensure workers are properly killed after tests complete
    forceExit: true,
    passWithNoTests: true,

    // Global pool defaults — happy-dom project overrides for parallelism
    pool: 'forks',
    maxWorkers: 1,
    isolate: false,
    execArgv: ['--max-old-space-size=4096'],
    fileParallelism: false,

    // Coverage configuration
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary', 'html', 'lcov'],
      reportsDirectory: './coverage',
      // Write the report even when tests fail — otherwise any failing test
      // silently produces NO coverage output (vitest default is false).
      reportOnFailure: true,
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
        // DB migrations -- integration-covered (tests/integration/migrations/),
        // never loaded in unit runs where better-sqlite3 is globally mocked
        'src/database/migrations/**',
        // Sigma.js / WebGL canvas renderers -- e2e/visual-covered, not unit-testable
        'src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx',
        'src/renderer/src/components/RelationshipGraph/drawCommunityHalos.ts',
        'src/renderer/src/components/RelationshipGraph/drawDashedEdges.ts',
        'src/renderer/src/graph-mode/GraphModeCanvas.tsx',
        'src/renderer/dist-electron/**',
        'node_modules/**',
        'dist/**',
        'coverage/**',
        'build/**',
        // Dev tooling -- not product code, drags coverage down
        'src/database/scripts/**',
        'src/scripts/**',
        'src/database/seeds/**',
      ],
      // Coverage thresholds are only enforced in CI (full test suite).
      // Partial test runs would fail because untested files show 0%.
      //
      // NOTE: Global thresholds are intentionally omitted. Vitest counts
      // ALL files in coverage.include against global thresholds, but our
      // test setup globally mocks better-sqlite3, electron, and service
      // facades — meaning most source files are never loaded by the v8
      // coverage engine. Per-glob thresholds below target modules where
      // tests exercise real code paths.
      //
      // View actual coverage: npm run test:coverage → open coverage/index.html
      // SKIP_VITEST_THRESHOLDS lets the CI coverage run (used by the ADR-014
      // new-code/patch coverage gate) emit lcov WITHOUT also enforcing these
      // legacy whole-file thresholds, which are otherwise not wired into CI.
      ...(process.env.CI && process.env.SKIP_VITEST_THRESHOLDS !== '1'
        ? {
            thresholds: {
              // Utils — least mocked, reasonable coverage achievable
              'src/utils/**/*.ts': {
                statements: 18,
                branches: 12,
                functions: 15,
                lines: 18,
              },
              // OAuth — real HTTP server tests, high coverage
              'src/electron/oauth/**/*.ts': {
                statements: 55,
                branches: 45,
                functions: 55,
                lines: 55,
              },
            },
          }
        : {}),
    },

    // Server configuration (handle ESM/CJS interop issues)
    server: {
      deps: {
        inline: ['react-router', 'react-router-dom'],
      },
    },

    // Reporter configuration
    reporters: process.env.CI ? ['default', 'junit'] : ['default'],
    outputFile: {
      junit: './coverage/junit.xml',
    },

    // Projects for environment-specific configurations
    projects: [
      // Node.js environment for backend unit tests (parallel — all deps mocked)
      {
        // Vitest 5 makes inline projects inherit this config file by
        // default (root include, define, ...). Keep the vitest 4 semantics:
        // each project owns its include/exclude and environment.
        extends: false,
        test: {
          name: 'node',
          environment: 'node',
          globals: true,
          setupFiles: ['./tests/setup/vitest.setup.node.ts'],
          // Parallel: mocked deps, each file gets isolated module context
          isolate: true,
          fileParallelism: true,
          maxWorkers: 4,
          // Every project needs a UNIQUE groupOrder: vitest refuses to run
          // projects with different maxWorkers in the same execution group,
          // which broke every full-config run (test:ci:full — the nightly)
          // while path-filtered PR commands never triggered it.
          sequence: { groupOrder: 0 },
          include: [
            'tests/unit/services/**/*.{test,spec}.{js,ts}',
            'tests/unit/utils/**/*.{test,spec}.{js,ts}',
            'tests/unit/repositories/**/*.{test,spec}.{js,ts}',
            'tests/unit/database/**/*.{test,spec}.{js,ts}',
            'tests/unit/security/**/*.{test,spec}.{js,ts}',
            'tests/unit/validation/**/*.{test,spec}.{js,ts}',
            'tests/unit/shared/**/*.{test,spec}.{js,ts}',
            'tests/unit/helpers/**/*.{test,spec}.{js,ts}',
            'tests/unit/config/**/*.{test,spec}.{js,ts}',
            'src/services/**/*.{test,spec}.{js,ts}',
            'src/utils/**/*.{test,spec}.{js,ts}',
            'tests/unit/handlers/**/*.{test,spec}.{js,ts}',
            'tests/unit/ipc/**/*.{test,spec}.{js,ts}',
            'tests/unit/electron/**/*.{test,spec}.{js,ts}',
            'tests/unit/contracts/**/*.{test,spec}.{js,ts}',
            'tests/unit/preload/**/*.{test,spec}.{js,ts}',
            'tests/unit/oauth/**/*.{test,spec}.{js,ts}',
            'tests/unit/connectors/**/*.{test,spec}.{js,ts}',
            'tests/unit/core/**/*.{test,spec}.{js,ts}',
            'tests/unit/plugins/**/*.{test,spec}.{js,ts}',
            'tests/unit/mcp/**/*.{test,spec}.{js,ts}',
            'tests/unit/cli/**/*.{test,spec}.{js,ts}',
            'tests/unit/architecture/**/*.{test,spec}.{js,ts}',
            'tests/unit/extension/**/*.{test,spec}.{js,ts}',
            'tests/unit/eval/**/*.{test,spec}.{js,ts}',
            'tests/builders/**/*.{test,spec}.{js,ts}',
            'tests/unit/contactRanking.test.ts',
            'tests/unit/emailParser.test.ts',
            'tests/unit/esModuleTest.test.ts',
            'tests/unit/legacy/**/*.{test,spec}.{js,ts}',
            'tests/factories/**/*.{test,spec}.{js,ts}',
          ],
          exclude: [],
        },
      },
      // Node.js environment for integration & perf tests (sequential — real SQLite)
      {
        extends: false,
        test: {
          name: 'node-db',
          environment: 'node',
          globals: true,
          setupFiles: ['./tests/setup/vitest.setup.node.ts'],
          // Sequential: real SQLite databases, shared state possible.
          // isolate:false — each file still gets its own TestDatabase
          // instance, so per-file DB state stays isolated; this only
          // collapses the per-file fork/module-reimport cost.
          isolate: false,
          fileParallelism: false,
          maxWorkers: 1,
          // Unique groupOrder (see the node project) — runs after unit lanes.
          sequence: { groupOrder: 2 },
          include: [
            'tests/integration/**/*.{test,spec}.{js,ts}',
            ...(excludePerf ? [] : [NODE_DB_PERF_GLOB]),
          ],
          exclude: [
            // React component integration tests go to happy-dom project
            'tests/integration/**/*.{test,spec}.{jsx,tsx}',
            // These two files both vi.mock() the same gmailApiClient module
            // path with different factories. Under isolate:false the module
            // registry is shared across files in the worker, so the second
            // file's factory doesn't cleanly re-intercept the module and its
            // fetchMessageList/fetchBatchMetadata call-tracking goes stale —
            // see node-db-isolated below.
            'tests/integration/gmail/onboarding-quick-scan.test.ts',
            'tests/integration/gmail/ClassifierPerformance.test.ts',
            // Collides with apple-contacts-writeback-queue.test.ts, which
            // vi.mock()s the same MacContactsBridge module path with a
            // different factory — see node-db-isolated below.
            'tests/integration/plugins/consent-revoke-gate.test.ts',
            // Story 89.6: these vi.mock() the AD-31 hiddenSources module to
            // switch the list off. Under isolate:false an earlier file has
            // already loaded the real module, so the mock never applies —
            // see node-db-isolated below.
            'tests/integration/kg/gapDisposition.test.ts',
            'tests/integration/kg/gapReview.test.ts',
            'tests/integration/kg/gapRollupParity.test.ts',
          ],
        },
      },
      // Small carve-out for node-db files whose vi.mock() factories collide
      // under isolate:false (shared module registry across files in the
      // worker). Kept isolated so each file gets its own module graph.
      {
        extends: false,
        test: {
          name: 'node-db-isolated',
          environment: 'node',
          globals: true,
          setupFiles: ['./tests/setup/vitest.setup.node.ts'],
          isolate: true,
          fileParallelism: false,
          maxWorkers: 1,
          // Unique groupOrder (see the node project) — runs last.
          sequence: { groupOrder: 3 },
          include: [
            'tests/integration/gmail/onboarding-quick-scan.test.ts',
            'tests/integration/gmail/ClassifierPerformance.test.ts',
            'tests/integration/plugins/consent-revoke-gate.test.ts',
            'tests/integration/kg/gapDisposition.test.ts',
            'tests/integration/kg/gapReview.test.ts',
            'tests/integration/kg/gapRollupParity.test.ts',
          ],
        },
      },
      // Happy DOM environment for React component tests
      {
        extends: false,
        test: {
          name: 'happy-dom',
          environment: 'happy-dom',
          globals: true,
          setupFiles: ['./tests/setup/vitest.setup.happydom.ts'],
          // Parallel: all deps mocked, each file gets isolated module context
          isolate: true,
          fileParallelism: true,
          maxWorkers: 4,
          sequence: { groupOrder: 1 },
          include: [
            'tests/unit/components/**/*.{test,spec}.{js,ts,jsx,tsx}',
            'tests/unit/pages/**/*.{test,spec}.{js,ts,jsx,tsx}',
            'tests/unit/renderer/**/*.{test,spec}.{js,ts,jsx,tsx}',
            'tests/unit/hooks/**/*.{test,spec}.{js,ts,jsx,tsx}',
            'tests/unit/stores/**/*.{test,spec}.{js,ts,jsx,tsx}',
            'src/renderer/**/*.{test,spec}.{js,ts,jsx,tsx}',
            // Only include React component integration tests (.tsx/.jsx)
            'tests/integration/**/*.{test,spec}.{jsx,tsx}',
            // React-hook/component perf suites (.perf.test.{jsx,tsx}) — the
            // node-db perf glob only matches .{js,ts} and runs in the node
            // environment, which is wrong for a renderer hook. Collect the
            // .tsx perf files here so `test:perf` / full runs still exercise
            // them under happy-dom.
            'tests/performance/**/*.perf.test.{jsx,tsx}',
          ],
          exclude: [
            // Graph component tests have unresolvable imports (React JSX transform not configured for happy-dom project)
            'tests/integration/graph/**/*.{test,spec}.{jsx,tsx}',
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
      '@renderer/components': resolve(
        __dirname,
        './src/renderer/src/components'
      ),
      '@renderer/hooks': resolve(__dirname, './src/renderer/src/hooks'),
      '@renderer/utils': resolve(__dirname, './src/renderer/src/utils'),
      '@renderer/ui': resolve(__dirname, './src/renderer/src/ui'),
      '@renderer/pages': resolve(__dirname, './src/renderer/src/pages'),
      '@renderer/i18n': resolve(__dirname, './src/renderer/src/i18n'),
      // Handle CSS and asset imports
      '\\.(css|less|scss|sass)$': 'identity-obj-proxy',
      // Mock electron-store
      'electron-store': resolve(__dirname, './src/__mocks__/electron-store.js'),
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
