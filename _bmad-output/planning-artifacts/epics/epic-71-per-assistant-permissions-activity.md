---
epicNumber: 71
title: 'Each Assistant Has Its Own Permissions, and I See What It Did'
status: 'draft'
program: 'assistant-front-end'
programFile: './program-assistant-front-end.md'
sourceFile: '_bmad-output/planning-artifacts/epics-assistant-front-end.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 71: Each Assistant Has Its Own Permissions, and I See What It Did

_Retitled 2026-10-05 (was "See Which Agent Did What, and Undo It"); session undo moved to Epic 79._

Each Assistant Host has its own Consent Grant (AD-25). A new host waits, disabled, until the user enables it, and revoking one leaves the others working. Every call is recorded and readable in Agent Activity; runaway assistants are stopped; the first call of a session raises a notice.

**Story order:** 71.2 and 71.3 ship with 70.2, because audit and the gate are dispatcher stages. 71.4, 71.6, 71.8 and 71.9 follow the first served read (70.5).
**Retired (2026-10-05):** 71.1 (identity is the self-asserted `--host`, AD-21/AD-25; the union lives in 69.3); 71.5 (absorbed by the host matrix, 82.1); 71.7 (per-entry snapshot undo — AD-24 makes approved proposals the only change record; see 79.1).

### Story 71.2: Every agent action is recorded with who, what and the outcome

_Amended 2026-10-05 (AD-25): the Agent Activity shape; no spool; the ledger is the only writer._

_Amended 2026-10-27 (ADR-013 sign-off): the AD-25 tuple gains `at` and `profile`; `outcome`/`reason` are one closed union; refusals coalesce in one 10 s window keyed by `(host, reason)` (security spec §0.11 items 2, 5, 6)._

As a user who wants to know what my assistants did,
I want each call recorded with the host, the session, the tool, the outcome and the records it returned — but never my contact data,
So that I can answer "what did Claude look at?" without the audit log becoming a second copy of my contacts.

**Acceptance Criteria:**

**Given** any call through the dispatcher, completed or refused
**When** it is audited
**Then** an `AuditLog` entry is written through `AuditLogService` with `{ at, host_id, session_id, profile, tool, outcome, reason, entity_ids_returned, params_hash }` and never raw params (AD-25, erratum 2026-10-27)
**And** it uses `event_type: 'data_access'` with `metadata_json.action: 'agent_call'`, so the closed `AuditEventType` union does not change

**Given** `params_hash`
**When** it is computed
**Then** it is an HMAC-SHA-256 over canonical params with a per-install key held in `safeStorage` (AD-12) and never exported, so an exported audit log cannot be dictionary-matched against contact names

**Given** refused calls
**When** the same host is refused for the same reason repeatedly
**Then** entries are coalesced per window (AD-22), and a refused call appears in Agent Activity within 1 s (NFR-4)

**Given** an audited call (amended 2026-10-27)
**When** the record is exported
**Then** it carries its own timestamp `at` and the `profile` (full/slim) the session declared at `hello`, without needing the `AuditLog` entity's timestamp

**Given** `outcome` and `reason` (amended 2026-10-27)
**When** a record is written
**Then** each value comes from one closed union in a constants module (the AR-29 codes plus `queue_full`, `session_ceiling`, `invalid`, `not_available_to_hosts`), and a value outside it fails typecheck and the audit test

**Given** refused calls from one host (amended 2026-10-27)
**When** they repeat within 10 s
**Then** they are coalesced in one window keyed by `(host, reason)`, for every refusal reason; a different reason or host opens its own window

**Given** every catalog tool
**When** the audit-privacy test runs with sentinel values in every string parameter
**Then** no audit entry contains a sentinel (NFR-6)

**Given** the proxy
**When** it handles a call
**Then** it writes no audit; only the ledger writes audit rows (AD-2)

**Given** existing entries with `integration: 'mcp'`
**When** Agent Activity reads them
**Then** they are shown as "before upgrade", and the user's own `consent_change` entries for `mcp_*` settings are not shown as agent calls

_Covers: FR-14 (record), NFR-4, NFR-6, AR-23; AD-22, AD-25._

### Story 71.3: Approve each agent the first time it connects

_Amended 2026-10-05 (AD-25): per-host grants and a call-time gate replace the first-connection approval prompt; content from draft 70.2._

As a privacy-conscious user,
I want each assistant to have its own permissions, and a new one to wait until I enable it,
So that enabling one assistant never grants anything to another, and no assistant gets standing access without my say.

**Acceptance Criteria:**

**Given** the migration in this story
**When** it runs
**Then** `agent_host_grants` exists with per-tool mode, the merge line, `redacted_fields` and `summaries_only`, keyed by `host_id`
**And** `IntegrationType` gains `agent_host` in `ConsentService.ts`, its `DEFAULT_SCOPES`, the integration manifest, the renderer copy in `useConsent.ts` and the IPC Zod enum, with `host_id` as a property of one `Consent` entity per host

**Given** an agent call
**When** the gate evaluates it
**Then** it checks `mcp_enabled`, then the host grant, then the tool mode, then the declared profile, from an in-memory cache that every grant or lifecycle write invalidates
**And** a grant or revoke written through the consent settings handler applies to the next call with no restart (FR-12)

**Given** a call from an unknown `host_id`
**When** it reaches the gate
**Then** a disabled pending grant is created and the call returns `HOST_NOT_ENABLED`; the host appears as pending in settings (71.4) and its first call raises the notice (71.9) — there is no blocking prompt (security spec §6.3, withdrawn)

**Given** a fresh install
**When** it starts
**Then** no host is enabled and `mcp_enabled` stays off (FR-11)
**And** an enabled host's defaults are read on, write tools `propose`, Direct off, the merge line off, and redaction of email, phone, notes and observations (FR-12, AD-22, AD-23)

**Given** an upgrade from an install with `mcp_enabled` on
**When** the migration runs
**Then** one grant named "Unnamed host (before upgrade)" is bound to `legacy-unnamed`, with read on, write mapped to `propose` and delete dropped
**And** the `mcp_allow_*` settings are retired and a test pins that no consent path reads them

**Given** the grants table
**When** writers and readers are enumerated
**Then** the consent settings handler is its only writer and the gate its only reader
**And** `consent-single-writer.test.ts` is updated deliberately, `getAllConsents` keeps `agent_host` rows out of the Privacy panel's integration list, and the repository-coverage gate passes

_Covers: FR-11, FR-12 (gate), AR-21, AR-22; AD-25._

### Story 71.4: Revoke a single agent without breaking the others

_Amended 2026-10-05 (AD-25): per-host settings replace per-agent write-level overrides; content from draft 70.8._

As a user,
I want one place to enable, configure and revoke each assistant,
So that I control exactly what each one sees, and revoking one leaves the others working.

**Acceptance Criteria:**

**Given** the AI Agent Access panel (69.9)
**When** it opens
**Then** each known host is listed with enable/revoke, per-tool mode (Off and Propose; Direct shown as not yet available until 79.2), the merge line (Off or Propose), redacted fields and Summaries Only
**And** a change takes effect on the host's next call (FR-11, FR-12)

**Given** the user revokes a host
**When** its next call arrives
**Then** it fails with `CONSENT_REVOKED`, the ledger has sent `notify` to its sessions (70.1), and the host's own configuration (snippet, Bundle, Skill) is untouched

**Given** two enabled hosts
**When** one is revoked
**Then** the other keeps working (test)

**Given** a pending unknown host
**When** the panel opens
**Then** it shows with **Enable** and **Ignore** actions

**Given** an upgraded install
**When** the panel first opens
**Then** a one-time prompt offers to rename or split "Unnamed host (before upgrade)"

**Given** any change on this screen
**When** it is saved
**Then** it goes through the consent settings handler (the single writer of `agent_host_grants`) and is audited as `consent_change`

**Given** the new UI
**When** it renders
**Then** every string uses `useTranslation()`, dialogs have a `DialogDescription`, icon-only buttons have an `aria-label`, and colour is never the only indicator (NFR-12)

_Covers: FR-11, FR-12, UX-DR1; AD-25. The Sensitive toggle is 72.1._

### Story 71.6: Review agent activity in plain language

_Amended 2026-10-05 (AD-25, PRD FR-14): host-keyed entries, "what did the agent see", weekly counter, adjustable retention; content from draft 70.9._

_Amended 2026-10-27 (ADR-013 sign-off): Cut 1 ships the fixed 90 days; this story makes retention adjustable within 30–365 days (security spec §0.11 item 3)._

As a user,
I want an Agent Activity view that tells me in plain sentences what each assistant did and saw,
So that I can check my assistants' work and stop one without reading raw logs.

**Acceptance Criteria:**

**Given** Agent Activity
**When** the user opens it
**Then** calls are listed newest first as sentences from translation keys per tool and outcome ("Claude Code read 12 contacts matching a search", "Codex was refused: this tool is off"), with entity names resolved at render time from `entity_ids_returned`
**And** filter chips by host and outcome update the list, in the visual language of `AuditLogView`

**Given** a call
**When** the user selects it
**Then** "what did the agent see" lists the returned entities; a deleted or merged-away entity shows "no longer exists"

**Given** the panel header
**When** it renders
**Then** it shows a weekly local counter: questions answered, proposals made, and whether a cloud host was enabled (FR-14, NFR-9)

**Given** the panel
**When** the user chooses "revoke this host"
**Then** the host is revoked and its next call fails with `CONSENT_REVOKED`

**Given** audit retention
**When** the user changes it
**Then** the new value replaces the hard-coded 90-day default in `AuditLogService` (NFR-6)
**And** `AuditLogService.cleanupOldEntries` runs at startup and daily (it has no caller today)

**Given** the retention setting (amended 2026-10-27)
**When** the user enters a value
**Then** it is accepted only within 30–365 days, default 90; a value outside the bounds is refused and the previous value is kept

**Given** the panel in en and fr
**When** it renders
**Then** sentences have parity, rows key on the entry id, and paging keeps `check:components` within limits (NFR-12)

_Covers: FR-14, NFR-6, NFR-9, UX-DR2. The "Undo this session" action is added by 79.1._

### Story 71.8: Runaway agents are stopped, and sessions expire

_Amended 2026-10-05 (AD-22, AD-21): limits keyed by host and session. A session ends with its proxy connection, so the idle and lifetime expiry of the old story are dropped; the key is kept._

_Amended 2026-10-27 (ADR-013 sign-off): one rate-limit budget per host, shared by all its sessions; the ceilings are carried per host, so a reconnect neither resets nor multiplies them (AD-22 erratum, security spec §0.11 item 1)._

As a user,
I want PersonalFLOW to stop an assistant that floods it with calls or pulls far more data than a task needs,
So that a misbehaving or compromised assistant cannot copy my whole network.

**Acceptance Criteria:**

**Given** limits keyed by `(host_id, session_id)` and checked before the gate, with defaults of 60 read and 20 write calls per minute per host in one constants module
**When** a host exceeds one
**Then** the call returns `RATE_LIMITED` with retry-after seconds, and the hit is audited at most once per window (NFR-1)

**Given** per-session ceilings on distinct entities returned, bytes and traversals (security spec §2.2 values)
**When** a session reaches one
**Then** further calls return `RATE_LIMITED` with reason `session_ceiling`; a new connection starts a new session but not a new ceiling (amended 2026-10-27, below)

**Given** a host with two open sessions (amended 2026-10-27)
**When** they call in the same minute
**Then** their calls draw on one per-host budget, so together they get 60 reads and 20 writes per minute, not twice that

**Given** a host that has used part of its budget or reached a ceiling (amended 2026-10-27)
**When** it disconnects and reconnects
**Then** the new session continues from the host's existing counts: the per-minute budget is not reset and the distinct-entity, byte and traversal ceilings still apply

**Given** the limiter
**When** its store throws (fault injected through its interface in tests)
**Then** calls are refused as rate-limited — fail closed

**Given** `propose-batch`
**When** it runs
**Then** it counts as one write call

**Given** successful calls under the limits
**When** they complete
**Then** the limiter writes no audit entry

**Given** the heavy tools (`find-duplicates`, `find-path`, `crm-summary`, `gap-analysis`) (amended by user decision 2026-11-24: handed over from Story 70.4, DW-318)
**When** they run
**Then** they are bound by this story's per-session ceilings

_Covers: NFR-1; AD-22._

### Story 71.9: A host's first call in a session raises a notice

_New 2026-10-05 (notice half of draft 70.10)._

As Alex, who works mostly from the assistant,
I want to be told when an assistant starts using PersonalFLOW,
So that the ledger never serves silently.

**Acceptance Criteria:**

**Given** the first call of a session, from an enabled or a pending host
**When** it reaches the ledger
**Then** a non-blocking native notification names the host and links to Agent Activity, including with the window closed (FR-15)

**Given** the notice
**When** it is raised
**Then** it never blocks or delays the call

**Given** the notice text
**When** it renders in en and fr
**Then** it uses translation keys with parity (NFR-12)

_Covers: FR-15, UX-DR3 (notice); AD-25._
