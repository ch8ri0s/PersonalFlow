---
epicNumber: 4
title: 'Duplicate Detection & Merge'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 4: Duplicate Detection & Merge

Users can identify, review, and merge duplicate contacts with AI-powered detection and full undo support for merge operations.

**FRs covered:** FR4, FR5, FR9, FR31

### Story 4.1: AI-Powered Duplicate Detection

As a user,
I want the system to automatically detect potential duplicate contacts,
So that I can keep my Knowledge Graph clean without manual searching.

**Acceptance Criteria:**

**Given** I have contacts in my Knowledge Graph with embeddings computed
**When** the duplicate detection scan runs
**Then** potential duplicates are identified based on similarity analysis
**And** the scan completes within 30 seconds for up to 1,000 entities

**Given** two contacts have similar names or emails
**When** the scan analyzes them
**Then** they are flagged as potential duplicates with a confidence score
**And** the match reason is recorded (similar name, same email, etc.)

**Given** new contacts are added to the Knowledge Graph
**When** the contact is saved
**Then** a background check runs to find potential duplicates
**And** any matches appear in the duplicate review queue

**Given** duplicate detection is running
**When** I continue using the app
**Then** detection runs in the background without blocking my work

---

### Story 4.2: View Duplicate Suggestions

As a user,
I want to review AI-detected duplicates with a side-by-side comparison,
So that I can make informed decisions about merging.

**Acceptance Criteria:**

**Given** duplicates have been detected
**When** I navigate to the duplicate review section
**Then** I see a list of duplicate pairs/groups sorted by confidence

**Given** I select a duplicate pair to review
**When** the comparison view opens
**Then** I see both contacts side-by-side with all fields displayed
**And** differences are highlighted visually
**And** the confidence score and match reason are shown

**Given** I am reviewing a duplicate pair
**When** fields have different values
**Then** I can see which value came from which contact
**And** I can preview what the merged result would look like

**Given** I decide the pair is not a duplicate
**When** I click "Not a Duplicate" or "Dismiss"
**Then** the pair is removed from the duplicate queue
**And** the system learns to not suggest this pair again

---

### Story 4.3: Merge Duplicate Contacts

As a user,
I want to merge two or more duplicate contacts into a single entity,
So that I have one complete record instead of fragmented data.

**Acceptance Criteria:**

**Given** I am reviewing a duplicate pair
**When** I click "Merge"
**Then** I see a merge preview showing the combined result
**And** I can choose which value to keep for conflicting fields

**Given** I confirm a merge
**When** the merge executes
**Then** a single contact entity remains with the union of all relationships
**And** all observations from both contacts are preserved
**And** all works_at relationships are preserved without duplicates
**And** the secondary contact(s) are deleted

**Given** a merge is in progress
**When** it completes
**Then** I see a success message with "Undo" option
**And** an audit log entry is created recording the merge

**Given** I want to merge more than 2 contacts
**When** I select multiple contacts in the duplicate view
**Then** I can merge them all into a single entity

---

### Story 4.4: Undo Contact Merge

As a user,
I want to undo a merge operation and restore the original contacts,
So that I can recover from incorrect merges.

**Acceptance Criteria:**

**Given** I just merged contacts
**When** I click "Undo" in the success toast within 30 seconds
**Then** the merge is reversed
**And** both original contacts are restored with their original data

**Given** I merged contacts some time ago
**When** I go to the audit log or merge history
**Then** I see past merge operations with option to "Undo Merge"

**Given** I undo a merge
**When** the undo executes
**Then** both original contacts are restored
**And** their original relationships are restored
**And** their original observations are restored
**And** an audit log entry records the undo action

**Given** the merged contact was modified after the merge
**When** I undo the merge
**Then** I am warned that post-merge changes may be lost
**And** I can choose to proceed or cancel the undo

**Given** a merge involved more than 2 contacts
**When** I undo the merge
**Then** all original contacts are restored separately

---
