#!/usr/bin/env node

const { execSync, exec } = require('child_process');
const path = require('path');
const fs = require('fs');

function log(message) {
  console.log(`[optimize-rebuilds] ${message}`);
}

function logError(message, error) {
  console.error(`[optimize-rebuilds] ERROR: ${message}`);
  if (error) {
    console.error(error);
  }
}

/**
 * Optimize native module rebuilds by:
 * 1. Using prebuilt binaries when available
 * 2. Caching compiled modules
 * 3. Skipping unnecessary rebuilds
 */

function checkModuleExists(moduleName, fileName) {
  const modulePath = path.join(__dirname, '..', 'node_modules', moduleName, 'build', 'Release', fileName);
  return fs.existsSync(modulePath);
}

function setOptimizedEnvironment() {
  // Use prebuilt binaries when available
  process.env.BETTER_SQLITE3_SKIP_PREBUILD_DOWNLOAD = '0'; // Allow prebuilt downloads
  process.env.npm_config_cache_max = '8640000000'; // Increase cache retention
  process.env.npm_config_prefer_online = 'false'; // Prefer local cache
  
  // Skip heavy model downloads during rebuild
  process.env.TRANSFORMERS_CACHE = path.join(__dirname, '..', 'ai-models-cache');
  process.env.HF_HUB_DISABLE_TELEMETRY = '1';
  
  log('✓ Optimized environment variables set');
}

function optimizedRebuildForElectron() {
  log('Starting optimized rebuild for Electron...');
  
  try {
    // Only rebuild essential modules that commonly fail
    const criticalModules = ['better-sqlite3', 'keytar'];
    
    for (const module of criticalModules) {
      log(`Rebuilding ${module}...`);
      execSync(`npx electron-rebuild -f -w ${module} --verbose`, { 
        stdio: 'inherit',
        cwd: path.join(__dirname, '..')
      });
    }
    
    log('✓ Critical modules rebuilt successfully');
    return true;
  } catch (error) {
    logError('Failed optimized rebuild', error.message);
    return false;
  }
}

function checkHeavyModules() {
  const heavyModules = [
    { name: '@llama-node/llama-cpp', file: 'llama-node.node' },
    { name: 'better-sqlite3', file: 'better_sqlite3.node' },
    { name: 'keytar', file: 'keytar.node' }
  ];
  
  const missing = [];
  const existing = [];
  
  for (const { name, file } of heavyModules) {
    if (checkModuleExists(name, file)) {
      existing.push(name);
    } else {
      missing.push(name);
    }
  }
  
  log(`✓ Existing modules: ${existing.join(', ')}`);
  if (missing.length > 0) {
    log(`⚠ Missing modules: ${missing.join(', ')}`);
  }
  
  return { existing, missing };
}

function skipUnnecessaryRebuilds() {
  const { existing, missing } = checkHeavyModules();
  
  if (missing.length === 0) {
    log('All native modules exist - skipping rebuild');
    return true;
  }
  
  if (missing.length < 3) {
    log(`Only ${missing.length} modules need rebuilding - proceeding with optimized rebuild`);
    return false; // Proceed with rebuild
  }
  
  return false; // Need full rebuild
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  
  log('🚀 Starting optimized native module rebuild...');
  
  // Set optimization flags
  setOptimizedEnvironment();
  
  // Check if we can skip rebuilds
  if (!force && skipUnnecessaryRebuilds()) {
    log('✨ No rebuild needed - all modules are ready!');
    process.exit(0);
  }
  
  // Perform optimized rebuild
  const success = optimizedRebuildForElectron();
  
  if (success) {
    log('✨ Optimized rebuild completed successfully');
    process.exit(0);
  } else {
    logError('Optimized rebuild failed - falling back to standard rebuild');
    
    // Fallback to original rebuild script
    try {
      require('./rebuild-native.cjs');
    } catch (error) {
      logError('Fallback rebuild also failed', error);
      process.exit(1);
    }
  }
}

if (require.main === module) {
  main();
}

module.exports = { optimizedRebuildForElectron, checkHeavyModules }; 