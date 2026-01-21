import { vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';

// Track open resources for cleanup
const openDatabases = new Set<any>();
const eventListeners = new Map<any, any[]>();
const timers = new Set<any>();

/**
 * Helper to register database for cleanup.
 */
export function registerDatabaseForCleanup(db: any) {
  if (db) openDatabases.add(db);
}

/**
 * Helper to register event listener for cleanup.
 */
export function registerEventListenerForCleanup(
  target: any,
  event: string,
  handler: any
) {
  if (!eventListeners.has(target)) {
    eventListeners.set(target, []);
  }
  eventListeners.get(target)!.push({ event, handler });
}

/**
 * Setup global cleanup helpers.
 */
export function setupCleanupHelpers() {
  global.registerDatabaseForCleanup = registerDatabaseForCleanup;
  global.registerEventListenerForCleanup = registerEventListenerForCleanup;

  // Mock process.exit to prevent migration CLI from terminating test suite
  const originalExit = process.exit;
  beforeAll(() => {
    process.exit = vi.fn() as any;
  });

  afterAll(() => {
    process.exit = originalExit;
  });

  // Clear all mocks before each test
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Cleanup after each test
  afterEach(async () => {
    // Clean up any services that might have timers
    try {
      // Clean up rate limiter if it was used in the test
      const { rateLimiterManager } = await import('../../src/utils/rateLimiter');
      if (rateLimiterManager) {
        rateLimiterManager.destroy();
      }
    } catch (error) {
      // Ignore cleanup errors in individual tests
    }

    // Close all registered databases
    for (const db of openDatabases) {
      try {
        if (db && typeof db.close === 'function') {
          db.close();
        }
      } catch (error) {
        // Ignore close errors
      }
    }
    openDatabases.clear();

    // Remove all registered event listeners
    for (const [target, listeners] of eventListeners) {
      for (const { event, handler } of listeners) {
        try {
          if (target && typeof target.removeEventListener === 'function') {
            target.removeEventListener(event, handler);
          }
        } catch (error) {
          // Ignore removal errors
        }
      }
    }
    eventListeners.clear();

    // Clear all timers
    vi.clearAllTimers();
    timers.clear();

    // Clear all mocks
    vi.clearAllMocks();

    // NOTE: vi.resetModules() removed - was causing test failures
    // It reset window.kg mocks to data: null between tests, causing components
    // to render before new mocks were set, leading to timeouts.
    // vi.clearAllMocks() is sufficient for isolating tests.

    // Force garbage collection if available (for memory profiling)
    if (global.gc && process.env.TEST_MEMORY_PROFILE) {
      try {
        global.gc();
      } catch (error) {
        // GC not available
      }
    }

    // Log memory usage if profiling is enabled
    if (process.env.TEST_MEMORY_PROFILE) {
      const usage = process.memoryUsage();
      const heapUsedMB = (usage.heapUsed / 1024 / 1024).toFixed(2);
      const heapTotalMB = (usage.heapTotal / 1024 / 1024).toFixed(2);
      if (usage.heapUsed > 2 * 1024 * 1024 * 1024) {
        // > 2GB
        console.warn(
          `⚠️  High memory usage: ${heapUsedMB}MB / ${heapTotalMB}MB heap`
        );
      }
    }
  });
}

/**
 * Setup console output suppression for tests.
 */
export function setupConsoleSupression() {
  // Suppress console output in tests unless explicitly needed
  if (!process.env.VERBOSE_TESTS) {
    const originalConsole = { ...console };

    // Suppress debug logs completely in tests
    console.debug = () => {};

    // Suppress info logs unless they're important
    console.info = (...args) => {
      const message = args.join(' ');
      if (
        message.includes('ERROR') ||
        message.includes('FAIL') ||
        message.includes('✅') ||
        message.includes('🔧') ||
        process.env.VERBOSE_TESTS
      ) {
        originalConsole.info(...args);
      }
    };

    console.warn = (...args) => {
      const message = args.join(' ');
      if (
        message.includes('React') ||
        message.includes('Warning:') ||
        message.includes('Error:') ||
        message.includes('better-sqlite3') ||
        process.env.VERBOSE_TESTS
      ) {
        originalConsole.warn(...args);
      }
    };

    console.error = (...args) => {
      const message = args.join(' ');

      // Skip intentional test error messages
      const isIntentionalTestError =
        message.includes('Failed to update contact field') ||
        message.includes('Failed to delete contact') ||
        message.includes('Failed to delete contact in bulk operation');

      if (
        !isIntentionalTestError &&
        (message.includes('Error:') ||
          message.includes('Failed') ||
          process.env.VERBOSE_TESTS)
      ) {
        originalConsole.error(...args);
      }
    };
  }
}
