# Observability Guide

Complete reference for structured logging, metrics, and LLM observability in PersonalFLOW.

## Structured Logging

### Quick Start

```typescript
import { logService, structuredLogger } from '@/utils/logging';
import { RequestContext } from '@/types/RequestContext';

// Service operations
logService.info('Creating entity', context, {
  service: 'EntityService',
  operation: 'createEntity',
  entityType: data.type,
  metadata: { dataSize: JSON.stringify(data).length }
});

// Error logging
structuredLogger.error('Operation failed', context, {
  error: error as Error,
  service: 'MyService',
  operation: 'riskyOperation',
  context: { attemptCount: 3, resourceId: 'res-123' }
});
```

### Method Decorator (Recommended)

```typescript
import { LogMethod } from '@/utils/logging';

class EntityService {
  @LogMethod({
    service: 'EntityService',
    trackPerformance: true,
    logResult: true
  })
  async createEntity(data: any, context: RequestContext) {
    // Automatically logged with performance tracking
    return { success: true, data: entity };
  }
}
```

### Log Types

| Type | Import | Usage |
|------|--------|-------|
| Service | `logService` | Service operations |
| IPC | `logIPC` | IPC request/response tracking |
| Database | `logDatabase` | Query execution tracking |
| Security | `structuredLogger.security()` | Security events |
| Metric | `structuredLogger.metric()` | Metric recording |

### Log Levels

- **fatal**: System unusable (crashes)
- **error**: Error conditions (failed operations)
- **warn**: Warning conditions (deprecated API, poor performance)
- **info**: Informational messages (significant events)
- **debug**: Debug-level messages (detailed info)
- **trace**: Trace-level messages (very detailed)

### Integration Patterns

**LoggingServiceMixin (Recommended)**:
```typescript
import { LoggingServiceMixin } from '@/services/LoggingServiceMixin';

class MyService extends BaseService {
  private logging = new LoggingServiceMixin(this.serviceName);

  async createEntity(data: any, context: RequestContext) {
    return this.logging.executeWithLogging('createEntity', context, async () => {
      const entity = await this.repository.create(data);
      return { success: true, data: entity };
    }, { metadata: { entityType: data.type } });
  }
}
```

**IPC Handler Wrapper**:
```typescript
import { withIPCLogging } from '@/utils/logging';

const handler = withIPCLogging('entity:create', async (params, event, context) => {
  return { success: true, data: result };
});
ipcMain.handle('entity:create', handler);
```

### Configuration

```typescript
// Production
structuredLogger.updateConfig({
  minLevel: 'info',
  enableValidation: false,
  enablePerformanceTracking: true
});

// Development
structuredLogger.updateConfig({
  minLevel: 'debug',
  enableValidation: true,
  enablePerformanceTracking: true
});
```

### Log Output

- **Development**: `.logs/main.log` in project root
- **Production**: `~/Library/Logs/PersonalFLOW/main.log`
- **Rotation**: Automatic at 10MB
- **Format**: `[YYYY-MM-DD HH:MM:SS.MS] [LEVEL] {message} {json}`

---

## Metrics Collection

PersonalFLOW uses Prometheus-style metrics with four types: Counter, Histogram, Gauge, Summary.

### Quick Start

```typescript
import { metrics, TrackMetrics } from '@/utils/metrics';

// Decorator (recommended)
class EntityService {
  @TrackMetrics({
    service: 'EntityService',
    trackDuration: true,
    trackRequests: true,
    trackErrors: true
  })
  async createEntity(data: any, context: RequestContext) {
    // Automatically tracks requests, duration, and errors
  }
}

// Manual tracking
metrics.incrementCounter('kg_entity_created_total', { type: 'Contact' });
metrics.recordHistogram('kg_operation_duration_ms', 25.5, { service: 'EntityService', operation: 'create' });
metrics.setGauge('kg_cache_size', 1500, { service: 'EntityService' });
```

### Helper Functions

```typescript
import { trackKGOperation, trackIPCRequest, trackDatabaseQuery, trackAIInference, trackCacheMetrics, trackSearchOperation, trackBatchOperation } from '@/utils/metrics';

trackKGOperation('create', 'Contact', duration);
trackIPCRequest('entity:create', duration, 'success');
trackDatabaseQuery('query', 'entities', duration);
trackAIInference('flan-t5-base', duration, true);
trackCacheMetrics('ContactService', cacheSize, hitRate);
trackSearchOperation('semantic', results.length, duration);
trackBatchOperation('importContacts', 'ImportService', items.length, duration, successCount, failureCount);
```

### Built-in Metrics

| Category | Metrics |
|----------|---------|
| Knowledge Graph | `kg_entity_created_total`, `kg_entity_updated_total`, `kg_entity_deleted_total`, `kg_operation_duration_ms`, `kg_cache_size`, `kg_cache_hit_rate` |
| Service | `service_requests_total`, `service_request_duration_ms` |
| IPC | `ipc_requests_total`, `ipc_request_duration_ms` |
| Database | `db_queries_total`, `db_query_duration_ms` |
| AI | `ai_inference_total`, `ai_inference_duration_ms` |
| Errors | `errors_total` |

### Accessing Metrics

```typescript
// From renderer via IPC
const summary = await window.api.invoke('metrics:getSummary');
const prometheus = await window.api.invoke('metrics:exportPrometheus');

// From backend
const allMetrics = metrics.getAllMetrics();
const prometheusText = metrics.exportPrometheus();
```

---

## Opik LLM Observability

OpikService provides specialized tracking for LLM and AI/ML operations via REST API.

**Location**: `src/services/kg/integrations/OpikService.ts`

### Architecture

```
OpikService
├── Trace Management: startTrace(), endTrace(), startSpan(), endSpan()
├── Specialized Tracking: trackLLMCall(), trackVectorOperation(), trackSearchOperation()
├── API Integration: sendToOpik(), transformTraceToApiPayload()
├── Error Handling: calculateBackoffDelay() (exponential backoff with jitter)
└── Privacy & Consent: checkOrCreateConsent(), hasOpikConsent(), revokeConsent()
```

### Trace Lifecycle

```typescript
// 1. Start trace
const traceId = await opikService.startTrace(
  'entity_extraction',
  { text: inputText, types: ['Contact', 'Company'] },
  { provider: 'transformers.js', model: 'flan-t5-base' }
);

// 2. Perform operation
const result = await performAIOperation(input);

// 3. End trace (success or error)
await opikService.endTrace(traceId, { entities: result });
// or: await opikService.endTrace(traceId, null, error.message);
```

### Specialized Tracking

```typescript
// LLM calls
await opikService.trackLLMCall('entity_extraction', 'transformers.js', 'flan-t5-base', input, output, { confidence: 0.92 });

// Vector operations
await opikService.trackVectorOperation('generate', 'Contact', { dimensions: 384, model: 'all-MiniLM-L6-v2' });

// Search operations
await opikService.trackSearchOperation('semantic', { query, limit }, results.length, duration);
```

### Complex Operations with Spans

```typescript
const traceId = await opikService.startTrace('ai_workflow', { data });
try {
  const extractSpan = await opikService.startSpan(traceId, 'entity_extraction');
  const entities = await this.extractEntities(data.text);
  await opikService.endSpan(extractSpan);

  const inferSpan = await opikService.startSpan(traceId, 'relationship_inference');
  const relations = await this.inferRelationships(entities);
  await opikService.endSpan(inferSpan);

  await opikService.endTrace(traceId, { entities_count: entities.length, relations_count: relations.length });
} catch (error) {
  await opikService.endTrace(traceId, null, (error as Error).message);
  throw error;
}
```

### REST API

- **Endpoint**: `POST ${endpoint}/v1/traces` (default: `http://localhost:5173`)
- **Auth**: `Authorization: Bearer ${apiKey}`
- **Rate limit**: 2,000 requests/minute per user

### Error Handling & Retries

| HTTP Status | Retry? | Strategy |
|-------------|--------|----------|
| 401, 403 | No | Throw immediately |
| 429 | Yes | Use retry-after header |
| 5xx | Yes | Exponential backoff (3 attempts, 1-10s) |
| Network error | Yes | Exponential backoff |

### Privacy & Consent

- Consent entity auto-created on initialization if API key present
- `hasOpikConsent()` checked before every trace
- `revokeConsent()` disables all future tracking
- API keys stored via `SecureConfigService` (keytar encrypted storage)

### Configuration

```typescript
// API key (via SecureConfigService)
await secureConfigService.setOAuthCredential('opik', 'api_key', apiKey);

// Custom endpoint (optional)
await secureConfigService.setOAuthCredential('opik', 'endpoint', 'https://custom.opik.com');
```

---

## Integration Checklist

When adding observability to a service:

1. Add `@TrackMetrics` decorator to key methods
2. Add `logService` calls for important operations
3. Add `structuredLogger.error()` for failures
4. Track domain-specific metrics (KG, search, cache, AI)
5. Wrap IPC handlers with `withIPCMetrics`
6. Add Opik tracing for LLM operations
7. Use appropriate log levels (debug for routine, info for significant)
8. Never log PII, passwords, tokens, or large payloads

## Best Practices

- Always pass `RequestContext` to logging calls
- Use `debug` level for routine operations, `info` for significant events
- Keep metric label cardinality low (entity types, not entity IDs)
- Use consistent label names across metrics
- Always end Opik traces (use try-finally)
- Flush Opik traces on shutdown: `await opikService.flush()`
- Disable validation in production for performance

## Resources

- **Logging source**: `src/utils/logging/`
- **Metrics source**: `src/services/MetricsCollectionService.ts`
- **OpikService source**: `src/services/kg/integrations/OpikService.ts`
- **OpikService tests**: `tests/unit/services/OpikService.api.test.ts`
- **Opik docs**: https://www.comet.com/docs/opik/
