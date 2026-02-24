/**
 * Global setup/teardown for Vitest.
 * Note: Do NOT kill vitest fork workers here — pkill patterns can match
 * the current test run's own workers, causing "Worker exited unexpectedly" errors.
 */

export async function setup() {
  // No-op: vitest manages its own worker lifecycle
}

export async function teardown() {
  // No-op: vitest manages its own worker lifecycle
}
