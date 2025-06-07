# DMG App Initialization Error Fix

## Problem Description
When launching the PersonalFlow CRM DMG app, users encountered this error:
```
Failed to initialize services: Database initialization failed: ENOTDIR: not a directory, mkdir '/Applications/PersonalFlow CRM.app/Contents/Resources/app.asar/dist-electron/main/migrations'
```

## Root Cause
The error occurred because the migration system was trying to create a directory inside the `app.asar` archive, which is read-only. The migrations directory path was resolving to inside the ASAR when using `__dirname` in the packaged application.

## Solution Implemented

### 1. **Updated asarUnpack Configuration**
Added migrations to the `asarUnpack` array in `package.json`:
```json
"asarUnpack": [
  "**/*.node",
  "**/node_modules/onnxruntime-node/**/*",
  "**/node_modules/@xenova/transformers/**/*",
  "**/database/migrations/**/*"
]
```

### 2. **Fixed Migration Directory Resolution**
Updated `src/database/migrationConfig.ts` to handle both development and production scenarios:
```typescript
function getMigrationsDirectory(): string {
  // Check if we're running from ASAR (packaged app)
  if (process.env.NODE_ENV === 'production' && __dirname.includes('app.asar')) {
    // In packaged app, migrations are unpacked to app.asar.unpacked
    const asarPath = __dirname.replace('app.asar', 'app.asar.unpacked');
    return path.join(asarPath, 'migrations');
  } else {
    // Development mode - use the source migrations directory
    return path.join(__dirname, 'migrations');
  }
}
```

### 3. **Added Migrations to Build Files**
Updated the `files` array in `package.json` to include migration files:
```json
"files": [
  "dist-electron/main/**/*",
  "dist-electron/preload/**/*",
  "dist/**/*",
  "node_modules/**/*",
  "src/database/migrations/**/*",
  "package.json"
]
```

### 4. **Fixed TypeScript Errors**
Updated logger calls in migration system to use proper typing.

## Testing
- Created `scripts/test-migration-config.cjs` to verify migration directory resolution
- Verified TypeScript compilation passes
- Updated build scripts to use `.cjs` extension for CommonJS scripts

## Result
The app should now properly initialize without the ENOTDIR error, as migrations are:
1. Unpacked from the ASAR archive 
2. Located correctly in the `app.asar.unpacked` directory
3. Accessible for reading during app initialization

## Files Modified
- `package.json` - Updated asarUnpack, files array, and script extensions
- `src/database/migrationConfig.ts` - Added production/development path resolution
- `scripts/copy-native-deps.cjs` - Renamed from .js to .cjs
- `scripts/test-migration-config.cjs` - Added for testing 