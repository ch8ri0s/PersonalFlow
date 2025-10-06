# Node.js Version Management

## Canonical Node.js Version

This project uses a **dual Node.js version strategy**:

- **System/Development Node.js**: v22.17.0 (as specified in `.nvmrc`)
- **Electron Runtime Node.js**: v25.x (bundled with Electron v38.1.2)

## Important: Version Mismatch Resolution

### The Issue
Electron v38.1.2 bundles Node.js v25.x (NODE_MODULE_VERSION 139), while our development environment uses Node.js v22.17.0 (NODE_MODULE_VERSION 127). This causes native modules to fail with version mismatch errors.

### The Solution
We maintain **Node.js v22.17.0** as the canonical system version and use `electron-rebuild` to compile native modules for Electron's bundled Node.js version.

## Setup Instructions

### 1. Install the Correct System Node.js Version
```bash
# Using nvm
nvm install 22.17.0
nvm use 22.17.0

# Verify
node --version  # Should output: v22.17.0
```

### 2. Rebuild Native Modules for Electron
After installing dependencies, rebuild native modules for Electron:
```bash
npm run rebuild-electron
```

This runs the script that rebuilds all native modules (better-sqlite3, keytar, etc.) for Electron's Node.js v25.

### 3. Running the Application
```bash
# Development
npm run dev

# Production build
npm run build
```

## Key Commands

- `npm run rebuild-electron` - Rebuild native modules for Electron's Node.js
- `npm run rebuild-node` - Rebuild native modules for system Node.js (for testing)
- `npm run rebuild-all` - Rebuild for both targets

## Why This Approach?

1. **Node.js v25 is not publicly available** - It's only available bundled within Electron
2. **Electron handles the runtime** - When the app runs, it uses its bundled Node.js v25
3. **Development uses stable Node.js** - We use the stable v22.17.0 for all development tasks
4. **electron-rebuild bridges the gap** - It compiles native modules specifically for Electron's Node.js version

## Troubleshooting

### NODE_MODULE_VERSION Error
If you see an error like:
```
The module was compiled against a different Node.js version using
NODE_MODULE_VERSION 127. This version of Node.js requires
NODE_MODULE_VERSION 139.
```

**Solution**: Run `npm run rebuild-electron` to rebuild native modules for Electron.

### After npm install
Always run `npm run rebuild-electron` after installing new packages with native dependencies.

### CI/CD Considerations
The build pipeline must:
1. Use Node.js v22.17.0 for the build environment
2. Run `npm run rebuild-electron` before packaging the application
3. The packaged app will use Electron's bundled Node.js v25 at runtime

## Version Mapping Reference

| Electron Version | Bundled Node.js | NODE_MODULE_VERSION |
|-----------------|-----------------|---------------------|
| 38.1.2          | 25.x            | 139                 |
| 37.x            | 24.x            | 134                 |
| 36.x            | 23.x            | 130                 |

## Summary

- **Always use Node.js v22.17.0** for development (as per `.nvmrc`)
- **Always run `npm run rebuild-electron`** after dependency changes
- **Never try to install Node.js v25** system-wide (it doesn't exist publicly)
- The version mismatch is **expected and handled** by our build process