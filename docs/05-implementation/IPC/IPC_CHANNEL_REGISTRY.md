# IPC Channel Registry

**Last Updated:** 2025-10-06
**Version:** 1.0.5

## Overview

This document provides a comprehensive registry of all IPC (Inter-Process Communication) channels in PersonalFLOW. It serves as the single source of truth for frontend-backend communication patterns.

## Architecture

PersonalFLOW uses Electron's `ipcMain.handle()` / `ipcRenderer.invoke()` pattern for type-safe, promise-based IPC communication. All handlers follow the **ServiceResult pattern** for consistent error handling.

### Handler Organization

```
/src/electron/handlers/
├── migrated/           # Factory pattern handlers (NEW)
│   ├── entityHandlers.ts
│   ├── relationHandlers.ts
│   ├── searchHandlers.ts
│   └── settingsHandlers.ts
├── gmailHandlers.ts    # Gmail OAuth integration
├── linkedinHandlers.ts # LinkedIn integration
├── macContactHandlers.ts # macOS Contacts integration
├── analyticsHandlers.ts # PostHog/Opik analytics
├── aiHandlers.ts       # AI/LLM operations
├── unifiedHandlers.ts  # Core KG operations
└── updateHandlers.ts # Version checking (factory pattern)
```

## Handler Categories

### 1. Entity Operations (Knowledge Graph)

**File:** `migrated/entityHandlers.ts` + `unifiedHandlers.ts`

| Channel | Purpose | Request Schema | Response Type | Rate Limit |
|---------|---------|----------------|---------------|------------|
| `kg:entity:create` | Create new entity | `{ type: EntityType, data: any }` | `ServiceResult<Entity>` | None |
| `kg:entity:get` | Get entity by ID | `{ id: string }` | `ServiceResult<Entity>` | None |
| `kg:entity:update` | Update entity | `{ id: string, data: any }` | `ServiceResult<Entity>` | None |
| `kg:entity:delete` | Delete entity | `{ id: string }` | `ServiceResult<boolean>` | None |
| `kg:entity:search` | Search entities | `SearchQuery` | `ServiceResult<SearchResult[]>` | None |
| `kg:entity:getByType` | Get entities by type | `{ type: EntityType, filters?: any }` | `ServiceResult<Entity[]>` | None |

**Entity Types:** `User`, `Contact`, `Company`, `Tag`, `Email`, `Phone`, `SocialProfile`, `Meeting`, `Call`, `Note`, `Activity`, `Setting`, `Preference`, `Consent`, `Integration`, `VideoConferencePlatform`, `EmailProvider`

### 2. Relationship Operations (Knowledge Graph)

**File:** `migrated/relationHandlers.ts` + `unifiedHandlers.ts`

| Channel | Purpose | Request Schema | Response Type | Rate Limit |
|---------|---------|----------------|---------------|------------|
| `kg:relation:create` | Create relation | `{ fromId: string, toId: string, type: string, properties?: any }` | `ServiceResult<Relation>` | None |
| `kg:relation:get` | Get relation by ID | `{ id: string }` | `ServiceResult<Relation>` | None |
| `kg:relation:delete` | Delete relation | `{ id: string }` | `ServiceResult<boolean>` | None |
| `kg:relation:traverse` | Traverse relations | `{ entityId: string, options?: TraverseOptions }` | `ServiceResult<Relation[]>` | None |
| `kg:relation:network` | Get entity network | `{ entityId: string, degrees?: number }` | `ServiceResult<NetworkGraph>` | None |

### 3. Search Operations (Knowledge Graph)

**File:** `migrated/searchHandlers.ts` + `unifiedHandlers.ts`

| Channel | Purpose | Request Schema | Response Type | Rate Limit |
|---------|---------|----------------|---------------|------------|
| `kg:search:semantic` | Semantic search | `{ query: string, options?: any }` | `ServiceResult<SearchResult[]>` | None |
| `kg:search:byEmail` | Find by email | `{ email: string }` | `ServiceResult<Entity[]>` | None |
| `kg:search:byPhone` | Find by phone | `{ phone: string }` | `ServiceResult<Entity[]>` | None |
| `kg:search:duplicates` | Find duplicates | `{ entityId: string }` | `ServiceResult<DuplicateGroup[]>` | None |
| `kg:search:fullText` | Full-text search | `{ query: string, entityTypes?: string[] }` | `ServiceResult<SearchResult[]>` | None |
| `company:search` | Company autocomplete | `{ query: string, limit?: number }` | `CompanySearchResult` | None |

### 4. Workflow Operations (Knowledge Graph)

**File:** `unifiedHandlers.ts`

| Channel | Purpose | Request Schema | Response Type | Rate Limit |
|---------|---------|----------------|---------------|------------|
| `kg:workflow:createContact` | Create contact with relations | `ContactCreationWorkflowOptions` | `ServiceResult<ContactCreationResult>` | None |
| `kg:workflow:mergeEntities` | Merge duplicate entities | `EntityMergeOptions` | `ServiceResult<EntityMergeResult>` | None |
| `kg:workflow:previewMerge` | Preview merge operation | `EntityMergeOptions` | `ServiceResult<MergePreview>` | None |
| `kg:workflow:findMergeCandidates` | Find merge candidates | `{ entityId: string, threshold?: number }` | `ServiceResult<Entity[]>` | None |
| `kg:workflow:import` | Bulk import data | `{ data: any, format: string }` | `ServiceResult<ImportResult>` | None |
| `kg:workflow:deduplicateAll` | Deduplicate all entities | None | `ServiceResult<DeduplicationResult>` | None |

### 5. Settings Operations (Knowledge Graph)

**File:** `migrated/settingsHandlers.ts` + `unifiedHandlers.ts`

| Channel | Purpose | Request Schema | Response Type | Rate Limit |
|---------|---------|----------------|---------------|------------|
| `kg:settings:get` | Get single setting | `{ key: string, user_id?: string }` | `ServiceResult<Setting>` | 500/min |
| `kg:settings:update` | Update setting | `{ key: string, value: any, user_id?: string }` | `ServiceResult<Setting>` | 100/min |
| `kg:settings:batch-update` | Batch update settings | `{ settings: Setting[], user_id?: string }` | `ServiceResult<Setting[]>` | 50/min |
| `kg:settings:delete` | Delete setting | `{ key: string, user_id?: string }` | `ServiceResult<boolean>` | 50/min |
| `kg:settings:get-all` | Get all settings | `{ user_id?: string }` | `ServiceResult<Setting[]>` | 100/min |
| `settings:get` | Legacy get setting | `string` (key) | `ServiceResult<Setting>` | None |

**Note:** Settings handlers use rate limiting to prevent abuse.

### 6. Gmail Integration

**File:** `gmailHandlers.ts`

| Channel | Purpose | Request Schema | Response Type | Rate Limit |
|---------|---------|----------------|---------------|------------|
| `gmail:getStatus` | Get connection status | None | `ServiceResult<GmailStatus>` | None |
| `gmail:startOAuth` | Start OAuth flow | None | `ServiceResult<OAuthStartResult>` | None |
| `gmail:completeOAuth` | Complete OAuth | `{ code: string, state: string }` | `ServiceResult<OAuthCompleteResult>` | None |
| `gmail:disconnect` | Disconnect Gmail | None | `ServiceResult<DisconnectResult>` | None |
| `gmail:getUserProfile` | Get user profile | None | `ServiceResult<UserProfile>` | None |
| `gmail:refreshToken` | Refresh OAuth token | None | `ServiceResult<TokenRefreshResult>` | None |
| `gmail:forceReloadCredentials` | Force reload credentials | None | `ServiceResult<{ reloaded: boolean }>` | None |

**Security:** All OAuth tokens stored in macOS Keychain using SecureConfigService.

### 7. Intelligence Operations (AI/LLM)

**File:** `unifiedHandlers.ts`

| Channel | Purpose | Request Schema | Response Type | Rate Limit |
|---------|---------|----------------|---------------|------------|
| `kg:intelligence:generateText` | Generate text with LLM | `{ prompt: string, options?: any }` | `ServiceResult<string>` | None |
| `kg:intelligence:enrichEntity` | Enrich entity with AI | `{ entityId: string, options?: any }` | `ServiceResult<Entity>` | None |
| `kg:intelligence:extractEntities` | Extract entities from text | `{ text: string, options?: any }` | `ServiceResult<Entity[]>` | None |
| `kg:intelligence:generateEmbedding` | Generate embedding | `{ text: string }` | `ServiceResult<Buffer>` | None |

**Models Used:**
- Text Generation: `Xenova/flan-t5-base` (580M params)
- Embeddings: `Xenova/all-MiniLM-L6-v2` (384 dimensions)

### 8. User Operations (Knowledge Graph)

**File:** `unifiedHandlers.ts`

| Channel | Purpose | Request Schema | Response Type | Rate Limit |
|---------|---------|----------------|---------------|------------|
| `kg:user:getCurrent` | Get current user | None | `ServiceResult<User>` | None |
| `kg:user:update` | Update user | `UserData` | `ServiceResult<User>` | None |
| `kg:user:getPreferences` | Get user preferences | None | `ServiceResult<Preference[]>` | None |
| `kg:user:setPreference` | Set preference | `{ key: string, value: any }` | `ServiceResult<Preference>` | None |

### 9. Contact Operations (Specialized)

**File:** `unifiedHandlers.ts`

| Channel | Purpose | Request Schema | Response Type | Rate Limit |
|---------|---------|----------------|---------------|------------|
| `contact:streamlined:create` | Streamlined contact creation | `{ streamlinedData: ContactFormData, workflowOptions: WorkflowOptions }` | `ServiceResult<ContactCreationResult>` | 10/min |
| `contact:streamlined:companyConfirmation` | Company confirmation workflow | `CompanyConfirmationParams` | `ServiceResult<any>` | None |
| `contact:getNotes` | Get contact notes | `{ contactId: string }` | `ServiceResult<Note[]>` | None |
| `contact:addNote` | Add note to contact | `{ contactId: string, content: string, title?: string, userId?: string }` | `ServiceResult<Note>` | None |
| `contact:deleteNote` | Delete note | `{ noteId: string }` | `ServiceResult<boolean>` | None |
| `contact:getRelationships` | Get contact relationships | `{ contactId: string }` | `ServiceResult<Relation[]>` | None |
| `contact:checkDuplicates` | Check for duplicates | `ContactDuplicateCheckParams` | `ServiceResult<DuplicateCheckResult>` | None |
| `contact:getDeduplicationConfig` | Get dedup config | None | `ServiceResult<DeduplicationConfig>` | None |

**Security:** `contact:streamlined:create` has rate limiting (10/min) and payload size limit (100KB).

### 10. System Operations

**File:** `unifiedHandlers.ts`

| Channel | Purpose | Request Schema | Response Type | Rate Limit |
|---------|---------|----------------|---------------|------------|
| `kg:system:isReady` | Check if KG services ready | None | `ServiceResult<SystemStatus>` | None |
| `kg:system:operation` | Execute system operation | `{ action: string, data?: any }` | `ServiceResult<any>` | None |
| `system:info` | Get system info | None | `SystemInfo` | None |
| `system:openExternal` | Open external URL | `string` (URL) | `boolean` | None |
| `data:deleteAll` | Delete all user data | None | `ServiceResult<DeleteAllResult>` | None |
| `getAvailablePrompts` | Get AI prompts | None | `ServiceResult<Prompt[]>` | None |

**CRITICAL:** `data:deleteAll` is a destructive operation with transaction safety and comprehensive logging.

### 11. Analytics Operations

**File:** `analyticsHandlers.ts`

| Channel | Purpose | Request Schema | Response Type | Rate Limit |
|---------|---------|----------------|---------------|------------|
| `analytics:track` | Track event | `{ event: string, properties?: any }` | `ServiceResult<any>` | None |
| `analytics:identify` | Identify user | `{ userId: string, traits?: any }` | `ServiceResult<any>` | None |

### 12. Version Checking

**File:** `migrated/updateHandlers.ts`

| Channel | Purpose | Request Schema | Response Type | Rate Limit |
|---------|---------|----------------|---------------|------------|
| `version:check` | Check for updates | None | `VersionCheckResult` | None |
| `version:getInfo` | Get current version | None | `VersionInfo` | None |
| `version:download` | Download update | `{ version: string }` | `DownloadResult` | None |
| `version:install` | Install update | None | `InstallResult` | None |
| `version:openReleases` | Open releases page | None | `boolean` | None |

## Deprecated Handlers ⚠️

The following handlers are **deprecated** and will be removed in future versions. Please migrate to the recommended alternatives.

| Deprecated Channel | Status | Replacement | Migration Deadline | Breaking Changes |
|--------------------|--------|-------------|-------------------|------------------|
| `settings:get` | ⚠️ DEPRECATED | `kg:settings:get` | Q2 2025 | Parameter format changed from string to object |
| `kg:settings:set` | ⚠️ DEPRECATED | `kg:settings:update` | Q2 2025 | Renamed for REST convention consistency |

### Deprecation Details

#### `settings:get` → `kg:settings:get`

**Reason:** Migrated to factory pattern with Zod validation and rate limiting.

**Before:**
```typescript
const result = await invoke('settings:get', 'theme');
```

**After:**
```typescript
const result = await invoke('kg:settings:get', {
  key: 'theme',
  user_id: currentUserId // optional
});
```

**Changes:**
- Now requires object parameter instead of string
- Adds optional `user_id` support for future multi-user scenarios
- Includes Zod schema validation
- Rate limited to 500 requests/minute
- Returns standardized ServiceResult

---

#### `kg:settings:set` → `kg:settings:update`

**Reason:** Naming consistency with REST conventions (POST = create, PUT = update).

**Before:**
```typescript
const result = await invoke('kg:settings:set', {
  key: 'theme',
  value: 'dark'
});
```

**After:**
```typescript
const result = await invoke('kg:settings:update', {
  key: 'theme',
  value: 'dark',
  user_id: currentUserId // optional
});
```

**Changes:**
- Handler renamed from `set` to `update`
- Adds optional `user_id` support
- Includes Zod schema validation
- Rate limited to 100 requests/minute

---

**Migration Guide:** See [IPC Handler Migration Guide](/docs/IPC_HANDLER_MIGRATION_GUIDE.md) for detailed migration instructions.

---

## Migration Status

### Migrated to Factory Pattern ✅
- `entityHandlers.ts` - Entity operations with Zod validation and rate limiting
- `relationHandlers.ts` - Relationship operations with Zod validation
- `searchHandlers.ts` - Search operations with Zod validation
- `settingsHandlers.ts` - Settings operations with Zod validation and rate limiting

### Pending Migration 🔄
- `gmailHandlers.ts` - Gmail integration (Phase 3)
- `linkedinHandlers.ts` - LinkedIn integration (Phase 3)
- `macContactHandlers.ts` - macOS Contacts (Phase 3)
- `analyticsHandlers.ts` - Analytics (Phase 3)
- `aiHandlers.ts` - AI operations (Phase 3)
- Workflow handlers in `unifiedHandlers.ts` (Phase 2 - In Progress)
- User handlers in `unifiedHandlers.ts` (Phase 2 - In Progress)
- Intelligence handlers in `unifiedHandlers.ts` (Phase 2 - In Progress)

## Handler Naming Conventions

### Pattern: `<domain>:<operation>`

**Domains:**
- `kg:` - Knowledge Graph core operations
- `kg:entity:` - Entity operations
- `kg:relation:` - Relationship operations
- `kg:search:` - Search operations
- `kg:workflow:` - Workflow orchestration
- `kg:intelligence:` - AI/LLM operations
- `kg:settings:` - Settings management
- `kg:user:` - User management
- `kg:system:` - System utilities
- `gmail:` - Gmail integration
- `linkedin:` - LinkedIn integration
- `contact:` - Contact-specific operations
- `company:` - Company operations
- `analytics:` - Analytics tracking
- `system:` - System utilities
- `data:` - Data operations
- `version:` - Version management

**Operations:**
- `create` - Create new resource
- `get` - Retrieve resource
- `update` - Update resource
- `delete` - Delete resource
- `search` - Search resources
- `getByType` - Get resources by type
- `traverse` - Traverse relationships
- `network` - Get network graph
- `semantic` - Semantic search
- `duplicates` - Find duplicates
- `merge` - Merge resources
- `import` - Bulk import
- `refresh` - Refresh data
- `disconnect` - Disconnect integration
- `forceReload` - Force reload data

## Error Handling Pattern

All handlers return `ServiceResult<T>`:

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

## Security Considerations

1. **Rate Limiting:** Settings handlers have rate limits to prevent abuse
2. **Payload Size Limits:** Contact creation limited to 100KB
3. **OAuth Security:** All OAuth tokens stored in macOS Keychain
4. **Transaction Safety:** `data:deleteAll` uses database transactions
5. **Input Validation:** All factory-pattern handlers use Zod schemas
6. **No SQL Injection:** All queries use prepared statements

## Testing Requirements

Each handler should have:
1. **Unit tests** - Handler logic in isolation
2. **Integration tests** - Full IPC roundtrip with services
3. **Error handling tests** - All error paths covered
4. **Rate limiting tests** - For handlers with rate limits

## Frontend Usage

```typescript
// Import from preload
const result = await window.kg.invoke('kg:entity:create', {
  type: 'Contact',
  data: { first_name: 'John', last_name: 'Doe' }
});

if (result.success) {
  console.log('Created entity:', result.data);
} else {
  console.error('Error:', result.error);
}
```

## Recent Changes

### 2025-10-06
- ✅ Added `gmail:forceReloadCredentials` handler for OAuth credential management
- ✅ Added `data:deleteAll` handler for privacy compliance
- ✅ Both handlers follow ServiceResult pattern
- ✅ Added to cleanup functions for proper shutdown
- ✅ TypeScript and ESLint validation passed

## Related Documentation

- `/docs/04-specification/01-service-architecture.md` - Service layer architecture
- `/docs/04-specification/02-data-architecture.md` - Knowledge Graph data model
- `/docs/CLAUDE.md` - Development patterns and best practices
- `/src/electron/handlers/ipcHandlerFactory.ts` - Factory pattern implementation

---

**Maintenance:** This registry should be updated whenever new IPC channels are added or existing ones are modified. Use `git blame` to track changes and their authors.
