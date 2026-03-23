#!/usr/bin/env node

/**
 * Dependency Optimization Script
 * 
 * This script helps reduce the number of dependencies by:
 * 1. Removing unused dependencies
 * 2. Consolidating similar packages
 * 3. Moving dev dependencies to optional dependencies where appropriate
 */

const fs = require('fs');
const { execSync } = require('child_process');

console.log('🔧 Dependency Optimization Script');
console.log('==================================\n');

// Dependencies that can be safely removed (unused)
const unusedDependencies = [
  '@radix-ui/react-popover',
  '@tailwindcss/typography', 
  '@tiptap/core',
  '@tiptap/extension-table',
  '@tiptap/react',
  '@tiptap/starter-kit',
  'aes-js',
  'gcp-metadata',
  'react-tooltip'
];

// Dev dependencies that can be removed (unused)
const unusedDevDependencies = [
  '@babel/plugin-transform-modules-commonjs',
  '@chromatic-com/storybook',
  '@storybook/addon-docs',
  '@storybook/addon-onboarding', 
  '@storybook/addon-vitest',
  '@storybook/test-runner',
  '@types/node-fetch',
  '@vitest/coverage-v8',
  'cross-env',
  'electron-rebuild',
  'electron-reload',
  'identity-obj-proxy',
  'jest-environment-jsdom',
  'jest-junit',
  'jest-watch-typeahead',
  'jose',
  'mocha',
  'msw',
  'postcss-nesting',
  'tailwindcss-animate'
];

// Dependencies that can be moved to optionalDependencies
const optionalDependencies = [
  'lancedb'
];

// Consolidation suggestions
const consolidationSuggestions = [
  {
    name: 'Testing Libraries',
    current: ['jest', 'vitest', 'cypress', 'playwright'],
    suggestion: 'Consider using only Playwright for E2E and Vitest for unit tests'
  },
  {
    name: 'UI Component Libraries',
    current: ['@radix-ui/react-*', 'lucide-react', 'react-icons'],
    suggestion: 'Consolidate to fewer Radix UI components and one icon library'
  },
  {
    name: 'Build Tools',
    current: ['vite', 'electron-vite', 'babel'],
    suggestion: 'Remove Babel if not needed for specific transformations'
  }
];

function readPackageJson() {
  return JSON.parse(fs.readFileSync('package.json', 'utf8'));
}

function writePackageJson(pkg) {
  fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
}

function removeDependencies(dependencies, devDependencies) {
  const pkg = readPackageJson();
  
  console.log('📦 Removing unused dependencies...\n');
  
  // Remove unused dependencies
  dependencies.forEach(dep => {
    if (pkg.dependencies && pkg.dependencies[dep]) {
      delete pkg.dependencies[dep];
      console.log(`✅ Removed dependency: ${dep}`);
    }
  });
  
  // Remove unused dev dependencies
  devDependencies.forEach(dep => {
    if (pkg.devDependencies && pkg.devDependencies[dep]) {
      delete pkg.devDependencies[dep];
      console.log(`✅ Removed dev dependency: ${dep}`);
    }
  });
  
  writePackageJson(pkg);
}

function moveToOptional(dependencies) {
  const pkg = readPackageJson();
  
  console.log('\n📦 Moving to optional dependencies...\n');
  
  dependencies.forEach(dep => {
    if (pkg.dependencies && pkg.dependencies[dep]) {
      if (!pkg.optionalDependencies) {
        pkg.optionalDependencies = {};
      }
      pkg.optionalDependencies[dep] = pkg.dependencies[dep];
      delete pkg.dependencies[dep];
      console.log(`✅ Moved to optional: ${dep}`);
    }
  });
  
  writePackageJson(pkg);
}

function showConsolidationSuggestions() {
  console.log('\n💡 Consolidation Suggestions:');
  console.log('============================\n');
  
  consolidationSuggestions.forEach(({ name, current, suggestion }) => {
    console.log(`📋 ${name}:`);
    console.log(`   Current: ${current.join(', ')}`);
    console.log(`   Suggestion: ${suggestion}\n`);
  });
}

function calculateSavings() {
  const beforeCount = unusedDependencies.length + unusedDevDependencies.length;
  const afterCount = 0;
  
  console.log(`\n📊 Potential Savings:`);
  console.log(`   Dependencies removed: ${unusedDependencies.length}`);
  console.log(`   Dev dependencies removed: ${unusedDevDependencies.length}`);
  console.log(`   Total reduction: ${beforeCount} dependencies`);
  console.log(`   Estimated new total: ~${117 - beforeCount} dependencies`);
}

function showMissingDependencies() {
  console.log('\n⚠️  Missing Dependencies (from depcheck):');
  console.log('=====================================\n');
  console.log('These need to be added if you want to use the figma_make components:');
  console.log('- @radix-ui/react-accordion, @radix-ui/react-alert-dialog, etc.');
  console.log('- react-hook-form, react-day-picker, embla-carousel-react');
  console.log('- recharts, vaul, cmdk, input-otp, sonner');
  console.log('- react-dnd, react-dnd-html5-backend');
  console.log('\nNote: Only add these if you plan to use the figma_make components.');
}

// Main execution
console.log('Analyzing current dependencies...\n');

const pkg = readPackageJson();
const currentDeps = Object.keys(pkg.dependencies || {}).length;
const currentDevDeps = Object.keys(pkg.devDependencies || {}).length;

console.log(`Current dependency count: ${currentDeps + currentDevDeps}`);
console.log(`- Dependencies: ${currentDeps}`);
console.log(`- Dev Dependencies: ${currentDevDeps}\n`);

// Show what will be removed
console.log('🗑️  Dependencies to be removed:');
console.log('=============================\n');

unusedDependencies.forEach(dep => {
  console.log(`- ${dep} (dependency)`);
});

unusedDevDependencies.forEach(dep => {
  console.log(`- ${dep} (dev dependency)`);
});

// Ask for confirmation
console.log('\n❓ Do you want to proceed with removing these dependencies? (y/N)');
process.stdin.once('data', (data) => {
  const answer = data.toString().trim().toLowerCase();
  
  if (answer === 'y' || answer === 'yes') {
    removeDependencies(unusedDependencies, unusedDevDependencies);
    moveToOptional(optionalDependencies);
    calculateSavings();
    showConsolidationSuggestions();
    showMissingDependencies();
    
    console.log('\n🚀 Next steps:');
    console.log('1. Run: npm install');
    console.log('2. Test the application thoroughly');
    console.log('3. Run: npm run test:hmr to verify improvements');
    console.log('4. Consider the consolidation suggestions above');
    
    console.log('\n✨ Dependency optimization complete!');
  } else {
    console.log('\n❌ Operation cancelled. No changes made.');
  }
  
  process.exit(0);
});

