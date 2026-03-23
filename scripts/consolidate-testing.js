#!/usr/bin/env node

/**
 * Testing Framework Consolidation Script
 * 
 * This script helps consolidate testing frameworks to reduce dependencies.
 * Currently you have: Jest, Vitest, Cypress, and Playwright
 * Recommendation: Use only Playwright for E2E and Vitest for unit tests
 */

const fs = require('fs');

console.log('🧪 Testing Framework Consolidation');
console.log('==================================\n');

// Current testing dependencies
const currentTestingDeps = {
  jest: ['jest', 'jest-environment-jsdom', 'jest-junit', 'jest-watch-typeahead', '@testing-library/jest-dom'],
  vitest: ['vitest', '@vitest/browser', '@vitest/coverage-v8'],
  cypress: ['cypress'],
  playwright: ['playwright', '@playwright/test'],
  testing_libs: ['@testing-library/react', '@testing-library/user-event', 'msw']
};

// Recommended minimal setup
const recommendedSetup = {
  e2e: ['playwright', '@playwright/test'],
  unit: ['vitest', '@vitest/browser'],
  testing_libs: ['@testing-library/react', '@testing-library/user-event']
};

function readPackageJson() {
  return JSON.parse(fs.readFileSync('package.json', 'utf8'));
}

function analyzeCurrentSetup() {
  const pkg = readPackageJson();
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  
  console.log('📊 Current Testing Setup:');
  console.log('=========================\n');
  
  Object.entries(currentTestingDeps).forEach(([framework, packages]) => {
    const installed = packages.filter(pkg => deps[pkg]);
    if (installed.length > 0) {
      console.log(`${framework.toUpperCase()}:`);
      installed.forEach(pkg => {
        console.log(`  ✅ ${pkg}`);
      });
      console.log('');
    }
  });
  
  const totalTestingDeps = Object.values(currentTestingDeps)
    .flat()
    .filter(pkg => deps[pkg]).length;
    
  console.log(`Total testing dependencies: ${totalTestingDeps}\n`);
}

function showConsolidationOptions() {
  console.log('💡 Consolidation Options:');
  console.log('=========================\n');
  
  console.log('Option 1: Minimal Setup (Recommended)');
  console.log('  - E2E: Playwright only');
  console.log('  - Unit: Vitest only');
  console.log('  - Libraries: @testing-library/react, @testing-library/user-event');
  console.log('  - Estimated reduction: 8-10 dependencies\n');
  
  console.log('Option 2: Keep Current + Optimize');
  console.log('  - Keep all frameworks but remove unused addons');
  console.log('  - Remove: jest-junit, jest-watch-typeahead, @vitest/coverage-v8');
  console.log('  - Estimated reduction: 3-4 dependencies\n');
  
  console.log('Option 3: Jest-Only Setup');
  console.log('  - Remove: Vitest, Cypress');
  console.log('  - Keep: Jest + Playwright');
  console.log('  - Estimated reduction: 6-8 dependencies\n');
}

function createMinimalSetup() {
  const pkg = readPackageJson();
  
  console.log('🔧 Creating minimal testing setup...\n');
  
  // Remove Jest-related dependencies
  const jestDeps = ['jest', 'jest-environment-jsdom', 'jest-junit', 'jest-watch-typeahead', '@testing-library/jest-dom'];
  jestDeps.forEach(dep => {
    if (pkg.devDependencies && pkg.devDependencies[dep]) {
      delete pkg.devDependencies[dep];
      console.log(`✅ Removed: ${dep}`);
    }
  });
  
  // Remove Cypress
  if (pkg.devDependencies && pkg.devDependencies['cypress']) {
    delete pkg.devDependencies['cypress'];
    console.log('✅ Removed: cypress');
  }
  
  // Remove unused Vitest coverage
  if (pkg.devDependencies && pkg.devDependencies['@vitest/coverage-v8']) {
    delete pkg.devDependencies['@vitest/coverage-v8'];
    console.log('✅ Removed: @vitest/coverage-v8');
  }
  
  // Remove MSW if not needed
  if (pkg.devDependencies && pkg.devDependencies['msw']) {
    delete pkg.devDependencies['msw'];
    console.log('✅ Removed: msw');
  }
  
  fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
  
  console.log('\n📝 Updated package.json with minimal testing setup');
  console.log('📋 Remaining testing dependencies:');
  console.log('  - Playwright (E2E)');
  console.log('  - Vitest (Unit)');
  console.log('  - @testing-library/react');
  console.log('  - @testing-library/user-event');
}

function updateTestScripts() {
  const pkg = readPackageJson();
  
  console.log('\n📝 Updating test scripts...\n');
  
  // Remove Jest-related scripts
  const jestScripts = [
    'test:unit', 'test:integration', 'test:services', 'test:renderer', 'test:main',
    'test:watch:unit', 'test:coverage:services', 'test:ci:unit', 'test:ci:coverage'
  ];
  
  jestScripts.forEach(script => {
    if (pkg.scripts && pkg.scripts[script]) {
      delete pkg.scripts[script];
      console.log(`✅ Removed script: ${script}`);
    }
  });
  
  // Update remaining scripts to use Vitest
  if (pkg.scripts && pkg.scripts.test) {
    pkg.scripts.test = 'vitest';
    console.log('✅ Updated: test script to use vitest');
  }
  
  if (pkg.scripts && pkg.scripts['test:watch']) {
    pkg.scripts['test:watch'] = 'vitest --watch';
    console.log('✅ Updated: test:watch script to use vitest');
  }
  
  if (pkg.scripts && pkg.scripts['test:coverage']) {
    pkg.scripts['test:coverage'] = 'vitest --coverage';
    console.log('✅ Updated: test:coverage script to use vitest');
  }
  
  fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
}

// Main execution
analyzeCurrentSetup();
showConsolidationOptions();

console.log('❓ Which option would you like to apply?');
console.log('1. Minimal Setup (Recommended)');
console.log('2. Keep Current + Optimize');
console.log('3. Jest-Only Setup');
console.log('4. Cancel');

process.stdin.once('data', (data) => {
  const choice = data.toString().trim();
  
  switch (choice) {
    case '1':
      console.log('\n🚀 Applying minimal testing setup...\n');
      createMinimalSetup();
      updateTestScripts();
      console.log('\n✨ Testing framework consolidation complete!');
      console.log('\n📋 Next steps:');
      console.log('1. Run: npm install');
      console.log('2. Update your test files to use Vitest instead of Jest');
      console.log('3. Run: npm run test to verify everything works');
      break;
    case '2':
      console.log('\n⚠️  Option 2 not implemented yet. Please run the optimize:deps script instead.');
      break;
    case '3':
      console.log('\n⚠️  Option 3 not implemented yet. Please run the optimize:deps script instead.');
      break;
    default:
      console.log('\n❌ Operation cancelled.');
  }
  
  process.exit(0);
});

