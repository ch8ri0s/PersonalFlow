---
epicNumber: 5
title: 'Gmail Integration'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 5: Gmail Integration

Users can connect Gmail via OAuth to discover contacts, companies, and relationships from email history with full control over imports.

**FRs covered:** FR10, FR24, FR25, FR26, FR27, FR28

### Story 5.1: Connect Gmail via OAuth

As a user,
I want to connect my Gmail account using OAuth,
So that I can import contacts from my email history.

**Acceptance Criteria:**

**Given** I am in the integrations settings
**When** I click "Connect Gmail"
**Then** a browser window opens with Google's OAuth consent screen
**And** I see exactly what permissions are being requested

**Given** I complete the OAuth flow successfully
**When** I return to the app
**Then** my Gmail account shows as connected
**And** the OAuth token is stored securely in the OS keychain
**And** the connection completes within 30 seconds

**Given** I deny the OAuth permissions
**When** I return to the app
**Then** I see a message explaining Gmail is not connected
**And** I can retry the connection

**Given** I have connected Gmail
**When** I view the integrations panel
**Then** I see my connected Gmail address and connection date

---

### Story 5.2: Discover Contacts from Gmail

As a user,
I want the system to discover contacts from my email history,
So that I can populate my Knowledge Graph without manual entry.

**Acceptance Criteria:**

**Given** Gmail is connected
**When** I initiate contact discovery
**Then** the system scans my email headers for contact information
**And** I see progress ("Scanning 1,247 emails...")

**Given** the scan is in progress
**When** contacts are found
**Then** they are extracted with name and email address
**And** the scan processes at least 100 contacts per minute

**Given** privacy mode is enabled
**When** contact discovery runs
**Then** only email metadata (sender, recipient, date) is processed
**And** email body content is NEVER stored or cached locally
**And** this is clearly communicated in the privacy settings

**Given** the scan completes
**When** contacts have been discovered
**Then** discovered contacts appear in the Suggestions Inbox
**And** I see a summary ("Found 247 contacts from Gmail")

**Given** the same email address appears multiple times
**When** processing contacts
**Then** only one suggestion is created per unique email

---

### Story 5.3: Extract Companies from Gmail Data

As a user,
I want companies to be automatically identified from email domains and signatures,
So that my contacts have proper company associations.

**Acceptance Criteria:**

**Given** contacts are discovered from Gmail
**When** the AI processes email data
**Then** company names are extracted from email domains (e.g., @acme.com → Acme)
**And** company names are extracted from email signatures when available

**Given** a company is extracted
**When** it matches an existing company in the Knowledge Graph
**Then** the contact suggestion is pre-linked to the existing company

**Given** a company is extracted
**When** it doesn't match any existing company
**Then** a new company suggestion is created alongside the contact

**Given** common email providers (gmail.com, yahoo.com, etc.)
**When** processing contacts
**Then** no company is inferred from these domains

---

### Story 5.4: Review Gmail Suggestions

As a user,
I want to review and approve contacts discovered from Gmail,
So that I control what enters my Knowledge Graph.

**Acceptance Criteria:**

**Given** contacts have been discovered from Gmail
**When** I open the Suggestions Inbox
**Then** I see Gmail-sourced contacts in a dedicated section
**And** each suggestion shows name, email, inferred company, and confidence

**Given** I am reviewing a Gmail suggestion
**When** I click "Approve"
**Then** the contact is created in the Knowledge Graph
**And** any associated company relationships are created
**And** the suggestion is removed from the inbox

**Given** I have many Gmail suggestions
**When** I want to approve multiple at once
**Then** I can select multiple suggestions and batch approve
**And** I can filter suggestions by confidence level

**Given** I click "Dismiss" on a suggestion
**When** the action completes
**Then** the suggestion is removed from the inbox
**And** it is not added to the Knowledge Graph
**And** that email address is remembered to avoid re-suggesting

---

### Story 5.5: Revoke Gmail Access

As a user,
I want to disconnect Gmail and understand what happens to imported data,
So that I maintain control over my integrations.

**Acceptance Criteria:**

**Given** Gmail is connected
**When** I click "Disconnect Gmail"
**Then** I see a dialog explaining what will happen to already-imported data

**Given** I see the disconnect confirmation
**When** I confirm disconnection
**Then** the OAuth token is deleted from the keychain
**And** Gmail shows as disconnected in integrations
**And** pending Gmail suggestions are cleared from the inbox

**Given** I have already imported contacts from Gmail
**When** I disconnect Gmail
**Then** already-imported contacts remain in my Knowledge Graph
**And** I am informed that existing contacts are preserved

**Given** Gmail is disconnected
**When** I view my contacts
**Then** contacts that came from Gmail are still accessible
**And** I can reconnect Gmail at any time

---

### Story 5.6: Refresh Gmail Import

As a user,
I want to re-scan Gmail for new contacts from recent emails,
So that I can keep my Knowledge Graph current.

**Acceptance Criteria:**

**Given** Gmail is connected
**When** I click "Refresh" or "Scan for new contacts"
**Then** the system scans emails received since the last scan
**And** only new contacts are added to the Suggestions Inbox

**Given** a refresh scan runs
**When** an email address already exists in my Knowledge Graph
**Then** it is not added as a new suggestion

**Given** the OAuth token has expired
**When** I try to refresh
**Then** I am prompted to re-authenticate with Gmail
**And** after re-auth, the refresh proceeds normally

**Given** Gmail API rate limits are reached
**When** the scan is running
**Then** the scan pauses and resumes automatically with exponential backoff
**And** I see a status message about the rate limit

---
