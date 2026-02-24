# Feature Specification: Vector Similarity for Deduplication

**Feature Branch**: `009-vector-dedup-similarity`
**Created**: 2025-12-19
**Status**: Draft
**Input**: User description: "I want vector similarities been implemented" - Add embedding-based similarity as a new deduplication path alongside existing hash matching and fuzzy logic.

## Overview

The current deduplication system uses a 6-stage pipeline with three detection paths:
1. **Hash Matching** - O(1) exact match detection via normalized email/phone hashes
2. **Blocking** - Partitions entities by shared keys (email domain, phone area, last name initial)
3. **Fuzzy Logic** - Multi-field similarity using Jaro-Winkler, Double Metaphone, and token matching

This feature adds a fourth path: **Vector Similarity** - semantic matching using embeddings to catch duplicates that hash and fuzzy matching miss (e.g., "Bob Smith at Acme Corp" vs "Robert Smith at Acme Corporation").

Additionally, embeddings enable **Semantic Search** across contact notes, allowing users to find contacts based on meaning rather than exact keywords (e.g., search "cloud migration discussion" to find notes about "AWS transition" or "Azure move").

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Semantic Name Matching (Priority: P1)

As a CRM user, I want the system to detect duplicate contacts where names are semantically similar but textually different, so that I don't have duplicate entries for people with nickname variations or alternative spellings.

**Why this priority**: This is the core value proposition - catching duplicates that fuzzy matching misses. Without this, vector similarity adds no value over existing approaches.

**Independent Test**: Can be tested by creating two contacts with semantically similar but textually different names (e.g., "Bob Smith" and "Robert Smith") and verifying they appear in the duplicate detection results.

**Acceptance Scenarios**:

1. **Given** a contact "Bob Smith" exists, **When** I create a contact "Robert Smith" with the same company, **Then** the system identifies them as potential duplicates with a confidence score.

2. **Given** a contact "William Johnson" exists, **When** I create a contact "Bill Johnson" at the same company, **Then** the system identifies them as potential duplicates.

3. **Given** a contact "Katherine Lee" exists, **When** I create a contact "Kate Lee" with matching email domain, **Then** the system identifies them as potential duplicates.

---

### User Story 2 - Company Name Variations (Priority: P2)

As a CRM user, I want the system to detect duplicate contacts at companies with different name variations (abbreviations, legal suffixes), so that contacts at "IBM" and "International Business Machines" are linked.

**Why this priority**: Company matching is secondary to name matching but significantly improves duplicate detection quality for business contacts.

**Independent Test**: Can be tested by creating contacts at companies with semantic variations and verifying they're flagged as potential duplicates.

**Acceptance Scenarios**:

1. **Given** a contact at "IBM" exists, **When** I create a contact at "International Business Machines", **Then** the system considers company similarity in the duplicate score.

2. **Given** a contact at "Microsoft Corporation" exists, **When** I create a contact at "Microsoft Corp.", **Then** the system identifies the company names as similar.

---

### User Story 3 - Semantic Search on Notes (Priority: P3)

As a CRM user, I want to search my contacts using natural language queries that match the meaning of notes, so that I can find relevant contacts without remembering exact keywords.

**Why this priority**: Semantic search on notes adds significant value but is independent of the core deduplication feature. It leverages the same embedding infrastructure.

**Independent Test**: Can be tested by creating contacts with notes containing varied terminology, then searching with semantically related but different words.

**Acceptance Scenarios**:

1. **Given** a contact has a note "Discussed AWS migration project", **When** I search for "cloud transition", **Then** the contact appears in search results.

2. **Given** a contact has a note "Met at the React conference in NYC", **When** I search for "JavaScript meetup New York", **Then** the contact appears in search results.

3. **Given** a contact has a note "Interested in our enterprise pricing", **When** I search for "potential big deal", **Then** the contact appears in search results with a relevance score.

4. **Given** multiple contacts have notes about different topics, **When** I search semantically, **Then** results are ranked by relevance score (most relevant first).

---

### User Story 4 - Fallback When Other Methods Fail (Priority: P4)

As a CRM user, I want vector similarity to catch duplicates that hash matching and fuzzy logic miss, so that I have comprehensive duplicate detection across all contact variations.

**Why this priority**: This ensures vector similarity integrates properly with the existing pipeline as a complementary detection method.

**Independent Test**: Can be tested by creating contacts that don't share blocking keys and have low fuzzy similarity but are semantically duplicates, then verifying they're detected.

**Acceptance Scenarios**:

1. **Given** contacts with no shared blocking keys (different email domains, phone areas, last name initials), **When** deduplication runs, **Then** vector similarity still identifies semantically similar contacts.

2. **Given** the deduplication pipeline runs, **When** hash matching and fuzzy logic find no matches for a contact pair, **Then** vector similarity is evaluated as a fallback.

---

### Edge Cases

- What happens when a contact has no name (only email/phone)? → Vector similarity is skipped, rely on hash/fuzzy matching only
- How does the system handle very short names (e.g., "J. S.")? → Require minimum character threshold before generating embeddings
- What happens when embedding generation fails? → Log warning, continue with other matching methods, do not block deduplication
- How does the system handle non-Latin scripts (Chinese, Arabic, Cyrillic)? → Embedding model should support multilingual text; if not, fall back to fuzzy matching
- What happens with very large contact databases (100K+ contacts)? → Use pre-computed embeddings and efficient similarity search (not O(n²) comparisons)
- What happens when a note is very long (>1000 words)? → Chunk into segments, generate embeddings per chunk, store multiple vectors per note
- What happens when searching with an empty query? → Return no results or show recent contacts (not a semantic search)
- How are note updates handled? → Re-generate embedding for modified note only, not all notes
- What happens when a contact has many notes (50+)? → Each note gets its own embedding; search returns contact if ANY note matches

## Requirements *(mandatory)*

### Functional Requirements

#### Embedding Generation

- **FR-001**: System MUST generate vector embeddings for contact name fields (first name + last name combined)
- **FR-002**: System MUST generate vector embeddings for company names
- **FR-003**: System MUST generate vector embeddings for contact notes (each note as a separate embedding)
- **FR-004**: System MUST store pre-computed embeddings to avoid regenerating them on every operation
- **FR-005**: System MUST run embedding generation locally (privacy-first architecture - no cloud API calls for contact data)
- **FR-006**: System MUST handle embedding generation failures gracefully without blocking other operations
- **FR-007**: System MUST skip embedding generation for text with insufficient content (less than 3 characters)
- **FR-008**: System MUST chunk long notes (>512 tokens) into segments and generate embeddings per chunk

#### Duplicate Detection

- **FR-009**: System MUST compute cosine similarity between contact embeddings to identify potential duplicates
- **FR-010**: System MUST integrate vector similarity as a stage in the existing deduplication pipeline (after blocking, before/alongside fuzzy matching)
- **FR-011**: System MUST combine vector similarity scores with existing field scores using configurable weights
- **FR-012**: System MUST support configurable similarity threshold for vector matching (default: 0.85)
- **FR-013**: System MUST provide metrics on vector similarity contribution to duplicate detection (how many duplicates found via vector vs. hash vs. fuzzy)

#### Semantic Search

- **FR-014**: System MUST support semantic search queries across all contact notes
- **FR-015**: System MUST rank search results by relevance score (cosine similarity to query embedding)
- **FR-016**: System MUST return the matching note snippet alongside the contact in search results
- **FR-017**: System MUST support filtering semantic search results by date range, contact tags, or company
- **FR-018**: System MUST complete semantic search queries within 2 seconds for databases up to 50,000 notes

#### Embedding Maintenance

- **FR-019**: System MUST update embeddings when contact name, company, or notes are modified
- **FR-020**: System MUST delete embeddings when contacts or notes are deleted
- **FR-021**: System MUST support bulk re-embedding when the embedding model is upgraded

### Key Entities

- **ContactEmbedding**: Vector representation of a contact's name fields
  - Linked to contact entity ID
  - Contains embedding vector (dimension depends on model)
  - Timestamp for when embedding was generated
  - Model version used to generate embedding
  - Field type (name, company)

- **NoteEmbedding**: Vector representation of a contact note
  - Linked to note ID and contact entity ID
  - Contains embedding vector
  - Chunk index (for long notes split into segments)
  - Original text snippet (for search result display)
  - Timestamp and model version

- **VectorSimilarityResult**: Output of vector comparison
  - Pair of entity IDs compared
  - Cosine similarity score (0-1)
  - Fields used for comparison

- **SemanticSearchResult**: Output of semantic search query
  - Contact entity ID
  - Matching note ID
  - Relevance score (0-1)
  - Matching text snippet
  - Note metadata (date, tags)

## Success Criteria *(mandatory)*

### Measurable Outcomes

#### Duplicate Detection
- **SC-001**: System detects at least 15% more duplicate pairs than hash + fuzzy matching alone (measured on test dataset with known duplicates including nickname variations)
- **SC-002**: Vector similarity calculation completes within 2 seconds for batches of up to 100 contact pairs
- **SC-003**: Embedding generation for a single contact completes within 500ms
- **SC-004**: False positive rate for vector similarity remains below 5% (similar names that are NOT the same person)
- **SC-005**: System can process 10,000 contacts with pre-computed embeddings without memory issues
- **SC-006**: Users can identify the matching method (hash/fuzzy/vector) that flagged each duplicate pair
- **SC-007**: Deduplication pipeline with vector similarity enabled completes within 30 seconds for 1,000 contacts

#### Semantic Search
- **SC-008**: Semantic search returns relevant results for 80%+ of natural language queries (measured against curated test dataset)
- **SC-009**: Search results appear within 2 seconds for databases with up to 50,000 notes
- **SC-010**: Top 5 search results contain the expected contact in 90%+ of test queries
- **SC-011**: Users report semantic search is "useful" or "very useful" in 75%+ of feedback responses

## Assumptions

- A suitable local embedding model exists that can run in Electron/Node.js environment (e.g., transformers.js with all-MiniLM-L6-v2)
- Embedding dimensions will be 384 (MiniLM) or similar, requiring ~1.5KB storage per embedding
- Vector similarity will complement, not replace, existing hash and fuzzy matching
- Pre-computed embeddings will be stored in SQLite alongside other entity data
- Average contact has 5-10 notes; storage estimate: ~15KB per contact for all embeddings
- Semantic search UI will be integrated into existing search bar with a toggle or automatic detection

## Out of Scope

- Real-time vector similarity during contact creation (batch processing only for initial implementation)
- Cloud-based embedding services (privacy-first means local-only)
- Automatic merging based on vector similarity (manual review required)
- Multi-language embedding model optimization (use general multilingual model)
- Cross-contact note similarity (finding contacts with similar notes to each other)
- Meeting transcript embedding (notes only, not meeting recordings)
- Email body embedding (would require email integration)
