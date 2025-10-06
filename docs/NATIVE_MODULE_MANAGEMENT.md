# Native Module Management for PersonalFlow

## Overview

PersonalFlow uses several native Node.js modules that require special compilation for Electron. This document explains how to manage these modules and prevent NODE_MODULE_VERSION mismatches.

## The Problem

Native Node.js modules are compiled against a specific Node.js ABI (Application Binary Interface) version. Electron uses a different Node.js version internally than your system Node.js, which can cause the following error:

```
Error: The module '...better-sqlite3-multiple-ciphers.node'
was compiled against a different Node.js version using
NODE_MODULE_VERSION 127. This version of Node.js requires
NODE_MODULE_VERSION 139.
```

## Native Modules Used

PersonalFlow uses the following native modules:

- **better-sqlite3-multiple-ciphers** - SQLite database with encryption support
- **better-sqlite3** - Alternative SQLite implementation
- **bcrypt** - Password hashing
- **keytar** - System keychain integration
- **sharp** - Image processing

## Automatic Management

### During Installation

When you run `npm install`, the postinstall script automatically:
1. Installs Electron app dependencies
2. Rebuilds all native modules for Electron

```bash
npm install  # Automatically rebuilds native modules
```

### During Development

Before starting the development server, native modules are checked:
```bash
npm run dev  # Runs predev script that ensures modules are built correctly
```

## Manual Commands

### Quick Rebuild

If you encounter a NODE_MODULE_VERSION error:
```bash
npm run rebuild:electron  # Rebuild all native modules for Electron
```

### Verification

Check if native modules are properly built:
```bash
npm run rebuild:verify  # Verify native module versions
```

### Force Rebuild

Clear cache and rebuild all modules:
```bash
npm run rebuild:force  # Clear cache and rebuild everything
```

### Clean Native Modules

Remove all built native modules:
```bash
npm run native:clean  # Remove all compiled native modules
```

### Platform-Specific Rebuilds

```bash
npm run rebuild:electron  # Rebuild for Electron (default for development)
npm run rebuild:node     # Rebuild for Node.js (for testing)
npm run rebuild:all      # Rebuild for both environments
```

## CI/CD Pipeline Integration

### GitHub Actions

Add this step to your workflow:
```yaml
- name: Rebuild Native Modules
  run: npm run native:ensure
```

### Build Scripts

For production builds:
```bash
npm run build  # Automatically rebuilds native modules before building
```

## Configuration

The rebuild process is configured in `.electron-rebuild.config.js`:

```javascript
module.exports = {
  modules: [
    'better-sqlite3-multiple-ciphers',
    'better-sqlite3',
    'bcrypt',
    'keytar',
    'sharp'
  ],
  force: true,  // Force rebuild even if cached
  buildFromSource: true,  // Build from source for better compatibility
  // ... more options
};
```

## Troubleshooting

### 1. NODE_MODULE_VERSION Mismatch

**Symptom:** Error about different NODE_MODULE_VERSION

**Solution:**
```bash
npm run rebuild:electron
```

### 2. Module Not Found

**Symptom:** Cannot find module '.../*.node'

**Solution:**
```bash
npm run rebuild:force
```

### 3. Build Fails on CI

**Symptom:** Native module builds fail in CI/CD

**Solution:** Ensure build tools are installed:
- **macOS:** Xcode Command Line Tools
- **Windows:** Visual Studio Build Tools or windows-build-tools
- **Linux:** build-essential package

### 4. SQLite Encryption Not Working

**Symptom:** SQLite database encryption features unavailable

**Solution:** Force rebuild with encryption support:
```bash
BETTER_SQLITE3_USE_ENCRYPTION=1 npm run rebuild:force
```

### 5. Slow Rebuilds

**Symptom:** Rebuilding takes too long

**Solution:** The system caches successfully built modules. Only changed modules are rebuilt unless you use `rebuild:force`.

## Environment Variables

Control the rebuild process with these environment variables:

- `DEBUG_REBUILD=true` - Enable verbose debug output
- `BETTER_SQLITE3_USE_ENCRYPTION=1` - Enable SQLite encryption
- `BETTER_SQLITE3_SKIP_PREBUILD_DOWNLOAD=1` - Skip prebuilt binaries
- `NODE_ENV=test` - Rebuild for Node.js instead of Electron

## Architecture Support

PersonalFlow supports the following architectures:

- **macOS:** x64 (Intel), arm64 (Apple Silicon)
- **Windows:** x64
- **Linux:** x64, arm64

Native modules are automatically built for your current architecture.

## Advanced Usage

### Custom Module Addition

To add a new native module:

1. Install the module:
```bash
npm install your-native-module
```

2. Add to `.electron-rebuild.config.js`:
```javascript
modules: [
  // ... existing modules
  'your-native-module'
]
```

3. Add to `scripts/rebuild-native.cjs`:
```javascript
const NATIVE_MODULES = [
  // ... existing modules
  'your-native-module'
];
```

4. Rebuild:
```bash
npm run rebuild:electron
```

### Module-Specific Configuration

Configure individual modules in `.electron-rebuild.config.js`:

```javascript
moduleConfigs: {
  'your-native-module': {
    prebuild: false,
    buildFromSource: true,
    env: {
      CUSTOM_BUILD_FLAG: '1'
    }
  }
}
```

## Best Practices

1. **Always rebuild after Node/Electron updates:** When updating Node.js or Electron versions, rebuild all native modules.

2. **Use the cache:** The rebuild system caches successful builds. Don't use `rebuild:force` unless necessary.

3. **Check before deployment:** Run `npm run rebuild:verify` before creating production builds.

4. **Document new modules:** When adding native modules, update this documentation and configuration files.

5. **Test both environments:** If your app has tests, ensure modules work in both Node.js and Electron environments.

## Scripts Reference

| Command | Description |
|---------|-------------|
| `npm run rebuild:electron` | Rebuild for Electron |
| `npm run rebuild:node` | Rebuild for Node.js |
| `npm run rebuild:all` | Rebuild for both |
| `npm run rebuild:verify` | Verify module versions |
| `npm run rebuild:force` | Force rebuild all |
| `npm run native:ensure` | Smart rebuild (checks cache) |
| `npm run native:clean` | Remove all built modules |
| `npm run postinstall:verify` | Verify after installation |

## Getting Help

If you continue to experience issues:

1. Check the [Electron Rebuild Documentation](https://github.com/electron/rebuild)
2. Verify your Node.js version matches the project requirements
3. Ensure build tools are properly installed for your platform
4. Create an issue with the error message and output of `npm run rebuild:verify`

---

Last updated: 2025-10-06