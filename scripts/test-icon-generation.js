#!/usr/bin/env node

/**
 * Test icon generation and show the results
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const projectRoot = path.join(__dirname, '..');
const assetsDir = path.join(projectRoot, 'assets');

console.log('🎨 Testing enhanced icon generation...');
console.log('');

try {
  // Run the enhanced icon generation
  console.log('📸 Generating enhanced icons...');
  execSync('bash scripts/create-enhanced-icon.sh', { 
    stdio: 'inherit', 
    cwd: projectRoot 
  });
  
  console.log('');
  console.log('📋 Checking generated files...');
  
  const expectedFiles = [
    'icon.icns',
    'icon-dev.icns',
    'personalFlow.png'
  ];
  
  const results = [];
  
  for (const file of expectedFiles) {
    const filePath = path.join(assetsDir, file);
    const exists = fs.existsSync(filePath);
    const stats = exists ? fs.statSync(filePath) : null;
    
    results.push({
      file,
      exists,
      size: stats ? Math.round(stats.size / 1024) + ' KB' : 'N/A',
      path: filePath
    });
  }
  
  console.log('');
  console.log('📊 Generation Results:');
  console.log('┌─────────────────────┬────────┬─────────┐');
  console.log('│ File                │ Status │ Size    │');
  console.log('├─────────────────────┼────────┼─────────┤');
  
  results.forEach(({ file, exists, size }) => {
    const status = exists ? '✅ OK ' : '❌ MISS';
    const fileName = file.padEnd(19);
    const sizeStr = size.padEnd(7);
    console.log(`│ ${fileName} │ ${status} │ ${sizeStr} │`);
  });
  
  console.log('└─────────────────────┴────────┴─────────┘');
  console.log('');
  
  // Check ImageMagick availability
  try {
    execSync('which magick', { stdio: 'pipe' });
    console.log('🎯 ImageMagick detected - enhanced effects applied');
  } catch (e) {
    console.log('⚠️  ImageMagick not found - basic processing used');
    console.log('   Install with: brew install imagemagick');
    console.log('   Enhanced effects (shadows, better DEV overlay) require ImageMagick');
  }
  
  console.log('');
  console.log('🚀 Icon generation test completed!');
  console.log('');
  console.log('🔍 To preview icons:');
  console.log('  • Production: open assets/icon.icns');
  console.log('  • Development: open assets/icon-dev.icns');
  console.log('');
  console.log('📦 To test in build: npm run test:production');
  
} catch (error) {
  console.error('');
  console.error('❌ Icon generation failed:', error.message);
  console.error('');
  process.exit(1);
}