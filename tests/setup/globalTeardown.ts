// Global teardown for Jest - uses CommonJS for Jest compatibility

async function globalTeardown() {
  console.log('🧹 Starting Jest global teardown...');
  
  // Clean up any global test resources
  
  // Reset environment variables
  delete process.env.TESTING;
  
  // Force garbage collection if available
  if (global.gc) {
    global.gc();
  }
  
  console.log('✅ Jest global teardown complete');
}

module.exports = globalTeardown;