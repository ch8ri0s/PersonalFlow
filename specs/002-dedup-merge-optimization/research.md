# Research: Duplicate Detection and Merge Patterns

**Feature**: Dedup and Merge Optimization
**Date**: 2025-01-16
**Status**: Phase 0 Complete

## Executive Summary

PersonalFlow already has a **comprehensive 5-stage deduplication pipeline** with:
- Fuzzy string matching (fuzzball library + custom Levenshtein)
- Vector-based semantic similarity (Transformers.js embeddings)
- Performance-optimized blocking strategies
- Transitive clustering with Union-Find algorithm
- Configurable thresholds with tri-state confidence system

**Key Finding**: The backend infrastructure for duplicate detection is mature and production-ready. This feature focuses on **building the UI/UX layer** for manual review, field-by-field merging, and batch processing workflows.

---

## 1. Existing Fuzzy Matching Implementations

### 1.1 Fuzzball Library (Levenshtein-Based)

**Location**: `src/services/kg/workflows/deduplication/ContactDeduplicationStrategy.ts`

**Implementation**:
```typescript
const firstNameScore = fuzz.ratio(
  normalized1.normalizedFields.firstName,
  normalized2.normalizedFields.firstName
) / 100; // Returns 0-1 scale
```

**Field Coverage**:
- First Name: Fuzzy (fuzz.ratio)
- Last Name: Fuzzy (fuzz.ratio)
- Company: Fuzzy (fuzz.ratio)
- Email: Exact match only
- Phone: Exact match only

### 1.2 Custom Levenshtein Implementation

**Location**: `src/services/kg/search/DuplicateSearchService.ts:629-667`

**Features**:
- Dynamic programming matrix
- String similarity conversion: `(maxLength - distance) / maxLength`
- Used as fallback when fuzzball is unavailable

**Decision**: Use existing fuzzball library (already integrated) rather than custom implementation.

---

## 2. Weighted Similarity Scoring

### 2.1 Contact Similarity Weights

**Location**: `ContactDeduplicationStrategy.ts:170-260`

| Field | Weight | Matching Type | Rationale |
|-------|--------|---------------|-----------|
| Email | 35% | Exact | Most reliable unique identifier |
| First Name | 20% | Fuzzy | Handles typos, nicknames |
| Last Name | 20% | Fuzzy | Handles variations, hyphenation |
| Phone | 15% | Exact | Secondary unique identifier |
| Company | 10% | Fuzzy | Context clue, low weight |

**Formula**: `overall = Σ(fieldScore × weight) / totalWeight`

**Example**:
```
Email match: 1.0 × 0.35 = 0.35
First name "John" vs "Jon": 0.75 × 0.20 = 0.15
Last name exact: 1.0 × 0.20 = 0.20
Phone match: 1.0 × 0.15 = 0.15
Company "Apple Inc" vs "Apple": 0.90 × 0.10 = 0.09
─────────────────────────────────────────
Overall Similarity: 0.94 (94%)
```

### 2.2 Company Similarity Weights

**Location**: `CompanyDeduplicationStrategy.ts`

| Field | Weight | Matching Type |
|-------|--------|---------------|
| Domain | 50% | Exact |
| Name | 40% | Fuzzy |
| Website | 10% | Exact |

---

## 3. Five-Stage Deduplication Pipeline

### Architecture Overview

```
┌─────────────┐     ┌──────────┐     ┌────────────┐     ┌──────────┐     ┌────────────┐
│Preprocessing│ --> │ Blocking │ --> │ Comparison │ --> │ Matching │ --> │ Clustering │
└─────────────┘     └──────────┘     └────────────┘     └──────────┘     └────────────┘
      ↓                  ↓                  ↓                  ↓                  ↓
 Normalize          Generate Keys    Calculate Scores   Apply Threshold   Group Clusters
```

### Stage 1: Preprocessing (PreprocessingService)

**Purpose**: Normalize entities for consistent comparison

**Contact Normalization**:
```typescript
{
  normalizedFields: {
    firstName: 'john',           // Lowercase, trimmed
    lastName: 'doe',
    email: 'john@example.com',   // Lowercase
    phone: '+14155551234',       // Digits only with country code
    company: 'apple'             // Remove legal suffixes (Inc, LLC, etc.)
  },
  blockingKeys: [
    'email_domain:example.com',
    'phone_area:415',
    'lastname_initial:d'
  ]
}
```

### Stage 2: Blocking (BlockingService)

**Purpose**: Reduce O(n²) to O(n×k) complexity

**Performance Impact**:
- 10,000 entities without blocking: ~50M comparisons
- With blocking (100 blocks avg): ~50K comparisons
- **99% reduction** in computation

**Contact Blocking Keys**:
1. `email_domain:{domain}` - Group by email domain
2. `phone_area:{area_code}` - First 3 digits after country code
3. `lastname_initial:{letter}` - Last name first letter

**Company Blocking Keys**:
1. `domain:{normalized_domain}` - Exact domain
2. `domain_tld:{tld}` - Top-level domain (.com, .org)
3. `name_initial:{letter}` - Company name first letter

### Stage 3: Comparison (ComparisonService)

**Purpose**: Calculate field-level and overall similarity

**Process**:
1. Delegate to entity-specific strategy (Contact/Company)
2. Calculate field scores (fuzzy or exact)
3. Apply field weights
4. Return `SimilarityScore` with breakdown

**Output Format**:
```typescript
{
  overall: 0.87,
  fieldScores: {
    email: 1.0,
    firstName: 0.75,
    lastName: 1.0,
    phone: 0.0,
    company: 0.90
  },
  explanation: "High similarity based on email match and name similarity"
}
```

### Stage 4: Matching (MatchingService)

**Purpose**: Apply threshold to determine duplicates

**Configuration**:
```typescript
{
  defaultThreshold: 0.8,  // 80% for Contact
  // 0.85 for Company (higher precision)
}
```

**Decision Logic**:
```typescript
if (similarityScore >= threshold) {
  return { isDuplicate: true, score: similarityScore };
} else {
  return { isDuplicate: false, score: similarityScore };
}
```

### Stage 5: Clustering (ClusteringService)

**Purpose**: Group transitively related entities

**Algorithm**: Union-Find (Disjoint Set)
- If A~B (80% similar) and B~C (80% similar), then A, B, C form one cluster
- Handles complex relationship chains
- Selects representative entity (highest average similarity)

**Example**:
```
Entities: [A, B, C, D]
Matches: A~B (85%), B~C (82%), D alone
Result: Cluster 1: [A, B, C] (representative: B)
        Cluster 2: [D]
```

---

## 4. Vector-Based Semantic Similarity

### 4.1 Embedding Generation

**Service**: `TransformersService.ts`
**Model**: `Xenova/all-MiniLM-L6-v2`
**Dimensions**: 384
**Output**: Float32Array (L2 normalized)

**Process**:
1. Input text → Tokenization
2. Model inference → Raw embeddings
3. Mean pooling → Single 384-dim vector
4. L2 normalization → Unit vector

**Storage**: `entities.embedding BLOB` (binary)

### 4.2 Vector Search

**Repository**: `SqliteVecRepository.ts`
**Distance Metric**: L2 Euclidean
**Conversion**: `similarity = 1 / (1 + distance)`

**Query**:
```sql
SELECT id, vec_distance_l2(embedding, ?) as distance
FROM entities
WHERE type = ?
ORDER BY distance ASC
LIMIT ?
```

**Performance**:
- 1K entities: ~5-10ms
- 10K entities: ~10-20ms
- 100K entities: ~50-100ms

### 4.3 Dual-Mode Detection

**Location**: `DuplicateSearchService.ts`

**Mode 1: Vector-First** (preferred)
```typescript
1. Generate embedding for query contact
2. Search similar entities (VectorRepository)
3. Convert distance to similarity
4. Filter by threshold (0.85)
```

**Mode 2: Fuzzy Fallback** (when embeddings unavailable)
```typescript
1. Search by exact email/phone
2. Apply fuzzy name matching
3. Combine results
```

---

## 5. Confidence Thresholds & Tri-State System

**Location**: `src/config/deduplication.config.ts`

| Level | Score Range | UI Behavior | LLM Verification |
|-------|-------------|-------------|------------------|
| **HIGH** | >= 0.85 | Auto-show merge screen | No |
| **BORDERLINE** | 0.70 - 0.85 | Show with warning | Optional |
| **LOW** | < 0.70 | Do not show | No |

**Configuration**:
```typescript
{
  duplicateThreshold: 0.85,        // Show merge screen
  autoMergeThreshold: 0.995,       // Auto-merge (99.5%+ only)

  vector: {
    similarityThreshold: 0.85,
    llmVerificationThreshold: 0.70,  // Request AI review
    topK: 10,
    useLLMVerification: true
  },

  fuzzy: {
    confidenceThreshold: 80,
    fieldWeights: { /* Contact/Company weights */ }
  }
}
```

---

## 6. Database Schema for Duplicate Detection

### 6.1 Entities Table (Core)

```sql
CREATE TABLE entities (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  name TEXT,
  properties JSON,

  -- Similarity/Vector columns
  embedding BLOB,                    -- 384-dim Float32Array
  embedding_status TEXT DEFAULT 'none',  -- none|pending|ready|failed
  embedding_model TEXT,              -- Model identifier
  embedding_version TEXT,            -- Version tracking
  embedding_dimensions INTEGER,      -- 384
  confidence REAL DEFAULT 1.0,       -- Overall confidence

  -- Lifecycle
  is_current INTEGER DEFAULT 1,
  valid_from DATETIME,
  valid_to DATETIME,
  created_at DATETIME,
  updated_at DATETIME,
  deleted_at DATETIME
);
```

### 6.2 Embeddings Errors Table

**Migration**: `20251104000000-add-embedding-status.ts`

```sql
CREATE TABLE embeddings_errors (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  error_message TEXT NOT NULL,
  error_stack TEXT,
  attempt_count INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_attempt_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (entity_id) REFERENCES entities(id)
);
```

**Indexes**:
- `idx_entities_embedding_status` - Find by status
- `idx_embeddings_errors_entity` - Errors by entity
- `idx_embeddings_errors_attempts` - Retry prioritization

### 6.3 Required New Tables for Merge Feature

**DuplicateGroup** (NEW):
```sql
CREATE TABLE duplicate_groups (
  id TEXT PRIMARY KEY,
  confidence_score REAL NOT NULL,       -- 0-1 scale
  detection_method TEXT NOT NULL,       -- 'vector' | 'fuzzy' | 'manual'
  status TEXT DEFAULT 'pending',        -- pending|reviewed|merged|skipped
  reviewed_at DATETIME,
  reviewed_by TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

**MergeHistory** (NEW):
```sql
CREATE TABLE merge_history (
  id TEXT PRIMARY KEY,
  source_entity_ids TEXT NOT NULL,      -- JSON array
  target_entity_id TEXT NOT NULL,
  field_selections JSON NOT NULL,       -- {field: sourceEntityId}
  merged_by TEXT NOT NULL,
  merged_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  is_undone INTEGER DEFAULT 0,
  undone_at DATETIME,
  undone_by TEXT,
  FOREIGN KEY (target_entity_id) REFERENCES entities(id)
);
```

**ContactSnapshot** (NEW):
```sql
CREATE TABLE contact_snapshots (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  snapshot_data JSON NOT NULL,          -- Full entity state
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  merge_history_id TEXT,
  FOREIGN KEY (entity_id) REFERENCES entities(id),
  FOREIGN KEY (merge_history_id) REFERENCES merge_history(id)
);
```

---

## 7. Normalization Utilities

**Location**: `src/utils/normalizationUtils.ts`

### Phone Normalization
```typescript
normalizePhone('+1 (415) 555-1234')
// Returns: '+14155551234'
// - Preserves country codes
// - Digits only
// - Removes international dialing prefix "00"
```

### Company Name Normalization
```typescript
normalizeCompanyName('Apple Inc.')
// Returns: 'apple'
// - Removes legal suffixes (Inc., Corp., LLC, Ltd., Co.)
// - Lowercase
// - Iterative suffix removal (max 10 iterations)
```

### Domain Normalization
```typescript
normalizeDomain('https://www.example.com:8080/path?query=1')
// Returns: 'example.com'
// - Remove protocol, www, port, path, query
```

---

## 8. Key Interfaces & Data Structures

### NormalizedEntity
```typescript
interface NormalizedEntity {
  id: string;
  type: string;
  normalizedFields: Record<string, any>;  // Normalized values
  blockingKeys: string[];                 // For efficient blocking
  originalEntity?: Entity;
}
```

### SimilarityScore
```typescript
interface SimilarityScore {
  overall: number;                    // 0-1 scale
  fieldScores: Record<string, number>;  // Per-field breakdown
  explanation?: string;               // Optional explanation
}
```

### EntityCluster
```typescript
interface EntityCluster {
  entities: NormalizedEntity[];
  entityIds: string[];
  size: number;
  representative?: NormalizedEntity;  // Highest avg similarity
}
```

---

## 9. Performance Benchmarks

### Blocking Performance
- **10K entities**: 50M → 50K comparisons (99% reduction)
- **100K entities**: 5B → 500K comparisons (99.99% reduction)

### Vector Search Performance
| Database Size | Query Time |
|---------------|------------|
| 1K entities   | 5-10ms     |
| 10K entities  | 10-20ms    |
| 100K entities | 50-100ms   |

### Batch Processing
- `batchNormalize()` - Process multiple entities
- `batchCompare()` - Compare multiple pairs
- Error resilience: continues on individual failures

---

## 10. Splink Integration Research

**Reference**: https://github.com/moj-analytical-services/splink

### Fellegi-Sunter Model (Splink's Foundation)

**Core Concept**: Probabilistic record linkage using match/non-match probabilities

**Match Weights**:
```
w = log2(P(agreement | match) / P(agreement | non-match))

Positive weight → Evidence for match
Negative weight → Evidence against match
Zero weight → No information
```

**PersonalFlow Equivalent**:
- Splink uses log-odds weights → We use weighted averages (0-1)
- Splink computes m/u probabilities → We use field weights (35% email, 20% name, etc.)
- Both approaches: field-level scoring + overall aggregation

### Comparison Levels (Splink)

**Example: Name Comparison**
1. Exact match → High weight (+10)
2. Fuzzy match (Jaro-Winkler > 0.9) → Medium weight (+5)
3. Initial match → Low weight (+1)
4. No match → Negative weight (-5)

**PersonalFlow Equivalent**:
- Exact match → 1.0 × weight
- Fuzzy match → fuzz.ratio/100 × weight
- No match → 0.0 × weight

### Blocking (Splink)

**Splink Blocking Rules**:
```python
block_on("email_domain")
block_on("surname", "dob")
```

**PersonalFlow Equivalent**:
```typescript
blockingKeys: [
  'email_domain:example.com',
  'phone_area:415',
  'lastname_initial:d'
]
```

**Finding**: PersonalFlow's blocking strategy aligns with Splink's approach.

### Expectation-Maximization (Splink's Training)

**Splink Feature**: Unsupervised learning of m/u probabilities

**PersonalFlow Decision**: Use **fixed field weights** instead of EM training
- Rationale: Desktop CRM with limited data volume
- Fixed weights are interpretable and predictable
- No training data required

### Splink Comparison Functions

| Splink Function | PersonalFlow Equivalent |
|----------------|-------------------------|
| `exact_match()` | Email/phone exact comparison |
| `jaro_winkler()` | fuzzball.ratio() for names |
| `cosine_similarity()` | Vector L2 distance (embeddings) |

---

## 11. Patterns from Splink for UI Design

### Pattern 1: Match Weights Visualization

**Splink Approach**: Display contribution of each field to overall score
```
Email: +12.5 (exact match)
First Name: +3.2 (fuzzy: 0.85)
Last Name: +4.1 (exact match)
Phone: -2.0 (no match)
────────────────────────
Total: +17.8 → 95% confidence
```

**PersonalFlow Adaptation**:
```typescript
{
  overall: 0.87,
  fieldScores: {
    email: 1.0,      // 35% × 1.0 = 0.35
    firstName: 0.75, // 20% × 0.75 = 0.15
    lastName: 1.0,   // 20% × 1.0 = 0.20
    phone: 0.0,      // 15% × 0.0 = 0.0
    company: 0.90    // 10% × 0.90 = 0.09
  }
}
```

**UI Mockup**:
```
┌─────────────────────────────────────────┐
│ Field Contributions to 87% Confidence   │
├─────────────────────────────────────────┤
│ ✓ Email         [████████████] 35%      │
│ ≈ First Name    [██████      ] 15%      │
│ ✓ Last Name     [████████    ] 20%      │
│ ✗ Phone         [            ]  0%      │
│ ≈ Company       [███████     ]  9%      │
└─────────────────────────────────────────┘
```

### Pattern 2: Waterfall Chart (Splink's Match Weight Chart)

**Concept**: Show cumulative contribution of each field

```
Starting probability: 2%
+ Email match: → 45%
+ Last name exact: → 70%
+ First name fuzzy: → 87%
+ Phone missing: → 87% (no change)
+ Company fuzzy: → 94%
Final probability: 94%
```

**PersonalFlow Decision**: Use **horizontal bar chart** instead
- Simpler to implement
- Easier to understand for non-technical users
- Works well with our 0-1 weighted scoring

### Pattern 3: Comparison Viewer (Splink UI)

**Splink's Side-by-Side Layout**:
```
┌──────────────┬──────────────┐
│   Record A   │   Record B   │
├──────────────┼──────────────┤
│ John Smith   │ Jon Smith    │ ← Highlighted diff
│ john@a.com   │ john@a.com   │ ← Green (match)
│ 415-555-1234 │ 555-555-6789 │ ← Red (mismatch)
└──────────────┴──────────────┘
```

**PersonalFlow Adaptation**: Add **field selection controls**
```
┌──────────────┬──────────────┐
│   Record A   │   Record B   │
├──────────────┼──────────────┤
│ ⦿ John Smith │ ○ Jon Smith  │ ← Radio selection
│ ⦿ john@a.com │ ○ john@a.com │
│ ⦿ 415-555... │ ○ 555-555... │
└──────────────┴──────────────┘
```

---

## 12. Recommendations for Implementation

### Leverage Existing Infrastructure ✅

**Backend Services** (Use as-is):
- DeduplicationService (5-stage pipeline)
- ContactDeduplicationStrategy (fuzzy matching)
- ComparisonService (similarity calculation)
- ClusteringService (Union-Find grouping)
- VectorRepository (embedding search)

**New Backend Services** (Required):
- EntityMergeService (merge execution logic)
- MergeHistoryService (undo/audit trail)
- DuplicateReviewService (batch review queue)

### New Database Tables ✅

1. **duplicate_groups**: Store detected duplicates with confidence scores
2. **merge_history**: Audit trail for all merge operations
3. **contact_snapshots**: Enable undo by preserving pre-merge state

### Frontend Components (Net New) ✅

1. **DuplicateListView**: Display detected duplicate groups sorted by confidence
2. **SideBySideComparisonView**: Field-by-field comparison with diff highlighting
3. **FieldSelector**: Radio buttons for selecting field values
4. **MergeConfirmationDialog**: Preview merged result before commit
5. **BatchReviewQueue**: Navigate through multiple duplicate groups
6. **UndoMergeButton**: Restore original records from snapshot

### IPC Handlers (New Channels) ✅

```typescript
// Duplicate detection
'duplicate:find-all'
'duplicate:find-for-contact'

// Merge operations
'merge:preview'
'merge:execute'
'merge:undo'

// Batch review
'review:get-queue'
'review:next'
'review:skip'
```

### AI Integration (Optional Enhancement) ⚡

**Use Case**: Borderline matches (0.70-0.85 confidence)

**Process**:
1. Detect borderline similarity
2. Generate natural language prompt:
   ```
   Are these the same person?
   Record A: John Smith, john@apple.com, 415-555-1234
   Record B: Jon Smith, john@apple.com, 555-555-6789

   Consider:
   - Name similarity: "John" vs "Jon" (common nickname)
   - Email match: 100%
   - Phone mismatch: Different numbers
   ```
3. LLM response: "Likely the same person. The name difference is a typo and email is identical."
4. Boost confidence: 0.75 → 0.88

**Implementation**: Use existing `TransformersService` or `OllamaService`

---

## 13. Summary of Findings

### What We Have ✅
1. **Complete deduplication pipeline** with 5 stages
2. **Fuzzy matching** via fuzzball library
3. **Vector search** with embeddings (384 dimensions)
4. **Performance optimizations** (blocking, batch processing)
5. **Configurable thresholds** (tri-state confidence system)
6. **Field-level scoring** with weighted averages
7. **Transitive clustering** with Union-Find algorithm

### What We Need ✅
1. **UI components** for manual review and field selection
2. **Database tables** for duplicate groups, merge history, snapshots
3. **IPC handlers** for duplicate detection and merge operations
4. **Merge execution logic** (field-by-field merging)
5. **Undo functionality** using snapshots and transactions
6. **Batch review workflow** (queue, navigation, skip)

### Architecture Decision ✅

**Focus Area**: **UI/UX Layer** for duplicate review and merging

**Rationale**:
- Backend detection is mature and production-ready
- User experience is the bottleneck for data cleanup
- Manual review ensures data quality control
- Field-level selection prevents accidental data loss

---

## References

1. **Splink Documentation**: https://github.com/moj-analytical-services/splink
2. **Fellegi-Sunter Model**: Probabilistic record linkage theory
3. **PersonalFlow Services**:
   - `DeduplicationService.ts`
   - `ContactDeduplicationStrategy.ts`
   - `DuplicateSearchService.ts`
   - `TransformersService.ts`
4. **Normalization Utilities**: `normalizationUtils.ts`
5. **Database Schema**: `20251001000000-create-kg-core-tables.ts`
