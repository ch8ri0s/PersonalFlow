### # Structured Logging System

Comprehensive logging infrastructure with structured context, performance tracking, and log aggregation for PersonalFlow CRM.

## Features

- ✅ **Structured Logging**: Type-safe log entries with Zod validation
- ✅ **Correlation IDs**: Track requests across service boundaries
- ✅ **Performance Tracking**: Automatic duration measurement
- ✅ **Multiple Log Types**: Service, IPC, Database, Error, Security, Metrics
- ✅ **Middleware & Decorators**: Easy integration with services
- ✅ **Flexible Configuration**: Adjustable log levels and validation

## Quick Start

### 1. Basic Service Logging

```typescript
import { logService } from '@/utils/logging';
import { RequestContext } from '@/types/RequestContext';

async function createEntity(data: any, context: RequestContext) {
  logService.info('Creating entity', context, {
    service: 'EntityService',
    operation: 'createEntity',
    entityType: data.type,
    metadata: { dataSize: JSON.stringify(data).length },
  });

  // ... implementation
}
```

### 2. Using LoggingServiceMixin

```typescript
import { BaseService } from '@/services/BaseService';
import { LoggingServiceMixin } from '@/services/LoggingServiceMixin';

class MyService extends BaseService {
  private logging = new LoggingServiceMixin(this.serviceName);

  async createEntity(data: any, context: RequestContext) {
    return this.logging.executeWithLogging(
      'createEntity',
      context,
      async () => {
        // Your implementation returns ServiceResult<T>
        const entity = await this.db.insert('entities', data);
        return { success: true, data: entity };
      },
      {
        metadata: { entityType: data.type },
      }
    );
  }
}
```

### 3. Method Decorator

```typescript
import { LogMethod } from '@/utils/logging';

class EntityService {
  @LogMethod({
    service: 'EntityService',
    trackPerformance: true,
    logResult: true,
  })
  async createEntity(data: any, context: RequestContext) {
    // Automatically logged with performance tracking
    return { success: true, data: entity };
  }
}
```

### 4. IPC Handler Logging

```typescript
import { withIPCLogging } from '@/utils/logging';

// Wrap handler with automatic logging
const handler = withIPCLogging(
  'entity:create',
  async (params, event, context) => {
    // Handler implementation
    return { success: true, data: result };
  }
);

ipcMain.handle('entity:create', handler);
```

### 5. Database Operation Logging

```typescript
import { withDatabaseLogging } from '@/utils/logging';

async function queryEntities(context: RequestContext) {
  return withDatabaseLogging(
    'query',
    context,
    {
      table: 'entities',
      sql: 'SELECT * FROM entities WHERE type = ?',
      params: ['Contact'],
    },
    async () => {
      return db.prepare('SELECT * FROM entities WHERE type = ?').all('Contact');
    }
  );
}
```

## Log Types

### Service Logs

```typescript
structuredLogger.service('info', 'Operation completed', context, {
  service: 'EntityService',
  operation: 'createEntity',
  entityId: 'ent-123',
  entityType: 'Contact',
  performance: { duration: 25.5 },
  metadata: { batch: true },
});
```

### IPC Logs

```typescript
structuredLogger.ipc('debug', 'IPC request received', context, {
  channel: 'entity:create',
  direction: 'request',
  params: { type: 'Contact' },
  performance: { duration: 15.2 },
});
```

### Database Logs

```typescript
structuredLogger.database('debug', 'Query executed', context, {
  operation: 'query',
  table: 'entities',
  sql: 'SELECT * FROM entities WHERE id = ?',
  params: ['ent-123'],
  rowCount: 1,
  performance: { duration: 2.3 },
  cacheHit: true,
});
```

### Error Logs

```typescript
structuredLogger.error('Operation failed', context, {
  error: new Error('Entity not found'),
  service: 'EntityService',
  operation: 'getEntity',
  operationStack: ['getEntity', 'validateEntity'],
  recovery: {
    attempted: true,
    successful: false,
    strategy: 'retry',
  },
  context: { entityId: 'ent-123' },
});
```

### Security Logs

```typescript
structuredLogger.security('warn', 'Rate limit exceeded', context, {
  event: 'rate_limit_exceeded',
  resource: 'entity:create',
  action: 'create',
  allowed: false,
  reason: 'Too many requests',
  ipAddress: '192.168.1.1',
});
```

### Metric Logs

```typescript
structuredLogger.metric('Cache hit rate', context, {
  metric: 'cache.hit_rate',
  value: 0.85,
  unit: 'percentage',
  tags: { service: 'EntityService', cache: 'LRU' },
  aggregation: 'gauge',
});
```

## Performance Tracking

### Automatic Tracking

```typescript
// Start tracking
structuredLogger.startPerformanceTracking('operation-id');

// ... do work ...

// End and get metrics
const metrics = structuredLogger.endPerformanceTracking('operation-id');
// { duration: 25.5, startTime: 123456, endTime: 123481.5 }
```

### With Helper Function

```typescript
import { withPerformanceTracking } from '@/utils/logging';

const { result, performance } = await withPerformanceTracking(
  'createEntity',
  context,
  async () => {
    return await createEntityImpl();
  }
);

console.log(`Operation took ${performance.duration}ms`);
```

## Future Enhancements

### Log Aggregation (Planned)

A dedicated `LogAggregationService` is planned for future releases to provide:

- SQLite-based log storage with advanced querying
- Log statistics and analytics
- Configurable retention policies
- Export capabilities
- Automated cleanup

For now, logs are written to files via `electron-log` with automatic rotation.

## Integration with Existing Services

### Option 1: Composition

```typescript
class EntityService extends BaseService {
  private logging = new LoggingServiceMixin(this.serviceName);

  async createEntity(data: any, context: RequestContext) {
    return this.logging.executeWithLogging(
      'createEntity',
      context,
      async () => {
        // Implementation
      }
    );
  }
}
```

### Option 2: Direct Usage

```typescript
class EntityService extends BaseService {
  async createEntity(data: any, context: RequestContext) {
    const operationId = `EntityService.createEntity.${context.requestId}`;

    structuredLogger.startPerformanceTracking(operationId);

    try {
      const entity = await this.db.insert('entities', data);

      const performance = structuredLogger.endPerformanceTracking(operationId);

      logService.info('Entity created', context, {
        service: 'EntityService',
        operation: 'createEntity',
        entityId: entity.id,
        performance,
      });

      return { success: true, data: entity };
    } catch (error) {
      structuredLogger.endPerformanceTracking(operationId);

      structuredLogger.error('Failed to create entity', context, {
        error,
        service: 'EntityService',
        operation: 'createEntity',
      });

      throw error;
    }
  }
}
```

## Configuration

### Update Logger Config

```typescript
import { structuredLogger } from '@/utils/logging';

structuredLogger.updateConfig({
  minLevel: 'info',
  enablePerformanceTracking: true,
  enableValidation: false, // Disable in production for performance
});
```

### Get Current Config

```typescript
const config = structuredLogger.getConfig();
console.log(config);
// {
//   appName: 'PersonalFlow',
//   appVersion: '1.0.0',
//   environment: 'production',
//   minLevel: 'info',
//   enablePerformanceTracking: true,
//   enableValidation: false
// }
```

## Best Practices

### 1. Always Pass RequestContext

```typescript
// ✅ Good
async function createEntity(data: any, context: RequestContext) {
  logService.info('Creating entity', context, { ... });
}

// ❌ Bad - No context
async function createEntity(data: any) {
  logService.info('Creating entity', undefined, { ... }); // Won't work
}
```

### 2. Use Appropriate Log Levels

- `fatal`: System unusable (crashes, critical failures)
- `error`: Error conditions (failed operations, exceptions)
- `warn`: Warning conditions (deprecated API, poor performance)
- `info`: Informational messages (significant events)
- `debug`: Debug-level messages (detailed info)
- `trace`: Trace-level messages (very detailed)

### 3. Include Meaningful Metadata

```typescript
// ✅ Good
logService.info('Entity created', context, {
  service: 'EntityService',
  operation: 'createEntity',
  entityId: entity.id,
  entityType: entity.type,
  metadata: {
    source: 'import',
    batchId: 'batch-123',
    processingTime: 25.5,
  },
});

// ❌ Bad - No context
logService.info('Entity created', context, {
  service: 'EntityService',
  operation: 'createEntity',
});
```

### 4. Log Errors Properly

```typescript
// ✅ Good
try {
  await operation();
} catch (error) {
  structuredLogger.error('Operation failed', context, {
    error,
    service: 'MyService',
    operation: 'doOperation',
    context: { attemptedAction: 'create', resourceId: 'res-123' },
  });
  throw error; // Re-throw for caller
}

// ❌ Bad
try {
  await operation();
} catch (error) {
  console.error('Error:', error); // Unstructured
}
```

### 5. Track Performance for Important Operations

```typescript
// ✅ Good
const operationId = `${service}.${operation}.${context.requestId}`;
structuredLogger.startPerformanceTracking(operationId);

try {
  const result = await expensiveOperation();
  const performance = structuredLogger.endPerformanceTracking(operationId);

  logService.info('Operation completed', context, {
    service,
    operation,
    performance,
  });

  return result;
} catch (error) {
  structuredLogger.endPerformanceTracking(operationId); // Clean up
  throw error;
}
```

## Troubleshooting

### Logs Not Appearing

1. Check log level configuration
2. Verify RequestContext is passed correctly
3. Check if validation is failing (disable in production)

### Performance Issues

1. Disable validation in production: `enableValidation: false`
2. Increase buffer size for log aggregation
3. Use batch logging for bulk operations

### High Memory Usage

1. Reduce log retention periods
2. Lower `maxLogEntries` limit
3. Run cleanup more frequently
4. Disable debug/trace logs in production

## Migration Guide

### From console.log

```typescript
// Before
console.log('Creating entity', data);

// After
logService.debug('Creating entity', context, {
  service: 'EntityService',
  operation: 'createEntity',
  metadata: { entityType: data.type },
});
```

### From electron-log

```typescript
// Before
logger.info('Entity created:', entity.id);

// After
logService.info('Entity created', context, {
  service: 'EntityService',
  operation: 'createEntity',
  entityId: entity.id,
});
```

### From Custom Logging

```typescript
// Before
this.log('INFO', 'Operation completed', { duration: 25 });

// After
logService.info('Operation completed', context, {
  service: this.serviceName,
  operation: 'doOperation',
  performance: { duration: 25 },
});
```

## Architecture

```
┌─────────────────────────────────────────────────────┐
│  Application Layer                                  │
│  ├─ Services (EntityService, SearchService, ...)   │
│  ├─ IPC Handlers                                    │
│  └─ Repositories                                    │
└────────────────┬────────────────────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────────────────────┐
│  Logging Layer                                      │
│  ├─ StructuredLogger (schemas, validation)         │
│  ├─ LoggingMiddleware (decorators, wrappers)       │
│  └─ LoggingServiceMixin (service integration)      │
└────────────────┬────────────────────────────────────┘
                 │
                 ├──────────────┬─────────────────────┐
                 ▼              ▼                     ▼
┌──────────────────┐  ┌──────────────────┐  ┌────────────────┐
│  electron-log    │  │ LogAggregation   │  │  External      │
│  (File Output)   │  │ Service          │  │  (Future: ELK, │
│                  │  │ (SQLite Storage) │  │   Grafana)     │
└──────────────────┘  └──────────────────┘  └────────────────┘
```

## Performance Impact

- **Minimal overhead**: < 1ms per log entry with validation disabled
- **Buffered writes**: Log aggregation uses batch inserts
- **Async operations**: Non-blocking log writes
- **Automatic cleanup**: Prevents unbounded growth

## Future Enhancements

- [ ] OpenTelemetry integration
- [ ] Real-time log streaming
- [ ] Grafana dashboard integration
- [ ] ELK stack support
- [ ] Sentry integration for errors
- [ ] Log sampling for high-volume scenarios
- [ ] Distributed tracing visualization

## License

MIT
