---
epicNumber: 8
title: 'Onboarding & First-Run Experience'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 8: Onboarding & First-Run Experience

New users are guided through connecting Gmail or adding their first contact to experience immediate value from the Knowledge Graph.

**FRs covered:** FR73

### Story 8.1: First-Run Welcome and Path Selection

As a new user,
I want to see a welcome screen with clear options to get started,
So that I understand what to do first.

**Acceptance Criteria:**

**Given** I launch the app for the first time
**When** the app opens
**Then** I see a welcome screen with the PersonalFlow introduction
**And** I see two clear paths: "Connect Gmail" and "Add Your First Contact"

**Given** I am on the welcome screen
**When** I read the options
**Then** each path has a brief description of what it does
**And** I understand the benefit of each approach

**Given** I don't want to choose yet
**When** I click "Skip for now" or similar
**Then** I enter the main app with an empty state
**And** I can access onboarding later from settings

**Given** I have completed onboarding previously
**When** I launch the app
**Then** I go directly to the main view (no welcome screen)

---

### Story 8.2: Gmail Onboarding Flow

As a new user,
I want a guided flow to connect Gmail during onboarding,
So that I can quickly populate my Knowledge Graph.

**Acceptance Criteria:**

**Given** I selected "Connect Gmail" on the welcome screen
**When** the Gmail flow starts
**Then** I see a brief explanation of what Gmail access provides
**And** I see what data will and won't be accessed

**Given** I am in the Gmail onboarding flow
**When** I click "Connect"
**Then** the OAuth flow begins (same as Epic 5)
**And** I see progress as the connection is established

**Given** Gmail connects successfully during onboarding
**When** the connection completes
**Then** contact discovery begins automatically
**And** I see progress ("Finding your contacts...")

**Given** discovery completes during onboarding
**When** contacts are found
**Then** I see a summary ("Found 247 contacts!")
**And** I'm guided to the Suggestions Inbox to review them

---

### Story 8.3: Manual Contact Onboarding Flow

As a new user,
I want a guided flow to add my first contact,
So that I can experience the app even without Gmail.

**Acceptance Criteria:**

**Given** I selected "Add Your First Contact" on the welcome screen
**When** the manual flow starts
**Then** I see a simplified contact creation form
**And** the form highlights the essential fields

**Given** I am adding my first contact
**When** I enter a name and save
**Then** the contact is created in the Knowledge Graph
**And** I see a success message

**Given** I added a company to my first contact
**When** the contact is saved
**Then** the company entity is created automatically
**And** I see the relationship visualized

**Given** my first contact is created
**When** the creation completes
**Then** I'm prompted to add another contact or explore the app

---

### Story 8.4: Onboarding Completion and Value Demonstration

As a new user,
I want to see immediate value after completing onboarding,
So that I understand why PersonalFlow is useful.

**Acceptance Criteria:**

**Given** I completed Gmail onboarding with contacts imported
**When** I finish reviewing initial suggestions
**Then** I see a "Getting Started Complete" celebration
**And** I see key stats: contacts added, companies detected

**Given** I completed manual contact onboarding
**When** I've added at least one contact
**Then** I see suggestions for next steps (add more contacts, connect Gmail)
**And** I see tips for discovering the app's features

**Given** onboarding is complete
**When** I enter the main app
**Then** I see contextual tips highlighting key features (Cmd+K search, etc.)
**And** tips can be dismissed and don't reappear

**Given** I have multiple contacts after onboarding
**When** any relationships are detected (same company, etc.)
**Then** I see a "Connection Revelation" highlight
**And** this demonstrates the Knowledge Graph's value immediately

---
