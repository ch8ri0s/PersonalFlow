# PersonalFlow CRM - Codebase Analysis Catalog

> Generated: 2026-02-17 | Branch: epic-6
> Comprehensive catalog of database queries, IPC routes, and error handling patterns.

---

## Table of Contents

1. [Database Query Catalog](#1-database-query-catalog)
2. [IPC API Route Map](#2-ipc-api-route-map)
3. [Error Handling Patterns](#3-error-handling-patterns)
4. [Cross-Cutting Summary](#4-cross-cutting-summary)

---

## 1. Database Query Catalog

### 1.1 Schema Overview

**Technology**: SQLite via `better-sqlite3-multiple-ciphers` with SQLCipher encryption

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `entities` | Core KG nodes | id, type, name, properties (JSON), embedding (BLOB), is_current, confidence |
| `relations` | Core KG edges | id, from_entity_id, to_entity_id, relation_type, properties (JSON), is_current |
| `observations` | Immutable audit records | id, entity_id, observed_at, observer_type, observation_type, data (JSON) |
| `integrations` | OAuth tokens/status | id, provider, user_email, status, metadata |
| `duplicate_groups` | Duplicate detection groups | id, entity_type, confidence_score, detection_method, status |
| `duplicate_group_members` | Members of duplicate groups | id, duplicate_group_id, entity_id, field_scores, is_representative |
| `merge_history` | Merge audit trail | id, source_entity_ids, target_entity_id, field_selections, is_undone |
| `contact_snapshots` | Pre-merge entity snapshots | id, entity_id, snapshot_data (JSON), snapshot_relationships (JSON) |
| `ai_suggestions` | AI-generated suggestions | id, suggestion_type, payload, confidence, status |
| `ai_suggestion_audit` | Suggestion audit trail | id, suggestion_id, action, user_id |
| `gmail_scan_state` | Gmail scan progress | id, status, last_page_token, emails_scanned, contacts_found |
| `gmail_scan_history` | Gmail scan history | id, started_at, emails_scanned, contacts_discovered, status |
| `data_source_scan_state` | Generic data source scan state | source_id, status, items_scanned, contacts_found |
| `data_source_scan_history` | Data source scan history | id, source_id, started_at, items_scanned, status |
| `navigation_history` | Entity visit tracking | id, entity_id, entity_type, visited_at |
| `dismissed_email_blocklist` | Blocked email suggestions | id, email_address, dismissed_at |

### 1.2 Indexes (30+)

**Entities table indexes**:
- `idx_entities_type`, `idx_entities_name`, `idx_entities_created`, `idx_entities_deleted`
- `idx_entities_type_current_created` (composite: type, is_current, created_at DESC)
- `idx_entities_name_lower` (case-insensitive name search)
- `idx_entities_email_extracted`, `idx_entities_phone_extracted`, `idx_entities_contact_company` (generated columns)
- `idx_entities_email_value`, `idx_entities_phone_value` (JSON expression indexes)
- `idx_entities_temporal` (valid_from, valid_to)
- `idx_entities_type_confidence_current`

**Relations table indexes**:
- `idx_relations_from`, `idx_relations_to`, `idx_relations_type`, `idx_relations_created`
- `idx_relations_covering` (covering index: from_entity_id, relation_type, to_entity_id, created_at, properties)
- `idx_relations_from_type`, `idx_relations_to_type_current` (composite)
- `idx_relations_works_at`, `idx_relations_has_email`, `idx_relations_has_phone`, etc.

**Specialized table indexes**: `idx_duplicate_groups_status`, `idx_merge_history_target`, `idx_suggestions_status`, etc.

### 1.3 Query Patterns by Operation

#### CRUD Operations

**Entity Create** (`EntityRepository.create`):
```sql
INSERT INTO entities (
  id, type, name, properties, confidence, source,
  encrypted_properties, embedding,
  is_current, created_at, updated_at, created_by, updated_by
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
```

**Entity Read** (`EntityReadService`):
```sql
SELECT * FROM entities WHERE id = ? AND deleted_at IS NULL
SELECT COUNT(*) as count FROM entities WHERE id = ? AND deleted_at IS NULL
```

**Entity Update** (`EntityUpdateService`):
```sql
UPDATE entities
SET name = ?, properties = ?, confidence = ?, source = ?,
    encrypted_properties = ?, embedding = ?, updated_at = CURRENT_TIMESTAMP
WHERE id = ? AND is_current = 1
```

**Soft Delete** (`EntityLifecycleService`):
```sql
UPDATE entities SET is_current = 0, valid_to = CURRENT_TIMESTAMP, deleted_at = CURRENT_TIMESTAMP
WHERE id = ? AND is_current = 1

UPDATE relations SET is_current = 0, valid_to = CURRENT_TIMESTAMP, deleted_at = CURRENT_TIMESTAMP
WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1
```

**Relation Create** (`RelationRepository.create`):
```sql
INSERT INTO relations (
  id, from_entity_id, to_entity_id, relation_type, properties,
  confidence, source, is_current, created_at, updated_at, created_by, updated_by
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
```

#### Graph Traversal (Recursive CTEs)

**Network Traversal** (`NetworkCTEQueryBuilder.ts`):
```sql
WITH RECURSIVE network(entity_id, relation_id, from_id, to_id, type, props, depth) AS (
  SELECT ? as entity_id, NULL, NULL, NULL, NULL, NULL, 0
  UNION ALL
  SELECT
    CASE WHEN r.from_entity_id = n.entity_id THEN r.to_entity_id ELSE r.from_entity_id END,
    r.id, r.from_entity_id, r.to_entity_id, r.relation_type, r.properties, n.depth + 1
  FROM network n
  JOIN relations r ON (r.from_entity_id = n.entity_id OR r.to_entity_id = n.entity_id)
  WHERE n.depth < ? AND r.is_current = 1
)
SELECT DISTINCT relation_id, from_id, to_id, type, props, confidence, source
FROM network WHERE relation_id IS NOT NULL
```

**Entity Network with Cycle Detection** (`EntityNetworkQueryBuilder.ts`):
```sql
WITH RECURSIVE network(entity_id, depth, path, ...) AS (
  SELECT e.id, 0, json_array(e.id), ...
  FROM entities e WHERE e.id = ? AND e.is_current = 1
  UNION ALL
  SELECT r.to_entity_id, n.depth + 1, json_insert(n.path, '$[#]', r.to_entity_id), ...
  FROM network n
  JOIN relations r ON r.from_entity_id = n.entity_id
  JOIN entities e ON e.id = r.to_entity_id
  WHERE n.depth < ? AND r.is_current = 1 AND e.is_current = 1
    AND NOT EXISTS (SELECT 1 FROM json_each(n.path) WHERE value = r.to_entity_id)
)
```

**Degree Connections** (`DegreeConnectionHelper.ts`):
- 1st degree: Direct relation count query
- 2nd degree: CTE with first_degree + second_degree excluding origin and first-degree nodes
- 3rd degree: Extended CTE with intermediate via2_id tracking

#### Search Operations

**Full-Text Search (FTS5)** (`FullTextSearchService.ts`):
```sql
SELECT e.*, f.rank FROM entities_fts f
JOIN entities e ON e.id = f.rowid
WHERE entities_fts MATCH ? AND e.is_current = 1 AND e.type IN (?, ?)
ORDER BY f.rank
```

**JSON Property Searches**:
```sql
SELECT * FROM entities WHERE type = 'Email'
  AND json_extract(properties, '$.address') = ? AND is_current = 1
```

### 1.4 Performance Configuration

**PRAGMAs** (`MainDatabaseService.ts`):
```sql
PRAGMA journal_mode = WAL
PRAGMA foreign_keys = ON
PRAGMA cache_size = -64000         -- 64MB cache
PRAGMA temp_store = MEMORY
PRAGMA mmap_size = 30000000000
PRAGMA synchronous = NORMAL
```

**Encryption PRAGMAs** (`DatabaseEncryptionService.ts`):
```sql
PRAGMA key = "x'<hex_key>'"
PRAGMA cipher = "aes-256-cbc"
PRAGMA kdf_iter = 256000
PRAGMA cipher_use_hmac = ON
PRAGMA cipher_hmac_algorithm = HMAC_SHA512
PRAGMA cipher_kdf_algorithm = PBKDF2_HMAC_SHA512
```

**Prepared Statement Cache**: LRU with 100-500 max entries, 30-minute TTL (`BaseRepository.ts`)

**Transactions**: Sync preferred via `withTransaction()`, async with BEGIN/COMMIT/ROLLBACK, nested via savepoints, retry on SQLITE_BUSY with exponential backoff

### 1.5 Safety

- All queries use parameterized prepared statements (no string interpolation)
- Foreign key constraints enforced
- CHECK constraints on enums (integration status, detection methods, confidence ranges)
- All N+1 patterns eliminated via CTEs and covering indexes

---

## 2. IPC API Route Map

### 2.1 Architecture

- **Handler Registration**: Factory pattern via `IPCHandlerFactory` (`src/electron/handlers/ipcHandlerFactory.ts`)
- **Handler Files**: 32 migrated files in `src/electron/handlers/migrated/`
- **Preload Bridge**: `src/main/preload.ts` exposes KG API via `contextBridge.exposeInMainWorld`
- **Security**: 55 whitelisted channel prefixes, Zod validation on all inputs, per-channel rate limiting
- **Request Flow**: Renderer hook -> `ipcRenderer.invoke()` -> preload whitelist -> handler factory (validate, rate-limit, audit) -> service facade -> repository -> SQLite

### 2.2 Routes by Domain

#### Entity Operations (`kg:entity:*`) — `entityHandlers.ts`

| Channel | Type | Rate | Service Method |
|---------|------|------|---------------|
| `kg:entity:create` | Write | 100/min | EntityServiceFacade.createEntity() |
| `kg:entity:createWithDuplicateCheck` | Write | 50/min | EntityServiceFacade.createEntityWithDuplicateCheck() |
| `kg:entity:get` | Read | 1000/min | EntityServiceFacade.getEntity() |
| `kg:entity:update` | Write | 100/min | EntityServiceFacade.updateEntity() |
| `kg:entity:delete` | Write | 50/min | EntityServiceFacade.deleteEntity() |
| `kg:entity:getCascadeImpact` | Read | 100/min | EntityServiceFacade.getCascadeImpact() |
| `kg:entity:restore` | Write | 50/min | EntityServiceFacade.restoreEntity() |
| `kg:entity:search` | Read | 200/min | EntityServiceFacade.searchEntities() |
| `kg:entity:getByType` | Read | 200/min | EntityServiceFacade (via legacy) |
| `kg:entity:query` | Read | 200/min | EntityServiceFacade.queryEntities() |
| `kg:entity:getBatch` | Read | 50/min | EntityServiceFacade.getEntitiesByIds() |
| `kg:entity:navigation` | Read | 1000/min | EntityServiceFacade.getEntityNavigation() |

#### Relationship Operations (`kg:relation:*`) — `relationHandlers.ts`

| Channel | Type | Rate | Service Method |
|---------|------|------|---------------|
| `kg:relation:create` | Write | 100/min | RelationshipService.createRelation() |
| `kg:relation:get` | Read | 500/min | RelationshipService.getRelations() |
| `kg:relation:delete` | Write | 50/min | RelationshipService.deleteRelation() |
| `kg:relation:traverse` | Read | 100/min | RelationshipService.traverseRelations() |
| `kg:relation:network` | Read | 50/min | RelationshipService.getEntityNetwork() |
| `kg:relation:query` | Read | 200/min | RelationshipService.queryRelations() |
| `kg:relation:getBatch` | Read | 50/min | RelationshipService.getBatchRelationships() |

#### Search Operations (`kg:search:*`) — `searchHandlers.ts`

| Channel | Type | Rate | Service Method |
|---------|------|------|---------------|
| `kg:search:by-name` | Read | 200/min | SearchService.searchByName() |
| `kg:search:by-email` | Read | 200/min | SearchService.findByEmail() |
| `kg:search:byPhone` | Read | 200/min | SearchService.findByPhone() |
| `kg:search:fullText` | Read | 200/min | SearchService.searchByName() |
| `kg:search:quick` | Read | 300/min | SearchService.quickSearch() |
| `kg:search:semantic` | Read | 100/min | SearchService.semanticSearch() |
| `kg:search:duplicates` | Read | 50/min | SearchService.findDuplicates() |
| `kg:search:companyDashboard` | Read | 100/min | SearchService.getCompanyDashboard() |
| `kg:search:findPath` | Read | 100/min | SearchService.findPath() |
| `kg:search:findAllPaths` | Read | 50/min | SearchService.findAllPaths() |
| `kg:search:getConnectionDegrees` | Read | 100/min | SearchService.getConnectionDegrees() |
| `kg:search:getConnectionsByDegree` | Read | 100/min | SearchService.getConnectionsByDegree() |

#### Workflow Operations (`kg:workflow:*`)

| Channel | Type | Rate | Service Method |
|---------|------|------|---------------|
| `kg:workflow:createContact` | Write | 10/min | ContactWorkflowService.createContact() |
| `kg:workflow:updateContact` | Write | 50/min | ContactWorkflowService.updateContact() |
| `kg:workflow:mergeEntities` | Write | 10/min | ContactWorkflowService.mergeEntities() |
| `kg:workflow:previewMerge` | Read | 20/min | Internal preview |
| `kg:workflow:findMergeCandidates` | Read | 50/min | Internal query |
| `kg:workflow:deduplicateAll` | Write | 5/min | Batch deduplication |
| `kg:workflow:import` | Write | 5/min | ImportWorkflowService.import() |

#### Settings Operations (`kg:settings:*`) — `settingsHandlers.ts`

| Channel | Type | Rate | Service Method |
|---------|------|------|---------------|
| `kg:settings:get` | Read | 500/min | SettingsService.getSetting() |
| `kg:settings:update` | Write | 100/min | SettingsService.setSetting() |
| `kg:settings:batch-update` | Write | 50/min | SettingsService.setSetting() (batch) |
| `kg:settings:delete` | Write | 50/min | SettingsService.deleteSetting() |
| `kg:settings:get-all` | Read | 100/min | SettingsService.getAllSettings() |
| `kg:settings:get-database-info` | Read | 60/min | SettingsService.getDatabaseInfo() |
| `kg:settings:show-database-folder` | Action | 10/min | shell.showItemInFolder() |
| `kg:settings:get-encryption-status` | Read | 60/min | SettingsService.getEncryptionStatus() |
| `kg:settings:export-database` | Action | 5/min | WAL checkpoint + file copy |

#### User Operations (`kg:user:*`) — `userHandlers.ts`

| Channel | Type | Rate | Service Method |
|---------|------|------|---------------|
| `kg:user:getCurrent` | Read | 100/min | UserService.getCurrentUser() |
| `kg:user:update` | Write | 20/min | UserService.updateUser() |
| `kg:user:getPreferences` | Read | 100/min | UserService.getUserPreferences() |
| `kg:user:setPreference` | Write | 50/min | UserService.setUserPreference() |

#### Intelligence Operations (`kg:intelligence:*`) — `intelligenceHandlers.ts`

| Channel | Type | Rate | Service Method |
|---------|------|------|---------------|
| `kg:intelligence:generateText` | Action | 30/min | IntelligenceService.generateText() |
| `kg:intelligence:enrichEntity` | Action | 20/min | IntelligenceService.enrichEntity() |
| `kg:intelligence:extractEntities` | Action | 30/min | IntelligenceService.extractEntities() |
| `kg:intelligence:generateEmbedding` | Action | 100/min | IntelligenceService.generateEmbedding() |
| `kg:intelligence:extraction:enqueue` | Write | 30/min | Queue extraction task |
| `kg:intelligence:extraction:status` | Read | 100/min | Get queue state |
| `kg:intelligence:extraction:cancel` | Write | 30/min | Cancel queued task |
| `kg:intelligence:extraction:result` | Read | 60/min | Poll extraction result |
| `kg:intelligence:embedding:enqueue` | Write | 30/min | Queue embedding |
| `kg:intelligence:embedding:status` | Read | 100/min | Get queue state |
| `kg:intelligence:embedding:coverage` | Read | 100/min | Embedding coverage stats |
| `kg:intelligence:embedding:backfill` | Action | 10/min | Backfill missing embeddings |

#### Contact Operations (`contact:*`)

| Channel | Type | Rate | Purpose |
|---------|------|------|---------|
| `contact:getDetail` | Read | 200/min | Full contact + hydrated relations |
| `contact:batchLastInteractions` | Read | 50/min | Batch fetch last interactions |
| `contact:updateTags` | Write | 100/min | Add/remove/set tags |
| `contact:getAvailableTags` | Read | 100/min | Tag autocomplete list |
| `contact:bulkUpdateTags` | Write | 50/min | Batch tag update |
| `contact:getNotes` | Read | 100/min | Get contact notes |
| `contact:addNote` | Write | 50/min | Create note |
| `contact:deleteNote` | Write | 50/min | Delete note |
| `contact:updateEmployment` | Write | 50/min | Update employment relation |
| `contact:getRelationships` | Read | 100/min | Get all relations |
| `contact:bulkDelete` | Write | 20/min | Soft-delete multiple |
| `contact:bulkExport` | Action | 20/min | Export to CSV/JSON/vCard |
| `contact:import` | Write | 10/min | Import contacts |
| `contact:export` | Action | 20/min | Export contacts |
| `contact:enhance` | Action | 20/min | AI enhance contact |
| `contact:addContactMethod` | Write | 50/min | Add email/phone |
| `contact:checkDuplicates` | Read | 50/min | Check for duplicates |

#### Duplicate & Merge Operations

**Duplicate Detection** (`duplicate:*`) — `duplicateHandlers.ts`:

| Channel | Type | Rate | Purpose |
|---------|------|------|---------|
| `duplicate:find-all` | Read | 50/min | Find all duplicates of type |
| `duplicate:find-for-entity` | Read | 50/min | Find duplicates for entity |
| `duplicate:get-groups` | Read | 100/min | Query duplicate groups |
| `duplicate:get-group` | Read | 100/min | Get group details + members |
| `duplicate:create-batch` | Write | 20/min | Create merge batch |
| `duplicate:mark-reviewed` | Write | 50/min | Mark as merged/kept separate |
| `duplicate:dismiss` | Write | 50/min | Dismiss duplicate pair |
| `duplicate:check-single` | Read | 100/min | Check one entity for dupes |
| `duplicate:run-scan` | Action | 5/min | Trigger background scan |
| `duplicate:get-suggestions` | Read | 100/min | Get suggested duplicates |

**Merge Execution** (`merge:*`) — `mergeHandlers.ts`:

| Channel | Type | Rate | Purpose |
|---------|------|------|---------|
| `merge:preview` | Read | 100/min | Show merge result |
| `merge:validate` | Read | 100/min | Validate merge inputs |
| `merge:execute` | Write | 20/min | Execute merge |
| `merge:undo` | Write | 50/min | Undo merge within TTL |
| `merge:can-undo` | Read | 100/min | Check undo availability |
| `merge:get-history` | Read | 50/min | Get merge history |
| `merge:get-recent` | Read | 100/min | Get recent merges |
| `merge:create-snapshot` | Write | 50/min | Create pre-merge snapshot |
| `merge:get-snapshots` | Read | 100/min | Get entity snapshots |
| `merge:restore-from-snapshot` | Write | 20/min | Restore to snapshot |
| `merge:execute-with-selections` | Write | 20/min | N-way merge with field pick |
| `merge:preview-with-selections` | Read | 100/min | Preview N-way merge |

#### Integration Operations

**Gmail** (`gmail:*`) — `gmailHandlers.ts`:

| Channel | Type | Rate | Purpose |
|---------|------|------|---------|
| `gmail:startOAuth` | Action | 10/min | Start OAuth flow |
| `gmail:completeOAuth` | Write | 10/min | Complete OAuth |
| `gmail:disconnect` | Write | 10/min | Revoke token |
| `gmail:getStatus` | Read | 100/min | Auth status |
| `gmail:getUserProfile` | Read | 100/min | Get Gmail profile |
| `gmail:getRecentEmails` | Read | 50/min | Get recent emails |
| `gmail:scan:start` | Action | 5/min | Start email scan |
| `gmail:scan:progress` | Read | 100/min | Poll scan progress |
| `gmail:scan:cancel` | Write | 20/min | Cancel scan |
| `gmail:getContactSuggestions` | Read | 100/min | Paginate suggestions |
| `gmail:rejectSuggestion` | Write | 50/min | Reject suggestion |

**LinkedIn** (`linkedin:*`) — `linkedinHandlers.ts`:

| Channel | Type | Rate | Purpose |
|---------|------|------|---------|
| `linkedin:startOAuth` | Action | 10/min | Start OAuth |
| `linkedin:disconnect` | Write | 10/min | Revoke access |
| `linkedin:getStatus` | Read | 100/min | Auth status |
| `linkedin:getUserProfile` | Read | 100/min | Get LI profile |
| `linkedin:getConnections` | Read | 50/min | Get connections |

**Mac Contacts** (`macContacts:*`) — `macContactHandlers.ts`:

| Channel | Type | Rate | Purpose |
|---------|------|------|---------|
| `macContacts:getPermissionStatus` | Read | 100/min | Permission state |
| `macContacts:requestPermission` | Action | 10/min | Request permission |
| `macContacts:import` | Write | 20/min | Import from Contacts |
| `macContacts:sync` | Write | 20/min | Sync to Contacts app |
| `macContacts:getSyncStates` | Read | 100/min | Get sync states |

**Connectors** (`connector:*`) — `connectorHandlers.ts`:

| Channel | Type | Rate | Purpose |
|---------|------|------|---------|
| `connector:list` | Read | 100/min | List installed connectors |
| `connector:authenticate` | Write | 20/min | Authenticate connector |
| `connector:disconnect` | Write | 20/min | Disconnect |
| `connector:sync` | Action | 10/min | Trigger sync |
| `connector:get-health` | Read | 100/min | Get connector health |
| `connector:get-all-health` | Read | 100/min | Get all health stats |
| `connector:get-analytics` | Read | 100/min | Get usage analytics |

#### Privacy & Consent (`kg:privacy:*`) — `privacyHandlers.ts`

| Channel | Type | Rate | Purpose |
|---------|------|------|---------|
| `kg:privacy:hasConsent` | Read | 100/min | Check consent granted |
| `kg:privacy:getConsents` | Read | 100/min | Get all consents |
| `kg:privacy:getConsentHistory` | Read | 100/min | Get consent audit trail |
| `kg:privacy:grantConsent` | Write | 50/min | Grant consent |
| `kg:privacy:revokeConsent` | Write | 50/min | Revoke consent |
| `kg:privacy:setTelemetryEnabled` | Write | 50/min | Enable/disable telemetry |
| `kg:privacy:getAuditLog` | Read | 100/min | Get audit trail |
| `kg:privacy:exportAuditLog` | Action | 20/min | Export audit logs |
| `kg:privacy:getNetworkAllowlist` | Read | 100/min | Get allowed domains |

#### Suggestions (`suggestion:*`) — `suggestionHandlers.ts`

| Channel | Type | Rate | Purpose |
|---------|------|------|---------|
| `suggestion:list` | Read | 100/min | List AI suggestions |
| `suggestion:approve` | Write | 50/min | Accept suggestion |
| `suggestion:defer` | Write | 50/min | Defer suggestion |
| `suggestion:dismiss` | Write | 50/min | Reject suggestion |
| `suggestion:bulkApprove` | Write | 30/min | Batch approve |
| `suggestion:bulkDismiss` | Write | 30/min | Batch reject |
| `suggestion:counts` | Read | 100/min | Get status counts |
| `suggestion:isEmailBlocked` | Read | 100/min | Check email blocklist |

#### Navigation & Bookmarks

**Navigation** (`navigation:*`) — `navigationHandlers.ts`:

| Channel | Type | Rate | Purpose |
|---------|------|------|---------|
| `navigation:trackVisit` | Write | 100/min | Record entity visit |
| `navigation:getRecent` | Read | 100/min | Get recently visited |
| `navigation:getFrequent` | Read | 100/min | Get frequently visited |
| `navigation:clearHistory` | Write | 10/min | Clear all history |

**Bookmarks** (`bookmark:*`) — `bookmarkHandlers.ts`:

| Channel | Type | Rate | Purpose |
|---------|------|------|---------|
| `bookmark:savePath` | Write | 50/min | Save relationship path |
| `bookmark:getPaths` | Read | 100/min | List saved paths |
| `bookmark:deletePath` | Write | 50/min | Delete path |
| `bookmark:validatePath` | Read | 100/min | Verify path still exists |

#### Export (`export:*`) — `exportHandlers.ts`

| Channel | Type | Rate | Purpose |
|---------|------|------|---------|
| `export:toCsv` | Action | 20/min | Export to CSV |
| `export:toVCard` | Action | 20/min | Export to vCard |
| `export:getFields` | Read | 100/min | Get export field options |

#### Company (`company:*`) — `companyHandlers.ts`

| Channel | Type | Rate | Purpose |
|---------|------|------|---------|
| `company:search` | Read | 100/min | Search companies |
| `company:getContacts` | Read | 100/min | Get company employees |
| `company:autoTagContacts` | Write | 20/min | Tag all employees |
| `company:bulkEnrichment` | Action | 10/min | Enrich multiple companies |

#### Analytics & Metrics

| Channel | Type | Rate | Purpose |
|---------|------|------|---------|
| `analytics:track` | Write | 200/min | Track event |
| `analytics:page` | Write | 200/min | Track page view |
| `analytics:getStatus` | Read | 100/min | Get analytics status |
| `metrics:get` | Read | 100/min | Get single metric |
| `metrics:getAll` | Read | 100/min | Get all metrics |
| `metrics:exportJSON` | Action | 20/min | Export as JSON |
| `metrics:exportPrometheus` | Action | 20/min | Export Prometheus format |

#### AI & System

| Channel | Type | Rate | Purpose |
|---------|------|------|---------|
| `ai:getStatus` | Read | 100/min | Get AI provider status |
| `ai:generateText` | Action | 30/min | Generate text |
| `ai:extractEntities` | Action | 30/min | Extract entities |
| `ai:generateEmbedding` | Action | 100/min | Generate embedding |
| `kg:system:isReady` | Read | 100/min | Check services initialized |
| `system:openExternal` | Action | 50/min | Open URL in browser |
| `app:getNetworkStatus` | Read | 100/min | Get network connectivity |
| `version:check` | Read | 20/min | Check for updates |
| `version:getInfo` | Read | 100/min | Get current version |

### 2.3 Main-to-Renderer Events

| Channel | Trigger | Purpose |
|---------|---------|---------|
| `kg:change` | DB mutation | Entity/relation change notifications |
| `sync-progress` | During sync | Sync operation progress |
| `import-progress` | During import | Bulk import progress |
| `gmail:scan:progress` | During scan | Gmail scan progress |
| `gmail:scan:suggestionsCreated` | After scan | Gmail suggestions ready |
| `datasource:${id}:scan:progress` | During scan | Data source scan progress |
| `linkedin:profileCandidates` | On enrichment | LinkedIn enrichment candidates |
| `update-available` | On check | App update found |
| `update-downloaded` | After download | Update ready to install |
| `download-progress` | During download | Update download progress |
| `app:networkStatusChanged` | On change | Network connectivity changed |
| `services-ready` | On startup | All services initialized |

### 2.4 Representative Request Flows

**`kg:workflow:createContact`** — Multi-step contact creation:
```
Renderer Modal (multi-step data collection)
  → ipcRenderer.invoke('kg:workflow:createContact', contactData)
  → IPCHandlerFactory: Zod validate → rate limit → audit log
  → ContactWorkflowService.createContact()
    → BEGIN transaction
    → EntityService.createEntity('Contact', {first_name, last_name, ...})
    → For each email: Create Email entity + has_email relation
    → For each phone: Create Phone entity + has_phone relation
    → If company: Create/find Company + works_at relation
    → COMMIT
  → transformEntityToContact() (hydrate with emails, phones)
  ← {success: true, data: Contact}
```

**`kg:search:semantic`** — AI embedding search:
```
Renderer search bar
  → ipcRenderer.invoke('kg:search:semantic', {query, entity_types, limit})
  → SearchServiceFacade.semanticSearch()
    → IntelligenceService.generateEmbedding(query)
    → Vector similarity search against entity embeddings
    → Rank by relevance, filter by type, apply limit
  ← {entities: [...], total: N, scores: [...]}
```

**`merge:execute`** — Duplicate merge:
```
Renderer merge UI
  → ipcRenderer.invoke('merge:execute', {primaryId, duplicateIds, fieldSelections})
  → MergeOperationsService.execute()
    → BEGIN transaction
    → Create snapshots of all entities
    → Update primary entity with selected fields
    → Redirect all relations from duplicates to primary
    → Soft-delete duplicate entities
    → Record in merge_history
    → Update duplicate_group status = 'merged'
    → COMMIT
  ← {success: true, data: MergedEntity, mergeId: uuid}
  → Toast with undo button (10-second window)
```

---

## 3. Error Handling Patterns

### 3.1 Custom Error Classes

**File**: `src/utils/errors.ts`

| Error Class | Fields | Usage |
|-------------|--------|-------|
| `ValidationError` | `details: object` | Input/data validation failures |
| `DatabaseError` | `details: object` | Database operation failures |
| `ServiceError` | `code: string, context: object` | Service-layer failures |
| `NetworkError` | `statusCode: number` | Network operation failures |
| `AuthenticationError` | — | Authentication failures |
| `SecurityError` | `context: object` | Security violations |

### 3.2 ServiceResult Pattern (Primary)

**File**: `src/utils/ServiceResultBuilder.ts`

All async operations return `ServiceResult<T>`:
```typescript
interface ServiceResult<T> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  code?: number;
  metadata?: Record<string, any>;
}
```

**Builder methods**:
- `ServiceResultBuilder.success<T>(data)` — Create success result
- `ServiceResultBuilder.error<T>(error)` — Create error result
- `ServiceResultBuilder.fromError<T>(caught)` — Convert caught exception
- `ServiceResultBuilder.fromValidation<T>()` — Convert Zod validation result
- `ServiceResultBuilder.chain<T, U>()` — Chain operations with error propagation
- `ServiceResultBuilder.transform<T, U>()` — Transform with error catching

### 3.3 IPC Error Handler

**File**: `src/utils/ipcErrorHandler.ts`

**Error codes** (maps to HTTP-like codes):
| Code | Meaning |
|------|---------|
| 400 | VALIDATION_ERROR |
| 404 | NOT_FOUND |
| 422 | OPERATION_FAILED |
| 429 | RATE_LIMIT_EXCEEDED |
| 500 | INTERNAL_ERROR |
| 503 | SERVICE_UNAVAILABLE |
| 520 | UNKNOWN_ERROR |

**Utilities**:
- `createSuccessResult()` / `createErrorResult()` — Standardized responses
- `validateRequiredParams()` — Parameter presence validation
- `validateParamTypes()` — Type checking with error creation
- `withServiceCall()` — Wraps service calls with auto error handling
- `extractErrorMessage()` — Safely extracts error messages from unknown
- `determineErrorCode()` — Maps error type to HTTP-like code

### 3.4 Modern Error Handling Utilities

**File**: `src/utils/modernErrorHandling.ts`

Migration helpers for moving from throw-based to result-based patterns:
- `safeExecute(fn)` — Wraps async operations, returns ServiceResult
- `failIf(condition, message)` — Conditional error creation
- `requireValue(value, name)` — Guard against null/undefined
- `isServiceResult()` / `unwrapResult()` — Type guards
- `chainResults()` — Chain multiple async ServiceResult operations
- `ErrorMigrationHelpers.requireParam()` / `.validateCondition()` / `.requireService()`

### 3.5 IPC Handler Factory Error Handling

**File**: `src/electron/handlers/ipcHandlerFactory.ts` (~200 lines of error handling)

Processing pipeline with error handling at each stage:
1. Channel whitelist validation
2. Payload size validation
3. Audit logging
4. Rate limiting (returns `{ allowed, retryAfter? }`)
5. Authentication check
6. Input validation via Zod schema → returns VALIDATION_ERROR (400)
7. Handler execution in try-catch
8. Metrics tracking
9. Structured error logging (requestId, correlationId, duration, userId)

**Error sanitization**:
- `sanitizeErrorForClient()` — Prevents internal error leakage
- `sanitizeParams()` — Removes sensitive data from logs
- `formatValidationErrors()` — Zod error formatting

### 3.6 UI Error Handling

**Error Boundaries** (`src/renderer/src/components/ErrorBoundary/`):
- `ComponentErrorBoundary` — Catches render errors, shows inline error UI with retry button, optional `onError` callback
- `AsyncErrorBoundary` — Adds loading state support, dev-only stack trace display

**Toast Notifications** (`src/renderer/src/hooks/app/useToast.ts`, ~400 lines):
- `error()` — Shows error toast (6s duration, red styling, alert role)
- `promise()` — Async operation toast with success/error states
- `getSafeErrorMessage()` — Whitelist of safe error patterns (network, timeout, not found, invalid, required, permission); generic fallback for unsafe errors
- XSS prevention via `sanitizeContent()`
- Toast deduplication by ID
- Content length truncation

### 3.7 Validation

**File**: `src/electron/validation/schemas.ts`

Uses **Zod** for runtime schema validation:
- Entity type schema with enum validation
- Field-specific schemas (Contact, Company, etc.)
- Common schemas (UUID, email, date)
- `safeParse()` returns detailed Zod error issues on failure

### 3.8 Error Propagation Chain

```
Database Error (SQLite)
  → Repository catch → log error context → throw DatabaseError
  → Service catch → log with operation context → return ServiceResult.error()
  → IPC Handler Factory catch → sanitize → structured log → return {success: false, error, code}
  → Preload bridge → pass through
  → Renderer hook → check success → toast.error() with safe message
  → Error Boundary (if unhandled) → fallback UI with retry
```

### 3.9 Consistency Findings

**Strong patterns (consistent)**:
- `ServiceResult<T>` return type across all service methods
- Try-catch with structured logging at every layer
- Zod validation on all IPC inputs
- Sanitized error messages (no internal details leak to UI)
- Request tracing via requestId/correlationId on all IPC calls

**Inconsistencies**:
- Some handlers `throw` errors (e.g., `exportHandlers.ts:34`) while most return `ServiceResult`
- Error message detail levels vary between services
- Some background tasks have unhandled promise rejections (`.catch()` patterns that don't await)
- Database constraint violations not specifically handled in some services

**No silent failures found** — all error paths either return ServiceResult with error, throw with logging, or log warning and continue gracefully.

---

## 4. Cross-Cutting Summary

### By the Numbers

| Dimension | Count |
|-----------|-------|
| Database tables | 16 |
| Database indexes | 30+ |
| Database migrations | 24 |
| IPC channels | 150+ |
| Handler files | 32 |
| Core service facades | 7 |
| Specialized services | 20+ |
| Custom error classes | 6 |
| Zod validation schemas | 40+ |
| Main→renderer events | 15+ |

### Architecture Strengths

1. **All queries parameterized** — no SQL injection risk
2. **Centralized IPC factory** — consistent validation, rate limiting, audit logging, error handling
3. **ServiceResult pattern** — uniform error propagation across all layers
4. **Error sanitization** — internal details never leak to UI
5. **Covering indexes** — eliminate table lookups for common queries
6. **CTE-based graph traversal** — eliminates N+1 patterns with cycle detection
7. **Encryption at rest** — SQLCipher with AES-256 and PBKDF2 key derivation
8. **Soft delete everywhere** — enables undo with TTL window

### Areas for Improvement

1. **Handler inconsistency**: Some handlers throw while others return ServiceResult — standardize to ServiceResult
2. **Unhandled promise rejections**: A few background tasks lack proper `.catch()` handling
3. **Database constraint errors**: Not specifically caught in some services — could provide better user feedback
4. **Error detail variance**: Error message granularity varies between services

### Key File Reference

| Component | Path |
|-----------|------|
| Core schema | `src/database/migrations/20251001000000-create-kg-core-tables.ts` |
| Base repository | `src/repositories/BaseRepository.ts` |
| Entity repository | `src/repositories/EntityRepository.ts` |
| IPC handler factory | `src/electron/handlers/ipcHandlerFactory.ts` |
| Preload bridge | `src/main/preload.ts` |
| Error classes | `src/utils/errors.ts` |
| ServiceResult builder | `src/utils/ServiceResultBuilder.ts` |
| IPC error handler | `src/utils/ipcErrorHandler.ts` |
| Modern error handling | `src/utils/modernErrorHandling.ts` |
| Network CTE builder | `src/services/kg/relationship/helpers/NetworkCTEQueryBuilder.ts` |
| Degree connections | `src/services/kg/search/helpers/DegreeConnectionHelper.ts` |
| Full-text search | `src/services/kg/search/FullTextSearchService.ts` |
| Main DB service | `src/main/db/MainDatabaseService.ts` |
| Encryption service | `src/services/database/security/DatabaseEncryptionService.ts` |
| Toast notifications | `src/renderer/src/hooks/app/useToast.ts` |
| Error boundaries | `src/renderer/src/components/ErrorBoundary/` |
| Validation schemas | `src/electron/validation/schemas.ts` |
