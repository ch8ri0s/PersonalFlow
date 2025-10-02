# Request Context Implementation Guide

## Overview

Request Context provides distributed tracing and enhanced error debugging across the entire application stack:
- IPC Handler → Service → Repository → Database

## Architecture

```
┌─────────────────┐
│  IPC Handler    │  Creates RequestContext
│                 │  requestId: req_abc123_xyz
└────────┬────────┘
         │ Pass context
         ▼
┌─────────────────┐
│  Service Layer  │  Uses context for:
│  (EntityService)│  - Error handling
│                 │  - Retry logic
└────────┬────────┘  - Performance tracking
         │
         ▼
┌─────────────────┐
│  Repository     │  Database operations
│                 │  with retry + context
└─────────────────┘
```

## Key Components

### 1. RequestContext Type
```typescript
interface RequestContext {
  requestId: string;        // req_<timestamp>_<uuid>
  userId?: string;          // Optional user identifier
  source: string;           // e.g., 'ipc:entity:create'
  timestamp: string;        // ISO 8601
  parentRequestId?: string; // For nested operations
  correlationId?: string;   // Tracks related requests
  metadata?: Record<string, any>;
}
```

### 2. Error Context
```typescript
interface ErrorContext {
  requestContext: RequestContext;
  operation: string;
  service: string;
  error: Error;
  context?: Record<string, any>;
  operationStack?: string[];
}
```

## Usage Examples

### Example 1: IPC Handler with RequestContext

The `IPCHandlerFactory` automatically creates RequestContext for all handlers:

```typescript
import { IPCHandlerFactory } from '../handlers/ipcHandlerFactory';
import { entityService } from '../services';

const factory = new IPCHandlerFactory();

factory.register({
  channel: 'entity:create',
  handler: async (params, event, context) => {
    // context is automatically created by the factory
    // context.requestId, context.correlationId are available

    return entityService.createEntity(
      params.type,
      params.data,
      context  // Pass to service
    );
  }
});
```

### Example 2: Service Method with RequestContext

```typescript
import { DatabaseService } from './BaseService';
import { RequestContext } from '../types/RequestContext';
import { ServiceResult } from '../types/services';

export class EntityService extends DatabaseService {
  /**
   * Create entity with request context
   */
  async createEntity(
    type: string,
    data: any,
    context?: RequestContext
  ): Promise<ServiceResult<Entity>> {
    // Create default context if not provided
    const reqContext = context || this.createDefaultContext('createEntity');

    // Use withRetryAndContext for automatic retry + error handling
    return this.withRetryAndContext(
      async () => {
        // Your business logic here
        const entity = {
          id: generateId(),
          type,
          properties: data,
          created_at: new Date()
        };

        // Database operation with retry
        await this.executeStatementWithRetry(
          'INSERT INTO entities (id, type, properties, created_at) VALUES (?, ?, ?, ?)',
          [entity.id, entity.type, JSON.stringify(entity.properties), entity.created_at],
          reqContext
        );

        return entity;
      },
      'createEntity',
      reqContext
    );
  }
}
```

### Example 3: Manual Error Handling

```typescript
async createEntityManual(
  type: string,
  data: any,
  context?: RequestContext
): Promise<ServiceResult<Entity>> {
  const reqContext = context || this.createDefaultContext('createEntity');

  try {
    // Your operation
    const entity = await this.performCreate(type, data);

    return {
      success: true,
      data: entity,
      error: null,
      metadata: {
        requestId: reqContext.requestId
      }
    };
  } catch (error) {
    // Use handleError for consistent error formatting
    return this.handleError(
      error as Error,
      'createEntity',
      reqContext,
      { type, dataKeys: Object.keys(data) }
    );
  }
}
```

### Example 4: Nested Operations (Child Context)

```typescript
import { createChildContext } from '../utils/requestContext';

async createContactWithRelations(
  contactData: any,
  context?: RequestContext
): Promise<ServiceResult<Contact>> {
  const reqContext = context || this.createDefaultContext('createContactWithRelations');

  return this.withRetryAndContext(
    async () => {
      // Create contact
      const contact = await this.createEntity('Contact', contactData, reqContext);

      // Create child context for nested operations
      const emailContext = createChildContext(reqContext, 'createEmail');

      // Create related entities with child context
      if (contactData.email) {
        await this.createEntity('Email',
          { address: contactData.email },
          emailContext  // Child context has parentRequestId set
        );
      }

      return contact;
    },
    'createContactWithRelations',
    reqContext
  );
}
```

### Example 5: Database Operations with Retry

```typescript
// The DatabaseService base class provides these methods:

// Query with retry
const entities = await this.executeQueryWithRetry<Entity>(
  'SELECT * FROM entities WHERE type = ?',
  ['Contact'],
  context
);

// Single query with retry
const entity = await this.executeQuerySingleWithRetry<Entity>(
  'SELECT * FROM entities WHERE id = ?',
  [entityId],
  context
);

// Statement (INSERT/UPDATE/DELETE) with retry
const result = await this.executeStatementWithRetry(
  'UPDATE entities SET properties = ? WHERE id = ?',
  [JSON.stringify(newData), entityId],
  context
);
```

## Retry Logic

### Automatic Retry for Database Conflicts

The retry logic automatically handles:
- `SQLITE_BUSY` - Database is locked
- `SQLITE_LOCKED` - Table is locked
- `SQLITE_BUSY_SNAPSHOT` - Snapshot conflict
- `SQLITE_BUSY_RECOVERY` - Recovery in progress

### Retry Presets

```typescript
import { RETRY_PRESETS } from '../utils/retry';

// Fast retry (3 attempts, 50ms initial delay)
await withRetry(operation, context, RETRY_PRESETS.FAST);

// Standard retry (3 attempts, 100ms initial delay)
await withRetry(operation, context, RETRY_PRESETS.STANDARD);

// Aggressive retry (5 attempts, 200ms initial delay)
await withRetry(operation, context, RETRY_PRESETS.AGGRESSIVE);
```

### Custom Retry Configuration

```typescript
await withRetry(
  operation,
  context,
  {
    maxAttempts: 5,
    initialDelay: 150,
    backoffMultiplier: 2,
    maxDelay: 10000,
    retryableErrors: ['SQLITE_BUSY', 'SQLITE_LOCKED']
  }
);
```

## Error Logging

All errors logged with RequestContext include:

```
[req_abc123_xyz] EntityService.createEntity failed: Entity validation failed |
(stack: createEntity → validateEntity → checkSchema) |
context: {"type":"Contact","dataKeys":["first_name","last_name"]} |
userId: user_123
```

This makes debugging much easier:
- **requestId**: Track request through entire lifecycle
- **correlationId**: Group related requests
- **operationStack**: See call chain leading to error
- **context**: Additional debugging data

## Benefits

### 1. Distributed Tracing
- Track request from IPC → Service → Database
- Correlate logs across different components
- Debug production issues with requestId

### 2. Enhanced Error Context
- Know exactly where error occurred
- See full operation stack
- Additional debugging metadata

### 3. Automatic Retry
- Handle database lock conflicts automatically
- Exponential backoff prevents thundering herd
- Configurable retry behavior

### 4. Performance Monitoring
- Track request duration
- Identify slow operations
- Optimize bottlenecks

## Migration Path

### Phase 1: Optional Context (Current)
Services accept optional `context?: RequestContext`:
- Existing code continues working (context defaults to auto-generated)
- New code can pass context explicitly

### Phase 2: Required Context (Future)
Make context required:
```typescript
async createEntity(
  type: string,
  data: any,
  context: RequestContext  // Required
): Promise<ServiceResult<Entity>>
```

### Phase 3: Context Everywhere
- All IPC handlers pass context
- All services require context
- All database operations tracked
- Full distributed tracing

## Testing

```typescript
import { createRequestContext } from '../utils/requestContext';
import { RETRY_PRESETS } from '../utils/retry';

describe('EntityService', () => {
  it('should create entity with request context', async () => {
    const context = createRequestContext('test:create', 'test-user');

    const result = await entityService.createEntity(
      'Contact',
      { first_name: 'John' },
      context
    );

    expect(result.success).toBe(true);
    expect(result.metadata?.requestId).toBe(context.requestId);
  });

  it('should retry on SQLITE_BUSY error', async () => {
    const context = createRequestContext('test:retry');
    let attempts = 0;

    // Mock database to fail twice, then succeed
    vi.spyOn(db, 'prepare').mockImplementation(() => {
      attempts++;
      if (attempts < 3) {
        const error: any = new Error('database is locked');
        error.code = 'SQLITE_BUSY';
        throw error;
      }
      return mockStatement;
    });

    const result = await entityService.createEntity(
      'Contact',
      { first_name: 'John' },
      context
    );

    expect(attempts).toBe(3); // Failed twice, succeeded on third
    expect(result.success).toBe(true);
  });
});
```

## Best Practices

1. **Always pass context from IPC handlers**
   ```typescript
   factory.register({
     handler: async (params, event, context) => {
       return service.operation(params, context);
     }
   });
   ```

2. **Use withRetryAndContext for operations**
   ```typescript
   return this.withRetryAndContext(
     async () => { /* operation */ },
     'operationName',
     context
   );
   ```

3. **Create child contexts for nested operations**
   ```typescript
   const childContext = createChildContext(context, 'childOperation');
   await service.childOperation(data, childContext);
   ```

4. **Include debugging metadata in errors**
   ```typescript
   return this.handleError(
     error,
     'operation',
     context,
     { entityType, recordCount, duration }
   );
   ```

5. **Use appropriate retry presets**
   - Fast: Quick UI operations
   - Standard: Normal operations
   - Aggressive: Critical operations

## Summary

Request Context provides:
- ✅ Distributed tracing with request IDs
- ✅ Enhanced error debugging with context
- ✅ Automatic retry for database conflicts
- ✅ Performance monitoring
- ✅ Minimal code changes (optional parameter)
- ✅ Production-ready error logging
