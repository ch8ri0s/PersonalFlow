/**
 * Global setup/teardown for Vitest.
 * Ensures all worker processes are properly cleaned up after test runs.
 */

import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export async function setup() {
  // Kill any stale vitest workers before starting
  try {
    await execAsync('pkill -f "vitest.*forks" 2>/dev/null || true');
  } catch {
    // Ignore errors - no stale processes to kill
  }
}

export async function teardown() {
  // Force kill any remaining vitest worker processes
  try {
    await execAsync('pkill -f "vitest.*forks" 2>/dev/null || true');
  } catch {
    // Ignore errors - processes may already be dead
  }

  // Give processes time to clean up
  await new Promise((resolve) => setTimeout(resolve, 100));
}
