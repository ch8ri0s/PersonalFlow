# Native Modules - ABI Version Management

## Problem Overview

PersonalFlow uses native Node.js modules (`.node` files) that must be compiled for the specific Node.js ABI (Application Binary Interface) version. Electron uses a different Node.js version than your system Node.js, so modules must be rebuilt for Electron.

### ABI Version Mismatch

```
Error: The module was compiled against a different Node.js version using
NODE_MODULE_VERSION 127. This version of Node.js requires
NODE_MODULE_VERSION 139.
```

**Translation:**
- NODE_MODULE_VERSION 127 = Node.js v22
- NODE_MODULE_VERSION 139 = Electron 38 (uses Node.js v23-equivalent)

## Native Modules Used

PersonalFlow depends on these native modules:

1. **better-sqlite3-multiple-ciphers** - Encrypted SQLite database
2. **better-sqlite3** - Standard SQLite (used by migrations)
3. **bcrypt** - Password hashing
4. **keytar** - System keychain access

## Automatic Prevention

The system now has **automatic verification** built-in:

### On Install
```bash
npm install
# Runs: postinstall → electron-builder install-app-deps + rebuild
```

### Before Dev/Start
```bash
npm run dev    # Runs predev verification
npm start      # Runs verification before launch
```

The verification script (`scripts/verify-native-modules.cjs`) checks:
- All native modules are installed
- All modules have compiled `.node` binaries
- Shows expected vs current ABI versions

## Manual Rebuild Commands

### Quick Fix (Recommended)
```bash
npm run rebuild
```

This rebuilds all native modules for Electron 38 (ABI 139).

### Verify Without Rebuilding
```bash
npm run rebuild:verify
```

Shows status of all native modules without changing anything.

### Other Options
```bash
npm run rebuild:electron  # Same as npm run rebuild
npm run rebuild:node      # For testing with Node.js
npm run rebuild:all       # Rebuild for both Node.js and Electron
```

## How It Works

### 1. Verification Script (`verify-native-modules.cjs`)

Runs automatically before dev/start:
- Checks Electron version from package.json
- Maps Electron version to required ABI (e.g., v38 → ABI 139)
- Verifies each native module has compiled binaries
- Exits with error if modules need rebuilding

### 2. Rebuild Script (`rebuild-native.cjs`)

Enhanced with:
- **Electron ABI mapping** - Knows which ABI each Electron version needs
- **Clean before rebuild** - Removes old builds to prevent conflicts
- **Triple fallback**:
  1. `electron-rebuild` with explicit version
  2. `@electron/rebuild` as fallback
  3. `node-gyp` as last resort
- **Detailed logging** - Shows ABI versions and progress

### 3. Postinstall Hook

Automatically runs after `npm install`:
```json
"postinstall": "electron-builder install-app-deps && node scripts/rebuild-native.cjs electron"
```

This ensures modules are always rebuilt when:
- You clone the repo and run `npm install`
- You update dependencies
- You switch Node.js versions

## Electron Version → ABI Mapping

| Electron Version | Node.js ABI | Notes |
|------------------|-------------|-------|
| 38.x | 139 | Current (Node.js 23-based) |
| 37.x | 137 | |
| 36.x | 135 | |
| 35.x | 133 | |
| 34.x | 131 | |
| 33.x | 129 | |
| 32.x | 127 | Same as Node.js 22 |

## Troubleshooting

### Error: "Critical services could not be initialized"

**Cause:** Native modules not rebuilt for Electron

**Fix:**
```bash
npm run rebuild
npm run dev
```

### Error: Module version mismatch

**Cause:** Modules compiled for wrong ABI version

**Fix:**
```bash
# Clean and rebuild
rm -rf node_modules/better-sqlite3*/build
npm run rebuild
```

### Verification shows missing binaries

**Check installation:**
```bash
npm run rebuild:verify
```

**Full rebuild:**
```bash
npm run rebuild
```

### Build hanging during rebuild

**Quick fix for critical module only:**
```bash
rm -rf node_modules/better-sqlite3-multiple-ciphers/build
npx electron-rebuild -f -w better-sqlite3-multiple-ciphers
```

## Development Workflow

### First Time Setup
```bash
git clone <repo>
cd PersonalFlow
npm install              # Automatically rebuilds
npm run dev             # Verifies before starting
```

### After Dependency Updates
```bash
npm install              # Automatically rebuilds
npm run dev             # Ready to go
```

### After Electron Version Update
```bash
npm install              # Gets new Electron
# postinstall automatically rebuilds for new version
npm run dev
```

### After Node.js Version Change
```bash
npm run rebuild         # Rebuild for current Electron
npm run dev
```

## Technical Details

### Why This Happens

1. Native modules are compiled C++ code
2. Node.js ABI changes between major versions
3. Electron bundles its own Node.js version
4. Your system Node.js ≠ Electron's Node.js
5. Modules must match Electron's Node.js, not system Node.js

### How Rebuild Works

```bash
electron-rebuild:
  1. Reads Electron version from package.json
  2. Downloads Electron headers for that version
  3. Compiles native modules using node-gyp
  4. Links against Electron's Node.js ABI
  5. Places compiled .node files in build/Release/
```

### Prevention Strategy

1. **Postinstall hook** - Automatic rebuild on install
2. **Predev verification** - Check before starting app
3. **Clean builds** - Remove old binaries before rebuild
4. **Version pinning** - Explicit Electron version in rebuild
5. **Triple fallback** - Multiple rebuild methods
6. **Clear error messages** - Easy troubleshooting

## Common Scenarios

### Scenario 1: Fresh Clone
```bash
npm install    # ✅ Auto-rebuilds in postinstall
npm run dev    # ✅ Verification passes, app starts
```

### Scenario 2: Updated Electron
```bash
npm install    # ✅ Auto-rebuilds for new Electron version
npm run dev    # ✅ Verification passes with new ABI
```

### Scenario 3: Switched Node.js Version
```bash
npm run dev    # ❌ Verification detects mismatch
               # Shows: "Run: npm run rebuild"
npm run rebuild # ✅ Rebuilds for Electron (not system Node.js)
npm run dev     # ✅ Works
```

### Scenario 4: Manual Rebuild Needed
```bash
npm run rebuild:verify  # See current status
npm run rebuild        # Fix issues
npm run dev           # Start app
```

## Files Involved

- `scripts/rebuild-native.cjs` - Main rebuild logic with ABI mapping
- `scripts/verify-native-modules.cjs` - Pre-startup verification
- `package.json` - Postinstall hook and rebuild commands
- Node modules in `node_modules/*/build/Release/*.node` - Compiled binaries

## Success Indicators

When verification passes, you'll see:

```
[verify-native] ✅ All native modules verified successfully!
[verify-native]    Ready for Electron 38.1.2 (ABI 139)
```

When rebuild succeeds:

```
[rebuild-native] ✓ Successfully rebuilt better-sqlite3-multiple-ciphers for Electron (ABI 139)
[rebuild-native] ✨ Rebuild completed successfully
```

## Summary

**The Problem:** Native modules compiled for wrong Node.js version
**The Solution:** Automatic rebuild for Electron's Node.js version
**Your Action:** Usually none - it's automatic! Manual: `npm run rebuild`
