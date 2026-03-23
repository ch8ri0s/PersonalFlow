# Quickstart: Golden Record Hash-Based Deduplication

**Feature**: 008-golden-record-hash
**Date**: 2025-12-18

## Overview

This feature adds SHA-256 hash-based deduplication keys to contacts for O(1) exact-match duplicate detection. It integrates as "Stage 0" before the existing 5-stage deduplication pipeline.

## Key Components

### 1. DedupeKeyService

**Location**: `src/services/kg/workflows/deduplication/DedupeKeyService.ts`

**Responsibilities**:
- Generate SHA-256 hashes from normalized email/phone
- Store keys in entity properties
- Lookup matches by hash key
- Migrate existing contacts

### 2. Hash Utilities

**Location**: `src/utils/hashUtils.ts`

**Functions**:
```typescript
// Generate 16-char hex hash from normalized value
function generateDedupeKey(normalizedValue: string): string;

// Generate composite key from email + phone
function generatePrimaryDedupeKey(email: string, phone: string): string;
```

### 3. Database Index

**Migration**: `src/database/migrations/YYYYMMDDHHMMSS-add-dedupe-key-index.ts`

```sql
CREATE INDEX idx_entities_dedupe_primary_key
ON entities((json_extract(properties, '$.dedupe_keys.primary_key')))
WHERE type = 'Contact';
```

## Usage Examples

### Generate Keys for a Contact

```typescript
import { DedupeKeyService } from './services/kg/workflows/deduplication/DedupeKeyService';

const service = new DedupeKeyService(entityRepository, emailNormalizer, phoneNormalizer);

// Generate keys from raw values
const result = service.generateKeys({
  primaryEmail: 'John.Doe@Example.COM',
  primaryPhone: '(555) 123-4567',
  allEmails: ['john.doe@example.com', 'jdoe@work.com'],
  allPhones: ['+15551234567'],
});

if (result.success) {
  console.log(result.data);
  // {
  //   primary_key: 'a1b2c3d4e5f6g7h8',
  //   email_keys: ['hash1', 'hash2'],
  //   phone_keys: ['hash3'],
  //   generated_at: '2025-12-18T10:30:00Z'
  // }
}
```

### Find Exact Matches

```typescript
// Find contacts matching these keys
const matchResult = await service.findMatches({
  keys: dedupeKeySet,
  excludeEntityId: 'current-contact-id',
});

if (matchResult.success && matchResult.data.matchType === 'exact') {
  console.log('Found exact duplicate:', matchResult.data.matchedEntityIds);
}
```

### Integration with Import

```typescript
// In ContactWorkflowService.importContact()
async importContact(contactData: ImportContactData): Promise<ServiceResult<Entity>> {
  // 1. Normalize email/phone
  const normalizedEmail = this.emailNormalizer.normalize(contactData.email);
  const normalizedPhone = this.phoneNormalizer.normalize(contactData.phone);

  // 2. Generate dedupe keys
  const keys = this.dedupeKeyService.generateKeys({
    primaryEmail: normalizedEmail,
    primaryPhone: normalizedPhone,
  });

  // 3. Check for exact matches FIRST (O(1))
  if (keys.success) {
    const matches = await this.dedupeKeyService.findMatches({ keys: keys.data });

    if (matches.success && matches.data.matchType === 'exact') {
      return {
        success: false,
        error: 'Exact duplicate found',
        code: 409,
        data: { duplicateIds: matches.data.matchedEntityIds },
      };
    }
  }

  // 4. No exact match - proceed with fuzzy matching pipeline
  // ... existing deduplication logic ...
}
```

## Testing

### Unit Tests

```bash
npm test -- --run tests/unit/services/kg/workflows/deduplication/DedupeKeyService.test.ts
```

### Integration Tests

```bash
npm test -- --run tests/integration/dedupe-key-lookup.integration.test.ts
```

### Manual Verification

```bash
# Start dev server
npm run dev

# Import a contact, then import same contact again
# Should see "Exact Match" in duplicate detection
```

## Migration

### Run Migration

```bash
# Apply the new index migration
npm run migration:up
```

### Migrate Existing Contacts

The migration runs automatically on application startup if contacts without dedupe keys exist. Progress is logged to console.

To trigger manually:

```typescript
await dedupeKeyService.migrateExistingContacts(100); // batch size
```

## Performance Expectations

| Operation | Expected Time |
|-----------|---------------|
| Key generation | <1ms |
| Primary key lookup | <10ms |
| Email/phone key lookup | <50ms |
| 1000 contact import with 10% duplicates | <5s |

## Troubleshooting

### Keys Not Generated

Check that contact has email or phone:
```sql
SELECT id, json_extract(properties, '$.emails'), json_extract(properties, '$.phones')
FROM entities WHERE type = 'Contact' AND json_extract(properties, '$.dedupe_keys') IS NULL;
```

### Slow Lookups

Verify index exists:
```sql
SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_entities_dedupe_primary_key';
```

### Duplicate Not Detected

1. Check normalization is consistent
2. Verify both contacts have dedupe_keys
3. Compare the primary_key values directly

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                       Contact Import                             │
└─────────────────────────────────┬───────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────┐
│                    EmailNormalizer                               │
│                    PhoneNormalizer                               │
│                      (existing)                                  │
└─────────────────────────────────┬───────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────┐
│                    DedupeKeyService                              │
│                        (NEW)                                     │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐  │
│  │ generateKeys()  │  │ findMatches()   │  │ saveKeys()      │  │
│  └─────────────────┘  └─────────────────┘  └─────────────────┘  │
└─────────────────────────────────┬───────────────────────────────┘
                                  │
              ┌───────────────────┴───────────────────┐
              ▼                                       ▼
     ┌─────────────────┐                    ┌─────────────────┐
     │ Exact Match     │                    │ No Exact Match  │
     │ (100% confidence)│                    │                 │
     └────────┬────────┘                    └────────┬────────┘
              │                                       │
              ▼                                       ▼
     ┌─────────────────┐                    ┌─────────────────┐
     │ Return duplicate │                    │ Continue to     │
     │ immediately      │                    │ fuzzy matching  │
     └─────────────────┘                    │ (existing)      │
                                            └─────────────────┘
```

## Next Steps

After implementing this feature:

1. Run `/speckit.tasks` to generate implementation tasks
2. Implement DedupeKeyService with TDD
3. Add migration for index
4. Integrate with import workflow
5. Update duplicate review UI to show "Exact Match" label
