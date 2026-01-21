# Feature Specification: Merge Field Selection

**Feature Branch**: `004-merge-field-selection`
**Created**: 2025-12-07
**Status**: Draft
**Input**: User description: "make sure the merge screen allows to select, out of n duplication candidates, one first, last name, company, but multiple emails, phone number. All non-selected entries shall be deleted (keeping only one contact, and selected linked phone and emails)"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Select Single-Value Fields from Multiple Candidates (Priority: P1)

As a CRM user merging duplicate contacts, I want to select exactly one value for first name, last name, and company from among all duplicate candidates, so the merged contact has the most accurate core identity information.

**Why this priority**: Core identity fields (name, company) define who the contact is. Users must be able to pick the best value from any of the duplicate records to create an accurate merged contact. This is the foundation of the merge experience.

**Independent Test**: Can be fully tested by presenting a merge screen with 3+ duplicate contacts having different names/companies, selecting values from different candidates, and verifying the merged contact contains exactly the selected values.

**Acceptance Scenarios**:

1. **Given** I am viewing a duplicate group with 3 contacts (Alice Smith @ Acme, Alice S. @ Acme Corp, A. Smith @ ACME Inc), **When** the merge screen displays, **Then** I see all first name options (Alice, Alice, A.), all last name options (Smith, S., Smith), and all company options (Acme, Acme Corp, ACME Inc) available for selection
2. **Given** I am on the merge screen, **When** I select a first name from candidate 1, last name from candidate 2, and company from candidate 3, **Then** my selections are visually highlighted and the preview shows the combined result
3. **Given** I have not selected a value for first name, **When** I attempt to confirm the merge, **Then** I see a validation message indicating first name must be selected
4. **Given** a field has the same value across all candidates, **When** the merge screen displays, **Then** that value is automatically pre-selected

---

### User Story 2 - Select Multiple Emails and Phone Numbers (Priority: P2)

As a CRM user merging duplicate contacts, I want to select multiple email addresses and phone numbers from all duplicate candidates to keep on the merged contact, so I don't lose important contact information.

**Why this priority**: Contacts often have multiple valid email addresses and phone numbers across duplicate records. Losing any of these means losing ways to reach the contact. This enables preserving all valuable contact methods.

**Independent Test**: Can be tested by merging contacts with different emails/phones, selecting multiple values, and verifying all selected items appear on the merged contact.

**Acceptance Scenarios**:

1. **Given** duplicate contacts have emails (john@work.com, john@personal.com, j.doe@old-company.com), **When** the merge screen displays, **Then** I can select any combination of these emails (0, 1, 2, or all 3)
2. **Given** duplicate contacts have phone numbers (+1-555-1234, +1-555-5678), **When** I select both phone numbers, **Then** both are marked for inclusion in the merged contact
3. **Given** I select 2 emails and 1 phone number, **When** I confirm the merge, **Then** the merged contact has exactly those 2 emails and 1 phone number attached
4. **Given** I select no emails, **When** I confirm the merge, **Then** the merged contact has no email addresses (empty is valid)

---

### User Story 3 - Delete Non-Selected Duplicate Records (Priority: P3)

As a CRM user, I want all duplicate contact records and their non-selected linked data to be removed after a successful merge, so my contact list stays clean and I don't see the same person multiple times.

**Why this priority**: The purpose of merging is to consolidate duplicates into one record. Leaving duplicate records defeats the purpose and continues to clutter the contact list.

**Independent Test**: Can be tested by merging 3 contacts, then searching for any of the original contact IDs and verifying only the merged contact exists.

**Acceptance Scenarios**:

1. **Given** I merge 3 duplicate contacts (ID: A, B, C), **When** the merge completes, **Then** only 1 contact remains (the merged result)
2. **Given** contact A had 2 emails but I only selected 1, **When** the merge completes, **Then** the non-selected email no longer exists in the system
3. **Given** contact B had 3 phone numbers but I selected none from B, **When** the merge completes, **Then** those 3 phone numbers no longer exist in the system
4. **Given** the merge completes successfully, **When** I search for any of the original duplicate contacts, **Then** they are not found (only the merged contact appears)

---

### User Story 4 - Preview Merged Result Before Confirmation (Priority: P4)

As a CRM user, I want to see a preview of what the merged contact will look like before I confirm the merge, so I can verify my selections are correct.

**Why this priority**: Merge operations are significant and hard to undo. A preview helps users catch mistakes before committing to the merge.

**Independent Test**: Can be tested by making selections and verifying the preview accurately reflects all selections before clicking confirm.

**Acceptance Scenarios**:

1. **Given** I have made selections for name, company, emails, and phones, **When** I view the preview panel, **Then** I see exactly what the merged contact will contain
2. **Given** I change a selection, **When** the preview updates, **Then** it reflects my new selection immediately
3. **Given** the preview shows the merged contact, **When** I compare it to my mental expectation, **Then** the preview matches my selections exactly

---

### Edge Cases

- What happens when all duplicate candidates have empty values for a required field (e.g., all have no company)?
- How does the system handle merging contacts where one has 10+ emails (unusually many)?
- What happens if the same email address appears on multiple duplicate candidates? → Show once (de-duplicated)
- How does the system handle a merge where the user selects nothing (no name, no emails, no phones)?
- What happens if a contact being merged is currently open in another view?
- How does the system handle duplicate phone numbers with different formats (+1-555-1234 vs 5551234)?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST display all unique first name values from duplicate candidates for single selection
- **FR-002**: System MUST display all unique last name values from duplicate candidates for single selection
- **FR-003**: System MUST display all unique company values from duplicate candidates for single selection
- **FR-004**: System MUST display all unique email addresses from duplicate candidates for multi-selection (de-duplicated by value)
- **FR-005**: System MUST display all unique phone numbers from duplicate candidates for multi-selection (de-duplicated by value)
- **FR-006**: System MUST require selection of at least one value for first name and last name before allowing merge confirmation
- **FR-007**: System MUST allow zero or more selections for emails and phone numbers
- **FR-008**: System MUST update the representative contact with all selected field values (reusing its ID to preserve history)
- **FR-009**: System MUST delete all non-representative duplicate contact records after successful merge
- **FR-010**: System MUST delete all emails and phone numbers that were not selected during merge
- **FR-011**: System MUST preserve selected emails and phone numbers by linking them to the merged contact
- **FR-012**: System MUST display a preview of the merged contact reflecting current selections
- **FR-013**: System MUST update the preview in real-time as selections change
- **FR-014**: System MUST auto-select field values that are identical across all candidates
- **FR-015**: System MUST de-duplicate identical values when displaying selection options (show "Alice" once even if 2 candidates have it)
- **FR-016**: System MUST handle merging groups of 2 or more duplicate candidates (no upper limit)

### Key Entities

- **Contact**: The main entity being merged; has single-value fields (first_name, last_name, company) and multi-value relationships (emails, phones)
- **Representative Contact**: The contact whose ID is preserved after merge; updated with selected field values from all candidates
- **Email**: Linked entity representing an email address; can be selected individually during merge
- **Phone**: Linked entity representing a phone number; can be selected individually during merge

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Users can complete a merge operation selecting fields from multiple candidates in under 2 minutes
- **SC-002**: 95% of merge operations result in users keeping all desired contact information (no accidental data loss)
- **SC-003**: After merge, exactly one contact exists where previously there were N duplicates (N-1 contacts removed)
- **SC-004**: 100% of selected emails and phones are present on the merged contact
- **SC-005**: 100% of non-selected emails and phones are removed from the system after merge
- **SC-006**: Preview accuracy: merged contact matches preview in 100% of cases

## Assumptions

- Users understand the difference between single-selection fields (name, company) and multi-selection fields (email, phone)
- The existing merge workflow already supports merging 2 contacts; this extends it to N contacts with granular field selection
- Duplicate phone numbers with different formats are shown as separate options (normalization is not in scope)
- The merge screen is accessed from the existing duplicate review workflow
- Company is optional (can be left empty if all candidates have no company)
- First name and last name are required for a valid contact

## Dependencies

### Internal Dependencies

- Duplicate detection system to identify groups of duplicate contacts
- Existing contact data model with emails and phones as linked entities
- Merge history for undo capability (separate feature, not blocked)

## Out of Scope

- Phone number format normalization (showing +1-555-1234 and 5551234 as the same)
- Automatic smart selection based on data quality or recency
- Merging other linked entities beyond emails and phones (e.g., notes, activities)
- Bulk merge of multiple duplicate groups at once
- Undo merge functionality (covered by existing merge history feature)

## Clarifications

### Session 2025-12-07

- Q: How should duplicate emails across candidates be handled? → A: Show each unique email once (de-duplicate across candidates)
- Q: Should merged contact reuse an original ID or create new? → A: Reuse representative contact's ID (preserve history)

## Constraints

- Merge operation must be atomic (all-or-nothing to prevent partial data states)
- Must work within existing duplicate review UI workflow
- Must maintain data integrity (no orphaned emails/phones after merge)
- Must not exceed reasonable memory usage when merging contacts with many linked items
