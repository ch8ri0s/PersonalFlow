# Handler Test Template Guide

## Overview

The handler test template provides reusable utilities and patterns for quickly scaffolding comprehensive tests for PersonalFlow IPC handlers. It eliminates boilerplate code and ensures consistency across all handler tests.

**Files:**
- `/tests/helpers/handler-test-template.ts` - Main template utilities
- `/tests/unit/handlers/handler-test-template.example.test.ts` - Complete examples

## Quick Start

### Basic Handler Test

```typescript
import { describe, beforeEach, afterEach, vi } from 'vitest';
import { createHandlerTestSuite } from '@tests/helpers/handler-test-template';
import { registerMyHandlers } from '@electron/handlers/migrated/myHandlers';

describe('My Handler Tests', () => {
  const suite = createHandlerTestSuite({
    handlerName: 'myHandlers',
    setupServices: () => ({
      kgEntityService: {
        createEntity: vi.fn(),
        getEntity: vi.fn(),
      },
    }),
    registerHandler: registerMyHandlers,
  });

  beforeEach(async () => {
    await suite.setup();
  });

  afterEach(async () => {
    await suite.teardown();
  });

  // Your tests here
});
```

## Core Utilities

### 1. Test Suite Factory

**`createHandlerTestSuite(config)`** - Creates a complete test suite with automatic setup/teardown

```typescript
const suite = createHandlerTestSuite({
  handlerName: 'aiHandlers',
  setupServices: () => ({
    kgIntelligenceService: {
      generateText: vi.fn(),
      summarize: vi.fn(),
    },
  }),
  registerHandler: registerAIHandlers,
  useDatabase: false, // Set to true if handler needs database
});
```

**Returns:**
- `factory` - Mock IPCHandlerFactory
- `registeredHandlers` - Map of registered handlers
- `mockServices` - Mock Services object
- `database` - TestDatabase instance (if useDatabase: true)
- `setup()` - Setup function for beforeEach
- `teardown()` - Teardown function for afterEach
- `resetMocks()` - Reset all mocks

### 2. Mock Factories

#### Create Mock Services

```typescript
import { createMockServices } from '@tests/helpers/handler-test-template';

const mockServices = createMockServices({
  kgEntityService: {
    createEntity: vi.fn().mockResolvedValue({ success: true, data: {...} }),
  },
});
```

#### Create Mock ServiceResult

```typescript
import { mockSuccessResult, mockErrorResult } from '@tests/helpers/handler-test-template';

// Success result
const success = mockSuccessResult({ id: 'entity-123' });
// { success: true, data: { id: 'entity-123' } }

// Error result
const error = mockErrorResult('Validation failed', 'VALIDATION_ERROR');
// { success: false, error: 'Validation failed', code: 'VALIDATION_ERROR' }
```

### 3. Assertion Helpers

#### Assert Handler Success

```typescript
import { assertHandlerSuccess } from '@tests/helpers/handler-test-template';

await assertHandlerSuccess(
  handler,
  { id: 'entity-123' },
  (data) => {
    expect(data.id).toBe('entity-123');
    expect(data.type).toBe('Contact');
  }
);
```

#### Assert Handler Error

```typescript
import { assertHandlerError } from '@tests/helpers/handler-test-template';

await assertHandlerError(
  handler,
  { id: 'invalid' },
  'Entity not found',
  'NOT_FOUND'
);
```

#### Assert Service Called

```typescript
import { assertServiceCalled } from '@tests/helpers/handler-test-template';

assertServiceCalled(
  mockServices.kgEntityService.createEntity,
  ['Contact', { first_name: 'John' }]
);
```

#### Assert Rate Limiting

```typescript
import { assertRateLimitConfig } from '@tests/helpers/handler-test-template';

assertRateLimitConfig(
  suite.registeredHandlers,
  'entity:create',
  100, // maxRequests
  60000 // windowMs
);
```

### 4. Auto-Generated Test Patterns

#### Registration Tests

```typescript
import { generateRegistrationTests } from '@tests/helpers/handler-test-template';

generateRegistrationTests(suite.registeredHandlers, [
  {
    channel: 'kg:entity:create',
    hasSchema: true,
    maxRequests: 100,
    windowMs: 60000,
  },
  {
    channel: 'kg:entity:get',
    hasSchema: true,
    maxRequests: 500,
    windowMs: 60000,
  },
]);
```

Generates:
- ✓ should register all N handlers
- ✓ should register kg:entity:create handler
- ✓ should register kg:entity:get handler

#### Service Unavailable Tests

```typescript
import { generateServiceUnavailableTests } from '@tests/helpers/handler-test-template';

generateServiceUnavailableTests(
  suite.registeredHandlers,
  suite.mockServices,
  [
    {
      channel: 'kg:entity:create',
      serviceName: 'kgEntityService',
      params: { type: 'Contact', data: {} },
      expectedError: 'Entity service not available',
    },
  ]
);
```

Generates:
- ✓ should handle kg:entity:create when service not available

#### Error Propagation Tests

```typescript
import { generateErrorPropagationTests } from '@tests/helpers/handler-test-template';

generateErrorPropagationTests(
  suite.registeredHandlers,
  suite.mockServices,
  [
    {
      channel: 'kg:entity:create',
      serviceName: 'kgEntityService',
      methodName: 'createEntity',
      params: { type: 'Contact', data: {} },
      mockError: mockErrorResult('Validation failed', 'VALIDATION_ERROR'),
    },
  ]
);
```

Generates:
- ✓ should propagate errors from kgEntityService.createEntity

#### Rate Limit Comparison Tests

```typescript
import { generateRateLimitTests } from '@tests/helpers/handler-test-template';

generateRateLimitTests(suite.registeredHandlers, [
  {
    description: 'should have stricter limits for delete than create',
    stricterChannel: 'kg:entity:delete',
    lesserChannel: 'kg:entity:create',
  },
]);
```

Generates:
- ✓ should have stricter limits for delete than create

## Complete Example

```typescript
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createHandlerTestSuite,
  assertHandlerSuccess,
  assertHandlerError,
  assertServiceCalled,
  generateRegistrationTests,
  generateServiceUnavailableTests,
  generateErrorPropagationTests,
  generateRateLimitTests,
  mockSuccessResult,
  mockErrorResult,
} from '@tests/helpers/handler-test-template';
import { registerEntityHandlers } from '@electron/handlers/migrated/entityHandlers';

describe('Entity IPC Handlers', () => {
  const suite = createHandlerTestSuite({
    handlerName: 'entityHandlers',
    setupServices: () => ({
      kgEntityService: {
        createEntity: vi.fn(),
        getEntity: vi.fn(),
        updateEntity: vi.fn(),
        deleteEntity: vi.fn(),
      },
    }),
    registerHandler: registerEntityHandlers,
  });

  beforeEach(async () => {
    await suite.setup();
  });

  afterEach(async () => {
    await suite.teardown();
  });

  // Auto-generate registration tests
  generateRegistrationTests(suite.registeredHandlers, [
    { channel: 'kg:entity:create', hasSchema: true, maxRequests: 100 },
    { channel: 'kg:entity:get', hasSchema: true, maxRequests: 1000 },
    { channel: 'kg:entity:update', hasSchema: true, maxRequests: 100 },
    { channel: 'kg:entity:delete', hasSchema: true, maxRequests: 50 },
  ]);

  describe('Create Entity', () => {
    it('should create entity successfully', async () => {
      const mockService = suite.mockServices.kgEntityService as any;
      mockService.createEntity.mockResolvedValue(
        mockSuccessResult({ id: 'entity-123', type: 'Contact' })
      );

      const handler = suite.registeredHandlers.get('kg:entity:create');

      await assertHandlerSuccess(
        handler,
        { type: 'Contact', data: { first_name: 'John' } },
        (data) => {
          expect(data.id).toBe('entity-123');
          expect(data.type).toBe('Contact');
        }
      );

      assertServiceCalled(mockService.createEntity, [
        'Contact',
        { first_name: 'John' },
      ]);
    });

    it('should handle validation errors', async () => {
      const mockService = suite.mockServices.kgEntityService as any;
      mockService.createEntity.mockResolvedValue(
        mockErrorResult('Validation failed', 'VALIDATION_ERROR')
      );

      const handler = suite.registeredHandlers.get('kg:entity:create');

      await assertHandlerError(
        handler,
        { type: 'Contact', data: {} },
        'Validation failed',
        'VALIDATION_ERROR'
      );
    });
  });

  // Auto-generate service unavailable tests
  generateServiceUnavailableTests(
    suite.registeredHandlers,
    suite.mockServices,
    [
      {
        channel: 'kg:entity:create',
        serviceName: 'kgEntityService',
        params: { type: 'Contact', data: {} },
      },
      {
        channel: 'kg:entity:get',
        serviceName: 'kgEntityService',
        params: { id: 'entity-123' },
      },
    ]
  );

  // Auto-generate error propagation tests
  generateErrorPropagationTests(
    suite.registeredHandlers,
    suite.mockServices,
    [
      {
        channel: 'kg:entity:create',
        serviceName: 'kgEntityService',
        methodName: 'createEntity',
        params: { type: 'Contact', data: {} },
        mockError: mockErrorResult('Database error', 'DB_ERROR'),
      },
    ]
  );

  // Auto-generate rate limit tests
  generateRateLimitTests(suite.registeredHandlers, [
    {
      description: 'should have strictest limits for delete',
      stricterChannel: 'kg:entity:delete',
      lesserChannel: 'kg:entity:create',
    },
    {
      description: 'should have highest limits for read operations',
      stricterChannel: 'kg:entity:create',
      lesserChannel: 'kg:entity:get',
    },
  ]);
});
```

## Testing Patterns

### Pattern 1: CRUD Handler Tests

For handlers with create/read/update/delete operations:

1. Use `createHandlerTestSuite` with all CRUD services mocked
2. Use `generateRegistrationTests` to verify all handlers registered
3. Test each operation individually with `assertHandlerSuccess`
4. Use `generateServiceUnavailableTests` for all operations
5. Use `generateErrorPropagationTests` for common errors
6. Use `generateRateLimitTests` to verify delete has strictest limits

### Pattern 2: Search Handler Tests

For search/query handlers:

1. Mock search service with various result sets
2. Test empty results, single result, multiple results
3. Test pagination parameters
4. Test filters and constraints
5. Verify semantic search vs. exact search rate limits

### Pattern 3: Workflow Handler Tests

For complex workflow handlers:

1. Mock all dependent services
2. Test successful workflow completion
3. Test partial failures and rollback
4. Test validation at each step
5. Verify transaction handling if applicable

### Pattern 4: Integration Handler Tests

For handlers that orchestrate multiple services:

1. Mock all services with proper sequencing
2. Test happy path with all services available
3. Test failure at each service call point
4. Verify proper error aggregation
5. Test rate limits reflect most expensive operation

## Advanced Usage

### Custom Assertions

Create domain-specific assertions:

```typescript
function assertContactCreated(
  result: ServiceResult<any>,
  expectedName: string
): void {
  expect(result.success).toBe(true);
  expect(result.data.type).toBe('Contact');
  expect(result.data.name).toBe(expectedName);
  expect(result.data.id).toMatch(/^contact-/);
}
```

### Test Data Builders

Use test data builders for complex scenarios:

```typescript
function buildContactData(overrides = {}) {
  return {
    first_name: 'John',
    last_name: 'Doe',
    email: 'john@example.com',
    ...overrides,
  };
}

it('should create contact with complete data', async () => {
  const contactData = buildContactData({ phone: '+1234567890' });
  // ... test with contactData
});
```

### Parameterized Tests

Use `it.each` for testing multiple scenarios:

```typescript
it.each([
  ['Contact', { first_name: 'John' }],
  ['Company', { name: 'Acme Corp' }],
  ['Email', { address: 'test@example.com' }],
])('should create %s entity', async (type, data) => {
  const mockService = suite.mockServices.kgEntityService as any;
  mockService.createEntity.mockResolvedValue(
    mockSuccessResult({ id: `${type.toLowerCase()}-123`, type })
  );

  const handler = suite.registeredHandlers.get('kg:entity:create');
  await assertHandlerSuccess(handler, { type, data }, (result) => {
    expect(result.type).toBe(type);
  });
});
```

## Best Practices

### 1. Always Reset Mocks

```typescript
beforeEach(async () => {
  await suite.setup(); // Automatically resets mocks
});

afterEach(async () => {
  await suite.teardown(); // Cleanup
});
```

### 2. Use Type-Safe Mocks

```typescript
const mockService = suite.mockServices.kgEntityService as any;
mockService.createEntity.mockResolvedValue(mockSuccessResult({...}));
```

### 3. Test Service Unavailable First

Always test that handlers gracefully handle missing services:

```typescript
generateServiceUnavailableTests(
  suite.registeredHandlers,
  suite.mockServices,
  [...]
);
```

### 4. Verify Service Calls

Always verify services were called with correct parameters:

```typescript
assertServiceCalled(mockService.method, [expected, args]);
```

### 5. Use Auto-Generated Tests

Leverage auto-generated test patterns to reduce boilerplate:
- `generateRegistrationTests` - Handler registration
- `generateServiceUnavailableTests` - Service unavailable errors
- `generateErrorPropagationTests` - Error propagation
- `generateRateLimitTests` - Rate limit comparisons

## Migration Guide

### Converting Existing Handler Tests

**Before:**
```typescript
describe('Entity Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    registeredHandlers = new Map();
    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      // ... more boilerplate
    } as any;

    mockServices = {
      kgEntityService: {
        createEntity: vi.fn(),
      },
    } as any;

    registerEntityHandlers(factory, mockServices);
  });

  it('should create entity', async () => {
    // test implementation
  });
});
```

**After:**
```typescript
describe('Entity Handlers', () => {
  const suite = createHandlerTestSuite({
    handlerName: 'entityHandlers',
    setupServices: () => ({
      kgEntityService: { createEntity: vi.fn() },
    }),
    registerHandler: registerEntityHandlers,
  });

  beforeEach(async () => {
    await suite.setup();
  });

  afterEach(async () => {
    await suite.teardown();
  });

  it('should create entity', async () => {
    // test implementation using suite.mockServices
  });
});
```

## Coverage Checklist

For each handler, ensure you test:

- [ ] Handler registration (use `generateRegistrationTests`)
- [ ] Rate limit configuration
- [ ] Schema validation (if applicable)
- [ ] Successful operation
- [ ] Service unavailable errors (use `generateServiceUnavailableTests`)
- [ ] Service error propagation (use `generateErrorPropagationTests`)
- [ ] Invalid input handling
- [ ] Edge cases (empty data, null values, etc.)
- [ ] Service method calls with correct parameters
- [ ] Rate limit comparisons (use `generateRateLimitTests`)

## Troubleshooting

### Tests Fail with "Service not available"

Ensure service is properly mocked in `setupServices`:

```typescript
setupServices: () => ({
  kgEntityService: {
    createEntity: vi.fn(), // Must mock all methods used by handler
  },
}),
```

### Mock Function Not Called

Verify handler actually calls the service:

```typescript
// Debug: Check if service is called
console.log(mockService.createEntity.mock.calls);
```

### Database Tests Fail

For database-dependent tests, set `useDatabase: true` and use the actual database instance:

```typescript
const suite = createHandlerTestSuite({
  useDatabase: true,
  databaseConfig: { mode: 'memory' },
  // ...
});

// Access database in tests
const db = suite.database?.instance;
```

## Additional Resources

- **Example Tests**: `/tests/unit/handlers/handler-test-template.example.test.ts`
- **Template Source**: `/tests/helpers/handler-test-template.ts`
- **Existing Handler Tests**: `/tests/unit/handlers/entityHandlers.test.ts`
- **Test Database Utilities**: `/tests/helpers/test-database.ts`
