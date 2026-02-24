#!/usr/bin/env node

/**
 * Test production build locally without creating DMG
 */

const { execSync } = require('child_process');
const path = require('path');

console.log('🚀 Testing production build locally...');

try {
  // Build the production version
  console.log('📦 Building production version...');
  execSync('npm run build:electron', { 
    stdio: 'inherit',
    cwd: path.join(__dirname, '..') 
  });

  console.log('✅ Build completed successfully!');
  console.log('🎯 Starting production build...');

  // Run the built version in production mode
  execSync('cross-env NODE_ENV=production electron .', {
    stdio: 'inherit',
    cwd: path.join(__dirname, '..')
  });

} catch (error) {
  console.error('❌ Production build test failed:', error.message);
  process.exit(1);
}