---
epicNumber: 60
title: 'Parallel Connector Plugin & On-Demand Contact Research'
status: 'deferred'
deferredAt: '2026-12-08'
deferredReason: 'Outside the Contact-Focused Release (FR-L21 no cloud AI; AD-31 / FR-L9). See sprint-change-proposal-2026-12-08.md.'
dependencies:
  - 34 # Plugin Core Infrastructure — Plugin, PluginContext, PluginRegistry (shipped)
  - 62 # Consent on activation (done) — createActivationConsentGate, ADR-0038
  - 54 # Outlook plugin — strict-boundary precedent, ADR-0040
relatedEpics:
  - 6 # Privacy, Security & Data Sovereignty — consent/audit patterns this epic extends
  - 12 # LinkedIn Enrichment — adjacent enrichment concept (public-data API)
  - 15 # Activity Center — research task cards (Story 60.5)
  - 24 # Premium Feature Licensing — candidate premium feature; design must not preclude gating
  - 47 # VIP Job-Change Monitoring — consumes this epic's foundation stories
  - 62 # Consent on activation — Parallel consent is an activation consent
  - 74 # Evidence ledger (74–76, backlog) — provenance model for 60.4 / FR-PE10
  - 77 # Agents Propose, I Decide — proposal inbox model for 60.4 / FR-PE9
  - 86 # App shell (done) — hosts the Activity Center for 60.5 / FR-PE11
  - 89 # Only supported sources — Parallel is outside the release's source list
sourceFile: 'archive/epics-parallel-enrichment.md (authored 2026-06-10 from Parallel.ai cost/benefit review + three-round elicitation: Shark Tank, Critical Perspective, Red Team)'
authoredAt: '2026-06-10'
---

## Epic 60: Parallel Connector Plugin & On-Demand Contact Research

Users can connect Parallel.ai with explicit consent and, with one click from a contact's profile, commission cited web research on that contact — previewing exactly what data is sent and what it costs, then reviewing results as accept/dismiss suggestions before anything touches the Knowledge Graph. Ships the shared Parallel connector plugin (API-key auth, consent gate, audit, cost ledger + spend cap) as its enabling stories, following the Epic 34 plugin-core precedent.

This is PersonalFLOW's **first integration that transmits contact PII to a third-party cloud API** (name, company, job title, and — when present — a user-curated public profile URL; nothing else). The epic therefore inherits and extends NFR-S4 (no transmission without explicit enablement), FR37 (per-integration consent), FR38 (audit log), and FR34 (AI suggestions require explicit confirmation). FR71's no-third-party-transmission policy is preserved in spirit: transmission occurs only under explicit user enablement and per-action intent — never for advertising, profiling, or background bulk enrichment.

**FRs covered:** FR-PE1 through FR-PE11, FR-PE17 (cost ledger + research costs), FR-PE18 (spend-cap setting + hard block) — defined inline below
**NFRs covered:** NFR-PE1 through NFR-PE11 — defined inline below; shared with Epic 47
**Hard dependencies:** Epic 34 (Plugin Core Infrastructure — shipped)
**Standalone check:** ✅ Complete value chain (connect → research → review → accept) with no dependency on Epic 47.

### Design Principles & Guards

1. **Non-goals (explicit):** BYOK-first by design — the user supplies their own Parallel API key and bears the marginal cost transparently. A managed-key, proxy, or resale model is OUT OF SCOPE for this track: it would require a server and billing relationship, contradicting FR65 (no account required) and the local-first architecture. Epic 24 licensing may revisit a managed offering later; stories must not design toward a proxy.
2. **Vendor isolation:** The Parallel HTTP client (Task + Monitor endpoints) stays plugin-internal behind a thin interface; a future provider swap (or Parallel pricing/API change) must never touch core services or any code outside the plugin boundary (sharpens NFR-PE6). **Designated swap candidate: Exa** — structured deep research via `/search` deep-reasoning mode with `output_schema` + citations (Task API equivalent) and Monitors at $15/1k requests (Monitor API equivalent; webhook-first delivery, so the polling adaptation in Story 47.3 applies). Secondary no-new-vendor option: reuse Epic 29's opt-in cloud-AI consent surface (Claude/OpenAI web-search tools) for research, with Task-batch re-research for detection. B2B data-broker APIs (People Data Labs, Apollo, Clearbit-style person databases) are explicitly REJECTED: brand-incompatible with PersonalFLOW's privacy promise and legally fragile (Proxycurl shut down after LinkedIn legal action).
3. **Go/no-go signal for Epic 47:** This epic surfaces a local, user-visible acceptance-rate metric on research suggestions (e.g., "9 of 12 researched fields accepted") — no telemetry dependency. This is the concrete feedback mechanism informing whether and how Epic 47 rolls out.
4. **Scope guards:** V1 research uses a fixed, small output schema — current position, company, public links/profile URLs, and recent notable items (as observations) — no open-ended field mapping. FR-PE11 (Activity Center integration) is the designated de-scope valve: if the epic exceeds ~7 stories, it ships as a fast-follow and v1 research progress is shown in-dialog.
5. **Consent and boundary (2026-12-08):** Parallel consent is an Epic 62 activation consent (`createActivationConsentGate`, ADR-0038 / ADR-0040) and is never granted by the connect call. The plugin follows the Outlook strict-boundary shape: no `src/services` or `src/repositories` import, host types via `src/plugins/core`, a per-plugin boundary test.

### Functional Requirements (this epic)

FR-PE1: Users can connect Parallel.ai as an integration by entering an API key, which is validated against the Parallel API and stored exclusively in the OS credential store
FR-PE2: The Parallel integration is disabled by default; no network call to Parallel.ai occurs until the user explicitly enables the integration and grants consent
FR-PE3: Users can view a plain-language disclosure of exactly which fields are sent to Parallel.ai, for what purpose, and at what cost, before enabling the integration
FR-PE4: Users can disconnect the Parallel integration at any time; disconnecting deletes all remote Monitor watches, removes the stored API key, and halts all outbound calls
FR-PE5: Every consent change and every outbound Parallel API call is recorded in the audit log using write-ahead semantics — an intent entry before the network call and a completion entry after — with each entry recording the actual transmitted field list (timestamp, action type, contact, fields transmitted)
FR-PE6: Users can trigger "Research this contact" on demand from a contact's detail view — research runs only on explicit user action, never automatically or in the background
FR-PE7: Before submission, users see a preview of the exact query payload (name, company, job title, plus a stored public profile URL when present as disambiguator — nothing else) with estimated per-request cost, and can cancel without any data leaving the device
FR-PE8: The system submits the research query to the Parallel Task API with a structured output schema and retrieves results with source citations
FR-PE9: Research results land as reviewable AI suggestions with per-field accept/dismiss; no result modifies the Knowledge Graph without explicit user acceptance (re-plan note 2026-12-08: re-base on the Epic 77 proposal model)
FR-PE10: Accepted research fields are written with provenance observations recording source (Parallel research), citation URLs, and retrieval timestamp (re-plan note 2026-12-08: provenance as observation or Evidence Ledger entry, Epics 74–76, decided at re-plan)
FR-PE11: Research tasks appear in the Activity Center with progress, completion, failure, and retry states (re-plan note 2026-12-08: the Activity Center is hosted by the Epic 86 shell; re-check the card host)
FR-PE17: Users can view per-action and cumulative API cost figures for research and monitoring activity
FR-PE18: Users can set a monthly spend cap for the Parallel integration; outbound calls are hard-blocked once the cap is reached, and Monitor watches auto-pause with a user notification (visibility ≠ control — the cap is a hard guard, not a dashboard). Cap check and ledger write are atomic; overshoot is bounded to already-in-flight requests

### Non-Functional Requirements (shared with Epic 47)

- NFR-PE1: **Data minimization** — only name, company, job title, and (when present) a user-curated public profile URL are ever transmitted to Parallel.ai; email addresses, phone numbers, notes, observations, and relationship data never leave the device. Enforced mechanically, not aspirationally: all outbound payloads pass through a single whitelisting payload-builder chokepoint covered by a contract test asserting no key beyond the four allowed fields can appear
- NFR-PE2: **Per-action intent** — outbound calls occur only from an explicit user action (research click) or explicit standing consent (watchlist membership); extends NFR-S4
- NFR-PE3: API key stored via OS credential store (NFR-S3 pattern); never written to SQLite, logs, exports, or crash reports
- NFR-PE4: **Offline degradation** — when offline, Parallel features are visibly disabled with connectivity indication (FR70); all core app functionality unaffected (NFR-R4)
- NFR-PE5: Parallel API failures produce user-readable errors (NFR-I4), never leave partial state in the Knowledge Graph, and respect rate limits with automatic backoff (NFR-I5 pattern)
- NFR-PE6: **Plugin isolation** — implemented as a Plugin under the strict boundary of ADR-0040, accessing core services only via PluginContext (no `src/services` or `src/repositories` import, type-only included); enforced by a per-plugin boundary test, not lint alone
- NFR-PE7: All user-facing strings via i18n useTranslation(); accessibility per WCAG 2.1 AA checklist (DialogDescription, aria-labels, keyboard navigation)
- NFR-PE8: snake_case backend / camelCase frontend, transformed only at IPC handlers
- NFR-PE9: Monitor polling is battery- and network-friendly — scheduled via the SQLite-backed job queue, bounded frequency, suspended when paused or offline
- NFR-PE10: **Untrusted responses** — research and monitor results are untrusted web content: validated against the closed v1 Zod schema with length caps, rendered as plain text only (never HTML/rich text), citation links restricted to https and opened via the external browser (extends NFR-S7)
- NFR-PE11: **Key confinement** — the API key never crosses the IPC boundary to the renderer; all Parallel HTTP calls originate in main-process plugin code; the key is redacted from all error objects and log output (contract-tested)

---

### Story 60.1: Connect Parallel.ai with Explicit Consent

As a privacy-conscious PersonalFLOW user,
I want to connect my own Parallel.ai API key through an explicit, fully-disclosed consent flow,
So that web research capability exists only when I have deliberately enabled it and I understand exactly what will be shared before anything is shared.

**FRs covered:** FR-PE1, FR-PE2, FR-PE3, FR-PE4 (key removal + call halt; remote watch deletion completes in Story 47.3), FR-PE5 (consent events)
**Depends on:** None (first story; builds on shipped Epic 34 plugin core)

**Acceptance Criteria:**

**Given** a fresh installation with the Parallel integration never enabled
**When** the user opens the Integrations settings panel
**Then** a Parallel.ai section appears with status "Not connected" and a plain-language disclosure stating exactly which fields can be transmitted (name, company, job title, and a stored public profile URL when present), for what purpose, and the per-request cost model (FR-PE3)
**And** no `parallel:*` code path can reach the network while disconnected (FR-PE2)

**Given** the user enters a Parallel API key and clicks Connect
**When** the key validates successfully against the Parallel API
**Then** the key is stored exclusively in the OS credential store via SecureStorage (FR-PE1, NFR-PE3)
**And** the key is never written to SQLite, log output, exports, or error objects (NFR-PE11, verified by a contract test)
**And** a `consent_change` audit event is recorded (FR-PE5)
**And** an invalid key produces a user-readable error with no state change (NFR-PE5)

**Given** a connected integration
**When** the user disconnects it
**Then** the key is removed from the credential store, the integration is disabled, all outbound calls halt, and an audit entry is recorded (FR-PE4)

**Given** the plugin architecture
**When** the Parallel plugin registers
**Then** it implements IConnectorPlugin with authMethod `api_key` and the new sourceType `'enrichment'` (additive union extension)
**And** it accesses core services only via PluginContext under the ADR-0040 strict boundary — the plugin's boundary test passes (NFR-PE6)
**And** all Parallel HTTP calls originate in main-process plugin code; the API key never crosses the IPC boundary to the renderer (NFR-PE11)

**Given** the device is offline
**When** the user views the Parallel settings section
**Then** connect/research affordances are visibly disabled with connectivity messaging (NFR-PE4, UX-PE7)
**And** all strings use i18n keys and the dialog meets the accessibility checklist (NFR-PE7)

---

### Story 60.2: Cost Ledger & Monthly Spend Cap

As a cost-conscious user,
I want every Parallel API call priced into a local ledger with a monthly spend cap I control,
So that web research can never generate surprise costs — the cap is a hard guard, not a dashboard.

**FRs covered:** FR-PE17 (ledger foundation + display), FR-PE18 (cap setting + hard block)
**Depends on:** Story 60.1 (plugin + settings section exist)

**Acceptance Criteria:**

**Given** the Parallel plugin is connected
**When** any outbound call site records cost
**Then** a local ledger row is written (snake_case: timestamp, action_type, processor, cost_usd, entity_id reference) through the same chokepoint all future call sites must use (FR-PE17)

**Given** the Integrations settings panel
**When** the user views the Parallel section
**Then** the current month's cumulative spend and a per-action cost history are displayed (UX-PE4)
**And** the monthly spend cap is editable with a modest default (e.g., $5/month)

**Given** the monthly cap has been reached
**When** any outbound Parallel call is attempted
**Then** the call is hard-blocked BEFORE any network send and the user is notified with the reason (FR-PE18)
**And** the cap check and ledger write happen atomically in one SQLite transaction — overshoot is bounded to already-in-flight requests (FR-PE18)

**Given** a month rollover
**When** the first call of the new month is attempted
**Then** the cap window resets while historical ledger rows are retained
**And** snake_case/camelCase transformation happens only at the IPC handler (NFR-PE8); all strings i18n (NFR-PE7)

---

### Story 60.3: "Research this Contact" — Preview, Send, and Track

As a user preparing to meet a contact,
I want to commission cited web research on that contact with a full preview of what is sent and what it costs,
So that I get a meeting-ready brief without ever sharing more than I explicitly approved.

**FRs covered:** FR-PE5 (write-ahead outbound-call audit), FR-PE6, FR-PE7, FR-PE8
**Depends on:** Story 60.1 (connection + consent), Story 60.2 (ledger + cap)

**Acceptance Criteria:**

**Given** a connected integration and an online device
**When** the user views a contact's detail view
**Then** a "Research this contact" action is visible (FR-PE6)
**And** when disconnected or offline the action is disabled with a stated reason (NFR-PE4, UX-PE7)

**Given** the user clicks the research action
**When** the preview dialog opens
**Then** it displays the EXACT payload to be transmitted — name, company, job title, and the stored public profile URL when present, nothing else — plus the estimated per-request cost, with a cancel affordance (FR-PE7, UX-PE1)
**And** cancelling produces zero network traffic

**Given** the outbound payload is built
**When** any research request is serialized
**Then** it passes through the single whitelisting payload-builder; a contract test asserts no key beyond the four allowed fields can ever appear (NFR-PE1)

**Given** the user confirms the preview
**When** the request executes
**Then** a write-ahead audit intent entry is recorded BEFORE the network call and a completion entry after, each recording the actual transmitted field list (FR-PE5)
**And** the cap check + ledger entry from Story 60.2 gate the send (FR-PE17, FR-PE18)

**Given** the Task API responds
**When** the response is processed
**Then** it was requested against the fixed v1 structured output schema (current position, company, public links, recent notable items) (FR-PE8, scope guard)
**And** the response is Zod-validated against the closed schema with length caps; an invalid response yields a user-readable error and no partial KG state (NFR-PE10, NFR-PE5)
**And** rate limits are respected with automatic backoff (NFR-PE5)

**Given** a research task is running
**When** the user keeps the dialog open
**Then** task lifecycle states (queued / running / complete / failed) are shown in-dialog (Activity Center integration arrives in Story 60.5)

---

### Story 60.4: Review Research Results as Suggestions

As a user who commissioned research,
I want results to arrive as per-field suggestions with citations and confidence,
So that nothing enters my Knowledge Graph without my explicit field-by-field acceptance.

**FRs covered:** FR-PE9, FR-PE10, go/no-go acceptance-rate metric
**Depends on:** Story 60.3 (research results exist)

**Acceptance Criteria:**

**Given** a completed research task
**When** results are ingested
**Then** they land in the Suggestions Inbox as suggestions of the new `web_research` type (closed-enum extension via PR review) with per-field accept/dismiss (FR-PE9, UX-PE2)
**And** no field touches the Knowledge Graph until explicitly accepted

**Given** the user accepts a field
**When** the KG is updated
**Then** a provenance observation is written recording source (`parallel_research`), citation URLs, and retrieval timestamp (FR-PE10)

**Given** any suggestion is displayed
**When** the user reviews it
**Then** a confidence indicator and tappable citation links are shown (UX-PE3, FR69 pattern)
**And** citation links are https-only, display their full domain, and open in the external browser (NFR-PE10)
**And** all result content renders as plain text only — never HTML or rich text (NFR-PE10)

**Given** the research subject's identity is ambiguous (low identity confidence)
**When** the suggestion is displayed
**Then** an explicit "is this the right person?" treatment blocks field acceptance until the user confirms the identity (UX-PE3)

**Given** suggestions are accepted or dismissed over time
**When** the user views the Parallel settings section or the inbox summary
**Then** a locally-computed acceptance-rate metric is visible (e.g., "9 of 12 researched fields accepted") with no telemetry dependency — the Epic 47 go/no-go signal

**Given** the user dismisses all fields of a result
**When** the inbox updates
**Then** the KG is untouched and the dismissed suggestion is retained for later review

---

### Story 60.5: Research Tasks in the Activity Center

As a user running research in the background,
I want research tasks visible in the Activity Center,
So that I can track, retry, or navigate to results without keeping a dialog open.

**FRs covered:** FR-PE11 (designated de-scope valve — fast-follow eligible if the epic exceeds ~7 stories)
**Depends on:** Story 60.3 (research task lifecycle exists)

**Acceptance Criteria:**

**Given** a research task is submitted
**When** it runs
**Then** it is registered in the Epic 15 workflow activity registry and appears as an Activity Center card with real-time progress (FR-PE11, UX-PE6)

**Given** a completed research task
**When** the user clicks the card's artifact link
**Then** they navigate to the resulting suggestions in the inbox

**Given** a failed research task
**When** the user clicks retry
**Then** the preview-confirm dialog is shown again — retry never silently re-sends data — and a fresh write-ahead audit + ledger entry is produced (FR-PE5, FR-PE17)

**Given** the Activity Center is unavailable or the story is de-scoped to fast-follow
**When** research runs
**Then** the in-dialog progress from Story 60.3 remains fully functional as the fallback
