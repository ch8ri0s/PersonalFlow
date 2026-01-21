# Data Model: Deduplication System Improvements

**Feature**: 009-dedup-improvements | **Date**: 2026-01-21

## Overview

This feature enhances the existing Knowledge Graph entity properties with hash-based deduplication keys. No new tables are created - data is stored as entity properties per the KG-first architecture.

## Entity Property Extensions

### Contact Entity Properties (Extended)

The following properties are added to Contact entities in the `properties` JSON column:

| Property | Type | Description | Validation |
|----------|------|-------------|------------|
| `primary_key` | string | SHA-256 hash (16 chars) of normalized primary identifier | `/^[a-f0-9]{16}$/` |
| `email_keys` | string[] | Array of SHA-256 hashes for each normalized email | Each: `/^[a-f0-9]{16}$/` |
| `phone_keys` | string[] | Array of SHA-256 hashes for each normalized phone | Each: `/^[a-f0-9]{16}$/` |

**Primary Key Generation**:
```
primary_key = truncate(sha256(normalize(first_name + last_name + primary_email)), 16)
```

**Secondary Key Generation**:
```
email_keys[i] = truncate(sha256(normalize(email[i])), 16)
phone_keys[i] = truncate(sha256(normalize(phone[i])), 16)
```

### Normalization Rules

| Field | Normalization |
|-------|---------------|
| first_name, last_name | lowercase, trim, collapse whitespace |
| email | lowercase, trim |
| phone | digits only (strip formatting), E.164 if international |

### Example Entity

```json
{
  "id": "ent_abc123",
  "type": "Contact",
  "name": "John Doe",
  "properties": {
    "first_name": "John",
    "last_name": "Doe",
    "primary_key": "a1b2c3d4e5f6a7b8",
    "email_keys": ["1234567890abcdef", "fedcba0987654321"],
    "phone_keys": ["abcdef1234567890"]
  }
}
```

## Index Strategy

### Existing Indexes (No Changes)

| Index | Columns | Purpose |
|-------|---------|---------|
| `idx_entities_type` | `type` WHERE `is_current = 1` | Entity type filtering |
| `idx_entities_name` | `name` WHERE `is_current = 1` | Name-based search |

### New Index (Primary Key Lookup)

| Index | Expression | Purpose |
|-------|------------|---------|
| `idx_entities_dedupe_primary_key` | `json_extract(properties, '$.primary_key')` WHERE `is_current = 1` AND `type = 'Contact'` | O(1) primary key hash lookup |

**Note**: Email/phone key arrays use `json_each()` for lookup without dedicated indexes (per research.md decision).

## State Transitions

Hash keys are computed at specific lifecycle events:

```
┌─────────────┐    create    ┌──────────────┐
│  New Data   │ ──────────▶  │ Hash Keys    │
│  (no keys)  │              │ Generated    │
└─────────────┘              └──────────────┘
                                   │
                                   │ update (name/email/phone change)
                                   ▼
                             ┌──────────────┐
                             │ Hash Keys    │
                             │ Regenerated  │
                             └──────────────┘
```

**Trigger Points**:
1. `ContactWorkflowService.createContact()` - Generate all keys on creation
2. `ContactWorkflowService.updateContact()` - Regenerate affected keys on update
3. `BulkImportService.importContacts()` - Batch generate keys during import

## Validation Rules

### DedupeKey Validation Schema (Zod)

```typescript
import { z } from 'zod';

const DedupeKeySchema = z.string().regex(/^[a-f0-9]{16}$/, 'Invalid dedupe key format');

const ContactDedupePropertiesSchema = z.object({
  primary_key: DedupeKeySchema.optional(),
  email_keys: z.array(DedupeKeySchema).optional(),
  phone_keys: z.array(DedupeKeySchema).optional(),
});
```

### Uniqueness Constraints

- `primary_key`: Should be unique across all Contact entities (hash collision rate ~1/2^64 with 16-char hex)
- `email_keys`: Individual hashes should match at most one contact's email
- `phone_keys`: Individual hashes should match at most one contact's phone

**Note**: These are soft constraints enforced by deduplication logic, not database UNIQUE constraints (to allow merge workflows).

## Query Patterns

### Exact Match by Primary Key

```sql
SELECT * FROM entities
WHERE type = 'Contact'
  AND is_current = 1
  AND json_extract(properties, '$.primary_key') = ?
```

### Match by Email Hash

```sql
SELECT e.* FROM entities e, json_each(e.properties, '$.email_keys') j
WHERE e.type = 'Contact'
  AND e.is_current = 1
  AND j.value = ?
```

### Match by Phone Hash

```sql
SELECT e.* FROM entities e, json_each(e.properties, '$.phone_keys') j
WHERE e.type = 'Contact'
  AND e.is_current = 1
  AND j.value = ?
```

## Atomic Update Pattern

```sql
UPDATE entities
SET properties = json_set(
  properties,
  '$.primary_key', ?1,
  '$.email_keys', json(?2),
  '$.phone_keys', json(?3)
),
updated_at = CURRENT_TIMESTAMP
WHERE id = ?4
```

## Relationships

No new relation types introduced. Hash keys are entity properties, not relationships.

## Migration Notes

- No schema migration required (properties are JSON)
- Existing contacts will have keys generated on first update or via backfill script
- Backfill is optional - deduplication gracefully handles missing keys
