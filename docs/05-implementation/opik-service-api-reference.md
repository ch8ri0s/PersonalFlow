# OpikService API Reference

Complete API reference for PersonalFLOW's OpikService.

## Table of Contents

- [Constructor](#constructor)
- [Initialization](#initialization)
- [Trace Management](#trace-management)
- [Span Management](#span-management)
- [Specialized Tracking](#specialized-tracking)
- [Privacy & Consent](#privacy--consent)
- [Metrics & Monitoring](#metrics--monitoring)
- [Type Definitions](#type-definitions)

---

## Constructor

### `new OpikService(entityService, settingsService)`

Creates a new OpikService instance.

**Parameters**:
- `entityService` _(EntityService)_ - Required. Used for consent management
- `settingsService` _(SettingsService)_ - Required. Used for settings retrieval

**Example**:
```typescript
const opikService = new OpikService(entityService, settingsService);
await opikService.initialize(); // Must call after construction
```

**Throws**:
- `Error` - If entityService is not provided
- `Error` - If settingsService is not provided

**Note**: Constructor does **not** call `initialize()`. You must call it explicitly after construction.

---

## Initialization

### `async initialize(): Promise<void>`

Initializes the OpikService by loading configuration and checking/creating consent.

**What It Does**:
1. Loads API key from SecureConfigService
2. Loads endpoint configuration (default: `http://localhost:5173`)
3. Enables service if API key exists
4. Checks for existing consent or creates new consent entity
5. Sets `initialized` flag to true

**Example**:
```typescript
await opikService.initialize();

if (opikService.isEnabled()) {
  console.log('Opik observability is enabled');
}
```

**Side Effects**:
- Creates `Consent` entity if API key present and no consent exists
- Sets `loggingStartedAt` timestamp
- Logs initialization status

**Idempotent**: Safe to call multiple times (will log warning and return early)

---

## Trace Management

### `async startTrace(name, input, metadata?): Promise<string>`

Starts a new trace for tracking an operation.

**Parameters**:
- `name` _(string)_ - Operation name (e.g., `'entity_extraction'`, `'contact_deduplication'`)
- `input` _(any)_ - Input data for the operation
- `metadata` _(Record<string, any>)_ - Optional metadata to attach to trace

**Returns**:
- `string` - Trace ID (e.g., `'trace_1730678400_a1b2c3d4e'`)
- `'disabled'` - If service is not enabled
- `'no-consent'` - If user consent is not granted

**Example**:
```typescript
const traceId = await opikService.startTrace(
  'entity_extraction',
  { text: 'John Doe works at Acme Corp' },
  { provider: 'transformers.js', model: 'flan-t5-base' }
);

if (traceId === 'disabled' || traceId === 'no-consent') {
  // Tracking not active, proceed without tracking
}
```

**Behavior**:
- Generates unique trace ID
- Records start timestamp
- Adds `'kg_operation'` tag automatically
- Stores trace in memory (Map)
- Checks consent before creating trace
- Logs trace start at debug level

**Thread-Safe**: Yes (async operations are serialized)

---

### `async endTrace(traceId, output?, error?): Promise<void>`

Completes a trace and sends it to the Opik server.

**Parameters**:
- `traceId` _(string)_ - Trace ID returned from `startTrace()`
- `output` _(any)_ - Optional output/result data
- `error` _(string)_ - Optional error message if operation failed

**Example**:
```typescript
// Success case
await opikService.endTrace(traceId, {
  entities: [
    { type: 'Contact', name: 'John Doe' },
    { type: 'Company', name: 'Acme Corp' }
  ]
});

// Error case
await opikService.endTrace(traceId, null, 'Failed to extract entities: timeout');
```

**Behavior**:
1. Retrieves trace from memory
2. Sets output/error on trace
3. Records end timestamp
4. Transforms to API format
5. Sends to Opik server (with automatic retries)
6. Removes trace from memory
7. Logs completion at debug level

**Error Handling**:
- If trace doesn't exist, silently returns
- Network errors trigger automatic retry (up to 3 attempts)
- Authentication errors (401/403) throw immediately
- Rate limits (429) retry with backoff
- Server errors (5xx) retry with exponential backoff

**Side Effects**:
- Sends HTTP POST request to Opik server
- Deletes trace from memory
- Logs success or failure

---

## Span Management

### `async startSpan(traceId, name, metadata?): Promise<string>`

Creates a span within a trace for tracking sub-operations.

**Parameters**:
- `traceId` _(string)_ - Parent trace ID
- `name` _(string)_ - Span name (e.g., `'database_query'`, `'llm_inference'`)
- `metadata` _(Record<string, any>)_ - Optional metadata

**Returns**:
- `string` - Span ID (e.g., `'span_1730678405_b2c3d4e5f'`)
- `'disabled'` - If service is not enabled

**Example**:
```typescript
const traceId = await opikService.startTrace('complex_operation', input);

const spanId1 = await opikService.startSpan(traceId, 'database_query');
// ... perform database query ...
await opikService.endSpan(spanId1);

const spanId2 = await opikService.startSpan(traceId, 'llm_inference', {
  model: 'flan-t5-base'
});
// ... perform LLM inference ...
await opikService.endSpan(spanId2);

await opikService.endTrace(traceId, result);
```

**Behavior**:
- Generates unique span ID
- Records start timestamp
- Stores span in memory (Map)
- Associates span with parent trace

**Note**: Spans are currently stored but not sent to Opik server. This is a future enhancement.

---

### `async endSpan(spanId): Promise<void>`

Completes a span.

**Parameters**:
- `spanId` _(string)_ - Span ID returned from `startSpan()`

**Example**:
```typescript
const spanId = await opikService.startSpan(traceId, 'operation');
try {
  await performOperation();
} finally {
  await opikService.endSpan(spanId);
}
```

**Behavior**:
- Records end timestamp
- Removes span from memory
- Silently returns if span doesn't exist

**Note**: Span data is not currently sent to Opik server.

---

## Specialized Tracking

### `async trackLLMCall(operation, provider, model, input, output, metadata?): Promise<void>`

Convenience method for tracking LLM operations.

**Parameters**:
- `operation` _(string)_ - Operation name (e.g., `'entity_extraction'`, `'text_generation'`)
- `provider` _(string)_ - LLM provider (e.g., `'transformers.js'`, `'openai'`)
- `model` _(string)_ - Model name (e.g., `'flan-t5-base'`, `'gpt-4'`)
- `input` _(any)_ - Input to LLM
- `output` _(any)_ - Output from LLM
- `metadata` _(Record<string, any>)_ - Optional additional metadata

**Example**:
```typescript
await opikService.trackLLMCall(
  'entity_extraction',
  'transformers.js',
  'flan-t5-base',
  { text: 'Extract entities from this text' },
  { entities: [{ type: 'Contact', name: 'John' }] },
  { confidence: 0.92, duration_ms: 234 }
);
```

**Equivalent To**:
```typescript
const traceId = await opikService.startTrace(`llm_${operation}`, input, {
  provider,
  model,
  ...metadata
});
await opikService.endTrace(traceId, output);
```

---

### `async trackVectorOperation(operation, entityType, metadata?): Promise<void>`

Track vector embedding operations (generate, search, store).

**Parameters**:
- `operation` _('generate' | 'search' | 'store')_ - Vector operation type
- `entityType` _(EntityType)_ - Entity type being processed
- `metadata` _(Record<string, any>)_ - Optional metadata

**Example**:
```typescript
// Track embedding generation
await opikService.trackVectorOperation(
  'generate',
  'Contact',
  { dimensions: 384, model: 'all-MiniLM-L6-v2', count: 1 }
);

// Track vector search
await opikService.trackVectorOperation(
  'search',
  'Contact',
  { query_dimensions: 384, k: 10, duration_ms: 45 }
);
```

---

### `async trackSearchOperation(searchType, query, resultCount, duration): Promise<void>`

Track search operations with results and performance metrics.

**Parameters**:
- `searchType` _(string)_ - Type of search (e.g., `'semantic'`, `'keyword'`, `'duplicate'`)
- `query` _(any)_ - Search query/parameters
- `resultCount` _(number)_ - Number of results returned
- `duration` _(number)_ - Operation duration in milliseconds

**Example**:
```typescript
const startTime = performance.now();
const results = await searchService.semanticSearch(query);
const duration = performance.now() - startTime;

await opikService.trackSearchOperation(
  'semantic',
  { query: 'software engineers at Google', limit: 20 },
  results.length,
  duration
);
```

---

## Privacy & Consent

### `async checkOrCreateConsent(): Promise<void>`

**Private Method** - Checks for existing consent or creates new consent entity.

Called automatically during `initialize()`.

**Consent Entity Structure**:
```typescript
{
  type: 'Consent',
  properties: {
    consent_type: 'opik_observability',
    granted: true,
    purpose: 'LLM observability and performance monitoring',
    data_categories: ['performance_metrics', 'llm_traces', 'system_telemetry'],
    granted_at: Date,
    revocable: true,
    integration_name: 'Opik',
    auto_granted: true,
    notice: 'Opik observability enabled for development and debugging'
  }
}
```

---

### `async hasOpikConsent(): Promise<boolean>`

**Private Method** - Checks if user has granted Opik tracking consent.

**Returns**: `true` if consent is granted, `false` otherwise

**Used By**: `startTrace()` - Blocks trace creation if consent not granted

---

### `async revokeConsent(): Promise<void>`

Revokes Opik tracking consent and disables the service.

**Example**:
```typescript
// User wants to disable Opik tracking
await opikService.revokeConsent();

// Service is now disabled
console.log(opikService.isEnabled()); // false

// Future traces will not be sent
const traceId = await opikService.startTrace('test', {});
console.log(traceId); // 'no-consent'
```

**Behavior**:
1. Queries for active `opik_observability` consents
2. Updates each consent entity:
   - Sets `granted: false`
   - Adds `revoked_at` timestamp
   - Adds `revoked_reason` message
3. Disables the service (`enabled = false`)
4. Logs revocation

**Note**: Existing traces in memory are not sent after revocation.

---

## Metrics & Monitoring

### `getMetrics(): Record<string, any>`

Returns current service metrics.

**Returns**:
```typescript
{
  enabled: boolean,      // Is service enabled?
  active_traces: number, // Number of traces in memory
  active_spans: number   // Number of spans in memory
}
```

**Example**:
```typescript
const metrics = opikService.getMetrics();

console.log(`Opik enabled: ${metrics.enabled}`);
console.log(`Active traces: ${metrics.active_traces}`);
console.log(`Active spans: ${metrics.active_spans}`);
```

---

### `async flush(): Promise<void>`

Completes and sends all pending traces (e.g., on application shutdown).

**Example**:
```typescript
// In application shutdown handler
process.on('SIGTERM', async () => {
  await opikService.flush();
  process.exit(0);
});
```

**Behavior**:
- Iterates through all active traces
- Calls `endTrace()` for each with error: `'Flushed on shutdown'`
- Waits for all traces to be sent
- Clears trace memory

**Use Case**: Ensures no traces are lost during application shutdown

---

### `isEnabled(): boolean`

Returns whether the service is enabled.

**Returns**: `true` if API key is set and consent is granted, `false` otherwise

**Example**:
```typescript
if (opikService.isEnabled()) {
  await opikService.trackLLMCall(...);
}
```

---

## Type Definitions

### OpikTrace

Internal trace structure (not exported).

```typescript
interface OpikTrace {
  id: string;
  name: string;
  input: any;
  output?: any;
  metadata?: Record<string, any>;
  startTime: Date;
  endTime?: Date;
  error?: string;
  tags?: string[];
}
```

---

### OpikSpan

Internal span structure (not exported).

```typescript
interface OpikSpan {
  id: string;
  traceId: string;
  name: string;
  startTime: Date;
  endTime?: Date;
  metadata?: Record<string, any>;
}
```

---

### OpikApiTracePayload

Opik REST API payload format (not exported).

```typescript
interface OpikApiTracePayload {
  id: string;
  project_name?: string;
  name: string;
  start_time: string; // ISO 8601 timestamp
  end_time?: string;  // ISO 8601 timestamp
  input: any;
  output?: any;
  metadata?: Record<string, any>;
  tags?: string[];
  error_info?: string;
}
```

**Transformation Example**:
```typescript
// Internal OpikTrace
{
  id: 'trace_123',
  name: 'entity_extraction',
  input: { text: '...' },
  output: { entities: [...] },
  metadata: { model: 'flan-t5-base' },
  startTime: new Date('2025-11-03T10:00:00'),
  endTime: new Date('2025-11-03T10:00:05'),
  error: null,
  tags: ['kg_operation']
}

// Becomes OpikApiTracePayload
{
  id: 'trace_123',
  project_name: 'PersonalFlow_CRM',
  name: 'entity_extraction',
  start_time: '2025-11-03T10:00:00.000Z',
  end_time: '2025-11-03T10:00:05.000Z',
  input: { text: '...' },
  output: { entities: [...] },
  metadata: { model: 'flan-t5-base' },
  tags: ['kg_operation'],
  error_info: null
}
```

---

### OpikApiError

Error response structure from Opik API (not exported).

```typescript
interface OpikApiError {
  error: string;
  message?: string;
  status?: number;
}
```

---

## HTTP Request Format

### Endpoint

```
POST ${endpoint}/v1/traces
```

### Headers

```typescript
{
  'Authorization': `Bearer ${apiKey}`,
  'Content-Type': 'application/json'
}
```

### Body

JSON-serialized `OpikApiTracePayload` (see above)

### Response

**Success (200 OK)**:
```json
{
  "success": true,
  "trace_id": "trace_123..."
}
```

**Error (4xx/5xx)**:
```json
{
  "error": "Error type",
  "message": "Detailed error message"
}
```

---

## Error Codes

| Status Code | Meaning | Retry? | Action |
|-------------|---------|--------|--------|
| 200 | Success | N/A | Continue |
| 401 | Unauthorized (invalid API key) | No | Check API key |
| 403 | Forbidden (insufficient permissions) | No | Check permissions |
| 429 | Rate limit exceeded | Yes | Retry with backoff |
| 400 | Bad request (invalid payload) | No | Fix payload format |
| 500 | Internal server error | Yes | Retry with backoff |
| 502 | Bad gateway | Yes | Retry with backoff |
| 503 | Service unavailable | Yes | Retry with backoff |

---

## Constants

### Configuration

```typescript
private readonly MAX_RETRIES = 3;
private readonly INITIAL_RETRY_DELAY_MS = 1000;
private readonly MAX_RETRY_DELAY_MS = 10000;

private projectName: string = 'PersonalFlow_CRM';
private endpoint: string = 'http://localhost:5173'; // Default
```

### Rate Limits

- **Opik Global Rate Limit**: 2,000 requests/minute per user
- **Burst Allowance**: +100 requests
- **Data Ingestion**: 10,000 events/minute per user

---

## Usage Patterns

### Pattern 1: Simple Operation Tracking

```typescript
async function performAIOperation(input: string): Promise<string> {
  const traceId = await opikService.startTrace('ai_operation', { input });

  try {
    const result = await aiService.process(input);
    await opikService.endTrace(traceId, { result });
    return result;
  } catch (error) {
    await opikService.endTrace(traceId, null, error.message);
    throw error;
  }
}
```

### Pattern 2: Complex Operation with Spans

```typescript
async function complexWorkflow(data: any): Promise<any> {
  const traceId = await opikService.startTrace('workflow', { data });

  try {
    // Step 1: Database query
    const dbSpan = await opikService.startSpan(traceId, 'database');
    const dbResult = await queryDatabase(data);
    await opikService.endSpan(dbSpan);

    // Step 2: AI processing
    const aiSpan = await opikService.startSpan(traceId, 'ai_processing');
    const aiResult = await processWithAI(dbResult);
    await opikService.endSpan(aiSpan);

    // Step 3: Save results
    const saveSpan = await opikService.startSpan(traceId, 'save_results');
    await saveResults(aiResult);
    await opikService.endSpan(saveSpan);

    await opikService.endTrace(traceId, { success: true });
    return aiResult;
  } catch (error) {
    await opikService.endTrace(traceId, null, error.message);
    throw error;
  }
}
```

### Pattern 3: Batch Operations

```typescript
async function processBatch(items: any[]): Promise<void> {
  const traceId = await opikService.startTrace('batch_processing', {
    count: items.length
  });

  try {
    let successCount = 0;
    let errorCount = 0;

    for (const item of items) {
      try {
        await processItem(item);
        successCount++;
      } catch {
        errorCount++;
      }
    }

    await opikService.endTrace(traceId, {
      total: items.length,
      success: successCount,
      errors: errorCount
    });
  } catch (error) {
    await opikService.endTrace(traceId, null, error.message);
    throw error;
  }
}
```

---

## See Also

- [OpikService Implementation Guide](./opik-service-implementation.md)
- [Observability Integration Guide](./observability-integration-guide.md)
- [Service Architecture](../04-specification/01-service-architecture.md)
- [Epic 06: Analytics & Observability](../02-epics/06-analytics-observability/06-epic-overview.md)

---

_Last Updated: 2025-11-03_
_API Version: 1.0.0_
_Status: Stable_
