#!/usr/bin/env node

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

class NativeModuleCache {
  constructor() {
    this.cacheDir = path.join(process.cwd(), '.native-cache');
    this.modules = [
      'better-sqlite3',
      'better-sqlite3-multiple-ciphers',
      'bcrypt'
    ];
    this.cacheIndexFile = path.join(this.cacheDir, 'cache-index.json');
    this.ensureCacheDir();
  }

  ensureCacheDir() {
    if (!fs.existsSync(this.cacheDir)) {
      fs.mkdirSync(this.cacheDir, { recursive: true });
    }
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
    // Check if better-sqlite3 is built and what target it's built for
    const configPath = path.join('node_modules', 'better-sqlite3', 'build', 'config.gypi');
    if (fs.existsSync(configPath)) {
      try {
        const config = fs.readFileSync(configPath, 'utf8');
        const abiMatch = config.match(/"node_module_version":\s*(\d+)/);
        if (abiMatch) {
          const abi = parseInt(abiMatch[1]);
          // Electron ABIs are >= 131 (Electron 33+), system Node ABI is process.versions.modules
          if (abi >= 131 && abi !== parseInt(process.versions.modules)) return 'electron';
          if (abi === parseInt(process.versions.modules)) return 'node';
        }
      } catch (e) {
        // Ignore and continue
      }
    }
    return null;
  }

  async saveToCache(module, target) {
    const cacheKey = this.getCacheKey(module, target);
    if (!cacheKey) {
      console.log(`Skipping cache for ${module} (not installed)`);
      return false;
    }

    const buildDir = path.join('node_modules', module, 'build');
    const cacheTarget = path.join(this.cacheDir, `${cacheKey}.tar`);

    if (fs.existsSync(buildDir)) {
      try {
        // Use tar to preserve file permissions and symlinks
        execSync(`tar -cf "${cacheTarget}" -C "node_modules/${module}" build`, {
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
    const cacheKey = this.getCacheKey(module, target);
    if (!cacheKey) {
      return false;
    }

    const cacheSource = path.join(this.cacheDir, `${cacheKey}.tar`);
    const buildDir = path.join('node_modules', module, 'build');

    if (fs.existsSync(cacheSource)) {
      try {
        // Remove existing build directory
        if (fs.existsSync(buildDir)) {
          execSync(`rm -rf "${buildDir}"`, { stdio: 'pipe' });
        }

        // Extract cached build
        execSync(`tar -xf "${cacheSource}" -C "node_modules/${module}"`, {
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

      // Special case: better-sqlite3 is only needed for tests
      if (module === 'better-sqlite3' && target === 'electron') {
        console.log(`⏭  Skipping ${module} (not needed for Electron)`);
        continue;
      }

      const wasRestored = await this.restoreFromCache(module, target);
      if (wasRestored) {
        restored.push(module);
      } else {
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
    if (fs.existsSync(this.cacheDir)) {
      execSync(`rm -rf "${this.cacheDir}"`, { stdio: 'inherit' });
      console.log('✓ Cache cleared');
    }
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
        const size = execSync(`du -sh "${this.cacheDir}" | cut -f1`, { encoding: 'utf8' }).trim();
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