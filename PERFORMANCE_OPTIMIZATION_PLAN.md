# Performance Optimization Implementation Plan

> HISTORICAL (2025-11) — do not cite as current. This is the fix plan for the 4-minute startup delay described in `PERFORMANCE_ANALYSIS.md` (also historical); its code excerpts and file references predate the current tree.

## Problem Summary

The PersonalFlow Electron app experiences a **4-minute delay** during renderer startup, blocking the Dashboard from displaying data. The root cause is a synchronous blocking pattern in the `useServiceReadiness` hook combined with multiple `useUnifiedData` hooks waiting for services.

## Implementation Strategy

### Phase 1: Quick Fix (Immediate - 30 minutes)

**Goal**: Provide immediate relief by making service readiness checks non-blocking.

#### 1.1 Update useServiceReadiness Hook

Replace `/src/renderer/src/hooks/app/useServiceReadiness.ts` with the optimized version:

```bash
# Backup current version
cp src/renderer/src/hooks/app/useServiceReadiness.ts \
   src/renderer/src/hooks/app/useServiceReadiness.backup.ts

# Apply optimized version
cp src/renderer/src/hooks/app/useServiceReadiness.optimized.ts \
   src/renderer/src/hooks/app/useServiceReadiness.ts
```

**Key Changes**:

- Start with `ready: true` (optimistic)
- Non-blocking initial check
- Exponential backoff for polling
- Performance metrics

#### 1.2 Update useUnifiedData Hook

Replace `/src/renderer/src/hooks/useUnifiedData.ts` with the optimized version:

```bash
# Backup current version
cp src/renderer/src/hooks/useUnifiedData.ts \
   src/renderer/src/hooks/useUnifiedData.backup.ts

# Apply optimized version
cp src/renderer/src/hooks/useUnifiedData.optimized.ts \
   src/renderer/src/hooks/useUnifiedData.ts
```

**Key Changes**:

- Use `requestIdleCallback` for deferred fetching
- Implement retry logic with exponential backoff
- Add performance monitoring
- Use React 18's `startTransition` for non-urgent updates

### Phase 2: Main Process Optimization (1 hour)

**Goal**: Ensure services are ready before window creation.

#### 2.1 Refactor Main Process Initialization

Update `/src/main/index.ts`:

```typescript
app.whenReady().then(async () => {
  logger.info('Application starting...');

  try {
    // 1. Register bootstrap handlers FIRST
    registerBootstrapHandlers(getServices);

    // 2. Initialize services BEFORE window creation
    logger.info('Initializing services...');
    const servicesReady = await initializeServicesAndHandlers();

    if (!servicesReady) {
      logger.error('Critical services failed to initialize');
      // Show error dialog
      app.quit();
      return;
    }

    // 3. Create window AFTER services are ready
    logger.info('Creating main window...');
    mainWindow = createWindow();

    // 4. Send immediate ready signal
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.once('did-finish-load', () => {
        mainWindow.webContents.send('services-ready');
      });
    }
  } catch (error) {
    logger.error('Startup failed:', error);
    app.quit();
  }
});
```

#### 2.2 Add Service Health Monitoring

Create `/src/electron/services/ServiceHealthMonitor.ts`:

```typescript
export class ServiceHealthMonitor {
  private static instance: ServiceHealthMonitor;
  private serviceStatus = new Map<string, boolean>();
  private readyPromise: Promise<void>;

  static getInstance() {
    if (!this.instance) {
      this.instance = new ServiceHealthMonitor();
    }
    return this.instance;
  }

  async waitForCriticalServices(timeout = 5000): Promise<boolean> {
    // Implementation
  }

  markServiceReady(service: string) {
    this.serviceStatus.set(service, true);
    this.checkAllReady();
  }
}
```

### Phase 3: Progressive Data Loading (2 hours)

**Goal**: Load UI immediately, fetch data progressively.

#### 3.1 Implement Progressive Dashboard

Update `/src/renderer/src/pages/Dashboard.tsx`:

```typescript
const Dashboard: React.FC = () => {
  // Phase 1: Immediate UI render with skeleton
  const [loadPhase, setLoadPhase] = useState<'skeleton' | 'partial' | 'complete'>('skeleton');

  // Phase 2: Load critical data (recent contacts)
  const { data: recentContacts, loading: recentLoading } = useUnifiedData(
    { entityType: 'contact', operation: 'get', limit: 5 },
    { blockOnServices: false }
  );

  // Phase 3: Load non-critical data (counts)
  const { data: allContacts } = useUnifiedData(
    { entityType: 'contact', operation: 'get' },
    { skip: loadPhase === 'skeleton', blockOnServices: false }
  );

  useEffect(() => {
    // Progressive loading
    if (recentContacts) setLoadPhase('partial');
    if (allContacts) setLoadPhase('complete');
  }, [recentContacts, allContacts]);

  // Render based on phase
  if (loadPhase === 'skeleton') {
    return <DashboardSkeleton />;
  }

  // ... rest of component
};
```

#### 3.2 Add Loading Skeletons

Create `/src/renderer/src/components/skeletons/DashboardSkeleton.tsx`:

```typescript
export const DashboardSkeleton: React.FC = () => (
  <div className="container mx-auto px-4 pb-8 animate-pulse">
    {/* Header skeleton */}
    <div className="h-8 bg-gray-200 rounded w-1/4 mb-2" />
    <div className="h-4 bg-gray-200 rounded w-1/2 mb-8" />

    {/* Stats skeleton */}
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
      {[1, 2].map(i => (
        <div key={i} className="bg-white rounded-lg p-6">
          <div className="h-12 bg-gray-200 rounded" />
        </div>
      ))}
    </div>

    {/* Table skeleton */}
    <div className="bg-white rounded-lg">
      {[1, 2, 3, 4, 5].map(i => (
        <div key={i} className="border-b p-4">
          <div className="h-4 bg-gray-200 rounded w-3/4" />
        </div>
      ))}
    </div>
  </div>
);
```

### Phase 4: Performance Monitoring (1 hour)

#### 4.1 Add Performance Tracking

Create `/src/renderer/src/utils/performanceTracker.ts`:

```typescript
class PerformanceTracker {
  private marks = new Map<string, number>();

  mark(name: string) {
    performance.mark(name);
    this.marks.set(name, performance.now());
  }

  measure(name: string, startMark: string, endMark: string) {
    performance.measure(name, startMark, endMark);
    const measure = performance.getEntriesByName(name)[0];
    return measure?.duration || 0;
  }

  getMetrics() {
    return {
      timeToFirstByte: this.marks.get('firstByte') || 0,
      timeToInteractive: this.marks.get('interactive') || 0,
      timeToDataLoad: this.marks.get('dataLoaded') || 0,
    };
  }
}

export const perfTracker = new PerformanceTracker();
```

#### 4.2 Add Performance Testing

Update `package.json`:

```json
{
  "scripts": {
    "test:perf": "tsx scripts/test-startup-performance.ts",
    "test:perf:compare": "tsx scripts/compare-performance.ts"
  }
}
```

### Phase 5: Testing & Validation (2 hours)

#### 5.1 Test Matrix

| Test Case        | Current | Target  | Actual |
| ---------------- | ------- | ------- | ------ |
| App Ready        | ?       | < 500ms | TBD    |
| Window Created   | ?       | < 1s    | TBD    |
| First Paint      | ?       | < 1.5s  | TBD    |
| Dashboard Data   | 4min    | < 2s    | TBD    |
| Full Interactive | 4min+   | < 3s    | TBD    |

#### 5.2 Test Commands

```bash
# 1. Baseline measurement (before changes)
npm run test:perf > baseline.json

# 2. Apply Phase 1 fix
npm run test:perf > phase1.json

# 3. Apply all fixes
npm run test:perf > optimized.json

# 4. Compare results
npm run test:perf:compare baseline.json optimized.json
```

## Rollout Plan

### Day 1 (Immediate)

- [ ] Apply Phase 1 quick fix
- [ ] Test in development
- [ ] Monitor performance metrics

### Day 2

- [ ] Implement Phase 2 main process optimization
- [ ] Add performance monitoring
- [ ] Test with production data

### Day 3

- [ ] Implement progressive loading
- [ ] Add loading skeletons
- [ ] Full regression testing

### Day 4

- [ ] Performance testing suite
- [ ] Documentation update
- [ ] Deploy to staging

### Day 5

- [ ] Final validation
- [ ] Production deployment
- [ ] Monitor metrics

## Success Criteria

1. **Startup time < 3 seconds** (from 4 minutes)
2. **First meaningful paint < 1 second**
3. **No UI blocking during data fetch**
4. **Smooth progressive enhancement**
5. **No regression in functionality**

## Rollback Plan

If issues arise:

```bash
# Restore original hooks
cp src/renderer/src/hooks/app/useServiceReadiness.backup.ts \
   src/renderer/src/hooks/app/useServiceReadiness.ts

cp src/renderer/src/hooks/useUnifiedData.backup.ts \
   src/renderer/src/hooks/useUnifiedData.ts

# Rebuild and test
npm run build
npm run dev
```

## Monitoring

After deployment, monitor:

1. **Application startup time**
2. **Time to first meaningful paint**
3. **Dashboard data load time**
4. **Error rates**
5. **User feedback**

## Long-term Improvements

1. **WebWorker for heavy operations**
2. **Service Worker for caching**
3. **Module federation for micro-frontends**
4. **Lazy loading for routes**
5. **Virtual scrolling for large lists**
6. **IndexedDB for client-side caching**

## References

- [Performance Analysis](./PERFORMANCE_ANALYSIS.md)
- [Optimized Hooks](./src/renderer/src/hooks/)
- [Test Scripts](./scripts/)
- [Electron Performance Guide](https://www.electronjs.org/docs/latest/tutorial/performance)
