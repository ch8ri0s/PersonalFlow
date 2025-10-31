# Observability Integration Guide

Complete guide for integrating metrics and structured logging into PersonalFlow services and handlers.

## Overview

This guide shows how to add metrics and structured logging to existing code with minimal changes.

## Integration Patterns

### Pattern 1: Service with @TrackMetrics Decorator (Recommended)

**Use When**: Adding observability to service methods

```typescript
import { TrackMetrics, trackKGOperation, trackCacheMetrics } from '@/utils/metrics';
import { logService, structuredLogger } from '@/utils/logging';

class MyService extends BaseService {
  @TrackMetrics({
    service: 'MyService',
    trackDuration: true,
    trackRequests: true,
    trackErrors: true
  })
  async myOperation(data: any, context: RequestContext): Promise<ServiceResult<T>> {
    // Log operation start
    logService.debug('Operation starting', context, {
      service: 'MyService',
      operation: 'myOperation',
      metadata: { dataSize: JSON.stringify(data).length }
    });

    const startTime = performance.now();

    try {
      // Your implementation
      const result = await performOperation(data);

      const duration = performance.now() - startTime;

      // Track KG operation if applicable
      trackKGOperation('create', 'Contact', duration);

      // Log success
      logService.info('Operation completed', context, {
        service: 'MyService',
        operation: 'myOperation',
        performance: { duration },
        metadata: { resultSize: result.length }
      });

      return { success: true, data: result };
    } catch (error) {
      // Error automatically logged by @TrackMetrics
      // Add additional context if needed
      structuredLogger.error('Operation failed', context, {
        error: error as Error,
        service: 'MyService',
        operation: 'myOperation',
        context: { additionalInfo: 'details' }
      });

      return { success: false, error: (error as Error).message };
    }
  }
}
```

### Pattern 2: IPC Handler with withIPCMetrics Wrapper

**Use When**: Adding observability to IPC handlers

```typescript
import { withIPCMetrics } from '@/utils/metrics';
import { logIPC, structuredLogger } from '@/utils/logging';

ipcMain.handle(
  'my:operation',
  withIPCMetrics('my:operation', async (event, params, context) => {
    // Log request
    logIPC.request('Operation requested', context, {
      channel: 'my:operation',
      params: { paramCount: Object.keys(params).length }
    });

    try {
      // Call service
      const result = await myService.doOperation(params, context);

      // Log response
      logIPC.response('Operation completed', context, {
        channel: 'my:operation',
        result: { success: result.success }
      });

      return result;
    } catch (error) {
      // Log error
      logIPC.error('Operation failed', context, {
        channel: 'my:operation'
      });

      structuredLogger.error('IPC my:operation failed', context, {
        error: error as Error,
        service: 'IPCHandler',
        operation: 'my:operation'
      });

      return { success: false, error: (error as Error).message };
    }
  })
);
```

### Pattern 3: Manual Tracking for Special Cases

**Use When**: Need fine-grained control

```typescript
import { metrics, startTimer } from '@/utils/metrics';
import { logService } from '@/utils/logging';

async function complexOperation(context: RequestContext) {
  const timer = startTimer('complex_operation_duration_ms', {
    service: 'MyService',
    operation: 'complex'
  });

  logService.debug('Starting complex operation', context, {
    service: 'MyService',
    operation: 'complex'
  });

  try {
    // Phase 1
    await phase1();
    metrics.incrementCounter('complex_phase1_completed', { status: 'success' });

    // Phase 2
    await phase2();
    metrics.incrementCounter('complex_phase2_completed', { status: 'success' });

    // Phase 3
    await phase3();
    metrics.incrementCounter('complex_phase3_completed', { status: 'success' });

    const duration = timer.stop(); // Records histogram

    logService.info('Complex operation completed', context, {
      service: 'MyService',
      operation: 'complex',
      performance: { duration },
      metadata: { phases: 3 }
    });
  } catch (error) {
    timer.stop(); // Still record duration

    metrics.incrementCounter('complex_operation_failed', {
      phase: 'unknown',
      error: (error as Error).name
    });

    throw error;
  }
}
```

## Step-by-Step Integration

### Step 1: Add Imports

At the top of your service/handler file:

```typescript
// For services
import { TrackMetrics, trackKGOperation, trackCacheMetrics } from '@/utils/metrics';
import { logService, structuredLogger } from '@/utils/logging';

// For IPC handlers
import { withIPCMetrics, trackIPCRequest } from '@/utils/metrics';
import { logIPC, structuredLogger } from '@/utils/logging';
```

### Step 2: Add Decorators to Services

Add `@TrackMetrics` above methods:

```typescript
class EntityService extends BaseService {
  // Before
  async createEntity(options: CreateEntityOptions, context?: RequestContext) {
    // ...
  }

  // After
  @TrackMetrics({
    service: 'EntityService',
    trackDuration: true,
    trackRequests: true
  })
  async createEntity(options: CreateEntityOptions, context?: RequestContext) {
    // ...
  }
}
```

### Step 3: Add Logging to Key Operations

Add structured logging at strategic points:

```typescript
async createEntity(options: CreateEntityOptions, context?: RequestContext) {
  const reqContext = context || this.createDefaultContext('createEntity');

  // Log operation start
  logService.debug('Creating entity', reqContext, {
    service: 'EntityService',
    operation: 'createEntity',
    entityType: options.type,
    metadata: { source: options.source }
  });

  const startTime = performance.now();

  try {
    // ... implementation ...

    const duration = performance.now() - startTime;

    // Log success
    logService.info('Entity created successfully', reqContext, {
      service: 'EntityService',
      operation: 'createEntity',
      entityId: entity.id,
      entityType: entity.type,
      performance: { duration }
    });

    return { success: true, data: entity };
  } catch (error) {
    // Log error
    structuredLogger.error('Failed to create entity', reqContext, {
      error: error as Error,
      service: 'EntityService',
      operation: 'createEntity',
      context: { entityType: options.type }
    });

    throw error;
  }
}
```

### Step 4: Track Domain-Specific Metrics

Add specialized tracking for your domain:

```typescript
// For Knowledge Graph operations
trackKGOperation('create', 'Contact', duration);
trackKGOperation('update', 'Company', duration);
trackKGOperation('delete', 'Email', duration);

// For search operations
trackSearchOperation('semantic', resultCount, duration);
trackSearchOperation('keyword', resultCount, duration);
trackSearchOperation('duplicate', resultCount, duration);

// For cache operations
trackCacheMetrics('EntityService', cacheSize, hitRate);

// For AI operations
trackAIInference('flan-t5-base', duration, true);

// For database operations
trackDatabaseQuery('query', 'entities', duration);

// For batch operations
trackBatchOperation('import', 'ContactService', batchSize, duration, successCount, failCount);
```

### Step 5: Wrap IPC Handlers

Wrap existing handlers:

```typescript
// Before
ipcMain.handle('entity:create', async (event, params) => {
  return await entityService.createEntity(params);
});

// After
ipcMain.handle(
  'entity:create',
  withIPCMetrics('entity:create', async (event, params, context) => {
    logIPC.request('Entity create request', context, {
      channel: 'entity:create',
      params: { type: params.type }
    });

    try {
      const result = await entityService.createEntity(params, context);

      logIPC.response('Entity created', context, {
        channel: 'entity:create',
        result: { success: result.success }
      });

      return result;
    } catch (error) {
      logIPC.error('Entity creation failed', context, {
        channel: 'entity:create'
      });

      throw error;
    }
  })
);
```

## What to Log

### Required Logging

**Always Log**:
- Service initialization
- Important state changes
- Errors and failures
- Security-relevant events

**Example**:
```typescript
// Service initialization
logService.info('Service initialized', context, {
  service: 'MyService',
  operation: 'initialize',
  metadata: { config: 'loaded' }
});

// State changes
logService.info('Entity created', context, {
  service: 'EntityService',
  operation: 'createEntity',
  entityId: entity.id
});

// Errors
structuredLogger.error('Operation failed', context, {
  error,
  service: 'MyService',
  operation: 'doSomething'
});

// Security events
structuredLogger.security('warn', 'Unauthorized access attempt', context, {
  event: 'authorization_denied',
  resource: 'admin:panel',
  allowed: false
});
```

### Optional Logging

**Consider Logging**:
- Cache hits/misses (debug level)
- Performance warnings
- Validation failures
- External API calls

**Example**:
```typescript
// Cache operations
logService.debug('Cache hit', context, {
  service: 'EntityService',
  operation: 'getEntity',
  metadata: { cacheHit: true, hitRate: 0.85 }
});

// Performance warnings
logService.warn('Slow operation detected', context, {
  service: 'SearchService',
  operation: 'semanticSearch',
  performance: { duration: 5000 },
  metadata: { threshold: 1000 }
});
```

### Don't Log

**Never Log**:
- Passwords or credentials
- Full email addresses (log domain only)
- API keys or tokens
- Large data payloads (log size instead)
- High-frequency routine operations at info level

## What to Track

### Required Metrics

**Always Track**:
- Request counts (by service, operation, status)
- Request duration (by service, operation)
- Error counts (by service, type)
- Entity operations (create, update, delete)

**Example**:
```typescript
// Automatically tracked by @TrackMetrics decorator
@TrackMetrics({ service: 'MyService', trackDuration: true, trackRequests: true })
async myMethod() {
  // Tracks:
  // - service_requests_total{service="MyService",operation="myMethod",status="success|error"}
  // - service_request_duration_ms{service="MyService",operation="myMethod"}
  // - errors_total{service="MyService",error_type="Error"} (on error)
}
```

### Domain-Specific Metrics

**Track for Your Domain**:
- KG operations by entity type
- Cache hit rates
- Search result counts
- AI inference durations
- Batch operation statistics

**Example**:
```typescript
trackKGOperation('create', 'Contact', duration);
trackCacheMetrics('EntityService', size, hitRate);
trackSearchOperation('semantic', resultCount, duration);
trackAIInference('flan-t5-base', duration, success);
trackBatchOperation('import', 'ContactService', size, duration, success, failed);
```

## Log Levels

Use appropriate log levels:

```typescript
// fatal - System unusable (use sparingly)
structuredLogger.service('fatal', 'Database corrupted', context, { ... });

// error - Operation failed
structuredLogger.error('Failed to process', context, { error, ... });

// warn - Warning condition
logService.warn('Cache miss rate high', context, { metadata: { hitRate: 0.3 } });

// info - Significant events
logService.info('Entity created', context, { entityId: '123' });

// debug - Detailed information
logService.debug('Processing item', context, { itemId: '456' });

// trace - Very detailed (use sparingly)
logService.debug('Loop iteration', context, { index: 5 });
```

## Performance Considerations

### Minimal Overhead

Both systems have minimal performance impact:

- **Logging**: < 1ms per log entry
- **Metrics**: < 0.5ms per metric update
- **Decorators**: ~0.1ms overhead

### Best Practices

1. **Use debug level for routine operations**:
   ```typescript
   logService.debug('Processing', context, { ... }); // Not info
   ```

2. **Don't log in tight loops**:
   ```typescript
   // ❌ Bad
   for (let i = 0; i < 10000; i++) {
     logService.debug('Processing item', context, { index: i });
   }

   // ✅ Good
   logService.debug('Starting batch', context, { count: items.length });
   for (let i = 0; i < items.length; i++) {
     // process without logging each iteration
   }
   logService.info('Batch completed', context, { processed: items.length });
   ```

3. **Disable validation in production**:
   ```typescript
   structuredLogger.updateConfig({ enableValidation: false });
   ```

4. **Reset metrics periodically** (if memory is a concern):
   ```typescript
   setInterval(() => metrics.reset(), 24 * 60 * 60 * 1000); // Daily
   ```

## Testing Integration

Add tests for metrics and logging:

```typescript
import { metrics } from '@/services/MetricsCollectionService';
import { describe, it, expect, beforeEach } from 'vitest';

describe('MyService with Metrics', () => {
  beforeEach(() => {
    metrics.reset(); // Clean state
  });

  it('should track entity creation', async () => {
    await myService.createEntity(data, context);

    // Verify metrics
    const counter = metrics.getMetric('kg_entity_created_total', {
      type: 'Contact'
    });

    expect(counter.success).toBe(true);
    expect(counter.data.value).toBe(1);
  });

  it('should track operation duration', async () => {
    await myService.createEntity(data, context);

    // Verify histogram
    const histogram = metrics.getMetric('kg_operation_duration_ms', {
      service: 'KnowledgeGraph',
      operation: 'create',
      type: 'Contact'
    });

    expect(histogram.success).toBe(true);
    expect(histogram.data.count).toBe(1);
    expect(histogram.data.sum).toBeGreaterThan(0);
  });
});
```

## Monitoring Dashboard

Once integrated, export metrics for monitoring:

```typescript
// Export Prometheus format
const prometheus = await window.api.invoke('metrics:exportPrometheus');
console.log(prometheus.data);

// Get metrics summary
const summary = await window.api.invoke('metrics:getSummary');
console.log(summary.data);
```

## Troubleshooting

### Metrics Not Updating

**Problem**: Metrics not appearing

**Solution**:
1. Check decorator is applied: `@TrackMetrics({ ... })`
2. Verify imports are correct
3. Check metric is registered
4. Verify labels match exactly

### Logs Not Appearing

**Problem**: Logs not in file

**Solution**:
1. Check log level: `structuredLogger.updateConfig({ minLevel: 'debug' })`
2. Verify context is passed to methods
3. Check log file location: `.logs/main.log` (dev) or `~/Library/Logs/PersonalFlow CRM/` (prod)
4. Disable validation if causing issues: `enableValidation: false`

### Performance Issues

**Problem**: Slowdown after integration

**Solution**:
1. Disable validation in production
2. Use debug level for routine operations
3. Avoid logging in tight loops
4. Reduce metric label cardinality

## Summary Checklist

- [ ] Add imports to service/handler files
- [ ] Add @TrackMetrics decorator to key methods
- [ ] Add logService calls for important operations
- [ ] Add structuredLogger.error() for failures
- [ ] Track domain-specific metrics (KG, search, cache, AI)
- [ ] Wrap IPC handlers with withIPCMetrics
- [ ] Use appropriate log levels
- [ ] Avoid logging PII or sensitive data
- [ ] Test metrics are recorded
- [ ] Configure production settings (disable validation)
- [ ] Set up periodic metrics reporting

## Next Steps

After integration:

1. Monitor metrics via IPC: `metrics:getSummary`
2. Export Prometheus format for external monitoring
3. Set up Grafana dashboards
4. Configure alerting thresholds
5. Review logs for patterns and issues

## Resources

- **Logging Guide**: `/docs/05-implementation/logging-quickstart.md`
- **Metrics Guide**: `/docs/05-implementation/metrics-quickstart.md`
- **Example Services**: `/src/services/kg/*.enhanced.example.ts`
- **Example Handlers**: `/src/electron/handlers/*.enhanced.example.ts`
