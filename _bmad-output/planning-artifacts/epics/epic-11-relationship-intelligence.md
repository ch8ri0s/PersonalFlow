---
epicNumber: 11
title: 'Relationship Intelligence (Growth)'
status: 'in-progress'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 11: Relationship Intelligence (Growth)

Users can view relationship strength scores, interaction timelines, meeting history, and network visualizations to understand relationship health.

**FRs covered:** FR51, FR52, FR53, FR54, FR56

### Story 11.1: View Meeting History

As a user,
I want to see meeting history linked to my contacts,
So that I have context for my professional relationships.

**Acceptance Criteria:**

**Given** I am viewing a contact profile
**When** the contact has associated meetings (from calendar integration)
**Then** I see a "Meetings" section with past and upcoming meetings

**Given** meetings are displayed
**When** I view the meeting list
**Then** I see meeting title, date, and other attendees
**And** meetings are sorted by date (most recent first)

**Given** I click on a meeting
**When** the detail view opens
**Then** I see full meeting details including attendees
**And** I can navigate to other attendees' profiles

**Given** a contact has no meeting history
**When** I view their profile
**Then** I see "No meetings recorded" with context about calendar integration

---

### Story 11.2: Calculate Relationship Strength Score

As a user,
I want to see a relationship strength score for each contact,
So that I can identify strong relationships and those needing attention.

**Acceptance Criteria:**

**Given** I am viewing a contact profile
**When** the contact has interaction history
**Then** I see a relationship strength score (0-100 or Low/Medium/High)

**Given** the strength score is calculated
**When** I hover or click for details
**Then** I see factors contributing to the score (frequency, recency, meeting count)

**Given** a contact has frequent recent interactions
**When** their score is calculated
**Then** they have a higher relationship strength score

**Given** I haven't interacted with a contact in months
**When** their score is calculated
**Then** they have a lower score with "Neglected" indicator

**Given** I view a contact list
**When** strength scores are available
**Then** I can sort contacts by relationship strength
**And** I can filter to show "needs attention" contacts

---

### Story 11.3: View Interaction Timeline

As a user,
I want to see a visual timeline of interactions with a contact,
So that I can understand the history of our relationship.

**Acceptance Criteria:**

**Given** I am viewing a contact profile
**When** I click on "Timeline" or scroll to timeline section
**Then** I see a chronological timeline of interactions

**Given** the timeline is displayed
**When** interactions exist
**Then** I see different interaction types visually distinguished (emails, meetings, notes)
**And** each item shows date and brief description

**Given** I view the timeline
**When** there are many interactions
**Then** the timeline is scrollable or paginated
**And** I can filter by interaction type

**Given** I click on a timeline item
**When** it's an observation/note
**Then** I see the full text of the note

**Given** the timeline spans multiple years
**When** I view it
**Then** I see year/month markers for navigation

---

### Story 11.4: Network Visualization — SUPERSEDED (2026-07-06)

> Delivered by Epic 16 (graph mode: typed nodes, employment edges, sidebar filters/stats) and the in-flight Epic 30 Sigma.js renderer. Residual refinements if still wanted (node summary panel on click, double-click-to-profile, <500ms/1,000-node SLA) should be filed as small follow-ups on the existing graph, not built from this story.

As a user,
I want to see a visual graph showing how my contacts are connected,
So that I can discover relationship patterns and clusters.

**Acceptance Criteria:**

**Given** I navigate to the Network view
**When** the view loads
**Then** I see a graph visualization with contacts as nodes
**And** relationships are shown as edges between nodes

**Given** the network graph is displayed
**When** I view nodes
**Then** contacts are represented with name and avatar
**And** companies are represented with company icon
**And** different entity types have different visual styles

**Given** I interact with the graph
**When** I click on a node
**Then** the node is highlighted along with its connections
**And** I see a summary panel with node details

**Given** I want to explore connections
**When** I double-click a node
**Then** I navigate to that contact's or company's profile

**Given** I have many contacts
**When** the graph renders
**Then** performance remains smooth (< 500ms for 1,000 nodes)
**And** I can zoom and pan to explore

**Given** contacts are clustered by company or relationship
**When** I view the graph
**Then** visual clustering makes patterns apparent

---

### Story 11.5: Infer Companies from Email Content

As a user,
I want companies to be inferred from email body content,
So that I have richer company associations beyond just email domains.

**Acceptance Criteria:**

**Given** Gmail integration is connected
**When** emails are processed
**Then** AI analyzes email signatures and content for company mentions

**Given** a company is mentioned in an email signature
**When** the AI extracts it
**Then** the company is suggested as an association for the sender

**Given** a company inference is made
**When** it appears in suggestions
**Then** it shows the source ("from email signature" or "mentioned in email")
**And** confidence score is displayed

**Given** the inferred company matches an existing company
**When** the suggestion is created
**Then** it links to the existing company entity

**Given** the inferred company is new
**When** I approve the suggestion
**Then** a new company entity is created
**And** the contact is linked via works_at relationship

**Given** the AI makes an incorrect inference
**When** I dismiss the suggestion
**Then** the system learns to improve future inferences

---
