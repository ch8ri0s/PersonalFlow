# Feature Specification: Employment & Notes Refactor

**Feature Branch**: `007-employment-notes-refactor`
**Created**: 2025-12-11
**Status**: Draft
**Input**: User description: "remove employment history from information and make it part of the company tab. Make sure notes are fully supported"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - View Contact Information Without Employment (Priority: P1)

As a CRM user, I want the Contact Information tab to focus purely on contact details so that I can quickly reference contact methods without scrolling through employment history.

**Why this priority**: The Contact Information tab should be streamlined and focused. Employment history is contextually related to company relationships, not contact methods. Moving it improves information architecture and reduces cognitive load.

**Independent Test**: Navigate to a contact's detail page and verify the Information tab shows contact methods, location, bio, tags, and metadata - but NOT employment history.

**Acceptance Scenarios**:

1. **Given** I navigate to a contact's detail page, **When** the Information tab loads, **Then** I see contact methods (emails, phones, video platforms), location, bio, tags, interaction timeline, and metadata
2. **Given** I am viewing the Information tab, **When** I look for employment history, **Then** it is NOT displayed on this tab
3. **Given** a contact has no location, bio, or interaction history, **When** I view the Information tab, **Then** only available sections are shown (no empty placeholders for missing optional data)

---

### User Story 2 - View Employment History on Company Tab (Priority: P1)

As a CRM user, I want to see employment history on the Company tab so that all company-related information is consolidated in one place.

**Why this priority**: Employment history is directly related to company relationships. Consolidating it with company details provides better context and reduces the need to switch tabs to understand a contact's professional background.

**Independent Test**: Navigate to a contact's Company tab and verify employment history is displayed along with current company information.

**Acceptance Scenarios**:

1. **Given** I am on a contact's detail page, **When** I click the Company tab, **Then** I see the contact's employment history alongside company details
2. **Given** a contact has multiple employment records, **When** I view the Company tab, **Then** employment history is displayed in reverse chronological order (most recent first)
3. **Given** a contact has a current company association, **When** I view the Company tab, **Then** I see both the current company details card AND the full employment history
4. **Given** a contact has no company associations, **When** I view the Company tab, **Then** I see an empty state with option to link to a company

---

### User Story 3 - Full Notes Support (Priority: P1)

As a CRM user, I want complete notes functionality including viewing, adding, and deleting notes so that I can effectively track interactions and important information about contacts.

**Why this priority**: Notes are essential for CRM relationship management. Full support ensures users can document interactions, meeting outcomes, and important details for future reference.

**Independent Test**: Navigate to the Notes tab, verify existing notes display correctly, add a new note, delete a note, and confirm all changes persist.

**Acceptance Scenarios**:

1. **Given** I am on a contact's detail page, **When** I click the Notes tab, **Then** I see all notes associated with the contact in reverse chronological order
2. **Given** notes exist for a contact, **When** I view the Notes tab, **Then** each note displays its content, creation date, and author
3. **Given** I am viewing the Notes tab, **When** I click "Add Note", **Then** a dialog opens allowing me to enter plain text note content
4. **Given** I have entered note content and click save, **When** the operation completes, **Then** the new note appears at the top of the notes list
5. **Given** I am viewing an existing note, **When** I click the delete option, **Then** a confirmation appears before removing the note
6. **Given** no notes exist, **When** I view the Notes tab, **Then** I see an empty state with an "Add Note" action
7. **Given** I click "Add Note" from the header actions, **When** the dialog opens, **Then** the Notes tab becomes active after the note is added

---

### Edge Cases

- What happens when navigating to a contact with corrupted/invalid notes data? System displays available notes and gracefully handles invalid entries with an error indicator.
- How does the system handle very long notes? Notes are displayed with reasonable truncation and "show more" expansion capability.
- What happens when adding a note fails due to network/database error? User sees an error message and can retry without losing their entered text.
- What if employment history fails to load on the Company tab? Company details still display with an error message for the employment history section.

## Requirements *(mandatory)*

### Functional Requirements

**Information Tab Changes**

- **FR-001**: System MUST NOT display employment history on the Contact Information tab
- **FR-002**: System MUST display contact methods (emails, phones, video platforms) on the Information tab
- **FR-003**: System MUST display location, bio, and tags on the Information tab when available
- **FR-004**: System MUST display interaction timeline on the Information tab
- **FR-005**: System MUST display metadata (created/updated dates) on the Information tab

**Company Tab Changes**

- **FR-006**: System MUST display employment history on the Company tab
- **FR-007**: System MUST display employment records in reverse chronological order (most recent first)
- **FR-008**: System MUST display for each employment record: company name, job title/position, start date, end date (or "Present"), and current status indicator
- **FR-009**: System MUST allow clicking on company names in employment history to navigate to company details
- **FR-010**: System MUST display current company details card when a current employment exists
- **FR-011**: System MUST display an empty state when no employment or company associations exist

**Notes Tab Requirements**

- **FR-012**: System MUST display all notes associated with the contact
- **FR-013**: System MUST display notes in reverse chronological order (newest first)
- **FR-014**: System MUST display note content, creation date, and author for each note
- **FR-015**: System MUST provide "Add Note" functionality from the Notes tab
- **FR-016**: System MUST provide "Add Note" action in the header that works from any tab
- **FR-017**: System MUST provide delete functionality for individual notes with confirmation
- **FR-018**: System MUST display an empty state when no notes exist with "Add Note" action
- **FR-019**: System MUST support plain text notes (no rich text formatting)
- **FR-020**: System MUST refresh the note count in the tab label after adding or deleting notes

**Data Integrity**

- **FR-021**: System MUST persist notes immediately after save confirmation
- **FR-022**: System MUST maintain note authorship and timestamp accuracy
- **FR-023**: System MUST handle concurrent operations gracefully (optimistic UI updates with rollback on failure)

### Key Entities

- **Contact**: Person entity with contact methods, location, bio, tags, and metadata
- **Employment**: Work relationship between contact and company with position, start date, end date, and current status flag
- **Company**: Business entity linked through employment relationships
- **Note**: Timestamped plain text entry associated with a contact, including author and creation date

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Information tab loads within 1 second without employment data fetching delay
- **SC-002**: Company tab displays both company details and employment history within 2 seconds
- **SC-003**: Users can add a note and see it appear in the list within 2 seconds
- **SC-004**: Users can delete a note and see it removed within 2 seconds
- **SC-005**: Note count in tab label updates accurately after each add/delete operation
- **SC-006**: 95% of users can locate and use the "Add Note" functionality on first attempt
- **SC-007**: All employment records display with accurate chronological ordering
- **SC-008**: Company links in employment history navigate to correct company pages 100% of the time

## Assumptions

- The existing EntityNotesTab component provides full notes functionality (view, add, delete)
- The existing EmploymentHistoryCard component can be reused on the Company tab
- Notes data is already being fetched correctly through useEntityNotes hook
- Employment data is available through the contact:getDetail endpoint
- The existing UI components (Card, Dialog, Button) meet the design requirements
