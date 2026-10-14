---
epicNumber: 13
title: 'Platform Extensibility (Vision)'
status: 'superseded' # retired 2026-07-06 — 13.1 fully subsumed by shipped Epic 32 (stdio MCP server; residual per-field read-only permissions = small Epic 32 follow-up story). 13.2 folded into Epic 55.2 getEngagementSuggestions (newest spec of the same insight feed; see also Epic 11.2).
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 13: Platform Extensibility (Vision)

External LLM clients can query PersonalFlow's Knowledge Graph through MCP server, and users receive proactive AI-generated relationship insights.

**FRs covered:** FR60, FR61

### Story 13.1: MCP Server Interface

As a user,
I want external LLM clients to query my Knowledge Graph via MCP,
So that I can leverage my relationship data in AI workflows.

**Acceptance Criteria:**

**Given** I enable the MCP server in settings
**When** the server starts
**Then** it listens on a configurable local port
**And** I see the server status (running/stopped) in settings

**Given** the MCP server is running
**When** an external client connects
**Then** it must authenticate using a generated API key
**And** unauthenticated requests are rejected

**Given** a client is authenticated
**When** it sends a query
**Then** it can search contacts, companies, and relationships
**And** responses are returned in MCP-compliant format
**And** query response time is under 2 seconds

**Given** I want to control data access
**When** I configure MCP settings
**Then** I can set granular permissions (read-only, specific entity types)
**And** I can restrict which fields are exposed

**Given** the MCP server receives a query
**When** the query is processed
**Then** an audit log entry is created
**And** I can see query history in settings

**Given** I want to stop external access
**When** I disable the MCP server
**Then** all connections are closed
**And** the API key is invalidated

---

### Story 13.2: Proactive AI Relationship Suggestions

As a user,
I want to receive AI-generated relationship insights proactively,
So that I discover opportunities without having to search.

**Acceptance Criteria:**

**Given** I have contacts in my Knowledge Graph
**When** the AI analyzes my relationships periodically
**Then** insights are generated about my network

**Given** the AI detects neglected relationships
**When** I haven't interacted with a contact in 60+ days
**Then** I see a suggestion "Reconnect with [Name] - last contact 67 days ago"

**Given** the AI detects career changes
**When** a contact's company information is updated
**Then** I see an insight "[Name] may have changed companies"

**Given** the AI finds connection opportunities
**When** two contacts share a company or background
**Then** I see "Did you know? [Name1] and [Name2] both worked at [Company]"

**Given** insights are generated
**When** I view the dashboard or insights panel
**Then** I see a feed of proactive suggestions
**And** each insight has a clear action (view contact, dismiss, snooze)

**Given** I dismiss an insight
**When** the dismissal is recorded
**Then** similar insights are deprioritized
**And** I won't see the same insight again

**Given** I want to control insight frequency
**When** I access settings
**Then** I can adjust how often insights are generated
**And** I can disable specific insight types

---
