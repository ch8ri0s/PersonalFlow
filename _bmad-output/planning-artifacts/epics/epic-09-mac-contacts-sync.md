---
epicNumber: 9
title: 'Mac Contacts Sync (Growth)'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 9: Mac Contacts Sync (Growth)

Users can import contacts from Mac Contacts, detect changes, and optionally write changes back with conflict resolution for bidirectional sync.

**FRs covered:** FR47, FR48, FR55

### Story 9.1: Import Contacts from Mac Contacts

As a user,
I want to import contacts from my Mac Contacts app,
So that I can leverage my existing contacts in PersonalFlow.

**Acceptance Criteria:**

**Given** I am on macOS
**When** I navigate to integrations and select Mac Contacts
**Then** I see an option to import contacts
**And** I see what permissions will be requested

**Given** I click "Import from Mac Contacts"
**When** the system requests permission
**Then** the macOS permission dialog appears for Contacts access
**And** I can grant or deny access

**Given** I grant Contacts permission
**When** the import begins
**Then** I see progress ("Importing 350 contacts...")
**And** contacts are imported with all available fields (name, email, phone, company)

**Given** Mac Contacts import completes
**When** contacts are processed
**Then** I see a summary of imported contacts
**And** duplicates with existing contacts are flagged for review
**And** company relationships are created where company data exists

**Given** I denied permission previously
**When** I try to import again
**Then** I see instructions to enable permission in System Settings

---

### Story 9.2: Detect Mac Contacts Changes

As a user,
I want to be notified when my Mac Contacts have changed,
So that I can keep my Knowledge Graph current.

**Acceptance Criteria:**

**Given** Mac Contacts integration is connected
**When** I modify a contact in Mac Contacts (job change, phone update)
**Then** PersonalFlow detects the change on next sync check

**Given** changes are detected in Mac Contacts
**When** the sync check completes
**Then** I see a notification "3 contacts updated in Mac Contacts"
**And** changes appear in a review queue

**Given** I am reviewing detected changes
**When** I view a change
**Then** I see the old value and new value side by side
**And** I can accept or ignore each change

**Given** a contact's company changed in Mac Contacts
**When** I review the change
**Then** I see the company transition highlighted
**And** accepting creates a new works_at relationship with proper dates

**Given** I accept a change
**When** the update is applied
**Then** my Knowledge Graph is updated
**And** the change is logged in the audit trail

---

### Story 9.3: Bidirectional Sync with Conflict Resolution

As a user,
I want to write PersonalFlow changes back to Mac Contacts,
So that both systems stay synchronized.

**Acceptance Criteria:**

**Given** Mac Contacts integration is connected
**When** I view sync settings
**Then** I see an option to enable bidirectional sync (write-back)
**And** write-back is OFF by default

**Given** I enable bidirectional sync
**When** I modify a contact in PersonalFlow
**Then** the change is queued to sync back to Mac Contacts

**Given** changes are queued for Mac Contacts
**When** the sync runs
**Then** changes are written to Mac Contacts
**And** I see confirmation of synced changes

**Given** the same contact was modified in both systems
**When** a conflict is detected
**Then** I see a conflict resolution dialog
**And** I can choose PersonalFlow version, Mac Contacts version, or merge

**Given** a field was modified in Mac Contacts but not in PersonalFlow
**When** sync runs
**Then** the Mac Contacts change is applied automatically (no conflict)
**And** I see a summary of auto-applied changes

**Given** I prefer one system as the source of truth
**When** I configure sync settings
**Then** I can set a default conflict resolution policy (prefer PersonalFlow, prefer Mac Contacts, or always ask)

**Given** I resolve a conflict
**When** I make a selection
**Then** the chosen version is applied to both systems
**And** the resolution is logged for audit purposes

**Given** write-back sync fails (permission revoked, etc.)
**When** the failure occurs
**Then** I see an error notification
**And** the change remains in PersonalFlow
**And** I can retry or disable write-back

---

### Story 9.5: Apple Contacts Connection UX Redesign

As a user,
I want a guided first-connection experience for Apple Contacts with a welcome modal showing contact previews, and a smart integration card that shows import/sync stats,
so that I understand what will happen before importing, can defer the import, and can quickly see the status of my Apple Contacts integration at a glance.

**Acceptance Criteria:**

**Given** Apple Contacts permission is granted for the first time (no prior import)
**When** permission transitions to authorized
**Then** a welcome modal appears with privacy reassurance, 3 sample contacts, total count, and import/defer options

**Given** the user clicks "Import Contacts" in the welcome modal
**When** import completes
**Then** the modal shows a 3-bucket summary: Created (new), Matched (email match), Needs Review (fuzzy match)

**Given** the user clicks "Not Now"
**When** the modal closes
**Then** the preference is saved and the modal does not reappear; the card shows a pre-import state with import CTA

**Given** Apple Contacts is connected with no completed import
**When** the user views the Integrations panel
**Then** the card shows contact count available and a prominent "Import Contacts" button

**Given** at least one import has been completed
**When** the user views the Integrations panel
**Then** the card shows last operation timestamp (relative), stats summary (created/matched/to review), and clickable details

**Given** the import summary is displayed (modal or detail panel)
**When** conflicts > 0
**Then** a "Review Duplicates" link navigates to the duplicate review UI

---

### Story 9.7: Full Sync Capability

As a user who has already imported Apple Contacts,
I want a "Sync All" button in the Apple Contacts integration panel,
so that I can trigger a complete re-sync at any time to pick up missed contacts, resolve errors, or refresh stale data without removing and re-importing everything.

**Acceptance Criteria:**

**Given** I have previously imported Apple Contacts (sync states exist)
**When** I view the Apple Contacts integration panel
**Then** I see a "Re-import Now" button

**Given** I click the "Re-import Now" button
**When** the sync runs
**Then** all Apple Contacts are re-processed with deduplication
**And** I see a summary of created / matched / needs-review counts

**Given** the sync is in progress
**When** I view the button
**Then** the button shows a loading state and is disabled

**Given** the sync fails
**When** the error occurs
**Then** I see an error message and the button is re-enabled

---
