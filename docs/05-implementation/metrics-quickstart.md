# Metrics Collection - Quick Start Guide

## Overview

PersonalFLOW uses Prometheus-style metrics collection to track application performance, Knowledge Graph operations, and system health.

## Metric Types

### Counter
Monotonically increasing value (requests, created entities, errors)

### Histogram
Distribution of values with buckets (duration, size)

### Gauge
Value that can go up or down (cache size, active connections)

### Summary
Percentiles and totals (p50, p95, p99)

## Basic Usage

### 1. Import Metrics

```typescript
import { metrics, TrackMetrics } from '@/utils/metrics';
```

### 2. Use Decorator (Recommended)

```typescript
import { TrackMetrics } from '@/utils/metrics';

class EntityService {
  @TrackMetrics({
    service: 'EntityService',
    trackDuration: true,
    trackRequests: true,
    trackErrors: true
  })
  async createEntity(data: any, context: RequestContext) {
    // Automatically tracked:
    // - service_requests_total{service="EntityService",operation="createEntity",status="success"}
    // - service_request_duration_ms{service="EntityService",operation="createEntity"}
    // - errors_total{service="EntityService",error_type="..."} (on error)

    const entity = await this.repository.create(data);
    return { success: true, data: entity };
  }
}
```

### 3. Manual Tracking

```typescript
import { metrics } from '@/utils/metrics';

// Increment counter
metrics.incrementCounter('kg_entity_created_total', { type: 'Contact' });

// Record histogram
metrics.recordHistogram('kg_operation_duration_ms', 25.5, {
  service: 'EntityService',
  operation: 'create'
});

// Set gauge
metrics.setGauge('kg_cache_size', 1500, { service: 'EntityService' });
metrics.setGauge('kg_cache_hit_rate', 0.85, { service: 'EntityService' });

// Record summary
metrics.recordSummary('search_results_count', 42, { type: 'semantic' });
```

## Helper Functions

### Track Knowledge Graph Operations

```typescript
import { trackKGOperation } from '@/utils/metrics';

// Track entity creation
trackKGOperation('create', 'Contact', duration);

// Track entity update
trackKGOperation('update', 'Company', duration);

// Track query
trackKGOperation('query', 'Contact');
```

### Track IPC Requests

```typescript
import { trackIPCRequest } from '@/utils/metrics';

const startTime = performance.now();
try {
  const result = await handler(params);
  const duration = performance.now() - startTime;

  trackIPCRequest('entity:create', duration, 'success');
  return result;
} catch (error) {
  const duration = performance.now() - startTime;
  trackIPCRequest('entity:create', duration, 'error');
  throw error;
}
```

### Track Database Queries

```typescript
import { trackDatabaseQuery } from '@/utils/metrics';

const startTime = performance.now();
const result = await db.query('SELECT * FROM entities WHERE id = ?', [id]);
const duration = performance.now() - startTime;

trackDatabaseQuery('query', 'entities', duration);
```

### Track AI Inference

```typescript
import { trackAIInference } from '@/utils/metrics';

const startTime = performance.now();
try {
  const result = await model.infer(input);
  const duration = performance.now() - startTime;

  trackAIInference('flan-t5-base', duration, true);
  return result;
} catch (error) {
  const duration = performance.now() - startTime;
  trackAIInference('flan-t5-base', duration, false);
  throw error;
}
```

### Track Cache Metrics

```typescript
import { trackCacheMetrics } from '@/utils/metrics';

// Update cache metrics
trackCacheMetrics('EntityService', cacheSize, hitRate);
```

### Track Search Operations

```typescript
import { trackSearchOperation } from '@/utils/metrics';

const startTime = performance.now();
const results = await search(query);
const duration = performance.now() - startTime;

trackSearchOperation('semantic', results.length, duration);
```

### Track Batch Operations

```typescript
import { trackBatchOperation } from '@/utils/metrics';

const startTime = performance.now();
const results = await processBatch(items);
const duration = performance.now() - startTime;

trackBatchOperation(
  'importContacts',
  'ImportService',
  items.length,
  duration,
  results.successCount,
  results.failureCount
);
```

## Using Timers

```typescript
import { startTimer } from '@/utils/metrics';

// Start timer
const timer = startTimer('custom_operation_duration_ms', {
  service: 'MyService',
  operation: 'complexOperation'
});

// Do work...

// Stop timer and record
const duration = timer.stop(); // Returns duration and records histogram

// Or just get elapsed time without recording
const elapsed = timer.elapsed();
```

## IPC Handler Wrapper

```typescript
import { withIPCMetrics } from '@/utils/metrics';

const handler = withIPCMetrics(
  'entity:create',
  async (params, event, context) => {
    // Automatically tracked:
    // - ipc_requests_total{channel="entity:create",status="success|error"}
    // - ipc_request_duration_ms{channel="entity:create"}

    return { success: true, data: result };
  }
);

ipcMain.handle('entity:create', handler);
```

## Database Wrapper

```typescript
import { withDatabaseMetrics } from '@/utils/metrics';

const result = await withDatabaseMetrics(
  'query',
  'entities',
  async () => {
    // Automatically tracked:
    // - db_queries_total{operation="query",table="entities"}
    // - db_query_duration_ms{operation="query"}

    return db.query('SELECT * FROM entities');
  }
);
```

## Built-in Metrics

PersonalFLOW automatically tracks these metrics:

### Knowledge Graph Metrics
- `kg_entity_created_total{type}` - Total entities created
- `kg_entity_updated_total{type}` - Total entities updated
- `kg_entity_deleted_total{type}` - Total entities deleted
- `kg_relation_created_total{type}` - Total relations created
- `kg_operation_duration_ms{service,operation}` - KG operation duration
- `kg_cache_size{service}` - Current cache size
- `kg_cache_hit_rate{service}` - Cache hit rate

### Service Metrics
- `service_requests_total{service,operation,status}` - Total service requests
- `service_request_duration_ms{service,operation}` - Service request duration

### IPC Metrics
- `ipc_requests_total{channel,status}` - Total IPC requests
- `ipc_request_duration_ms{channel}` - IPC request duration

### Database Metrics
- `db_queries_total{operation,table}` - Total database queries
- `db_query_duration_ms{operation}` - Database query duration
- `db_connection_pool_size` - Database connection pool size

### Error Metrics
- `errors_total{service,error_type}` - Total errors by service and type

### AI Metrics
- `ai_inference_total{model}` - Total AI inferences
- `ai_inference_duration_ms{model}` - AI inference duration

## Accessing Metrics

### Via IPC (from Renderer)

```typescript
// Get all metrics
const result = await window.api.invoke('metrics:getAll');
console.log(result.data); // Array of all metrics

// Get specific metric
const metric = await window.api.invoke('metrics:get', {
  name: 'kg_entity_created_total',
  labels: { type: 'Contact' }
});

// Get metrics summary
const summary = await window.api.invoke('metrics:getSummary');
console.log(summary.data);
// {
//   totalMetrics: 150,
//   byType: { counter: 50, histogram: 40, gauge: 30, summary: 30 },
//   topCounters: [...],
//   topHistograms: [...],
//   gauges: [...]
// }

// Export Prometheus format
const prometheus = await window.api.invoke('metrics:exportPrometheus');
console.log(prometheus.data); // Prometheus text format

// Export JSON
const json = await window.api.invoke('metrics:exportJSON');
console.log(json.data); // JSON object

// Reset all metrics
await window.api.invoke('metrics:reset');

// Reset specific metric
await window.api.invoke('metrics:resetMetric', { name: 'kg_entity_created_total' });
```

### Programmatically (Backend)

```typescript
import { metrics } from '@/services/MetricsCollectionService';

// Get all metrics
const allMetrics = metrics.getAllMetrics();

// Get specific metric
const metric = metrics.getMetric('kg_entity_created_total', { type: 'Contact' });

// Export Prometheus format
const prometheusText = metrics.exportPrometheus();

// Export JSON
const jsonData = metrics.exportJSON();

// Reset
metrics.reset();
metrics.resetMetric('kg_entity_created_total');
```

## Prometheus Export Format

```
# HELP kg_entity_created_total Total entities created
# TYPE kg_entity_created_total counter
kg_entity_created_total{type="Contact"} 150
kg_entity_created_total{type="Company"} 45

# HELP service_request_duration_ms Service request duration
# TYPE service_request_duration_ms histogram
service_request_duration_ms_bucket{service="EntityService",operation="createEntity",le="10"} 50
service_request_duration_ms_bucket{service="EntityService",operation="createEntity",le="25"} 120
service_request_duration_ms_bucket{service="EntityService",operation="createEntity",le="50"} 145
service_request_duration_ms_bucket{service="EntityService",operation="createEntity",le="+Inf"} 150
service_request_duration_ms_sum{service="EntityService",operation="createEntity"} 3250
service_request_duration_ms_count{service="EntityService",operation="createEntity"} 150

# HELP kg_cache_hit_rate Cache hit rate
# TYPE kg_cache_hit_rate gauge
kg_cache_hit_rate{service="EntityService"} 0.85
```

## Best Practices

### 1. Use Consistent Labels

```typescript
// ✅ Good - Consistent labels
metrics.incrementCounter('operation_total', {
  service: 'EntityService',
  operation: 'create',
  status: 'success'
});

// ❌ Bad - Inconsistent labels
metrics.incrementCounter('operation_total', {
  svc: 'EntityService', // Different key
  op: 'create'
});
```

### 2. Use Descriptive Metric Names

```typescript
// ✅ Good - Clear and descriptive
metrics.incrementCounter('kg_entity_created_total', { type: 'Contact' });

// ❌ Bad - Vague
metrics.incrementCounter('items', { t: 'c' });
```

### 3. Keep Label Cardinality Low

```typescript
// ✅ Good - Low cardinality (entity type)
metrics.incrementCounter('entities_created', { type: 'Contact' });

// ❌ Bad - High cardinality (unique IDs)
metrics.incrementCounter('entities_created', { id: 'ent-12345' }); // DON'T DO THIS
```

### 4. Use Appropriate Metric Types

```typescript
// ✅ Counter for monotonically increasing values
metrics.incrementCounter('requests_total');

// ✅ Histogram for distributions
metrics.recordHistogram('request_duration_ms', duration);

// ✅ Gauge for values that go up and down
metrics.setGauge('cache_size', size);

// ✅ Summary for percentiles
metrics.recordSummary('response_size_bytes', size);
```

### 5. Track Both Success and Failure

```typescript
try {
  const result = await operation();
  metrics.incrementCounter('operations_total', { status: 'success' });
} catch (error) {
  metrics.incrementCounter('operations_total', { status: 'error' });
  metrics.incrementCounter('errors_total', { type: error.name });
  throw error;
}
```

## Integration Example

Complete example integrating metrics into a service:

```typescript
import { TrackMetrics, trackKGOperation, trackCacheMetrics } from '@/utils/metrics';
import { BaseService } from '@/services/BaseService';

class ContactService extends BaseService {
  private cache = new LRUCache({ max: 1000 });

  @TrackMetrics({
    service: 'ContactService',
    trackDuration: true,
    trackRequests: true,
    trackErrors: true
  })
  async createContact(
    data: ContactData,
    context: RequestContext
  ): Promise<ServiceResult<Contact>> {
    try {
      // Track KG operation
      const startTime = performance.now();

      const contact = await this.repository.create(data);

      const duration = performance.now() - startTime;
      trackKGOperation('create', 'Contact', duration);

      // Update cache
      this.cache.set(contact.id, contact);

      // Track cache metrics
      const hitRate = this.cache.hits / (this.cache.hits + this.cache.misses);
      trackCacheMetrics('ContactService', this.cache.size, hitRate);

      return { success: true, data: contact };
    } catch (error) {
      // Errors automatically tracked by @TrackMetrics
      throw error;
    }
  }
}
```

## Monitoring Dashboard

Export metrics for monitoring tools:

### Prometheus + Grafana

1. Export metrics endpoint:
```typescript
// Backend endpoint
app.get('/metrics', async (req, res) => {
  const result = metrics.exportPrometheus();
  res.set('Content-Type', 'text/plain');
  res.send(result.data);
});
```

2. Configure Prometheus (`prometheus.yml`):
```yaml
scrape_configs:
  - job_name: 'personalflow'
    static_configs:
      - targets: ['localhost:3000']
    scrape_interval: 15s
```

3. Create Grafana dashboard with panels for:
   - Request rate (requests/sec)
   - Request duration (p50, p95, p99)
   - Error rate
   - Cache hit rate
   - Entity creation rate

## Troubleshooting

### Metrics Not Appearing

1. Check if metric is registered:
```typescript
const result = metrics.getMetric('my_metric');
if (!result.success) {
  console.error('Metric not registered');
}
```

2. Verify labels match:
```typescript
// Labels must exactly match
metrics.incrementCounter('requests', { service: 'EntityService' });
metrics.getMetric('requests', { service: 'EntityService' }); // ✅ Matches
metrics.getMetric('requests', { svc: 'EntityService' }); // ❌ Doesn't match
```

### High Memory Usage

1. Reset metrics periodically:
```typescript
// Reset every hour
setInterval(() => {
  metrics.reset();
}, 60 * 60 * 1000);
```

2. Reduce label cardinality
3. Use summaries instead of storing all values

## Resources

- **Metrics Service**: `/src/services/MetricsCollectionService.ts`
- **Middleware**: `/src/utils/metrics/MetricsMiddleware.ts`
- **IPC Handlers**: `/src/electron/handlers/metricsHandlers.ts`
- **Architecture Review**: `/ARCHITECTURE_REVIEW_RECOMMENDATIONS.md § 1.2`
