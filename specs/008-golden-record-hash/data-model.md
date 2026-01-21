# Data Model: Golden Record Hash-Based Deduplication

**Feature**: 008-golden-record-hash
**Date**: 2025-12-18

## Entity Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                        Contact Entity                            │
│                    (entities table, type='Contact')              │
├─────────────────────────────────────────────────────────────────┤
│ id: string (UUID)                                               │
│ type: 'Contact'                                                 │
│ properties: {                                                   │
│   first_name: string                                            │
│   last_name: string                                             │
│   emails: [{ address, is_primary, type }]                       │
│   phones: [{ number, is_primary, type }]                        │
│   ...existing properties...                                     │
│                                                                 │
│   dedupe_keys: {                          ◄── NEW               │
│     primary_key: string (16-char hash)                          │
│     email_keys: string[] (hash per email)                       │
│     phone_keys: string[] (hash per phone)                       │
│     generated_at: ISO8601 timestamp                             │
│   }                                                             │
│ }                                                               │
│ created_at: datetime                                            │
│ updated_at: datetime                                            │
└─────────────────────────────────────────────────────────────────┘
```

## New Types

### DedupeKeySet

```typescript
/**
 * Collection of hash-based deduplication keys for a contact
 *
 * Stored in entities.properties.dedupe_keys
 */
interface DedupeKeySet {
  /**
   * Primary composite key: hash of primary email + primary phone
   * Format: SHA-256 truncated to 16 hex characters
   * Used for exact-match detection
   */
  primary_key: string;

  /**
   * Individual email hashes for partial matching
   * One hash per email address the contact has
   */
  email_keys: string[];

  /**
   * Individual phone hashes for partial matching
   * One hash per phone number the contact has
   */
  phone_keys: string[];

  /**
   * Timestamp when keys were last generated
   * Used for cache invalidation and debugging
   */
  generated_at: string; // ISO8601
}
```

### DedupeMatchResult

```typescript
/**
 * Result of a dedupe key lookup
 */
interface DedupeMatchResult {
  /**
   * Type of match found
   */
  matchType: 'exact' | 'email_only' | 'phone_only' | 'none';

  /**
   * IDs of matching entities
   */
  matchedEntityIds: string[];

  /**
   * Confidence level (1.0 for exact match, 0.8 for partial)
   */
  confidence: number;

  /**
   * Which key type matched
   */
  matchedKeyType: 'primary' | 'email' | 'phone' | null;
}
```

### Extended NormalizedEntity

```typescript
/**
 * Extension to existing NormalizedEntity interface
 */
interface NormalizedEntity {
  // ...existing fields...

  /**
   * Hash-based deduplication keys (optional for backward compatibility)
   * Generated during preprocessing if emails/phones present
   */
  dedupeKeys?: DedupeKeySet;
}
```

## Database Schema Changes

### No New Tables Required

This feature stores all data in the existing `entities` table using the `properties` JSON column, maintaining Knowledge Graph compliance.

### New Indexes

```sql
-- Primary dedupe key index for O(1) exact-match lookup
-- Only indexes Contact entities to minimize index size
CREATE INDEX IF NOT EXISTS idx_entities_dedupe_primary_key
ON entities((json_extract(properties, '$.dedupe_keys.primary_key')))
WHERE type = 'Contact' AND json_extract(properties, '$.dedupe_keys.primary_key') IS NOT NULL;
```

**Note**: Email and phone key arrays are queried using `json_each()` which doesn't benefit from traditional indexes. For large-scale deployments, consider a separate lookup table if performance becomes an issue.

## Validation Rules

### DedupeKeySet Validation (Zod Schema)

```typescript
import { z } from 'zod';

const DedupeKeySetSchema = z.object({
  primary_key: z.string().length(16).regex(/^[a-f0-9]+$/),
  email_keys: z.array(z.string().length(16).regex(/^[a-f0-9]+$/)),
  phone_keys: z.array(z.string().length(16).regex(/^[a-f0-9]+$/)),
  generated_at: z.string().datetime(),
}).strict();
```

### Business Rules

| Rule | Description | Enforcement |
|------|-------------|-------------|
| Key Format | All keys must be 16-character lowercase hex | Zod schema |
| Primary Key | Required if contact has email AND phone | Service logic |
| Email Keys | One per unique normalized email | Service logic |
| Phone Keys | One per unique normalized phone | Service logic |
| Regeneration | Keys regenerated on email/phone change | Event hook |
| Uniqueness | Primary key collision triggers duplicate detection | Service logic |

## State Transitions

```
┌─────────────────┐
│  Contact Created │
│  (no dedupe_keys)│
└────────┬────────┘
         │ generateKeys()
         ▼
┌─────────────────┐
│  Keys Generated  │
│  (dedupe_keys set)│
└────────┬────────┘
         │ email/phone modified
         ▼
┌─────────────────┐
│  Keys Stale      │
│  (needs regen)   │
└────────┬────────┘
         │ regenerateKeys()
         ▼
┌─────────────────┐
│  Keys Updated    │
│  (new hashes)    │
└─────────────────┘
```

## Query Patterns

### 1. Find Exact Match by Primary Key

```sql
SELECT * FROM entities
WHERE type = 'Contact'
  AND json_extract(properties, '$.dedupe_keys.primary_key') = ?;
```

### 2. Find Matches by Email Key

```sql
SELECT DISTINCT e.*
FROM entities e, json_each(e.properties, '$.dedupe_keys.email_keys') AS ek
WHERE e.type = 'Contact'
  AND ek.value = ?;
```

### 3. Find Matches by Phone Key

```sql
SELECT DISTINCT e.*
FROM entities e, json_each(e.properties, '$.dedupe_keys.phone_keys') AS pk
WHERE e.type = 'Contact'
  AND pk.value = ?;
```

### 4. Find All Contacts Without Keys (Migration)

```sql
SELECT * FROM entities
WHERE type = 'Contact'
  AND json_extract(properties, '$.dedupe_keys') IS NULL
LIMIT 100;
```

## Migration Considerations

### Backward Compatibility

- `dedupe_keys` property is optional
- Existing contacts continue to work without keys
- Migration generates keys for all existing contacts
- Services gracefully handle missing keys (fallback to fuzzy matching)

### Data Volume Estimates

| Metric | Estimate |
|--------|----------|
| Contacts per user | 1,000 - 100,000 |
| Keys per contact | ~5 (1 primary + 2 emails + 2 phones) |
| Key size | 16 bytes per key |
| Storage overhead | ~80 bytes per contact |
| Index size | ~16MB per 1M contacts |

## Relationships

This feature does not create new relationships. It extends the Contact entity properties and integrates with existing deduplication workflow.

```
Contact Entity ──┬── has dedupe_keys (property)
                 │
                 ├── has_email ──► Email Entity (existing)
                 │
                 └── has_phone ──► Phone Entity (existing)
```
