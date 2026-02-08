# Story 4.1: AI-Powered Duplicate Detection

Status: ready-for-dev

## Story

As a user,
I want the system to automatically detect potential duplicate contacts,
So that I can keep my Knowledge Graph clean without manual searching.

## Acceptance Criteria

1. **Given** I have contacts in my Knowledge Graph with embeddings computed **When** the duplicate detection scan runs **Then** potential duplicates are identified based on similarity analysis **And** the scan completes within 30 seconds for up to 1,000 entities

2. **Given** two contacts have similar names or emails **When** the scan analyzes them **Then** they are flagged as potential duplicates with a confidence score **And** the match reason is recorded (similar name, same email, etc.)

3. **Given** new contacts are added to the Knowledge Graph **When** the contact is saved **Then** a background check runs to find potential duplicates **And** any matches appear in the duplicate review queue

4. **Given** duplicate detection is running **When** I continue using the app **Then** detection runs in the background without blocking my work

## Tasks / Subtasks

- [ ] Task 1: Extend DuplicateDetectionService for full scan (AC: #1, #2)
  - [ ] 1.1 Add `runFullScan` method for batch detection
  - [ ] 1.2 Implement blocking algorithm to reduce O(n²) comparisons
  - [ ] 1.3 Add performance timeout (30 second limit)
  - [ ] 1.4 Store results in duplicate_suggestions table

- [ ] Task 2: Implement multi-strategy matching (AC: #2)
  - [ ] 2.1 Email exact match detection (highest confidence)
  - [ ] 2.2 Name fuzzy matching with fuzzball library
  - [ ] 2.3 Embedding similarity detection (cosine similarity)
  - [ ] 2.4 Combine strategies with weighted confidence scores
  - [ ] 2.5 Record match reason(s) for each duplicate pair

- [ ] Task 3: Create IPC handlers for duplicate detection (AC: #1, #3)
  - [ ] 3.1 Add `duplicate:runScan` IPC channel
  - [ ] 3.2 Add `duplicate:getSuggestions` IPC channel
  - [ ] 3.3 Add `duplicate:checkSingle` for on-demand check
  - [ ] 3.4 Return progress events for long scans

- [ ] Task 4: Implement background detection on contact save (AC: #3)
  - [ ] 4.1 Hook into contact creation workflow
  - [ ] 4.2 Run lightweight duplicate check asynchronously
  - [ ] 4.3 Queue results to duplicate review queue
  - [ ] 4.4 Emit event when new duplicates found

- [ ] Task 5: Create non-blocking background runner (AC: #4)
  - [ ] 5.1 Use Electron utilityProcess for heavy computation
  - [ ] 5.2 Implement progress reporting via MessagePort
  - [ ] 5.3 Allow cancellation of running scans
  - [ ] 5.4 Queue multiple scan requests

- [ ] Task 6: Write tests
  - [ ] 6.1 Test email matching accuracy
  - [ ] 6.2 Test name fuzzy matching thresholds
  - [ ] 6.3 Test embedding similarity detection
  - [ ] 6.4 Test performance with 1000+ contacts
  - [ ] 6.5 Test background non-blocking behavior

## Dev Notes

### Architecture Compliance

- **Existing Services**: Extensive infrastructure already exists:
  - `DuplicateDetectionService` - CSV import duplicate detection
  - `DuplicationIntelligenceService` - AI-based detection
  - `DeduplicationOrchestrator` - Orchestration layer
  - `EntityMergeService` - For later merge operations
- **Performance**: NFR-P9 requires <30s for 1K entities
- **AI**: Use embeddings from IntelligenceService when available

### Key Implementation Patterns

```typescript
interface DuplicateSuggestion {
  id: string;
  contact1_id: string;
  contact2_id: string;
  confidence: number; // 0.0 - 1.0
  match_reasons: MatchReason[];
  status: 'pending' | 'confirmed' | 'dismissed';
  created_at: string;
}

interface MatchReason {
  type: 'email_exact' | 'name_fuzzy' | 'embedding_similar' | 'phone_match';
  field?: string;
  similarity?: number;
  details?: string;
}
```

### Blocking Algorithm for Performance

```typescript
// Reduce comparisons using blocking
function createBlocks(contacts: Contact[]): Map<string, Contact[]> {
  const blocks = new Map<string, Contact[]>();

  for (const contact of contacts) {
    // Block by email domain
    const emailDomain = extractDomain(contact.email);
    if (emailDomain) {
      addToBlock(blocks, `email:${emailDomain}`, contact);
    }

    // Block by first 3 chars of last name
    const nameKey = contact.lastName?.substring(0, 3)?.toLowerCase();
    if (nameKey) {
      addToBlock(blocks, `name:${nameKey}`, contact);
    }
  }

  return blocks;
}
```

### Existing Components to Leverage

- `src/services/kg/workflows/DuplicateDetectionService.ts` - Base detection
- `src/services/kg/intelligence/DuplicationIntelligenceService.ts` - AI detection
- `src/services/kg/workflows/deduplication/` - Full deduplication infrastructure
- `src/services/kg/IntelligenceServiceFacade.ts` - findDuplicateGroups method
- `fuzzball` library - Already installed for fuzzy matching

### Project Structure Notes

- Service: Extend `src/services/kg/workflows/DuplicateDetectionService.ts`
- Handler: `src/electron/handlers/migrated/duplicateHandlers.ts`
- Types: `src/types/duplicate.ts`
- Background: Consider utilityProcess for heavy computation

### Performance Considerations

- Use blocking to reduce O(n²) to O(n \* block_size)
- Batch database queries (retrieve 100 contacts at a time)
- Cache embeddings in memory during scan
- Report progress every 100 contacts processed

### Testing Standards

- Unit tests for matching algorithms
- Performance tests with synthetic 1000+ dataset
- Integration tests for background execution
- Accuracy tests with known duplicate pairs

### References

- [Source: src/services/kg/IntelligenceService.types.ts - DuplicationGroup interface]
- [Source: src/services/kg/workflows/deduplication/ - existing infrastructure]
- [Source: Epic 4 - FR5, FR31 duplicate detection requirements]
- [Source: NFR-P9 - 30 second performance requirement]

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
