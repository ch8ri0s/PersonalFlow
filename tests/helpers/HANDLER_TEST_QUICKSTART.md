# Handler Test Template - Quick Start

## 30-Second Setup

```typescript
import { describe, beforeEach, afterEach } from 'vitest';
import { createHandlerTestSuite, generateRegistrationTests } from '@tests/helpers/handler-test-template';
import { registerMyHandlers } from '@electron/handlers/migrated/myHandlers';

describe('My Handler Tests', () => {
  const suite = createHandlerTestSuite({
    handlerName: 'myHandlers',
    setupServices: () => ({
      kgMyService: {
        doSomething: vi.fn(),
      },
    }),
    registerHandler: registerMyHandlers,
  });

  beforeEach(async () => await suite.setup());
  afterEach(async () => await suite.teardown());

  // Auto-generate registration tests
  generateRegistrationTests(suite.registeredHandlers, [
    { channel: 'my:action', hasSchema: true, maxRequests: 100 },
  ]);

  // Your tests here...
});
```

## Common Patterns

### 1. Test Handler Success

```typescript
import { assertHandlerSuccess, mockSuccessResult } from '@tests/helpers/handler-test-template';

it('should do something', async () => {
  // Setup mock
  const mockService = suite.mockServices.kgMyService as any;
  mockService.doSomething.mockResolvedValue(
    mockSuccessResult({ id: 'result-123' })
  );

  // Get handler
  const handler = suite.registeredHandlers.get('my:action');

  // Test and assert
  await assertHandlerSuccess(handler, { param: 'value' }, (data) => {
    expect(data.id).toBe('result-123');
  });
});
```

### 2. Test Handler Error

```typescript
import { assertHandlerError, mockErrorResult } from '@tests/helpers/handler-test-template';

it('should handle errors', async () => {
  // Setup mock
  const mockService = suite.mockServices.kgMyService as any;
  mockService.doSomething.mockResolvedValue(
    mockErrorResult('Something failed', 'ERROR_CODE')
  );

  // Get handler
  const handler = suite.registeredHandlers.get('my:action');

  // Test and assert
  await assertHandlerError(
    handler,
    { param: 'value' },
    'Something failed',
    'ERROR_CODE'
  );
});
```

### 3. Auto-Generate Standard Tests

```typescript
import {
  generateRegistrationTests,
  generateServiceUnavailableTests,
  generateErrorPropagationTests,
  generateRateLimitTests,
} from '@tests/helpers/handler-test-template';

// Registration tests
generateRegistrationTests(suite.registeredHandlers, [
  { channel: 'my:action', hasSchema: true, maxRequests: 100 },
]);

// Service unavailable tests
generateServiceUnavailableTests(
  suite.registeredHandlers,
  suite.mockServices,
  [
    {
      channel: 'my:action',
      serviceName: 'kgMyService',
      params: { param: 'value' },
    },
  ]
);

// Error propagation tests
generateErrorPropagationTests(
  suite.registeredHandlers,
  suite.mockServices,
  [
    {
      channel: 'my:action',
      serviceName: 'kgMyService',
      methodName: 'doSomething',
      params: { param: 'value' },
      mockError: mockErrorResult('DB error', 'DB_ERROR'),
    },
  ]
);

// Rate limit comparison tests
generateRateLimitTests(suite.registeredHandlers, [
  {
    description: 'should have stricter limits for delete',
    stricterChannel: 'my:delete',
    lesserChannel: 'my:create',
  },
]);
```

## Available Helpers

### Assertion Helpers

```typescript
// Success assertions
await assertHandlerSuccess(handler, params, (data) => {
  expect(data.id).toBe('123');
});

// Error assertions
await assertHandlerError(handler, params, 'Error message', 'ERROR_CODE');

// Service call verification
assertServiceCalled(mockService.method, [arg1, arg2]);

// Rate limit verification
assertRateLimitConfig(registeredHandlers, 'channel', maxRequests, windowMs);
```

### Mock Factories

```typescript
// Create success result
const success = mockSuccessResult({ id: '123', data: {...} });

// Create error result
const error = mockErrorResult('Error message', 'ERROR_CODE');

// Create service unavailable error
const unavailable = mockServiceUnavailable('MyService');
```

### Auto-Generated Tests

```typescript
// Registration tests
generateRegistrationTests(registeredHandlers, [
  { channel: 'my:action', hasSchema: true, maxRequests: 100 },
]);

// Service unavailable tests
generateServiceUnavailableTests(registeredHandlers, mockServices, [
  { channel: 'my:action', serviceName: 'kgMyService', params: {...} },
]);

// Error propagation tests
generateErrorPropagationTests(registeredHandlers, mockServices, [
  {
    channel: 'my:action',
    serviceName: 'kgMyService',
    methodName: 'doSomething',
    params: {...},
    mockError: mockErrorResult('Error', 'CODE'),
  },
]);

// Rate limit comparison tests
generateRateLimitTests(registeredHandlers, [
  {
    description: 'should have stricter limits for delete',
    stricterChannel: 'my:delete',
    lesserChannel: 'my:create',
  },
]);
```

## Complete Example Template

Copy this template for a new handler test file:

```typescript
/**
 * <HandlerName> IPC Handlers Unit Tests
 */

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
import { register<Handler>Handlers } from '@electron/handlers/migrated/<handlerName>';

describe('<Handler> IPC Handlers', () => {
  const suite = createHandlerTestSuite({
    handlerName: '<handlerName>',
    setupServices: () => ({
      kg<Service>Service: {
        method1: vi.fn(),
        method2: vi.fn(),
      },
    }),
    registerHandler: register<Handler>Handlers,
  });

  beforeEach(async () => {
    await suite.setup();
  });

  afterEach(async () => {
    await suite.teardown();
  });

  // Auto-generate registration tests
  generateRegistrationTests(suite.registeredHandlers, [
    { channel: '<handler:action>', hasSchema: true, maxRequests: 100 },
  ]);

  describe('<Handler> Functionality', () => {
    it('should handle action successfully', async () => {
      // Setup mock
      const mockService = suite.mockServices.kg<Service>Service as any;
      mockService.method1.mockResolvedValue(
        mockSuccessResult({ id: 'result-123' })
      );

      // Get handler
      const handler = suite.registeredHandlers.get('<handler:action>');

      // Execute and assert
      await assertHandlerSuccess(handler, { param: 'value' }, (data) => {
        expect(data.id).toBe('result-123');
      });

      // Verify service called
      assertServiceCalled(mockService.method1, [expected, args]);
    });

    it('should handle errors', async () => {
      const mockService = suite.mockServices.kg<Service>Service as any;
      mockService.method1.mockResolvedValue(
        mockErrorResult('Error message', 'ERROR_CODE')
      );

      const handler = suite.registeredHandlers.get('<handler:action>');

      await assertHandlerError(
        handler,
        { param: 'value' },
        'Error message',
        'ERROR_CODE'
      );
    });
  });

  // Auto-generate service unavailable tests
  generateServiceUnavailableTests(
    suite.registeredHandlers,
    suite.mockServices,
    [
      {
        channel: '<handler:action>',
        serviceName: 'kg<Service>Service',
        params: { param: 'value' },
      },
    ]
  );

  // Auto-generate error propagation tests
  generateErrorPropagationTests(
    suite.registeredHandlers,
    suite.mockServices,
    [
      {
        channel: '<handler:action>',
        serviceName: 'kg<Service>Service',
        methodName: 'method1',
        params: { param: 'value' },
        mockError: mockErrorResult('Service error', 'SERVICE_ERROR'),
      },
    ]
  );

  // Auto-generate rate limit tests (if applicable)
  generateRateLimitTests(suite.registeredHandlers, [
    {
      description: 'should have appropriate rate limits',
      stricterChannel: '<handler:delete>',
      lesserChannel: '<handler:create>',
    },
  ]);
});
```

## Common Issues

### Issue: "Service not available" error

**Solution**: Add service to `setupServices`:

```typescript
setupServices: () => ({
  kgMyService: {
    myMethod: vi.fn(), // Add this
  },
}),
```

### Issue: Mock not being called

**Solution**: Verify handler uses the mocked service:

```typescript
// Debug
console.log(mockService.method.mock.calls);
```

### Issue: Tests interfere with each other

**Solution**: Ensure setup/teardown in beforeEach/afterEach:

```typescript
beforeEach(async () => await suite.setup()); // Always reset
afterEach(async () => await suite.teardown()); // Always cleanup
```

## Documentation

- **Full Guide**: `/tests/helpers/HANDLER_TEST_TEMPLATE.md`
- **Examples**: `/tests/unit/handlers/handler-test-template.example.test.ts`
- **Template Source**: `/tests/helpers/handler-test-template.ts`

## Test Coverage Checklist

- [ ] Handler registration (auto-generated)
- [ ] Rate limiting configuration (auto-generated)
- [ ] Successful operations
- [ ] Service unavailable errors (auto-generated)
- [ ] Service error propagation (auto-generated)
- [ ] Invalid input handling
- [ ] Edge cases
- [ ] Rate limit comparisons (auto-generated)
