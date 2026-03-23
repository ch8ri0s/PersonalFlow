# Data Model: Merge Field Selection

**Feature**: 004-merge-field-selection
**Date**: 2025-12-07

## Existing Entities (Knowledge Graph)

### Contact Entity
```typescript
// Stored in: entities table (type = 'Contact')
interface ContactEntity {
  id: string;                    // UUID
  type: 'Contact';
  name: string;                  // Display name (derived)
  properties: {
    first_name: string;          // Required
    last_name: string;           // Required
    company_id?: string;         // FK to Company entity
    job_title?: string;
    notes?: string;
    // ... other contact fields
  };
  is_current: boolean;           // Soft delete flag
  created_at: string;
  updated_at: string;
}
```

### Email Entity
```typescript
// Stored in: entities table (type = 'Email')
interface EmailEntity {
  id: string;                    // UUID
  type: 'Email';
  name: string;                  // The email address
  properties: {
    address: string;             // The email address (canonical)
    type?: 'work' | 'personal' | 'other';
    is_primary?: boolean;
  };
  is_current: boolean;
  created_at: string;
  updated_at: string;
}
```

### Phone Entity
```typescript
// Stored in: entities table (type = 'Phone')
interface PhoneEntity {
  id: string;                    // UUID
  type: 'Phone';
  name: string;                  // The phone number
  properties: {
    number: string;              // The phone number (as entered)
    type?: 'mobile' | 'work' | 'home' | 'other';
    is_primary?: boolean;
  };
  is_current: boolean;
  created_at: string;
  updated_at: string;
}
```

### Relations
```typescript
// Stored in: relations table
interface ContactEmailRelation {
  id: string;
  source_entity_id: string;      // Contact ID
  target_entity_id: string;      // Email ID
  relation_type: 'has_email';
  properties: {
    is_primary?: boolean;
  };
  is_current: boolean;
}

interface ContactPhoneRelation {
  id: string;
  source_entity_id: string;      // Contact ID
  target_entity_id: string;      // Phone ID
  relation_type: 'has_phone';
  properties: {
    is_primary?: boolean;
  };
  is_current: boolean;
}
```

---

## New Types for Merge Field Selection

### MergeFieldSelections
```typescript
/**
 * User's field selections for merge operation.
 * Single-value fields have one selected value.
 * Multi-value fields have array of selected relation IDs.
 */
interface MergeFieldSelections {
  // Single-value fields (select one)
  first_name: string | null;           // Selected value
  last_name: string | null;            // Selected value
  company_id: string | null;           // Selected Company entity ID

  // Multi-value fields (select many)
  selected_email_ids: string[];        // Email entity IDs to keep
  selected_phone_ids: string[];        // Phone entity IDs to keep
}
```

### FieldOption
```typescript
/**
 * A selectable option for a single-value field.
 * Tracks which source entities have this value.
 */
interface FieldOption {
  value: string;                       // The field value
  source_entity_ids: string[];         // Which candidates have this value
  display_label: string;               // Display text (may include count)
  is_auto_selected: boolean;           // True if all candidates have same value
}
```

### RelationOption
```typescript
/**
 * A selectable option for a multi-value field (email/phone).
 */
interface RelationOption {
  entity_id: string;                   // Email or Phone entity ID
  value: string;                       // The email address or phone number
  type?: string;                       // work/personal/mobile/etc.
  source_contact_id: string;           // Which contact this came from
  is_primary: boolean;                 // Primary flag from relation
}
```

### MergeCandidate
```typescript
/**
 * A contact candidate in the merge operation with all its relations.
 */
interface MergeCandidate {
  entity_id: string;
  first_name: string;
  last_name: string;
  company_id: string | null;
  company_name: string | null;         // Denormalized for display
  emails: RelationOption[];
  phones: RelationOption[];
  is_representative: boolean;          // Will keep this contact's ID
}
```

### MergeFieldSelectionState
```typescript
/**
 * Complete UI state for the merge field selection screen.
 */
interface MergeFieldSelectionState {
  // Candidates
  candidates: MergeCandidate[];
  representative_entity_id: string;

  // Field options (de-duplicated)
  first_name_options: FieldOption[];
  last_name_options: FieldOption[];
  company_options: FieldOption[];
  email_options: RelationOption[];
  phone_options: RelationOption[];

  // Current selections
  selections: MergeFieldSelections;

  // Validation
  validation_errors: ValidationError[];
  is_valid: boolean;

  // Preview
  preview: MergePreview | null;
}
```

### MergePreview
```typescript
/**
 * Preview of the merged contact result.
 */
interface MergePreview {
  first_name: string;
  last_name: string;
  full_name: string;                   // Computed: first_name + last_name
  company_name: string | null;
  emails: Array<{
    address: string;
    type?: string;
    is_primary: boolean;
  }>;
  phones: Array<{
    number: string;
    type?: string;
    is_primary: boolean;
  }>;
}
```

### ValidationError
```typescript
interface ValidationError {
  field: 'first_name' | 'last_name' | 'company' | 'emails' | 'phones';
  message: string;
}
```

---

## IPC Request/Response Types

### MergeWithFieldSelections Request
```typescript
/**
 * Request to execute merge with explicit field selections.
 * Extends existing merge:execute contract.
 */
interface MergeWithFieldSelectionsRequest {
  duplicate_group_id: string;          // The group being merged
  representative_entity_id: string;    // Contact ID to preserve
  duplicate_entity_ids: string[];      // Contact IDs to delete
  field_selections: MergeFieldSelections;
}
```

### MergeWithFieldSelections Response
```typescript
interface MergeWithFieldSelectionsResponse {
  success: boolean;
  merged_entity_id: string;            // The representative contact ID
  merge_history_id: string;            // For undo capability
  deleted_entity_count: number;        // How many contacts removed
  deleted_relation_count: number;      // How many emails/phones removed
  error?: string;
}
```

### GetMergeCandidates Request
```typescript
/**
 * Request to get candidates for merge field selection.
 */
interface GetMergeCandidatesRequest {
  duplicate_group_id: string;
}
```

### GetMergeCandidates Response
```typescript
interface GetMergeCandidatesResponse {
  success: boolean;
  data?: {
    candidates: MergeCandidate[];
    representative_entity_id: string;
    first_name_options: FieldOption[];
    last_name_options: FieldOption[];
    company_options: FieldOption[];
    email_options: RelationOption[];
    phone_options: RelationOption[];
    auto_selections: Partial<MergeFieldSelections>;  // Pre-selected identical values
  };
  error?: string;
}
```

---

## Database Impact

### No Schema Changes Required

This feature uses existing Knowledge Graph tables:
- `entities` - Contacts, Emails, Phones, Companies
- `relations` - has_email, has_phone relationships
- `merge_history` - Audit trail (existing)
- `contact_snapshots` - Undo support (existing)

### Query Patterns

**Get candidates with relations** (batch):
```sql
-- Get all contacts in group
SELECT e.* FROM entities e
JOIN duplicate_group_members dgm ON dgm.entity_id = e.id
WHERE dgm.duplicate_group_id = ?
  AND e.is_current = 1;

-- Get all emails for those contacts (batch)
SELECT e.*, r.source_entity_id as contact_id, r.properties as relation_props
FROM entities e
JOIN relations r ON r.target_entity_id = e.id
WHERE r.source_entity_id IN (?, ?, ?)  -- contact IDs
  AND r.relation_type = 'has_email'
  AND r.is_current = 1
  AND e.is_current = 1;

-- Same pattern for phones
```

**Delete non-selected relations**:
```sql
-- Mark relations as deleted
UPDATE relations
SET is_current = 0, updated_at = ?
WHERE target_entity_id IN (?, ?, ?)  -- non-selected email/phone IDs
  AND is_current = 1;

-- Mark entities as deleted
UPDATE entities
SET is_current = 0, updated_at = ?
WHERE id IN (?, ?, ?)  -- non-selected email/phone IDs
  AND is_current = 1;
```

**Transfer selected relations to representative**:
```sql
-- Update relation source to representative contact
UPDATE relations
SET source_entity_id = ?,  -- representative contact ID
    updated_at = ?
WHERE target_entity_id IN (?, ?, ?)  -- selected email/phone IDs
  AND source_entity_id != ?  -- not already linked to representative
  AND is_current = 1;
```

---

## State Transitions

### Merge Field Selection Flow

```
[Initial State]
  ↓ User opens merge screen for duplicate group
[Loading Candidates]
  ↓ GetMergeCandidates IPC
[Displaying Options]
  ↓ User makes selections
[Validating]
  ↓ All required fields selected
[Preview Ready]
  ↓ User confirms merge
[Executing Merge]
  ↓ MergeWithFieldSelections IPC
[Merge Complete]
```

### Contact State During Merge

```
Contact A (representative): is_current = 1 → properties updated → is_current = 1
Contact B (duplicate):      is_current = 1 → snapshot created → is_current = 0
Contact C (duplicate):      is_current = 1 → snapshot created → is_current = 0

Email 1 (selected):         linked to B → re-linked to A
Email 2 (not selected):     linked to C → is_current = 0 (deleted)
Phone 1 (selected):         linked to A → unchanged
Phone 2 (selected):         linked to C → re-linked to A
```
