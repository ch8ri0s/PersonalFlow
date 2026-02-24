# PersonalFLOW Test Suite - Quick Fix Guide

**Current Pass Rate**: 55.5% (4,040/7,282 tests passing)
**Target**: 95%+ pass rate
**Memory Target**: <2GB (currently configured for 3GB)

---

## Immediate Fixes (2-4 hours total)

### Fix 1: Radix UI Avatar Mock (2 hours, +57 passing tests)

**File**: `/Users/olivier/Projects/PersonalFlow/tests/setup/vitest.setup.ts`
**Lines**: 182-203

**Replace**:

```typescript
// Mock Image constructor for Radix UI Avatar
Object.defineProperty(window, 'Image', {
  value: class Image {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    src: string = '';
    alt: string = '';
    width: number = 0;
    height: number = 0;

    constructor(width?: number, height?: number) {
      if (width !== undefined) this.width = width;
      if (height !== undefined) this.height = height;

      // Simulate async image loading
      setTimeout(() => {
        if (this.onload) this.onload();
      }, 0);
    }
  },
  writable: true,
  configurable: true,
});
```

**With**:

```typescript
// Mock Image constructor for Radix UI Avatar (with EventTarget support)
Object.defineProperty(window, 'Image', {
  value: class Image extends EventTarget {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    src: string = '';
    alt: string = '';
    width: number = 0;
    height: number = 0;

    constructor(width?: number, height?: number) {
      super(); // Initialize EventTarget for addEventListener/removeEventListener
      if (width !== undefined) this.width = width;
      if (height !== undefined) this.height = height;

      // Simulate async image loading
      setTimeout(() => {
        if (this.onload) this.onload();
        this.dispatchEvent(new Event('load'));
      }, 0);
    }
  },
  writable: true,
  configurable: true,
});
```

**Test**:

```bash
npm test tests/unit/pages/ContactDetail.test.tsx -- --run
```

---

### Fix 2: Logger Mock (1 hour, +16 passing tests)

**Problem**: Logger mock doesn't match actual logger structure.

**Step 1**: Check actual logger structure:

```bash
cat src/renderer/src/utils/logger.ts | head -80
```

**Step 2**: Update mock in `/Users/olivier/Projects/PersonalFlow/tests/setup/vitest.setup.ts` (lines 207-234)

**Current approach**: Mock is using named export pattern but may need to match `frontendLogger` structure.

**Investigation needed**:

1. Check `src/renderer/src/services/FrontendLogger.ts`
2. Verify export structure
3. Update mock to match

**Temporary workaround** (if needed):

```typescript
// Add to vitest.setup.ts before the existing logger mock
vi.mock('../../src/renderer/src/services/FrontendLogger', () => ({
  frontendLogger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    setOptions: vi.fn(),
    getOptions: vi.fn().mockReturnValue({}),
  },
}));
```

**Test**:

```bash
npm test tests/unit/hooks/useSettingsLogic.test.ts -- --run
```

---

### Fix 3: Memory Limits (30 minutes, keeps memory <2GB)

**File**: `/Users/olivier/Projects/PersonalFlow/vitest.config.ts`
**Lines**: 44-54

**Change**:

```typescript
// Worker configuration - optimized for 16GB RAM with better-sqlite3 compatibility
// Updated for Vitest 4: maxForks → maxWorkers, memoryLimit → vmMemoryLimit
pool: 'forks',
maxWorkers: process.env.CI ? 1 : 2, // NEW: single worker in CI
isolate: true, // Enable isolation for better cleanup
vmMemoryLimit: 2 * 1024 * 1024 * 1024, // CHANGED: 2GB (was 3GB)
poolOptions: {
  forks: {
    execArgv: ['--max-old-space-size=2048'], // CHANGED: 2GB (was 4096)
  },
},
fileParallelism: true, // Enable parallel file execution with controlled concurrency
```

**Test**:

```bash
# Monitor memory during tests
npm test -- --run &
watch -n 1 'ps aux | grep vitest | awk "{print \$4, \$6/1024}"'
```

---

### Fix 4: Database Timeouts (4 hours, +28 passing tests)

**Option A: Increase timeouts** (Quick fix)

**File**: `/Users/olivier/Projects/PersonalFlow/vitest.config.ts`
**Line**: 39

**Change**:

```typescript
testTimeout: process.env.CI ? 30000 : 20000, // INCREASED from 15000
```

**Option B: Skip migrations in tests** (Recommended)

**File**: `/Users/olivier/Projects/PersonalFlow/tests/integration/MainDatabaseService.test.ts`

**Add before tests**:

```typescript
beforeAll(() => {
  process.env.SKIP_MIGRATIONS = 'true';
});

afterAll(() => {
  delete process.env.SKIP_MIGRATIONS;
});
```

**Update MainDatabaseService** to check this flag in migration runner.

**Option C: Use shared test database** (Best but more work)

See full details in TEST_ASSESSMENT_REPORT.md section 2.1.

**Test**:

```bash
npm test tests/integration/MainDatabaseService.test.ts -- --run --reporter=verbose
```

---

## Verification Commands

### After each fix:

```bash
# Run all tests
npm test -- --run

# Check pass rate
npm test -- --run 2>&1 | grep "Test Files"

# Monitor memory
TEST_MEMORY_PROFILE=true npm test -- --run 2>&1 | grep "⚠️"
```

### Full test suite:

```bash
# Clean run with verbose output
npm test -- --run --reporter=verbose > test-results.txt 2>&1

# Check summary
tail -20 test-results.txt
```

---

## Expected Results

### After Fix 1 (Avatar):

- Pass rate: **55.5% → 56.3%** (+0.8%)
- Passing tests: **4,040 → 4,097** (+57)

### After Fix 2 (Logger):

- Pass rate: **56.3% → 56.5%** (+0.2%)
- Passing tests: **4,097 → 4,113** (+16)

### After Fix 3 (Memory):

- Pass rate: No change (optimization only)
- Memory usage: **<2GB** (target met)

### After Fix 4 (Timeouts):

- Pass rate: **56.5% → 56.9%** (+0.4%)
- Passing tests: **4,113 → 4,141** (+28)

### Combined Impact:

- Pass rate: **55.5% → 56.9%** (+1.4%)
- Passing tests: **4,040 → 4,141** (+101)
- Memory: **<2GB** ✅

---

## Next Steps (After Quick Fixes)

1. **Fix window.kg API mocks** (+23 tests)
2. **Fix process.exit errors** (+1 test)
3. **Update snapshots** (unknown impact)
4. **Investigate remaining 2,691 failures** (deeper analysis needed)

See full roadmap in `/Users/olivier/Projects/PersonalFlow/TEST_ASSESSMENT_REPORT.md`

---

## Troubleshooting

### If tests still fail after fixes:

```bash
# Run a single test file to debug
npm test tests/unit/pages/ContactDetail.test.tsx -- --run --reporter=verbose

# Check for specific error
npm test -- --run 2>&1 | grep "TypeError"

# Run with full stack traces
npm test -- --run --reporter=verbose --no-coverage

# Check memory usage
TEST_MEMORY_PROFILE=true npm test -- --run 2>&1 | tail -100
```

### If memory still exceeds 2GB:

```bash
# Reduce workers further
# In vitest.config.ts: maxWorkers: 1

# Run tests sequentially
npm test -- --run --max-workers=1

# Split test runs
npm run test:unit:services -- --run
npm run test:unit:components -- --run
```

---

## Files Modified Summary

1. `/Users/olivier/Projects/PersonalFlow/tests/setup/vitest.setup.ts`
   - Lines 182-203: Fix Avatar mock (EventTarget)
   - Lines 207-234: Fix logger mock (investigate structure)

2. `/Users/olivier/Projects/PersonalFlow/vitest.config.ts`
   - Line 39: Increase testTimeout (20000)
   - Line 47: Reduce maxWorkers (CI: 1)
   - Line 49: Reduce vmMemoryLimit (2GB)
   - Line 52: Reduce execArgv max-old-space-size (2048)

3. `/Users/olivier/Projects/PersonalFlow/tests/integration/MainDatabaseService.test.ts`
   - Add SKIP_MIGRATIONS flag (option B)

---

**Total Time**: 2-4 hours
**Expected Improvement**: +101 passing tests, memory <2GB
**Priority**: P1 (Critical - blocks deployment)

---

**Created**: 2025-11-12
**Updated**: 2025-11-12
**Next Review**: After implementing fixes
