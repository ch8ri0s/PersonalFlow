# Native Modules Quick Start Guide

## Quick Commands

```bash
# Run tests (auto-rebuilds for Node.js)
npm test

# Run development app (auto-rebuilds for Electron)
npm run dev

# Manual rebuild for tests
npm run rebuild:node

# Manual rebuild for app
npm run rebuild:electron

# Rebuild for both
npm run rebuild:all

# Verify native modules
npm run rebuild:verify
```

## Understanding the Setup

PersonalFlow uses **different SQLite modules** based on the environment:

- **Tests**: `better-sqlite3` (Node.js v22, MODULE_VERSION 127)
- **App**: `better-sqlite3-multiple-ciphers` (Electron v38, MODULE_VERSION 139)

This prevents version mismatch errors.

## When Things Break

### "Module was compiled against a different Node.js version"

```bash
# If running tests:
npm run rebuild:node

# If running the app:
npm run rebuild:electron
```

### Tests fail with SQLite errors

```bash
npm run rebuild:node
npm test
```

### App crashes on startup

```bash
npm run rebuild:electron
npm run dev
```

### After `npm install`

The `postinstall` hook should handle this automatically. If not:

```bash
npm run rebuild:electron
```

## How It Works

1. **Automatic Detection**: Code automatically loads the correct SQLite module
2. **Pre-hooks**: npm scripts automatically rebuild before running
3. **No Manual Work**: You shouldn't need to think about this

## Files Changed

- ✅ `/src/database/sqliteLoader.ts` - Conditional SQLite loader
- ✅ `/src/utils/environmentDetection.ts` - Environment detection
- ✅ `/src/main/db/MainDatabaseService.ts` - Uses conditional loader
- ✅ `/scripts/rebuild-native.cjs` - Enhanced rebuild script
- ✅ `/package.json` - Auto-rebuild hooks

## Detailed Documentation

See `/docs/05-implementation/NATIVE_MODULE_STRATEGY.md` for complete details.

---

**Need Help?** Check the troubleshooting section in the full documentation.
