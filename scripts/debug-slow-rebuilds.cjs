#!/usr/bin/env node

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

function log(message) {
  console.log(`[debug-rebuilds] ${message}`);
}

function checkNativeModule(moduleName, expectedFiles = []) {
  const modulePath = path.join(__dirname, '..', 'node_modules', moduleName);
  
  if (!fs.existsSync(modulePath)) {
    return { exists: false, reason: 'Module not installed' };
  }
  
  const buildPath = path.join(modulePath, 'build', 'Release');
  if (!fs.existsSync(buildPath)) {
    return { exists: false, reason: 'No build directory' };
  }
  
  const missingFiles = [];
  for (const file of expectedFiles) {
    if (!fs.existsSync(path.join(buildPath, file))) {
      missingFiles.push(file);
    }
  }
  
  if (missingFiles.length > 0) {
    return { exists: false, reason: `Missing files: ${missingFiles.join(', ')}` };
  }
  
  return { exists: true, reason: 'All files present' };
}

function getModuleSize(moduleName) {
  const modulePath = path.join(__dirname, '..', 'node_modules', moduleName);
  try {
    const stats = execSync(`du -sh "${modulePath}" 2>/dev/null || echo "0B ${modulePath}"`, { encoding: 'utf8' });
    return stats.split('\t')[0] || '0B';
  } catch {
    return 'Unknown';
  }
}

function analyzeHeavyModules() {
  log('🔍 Analyzing heavy native modules...\n');
  
  const heavyModules = [
    {
      name: '@llama-node/llama-cpp',
      files: ['llama-node.node'],
      description: 'LLM C++ bindings (HEAVIEST - can take 10+ minutes)'
    },
    {
      name: '@llama-node/core', 
      files: [],
      description: 'LLM core library'
    },
    {
      name: 'onnxruntime-node',
      files: ['onnxruntime_binding.node'],
      description: 'ONNX runtime for ML models (HEAVY - 2-5 minutes)'
    },
    {
      name: '@xenova/transformers',
      files: [],
      description: 'Transformers library (models download separately)'
    },
    {
      name: 'better-sqlite3',
      files: ['better_sqlite3.node'],
      description: 'SQLite native bindings (fast - 30 seconds)'
    },
    {
      name: 'keytar',
      files: ['keytar.node'],
      description: 'OS keychain access (fast - 30 seconds)'
    }
  ];
  
  console.log('Module Status:');
  console.log('==============');
  
  for (const { name, files, description } of heavyModules) {
    const status = checkNativeModule(name, files);
    const size = getModuleSize(name);
    const statusIcon = status.exists ? '✅' : '❌';
    
    console.log(`${statusIcon} ${name}`);
    console.log(`   Size: ${size}`);
    console.log(`   Status: ${status.reason}`);
    console.log(`   Info: ${description}`);
    console.log('');
  }
}

function identifySlowCulprits() {
  log('🐌 Identifying slow rebuild culprits...\n');
  
  const knownSlowModules = [
    {
      name: '@llama-node/llama-cpp',
      reason: 'Compiles C++ LLAMA inference engine from source',
      solution: 'Consider removing if not using local LLM inference'
    },
    {
      name: 'onnxruntime-node', 
      reason: 'Large ML runtime with platform-specific binaries',
      solution: 'Check if prebuilt binaries are available for your platform'
    },
    {
      name: '@xenova/transformers',
      reason: 'Downloads large model files on first use',
      solution: 'Models cached in ai-models-cache/ after first download'
    }
  ];
  
  console.log('Known Slow Modules:');
  console.log('==================');
  
  for (const { name, reason, solution } of knownSlowModules) {
    const isInstalled = fs.existsSync(path.join(__dirname, '..', 'node_modules', name));
    if (isInstalled) {
      console.log(`🐌 ${name}`);
      console.log(`   Why slow: ${reason}`);
      console.log(`   Solution: ${solution}`);
      console.log('');
    }
  }
}

function suggestOptimizations() {
  log('💡 Optimization suggestions:\n');
  
  const suggestions = [
    '1. Use prebuilt binaries: Set BETTER_SQLITE3_SKIP_PREBUILD_DOWNLOAD=0',
    '2. Increase build parallelism: npm config set jobs max',
    '3. Use local cache: npm config set prefer-online false', 
    '4. Consider removing @llama-node if not using local LLM',
    '5. Cache models: Set TRANSFORMERS_CACHE environment variable',
    '6. Use optimized rebuild script: npm run predev instead of full rebuild'
  ];
  
  suggestions.forEach(suggestion => console.log(suggestion));
  console.log('');
}

function timeRebuild() {
  log('⏱️ Timing rebuild process...\n');
  
  const startTime = Date.now();
  
  try {
    log('Starting timed rebuild...');
    execSync('node scripts/rebuild-native.cjs electron', { 
      stdio: 'inherit',
      cwd: path.join(__dirname, '..')
    });
    
    const endTime = Date.now();
    const duration = ((endTime - startTime) / 1000).toFixed(1);
    log(`✅ Rebuild completed in ${duration} seconds`);
    
  } catch (error) {
    const endTime = Date.now();
    const duration = ((endTime - startTime) / 1000).toFixed(1);
    log(`❌ Rebuild failed after ${duration} seconds`);
    console.error(error.message);
  }
}

function main() {
  const args = process.argv.slice(2);
  
  if (args.includes('--time')) {
    timeRebuild();
    return;
  }
  
  console.log('🔧 Native Module Rebuild Debugger\n');
  
  analyzeHeavyModules();
  identifySlowCulprits();
  suggestOptimizations();
  
  if (args.includes('--fix')) {
    log('🛠️ Applying optimizations...');
    require('./optimize-rebuilds.cjs');
  }
}

if (require.main === module) {
  main();
}

module.exports = { analyzeHeavyModules, checkNativeModule }; 