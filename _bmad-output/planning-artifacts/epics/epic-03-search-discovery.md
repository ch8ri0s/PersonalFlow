---
epicNumber: 3
title: 'Search & Discovery'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 3: Search & Discovery

Users can find contacts and companies through text search, semantic search, and graph traversal to discover multi-degree relationships and connections.

**FRs covered:** FR6, FR7, FR19, FR20, FR21, FR22, FR23, FR57, FR58

### Story 3.1: Text Search for Contacts

As a user,
I want to search for contacts by name, email, company, or any stored field,
So that I can quickly find the person I'm looking for.

**Acceptance Criteria:**

**Given** I have contacts in my Knowledge Graph
**When** I type a search query in the search field
**Then** results appear within 100ms showing matching contacts
**And** matches are found across name, email, company, job title, and notes fields

**Given** I search for a partial name like "Joh"
**When** results are displayed
**Then** I see contacts with names starting with or containing "Joh" (fuzzy matching)
**And** matching characters are highlighted in the results

**Given** I search for a company name
**When** results are displayed
**Then** I see all contacts who work at that company
**And** the company name is highlighted in the results

**Given** no contacts match my search
**When** results are displayed
**Then** I see "No results found" with option to create a new contact

---

### Story 3.2: Semantic Search Across Knowledge Graph

As a user,
I want to search using natural language queries,
So that I can find contacts based on meaning, not just exact keywords.

**Acceptance Criteria:**

**Given** entities have embeddings computed (Epic 2)
**When** I enter a semantic query like "people in healthcare"
**Then** contacts related to healthcare are returned based on semantic similarity
**And** results are ranked by relevance score

**Given** I perform a semantic search
**When** results are displayed
**Then** response time is under 500ms for up to 10,000 entities
**And** results include a relevance indicator

**Given** embeddings are not yet computed for some entities
**When** I perform a semantic search
**Then** those entities fall back to text search matching
**And** I see an indicator that some results may be incomplete

---

### Story 3.3: Cmd+K Command Palette

As a user,
I want to press Cmd+K from anywhere in the app to search,
So that I can find contacts instantly without navigating to a search page.

**Acceptance Criteria:**

**Given** I am anywhere in the application
**When** I press Cmd+K (or Ctrl+K on Windows)
**Then** a command palette modal appears with a search input focused

**Given** the command palette is open
**When** I start typing
**Then** search results appear immediately below the input
**And** results show avatar, name, company, role, and last interaction date

**Given** I see search results in the command palette
**When** I use arrow keys to navigate and press Enter
**Then** I navigate to the selected contact's profile
**And** the command palette closes

**Given** the command palette is open
**When** I press Escape
**Then** the command palette closes without navigation

**Given** the command palette is open
**When** I type a command prefix like ">"
**Then** I see available commands (e.g., ">new contact", ">settings")

---

### Story 3.4: View Last Interaction Date

As a user,
I want to see when I last interacted with a contact,
So that I can prioritize follow-ups and understand relationship freshness.

**Acceptance Criteria:**

**Given** I am viewing a contact profile
**When** the contact has recorded interactions (emails, meetings, notes)
**Then** I see "Last interaction: X days ago" or specific date

**Given** I am viewing search results or a contact list
**When** contacts have interaction history
**Then** the last interaction date is displayed alongside each contact

**Given** a contact has no recorded interactions
**When** I view their profile
**Then** I see "No interactions recorded" instead of a date

**Given** I add an observation or note to a contact
**When** the note is saved
**Then** the last interaction date updates to today

---

### Story 3.5: Traverse Knowledge Graph for Connections

As a user,
I want to discover how two entities are connected in the graph,
So that I can find introduction paths and understand relationships.

**Acceptance Criteria:**

**Given** I select two entities (contacts or companies)
**When** I request to find connections between them
**Then** the system traverses the Knowledge Graph to find paths
**And** traversal completes within 3 seconds for up to 10,000 entities

**Given** a connection path exists between two entities
**When** the traversal completes
**Then** I see the shortest path with each relationship type labeled
**And** intermediate entities are displayed as clickable links

**Given** no connection path exists within 3 degrees
**When** the traversal completes
**Then** I see "No direct connection found within 3 degrees"

---

### Story 3.6: Explore 2nd and 3rd Degree Connections

As a user,
I want to explore indirect connections through mutual contacts or companies,
So that I can discover hidden relationship opportunities.

**Acceptance Criteria:**

**Given** I am viewing a contact profile
**When** I look at the connections section
**Then** I see counts for 1st, 2nd, and 3rd degree connections

**Given** I click on "2nd degree connections"
**When** the list expands
**Then** I see contacts connected through one mutual contact or company
**And** each result shows the connecting entity ("via John Smith" or "via Acme Corp")

**Given** I click on "3rd degree connections"
**When** the list expands
**Then** I see contacts connected through two intermediaries
**And** the full path is shown for each connection

**Given** a contact has many indirect connections
**When** I view the connection lists
**Then** results are paginated or virtualized for performance

---

### Story 3.7: View Relationship Chain Between Entities

As a user,
I want to see the complete relationship chain between any two entities,
So that I can understand how they're connected and the nature of each link.

**Acceptance Criteria:**

**Given** I have found a connection path between two entities
**When** I view the relationship chain
**Then** I see each entity in the path displayed visually
**And** each relationship is labeled with its type (works_at, knows, etc.)

**Given** I am viewing a relationship chain
**When** I click on any entity in the chain
**Then** I navigate to that entity's profile

**Given** multiple paths exist between two entities
**When** I view connections
**Then** I see the shortest path first with option to view alternate paths

---

### Story 3.8: Recent and Frequent Navigation

As a user,
I want quick access to contacts I visit often or recently,
So that I can navigate efficiently to important relationships.

**Acceptance Criteria:**

**Given** I am on the main dashboard
**When** I look at the quick access section
**Then** I see two lists: "Recent" and "Frequent"

**Given** I visit a contact profile
**When** I navigate away
**Then** that contact moves to the top of my "Recent" list

**Given** I visit the same contact multiple times
**When** their visit count increases
**Then** they appear higher in my "Frequent" list

**Given** the command palette is open
**When** I haven't typed anything yet
**Then** I see my recent contacts as default suggestions

---

### Story 3.9: Save Relationship Paths

As a user,
I want to bookmark discovered connection paths,
So that I can reference important introduction routes later.

**Acceptance Criteria:**

**Given** I am viewing a relationship chain between two entities
**When** I click "Save Path" or bookmark icon
**Then** the path is saved to my bookmarked paths list

**Given** I have saved relationship paths
**When** I access my bookmarks section
**Then** I see all saved paths with the two endpoint entities and date saved

**Given** I am viewing a saved path
**When** I click on it
**Then** the full relationship chain is displayed
**And** I can navigate to any entity in the chain

**Given** a saved path becomes invalid (entity deleted)
**When** I view my bookmarks
**Then** the path is marked as "broken" with option to remove it

---
