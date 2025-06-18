// Global teardown for Jest - uses CommonJS for Jest compatibility

import { cleanupTestEnvironment } from './testEnvironment';

export default async function globalTeardown(): Promise<void> {
  console.log('🧹 Starting global test teardown...');
  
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
  
  console.log('✅ Global test teardown complete');
}