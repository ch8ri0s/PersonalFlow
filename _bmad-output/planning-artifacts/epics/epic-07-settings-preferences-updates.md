---
epicNumber: 7
title: 'Settings, Preferences & Updates'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 7: Settings, Preferences & Updates

Users can configure application preferences, manage integrations, view system statistics, and receive automatic updates.

**FRs covered:** FR43, FR44, FR45, FR46, FR66, FR70, FR72

### Story 7.1: Configure Application Preferences

As a user,
I want to configure language, display settings, and theme,
So that I can personalize the application to my preferences.

**Acceptance Criteria:**

**Given** I am in the settings section
**When** I look for preferences
**Then** I see options for language, theme, and display settings

**Given** I change the theme setting
**When** I select Light, Dark, or System
**Then** the UI immediately updates to reflect the new theme
**And** the preference is persisted for future sessions

**Given** I change the language setting
**When** I select a different language
**Then** all UI text updates to the selected language
**And** date and number formats adjust to the locale

**Given** I change display density (if available)
**When** I select Comfortable or Compact
**Then** the UI spacing adjusts accordingly

**Given** I have configured preferences
**When** I restart the application
**Then** all my preferences are retained

---

### Story 7.2: Manage Integrations Panel

As a user,
I want a central view of all my connected integrations,
So that I can manage them in one place.

**Acceptance Criteria:**

**Given** I am in the settings section
**When** I navigate to Integrations
**Then** I see a list of all available integrations (Gmail, Mac Contacts, LinkedIn)

**Given** I view the integrations panel
**When** an integration is connected
**Then** I see its status (connected), account info, and last sync time
**And** I see options to refresh, configure, or disconnect

**Given** I view the integrations panel
**When** an integration is not connected
**Then** I see a "Connect" button
**And** I see a brief description of what the integration provides

**Given** I click on a connected integration
**When** the detail view opens
**Then** I see sync history, permissions granted, and configuration options

---

### Story 7.3: Manage User Profile

As a user,
I want to manage my profile information,
So that the app can personalize my experience.

**Acceptance Criteria:**

**Given** I am in the settings section
**When** I navigate to Profile
**Then** I see my profile information (name, avatar if set)

**Given** I edit my profile name
**When** I save the change
**Then** my name appears in the app header/sidebar
**And** the change is persisted

**Given** I want to set an avatar
**When** I click the avatar area
**Then** I can upload an image from my computer
**And** the image is stored locally

**Given** profile information is optional
**When** I leave fields blank
**Then** the app works normally with default values

---

### Story 7.4: View Graph Statistics

As a user,
I want to see statistics about my Knowledge Graph,
So that I can understand the size and growth of my network.

**Acceptance Criteria:**

**Given** I am on the dashboard or statistics section
**When** I view graph statistics
**Then** I see total entity count (contacts, companies)
**And** I see total relationship count
**And** I see observation count

**Given** I view statistics
**When** the counts are displayed
**Then** I see a breakdown by entity type (e.g., 247 contacts, 43 companies)

**Given** I have been using the app over time
**When** I view statistics
**Then** I see growth indicators (e.g., "+12 contacts this month")

**Given** statistics are displayed
**When** I click on a statistic
**Then** I navigate to the relevant list (e.g., clicking contacts count opens contact list)

---

### Story 7.5: Display Connectivity Status

As a user,
I want to see my network connectivity status,
So that I know which features are available.

**Acceptance Criteria:**

**Given** I am using the app
**When** I am online
**Then** I see a subtle indicator or no indicator (online is default state)

**Given** I lose network connectivity
**When** the app detects offline status
**Then** I see an "Offline" indicator in the status area
**And** integration features show as unavailable

**Given** I am offline
**When** I hover over the offline indicator
**Then** I see a tooltip explaining which features require connectivity

**Given** connectivity is restored
**When** the app detects the network
**Then** the offline indicator disappears
**And** a brief toast confirms "Back online"

---

### Story 7.6: Monitor Import Progress

As a user,
I want to see progress when importing data,
So that I know how long the import will take and if it's working.

**Acceptance Criteria:**

**Given** a data import is in progress (Gmail, CSV, Mac Contacts)
**When** I view the import status
**Then** I see a progress bar or percentage
**And** I see counts (e.g., "Processing 127 of 500 contacts")

**Given** an import is running
**When** I navigate away from the import screen
**Then** I see a persistent progress indicator in the UI
**And** I can return to the import detail view

**Given** an import completes
**When** it finishes
**Then** I see a summary (e.g., "Imported 247 contacts, 12 duplicates found")
**And** I see a notification if I'm not on the import screen

**Given** an import encounters errors
**When** errors occur
**Then** the import continues with valid items
**And** errors are logged and shown in a summary
**And** I can retry failed items

---

### Story 7.7: Automatic Updates

As a user,
I want the app to check for and install updates,
So that I always have the latest features and security fixes.

**Acceptance Criteria:**

**Given** the app starts
**When** it checks for updates
**Then** it silently checks the update server (GitHub Releases)
**And** no user interaction is required for the check

**Given** an update is available
**When** the check completes
**Then** I see a notification that an update is available
**And** I see the version number and release notes summary

**Given** I see an update notification
**When** I click "Update Now"
**Then** the update downloads in the background
**And** I see download progress
**And** when complete, I'm prompted to restart to apply

**Given** I prefer automatic updates
**When** I enable auto-update in settings
**Then** updates download automatically
**And** I'm notified when ready to install

**Given** I want to check manually
**When** I go to Settings > About > Check for Updates
**Then** I can manually trigger an update check

**Given** an update fails to download
**When** the failure is detected
**Then** I see an error message
**And** the app continues to work normally
**And** I can retry the update later

---
