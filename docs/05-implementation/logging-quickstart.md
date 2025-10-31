# Structured Logging - Quick Start Guide

## Overview

PersonalFlow uses a comprehensive structured logging system with correlation IDs, performance tracking, and type-safe schemas.

## Basic Usage

### 1. Import the Logger

```typescript
import { logService } from '@/utils/logging';
import { RequestContext } from '@/types/RequestContext';
```

### 2. Log Service Operations

```typescript
async function createEntity(data: any, context: RequestContext) {
  logService.info('Creating entity', context, {
    service: 'EntityService',
    operation: 'createEntity',
    entityType: data.type,
    metadata: { dataSize: JSON.stringify(data).length }
  });

  // ... implementation

  logService.debug('Entity created successfully', context, {
    service: 'EntityService',
    operation: 'createEntity',
    entityId: entity.id,
    performance: { duration: 25.5 }
  });
}
```

### 3. Use Method Decorator (Recommended)

```typescript
import { LogMethod } from '@/utils/logging';

class EntityService {
  @LogMethod({
    service: 'EntityService',
    trackPerformance: true,
    logResult: true
  })
  async createEntity(data: any, context: RequestContext) {
    // Method automatically logged with performance tracking
    const entity = await this.repository.create(data);
    return { success: true, data: entity };
  }
}
```

### 4. Log Errors

```typescript
import { structuredLogger } from '@/utils/logging';

try {
  await riskyOperation();
} catch (error) {
  structuredLogger.error('Operation failed', context, {
    error: error as Error,
    service: 'MyService',
    operation: 'riskyOperation',
    context: {
      attemptCount: 3,
      resourceId: 'res-123'
    }
  });

  throw error; // Re-throw if needed
}
```

## Log Types

### Service Logs
```typescript
logService.info('Message', context, {
  service: 'ServiceName',
  operation: 'operationName',
  entityId: 'optional',
  metadata: { custom: 'data' }
});
```

### IPC Logs
```typescript
import { logIPC } from '@/utils/logging';

logIPC.request('IPC request', context, {
  channel: 'entity:create',
  params: { type: 'Contact' }
});

logIPC.response('IPC response', context, {
  channel: 'entity:create',
  result: { success: true },
  performance: { duration: 15.2 }
});
```

### Database Logs
```typescript
import { logDatabase } from '@/utils/logging';

logDatabase.query('Query executed', context, {
  table: 'entities',
  sql: 'SELECT * FROM entities WHERE id = ?',
  params: ['ent-123'],
  rowCount: 1,
  cacheHit: true
});
```

### Security Logs
```typescript
structuredLogger.security('warn', 'Rate limit exceeded', context, {
  event: 'rate_limit_exceeded',
  resource: 'entity:create',
  allowed: false,
  reason: 'Too many requests'
});
```

### Metrics
```typescript
structuredLogger.metric('Cache hit rate', context, {
  metric: 'cache.hit_rate',
  value: 0.85,
  unit: 'percentage',
  tags: { service: 'EntityService' }
});
```

## Performance Tracking

### Manual Tracking
```typescript
import { structuredLogger } from '@/utils/logging';

const operationId = `createEntity.${context.requestId}`;
structuredLogger.startPerformanceTracking(operationId);

try {
  const result = await expensiveOperation();

  const performance = structuredLogger.endPerformanceTracking(operationId);
  // { duration: 125.5, startTime: 123456, endTime: 123581.5 }

  logService.info('Operation completed', context, {
    service: 'MyService',
    operation: 'expensiveOperation',
    performance
  });

  return result;
} catch (error) {
  structuredLogger.endPerformanceTracking(operationId); // Cleanup
  throw error;
}
```

### With Helper
```typescript
import { withPerformanceTracking } from '@/utils/logging';

const { result, performance } = await withPerformanceTracking(
  'createEntity',
  context,
  async () => await createEntityImpl()
);

console.log(`Took ${performance.duration}ms`);
```

## Integration Patterns

### Option 1: LoggingServiceMixin (Recommended)

```typescript
import { LoggingServiceMixin } from '@/services/LoggingServiceMixin';

class MyService extends BaseService {
  private logging = new LoggingServiceMixin(this.serviceName);

  async createEntity(data: any, context: RequestContext) {
    return this.logging.executeWithLogging(
      'createEntity',
      context,
      async () => {
        const entity = await this.repository.create(data);
        return { success: true, data: entity };
      },
      {
        metadata: { entityType: data.type }
      }
    );
  }
}
```

### Option 2: Method Decorator

```typescript
import { LogMethod } from '@/utils/logging';

class MyService {
  @LogMethod({
    service: 'MyService',
    trackPerformance: true,
    logParams: true, // Log parameters
    logResult: true // Log result
  })
  async createEntity(data: any, context: RequestContext) {
    // Automatically logged
    return { success: true, data: entity };
  }
}
```

### Option 3: IPC Handler Wrapper

```typescript
import { withIPCLogging } from '@/utils/logging';

const handler = withIPCLogging(
  'entity:create',
  async (params, event, context) => {
    // Request, response, and performance automatically logged
    return { success: true, data: result };
  }
);

ipcMain.handle('entity:create', handler);
```

## Configuration

### Update at Runtime

```typescript
import { structuredLogger } from '@/utils/logging';

// Production: disable validation for performance
structuredLogger.updateConfig({
  minLevel: 'info',
  enableValidation: false,
  enablePerformanceTracking: true
});

// Development: enable everything
structuredLogger.updateConfig({
  minLevel: 'debug',
  enableValidation: true,
  enablePerformanceTracking: true
});
```

### Get Current Config

```typescript
const config = structuredLogger.getConfig();
console.log(config.minLevel); // 'info'
```

## Log Levels

Use appropriate log levels:

- **`fatal`**: System unusable (crashes)
- **`error`**: Error conditions (failed operations)
- **`warn`**: Warning conditions (deprecated API, poor performance)
- **`info`**: Informational messages (significant events)
- **`debug`**: Debug-level messages (detailed info)
- **`trace`**: Trace-level messages (very detailed)

```typescript
logService.error('Critical failure', context, { ... });
logService.warn('Deprecated API used', context, { ... });
logService.info('User logged in', context, { ... });
logService.debug('Processing item 5/10', context, { ... });
```

## Best Practices

### 1. Always Pass RequestContext

```typescript
// ✅ Good
async function operation(data: any, context: RequestContext) {
  logService.info('Starting', context, { ... });
}

// ❌ Bad - No context
async function operation(data: any) {
  logService.info('Starting', undefined, { ... }); // Won't work
}
```

### 2. Include Meaningful Metadata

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
    processingTime: 25.5
  }
});

// ❌ Bad - No useful info
logService.info('Entity created', context, {
  service: 'EntityService',
  operation: 'createEntity'
});
```

### 3. Track Performance for Important Operations

```typescript
// ✅ Good
@LogMethod({ service: 'EntityService', trackPerformance: true })
async expensiveOperation(context: RequestContext) {
  // Automatically tracked
}

// ✅ Also good
const operationId = `op.${context.requestId}`;
structuredLogger.startPerformanceTracking(operationId);
const result = await operation();
const perf = structuredLogger.endPerformanceTracking(operationId);
```

### 4. Log at Appropriate Levels

```typescript
// ✅ Good - Use debug for routine operations
logService.debug('Processing item', context, { ... });

// ❌ Bad - Don't spam info logs
logService.info('Processing item 1 of 1000', context, { ... });
```

## Migration from console.log

### Before

```typescript
console.log('Creating entity:', entityId);
console.error('Failed to create entity:', error);
```

### After

```typescript
logService.debug('Creating entity', context, {
  service: 'EntityService',
  operation: 'createEntity',
  entityId
});

structuredLogger.error('Failed to create entity', context, {
  error,
  service: 'EntityService',
  operation: 'createEntity',
  context: { entityId }
});
```

## Troubleshooting

### Logs Not Appearing

1. Check log level:
   ```typescript
   structuredLogger.updateConfig({ minLevel: 'debug' });
   ```

2. Verify context is passed:
   ```typescript
   // Ensure context parameter exists
   async function operation(data: any, context: RequestContext)
   ```

3. Check validation errors (development only):
   ```typescript
   structuredLogger.updateConfig({ enableValidation: true });
   ```

### Performance Issues

1. Disable validation in production:
   ```typescript
   structuredLogger.updateConfig({ enableValidation: false });
   ```

2. Use appropriate log levels (don't use debug in production)

3. Avoid logging in tight loops

## Log Output Location

- **Development**: `.logs/main.log` in project root
- **Production**: `~/Library/Logs/PersonalFlow CRM/main.log`
- **Rotation**: Automatic at 10MB
- **Format**: `[YYYY-MM-DD HH:MM:SS.MS] [LEVEL] {message} {json}`

## Complete Example

```typescript
import { LogMethod, logService, structuredLogger } from '@/utils/logging';
import { RequestContext } from '@/types/RequestContext';
import { BaseService } from '@/services/BaseService';

class ContactService extends BaseService {
  @LogMethod({
    service: 'ContactService',
    trackPerformance: true,
    logResult: true
  })
  async createContact(
    data: ContactData,
    context: RequestContext
  ): Promise<ServiceResult<Contact>> {
    try {
      // Validate data
      const validated = this.validateContactData(data);

      // Create contact
      const contact = await this.repository.create(validated);

      // Log success
      logService.info('Contact created successfully', context, {
        service: 'ContactService',
        operation: 'createContact',
        entityId: contact.id,
        entityType: 'Contact',
        metadata: {
          hasEmail: !!contact.email,
          hasPhone: !!contact.phone,
          source: data.source
        }
      });

      return { success: true, data: contact };
    } catch (error) {
      // Log error with full context
      structuredLogger.error('Failed to create contact', context, {
        error: error as Error,
        service: 'ContactService',
        operation: 'createContact',
        context: {
          firstName: data.firstName,
          lastName: data.lastName,
          source: data.source
        }
      });

      return {
        success: false,
        error: 'Failed to create contact'
      };
    }
  }
}
```

## Resources

- **Full Documentation**: `/src/utils/logging/README.md`
- **Test Examples**: `/tests/unit/utils/logging/StructuredLogger.test.ts`
- **Implementation Summary**: `/LOGGING_IMPLEMENTATION_SUMMARY.md`
- **Architecture Review**: `/ARCHITECTURE_REVIEW_RECOMMENDATIONS.md § 1.1`

## Support

For questions or issues:
1. Check the full documentation in `/src/utils/logging/README.md`
2. Review test examples for usage patterns
3. See implementation summary for architecture details
