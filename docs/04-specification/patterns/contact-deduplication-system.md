# Contact Deduplication System

## Overview

PersonalFLOW employs a 6-stage deduplication pipeline for detecting and managing duplicate contacts with high accuracy and performance. The system uses configurable similarity algorithms, intelligent clustering, and user-driven merge resolution.

## Architecture

### 6-Stage Pipeline

```
┌─────────────────────────────────────────────────────────────────────┐
│                        Contact Entry                                 │
└──────────────────────────────┬──────────────────────────────────────┘
                               ↓
┌──────────────────────────────────────────────────────────────────────┐
│  Stage 1: Normalization                                              │
│  NameNormalizer, EmailNormalizer, PhoneNormalizer, AddressNormalizer │
└──────────────────────────────┬───────────────────────────────────────┘
                               ↓
┌──────────────────────────────────────────────────────────────────────┐
│  Stage 2: Blocking                                                   │
│  BlockingKeyGenerator (email domain, phone prefix, name soundex)     │
└──────────────────────────────┬───────────────────────────────────────┘
                               ↓
┌──────────────────────────────────────────────────────────────────────┐
│  Stage 3: Similarity Calculation                                     │
│  Exact, JaroWinkler, Levenshtein, Phonetic (Double Metaphone)       │
└──────────────────────────────┬───────────────────────────────────────┘
                               ↓
┌──────────────────────────────────────────────────────────────────────┐
│  Stage 4: Composite Scoring                                          │
│  Weighted field aggregation (email: 35%, phone: 25%, name: 20%...)  │
└──────────────────────────────┬───────────────────────────────────────┘
                               ↓
┌──────────────────────────────────────────────────────────────────────┐
│  Stage 5: Clustering                                                 │
│  UnionFind data structure for transitive duplicate grouping         │
└──────────────────────────────┬───────────────────────────────────────┘
                               ↓
┌──────────────────────────────────────────────────────────────────────┐
│  Stage 6: Merge                                                      │
│  GoldenRecordBuilder with configurable precedence rules             │
└──────────────────────────────────────────────────────────────────────┘
```

## Stage Details

### Stage 1: Normalization

Normalizers clean and standardize field values before comparison.

#### NameNormalizer
- Preserves hyphens in hyphenated names
- Removes accents (Jean-François → jean-francois)
- Lowercases all characters
- Trims whitespace

#### EmailNormalizer
- Lowercases entire email
- Removes dots from Gmail addresses (j.doe@gmail.com → jdoe@gmail.com)
- Removes plus aliases (user+tag@domain.com → user@domain.com)
- Validates email format

#### PhoneNormalizer
- Extracts digits only
- Handles international prefixes (+1, +44, etc.)
- Normalizes to consistent format

#### AddressNormalizer
- Standardizes abbreviations (St. → Street, Ave → Avenue)
- Normalizes case and whitespace

### Stage 2: Blocking

Blocking reduces comparison space from O(n²) to O(n) by grouping likely duplicates.

#### Blocking Keys
- **Email domain**: `example.com`
- **Phone prefix**: First 6 digits
- **Name soundex**: Phonetic encoding of name

Records sharing any blocking key are compared; others are skipped.

### Stage 3: Similarity Calculation

Each field is compared using appropriate algorithms:

#### Available Calculators
- **ExactCalculator**: Binary match (0 or 1)
- **JaroWinklerCalculator**: String similarity with prefix bonus (0.0 - 1.0)
- **LevenshteinCalculator**: Edit distance normalized (0.0 - 1.0)
- **PhoneticCalculator**: Double Metaphone encoding (0.0 - 1.0)

#### Field-Algorithm Mapping
```typescript
{
  fullName: ['jaro-winkler', 'phonetic'],  // Combined approach
  email: ['exact', 'levenshtein'],         // Exact preferred, fuzzy fallback
  phone: ['exact'],                         // Normalized phone comparison
  company: ['jaro-winkler'],               // Company name variations
  address: ['levenshtein']                 // Address variations
}
```

### Stage 4: Composite Scoring

Weighted aggregation of field scores:

```typescript
const DEFAULT_FIELD_WEIGHTS = {
  email: 0.35,      // Email is most reliable identifier
  phone: 0.25,      // Phone is highly reliable
  fullName: 0.20,   // Names have variations
  company: 0.10,    // Company context
  address: 0.10     // Address context
};
```

**Formula**: `finalScore = Σ(fieldScore × fieldWeight)`

### Stage 5: Clustering

The UnionFind data structure groups transitively related duplicates:

- If A matches B (score > threshold) and B matches C, then {A, B, C} form a cluster
- Efficient union-find with path compression
- No maximum cluster size: the whole cluster becomes one group, and a group of any size can be merged (spec 002 FR-034, spec 004 FR-016)

### Stage 6: Merge

GoldenRecordBuilder creates merged records with configurable precedence:

#### Precedence Rules
1. **Completeness**: Non-null values preferred over null
2. **Recency**: More recent values preferred (when `preferRecent: true`)
3. **Source priority**: `manual > import > api > sync`

#### Field Handling
- **Scalar fields**: Best value selected by precedence
- **Array fields**: Merged and deduplicated (emails, phones)
- **Nested objects**: Deep merge with precedence

## Configuration

### Default Thresholds

```typescript
const DEFAULT_DEDUP_CONFIG = {
  similarity: {
    autoMergeThreshold: 0.85,    // Automatic merge
    reviewThreshold: 0.65,       // Manual review required
    noMatchThreshold: 0.65       // Below = not a duplicate
  },
  blocking: {
    useEmailDomain: true,
    usePhonePrefix: true,
    useNameSoundex: true
  },
  merge: {
    preferRecent: true,
    preferComplete: true,
    sourcePriority: ['manual', 'import', 'api', 'sync']
  },
  clustering: {
    maxClusterSize: 10           // GoldenRecordBuilder default only; detection ignores it, merges override it
  }
};
```

### Match Classifications

| Score Range | Classification | Action |
|-------------|----------------|--------|
| ≥ 0.85 | `auto_merge` | Automatic merge |
| 0.65 - 0.85 | `review` | User review required |
| < 0.65 | `no_match` | Not considered duplicate |

## UI Components

### DuplicateListView
- Virtualized list for 100+ duplicate groups
- Debounced filter changes (300ms)
- Status, entity type, and confidence filters
- Batch review capability

### SideBySideComparisonView
- Field-by-field comparison table
- Radio button selection for each field
- Visual diff highlighting
- Keyboard navigation support (Enter/Space)

### MergePreviewPanel
- Preview of merged golden record
- Validation errors and warnings
- Confirm/cancel actions

## Accessibility

### ARIA Implementation
- `role="radiogroup"` for field selection rows
- `role="radio"` with `aria-checked` for value cells
- `aria-label` with field names and values
- `sr-only` descriptions for difference reasons
- `tabIndex={0}` for keyboard focus

### Keyboard Navigation
- **Tab**: Navigate between interactive elements
- **Enter/Space**: Select field value
- **Arrow keys**: Navigate within radiogroups

## Data Flow

### Merge History & Undo

```
Merge Operation
    ↓
Create Snapshots (pre-merge state of all entities)
    ↓
Execute Merge (create golden record, soft-delete duplicates)
    ↓
Record in merge_history table
    ↓
Undo Available for 90 days (snapshot retention)
```

### Snapshot Schema
- Full entity properties (PII preserved for restoration)
- Relationship snapshots
- TTL expiration (90 days default)

## Performance Characteristics

### Blocking Efficiency
- **Without blocking**: O(n²) comparisons
- **With blocking**: O(n × k) where k = average block size

### Virtualization
- Enabled for lists with 50+ items
- Uses `@tanstack/react-virtual`
- Estimated item height: 160px
- Overscan: 5 items

### Debouncing
- Filter changes: 300ms debounce
- Prevents excessive IPC calls

## Testing

### Test Coverage
- **Unit tests**: Individual calculators, normalizers, clustering
- **Integration tests**: Full pipeline with realistic data
- **Accessibility tests**: ARIA compliance, keyboard navigation

### Test Data Patterns
```typescript
// High confidence match
{ email: 'same@email.com', phone: '+1234567890' }

// Name variation match
{ fullName: 'Jean-François Müller' } vs { fullName: 'Jean Francois Muller' }

// Company match
{ company: 'Acme Corp' } vs { company: 'ACME Corporation' }
```

## Error Handling

### Graceful Degradation
1. Blocking failure → Full pairwise comparison (slower)
2. Similarity calculation error → Skip field, continue
3. Clustering error → Return ungrouped pairs
4. Merge error → Rollback with snapshot restoration

### Validation
- A duplicate group needs at least 2 records. Detected groups and merges have no maximum; `duplicate:create-manual-group` still accepts at most 10 ids (see DW-1316)
- Invalid entity data skipped with warning
- Merge conflicts logged for debugging

## Future Enhancements

### Planned
- Machine learning for threshold optimization
- User feedback loop for false positive/negative learning
- Cross-entity deduplication (Contact-Company links)
- Incremental reprocessing after edits

### Experimental
- Vector embedding similarity (complementary to string matching)
- Active learning from merge decisions
- Automated confidence calibration
