# Feature Specification: Merge UI Cleanup

**Feature Branch**: `005-merge-ui-cleanup`
**Created**: 2025-12-08
**Status**: Draft
**Input**: User description: "once the merge is approved, all views shall be refreshed (contact and company tables). The duplicates groups as well. Remove the batch session button and clean-up the candidates groups to only show one per group, avoiding redundant informations. Make it clean and minimal"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Automatic View Refresh After Merge (Priority: P1)

As a CRM user who just completed a merge operation, I want all relevant views to automatically refresh so that I immediately see accurate, up-to-date data without manual intervention.

**Why this priority**: After merging duplicate contacts, stale data in the UI creates confusion and erodes trust in the system. Users need immediate feedback that the merge was successful and see the consolidated results across all views.

**Independent Test**: Can be fully tested by executing a merge from the duplicate management view and verifying that the contact list, company list, and duplicate groups all reflect the changes without requiring manual refresh.

**Acceptance Scenarios**:

1. **Given** I have just approved a merge of 2 or more duplicate contacts, **When** the merge completes successfully, **Then** the contact list view automatically refreshes to show the merged contact
2. **Given** I have just approved a merge where contacts have different company associations, **When** the merge completes, **Then** the company list view automatically refreshes to reflect any relationship changes
3. **Given** I have just approved a merge from a duplicate group, **When** the merge completes, **Then** the duplicate groups list refreshes and the now-resolved group is removed
4. **Given** I have just approved a merge, **When** the merge completes, **Then** I see a brief success notification confirming the operation without blocking the refreshed views

---

### User Story 2 - Simplified Duplicate Group Display (Priority: P2)

As a CRM user reviewing duplicate groups, I want to see one clean summary card per group instead of redundant information, so I can quickly scan and prioritize which duplicates to review.

**Why this priority**: Redundant information creates visual clutter and makes it harder to quickly assess the duplicate landscape. A clean, minimal display improves scanning efficiency and reduces cognitive load.

**Independent Test**: Can be fully tested by navigating to the duplicate groups list and verifying each group displays as a single consolidated card with essential information only.

**Acceptance Scenarios**:

1. **Given** I am viewing the duplicate groups list, **When** a group contains 3 duplicate contacts, **Then** I see a single card showing the group summary (not 3 separate entries)
2. **Given** I am viewing a duplicate group card, **When** I look at the card content, **Then** I see only essential information: representative contact name, duplicate count, confidence score, and detection date
3. **Given** I am viewing duplicate group cards, **When** I compare multiple cards, **Then** each card has consistent layout and sizing for easy visual scanning
4. **Given** I am viewing a duplicate group card, **When** contact names vary across duplicates, **Then** the card shows the most complete/primary name with an indicator that variations exist

---

### User Story 3 - Remove Batch Session Button (Priority: P3)

As a CRM user, I want a streamlined duplicate management interface without the batch session feature, so I can focus on reviewing duplicates without unnecessary complexity.

**Why this priority**: Removing unused or confusing UI elements simplifies the interface and reduces decision fatigue. Users can focus on the core task of reviewing and merging duplicates.

**Independent Test**: Can be fully tested by navigating to the duplicate management view and verifying the batch session button/feature is no longer present.

**Acceptance Scenarios**:

1. **Given** I am viewing the duplicate management page, **When** the page loads, **Then** I do not see any batch session button or batch review controls
2. **Given** I am viewing the duplicate management page, **When** I look for ways to start reviewing duplicates, **Then** I can directly click on any duplicate group to begin review
3. **Given** the batch session feature has been removed, **When** I navigate to the duplicate management page, **Then** the layout adjusts to utilize the freed space appropriately

---

### Edge Cases

- What happens if a merge fails after the success notification is shown? System should show an error and maintain the pre-merge state without corrupting views
- How does the system handle a merge that affects entities currently displayed in other open views? All open views showing affected entities should refresh
- What if the user navigates away from the duplicate management view before the refresh completes? The refresh should still happen and be ready when they return
- How does the system handle very large duplicate groups (10+ contacts)? The group card should remain compact with a clear indicator of the count

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST automatically refresh the contact list view within 2 seconds after a successful merge operation
- **FR-002**: System MUST automatically refresh the company list view within 2 seconds after a successful merge operation that affects company relationships
- **FR-003**: System MUST automatically refresh the duplicate groups list within 2 seconds after a successful merge, removing the resolved group
- **FR-004**: System MUST display each duplicate group as a single consolidated card in the list view
- **FR-005**: Duplicate group cards MUST show only: representative name, duplicate count, confidence score, and detection timestamp
- **FR-006**: System MUST NOT display the batch session button or batch review functionality
- **FR-007**: Duplicate group cards MUST have consistent dimensions regardless of the number of duplicates in the group
- **FR-008**: System MUST show a non-blocking success notification after merge completion
- **FR-009**: System MUST handle refresh failures gracefully by showing an unobtrusive retry option without blocking user interaction

### Assumptions

- The existing IPC infrastructure supports triggering view refreshes from merge completion events
- Contact and company views are already implemented with refresh capabilities
- The batch session feature can be safely removed without breaking other workflows
- Users prefer immediate visual feedback over background synchronization

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: All affected views (contacts, companies, duplicate groups) refresh within 2 seconds of merge completion
- **SC-002**: Users complete duplicate review workflow 30% faster due to reduced visual clutter
- **SC-003**: Each duplicate group displays in a single card taking no more than 120 pixels of vertical space
- **SC-004**: The duplicate management page loads with 40% fewer UI elements compared to current implementation
- **SC-005**: 100% of merge operations result in consistent view state across all related views
- **SC-006**: Users can identify and select a duplicate group for review within 3 seconds of viewing the list
