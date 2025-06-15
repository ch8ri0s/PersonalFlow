# Node.js Version Management for PersonalFlow CRM

## The Problem

PersonalFlow CRM uses Electron, which bundles its own version of Node.js (v18). However, you might be running Node.js v24+ on your system for tests and other development tasks. This creates a conflict with native modules like `better-sqlite3`, which need to be compiled for the specific Node.js version they'll run on.

**Error you might see:**
```
The module '/path/to/better_sqlite3.node' was compiled against a different Node.js version using NODE_MODULE_VERSION 137. This version of Node.js requires NODE_MODULE_VERSION 118.
```

## The Solution

We've implemented an automatic rebuild system that:

1. **For Electron development**: Rebuilds native modules for Node.js 18 (Electron's version)
2. **For tests**: Rebuilds native modules for your current Node.js version
3. **Manages this automatically** through npm script hooks

## How It Works

### Automatic Rebuilding

- **Before `npm run dev`**: Runs `predev` hook → rebuilds for Electron
- **Before `npm test`**: Runs `pretest` hook → rebuilds for Node.js
- **After `npm install`**: Runs `postinstall` hook → rebuilds for Electron

### Manual Commands

```bash
# Rebuild for Electron (Node.js 18)
npm run rebuild-electron

# Rebuild for current Node.js version
npm run rebuild-node

# Rebuild for both environments
npm run rebuild-all

# Check version status
npm run check-versions
```

## Recommended Setup

### Option 1: Use NVM (Recommended)

1. **Install NVM** (if not already installed):
   ```bash
   curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash
   ```

2. **Use the project's Node.js version**:
   ```bash
   nvm use  # Uses .nvmrc file (Node.js 18.20.4)
   ```

3. **For development**:
   ```bash
   nvm use 18    # Switch to Node.js 18
   npm run dev   # Start Electron development
   ```

4. **For tests with your current Node.js**:
   ```bash
   nvm use node  # Switch to latest Node.js
   npm test      # Run tests (will auto-rebuild)
   ```

### Option 2: Let Scripts Handle It

If you don't want to manage Node.js versions manually:

```bash
# Just run commands normally - they'll rebuild automatically
npm run dev   # Works with any Node.js version
npm test      # Works with any Node.js version
```

## Troubleshooting

### If You Get NODE_MODULE_VERSION Errors

1. **Quick fix**:
   ```bash
   npm run rebuild-electron  # For Electron
   # or
   npm run rebuild-node      # For tests
   ```

2. **Check your setup**:
   ```bash
   npm run check-versions
   ```

### If Rebuilding Fails

1. **Clean and reinstall**:
   ```bash
   rm -rf node_modules package-lock.json
   npm install
   ```

2. **Check Node.js version compatibility**:
   ```bash
   node --version  # Should be 18.x for Electron development
   ```

### Common Issues

1. **"electron-rebuild not found"**: Run `npm install` first
2. **Permission errors**: Try with `sudo` (not recommended) or fix npm permissions
3. **Compilation errors**: Ensure you have build tools installed:
   - **macOS**: `xcode-select --install`
   - **Windows**: Install Visual Studio Build Tools
   - **Linux**: Install `build-essential`

## Development Workflow

### Typical Day

1. **Start development**:
   ```bash
   npm run dev  # Auto-rebuilds for Electron, starts dev server
   ```

2. **Run tests**:
   ```bash
   npm test     # Auto-rebuilds for Node.js, runs tests
   ```

3. **Build for production**:
   ```bash
   npm run build  # Auto-rebuilds for Electron, creates installer
   ```

### Switching Between Versions

If you're using NVM and want to work with different Node.js versions:

```bash
# For Electron development
nvm use 18
npm run dev

# For testing with latest Node.js features
nvm use node
npm test

# Back to Electron
nvm use 18
npm run dev
```

## Files Changed

- **`.nvmrc`**: Specifies Node.js 18.20.4 for Electron compatibility
- **`scripts/rebuild-native.cjs`**: Smart rebuild script for different environments
- **`package.json`**: Updated scripts with automatic rebuild hooks
- **Pre/post hooks**: Automatically rebuild before dev/test commands

## Why This Approach

1. **Developer-friendly**: Works automatically without manual intervention
2. **Flexible**: Supports both automatic and manual version management
3. **Reliable**: Prevents NODE_MODULE_VERSION conflicts
4. **Performance**: Only rebuilds when needed, not on every command
5. **Compatible**: Works with or without version managers (NVM, Volta)

This setup ensures you can develop with Electron while running tests on your preferred Node.js version without conflicts. 