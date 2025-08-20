#!/usr/bin/env node

/**
 * HMR Performance Test Script
 * 
 * This script helps monitor and test HMR (Hot Module Replacement) performance
 * to identify issues causing blank screens or delays.
 */

const fs = require('fs');
const path = require('path');

console.log('🔍 HMR Performance Test Script');
console.log('==============================\n');

// Check for common HMR issues
const checks = [
  {
    name: 'Tailwind CSS v4 Configuration',
    check: () => {
      const postcssConfig = fs.readFileSync('postcss.config.cjs', 'utf8');
      const hasTailwindV4 = postcssConfig.includes('@tailwindcss/postcss');
      return {
        status: hasTailwindV4 ? '✅' : '❌',
        message: hasTailwindV4 ? 'Using Tailwind CSS v4 PostCSS plugin' : 'Not using Tailwind CSS v4 PostCSS plugin'
      };
    }
  },
  {
    name: 'Duplicate Tailwind Imports',
    check: () => {
      const mainTsx = fs.readFileSync('src/renderer/src/main.tsx', 'utf8');
      const appTsx = fs.readFileSync('src/renderer/src/App.tsx', 'utf8');
      const mainImports = (mainTsx.match(/import.*tailwind\.css/g) || []).length;
      const appImports = (appTsx.match(/import.*tailwind\.css/g) || []).length;
      const totalImports = mainImports + appImports;
      
      return {
        status: totalImports <= 1 ? '✅' : '❌',
        message: `Found ${totalImports} Tailwind CSS imports (should be 1 or fewer)`
      };
    }
  },
  {
    name: 'Vite HMR Configuration',
    check: () => {
      const viteConfig = fs.readFileSync('electron.vite.config.js', 'utf8');
      const hasHmrConfig = viteConfig.includes('hmr:');
      const hasOptimizeDeps = viteConfig.includes('optimizeDeps:');
      
      return {
        status: hasHmrConfig && hasOptimizeDeps ? '✅' : '⚠️',
        message: hasHmrConfig && hasOptimizeDeps 
          ? 'HMR and optimizeDeps configured' 
          : 'Missing HMR or optimizeDeps configuration'
      };
    }
  },
  {
    name: 'Large CSS Files',
    check: () => {
      const tailwindCssPath = 'src/renderer/src/styles/tailwind.css';
      if (!fs.existsSync(tailwindCssPath)) {
        return {
          status: '❌',
          message: 'Tailwind CSS file not found'
        };
      }
      
      const stats = fs.statSync(tailwindCssPath);
      const sizeKB = Math.round(stats.size / 1024);
      
      return {
        status: sizeKB < 50 ? '✅' : '⚠️',
        message: `Tailwind CSS file size: ${sizeKB}KB ${sizeKB > 50 ? '(consider optimizing)' : ''}`
      };
    }
  },
  {
    name: 'Node Modules Size',
    check: () => {
      const nodeModulesPath = 'node_modules';
      if (!fs.existsSync(nodeModulesPath)) {
        return {
          status: '❌',
          message: 'node_modules not found'
        };
      }
      
      // This is a rough estimate - in production you'd want a more accurate method
      const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
      const depCount = Object.keys(packageJson.dependencies || {}).length + 
                      Object.keys(packageJson.devDependencies || {}).length;
      
      return {
        status: depCount < 100 ? '✅' : '⚠️',
        message: `Total dependencies: ${depCount} ${depCount > 100 ? '(consider reducing)' : ''}`
      };
    }
  }
];

// Run all checks
console.log('Running HMR performance checks...\n');

checks.forEach(({ name, check }) => {
  try {
    const result = check();
    console.log(`${result.status} ${name}: ${result.message}`);
  } catch (error) {
    console.log(`❌ ${name}: Error - ${error.message}`);
  }
});

console.log('\n📋 Recommendations:');
console.log('==================');
console.log('1. If you see duplicate Tailwind imports, remove them');
console.log('2. If CSS file is large, consider splitting into smaller files');
console.log('3. If dependencies are high, consider using fewer packages');
console.log('4. Ensure Vite HMR is properly configured');
console.log('5. Check browser console for any CSS processing errors');
console.log('\n🚀 To test HMR performance:');
console.log('1. Run: npm run dev');
console.log('2. Make a small change to a component');
console.log('3. Watch the terminal for HMR timing');
console.log('4. Check browser console for any errors');

console.log('\n✨ HMR Performance Test Complete!');

