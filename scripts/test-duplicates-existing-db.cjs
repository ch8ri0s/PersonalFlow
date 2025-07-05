#!/usr/bin/env node

/**
 * Script to test duplicate detection against existing database
 * This script runs the ContactIntelligenceService tests against the real database
 */

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

console.log('🔍 Testing Contact Intelligence Service against existing database...\n');

// Check if database exists
const os = require('os');
const dbPath = path.join(os.homedir(), 'Library', 'Application Support', 'personalflow', 'database.db');
if (!fs.existsSync(dbPath)) {
  console.error('❌ Database not found at:', dbPath);
  console.log('💡 Run the initialization script first: npm run db:init');
  process.exit(1);
}

console.log('✅ Database found at:', dbPath);

// Check database size and basic info
try {
  const stats = fs.statSync(dbPath);
  console.log(`📊 Database size: ${Math.round(stats.size / 1024)} KB`);
  console.log(`📅 Last modified: ${stats.mtime.toISOString()}\n`);
} catch (error) {
  console.warn('⚠️  Could not read database stats:', error.message);
}

// Ensure we're using the correct Node.js version for tests
console.log('🔧 Rebuilding native modules for current Node.js version...');
try {
  execSync('npm run rebuild-node', { stdio: 'pipe' });
  console.log('✅ Native modules rebuilt successfully\n');
} catch (error) {
  console.warn('⚠️  Warning: Could not rebuild native modules:', error.message);
  console.log('Proceeding with test anyway...\n');
}

// Run the specific test file
console.log('🧪 Running ContactIntelligenceService tests against existing database...\n');

const testCommand = [
  'npx jest',
  '--testPathPattern=ContactIntelligenceService.existing-db.test.ts',
  '--verbose',
  '--no-cache',
  '--detectOpenHandles',
  '--forceExit'
].join(' ');

try {
  // Set environment variable to indicate we're testing against real DB
  process.env.TEST_REAL_DATABASE = 'true';
  
  console.log(`Running: ${testCommand}\n`);
  
  execSync(testCommand, { 
    stdio: 'inherit',
    cwd: path.join(__dirname, '..')
  });
  
  console.log('\n✅ Tests completed successfully!');
  
} catch (error) {
  console.error('\n❌ Tests failed:', error.message);
  
  // Provide helpful debugging information
  console.log('\n🔧 Debugging tips:');
  console.log('1. Make sure the database is initialized: npm run db:init');
  console.log('2. Check if there are contacts in the database');
  console.log('3. Verify native modules are working: npm run rebuild-node');
  console.log('4. Run individual test: npm test -- ContactIntelligenceService.existing-db');
  
  process.exit(1);
}

console.log('\n🎉 Duplicate detection testing completed!');