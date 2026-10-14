---
epicNumber: 6
title: 'Privacy, Security & Data Sovereignty'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 6: Privacy, Security & Data Sovereignty

Users have full visibility and control over their data with secure local storage, granular consent management, audit logging, and data export.

**FRs covered:** FR35, FR36, FR37, FR38, FR39, FR40, FR41, FR65, FR67, FR68, FR71

### Story 6.1: View Data Storage Location

As a user,
I want to see exactly where my data is stored,
So that I have confidence and control over my data location.

**Acceptance Criteria:**

**Given** I am in the settings or privacy section
**When** I look for data storage information
**Then** I see the full file path to my database file
**And** I see the database file size

**Given** I view the data storage location
**When** I click "Show in Finder" or equivalent
**Then** the folder containing my database opens in the system file manager

**Given** I am viewing my data location
**When** the database exists at the shown path
**Then** I can verify it matches what the app displays

---

### Story 6.2: View Encryption Status

As a user,
I want to see whether my data is encrypted,
So that I can verify my data is secure.

**Acceptance Criteria:**

**Given** I am in the privacy/security settings
**When** I look for encryption information
**Then** I see the encryption status (encrypted/not encrypted)
**And** I see the encryption method used (e.g., AES-256)

**Given** the database is encrypted
**When** I view encryption status
**Then** I see a green checkmark or "Encrypted" indicator
**And** I see when encryption was enabled

**Given** the database is not encrypted
**When** I view encryption status
**Then** I see a warning indicator
**And** I see an option to enable encryption

---

### Story 6.3: Secure Local Storage

As a user,
I want my data encrypted and credentials stored securely,
So that my information is protected even if someone accesses my computer.

**Acceptance Criteria:**

**Given** the application is installed
**When** the database is created
**Then** it is encrypted using AES-256 or equivalent via SQLite encryption

**Given** I connect an integration (Gmail, etc.)
**When** OAuth tokens are stored
**Then** they are saved in the OS native keychain (macOS Keychain)
**And** they are not stored in plain text anywhere

**Given** the app starts
**When** it needs to access the database
**Then** the encryption key is retrieved from the OS keychain
**And** no encryption keys are hardcoded or stored in config files

**Given** I export my database or create a backup
**When** the export completes
**Then** the exported file remains encrypted

---

### Story 6.4: Manage Consent Per Integration

As a user,
I want to control consent for each integration independently,
So that I can enable some features while keeping others disabled.

**Acceptance Criteria:**

**Given** I am in the integrations settings
**When** I view available integrations
**Then** I see each integration (Gmail, Mac Contacts, LinkedIn) with its own consent toggle

**Given** an integration is disabled
**When** I try to use features that require it
**Then** I see a message explaining the feature requires that integration
**And** I can enable it from that context

**Given** I enable an integration
**When** the consent is recorded
**Then** an audit log entry is created with timestamp
**And** the specific permissions granted are recorded

**Given** I disable an integration
**When** the change is saved
**Then** features dependent on that integration stop working
**And** an audit log entry records the consent revocation

---

### Story 6.5: View Integration Data Access Descriptions

As a user,
I want to see plain-language descriptions of what each integration accesses,
So that I can make informed consent decisions.

**Acceptance Criteria:**

**Given** I am viewing an integration before enabling it
**When** I look at the integration details
**Then** I see a clear description of what data will be accessed
**And** the description uses plain language, not technical jargon

**Given** I am enabling Gmail integration
**When** I view the permission description
**Then** I see specifically: "Access to email headers (sender, recipient, date)"
**And** I see what will NOT be accessed: "Email body content is not read"

**Given** I am enabling Mac Contacts integration
**When** I view the permission description
**Then** I see what contact fields will be accessed
**And** I see whether changes will be written back

**Given** I want more details about an integration
**When** I click "Learn more"
**Then** I see expanded information about data handling and privacy

---

### Story 6.6: View Audit Log

As a user,
I want to see a log of all data flow events,
So that I can verify what data has been accessed and processed.

**Acceptance Criteria:**

**Given** I am in the privacy/audit section
**When** I open the audit log
**Then** I see a chronological list of data events
**And** events include: imports, exports, syncs, AI processing, consent changes

**Given** I view an audit log entry
**When** I look at the details
**Then** I see timestamp, event type, and description
**And** I see what integration or feature triggered the event

**Given** I want to filter the audit log
**When** I use filter options
**Then** I can filter by event type, date range, or integration

**Given** AI processing occurred
**When** I view the audit log
**Then** I see "Processed locally" indicator for AI operations
**And** I see what data was analyzed (e.g., "Analyzed 50 contacts for duplicates")

**Given** the audit log grows over time
**When** I view the log
**Then** older entries are retained for at least 90 days
**And** I can export the audit log for compliance purposes

---

### Story 6.7: Export Contact Graph

As a user,
I want to export my contacts in standard formats,
So that I can use my data elsewhere or create backups.

**Acceptance Criteria:**

**Given** I am in the export section
**When** I choose to export
**Then** I can select format: vCard (.vcf) or CSV

**Given** I export to vCard format
**When** the export completes
**Then** all contacts are exported with standard vCard fields
**And** the file can be imported into Apple Contacts, Outlook, etc.

**Given** I export to CSV format
**When** the export completes
**Then** I see a field selection dialog
**And** I can choose which fields to include
**And** the CSV includes proper headers

**Given** I have many contacts
**When** I export
**Then** I see a progress indicator
**And** the export file is written to a location I choose

**Given** I want to export only some contacts
**When** I am on the export screen
**Then** I can filter or select specific contacts to export

---

### Story 6.8: Offline Operation

As a user,
I want all core features to work without internet,
So that I can use the app anywhere without connectivity.

**Acceptance Criteria:**

**Given** I have no network connectivity
**When** I use the app
**Then** contact CRUD, search, and graph traversal work normally
**And** I see no error messages for core features

**Given** I am offline
**When** I try to use integration features (Gmail sync)
**Then** I see a clear message that this feature requires connectivity
**And** the request is queued for when connectivity returns

**Given** I was offline and connectivity returns
**When** the app detects the network
**Then** queued operations resume automatically
**And** I see a brief notification that sync is resuming

**Given** I am viewing my data
**When** offline
**Then** all locally stored data is fully accessible
**And** AI features that use local models continue to work

---

### Story 6.9: No Account Required

As a user,
I want to use the app without creating an account,
So that I don't have to provide personal information to use the product.

**Acceptance Criteria:**

**Given** I launch the app for the first time
**When** I complete onboarding
**Then** I am not required to create an account or sign in
**And** I am not required to provide email, phone, or personal info

**Given** I am using the app
**When** I access any core feature
**Then** no login or authentication is required

**Given** the app has optional cloud features (future)
**When** they are available
**Then** they are clearly marked as optional
**And** core functionality remains available without account

---

### Story 6.10: No Telemetry by Default

As a user,
I want no usage data collected unless I explicitly opt in,
So that my usage patterns remain private.

**Acceptance Criteria:**

**Given** I install the app
**When** I start using it
**Then** no usage telemetry is collected by default
**And** no analytics beacons are sent

**Given** I am in the privacy settings
**When** I look for telemetry options
**Then** I see a clear opt-in toggle for usage analytics
**And** the toggle is OFF by default

**Given** I opt in to telemetry
**When** I enable the setting
**Then** I see exactly what data will be collected
**And** I can opt out at any time

**Given** telemetry is disabled
**When** I use the app
**Then** no data is sent to any external analytics service
**And** this can be verified via network monitoring

---

### Story 6.11: No Third-Party Data Transmission

As a user,
I want assurance that my data is never sent to advertisers or data brokers,
So that my professional relationships remain private.

**Acceptance Criteria:**

**Given** I am using any feature of the app
**When** data is processed
**Then** no data is transmitted to advertising networks
**And** no data is transmitted to behavioral profiling systems
**And** no data is sold or shared with third parties

**Given** I review the privacy policy
**When** I look for data sharing terms
**Then** explicit commitments are made against third-party data sales

**Given** the app makes any network requests
**When** those requests are analyzed
**Then** they are only to: user-authorized integrations (Gmail, etc.) and update servers
**And** no requests go to ad networks, trackers, or data brokers

---
