# Performance Analysis: 4-Minute Renderer Startup Delay

> HISTORICAL (2025-11) — do not cite as current. The codebase has ~3×'d since; several claims here are now false (e.g. the LinkedIn/AI loop IS tested now).

## Executive Summary

The Electron app experiences a 4-minute delay during renderer startup due to a **synchronous blocking pattern** in the `useServiceReadiness` hook. The Dashboard component calls 3 parallel `useUnifiedData` hooks on mount, each waiting for services to be ready with a 30-second timeout and 500ms polling interval.

## Root Cause Analysis

### 1. The Blocking Pattern

**Location**: `src/renderer/src/hooks/app/useServiceReadiness.ts`

The `waitForServices` function has a critical flaw:
```typescript
const waitForServices = useCallback(async (timeoutMs: number = 30000): Promise<boolean> => {
  const startTime = Date.now();

  while (Date.now() - startTime < timeoutMs) {
    await checkServicesReady();  // Updates state

    // Get fresh status instead of using stale state
    const result = await window.kg.isServicesReady();
    const statusData = unwrapServiceResult(result);

    if (statusData?.ready) {
      return true;
    }

    // Wait a bit before checking again
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  logger.error('Timeout waiting for services to be ready');
  return false;
}, [checkServicesReady]);
```

### 2. The Cascade Effect

**Dashboard.tsx** mounts with 3 parallel `useUnifiedData` hooks:
1. Recent contacts (5 most recent)
2. All contacts count
3. All companies count

Each hook:
1. Checks `servicesReady` from `useServiceReadiness`
2. If not ready, the `fetchData` function waits
3. The effect in `useUnifiedData` line 119-123 triggers on mount

### 3. The Actual Issue

The problem is **NOT** in `waitForServices` itself, but in how `useUnifiedData` uses service readiness:

```typescript
// Line 78 in useUnifiedData.ts
if (skip || !servicesReady) return;
```

This check happens inside `fetchData`, but the hook's initial effect (lines 119-123) runs immediately:

```typescript
useEffect(() => {
  if (!skip && servicesReady) {
    fetchData();
  }
}, [fetchData, skip, servicesReady]);
```

**The Real Problem**: Services ARE ready (they're initialized before the window opens), but the `useServiceReadiness` hook:
1. Starts with `loading: true` and `ready: false`
2. Makes an async IPC call to check readiness
3. During this time, multiple `useUnifiedData` hooks are waiting

### 4. The 4-Minute Mystery

The 4-minute delay (240 seconds) suggests:
- 3 hooks × 30 seconds timeout = 90 seconds (not 240)
- OR there's retry logic somewhere
- OR the services are genuinely not ready for 4 minutes

**Most likely**: The services initialization in the main process is taking longer than expected, possibly due to:
1. Database migrations
2. AI model loading
3. Service initialization sequence

## Measured Impact

- **Initial render**: Fast (React lazy loading works)
- **Dashboard mount**: Triggers 3 data fetches
- **Service check**: Each fetch waits for services
- **Total delay**: 4 minutes before data appears

## Solution Approach

### Option 1: Optimistic Loading (Recommended)

Make `useServiceReadiness` optimistic and non-blocking:

```typescript
// Start with optimistic state
const [state, setState] = useState<ServiceReadinessState>({
  ready: true,  // Assume ready
  availableServices: [],
  totalServices: 0,
  loading: false,  // Don't block
  error: null,
});
```

### Option 2: Deferred Data Loading

Use React's `startTransition` or `useDeferredValue` to prevent blocking:

```typescript
const deferredServicesReady = useDeferredValue(servicesReady);

useEffect(() => {
  if (!skip && deferredServicesReady) {
    startTransition(() => {
      fetchData();
    });
  }
}, [fetchData, skip, deferredServicesReady]);
```

### Option 3: Progressive Enhancement

Load UI immediately, fetch data progressively:

```typescript
// In Dashboard.tsx
const [dataLoadPhase, setDataLoadPhase] = useState<'immediate' | 'deferred' | 'complete'>('immediate');

useEffect(() => {
  // Load critical data immediately
  setDataLoadPhase('immediate');

  // Defer non-critical data
  const timer = setTimeout(() => {
    setDataLoadPhase('deferred');
  }, 100);

  return () => clearTimeout(timer);
}, []);
```

### Option 4: Fix Root Cause

The actual fix should be in the main process initialization:

1. **Ensure services are ready BEFORE window creation**
2. **Send services-ready event synchronously**
3. **Cache service status in preload**

## Recommended Implementation

### 1. Quick Fix (Immediate Relief)

Update `useServiceReadiness.ts`:

```typescript
export function useServiceReadiness() {
  const [state, setState] = useState<ServiceReadinessState>({
    ready: true,  // Optimistic: assume ready
    availableServices: [],
    totalServices: 0,
    loading: false,  // Non-blocking
    error: null,
  });

  // Check actual status asynchronously
  useEffect(() => {
    checkServicesReady();
  }, [checkServicesReady]);

  // Rest of the hook...
}
```

### 2. Proper Fix (Main Process)

Ensure services are initialized before window creation in `main/index.ts`:

```typescript
app.whenReady().then(async () => {
  // Initialize services FIRST
  const servicesInitialized = await initializeServicesAndHandlers();

  if (!servicesInitialized) {
    logger.error('Failed to initialize services');
    // Handle error
  }

  // THEN create window
  mainWindow = createWindow();
});
```

### 3. Performance Monitoring

Add performance marks:

```typescript
// In useUnifiedData
const fetchData = useCallback(async (): Promise<void> => {
  performance.mark('fetch-data-start');

  try {
    // ... existing code ...
  } finally {
    performance.mark('fetch-data-end');
    performance.measure('fetch-data', 'fetch-data-start', 'fetch-data-end');

    const measure = performance.getEntriesByName('fetch-data')[0];
    logger.debug(`Data fetch took ${measure.duration}ms`);
  }
}, [/* deps */]);
```

## Testing Plan

1. **Baseline measurement**: Current startup time
2. **Apply quick fix**: Measure improvement
3. **Apply proper fix**: Ensure services ready before window
4. **Load test**: Verify with large datasets
5. **Cold start test**: Test with cleared caches

## Success Metrics

- **Target**: < 500ms to first meaningful paint
- **Data load**: < 1s for initial data
- **Full ready**: < 2s for all Dashboard data
- **User perception**: Instant app responsiveness

## Next Steps

1. Implement quick fix for immediate relief
2. Add performance monitoring
3. Refactor main process initialization
4. Consider WebWorker for heavy operations
5. Implement progressive data loading