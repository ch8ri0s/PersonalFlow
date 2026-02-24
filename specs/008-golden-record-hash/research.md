# Research: Golden Record Hash-Based Deduplication

**Feature**: 008-golden-record-hash
**Date**: 2025-12-18

## Research Topics

### 1. Hash Algorithm Selection

**Decision**: SHA-256 (truncated to 16 characters for storage efficiency)

**Rationale**:
- SHA-256 is cryptographically secure with negligible collision probability (1 in 2^128)
- Node.js crypto module provides native, high-performance implementation
- 16-character hex truncation (64 bits) still provides 1 in 2^64 collision probability - more than sufficient for CRM scale
- SHA-1 considered but rejected (deprecated since 2017 collision attacks)

**Alternatives Considered**:
| Algorithm | Pros | Cons | Decision |
|-----------|------|------|----------|
| SHA-1 | Fast, widely used | Cryptographically broken | Rejected |
| SHA-256 | Secure, native Node.js | 64 chars output | **Selected** (with truncation) |
| SHA-512 | More secure | Overkill, larger output | Rejected |
| xxHash | Very fast | Not in Node.js stdlib | Rejected |
| MurmurHash | Fast | Not cryptographic | Rejected |

**Implementation**:
```typescript
import { createHash } from 'crypto';

function generateDedupeKey(normalizedValue: string): string {
  return createHash('sha256')
    .update(normalizedValue)
    .digest('hex')
    .slice(0, 16); // 64-bit truncation
}
```

### 2. Normalization Strategy

**Decision**: Reuse existing EmailNormalizer and PhoneNormalizer classes

**Rationale**:
- EmailNormalizer already handles: lowercase, trim, +alias stripping
- PhoneNormalizer already handles: E.164 format, extension removal, country code normalization
- Consistent with existing deduplication pipeline
- No duplication of normalization logic

**Key Normalization Rules**:

| Field | Normalization | Example Input | Normalized Output |
|-------|--------------|---------------|-------------------|
| Email | lowercase, trim, strip +alias | "JOHN+work@Gmail.COM " | "john@gmail.com" |
| Phone | E.164, digits only, preserve + | "(555) 123-4567" | "+15551234567" |

**Composite Key Format**: `{normalized_email}|{normalized_phone}`

### 3. Multi-Key Strategy

**Decision**: Generate multiple keys per contact for comprehensive matching

**Rationale**:
- Contacts often have multiple emails/phones
- Single composite key misses partial matches
- Individual keys enable email-only or phone-only matching

**Key Types**:

| Key Type | Format | Purpose |
|----------|--------|---------|
| `primary_key` | hash(primaryEmail + "\|" + primaryPhone) | Exact match on primary identifiers |
| `email_keys[]` | hash(email) for each email | Match by any email |
| `phone_keys[]` | hash(phone) for each phone | Match by any phone |

**Storage Schema** (in `entities.properties`):
```json
{
  "dedupe_keys": {
    "primary_key": "a1b2c3d4e5f6g7h8",
    "email_keys": ["hash1", "hash2"],
    "phone_keys": ["hash3"],
    "generated_at": "2025-12-18T10:30:00Z"
  }
}
```

### 4. Index Strategy for O(1) Lookup

**Decision**: SQLite JSON1 extension with generated column and index

**Rationale**:
- SQLite JSON1 is already enabled in PersonalFlow
- Generated columns allow indexing JSON paths
- B-tree index on hash provides O(log n) ≈ O(1) for practical sizes

**Migration SQL**:
```sql
-- Index on primary dedupe key for fast exact-match lookup
CREATE INDEX IF NOT EXISTS idx_entities_dedupe_primary_key
ON entities((json_extract(properties, '$.dedupe_keys.primary_key')))
WHERE type = 'Contact';

-- Index for email key lookups (array requires different approach)
-- Will use full-text search or JSON_EACH for array matching
```

**Array Key Lookup** (email_keys, phone_keys):
```sql
-- Query to find contacts with matching email key
SELECT e.* FROM entities e, json_each(e.properties, '$.dedupe_keys.email_keys') AS ek
WHERE ek.value = ? AND e.type = 'Contact';
```

### 5. Row-Level Locking Strategy

**Decision**: Use SQLite exclusive transaction with IMMEDIATE mode

**Rationale**:
- SQLite doesn't support row-level locks natively
- IMMEDIATE transaction prevents concurrent writes to same row
- Short transaction duration (just hash regeneration) minimizes contention

**Implementation**:
```typescript
async regenerateKeys(entityId: string): Promise<void> {
  await this.db.transaction(async (tx) => {
    // Lock row by reading with FOR UPDATE equivalent
    const entity = await tx.get('SELECT * FROM entities WHERE id = ?', [entityId]);

    // Generate new keys
    const keys = this.generateDedupeKeys(entity);

    // Update atomically
    await tx.run(
      'UPDATE entities SET properties = json_set(properties, "$.dedupe_keys", ?) WHERE id = ?',
      [JSON.stringify(keys), entityId]
    );
  }, { mode: 'IMMEDIATE' });
}
```

### 6. Migration Strategy for Existing Contacts

**Decision**: Batch migration with progress tracking

**Rationale**:
- Existing contacts need hash keys generated
- Must not block application startup
- Progress tracking enables resume on failure

**Implementation**:
```typescript
async migrateExistingContacts(batchSize = 100): Promise<void> {
  let offset = 0;
  let processed = 0;

  while (true) {
    const contacts = await this.entityRepository.findByType('Contact', { limit: batchSize, offset });
    if (contacts.length === 0) break;

    for (const contact of contacts) {
      await this.generateAndSaveKeys(contact);
      processed++;
    }

    offset += batchSize;
    this.emit('migration-progress', { processed, total: 'unknown' });
  }
}
```

### 7. Integration with Existing Pipeline

**Decision**: Insert as "Stage 0" before PreprocessingService

**Rationale**:
- Exact matches should be detected before expensive fuzzy matching
- Short-circuits pipeline for known duplicates
- Preserves existing 5-stage pipeline for non-exact matches

**Pipeline Flow**:
```
                    ┌──────────────────────┐
Contact Import ────▶│ Stage 0: Exact Match │
                    │ (DedupeKeyService)   │
                    └──────────┬───────────┘
                               │
              ┌────────────────┴────────────────┐
              ▼                                  ▼
        Exact Match Found               No Exact Match
              │                                  │
              ▼                                  ▼
     Return immediately              ┌───────────────────┐
     with 100% confidence            │ Stage 1: Preproc  │
                                     │ Stage 2: Blocking │
                                     │ Stage 3: Compare  │
                                     │ Stage 4: Matching │
                                     │ Stage 5: Cluster  │
                                     └───────────────────┘
```

## Summary of Decisions

| Topic | Decision | Key Rationale |
|-------|----------|---------------|
| Hash Algorithm | SHA-256 (16-char truncation) | Secure, native, efficient |
| Normalization | Reuse existing normalizers | Consistency, no duplication |
| Multi-Key | primary + email[] + phone[] | Comprehensive matching |
| Index | JSON1 + generated column | O(1) lookup |
| Locking | IMMEDIATE transaction | Prevent race conditions |
| Migration | Batch with progress | Non-blocking, resumable |
| Pipeline | Stage 0 before preprocessing | Short-circuit exact matches |

## References

- [SQLite JSON1 Extension](https://www.sqlite.org/json1.html)
- [Node.js Crypto Module](https://nodejs.org/api/crypto.html)
- [SHA-256 Security](https://en.wikipedia.org/wiki/SHA-2)
- [E.164 Phone Format](https://en.wikipedia.org/wiki/E.164)
