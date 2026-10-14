---
epicNumber: 1
title: 'Core Contact & Company Management'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 1: Core Contact & Company Management

Users can create, view, edit, and delete contacts and companies in the Knowledge Graph with full relationship tracking, career history, and observations.

**FRs covered:** FR1, FR2, FR3, FR8, FR11, FR12, FR13, FR14, FR15, FR16, FR17, FR18, FR42, FR74

### Story 1.1: Create Contact with Basic Fields

As a user,
I want to create a new contact with name, title, and notes,
So that I can start building my professional network in the Knowledge Graph.

**Acceptance Criteria:**

**Given** I am on the contacts view
**When** I click the "Add Contact" button and enter first name, last name, job title, and notes
**Then** a new Contact entity is created in the Knowledge Graph
**And** I see the new contact in my contact list
**And** the contact has a unique entity ID and created_at timestamp

**Given** I try to create a contact without a first name or last name
**When** I attempt to save
**Then** I see a validation error indicating name is required
**And** the contact is not created

---

### Story 1.2: View Contact Profile

As a user,
I want to view a contact's complete profile,
So that I can see all information about them in one place.

**Acceptance Criteria:**

**Given** I have contacts in my Knowledge Graph
**When** I click on a contact in the list
**Then** I see the contact detail view with all stored fields (name, title, notes)
**And** I see any linked companies and relationships
**And** I see the contact's observations/notes
**And** I see metadata (created date, last modified)

**Given** I am viewing a contact profile
**When** the contact has no linked companies or observations
**Then** I see appropriate empty states with prompts to add data

---

### Story 1.3: Edit Contact Fields Inline

As a user,
I want to edit any contact field by clicking on it,
So that I can quickly update information without entering an edit mode.

**Acceptance Criteria:**

**Given** I am viewing a contact profile
**When** I click on an editable field (name, title, notes)
**Then** the field transforms into an input/textarea
**And** the current value is selected for easy replacement

**Given** I am editing a contact field
**When** I make a change and click away or press Enter
**Then** the change is saved immediately
**And** I see a brief "Saved" confirmation indicator
**And** the field returns to display mode

**Given** I am editing a contact field
**When** I press Escape
**Then** the edit is cancelled
**And** the original value is restored

**Given** I edited a contact field
**When** I press Cmd+Z within 30 seconds
**Then** the change is undone
**And** I see an "Undone" toast notification

---

### Story 1.4: Delete Contact with Cascade

As a user,
I want to delete a contact and have all associated data removed,
So that I can remove outdated contacts without orphaned data.

**Acceptance Criteria:**

**Given** I am viewing a contact profile
**When** I click the delete button
**Then** I see a confirmation dialog showing what will be deleted (relationships, observations)

**Given** I see the delete confirmation dialog
**When** I confirm deletion
**Then** the contact entity is deleted
**And** all relationships involving this contact are deleted
**And** all observations attached to this contact are counted for impact (immutable audit records, not soft-deleted)
**And** I am returned to the contact list
**And** I see a toast with "Undo" action available

**Given** I deleted a contact
**When** I click "Undo" in the toast within 10 seconds
**Then** the contact and all associated data are restored

---

### Story 1.5: Create Company Entity

As a user,
I want to create a company entity with structured fields,
So that I can organize my contacts by their organizations.

**Acceptance Criteria:**

**Given** I am on the companies view or editing a contact's company field
**When** I create a new company with name and optional fields (industry, website, notes)
**Then** a new Company entity is created in the Knowledge Graph
**And** the company appears in company listings
**And** the company can be linked to contacts

**Given** a company with the same name already exists
**When** I try to create a company with that name
**Then** I see a warning showing the existing company
**And** I can choose to use the existing company or create a new one anyway

---

### Story 1.6: Link Contact to Company

As a user,
I want to link a contact to a company with a "works_at" relationship,
So that I can see organizational affiliations.

**Acceptance Criteria:**

**Given** I am viewing or editing a contact
**When** I add a company to the contact
**Then** a `works_at` relationship is created between the contact and company
**And** the relationship is marked as `is_current: true` by default

**Given** I am adding a company to a contact
**When** I start typing a company name
**Then** I see autocomplete suggestions from existing companies
**And** I can select an existing company or create a new one

**Given** a contact already has a current company
**When** I add a new company as their current employer
**Then** the previous `works_at` relationship is updated to `is_current: false`
**And** the new relationship is marked as `is_current: true`

---

### Story 1.7: View Contacts by Company

As a user,
I want to see all contacts who work at a specific company,
So that I can understand my network within an organization.

**Acceptance Criteria:**

**Given** I am viewing a company profile
**When** the company has linked contacts
**Then** I see a list of all contacts with `works_at` relationships to this company
**And** current employees are distinguished from former employees

**Given** I am viewing a company profile
**When** I click on a contact in the list
**Then** I navigate to that contact's profile

**Given** I am on the contacts list
**When** I filter by company
**Then** I see only contacts linked to the selected company

---

### Story 1.8: Record Employment History with Dates

As a user,
I want to record start and end dates for employment relationships,
So that I can track career history over time.

**Acceptance Criteria:**

**Given** I am linking a contact to a company
**When** I add the relationship
**Then** I can optionally specify start_date, end_date, and job title for this position

**Given** a contact has a works_at relationship
**When** I edit the relationship
**Then** I can update the start_date, end_date, is_current flag, and job title

**Given** I set an end_date on a works_at relationship
**When** I save the relationship
**Then** the is_current flag is automatically set to false

---

### Story 1.9: View Career History Timeline

As a user,
I want to see a contact's employment history as a timeline,
So that I can understand their career progression.

**Acceptance Criteria:**

**Given** I am viewing a contact profile
**When** the contact has multiple works_at relationships
**Then** I see a career history section showing companies in chronological order
**And** each entry shows company name, job title, and date range

**Given** a contact has overlapping employment periods
**When** I view the career history
**Then** concurrent positions are displayed clearly (e.g., side-by-side or labeled)

**Given** a contact has a current position
**When** I view the career history
**Then** the current position is highlighted and shows "Present" instead of end date

---

### Story 1.10: Add Observations to Entities

As a user,
I want to add freeform notes and observations to any entity,
So that I can capture context and meeting notes.

**Acceptance Criteria:**

**Given** I am viewing a contact, company, or relationship
**When** I click "Add Note" or the observations section
**Then** I can enter freeform text as an observation
**And** the observation is saved with a timestamp

**Given** an entity has observations
**When** I view the entity
**Then** I see all observations in reverse chronological order (newest first)

**Given** I am viewing an observation
**When** I click edit
**Then** I can modify the observation text
**And** the modification is saved with an updated timestamp

**Given** I am viewing an observation
**When** I click delete
**Then** the observation is removed after confirmation

---

### Story 1.11: View Recently Modified Entities

As a user,
I want to see recently created or modified entities,
So that I can quickly access contacts I've been working with.

**Acceptance Criteria:**

**Given** I am on the main dashboard or contacts view
**When** I look at the "Recent" section
**Then** I see the 10 most recently modified entities (contacts, companies)
**And** each entry shows the entity name, type, and last modified time

**Given** I modify a contact or company
**When** I return to the recent list
**Then** the modified entity appears at the top of the list

**Given** I click on an entity in the recent list
**When** the entity exists
**Then** I navigate to that entity's profile

---

### Story 1.12: Create Entity from Search Context

As a user,
I want to create a new contact when my search returns no results,
So that I can quickly add someone I'm looking for.

**Acceptance Criteria:**

**Given** I search for a contact name
**When** no matching contacts are found
**Then** I see a "No results" message with option to "Create [search term] as new contact"

**Given** I see the "Create as new contact" option
**When** I click it
**Then** the contact creation form opens with the search term pre-filled as the name

**Given** I searched for "John Smith" and clicked create
**When** the form opens
**Then** the first name field contains "John" and last name contains "Smith"

---

### Story 1.13: Bulk Operations on Contacts

As a user,
I want to select multiple contacts and perform actions on them at once,
So that I can efficiently manage large numbers of contacts without repetitive clicking.

**Acceptance Criteria:**

**Given** I am viewing the contact list
**When** I enter selection mode (checkbox or Cmd+click)
**Then** I can select multiple contacts
**And** I see a count of selected contacts in the toolbar

**Given** I have multiple contacts selected
**When** I click the bulk actions menu
**Then** I see options: Add Tag, Remove Tag, Delete, Export, Assign to Group

**Given** I have 50 contacts selected and choose "Add Tag"
**When** I enter or select a tag name
**Then** the tag is applied to all 50 contacts
**And** I see a success message ("Tagged 50 contacts as 'Investor'")

**Given** I choose "Delete" for multiple contacts
**When** I confirm the action
**Then** all selected contacts are deleted with proper graph cascade
**And** I see an undo option for 10 seconds

**Given** I want to select contacts by criteria
**When** I use "Select All" or filter then "Select All Visible"
**Then** the matching contacts are selected for bulk action

---
