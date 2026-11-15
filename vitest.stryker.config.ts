import { defineConfig } from 'vite';
import { resolve } from 'path';

/**
 * Dedicated Vitest config for Stryker mutation testing.
 *
 * Deliberately flat (no `projects`, no globalSetup, no forceExit): the
 * Stryker vitest-runner manages its own worker lifecycle and forces
 * single-threaded execution with per-test coverage analysis, so the main
 * config's multi-project/parallelism tuning would only get in the way.
 *
 * Includes ONLY the test files that exercise the mutation allowlist in
 * stryker.config.json (deduplication core, IPC key transforms,
 * normalization utils). All of these run in the node environment with the
 * globally mocked electron from vitest.setup.node.ts. better-sqlite3 is
 * mocked globally too, but several dedup tests `vi.unmock` it to run SQL
 * predicates against a real in-memory database. The driver's Node-API
 * prebuild ships in its tarball, so CI mutation jobs' `npm ci
 * --ignore-scripts` already leaves a loadable binding.
 */
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    setupFiles: [
      './tests/setup/vitest.setup.node.ts',
      './tests/setup/vitest.setup.stryker.ts',
    ],
    testTimeout: 15000,
    hookTimeout: 10000,
    include: [
      'tests/unit/services/kg/workflows/deduplication/**/*.{test,spec}.ts',
      'tests/unit/utils/normalizationUtils*.test.ts',
      'tests/unit/renderer/ipc/transforms.property.test.ts',
    ],
    exclude: ['node_modules', 'dist', 'dist-electron', 'coverage'],
  },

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
      '@renderer': resolve(__dirname, './src/renderer/src'),
    },
  },

  esbuild: {
    target: 'node22',
  },
});
