---
stepsCompleted:
  - 1
  - 2
  - 3
  - 4
  - 30
  - 'epic24-stories'
  - 'epic24-validated'
  - 'epic25-27-graph-intelligence'
  - 'epic28-posthog-design'
  - 'epic28-stories'
  - 'epic28-validated'
  - 'epic34-37-plugin-architecture'
  - 'epics-19-22-network-effect-validated'
  - 'epics-39-43-observation-sourced-stories'
  - 'epic-15-workflow-orchestration-validated'
  - 'epic-38-ai-chat-design'
  - 'epics-46-47-parallel-enrichment-stories'
  - 'epics-48-49-gbrain-derived-stories'
  - 'epic-32-think-gap-stories-addendum'
  - 'epics-86-88-app-shell-nav-rail'
  - 'epics-89-94-contact-focused-release'
workflowType: 'epics'
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md
  - docs/architecture-decisions/plugin-architecture-analysis.md
  - docs/plans/2026-03-03-network-effect-blind-matchmaker-design.md
  - .scratch/2026-04-08-adr-observation-sourced-architecture.md
  - implementation-plan-workflow-orchestration-activity-center.md
mergedAt: '2026-04-26'
mergedFrom:
  - 'epics.md (Epics 1-16, 23-29, 32, 34-37) — primary source'
  - 'epics-network-effect.md (Epics 19-22)'
  - 'epics-ai-chat.md (Epic 38, design-only)'
  - 'epics-observation-sourced.md (Epics 39-43; Epic 43 deferred)'
  - 'architecture-remediation-epics.md (Appendix A1-A5, draft)'
  - 'epics-workflow-orchestration.md (verified content-identical to Epic 15, archived)'
epicNumberGaps: [17, 18, 30, 31, 33]
shardingStrategy: 'one-file-per-epic'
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
epic46AddedAt: '2026-06-17'
epic46Summary: 'Email Metadata Tag-Based Linking (Subject + To + CC) — email header envelope contract, subject→tag matcher, tagged_with participant suggestions, co-occurrence anchor, new-tag promotion, suggestions-inbox filter, per-tag opt-out/denylist, undo + provenance audit (8 stories)'
epic47AddedAt: '2026-06-10'
epic47Summary: 'VIP Job-Change Monitoring (Parallel) — watchlist-scoped standing detection, mechanism validation spike (Monitor API vs Task-API batch), career-history updates via suggestions'
epic60AddedAt: '2026-06-10'
epic60Summary: 'Parallel Connector Plugin & On-Demand Contact Research — first PII-to-cloud integration, BYOK api_key, consent-gated, payload chokepoint, cost ledger + spend cap, research as reviewable suggestions (renumbered from Epic 46 on 2026-07-06 to resolve a number collision with Email Metadata Tag-Based Linking)'
---

# PersonalFlow — Epic Breakdown (Index)

## Overview

This is the **canonical entry point** for PersonalFlow's epic and story breakdown. The full project scope is sharded across one file per epic in this `epics/` folder. The original monolithic `epics.md` and topic-scoped supplemental files have been merged into this sharded structure on **2026-04-26** and the originals moved to `archive/`. On **2026-10-08** the later multi-epic program documents (Epics 50–59, 64–67, 69–85) were sharded the same way, so every authored epic now has exactly one file here.

**Folder layout:**

- `epic-NN-<slug>.md` — one file per epic: its goal, stories and acceptance criteria. This is the file to read, edit and cite.
- `program-<slug>.md` — what a multi-epic program shares and no single epic owns: overview, requirements inventory (FR/NFR/UX-DR), epic list, build order, final validation, retired numbers. Each program file lists its epic files in an **Epic Files** section and in its `epicFiles` frontmatter; each epic file points back through `program` / `programFile`.
- `appendix-a-architecture-remediation.md` — the A1–A5 governance track.
- `index.md` — this registry.

**Why sharded:** keeps each epic file under ~1,000 lines for editor/diff/LLM ergonomics, allows parallel edits without merge conflicts, and lets each epic carry its own status and dependencies in frontmatter.

**Coverage:** 85 epic files for numbers 1–85 and 89–94, plus Epics 86–88 in the unsharded program file `../epics-app-shell-nav-rail.md`. No file exists for 17, 18, 30, 31 and 33 (tracked in `sprint-status.yaml` only, see the Epic List) or for the intentional gap 63; Epic 68 has a file but is superseded by 67. Plus the Architecture Remediation appendix (A1–A5).

## FR Namespacing Convention

The original source files used bare `FR1`, `FR2`, … numbering, which caused **ID collisions** across topic tracks (e.g. main `FR1` ≠ network-effect `FR1` ≠ observation-sourced `FR1`). To preserve unambiguous cross-references inside this index, requirement IDs from topic tracks are referred to with a prefix:

| Track                            | Source file                         | ID prefix in this index                                                                    |
| -------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------ |
| Main product                     | epics.md                            | `FR1`–`FR78` (no prefix)                                                                   |
| Network Effect                   | epics-network-effect.md             | `FR-NE1`–`FR-NE22`                                                                         |
| Observation-Sourced Architecture | epics-observation-sourced.md        | `FR-OS1`–`FR-OS9`                                                                          |
| AI Chat                          | epics-ai-chat.md                    | `FR-AC1`–`FR-AC16`                                                                         |
| Activity Center                  | (Epic 15)                           | `FR-WO1`–`FR-WO6`                                                                          |
| LinkedIn Profile Tab             | (Epic 44)                           | `FR-LT1`–`FR-LT12`                                                                         |
| Semantic Embedding Substrate     | (Epic 45)                           | `FR-SE1`–`FR-SE10`                                                                         |
| Parallel Web Enrichment          | epics-parallel-enrichment.md        | `FR-PE1`–`FR-PE18`                                                                         |
| Architecture-Review Remediation  | program-architecture-remediation.md | `FR-AR`, `NFR-AR`, `UX-DR` (already prefixed in source)                                    |
| macOS Extensions                 | program-macos-extensions.md         | bare `FR1`–`FR26` in source; cite as `FR-MX1`–`FR-MX26` here                               |
| Assistant Front-End              | program-assistant-front-end.md      | `FR-1`–`FR-36` = Assistant PRD (`prds/prd-PersonalFlow-2026-09-08`)                        |
| Evidence Ledger                  | program-evidence-ledger.md          | `FR-EL`, `NFR-EL` (already prefixed in source)                                             |
| Contact-Focused Release          | program-contact-focused-release.md  | `FR-L1`–`FR-L33` in source; cite as `FR-CF1`–`FR-CF33` here (Epic 24 owns `FR-L1`–`FR-L6`) |

⚠️ **Note:** Per-epic files in this folder still reference the **bare FR numbers** as they appeared in the source files (e.g. `epic-19-network-identity-registration.md` references `FR1`, `FR2`, … from its own track). The prefixed form is used **only in this index** to distinguish tracks. If you re-author a per-epic file, you may either (a) keep the bare local IDs and rely on the file's `sourceFile` frontmatter for context, or (b) migrate to the prefixed form for a future cleanup pass.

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

---

## Topic-Scoped Requirements (full lists in source files)

The following requirement sets came from supplemental epic files. Their full text is preserved in `archive/<source-file>` and referenced from each per-epic file's `sourceFile` frontmatter. Summarised here for navigability.

### FR-NE: Network Effect Requirements (Epics 19–22)

22 functional requirements (`FR-NE1` … `FR-NE22`) covering: Clerk-based network join, X25519 key generation, contact-hash publishing to Convex, bloom-filter discovery (FR-NE7–FR-NE9), N+2 introduction request/grant/deny flow with 7-day expiry and 30-day cooldown (FR-NE10–FR-NE16), encrypted introduction card delivery (FR-NE14), and inbox UI (FR-NE17). 15 NFRs covering zero-knowledge relay, E2E encryption (X25519 + HKDF-SHA256 + AES-256-GCM), GDPR right-to-erasure, additive architecture, secure key storage, and strict N+2 boundary.

→ Full inventory: `archive/epics-network-effect.md` (lines 23–111).

### FR-OS: Observation-Sourced Architecture Requirements (Epics 39–43)

9 functional requirements (`FR-OS1` … `FR-OS9`) covering: persisted field provenance from merges (FR-OS1–FR-OS2), per-field-change observation emission within entity-update transactions (FR-OS3–FR-OS4), three-way field-strategy registry — single/multi/manual — with `GoldenRecordBuilder` refactor (FR-OS5–FR-OS6), offline `rebuild-entity-from-observations` admin command with divergence reporting (FR-OS7–FR-OS8), and deferred replay-based merge undo (FR-OS9, see Epic 43). 7 NFRs covering write-latency budget on 16k+ entity DB, transaction atomicity, 10% storage-growth bound at 12 months, no flag-day rollout, read-path isolation, per-strategy test coverage, and observability of write latency.

→ Full inventory: `archive/epics-observation-sourced.md` (lines 23–105).

### FR-AC: AI Chat Requirements (Epic 38)

16 functional requirements (`FR-AC1` … `FR-AC16`) covering: natural-language contact-encounter capture in right-sidebar chat, preview-card confirmation, contact/note/tag creation, multi-turn enrichment, MCP-reusable query patterns, V1-with-current-stack guarantee, enhancement modes when Epics 23/29 land, and NL Knowledge Graph queries.

→ Full inventory: `archive/epics-ai-chat.md` (lines 30–89). BDD acceptance criteria for Stories 38.1–38.4 authored 2026-04-26 — see `epic-38-ai-chat.md`.

### FR-WO: Activity Center Requirements (Epic 15)

6 functional requirements (`FR-WO1` … `FR-WO6`) covering: workflow activity registry with IPC access, sidebar Activity section with up to 3 cards (active + recent), real-time progress via debounced IPC events, status/error/retry handling, navigable artifact links from completed activities, and complete coverage across all background workflows (Gmail scan, LinkedIn import, Apple sync, etc.). Verbatim Epic 15 content is preserved in `epic-15-activity-center.md`. The duplicate `epics-workflow-orchestration.md` was content-identical (whitespace-only diff) and is archived without merge.

### FR-LT: LinkedIn Profile Tab Requirements (Epic 44)

12 functional requirements (`FR-LT1` … `FR-LT12`) covering: in-tab LinkedIn profile display via Electron BrowserView with persistent session partition (FR-LT1–FR-LT3), profile-URL-based loading and search-fallback when no URL is stored (FR-LT4–FR-LT6), opt-in narrow DOM-selector diff for company/job-title only (FR-LT7–FR-LT9), and explicit-confirmation update flow that respects existing employment-relation career-history patterns and emits audit observations (FR-LT10–FR-LT12). 7 NFRs covering display-only privacy, partition isolation, i18n, accessibility, additive architecture, naming conventions, and BrowserView sandboxing.

→ Authored 2026-04-26. Full inventory inline in `epic-44-linkedin-profile-tab.md`. Distinct from Epic 12 (LinkedIn Enrichment via public-data API) and Epic 35 (LinkedIn Plugin Extraction).

### FR-SE: Semantic Embedding Substrate Requirements (Epic 45)

10 functional requirements (`FR-SE1` … `FR-SE10`) covering: typed `EntityEventEmitter` on entity CRUD with post-commit emit semantics and handler isolation (FR-SE1–FR-SE3), `IEmbeddingProvider` interface with model-id/version provenance to support Story 2.4's Ollama-primary fallback chain for embeddings (FR-SE4, FR-SE6), event-driven embedding generation that consumes the bus from Story 45.1 (FR-SE5), `embedding_similar` match-reason population in dedup with cosine-similarity threshold and human-readable UI label (FR-SE7–FR-SE8), and idempotent on-launch backfill for entities created before this epic shipped (FR-SE9–FR-SE10). 7 NFRs covering async-by-default UX, graceful degradation per Story 2.4 silent-fallback, dedup performance preservation (Story 4.1's 30s/1k-entities bar), i18n, snake_case/camelCase boundary, additive substrate semantics, and embedding provenance for future model swaps.

→ Authored 2026-05-07 from architectural audit + brainstorming session. Full inventory inline in `epic-45-semantic-embedding-substrate.md`. Implementation reference: `docs/superpowers/specs/2026-05-07-semantic-dedup-substrate-mvp-design.md`. Depends on Epic 02 (Stories 2.3 substrate, 2.4 fallback chain) and Epic 04 (Story 4.1 dedup pipeline).

### FR-PE: Parallel Web Enrichment Requirements (Epics 46–47)

18 functional requirements (`FR-PE1` … `FR-PE18`) covering: BYOK api_key connection with consent gate and plain-language disclosure (FR-PE1–FR-PE4), write-ahead audit of consent changes and every outbound call with transmitted field list (FR-PE5), user-initiated "Research this contact" with preview-before-send and fixed v1 structured output schema (FR-PE6–FR-PE8), research results as per-field reviewable suggestions with provenance + citations (FR-PE9–FR-PE10), Activity Center visibility (FR-PE11), VIP watchlist-scoped job-change monitoring with lifecycle-safe watches (FR-PE12–FR-PE14), career-history updates via works_at/formerly_at on acceptance (FR-PE15), pause/resume (FR-PE16), cost ledger (FR-PE17), and a hard monthly spend cap with atomic check and watch auto-pause (FR-PE18). 11 NFRs covering contract-tested payload-minimization chokepoint (name/company/title/public-profile-URL only), per-action intent, key confinement to main process, offline degradation, untrusted-response handling (closed Zod schema, plain-text rendering, https-only citations), plugin isolation, i18n/a11y, naming boundary, and battery-friendly polling. First PII-to-cloud integration; preserves FR71's spirit via explicit enablement + per-action intent, never background bulk enrichment.

→ Authored 2026-06-10 from Parallel.ai cost/benefit review + three-round elicitation (Shark Tank, Critical Perspective, Red Team). Full inventory: `archive/epics-parallel-enrichment.md`. Per-epic FR text inline in `epic-60-parallel-contact-research.md` (FR-PE1–11, 17, 18 + all NFRs) and `epic-47-job-change-monitoring.md` (FR-PE12–16, scoped 17/18). Epic 47 depends on Epic 60 foundation stories only; rollout gated by Epic 46's local acceptance-rate metric.

---

## Epic List

### Foundation & MVP

- [Epic 1: Core Contact & Company Management](./epic-01-core-contact-management.md) — _validated_
- [Epic 2: Local AI Infrastructure](./epic-02-local-ai-infrastructure.md) — _validated_
- [Epic 3: Search & Discovery](./epic-03-search-discovery.md) — _validated_
- [Epic 4: Duplicate Detection & Merge](./epic-04-duplicate-detection-merge.md) — _validated_
- [Epic 5: Gmail Integration](./epic-05-gmail-integration.md) — _validated_
- [Epic 6: Privacy, Security & Data Sovereignty](./epic-06-privacy-security.md) — _validated_
- [Epic 7: Settings, Preferences & Updates](./epic-07-settings-preferences-updates.md) — _validated_
- [Epic 8: Onboarding & First-Run Experience](./epic-08-onboarding-first-run.md) — _validated_ (onboarding superseded by Epic 93, 2026-12-07; new work, not a reopen)

### Growth Track

- [Epic 9: Mac Contacts Sync](./epic-09-mac-contacts-sync.md) — _validated_
- [Epic 10: CSV Import/Export](./epic-10-csv-import-export.md) — _validated_
- [Epic 11: Relationship Intelligence](./epic-11-relationship-intelligence.md) — _in progress_ (11.2, 11.3 done)
- [Epic 12: LinkedIn Enrichment](./epic-12-linkedin-enrichment.md) — **superseded** (2026-07-06: 12.1/12.2 delivered by Epic 44; 12.3 parked for future bulk enrichment)

### Vision Track

- [Epic 13: Platform Extensibility](./epic-13-platform-extensibility.md) — **superseded** (2026-07-06: 13.1 subsumed by Epic 32; 13.2 folded into Epic 55.2)
- [Epic 14: Advanced Visualization & Cross-Platform](./epic-14-advanced-visualization.md) — _validated_ (14.1 superseded by Epics 16+30, residual: path-finding/saved views/export; 14.2–14.3 remain vision items)

### Workflow Visibility

- [Epic 15: Activity Center — Unified Workflow Visibility](./epic-15-activity-center.md) — _validated_ (deduplicated with `epics-workflow-orchestration.md`)

### UX & Graph Intelligence

- [Epic 16: UX Graph Experience & Enhanced Command Palette](./epic-16-ux-graph-command-palette.md) — _validated_
- Epic 17: Rich Notes & Backlinks — **done** (tracked in sprint-status.yaml only; no epic file — number reused from former gap)
- Epic 18: Email Content Extraction — _in-progress_ (story 18.1 ready-for-dev; tracked in sprint-status.yaml only; no epic file — number reused from former gap)
- [Epic 61: Network Graph Redesign — Two Focused Modes + Focus-Driven Camera](./epic-61-network-two-mode-graph.md) — **done** (merged to dev via PR #720, 2026-08-07; 6 stories — 61.6 split into 6a–e, 6a into 6a-i/ii/iii, 12 leaf stories total, per-story provenance in sprint-status.yaml; replaces the filter-everything graph with Company + Tag modes and a focus-driven camera; supersedes the graph interaction surface of Epics 11/14/16)

### Network Effect Track

- [Epic 19: Network Identity & Registration](./epic-19-network-identity-registration.md) — _validated_
- [Epic 20: Contact Discovery](./epic-20-contact-discovery.md) — _validated_
- [Epic 21: N+2 Introductions & Permissions](./epic-21-introductions-permissions.md) — _validated_
- [Epic 22: Introduction Inbox & Network Management](./epic-22-introduction-inbox.md) — _validated_

### LLM Upgrade & Licensing

- [Epic 23: Upgrade Local LLM — Gemma 3 1B IT](./epic-23-upgrade-local-llm-gemma.md) — _validated_
- [Epic 24: Premium Feature Licensing](./epic-24-premium-feature-licensing.md) — _validated_
- [Epic 25: Expressive Graph Queries](./epic-25-expressive-graph-queries.md) — _validated_
- [Epic 26: Instant Graph Navigation](./epic-26-instant-graph-navigation.md) — _validated_
- [Epic 27: Smart Graph Visualization](./epic-27-smart-graph-visualization.md) — _validated, descoped_ (2026-07-06: 27.3/27.4 dropped — conflict with Epic 30 Sigma.js migration; 27.1/27.2 remain, 27.2 endpoint reusable as Sigma seed loader)
- [Epic 28: PostHog Telemetry Integration](./epic-28-posthog-telemetry.md) — _validated_
- [Epic 29: Multi-Tier LLM Provider Abstraction](./epic-29-multi-tier-llm-provider.md) — _validated_
- Epic 30: Interactive Knowledge Graph (Sigma.js Migration) — _done_ (closed 2026-10-07: all 5 stories verified in dev via #78; expand/collapse later retired by Epic 61 Story 61.6a-ii; design spec `docs/superpowers/specs/2026-03-18-interactive-graph-sigma-design.md`, stories in sprint-status.yaml; number reused from former gap once MCP work moved to Epic 32)
- Epic 31: Graph Intelligence Layer — _done_ (all 5 stories on dev 2026-03-21: edge encoding, mode-aware layout, community halos, bridge highlighting and degree sizing, legend; 61-6d later retired 31.5's legend filter on purpose; tracked in sprint-status.yaml only, registered there 2026-10-14 by the consistency check)

### MCP & Plugin Architecture

- [Epic 32: MCP Server — AI Agent Access to PersonalFLOW](./epic-32-mcp-server.md) — _validated_ (+2 stories added 2026-06-14 from gbrain analysis: 32.7 `think` draft; 32.8 `gap-analysis` done 2026-10-16, in the maintenance plugin, delegating to Epic 49)
- Epic 33: Closed Alpha Release Readiness — _done_ (all 6 stories in `092c329e1`, 2026-03-22; source `tech-spec-closed-alpha-release-readiness.md`; 33.2 Windows signing regressed and was restored in #942; tracked in sprint-status.yaml only, registered there 2026-10-14 by the consistency check)
- [Epic 34: Plugin Core Infrastructure & Gmail Plugin Extraction](./epic-34-plugin-core-gmail.md) — _validated_
- [Epic 35: LinkedIn Plugin Extraction](./epic-35-linkedin-plugin.md) — _validated_
- [Epic 36: Apple Contacts Plugin Extraction](./epic-36-apple-contacts-plugin.md) — _validated_ (deferred to Phase 2)
- [Epic 37: Outlook 365 Integration Plugin](./epic-37-outlook-365-plugin.md) — **superseded** (2026-07-06: folded into Epic 54, Graph-only Outlook Contacts Sync)

### Conversational AI

- [Epic 38: AI Chat — Conversational Knowledge Graph Assistant](./epic-38-ai-chat.md) — _draft_ (4 stories with BDD ACs authored 2026-04-26)

### Observation-Sourced Architecture (CRDT-Lite)

- [Epic 39: Visible Provenance on Merged Contacts](./epic-39-visible-provenance.md) — _draft_
- [Epic 40: Universal Audit Log for Contact Changes](./epic-40-universal-audit-log.md) — **done** (40.1–40.4, closed 2026-11-23)
- [Epic 41: Field-Strategy Registry Refactor](./epic-41-field-strategy-registry.md) — **superseded** (2026-07-06: absorbed into Epic 52.5 per-field survivorship; 41.4 manual-resolve carries into 52.6)
- [Epic 42: Offline Rebuild & Forensics Tool](./epic-42-offline-rebuild-forensics.md) — _draft_
- [Epic 43: Replay-Based Merge Undo](./epic-43-replay-based-merge-undo.md) — **deferred** (trigger: Epic 40 in production ≥4 weeks AND no NFR violations observed)

### Contact Detail Enhancements

- [Epic 44: LinkedIn Profile Tab in Contact Details](./epic-44-linkedin-profile-tab.md) — _draft_ (3 stories, embedded BrowserView, opt-in diff)

### Semantic Intelligence

- [Epic 45: Semantic Embedding Substrate + Dedup MVP](./epic-45-semantic-embedding-substrate.md) — **done** (verified in code 2026-07-06; 6 stories, event bus + provider abstraction + dedup integration + backfill + cleanup; depends on Epic 02 substrate + Epic 04 consumer)
- [Epic 46: Email Metadata Tag-Based Linking (Subject + To + CC)](./epic-46-email-metadata-tag-linking.md) — _draft_ (8 stories; subject→tag matcher, tagged_with suggestions, co-occurrence anchor, new-tag promotion, inbox filter, opt-out/denylist, undo + provenance audit)

### Web Enrichment Track (Parallel)

- [Epic 60: Parallel Connector Plugin & On-Demand Contact Research](./epic-60-parallel-contact-research.md) — _deferred 2026-12-08, post Contact-Focused Release_ (5 stories with BDD ACs authored 2026-06-10; BYOK, consent-gated, cost-capped; renumbered from Epic 46)
- [Epic 47: VIP Job-Change Monitoring (Parallel)](./epic-47-job-change-monitoring.md) — _deferred 2026-12-08 with Epic 60_ (5 stories; mechanism validation spike first, depends on Epic 60 foundation stories only)
- [Epic 48: Two-Tier Relation Wiring (Structural vs Inference)](./epic-48-two-tier-relation-wiring.md) — _draft_ (5 stories; deterministic no-LLM structural tier + gated inference tier + provenance + backfill; authored 2026-06-14 from gbrain analysis)
- [Epic 49: Profile Gap Analysis — What the Graph Does Not Know](./epic-49-profile-gap-analysis.md) — _done_ (49.5 AC6 closed by Story 32.8 on 2026-10-16; AC13 post-Epic-85 re-check open in deferred-work.md; 49.1 done 2026-10-15 via #933, #948, #955 and #958; 49.2–49.5 story files re-derived from the amended epic in #959; 5 stories; deterministic-first gapAnalysis + rollup + Profile Gaps panel + dismiss/snooze + "What to Fix"; feeds MCP Story 32.8; authored 2026-06-14 from gbrain analysis)

### Architecture-Remediation Program (2026-07)

- **[Epics 50–59: Architecture-Review Remediation](./program-architecture-remediation.md)** — _validated_ (10 epics, 48 stories; authored 2026-07-03 from the 2026-07-02 architecture review + reference-implementations research + issues #563–#576; readiness-checked READY 2026-07-03; sharded into per-epic files 2026-10-08). Execution order **58 → 50 ∥ 51 → 52 → 53 → 54**, 55 parallel-eligible after 50, 59 tail; release checkpoints R1–R4. Epic statuses below are from `sprint-status.yaml` on 2026-10-08.
  - [Epic 50: LinkedIn Capture That Updates, Not Duplicates](./epic-50-linkedin-capture-updates-not-duplicates.md) — **done**
  - [Epic 51: Trustworthy Local AI](./epic-51-trustworthy-local-ai.md) — **done**
  - [Epic 52: One Person, Many Sources — Non-Destructive Identity](./epic-52-non-destructive-identity.md) — **done** (extends 41, uses 45, feeds 53)
  - [Epic 53: Shared Sync Core + Apple Contacts Delta Rework](./epic-53-shared-sync-core-apple-delta.md) — **done**
  - [Epic 54: Outlook Contacts Sync](./epic-54-outlook-contacts-sync.md) — _in progress_
  - [Epic 55: Freshness Cockpit](./epic-55-freshness-cockpit.md) — **done** (complements 47, feeds 49)
  - [Epic 56: Queryable Career History](./epic-56-queryable-career-history.md) — **done**
  - [Epic 57: Capture Health & Diagnostics](./epic-57-capture-health-diagnostics.md) — **done**
  - [Epic 58: Repo Truth — Context Hygiene](./epic-58-repo-truth-context-hygiene.md) — **done** (sequenced first)
  - [Epic 59: LinkedIn DMA Connector (EEA/CH)](./epic-59-linkedin-dma-connector.md) — **done**

### Privacy & Consent Track (2026-08)

- [Epic 62: Consent Asked, Enforced, and Withdrawable](./epic-62-consent-on-activation.md) — **done** (closed 2026-10-15 by sprint-planning: all 6 stories and the retrospective done; the retro's `rejected` verdict overridden by Olivier after its blockers were fixed in #924, #928, #929, #950; retro items 26/27 stay open as Olivier-owned process items. **6 stories, 61 BDD ACs, FR1–FR39**; authored 2026-08-14 from `docs/superpowers/specs/2026-08-13-consent-on-activation-design.md` + two elicitation rounds — Second-Order Thinking collapsed a proposed 2-epic split to 1, Boundary & Edge Case Sweep added FR28–FR31; revised 2026-08-14 against `implementation-readiness-report-2026-08-14.md` — FR32–FR37 and Story 62.6 closed findings F1, F2, F5, F9, then FR38–FR39 closed F3, F6, F10. All assessment findings now closed except F4, F8, F11, which are informational or accepted). Scope Gmail + Mac Contacts; LinkedIn, Calendar and AI-cloud consents explicitly out of scope. Story order **62.1 → 62.2 → 62.3 → 62.4 → 62.5 → 62.6** is load-bearing: the sealed backfill must precede gate strictness, and 62.6 consumes the error codes 62.3/62.4 introduce.

### macOS Extensions Program (2026-08)

- **[Epics 64–67: macOS Extensions Phase 1](./program-macos-extensions.md)** — _in progress_ (4 epics, 23 stories, FR coverage 26/26; authored 2026-08-14 from `specs/001-macos-extensions-phase1/`). Native macOS surface: a `personalFlowBroker` socket/launchd foundation, App Intents + Spotlight, a Share Extension, then App Store launch. Testing and submission prep are embedded in the feature epics rather than deferred to a separate QA epic. Execution order **64 → 65 ∥ 66 → 67**.
  - [Epic 64: personalFlowBroker Foundation](./epic-64-macos-extensions-broker-foundation.md) — **done** (closed 2026-10-07: all 9 stories verified in dev, #814, #830, #911, #914; spec hardened by adversarial review)
  - [Epic 65: App Intents + Spotlight Integration](./epic-65-macos-extensions-app-intents-spotlight.md) — **done** (closed 2026-10-07: all 7 stories verified in dev, #825, #830; the Spotlight discovery blocker still applies at runtime)
  - [Epic 66: Share Extension](./epic-66-macos-extensions-share-extension.md) — _draft_ (4 stories; no implementation commits)
  - [Epic 67: Launch + Post-Launch Monitoring](./epic-67-macos-extensions-launch.md) — _draft_ (3 stories; no implementation commits; file renamed 2026-09-02 from `epic-67-macos-extensions-integration-testing.md`, a name that contradicted both its own contents and the program manifest, then `epics.md`, now `./program-macos-extensions.md`)
  - [Epic 68: App Store Launch](./epic-68-macos-extensions-app-store-launch.md) — **superseded by Epic 67** (duplicate emitted by the same authoring run; rationale in its frontmatter)
- **[Epics 69–73, 77–85: Assistant Front-End](./program-assistant-front-end.md)** — _draft, reconciled 2026-10-05_ (14 epics, 60 stories; Assistant Front-End PRD `prd-PersonalFlow-2026-09-08` FR-1–FR-36 under architecture AD-21..AD-28). One canonical program document. It reconciles three programs written in parallel: AI Agent CLI (69–73, `../archive/epics-ai-agent-cli.md`, now **superseded**), Assistant Proposals (77–79, `../archive/epics-assistant-proposals.md`, now **superseded**) and the Assistant Front-End draft. Registered numbers 69–73 and 77–79 are kept as containers; of their 41 stories, 1 is kept, 27 are amended in place (keys unchanged) and 13 are retired — **69.1, 69.2, 69.4–69.8, 70.3, 71.1, 71.5, 71.7, 72.2, 73.2, never reused**. Draft content fills 9 new stories in those epics and new Epics 80–85. Verdicts with the AD each hinges on: `../reviews/sprint-change-proposal-2026-10-05.md`. Sharded into per-epic files 2026-10-08.
  - [Epic 69: One Command Surface for Every AI Agent](./epic-69-one-command-surface.md) — _draft_ (4 stories; catalog, Settings panel, slim profile, Claude plugin; 69.10 and 69.11 withdrawn 2026-12-07, absorbed into Stories 92.6 and 92.2)
  - [Epic 70: Agents Keep Working While PersonalFLOW Is Open](./epic-70-agents-keep-working.md) — _in progress_ (8 stories, 6 done; stdio proxy, ledger socket, dispatcher, tray; 70.7 decision records first, 70.8 retires the headless path last; 70.9 Windows pipe added 2026-11-25, split from 70.1)
  - [Epic 71: Each Assistant Has Its Own Permissions, and I See What It Did](./epic-71-per-assistant-permissions-activity.md) — _draft_ (6 stories; retitled 2026-10-05; per-host grants, Agent Activity, rate limits, first-use notice)
  - [Epic 72: Sensitive Contacts Stay Private from Agents](./epic-72-sensitive-contacts-private.md) — _draft_ (4 stories; `entity_sensitivity`, `AgentReadScope`, redaction, untrusted-text marking)
  - [Epic 73: Hand Off a Contact to Your AI Agent](./epic-73-hand-off-contact-to-agent.md) — _draft_ (2 stories; hand-off, `.mcpb` Bundle)
  - [Epic 77: Agents Propose, I Decide](./epic-77-agents-propose-i-decide.md) — _draft_ (7 stories; one applier per kind with `before_json`, provenance, batch, writes as proposals, `propose-merge`)
  - [Epic 78: Agents Log What Happened](./epic-78-agents-log-what-happened.md) — _draft_ (3 stories; interactions as observation + signal row, frequency, Agent Sensor)
  - [Epic 79: Let a Trusted Agent Write Directly, and Take It Back](./epic-79-trusted-agent-direct-writes.md) — _draft_ (2 stories; auto-approval + session undo, then Direct per tool)
  - [Epic 80: Every Change Shows Up Live](./epic-80-every-change-shows-up-live.md) — **done** (4 stories, closed 2026-11-23; `GraphChangePort`, AD-28)
  - [Epic 81: Skill Pack v1 with an Eval Harness](./epic-81-skill-pack-eval-harness.md) — _draft_ (4 stories; Cut 2)
  - [Epic 82: Connect Your Assistant — Onboarding and Host Matrix](./epic-82-connect-your-assistant-onboarding.md) — _draft, reshaped 2026-12-07_ (82.1 and 82.3 superseded by Epics 92 and 93, 82.2 retired; only 82.4 stays, after the Contact-Focused Release)
  - [Epic 83: Review Console Triage for an Agent-Fed Inbox](./epic-83-review-console-triage.md) — _draft_ (2 stories; Cut 2; **run `bmad-ux` before dev**)
  - [Epic 84: Zero-Cloud Profile, Experimental](./epic-84-zero-cloud-profile.md) — _deferred 2026-12-07_ (4 stories; Contact-Focused PRD §5; 84.3's method reused by Story 91.6)
  - [Epic 85: Retire Gmail Without Losing Its Signals](./epic-85-retire-gmail-keep-signals.md) — _draft_ (5 stories; Cut 3; FR-36 overridden 2026-12-07: hiding Gmail moved to Epic 89, which supersedes 85.1 and 85.2; 85.3–85.5 stay)
- **[Epics 74–76: Evidence Ledger](./program-evidence-ledger.md)** — _draft_ (3 epics, 24 stories + 3 deferred, FR-EL1–FR-EL33 + inherited PRD and Assistant PRD anchors; epic list 2026-10-02, stories authored and validated 2026-10-03, revised the same day after a party review: the ledger advises survivorship, a job change is a fill, FR80 amended, vocabulary split, below-floor legacy suggestions dropped, FR-EL18/19 deferred; one open item on the DMA weight)
  - [Epic 74: Every Suggested Fact Shows Its Evidence](./epic-74-suggested-facts-show-evidence.md) — _draft_ (12 stories)
  - [Epic 75: Sources Report What They Saw](./epic-75-sources-report-what-they-saw.md) — _draft_ (7 stories; 75.5, 75.6, 75.10 moved to the Deferred section; 75.7 depends on Stories 77.4 and 77.6, and 79.1 for auto-approved writes (was Epics 69–70 until 2026-10-05))
  - [Epic 76: Verified Changes Apply Themselves](./epic-76-verified-changes-apply-themselves.md) — _draft_ (5 stories; depends on Epic 74; 76.5 on Epic 59)
- **Build order — Assistant Front-End (69–73, 77–85)** _(reconciled 2026-10-05; replaces the 2026-10-03 combined order 69 → 70 → 71.1–71.4 → 77 → 71.5–71.8 ∥ 78 → 79 → 72 → 73, kept except where an AD forces a change: Epic 80 precedes any agent write (AD-22/AD-28); 72.1/72.4/72.5 join the Cut 1 read train because `AgentReadScope` is mandatory (AD-22); only 69.3 heads Epic 69 (AD-26); 71.2/71.3 ship with the dispatcher (AD-22/AD-25); 79 no longer waits on retired 71.7 (AD-24))_. **Cut 1:** 70.7 ∥ 80.1 ∥ 69.3 → 70.1 → 72.1 → 70.2 + 71.2 + 71.3 + 72.5 + 72.4 → 70.5 → 70.4 ∥ 70.6 ∥ 69.9 + 71.4 ∥ 71.6 ∥ 71.8 ∥ 71.9 ∥ 72.3 ∥ 80.2–80.4 → 77.6 → 77.1 → 77.2 ∥ 77.3 → 77.4 ∥ 77.5 ∥ 77.7 → 78.1 → 78.2 ∥ 78.3 → 79.1 → 79.2 → 70.8 → 69.11. **Cut 2:** 69.12 → 69.10 ∥ 69.13 ∥ 73.3 → 81 → 82 ∥ 83 ∥ 84 → 73.1. **Cut 3:** 85, no earlier than the release carrying 70, 77 and 78 (FR-36). Readiness: Cut 1 releases as a whole (Alpha Wave 1); until 77.6 lands the proxy serves read tools and `start-personalflow` only, and the interim headless MCP (#901, #905) keeps today's write tools until 70.8 retires it after Epic 77.

### App Shell & Navigation Rail Program (2026-10)

- **[Epics 86–88: App Shell & Navigation Rail](../epics-app-shell-nav-rail.md)** — _readiness: PASS (2026-10-05, night) after the evening re-check's findings and decisions D1–D7 were applied_ (3 epics, 25 stories, 157 BDD ACs after the 87.5 / 87.12 split and the 2026-10-14 87.3 amendment; covers the 8 shell-facing PRD FRs (FR5, FR6, FR40, FR43, FR54, FR58, FR72, FR74), NFR-A1–A5, all 21 architecture requirements and all 241 UX design requirements; authored 2026-10-03 from `ux-designs/ux-PersonalFlow-2026-10-02/` and `architecture/architecture-PersonalFlow-shell-2026-10-03/`; **renumbered 2026-10-05 from 69–71** (69–79 are taken on dev; 80–85 are claimed by the Assistant Front-End reconciliation); see `../reviews/implementation-readiness-report-2026-10-05-app-shell.md`). **Epic 86 done 2026-10-14 (PR #944).** The 2026-10-14 sprint-planning gate rated Epics 87/88 CONCERNS (see `../reviews/implementation-readiness-report-2026-10-14.md`); Story 87.3 was amended the same day (M1, M2) and the program's input paths fixed. The 2026-10-15 gate (`../implementation-readiness.md`) found Epic 87 ready to start. Whole-document format, not sharded. Execution order **86 → 87 → 88**.
  - Epic 86: One shell across Classic and Graph mode (10 stories) — **done** 2026-10-14 (#944) · Epic 87: The new navigation rail — hover-expand, pin, ⌘B (12 stories) · Epic 88: Knowing what runs in the background (3 stories)

### Contact-Focused Release Program (2026-12)

- **[Epics 89–94: Contact-Focused Release](./program-contact-focused-release.md)** — _validated 2026-12-07_ (6 epics, 51 stories; PRD `prd-PersonalFlow-2026-11-25` FR-L1–FR-L33, cited here as FR-CF1–FR-CF33; architecture AD-29–AD-32; UX spines `ux-PersonalFlow-2026-11-26`, UX-DR1–UX-DR72). Hides Gmail, the LinkedIn extension, calendar and Outlook, moves AI to Ollama, connects assistants in one confirmation and rewrites onboarding. Sharded 2026-12-07. Order: 89 ∥ 90 ∥ 91, then 92, 93, 94; cross-epic story links: 91.5 needs 90.4, 91.9 and 92.4 need 90.7.
  - [Epic 89: Only the Sources This Release Supports](./epic-89-only-supported-sources.md) — _validated_ (6 stories)
  - [Epic 90: Contacts In and Found Without Any AI](./epic-90-contacts-without-ai.md) — _validated_ (8 stories)
  - [Epic 91: Local AI Through Ollama](./epic-91-local-ai-through-ollama.md) — _validated_ (11 stories)
  - [Epic 92: Connect an Assistant in One Confirmation](./epic-92-connect-an-assistant.md) — _validated_ (10 stories; absorbs 69.10 and 69.11)
  - [Epic 93: A First Run That Shows Your Own Graph](./epic-93-first-run-own-graph.md) — _validated_ (10 stories)
  - [Epic 94: Upgrade Without Surprises](./epic-94-upgrade-without-surprises.md) — _validated_ (6 stories)

### Appendix A: Architecture Remediation

- [Architecture Epics A1–A5](./appendix-a-architecture-remediation.md) — _draft_ (composition root, transport contracts, domain ownership, data access boundaries, governance)

---

## Numbering Notes

- Epics 31 (Graph Intelligence Layer) and 33 (Closed Alpha Release Readiness) shipped in March 2026 without epic files; this index listed them as unused gaps until 2026-10-15, and `sprint-status.yaml` has tracked them since 2026-10-14. **Do not renumber them** — external references (story files, ADRs, commit messages, the `epic30AddedAt` audit trail) depend on the existing numbering.
- Former gaps 17, 18, 30 were reused by later epics (17 Rich Notes — done, 18 Email Content Extraction, 30 Sigma.js Graph Migration) tracked in `sprint-status.yaml` without epic files here; the 46→60 renumbering (2026-07-06) shows number collisions are a real risk — always check sprint-status.yaml before assigning a number.
- Epic 63 was never authored. `epic-62-consent-on-activation.md` records that "no Epic 63 file exists" and the 2026-08-14 readiness report asserts Epic 62 functions independently of it. Intentional gap — **do not fill it**.
- Epic 68 is **superseded by Epic 67** — both were emitted by the same run (`51b5b81d1`) covering identical launch scope. The number is retained and must never be reused.
- Epics 80–85 were assigned on 2026-10-05 by the Assistant Front-End reconciliation (`../reviews/sprint-change-proposal-2026-10-05.md`); the ceiling was 79. Story numbers retired by that reconciliation (69.1, 69.2, 69.4–69.8, 70.3, 71.1, 71.5, 71.7, 72.2, 73.2) are never reused. Branch `docs/epics-mcp-agent-surface` (2026-09-03) also numbered epics 69–72 and was never registered — do not register it.
- ⚠️ **`epics.md` is a shared filename that every `create-epics-and-stories` run overwrites.** Commit `51b5b81d1` (2026-08-14, macOS Extensions) destroyed the Epics 50–59 program document this way; it was restored from `51b5b81d1^` on 2026-09-02 into `epics-50-59-architecture-remediation.md` (since 2026-10-08: `./program-architecture-remediation.md` plus per-epic files). Since 2026-10-08 no `epics.md` exists at all: each program writes to `epics/program-<slug>.md` and is then sharded into `epic-NN-*.md` files here. The team guard in `_bmad/custom/bmad-create-epics-and-stories.toml` enforces this — never let a run write to bare `epics.md`.
- Epics 89–94 were assigned on 2026-12-07 to the Contact-Focused Release (ceiling was 88). Story numbers 69.10, 69.11 and 82.2 are retired and never reused; 82.1, 82.3, 85.1 and 85.2 are superseded.
- Architecture remediation uses a separate alphanumeric track (A1–A5) and lives in the appendix to keep architectural-governance lifecycle distinct from product-feature lifecycle.
- Per-epic frontmatter carries `status` (`validated` / `draft` / `deferred` / `design-only` / `superseded` / `done`), `dependencies`, and `sourceFile` (audit). Epics sharded from a program also carry `program` and `programFile`; their `sourceFile` names the original program document at commit `f41f55a07` (`git show f41f55a07:<path>` recovers it). Update these as epics evolve.
- Story specs written before 2026-10-08 cite line numbers (`lines 755–767`, `L393-406`) in the program document of the day. Those numbers do not apply to the per-epic files; use the `§ "Story N.M"` heading instead.
