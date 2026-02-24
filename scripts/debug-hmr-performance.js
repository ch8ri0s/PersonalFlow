#!/usr/bin/env node

/**
 * HMR Performance Debug Script
 * 
 * This script helps identify what's causing slow HMR updates by analyzing:
 * 1. File sizes and import chains
 * 2. Heavy dependencies
 * 3. Potential bottlenecks in the build process
 */

const fs = require('fs');
const path = require('path');

console.log('🔍 HMR Performance Debug Script');
console.log('================================\n');

// Files to analyze for potential HMR bottlenecks
const criticalFiles = [
  'src/renderer/src/main.tsx',
  'src/renderer/src/App.tsx',
  'src/renderer/src/layout/AppRoutes.tsx',
  'src/renderer/src/layout/AppLayout.tsx',
  'src/renderer/src/styles/tailwind.css',
  'src/renderer/src/i18n/index.ts'
];

// Heavy dependencies that might slow down HMR
const heavyDependencies = [
  '@huggingface/transformers',
  'onnxruntime-node',
  'better-sqlite3',
  'googleapis',
  'electron',
  'framer-motion',
  '@tanstack/react-table',
  '@tanstack/react-virtual'
];

function getFileSize(filePath) {
  try {
    const stats = fs.statSync(filePath);
    return Math.round(stats.size / 1024); // KB
  } catch (error) {
    return 0;
  }
}

function countImports(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    const importMatches = content.match(/^import\s+.*from\s+['"][^'"]+['"]/gm);
    return importMatches ? importMatches.length : 0;
  } catch (error) {
    return 0;
  }
}

function analyzeFile(filePath) {
  const size = getFileSize(filePath);
  const imports = countImports(filePath);
  
  return {
    path: filePath,
    size: size,
    imports: imports,
    status: size > 50 ? '⚠️' : '✅'
  };
}

function checkHeavyDependencies() {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  
  console.log('📦 Heavy Dependencies Analysis:');
  console.log('==============================\n');
  
  heavyDependencies.forEach(dep => {
    if (deps[dep]) {
      console.log(`⚠️  ${dep}: ${deps[dep]} (may slow HMR)`);
    }
  });
  
  console.log('');
}

function analyzeCriticalFiles() {
  console.log('📁 Critical Files Analysis:');
  console.log('===========================\n');
  
  const results = criticalFiles.map(analyzeFile);
  
  results.forEach(({ path, size, imports, status }) => {
    console.log(`${status} ${path}:`);
    console.log(`   Size: ${size}KB`);
    console.log(`   Imports: ${imports}`);
    console.log('');
  });
  
  const totalSize = results.reduce((sum, file) => sum + file.size, 0);
  const totalImports = results.reduce((sum, file) => sum + file.imports, 0);
  
  console.log(`📊 Summary:`);
  console.log(`   Total size: ${totalSize}KB`);
  console.log(`   Total imports: ${totalImports}`);
  console.log(`   Average size: ${Math.round(totalSize / results.length)}KB`);
  console.log(`   Average imports: ${Math.round(totalImports / results.length)}`);
  console.log('');
}

function checkViteConfig() {
  console.log('⚙️  Vite Configuration Check:');
  console.log('============================\n');
  
  try {
    const viteConfig = fs.readFileSync('electron.vite.config.js', 'utf8');
    
    const checks = [
      { name: 'HMR Configuration', pattern: /hmr:\s*{/, found: false },
      { name: 'OptimizeDeps', pattern: /optimizeDeps:\s*{/, found: false },
      { name: 'ESBuild Configuration', pattern: /esbuild:\s*{/, found: false },
      { name: 'CSS Source Maps', pattern: /devSourcemap:\s*true/, found: false }
    ];
    
    checks.forEach(check => {
      check.found = check.pattern.test(viteConfig);
      console.log(`${check.found ? '✅' : '❌'} ${check.name}`);
    });
    
    console.log('');
  } catch (error) {
    console.log('❌ Could not read Vite config');
    console.log('');
  }
}

function checkNodeModulesSize() {
  console.log('📦 Node Modules Analysis:');
  console.log('========================\n');
  
  try {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    const deps = Object.keys(pkg.dependencies || {}).length;
    const devDeps = Object.keys(pkg.devDependencies || {}).length;
    const total = deps + devDeps;
    
    console.log(`📊 Dependencies: ${deps}`);
    console.log(`📊 Dev Dependencies: ${devDeps}`);
    console.log(`📊 Total: ${total}`);
    
    if (total > 100) {
      console.log('⚠️  High dependency count may slow HMR');
    } else if (total > 80) {
      console.log('⚠️  Moderate dependency count');
    } else {
      console.log('✅ Good dependency count');
    }
    
    console.log('');
  } catch (error) {
    console.log('❌ Could not analyze dependencies');
    console.log('');
  }
}

function provideRecommendations() {
  console.log('💡 HMR Performance Recommendations:');
  console.log('===================================\n');
  
  console.log('1. 🚀 Immediate Actions:');
  console.log('   - Restart the dev server: npm run dev');
  console.log('   - Clear Vite cache: rm -rf node_modules/.vite');
  console.log('   - Check browser console for errors');
  console.log('');
  
  console.log('2. 🔧 Configuration Optimizations:');
  console.log('   - Ensure lazy loading is implemented');
  console.log('   - Add heavy dependencies to optimizeDeps.exclude');
  console.log('   - Use CSS modules for component-specific styles');
  console.log('');
  
  console.log('3. 📦 Dependency Optimizations:');
  console.log('   - Remove unused dependencies: npm run optimize:deps');
  console.log('   - Consolidate testing frameworks: npm run consolidate:testing');
  console.log('   - Consider moving heavy deps to optionalDependencies');
  console.log('');
  
  console.log('4. 🔍 Debugging Steps:');
  console.log('   - Monitor network tab in dev tools');
  console.log('   - Check Vite dev server logs');
  console.log('   - Use browser performance profiler');
  console.log('');
  
  console.log('5. ⚡ Advanced Optimizations:');
  console.log('   - Implement code splitting for large components');
  console.log('   - Use dynamic imports for heavy libraries');
  console.log('   - Consider using SWC instead of Babel');
  console.log('');
}

// Main execution
console.log('Analyzing HMR performance bottlenecks...\n');

checkNodeModulesSize();
analyzeCriticalFiles();
checkHeavyDependencies();
checkViteConfig();
provideRecommendations();

console.log('✨ HMR Performance Debug Complete!');
console.log('\n🚀 Next steps:');
console.log('1. Review the analysis above');
console.log('2. Apply recommended optimizations');
console.log('3. Test HMR performance: npm run dev');
console.log('4. Monitor for improvements');

