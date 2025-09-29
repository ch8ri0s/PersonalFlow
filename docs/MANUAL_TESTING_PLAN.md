# Manual Testing Plan: Contact Operations

**Version:** 1.0
**Date:** 2025-09-27
**Architecture:** Knowledge Graph (KG-first)
**Services:** EntityService, RelationshipService, SearchService, WorkflowService

---

## 1. Overview

This manual testing plan covers comprehensive testing of contact operations in PersonalFlow CRM's Knowledge Graph architecture:
- **Contact Retrieval** (read operations)
- **Contact Updates** (modify operations)
- **Contact Creation** (create operations)

All tests follow the KG-first pattern where contacts are entities with relationships to Emails, Phones, Companies, etc.

### 1.1 Architecture Context

**IPC Handlers:**
- `kg:entity:get` - Retrieve entity by ID (src/electron/handlers/unifiedHandlers.ts:31)
- `kg:entity:update` - Update entity (src/electron/handlers/unifiedHandlers.ts:40)
- `kg:entity:create` - Create new entity (src/electron/handlers/unifiedHandlers.ts:22)
- `kg:search:byEmail` - Find contact by email (src/electron/handlers/unifiedHandlers.ts:132)
- `kg:workflow:createContact` - Complete contact workflow (src/electron/handlers/unifiedHandlers.ts:169)

**Services:**
- `EntityService` (src/services/kg/EntityService.ts) - Entity CRUD operations
- `RelationshipService` (src/services/kg/RelationshipService.ts) - Relation management
- `SearchService` (src/services/kg/SearchService.ts) - Search and retrieval
- `WorkflowService` (src/services/kg/WorkflowService.ts) - Complex contact workflows

**Database:**
- 3 core tables: `entities`, `relations`, `observations`
- Entity types: Contact, Email, Phone, Company, Tag, etc.

---

## 2. Contact Retrieval Testing

### 2.1 Basic Retrieval Operations

#### Test Case 2.1.1: Retrieve Single Contact by ID
**Objective:** Verify contact entity retrieval by unique identifier
**IPC Handler:** `kg:entity:get`
**Service:** `EntityService.getEntity()` (src/services/kg/EntityService.ts:184)

**Steps:**
1. Open PersonalFlow application
2. Navigate to Contacts page
3. Select any contact from the list (e.g., "Roger Federer")
4. Observe contact detail panel loads

**Expected Results:**
- Contact entity loads successfully
- Properties displayed: `first_name`, `last_name`, `bio`, `display_name`
- No errors in console
- Load time < 500ms

**Edge Cases to Test:**
- ❌ Contact with non-existent ID → Should return null, graceful error
- ⚠️ Contact with missing properties → Should display available data only
- ✅ Contact with all fields populated → Full display

---

#### Test Case 2.1.2: Retrieve All Contacts (List View)
**Objective:** Verify batch retrieval and pagination
**IPC Handler:** `kg:entity:getByType`
**Service:** `EntityService.getEntitiesByType('Contact')` (src/services/kg/EntityService.ts:368)

**Steps:**
1. Open Contacts page
2. Observe contacts list loads
3. Check pagination controls if > 50 contacts
4. Scroll to bottom

**Expected Results:**
- All 19 contacts displayed (based on integration test)
- Contacts sorted by `created_at DESC`
- Display name shown for each contact
- Pagination controls work if applicable

**Edge Cases:**
- Empty database → "No contacts found" message
- 1000+ contacts → Pagination activates, only 50 loaded initially
- All contacts missing names → Display "Unnamed Contact"

---

### 2.2 Contact with Relationships

#### Test Case 2.2.1: Contact with Single Email
**Objective:** Verify email relationship retrieval
**IPC Handlers:** `kg:entity:get` + `kg:relation:traverse`
**Service:** `RelationshipService.getRelations()` + `EntityService.getEntity()`

**Steps:**
1. Select contact "Roger Federer"
2. Observe emails section in contact detail
3. Verify email address displays: `john.doe@logitech.com`
4. Check email subtype (work/personal)

**Expected Results:**
- Email relationship retrieved via `has_email` relation type
- Email entity loaded: `{address: 'john.doe@logitech.com', subtype: 'work'}`
- Email displays in contact detail panel
- Primary email indicator shown if applicable

**Edge Cases:**
- Contact with no email → Empty emails section, no errors
- Email entity deleted but relation exists → Handle gracefully, show error icon
- Email with missing `address` property → Show "Invalid email"

---

#### Test Case 2.2.2: Contact with Multiple Emails
**Objective:** Verify multiple email relationship handling
**Contact:** "Dana Scully" (has 2 emails)

**Steps:**
1. Select contact "Dana Scully"
2. Observe emails section
3. Verify both emails display
4. Check primary email indicator

**Expected Results:**
- Both emails displayed
- One email marked as primary (`is_primary: true` in relation properties)
- Primary email shown first
- Each email has correct subtype (work/personal)

**Edge Cases:**
- Multiple emails, none marked primary → Show warning or auto-select first
- 10+ emails → Implement scroll/pagination in emails section
- Two emails marked primary → Validation error, flag for user review

---

#### Test Case 2.2.3: Contact with Phone
**Objective:** Verify phone relationship retrieval
**Contact:** "One Method" (has phone)

**Steps:**
1. Select contact "One Method"
2. Observe phones section
3. Verify phone number displays
4. Check phone subtype (mobile/work/home)

**Expected Results:**
- Phone relationship retrieved via `has_phone` relation type
- Phone entity loaded with `number` property
- Phone displays with proper formatting
- Subtype indicator shown

**Edge Cases:**
- Invalid phone format → Display raw but flag for correction
- Contact with 5+ phones → Scrollable list
- Phone entity missing `number` → Show "Invalid phone"

---

#### Test Case 2.2.4: Contact with Company Relationship
**Objective:** Verify company association retrieval
**Relation Type:** `works_at`

**Steps:**
1. Select contact with company (check contact properties for `company` field)
2. Observe company section in contact detail
3. Verify company name displays
4. Check job title if available (in relation properties)

**Expected Results:**
- Company relationship retrieved via `works_at` relation type
- Company entity loaded
- Company name displayed
- Job title shown if present in relation properties

**Edge Cases:**
- Company entity deleted → Show placeholder, allow re-selection
- Multiple companies (person works at 2 companies) → Display all
- Company name changed → Updated via entity, reflects immediately

---

### 2.3 Search Operations

#### Test Case 2.3.1: Search by Name (Partial Match)
**Objective:** Verify full-text search on contact names
**IPC Handler:** `kg:search:fullText`
**Service:** `SearchService.fullTextSearch()`

**Steps:**
1. Navigate to Contacts page
2. Enter "Roger" in search box
3. Observe filtered results

**Expected Results:**
- Returns "Roger Federer" and "Roger Fedrer" (typo contact)
- Case-insensitive search
- Partial match works (searching "Rog" returns both)
- Results update in real-time (< 300ms)

**Edge Cases:**
- Empty search → Show all contacts
- Search for "xyz" (no matches) → "No results found"
- Search with special characters "O'Brien" → Handles apostrophes correctly
- Unicode search "François" → UTF-8 support validated

---

#### Test Case 2.3.2: Search by Email
**Objective:** Verify email-based contact lookup
**IPC Handler:** `kg:search:byEmail`
**Service:** `SearchService.findByEmail()` (src/electron/handlers/unifiedHandlers.ts:132)

**Steps:**
1. Use search or email lookup feature
2. Enter email: `john.doe@logitech.com`
3. Observe contact returned

**Expected Results:**
- Contact "Roger Federer" returned
- Relationship traversal from Email entity to Contact entity
- Email displayed in result preview

**Edge Cases:**
- Email not found → "No contact with this email"
- Email with multiple contacts (shared email) → Return all contacts
- Partial email search "john.doe@" → May or may not match (depends on implementation)
- Invalid email format "notanemail" → Validation error or no results

---

#### Test Case 2.3.3: Search by Phone
**Objective:** Verify phone-based contact lookup
**IPC Handler:** `kg:search:byPhone`
**Service:** `SearchService.findByPhone()`

**Steps:**
1. Use phone lookup feature
2. Enter phone number
3. Observe contact returned

**Expected Results:**
- Contact with matching phone returned
- Phone formatting variations handled ("+1-555-1234" = "5551234")
- Relationship traversal from Phone entity to Contact

**Edge Cases:**
- Phone with different formats → Normalization before search
- Phone not found → "No contact with this phone"
- Partial phone search → Depends on implementation

---

### 2.4 Contact with Missing/Incomplete Data

#### Test Case 2.4.1: Contact with No Email or Phone
**Objective:** Verify graceful handling of contacts without methods
**Contact:** "Vlad Dracula" (no email per integration test)

**Steps:**
1. Select contact "Vlad Dracula"
2. Observe contact detail panel
3. Check emails and phones sections

**Expected Results:**
- Contact loads successfully
- Name and bio displayed
- Emails section shows "No emails" placeholder
- Phones section shows "No phones" placeholder
- No console errors

**Edge Cases:**
- Contact with only name, no other data → Display name only
- Contact with no name (edge case) → Display "Unnamed Contact"

---

#### Test Case 2.4.2: Contact with Orphaned Relationships
**Objective:** Verify handling of relations pointing to deleted entities
**Setup:** Delete an Email entity but leave relation intact

**Steps:**
1. Manually delete email entity from database (dev tools)
2. Reload contact with that email relationship
3. Observe error handling

**Expected Results:**
- Contact loads successfully
- Error icon or message shown for missing email
- User can delete orphaned relationship
- No application crash

**Edge Cases:**
- All relationships orphaned → Contact still accessible, relations section shows errors
- Mixed valid/invalid relationships → Show valid ones, flag invalid ones

---

### 2.5 Performance Testing

#### Test Case 2.5.1: Large Contact List (1000+ contacts)
**Objective:** Verify performance with large datasets

**Steps:**
1. Import 1000 contacts via bulk import
2. Open Contacts page
3. Measure load time
4. Scroll through list
5. Search for contact

**Expected Results:**
- Initial load < 2 seconds
- Pagination limits loaded entities to 50-100
- Scroll smooth (60fps)
- Search results < 500ms
- No memory leaks over 5 minutes

**Edge Cases:**
- 10,000 contacts → Virtual scrolling required
- Database query timeout → Graceful error, retry option

---

#### Test Case 2.5.2: Contact with 50+ Emails
**Objective:** Verify UI handles excessive relationships

**Steps:**
1. Create contact with 50 emails (database insert)
2. Load contact detail
3. Observe emails section

**Expected Results:**
- Emails load in pagination/scrollable section
- UI remains responsive
- Load time < 1 second

---

## 3. Contact Update Testing

### 3.1 Basic Update Operations

#### Test Case 3.1.1: Update Contact Name
**Objective:** Verify contact name update
**IPC Handler:** `kg:entity:update`
**Service:** `EntityService.updateEntity()` (src/services/kg/EntityService.ts:209)

**Steps:**
1. Select contact "Roger Federer"
2. Click edit button
3. Change `first_name` from "Roger" to "Rodger"
4. Save changes
5. Reload contact

**Expected Results:**
- Entity updated with new name
- `updated_at` timestamp changed
- `name` field recalculated: "Rodger Federer"
- Change reflected immediately in UI
- No duplicate entity created

**Edge Cases:**
- Update to empty string → Validation error "Name required"
- Update to duplicate name → Allowed (KG allows duplicates, deduplication separate)
- Concurrent updates (2 users) → Last write wins, or conflict detection
- Cancel edit → No changes persisted

---

#### Test Case 3.1.2: Update Contact Bio
**Objective:** Verify large text field update

**Steps:**
1. Select contact
2. Enter long bio (1000+ characters)
3. Save
4. Reload and verify

**Expected Results:**
- Bio saved in `properties` JSON field
- Full text preserved
- Unicode and special characters handled
- Display truncated with "Read more" if needed

**Edge Cases:**
- Bio with 10,000 characters → Performance OK, may need limit
- Bio with HTML/XSS attempt → Sanitized before display
- Bio with line breaks → Preserved in storage and display

---

### 3.2 Update Relationships

#### Test Case 3.2.1: Add Email to Contact
**Objective:** Verify creating new email relationship
**IPC Handlers:** `kg:entity:create` + `kg:relation:create`
**Workflow:** Create Email entity → Create `has_email` relation

**Steps:**
1. Select contact with no emails or add to existing
2. Click "Add Email"
3. Enter: `test@example.com`
4. Set subtype: "work"
5. Mark as primary
6. Save

**Expected Results:**
- New Email entity created with `{address: 'test@example.com', subtype: 'work'}`
- Relation created: `Contact --has_email--> Email` with `{is_primary: true}`
- Email displays in contact detail immediately
- If marked primary, previous primary unmarked

**Edge Cases:**
- Invalid email format → Validation error before save
- Duplicate email for same contact → Allow or block based on requirements
- Email already exists for another contact → Reuse entity, create new relation
- Network failure during save → Transaction rollback, retry option

---

#### Test Case 3.2.2: Update Existing Email
**Objective:** Verify email entity modification

**Steps:**
1. Select contact with email
2. Edit email address from `old@example.com` to `new@example.com`
3. Save
4. Reload

**Expected Results:**
- Email entity updated (not replaced)
- Relation unchanged
- Contact shows new email
- Email entity `updated_at` timestamp changed

**Edge Cases:**
- Change to invalid format → Validation error
- Change to email used by another contact → Depends on requirements (may need new entity)
- Change primary status only → Relation properties updated

---

#### Test Case 3.2.3: Remove Email from Contact
**Objective:** Verify relationship deletion
**IPC Handler:** `kg:relation:delete`

**Steps:**
1. Select contact "Dana Scully" (has 2 emails)
2. Remove one email
3. Confirm deletion
4. Reload contact

**Expected Results:**
- Relation deleted (soft delete: `is_current = 0`)
- Email entity remains in database (may be linked to other contacts)
- Contact shows only remaining email
- If primary email removed, next email becomes primary

**Edge Cases:**
- Remove last email → Allowed, contact has no emails now
- Remove email while another user editing → Conflict detection
- Email entity orphaned (no other relations) → Depends on cleanup policy

---

#### Test Case 3.2.4: Change Primary Email
**Objective:** Verify primary flag update in relation properties

**Steps:**
1. Select contact with 2+ emails
2. Change primary email from email A to email B
3. Save
4. Reload

**Expected Results:**
- Relation properties updated: Email A `{is_primary: false}`, Email B `{is_primary: true}`
- UI shows new primary email indicator
- No entity recreation

**Edge Cases:**
- Set all emails to non-primary → Validation error or auto-select first
- Set multiple emails as primary simultaneously → Validation error

---

### 3.3 Company Association Updates

#### Test Case 3.3.1: Add Company to Contact
**Objective:** Verify company relationship creation
**Relation Type:** `works_at`

**Steps:**
1. Select contact without company
2. Click "Add Company"
3. Search for existing company OR create new
4. Enter job title: "Software Engineer"
5. Save

**Expected Results:**
- If company exists: reuse Company entity, create relation
- If new: create Company entity, then create relation
- Relation properties include `{job_title: 'Software Engineer'}`
- Contact detail shows company and job title

**Edge Cases:**
- Company name typo creates duplicate → Deduplication workflow triggered
- Job title missing → Optional field, relation created without it
- Contact already has company → Replace or add second company

---

#### Test Case 3.3.2: Update Job Title
**Objective:** Verify relation property update

**Steps:**
1. Select contact with company
2. Edit job title from "Engineer" to "Senior Engineer"
3. Save
4. Reload

**Expected Results:**
- Relation properties updated
- No new relation created
- No company entity modified
- Change reflected in UI

---

#### Test Case 3.3.3: Change Company
**Objective:** Verify switching company associations

**Steps:**
1. Select contact working at Company A
2. Change company to Company B
3. Save

**Expected Results:**
- Old relation deleted or marked inactive
- New relation created to Company B
- Historical data preserved (temporal tracking)

**Edge Cases:**
- Switch to same company → No-op or validation message
- Switch while keeping old relation → Depends on requirements (person works at 2 companies)

---

### 3.4 Bulk Updates

#### Test Case 3.4.1: Bulk Tag Assignment
**Objective:** Verify bulk entity updates

**Steps:**
1. Select 5 contacts via checkboxes
2. Click "Add Tag"
3. Select tag "VIP" or create new
4. Apply to all selected
5. Reload contacts

**Expected Results:**
- Tag entity created/reused
- 5 relations created: `Contact --has_tag--> Tag`
- All 5 contacts show tag
- Transaction ensures all-or-nothing

**Edge Cases:**
- Operation fails mid-batch → Full rollback, no partial updates
- Select 100 contacts → Performance remains acceptable
- Tag already exists on some contacts → Skip duplicates

---

### 3.5 Validation Errors

#### Test Case 3.5.1: Update with Invalid Data
**Objective:** Verify validation service catches errors
**Service:** `ValidationService.validateEntity()` (EntityService.ts:109)

**Steps:**
1. Attempt to update contact with:
   - Empty first and last name
   - Email in incorrect format: "notanemail"
   - Phone with letters: "abc-def-1234"
2. Try to save

**Expected Results:**
- Validation errors displayed before save
- No IPC call made to backend
- User prompted to fix errors
- Error messages descriptive

**Test Each Validation:**
- ❌ Empty name → "First or last name required"
- ❌ Invalid email → "Invalid email format"
- ❌ Invalid phone → "Phone must contain only digits"
- ✅ Valid data → Save succeeds

---

#### Test Case 3.5.2: Concurrent Update Conflict
**Objective:** Verify optimistic locking or conflict detection

**Setup:** Open same contact in 2 browser windows

**Steps:**
1. Window 1: Edit contact name to "Alice"
2. Window 2: Edit contact name to "Bob"
3. Window 1: Save first
4. Window 2: Save second

**Expected Results:**
- Last write wins (Window 2 overwrites Window 1), OR
- Conflict detected, user prompted to refresh or merge

**Edge Cases:**
- Conflict on relation vs entity update → Independent transactions
- Conflict on different properties → May allow both

---

## 4. Contact Creation Testing

### 4.1 Basic Creation

#### Test Case 4.1.1: Create Minimal Contact
**Objective:** Verify contact creation with required fields only
**IPC Handler:** `kg:workflow:createContact`
**Service:** `WorkflowService.createContact()` (src/services/kg/WorkflowService.ts:144)

**Steps:**
1. Click "Add Contact" button
2. Enter first name: "John"
3. Enter last name: "Doe"
4. Save (skip all optional fields)
5. Verify contact appears in list

**Expected Results:**
- Contact entity created with properties: `{first_name: 'John', last_name: 'Doe'}`
- Entity `name` field: "John Doe"
- Entity `type`: "Contact"
- Entity `is_current`: true
- No relations created
- Contact appears in list immediately

**Edge Cases:**
- Only first name provided → Allowed, `name` = "John"
- Only last name provided → Allowed, `name` = "Doe"
- Both names empty → Validation error or create "Unnamed Contact"

---

#### Test Case 4.1.2: Create Contact with Email
**Objective:** Verify contact creation with email in one workflow

**Steps:**
1. Click "Add Contact"
2. Enter first name: "Jane", last name: "Smith"
3. Enter email: `jane.smith@example.com`
4. Set email subtype: "work"
5. Mark as primary
6. Save

**Expected Results:**
- Contact entity created
- Email entity created: `{address: 'jane.smith@example.com', subtype: 'work'}`
- Relation created: `Contact --has_email--> Email` with `{is_primary: true}`
- Transaction ensures atomicity (both entities + relation created together)
- If error occurs, full rollback

**Edge Cases:**
- Email validation fails → Error before entity creation
- Email already exists in DB → Reuse entity, create relation only
- Network failure mid-transaction → Rollback via TransactionManager

---

#### Test Case 4.1.3: Create Contact with Multiple Emails
**Objective:** Verify multi-email creation

**Steps:**
1. Click "Add Contact"
2. Enter name
3. Add email 1: `email1@example.com` (primary)
4. Click "Add Another Email"
5. Add email 2: `email2@example.com`
6. Save

**Expected Results:**
- Contact entity created
- 2 Email entities created
- 2 relations created
- Email 1 marked as primary
- Both emails displayed in contact detail

**Edge Cases:**
- Add 10 emails → All created successfully
- Duplicate email in form → Validation error or deduplicate before save

---

#### Test Case 4.1.4: Create Contact with Phone
**Objective:** Verify phone relationship creation

**Steps:**
1. Click "Add Contact"
2. Enter name
3. Enter phone: `555-123-4567`
4. Set subtype: "mobile"
5. Save

**Expected Results:**
- Phone entity created: `{number: '555-123-4567', subtype: 'mobile'}`
- Relation created: `Contact --has_phone--> Phone`
- Phone displayed in contact detail

**Edge Cases:**
- Phone formatting variations → Normalized before storage
- Invalid phone → Validation error
- International phone format → Handled correctly

---

### 4.2 Contact Creation with Company

#### Test Case 4.2.1: Create Contact with New Company
**Objective:** Verify company creation workflow
**Service:** `WorkflowService.createContactRelations()` (WorkflowService.ts:694)

**Steps:**
1. Click "Add Contact"
2. Enter name
3. In company field, type new company name: "Acme Corp"
4. Company not found in search dropdown
5. Select "Create new company: Acme Corp"
6. Enter job title: "Product Manager"
7. Save

**Expected Results:**
- Contact entity created
- Company entity created: `{name: 'Acme Corp', company_name: 'Acme Corp'}`
- Relation created: `Contact --works_at--> Company` with `{job_title: 'Product Manager'}`
- Transaction ensures atomicity

**Edge Cases:**
- Company name with special characters "O'Reilly & Associates" → Handled correctly
- Very long company name (200 chars) → Truncated or validation error
- Empty company name → Validation error

---

#### Test Case 4.2.2: Create Contact with Existing Company
**Objective:** Verify company entity reuse

**Steps:**
1. Click "Add Contact"
2. Enter name
3. Type company name: "Logitech" (existing in DB)
4. Select from dropdown
5. Enter job title
6. Save

**Expected Results:**
- Contact entity created
- Existing Company entity reused (not duplicated)
- Relation created linking to existing company
- Company search uses `SearchService.search()` with fuzzy matching

**Edge Cases:**
- Multiple companies with similar names → User selects correct one from list
- Typo in company name "Logitec" → May not find, user creates duplicate (deduplication workflow later)

---

### 4.3 Deduplication During Creation

#### Test Case 4.3.1: Create Duplicate Contact (High Similarity)
**Objective:** Verify auto-deduplication workflow
**Service:** `WorkflowService.createContact()` with `auto_deduplicate: true` (WorkflowService.ts:179)

**Steps:**
1. Existing contact: "Roger Federer", email: `roger@example.com`
2. Attempt to create: "Roger Federer", email: `roger@example.com`
3. Observe deduplication prompt

**Expected Results:**
- SearchService.findDuplicates() called with `similarity_threshold: 0.8`
- Duplicate found with similarity > 0.9
- If `auto_merge: true`: Contact merged automatically
- If `auto_merge: false`: User prompted to merge or create anyway

**Workflow (WorkflowService.ts:200-218):**
```typescript
if (auto_merge && duplicateSearch.data[0].similarity > 0.9) {
  // Auto-merge logic
  result.was_merged = true;
  result.merged_with = [duplicateSearch.data[0].entity.id];
  return result; // Returns merged contact
}
```

**Edge Cases:**
- Similarity = 0.85 (< 0.9 threshold) → Warning shown but not auto-merged
- Multiple duplicates found → Show all, user selects which to merge
- User chooses "Create Anyway" → Duplicate created, deduplication can be run later

---

#### Test Case 4.3.2: Create Similar Contact (Medium Similarity)
**Objective:** Verify warning for potential duplicates

**Steps:**
1. Existing contact: "Roger Federer"
2. Create: "Roger Fedrer" (typo)
3. Observe warning

**Expected Results:**
- Duplicate search returns similarity 0.75-0.89
- Warning displayed: "Found 1 potential duplicate"
- User can review duplicate
- User decides to merge or create

**Edge Cases:**
- User ignores warning and creates → Both contacts exist (as designed)
- User merges → Existing contact properties merged with new data

---

### 4.4 Bulk Creation (Import)

#### Test Case 4.4.1: Import 10 Contacts from CSV
**Objective:** Verify bulk import workflow
**Service:** `WorkflowService.bulkImport()` (WorkflowService.ts:395)

**Steps:**
1. Prepare CSV file with 10 contacts (name, email, phone, company)
2. Click "Import Contacts"
3. Select CSV file
4. Map columns to fields
5. Click "Import"
6. Observe progress

**Expected Results:**
- All 10 contacts created as entities
- Emails/phones created and linked
- Companies created/reused
- Batch processing: 50 entities per transaction (WorkflowService.ts:402)
- Import summary shows: "10 created, 0 updated, 0 errors"

**Workflow:**
- Process in batches of 50 (`batch_size = 50`)
- Each batch runs in transaction via `transactionManager.executeWithRetry()`
- If batch fails, entire batch rolled back, error logged
- Continue with next batch

**Edge Cases:**
- CSV with 1000 contacts → Batched processing, progress bar
- Duplicate contacts in CSV → Deduplication applied
- Invalid data in row 5 → Row 5 skipped, error logged, other rows processed
- CSV with missing columns → Validation error before import

---

#### Test Case 4.4.2: Import with Duplicates
**Objective:** Verify deduplication during bulk import

**Steps:**
1. Existing contact: "John Doe", email: `john@example.com`
2. Import CSV containing "John Doe", email: `john@example.com`
3. Run import with `auto_deduplicate: true`

**Expected Results:**
- Duplicate search performed for each import row (WorkflowService.ts:433)
- If similarity > 0.85: Existing contact updated (not created)
- Import summary: "0 created, 1 updated"
- `WorkflowService.mergeProperties()` used to merge data (WorkflowService.ts:455)

**Merge Strategy Options:**
- `properties`: Prefer non-empty values (WorkflowService.ts:810)
- `latest`: Use new data (overwrite)
- `manual`: Prompt user for each conflict

---

### 4.5 Validation Errors

#### Test Case 4.5.1: Create with Invalid Email
**Objective:** Verify validation before entity creation

**Steps:**
1. Click "Add Contact"
2. Enter name
3. Enter invalid email: "notanemail"
4. Try to save

**Expected Results:**
- Validation error: "Invalid email format"
- No IPC call made
- User corrects email
- Save succeeds after correction

**Validation Service (WorkflowService.ts:148):**
```typescript
const validationResult = await this.validationService.validateEntity(
  'Contact',
  options.contact_data
);
if (!validationResult.isValid) {
  return { success: false, error: '...' };
}
```

---

#### Test Case 4.5.2: Create with Missing Required Fields
**Objective:** Verify required field validation

**Steps:**
1. Click "Add Contact"
2. Leave all fields empty
3. Try to save

**Expected Results:**
- Validation error: "First or last name required"
- Form highlights missing fields
- Save blocked

**Edge Cases:**
- Only email provided, no name → Depends on requirements (may allow)
- Only phone, no name → Same as above

---

### 4.6 Transaction Failures

#### Test Case 4.6.1: Database Error During Creation
**Objective:** Verify rollback on failure
**Service:** `TransactionManager.executeWithRetry()` (WorkflowService.ts:161)

**Setup:** Simulate database error (disconnect DB mid-transaction)

**Steps:**
1. Click "Add Contact"
2. Enter all fields
3. Simulate error (e.g., database locked)
4. Try to save

**Expected Results:**
- Transaction fails
- Full rollback: No partial entities created
- Error message: "Failed to create contact. Please try again."
- Retry button available
- User data preserved in form (no data loss)

**Edge Cases:**
- Network timeout → Auto-retry 3 times (TransactionManager retry logic)
- Retry succeeds → Contact created successfully
- All retries fail → User notified, can manually retry

---

## 5. Edge Cases and Error Conditions

### 5.1 Data Integrity

#### Test Case 5.1.1: Orphaned Relations
**Objective:** Detect relations pointing to non-existent entities

**Steps:**
1. Run database integrity check query (from integration test):
```sql
SELECT r.id FROM relations r
LEFT JOIN entities e1 ON r.from_entity_id = e1.id
LEFT JOIN entities e2 ON r.to_entity_id = e2.id
WHERE e1.id IS NULL OR e2.id IS NULL
```
2. If orphans found, handle gracefully

**Expected Results:**
- Zero orphaned relations in healthy database
- If found: UI shows error, allows deletion of orphan
- Cleanup tool available in settings

---

#### Test Case 5.1.2: Duplicate Email Entities
**Objective:** Verify email entity deduplication

**Steps:**
1. Check for duplicate Email entities with same address
2. Run query:
```sql
SELECT address, COUNT(*) as count
FROM entities
WHERE type = 'Email'
GROUP BY json_extract(properties, '$.address')
HAVING count > 1
```
3. If found, merge duplicates

**Expected Results:**
- Zero duplicates in healthy system
- Deduplication workflow available to fix

---

### 5.2 Concurrency

#### Test Case 5.2.1: Concurrent Contact Creation
**Objective:** Verify transaction isolation

**Setup:** 2 users create same contact simultaneously

**Steps:**
1. User A: Click "Add Contact", enter "John Doe"
2. User B: Click "Add Contact", enter "John Doe"
3. Both click save at same time

**Expected Results:**
- Both transactions execute
- Deduplication workflow detects duplicates afterward
- No database corruption
- Both contacts created, can be merged later

---

### 5.3 Performance Edge Cases

#### Test Case 5.3.1: Contact with 1000 Characters Bio
**Objective:** Verify large text handling

**Steps:**
1. Create contact with 1000 character bio
2. Save
3. Reload
4. Edit bio to 5000 characters
5. Save again

**Expected Results:**
- Bio stored in JSON `properties` field
- SQLite handles JSON up to 1MB
- Display truncated with "Show more"
- Edit performance remains acceptable

---

#### Test Case 5.3.2: Rapid CRUD Operations
**Objective:** Stress test transaction handling

**Steps:**
1. Create 100 contacts in rapid succession (script)
2. Update 100 contacts immediately after
3. Delete 50 contacts
4. Observe system stability

**Expected Results:**
- All operations succeed
- No deadlocks
- Database remains consistent
- UI responsive throughout

---

## 6. Regression Tests

### 6.1 Critical Workflows

#### Test Case 6.1.1: End-to-End Contact Lifecycle
**Objective:** Verify complete workflow after code changes

**Steps:**
1. Create contact "Test User" with email and phone
2. Add company "Test Corp"
3. Update contact name to "Updated User"
4. Add second email
5. Remove first email
6. Change company
7. Delete contact
8. Verify soft delete (`is_current = 0`)

**Expected Results:**
- All operations succeed
- Data integrity maintained
- No orphaned entities
- Historical data preserved (temporal tracking)

---

#### Test Case 6.1.2: Duplicate Detection After Import
**Objective:** Verify deduplication still works after updates

**Steps:**
1. Import 50 contacts
2. Import same 50 contacts again
3. Run deduplication workflow
4. Verify merges occur correctly

**Expected Results:**
- 50 contacts remain (duplicates merged)
- Relations preserved
- No data loss

---

### 6.2 IPC Handler Regression

#### Test Case 6.2.1: All KG Handlers Functional
**Objective:** Verify unified handlers still work after changes

**Steps:**
1. Test each IPC handler manually:
   - `kg:entity:get`
   - `kg:entity:create`
   - `kg:entity:update`
   - `kg:entity:delete`
   - `kg:relation:create`
   - `kg:relation:get`
   - `kg:search:byEmail`
   - `kg:workflow:createContact`
2. Verify responses match expectations

**Expected Results:**
- All handlers return correct response format:
```typescript
{ success: true, data: {...} }
// OR
{ success: false, error: "..." }
```
- No unhandled errors
- Error logging working

---

### 6.3 Service Layer Regression

#### Test Case 6.3.1: EntityService CRUD
**Objective:** Verify entity service after updates

**Steps:**
1. Call `EntityService.createEntity()` directly (unit test)
2. Call `EntityService.getEntity()`
3. Call `EntityService.updateEntity()`
4. Call `EntityService.deleteEntity()`
5. Verify all operations succeed

**Expected Results:**
- All CRUD operations functional
- Validation working
- Error handling correct

---

#### Test Case 6.3.2: WorkflowService Integration
**Objective:** Verify workflow service after changes

**Steps:**
1. Call `WorkflowService.createContact()` with various inputs
2. Test with `auto_deduplicate: true/false`
3. Test with `create_relations: true/false`
4. Verify transaction rollback on error

**Expected Results:**
- All workflow paths functional
- Transactions atomic
- Error handling correct

---

## 7. Testing Checklist

Before each release, verify:

### 7.1 Core Functionality
- [ ] Create contact (minimal)
- [ ] Create contact (with email/phone)
- [ ] Create contact (with company)
- [ ] Update contact name
- [ ] Update contact email
- [ ] Add/remove relationships
- [ ] Search by name
- [ ] Search by email
- [ ] Delete contact (soft delete)
- [ ] Bulk import (10 contacts)

### 7.2 Edge Cases
- [ ] Create contact with no name
- [ ] Create contact with invalid email
- [ ] Update non-existent contact (error)
- [ ] Concurrent updates
- [ ] Orphaned relations
- [ ] Large dataset (1000+ contacts)
- [ ] Duplicate detection working
- [ ] Transaction rollback on error

### 7.3 Performance
- [ ] Contact list loads < 2s
- [ ] Search results < 500ms
- [ ] Create contact < 1s
- [ ] Update contact < 1s
- [ ] Bulk import (100 contacts) < 10s

### 7.4 Data Integrity
- [ ] No orphaned relations
- [ ] Entity counts correct
- [ ] Relations valid
- [ ] Temporal tracking working
- [ ] Soft deletes working

---

## 8. Test Execution Log Template

| Test Case | Status | Date | Tester | Notes |
|-----------|--------|------|--------|-------|
| 2.1.1 Retrieve Single Contact | ⏳ Pending | - | - | - |
| 2.1.2 Retrieve All Contacts | ⏳ Pending | - | - | - |
| 2.2.1 Contact with Single Email | ⏳ Pending | - | - | - |
| 3.1.1 Update Contact Name | ⏳ Pending | - | - | - |
| 4.1.1 Create Minimal Contact | ⏳ Pending | - | - | - |
| ... | ... | ... | ... | ... |

**Status Legend:**
- ⏳ Pending
- ✅ Passed
- ❌ Failed
- ⚠️ Partial Pass (with issues)
- 🔄 Retest Required

---

## 9. Bug Reporting Template

**Bug ID:** KG-CONTACT-XXX
**Priority:** Critical / High / Medium / Low
**Component:** EntityService / WorkflowService / IPC Handlers / UI
**Test Case:** Reference test case number

**Description:**
[Clear description of the issue]

**Steps to Reproduce:**
1. ...
2. ...
3. ...

**Expected Result:**
[What should happen]

**Actual Result:**
[What actually happened]

**Environment:**
- OS: macOS / Windows / Linux
- App Version:
- Database Version:

**Logs/Screenshots:**
[Attach relevant information]

**Additional Context:**
[Any other relevant information]

---

## 10. Notes for Testers

1. **Database State:** Tests assume DEV database contains 19 contacts, 9 emails, 3 companies (per integration test data)
2. **Test Isolation:** Some tests may require database reset between runs
3. **Transaction Testing:** Use dev tools to simulate failures (disconnect database mid-operation)
4. **Performance Testing:** Use bulk import scripts to generate large datasets
5. **Error Logging:** Check console for errors during testing
6. **IPC Monitoring:** Use Electron DevTools to monitor IPC calls

---

**End of Manual Testing Plan**