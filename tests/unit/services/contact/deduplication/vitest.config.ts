import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    setupFiles: ['../../../setup/vitest.setup.ts'],
    testTimeout: 30000, // 30 seconds for complex deduplication tests
    pool: 'threads',
    poolOptions: {
      threads: {
        singleThread: false,
        minThreads: 1,
        maxThreads: 4
      }
    }
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '../../../../../src'),
      '@tests': path.resolve(__dirname, '../../../../')
    }
  }
});