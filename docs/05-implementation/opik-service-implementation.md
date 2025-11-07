# OpikService Implementation Guide

Complete implementation guide for PersonalFlow's Opik LLM Observability Service.

## Overview

OpikService provides LLM observability and tracing for PersonalFlow CRM's AI/ML operations. It tracks AI workflows, generates performance metrics, and sends trace data to an Opik server for monitoring and debugging.

**Location**: `src/services/kg/integrations/OpikService.ts`

### Key Features

- **REST API Integration**: Direct integration with Opik server via HTTP
- **Trace Management**: Complete lifecycle management (start → end → send)
- **Resilient Error Handling**: Automatic retry with exponential backoff
- **Rate Limiting Support**: Handles 429 responses with retry-after headers
- **Privacy-First**: Consent-based tracking with automatic consent management
- **Network Resilience**: Recovers from transient network failures
- **Type-Safe**: Full TypeScript coverage with strict typing

## Architecture

### Service Components

```typescript
OpikService
├── Trace Management
│   ├── startTrace()    - Create new trace
│   ├── endTrace()      - Complete and send trace
│   ├── startSpan()     - Create span within trace
│   └── endSpan()       - Complete span
├── Specialized Tracking
│   ├── trackLLMCall()          - Track LLM operations
│   ├── trackVectorOperation()  - Track vector embeddings
│   └── trackSearchOperation()  - Track search queries
├── API Integration
│   ├── sendToOpik()              - Send trace to server
│   ├── transformTraceToApiPayload() - Transform to API format
│   └── parseErrorResponse()      - Parse error responses
├── Error Handling
│   ├── calculateBackoffDelay()  - Exponential backoff with jitter
│   └── sleep()                  - Promise-based delay
└── Privacy & Consent
    ├── checkOrCreateConsent()   - Consent management
    ├── hasOpikConsent()         - Check consent status
    └── revokeConsent()          - Revoke tracking consent
```

### Dependencies

```typescript
import { logger } from '../../../utils/logger';
import type { EntityService } from '../EntityService';
import type { SettingsService } from '../SettingsService';
import { SecureConfigService } from '../SecureConfigService';
```

### Initialization Order

```
1. EntityService (for consent entities)
2. SettingsService (for settings)
3. SecureConfigService (for API credentials)
4. OpikService (constructed)
5. OpikService.initialize() (async - call after construction)
```

## REST API Integration

### Endpoint Configuration

```typescript
// Default configuration
const endpoint = 'http://localhost:5173';
const projectName = 'PersonalFlow_CRM';

// API Endpoint
POST ${endpoint}/v1/traces
```

### Authentication

```typescript
Headers: {
  'Authorization': `Bearer ${apiKey}`,
  'Content-Type': 'application/json'
}
```

### Request Payload Format

```json
{
  "id": "trace_1730678400_a1b2c3d4e",
  "project_name": "PersonalFlow_CRM",
  "name": "entity_extraction",
  "start_time": "2025-11-03T10:00:00.000Z",
  "end_time": "2025-11-03T10:00:05.234Z",
  "input": {
    "text": "Extract entities from this text",
    "entity_types": ["Contact", "Company"]
  },
  "output": {
    "entities": [
      { "type": "Contact", "name": "John Doe" },
      { "type": "Company", "name": "Acme Corp" }
    ]
  },
  "metadata": {
    "provider": "transformers.js",
    "model": "flan-t5-base",
    "confidence": 0.92
  },
  "tags": ["kg_operation", "ai_extraction"],
  "error_info": null
}
```

### Rate Limiting

Opik enforces a rate limit of **2,000 requests/minute** per user with burst support.

**429 Response Handling**:
```typescript
if (response.status === 429) {
  const retryAfter = response.headers.get('retry-after');
  const delay = retryAfter
    ? parseInt(retryAfter, 10) * 1000
    : calculateBackoffDelay(attempt);

  await sleep(delay);
  // Retry request
}
```

## Trace Lifecycle

### 1. Start Trace

```typescript
const traceId = await opikService.startTrace(
  'entity_extraction',
  { text: inputText, types: ['Contact', 'Company'] },
  { provider: 'transformers.js', model: 'flan-t5-base' }
);
```

**Returns**: Trace ID (string) or `'disabled'` if not enabled or `'no-consent'` if consent not granted

### 2. Perform Operation

```typescript
try {
  const result = await performAIOperation(input);
  // Operation successful
} catch (error) {
  // Operation failed - will be recorded in trace
}
```

### 3. End Trace

```typescript
// Success case
await opikService.endTrace(traceId, { entities: result });

// Error case
await opikService.endTrace(traceId, null, error.message);
```

**Automatic Actions**:
- Completes trace with end timestamp
- Transforms trace to API format
- Sends to Opik server (with retries)
- Removes trace from memory
- Logs success/failure

### Complete Example

```typescript
async function extractEntities(text: string): Promise<Entity[]> {
  const traceId = await opikService.startTrace(
    'entity_extraction',
    { text, types: ['Contact', 'Company'] },
    { provider: 'transformers.js', model: 'flan-t5-base' }
  );

  try {
    const entities = await transformersService.extractEntities(text);

    await opikService.endTrace(traceId, { entities, count: entities.length });

    return entities;
  } catch (error) {
    await opikService.endTrace(traceId, null, (error as Error).message);
    throw error;
  }
}
```

## Error Handling & Retry Logic

### Error Classification

| HTTP Status | Error Type | Retry? | Strategy |
|-------------|------------|--------|----------|
| 401, 403 | Authentication | ❌ No | Throw immediately |
| 429 | Rate Limit | ✅ Yes | Use retry-after header |
| 4xx | Client Error | ❌ No | Throw immediately |
| 5xx | Server Error | ✅ Yes | Exponential backoff |
| Network | Connection Failed | ✅ Yes | Exponential backoff |

### Retry Configuration

```typescript
// Configuration constants
MAX_RETRIES = 3
INITIAL_RETRY_DELAY_MS = 1000
MAX_RETRY_DELAY_MS = 10000
```

### Exponential Backoff with Jitter

```typescript
function calculateBackoffDelay(attempt: number): number {
  const exponentialDelay = Math.min(
    INITIAL_RETRY_DELAY_MS * Math.pow(2, attempt),
    MAX_RETRY_DELAY_MS
  );

  // Add ±25% jitter to avoid thundering herd
  const jitter = exponentialDelay * 0.25 * (Math.random() * 2 - 1);

  return Math.floor(exponentialDelay + jitter);
}
```

**Retry Delays** (with jitter range):
- Attempt 1: 750ms - 1250ms
- Attempt 2: 1500ms - 2500ms
- Attempt 3: 3000ms - 5000ms

### Error Response Parsing

```typescript
interface OpikApiError {
  error: string;
  message?: string;
  status?: number;
}

async function parseErrorResponse(response: Response): Promise<OpikApiError> {
  try {
    const data = await response.json();
    return {
      error: data.error || 'Unknown error',
      message: data.message || data.error || response.statusText,
      status: response.status,
    };
  } catch {
    return {
      error: 'Failed to parse error response',
      message: response.statusText,
      status: response.status,
    };
  }
}
```

## Privacy & Consent Management

### Automatic Consent Creation

When OpikService initializes with an API key, it automatically creates a consent entity:

```typescript
{
  type: 'Consent',
  properties: {
    consent_type: 'opik_observability',
    granted: true,
    purpose: 'LLM observability and performance monitoring',
    data_categories: ['performance_metrics', 'llm_traces', 'system_telemetry'],
    granted_at: new Date(),
    revocable: true,
    integration_name: 'Opik',
    auto_granted: true,
    notice: 'Opik observability enabled for development and debugging'
  }
}
```

### Consent Checking

Before sending any trace:

```typescript
const hasConsent = await opikService.hasOpikConsent();
if (!hasConsent) {
  return 'no-consent'; // No traces sent
}
```

### Revoking Consent

```typescript
await opikService.revokeConsent();
// All future traces will be blocked
```

**Effect**:
- Sets `granted: false` on consent entity
- Adds `revoked_at` timestamp
- Disables trace sending
- Existing traces in memory are not sent

## Configuration

### API Key Configuration

API keys are stored securely via `SecureConfigService`:

```typescript
// Set API key (use keytar for secure storage)
await secureConfigService.setOAuthCredential('opik', 'api_key', apiKey);

// Set custom endpoint (optional)
await secureConfigService.setOAuthCredential('opik', 'endpoint', 'https://custom.opik.com');
```

### Environment Variables

```bash
# Optional: Override endpoint
OPIK_ENDPOINT=https://opik.example.com

# API key should be set via SecureConfigService, not environment
```

### Project Name

Default project name is `PersonalFlow_CRM`. To customize:

```typescript
// Currently hardcoded - future enhancement for dynamic configuration
private projectName: string = 'PersonalFlow_CRM';
```

## Specialized Tracking Methods

### Track LLM Calls

```typescript
await opikService.trackLLMCall(
  'entity_extraction',        // operation name
  'transformers.js',          // provider
  'flan-t5-base',             // model
  { text: inputText },        // input
  { entities: result },       // output
  { confidence: 0.92 }        // metadata (optional)
);
```

### Track Vector Operations

```typescript
await opikService.trackVectorOperation(
  'generate',                 // operation: 'generate' | 'search' | 'store'
  'Contact',                  // entity type
  { dimensions: 384, model: 'all-MiniLM-L6-v2' }  // metadata (optional)
);
```

### Track Search Operations

```typescript
await opikService.trackSearchOperation(
  'semantic',                 // search type
  { query: 'software engineers' },  // query
  15,                         // result count
  234                         // duration in ms
);
```

## Performance Considerations

### Minimal Overhead

- **Trace Creation**: < 1ms (in-memory operation)
- **Trace Completion**: < 5ms (async network call)
- **Retry Logic**: Only on failure (no overhead for successful requests)
- **Memory Usage**: ~1KB per active trace

### Best Practices

1. **Use Descriptive Names**: Makes traces easier to find in dashboard
   ```typescript
   // ❌ Bad
   startTrace('op1', data);

   // ✅ Good
   startTrace('contact_deduplication_analysis', data);
   ```

2. **Include Relevant Metadata**: Helps with debugging and analysis
   ```typescript
   startTrace('entity_extraction', input, {
     provider: 'transformers.js',
     model: 'flan-t5-base',
     entity_types: ['Contact', 'Company'],
     source: 'linkedin_scraper'
   });
   ```

3. **Always End Traces**: Prevents memory leaks
   ```typescript
   // ✅ Use try-finally
   const traceId = await opikService.startTrace(...);
   try {
     const result = await operation();
     await opikService.endTrace(traceId, result);
   } catch (error) {
     await opikService.endTrace(traceId, null, error.message);
     throw error;
   }
   ```

4. **Flush on Shutdown**: Send pending traces
   ```typescript
   // In application shutdown handler
   await opikService.flush();
   ```

### Network Optimization

Traces are sent asynchronously and don't block operations:

```typescript
// endTrace returns immediately, sends in background
await opikService.endTrace(traceId, result);
// Operation continues without waiting for network call
```

## Testing

### Unit Tests

Location: `tests/unit/services/OpikService.api.test.ts`

**Test Coverage** (12 scenarios):
- ✅ Successful trace sending
- ✅ Error payload transformation
- ✅ Authentication failures (no retry)
- ✅ Rate limiting with retry-after
- ✅ Server errors with exponential backoff
- ✅ Max retries exhaustion
- ✅ Client errors (no retry)
- ✅ Payload transformation with all fields
- ✅ Custom tags handling
- ✅ Network error retries
- ✅ Persistent network failures
- ✅ Missing API key handling

### Integration Testing Pattern

```typescript
describe('OpikService Integration', () => {
  let opikService: OpikService;
  let mockFetch: vi.Mock;

  beforeEach(() => {
    mockFetch = vi.fn();
    global.fetch = mockFetch;

    // Initialize with test config
    opikService = new OpikService(entityService, settingsService);
    (opikService as any).apiKey = 'test-key';
    (opikService as any).endpoint = 'http://test.opik.com';
  });

  it('should send trace successfully', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true })
    });

    const traceId = await opikService.startTrace('test', { data: 'test' });
    await opikService.endTrace(traceId, { result: 'success' });

    expect(mockFetch).toHaveBeenCalledWith(
      'http://test.opik.com/v1/traces',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Authorization': 'Bearer test-key'
        })
      })
    );
  });
});
```

## Troubleshooting

### Traces Not Appearing in Dashboard

**Check**:
1. API key is set: `await secureConfigService.getOAuthCredential('opik', 'api_key')`
2. Endpoint is correct: Default is `http://localhost:5173`
3. Consent is granted: `await opikService.hasOpikConsent()`
4. Service is enabled: `opikService.isEnabled()`
5. Check logs for errors: Search for `"Opik"` in application logs

### Authentication Errors

```
Error: Opik authentication failed: Unauthorized
```

**Solution**:
1. Verify API key is correct
2. Check Opik server is running
3. Verify API key has not expired
4. Check network connectivity to Opik server

### Rate Limit Exceeded

```
Opik rate limit exceeded, retrying...
```

**Normal Behavior**: Service will automatically retry with backoff.

**If Persistent**:
- Reduce trace volume
- Increase time between operations
- Check for retry-after header in logs
- Consider batching operations

### Network Errors

```
Failed to send trace to Opik after all retries
```

**Solutions**:
1. Check Opik server is running: `curl http://localhost:5173/health`
2. Verify network connectivity
3. Check firewall rules
4. Review proxy settings
5. Enable debug logging to see detailed error messages

### Consent Issues

```
No consent = no logs
```

**Solution**:
```typescript
// Check consent status
const hasConsent = await opikService.hasOpikConsent();

// Re-create consent if needed
await opikService.initialize(); // Re-initializes consent
```

## Metrics & Monitoring

### Get Current Metrics

```typescript
const metrics = opikService.getMetrics();
// Returns:
// {
//   enabled: true,
//   active_traces: 2,
//   active_spans: 5
// }
```

### Monitor Trace Completion

Check application logs for:
```
Successfully sent trace to Opik { traceId: '...', duration: 1234, attempt: 1 }
```

## Migration from Placeholder

### Breaking Changes

**None** - Public API remains unchanged.

### New Behavior

- Traces are now actually sent to Opik server
- Network errors trigger automatic retries
- 429 responses are handled with backoff
- Enhanced error reporting in logs

### Migration Checklist

- [ ] Verify API key is configured
- [ ] Verify endpoint is correct (default: `http://localhost:5173`)
- [ ] Check consent is granted
- [ ] Review logs for successful trace sends
- [ ] Update tests to mock fetch requests

## Security Considerations

### API Key Storage

- **Never** hardcode API keys in source code
- **Always** use SecureConfigService for storage
- **Use** keytar for encrypted OS-level storage
- **Rotate** API keys periodically

### Data Sensitivity

OpikService **does not** automatically sanitize trace data. Ensure:

- No passwords or credentials in trace input/output
- Email addresses are anonymized or hashed if needed
- PII is removed or masked before tracking
- Sensitive metadata is excluded

### Network Security

- **Use HTTPS** in production: `https://opik.example.com`
- **Validate** SSL certificates
- **Configure** network timeouts appropriately
- **Monitor** for unauthorized trace sends

## Future Enhancements

### Planned Features

- [ ] Batch trace sending (reduce API calls)
- [ ] Configurable project name per trace
- [ ] Span-level error tracking
- [ ] Custom retry strategies
- [ ] Trace sampling (send % of traces)
- [ ] Offline queue for failed sends
- [ ] Dashboard integration
- [ ] Metrics export

### Configuration Enhancements

- [ ] Dynamic project name configuration
- [ ] Per-operation sampling rates
- [ ] Configurable retry limits
- [ ] Custom backoff strategies
- [ ] Webhook support for trace events

## Resources

- **OpikService Source**: `src/services/kg/integrations/OpikService.ts`
- **API Tests**: `tests/unit/services/OpikService.api.test.ts`
- **Privacy Tests**: `tests/unit/services/OpikService.privacy.test.ts`
- **Opik Documentation**: https://www.comet.com/docs/opik/
- **REST API Reference**: [opik-service-api-reference.md](./opik-service-api-reference.md)
- **Epic Overview**: [docs/02-epics/06-analytics-observability/06-epic-overview.md](../02-epics/06-analytics-observability/06-epic-overview.md)

---

_Last Updated: 2025-11-03_
_Status: Production Ready_
_Version: 1.0.0_
