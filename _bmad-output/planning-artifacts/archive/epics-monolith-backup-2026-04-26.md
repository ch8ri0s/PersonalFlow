---
stepsCompleted:
  [
    1,
    2,
    3,
    4,
    30,
    'epic24-stories',
    'epic24-validated',
    'epic25-27-graph-intelligence',
    'epic28-posthog-design',
    'epic28-stories',
    'epic28-validated',
    'epic34-37-plugin-architecture',
  ]
workflowType: 'epics'
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md
  - docs/architecture-decisions/plugin-architecture-analysis.md
epic30AddedAt: '2026-03-17'
epic30Summary: 'MCP Server with Plugin Architecture — AI agent access to PersonalFLOW via stdio, 10 tools, 3 prompts, 3 MVP plugins'
epic34AddedAt: '2026-03-29'
epic34Summary: 'Plugin Core Infrastructure & Gmail Plugin Extraction — IPluginContext, IConnectorPlugin, PluginRegistry, ESLint boundary, Gmail as first proof'
epic35AddedAt: '2026-03-29'
epic35Summary: 'LinkedIn Plugin Extraction — Electron-side service + HTTP server isolated as connector plugin'
epic36AddedAt: '2026-03-29'
epic36Summary: 'Apple Contacts Plugin Extraction — DEFERRED to Phase 2, deepest coupling'
epic37AddedAt: '2026-03-29'
epic37Summary: 'Outlook 365 Integration Plugin — new plugin from day one, Microsoft Graph API'
---

# PersonalFlow - Epic Breakdown

## Overview

This document provides the complete epic and story breakdown for PersonalFlow, decomposing the requirements from the PRD, UX Design, and Architecture into implementable stories.

## Requirements Inventory

### Functional Requirements

**MVP (FR1-FR46):**

FR1: Users can create contacts with structured fields (name, title, company, notes) directly in the Knowledge Graph
FR2: Users can edit any field on an existing contact entity
FR3: Users can delete a contact, with all associated relationships, observations, and linked data cascading correctly — full graph propagation guaranteed
FR4: Users can merge two or more duplicate contacts into a single entity, preserving the union of all relationships and observations
FR5: Users can view AI-detected duplicate contacts and decide whether to merge, dismiss, or defer each suggestion
FR6: Users can search for contacts by name, email, company, or any stored observation using text search
FR7: Users can search for contacts using semantic (meaning-based) search across the full Knowledge Graph
FR8: Users can view the complete profile of a contact including all relationships, career history, observations, linked entities, and most recent interaction date
FR9: Users can undo a contact merge operation, restoring the original separate entities
FR10: The system can automatically extract and associate company entities from connected Gmail account data during import
FR11: Users can create and edit company entities with structured fields
FR12: Users can link contacts to companies with typed relationships (e.g., "works_at", "formerly_at")
FR13: Users can view all contacts associated with a given company
FR14: The system can classify companies by inferred attributes (industry, size category) when sufficient data is available
FR15: Users can record a contact's job history across multiple companies as a timeline of positions
FR16: Users can view a contact's career history showing company transitions over time
FR17: Users can add freeform observations (notes, context, meeting notes) to any entity
FR18: Users can view all observations associated with a contact, company, or relationship
FR19: Users can view the date of their most recent interaction with any contact
FR20: Users can traverse the Knowledge Graph to discover multi-degree connections between any two entities
FR21: Users can explore a contact's or company's network to find indirect connections (2nd and 3rd degree)
FR22: Users can view the relationship chain between themselves and any entity
FR23: The system can present graph traversal results showing the path and relationship types between entities
FR24: Users can connect their Gmail account via OAuth to discover contacts from email history
FR25: The system can discover contacts, companies, and relationships from connected Gmail account data
FR26: Users can review and approve contacts discovered through Gmail import before they are added to the graph
FR27: Users can revoke Gmail access at any time, with clear confirmation of what happens to already-imported data
FR28: The system can refresh Gmail import to discover new contacts from recent emails
FR29: The system can extract structured entities (contacts, companies) from email metadata using on-device AI
FR30: The system can compute similarity between entities to enable semantic search and duplicate detection
FR31: The system can detect potential duplicate contacts using similarity analysis
FR32: The system can operate all AI features using bundled on-device models without any network connectivity
FR33: The system can fall back between AI providers based on availability, ensuring AI features degrade gracefully
FR34: All AI-generated suggestions require explicit user confirmation before being applied to the Knowledge Graph
FR35: Users can view exactly where their data is stored (database file path) from within the application
FR36: Users can view encryption status of their data
FR37: Users can manage consent per integration (Gmail, Mac Contacts, LinkedIn, future MCP) independently
FR38: Users can view an audit log showing all data flow events (what synced, where, when) including AI processing operations
FR39: Users can export their complete contact graph in standard formats including vCard and CSV
FR40: Users can use all core features (CRUD, search, graph traversal) without any network connectivity
FR41: The system securely stores all data locally with encryption and manages credentials using the operating system's native secure storage
FR42: Users can view recently created or modified entities
FR43: Users can configure application preferences (language, display settings)
FR44: Users can view and manage connected integrations from a central settings panel
FR45: Users can manage user profile information
FR46: The application can check for, download, and install updates — both automatically and via user-initiated check

**Growth (FR47-FR59):**

FR47: Users can import contacts from Mac Contacts (macOS only) into the Knowledge Graph
FR48: The system can detect changes in imported Mac Contacts (job changes, phone updates, company moves) and surface them to the user
FR49: Users can import contacts from CSV files with intelligent field mapping
FR50: Users can export contacts to CSV with configurable field selection
FR51: Users can view meeting history linked to contacts from calendar data for relationship context
FR52: Users can view a relationship strength score based on interaction frequency and recency
FR53: Users can view a visual timeline of interactions with any contact or company
FR54: Users can view a network visualization showing how contacts and companies are connected
FR55: Users can write back changes to Mac Contacts with explicit consent and conflict resolution (bidirectional sync)
FR56: The system can infer company associations from email body content (Growth AI capability)
FR57: Users can access recently and frequently visited entities for faster navigation
FR58: Users can save or bookmark discovered relationship paths for future reference
FR59: Users can enhance contact and company profiles with publicly accessible LinkedIn profile data

**Vision (FR60-FR64):**

FR60: External LLM clients can query PersonalFlow's Knowledge Graph through an MCP server interface with granular access controls
FR61: Users can receive proactive AI-generated relationship suggestions
FR62: Users can explore an interactive graph visualization showing relationship clusters and hidden connections
FR63: Users can sync contacts bidirectionally with Android devices
FR64: Teams can optionally share relationship graphs with privacy controls

**Cross-Cutting (FR65-FR74):**

FR65: Users can use the application without creating an account or providing personal information
FR66: Users can view graph statistics including entity count, relationship count, and growth indicators
FR67: The system does not collect or transmit usage telemetry unless the user explicitly opts in
FR68: Users can view plain-language descriptions of what data each integration accesses before enabling it
FR69: The system displays confidence indicators alongside AI-generated suggestions where applicable
FR70: The system indicates connectivity status and which features require network access
FR71: The system does not transmit data to advertising networks, behavioral profiling systems, or third parties
FR72: Users can monitor the progress of data import operations including entity count and completion status
FR73: The application guides new users toward connecting Gmail or adding their first contact through a first-run onboarding experience
FR74: Users can create a new entity directly from a search context when no existing match is found

### NonFunctional Requirements

**Performance:**

- NFR-P1: Modal/dialog load time <200ms
- NFR-P2: Text search response <200ms
- NFR-P3: Semantic search response <1s
- NFR-P4: Graph traversal (10K entities) <3s
- NFR-P5: Graph traversal (50K entities) <5s
- NFR-P6: Gmail import (100 contacts) <10 minutes
- NFR-P7: Entity CRUD operations <100ms
- NFR-P8: AI entity extraction <5s per batch
- NFR-P9: AI duplicate detection scan <30s for 1K entities
- NFR-P10: Application cold start <5s to interactive
- NFR-P11: Application warm start <2s to interactive

**Security & Privacy:**

- NFR-S1: All data at rest encrypted using SQLite encryption (AES-256 or equivalent)
- NFR-S2: Encryption keys managed through OS native credential store
- NFR-S3: OAuth tokens stored in OS credential store with scoped permissions
- NFR-S4: No data transmitted unless user explicitly enables integration
- NFR-S5: All IPC communication uses typed, validated API surface
- NFR-S6: Preload script exposes only explicitly defined API methods
- NFR-S7: All user-provided input sanitized before database operations
- NFR-S8: Export files written to user-selected directories only
- NFR-S9: Audit log tamper-resistant — append-only, visible to user
- NFR-S10: Privacy by Design — zero data collection by default

**Data Integrity:**

- NFR-D1: Graph consistency — dependent relationships reflect changes within same operation cycle
- NFR-D2: Cascading delete — all associated data removed atomically
- NFR-D3: Merge atomicity — complete fully or roll back entirely
- NFR-D4: Undo merge integrity — restore both entities with pre-merge relationships
- NFR-D5: Import idempotency — no duplicate entities on re-import
- NFR-D6: WAL mode for crash resilience
- NFR-D7: Duplicate rate <5% across contact base
- NFR-D8: Entity extraction accuracy >90%
- NFR-D9: Duplicate detection precision >85%

**Reliability:**

- NFR-R1: Application crash does not result in data loss
- NFR-R2: Auto-update failure does not prevent application use
- NFR-R3: AI provider failure does not prevent core features
- NFR-R4: Network connectivity loss does not interrupt active work
- NFR-R5: Database file corruption detected and reported
- NFR-R6: Gmail OAuth token expiry handled gracefully

**Scalability:**

- NFR-SC1: Search performance degrades linearly with entity count
- NFR-SC2: Graph traversal algorithms handle dense relationship graphs
- NFR-SC3: Memory usage scales proportionally with loaded data
- NFR-SC4: SQLite database file size <500MB at 50K entities with embeddings

**Accessibility:**

- NFR-A1: Full keyboard navigation — all features accessible without mouse
- NFR-A2: Screen reader compatibility — semantic HTML, ARIA labels
- NFR-A3: Color contrast meets WCAG 2.1 AA (4.5:1 text, 3:1 UI)
- NFR-A4: Focus indicators visible on all interactive elements
- NFR-A5: No information conveyed by color alone

**Integration:**

- NFR-I1: Gmail OAuth flow completes within 30 seconds
- NFR-I2: Gmail import is resumable
- NFR-I3: Mac Contacts import performs pre-import validation
- NFR-I4: All integration errors produce user-readable messages
- NFR-I5: Gmail API calls respect rate limits with automatic backoff
- NFR-I6: MCP server responds to queries within <2s

### Additional Requirements

**From Architecture:**

1. **AI Worker Isolation**: AI services must run in Electron utilityProcess with MessagePort communication (not main thread)
2. **Background Task Scheduling**: SQLite-backed job queue with JobSchedulerService for FR36 (data retention), FR44 (import resume), FR63 (reminders)
3. **Service Dependency Injection**: tsyringe with singleton-by-default for ~50+ services
4. **Mac Contacts Integration**: node-mac-contacts native module with CNContactStore API, authorization states handling
5. **Auto-Updates**: electron-updater v6.7.3 with GitHub Releases provider
6. **Undo/Redo Architecture**: Custom Command Pattern with UndoableCommand interface, persistent for high-stakes operations
7. **Accessibility Testing**: @axe-core/react (dev) + jest-axe (CI) pipeline
8. **Starter Template**: N/A — Brownfield project (v1.0.5)
9. **Transformation Boundary**: snake_case ↔ camelCase transformation happens ONLY at IPC handlers
10. **ServiceErrorFactory**: Centralized error creation with typed ErrorCode enum
11. **IPC Channel Naming**: {domain}:{action} format (e.g., entity:create, macContacts:sync)
12. **Relation Type Registry**: Closed RelationType enum — new types require PR review
13. **Handler Size Limit**: 500-line threshold for splitting handlers by operation type
14. **Job Registry Validation**: All jobs registered with execute() and timeout() methods

**From UX Design:**

1. **Cmd+K Command Palette**: Primary navigation entry point with fuzzy search across contacts, companies, commands
2. **Click-to-Edit Everywhere**: No edit mode toggle, immediate persistence, undo support
3. **Suggestions Inbox**: Staging area for AI-discovered contacts before graph entry
4. **Menu Bar Widget**: Quick lookup without full app launch for meeting prep
5. **Inline Editing with Entity Linking**: Company field edits search existing companies first
6. **Framer Motion Wrapper Components**: AnimatedCard, AnimatedListItem, AnimatedModal, etc.
7. **Design System**: shadcn/ui + Radix UI + Tailwind CSS v4 with cva variants
8. **Color System**: Primary blue, semantic colors, graph-specific node colors
9. **Typography**: System fonts, 1.25 type scale, information density optimization
10. **Reduced Motion Support**: Respect prefers-reduced-motion for all animations
11. **WCAG 2.1 AA Retrofit**: Systematic accessibility audit across 361+ components
12. **Dark Mode**: True dark with CSS variables, system preference detection
13. **Relationship Intelligence Surfacing**: Connection revelation, neglected relationship alerts
14. **Blended Information Display**: User-entered and AI-discovered data unified

### FR Coverage Map

| FR     | Epic            | Description                                                                                      |
| ------ | --------------- | ------------------------------------------------------------------------------------------------ |
| FR1    | Epic 1          | Create contacts with structured fields                                                           |
| FR2    | Epic 1          | Edit contact fields                                                                              |
| FR3    | Epic 1          | Delete contact with cascade                                                                      |
| FR4    | Epic 4          | Merge duplicate contacts                                                                         |
| FR5    | Epic 4          | View AI-detected duplicates                                                                      |
| FR6    | Epic 3          | Text search for contacts                                                                         |
| FR7    | Epic 3          | Semantic search across KG                                                                        |
| FR8    | Epic 1          | View complete contact profile                                                                    |
| FR9    | Epic 4          | Undo contact merge                                                                               |
| FR10   | Epic 5          | Extract companies from Gmail                                                                     |
| FR11   | Epic 1          | Create/edit company entities                                                                     |
| FR12   | Epic 1          | Link contacts to companies                                                                       |
| FR13   | Epic 1          | View contacts by company                                                                         |
| FR14   | Epic 1          | Company classification                                                                           |
| FR15   | Epic 1          | Record job history                                                                               |
| FR16   | Epic 1          | View career history                                                                              |
| FR17   | Epic 1          | Add observations to entities                                                                     |
| FR18   | Epic 1          | View observations                                                                                |
| FR19   | Epic 3          | View last interaction date                                                                       |
| FR20   | Epic 3          | Traverse KG for connections                                                                      |
| FR21   | Epic 3          | Explore multi-degree connections                                                                 |
| FR22   | Epic 3          | View relationship chain                                                                          |
| FR23   | Epic 3          | Graph traversal results                                                                          |
| FR24   | Epic 5          | Gmail OAuth connection                                                                           |
| FR25   | Epic 5          | Discover contacts from Gmail                                                                     |
| FR26   | Epic 5          | Review Gmail suggestions                                                                         |
| FR27   | Epic 5          | Revoke Gmail access                                                                              |
| FR28   | Epic 5          | Refresh Gmail import                                                                             |
| FR29   | Epic 2          | AI entity extraction                                                                             |
| FR30   | Epic 2          | AI similarity computation                                                                        |
| FR31   | Epic 4          | AI duplicate detection                                                                           |
| FR32   | Epic 2          | On-device AI operation                                                                           |
| FR33   | Epic 2          | AI provider fallback                                                                             |
| FR34   | Epic 2          | AI requires user confirmation                                                                    |
| FR35   | Epic 6          | View data storage location                                                                       |
| FR36   | Epic 6          | View encryption status                                                                           |
| FR37   | Epic 6          | Manage consent per integration                                                                   |
| FR38   | Epic 6          | View audit log                                                                                   |
| FR39   | Epic 6          | Export contact graph                                                                             |
| FR40   | Epic 6          | Offline operation                                                                                |
| FR41   | Epic 6          | Secure local storage                                                                             |
| FR42   | Epic 1          | View recent entities                                                                             |
| FR43   | Epic 7          | Configure preferences                                                                            |
| FR44   | Epic 7          | Manage integrations panel                                                                        |
| FR45   | Epic 7          | Manage user profile                                                                              |
| FR46   | Epic 7          | Auto-updates                                                                                     |
| FR47   | Epic 9          | Import Mac Contacts                                                                              |
| FR48   | Epic 9          | Detect Mac Contacts changes                                                                      |
| FR49   | Epic 10         | CSV import                                                                                       |
| FR50   | Epic 10         | CSV export                                                                                       |
| FR51   | Epic 11         | View meeting history                                                                             |
| FR52   | Epic 11         | Relationship strength score                                                                      |
| FR53   | Epic 11         | Interaction timeline                                                                             |
| FR54   | Epic 11         | Network visualization                                                                            |
| FR55   | Epic 9          | Bidirectional Mac Contacts sync                                                                  |
| FR56   | Epic 11         | Company inference from email                                                                     |
| FR57   | Epic 3          | Recent/frequent navigation                                                                       |
| FR58   | Epic 3          | Save relationship paths                                                                          |
| FR59   | Epic 12         | LinkedIn enrichment                                                                              |
| FR60   | Epic 13         | MCP server interface                                                                             |
| FR61   | Epic 13         | Proactive AI suggestions                                                                         |
| FR62   | Epic 14         | Interactive graph visualization                                                                  |
| FR63   | Epic 14         | Android sync                                                                                     |
| FR64   | Epic 14         | Team graph sharing                                                                               |
| FR65   | Epic 6          | No account required                                                                              |
| FR66   | Epic 7          | Graph statistics                                                                                 |
| FR67   | Epic 6, Epic 28 | No telemetry by default (Epic 6: UI toggle + policy; Epic 28: end-to-end PostHog implementation) |
| FR68   | Epic 6          | Integration descriptions                                                                         |
| FR69   | Epic 2          | AI confidence indicators                                                                         |
| FR70   | Epic 7          | Connectivity status                                                                              |
| FR71   | Epic 6          | No third-party transmission                                                                      |
| FR72   | Epic 7          | Import progress monitoring                                                                       |
| FR73   | Epic 8          | First-run onboarding                                                                             |
| FR74   | Epic 1          | Create entity from search                                                                        |
| FR72   | Epic 15         | Unified workflow progress monitoring (extends Epic 7 coverage)                                   |
| FR38   | Epic 15         | Activity Center provides transparent background operation visibility (extends Epic 6 coverage)   |
| FR-WO1 | Epic 15         | View all active background workflows with real-time progress                                     |
| FR-WO2 | Epic 15         | View recently completed and failed workflow activities                                           |
| FR-WO3 | Epic 15         | Cancel an active background workflow                                                             |
| FR-WO4 | Epic 15         | Retry a failed workflow                                                                          |
| FR-WO5 | Epic 15         | Navigate to workflow results via artifact links                                                  |
| FR-WO6 | Epic 15         | Persist workflow activity history to SQLite                                                      |
| FR54   | Epic 16         | Network visualization with Tag nodes (extends Epic 11 coverage)                                  |
| FR62   | Epic 16         | Interactive graph exploration with sidebar controls (extends Epic 14 coverage)                   |
| FR66   | Epic 16         | Graph statistics in sidebar (extends Epic 7 coverage)                                            |
| FR7    | Epic 16         | Semantic search in command palette (extends Epic 3 coverage)                                     |
| FR29   | Epic 23         | Upgraded entity extraction with Gemma 3 1B IT (improves Epic 2 quality)                          |
| FR30   | Epic 23         | Upgraded similarity/dedup reasoning with Gemma 3 1B IT (improves Epic 2 quality)                 |
| FR75   | Epic 29         | Multi-tier LLM provider abstraction (in-app SLM, local Ollama, cloud Claude/OpenAI)              |
| FR76   | Epic 29         | Natural language Knowledge Graph query via LLM-powered query planning                            |
| FR77   | Epic 29         | Privacy-enforced cloud AI with opt-in consent and PII routing middleware                         |
| FR78   | Epic 29         | Cloud AI provider settings UI with API key management and usage tracking                         |

## Identified Gaps (Out of Current Scope)

The following capabilities were identified during persona focus group review as valuable but not currently covered by functional requirements. These should be considered for future PRD updates:

| Gap                             | Persona            | Notes                                                                                    |
| ------------------------------- | ------------------ | ---------------------------------------------------------------------------------------- |
| Calendar Integration            | Sarah (Sales Pro)  | Sync with Google Calendar, view upcoming meetings with contacts. Critical for call prep. |
| Email Templates & Send Tracking | Sarah (Sales Pro)  | Follow-up sequences and open tracking. Consider for Growth tier.                         |
| Data Residency Report           | Alex (Privacy Pro) | Generate report proving all data is local for compliance conversations.                  |
| Deal/Pipeline Tracking          | Jordan (Founder)   | Simple kanban board for tracking fundraising or sales deals per contact.                 |
| CRM-Specific Import Wizards     | Jordan (Founder)   | Beyond CSV - import from HubSpot, Salesforce, etc. Consider for Growth tier.             |

## Epic List

### Epic 1: Core Contact & Company Management

Users can create, view, edit, and delete contacts and companies in the Knowledge Graph with full relationship tracking, career history, observations, and bulk operations.
**FRs covered:** FR1, FR2, FR3, FR8, FR11, FR12, FR13, FR14, FR15, FR16, FR17, FR18, FR42, FR74
**Stories:** 13

### Epic 2: Local AI Infrastructure

The system provides on-device AI capabilities for entity extraction, similarity computation, and intelligent suggestions without data leaving the device.
**FRs covered:** FR29, FR30, FR32, FR33, FR34, FR69

### Epic 3: Search & Discovery

Users can find contacts and companies through text search, semantic search, and graph traversal to discover multi-degree relationships and connections.
**FRs covered:** FR6, FR7, FR19, FR20, FR21, FR22, FR23, FR57, FR58

### Epic 4: Duplicate Detection & Merge

Users can identify, review, and merge duplicate contacts with AI-powered detection and full undo support for merge operations.
**FRs covered:** FR4, FR5, FR9, FR31

### Epic 5: Gmail Integration

Users can connect Gmail via OAuth to discover contacts, companies, and relationships from email history with full control over imports.
**FRs covered:** FR10, FR24, FR25, FR26, FR27, FR28

### Epic 6: Privacy, Security & Data Sovereignty

Users have full visibility and control over their data with secure local storage, granular consent management, audit logging, and data export.
**FRs covered:** FR35, FR36, FR37, FR38, FR39, FR40, FR41, FR65, FR67, FR68, FR71

### Epic 7: Settings, Preferences & Updates

Users can configure application preferences, manage integrations, view system statistics, and receive automatic updates.
**FRs covered:** FR43, FR44, FR45, FR46, FR66, FR70, FR72

### Epic 8: Onboarding & First-Run Experience

New users are guided through connecting Gmail or adding their first contact to experience immediate value from the Knowledge Graph.
**FRs covered:** FR73

### Epic 9: Mac Contacts Sync (Growth)

Users can import contacts from Mac Contacts, detect changes, and optionally write changes back with conflict resolution for bidirectional sync.
**FRs covered:** FR47, FR48, FR55

### Epic 10: CSV Import/Export (Growth)

Users can import contacts from CSV files with intelligent field mapping and export contacts to CSV with configurable field selection.
**FRs covered:** FR49, FR50

### Epic 11: Relationship Intelligence (Growth)

Users can view relationship strength scores, interaction timelines, meeting history, and network visualizations to understand relationship health.
**FRs covered:** FR51, FR52, FR53, FR54, FR56

### Epic 12: LinkedIn Enrichment (Growth)

Users can enhance contact and company profiles with publicly accessible LinkedIn profile data for richer, more complete records.
**FRs covered:** FR59

### Epic 13: Platform Extensibility (Vision)

External LLM clients can query PersonalFlow's Knowledge Graph through MCP server, and users receive proactive AI-generated relationship insights.
**FRs covered:** FR60, FR61

### Epic 14: Advanced Visualization & Cross-Platform (Vision)

Users can explore interactive graph visualizations showing relationship clusters, sync contacts with Android devices, and optionally share graphs with teams.
**FRs covered:** FR62, FR63, FR64

### Epic 15: Activity Center — Unified Workflow Visibility

Users can see all active and recent background operations in one place, with real-time progress, stage indicators, error details, and the ability to cancel or retry — eliminating the "what is running right now?" blindness.
**FRs covered:** FR-WO1, FR-WO2, FR-WO3, FR-WO4, FR-WO5, FR-WO6 (extends FR72, FR38)
**Stories:** 3

### Epic 16: UX Graph Experience & Enhanced Command Palette

Users can explore a rich knowledge graph with Contact, Company, and Tag nodes, control graph filters from a dedicated sidebar, and use an enhanced command palette with semantic search and quick contact creation.
**FRs covered:** FR54, FR62, FR66, FR7 (extends Epic 3, Epic 7, Epic 11, Epic 14 coverage)
**Stories:** 4

### Epics 19-22: Network Effect Track

These epics are defined in the companion document `_bmad-output/planning-artifacts/archive/epics-network-effect.md`.

- **Epic 19:** Network Identity & Registration
- **Epic 20:** Contact Discovery
- **Epic 21:** N+2 Introductions & Permissions
- **Epic 22:** Introduction Inbox & Network Management

### Epic 23: Upgrade Local LLM — Gemma 3 1B IT

Replace the underperforming flan-t5-base text generation model with Gemma 3 1B IT to achieve the PRD's AI accuracy targets (>90% entity extraction, >85% dedup precision) while maintaining local-first privacy guarantees.
**FRs covered:** FR29, FR30, FR32, FR33 (improves existing Epic 2 capabilities)
**Stories:** 4

### Epic 24: Premium Feature Licensing

Define the premium feature entitlement model, enforcement points, and packaging rules so open-core and paid capabilities can coexist without implementation drift.

### Epic 25: Expressive Graph Queries

Add richer query composition for graph exploration so users can express deeper relationship questions without dropping to raw technical constructs.

### Epic 26: Instant Graph Navigation

Reduce navigation latency and interaction friction in graph exploration so users can move through the graph fluidly during discovery workflows.

### Epic 27: Smart Graph Visualization

Improve visual graph rendering and contextual signal density so relationship structure becomes easier to interpret at a glance.

### Epic 28: PostHog Telemetry Integration

Users who opt in to anonymous usage analytics via the Privacy Settings toggle get their consent honored end-to-end — PostHog initializes when enabled, shuts down when disabled, and the frontend can instrument feature usage through a working analytics pipeline. No data leaves the device unless the user has explicitly opted in. Telemetry is OFF by default.

**Architecture:** TelemetryService (consent authority) → PostHogService (dumb pipe provider). Single consent source via Setting entity. PostHog SDK lazy-loaded only on opt-in. Frontend never touches PostHog directly — events flow through IPC `analytics:*` channels.

**FRs covered:** FR67 (end-to-end implementation), NFR-S4, NFR-S10
**Depends on:** Epic 6 (Stories 6.10, 6.11 — telemetry toggle UI and no-third-party guarantees already implemented)

### Epic 29: Multi-Tier LLM Provider Abstraction (Growth)

Evolve PersonalFLOW's AI infrastructure from a 2-tier fallback (Transformers.js → Ollama) to a 3-tier system adding cloud LLM support (Claude, OpenAI) via the Vercel AI SDK. The primary feature enabled is natural language Knowledge Graph queries. Embeddings remain on the existing Transformers.js pipeline — only text generation is multi-tiered. Cloud AI is opt-in with privacy middleware enforcing PII routing rules.

**Architecture:** Vercel AI SDK v6 `createProviderRegistry` + `wrapLanguageModel` privacy middleware. Additive alongside existing `AIProviderManager`. Embeddings untouched.

**FRs covered:** FR75, FR76, FR77, FR78
**Depends on:** Epic 2 (AI infrastructure), Epic 6 (SecureConfigService for API key storage), Epic 7 (Settings UI patterns)
**Stories:** 5

### Epic 32: MCP Server — AI Agent Access to PersonalFLOW

AI agents can query and update the user's PersonalFLOW contact graph via a standalone MCP server with curated tools, prompts, and plugin-style internal modularity.

### Epic 34: Connector Runtime Foundation and Gmail Extraction

Gmail integration is the first extraction target for the connector-runtime architecture and establishes the governance boundaries for future connectors.

### Epic 35: LinkedIn Connector Extraction

LinkedIn validates host-owned route contribution and OAuth orchestration on top of the connector runtime.

### Epic 36: Apple Contacts Connector Extraction _(Deferred)_

Apple Contacts remains deferred until the narrow connector capability model is proven by Gmail and LinkedIn.

### Epic 37: Outlook 365 Integration Connector

Outlook is the first net-new connector intended to be built directly against the governed connector runtime.

### Epic 38: AI Chat — Conversational Knowledge Graph Assistant

This epic is defined in the companion document `_bmad-output/planning-artifacts/archive/epics-ai-chat.md`.

**User Outcome:** Users can rapidly capture contact encounters via natural language in the right sidebar chat, review a preview card, and confirm changes into the Knowledge Graph.

### Numbering Notes

- Epics 17-18 are currently unassigned.
- Epics 30-31 are currently unassigned.
- Epic 33 is currently unassigned.
- Architecture remediation uses a separate supplemental track in `_bmad-output/planning-artifacts/archive/architecture-remediation-epics.md` and does not reuse the main product epic number series.

---

## Epic 1: Core Contact & Company Management

Users can create, view, edit, and delete contacts and companies in the Knowledge Graph with full relationship tracking, career history, and observations.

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

## Epic 2: Local AI Infrastructure

The system provides on-device AI capabilities for entity extraction, similarity computation, and intelligent suggestions without data leaving the device.

### Story 2.1: Initialize AI UtilityProcess

As a user,
I want AI processing to run in an isolated process,
So that AI operations don't block the main application and crashes don't affect my work.

**Acceptance Criteria:**

**Given** the application starts
**When** initialization completes
**Then** an Electron utilityProcess is spawned for AI operations
**And** a MessagePort connection is established for communication
**And** a health check confirms the AI process is responsive

**Given** the AI process crashes
**When** the main process detects the crash
**Then** the AI process is automatically restarted with exponential backoff
**And** a maximum of 3 restart attempts are made
**And** pending AI requests are rejected with an appropriate error

**Given** the AI process is unresponsive for more than 5 seconds
**When** a health check fails
**Then** a warning is logged
**And** the system falls back to main thread processing if available

---

### Story 2.2: Entity Extraction from Text

As a user,
I want the system to extract contacts and companies from text,
So that I can automatically populate my Knowledge Graph from unstructured data.

**Acceptance Criteria:**

**Given** text containing names, companies, or email addresses
**When** the AI extraction service processes the text
**Then** structured entities are returned with extracted fields (name, company, email)
**And** extraction runs entirely on-device using Flan-T5 model
**And** no data is transmitted to external services

**Given** text with multiple entities
**When** extraction completes
**Then** each entity is returned as a separate suggestion
**And** entities include confidence scores

**Given** the AI process is busy or unavailable
**When** extraction is requested
**Then** the request is queued (max 50 items)
**And** the user sees a "Processing..." indicator

---

### Story 2.3: Compute Entity Similarity Embeddings

As a user,
I want entities to have vector embeddings computed,
So that semantic search and duplicate detection can work accurately.

**Acceptance Criteria:**

**Given** a new entity is created or modified
**When** the embedding service processes the entity
**Then** a 384-dimensional vector embedding is generated using MiniLM model
**And** the embedding is stored in the SQLite database as a BLOB
**And** the entity is marked with embedding_status = 'complete'

**Given** multiple entities need embeddings
**When** the embedding queue is processed
**Then** entities are processed in batches for efficiency
**And** processing happens in the background without blocking UI

**Given** an entity's key fields (name, company, notes) are updated
**When** the update is saved
**Then** the embedding is regenerated to reflect the new content

---

### Story 2.4: AI Provider Fallback Chain

As a user,
I want AI features to work even if my preferred provider is unavailable,
So that I have reliable AI capabilities.

**Acceptance Criteria:**

**Given** AI processing is requested
**When** the primary provider (Ollama) is available
**Then** the request is processed by Ollama

**Given** the primary provider (Ollama) is unavailable
**When** AI processing is requested
**Then** the system automatically falls back to Transformers.js
**And** the fallback is logged for debugging
**And** the user is not interrupted or notified (silent fallback)

**Given** all AI providers are unavailable
**When** AI processing is requested
**Then** core features (CRUD, manual search) continue to work
**And** AI-dependent features show "AI unavailable" status
**And** the system retries provider availability periodically

---

### Story 2.5: Display AI Confidence Indicators

As a user,
I want to see confidence levels for AI-generated suggestions,
So that I can make informed decisions about accepting them.

**Acceptance Criteria:**

**Given** the AI generates a suggestion (entity extraction, duplicate match)
**When** the suggestion is displayed to the user
**Then** a confidence indicator is shown (High/Medium/Low or percentage)
**And** the indicator uses appropriate visual styling (green/yellow/red)

**Given** a suggestion has low confidence (< 60%)
**When** displaying the suggestion
**Then** the UI emphasizes that review is recommended
**And** the suggestion is visually distinguished from high-confidence items

**Given** multiple suggestions are displayed
**When** the user views the list
**Then** suggestions are sorted by confidence (highest first) by default

---

### Story 2.6: Require Human Confirmation for AI Actions

As a user,
I want all AI suggestions to require my explicit approval,
So that I maintain control over what enters my Knowledge Graph.

**Acceptance Criteria:**

**Given** the AI extracts entities from imported data
**When** extraction completes
**Then** entities appear in the Suggestions Inbox, not the main contact list
**And** no changes are made to the Knowledge Graph without my action

**Given** I am viewing an AI suggestion
**When** I click "Approve" or "Accept"
**Then** the suggestion is applied to the Knowledge Graph
**And** an audit log entry is created with timestamp and action type

**Given** I am viewing an AI suggestion
**When** I click "Dismiss" or "Reject"
**Then** the suggestion is removed from the inbox
**And** it is not applied to the Knowledge Graph
**And** an audit log entry records the dismissal

**Given** I want to review suggestions later
**When** I click "Defer" or simply leave the suggestion
**Then** it remains in the Suggestions Inbox for future review

---

## Epic 3: Search & Discovery

Users can find contacts and companies through text search, semantic search, and graph traversal to discover multi-degree relationships and connections.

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

## Epic 4: Duplicate Detection & Merge

Users can identify, review, and merge duplicate contacts with AI-powered detection and full undo support for merge operations.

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

## Epic 5: Gmail Integration

Users can connect Gmail via OAuth to discover contacts, companies, and relationships from email history with full control over imports.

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

## Epic 6: Privacy, Security & Data Sovereignty

Users have full visibility and control over their data with secure local storage, granular consent management, audit logging, and data export.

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

## Epic 7: Settings, Preferences & Updates

Users can configure application preferences, manage integrations, view system statistics, and receive automatic updates.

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

## Epic 8: Onboarding & First-Run Experience

New users are guided through connecting Gmail or adding their first contact to experience immediate value from the Knowledge Graph.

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

## Epic 9: Mac Contacts Sync (Growth)

Users can import contacts from Mac Contacts, detect changes, and optionally write changes back with conflict resolution for bidirectional sync.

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

## Epic 10: CSV Import/Export (Growth)

Users can import contacts from CSV files with intelligent field mapping and export contacts to CSV with configurable field selection.

### Story 10.1: Import Contacts from CSV

As a user,
I want to import contacts from a CSV file,
So that I can migrate from other CRMs or spreadsheets.

**Acceptance Criteria:**

**Given** I am in the import section
**When** I select "Import from CSV"
**Then** I can drag-and-drop or browse to select a CSV file

**Given** I select a CSV file
**When** the file is parsed
**Then** I see a field mapping interface
**And** columns are auto-matched to PersonalFlow fields where possible
**And** I can manually adjust mappings

**Given** I am mapping CSV columns
**When** I view the mapping interface
**Then** I see a preview of the first few rows with my mappings applied
**And** I can see which fields will be imported

**Given** I confirm the field mapping
**When** I click "Import"
**Then** contacts are created from the CSV data
**And** I see progress ("Importing 500 contacts...")
**And** company relationships are created where company column exists

**Given** the CSV contains duplicate emails
**When** import processes
**Then** duplicates are flagged for review
**And** I can choose to skip, merge, or create anyway

**Given** import completes
**When** I see the summary
**Then** I see counts: imported, skipped, duplicates found
**And** any errors are listed with row numbers

**Given** a CSV row has invalid data
**When** that row is processed
**Then** the row is skipped with an error logged
**And** other valid rows continue to import

---

### Story 10.2: Export Contacts to CSV

As a user,
I want to export my contacts to CSV,
So that I can use my data in spreadsheets or other tools.

**Acceptance Criteria:**

**Given** I am in the export section
**When** I select "Export to CSV"
**Then** I see a field selection interface

**Given** I am selecting fields for export
**When** I view available fields
**Then** I see all contact fields (name, email, phone, company, title, notes, etc.)
**And** I can check/uncheck fields to include

**Given** I want to export all fields
**When** I click "Select All"
**Then** all fields are selected for export

**Given** I have selected fields
**When** I click "Export"
**Then** I choose a save location
**And** the CSV is generated with selected fields as columns

**Given** I want to export only some contacts
**When** I am on the export screen
**Then** I can choose: All Contacts, Current Filter, or Selected Contacts

**Given** contacts have multiple emails or phones
**When** export generates
**Then** multiple values are handled appropriately (e.g., semicolon-separated or multiple columns)

**Given** export completes
**When** I open the CSV
**Then** the file has proper headers matching field names
**And** data is properly escaped and formatted

---

## Epic 11: Relationship Intelligence (Growth)

Users can view relationship strength scores, interaction timelines, meeting history, and network visualizations to understand relationship health.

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

### Story 11.4: Network Visualization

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

## Epic 12: LinkedIn Enrichment (Growth)

Users can enhance contact and company profiles with publicly accessible LinkedIn profile data for richer, more complete records.

### Story 12.1: LinkedIn Authentication via Embedded Browser

As a user,
I want to log into LinkedIn via an embedded browser,
So that my session can be used to fetch profile data.

**Acceptance Criteria:**

**Given** I am in the integrations settings
**When** I click "Connect LinkedIn"
**Then** an embedded browser window opens to LinkedIn login page

**Given** the embedded browser is open
**When** I enter my LinkedIn credentials and log in
**Then** the session token/cookies are captured securely
**And** they are stored in the OS keychain (not plain text)

**Given** I successfully authenticate
**When** the login completes
**Then** LinkedIn shows as connected in integrations
**And** I see my LinkedIn profile name/email as confirmation

**Given** my LinkedIn session expires
**When** I try to use enrichment
**Then** I am prompted to re-authenticate
**And** the embedded browser opens for fresh login

**Given** I want to disconnect LinkedIn
**When** I click "Disconnect"
**Then** the stored session token is deleted from keychain
**And** LinkedIn shows as disconnected

---

### Story 12.2: Enrich Contact with LinkedIn Data

As a user,
I want to fetch LinkedIn profile data for a contact,
So that I have richer information without manual data entry.

**Acceptance Criteria:**

**Given** LinkedIn is connected and I am viewing a contact
**When** I click "Enrich from LinkedIn"
**Then** I can search for their LinkedIn profile or enter a profile URL

**Given** I search for a contact on LinkedIn
**When** results are displayed
**Then** I see matching profiles with name, headline, and photo
**And** I can select the correct profile

**Given** I select a LinkedIn profile
**When** enrichment runs
**Then** the embedded browser scrapes public profile data
**And** data includes: headline, current company, job title, profile photo, summary

**Given** enrichment completes
**When** data is fetched
**Then** I see a preview of what will be added/updated
**And** I can approve or reject each field

**Given** I approve enrichment data
**When** the data is applied
**Then** the contact is updated with LinkedIn information
**And** the LinkedIn profile URL is stored for future reference

**Given** I am about to use LinkedIn enrichment for the first time
**When** the feature is accessed
**Then** I see a consent dialog explaining that embedded browser scraping may violate LinkedIn ToS
**And** I must acknowledge the legal risk before proceeding
**And** this acknowledgment is stored to avoid repeat prompts
**And** an audit log entry is created

**Given** the LinkedIn profile is private or not found
**When** enrichment is attempted
**Then** I see a clear message explaining limited data availability

---

### Story 12.3: Throttling and Rate Limiting for LinkedIn

As a user,
I want LinkedIn requests to be throttled,
So that my account doesn't get flagged or banned.

**Acceptance Criteria:**

**Given** I request LinkedIn enrichment
**When** the request is processed
**Then** a minimum delay of 30 seconds is enforced between requests

**Given** I try to enrich multiple contacts
**When** requests are queued
**Then** they are processed sequentially with throttling delays
**And** I see a queue status ("3 enrichments pending...")

**Given** I have made many LinkedIn requests recently
**When** I try another enrichment
**Then** additional delays are added (exponential backoff)
**And** I see a message about rate limiting for account safety

**Given** the daily limit is reached (configurable, default 20/day)
**When** I try to enrich another contact
**Then** I see "Daily limit reached. Try again tomorrow."
**And** the request is not sent

**Given** I am in settings
**When** I view LinkedIn enrichment settings
**Then** I can see and adjust throttling parameters
**And** I see usage stats (requests today, this week)

**Given** LinkedIn returns an error suggesting rate limiting
**When** the error is detected
**Then** all pending requests are paused
**And** I see a warning about potential account restrictions
**And** requests resume after a longer cooldown period (e.g., 1 hour)

---

## Epic 13: Platform Extensibility (Vision)

External LLM clients can query PersonalFlow's Knowledge Graph through MCP server, and users receive proactive AI-generated relationship insights.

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

## Epic 14: Advanced Visualization & Cross-Platform (Vision)

Users can explore interactive graph visualizations showing relationship clusters, sync contacts with Android devices, and optionally share graphs with teams.

### Story 14.1: Interactive Graph Exploration

As a user,
I want to explore an interactive graph visualization with advanced features,
So that I can discover relationship clusters and hidden connections.

**Acceptance Criteria:**

**Given** I navigate to the Graph Explorer view
**When** the view loads
**Then** I see an interactive graph with physics-based layout
**And** nodes can be dragged and repositioned

**Given** the graph is displayed
**When** I view the visualization
**Then** relationship clusters are visually apparent through automatic grouping
**And** different relationship types have distinct edge styles/colors

**Given** I want to find hidden connections
**When** I select two contacts
**Then** I can request "Find paths between" them
**And** all connection paths are highlighted

**Given** I explore the graph
**When** I hover over a node
**Then** I see a tooltip with key information
**And** connected nodes are highlighted

**Given** the graph has many nodes
**When** I want to focus on a subset
**Then** I can filter by company, relationship type, or relationship strength
**And** unrelated nodes fade or hide

**Given** I find an interesting view
**When** I want to save it
**Then** I can save the current layout/filter as a "saved view"
**And** I can return to saved views later

**Given** I want to share a graph view
**When** I export the visualization
**Then** I can export as an image (PNG) or interactive HTML

---

### Story 14.2: Android Contacts Sync

As a user,
I want to sync my contacts with Android devices,
So that I can access my relationship data on mobile.

**Acceptance Criteria:**

**Given** I want to sync with Android
**When** I access the sync settings
**Then** I see an option to set up Android sync

**Given** I set up Android sync
**When** configuration begins
**Then** I can choose sync method (local network, cloud relay)
**And** I see clear explanation of privacy implications for each

**Given** I choose local network sync
**When** both devices are on the same network
**Then** contacts can sync directly between devices
**And** no data goes through external servers

**Given** I choose cloud relay sync
**When** setting up
**Then** I understand data will pass through a relay server (encrypted)
**And** I must explicitly consent to this

**Given** sync is configured
**When** changes are made on either device
**Then** changes sync bidirectionally
**And** conflicts are resolved using last-modified-wins or user choice

**Given** I sync with Android
**When** sync completes
**Then** I see a summary of synced contacts
**And** any conflicts or errors are reported

---

### Story 14.3: Team Graph Sharing

As a user,
I want to optionally share parts of my relationship graph with team members,
So that we can collaborate on relationship intelligence.

**Acceptance Criteria:**

**Given** I want to share relationship data
**When** I access sharing settings
**Then** I see team sharing is OFF by default
**And** I understand this requires creating/joining a team

**Given** I create a team
**When** the team is set up
**Then** I can invite members via email or link
**And** I am the team owner with full control

**Given** I am a team owner
**When** I configure sharing
**Then** I can choose what to share: all contacts, specific tags, or specific contacts
**And** I can set permissions: view-only or suggest edits

**Given** I share contacts with a team
**When** team members view them
**Then** they see shared contacts in a "Team" section
**And** they cannot modify without permission

**Given** a team member has suggest-edit permission
**When** they suggest a change
**Then** the change appears as a suggestion for my approval
**And** I can accept or reject the suggestion

**Given** I want to revoke sharing
**When** I remove a contact from sharing or leave a team
**Then** the shared data is immediately removed from team members' views
**And** an audit log entry is created

**Given** privacy is paramount
**When** sharing is enabled
**Then** I see clear indicators of what's shared
**And** I can audit all team access at any time

---

## Epic 15: Activity Center — Unified Workflow Visibility

Users can see all active and recent background operations in one place, with real-time progress, stage indicators, error details, and the ability to cancel or retry — eliminating the "what is running right now?" blindness.

### Story 15.1: Activity Registry & First Integration

As a PersonalFlow user,
I want background workflow progress tracked in a central registry with IPC access,
So that the system can report what is running, what completed, and what failed — starting with Gmail scan as proof of the pipeline.

**Acceptance Criteria:**

**Given** the application starts fresh
**When** the database migrations run
**Then** a `workflow_activities` table is created with columns: id, workflow_type, status, title, current_stage, total_stages, completed_stages, progress_percent, items_total, items_processed, started_at, completed_at, estimated_remaining_seconds, error_message, retry_count, context (JSON), created_at, updated_at
**And** indexes exist on (status, started_at DESC) and (workflow_type, status)

**Given** the ActivityRegistryService is initialized
**When** a workflow calls `registerActivity()` with workflow_type, title, and status
**Then** an activity record is created in the in-memory Map AND persisted to SQLite
**And** all registered listeners are notified with an `ActivityProgressEvent`

**Given** an active activity exists
**When** the workflow calls `updateActivity()` with progress data
**Then** the in-memory Map is updated immediately
**And** SQLite is updated ONLY on state transitions (status change, stage change) — NOT on every progress tick
**And** IPC progress events are throttled to max 1 per second per activity

**Given** an active activity exists
**When** the workflow calls `completeActivity()` or `failActivity()` or `cancelActivity()`
**Then** the activity status is updated in both in-memory Map and SQLite
**And** `completed_at` timestamp is set
**And** all listeners are notified

**Given** the application restarts after a crash
**When** ActivityRegistryService initializes
**Then** any activities with `status = 'running'` and `started_at` older than 5 minutes are automatically transitioned to `status = 'failed'` with `error_message = 'Interrupted by application restart'`

**Given** a renderer process calls `activity:list` via IPC
**When** the handler processes the request
**Then** it returns `{ active: WorkflowActivity[], recent: WorkflowActivity[] }` where active = running/pending activities and recent = last 10 completed/failed/cancelled activities

**Given** a renderer process calls `activity:cancel` with an activity ID
**When** the handler processes the request
**Then** the activity is marked as cancelled in the registry

**Given** `activityRegistryService` is added to the `Services` interface
**When** existing service code or tests reference the Services interface
**Then** the field is typed as `ActivityRegistryService | null` and all existing tests pass without modification

**Given** GmailScanService starts a scan
**When** `startScan()` is called
**Then** it registers an activity via `this.activityRegistryService?.registerActivity()` (optional chaining)
**And** progress updates are forwarded to the registry via optional chaining
**And** scan completion, cancellation, and errors are reported to the registry
**And** all existing GmailScanService tests pass without the registry injected (null-safe)

**Given** the migration file
**When** it is executed
**Then** it uses `import type Database from 'better-sqlite3-multiple-ciphers'` and synchronous `db.exec()` pattern
**And** a migration test verifies table creation and rollback

---

### Story 15.2: Activity Center UI

As a PersonalFlow user,
I want to see active and recent background workflows in the sidebar with real-time progress and stage indicators,
So that I always know what PersonalFlow is doing without navigating away from my current page.

**Acceptance Criteria:**

**Given** the user has the sidebar expanded
**When** one or more background workflows are active
**Then** an "Activity" section appears at the bottom of the sidebar, above the user dropdown
**And** it is visible without scrolling when the sidebar has standard navigation items
**And** it shows up to 3 activity cards (active first, then most recent)

**Given** the user has the sidebar expanded
**When** no workflows are active and no recent activities exist
**Then** the Activity section is hidden entirely (no empty state message)

**Given** an active workflow (e.g., Gmail scan)
**When** it is displayed as an ActivityCard
**Then** it shows: a spinning status icon, the workflow title, stage indicators as filled/empty/spinning circles (e.g., `● Scanning → ○ Extract → ○ Suggest`), items counter (e.g., "342/1,500"), estimated time remaining (e.g., "~2 min left"), and a Cancel button

**Given** a completed workflow
**When** it is displayed as an ActivityCard
**Then** it shows: a checkmark status icon, the workflow title, completion timestamp (e.g., "10:23 AM"), and a results summary (e.g., "47 contacts created")

**Given** a failed workflow
**When** it is displayed as an ActivityCard
**Then** it shows: an error status icon (red), the workflow title, the error message, and a Retry button

**Given** a workflow that produced navigable results (e.g., suggestions created)
**When** the user views the completed ActivityCard
**Then** an artifact link is displayed (e.g., "Created 47 suggestions → View") that navigates to the relevant page (e.g., `/suggestions`)

**Given** more than 3 activities exist (active + recent)
**When** the Activity section renders
**Then** a "View all activity" link appears at the bottom of the section

**Given** the user has the sidebar collapsed
**When** one or more background workflows are active
**Then** an Activity icon (from lucide-react) appears in the collapsed sidebar with a badge dot indicating active workflows

**Given** the `useActivityCenter` hook is mounted
**When** `activity:progress` IPC events arrive rapidly
**Then** the hook debounces updates to prevent excessive re-renders
**And** the UI updates at most once per second per activity

**Given** the `useActivityCenter` hook mounts
**When** initial data is needed
**Then** it fetches via `activity:list` IPC on mount
**And** subscribes to `activity:progress` events for real-time updates
**And** transforms snake_case backend data to camelCase frontend format

**Given** the Activity section renders
**When** a screen reader user navigates to it
**Then** the section has `aria-label="Background activity"`
**And** progress updates are announced via `aria-live="polite"` region
**And** all interactive elements (Cancel, Retry, View links) are keyboard accessible with visible focus indicators
**And** stage indicators use both icon shape (filled/empty circle) AND color — not color alone

**Given** the application language is set to French
**When** the Activity section renders
**Then** all labels, status text, and time estimates use `activity.*` translation keys from `fr.json`

---

### Story 15.3: Complete Workflow Coverage & Notification Tiers

As a PersonalFlow user,
I want all background workflows visible in the Activity Center with appropriate notification behavior,
So that I have complete visibility into every background operation — not just Gmail scan — and I'm notified at the right level of urgency for each.

**Acceptance Criteria:**

**Given** the DataSourceScanOrchestrator starts a scan
**When** `executeScan()` is called
**Then** it registers an activity via `activityRegistryService?.registerActivity()` with `workflow_type: 'data_source_scan'`
**And** progress updates are forwarded to the registry on stage transitions
**And** scan completion and errors are reported to the registry
**And** notification tier is **toast** (user-initiated operation)

**Given** the BulkImportService starts an import
**When** `bulkImport()` is called
**Then** it registers an activity with `workflow_type: 'bulk_import'`
**And** progress updates per batch are forwarded to the registry
**And** completion and errors are reported
**And** notification tier is **toast** (user-initiated operation)

**Given** the DeduplicationOrchestrator starts a dedup scan
**When** the orchestrator emits stage events
**Then** stage transitions are forwarded to the ActivityRegistry
**And** the activity is registered with `workflow_type: 'deduplication'`
**And** notification tier is **toast** (user-initiated operation)

**Given** the EmbeddingQueue processes items
**When** the first item is enqueued in an idle queue
**Then** an activity is registered with `workflow_type: 'embedding_generation'`
**And** batch-complete events update the registry with items_processed / items_total
**And** when the queue drains, the activity is completed
**And** notification tier is **silent** (background operation — sidebar badge only, no toast)

**Given** the ContactSuggestionPipeline starts processing
**When** `processDiscoveredContacts()` is called
**Then** an activity is registered with `workflow_type: 'suggestion_pipeline'`
**And** progress per batch is forwarded to the registry
**And** completion reports the number of suggestions created
**And** notification tier is **silent** (background operation — sidebar badge only, no toast)

**Given** a workflow fails with an error
**When** the user views the failed ActivityCard
**Then** the notification tier is **persistent** (red indicator in sidebar, stays until dismissed or retried) regardless of the workflow's normal tier
**And** a Retry button is available that re-invokes the workflow's start method

**Given** each workflow integration
**When** `activityRegistryService` is null (not initialized)
**Then** all registry calls are skipped via optional chaining (`?.`)
**And** the workflow executes identically to its behavior before this epic
**And** all existing tests for each workflow service pass without modification

**Given** all workflow integrations are complete
**When** the user triggers multiple workflows simultaneously (e.g., Gmail scan + embedding generation)
**Then** the Activity Center displays all active workflows with independent progress tracking
**And** each workflow's notification tier is respected independently

---

## Epic 16: UX Graph Experience & Enhanced Command Palette

Users can explore a rich knowledge graph with Contact, Company, and Tag nodes, control graph filters from a dedicated sidebar, and use an enhanced command palette with semantic search and quick contact creation.

### Story 16.1: Graph Data Model — Tags & Employment Visualization

As a PersonalFlow user,
I want the knowledge graph to display contacts, companies, and tags with current/past employment links,
So that I can visually explore my professional network and tag-based groupings.

**Acceptance Criteria:**

**Given** the graph loads in showAll mode
**When** data is fetched
**Then** Contact, Company, AND Tag entities are all loaded and rendered as nodes
**And** each type has its designated color (Contact=#3b82f6, Company=#10b981, Tag=#ec4899)

**Given** a contact has a `works_at` relation with `is_current=true`
**When** the graph renders
**Then** the edge is displayed as a solid line between the contact and company nodes

**Given** a contact has a `works_at` relation with `is_current=false`
**When** the graph renders
**Then** the edge is displayed as a dashed/dimmed line indicating past employment

**Given** a contact has `tagged_with` relations to Tag entities
**When** the graph renders
**Then** edges connect the contact node to the Tag node(s) with the tag's color

**Given** the user selects a tag (via sidebar tag filter)
**When** the graph re-renders
**Then** only entities connected to that tag via `tagged_with` are shown
**And** only `tagged_with` edges are visible (all employment and other edges hidden)
**And** the tag node itself is visible in the center

**Given** the user deselects all tags
**When** the graph re-renders
**Then** the full graph is restored with all entity types and edge types visible

**Given** the `GraphFilterPanel` relation type list
**When** it renders
**Then** the tag relation is listed as `tagged_with` (not `has_tag`)

### Story 16.2: Toolbar Parity Between Classic and Graph Modes

As a PersonalFlow user,
I want the toolbar to look and behave identically in both Classic and Graph modes,
So that I can access search, AI assistant, and sidebar controls regardless of which mode I'm in.

**Acceptance Criteria:**

**Given** the user is in Graph mode
**When** the toolbar renders
**Then** the Command Palette trigger button (Search icon + "Search or create..." + Cmd+K) is visible in the center zone

**Given** the user is in Graph mode
**When** they press Cmd+K
**Then** the Command Palette opens (not the graph search overlay)

**Given** the user is in Graph mode
**When** the toolbar renders
**Then** the AI Assistant toggle button (Brain icon) is visible in the right zone

**Given** the user is in Graph mode
**When** they click the Command Palette trigger
**Then** the `CommandPalette` component opens with full search functionality

**Given** the sidebar is collapsed in Graph mode
**When** the toolbar renders
**Then** the sidebar open button (Menu icon) is visible in the left zone

### Story 16.3: Graph Mode Sidebar with Stats & Controls

As a PersonalFlow user,
I want a collapsible sidebar in Graph mode showing graph statistics and filter controls,
So that I can see at a glance how many nodes and links exist and quickly adjust graph filters.

**Acceptance Criteria:**

**Given** the user enters Graph mode
**When** the layout renders
**Then** a sidebar appears on the left with the PersonalFlow logo header, matching the Classic sidebar's visual style (bg-sidebar, same widths)

**Given** the sidebar is expanded (w-64)
**When** it renders
**Then** it displays: node count, edge count, entity type breakdown (Contact/Company/Tag counts with colored dots), degree selector (1/2/3 buttons), relation type toggles, and tag filter chips

**Given** the sidebar is collapsed (w-16)
**When** it renders
**Then** it displays: the logo and compact stat numbers (node count, edge count)

**Given** the user clicks the collapse/expand toggle
**When** the sidebar transitions
**Then** the state persists in localStorage (same key as Classic sidebar)

**Given** the user changes the degree selector in the sidebar
**When** a degree button is clicked
**Then** `uiStore.graphMode.degrees` is updated
**And** the graph re-renders with the new degree

**Given** the user toggles a relation type in the sidebar
**When** a relation chip is clicked
**Then** `uiStore.graphMode.selectedRelations` is updated
**And** the graph filters accordingly

**Given** the user clicks a tag chip in the sidebar
**When** the tag filter activates
**Then** `uiStore.graphMode.selectedTags` is updated
**And** the graph shows only tagged entities with `tagged_with` edges (per Story 16.1 AC#5)

**Given** graph data loads or changes
**When** the `KnowledgeGraphView` renders
**Then** graph stats (nodeCount, edgeCount, entityTypeCounts, availableTags) are pushed to `uiStore.graphMode.graphStats`

### Story 16.4: Enhanced Command Palette — Unified Search, Slash Commands & Recent Activity

As a PersonalFlow user,
I want a command palette that searches contacts and companies, supports slash commands for quick actions, and shows recent activity,
So that I can find, create, and navigate to anything in my CRM from a single keyboard-driven interface.

**Acceptance Criteria:**

**Opening & Focus**

**Given** I am anywhere in the application
**When** I press Ctrl+K (or Cmd+K on Mac) or click the toolbar search trigger
**Then** the command palette opens with a translucent backdrop (bg-black/20, backdrop-blur)
**And** the search input is immediately focused with a visible blinking cursor and no focus ring/border (clean, borderless input)
**And** the placeholder reads "Search contacts, companies or type / for commands..."

**Default View (Empty Input)**

**Given** the command palette is open and the input is empty
**When** the palette renders its default state
**Then** it shows two sections:

1. **Commands** — a curated list of command examples: `/create contact` (Plus icon, "New" badge), `/create company` (Plus icon, "New" badge), `/recent` (Clock icon, "View" badge), `/activity` (Activity icon, "View" badge)
2. **Recent Updates** — the 2 most recently created or modified entities (contact or company), each showing an activity icon, entity name, action summary (e.g., "Updated contact details"), and relative timestamp (e.g., "6h ago")

**Given** the user hovers over any item (command, search result, or recent entry)
**When** the mouse enters the item
**Then** the item is visually highlighted (hover background)
**And** all items are clickable — clicking executes the item's action

**Unified Search (Contacts + Companies)**

**Given** the user types a query (1+ characters, not starting with `/`)
**When** results are returned from fullText search
**Then** matching contacts are shown under a "Contacts" header with avatar, name, company, and role
**And** matching companies are shown under a "Companies" header with icon, name, and industry
**And** results are keyboard-navigable with arrow keys; Enter navigates to the selected entity

**Given** the user types a query with 3+ characters
**When** fullText search returns zero results
**Then** a semantic search is automatically triggered via `window.kg.search.semantic()` for both Contact and Company entity types
**And** results are displayed under a "Similar matches" header

**Given** both fullText and semantic search return zero results
**When** the empty state renders
**Then** it shows "No results for '{query}'"
**And** quick-create actions: "Create new contact" (UserPlus icon) and "Create new company" (Building2 icon)

**Quick Create from Search**

**Given** the user clicks "Create new contact" from the no-results state
**When** the action executes
**Then** the palette closes and the ContactModal opens pre-populated: if query contains `@` → email field; if query contains a space → first name + last name; otherwise → first name

**Given** the user clicks "Create new company" from the no-results state
**When** the action executes
**Then** the palette closes and the CompanyModal opens pre-populated with the query as the company name

**Slash Commands (/ prefix)**

**Given** the command palette is open
**When** the user types `/`
**Then** a "Commands" section appears listing all available commands filtered to match:
| Command | Icon | Badge | Action |
|---------|------|-------|--------|
| `/create contact` | Plus | New | Opens ContactModal |
| `/create company` | Plus | New | Opens CompanyModal |
| `/recent` | Clock | View | Shows recent entity updates |
| `/activity` | Activity | View | Shows recent user activity feed |

**Given** the user types `/cre`
**When** the filtered commands render
**Then** only commands matching the partial input are shown (e.g., `/create contact`, `/create company`)
**And** the first matching command is auto-highlighted for Enter selection

**Given** the user selects `/create contact`
**When** the command executes
**Then** the palette closes and the ContactModal opens (not navigation to /contacts page)

**Given** the user selects `/create company`
**When** the command executes
**Then** the palette closes and the CompanyModal opens

**Keyboard & Dismissal**

**Given** the command palette is open
**When** the user presses Escape or clicks outside the palette
**Then** the palette closes without any action

**Given** the user navigates results with arrow keys
**When** they press Enter on a highlighted item
**Then** the corresponding action executes (navigate to entity, run command, or trigger create)

**Implementation Notes:**

- Migrate command prefix from `>` to `/` in `useCommandPaletteLogic.ts` (update `isCommandMode` check and `COMMANDS` array)
- Extend fullText search to include `Company` entity type alongside `Contact`
- Add `/recent` and `/activity` as new command entries — `/recent` reuses the existing recent entries logic; `/activity` queries recently modified entities via `window.kg.invoke('kg:search:fullText', { ... })` sorted by `updated_at`
- Default view (empty input): show command examples + 2 most recent updates (limit the existing `recentEntries` to 2)
- Ensure `autoFocus` on the input element with `caret-color` visible for blinking cursor; remove focus ring/border (`focus:ring-0 focus:outline-none border-none`)
- All items must have hover styles (`hover:bg-accent` or similar) and be fully clickable
- Update i18n keys under `commandPalette.commands.*` namespace
- Update placeholder i18n key to reflect "type / for commands" wording

---

## Epic 23: Upgrade Local LLM — Gemma 3 1B IT

Replace the underperforming Xenova/flan-t5-base text generation model with onnx-community/gemma-3-1b-it-ONNX to meet PRD accuracy targets for entity extraction and duplicate detection while maintaining full local-first privacy.

### Story 23.1: Swap Model References and Pipeline Type

As a developer,
I want to replace all flan-t5-base references with Gemma 3 1B IT and update the pipeline type,
So that the application uses the higher-quality model for all text generation tasks.

**Acceptance Criteria:**

**Given** the AI configuration files reference flan-t5-base
**When** the model swap is applied
**Then** all references point to `onnx-community/gemma-3-1b-it-ONNX`
**And** the pipeline type is `text-generation` (not `text2text-generation`)
**And** the dtype is `q4` (not `q8`)
**And** `npm run typecheck` passes with zero errors

**Given** the TransformersService generates text
**When** `generateText()` is called
**Then** the input is wrapped in chat message format `[{role: "user", content: prompt}]`
**And** the output is correctly extracted from the chat completion response
**And** the response content is returned as a string

**Given** the AI worker handles extraction and inference requests
**When** `handleExtraction()` or `handleInference()` is called
**Then** prompts are wrapped in chat message format before pipeline invocation
**And** output parsing extracts text from the chat-style response

**Tasks:**

- [ ] 1.1: Update `src/config/ai.config.ts` — change model name (3 occurrences), parameters, dtype
- [ ] 1.2: Update `src/services/kg/TransformersService.ts` — change pipeline type in `generateText()`, wrap input in chat format, update output parsing, update default config
- [ ] 1.3: Update `src/electron/ai-worker/index.ts` — change `getTextPipeline()` type and model, update `handleExtraction()` and `handleInference()` to use chat format
- [ ] 1.4: Update `src/services/ai/TransformersProvider.ts` — update model references and comments
- [ ] 1.5: Update `src/electron/initialization/intelligence-services.ts` — change textModel config
- [ ] 1.6: Update `src/electron/handlers/migrated/aiHandlers.ts` — update hardcoded model info

---

### Story 23.2: Optimize Prompts for Gemma Chat Format

As a developer,
I want to optimize the extraction and dedup prompt templates for Gemma's instruction-following capabilities,
So that the model produces consistently correct JSON output and accurate reasoning.

**Acceptance Criteria:**

**Given** the prompt templates reference Flan-T5 capabilities
**When** the prompts are updated for Gemma
**Then** the header comments reference Gemma 3 1B IT
**And** the `truncateText()` max length is increased from 1500 to 8000 characters (leveraging Gemma's 32K context window)
**And** the prompts produce valid JSON entity extraction output when tested

**Given** the entity extraction prompt is used with Gemma
**When** processing email signature text like "Sarah Chen, VP Engineering at TechCorp, sarah@techcorp.com"
**Then** the model returns a valid JSON array with at least one Contact entity including name, title, company, and email
**And** the model also identifies the Company entity (TechCorp)

**Given** the dedup analysis prompt is used with Gemma
**When** comparing "John Smith, CEO at Acme Corp" vs "J. Smith, Chief Executive at Acme Corporation"
**Then** the model correctly identifies them as likely duplicates
**And** provides reasoning for the match

**Tasks:**

- [ ] 2.1: Update `src/services/kg/intelligence/extraction/prompts.ts` — update comments, increase truncation limit
- [ ] 2.2: Test entity extraction prompt with Gemma against benchmark cases (email signatures, LinkedIn bios, general text)
- [ ] 2.3: Test dedup prompt with Gemma against known duplicate/non-duplicate pairs
- [ ] 2.4: Adjust prompt wording if needed based on test results

---

### Story 23.3: Update Model Cache for Development and Production

As a developer,
I want the Gemma 3 1B IT model cached locally for development and the production download path updated,
So that development works offline and production users get the new model on first AI use.

**Acceptance Criteria:**

**Given** a developer clones the repository
**When** they run the application in development mode
**Then** the Gemma 3 1B IT model loads from the local `models/` cache
**And** no network download is required for text generation

**Given** a production user launches PersonalFLOW for the first time
**When** they trigger an AI feature (entity extraction, dedup)
**Then** the model is downloaded to `userData/models` on first use
**And** subsequent uses load from cache without download
**And** the old flan-t5-base model files are not downloaded

**Given** the development model cache is updated
**When** checking the `models/` directory
**Then** flan-t5-base files are removed
**And** Gemma 3 1B IT (q4) files are present
**And** all-MiniLM-L6-v2 files are unchanged

**Tasks:**

- [ ] 3.1: Download `onnx-community/gemma-3-1b-it-ONNX` with q4 dtype into `models/` directory
- [ ] 3.2: Remove old flan-t5-base files from `models/` cache
- [ ] 3.3: Verify `all-MiniLM-L6-v2` embedding model files are untouched
- [ ] 3.4: Test development mode loads model from local cache without network
- [ ] 3.5: Verify production path (`userData/models`) works with lazy download

---

### Story 23.4: Update Tests and Verify End-to-End

As a developer,
I want all unit tests updated for the new model and pipeline type, and end-to-end AI quality verified,
So that the test suite passes and the AI accuracy targets from the PRD are met.

**Acceptance Criteria:**

**Given** the TransformersService tests mock the pipeline
**When** tests run
**Then** mocks use `text-generation` pipeline type (not `text2text-generation`)
**And** mock output format matches chat completion response structure
**And** all TransformersService tests pass

**Given** the AI worker tests mock the pipeline
**When** tests run
**Then** mocks use `text-generation` pipeline type
**And** all AI worker tests pass

**Given** the full test suite runs
**When** `npm run test:unit` executes
**Then** all tests pass (zero failures)
**And** `npm run typecheck` passes
**And** `npm run lint` passes

**Given** a manual benchmark is run with the new model
**When** entity extraction is tested with representative CRM text
**Then** extraction accuracy meets >90% target (NFR-D8)
**And** duplicate detection precision meets >85% target (NFR-D9)
**And** inference time is <5s per batch on development hardware (NFR-P8)

**Tasks:**

- [ ] 4.1: Update `tests/unit/services/kg/TransformersService.test.ts` — change mock pipeline type, model name, output format
- [ ] 4.2: Update `tests/unit/services/ai/ai-worker.test.ts` — change mock pipeline type, output format
- [ ] 4.3: Run `npm run typecheck` and fix any type errors
- [ ] 4.4: Run `npm run lint` and fix any lint errors
- [ ] 4.5: Run `npm run test:unit` and fix any test failures
- [ ] 4.6: Run manual benchmark script to verify entity extraction quality
- [ ] 4.7: Run manual benchmark script to verify dedup reasoning quality

---

## Epic 24: Premium Feature Licensing

Enable users to purchase and activate a premium license to unlock advanced integrations (Apple Contacts sync, LinkedIn enrichment, Gmail full sync, external LLM). License verification is fully offline via Ed25519 signature — no phone-home, no device lock, coherent with the privacy-first product promise. Payment-provider-agnostic (Polar.sh preferred). One-time purchase in the $29-39 range.

### Functional Requirements

```
FR75: Users can import a license file (.lic) or paste a license key in Settings to unlock premium features
FR76: Users can view their license status (free/premium, entitled features, activation date) in Settings
FR77: The system verifies license files offline using Ed25519 signature verification against a bundled public key
FR78: The license key payload contains a list of feature entitlements enabling per-feature gating
FR79: The system stores the validated license locally via SecureConfigService (encrypted at rest)
FR80: Users see locked premium features as visible but disabled with a per-feature styled overlay showing feature-specific marketing copy and linking to purchase/activation
FR81: Users can navigate to the purchase page via shell.openExternal, with email pre-fill from profile if available
FR82: The system gates Apple Contacts sync, LinkedIn enrichment, Gmail full sync, and Ollama/external LLM behind license entitlement checks
FR83: No device fingerprinting or online activation required — license is personal and trust-based
FR84: The system checks a bundled revoked_keys.json during verification to reject revoked licenses
FR85: Users can replace an existing license with a new one (upgrade path) — new key replaces old
FR86: License state changes broadcast via IPC event, triggering immediate UI re-render across all gated components without app restart
FR87: The .lic file uses a PEM-like format with BEGIN/END PERSONALFLOW LICENSE delimiters containing an EdDSA JWT (signed with Ed25519 via the jose library)
FR88: Premium is priced as a one-time purchase in the $29-39 range (exact price determined at launch)
FR89: Locked connectors can perform read-only count/preview checks to display data-aware PremiumGate copy (e.g., "You have 472 Apple contacts — import them in one click")
FR90: The signing server is a separate infrastructure component (Cloudflare Worker / Vercel Edge Function) that receives payment provider webhooks, signs JWTs with the Ed25519 private key, and delivers .lic files via transactional email — tracked as a separate spec
```

### Non-Functional Requirements

```
NFR-L1: License verification must complete in <50ms (local crypto operation only)
NFR-L2: The licensing system must be payment-provider-agnostic (key signing happens on a separate serverless function, app only verifies EdDSA JWTs)
NFR-L3: Ed25519 public key ships with the app; private key exists only on the signing server
NFR-L4: Feature entitlements in the key payload must be extensible without app updates
NFR-L5: Premium feature gating must not degrade free-tier performance
NFR-L6: Revocation list must be updatable via app releases without requiring online checks
```

### Additional Requirements

```
- Follow existing connector/plugin architecture for premium connector gating
- Use SecureConfigService for encrypted license storage
- Follow factory-pattern IPC handlers for new license channels
- All license UI strings must use i18n (en.json + fr.json)
- PremiumGate component needs per-feature i18n keys with unique marketing descriptions
- License state managed via React context, fed by IPC event license:status-changed
- File picker dialog filtered to .lic files with paste fallback for raw key string
- Clear error messages (i18n) for: wrong file type, corrupt file, invalid signature, revoked key
- Purchase URL supports email pre-fill query param from user profile
- Signing server (out of app scope) sends .lic file via transactional email, separate from payment provider receipt
- Apple Contacts connector exposes a read-only count method usable by free users
- PremiumGate component receives connector-specific preview data (count, sample names)
- Version field in license payload supports future major-version gating (not enforced in v1)
- .lic file format: PEM-like with BEGIN/END PERSONALFLOW LICENSE delimiters
- Revoked_keys.json bundled in app, updated with each release
- License key replacement: new key replaces old, no stacking
- License payload is a standard EdDSA JWT (jose library, Ed25519) — inspectable by users for transparency
- Signing server spec tracked separately — see _bmad-output/planning-artifacts/signing-server-spec.md
- Test keypair fixtures in tests/fixtures/license/ for CI/CD
- LicenseService uses dependency injection for revocation list path
- Launch price: $29 (attraction pricing, adjustable based on conversion data)
```

### FR Coverage Map

```
FR75: Epic 24 — License file import and key paste in Settings
FR76: Epic 24 — License status display with entitled features
FR77: Epic 24 — Offline Ed25519 signature verification
FR78: Epic 24 — Feature entitlements in key payload
FR79: Epic 24 — Encrypted local license storage
FR80: Epic 24 — Per-feature PremiumGate overlay with marketing copy
FR81: Epic 24 — Purchase link via shell.openExternal with email pre-fill
FR82: Epic 24 — Gate premium connectors behind entitlement checks
FR83: Epic 24 — Trust-based personal key, no device lock
FR84: Epic 24 — Bundled revocation list checked on verification
FR85: Epic 24 — License replacement (upgrade path)
FR86: Epic 24 — Reactive license state broadcast via IPC
FR87: Epic 24 — PEM-like .lic file format definition
FR88: Epic 24 — Pricing strategy ($29-39 one-time)
FR89: Epic 24 — Data-aware PremiumGate with connector preview counts
FR90: Separate spec — Signing server infrastructure (out of app scope)
```

### Dependencies

- **Builds on:** Epic 6 (SecureConfigService), Epic 7 (Settings infrastructure), Epic 9 (Apple Contacts — will be gated)
- **Enables future:** Network identity epic (keypair generation), Android Contacts sync, team sharing, new pricing tiers via entitlements, major version gating
- **Standalone:** Yes — delivers complete licensing without requiring future epics

### Story 24.1: License Types, Verification Service & IPC Handlers

As a developer,
I want a license verification backend that validates Ed25519-signed license files offline,
So that premium features can be securely gated without any network dependency.

**Acceptance Criteria:**

**Given** a valid `.lic` file with `BEGIN/END PERSONALFLOW LICENSE` delimiters
**When** the LicenseService parses it
**Then** it extracts the base64url payload and signature
**And** decodes the payload to a `LicensePayload` containing `id`, `email`, `name`, `features`, `issued_at`, `version`

**Given** a `.lic` file with a valid Ed25519 signature
**When** the LicenseService verifies it against the bundled public key
**Then** verification succeeds in <50ms
**And** the license payload is returned with the entitled features list

**Given** a `.lic` file with a tampered payload or forged signature
**When** the LicenseService verifies it
**Then** verification fails with a clear error code (`INVALID_SIGNATURE`)

**Given** a valid license whose `id` appears in the bundled `revoked_keys.json`
**When** the LicenseService verifies it
**Then** verification fails with error code `REVOKED`

**Given** a successfully verified license
**When** the LicenseService stores it
**Then** the license payload is encrypted and persisted via SecureConfigService
**And** can be retrieved on subsequent app launches without re-verification

**Given** the LicenseService is initialized
**When** `isFeatureUnlocked(feature)` is called
**Then** it returns `true` if the stored license contains that feature in its entitlements list
**And** returns `false` if no license is stored or the feature is not entitled

**Given** the LicenseService is constructed
**When** a revocationListPath is provided
**Then** it loads the revocation list from that path
**And** in production, defaults to the bundled `revoked_keys.json`
**And** in tests, uses `tests/fixtures/license/test-revoked-keys.json`

**Given** the IPC handlers are registered
**When** the renderer calls `license:verify`, `license:status`, or `license:remove`
**Then** each channel validates input via Zod schema and delegates to LicenseService
**And** follows the factory-pattern handler convention

**Tasks:**

- [ ] 1.1: Create `src/types/license.ts` — `LicensePayload`, `PremiumFeature` enum, `LicenseStatus`, `LicenseError` types
- [ ] 1.2: Create `src/config/license.config.ts` — bundled Ed25519 public key, purchase URL, feature definitions
- [ ] 1.3: Create `src/assets/revoked_keys.json` — empty array initially
- [ ] 1.4: Create `src/services/kg/LicenseService.ts` — parse .lic format, verify Ed25519 signature, check revocation, store/retrieve via SecureConfigService, `isFeatureUnlocked()` API
- [ ] 1.5: Create `src/electron/handlers/migrated/licenseHandlers.ts` — IPC handlers with Zod validation
- [ ] 1.6: Register handlers in `registerHandlers.ts`
- [ ] 1.7: Add LicenseService to `serviceManager.ts`
- [ ] 1.8: Write unit tests for LicenseService (valid key, invalid sig, revoked key, missing key, feature check)
- [ ] 1.9: Write unit tests for IPC handlers
- [ ] 1.10: Generate Ed25519 test keypair and store in `tests/fixtures/license/` (test-private.pem, test-public.pem)
- [ ] 1.11: Create test .lic fixture files (test-valid.lic, test-expired.lic, test-revoked.lic) using test keypair
- [ ] 1.12: Create `scripts/generate-test-license.ts` helper for generating arbitrary test licenses
- [ ] 1.13: LicenseService constructor accepts revocationListPath parameter (dependency injection) for testability

---

### Story 24.2: License Settings Panel

As a user,
I want a License panel in Settings where I can import my license file and view my license status,
So that I can activate and manage my premium features in one place.

**Acceptance Criteria:**

**Given** the user navigates to Settings
**When** the Settings panel loads
**Then** a "License" tab is visible in the navigation alongside existing panels

**Given** the user has no license activated
**When** they open the License panel
**Then** they see a "Free" status indicator
**And** a list of premium features available with brief descriptions
**And** an "Import license file" button
**And** a "Paste license key" text input as fallback
**And** a "Purchase Premium" link

**Given** the user clicks "Import license file"
**When** the file picker dialog opens
**Then** it filters for `.lic` files only
**And** accepting a valid file triggers verification and displays success with entitled features
**And** accepting an invalid file displays a clear i18n error message (wrong format, invalid signature, or revoked)

**Given** the user pastes a raw license key string
**When** they submit it
**Then** the system wraps it in the PEM-like format and verifies it
**And** displays success or a clear i18n error message

**Given** the user has an active premium license
**When** they open the License panel
**Then** they see "Premium" status with activation date
**And** a list of entitled features with checkmarks
**And** the email associated with the license
**And** an option to replace the license with a new one

**Given** the user has an active license and imports a new one
**When** the new license is verified successfully
**Then** the old license is replaced
**And** the UI updates immediately to reflect the new entitlements

**Given** any license UI text
**When** rendered
**Then** all strings use i18n translation keys (`useTranslation()`)
**And** translations exist in both `en.json` and `fr.json`

**Tasks:**

- [ ] 2.1: Create `src/renderer/src/components/settings/panels/LicensePanel.tsx` — full panel with import, paste, status display
- [ ] 2.2: Add License tab to Settings navigation
- [ ] 2.3: Add preload/IPC bridge methods for `license:verify`, `license:status`, `license:remove`
- [ ] 2.4: Add i18n keys to `en.json` and `fr.json` (`settings.license.*`)
- [ ] 2.5: Write unit tests for LicensePanel (free state, premium state, import flow, paste flow, error states, replace flow)
- [ ] 2.6: Ensure `DialogDescription` and accessibility checklist compliance

---

### Story 24.3: PremiumGate Component & Feature Gating Hook

As a user,
I want to see what premium features are available with a clear path to unlock them,
So that I understand the value of upgrading and can do so frictionlessly.

**Acceptance Criteria:**

**Given** a premium feature is rendered in the UI
**When** the user does not have a valid license with that feature's entitlement
**Then** a `<PremiumGate>` overlay is displayed over the feature area
**And** the overlay shows a feature-specific marketing description (i18n)
**And** a "Purchase Premium" button that opens the purchase URL via `shell.openExternal`
**And** an "I have a license" link that navigates to Settings > License panel

**Given** the purchase URL is opened
**When** the user's profile has an email set
**Then** the email is appended as a query parameter to pre-fill the checkout

**Given** a `<PremiumGate>` overlay is rendered
**When** inspected for accessibility
**Then** it has appropriate `aria-label` describing the locked state
**And** both CTA buttons are keyboard-focusable
**And** the overlay does not trap focus away from the rest of the page

**Given** a React component calls `useLicense('apple_contacts')`
**When** no valid license is stored
**Then** `isUnlocked` returns `false`

**Given** a React component calls `useLicense('apple_contacts')`
**When** a valid license with `apple_contacts` entitlement is stored
**Then** `isUnlocked` returns `true`

**Given** the user activates a license in Settings
**When** the `license:status-changed` IPC event is broadcast
**Then** all components using `useLicense()` re-render immediately
**And** `<PremiumGate>` overlays unmount for newly-entitled features
**And** no app restart is required

**Given** the `<PremiumGate>` component
**When** rendered for different features
**Then** each instance shows unique marketing copy from i18n keys (`premium.gate.apple_contacts`, `premium.gate.linkedin`, etc.)

**Tasks:**

- [ ] 3.1: Create `src/renderer/src/hooks/useLicense.ts` — hook that returns `{ isUnlocked, licenseStatus }` for a given feature, subscribes to `license:status-changed` IPC event
- [ ] 3.2: Create `src/renderer/src/contexts/LicenseContext.tsx` — React context providing license state, updated via IPC listener
- [ ] 3.3: Create `src/renderer/src/components/common/PremiumGate.tsx` — overlay component with per-feature copy, purchase CTA, and license link
- [ ] 3.4: Add `license:status-changed` IPC event emission in LicenseService after any license change
- [ ] 3.5: Add i18n keys for per-feature marketing copy in `en.json` and `fr.json` (`premium.gate.*`)
- [ ] 3.6: Write unit tests for `useLicense` hook (unlocked, locked, state change reactivity)
- [ ] 3.7: Write unit tests for `PremiumGate` (render per feature, accessibility, CTA links)

---

### Story 24.4: Gate Existing Premium Features

As a user,
I want premium integrations to be visibly locked until I activate my license,
So that I understand what's available and the free experience remains clean and unbroken.

**Acceptance Criteria:**

**Given** the user has no premium license
**When** they navigate to the Apple Contacts sync panel
**Then** the `<PremiumGate>` overlay is displayed with Apple Contacts-specific copy
**And** the underlying sync controls are not interactive

**Given** the user has no premium license
**When** they navigate to LinkedIn enrichment settings
**Then** the `<PremiumGate>` overlay is displayed with LinkedIn-specific copy

**Given** the user has no premium license
**When** they navigate to Gmail full contact sync settings
**Then** the `<PremiumGate>` overlay is displayed with Gmail full sync-specific copy
**And** Gmail basic suggestions remain functional and ungated

**Given** the user has no premium license
**When** the external LLM / Ollama configuration is rendered
**Then** the `<PremiumGate>` overlay is displayed with external LLM-specific copy
**And** the bundled Flan-T5 local AI continues to work normally

**Given** the ConnectorRegistry initializes at startup
**When** no premium license is present
**Then** premium connectors (Apple Contacts, LinkedIn, Gmail full) are registered but marked as gated
**And** free connectors continue to function normally
**And** gated connectors do not execute sync operations

**Given** the user activates a premium license with all entitlements
**When** the license state changes
**Then** all `<PremiumGate>` overlays unmount immediately
**And** all premium connectors become fully operational
**And** no app restart is required

**Given** the free tier features (CRM, local AI, search, dedup, Gmail suggestions, CSV)
**When** the licensing system is active
**Then** free features perform identically to an unlicensed app
**And** no degradation in speed, functionality, or UX (NFR-L5)

**Tasks:**

- [ ] 4.1: Wrap `AppleContactsSyncPanel.tsx` with `useLicense('apple_contacts')` + `<PremiumGate>` fallback
- [ ] 4.2: Wrap LinkedIn enrichment panel with `useLicense('linkedin')` + `<PremiumGate>` fallback
- [ ] 4.3: Wrap Gmail full sync panel with `useLicense('gmail_full')` + `<PremiumGate>` fallback, ensuring basic suggestions remain ungated
- [ ] 4.4: Wrap external LLM / Ollama configuration with `useLicense('external_llm')` + `<PremiumGate>` fallback
- [ ] 4.5: Update `connectorInit.ts` to check license status before allowing premium connector sync operations
- [ ] 4.6: Write unit tests for each gated panel covering: locked state renders PremiumGate, unlocked state renders original panel unchanged, premium users' sync functionality works exactly as before, free features (Gmail suggestions) completely unaffected
- [ ] 4.7: Write integration test verifying free features are unaffected by licensing system
- [ ] 4.8: Write smoke test verifying licensing gate adds zero overhead to the free-tier path (NFR-L5)

---

### Story 24.5: Data-Aware Premium Previews

As a user,
I want to see how many contacts I could import from locked integrations,
So that I understand the concrete value of upgrading before I purchase.

**Acceptance Criteria:**

**Given** the user is on macOS with Apple Contacts containing contacts
**When** the Apple Contacts `<PremiumGate>` overlay renders
**Then** it displays "You have N Apple contacts — import them in one click" (i18n, with count interpolation)
**And** the count is fetched via a read-only connector method that does not import any data

**Given** the user has not granted macOS Contacts permission
**When** the Apple Contacts `<PremiumGate>` renders
**Then** it shows generic marketing copy without a count
**And** does not prompt for permission (permission is requested only after unlock)

**Given** the user is not on macOS
**When** the Apple Contacts `<PremiumGate>` renders
**Then** it shows "Available on macOS" instead of a contact count

**Given** the read-only count check for Apple Contacts
**When** it executes
**Then** it completes in <500ms
**And** it does not write to the Knowledge Graph
**And** it does not trigger any sync or import operations

**Given** the Gmail connector in locked state
**When** the Gmail full sync `<PremiumGate>` renders
**Then** if Gmail is already connected (basic suggestions active), it shows "Discover all contacts from your email history"
**And** if Gmail is not connected, it shows generic marketing copy

**Given** the LinkedIn connector in locked state
**When** the LinkedIn `<PremiumGate>` renders
**Then** it shows feature-specific marketing copy (no preview count — LinkedIn data requires active enrichment)

**Given** any connector preview count check
**When** it fails or times out
**Then** the `<PremiumGate>` gracefully falls back to generic marketing copy
**And** no error is shown to the user

**Tasks:**

- [ ] 5.1: Add `getContactCount()` read-only method to `AppleContactsConnector` — returns count without importing
- [ ] 5.2: Add IPC handler `macContacts:getCount` for the read-only count
- [ ] 5.3: Update `<PremiumGate>` to accept optional `previewData` prop (count, platform availability)
- [ ] 5.4: Create `usePremiumPreview('apple_contacts')` hook that fetches preview data for a locked connector
- [ ] 5.5: Add i18n keys with interpolation for data-aware copy (`premium.gate.apple_contacts_count: "You have {{count}} Apple contacts — import them in one click"`)
- [ ] 5.6: Wire Apple Contacts PremiumGate to use preview data with graceful fallback
- [ ] 5.7: Write unit tests for `getContactCount()` (returns count, no side effects)
- [ ] 5.8: Write unit tests for `PremiumGate` with preview data (count shown, fallback on error, platform check)

---

## Epic 25: Expressive Graph Queries

Developers can write graph traversal queries using a fluent, composable DSL with `.toSQL()` and `.explain()` transparency, replacing hand-crafted recursive CTEs. Includes performance baseline.

**Architecture:** Layered Hybrid (ADR-001) — CTEBuilder (L1) → GraphQuery (L2) → GraphRecipes (L3)

**FRs:** FR1-FR8, FR12, FR13 | **NFRs:** NFR1-NFR4

**Context:** PersonalFLOW's KG operations use hand-written recursive CTEs spread across 4 files (~450 lines). An assessment of swapping SQLite for Kuzu graph DB found it not viable (deprecated npm package, no encryption, no FTS/vector). This epic builds better abstractions over SQLite instead.

**Elicitation findings applied:**

1. Pre-mortem: DSL must expose `.toSQL()` and `.explain()` for debugging transparency
2. War Room: Profiling embedded as Story 25.1 (not a standalone epic)
3. ADR-001: Layered Hybrid architecture chosen over SQL-Transparent and Graph-Semantic alternatives

**Target files for refactoring:**

- `src/services/kg/search/helpers/DegreeConnectionHelper.ts` (291 lines)
- `src/services/kg/relationship/helpers/NetworkCTEQueryBuilder.ts` (182 lines)
- `src/services/kg/relationship/helpers/EntityNetworkQueryBuilder.ts` (133 lines)
- `src/services/kg/relationship/RelationshipNetworkService.ts` (570 lines)

### Story 25.1: Performance Baseline & Benchmark Suite

As a **developer**,
I want a benchmark test suite that measures P50/P95 timing for the top 10 graph queries against a 10K-entity fixture,
So that I have data-driven evidence of current bottlenecks before refactoring.

**Acceptance Criteria:**

**Given** a test database seeded with 10,000 entities and 50,000 relations
**When** I run `npm run test:benchmark`
**Then** P50 and P95 execution times are reported for: degree-1/2/3 counts, degree-2/3 connections with pagination, entity network (depth 1-3), network graph (depth 1-3), and path finding
**And** EXPLAIN QUERY PLAN output is captured for each query
**And** results are saved to a JSON fixture for comparison after refactoring

**Tasks:**

- [ ] 1.1: Create benchmark test fixture with seed script for 10K entities + 50K relations
- [ ] 1.2: Write benchmark harness that runs each graph query 100 times and computes P50/P95
- [ ] 1.3: Add EXPLAIN QUERY PLAN capture for each query
- [ ] 1.4: Save baseline results to `tests/benchmarks/graph-baseline.json`
- [ ] 1.5: Add `npm run test:benchmark` script to package.json

### Story 25.2: CTEBuilder — Recursive CTE Building Blocks

As a **developer**,
I want a `CTEBuilder` class that generates type-safe recursive CTE SQL fragments with direction, depth, and cycle detection support,
So that I can compose graph queries from reusable building blocks instead of writing raw SQL.

**Acceptance Criteria:**

**Given** a CTEBuilder instance
**When** I call `.recursive('network').base(entityId).traverse({ direction: 'both' }).maxDepth(3).cycleDetection('json_array').build()`
**Then** it generates SQL identical to the current `NetworkCTEQueryBuilder.buildNetworkCTEQuery()` output
**And** `.toSQL()` returns the raw SQL string for debugging
**And** `.explain()` returns the EXPLAIN QUERY PLAN output
**And** all three directions (incoming, outgoing, both) produce correct SQL
**And** the generated SQL passes the benchmark suite from Story 25.1 with no regression (±5%)

**Tasks:**

- [ ] 2.1: Create `src/services/kg/graph/CTEBuilder.ts` with fluent API
- [ ] 2.2: Implement base case generation (entity_id, depth 0, optional path tracking)
- [ ] 2.3: Implement recursive case for outgoing, incoming, and bidirectional directions
- [ ] 2.4: Implement cycle detection via `json_array` path tracking
- [ ] 2.5: Add `.toSQL()` and `.explain(db)` methods
- [ ] 2.6: Write unit tests comparing output to `NetworkCTEQueryBuilder` for all directions
- [ ] 2.7: Run benchmark suite to verify no regression

### Story 25.3: GraphQuery — Fluent Graph Traversal API

As a **developer**,
I want a `GraphQuery` fluent API that builds on `CTEBuilder` to express graph traversals with filtering, pagination, and path tracking,
So that I can write degree-2/3 queries in 3 lines instead of 70.

**Acceptance Criteria:**

**Given** a GraphQuery instance
**When** I call `GraphQuery.from(entityId).traverse({ direction: 'both', maxDepth: 3 }).filterRelations(['works_at']).filterEntityTypes(['Contact']).paginate(20, 0).build()`
**Then** it generates SQL equivalent to the current `DegreeConnectionHelper` and `EntityNetworkQueryBuilder` outputs
**And** `.atExactDepth(2)` generates a query returning only 2nd-degree connections (excluding depth 0 and 1)
**And** `.withPathTracking()` includes via-entity path information in results
**And** `.count()` generates a COUNT query variant from the same configuration
**And** `.toSQL()` is available at this layer

**Tasks:**

- [ ] 3.1: Create `src/services/kg/graph/GraphQuery.ts` with fluent API wrapping CTEBuilder
- [ ] 3.2: Implement `.traverse()`, `.filterRelations()`, `.filterEntityTypes()`, `.paginate()`
- [ ] 3.3: Implement `.atExactDepth(n)` for degree-specific queries
- [ ] 3.4: Implement `.withPathTracking()` for via-entity inclusion
- [ ] 3.5: Implement `.count()` variant that generates COUNT SQL
- [ ] 3.6: Write unit tests comparing output to `DegreeConnectionHelper` for degree 1/2/3
- [ ] 3.7: Write unit tests comparing output to `EntityNetworkQueryBuilder`

### Story 25.4: GraphRecipes — Drop-In Replacements

As a **developer**,
I want pre-built `GraphRecipes` that are drop-in replacements for the 4 existing CTE query files,
So that the refactor is complete and the old code can be deleted.

**Acceptance Criteria:**

**Given** the existing `DegreeConnectionHelper`, `NetworkCTEQueryBuilder`, `EntityNetworkQueryBuilder`, and `RelationshipNetworkService` graph methods
**When** they are replaced with `GraphRecipes.degreeStats()`, `GraphRecipes.degreeConnections()`, `GraphRecipes.entityNetwork()`, and `GraphRecipes.networkGraph()`
**Then** all existing integration tests pass without modification
**And** the benchmark suite shows no performance regression (±5%)
**And** the 4 original CTE builder files are deleted
**And** `RelationshipNetworkService` is updated to use GraphRecipes internally

**Tasks:**

- [ ] 4.1: Create `src/services/kg/graph/GraphRecipes.ts` with static methods
- [ ] 4.2: Implement `degreeStats(db, entityId)` replacing `DegreeConnectionHelper.getDegreeStats()`
- [ ] 4.3: Implement `degreeConnections(db, entityId, degree, options)` replacing degree-specific methods
- [ ] 4.4: Implement `entityNetwork(db, entityId, options)` replacing `buildEntityNetworkQuery()`
- [ ] 4.5: Implement `networkGraph(db, options)` replacing `buildNetworkCTEQuery()`
- [ ] 4.6: Update `RelationshipNetworkService` to use GraphRecipes internally
- [ ] 4.7: Verify all integration tests pass without modification
- [ ] 4.8: Run benchmark suite to confirm no regression
- [ ] 4.9: Delete `DegreeConnectionHelper.ts`, `NetworkCTEQueryBuilder.ts`, `EntityNetworkQueryBuilder.ts`

### Story 25.5: Query Instrumentation & Slow Query Detection

As a **developer**,
I want all graph queries instrumented with execution timing and slow query detection (>100ms),
So that I can identify performance bottlenecks in production.

**Acceptance Criteria:**

**Given** any graph query executed via GraphRecipes or GraphQuery
**When** the query executes
**Then** execution time is logged via the existing logger
**And** queries exceeding 100ms are logged at WARN level with the SQL, params, and EXPLAIN QUERY PLAN output
**And** query timing metrics are accessible via `GraphQuery.getMetrics()` for the last N queries
**And** the instrumentation adds <1ms overhead per query

**Tasks:**

- [ ] 5.1: Add timing wrapper to `GraphQuery.execute()` and `GraphRecipes` methods
- [ ] 5.2: Implement slow query detection with WARN-level logging (threshold: 100ms)
- [ ] 5.3: Add `GraphQuery.getMetrics()` returning last 100 query timings
- [ ] 5.4: Write unit tests for timing instrumentation
- [ ] 5.5: Verify instrumentation overhead is <1ms via benchmark suite

---

## Epic 26: Instant Graph Navigation

Multi-hop traversals respond in microseconds via in-memory adjacency list index. Scoped based on baseline data from Epic 25.

**FRs:** FR9-FR11 | **NFRs:** NFR5

### Story 26.1: In-Memory Adjacency List — Build & Populate

As a **developer**,
I want an `InMemoryGraphIndex` class that builds an adjacency list from the SQLite `relations` table on initialization,
So that neighbor lookups are O(1) instead of requiring database queries.

**Acceptance Criteria:**

**Given** a database with N entities and M relations
**When** `InMemoryGraphIndex.build(db)` is called
**Then** an adjacency list is populated with all `is_current = 1` relations
**And** soft-deleted relations (`is_current = 0`) are excluded
**And** memory usage is logged (must be <20MB for 100K entities)
**And** build time is <2 seconds for 100K entities
**And** the index exposes `getNeighbors(entityId, direction)` returning entity IDs in O(1)
**And** the index exposes `getMemoryUsage()` returning bytes used

**Tasks:**

- [ ] 1.1: Create `src/services/kg/graph/InMemoryGraphIndex.ts`
- [ ] 1.2: Implement `build(db)` that loads relations into Map-based adjacency list
- [ ] 1.3: Implement `getNeighbors(entityId, direction)` with O(1) lookup
- [ ] 1.4: Implement `getMemoryUsage()` tracking bytes used
- [ ] 1.5: Add soft-delete filtering (only `is_current = 1` relations)
- [ ] 1.6: Write unit tests for build, neighbor lookup, and memory budget
- [ ] 1.7: Write benchmark test for build time with 100K entities

### Story 26.2: Multi-Hop Traversal on In-Memory Index

As a **user exploring my contact network**,
I want multi-hop graph traversals (2-3 degrees) to respond instantly,
So that navigating relationships feels interactive, not sluggish.

**Acceptance Criteria:**

**Given** an initialized `InMemoryGraphIndex`
**When** `index.traverse(entityId, { maxDepth: 3, direction: 'both' })` is called
**Then** all reachable entities within 3 hops are returned with their depth and path
**And** cycle detection prevents infinite loops
**And** traversal completes in <1ms for graphs with <100K entities
**And** results are identical to the SQLite CTE queries from Epic 25 (verified by comparison tests)
**And** the traversal supports relation type filtering

**Tasks:**

- [ ] 2.1: Implement `traverse(entityId, options)` using BFS on adjacency list
- [ ] 2.2: Add cycle detection via visited set
- [ ] 2.3: Add relation type filtering during traversal
- [ ] 2.4: Write comparison tests verifying results match SQLite CTE output
- [ ] 2.5: Write benchmark test confirming <1ms for 100K-entity graph

### Story 26.3: Incremental Index Updates

As a **developer**,
I want the in-memory index to update incrementally when entities or relations are created, updated, or soft-deleted,
So that the index stays fresh without requiring a full rebuild.

**Acceptance Criteria:**

**Given** an initialized `InMemoryGraphIndex`
**When** a new relation is created via `RelationshipCRUDService`
**Then** the index adds the new adjacency entry without rebuilding
**When** a relation is soft-deleted (`is_current` set to 0)
**Then** the index removes the adjacency entry
**When** an entity is soft-deleted
**Then** all adjacency entries for that entity are removed
**And** incremental updates complete in <0.1ms each
**And** a `rebuild()` method is available as a fallback if the index drifts

**Tasks:**

- [ ] 3.1: Implement `addRelation(fromId, toId, relationType)` for incremental add
- [ ] 3.2: Implement `removeRelation(fromId, toId, relationType)` for soft-delete
- [ ] 3.3: Implement `removeEntity(entityId)` removing all adjacency entries
- [ ] 3.4: Implement `rebuild()` full rebuild from SQLite
- [ ] 3.5: Write unit tests for each incremental operation
- [ ] 3.6: Write consistency test: compare index state after incremental updates vs full rebuild

### Story 26.4: Integration with GraphRecipes

As a **developer**,
I want `GraphRecipes` to automatically use the in-memory index when available, falling back to SQLite CTEs when not,
So that the performance improvement is transparent to all consumers.

**Acceptance Criteria:**

**Given** `InMemoryGraphIndex` is initialized
**When** `GraphRecipes.entityNetwork()` or `GraphRecipes.degreeConnections()` is called
**Then** it uses the in-memory index for traversal instead of generating SQL CTEs
**And** when the index is not available (e.g., during startup), it falls back to SQL CTEs
**And** the benchmark suite from Story 25.1 shows >10x improvement for depth-3 queries
**And** results are identical between index and CTE paths (verified by comparison tests)

**Tasks:**

- [ ] 4.1: Add optional `index` parameter to `GraphRecipes` methods
- [ ] 4.2: Implement index-based traversal path in `entityNetwork()` and `degreeConnections()`
- [ ] 4.3: Implement automatic fallback to SQL CTE when index is null
- [ ] 4.4: Write comparison tests verifying identical results between paths
- [ ] 4.5: Run benchmark suite showing >10x improvement for depth-3

---

## Epic 27: Smart Graph Visualization

Knowledge Graph view loads faster with server-side filtering and optimized rendering. Includes frontend perf baseline.

**FRs:** FR14-FR16 | **NFRs:** NFR6

**Target files:**

- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` (731 lines)
- `src/renderer/src/components/RelationshipGraph/graphFilters.ts`

### Story 27.1: Frontend Performance Baseline

As a **developer**,
I want React.Profiler and performance.measure() instrumentation around the graph view,
So that I know whether the bottleneck is backend query time, data transformation, or React rendering.

**Acceptance Criteria:**

**Given** the `KnowledgeGraphView` component
**When** graph data is loaded and rendered
**Then** three timing phases are measured: (1) IPC/data fetch, (2) data transformation (entity→node, relation→edge), (3) React render/layout
**And** timings are logged to console in development mode
**And** the baseline measurements are documented for comparison after optimization
**And** the instrumentation identifies which phase dominates (fetch vs transform vs render)

**Tasks:**

- [ ] 1.1: Add `performance.mark()` / `performance.measure()` around IPC fetch in `fetchGraphData`
- [ ] 1.2: Add timing around data transformation (entity→GraphNode, relation→GraphEdge)
- [ ] 1.3: Add `React.Profiler` wrapper around `ReactFlowGraph` component
- [ ] 1.4: Log phase timings to console in development mode
- [ ] 1.5: Document baseline measurements in `.scratch/graph-perf-baseline.md`

### Story 27.2: Backend Graph Query Endpoint

As a **user viewing the full network graph**,
I want the graph to load from a single optimized backend query instead of 3 parallel fetches,
So that the graph appears faster and the frontend does less work.

**Acceptance Criteria:**

**Given** a new IPC channel `kg:graph:visualize` with options `{ entityTypes, relationTypes, limit, filters }`
**When** called with `{ entityTypes: ['Contact', 'Company', 'Tag'], limit: 200 }`
**Then** it returns pre-assembled `{ nodes: GraphNode[], edges: GraphEdge[] }` ready for rendering
**And** response time is <200ms for databases with <50K entities
**And** server-side filtering supports: relation type, entity type, employment status (`is_current`), and tag filtering
**And** the endpoint uses `GraphRecipes` from Epic 25 internally
**And** only relations where both endpoints are in the result set are included (no dangling edges)

**Tasks:**

- [ ] 2.1: Create IPC handler for `kg:graph:visualize` channel
- [ ] 2.2: Create `GraphVisualizationService` using `GraphRecipes` for data assembly
- [ ] 2.3: Implement server-side filtering (relation type, entity type, employment, tags)
- [ ] 2.4: Implement synthetic tag creation server-side (moved from frontend)
- [ ] 2.5: Implement `removeInsignificantHubs` and `removeOrphanedNodes` server-side
- [ ] 2.6: Add Zod validation schema for the IPC channel
- [ ] 2.7: Add preload bridge for the new channel
- [ ] 2.8: Write integration tests for the endpoint
- [ ] 2.9: Write benchmark test confirming <200ms response

### Story 27.3: KnowledgeGraphView Migration to Backend Query

As a **user viewing the network graph**,
I want the graph view to use the new backend endpoint,
So that loading is faster and the component code is simpler.

**Acceptance Criteria:**

**Given** the `KnowledgeGraphView` component in `showAll` mode
**When** it renders
**Then** it calls `kg:graph:visualize` instead of the 3 parallel `getByType` + `kg:relation:query` calls
**And** client-side synthetic tag creation is moved server-side
**And** client-side relation filtering is replaced by server-side filtering params
**And** the component's `fetchGraphData` function is reduced by >50% in lines of code
**And** `removeInsignificantHubs` and `removeOrphanedNodes` logic moves server-side
**And** existing graph filter UI controls (`filterByRelationType`, `filterByJobTitle`, etc.) continue working by passing params to the backend

**Tasks:**

- [ ] 3.1: Update `KnowledgeGraphView` showAll mode to call `kg:graph:visualize`
- [ ] 3.2: Remove client-side synthetic tag creation code
- [ ] 3.3: Replace client-side `applyGraphFilters` with server-side filter params
- [ ] 3.4: Remove `removeInsignificantHubs` / `removeOrphanedNodes` from frontend
- [ ] 3.5: Verify all existing graph filter UI controls work via backend params
- [ ] 3.6: Update existing component tests
- [ ] 3.7: Verify `fetchGraphData` LOC reduced by >50%

### Story 27.4: Entity-Centered Graph Optimization

As a **user viewing a specific contact's network**,
I want the entity-centered graph mode to also use the optimized backend pipeline,
So that both graph modes benefit from the same performance improvements.

**Acceptance Criteria:**

**Given** the `KnowledgeGraphView` component in entity-centered mode (with `entityId` prop)
**When** it renders
**Then** it calls `kg:graph:visualize` with `{ centerEntityId, depth, relationTypes, entityTypes }`
**And** the backend uses `GraphRecipes.entityNetwork()` or the in-memory index (if available from Epic 26)
**And** response time is <100ms for depth-2 graphs
**And** the `centerNodeId` and node sizing logic remains consistent with the current behavior

---

## Epic 28: PostHog Telemetry Integration

Users who opt in to anonymous usage analytics via the Privacy Settings toggle get their consent honored end-to-end — PostHog initializes when enabled, shuts down when disabled, and the frontend can instrument feature usage through a working analytics pipeline. No data leaves the device unless the user has explicitly opted in. Telemetry is OFF by default.

**Architecture:** TelemetryService (consent authority) → PostHogService (dumb pipe provider). Single consent source via Setting entity. PostHog SDK lazy-loaded only on opt-in. Frontend never touches PostHog directly — events flow through IPC `analytics:*` channels.

**FRs covered:** FR67 (end-to-end implementation), NFR-S4, NFR-S10
**Depends on:** Epic 6 (Stories 6.10, 6.11 — telemetry toggle UI and no-third-party guarantees already implemented)

### Story 28.1: Strip PostHogService to Dumb Pipe

As a developer,
I want PostHogService to be a minimal analytics provider with no consent logic,
So that consent responsibility is cleanly separated from the analytics transport.

**Acceptance Criteria:**

**Given** the PostHogService class exists
**When** it is refactored
**Then** it exposes exactly 4 public methods: `start(apiKey, host)`, `stop()`, `capture(event, properties)`, `identify(userId, properties)`
**And** the constructor performs zero network activity and does not import `posthog-node`
**And** `start()` lazy-loads `posthog-node`, creates the client, and returns a `ServiceResult<boolean>` indicating success/failure
**And** `stop()` destroys the client without flushing the event queue (no data sent after stop)
**And** `capture()` and `identify()` are no-ops when the client is not started
**And** all `Consent` entity logic (`checkOrCreateConsent`, `hasConsent`, `revokeConsent`) is deleted
**And** auto-granted consent creation is removed entirely
**And** existing unit tests are updated to match the new 4-method API

---

### Story 28.2: Wire TelemetryService as Consent Authority over PostHogService

As a user,
I want the telemetry toggle in Privacy Settings to actually control whether PostHog runs,
So that my consent decision is honored end-to-end.

**Acceptance Criteria:**

**Given** TelemetryService exists and manages the `telemetry_enabled` Setting entity
**When** `setTelemetryEnabled(true)` is called
**Then** TelemetryService retrieves the PostHog API key from SecureConfigService
**And** if an API key exists, it calls `PostHogService.start(apiKey, host)`
**And** if no API key exists, the Setting is still saved but TelemetryService returns a status indicating `providerConfigured: false`
**And** the audit log records the consent change

**Given** `setTelemetryEnabled(false)` is called
**When** PostHogService is currently running
**Then** TelemetryService calls `PostHogService.stop()` (which discards the queue, sends zero additional events)
**And** the Setting entity is updated to `telemetry_enabled = false`
**And** the audit log records the revocation

**Given** the application starts
**When** both TelemetryService and PostHogService are initialized
**Then** a boot-time reconciliation checks: if `telemetry_enabled = true` AND API key exists, call `PostHogService.start()`
**And** if `telemetry_enabled = false` or no Setting exists, PostHogService remains stopped
**And** the app starts normally without network access — PostHog is not loaded if consent is off

**Given** TelemetryService is constructed
**When** it receives its dependencies
**Then** it accepts a PostHogService reference via constructor injection
**And** service initialization passes PostHogService to TelemetryService

---

### Story 28.3: Fix Analytics IPC Bridge and Preload

As a user,
I want frontend analytics events to reach PostHog when I've opted in,
So that my usage data is actually collected as promised.

**Acceptance Criteria:**

**Given** the preload script exposes IPC channels
**When** the analytics channels are defined
**Then** `analytics:getStatus`, `analytics:track`, `analytics:page`, and `analytics:flush` are exposed via `window.kg.invoke()`
**And** no PostHog-specific channels exist (delete any `posthogGetStatus`, `posthogTrackEvent` etc.)

**Given** `analyticsHandlers.ts` checks consent before tracking
**When** it verifies consent status
**Then** it calls `TelemetryService.isTelemetryEnabled()` (reads the Setting entity)
**And** it does NOT check `Consent` entities directly (single source of truth)

**Given** `analytics:getStatus` is called
**When** the handler returns the status
**Then** the response contains `{ enabled: boolean, providerConfigured: boolean }` only
**And** the API key is never included in the IPC response (never crosses the process boundary)

**Given** the `usePostHogAnalytics` hook exists
**When** the codebase is cleaned up
**Then** the hook is deleted (both `src/renderer/src/hooks/usePostHogAnalytics.ts` and `src/renderer/src/hooks/app/usePostHogAnalytics.ts`)
**And** all files importing `usePostHogAnalytics` are identified and updated (verified by grep showing zero remaining imports)
**And** all imports are replaced with direct `window.kg.invoke('analytics:track', ...)` calls or a simplified `useAnalytics` hook that uses the `analytics:*` IPC channels

---

### Story 28.4: Privacy Settings Provider Status Indicator

As a user,
I want to see whether the analytics provider is properly configured when I enable telemetry,
So that I know if my opt-in is actually working.

**Acceptance Criteria:**

**Given** I am in Settings > Privacy > Telemetry
**When** I toggle telemetry ON and the PostHog API key is configured
**Then** the status badge shows "Enabled" (existing behavior)
**And** a subtle indicator confirms the analytics provider is active

**Given** I toggle telemetry ON but no PostHog API key is configured
**When** the toggle saves successfully
**Then** I see a warning: "Telemetry enabled but analytics provider not configured"
**And** the Setting is saved as `telemetry_enabled = true` (user intent is preserved)

**Given** I toggle telemetry OFF
**When** the change is saved
**Then** the status badge shows "Disabled"
**And** no warning is shown regardless of API key status

**Given** the analytics status is fetched via IPC
**When** the response is rendered
**Then** no API key, host URL, or provider credentials are displayed in the UI

---

### Story 28.5: Verification — Zero Network Calls When Telemetry Disabled

As a user,
I want proof that no analytics data leaves my device when telemetry is off,
So that I can trust the privacy guarantee.

**Acceptance Criteria:**

**Given** telemetry is disabled (default state)
**When** the app runs and I use features (navigate, create contacts, search)
**Then** zero HTTP requests are made to PostHog endpoints (or any analytics endpoint)
**And** this is verified by an integration test that monitors outbound network calls

**Given** telemetry is enabled and I use features
**When** I then disable telemetry
**Then** `PostHogService.stop()` is called, which destroys the client without flushing
**And** zero additional events are sent after the toggle is turned off
**And** this is verified by a test confirming no flush on revocation

**Given** the app starts without network connectivity
**When** telemetry is disabled
**Then** the app starts normally with zero errors related to PostHog or analytics
**And** no PostHog SDK is loaded into memory

**Given** a test environment with a real PostHogService instance
**When** an integration test enables telemetry and captures events
**Then** the test uses HTTP-level interception (e.g., `nock`) to verify `posthog-node` SDK sends correct `capture()` calls with expected payload structure — the SDK itself is NOT mocked
**And** when telemetry is disabled, the SDK client is destroyed and subsequent captures are no-ops

**Tasks:**

- [ ] 4.1: Add `centerEntityId` and `depth` params to `kg:graph:visualize` handler
- [ ] 4.2: Implement entity-centered mode in `GraphVisualizationService`
- [ ] 4.3: Update `KnowledgeGraphView` entity-centered mode to use backend endpoint
- [ ] 4.4: Verify center node marking and sizing behavior preserved
- [ ] 4.5: Write integration test confirming <100ms for depth-2
- [ ] 4.6: Compare frontend perf measurements with Story 27.1 baseline

## Epic 29: Multi-Tier LLM Provider Abstraction (Growth)

Evolve PersonalFLOW's AI infrastructure from a 2-tier fallback (Transformers.js → Ollama) to a 3-tier system adding cloud LLM support (Claude, OpenAI) via the Vercel AI SDK. The primary feature enabled is natural language Knowledge Graph queries — users type questions like "Who do I know at Google?" and an LLM translates them into KG query plans. Embeddings remain on the existing Transformers.js pipeline (all-MiniLM-L6-v2) — only text generation is multi-tiered. Cloud AI is opt-in only, with `wrapLanguageModel` privacy middleware enforcing PII routing rules.

**Architecture:** Vercel AI SDK v6 `createProviderRegistry` with `ai-sdk-ollama` (Tier 2), `@ai-sdk/anthropic` + `@ai-sdk/openai` (Tier 3). Privacy middleware via `wrapLanguageModel`. Additive alongside existing `AIProviderManager` — embeddings path and `TransformersProvider` untouched.

**Research:** `_bmad-output/planning-artifacts/research/technical-llm-provider-abstraction-research-2026-03-16.md`

### Story 29.1: LLM Provider Registry Foundation

As a developer,
I want a multi-tier LLM provider registry using Vercel AI SDK alongside the existing AIProviderManager,
So that text generation tasks can route to the best available provider (Ollama, Claude, or OpenAI) without affecting the existing embedding pipeline.

**Acceptance Criteria:**

**Given** the application starts
**When** the LLM provider registry initializes
**Then** it registers Ollama, Anthropic, and OpenAI providers based on available configuration (API keys, Ollama reachability)
**And** the existing `AIProviderManager` continues to work unchanged for embeddings
**And** `npm run typecheck` and `npm run lint` pass with zero errors

**Given** the Ollama provider is registered
**When** Ollama is not running on localhost:11434
**Then** the provider reports as unavailable
**And** no error is thrown — unavailability is handled gracefully

**Given** a cloud provider (Anthropic or OpenAI) is registered
**When** no API key is configured for that provider
**Then** the provider is not added to the registry
**And** no cloud-related network requests are made

**Given** the registry has multiple available providers
**When** `selectModel(task)` is called
**Then** it returns the best available model following the priority: user preference → Ollama (if running) → Cloud (if consented) → null (fall back to existing Flan-T5/Gemma path)

**Tasks:**

- [ ] 1.1: Add dependencies: `ai`, `@ai-sdk/anthropic`, `@ai-sdk/openai`, `ai-sdk-ollama`
- [ ] 1.2: Create `src/services/ai/LLMProviderRegistry.ts` with `createProviderRegistry`, model selection logic, and Ollama health check
- [ ] 1.3: Create `src/services/ai/llm-types.ts` with `LLMConfig`, `LLMTier`, and task routing types
- [ ] 1.4: Load cloud API keys from `kg:settings:get` (`ai.anthropic.apiKey`, `ai.openai.apiKey`) via SecureConfigService
- [ ] 1.5: Wire `LLMProviderRegistry` initialization into `src/electron/initialization/intelligence-services.ts` alongside existing `AIProviderManager`
- [ ] 1.6: Write unit tests: registry creation with/without providers, model selection priority, Ollama availability check

---

### Story 29.2: Privacy Middleware and Audit Logging

As a user,
I want assurance that my contact data (names, emails, phone numbers) never reaches cloud AI providers unless I explicitly consent,
So that PersonalFLOW's privacy-first promise is enforced at the infrastructure level.

**Acceptance Criteria:**

**Given** a prompt containing PII (contact names, emails) is sent to a cloud provider
**When** the user has NOT enabled cloud AI consent
**Then** the middleware blocks the request and throws a `PIIRoutingError`
**And** the request never reaches the cloud provider endpoint
**And** the blocking event is logged in the audit trail

**Given** a prompt containing PII is sent to a cloud provider
**When** the user HAS enabled cloud AI consent
**Then** the request proceeds to the cloud provider
**And** the audit trail records: provider, model, timestamp, and that PII consent was active

**Given** a prompt is sent to a local provider (Ollama)
**When** the middleware evaluates the request
**Then** the request always proceeds (local providers are always allowed)
**And** no PII check is performed for local providers

**Given** cloud AI consent is toggled off in Settings
**When** a subsequent request targets a cloud provider
**Then** the middleware immediately blocks it (consent check is real-time, not cached)

**Tasks:**

- [ ] 2.1: Create `src/services/ai/middleware/PrivacyMiddleware.ts` using `wrapLanguageModel` — intercepts `wrapGenerate` and `wrapStream`
- [ ] 2.2: Implement `isCloudProvider()` check based on provider ID prefix (`anthropic:`, `openai:`)
- [ ] 2.3: Load cloud AI consent from `kg:settings:get` (`ai.cloudConsented`) — real-time check, no caching
- [ ] 2.4: Create `src/services/ai/middleware/AuditMiddleware.ts` — logs provider, model, token usage, timestamp to audit trail
- [ ] 2.5: Apply both middlewares to cloud provider models via `wrapLanguageModel` in `LLMProviderRegistry`
- [ ] 2.6: Write unit tests: PII blocked without consent, PII allowed with consent, local always allowed, audit entries created

---

### Story 29.3: Natural Language Knowledge Graph Query

As a user,
I want to type questions like "Who do I know at Google?" or "Show me contacts I haven't spoken to in 6 months" and get results from my Knowledge Graph,
So that I can explore my network using natural language instead of navigating filters and search fields.

**Acceptance Criteria:**

**Given** I type a natural language question in the search/command palette
**When** the question is sent to the NL query service
**Then** an LLM translates it into a structured KG query plan (query type, search terms, entity types, filters)
**And** the query plan is validated against a Zod schema before execution
**And** the KG query is executed and results are returned

**Given** the NL query service receives "Who do I know at Google?"
**When** the LLM generates a query plan
**Then** the plan includes: `query_type: 'fts' or 'semantic'`, `entity_types: ['Contact']`, `filters: { relation_type: 'works_at', company_name: 'Google' }`
**And** the query returns contacts with a works_at relationship to a "Google" company entity

**Given** no Ollama or cloud provider is available
**When** a natural language query is attempted
**Then** the user sees a message explaining that NL query requires a local or cloud LLM
**And** the message suggests installing Ollama or enabling cloud AI in Settings

**Given** the LLM returns a malformed query plan
**When** Zod validation fails
**Then** the system retries once with a clarified prompt
**And** if the retry also fails, the user sees "I couldn't understand that query — try rephrasing"

**Tasks:**

- [ ] 3.1: Create `src/services/kg/intelligence/NLQueryService.ts` — accepts natural language, calls LLM via `LLMProviderRegistry`, returns structured query plan
- [ ] 3.2: Define `KGQueryPlan` Zod schema: `{ query_type, search_terms, entity_types, filters, sort_by? }`
- [ ] 3.3: Build prompt template for NL→KG translation with KG schema context (entity types, relation types, observation categories)
- [ ] 3.4: Implement query plan executor that routes to existing `SearchServiceFacade` methods based on `query_type`
- [ ] 3.5: Create IPC handler `kg:intelligence:nlQuery` in `src/electron/handlers/migrated/intelligenceHandlers.ts`
- [ ] 3.6: Wire into command palette or search UI — detect NL input vs. keyword search
- [ ] 3.7: Write unit tests: query plan generation, Zod validation, executor routing, error/retry handling
- [ ] 3.8: Write integration tests with mocked LLM returning canned query plans

---

### Story 29.4: Cloud AI Provider Settings UI

As a user,
I want to configure cloud AI providers (Claude, OpenAI) in Settings with API key entry, connection testing, and usage tracking,
So that I can opt in to cloud AI features with full control and transparency.

**Acceptance Criteria:**

**Given** I navigate to Settings > AI Providers
**When** the panel renders
**Then** I see the current AI provider status: in-app SLM (always on), Ollama (detected/not detected), Cloud providers (not configured / configured)

**Given** I want to add a Claude API key
**When** I enter the key in the Anthropic API key field and click "Test Connection"
**Then** the system validates the key by making a minimal API call
**And** on success, shows "Connected" with the model name
**And** on failure, shows the error message from the API

**Given** I enable "Cloud AI" toggle
**When** the consent dialog appears
**Then** it explains what data may be sent to cloud providers
**And** I must explicitly confirm before cloud AI is activated
**And** the consent is saved as `ai.cloudConsented` setting

**Given** cloud AI has been used
**When** I view the AI Providers panel
**Then** I see cumulative token usage per provider (prompt tokens, completion tokens, total)
**And** usage resets monthly or on demand

**Tasks:**

- [ ] 4.1: Create `src/renderer/src/components/settings/panels/AIProvidersPanel.tsx` — provider status, API key fields, test buttons
- [ ] 4.2: Add i18n keys to `en.json` and `fr.json` for all AI provider settings strings
- [ ] 4.3: Add cloud consent dialog with privacy explanation and explicit confirmation
- [ ] 4.4: Store API keys encrypted via `kg:settings:update` with SecureConfigService
- [ ] 4.5: Implement `kg:ai:testConnection` IPC handler for API key validation
- [ ] 4.6: Display token usage from `ai_usage_log` (or settings-stored counters)
- [ ] 4.7: Wire panel into Settings page alongside existing Integrations panel
- [ ] 4.8: Write unit tests: panel rendering, API key save/load, consent flow, usage display

---

### Story 29.5: Entity Extraction and Dedup Quality Upgrade

As a user,
I want entity extraction and duplicate detection to use the best available LLM (Ollama or cloud) when available,
So that I get higher accuracy results while keeping the in-app SLM as a reliable fallback.

**Acceptance Criteria:**

**Given** Ollama is running with a capable model (e.g., Llama3)
**When** entity extraction is triggered
**Then** the extraction uses the Ollama model via `generateText` + Zod schema validation
**And** the Zod schema enforces the correct entity structure (name, type, confidence)
**And** results are measurably better than the in-app SLM for complex inputs

**Given** no Ollama or cloud provider is available
**When** entity extraction is triggered
**Then** the existing in-app SLM path (TransformersProvider) is used as before
**And** behavior is identical to the current implementation — zero regression

**Given** cloud AI is consented and an API key is configured
**When** dedup analysis is triggered with PII data
**Then** the privacy middleware evaluates whether cloud routing is allowed
**And** if consent is active, cloud models are used for higher-quality dedup reasoning
**And** if consent is not active, falls back to local providers

**Given** the LLM returns structured output via `generateText` + `Output.object()`
**When** the Zod schema validation runs
**Then** malformed responses are caught and the system falls back to the existing parsing path
**And** no error is surfaced to the user for schema validation failures

**Tasks:**

- [ ] 5.1: Create Zod schemas for entity extraction output and dedup analysis output
- [ ] 5.2: Update `EntityExtractionService` to try `LLMProviderRegistry.selectModel('extraction')` first, fall back to existing `AIProviderManager` path
- [ ] 5.3: Update `DuplicationIntelligenceService` to try `LLMProviderRegistry.selectModel('dedup')` first, fall back to existing path
- [ ] 5.4: Ensure privacy middleware is applied — PII-containing prompts only go to cloud if consented
- [ ] 5.5: Write unit tests: Ollama path, cloud path, fallback path, Zod validation failure recovery
- [ ] 5.6: Write comparative tests: run same inputs through SLM vs. Ollama, document quality difference

---

## Epic 32: MCP Server — AI Agent Access to PersonalFLOW

AI agents (Claude Code, Cursor, Codex, etc.) can query and update the user's PersonalFLOW contact graph via natural language — through a standalone headless MCP server with a curated plugin architecture. No Electron required. The user's relationship data becomes an AI-native resource.

**FRs covered:** FR60, FR60a–FR60g (new), FR37 (MCP consent), also exercises FR1, FR2, FR4, FR6, FR8, FR12, FR17, FR20, FR21, FR31, FR66, FR68
**NFRs covered:** NFR-I6, NFR-D6, NFR-S7, NFR-D1, NFR-D3, NFR-R1, NFR-S10

### FR Coverage Map (Epic 32)

```
FR60:  Epic 32 — MCP server interface for external LLM clients (primary)
FR60a: Epic 32 (Story 32.1) — Standalone headless Node.js process, no Electron dependency
FR60b: Epic 32 (Story 32.1) — Plugin architecture with declared service dependencies
FR60c: Epic 32 (Story 32.1) — Graceful plugin degradation when service deps unavailable
FR60d: Epic 32 (Story 32.1) — Bootstrap DB creation + pending migrations if DB doesn't exist
FR60e: Epic 32 (Story 32.5) — 3 MCP prompts: just-met-someone, who-is-this, weekly-review
FR60f: Epic 32 (Story 32.2) — add-contact compound workflow (dedup + company + note in one call)
FR60g: Epic 32 (Story 32.2) — Direct markdown note file R/W via NoteFileService
FR37:  Epic 32 (Story 32.6) — MCP consent management in Electron settings (also covered Epic 6)
FR66:  Epic 32 (Story 32.4) — crm-summary tool surfaces graph statistics (also covered Epic 1)
FR68:  Epic 32 (Story 32.6) — Plain-language description of MCP data access before enabling (also covered Epic 6)
```

---

### Story 32.1: MCP Server Foundation — Headless Boot & Plugin Loader

As a developer,
I want a standalone headless MCP server that boots without Electron, initializes core services, and loads plugins dynamically,
So that AI agents can connect via stdio and discover available tools.

**Acceptance Criteria:**

**Given** I run `node dist-mcp/server.js`
**When** the server starts
**Then** it connects to `~/.personalflow/data/personalflow.db` (or path from `PERSONALFLOW_DB_PATH` env var)
**And** WAL mode and `busy_timeout: 5000` are configured on the DB connection
**And** it logs "PersonalFLOW MCP Server ready — N plugins loaded, M tools registered, P prompts registered"
**And** the process exits cleanly on SIGTERM or stdin close

**Given** the database file does not exist
**When** the server starts for the first time
**Then** it creates the database file at the configured path
**And** runs all pending migrations to bring the schema to current
**And** logs "Database created and initialized at [path]"
**And** the server proceeds normally — user can use PersonalFLOW entirely from Claude Code without launching Electron

**Given** the server boots successfully
**When** an MCP client calls `tools/list`
**Then** it receives a list of all tools from all loaded plugins
**And** each tool has a name, description, and inputSchema
**And** response time is under 200ms

**Given** a plugin's required services are unavailable (e.g., service init failure)
**When** the plugin loader attempts to initialize that plugin
**Then** the plugin is skipped with a warning log
**And** other plugins continue loading and registering normally
**And** `tools/list` returns tools from successfully loaded plugins only

**Given** the Electron app is running simultaneously
**When** the MCP server encounters SQLITE_BUSY on any read or write operation
**Then** it retries automatically via SQLite `busy_timeout: 5000` (both reads and writes)
**And** if still locked after 5s, returns a structured error: `"Database is busy — Electron app may be performing a large operation. Try again in a moment."`
**And** the MCP server process does not crash

**Given** `npm run build:mcp` is executed
**When** the build completes
**Then** `dist-mcp/server.js` exists and is executable
**And** `tsconfig.mcp.json` targets Node.js (no Electron globals)
**And** `npm run typecheck` passes with zero errors
**And** `npm run lint` passes with zero warnings

**Tasks:**

- [ ] 1.1: Create `tsconfig.mcp.json` extending base config, targeting Node.js, output to `dist-mcp/`
- [ ] 1.2: Add `build:mcp` script to `package.json`
- [ ] 1.3: Create `src/mcp/types.ts` — `MCPPlugin` interface, `ServiceContainer` type, `MCPToolDefinition`, `MCPPromptDefinition`
- [ ] 1.4: Create `src/mcp/headlessInit.ts` — init DB (WAL + busy_timeout), RepositoryManager, EntityServiceFacade, RelationshipServiceFacade, SearchServiceFacade, DuplicateDetectionService, EntityMergeService + sub-services, SettingsService, NoteFileService; skip all Electron/AI/OAuth services
- [ ] 1.5: Create `src/mcp/plugins/base.plugin.ts` — abstract base class implementing `MCPPlugin` interface
- [ ] 1.6: Create `src/mcp/server.ts` — entry point: run headlessInit, read `mcp_enabled` setting via SettingsService (exit with clear message if disabled), scan plugins dir, load plugins, register tools + prompts via `@modelcontextprotocol/sdk`, start stdio transport
- [ ] 1.7: Write unit tests for `headlessInit.ts` (real SQLite, `vi.unmock()` pattern)
- [ ] 1.8: Write integration tests for plugin loader (mock plugins, verify registration + graceful skip)
- [ ] 1.9: Write E2E test: server boots, `tools/list` returns expected count, server shuts down cleanly

---

### Story 32.2: Contacts Plugin — Core Contact Management Tools

As an AI agent user,
I want to add, find, view, update contacts and add notes through natural language commands,
So that I can manage my PersonalFLOW contact graph from Claude Code without opening the desktop app.

**Acceptance Criteria:**

**Given** the MCP server is running
**When** I call `add-contact` with `first_name: "Marie"`, `last_name: "Dupont"`, `company: "Acme"`, `how_we_met: "Paris conference 2025"`, `note: "Interested in our product"`
**Then** a contact entity is created in the Knowledge Graph
**And** an Acme company entity is created if it doesn't exist
**And** a `works_at` relation is created between Marie and Acme
**And** a markdown note file is created at the notes path with the content including `how_we_met` and `note`
**And** the response includes `contact.id`, `company_created: true`, `note_created: true`
**And** operation completes in under 2s (NFR-I6 — compound workflow: dedup check + entity creation + relation + file write)

**Given** I call `add-contact` with `duplicate_handling: "check"` and a contact similar to an existing one
**When** the tool executes
**Then** the response includes `duplicates_found` array with similarity scores
**And** the contact is NOT created automatically — the agent must decide how to proceed
**And** if `duplicate_handling: "create_anyway"` is passed, the contact is created without checking

**Given** I call `find-contacts` with `query: "Marie"`
**When** the search executes
**Then** it searches name, email, company, tags, and note content
**And** returns a list with `id`, `first_name`, `last_name`, `company`, `job_title`, `tags`, `emails`
**And** response time is under 200ms (NFR-P2)
**And** defaults to 20 results maximum

**Given** I call `get-contact` with a valid `id`
**When** the tool executes
**Then** it returns full profile: all fields, all relationships with context, full markdown note content, and stats
**And** `notes` field contains the raw markdown from the contact's `.md` file (or empty string if no note file)

**Given** I call `update-contact` with `id` and changed fields
**When** the tool executes
**Then** only the specified fields are updated (partial update)
**And** unspecified fields are unchanged
**And** the response includes the updated contact

**Given** I call `add-note` with `contact_id`, `content: "# Follow-up\nCall scheduled for next week"`, `heading: "2026-03-17"`
**When** the tool executes
**Then** the content is appended to the contact's `.md` note file with a timestamp header
**And** if the note file doesn't exist, it is created
**And** the response confirms success with the contact's name

**Given** any tool receives invalid input (missing required field, invalid ID)
**When** the tool executes
**Then** it returns a structured error with a clear human-readable message
**And** the MCP server does not crash

**Tasks:**

- [ ] 2.1: Create `src/mcp/plugins/contacts/tools/addContact.ts` — Zod input schema + handler calling ContactWorkflow + EntityServiceFacade + NoteFileService
- [ ] 2.2: Create `src/mcp/plugins/contacts/tools/findContacts.ts` — Zod input schema + handler calling SearchServiceFacade
- [ ] 2.3: Create `src/mcp/plugins/contacts/tools/getContact.ts` — Zod input schema + handler calling EntityServiceFacade + RelationshipServiceFacade + NoteFileService
- [ ] 2.4: Create `src/mcp/plugins/contacts/tools/updateContact.ts` — Zod input schema + handler calling EntityServiceFacade
- [ ] 2.5: Create `src/mcp/plugins/contacts/tools/addNote.ts` — Zod input schema + handler calling NoteFileService
- [ ] 2.6: Create `src/mcp/plugins/contacts/contacts.plugin.ts` — declares `requiredServices`, registers 5 tools
- [ ] 2.7: Write unit tests for each tool handler (mocked services)
- [ ] 2.8: Write E2E test: `add-contact` → `find-contacts` → `get-contact` round trip with real DB

---

### Story 32.3: Relationships Plugin — Link Contacts & Explore Network

As an AI agent user,
I want to link two contacts with typed relationship context and explore a contact's network,
So that the "who knows who and how" core of PersonalFLOW is accessible from Claude Code.

**Acceptance Criteria:**

**Given** the MCP server is running
**When** I call `link-contacts` with `from_id`, `to_id`, `type: "met_at"`, `context: "Web Summit 2025"`
**Then** a typed relation is created between the two contacts in the Knowledge Graph
**And** the response includes `relation.id`, `type`, `from.name`, `to.name`, and `context`
**And** if either ID does not exist, a structured error is returned (not a crash)

**Given** I call `link-contacts` with `type: "colleague"` and no context
**When** the tool executes
**Then** the relation is created with `context: null`
**And** the response confirms the link

**Given** I call `get-network` with a valid `contact_id` and `depth: 1`
**When** the tool executes
**Then** it returns all direct connections (degree 1) with relationship type and context
**And** each connection includes `contact.id`, `contact.first_name`, `contact.last_name`, `contact.company`
**And** response time is under 1s for contacts with up to 100 connections

**Given** I call `get-network` with `depth: 2`
**When** the tool executes
**Then** it returns both direct connections (degree 1) and their connections (degree 2)
**And** each result includes `degree: 1` or `degree: 2`
**And** the center contact is not included in the results
**And** response time is under 3s for graphs with up to 10K entities (NFR-P4 — depth-2 traversal is a graph-heavy operation; NFR-I6's <2s target applies to simple tool calls; depth-2 is explicitly exempted and governed by NFR-P4)

**Given** I call `link-contacts` with a `type` not in the allowed enum
**When** the tool executes
**Then** Zod validation returns a clear error listing the allowed values
**And** no relation is created

**Tasks:**

- [ ] 3.1: Create `src/mcp/plugins/relationships/tools/linkContacts.ts` — Zod input schema with `type` enum + handler calling RelationshipServiceFacade
- [ ] 3.2: Create `src/mcp/plugins/relationships/tools/getNetwork.ts` — Zod input schema + handler calling RelationshipServiceFacade network traversal
- [ ] 3.3: Create `src/mcp/plugins/relationships/relationships.plugin.ts` — declares `requiredServices`, registers 2 tools
- [ ] 3.4: Write unit tests for both tool handlers (mocked services)
- [ ] 3.5: Write E2E test: `add-contact` (x2) → `link-contacts` → `get-network` round trip with real DB

---

### Story 32.4: Maintenance Plugin — Duplicates, Merge & CRM Summary

As an AI agent user,
I want to detect duplicates, merge contacts, and get a summary of my CRM health,
So that I can keep my PersonalFLOW contact graph clean from Claude Code.

**Acceptance Criteria:**

**Given** the MCP server is running
**When** I call `find-duplicates` with no arguments
**Then** it scans the full contact base for potential duplicates
**And** returns groups of likely duplicates with `similarity_score` per contact
**And** each group includes a `suggested_winner` (ID of most complete record)
**And** response time is under 30s for 1K entities (NFR-P9)

**Given** I call `find-duplicates` with a specific `contact_id`
**When** the tool executes
**Then** it finds contacts similar to that specific contact only
**And** returns matching groups with scores above the configured `threshold` (default 0.7)

**Given** I call `merge-contacts` with `winner_id`, `loser_id`, and `preview: true`
**When** the tool executes
**Then** it returns what the merged contact would look like without actually merging
**And** shows `relationships_transferred` count and `notes_merged: true/false`
**And** no data is modified

**Given** I call `merge-contacts` with `winner_id` and `loser_id` (no preview)
**When** the tool executes
**Then** the merge is atomic — either completes fully or rolls back (NFR-D3)
**And** all relationships from `loser_id` are transferred to `winner_id`
**And** note files are merged (loser's content appended to winner's file)
**And** `loser_id` entity is soft-deleted (`is_current: 0`)
**And** the response includes the merged contact and `undo_available: true` (snake_case — consistent with all other tool response fields)
**And** operation completes atomically within a single transaction

**Given** I call `crm-summary` with no arguments
**When** the tool executes
**Then** it returns `total_contacts`, `total_companies`, `total_relationships`
**And** `recent_contacts` — last 5 contacts added (with `created_at`)
**And** `top_tags` — top 5 tags by frequency
**And** `orphan_contacts` — count of contacts with zero relationships
**And** `contacts_missing_info` — count with no email AND no phone
**And** response time is under 500ms (product decision — aggregate queries, within NFR-I6 <2s envelope)

**Tasks:**

- [ ] 4.1: Create `src/mcp/plugins/maintenance/tools/findDuplicates.ts` — Zod input schema + handler calling DuplicateDetectionService
- [ ] 4.2: Create `src/mcp/plugins/maintenance/tools/mergeContacts.ts` — Zod input schema + handler calling EntityMergeService (with preview mode)
- [ ] 4.3: Create `src/mcp/plugins/maintenance/tools/crmSummary.ts` — Zod input schema + handler calling EntityServiceFacade + RelationshipServiceFacade aggregate queries
- [ ] 4.4: Create `src/mcp/plugins/maintenance/maintenance.plugin.ts` — declares `requiredServices`, registers 3 tools
- [ ] 4.5: Write unit tests for each tool handler (mocked services)
- [ ] 4.6: Write E2E test: `add-contact` (x2 duplicates) → `find-duplicates` → `merge-contacts` round trip with real DB
- [ ] 4.7: Write unit test for `crm-summary` response shape and field accuracy

---

### Story 32.5: MCP Prompts — AI Agent Workflow Playbooks

As an AI agent user,
I want structured workflow prompts that guide me through common PersonalFLOW tasks,
So that I can accomplish multi-step contact management workflows with a single natural language command.

**Acceptance Criteria:**

**Given** the MCP server is running
**When** an MCP client calls `prompts/list`
**Then** it receives 3 prompts: `just-met-someone`, `who-is-this`, `weekly-review`
**And** each prompt has a `name`, `description`, and `arguments` array
**And** `just-met-someone` requires `person_name` (string) and `context` (string), with optional `details`
**And** `who-is-this` requires `person_name` (string)
**And** `weekly-review` has no required arguments

**Given** the client calls `prompts/get` with `name: "just-met-someone"` and arguments `person_name: "Sophie Martin"`, `context: "Paris AI meetup"`
**When** the prompt is rendered
**Then** the generated prompt instructs the AI to: check if Sophie exists (`find-contacts`), create her with `how_we_met` context if not found (`add-contact`), link to any people mentioned (`link-contacts`), add a note (`add-note`), and show the final profile (`get-contact`)
**And** the prompt references specific tool names by their MCP identifiers

**Given** the client calls `prompts/get` with `name: "who-is-this"` and `person_name: "Thomas Leroy"`
**When** the prompt is rendered
**Then** the generated prompt instructs the AI to: search for Thomas (`find-contacts`), fetch full profile (`get-contact`), explore his network (`get-network`), then summarize who he is, how you know him, key notes, and shared connections
**And** the prompt includes fallback instructions if multiple matches are found

**Given** the client calls `prompts/get` with `name: "weekly-review"`
**When** the prompt is rendered
**Then** the generated prompt instructs the AI to: get CRM summary (`crm-summary`), scan for duplicates (`find-duplicates`), surface orphan contacts and contacts missing info, and produce a prioritized action list
**And** the prompt produces a structured review report

**Given** `prompts/list` is called
**When** the contacts, relationships, and maintenance plugins are all loaded
**Then** all 3 prompts are available
**And** if any plugin fails to load, its associated prompts are omitted from the list

**Given** `prompts/get` is called with a required argument missing (e.g., `just-met-someone` without `person_name`)
**When** the prompt is evaluated
**Then** a structured MCP error is returned clearly stating which argument is required
**And** no partial prompt is rendered

**Tasks:**

- [ ] 5.1: Create `src/mcp/plugins/contacts/prompts/justMetSomeone.ts` — prompt definition with argument schema (`person_name` required, `context` required, `details` optional) and template string
- [ ] 5.2: Create `src/mcp/plugins/contacts/prompts/whoIsThis.ts` — prompt definition with argument schema and template string
- [ ] 5.3: Create `src/mcp/plugins/maintenance/prompts/weeklyReview.ts` — prompt definition (no args) and template string; registered from `maintenance.plugin.ts` since it depends on `crm-summary` and `find-duplicates`
- [ ] 5.4: Register prompts in respective plugin `getPrompts()` methods
- [ ] 5.5: Write unit tests: `prompts/list` returns 3 prompts with correct metadata; `prompts/get` renders correct template with argument substitution
- [ ] 5.6: Verify prompt template tool references match actual registered tool names (integration test)

---

### Story 32.6: Settings & Consent — MCP Integration Control in Electron UI

As a PersonalFLOW user,
I want to view and manage the MCP server integration from the Electron settings panel,
So that I understand what data AI agents can access and can revoke access if needed.

**Acceptance Criteria:**

**Given** I open Settings → Integrations
**When** the page loads
**Then** I see an "AI Agent Access (MCP)" section with a toggle (enabled/disabled)
**And** the toggle shows the current state of MCP server availability
**And** a plain-language description explains what data AI agents can access via MCP (FR68)

**Given** the MCP section is visible
**When** I view the configuration details
**Then** I see the MCP server binary path (`dist-mcp/server.js`)
**And** I see the `mcp.json` snippet I need to add to Claude Code (copyable)
**And** I see the `PERSONALFLOW_DB_PATH` env var value pre-filled with my actual DB path

**Given** I enable MCP in settings
**When** the toggle is turned on
**Then** the consent is recorded (per FR37 — independent per integration)
**And** an audit log entry is created: "MCP server access enabled by user" (NFR-S9)
**And** a confirmation message explains that AI agents can now read and write contact data

**Given** I disable MCP in settings
**When** the toggle is turned off
**Then** the consent is revoked (FR37)
**And** an audit log entry is created: "MCP server access disabled by user"
**And** the UI shows a note that any running MCP server process must be restarted for changes to take effect

**Given** MCP is disabled in settings and the MCP server binary is started
**When** `headlessInit.ts` reads the `mcp_enabled` setting
**Then** the server exits immediately with a clear message: "PersonalFLOW MCP server is disabled. Enable it in Settings → Integrations → AI Agent Access."
**And** the exit code is non-zero so Claude Code shows an error rather than hanging

**Given** I view the MCP settings section
**When** the page renders
**Then** all text uses translation keys (i18n — no hardcoded strings)
**And** the section is keyboard-navigable (NFR-A1)
**And** the toggle has an accessible label (NFR-A2)

**Tasks:**

- [ ] 6.1: Add `mcp_enabled` field to settings schema and `SettingsService` — default value is `true` (MCP is opt-in by awareness, not opt-in by install; users who never touch settings get a working MCP server). Document default in settings migration and `SettingsService` so server never encounters an absent key.
- [ ] 6.2: Add i18n keys to `en.json` and `fr.json` for all MCP settings UI strings
- [ ] 6.3: Create `MCPSettingsSection` React component in the Integrations settings panel
- [ ] 6.4: Add `mcp.json` snippet generator (pre-filled with user's actual DB path)
- [ ] 6.5: Wire MCP toggle to `SettingsService` via IPC (`kg:settings:update`)
- [ ] 6.6: Add audit log entries on MCP enable/disable
- [ ] 6.7: Write unit tests for `MCPSettingsSection` component (toggle state, i18n keys, aria labels)
- [ ] 6.8: Verify `npm run typecheck`, `npm run lint`, `npm run test:unit` all pass

---

## Epic 34: Plugin Core Infrastructure & Gmail Plugin Extraction

Users see no functional change, but Gmail integration now runs through a plugin system — enabling independent licensing (EUPL core / commercial plugins), enable/disable toggle, and foundation for future agentic workflows (IWorkflowPlugin deferred). This is the architectural foundation for the EUPL open-source release.

**FRs covered:** FR-P1 (IPlugin interface), FR-P2 (PluginRegistry), FR-P3 (IPluginContext), FR-P4 (dynamic IPC registration), FR-P5 (Gmail extraction), FR-P9 (license headers)
**NFRs covered:** NFR-P1 (zero test regression), NFR-P2 (typecheck + lint pass), NFR-P3 (no direct core imports), NFR-P5 (EUPL-defensible boundary)

### Architecture Decisions (from elicitation sessions)

| Decision                | Resolution                                                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Plugin types            | `IConnectorPlugin` (data in/out) now; `IWorkflowPlugin` (agentic orchestration) deferred — only `getConnector(name)` on IPluginContext |
| Plugin boundary         | Interface-only dependency + ESLint rule (`src/plugins/**` cannot import `src/services/**`) + CI enforcement                            |
| No PluginAPI wrapper    | IPluginContext injects service interfaces directly — no second API to maintain                                                         |
| `getConnector()` return | `ConnectorResult` with typed availability reasons (`not_installed`, `disabled`, `not_ready`, `error`)                                  |
| Error isolation         | Try/catch in PluginRegistry lifecycle — plugins can't crash app                                                                        |
| Plugin settings         | Namespaced via auto-prefixed keys in existing SettingsService (`plugin.{name}.{key}`)                                                  |
| Enable/disable          | Settings flag checked at boot; hot-toggle deferred to Phase 2                                                                          |
| Core exclusions         | NetworkStatusService, OfflineQueueService, PostHogService stay in core — not plugins                                                   |
| MCP Server              | Already a plugin system — used as reference pattern, not in scope                                                                      |
| `types.ts` purity       | Must export interfaces only, zero implementation imports — CI check enforced                                                           |

### FR Coverage Map (Epic 34)

```
FR-P1: Epic 34 (Story 34.1) — IConnectorPlugin interface with lifecycle hooks
FR-P2: Epic 34 (Story 34.1) — PluginRegistry with discovery, error isolation, enable/disable
FR-P3: Epic 34 (Story 34.1) — IPluginContext with service injection, getConnector(), namespaced settings
FR-P4: Epic 34 (Story 34.2) — Gmail registers IPC handlers through plugin, not hardcoded imports
FR-P5: Epic 34 (Story 34.2) — Gmail services, handlers, scan adapters moved to src/plugins/gmail/
FR-P9: Epic 34 (Story 34.2, 34.3) — EUPL headers on core, commercial headers on plugin files
```

---

### Story 34.1: Plugin Core Infrastructure

As a developer,
I want a plugin system with typed interfaces, a registry, and ESLint enforcement,
So that integrations can be architecturally isolated with defensible licensing boundaries.

**Acceptance Criteria:**

**Given** the plugin core is implemented
**When** I inspect `src/plugins/core/types.ts`
**Then** it exports `IConnectorPlugin` interface with `onLoad(context)`, `onUnload()`, `healthCheck()` lifecycle hooks
**And** it exports `IPluginContext` with typed service interfaces (EntityService, RelationshipService, SearchService, SettingsService, TransactionManager)
**And** `IPluginContext` includes `getConnector(name): ConnectorResult` for future cross-plugin access
**And** `IPluginContext` includes `settings.get(key)` / `settings.set(key, value)` with auto-prefixed namespacing
**And** `ConnectorResult` is typed: `{ available: true, connector } | { available: false, reason: 'not_installed' | 'disabled' | 'not_ready' | 'error' }`
**And** `types.ts` exports ONLY interfaces — zero implementation imports (verified by CI check)

**Given** the PluginRegistry is implemented
**When** the app starts
**Then** it reads `settings.plugins.{name}.enabled` for each registered plugin
**And** it calls `onLoad(context)` only for enabled plugins
**And** if a plugin's `onLoad()` throws, the error is caught, logged, the plugin is marked `status: 'error'`, and other plugins continue loading
**And** disabled plugins are skipped entirely (no `onLoad()` call)

**Given** the ESLint rule is implemented
**When** any file in `src/plugins/**` (except `src/plugins/core/**`) imports from `src/services/**` or `src/repositories/**`
**Then** ESLint reports an error
**And** the `eslint-disable` comment for this specific rule is also flagged as an error
**And** CI fails on violation

**Given** the initialization is refactored
**When** `integration-services.ts` loads
**Then** NetworkStatusService, OfflineQueueService, and PostHogService are constructed directly (not via PluginRegistry — they are core services)
**And** Gmail, LinkedIn, Apple Contacts are loaded via PluginRegistry (when their epics are complete)

**Tasks:**

- [ ] 1.1: Create `src/plugins/core/types.ts` — `IConnectorPlugin`, `IPluginContext`, `ConnectorResult`, `PluginStatus` interfaces
- [ ] 1.2: Create `src/plugins/core/PluginRegistry.ts` — register, unregister, lifecycle management with try/catch isolation, enable/disable via settings
- [ ] 1.3: Add ESLint rule: `no-restricted-imports` for `src/plugins/**` → `src/services/**` and `src/repositories/**`
- [ ] 1.4: Add ESLint rule: forbid `eslint-disable` on the plugin boundary rule
- [ ] 1.5: Refactor `src/electron/initialization/integration-services.ts` — separate core services from plugin-loaded services
- [ ] 1.6: Add CI check: `src/plugins/core/types.ts` has zero implementation imports
- [ ] 1.7: Write unit tests for PluginRegistry (load, unload, error isolation, disabled plugin skip, getConnector)
- [ ] 1.8: Write unit tests for IPluginContext namespaced settings
- [ ] 1.9: Verify `npm run typecheck`, `npm run lint` pass

---

### Story 34.2: Gmail Plugin Extraction

As a developer,
I want Gmail integration code moved to `src/plugins/gmail/` and loaded via PluginRegistry,
So that Gmail is the first proven connector plugin with a commercial license boundary.

**Acceptance Criteria:**

**Given** Gmail extraction is complete
**When** I inspect `src/plugins/gmail/`
**Then** it contains: `index.ts` (implements `IConnectorPlugin`), services (`GmailService.ts`, `GmailScanService.ts`, `GmailContactExtractor.ts`, `GmailScanHelpers.ts`, `GmailScanSkipCache.ts`, `emailParser.ts`, `gmailApiClient.ts`), scanning adapters (`GmailScanAdapter.ts`), and handlers (`gmailHandlers.ts`, `gmailDataHandlers.ts`, `gmailScanSuggestions.ts`)
**And** all files have commercial license headers (not EUPL)

**Given** Gmail plugin is loaded
**When** the app starts with `settings.plugins.gmail.enabled = true`
**Then** PluginRegistry calls Gmail's `onLoad(context)`
**And** Gmail registers its IPC handlers (`kg:gmail:*`) via `factory.register()`
**And** Gmail OAuth flow works end-to-end (connect, scan, disconnect)

**Given** Gmail plugin is disabled
**When** the app starts with `settings.plugins.gmail.enabled = false`
**Then** no Gmail IPC handlers are registered
**And** the renderer receives an error if it tries to call `kg:gmail:*` channels
**And** the rest of the app functions normally

**Given** Gmail plugin files exist
**When** ESLint runs
**Then** zero violations — no direct imports from `src/services/**` or `src/repositories/**`
**And** all dependencies come through `IPluginContext`

**Given** Gmail extraction is complete
**When** `npm test` runs
**Then** all 13,400+ existing tests pass (zero regression)
**And** Gmail-specific tests pass from their new location

**Tasks:**

- [ ] 2.1: Create `src/plugins/gmail/index.ts` — implements `IConnectorPlugin`, `onLoad()` initializes GmailService + GmailScanService, registers IPC handlers
- [ ] 2.2: Move `src/services/kg/integrations/Gmail*.ts` (8 files) → `src/plugins/gmail/services/`
- [ ] 2.3: Move `src/services/kg/integrations/emailParser.ts` → `src/plugins/gmail/services/`
- [ ] 2.4: Move `src/services/kg/integrations/gmailApiClient.ts` → `src/plugins/gmail/services/`
- [ ] 2.5: Move `src/services/kg/integrations/scanning/adapters/GmailScanAdapter.ts` → `src/plugins/gmail/scanning/`
- [ ] 2.6: Move `src/electron/handlers/migrated/gmailHandlers.ts`, `gmailDataHandlers.ts`, `gmailScanSuggestions.ts` → `src/plugins/gmail/handlers/`
- [ ] 2.7: Update all internal imports within moved files to use relative paths
- [ ] 2.8: Replace direct service imports with IPluginContext interface references
- [ ] 2.9: Update `integration-services.ts` to load Gmail via PluginRegistry
- [ ] 2.10: Update license headers — EUPL on core, commercial on plugin files
- [ ] 2.11: Update test imports to reference new file locations
- [ ] 2.12: Verify `npm run typecheck`, `npm run lint`, `npm test` all pass

---

### Story 34.3: End-to-End Validation

As a developer,
I want comprehensive validation that the plugin system and Gmail extraction work correctly,
So that I have confidence before extracting more integrations.

**Acceptance Criteria:**

**Given** the plugin system is implemented and Gmail is extracted
**When** validation runs
**Then** all 13,400+ tests pass
**And** `npm run typecheck` passes with zero errors
**And** `npm run lint` passes with zero warnings
**And** the app boots successfully and all integration pages load

**Given** Gmail plugin is enabled
**When** I test the full OAuth flow
**Then** Connect Gmail → OAuth consent → token stored → scan emails → discover contacts → review suggestions → disconnect — all work

**Given** Gmail plugin is disabled in settings
**When** the app boots
**Then** Gmail-related UI shows a disabled state
**And** no Gmail IPC handlers respond
**And** the rest of the app is fully functional

**Given** Gmail plugin's `onLoad()` is artificially made to throw
**When** the app boots
**Then** the error is logged
**And** Gmail is marked as `status: 'error'` in PluginRegistry
**And** all other services and plugins load normally
**And** the app is fully functional minus Gmail

**Given** the ESLint boundary is tested
**When** I inspect all files in `src/plugins/gmail/`
**Then** zero imports from `src/services/**` or `src/repositories/**`
**And** `src/plugins/core/types.ts` has zero implementation imports

**Tasks:**

- [ ] 3.1: Run full test suite — verify zero regressions
- [ ] 3.2: Manual test: Gmail OAuth connect/scan/disconnect flow
- [ ] 3.3: Manual test: disable Gmail plugin in settings, verify app boots without Gmail
- [ ] 3.4: Test error isolation: mock Gmail onLoad to throw, verify app survives
- [ ] 3.5: Verify ESLint boundary: no direct core imports in plugin files
- [ ] 3.6: Verify license headers on all moved files

---

### Story 34.4: IPluginContext Validation Against LinkedIn Requirements

As a developer,
I want to validate that IPluginContext supports LinkedIn's needs before starting Epic 35,
So that LinkedIn extraction doesn't require API redesign.

**Acceptance Criteria:**

**Given** IPluginContext is implemented and Gmail is extracted
**When** I analyze LinkedIn integration code
**Then** I produce a gap analysis documenting:

- Can LinkedIn's HTTP server (`linkedinApiServer.ts`) be started from `onLoad()`?
- Does IPluginContext expose enough for LinkedIn's OAuth flow (keychain, OAuthRedirectHandler)?
- Can LinkedIn register HTTP routes in addition to IPC handlers?
- Any new IPluginContext methods needed?

**Given** gaps are identified
**When** the analysis is complete
**Then** a brief ADR is written to `docs/architecture-decisions/` documenting required IPluginContext changes for LinkedIn
**And** the ADR is approved before Epic 35 begins

**Tasks:**

- [ ] 4.1: Read LinkedIn integration code: `LinkedInService.ts`, `LinkedInApiHelpers.ts`, `linkedinApiServer.ts`, `linkedinApiHandlers.ts`, `linkedinHandlers.ts`
- [ ] 4.2: Map each dependency against IPluginContext capabilities
- [ ] 4.3: Document gaps and propose IPluginContext extensions if needed
- [ ] 4.4: Write ADR to `docs/architecture-decisions/plugin-api-linkedin-gaps.md`

---

## Epic 35: LinkedIn Plugin Extraction

LinkedIn integration (OAuth, local HTTP server for Chrome extension, enrichment handlers) runs as a connector plugin with clear commercial boundary. Chrome extension files stay in `extensions/linkedin/` — they're already a separate Chrome Web Store artifact. Only Electron-side code moves.

**FRs covered:** FR-P1 (IPlugin interface), FR-P4 (dynamic IPC + HTTP registration), FR-P6 (LinkedIn extraction), FR-P9 (license headers)
**NFRs covered:** NFR-P1 (zero test regression), NFR-P2 (typecheck + lint pass), NFR-P3 (no direct core imports), NFR-P5 (EUPL-defensible boundary)

**Dependency:** Epic 34 (Plugin Core Infrastructure + IPluginContext validated against LinkedIn in Story 34.4)

---

### Story 35.1: LinkedIn Plugin Extraction

As a developer,
I want LinkedIn Electron-side integration code moved to `src/plugins/linkedin/` and loaded via PluginRegistry,
So that LinkedIn is the second proven connector plugin with commercial licensing.

**Acceptance Criteria:**

**Given** LinkedIn extraction is complete
**When** I inspect `src/plugins/linkedin/`
**Then** it contains: `index.ts` (implements `IConnectorPlugin`), services (`LinkedInService.ts`, `LinkedInApiHelpers.ts`), server (`linkedinApiServer.ts`, `linkedinApiHandlers.ts`), and handlers (`linkedinHandlers.ts`)
**And** all files have commercial license headers
**And** `extensions/linkedin/` is NOT moved — it stays as-is

**Given** LinkedIn plugin is loaded
**When** the app starts with `settings.plugins.linkedin.enabled = true`
**Then** PluginRegistry calls LinkedIn's `onLoad(context)`
**And** LinkedIn registers its IPC handlers (`kg:linkedin:*`)
**And** LinkedIn starts its local HTTP server for Chrome extension communication
**And** LinkedIn OAuth flow works end-to-end

**Given** LinkedIn plugin is disabled
**When** the app starts
**Then** no LinkedIn IPC handlers are registered
**And** no HTTP server is started
**And** Chrome extension health checks fail gracefully (connection refused)

**Given** LinkedIn plugin files exist
**When** ESLint runs
**Then** zero violations — all dependencies come through IPluginContext (plus any extensions identified in Story 34.4)

**Tasks:**

- [ ] 1.1: Create `src/plugins/linkedin/index.ts` — implements `IConnectorPlugin`, `onLoad()` initializes LinkedInService + starts HTTP server, registers IPC handlers
- [ ] 1.2: Move `src/services/kg/integrations/LinkedInService.ts` → `src/plugins/linkedin/services/`
- [ ] 1.3: Move `src/services/kg/integrations/LinkedInApiHelpers.ts` → `src/plugins/linkedin/services/`
- [ ] 1.4: Move `src/electron/linkedinApiServer.ts` → `src/plugins/linkedin/server/`
- [ ] 1.5: Move `src/electron/linkedinApiHandlers.ts` → `src/plugins/linkedin/server/`
- [ ] 1.6: Move `src/electron/handlers/migrated/linkedinHandlers.ts` → `src/plugins/linkedin/handlers/`
- [ ] 1.7: Apply IPluginContext extensions from Story 34.4 ADR if needed
- [ ] 1.8: Update all internal imports, replace direct service imports with IPluginContext
- [ ] 1.9: Update `integration-services.ts` to load LinkedIn via PluginRegistry
- [ ] 1.10: Update license headers
- [ ] 1.11: Update test imports to reference new file locations
- [ ] 1.12: Verify `npm run typecheck`, `npm run lint`, `npm test` all pass

---

### Story 35.2: LinkedIn Plugin End-to-End Validation

As a developer,
I want comprehensive validation that LinkedIn plugin extraction works correctly,
So that I have confidence the plugin pattern scales beyond Gmail.

**Acceptance Criteria:**

**Given** LinkedIn plugin is extracted
**When** validation runs
**Then** all tests pass, typecheck passes, lint passes

**Given** LinkedIn plugin is enabled
**When** I test the full flow
**Then** OAuth connect → Chrome extension communication via HTTP → contact enrichment → disconnect — all work

**Given** LinkedIn plugin is disabled
**When** the app boots
**Then** LinkedIn UI shows disabled state, HTTP server is not started, Chrome extension health check returns connection refused

**Given** both Gmail and LinkedIn plugins are loaded
**When** the app boots
**Then** both plugins coexist without conflicts
**And** each has its own namespaced settings
**And** disabling one doesn't affect the other

**Tasks:**

- [ ] 2.1: Run full test suite — verify zero regressions
- [ ] 2.2: Manual test: LinkedIn OAuth + enrichment flow
- [ ] 2.3: Manual test: Chrome extension communicates with HTTP server
- [ ] 2.4: Manual test: disable LinkedIn, verify app boots without it
- [ ] 2.5: Test coexistence: both Gmail and LinkedIn plugins enabled simultaneously
- [ ] 2.6: Verify ESLint boundary and license headers

---

## Epic 36: Apple Contacts Plugin Extraction

Apple Contacts bidirectional sync (16 services + 3 repositories + native bridge + sync agent + connector + IPC handler + 4 renderer components) isolated as a platform-specific connector plugin, cleanly excludable on non-macOS platforms.

**FRs covered:** FR-P1 (IPlugin interface), FR-P4 (dynamic IPC registration), FR-P7 (Apple Contacts extraction), FR-P9 (license headers)
**NFRs covered:** NFR-P1 (zero test regression), NFR-P2 (typecheck + lint), NFR-P3 (no direct core imports), NFR-P5 (EUPL boundary)

**Dependency:** Epics 34 + 35 (proven plugin pattern + mature ElectronConnectorContext)

**Key challenges:**

- 3 repositories (`AppleSyncStateRepository`, `ChangeQueueRepository`, `WriteBackQueueRepository`) need direct DB access — `ElectronConnectorContext.db` already supports this
- Native bridge (`MacContactsBridge`, `AppleScriptTemplates`) is platform-specific — must stay accessible from plugin but may remain in `src/electron/native/` or move to plugin
- Bidirectional sync agent (`AppleContactsSyncAgent`) orchestrates multiple services
- 30+ IPC channels on `macContacts:*` prefix — largest handler set of any plugin
- 4 renderer components are tightly coupled to Apple-specific IPC channels

---

### Story 36.1: Apple Contacts Plugin Extraction

As a developer,
I want Apple Contacts integration code moved to `src/plugins/apple-contacts/` and loaded via PluginRegistry,
So that Apple Contacts is the third proven connector plugin with a commercial license boundary and can be excluded on non-macOS platforms.

**Acceptance Criteria:**

**Given** Apple Contacts extraction is complete
**When** I inspect `src/plugins/apple-contacts/`
**Then** it contains:

- `index.ts` (implements `IConnectorPlugin`)
- `services/` — `AppleContactsSyncService.ts`, `AppleContactsWriteBack.ts`, `AppleContactsContactMethodSync.ts`, `AppleContactsFormatConversion.ts`, `AppleContactsCompanyHandler.ts`, `AppleContactsImportSync.ts`, `AppleContactsPerformance.ts`, `AppleContactsAutoSyncScheduler.ts`, `MacContactsChangeDetector.ts`, `MacContactsChangeService.ts`, `ConflictDetectionService.ts`, `WriteBackQueueService.ts`
- `repositories/` — `AppleSyncStateRepository.ts`, `ChangeQueueRepository.ts`, `WriteBackQueueRepository.ts`
- `types/` — `AppleContactsSyncService.types.ts`
- `native/` — `MacContactsBridge.ts`, `AppleScriptTemplates.ts`
- `agent/` — `AppleContactsSyncAgent.ts`
- `connector/` — `AppleContactsConnector.ts`
- `handlers/` — `macContactHandlers.ts`
  **And** all files have commercial license headers (not EUPL)

**Given** Apple Contacts plugin is loaded
**When** the app starts on macOS with `settings.plugins.appleContacts.enabled = true`
**Then** PluginRegistry calls Apple Contacts' `onLoad(context)`
**And** Apple Contacts registers its IPC handlers (`macContacts:*`)
**And** bidirectional sync works end-to-end (import, change detection, write-back, auto-sync)

**Given** Apple Contacts plugin is disabled
**When** the app starts with `settings.plugins.appleContacts.enabled = false`
**Then** no `macContacts:*` IPC handlers are registered
**And** no auto-sync scheduler is started
**And** the renderer receives an error if it tries to call `macContacts:*` channels
**And** the rest of the app functions normally

**Given** the app runs on a non-macOS platform (Windows/Linux)
**When** the plugin attempts to load
**Then** the plugin detects the platform and skips initialization gracefully
**And** the plugin reports `status: 'disabled'` with reason `'platform-unsupported'`

**Given** Apple Contacts plugin files exist
**When** ESLint runs
**Then** zero violations — all dependencies come through `IPluginContext` / `ElectronConnectorContext`
**And** no direct imports from `src/services/**` or `src/repositories/**`

**Given** Apple Contacts extraction is complete
**When** `npm test` runs
**Then** all existing tests pass (zero regression)
**And** Apple Contacts tests pass from their new location

**Tasks:**

- [ ] 1.1: Create `src/plugins/apple-contacts/index.ts` — implements `IConnectorPlugin`, `onLoad()` initializes `AppleContactsSyncService` + repositories + sync agent, registers all `macContacts:*` IPC handlers. Detect non-macOS and skip.
- [ ] 1.2: Move `src/services/kg/integrations/AppleContacts*.ts` (8 service files) → `src/plugins/apple-contacts/services/`
- [ ] 1.3: Move `src/services/kg/integrations/MacContacts*.ts` (2 files) → `src/plugins/apple-contacts/services/`
- [ ] 1.4: Move `src/services/kg/integrations/ConflictDetectionService.ts` → `src/plugins/apple-contacts/services/`
- [ ] 1.5: Move `src/services/kg/integrations/WriteBackQueueService.ts` → `src/plugins/apple-contacts/services/`
- [ ] 1.6: Move `src/repositories/AppleSyncStateRepository.ts`, `ChangeQueueRepository.ts`, `WriteBackQueueRepository.ts` → `src/plugins/apple-contacts/repositories/`
- [ ] 1.7: Move `src/services/kg/integrations/AppleContactsSyncService.types.ts` → `src/plugins/apple-contacts/types/`
- [ ] 1.8: Move `src/electron/native/MacContactsBridge.ts`, `AppleScriptTemplates.ts` → `src/plugins/apple-contacts/native/`
- [ ] 1.9: Move `src/services/kg/agents/AppleContactsSyncAgent.ts` → `src/plugins/apple-contacts/agent/`
- [ ] 1.10: Move `src/services/kg/integrations/connectors/AppleContactsConnector.ts` → `src/plugins/apple-contacts/connector/`
- [ ] 1.11: Move `src/electron/handlers/migrated/macContactHandlers.ts` → `src/plugins/apple-contacts/handlers/`
- [ ] 1.12: Update all internal imports within moved files to use relative paths
- [ ] 1.13: Replace direct service/repository imports with `ElectronConnectorContext` interface references — repositories use `context.db` for database access
- [ ] 1.14: Update `integration-services.ts` to load Apple Contacts via PluginRegistry instead of direct initialization
- [ ] 1.15: Update license headers — EUPL on core, commercial on plugin files
- [ ] 1.16: Update test imports to reference new file locations
- [ ] 1.17: Verify `npm run typecheck`, `npm run lint`, `npm test` all pass

---

### Story 36.2: Apple Contacts Plugin End-to-End Validation

As a developer,
I want comprehensive validation that Apple Contacts plugin extraction works correctly,
So that I have confidence the plugin pattern handles complex bidirectional sync with repositories.

**Acceptance Criteria:**

**Given** Apple Contacts plugin is extracted
**When** validation runs
**Then** all tests pass, `npm run typecheck` passes, `npm run lint` passes with zero warnings

**Given** Apple Contacts plugin is enabled on macOS
**When** I test the full sync flow
**Then** import from Mac Contacts → change detection → conflict resolution → write-back to Mac Contacts → auto-sync scheduling — all work

**Given** Apple Contacts plugin is disabled
**When** the app boots
**Then** Apple Contacts UI shows a disabled state
**And** no auto-sync scheduler runs
**And** the rest of the app is fully functional

**Given** all three connector plugins are loaded (Gmail + LinkedIn + Apple Contacts)
**When** the app boots
**Then** all three plugins coexist without conflicts
**And** each has its own namespaced settings
**And** disabling one doesn't affect the others

**Given** Apple Contacts plugin's `onLoad()` is artificially made to throw
**When** the app boots
**Then** the error is logged
**And** Apple Contacts is marked as `status: 'error'` in PluginRegistry
**And** all other services and plugins load normally

**Given** the app runs on a non-macOS platform
**When** the app boots
**Then** the Apple Contacts plugin is not loaded
**And** no macOS-specific code is executed
**And** no errors appear in logs

**Tasks:**

- [ ] 2.1: Run full test suite — verify zero regressions
- [ ] 2.2: Manual test on macOS: full import → change detection → write-back cycle
- [ ] 2.3: Manual test: auto-sync triggers correctly on schedule
- [ ] 2.4: Manual test: conflict resolution dialog works for bidirectional conflicts
- [ ] 2.5: Manual test: disable Apple Contacts plugin, verify app boots without it
- [ ] 2.6: Test coexistence: Gmail + LinkedIn + Apple Contacts all enabled simultaneously
- [ ] 2.7: Test error isolation: mock `onLoad()` to throw, verify app survives
- [ ] 2.8: Verify ESLint boundary: no direct core imports in plugin files
- [ ] 2.9: Verify license headers on all moved files

---

## Epic 37: Outlook 365 Integration Plugin _(NEW)_

Users can connect their Microsoft Outlook 365 account to discover and sync contacts — built as a connector plugin from day one using the established IPluginContext and IConnectorPlugin interfaces. This is the first integration built natively as a plugin, validating that the architecture works for new integrations (not just extractions).

**FRs covered:** FR-P1 (IPlugin interface), FR-P8 (Outlook 365 new plugin), FR-P9 (license headers)
**NFRs covered:** NFR-P1 (tests pass), NFR-P2 (typecheck + lint), NFR-P3 (no direct core imports), NFR-P5 (EUPL boundary)

**Dependency:** Epic 34 (Plugin Core Infrastructure)

---

### Story 37.1: Microsoft OAuth Validation

As a developer,
I want to validate that the existing OAuthRedirectHandler works with Microsoft Identity Platform,
So that Outlook 365 can authenticate using proven infrastructure.

**Acceptance Criteria:**

**Given** the existing `OAuthRedirectHandler` in `src/electron/oauth/`
**When** I configure it for Microsoft Identity Platform (MSAL authorization code + PKCE)
**Then** the OAuth flow completes: redirect → authorization code → token exchange → access token stored in keychain
**And** the token can be used to call Microsoft Graph API (`/me` endpoint)

**Given** OAuthRedirectHandler needs modifications for Microsoft
**When** changes are needed
**Then** they are made in a backward-compatible way (Gmail flow unaffected)
**And** changes are documented in an ADR

**Given** the OAuth flow completes
**When** tokens are stored
**Then** access token and refresh token are in the OS keychain under a Microsoft-specific service name
**And** token refresh works when access token expires

**Tasks:**

- [ ] 1.1: Register a Microsoft Azure AD app for development (client ID, redirect URI)
- [ ] 1.2: Test OAuthRedirectHandler with Microsoft OAuth2 endpoints
- [ ] 1.3: If modifications needed, update OAuthRedirectHandler with backward compatibility
- [ ] 1.4: Write integration test: Microsoft OAuth token exchange + /me API call
- [ ] 1.5: Document findings in `docs/architecture-decisions/outlook-oauth-validation.md`

---

### Story 37.2: Outlook Architecture Spike — People API vs Mail API

As a product owner,
I want to understand whether Outlook 365 should sync contacts directly via People API or discover them from email like Gmail,
So that we choose the right architecture before building.

**Acceptance Criteria:**

**Given** Microsoft Graph API access is available (from Story 37.1)
**When** I evaluate the two approaches
**Then** I produce an ADR comparing:

- **People API**: Direct contact sync (like Apple Contacts) — `GET /me/contacts`, `GET /me/people`
- **Mail API**: Email-based discovery (like Gmail) — `GET /me/messages`, extract contacts from headers
- Hybrid: People API for known contacts + Mail for discovering new ones

**Given** the ADR is complete
**When** the decision is documented
**Then** it includes: API capabilities, rate limits, data quality, user experience implications, and a recommendation
**And** Stories 37.3+ can be scoped based on the chosen approach

**Tasks:**

- [ ] 2.1: Explore Microsoft Graph People API — endpoints, data fields, pagination, rate limits
- [ ] 2.2: Explore Microsoft Graph Mail API — message headers, contact extraction feasibility
- [ ] 2.3: Compare data quality: People API contacts vs email-extracted contacts
- [ ] 2.4: Write ADR to `docs/architecture-decisions/outlook-contact-source.md`
- [ ] 2.5: Scope Stories 37.3+ based on ADR decision

---

### Stories 37.3+: To Be Detailed After Architecture Spike

Stories for Outlook 365 contact sync, company extraction, review flow, and disconnect will be scoped after Story 37.2 resolves the People API vs Mail API decision. The architecture spike determines whether Outlook follows Gmail's scan-discover-suggest pipeline or Apple Contacts' direct sync model.

---
