# Story 3.2: Semantic Search Across Knowledge Graph

Status: ready-for-dev

## Story

As a user,
I want to search using natural language queries,
So that I can find contacts based on meaning, not just exact keywords.

## Acceptance Criteria

1. **Given** entities have embeddings computed (Epic 2) **When** I enter a semantic query like "people in healthcare" **Then** contacts related to healthcare are returned based on semantic similarity **And** results are ranked by relevance score

2. **Given** I perform a semantic search **When** results are displayed **Then** response time is under 500ms for up to 10,000 entities **And** results include a relevance indicator

3. **Given** embeddings are not yet computed for some entities **When** I perform a semantic search **Then** those entities fall back to text search matching **And** I see an indicator that some results may be incomplete

## Tasks / Subtasks

- [ ] Task 1: Create semantic search hook (AC: #1, #2)
  - [ ] 1.1 Create `useSemanticSearch` hook in `src/renderer/src/hooks/domain/`
  - [ ] 1.2 Call SearchService.semanticSearch via IPC `search:semantic`
  - [ ] 1.3 Handle embedding generation for query text
  - [ ] 1.4 Return results ranked by similarity score

- [ ] Task 2: Implement relevance score display (AC: #2)
  - [ ] 2.1 Create `RelevanceIndicator` component showing similarity percentage
  - [ ] 2.2 Add visual confidence bar or badge to search results
  - [ ] 2.3 Sort results by descending relevance score

- [ ] Task 3: Implement fallback for missing embeddings (AC: #3)
  - [ ] 3.1 Detect entities without embeddings in search results
  - [ ] 3.2 Fall back to text search for those entities
  - [ ] 3.3 Display "partial results" indicator when fallback is used

- [ ] Task 4: Performance optimization (AC: #2)
  - [ ] 4.1 Ensure 500ms response time for 10k entities
  - [ ] 4.2 Use vector similarity search via SQLite
  - [ ] 4.3 Add performance monitoring/logging

- [ ] Task 5: Write tests
  - [ ] 5.1 Unit tests for useSemanticSearch hook
  - [ ] 5.2 Component tests for RelevanceIndicator
  - [ ] 5.3 Integration tests for fallback behavior
  - [ ] 5.4 Performance tests for response time

## Dev Notes

### Architecture Compliance

- **SearchService.semanticSearch()** already exists in `src/services/kg/SearchService.types.ts`
- **Embeddings**: Uses `Xenova/all-MiniLM-L6-v2` (384 dimensions) per CLAUDE.md
- **Storage**: Embeddings stored as BLOBs in SQLite
- **IPC Channel**: `search:semantic` via searchHandlers.ts

### Key Implementation Patterns

```typescript
// From SearchService.types.ts
export interface SemanticSearchOptions extends SearchOptions {
  use_embeddings?: boolean;
  similarity_threshold?: number;
}

export interface SearchResult<T = Entity> {
  entity: T;
  score?: number;
  similarity?: number; // 0-1 relevance score
  highlights?: string[];
}
```

### Dependencies

- **Epic 2 Integration**: Semantic search depends on embeddings computed by Epic 2's IntelligenceService
- If embeddings not available, gracefully degrade to text search

### Epic 2 Infrastructure Available

From Epic 2 retrospective (2026-02-08):

| Component          | Location                                                 | Purpose                            |
| ------------------ | -------------------------------------------------------- | ---------------------------------- |
| EmbeddingService   | `src/services/kg/intelligence/EmbeddingService.ts`       | Embedding generation with queue    |
| EmbeddingQueue     | `src/services/kg/intelligence/EmbeddingQueue.ts`         | Batch processing, deferred results |
| text-builder.ts    | `src/services/kg/intelligence/embedding/text-builder.ts` | Entity → text for embeddings       |
| useEmbeddingStatus | `src/renderer/src/hooks/ai/useEmbeddingStatus.ts`        | Queue monitoring hook              |
| ConfidenceBadge    | `src/renderer/src/components/ai/ConfidenceBadge.tsx`     | Confidence/relevance display       |

**Key Pattern from Epic 2**: Use ConfidenceBadge or similar for relevance indicators - already has accessibility (ARIA labels, not color-only).

### Existing Services to Leverage

- `src/services/kg/SearchServiceFacade.ts` - semanticSearch method
- `src/services/kg/specialized/VectorSearchService.ts` - vector similarity search
- `src/electron/handlers/migrated/searchHandlers.ts` - IPC handlers

### Project Structure Notes

- Hook: `src/renderer/src/hooks/domain/useSemanticSearch.ts`
- Component: `src/renderer/src/components/shared/RelevanceIndicator.tsx`

### Testing Standards

- Mock IntelligenceService for embedding generation
- Test fallback behavior when embeddings unavailable
- Performance benchmark tests

### References

- [Source: CLAUDE.md - all-MiniLM-L6-v2 embeddings, 384 dimensions]
- [Source: src/services/kg/SearchService.types.ts - SemanticSearchOptions interface]
- [Source: CLAUDE.md - AI/LLM System section]

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
