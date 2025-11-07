# Data Model: Bulk Contact Import from CSV

**Feature**: 001-csv-bulk-import
**Date**: 2025-11-04
**Architecture**: Knowledge Graph (entities, relations, observations)

## Entity Types

### 1. CSV Import Session (Entity Type: `ImportSession`)

**Purpose**: Represents a single CSV import operation with metadata and tracking

**Properties** (snake_case in database):
```typescript
{
  id: string;                    // Entity ID: imp-session-{uuid}
  type: 'ImportSession';         // Entity type
  name: string;                  // Display name: "Import: {filename}"
  properties: {
    filename: string;            // Original CSV filename
    file_size: number;           // File size in bytes
    status: 'pending' | 'processing' | 'completed' | 'cancelled' | 'failed';
    batch_id: string;            // Unique batch identifier for grouping
    total_rows: number;          // Total rows in CSV
    processed_rows: number;      // Rows processed so far
    successful_rows: number;     // Successfully imported rows
    failed_rows: number;         // Failed rows
    skipped_rows: number;        // Skipped duplicates
    csv_content: string;         // Raw CSV payload used for validation/execution
    started_at: string;          // ISO timestamp
    completed_at: string | null; // ISO timestamp or null
    error_message: string | null; // Error details if failed
    user_id: string;             // User who initiated import
  };
  created_at: string;            // Entity creation timestamp
  updated_at: string;            // Last update timestamp
  is_current: 1;                 // Active status
}
```

**Relationships**:
- `created_contact` → Contact entities (one-to-many)
- `created_email` → Email entities (one-to-many)
- `created_phone` → Phone entities (one-to-many)
- `created_company` → Company entities (one-to-many)
- `has_errors` → ImportErrorRecord entities (one-to-many)

**State Transitions**:
```
pending → processing → completed
                    → cancelled
                    → failed
```

**Validation Rules**:
- `filename`: Required, non-empty string, must end with .csv
- `file_size`: Required, positive integer, ≤ 50MB (52,428,800 bytes)
- `status`: Required, one of enum values
- `batch_id`: Required, unique per import session
- `total_rows`: Required, non-negative integer
- `user_id`: Required, valid user entity ID

---

### 2. Import Validation Result (Entity Type: `ValidationResult`)

**Purpose**: Contains validation outcomes for a CSV import session

**Properties** (snake_case in database):
```typescript
{
  id: string;                    // Entity ID: val-result-{uuid}
  type: 'ValidationResult';
  name: string;                  // "Validation for {filename}"
  properties: {
    session_id: string;          // Reference to ImportSession entity
    valid_count: number;         // Number of valid rows
    error_count: number;         // Number of rows with errors
    duplicate_count: number;     // Number of potential duplicates detected
    validation_errors: Array<{
      row_number: number;
      field_name: string;
      error_type: 'missing_required' | 'invalid_format' | 'duplicate_in_csv';
      error_message: string;
    }>;
    validated_at: string;        // ISO timestamp
  };
  created_at: string;
  updated_at: string;
  is_current: 1;
}
```

**Relationships**:
- `validates` → ImportSession (one-to-one)

**Validation Rules**:
- `session_id`: Required, must reference existing ImportSession
- `valid_count`: Required, non-negative integer
- `error_count`: Required, non-negative integer
- `duplicate_count`: Required, non-negative integer
- `valid_count + error_count`: Must equal total_rows from session

---

### 3. Column Mapping (Entity Type: `ColumnMapping`)

**Purpose**: Defines mapping between CSV columns and PersonalFlow field types

**Properties** (snake_case in database):
```typescript
{
  id: string;                    // Entity ID: col-map-{uuid}
  type: 'ColumnMapping';
  name: string;                  // "Column Mapping for {filename}"
  properties: {
    session_id: string;          // Reference to ImportSession
    mappings: Array<{
      csv_column_name: string;   // Original CSV column name
      csv_column_index: number;  // Zero-based column index
      mapped_to_field: string;   // PersonalFlow field: firstName, lastName, email, phone, company, jobTitle, notes, tags
      is_primary: boolean;       // For email/phone: is this the primary one?
      skip_column: boolean;      // If true, don't import this column
      confidence: number;        // Auto-mapping confidence (0-100)
      manually_adjusted: boolean; // User manually changed mapping
    }>;
    delimiter: ',' | ';' | '\t';  // Detected CSV delimiter
    has_header_row: boolean;     // Does CSV have header row?
    encoding: string;            // Detected encoding (UTF-8, ISO-8859-1, etc.)
    created_at: string;          // ISO timestamp
  };
  created_at: string;
  updated_at: string;
  is_current: 1;
}
```

**Relationships**:
- `maps_for` → ImportSession (one-to-one)

**Validation Rules**:
- `session_id`: Required, must reference existing ImportSession
- `mappings`: Required, non-empty array
- `mappings[].csv_column_name`: Required, non-empty string
- `mappings[].csv_column_index`: Required, non-negative integer, unique within mappings
- `mappings[].mapped_to_field`: Required if not skipped, one of valid field names
- `mappings[].confidence`: Required, 0-100 integer
- At least one mapping must have `mapped_to_field` in: ['firstName', 'lastName', 'email']

---

### 4. Import Error Record (Entity Type: `ImportError`)

**Purpose**: Individual error entry for a failed row during import

**Properties** (snake_case in database):
```typescript
{
  id: string;                    // Entity ID: imp-error-{uuid}
  type: 'ImportError';
  name: string;                  // "Error: Row {row_number}"
  properties: {
    session_id: string;          // Reference to ImportSession
    row_number: number;          // 1-based row number in CSV
    original_data: Record<string, string>; // Original CSV row data
    error_type: 'validation' | 'database' | 'duplicate' | 'unknown';
    error_message: string;       // Human-readable error description
    error_details: any | null;   // Additional error context (stack trace, etc.)
    failed_at: string;           // ISO timestamp
  };
  created_at: string;
  updated_at: string;
  is_current: 1;
}
```

**Relationships**:
- `error_for` → ImportSession (many-to-one)

**Validation Rules**:
- `session_id`: Required, must reference existing ImportSession
- `row_number`: Required, positive integer
- `original_data`: Required, non-empty object
- `error_type`: Required, one of enum values
- `error_message`: Required, non-empty string

---

### 5. Knowledge Graph Entities (Created During Import)

#### Contact Entity (Existing KG Type)

**Properties** (snake_case in database):
```typescript
{
  id: string;                    // Entity ID: contact-{uuid}
  type: 'Contact';
  name: string;                  // Full name: "{first_name} {last_name}"
  properties: {
    first_name: string;
    last_name: string | null;
    job_title: string | null;
    company_id: string | null;   // Reference to Company entity
    notes: string | null;
    tags: string[] | null;
    // Metadata
    source: 'csv_import';        // Import source identifier
    batch_id: string;            // Batch ID from ImportSession
    import_session_id: string;   // Reference to ImportSession
    imported_at: string;         // ISO timestamp
  };
  created_at: string;
  updated_at: string;
  is_current: 1;
}
```

#### Email Entity (Existing KG Type)

**Properties** (snake_case in database):
```typescript
{
  id: string;                    // Entity ID: email-{uuid}
  type: 'Email';
  name: string;                  // Email address (lowercase)
  properties: {
    address: string;             // Email address (lowercase, validated)
    is_verified: boolean;        // Email verification status
    // Metadata
    source: 'csv_import';
    batch_id: string;
    import_session_id: string;
    imported_at: string;
  };
  created_at: string;
  updated_at: string;
  is_current: 1;
}
```

**Relationships**:
- `has_email` → Contact (many-to-one with `is_primary` property)

#### Phone Entity (Existing KG Type)

**Properties** (snake_case in database):
```typescript
{
  id: string;                    // Entity ID: phone-{uuid}
  type: 'Phone';
  name: string;                  // Phone number (E.164 normalized)
  properties: {
    number_normalized: string;   // E.164 format: +15551234567
    number_display: string;      // User-entered format for display
    country_code: string | null; // ISO country code (US, CA, etc.)
    // Metadata
    source: 'csv_import';
    batch_id: string;
    import_session_id: string;
    imported_at: string;
  };
  created_at: string;
  updated_at: string;
  is_current: 1;
}
```

**Relationships**:
- `has_phone` → Contact (many-to-one with `is_primary` property)

#### Company Entity (Existing KG Type)

**Properties** (snake_case in database):
```typescript
{
  id: string;                    // Entity ID: company-{uuid}
  type: 'Company';
  name: string;                  // Company name
  properties: {
    domain: string | null;       // Company domain (extracted from email if available)
    // Metadata
    source: 'csv_import';
    batch_id: string;
    import_session_id: string;
    imported_at: string;
  };
  created_at: string;
  updated_at: string;
  is_current: 1;
}
```

**Relationships**:
- `works_at` → Contact (one-to-many)

---

## Relationships

### Import Session Relationships

| Relation Type | From Entity | To Entity | Properties | Description |
|---------------|-------------|-----------|------------|-------------|
| `created_contact` | ImportSession | Contact | `{ created_at: string }` | Links session to contacts it created |
| `created_email` | ImportSession | Email | `{ created_at: string }` | Links session to emails it created |
| `created_phone` | ImportSession | Phone | `{ created_at: string }` | Links session to phones it created |
| `created_company` | ImportSession | Company | `{ created_at: string }` | Links session to companies it created |
| `has_errors` | ImportSession | ImportError | `{ count: number }` | Links session to its error records |
| `validates` | ValidationResult | ImportSession | `{ validated_at: string }` | Links validation to its session |
| `maps_for` | ColumnMapping | ImportSession | `{ created_at: string }` | Links mapping to its session |

### Contact Relationships (Enhanced with Import Metadata)

| Relation Type | From Entity | To Entity | Properties | Description |
|---------------|-------------|-----------|------------|-------------|
| `has_email` | Contact | Email | `{ is_primary: boolean, imported_from_csv: boolean, batch_id: string }` | Contact's email addresses |
| `has_phone` | Contact | Phone | `{ is_primary: boolean, imported_from_csv: boolean, batch_id: string }` | Contact's phone numbers |
| `works_at` | Contact | Company | `{ job_title: string \| null, imported_from_csv: boolean, batch_id: string }` | Employment relationship |
| `tagged_with` | Contact | Tag | `{ imported_from_csv: boolean, batch_id: string }` | Contact tags/categories |

---

## Database Queries

### Common Query Patterns

#### 1. Get All Contacts from Import Session

```sql
SELECT e.*
FROM entities e
JOIN relations r ON r.to_entity_id = e.id
WHERE r.from_entity_id = :session_id
  AND r.relation_type = 'created_contact'
  AND e.is_current = 1
ORDER BY e.created_at DESC;
```

#### 2. Get Import Session with Statistics

```sql
SELECT
  e.*,
  json_extract(e.properties, '$.successful_rows') as successful,
  json_extract(e.properties, '$.failed_rows') as failed,
  json_extract(e.properties, '$.skipped_rows') as skipped
FROM entities e
WHERE e.type = 'ImportSession'
  AND e.id = :session_id
  AND e.is_current = 1;
```

#### 3. Find Duplicate Contacts by Email (During Import)

```sql
-- Find existing contacts with matching email
SELECT DISTINCT c.*
FROM entities c
JOIN relations r ON r.from_entity_id = c.id
JOIN entities e ON e.id = r.to_entity_id
WHERE c.type = 'Contact'
  AND r.relation_type = 'has_email'
  AND e.type = 'Email'
  AND LOWER(e.name) = LOWER(:email_address)
  AND c.is_current = 1
  AND e.is_current = 1;
```

#### 4. Get All Errors for Import Session

```sql
SELECT e.*
FROM entities e
JOIN relations r ON r.to_entity_id = e.id
WHERE r.from_entity_id = :session_id
  AND r.relation_type = 'has_errors'
  AND e.type = 'ImportError'
  AND e.is_current = 1
ORDER BY json_extract(e.properties, '$.row_number') ASC;
```

#### 5. Get Import History for User

```sql
SELECT e.*
FROM entities e
WHERE e.type = 'ImportSession'
  AND json_extract(e.properties, '$.user_id') = :user_id
  AND e.is_current = 1
ORDER BY e.created_at DESC
LIMIT 50;
```

---

## Data Flow

### Import Session Lifecycle

```
1. CREATE ImportSession (status: 'pending')
   ↓
2. CREATE ColumnMapping (with auto-detected mappings)
   ↓
3. User adjusts mappings (if needed)
   ↓
4. CREATE ValidationResult (validate all rows)
   ↓
5. UPDATE ImportSession (status: 'processing')
   ↓
6. For each valid row:
   - CREATE Contact entity
   - CREATE Email entities + has_email relations
   - CREATE Phone entities + has_phone relations
   - CREATE/LINK Company entity + works_at relation
   - CREATE created_contact relation
   ↓
7. For each error:
   - CREATE ImportError entity
   - CREATE has_errors relation
   ↓
8. UPDATE ImportSession (status: 'completed' | 'cancelled' | 'failed')
```

### Batch Processing Pattern

```
Transaction Start
  ↓
  For batch of 100 rows:
    → Validate batch
    → Create entities for valid rows
    → Create relationships
    → Log errors for invalid rows
    → Send progress event
    → Check cancellation flag
  ↓
Transaction Commit
```

---

## Indexing Strategy

### Recommended Indexes

```sql
-- ImportSession queries
CREATE INDEX idx_import_session_user
  ON entities(json_extract(properties, '$.user_id'))
  WHERE type = 'ImportSession';

CREATE INDEX idx_import_session_status
  ON entities(json_extract(properties, '$.status'))
  WHERE type = 'ImportSession';

CREATE INDEX idx_import_session_batch
  ON entities(json_extract(properties, '$.batch_id'))
  WHERE type = 'ImportSession';

-- Contact import source tracking
CREATE INDEX idx_contact_batch
  ON entities(json_extract(properties, '$.batch_id'))
  WHERE type = 'Contact';

CREATE INDEX idx_contact_source
  ON entities(json_extract(properties, '$.source'))
  WHERE type = 'Contact';

-- Email/Phone for duplicate detection
CREATE INDEX idx_email_address
  ON entities(LOWER(name))
  WHERE type = 'Email';

CREATE INDEX idx_phone_normalized
  ON entities(json_extract(properties, '$.number_normalized'))
  WHERE type = 'Phone';
```

---

## Summary

This data model leverages PersonalFlow's Knowledge Graph architecture to store import metadata and created entities. All import-related data (sessions, mappings, validation results, errors) are stored as entities with relationships to the contacts they create. This provides:

1. **Complete audit trail**: Track which contacts came from which import
2. **Batch operations**: Query all contacts from a specific import
3. **Error tracking**: Store and retrieve detailed error information
4. **Duplicate prevention**: Query existing emails/phones before creating new entities
5. **Progress tracking**: Update session entity properties as import progresses
6. **Rollback capability**: Use batch_id to identify and remove imported contacts if needed

All entities use snake_case in the database (properties JSON) and are transformed to camelCase in the frontend via transformer layer, maintaining PersonalFlow's naming convention standards.
