#!/usr/bin/env node

/**
 * Fast Native Module Rebuild Script
 * Only rebuilds modules that actually need rebuilding
 */

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

function log(message) {
  console.log(`[fast-rebuild] ${message}`);
}

function checkNativeModule(moduleName) {
  const modulePath = path.join(__dirname, '..', 'node_modules', moduleName);
  const buildPath = path.join(modulePath, 'build', 'Release');
  
  if (!fs.existsSync(modulePath)) {
    return { exists: false, reason: 'Module not installed' };
  }
  
  if (!fs.existsSync(buildPath)) {
    return { exists: false, reason: 'No build directory' };
  }
  
  const files = fs.readdirSync(buildPath);
  const hasNativeFiles = files.some(file => 
    file.endsWith('.node') || file.endsWith('.dylib') || file.endsWith('.dll')
  );
  
  return { exists: hasNativeFiles, reason: hasNativeFiles ? 'OK' : 'No native files' };
}

function fastRebuildNative() {
  // Skip rebuild if explicitly disabled
  if (process.env.SKIP_REBUILD === 'true') {
    log('⏭️  Skipping rebuild (SKIP_REBUILD=true)');
    return;
  }
  
  // Critical native modules that need to work
  const criticalModules = [
    'better-sqlite3',
    'keytar'
  ];
  
  // Heavy modules to check but not rebuild unless missing
  const heavyModules = [
    '@xenova/transformers',
    'onnxruntime-node'
  ];
  
  log('🔍 Checking native modules...');
  
  const needsRebuild = [];
  
  // Check critical modules
  for (const moduleName of criticalModules) {
    const check = checkNativeModule(moduleName);
    if (!check.exists) {
      log(`❌ ${moduleName}: ${check.reason}`);
      needsRebuild.push(moduleName);
    } else {
      log(`✅ ${moduleName}: Working`);
    }
  }
  
  // Check heavy modules (but don't force rebuild)
  for (const moduleName of heavyModules) {
    const check = checkNativeModule(moduleName);
    if (!check.exists) {
      log(`⚠️  ${moduleName}: ${check.reason} (will use prebuilt if available)`);
    } else {
      log(`✅ ${moduleName}: Working`);
    }
  }
  
  if (needsRebuild.length === 0) {
    log('🎉 All critical native modules are working - no rebuild needed!');
    return;
  }
  
  log(`🔨 Rebuilding ${needsRebuild.length} critical modules...`);
  
  try {
    // Only rebuild what's actually broken
    for (const moduleName of needsRebuild) {
      log(`⚡ Rebuilding ${moduleName}...`);
      execSync(`npx electron-rebuild -f -w ${moduleName}`, {
        stdio: 'inherit',
        cwd: path.join(__dirname, '..')
      });
    }
    
    log('✅ Fast rebuild complete!');
  } catch (error) {
    log('❌ Fast rebuild failed, falling back to full rebuild');
    
    // Fallback to full rebuild
    execSync('node scripts/rebuild-native.cjs node', {
      stdio: 'inherit',
      cwd: path.join(__dirname, '..')
    });
  }
}

// Run if called directly
if (require.main === module) {
  fastRebuildNative();
}

module.exports = { fastRebuildNative }; 