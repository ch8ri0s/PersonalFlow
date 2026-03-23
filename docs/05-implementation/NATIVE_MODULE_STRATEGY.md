# Native Module Version Management Strategy

## Problem Statement

PersonalFLOW uses native Node.js modules (SQLite, bcrypt, keytar) that must be compiled for the specific runtime:

- **Tests run in Node.js** → MODULE_VERSION 127 (Node.js v22)
- **App runs in Electron** → MODULE_VERSION 139 (Electron v38)

Using the wrong module version causes crashes with errors like:
```
Error: The module was compiled against a different Node.js version using NODE_MODULE_VERSION 127.
This version of Node.js requires NODE_MODULE_VERSION 139.
```

## Solution Architecture

### 1. Conditional SQLite Module Loading

We use different SQLite libraries based on the runtime environment:

- **Tests (Node.js)**: `better-sqlite3` (pure Node.js, no encryption)
- **App (Electron)**: `better-sqlite3-multiple-ciphers` (Electron, with encryption support)

**Implementation**: `/src/database/sqliteLoader.ts`

```typescript
// Automatically detects environment and loads correct module
import { getDatabaseConstructor } from './database/sqliteLoader';

const Database = getDatabaseConstructor();
const db = new Database('path/to/db.sqlite');
```

### 2. Environment Detection

**File**: `/src/utils/environmentDetection.ts`

Provides centralized runtime detection:

```typescript
import { isElectron, isTestEnvironment, getSqliteModuleName } from './utils/environmentDetection';

if (isTestEnvironment()) {
  // Use better-sqlite3
} else if (isElectron()) {
  // Use better-sqlite3-multiple-ciphers
}
```

### 3. Automated Build Hooks

**package.json scripts** automatically rebuild modules for the correct target:

```json
{
  "pretest": "node scripts/rebuild-native.cjs node",
  "predev": "node scripts/rebuild-native.cjs electron && node scripts/verify-native-modules.cjs",
  "postinstall": "electron-builder install-app-deps && node scripts/rebuild-native.cjs electron"
}
```

### 4. Rebuild Script

**File**: `/scripts/rebuild-native.cjs`

- `npm run rebuild:node` - Rebuild for Node.js (tests)
- `npm run rebuild:electron` - Rebuild for Electron (app)
- `npm run rebuild:all` - Rebuild for both environments

## Development Workflow

### Running Tests

```bash
npm test                    # Automatically rebuilds for Node.js first
npm run test:dev            # Skip rebuild (faster, use with caution)
```

**What happens:**
1. `pretest` hook runs `rebuild-native.cjs node`
2. Rebuilds `better-sqlite3` for Node.js MODULE_VERSION 127
3. Tests run with correct native bindings

### Running Development App

```bash
npm run dev                 # Automatically rebuilds for Electron first
```

**What happens:**
1. `predev` hook runs `rebuild-native.cjs electron`
2. Rebuilds `better-sqlite3-multiple-ciphers` for Electron MODULE_VERSION 139
3. App runs with correct native bindings

### Building for Production

```bash
npm run build              # Automatically handles native modules
```

**What happens:**
1. `postinstall` runs `electron-builder install-app-deps`
2. Rebuilds all native modules for Electron
3. Packages app with correct bindings

## Key Files

### SQLite Loader
- **Path**: `/src/database/sqliteLoader.ts`
- **Purpose**: Conditionally loads correct SQLite module based on environment
- **Usage**: Import and use `getDatabaseConstructor()` or `createDatabase()`

### Environment Detection
- **Path**: `/src/utils/environmentDetection.ts`
- **Purpose**: Centralized runtime environment detection
- **Usage**: Import detection functions for conditional logic

### Rebuild Script
- **Path**: `/scripts/rebuild-native.cjs`
- **Purpose**: Rebuild native modules for target runtime
- **Usage**: Called by npm scripts automatically

### Main Database Service
- **Path**: `/src/main/db/MainDatabaseService.ts`
- **Purpose**: Main database interface using conditional SQLite loader
- **Usage**: Used by all services requiring database access

## Troubleshooting

### Error: Module version mismatch

```
Error: The module was compiled against a different Node.js version
```

**Solution:**
```bash
# For tests
npm run rebuild:node

# For app development
npm run rebuild:electron

# For both
npm run rebuild:all
```

### Error: Cannot find module 'better-sqlite3'

**Solution:**
```bash
npm install --save-dev better-sqlite3
npm run rebuild:node
```

### Error: Cannot find module 'better-sqlite3-multiple-ciphers'

**Solution:**
```bash
npm install better-sqlite3-multiple-ciphers
npm run rebuild:electron
```

### Tests fail with SQLite errors

**Check:**
1. Ensure `better-sqlite3` is in `devDependencies`
2. Run `npm run rebuild:node`
3. Verify `NODE_ENV=test` is set
4. Check that `sqliteLoader.ts` detects test environment correctly

### App crashes on startup with SQLite errors

**Check:**
1. Ensure `better-sqlite3-multiple-ciphers` is in `dependencies`
2. Run `npm run rebuild:electron`
3. Verify Electron version matches in `package.json`
4. Check that `sqliteLoader.ts` detects Electron correctly

## CI/CD Considerations

### GitHub Actions

```yaml
- name: Install dependencies
  run: npm ci

- name: Rebuild native modules for tests
  run: npm run rebuild:node

- name: Run tests
  run: npm test

- name: Rebuild native modules for Electron
  run: npm run rebuild:electron

- name: Build app
  run: npm run build
```

### Environment Variables

- `NODE_ENV=test` - Forces test environment detection
- `SKIP_REBUILD=true` - Skips rebuild (use with caution)
- `ELECTRON_RUN_AS_NODE=1` - Indicates Electron running as Node.js

## Best Practices

### 1. Always Use SQLite Loader

❌ **Wrong:**
```typescript
import Database from 'better-sqlite3-multiple-ciphers';
```

✅ **Correct:**
```typescript
import { getDatabaseConstructor } from '@/database/sqliteLoader';
const Database = getDatabaseConstructor();
```

### 2. Set NODE_ENV for Tests

❌ **Wrong:**
```bash
vitest
```

✅ **Correct:**
```bash
NODE_ENV=test vitest
```

### 3. Use Rebuild Hooks

❌ **Wrong:**
```bash
# Manually rebuilding before every operation
npm rebuild better-sqlite3
npm test
```

✅ **Correct:**
```bash
# Let package.json scripts handle it
npm test
```

### 4. Check Environment in Code

❌ **Wrong:**
```typescript
if (process.env.NODE_ENV === 'test') {
  // Hardcoded logic
}
```

✅ **Correct:**
```typescript
import { isTestEnvironment } from '@/utils/environmentDetection';

if (isTestEnvironment()) {
  // Centralized detection
}
```

## Module Version Reference

| Runtime | Node Version | MODULE_VERSION | SQLite Module |
|---------|-------------|----------------|---------------|
| Node.js v22 | v22.x | 127 | better-sqlite3 |
| Electron v38 | v20.x | 139 | better-sqlite3-multiple-ciphers |

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│  Application Code                                           │
│  (Services, Repositories, Handlers)                         │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│  SQLite Loader (sqliteLoader.ts)                            │
│  ✅ Environment Detection                                   │
│  ✅ Conditional Module Loading                              │
└──────────────────────┬──────────────────────────────────────┘
                       │
            ┌──────────┴──────────┐
            ▼                     ▼
┌─────────────────────┐ ┌─────────────────────────────────────┐
│  Tests (Node.js)    │ │  App (Electron)                     │
│  MODULE_VERSION 127 │ │  MODULE_VERSION 139                 │
│  better-sqlite3     │ │  better-sqlite3-multiple-ciphers    │
└─────────────────────┘ └─────────────────────────────────────┘
```

## Future Improvements

1. **Cache module detection** - Avoid repeated environment checks
2. **Prebuilt binaries** - Include prebuilt modules for common platforms
3. **Fallback mechanism** - Try multiple module versions if primary fails
4. **Version validation** - Verify MODULE_VERSION at runtime
5. **Automated testing** - CI pipeline tests for both environments

## References

- [Node.js N-API Version Matrix](https://nodejs.org/api/n-api.html#node-api-version-matrix)
- [Electron Release Versions](https://www.electronjs.org/docs/latest/tutorial/electron-versioning)
- [better-sqlite3 Documentation](https://github.com/WiseLibs/better-sqlite3)
- [electron-rebuild Documentation](https://github.com/electron/rebuild)

---

**Last Updated**: 2025-10-25
**Maintainer**: PersonalFLOW Development Team
