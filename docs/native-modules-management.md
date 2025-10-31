# Native Module Management for PersonalFlow CRM

## Overview

PersonalFlow CRM uses several native Node.js modules that require compilation for different runtime targets (Node.js for tests, Electron for development/production). This document explains the caching system implemented to eliminate unnecessary recompilation when switching between environments.

## Problem Statement

Previously, switching between `npm test` (Node.js ABI 127) and `npm run dev` (Electron ABI 139) would trigger a full native module recompilation, taking 45-60 seconds each time. This significantly impacted developer productivity.

## Solution: Native Module Caching

We've implemented a caching system that:
- Detects the current native module build target
- Caches compiled modules for each target (Node.js and Electron)
- Restores cached builds when switching environments
- Reduces switch time from ~60 seconds to ~3-5 seconds

## Affected Native Modules

| Module | Used In Test | Used In Dev/Production | Purpose |
|--------|-------------|------------------------|---------|
| `better-sqlite3` | ✅ | ❌ | Test database operations |
| `better-sqlite3-multiple-ciphers` | ✅ | ✅ | Encrypted SQLite database |
| `bcrypt` | ✅ | ✅ | Password hashing |
| `keytar` | ✅ | ✅ | OS keychain integration |

## Quick Start

### Common Commands

```bash
# Switch to development environment (automatic)
npm run dev  # Automatically ensures Electron target

# Switch to test environment (automatic)
npm test     # Automatically ensures Node.js target

# Run tests without rebuild (fastest)
npm run test:dev  # Uses SKIP_REBUILD=true

# Manual environment switching
npm run native:switch:electron  # Switch to Electron
npm run native:switch:node      # Switch to Node.js

# Cache management
npm run native:cache:status     # Check current status
npm run native:cache:clear      # Clear all caches
npm run native:cache:electron   # Cache current Electron builds
npm run native:cache:node       # Cache current Node.js builds
```

## How It Works

### 1. Automatic Detection

The system detects the current build target by examining the ABI version in compiled modules:
- **Node.js v22**: ABI version 127
- **Electron v38**: ABI version 139

### 2. Cache Storage

Compiled modules are stored as tar archives in `.native-cache/`:
```
.native-cache/
├── cache-index.json
├── 532c2ec3....tar  (better-sqlite3 for node)
├── 7173277a....tar  (better-sqlite3-multiple-ciphers for node)
├── 30175b7b....tar  (bcrypt for node)
└── 38efa995....tar  (keytar for node)
```

### 3. Cache Key Generation

Cache keys are generated based on:
- Module name and version
- Target platform (node/electron)
- Runtime version
- System architecture (x64/arm64)
- Operating system

### 4. Switching Process

When switching environments:
1. Detect current target
2. If already on target, do nothing (0 seconds)
3. If switching needed:
   - Save current builds to cache (if not cached)
   - Restore target builds from cache (3-5 seconds)
   - If cache miss, rebuild module (45-60 seconds once)
   - Save newly built modules to cache

## Performance Benchmarks

| Operation | Before (No Cache) | After (With Cache) | Improvement |
|-----------|-------------------|-------------------|-------------|
| First build | 45-60s | 45-60s | N/A (initial) |
| Switch to test | 45-60s | 3-5s | 90% faster |
| Switch to dev | 45-60s | 3-5s | 90% faster |
| Same environment | 0s | 0s | No change |
| Test with skip | N/A | 0s | 100% faster |

## Troubleshooting

### Problem: Cache miss on every switch

**Solution**: Clear and rebuild cache
```bash
npm run native:cache:clear
npm run rebuild:electron
npm run native:cache:electron
npm run rebuild:node
npm run native:cache:node
```

### Problem: Module version mismatch

**Solution**: Clear cache after npm install
```bash
npm install
npm run native:cache:clear
npm run postinstall
```

### Problem: Tests failing with native module errors

**Solution**: Ensure Node.js target
```bash
npm run native:switch:node
npm test
```

### Problem: Development app crashes with native module errors

**Solution**: Ensure Electron target
```bash
npm run native:switch:electron
npm run dev
```

## CI/CD Integration

### GitHub Actions

Add cache to your workflow:

```yaml
- name: Cache native modules
  uses: actions/cache@v3
  with:
    path: |
      .native-cache
      node_modules/*/build
    key: native-${{ runner.os }}-${{ hashFiles('**/package-lock.json') }}-${{ matrix.target }}
    restore-keys: |
      native-${{ runner.os }}-${{ hashFiles('**/package-lock.json') }}-
      native-${{ runner.os }}-
```

### Local CI

```bash
# Clean environment test
npm run native:cache:clear
npm run test:ci

# Production build test
npm run native:switch:electron
npm run build
```

## Best Practices

### 1. Daily Development

- Use `npm run dev` and `npm test` normally - caching is automatic
- Use `npm run test:dev` for quick test iterations (skips rebuild check)
- Run `npm run native:cache:status` to verify environment

### 2. After Dependencies Update

```bash
npm install
npm run native:cache:clear
npm run postinstall  # Rebuilds for Electron
```

### 3. Debugging Native Module Issues

```bash
# Check current status
npm run native:cache:status

# Force rebuild without cache
npm run native:clean
npm run rebuild:electron  # or rebuild:node

# Verify modules work
npm run native:test:electron  # Test in Electron
npm run native:test           # Test in Node.js
```

### 4. Team Collaboration

- `.native-cache/` is git-ignored (not shared between developers)
- Each developer maintains their own cache
- Cache automatically rebuilds when needed

## Architecture Details

### File Structure

```
scripts/
├── native-module-cache.js      # Core caching logic
├── native-cache-manager.cjs    # Environment switching orchestrator
├── rebuild-native.cjs          # Existing rebuild script (enhanced)
└── verify-native-modules.cjs   # Module verification

.native-cache/                   # Cache storage (git-ignored)
├── cache-index.json            # Cache metadata
└── *.tar                       # Cached module builds
```

### Cache Index Format

```json
{
  "better-sqlite3": {
    "node": {
      "key": "532c2ec3...",
      "timestamp": 1698765432100,
      "path": ".native-cache/532c2ec3....tar"
    },
    "electron": {
      "key": "abc123...",
      "timestamp": 1698765432200,
      "path": ".native-cache/abc123....tar"
    }
  }
}
```

## Future Improvements

### Planned Enhancements

1. **Automatic cache pruning**: Remove old cache entries after X days
2. **Parallel module restoration**: Speed up cache restoration
3. **Cloud cache sharing**: Optional team cache sharing via S3/GCS
4. **Prebuilt binaries**: Use prebuild-install for common platforms
5. **Docker integration**: Cached Docker layers for different targets

### Alternative Approaches Considered

1. **Separate node_modules**: Too complex, breaks many tools
2. **Docker containers**: Added complexity for developers
3. **Prebuilt only**: Not all modules support it
4. **Dual installation**: Doubles disk usage

## Maintenance

### Regular Maintenance

- **Weekly**: Check cache size with `npm run native:cache:status`
- **Monthly**: Clear old caches with `npm run native:cache:clear`
- **After major updates**: Rebuild cache from scratch

### Monitoring

Check cache performance:
```bash
time npm run native:switch:electron
time npm run native:switch:node
```

Expected times:
- Cache hit: < 5 seconds
- Cache miss: 45-60 seconds (one time)
- No switch needed: < 1 second

## Security Considerations

- Cache files contain compiled binaries (not source code)
- Cache directory is local-only (git-ignored)
- No sensitive data stored in cache
- Cache keys include version info to prevent version mismatch

## Support

For issues with native module caching:
1. Check this documentation
2. Run `npm run native:cache:status` and share output
3. Try `npm run native:cache:clear` and rebuild
4. Check GitHub issues for similar problems
5. Contact the development team with details

---

*Last updated: October 2024*
*Cache system version: 1.0.0*