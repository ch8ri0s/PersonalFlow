#!/usr/bin/env node

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { hostPrebuildLabel } = require('./native-prebuild.cjs');

/**
 * Validate that a path component is safe (no traversal or shell metacharacters).
 * Only allows alphanumeric, hyphens, underscores, dots, and forward slashes.
 */
function validatePathComponent(value, label) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9._\-/]+$/.test(value)) {
    throw new Error(`Invalid ${label}: ${value}`);
  }
  return value;
}

/**
 * Remove a directory recursively using Node.js fs (no shell).
 */
function rmDirSync(dirPath) {
  if (fs.existsSync(dirPath)) {
    fs.rmSync(dirPath, { recursive: true, force: true });
  }
}

class NativeModuleCache {
  constructor() {
    this.cacheDir = path.join(process.cwd(), '.native-cache');
    this.modules = [
      'better-sqlite3',
      'better-sqlite3-multiple-ciphers'
    ];
    this.cacheIndexFile = path.join(this.cacheDir, 'cache-index.json');
    this.ensureCacheDir();
  }

  ensureCacheDir() {
    if (!fs.existsSync(this.cacheDir)) {
      fs.mkdirSync(this.cacheDir, { recursive: true });
    }
  }

  /**
   * The host prebuild (`prebuilds/<platform>-<arch>.node`) of a module that
   * ships Node-API binaries (better-sqlite3(-multiple-ciphers) v13+), or null.
   * Such a module has no per-ABI build to switch, cache or restore: the one
   * prebuilt file loads under Node and Electron, and its loader prefers it
   * over build/. Every method below leaves such a module alone.
   */
  prebuiltBinding(module) {
    return hostPrebuildLabel(path.join('node_modules', module));
  }

  /** Installed modules, or null unless every installed one ships a host prebuild. */
  allInstalledPrebuilt() {
    const installed = this.modules.filter((module) => fs.existsSync(path.join('node_modules', module)));
    return installed.length > 0 && installed.every((module) => this.prebuiltBinding(module))
      ? installed
      : null;
  }

  getCacheIndex() {
    if (fs.existsSync(this.cacheIndexFile)) {
      try {
        return JSON.parse(fs.readFileSync(this.cacheIndexFile, 'utf8'));
      } catch (e) {
        return {};
      }
    }
    return {};
  }

  saveCacheIndex(index) {
    fs.writeFileSync(this.cacheIndexFile, JSON.stringify(index, null, 2));
  }

  getCacheKey(module, target) {
    try {
      const packageJsonPath = path.join('node_modules', module, 'package.json');
      if (!fs.existsSync(packageJsonPath)) {
        return null;
      }
      const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
      const nodeVersion = target === 'node' ? process.version : this.getElectronVersion();

      return crypto.createHash('md5')
        .update(`${module}-${packageJson.version}-${target}-${nodeVersion}-${process.arch}-${process.platform}`)
        .digest('hex');
    } catch (e) {
      console.warn(`Warning: Could not generate cache key for ${module}:`, e.message);
      return null;
    }
  }

  getElectronVersion() {
    try {
      const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
      const electronVersion = packageJson.devDependencies?.electron || packageJson.dependencies?.electron;
      return electronVersion?.replace(/^[\^~]/, '') || '40.6.0';
    } catch (e) {
      return '40.6.0'; // Fallback to current version
    }
  }

  detectCurrentTarget() {
    // Try to actually load each module — this is the most reliable detection.
    // If all modules load in Node.js, they're built for 'node'.
    // If any fails with ABI mismatch, they're built for 'electron' (or mixed).
    let allLoadInNode = true;
    let anyInstalled = false;

    for (const module of this.modules) {
      const modulePath = path.join('node_modules', module);
      if (!fs.existsSync(modulePath)) continue;
      // A Node-API prebuild has no target to detect.
      if (this.prebuiltBinding(module)) continue;
      // Check if module has a build directory (native module was compiled)
      const buildPath = path.join(modulePath, 'build');
      if (!fs.existsSync(buildPath)) continue;

      anyInstalled = true;
      if (!this.verifyModuleLoads(module)) {
        allLoadInNode = false;
      }
    }

    if (!anyInstalled) return null;
    return allLoadInNode ? 'node' : 'electron';
  }

  async saveToCache(module, target) {
    if (this.prebuiltBinding(module)) {
      console.log(`Skipping cache for ${module} (ships a prebuilt Node-API binary)`);
      return false;
    }

    const cacheKey = this.getCacheKey(module, target);
    if (!cacheKey) {
      console.log(`Skipping cache for ${module} (not installed)`);
      return false;
    }

    // For 'node' target, verify the module actually loads before caching.
    // This prevents caching Electron binaries as 'node' builds (the root cause
    // of stale cache bugs). For 'electron', we can't load the binary in Node.js,
    // so we trust the rebuild output.
    if (target === 'node' && !this.verifyModuleABI(module, target)) {
      console.warn(`⚠ Refusing to cache ${module} for ${target} — module doesn't load in Node.js`);
      return false;
    }

    const safeModule = validatePathComponent(module, 'module name');
    const buildDir = path.join('node_modules', safeModule, 'build');
    const cacheTarget = path.join(this.cacheDir, `${cacheKey}.tar`);

    if (fs.existsSync(buildDir)) {
      try {
        // Use execFileSync to avoid shell interpretation (no injection risk)
        execFileSync('tar', ['-cf', cacheTarget, '-C', `node_modules/${safeModule}`, 'build'], {
          stdio: 'pipe',
          cwd: process.cwd()
        });

        // Update cache index
        const index = this.getCacheIndex();
        if (!index[module]) index[module] = {};
        index[module][target] = {
          key: cacheKey,
          timestamp: Date.now(),
          path: cacheTarget
        };
        this.saveCacheIndex(index);

        console.log(`✓ Cached ${module} for ${target} (${cacheKey.substring(0, 8)}...)`);
        return true;
      } catch (e) {
        console.error(`Failed to cache ${module}:`, e.message);
        return false;
      }
    }
    return false;
  }

  async restoreFromCache(module, target) {
    // Never extract a cached build/ over a package that ships a prebuild: a
    // stale tarball from a v12 install must not land next to the v13 binary.
    if (this.prebuiltBinding(module)) {
      return false;
    }

    const cacheKey = this.getCacheKey(module, target);
    if (!cacheKey) {
      return false;
    }

    const safeModule = validatePathComponent(module, 'module name');
    const cacheSource = path.join(this.cacheDir, `${cacheKey}.tar`);
    const buildDir = path.join('node_modules', safeModule, 'build');

    if (fs.existsSync(cacheSource)) {
      try {
        // Remove existing build directory using Node.js fs (no shell)
        rmDirSync(buildDir);

        // Extract cached build using execFileSync (no shell interpretation)
        execFileSync('tar', ['-xf', cacheSource, '-C', `node_modules/${safeModule}`], {
          stdio: 'pipe',
          cwd: process.cwd()
        });

        console.log(`✓ Restored ${module} from cache for ${target}`);
        return true;
      } catch (e) {
        console.error(`Failed to restore ${module} from cache:`, e.message);
        // Remove corrupt cache file
        try {
          fs.unlinkSync(cacheSource);
        } catch {}
        return false;
      }
    }
    return false;
  }

  /**
   * Verify a module's build actually loads in the current Node.js process.
   * This is the most reliable check — it catches ABI mismatches, missing
   * binaries, and stale config.gypi files from prebuild installs.
   */
  verifyModuleLoads(module) {
    try {
      // Clear require cache to force fresh load
      const modulePath = require.resolve(module);
      delete require.cache[modulePath];
      const mod = require(module);
      // For sqlite modules, try a quick operation to be sure
      if (module.includes('sqlite')) {
        const db = new mod(':memory:');
        db.close();
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * Verify a module's build matches the expected ABI for the target.
   * For 'node' target: actually try to require() the module (most reliable).
   * For 'electron' target: check config.gypi since we can't load Electron binaries in Node.
   */
  verifyModuleABI(module, target) {
    if (target === 'node') {
      return this.verifyModuleLoads(module);
    }

    // For electron target, fall back to config.gypi check
    const configPath = path.join('node_modules', module, 'build', 'config.gypi');
    if (!fs.existsSync(configPath)) return false;

    try {
      const config = fs.readFileSync(configPath, 'utf8');
      const abiMatch = config.match(/"node_module_version":\s*(\d+)/);
      if (!abiMatch) return false;

      const builtABI = parseInt(abiMatch[1]);
      const expectedABI = parseInt(this.getElectronABI() || '0');

      if (builtABI !== expectedABI) {
        console.warn(`⚠ ${module}: ABI mismatch — built for ${builtABI}, expected ${expectedABI} (${target})`);
        return false;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  getElectronABI() {
    const electronABIMap = {
      '42': '146', '41': '145',
      '40': '143', '39': '140', '38': '139', '37': '137',
      '36': '135', '35': '133', '34': '131', '33': '129', '32': '127',
    };
    const electronVersion = this.getElectronVersion();
    const majorVersion = electronVersion.split('.')[0];
    return electronABIMap[majorVersion] || null;
  }

  async switchTarget(target) {
    console.log(`\nSwitching native modules to ${target} target...`);

    const currentTarget = this.detectCurrentTarget();
    if (currentTarget === target) {
      console.log(`✅ Native modules already built for ${target}, no rebuild needed`);
      return { switched: false, rebuilt: [] };
    }

    const rebuilt = [];
    const restored = [];

    for (const module of this.modules) {
      const modulePath = path.join('node_modules', module);
      if (!fs.existsSync(modulePath)) {
        continue; // Module not installed
      }

      if (this.prebuiltBinding(module)) {
        console.log(`⏭  Skipping ${module} (ships a prebuilt Node-API binary)`);
        continue;
      }

      // Special case: better-sqlite3 is only needed for tests
      if (module === 'better-sqlite3' && target === 'electron') {
        console.log(`⏭  Skipping ${module} (not needed for Electron)`);
        continue;
      }

      const wasRestored = await this.restoreFromCache(module, target);
      // Verify the restored build has the correct ABI
      if (wasRestored && this.verifyModuleABI(module, target)) {
        restored.push(module);
      } else {
        if (wasRestored) {
          // Cache was stale/corrupt — invalidate it
          console.warn(`⚠ ${module}: cached build has wrong ABI, needs rebuild`);
          const cacheKey = this.getCacheKey(module, target);
          if (cacheKey) {
            const cachePath = path.join(this.cacheDir, `${cacheKey}.tar`);
            try { fs.unlinkSync(cachePath); } catch {}
          }
        }
        rebuilt.push(module);
      }
    }

    console.log(`\nSwitch complete:`);
    if (restored.length > 0) {
      console.log(`  Restored from cache: ${restored.join(', ')}`);
    }
    if (rebuilt.length > 0) {
      console.log(`  Need rebuilding: ${rebuilt.join(', ')}`);
    }

    return { switched: true, rebuilt, restored };
  }

  async cacheAll(target) {
    console.log(`\nCaching all native modules for ${target}...`);
    const cached = [];

    for (const module of this.modules) {
      const modulePath = path.join('node_modules', module);
      if (fs.existsSync(modulePath)) {
        const success = await this.saveToCache(module, target);
        if (success) cached.push(module);
      }
    }

    console.log(`Cached ${cached.length} modules: ${cached.join(', ')}`);
    return cached;
  }

  clearCache() {
    rmDirSync(this.cacheDir);
    console.log('✓ Cache cleared');
  }

  getStatus() {
    const currentTarget = this.detectCurrentTarget();
    const index = this.getCacheIndex();

    console.log('\n=== Native Module Status ===');
    console.log(`Current target: ${currentTarget || 'unknown'}`);
    console.log(`Cache directory: ${this.cacheDir}`);
    console.log(`\nModule status:`);

    for (const module of this.modules) {
      const modulePath = path.join('node_modules', module);
      const buildPath = path.join(modulePath, 'build');
      const installed = fs.existsSync(modulePath);
      const built = fs.existsSync(buildPath);
      const cached = index[module] || {};

      console.log(`\n  ${module}:`);
      console.log(`    Installed: ${installed ? '✓' : '✗'}`);
      console.log(`    Built: ${built ? '✓' : '✗'}`);
      console.log(`    Cached for electron: ${cached.electron ? '✓' : '✗'}`);
      console.log(`    Cached for node: ${cached.node ? '✓' : '✗'}`);
    }

    // Check cache size
    if (fs.existsSync(this.cacheDir)) {
      try {
        const duOutput = execFileSync('du', ['-sh', this.cacheDir], { encoding: 'utf8' }).trim();
        const size = duOutput.split('\t')[0];
        console.log(`\nCache size: ${size}`);
      } catch {}
    }
  }
}

// CLI interface
if (require.main === module) {
  const cache = new NativeModuleCache();
  const command = process.argv[2];
  const target = process.argv[3];

  switch (command) {
    case 'switch':
      if (!target || !['electron', 'node'].includes(target)) {
        console.error('Usage: native-module-cache.js switch <electron|node>');
        process.exit(1);
      }
      cache.switchTarget(target).then(result => {
        if (result.rebuilt.length > 0) {
          console.log('\n⚠️  Some modules need rebuilding. Run:');
          console.log(`  npm run rebuild:${target}`);
          process.exit(1);
        }
        process.exit(0);
      });
      break;

    case 'cache':
      if (!target || !['electron', 'node'].includes(target)) {
        console.error('Usage: native-module-cache.js cache <electron|node>');
        process.exit(1);
      }
      cache.cacheAll(target).then(() => process.exit(0));
      break;

    case 'clear':
      cache.clearCache();
      break;

    case 'status':
      cache.getStatus();
      break;

    default:
      console.log('Usage: native-module-cache.js <command> [target]');
      console.log('Commands:');
      console.log('  switch <electron|node>  - Switch to target (restore from cache if available)');
      console.log('  cache <electron|node>   - Cache current builds for target');
      console.log('  clear                   - Clear all caches');
      console.log('  status                  - Show current status');
      process.exit(1);
  }
}

module.exports = NativeModuleCache;