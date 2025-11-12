# Vitest 4 Migration Guide

## Overview

This document outlines the migration from Vitest 3.2.4 to Vitest 4.0.8 for PersonalFlow CRM.

**Current Version**: 3.2.4
**Target Version**: 4.0.8
**Migration Date**: January 2025
**Status**: Prepared

## Breaking Changes Summary

### 1. Pool Architecture Rewrite

**Before (Vitest 3):**
```typescript
pool: 'forks',
poolOptions: {
  forks: {
    singleFork: false,
    minForks: 1,
    maxForks: 2,
    execArgv: ['--max-old-space-size=4096'],
    memoryLimit: 3 * 1024 * 1024 * 1024,
  },
},
```

**After (Vitest 4):**
```typescript
pool: 'forks',
maxWorkers: 2,                               // Replaces maxForks
isolate: true,                               // Replaces singleFork: false
vmMemoryLimit: 3 * 1024 * 1024 * 1024,      // Moved from poolOptions.forks.memoryLimit
poolOptions: {
  forks: {
    execArgv: ['--max-old-space-size=4096'], // Remains the same
  },
},
```

**Changes:**
- ❌ `maxForks` removed → use `maxWorkers` at top level
- ❌ `minForks` removed (not commonly used)
- ❌ `singleFork` removed → use `maxWorkers: 1, isolate: false`
- ✅ `memoryLimit` moved to `vmMemoryLimit` at top level

### 2. Workspace → Projects

**Before (Vitest 3):**
```typescript
test: {
  projects: [ /* ... */ ]
}
```

**After (Vitest 4):**
```typescript
test: {
  projects: [ /* ... */ ]  // No change needed
}
```

**Note**: PersonalFlow already uses `projects` instead of deprecated `workspace`, so no changes needed.

### 3. V8 Coverage Provider Changes

**Removed Options:**
- ❌ `coverage.ignoreEmptyLines` - removed (now uses AST-based analysis)
- ❌ `coverage.experimentalAstAwareRemapping` - removed (now default behavior)
- ❌ `coverage.all` - removed (must explicitly define `coverage.include`)
- ❌ `coverage.extensions` - removed

**Current PersonalFlow Config:**
```typescript
coverage: {
  provider: 'v8',
  reporter: ['text', 'text-summary', 'html', 'lcov'],
  reportsDirectory: './coverage',
  include: ['src/**/*.{js,jsx,ts,tsx}'],  // ✅ Already explicit
  exclude: [ /* ... */ ],
  thresholds: { /* ... */ },
}
```

**Action**: ✅ No changes needed - we already use explicit `include` patterns.

### 4. Mocking System Changes

**Mock Function Naming:**
- `vi.fn().getMockName()` now returns `vi.fn()` by default instead of `"spy"`
- May affect snapshot tests

**Mock Behavior:**
- `vi.restoreAllMocks()` now only restores spies created with `vi.spyOn()`, not automocks
- Automocked instance methods are now isolated but share prototype state
- Automocked getters return `undefined` instead of calling originals
- `vi.fn().mock.invocationCallOrder` now starts at `1` instead of `0`

**Action**: ⚠️ Review all mock-related tests for potential failures.

### 5. Browser Mode Changes

**Not applicable** - PersonalFlow doesn't currently use Vitest browser mode.

### 6. Environment Variables

**Renamed:**
- `VITEST_MAX_THREADS` → `VITEST_MAX_WORKERS`
- `VITEST_MAX_FORKS` → `VITEST_MAX_WORKERS`

**Action**: ⚠️ Update CI/CD scripts if these environment variables are used.

## Migration Steps

### Step 1: Update Package Versions

```bash
npm install -D vitest@4.0.8 @vitest/coverage-v8@4.0.8 @vitest/browser@4.0.8
```

### Step 2: Update vitest.config.ts

**Changes needed:**

1. **Update pool configuration:**

```diff
  test: {
    pool: 'forks',
+   maxWorkers: 2,                           // NEW: replaces maxForks
+   isolate: true,                           // NEW: replaces singleFork
+   vmMemoryLimit: 3 * 1024 * 1024 * 1024,  // NEW: moved from poolOptions
    poolOptions: {
      forks: {
-       singleFork: false,                  // REMOVED
-       isolate: true,                      // REMOVED
-       minForks: 1,                        // REMOVED
-       maxForks: 2,                        // REMOVED
        execArgv: ['--max-old-space-size=4096'],
-       memoryLimit: 3 * 1024 * 1024 * 1024, // REMOVED
      },
    },
-   isolate: true,                          // Keep at top level
    fileParallelism: true,
  }
```

2. **No coverage changes needed** - our config is already compatible.

3. **No projects changes needed** - we already use `projects` instead of `workspace`.

### Step 3: Update Test Scripts (if needed)

Check if any npm scripts use `VITEST_MAX_THREADS` or `VITEST_MAX_FORKS`:

```bash
grep -r "VITEST_MAX_" package.json .github/
```

If found, rename to `VITEST_MAX_WORKERS`.

### Step 4: Run Tests

```bash
npm test
```

### Step 5: Fix Mock-Related Failures

If tests fail due to mock changes:

1. **Snapshot failures** - Update snapshots if mock names changed
2. **`vi.restoreAllMocks()` failures** - Use `vi.clearAllMocks()` if you need to clear automocks
3. **Mock invocation order** - Adjust expectations (now starts at 1 instead of 0)
4. **Automocked getters** - Explicitly mock getters if needed

## Compatibility Matrix

| Package | Current | Target | Status |
|---------|---------|--------|--------|
| vitest | 3.2.4 | 4.0.8 | ⚠️ Migration needed |
| @vitest/coverage-v8 | 3.2.4 | 4.0.8 | ⚠️ Migration needed |
| @vitest/browser | 3.2.4 | 4.0.8 | ⚠️ Migration needed |
| @types/node | 24.10.0 | 24.10.0 | ✅ Compatible |
| happy-dom | 20.0.10 | 20.0.10 | ✅ Compatible |

## Risk Assessment

### Low Risk ✅
- Coverage configuration (already compatible)
- Projects configuration (already using `projects`)
- Test file patterns (no changes)

### Medium Risk ⚠️
- Pool configuration changes (straightforward update)
- Mock system changes (may affect some tests)
- Environment variable renames (check CI/CD)

### High Risk ❌
- None identified

## Rollback Plan

If migration causes issues:

```bash
# Revert to Vitest 3
npm install -D vitest@3.2.4 @vitest/coverage-v8@3.2.4 @vitest/browser@3.2.4

# Revert vitest.config.ts
git checkout HEAD -- vitest.config.ts
```

## Post-Migration Verification

1. ✅ All unit tests pass
2. ✅ All integration tests pass
3. ✅ Coverage reports generate correctly
4. ✅ No TypeScript errors
5. ✅ CI/CD pipeline passes

## Additional Notes

### New Features in Vitest 4

- **Visual Regression Testing** - New browser mode feature (not yet used)
- **Improved Performance** - Pool rewrite improves test execution speed
- **Better Error Messages** - Enhanced error reporting
- **AST-Based Coverage** - More accurate V8 coverage reports

### Future Considerations

- Consider using new visual regression testing for UI components
- Explore performance improvements from pool rewrite
- Review new Vitest 4 documentation for additional features

## References

- [Vitest 4 Migration Guide](https://vitest.dev/guide/migration.html)
- [Vitest 4 Announcement](https://vitest.dev/blog/vitest-4)
- [Vitest 4.0.8 Release Notes](https://github.com/vitest-dev/vitest/releases/tag/v4.0.8)
- [PersonalFlow Vitest Config](../../vitest.config.ts)

## Known Issues

### `basic` Reporter Removed

Vitest 4 removed the `basic` reporter. Replace with:
- `['default']` for standard output
- `['default', { summary: false }]` for basic reporter equivalent

**Files to check:**
- `.claude/settings.local.json` - Contains `--reporter=basic`
- Any npm scripts or CI/CD configs using `--reporter=basic`

## Migration Checklist

- [x] Update package.json dependencies (vitest@4.0.8, @vitest/coverage-v8@4.0.8, @vitest/browser@4.0.8)
- [x] Update vitest.config.ts pool configuration (maxWorkers, vmMemoryLimit)
- [ ] Update environment variables (if used)
- [ ] Remove `--reporter=basic` from scripts (if found)
- [ ] Run all tests
- [ ] Fix mock-related test failures
- [ ] Update snapshots if needed
- [ ] Verify coverage reports
- [ ] Update CI/CD configuration (if needed)
- [ ] Document any issues encountered
- [ ] Commit changes
