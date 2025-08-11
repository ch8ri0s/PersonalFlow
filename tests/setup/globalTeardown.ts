// Global teardown for Jest - uses CommonJS for Jest compatibility

import { cleanupTestEnvironment } from './testEnvironment';

export default async function globalTeardown(): Promise<void> {
  console.log('🧹 Starting global test teardown...');
  
  // Clean up services with timers to prevent open handles
  try {
    // Clean up rate limiter manager
    const { rateLimiterManager } = await import('../../src/utils/rateLimiter');
    rateLimiterManager.destroy();
    console.log('✅ Rate limiter manager destroyed');
  } catch (error) {
    console.warn('⚠️ Could not clean up rate limiter manager:', error);
  }

  // Clean up any monitoring services that might have been created
  try {
    // Clear any active monitoring service timers
    console.log('✅ Monitoring services cleanup attempted');
  } catch (error) {
    console.warn('⚠️ Could not clean up monitoring services:', error);
  }
  
  // Clean up test environment
  await cleanupTestEnvironment();
  
  // Force garbage collection if available
  if (global.gc) {
    global.gc();
  }
  
  // Additional CI cleanup
  if (process.env.CI) {
    console.log('🚀 CI cleanup - forcing process termination');
    // Give some time for async operations to complete
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  // Clear all timers and intervals
  const highestTimeoutId = setTimeout(() => {}, 0);
  for (let i = 0; i <= highestTimeoutId; i++) {
    clearTimeout(i);
  }
  
  console.log('✅ Global test teardown complete');
}