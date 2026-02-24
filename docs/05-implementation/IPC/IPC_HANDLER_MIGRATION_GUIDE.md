# IPC Handler Migration Guide

## Overview

PersonalFLOW is transitioning from legacy IPC handlers to a modern **Factory Pattern** architecture with:
- **Zod schema validation** for all parameters
- **Rate limiting** to prevent abuse
- **Unified error handling** with ServiceResult pattern
- **Type safety** throughout the IPC layer
- **Centralized handler registration** for better maintainability

This guide helps developers migrate from deprecated handlers to the canonical Knowledge Graph (KG) handlers.

---

## Deprecated Handlers

### Settings Handlers

#### `settings:get` → `kg:settings:get`

**Status:** ⚠️ DEPRECATED
**Replacement:** `kg:settings:get`
**Migration Deadline:** Q2 2025

**Old API:**
```typescript
// DEPRECATED - Do not use
const result = await window.electron.ipcRenderer.invoke('settings:get', 'theme');
```

**New API:**
```typescript
// ✅ Use this instead
const result = await window.electron.ipcRenderer.invoke('kg:settings:get', {
  key: 'theme',
  user_id: currentUserId // Optional - defaults to current user
});
```

**Changes:**
- Now uses **Zod schema validation** for parameters
- Accepts **object parameter** instead of string
- Supports **user_id** for multi-user scenarios (future)
- Returns **ServiceResult** with proper error handling
- **Rate limited** to 500 requests/minute

---

#### `kg:settings:set` → `kg:settings:update`

**Status:** ⚠️ DEPRECATED
**Replacement:** `kg:settings:update`
**Migration Deadline:** Q2 2025

**Old API:**
```typescript
// DEPRECATED - Do not use
const result = await window.electron.ipcRenderer.invoke('kg:settings:set', {
  key: 'theme',
  value: 'dark'
});
```

**New API:**
```typescript
// ✅ Use this instead
const result = await window.electron.ipcRenderer.invoke('kg:settings:update', {
  key: 'theme',
  value: 'dark',
  user_id: currentUserId // Optional - defaults to current user
});
```

**Changes:**
- Renamed from `set` to `update` for consistency with REST conventions
- Now uses **Zod schema validation**
- Supports **user_id** parameter
- Returns **ServiceResult** with proper error handling
- **Rate limited** to 100 requests/minute

---

## Migration Checklist

### For Frontend Developers

- [ ] Search codebase for deprecated handler usage
- [ ] Update IPC calls to use new handler names
- [ ] Update parameter format from primitives to objects
- [ ] Add user_id parameter where applicable
- [ ] Update error handling to use ServiceResult pattern
- [ ] Test updated code thoroughly
- [ ] Remove deprecation warnings from logs

### For Backend Developers

- [ ] Ensure all new handlers are registered in factory
- [ ] Add Zod validation schemas for new handlers
- [ ] Implement rate limiting where appropriate
- [ ] Add proper error handling with ServiceResult
- [ ] Update tests to use new handler names
- [ ] Add deprecation warnings to old handlers (temporary)

---

## ServiceResult Pattern

All new handlers return a standardized `ServiceResult` object:

```typescript
interface ServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  code?: string;
  correlationId?: string;
  requestId?: string;
  retryAfter?: number; // For rate limiting
}
```

**Success Response:**
```json
{
  "success": true,
  "data": { "key": "theme", "value": "dark" },
  "correlationId": "abc-123",
  "requestId": "req-456"
}
```

**Error Response:**
```json
{
  "success": false,
  "error": "Setting not found",
  "code": "NOT_FOUND",
  "correlationId": "abc-123",
  "requestId": "req-456"
}
```

**Rate Limit Response:**
```json
{
  "success": false,
  "error": "Rate limit exceeded. Please try again later.",
  "code": "RATE_LIMITED",
  "retryAfter": 30,
  "correlationId": "abc-123"
}
```

---

## Finding Deprecated Handler Usage

### Command Line Search

```bash
# Find settings:get usage
grep -r "settings:get" src/renderer/

# Find kg:settings:set usage
grep -r "kg:settings:set" src/renderer/

# Find all IPC invocations
grep -r "ipcRenderer.invoke" src/renderer/
```

### VS Code Search

1. Press `Cmd+Shift+F` (Mac) or `Ctrl+Shift+F` (Windows/Linux)
2. Search for: `settings:get` or `kg:settings:set`
3. Filter to `src/renderer/` directory
4. Replace with new handler names

---

## Rate Limits

All handlers using the factory pattern have rate limiting:

| Handler | Rate Limit | Window |
|---------|------------|--------|
| `kg:settings:get` | 500 requests | 1 minute |
| `kg:settings:update` | 100 requests | 1 minute |
| `kg:settings:batch-update` | 50 requests | 1 minute |
| `kg:settings:delete` | 50 requests | 1 minute |
| `kg:settings:get-all` | 100 requests | 1 minute |
| `kg:entity:create` | 100 requests | 1 minute |
| `kg:entity:get` | 1000 requests | 1 minute |

**Rate Limit Best Practices:**
- Implement debouncing for frequent updates
- Use batch operations when updating multiple settings
- Cache frequently accessed settings in frontend
- Handle `RATE_LIMITED` errors gracefully with retry logic

---

## Factory Pattern Architecture

### Handler Registration (New Pattern)

```typescript
// src/electron/handlers/migrated/settingsHandlers.ts
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { schemas } from '../../validation/schemas';

export function registerSettingsHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  factory.register({
    channel: 'kg:settings:get',
    schema: schemas.settings.get,
    rateLimit: { maxRequests: 500, windowMs: 60000 },
    handler: async (params) => {
      return await services.kgSettingsService.getSetting(
        params.key,
        params.user_id
      );
    }
  });
}
```

### Zod Schema Validation

```typescript
// src/electron/validation/schemas.ts
import { z } from 'zod';

export const schemas = {
  settings: {
    get: z.object({
      key: z.string().min(1),
      user_id: z.string().optional()
    }),
    update: z.object({
      key: z.string().min(1),
      value: z.any(),
      user_id: z.string().optional()
    })
  }
};
```

---

## Testing Migrated Handlers

### Unit Tests

```typescript
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IPCHandlerFactory } from '../ipcHandlerFactory';

describe('Settings Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;

  beforeEach(() => {
    factory = new IPCHandlerFactory(mockUserSessionManager);
    mockServices = createMockServices();
    registerSettingsHandlers(factory, mockServices);
  });

  it('should get setting via kg:settings:get', async () => {
    const result = await invokeHandler('kg:settings:get', {
      key: 'theme'
    });

    expect(result.success).toBe(true);
    expect(result.data.value).toBe('dark');
  });

  it('should reject invalid parameters', async () => {
    const result = await invokeHandler('kg:settings:get', {
      // Missing key parameter
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('validation');
  });

  it('should enforce rate limits', async () => {
    // Make 501 requests (limit is 500/minute)
    for (let i = 0; i < 501; i++) {
      await invokeHandler('kg:settings:get', { key: 'test' });
    }

    const result = await invokeHandler('kg:settings:get', { key: 'test' });
    expect(result.code).toBe('RATE_LIMITED');
    expect(result.retryAfter).toBeGreaterThan(0);
  });
});
```

### Integration Tests

```typescript
describe('Settings Integration', () => {
  it('should update setting and persist to database', async () => {
    // Update setting
    const updateResult = await window.electron.ipcRenderer.invoke(
      'kg:settings:update',
      { key: 'theme', value: 'light' }
    );

    expect(updateResult.success).toBe(true);

    // Verify persistence
    const getResult = await window.electron.ipcRenderer.invoke(
      'kg:settings:get',
      { key: 'theme' }
    );

    expect(getResult.data.value).toBe('light');
  });
});
```

---

## Troubleshooting

### Handler Not Found Error

**Error:** `Error invoking remote method 'kg:settings:get': No handler registered for 'kg:settings:get'`

**Solution:**
1. Check that handler is registered in `registerHandlers.ts`
2. Verify factory pattern migration is complete
3. Ensure services are initialized before handler registration
4. Check logs for handler registration summary

### Validation Errors

**Error:** `Validation failed: Required at "key"`

**Solution:**
1. Ensure parameter object includes all required fields
2. Check Zod schema in `schemas.ts` for required fields
3. Use TypeScript types to catch errors at compile time
4. Add proper error handling for validation failures

### Rate Limit Errors

**Error:** `Rate limit exceeded. Please try again later.`

**Solution:**
1. Implement debouncing for frequent operations
2. Add retry logic with exponential backoff
3. Use batch operations instead of individual calls
4. Cache frequently accessed data in frontend
5. Check `retryAfter` field for retry timing

---

## Migration Timeline

| Phase | Date | Milestone |
|-------|------|-----------|
| **Phase 1** | Q1 2025 | Factory pattern infrastructure completed |
| **Phase 2** | Q1 2025 | Core KG handlers migrated (entity, relation, search, settings) |
| **Phase 3** | Q2 2025 | Workflow, intelligence, user handlers migrated |
| **Phase 4** | Q2 2025 | Deprecation warnings added to legacy handlers |
| **Phase 5** | Q3 2025 | Frontend code updated to use new handlers |
| **Phase 6** | Q3 2025 | Legacy handlers removed |

---

## Additional Resources

- [IPC Channel Registry](/docs/IPC_CHANNEL_REGISTRY.md) - Complete list of all handlers
- [Service Architecture](/docs/04-specification/01-service-architecture.md) - Service layer documentation
- [Knowledge Graph Architecture](/docs/02-epics/00-overview.md) - KG architecture overview
- [Testing Guidelines](/.claude/agents/test-engineer.md) - Testing best practices

---

## Support

For questions about IPC handler migration:
- Check existing GitHub issues with tag `ipc-migration`
- Review code comments in migrated handler files
- Consult with backend team for complex migrations
- Reference this guide for migration patterns

**Last Updated:** 2025-01-21
**Migration Status:** Phase 2 - Core KG handlers migrated
