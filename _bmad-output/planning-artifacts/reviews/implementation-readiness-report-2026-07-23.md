---
stepsCompleted:
  [
    'step-01-document-discovery',
    'step-02-prd-analysis',
    'step-03-epic-coverage-validation',
    'step-04-ux-alignment',
    'step-05-epic-quality-review',
    'step-06-final-assessment',
  ]
documentsIncluded:
  epics: '_bmad-output/planning-artifacts/epics/program-architecture-remediation.md (Epics 50-59, active program)'
  prd: '_bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md'
  architecture: '_bmad-output/planning-artifacts/architecture.md'
  ux: '_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md'
  dependencyContext: '_bmad-output/planning-artifacts/epics/index.md (Epics 1-49 + Epic 60 registry, read-only)'
notes: '/bmad-check-implementation-readiness was invoked with argument "61" (no such epic exists; epics run 1-60). User confirmed running the standard whole-project readiness check rather than scoping to a single epic. epics.md (50-59) vs epics/ (1-49, 60) is scope separation, not a duplicate conflict. epics.md.backup-2026-04-26 and archive/epics-*.md ignored as superseded. ux-design-directions.html / ux-design-direction-hybrid.html are exploratory, not canonical UX spec.'
---

# Implementation Readiness Assessment Report

**Date:** 2026-07-23
**Project:** PersonalFlow

## Document Inventory

| Type                               | File                         | Status       |
| ---------------------------------- | ---------------------------- | ------------ |
| Epics & Stories (under assessment) | `epics.md` — Epics 50–59     | ✅ current   |
| PRD                                | `prd.md`                     | ✅ present   |
| Architecture                       | `architecture.md`            | ✅ present   |
| UX Design                          | `ux-design-specification.md` | ✅ present   |
| Historical epic registry           | `epics/` (1–49, 60)          | context only |

No missing documents. No true duplicates (epics.md 50–59 vs epics/ 1–49 + 60 is scope separation; backup and archive files ignored).

## PRD Analysis

### Functional Requirements

**Contact Management**

- FR1: Users can create contacts with structured fields (name, title, company, notes) directly in the Knowledge Graph
- FR2: Users can edit any field on an existing contact entity
- FR3: Users can delete a contact, with all associated relationships, observations, and linked data cascading correctly — full graph propagation guaranteed
- FR4: Users can merge two or more duplicate contacts into a single entity, preserving the union of all relationships and observations
- FR5: Users can view AI-detected duplicate contacts and decide whether to merge, dismiss, or defer each suggestion
- FR6: Users can search for contacts by name, email, company, or any stored observation using text search
- FR7: Users can search for contacts using semantic (meaning-based) search across the full Knowledge Graph
- FR8: Users can view the complete profile of a contact including all relationships, career history, observations, linked entities, and most recent interaction date
- FR9: Users can undo a contact merge operation, restoring the original separate entities

**Company Intelligence**

- FR10: The system can automatically extract and associate company entities from connected Gmail account data during import
- FR11: Users can create and edit company entities with structured fields
- FR12: Users can link contacts to companies with typed relationships (e.g., "works_at", "formerly_at")
- FR13: Users can view all contacts associated with a given company
- FR14: The system can classify companies by inferred attributes (industry, size category) when sufficient data is available — classification accuracy measured against manually labeled test set

**Career History & Relationship Context**

- FR15: Users can record a contact's job history across multiple companies as a timeline of positions
- FR16: Users can view a contact's career history showing company transitions over time
- FR17: Users can add freeform observations (notes, context, meeting notes) to any entity
- FR18: Users can view all observations associated with a contact, company, or relationship
- FR19: Users can view the date of their most recent interaction with any contact

**Graph Intelligence & Network Traversal**

- FR20: Users can traverse the Knowledge Graph to discover multi-degree connections between any two entities
- FR21: Users can explore a contact's or company's network to find indirect connections (2nd and 3rd degree)
- FR22: Users can view the relationship chain between themselves and any entity (e.g., "You → Thomas → SupplierCo → NovaParts")
- FR23: The system can present graph traversal results showing the path and relationship types between entities

**Gmail Integration**

- FR24: Users can connect their Gmail account via OAuth to discover contacts from email history
- FR25: The system can discover contacts, companies, and relationships from connected Gmail account data
- FR26: Users can review and approve contacts discovered through Gmail import before they are added to the graph
- FR27: Users can revoke Gmail access at any time, with clear confirmation of what happens to already-imported data
- FR28: The system can refresh Gmail import to discover new contacts from recent emails

**Local AI & Intelligence**

- FR29: The system can extract structured entities (contacts, companies) from email metadata using on-device AI
- FR30: The system can compute similarity between entities to enable semantic search and duplicate detection
- FR31: The system can detect potential duplicate contacts using similarity analysis
- FR32: The system can operate all AI features using bundled on-device models without any network connectivity
- FR33: The system can fall back between AI providers based on availability, ensuring AI features degrade gracefully
- FR34: All AI-generated suggestions require explicit user confirmation before being applied to the Knowledge Graph

**Privacy, Security & Consent**

- FR35: Users can view exactly where their data is stored (database file path) from within the application
- FR36: Users can view encryption status of their data
- FR37: Users can manage consent per integration (Gmail, Mac Contacts, LinkedIn, future MCP) independently — enabling, disabling, or revoking each
- FR38: Users can view an audit log showing all data flow events (what synced, where, when) including AI processing operations
- FR39: Users can export their complete contact graph in standard formats including vCard and CSV — flat export preserves entities and attributes; graph relationships are not preserved in flat formats
- FR40: Users can use all core features (CRUD, search, graph traversal) without any network connectivity
- FR41: The system securely stores all data locally with encryption and manages credentials using the operating system's native secure storage
- FR42: Users can view recently created or modified entities

**Settings & Application**

- FR43: Users can configure application preferences (language, display settings)
- FR44: Users can view and manage connected integrations from a central settings panel
- FR45: Users can manage user profile information
- FR46: The application can check for, download, and install updates — both automatically and via user-initiated check — notifying the user and applying on next restart

**Growth Capabilities (Post-MVP)**

- FR47: Users can import contacts from Mac Contacts (macOS only) into the Knowledge Graph
- FR48: The system can detect changes in imported Mac Contacts (job changes, phone updates, company moves) and surface them to the user
- FR49: Users can import contacts from CSV files with intelligent field mapping
- FR50: Users can export contacts to CSV with configurable field selection
- FR51: Users can view meeting history linked to contacts from calendar data for relationship context
- FR52: Users can view a relationship strength score based on interaction frequency and recency
- FR53: Users can view a visual timeline of interactions with any contact or company
- FR54: Users can view a network visualization showing how contacts and companies are connected
- FR55: Users can write back changes to Mac Contacts with explicit consent and conflict resolution (bidirectional sync)
- FR56: The system can infer company associations from email body content (Growth AI capability)
- FR57: Users can access recently and frequently visited entities for faster navigation
- FR58: Users can save or bookmark discovered relationship paths for future reference
- FR59: Users can enhance contact and company profiles with publicly accessible LinkedIn profile data (no LinkedIn authentication required from the user), including current job title, company, professional summary, and career history — **amended 2026-07-03**: operates through user-initiated capture in the user's own browser session (Chrome extension and embedded profile tab) plus local AI extraction — per-profile, no bulk crawling, no credential storage; "no LinkedIn authentication required _from PersonalFLOW_"

**Vision Capabilities (Future)**

- FR60: External LLM clients can query PersonalFlow's Knowledge Graph through an MCP server interface with granular access controls
- FR61: Users can receive proactive AI-generated relationship suggestions (e.g., "You haven't contacted X in 90 days") — **amended 2026-07-03**: pulled forward to Growth via the Freshness Cockpit (Epic 55), scoped to verification staleness + interaction recency; broader Vision intelligence scope unchanged
- FR62: Users can explore an interactive graph visualization showing relationship clusters and hidden connections
- FR63: Users can sync contacts bidirectionally with Android devices
- FR64: Teams can optionally share relationship graphs with privacy controls

**Cross-Cutting Capabilities (All Phases)**

- FR65: Users can use the application without creating an account or providing personal information
- FR66: Users can view graph statistics including entity count, relationship count, and growth indicators
- FR67: The system does not collect or transmit usage telemetry unless the user explicitly opts in
- FR68: Users can view plain-language descriptions of what data each integration accesses before enabling it
- FR69: The system displays confidence indicators alongside AI-generated suggestions where applicable
- FR70: The system indicates connectivity status and which features require network access
- FR71: The system does not transmit data to advertising networks, behavioral profiling systems, or third parties — all data processing occurs locally for relationship management purposes only
- FR72: Users can monitor the progress of data import operations including entity count and completion status
- FR73: The application guides new users toward connecting Gmail or adding their first contact through a first-run onboarding experience
- FR74: Users can create a new entity directly from a search context when no existing match is found

**Addendum 2026-07-03 (Architecture-Remediation Program, Epics 50–59) — new Growth capabilities**

- FR75 (Growth): Users can sync their Microsoft 365 / Outlook contacts into the Knowledge Graph via Microsoft Graph delta queries (per-folder deltaLink, tombstones, resync-first). v1 is read + tombstone handling only; write-back to Outlook is a separately-consented, explicitly-scoped later increment. No EWS or Outlook-REST code paths (EWS blocking begins 2026-10-01). Integration boundary: read-only Graph `Contacts.Read` scope · one-way into KG · OAuth consent, revocable, audit-logged.
- FR76 (Growth, EEA/CH only): Users located in the EEA or Switzerland can connect LinkedIn's Member Data Portability API (3rd Party) to pull consented snapshots of their own connections (company + position) on a configurable cadence; snapshots are diffed locally into job-change suggestions (never silent edits). Consent lasts ≤1 year, is revocable, geo-gated, and audit-logged.

Total FRs: **76** (74 base + FR75, FR76 addendum)

### Non-Functional Requirements

**Performance** (table-form targets, not individually numbered in PRD — treated as NFR-P1..P10 for traceability)

- NFR-P1: Modal/dialog load time <200ms (contact profile, edit forms, merge UI — perceived as instant)
- NFR-P2: Text search response <200ms (name, email, company search across full graph)
- NFR-P3: Semantic search response <1s (meaning-based search using similarity computation)
- NFR-P4: Graph traversal (10K entities) <3s (multi-degree network exploration at power-user scale)
- NFR-P5: Graph traversal (50K entities) <5s (enterprise-scale upper bound — triggers scale evaluation if exceeded)
- NFR-P6: Gmail import (100 contacts) <10 minutes (Léa's first-hour journey — import must complete within onboarding window)
- NFR-P7: Entity CRUD operations <100ms (create, update, delete single entities — must feel instant)
- NFR-P8: AI entity extraction <5s per batch (on-device inference for entity extraction from email metadata)
- NFR-P9: AI duplicate detection scan <30s for 1K entities (full-graph similarity scan for duplicate detection)
- NFR-P10: Application cold start <5s to interactive / warm start <2s to interactive
- Degradation policy: if any operation exceeds 2x its target, display a progress indicator; no operation blocks the UI thread — long-running operations run in background with progress feedback (FR71 cross-ref)

**Security & Privacy**

- NFR-S1: All data at rest encrypted using SQLite encryption (AES-256 or equivalent)
- NFR-S2: Encryption keys managed through the operating system's native credential store — never stored in plaintext, never in application config files
- NFR-S3: OAuth tokens (Gmail) stored in OS credential store with scoped permissions — minimum necessary access
- NFR-S4: No data transmitted over the network unless the user has explicitly enabled a specific integration (Gmail, Mac Contacts, Calendar, LinkedIn)
- NFR-S5: All IPC communication between Electron main and renderer processes uses a typed, validated API surface — no arbitrary code execution via IPC
- NFR-S6: Preload script exposes only explicitly defined API methods — no `remote` module, no `nodeIntegration` in renderer
- NFR-S7: All user-provided input sanitized before database operations — no SQL injection vectors
- NFR-S8: Export files written to user-selected directories only — no writes to system directories or temp files containing sensitive data
- NFR-S9: Audit log (FR38) tamper-resistant — append-only within a session, visible to user, not editable by application logic
- NFR-S10: Privacy by Design: zero data collection by default; every data flow requires explicit user action ("silent until activated")

**Data Integrity**

- NFR-D1: Graph consistency — when an entity is updated, all dependent relationships, observations, and cached views reflect the change within the same transaction or operation cycle. No stale references.
- NFR-D2: Cascading delete — when an entity is deleted, all associated relationships, observations, and derived data are removed atomically. No orphaned records.
- NFR-D3: Merge atomicity — contact merge operations (FR4) are atomic. Either the merge completes fully or rolls back entirely. No partial merge states.
- NFR-D4: Undo merge integrity — undo merge (FR9) restores both original entities with all their pre-merge relationships and observations intact.
- NFR-D5: Import idempotency — re-running a Gmail import does not create duplicate entities for contacts already in the graph. Deduplication runs as part of import pipeline.
- NFR-D6: WAL mode enabled for crash resilience — database recovers to last consistent state after unexpected termination.
- NFR-D7: Duplicate rate <5% across the contact base — measured by automated dedup scan against the full graph.
- NFR-D8: Entity extraction accuracy >90% — measured against labeled test data for contact/company extraction from email metadata.
- NFR-D9: Duplicate detection precision >85% — measured by false-positive rate in similarity-based duplicate suggestions.

**Reliability**

- NFR-R1: Application crash does not result in data loss — WAL mode, atomic transactions, and periodic integrity checks ensure recovery to last consistent state
- NFR-R2: Auto-update failure does not prevent application use — update mechanism is non-blocking; users can continue using current version if update fails
- NFR-R3: AI provider failure does not prevent core features — if AI models fail to load, CRUD, search (text-based), graph traversal, and export continue to function normally
- NFR-R4: Network connectivity loss does not interrupt active work — all in-progress operations on local data complete normally; only integration features (Gmail, sync) are affected
- NFR-R5: Database file corruption detected and reported — periodic integrity check on startup with clear user notification if issues found; export-as-backup guidance provided
- NFR-R6: Gmail OAuth token expiry handled gracefully — automatic refresh when possible, clear re-authentication prompt when not, no silent failure

**Scalability (Local Data)**

- NFR-SC1: Search performance degrades linearly, not exponentially, with entity count
- NFR-SC2: Graph traversal depth (2nd, 3rd degree) is the primary scaling challenge — traversal algorithms must handle dense relationship graphs without combinatorial explosion
- NFR-SC3: Memory usage scales proportionally with loaded data — no unbounded memory growth during graph operations
- NFR-SC4: SQLite database file size remains manageable — target <500MB at 50K entities with embeddings
- Scale profile table: 100 entities (entry, all ops <100ms) → 500 (power, search <200ms/traversal <1s) → 1,000 (enterprise, search <500ms/traversal <2s) → 10,000 (heavy user, search <1s/traversal <3s) → 50,000 (upper bound, search <1s/traversal <5s, triggers scale evaluation if exceeded)

**Accessibility**

- NFR-A1: Full keyboard navigation — all features accessible without mouse input. Tab order logical and consistent across all views
- NFR-A2: Screen reader compatibility — semantic HTML structure, ARIA labels on interactive elements, status announcements for async operations
- NFR-A3: Color contrast — text meets WCAG 2.1 AA contrast ratios (4.5:1 normal text, 3:1 large text)
- NFR-A4: Focus indicators — visible focus state on all interactive elements for keyboard users
- NFR-A5: No information conveyed by color alone — icons, labels, or patterns supplement color indicators (e.g., AI confidence not shown only as a color bar)

**Integration Reliability**

- NFR-I1: Gmail OAuth flow completes within 30 seconds including browser redirect — timeout with clear error if exceeded
- NFR-I2: Gmail import is resumable — if interrupted (app crash, network loss), import can resume from last checkpoint without re-processing already-imported contacts
- NFR-I3: Mac Contacts import (Growth) performs pre-import validation — reports expected entity count and potential conflicts before committing
- NFR-I4: All integration errors produce user-readable error messages — no raw API errors, HTTP codes, or stack traces shown to users
- NFR-I5: Integration rate limiting — Gmail API calls respect Google's rate limits with automatic backoff. No user action required for rate limit handling
- NFR-I6: MCP server (Vision) responds to queries within <2s — latency budget: graph query <1s + serialization <500ms + transport <500ms

Total NFRs: **50** (10 Performance + 10 Security/Privacy + 9 Data Integrity + 6 Reliability + 4+1 Scalability + 5 Accessibility + 6 Integration Reliability)

### Additional Requirements

- **Capability Contract binding rule**: "If a capability is not listed [as an FR], it does not exist in the product unless explicitly added" — this makes the FR list the enforceable scope boundary for UX, architecture, and epics.
- **Platform constraints**: macOS 12+ (primary) and Windows 10 1903+ supported; Linux explicitly out of scope.
- **MVP philosophy**: Problem-Solving MVP (brownfield polish) — not greenfield. v1.0.5 codebase, 1,196 source files at PRD authoring time. MVP = stabilize + close gaps, not build from scratch.
- **Solo-developer constraint**: Growth features sequenced one-at-a-time (G1–G10), not parallelized. Shapes epic scheduling and risk tolerance.
- **#1 ship-blocking risk called out explicitly**: graph update/delete propagation reliability (cascading updates/deletes) — flagged as "primary technical risk" before GA.
- **AI governance constraint**: all AI suggestions user-reviewable, never auto-applied (cross-cutting, reinforced by FR34 and NFR-S10).
- **Addendum FR75/FR76 traceability**: PRD explicitly states the architecture-remediation program's full requirement set (FR-AR1–51) lives in `epics.md`, and the PRD addendum "extends the PRD capability contract only where the program exceeds it" — meaning epics.md carries FR-AR-numbered requirements not restated here; Step 3 must cross-check FR-AR1–51 coverage against epics.md directly, not just this PRD.

### PRD Completeness Assessment

- The PRD is internally well-structured and traceable: FRs are explicitly numbered and phase-tagged (MVP/Growth/Vision/cross-cutting), NFRs are grouped by category with measurable targets, and a "Capability Contract" clause makes the FR list the binding scope boundary.
- The PRD is dated 2026-01-28 with a single addendum dated 2026-07-03 — per `project-context.md`'s source-of-truth map and the prior 2026-07-03 readiness report, the PRD **predates the Epics 50–59 program** and was patched, not rewritten, to cover it. FR75/FR76 are covered narrowly; the addendum explicitly defers the bulk of the program's requirements (FR-AR1–51) to `epics.md` rather than restating them in the PRD. This is a structural gap for Step 3: epics.md may carry substantial scope (FR-AR1–51) that has no PRD-side numbered FR, only the addendum's blanket cross-reference.
- No NFR gaps observed for the areas the PRD does cover; NFR-S/D/R/SC/A/I sections are unusually rigorous for a solo-developer project (measurable targets throughout, not vague aspirations).
- Known pre-existing risk (not new to this run): FR75 (Outlook sync) and FR76 (LinkedIn DMA) are each one-line Growth capabilities in the PRD, but each backs a full epic (Epic 54, Epic 59) with much deeper acceptance criteria — Step 3 will need to verify epics.md's elaboration doesn't silently expand scope beyond what FR75/FR76 authorize (PRD Capability Contract clause makes this a real risk, not a formality).

## Epic Coverage Validation

### Scope note

This program (Epics 50–59, in `epics.md`) is remediation + extension work with its own requirement set (FR-AR1–51). PRD FR1–74 coverage belongs to the historical registry (Epics 1–49, in `epics/index.md`). Validation runs four checks, consistent with the methodology established in the 2026-07-03 report.

### Check 1 — PRD FR1–74 covered by the combined corpus

`epics/index.md`'s own "FR Coverage Map" (lines 286–369) maps all of FR1–FR74 to Epics 1–16/23/28. No PRD FR is orphaned. ✅

### Check 2 — Program FR-AR1–51 covered by Epics 50–59

`epics.md`'s "FR Coverage Map" (lines 173–227) maps all 51 FR-ARs (sequential, no gaps) to Epics 50–59; all 9 NFR-ARs are cross-cutting gates; all 7 UX-DRs are enumerated. ✅

### Check 3 — Program ↔ PRD intersection

Unchanged from the 2026-07-03 report's Check 3 findings (Epic 52/53/55/56 advancing FR4/5/15/16/19/48/52/55/61, etc.) — re-verified, still holds. No PRD FR is contradicted by the program.

### 🔴 Check 4 — FR identifier collision (NEW finding, not present in the 2026-07-03 report)

**FR75 and FR76 are each assigned to two unrelated, non-overlapping capabilities in the live corpus:**

| FR       | Assignment A (pre-existing, shipped)                                                                                                                                                        | Assignment B (new, 2026-07-03 addendum)                                                                           |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **FR75** | `epics/index.md` → **Epic 29**, "Multi-tier LLM provider abstraction (in-app SLM, local Ollama, cloud Claude/OpenAI)" — **status: done, all 5 stories done, epic file `status: validated`** | `prd.md` addendum → Outlook/Microsoft 365 contacts sync via Graph delta queries — backs **Epic 54** (in-progress) |
| **FR76** | `epics/index.md` → **Epic 29**, "Natural language Knowledge Graph query via LLM-powered query planning" — **status: done, shipped**                                                         | `prd.md` addendum → LinkedIn DMA connector (EEA/CH) — backs **Epic 59** (status: review)                          |

**How this happened:** `epics/index.md`'s own "FR Namespacing Convention" section (line 69) already warns that the "Main product" track owns the unprefixed `FR1`–`FR78` range — Epic 29 (validated 2026-04-26 merge era) claimed FR75–FR78 for its 5 shipped stories (`epic-29-multi-tier-llm-provider.md` line 13: `**FRs covered:** FR75, FR76, FR77, FR78`). The 2026-07-03 PRD addendum (added to fix the _previous_ readiness report's 3 recommended amendments) picked the next-looking round numbers, FR75/FR76, without cross-checking the sharded registry — only `epics.md`'s own `epicNumberingStartsAt: 50` convention was checked, not the FR-number namespace.

**Blast radius:** Confirmed narrow — `epics.md` (Epics 50–59) never uses the raw `FR75`/`FR76` labels itself; Epic 54 and Epic 59 are both keyed off `FR-AR22/47` and `FR-AR49–51` respectively, so the collision is **contained entirely to `prd.md`** (lines 832, 833, 837 — 3 occurrences). No epics.md, code, or test-suite identifier reuse found.

**Impact:** Real, not cosmetic. The PRD's own binding rule states: _"If a capability is not listed here, it does not exist in the product."_ Two shipped features (multi-tier LLM provider, NL graph query — both `done`/`validated`) and two in-flight features (Outlook sync, LinkedIn DMA) now share the same two FR identifiers. Anyone tracing "FR75" or "FR76" from the PRD gets the wrong capability roughly half the time depending on which document they read.

**Recommendation:** Renumber the PRD addendum's `FR75`→`FR79` and `FR76`→`FR80` (continuing after Epic 29's `FR78`, matching the registry's own numbering convention), and update the 3 occurrences in `prd.md`'s addendum section (lines 832, 833, 837). No changes needed in `epics.md` (never referenced FR75/76) or `epics/index.md` (already correct as the source of truth for FR75–78). This is a **10-minute fix** but should land before the addendum is cited elsewhere (e.g., in a future epics.md revision or external documentation).

### Coverage Statistics

- PRD FRs (base): 74 · covered by combined corpus (Epics 1–49 + 15/16/23/28): 74/74 (100%)
- PRD FRs (addendum): 2 (FR75 Outlook, FR76 DMA as newly assigned) · covered by Epics 50–59: 2/2 (100%) — **but both identifiers collide with pre-existing, shipped FR75/FR76 from Epic 29**
- Program FR-ARs: 51 · covered by Epics 50–59: 51/51 (100%)
- Program NFR-ARs: 9 · UX-DRs: 7 · both fully enumerated and cross-cutting
- Critical findings this step: **1** (FR identifier collision — see Check 4)

## UX Alignment Assessment

### UX Document Status

Found: `ux-design-specification.md` (2026-01 baseline, unchanged since the 2026-07-03 report — confirmed via `git log --since=2026-07-03` on UX-pattern paths: zero commits). Supplemented by UX-DR1–7 defined in `epics.md` (re-verified present and unchanged this run).

### Alignment strengths (re-verified, unchanged from 2026-07-03)

- The spec's core interaction philosophy — "Suggestions Inbox, not auto-import" and "Review-and-Refine vs. Create-and-Manage" — is precisely what UX-DR7 (unified Review Inbox) and the never-silent-edit rule (FR-AR5/20/31/51) implement.
- Duplicate/merge UX is a first-class spec concern; Epic 52.6's why-flagged + star-pick design strengthens it directly.
- Batch controls, confidence-first sorting, and audit-logging of suggestion actions are already specified — Epics 50/59 inherit them without new UX invention.

### Alignment gaps — status update since 2026-07-03

The 2026-07-03 report identified 5 program surfaces with zero UX spec coverage and flagged them as **W-UX1**: advisory, "should get lightweight UX treatment... before their stories start," explicitly **not a program blocker**. Re-checked this run against current implementation status:

| Program surface                                                      | Story      | UX spec coverage                                                | Status now                                   | W-UX1 addressed?                                                                                                                              |
| -------------------------------------------------------------------- | ---------- | --------------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Staleness cockpit (sort/filter, dashboard tile, re-check queue)      | 55.3       | None (0 mentions of "stale"/"staleness"/"reconnect")            | **done**                                     | ❌ No dedicated UX pass found; story ACs specify layout ad-hoc (StatCard, re-check queue) without a design doc                                |
| DMA/Outlook connector consent screens                                | 59.1, 54.1 | None (0 mentions of "DMA"/"data portability"/"member snapshot") | Epic 59: **review** · Epic 54: not started   | ❌ No dedicated UX pass; 59.1's AC is API-validation-focused, not UI-focused                                                                  |
| Diagnostics panel (extraction share, selector failures, sync health) | 57.2       | None                                                            | ready-for-dev (not started)                  | ⚠️ Still time to address — AC10 mitigates by mandating reuse of existing shadcn/ui Settings patterns ("Do not introduce a new design system") |
| Merge-review weight waterfall + star-pick                            | 52.6       | Merge covered generally; explainability display is new          | **done**                                     | ❌ No dedicated UX pass found                                                                                                                 |
| Sync-conflict per-field accept/reject cards                          | 53.2       | "Conflict": 1 mention — not designed                            | **done** (53.1–53.6); 53.7 reopens this area | ❌ No dedicated UX pass found                                                                                                                 |

**Escalation from 2026-07-03's W-UX1**: at the time of the prior report, this was a forward-looking advisory (stories hadn't started). As of this run, **4 of 5 flagged surfaces have already shipped or reached review without the recommended UX design pass** — the gap is no longer hypothetical, it's now embedded in shipped UI. This is not a regression in correctness (no AC was violated; each story's ACs specify enough layout detail to be buildable, generally by reusing existing component patterns), but it means the "why-flagged" merge waterfall, staleness cockpit, and conflict cards were designed inline by the implementing agent/developer rather than through a UX pass — a process gap worth closing before Epic 54/57/59-remaining-work ships the rest, not because anything is broken today.

### UX ↔ Architecture Alignment

- No conflict found between `architecture.md` and the program's UX needs (IPC surfaces and `<200ms` budgets already NFR'd; consistent with W-UX2 from the prior report).
- **Supporting observation (pre-existing, not new)**: `architecture.md` §"New Cross-Cutting Concerns" (line 120) maps FR65–74 to a **different, older FR-to-capability assignment** than the current PRD (e.g., architecture.md's "FR67 = i18n", PRD's current FR67 = "no telemetry by default"; architecture.md's "FR74 = data portability", PRD's current FR74 = "create entity from search"). This is drift from an earlier PRD FR-numbering pass, predates this program, and is out of this step's scope to fix — flagged here for the Summary/Recommendations section as a second, independent FR-numbering hygiene issue alongside the FR75/76 collision (Check 4).

### Warnings

- **W-UX1 (carried forward, escalated)**: 4 of 5 previously-flagged UX gap surfaces have shipped or reached review without a dedicated UX design pass. Recommend a lightweight UX pass for the 2 remaining not-yet-started surfaces (Epic 54 connector consent screens, Epic 57.2 diagnostics panel) before their stories begin, and a light retrospective UX polish pass on the 3 shipped-without-design surfaces (55.3, 52.6, 53.2/53.7) if user feedback surfaces friction. Non-blocking.
- **W-UX2 (unchanged)**: No architecture-UX conflict found for the program's new surfaces.
- **W-UX3 (new)**: `architecture.md`'s FR65–74 mapping is stale relative to the current PRD numbering — independent of the FR75/76 collision (Check 4), same root cause category (FR renumbering without a downstream cross-reference sweep). Recommend a single cleanup pass across both.

## Epic Quality Review

Standards applied: user-value epics, epic independence, no forward dependencies, story sizing, AC testability, just-in-time schema changes, brownfield integration discipline. Scope: Epics 50–59 (the program document under assessment); Epic 60 is part of the historical registry (`epics/`), out of this run's primary scope, consistent with the document inventory in Step 1.

### Compliance checklist (per epic)

| Epic | User value                                                                          | Independent                                                            | Sized                         | No fwd deps                         | JIT schema                     | ACs testable             | FR trace |
| ---- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------- | ----------------------------------- | ------------------------------ | ------------------------ | -------- |
| 50   | ✅                                                                                  | ✅                                                                     | ✅                            | ✅                                  | ✅ (50.2 key backfill only)    | ✅                       | ✅       |
| 51   | ✅ (user + maintainer mix, justified)                                               | ✅                                                                     | ✅                            | ✅                                  | n/a                            | ✅                       | ✅       |
| 52   | ✅                                                                                  | ✅ (Epic 41 contingency in 52.5)                                       | ✅ (52.1 gated by design doc) | ✅                                  | ✅                             | ✅                       | ✅       |
| 53   | ✅ (outcome = O(changes) Apple sync **+ real bidirectional write-back after 53.7**) | ✅ (needs only 52.1/52.2, stated)                                      | ✅                            | ✅                                  | ✅ (53.1 sync_status)          | ⚠️ **See finding below** | ✅       |
| 54   | ✅                                                                                  | ✅ (consumes 53 outputs only; correctly gated in tracking — see below) | ✅                            | ✅ (54.4 explicitly gated/deferred) | n/a                            | ✅                       | ✅       |
| 55   | ✅                                                                                  | ✅ (soft-dep on 50 stated)                                             | ✅                            | ✅ (55.2 degradation clause)        | ✅ (55.1 migration)            | ✅                       | ✅       |
| 56   | ✅                                                                                  | ✅ (56.3 dep on Epic 51 stated)                                        | ✅                            | ✅                                  | ✅ (56.1 reversible migration) | ✅                       | ✅       |
| 57   | ✅                                                                                  | ✅ (57.2 renders 53.6 data defensively)                                | ✅                            | ✅                                  | n/a                            | ✅                       | ✅       |
| 58   | Maintainer value (accepted: Epic 41/42 precedent; agent-context safety)             | ✅                                                                     | ✅                            | ✅                                  | n/a                            | ✅                       | ✅       |
| 59   | ✅                                                                                  | ✅ (52 foundations stated; spike independent)                          | ✅                            | ✅                                  | ✅                             | ✅                       | ✅       |

### New finding this run — Epic 53's AC-testable ✅ from 2026-07-03 didn't catch a wiring gap

Epic 53 (stories 53.1–53.6) was rated fully compliant, including "ACs testable ✅", in the 2026-07-03 report, and all 6 stories carried `done` status. On 2026-07-18, an independent sync-stack audit (`docs/05-implementation/2026-07-18-sync-connector-framework-verification.md §4`) found that **3 of Epic 53's shipped promises were "wired dead"**: the write-back path had no production enqueue call site, the `PolicyDrivenConflictSink` was constructed but never wired into the composition root, and the change-history watch was implemented but never started at plugin load. Story 53.7 (added 2026-07-19) exists specifically to close these gaps and is `ready-for-dev`.

**Why this matters for epic quality standards, not just implementation**: each of the 3 gaps passed unit-level ACs (the code paths existed and worked in isolation) but failed at the **composition-root wiring** level — nothing exercised "is this code actually called in production." This is a blind spot in "AC testable" as a checklist item: an AC can be technically satisfiable and still miss integration wiring. Story 53.7 itself correctly encodes the lesson — AC2 explicitly requires "a composition-root wiring test" for the conflict sink, and the acceptance criteria for the watch and write-back explicitly call out "no engine bypass" and "enabled at plugin load," directly targeting the 3 gaps found.

**Recommendation (process, not blocking)**: for future epics with a "wire a service into the runtime" component (event listeners, queue consumers, composition-root registrations), add an explicit AC requiring a wiring/smoke test that asserts the call site exists in production code — not just that the underlying logic is correct in isolation. This is a real, evidence-based lesson (not speculative), since it already caused one epic reopening.

### Findings

🔴 **Critical violations: none.**

🟠 **Major issues: none.** (Technical-milestone epics and forward dependencies were specifically eliminated during authoring — ADR-E1..E4 — and remain absent on re-check.)

🟡 **Minor concerns (5, 2 carried forward unchanged + 1 carried forward escalated + 1 new + 1 new-this-run):**

1. **Stories 53.1–53.3 are maintainer-value foundation stories inside a user-value epic.** Acceptable pattern; unchanged from 2026-07-03. With 53.7 added, the epic's full user-value delivery point now extends through 53.7 rather than closing at 53.6.
2. **Error-path AC density is uneven**: Epics 53/54 specify failure paths richly; Epics 50/55 lean on happy-path + never-delete rules. Unchanged from 2026-07-03; mitigated by NFR-AR gates and test culture.
3. **Epic 58 is pure maintainer value** — consciously accepted (Epic 41/42 precedent; ADR-E3 rationale). Unchanged.
4. **UX design pass gap (from Step 4, W-UX1) has escalated from advisory to embedded**: 4 of 5 flagged UX-undesigned surfaces (55.3, 52.6, 53.2/53.7, 59.1) have now shipped or reached review without a dedicated design pass, though each story's ACs specify enough layout detail to be buildable via existing component reuse.
5. **(New) AC-testable checklist blind spot for composition-root wiring** — see finding above. Evidence-based (already caused Epic 53's reopening), not speculative; recommend the wiring-test AC pattern for Epic 54's remaining stories (54.1–54.4, not yet started) given they build write-back/OAuth paths similar in shape to what broke in Epic 53.

### Brownfield discipline

- Integration/migration stories present where the program touches existing data: 52.7 (corpus migration + reversible), 53.6 (sync-state cutover on seeded legacy fixture), 55.1 (observation backfill), 53.7 (settings panel reads engine state instead of legacy `apple_sync_state`, consolidating one conflict id-space). ✅
- No starter template required (brownfield); no big-bang schema story exists — every migration is story-local. ✅
- Existing-system protections: `MergeHistoryRepository` continuity (52.2), `DuplicateGroupRepository` flow unchanged (52.4), read-paths-keep-working (52.1), legacy `apple_sync_state` retired only after engine cutover proven (53.6/53.7). ✅

## Summary and Recommendations

### Overall Readiness Status

**READY** — with 1 confirmed defect requiring a cheap, targeted fix, and 3 non-blocking process recommendations. No critical blocker to continued implementation was found. This reaffirms the 2026-07-03 report's READY verdict; none of its 3 recommended PRD amendments introduced a new problem _except_ the FR-number collision below, which was a side effect of applying amendment #1/#2 without a cross-namespace check.

### Critical Issues Requiring Immediate Action

1. **FR75/FR76 identifier collision** (Epic Coverage Validation, Check 4): The PRD's 2026-07-03 addendum assigned `FR75` (Outlook sync) and `FR76` (LinkedIn DMA connector) to numbers already owned by **Epic 29** (`FR75` = multi-tier LLM provider abstraction, `FR76` = NL Knowledge Graph query) — both **shipped and validated**. Fix: renumber the addendum's `FR75`→`FR79` and `FR76`→`FR80` in `prd.md` (3 line occurrences: 832, 833, 837). Confirmed contained to `prd.md` only — `epics.md` never used the raw numbers. ~10-minute fix, no code impact.

### Recommended Next Steps

1. **Fix the FR75/76 collision in `prd.md`** before this addendum is cited elsewhere (a future epics.md revision, external docs, or a new epic referencing "FR75"). Low effort, prevents a real traceability trap.
2. **Sweep `architecture.md`'s stale FR65–74 mapping** (W-UX3) in the same pass — same root cause (FR renumbering without a downstream cross-reference sweep), so fixing both together is more efficient than two separate passes.
3. **Give Epic 54 (Outlook, not yet started) and Epic 57.2 (diagnostics panel, not yet started) a lightweight UX pass before their stories begin** — the last 2 of the 5 originally-flagged UX-undesigned surfaces (W-UX1) that haven't shipped yet; the other 3 (55.3, 52.6, 53.2/53.7) already shipped without one and are non-blocking to revisit later.
4. **Apply a composition-root wiring-test AC pattern to Epic 54's remaining stories** (54.1–54.4): Epic 53's reopening (story 53.7) showed that unit-passing ACs can still miss "is this service actually wired into the runtime" gaps for write-back/event-listener/OAuth-shaped work — exactly the shape Epic 54 is about to build. Cheap insurance given the lesson is already paid for.
5. **(Context, not a document defect)** Epic 59 (LinkedIn DMA Connector) is at `review` status with all 4 stories implemented and reviewed; the one remaining item (AC1 of 59.1) requires a **human action** — LinkedIn Developer Portal business verification and a live OAuth grant — to fully close the validation spike. This is an external dependency, not a planning-artifact gap, but worth surfacing since it's the last blocker on an otherwise-complete epic.

### Final Note

This assessment identified **5 issues** across **3 categories** (1 critical traceability defect, 1 carried-forward+escalated UX process gap, 3 process/documentation recommendations — 2 of which share the FR75/76 collision's root cause). None block continued implementation. The program (Epics 50–59) remains internally coherent: 51/51 FR-ARs covered, 74/74 base PRD FRs covered via the historical registry, no forward dependencies, no technical-milestone epics, and the one epic that needed rework (53) already has its completion story written and ready for development. Address the FR75/76 renumbering before the next planning-artifact revision cites it; the remaining items can be scheduled alongside normal epic work.
