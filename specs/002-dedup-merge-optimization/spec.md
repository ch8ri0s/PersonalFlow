# Feature Specification: Dedup and Merge Optimization

**Feature Branch**: `002-dedup-merge-optimization`
**Created**: 2025-01-16
**Status**: Draft
**Input**: User description: "Dedup and Merge optimization with AI-powered duplicate detection, side-by-side comparison UI, selective field merging, and batch review capabilities"

## User Scenarios & Testing _(mandatory)_

### User Story 1 - View and Compare Duplicate Contacts Side-by-Side (Priority: P1)

As a CRM user, I want to see potential duplicate contacts displayed side-by-side with field-level differences highlighted, so I can quickly identify which records are truly duplicates and understand how they differ.

**Why this priority**: This is the foundation of the merge workflow. Without clear visualization of duplicates, users cannot make informed merge decisions. This delivers immediate value by allowing users to manually review and understand their data quality issues.

**Independent Test**: Can be fully tested by creating duplicate contacts with varying field differences, triggering duplicate detection, and verifying the side-by-side comparison UI displays correctly with diff highlighting. Delivers value even without merge capabilities by improving data visibility.

**Acceptance Scenarios**:

1. **Given** the system has detected potential duplicate contacts, **When** I navigate to the duplicate review screen, **Then** I see a list of duplicate groups with confidence scores
2. **Given** I select a duplicate group to review, **When** the comparison view loads, **Then** I see both records displayed in parallel columns with matching fields aligned
3. **Given** two records are displayed side-by-side, **When** fields have different values, **Then** those fields are highlighted to show the differences
4. **Given** two records have identical field values, **When** viewing the comparison, **Then** those fields are displayed without highlighting
5. **Given** I am viewing duplicate records, **When** I see the AI confidence score, **Then** it displays as a percentage (0-100%) indicating how likely these records are duplicates

---

### User Story 2 - Perform Selective Field-by-Field Merge (Priority: P2)

As a CRM user, I want to choose which field values to keep when merging duplicate records, so I can preserve the most accurate and complete information from multiple sources.

**Why this priority**: This enables actual data cleanup by allowing intelligent merging rather than just deletion. It's dependent on P1's visualization but delivers the core business value of data deduplication.

**Independent Test**: Can be tested by selecting a duplicate pair, choosing specific field values from each record, executing the merge, and verifying the final merged record contains exactly the selected values. Delivers independent value as a complete merge workflow.

**Acceptance Scenarios**:

1. **Given** I am viewing duplicate records side-by-side, **When** I click on a field value from either record, **Then** that value is selected for the merged record
2. **Given** I have selected field values for merging, **When** different values exist for the same field, **Then** I can choose which value to keep
3. **Given** I have selected all required fields, **When** I confirm the merge, **Then** a single merged record is created with my selected values
4. **Given** a merge operation completes, **When** I view the merged record, **Then** the duplicate records no longer appear in my contacts list
5. **Given** I am selecting field values, **When** a field is empty in one record, **Then** the non-empty value is automatically pre-selected

---

### User Story 3 - Undo Completed Merge Operations (Priority: P3)

As a CRM user, I want to undo merge operations that were performed incorrectly, so I can recover from mistakes without losing data.

**Why this priority**: This is a safety feature that builds confidence in using the merge tool. It's lower priority because users can work around mistakes by manually recreating records, but it significantly improves user experience.

**Independent Test**: Can be tested by performing a merge, clicking undo, and verifying both original records are restored with their original data intact. Delivers independent value as a safety mechanism.

**Acceptance Scenarios**:

1. **Given** I have just completed a merge operation, **When** I click the undo button, **Then** the merge is reversed and both original records are restored
2. **Given** I am viewing my merge history, **When** I select a past merge operation, **Then** I see an option to undo that specific merge
3. **Given** I undo a merge operation, **When** the undo completes, **Then** I see a confirmation message and both original records appear in my contacts list
4. **Given** multiple merge operations have been performed, **When** I undo one operation, **Then** other merge operations remain unaffected
5. **Given** I attempt to undo a merge, **When** the original records have been modified since the merge, **Then** I receive a warning before proceeding

---

### User Story 4 - Review Duplicate Batches Sequentially (Priority: P4)

As a CRM user, I want to review multiple duplicate groups in sequence without returning to the main list, so I can efficiently process large numbers of duplicates.

**Why this priority**: This is a workflow optimization that improves efficiency for users with many duplicates. It's lower priority because users can achieve the same result by processing duplicates one-by-one from the list.

**Independent Test**: Can be tested by having multiple duplicate groups queued, using next/previous navigation to move through them, and verifying decisions are saved before moving to the next group. Delivers independent value as a productivity enhancement.

**Acceptance Scenarios**:

1. **Given** multiple duplicate groups exist, **When** I complete a merge decision on one group, **Then** the system automatically loads the next duplicate group for review
2. **Given** I am reviewing a duplicate group, **When** I click "skip", **Then** the current group is marked for later review and the next group loads
3. **Given** I am in batch review mode, **When** I click "previous", **Then** I can navigate back to the last duplicate group I reviewed
4. **Given** I am reviewing duplicates in batch mode, **When** I reach the last duplicate group, **Then** I see a summary of my batch review session
5. **Given** similar duplicate groups exist, **When** batch review mode activates, **Then** similar duplicates are queued together for faster sequential processing

---

### User Story 5 - Automatic Duplicate Detection on Contact Creation (Priority: P5)

As a CRM user, I want the system to automatically check for duplicates when I create or import new contacts, so I can prevent duplicates before they enter my database.

**Why this priority**: This is a preventive feature that reduces future cleanup work. It's lower priority because it requires the core merge functionality to be in place first, but it improves long-term data quality.

**Independent Test**: Can be tested by creating a new contact that matches an existing contact, verifying a duplicate warning appears, and confirming the option to merge or create anyway. Delivers independent value as a prevention mechanism.

**Acceptance Scenarios**:

1. **Given** I am creating a new contact, **When** the system detects a potential duplicate during entry, **Then** I see a warning with the matching contact's details
2. **Given** a duplicate warning appears during contact creation, **When** I review the potential match, **Then** I can choose to merge with the existing contact or create a new one anyway
3. **Given** I am importing contacts from a file, **When** the import completes, **Then** I see a summary of detected duplicates that need review
4. **Given** duplicate detection runs on new contact creation, **When** no duplicates are found, **Then** the contact is created immediately without warnings
5. **Given** I choose to merge during contact creation, **When** the merge completes, **Then** the new contact's data is merged into the existing contact using field selection

---

### Edge Cases

- What happens when attempting to undo a merge where the merged record has been further modified or merged with other records?
- How does the system handle merging records where one has been soft-deleted but not permanently removed?
- What happens when duplicate detection runs during a bulk import of thousands of contacts?
- How does the system handle comparing records with different field structures (e.g., missing custom fields)?
- What happens when the AI confidence score is exactly 50% (ambiguous match)?
- How does the system handle merging contacts that have different relationship data (e.g., different companies, emails, phone numbers)?
- What happens when a user starts a merge operation but leaves the screen without completing it?
- How does batch review handle duplicates that appear in multiple groups (e.g., A=B and B=C)?

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: System MUST detect potential duplicate contacts using AI-powered similarity analysis based on name, email, phone, company, and other identifying fields
- **FR-002**: System MUST calculate and display a confidence score (0-100%) for each potential duplicate match
- **FR-003**: System MUST display duplicate contacts in a side-by-side comparison view with fields aligned in parallel columns
- **FR-004**: System MUST highlight field-level differences between duplicate records using visual indicators (color, icons, or borders)
- **FR-005**: System MUST allow users to select specific field values from either record when performing a merge
- **FR-006**: System MUST preserve all selected field values in the merged record exactly as chosen by the user
- **FR-007**: System MUST support undoing merge operations to restore both original records
- **FR-008**: System MUST maintain merge history with timestamps and user information for audit purposes
- **FR-009**: System MUST allow users to skip duplicate groups for later review without making a merge decision
- **FR-010**: System MUST support batch review mode where users can navigate through multiple duplicate groups sequentially
- **FR-011**: System MUST automatically pre-select non-empty field values when one record has missing data
- **FR-012**: System MUST prevent data loss by requiring explicit user selection for conflicting field values
- **FR-013**: System MUST validate that all required fields have selected values before allowing merge completion
- **FR-014**: System MUST handle relationships (emails, phones, companies) when merging contacts by preserving all unique relationships
- **FR-015**: System MUST support filtering duplicate groups by confidence score threshold
- **FR-016**: System MUST provide search and filter capabilities within the duplicate review interface
- **FR-017**: System MUST display duplicate detection results in priority order (highest confidence first)
- **FR-018**: System MUST support manual duplicate detection triggered by user "Refresh" action
- **FR-019**: System MUST support automatic duplicate detection on contact creation and import
- **FR-020**: System MUST use fuzzy matching algorithms for name comparison to handle typos and variations
- **FR-041**: System MUST automatically trigger duplicate detection when confidence threshold slider changes (debounced 500ms)
- **FR-042**: System MUST use clean slate approach for duplicate detection: delete all pending groups before creating new ones during a scan
- **FR-043**: System MUST consolidate duplicate entities into a single group using Union-Find transitive clustering (A=B and B=C → single group {A,B,C})

### Merge Field Selection Requirements

- **FR-044**: System MUST provide field-by-field selection UI for merge operations:
  - Single-value fields (first_name, last_name, company): Radio button selection from all unique values across candidates
  - Multi-value fields (emails, phones): Checkbox selection allowing multiple items from all candidates
  - Auto-selection: Pre-select values when all candidates have identical values

- **FR-045**: System MUST de-duplicate field options across candidates:
  - Single-value fields: Group identical values, display "value (N contacts)" when shared
  - Emails: Case-insensitive de-duplication (john@work.com = JOHN@work.com)
  - Phones: Exact match de-duplication after E.164 normalization

- **FR-046**: System MUST validate field selections before merge execution:
  - Required: first_name (non-empty string)
  - Required: last_name (non-empty string)
  - Optional: company_id (null allowed)
  - Optional: selected_email_ids (empty array allowed)
  - Optional: selected_phone_ids (empty array allowed)

### Relationship Handling During Merge

- **FR-047**: System MUST transfer selected relationships to the representative entity:
  - For each selected email/phone ID, create new relation from representative → email/phone entity
  - Prevent duplicate relations: Check if relation already exists before creating
  - Track transferred IDs for audit trail

- **FR-048**: System MUST delete non-selected relationships from the Knowledge Graph:
  - For each non-selected email/phone relation on duplicate entities: Delete the relation
  - Track deleted relation IDs in merge result for audit trail
  - Orphaned email/phone entities (with no remaining relations) MUST be soft-deleted

- **FR-049**: System MUST handle company relationships during merge:
  - If company_id is selected: Update representative's company_id to selected value
  - If company_id is null/not selected: Representative retains original company_id
  - Company entity itself is NOT deleted (may be shared by other contacts)

### Knowledge Graph Cleanup Requirements

- **FR-050**: System MUST perform complete cleanup after merge:
  - Soft-delete all duplicate entities (except representative)
  - Delete all relations pointing FROM duplicate entities
  - Delete orphaned email/phone entities (entities with no remaining incoming relations)
  - Update representative entity with selected field values

- **FR-051**: System MUST maintain referential integrity during merge:
  - Use database transactions for atomicity (all-or-nothing)
  - Create pre-merge snapshots before any modifications
  - Rollback on failure, leaving data unchanged

- **FR-052**: System MUST track all modifications in merge history:
  - field_selections: Map of field name → source entity ID for each selected value
  - selected_email_ids: Array of email entity IDs transferred to representative
  - selected_phone_ids: Array of phone entity IDs transferred to representative
  - deleted_email_ids: Array of email entity IDs deleted (non-selected)
  - deleted_phone_ids: Array of phone entity IDs deleted (non-selected)

### Merge History and Audit Trail

- **FR-053**: System MUST record complete merge history for audit and undo:
  - source_entity_ids: All duplicate entity IDs that were merged/deleted
  - target_entity_id: Representative entity ID that survived
  - field_selections: Complete field selection decisions (field → source_entity_id)
  - relationship_handling: Detailed relation changes (transferred, deleted)
  - merged_by: User who performed the merge
  - merged_at: Timestamp of merge operation

- **FR-054**: System MUST display merge history in History tab:
  - List all merge operations in reverse chronological order
  - Show source contacts names, target contact name
  - Show merge date and user
  - Show undo status (available, already undone, expired)
  - Provide undo button for eligible operations

- **FR-055**: System MUST support undo for merge operations:
  - Restore all deleted duplicate entities from snapshots
  - Restore all deleted relations from snapshots
  - Revert representative entity to pre-merge state
  - Mark merge history record as undone with timestamp and user

### Deduplication Pipeline Architecture

- **FR-021**: System MUST implement a 6-stage deduplication pipeline:
  - Stage 1: Normalization (standardize data formats)
  - Stage 2: Blocking (partition records for O(n×k) performance)
  - Stage 3: Similarity (field-level comparison algorithms)
  - Stage 4: Composite Scoring (weighted field combination)
  - Stage 5: Transitive Closure (cluster related duplicates)
  - Stage 6: Merge Strategy (create golden record)

- **FR-022**: System MUST use blocking keys to partition records before comparison, reducing O(n²) to O(n×k) complexity. Blocking keys include:
  - Contact: email_domain, phone_area, lastname_initial, name_prefix (first3_last+first_initial), phone_suffix, soundex
  - Company: domain, name_prefix (first4_normalized), city_name, uid (Swiss UID/IDE)

- **FR-023**: System MUST generate vector embeddings for semantic matching using local Transformers.js (all-MiniLM-L6-v2, 384 dimensions):
  - Contact profile composite (name + job + company + notes)
  - Company name embeddings

- **FR-024**: System MUST use exact matching (after normalization) for:
  - Email addresses (strip +aliases, lowercase)
  - Phone numbers (E.164 format)
  - Swiss UID/IDE identifiers (normalized format CHE123456789)

- **FR-025**: System MUST use vector similarity for semantic matching of:
  - Company names ("IBM" ↔ "International Business Machines")
  - Job titles ("VP Engineering" ↔ "Head of Engineering")
  - Free-text notes/description fields

- **FR-026**: System MUST support multilingual matching for Swiss content (German, French, Italian, English)

- **FR-027**: System MUST use local embedding model (Transformers.js all-MiniLM-L6-v2) for offline operation without external API calls

### Normalization Layer

- **FR-028**: System MUST normalize contact fields before comparison:
  - Names: NFD decomposition, lowercase, strip titles (Dr., Mr., Prof., Ing., lic.)
  - Emails: lowercase, strip +aliases (john+work@gmail.com → john@gmail.com)
  - Phones: E.164 format using libphonenumber-js (Swiss default: +41)
  - Addresses: standardize abbreviations (Str. → Strasse, Av. → Avenue, Pl. → Platz)

- **FR-029**: System MUST normalize company fields before comparison:
  - Names: remove legal suffixes (SA, AG, GmbH, Sàrl, Inc, LLC, Corp, Ltd), lowercase, strip punctuation
  - Domains: extract root domain from URLs/emails, remove www prefix
  - Registration numbers: normalize IDE/UID format (CHE-123.456.789 → CHE123456789)

- **FR-030**: System MUST support Swiss-specific normalization:
  - All 4 national languages (DE/FR/IT/EN)
  - Swiss address formats (PLZ/NPA postal codes, Kanton/Canton)
  - Swiss company suffixes (AG, SA, GmbH, Sàrl, Sagl)
  - Swiss phone formats (+41, 0xx, national/international)

### Similarity Algorithms

- **FR-031**: System MUST use appropriate field-specific similarity algorithms:
  - Names: Jaro-Winkler (prioritizes prefix matches) + Double Metaphone (phonetic)
  - Emails: Exact match after normalization (confidence: 1.0 or 0.0)
  - Phones: Exact match after E.164 normalization (confidence: 1.0 or 0.0)
  - Addresses: Token Jaccard + Levenshtein (handle abbreviations)
  - Company names: TF-IDF + Cosine OR Vector embeddings (semantic matching)
  - Job titles: Vector similarity (Transformers.js)
  - Notes/descriptions: N-gram similarity or vector embeddings

### Composite Scoring & Classification

- **FR-032**: System MUST calculate composite scores using configurable field weights:
  - Contact weights: email (0.35), phone (0.25), fullName (0.20), company (0.10), address (0.10)
  - Company weights: uid (0.40), domain (0.25), name (0.20), address (0.10), phone (0.05)
  - Weights MUST be configurable and MUST sum to 1.0

- **FR-033**: System MUST classify matches using configurable thresholds:
  - Auto-merge threshold: ≥ 0.85 (high confidence)
  - Review threshold: 0.65 - 0.84 (requires human review)
  - No-match threshold: < 0.65 (not considered duplicates)
  - Thresholds MUST be configurable in DeduplicationConfig

### Transitive Closure & Clustering

- **FR-034**: System MUST use Union-Find (disjoint set) algorithm for transitive duplicate clustering:
  - If A matches B, and B matches C, then {A, B, C} form a single cluster
  - Clusters MUST be processed together in merge workflow
  - Cluster size MUST NOT be limited: detection proposes the whole cluster as one group, and a group of any size can be merged (spec 004 FR-016; owner decision 2026-12-31, replacing the earlier maximum of 10 records)

### Merge Strategy (Golden Record)

- **FR-035**: System MUST create merged "golden records" using configurable precedence rules:
  - Recency wins: prefer most recently updated values (configurable)
  - Completeness wins: non-null values beat null values
  - Source priority: manual entry > import > API sync (configurable order)
  - Preserve history: keep all original records linked to merged master

### Execution Modes

- **FR-036**: System MUST support multiple deduplication execution modes:
  - On-Import: check against existing records when importing CSV/vCard
  - Scheduled Background: periodic full-database scan (Web Workers)
  - On-Demand: user-triggered deduplication with review UI
  - Real-Time: check for duplicates before saving new record

### Performance Optimizations

- **FR-037**: System MUST implement performance optimizations:
  - Incremental dedup: track last_dedup_check timestamp per record
  - Worker threads: offload computation from main Electron process
  - Batch processing: process in configurable chunks (default: 100 records)
  - Blocking keys: indexed SQLite table for O(n×k) candidate retrieval

### Architecture Requirements

- **FR-038**: System MUST decompose deduplication into single-responsibility services:
  - Each service has ONE job (normalizer, similarity calculator, scorer, etc.)
  - Services communicate via well-defined interfaces
  - No monolithic implementations or god classes

- **FR-039**: System MUST NOT have magic numbers in code:
  - All thresholds, weights, and tuning parameters in centralized DeduplicationConfig
  - Configuration documented with JSDoc comments
  - Defaults provided with explanations
  - Runtime configuration override supported

- **FR-040**: System MUST have unit tests for EVERY deduplication component:
  - Tests written BEFORE implementation (TDD)
  - Each service has dedicated test file
  - Integration tests for orchestrator
  - Minimum 90% code coverage for deduplication module

### Key Entities

- **DuplicateGroup**: Represents a set of potentially duplicate contacts with metadata including confidence score, detection date, review status, and user decisions
- **MergeHistory**: Records all merge operations including original record IDs, merged record ID, field selections, timestamp, user, and undo status
- **DuplicateMatchScore**: Stores detailed similarity metrics for each field comparison (name match %, email match, phone match, etc.) to support confidence score calculation
- **ContactSnapshot**: Preserves the exact state of contacts before merge operations to enable accurate undo functionality
- **BlockingKey**: Stores blocking keys for performance optimization
  - entity_id: TEXT (FK to entities table)
  - key_type: TEXT ('email_domain', 'phone_area', 'name_prefix', 'soundex', 'domain', 'uid')
  - key_value: TEXT (the blocking key value)
  - Index: CREATE INDEX idx_blocking ON blocking_keys(key_type, key_value)
- **ContactEmbedding**: Stores vector embeddings for contact profiles
  - contact_id: TEXT PRIMARY KEY (FK to entities table)
  - profile_embedding: BLOB (384-dimensional float array for all-MiniLM-L6-v2)
  - embedded_at: INTEGER (Unix timestamp)
- **CompanyEmbedding**: Stores vector embeddings for company names
  - company_id: TEXT PRIMARY KEY (FK to entities table)
  - name_embedding: BLOB (384-dimensional float array)
  - embedded_at: INTEGER (Unix timestamp)
- **DeduplicationConfig**: Centralized configuration for all deduplication parameters
  - thresholds: { autoMerge, reviewThreshold, noMatch }
  - contactWeights: { email, phone, fullName, company, address }
  - companyWeights: { uid, domain, name, address, phone }
  - performance: { batchSize, maxBlockSize, comparisonTimeout, useWorkers }
  - normalization: { stripEmailAliases, stripNameTitles, useE164Phone, defaultCountry }
  - merge: { preferRecent, preferComplete, sourcePriority }

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: Users can identify duplicate contacts with AI confidence scores displayed in under 3 seconds after triggering duplicate detection
- **SC-002**: Users can complete a field-by-field merge decision in under 2 minutes per duplicate group
- **SC-003**: 90% of users successfully complete their first merge operation without errors or confusion
- **SC-004**: Merge operations can be undone and original records restored in under 5 seconds
- **SC-005**: Users processing duplicate batches can review and decide on at least 10 duplicate groups within 10 minutes
- **SC-006**: Duplicate detection accuracy achieves 85% precision (true duplicates identified) and 90% recall (duplicates not missed)
- **SC-007**: System supports reviewing duplicate groups with up to 100 contacts each without performance degradation
- **SC-008**: Batch review mode reduces average time-per-duplicate by 40% compared to individual review
- **SC-009**: Field-level difference highlighting enables users to identify conflicting data in under 10 seconds per field
- **SC-010**: Automatic duplicate detection during contact creation prevents 70% of duplicate creation attempts

## Assumptions

### Technical Assumptions

- Local AI models (via Transformers.js or Ollama) are available for similarity scoring and do not require cloud connectivity
- SQLite transactions can handle merge operations atomically to ensure data consistency
- The existing Knowledge Graph architecture supports efficient duplicate detection queries across entity relationships
- Browser/Electron renderer performance is sufficient for real-time diff highlighting on records with 20+ fields

### Business Assumptions

- Users prefer manual review and selection over fully automatic merging for data quality control
- Duplicate detection should run on-demand rather than continuously in the background to avoid performance impact
- Merge history should be retained indefinitely for audit purposes unless explicitly deleted
- Contact similarity scoring will primarily use standard CRM fields (name, email, phone, company) rather than custom fields

### User Assumptions

- Users understand confidence scores represent probability, not certainty, and will review suggestions critically
- Users are familiar with basic data comparison concepts and can identify which field values are more accurate
- Users expect undo functionality within a reasonable time window (hours to days, not months)
- Users processing large duplicate batches prefer keyboard shortcuts and rapid navigation over detailed review

## Dependencies

### Internal Dependencies

- Knowledge Graph architecture must support efficient similarity queries across Contact entities
- Entity and Relationship services must support atomic merge operations with rollback capability
- Search service must integrate duplicate detection results into existing search workflows
- UI component library must support complex comparison layouts with real-time diff highlighting

### External Dependencies

- AI provider (Ollama or Transformers.js) must be available for running similarity scoring models
- Fuzzy matching algorithms (e.g., Jaro-Winkler, Levenshtein distance) must be available for string comparison
- SQLite must support savepoint transactions for implementing undo functionality
- Browser/Electron platform must support efficient rendering of side-by-side comparison views

#### Required Libraries (NPM)

| Package                | Purpose                                     | Status                                     |
| ---------------------- | ------------------------------------------- | ------------------------------------------ |
| `@xenova/transformers` | Vector embeddings (all-MiniLM-L6-v2)        | ✅ Already installed                       |
| `fuzzball`             | Jaro-Winkler, Levenshtein string similarity | ✅ Already installed                       |
| `better-sqlite3`       | SQLite database layer                       | ✅ Already installed                       |
| `libphonenumber-js`    | E.164 phone normalization                   | ⚠️ Need to add                             |
| `natural`              | Soundex, Metaphone phonetic algorithms      | ⚠️ Optional (custom implementation exists) |

## Out of Scope

The following capabilities are explicitly NOT included in this feature:

- **Automatic merging without user review**: All merges require explicit user confirmation
- **Cross-entity duplicate detection**: This feature focuses on Contact duplicates only (not Companies, Emails, etc.)
- **Bulk merge operations**: Users must review and merge duplicates one group at a time
- **Custom duplicate detection rules**: Uses predefined similarity algorithms without user configuration
- **External data source integration**: Does not import duplicate detection from external CRM systems
- **Machine learning model training**: Uses pre-trained models without custom training on user data
- **Real-time duplicate prevention**: Duplicate detection runs on-demand, not during every keystroke
- **Automatic contact cleanup**: Does not automatically delete or archive low-confidence duplicates
- **Third-party deduplication services**: All duplicate detection runs locally without external API calls

## Constraints

### Performance Constraints

- Duplicate detection must complete within 30 seconds for databases with up to 10,000 contacts
- Side-by-side comparison rendering must load in under 2 seconds regardless of field count
- Merge operations must complete within 5 seconds including database transactions and UI updates
- Batch review navigation (next/previous) must respond in under 1 second

### Data Constraints

- Merge history must be retained for at least 90 days to support undo operations
- Confidence scores must be calculated using at least 4 field comparisons (name, email, phone, company)
- Duplicate groups contain at least 2 contacts, with no maximum (FR-034)
- Field-level merge selections must preserve original data types and validation rules

### User Experience Constraints

- Side-by-side comparison must fit within standard desktop viewport without horizontal scrolling
- Diff highlighting must be accessible to colorblind users using patterns or icons in addition to color
- Merge workflow must support keyboard navigation for efficiency
- Undo confirmation must require explicit user action to prevent accidental data loss

### Privacy Constraints

- All duplicate detection and merging occurs locally without sending contact data to external services
- Merge history must not expose sensitive contact information in logs or error messages
- Deleted/merged contacts must be soft-deleted initially to support undo before permanent removal
