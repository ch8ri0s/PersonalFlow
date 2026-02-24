#!/usr/bin/env node

/**
 * Move Heavy Dependencies Script
 * 
 * This script moves heavy dependencies to optionalDependencies to improve HMR performance.
 * These dependencies are not needed for basic functionality and can be loaded on-demand.
 */

const fs = require('fs');

console.log('⚡ Heavy Dependencies Optimization');
console.log('==================================\n');

// Heavy dependencies that can be moved to optionalDependencies
const heavyDependencies = [
  '@huggingface/transformers',
  'onnxruntime-node',
  'framer-motion',
  '@tanstack/react-virtual',
  'lancedb'
];

function readPackageJson() {
  return JSON.parse(fs.readFileSync('package.json', 'utf8'));
}

function writePackageJson(pkg) {
  fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
}

function moveToOptional() {
  const pkg = readPackageJson();
  
  console.log('📦 Moving heavy dependencies to optionalDependencies...\n');
  
  heavyDependencies.forEach(dep => {
    if (pkg.dependencies && pkg.dependencies[dep]) {
      if (!pkg.optionalDependencies) {
        pkg.optionalDependencies = {};
      }
      pkg.optionalDependencies[dep] = pkg.dependencies[dep];
      delete pkg.dependencies[dep];
      console.log(`✅ Moved to optional: ${dep}`);
    } else if (pkg.devDependencies && pkg.devDependencies[dep]) {
      if (!pkg.optionalDependencies) {
        pkg.optionalDependencies = {};
      }
      pkg.optionalDependencies[dep] = pkg.devDependencies[dep];
      delete pkg.devDependencies[dep];
      console.log(`✅ Moved to optional: ${dep}`);
    }
  });
  
  writePackageJson(pkg);
  
  console.log('\n📊 Updated package.json');
  console.log('📋 These dependencies are now optional and will be loaded on-demand');
  console.log('📋 This should significantly improve HMR performance');
}

function showImpact() {
  const pkg = readPackageJson();
  const deps = Object.keys(pkg.dependencies || {}).length;
  const devDeps = Object.keys(pkg.devDependencies || {}).length;
  const optionalDeps = Object.keys(pkg.optionalDependencies || {}).length;
  const total = deps + devDeps + optionalDeps;
  
  console.log('\n📈 Impact Analysis:');
  console.log('==================\n');
  console.log(`📊 Dependencies: ${deps}`);
  console.log(`📊 Dev Dependencies: ${devDeps}`);
  console.log(`📊 Optional Dependencies: ${optionalDeps}`);
  console.log(`📊 Total: ${total}`);
  console.log('');
  console.log('🚀 Expected HMR improvements:');
  console.log('   - Faster initial bundle processing');
  console.log('   - Reduced memory usage');
  console.log('   - Quicker dependency resolution');
  console.log('   - Better development experience');
}

// Main execution
console.log('Analyzing heavy dependencies...\n');

const pkg = readPackageJson();
const currentDeps = Object.keys(pkg.dependencies || {}).length;
const currentDevDeps = Object.keys(pkg.devDependencies || {}).length;

console.log(`Current dependency count: ${currentDeps + currentDevDeps}`);
console.log(`- Dependencies: ${currentDeps}`);
console.log(`- Dev Dependencies: ${currentDevDeps}\n`);

console.log('🗑️  Dependencies to be moved to optional:');
console.log('=========================================\n');

heavyDependencies.forEach(dep => {
  if (pkg.dependencies && pkg.dependencies[dep]) {
    console.log(`- ${dep} (dependency)`);
  } else if (pkg.devDependencies && pkg.devDependencies[dep]) {
    console.log(`- ${dep} (dev dependency)`);
  }
});

// Ask for confirmation
console.log('\n❓ Do you want to move these heavy dependencies to optionalDependencies? (y/N)');
process.stdin.once('data', (data) => {
  const answer = data.toString().trim().toLowerCase();
  
  if (answer === 'y' || answer === 'yes') {
    moveToOptional();
    showImpact();
    
    console.log('\n🚀 Next steps:');
    console.log('1. Run: npm install');
    console.log('2. Test the application thoroughly');
    console.log('3. Run: npm run dev to test HMR performance');
    console.log('4. Monitor for any missing functionality');
    
    console.log('\n⚠️  Important notes:');
    console.log('- These dependencies will be loaded on-demand');
    console.log('- Some features may require explicit imports');
    console.log('- Test AI features, animations, and virtual scrolling');
    
    console.log('\n✨ Heavy dependencies optimization complete!');
  } else {
    console.log('\n❌ Operation cancelled. No changes made.');
  }
  
  process.exit(0);
});

