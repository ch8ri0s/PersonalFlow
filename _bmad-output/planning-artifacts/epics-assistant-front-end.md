---
stepsCompleted: [1, 2, 3, 4]
program: assistant-front-end
status: reconciled
reconciled: '2026-10-05 — bmad-correct-course, sprint-change-proposal-2026-10-05.md (approved by Olivier, decisions D1–D5). This is the canonical program document for Epics 69–73 and 77–85. It supersedes epics-ai-agent-cli.md (Epics 69–73) and epics-assistant-proposals.md (Epics 77–79), which stay on dev as history. Story rule: a story is amended in place (key kept) when its user outcome survives AD-21..AD-28 and it keeps work of its own; otherwise it is withdrawn and its number retired, never reused.'
epicNumberCeiling: 85 # 79 verified 2026-10-05 against sprint-status.yaml, epics/index.md, git log --all and open PRs; 80–85 assigned by this reconciliation. Branch docs/epics-mcp-agent-surface (2026-09-03) also used 69–72 and was never registered.
epics: [69, 70, 71, 72, 73, 77, 78, 79, 80, 81, 82, 83, 84, 85]
storyCount: 60
retiredStoryNumbers:
  [
    '69.1',
    '69.2',
    '69.4',
    '69.5',
    '69.6',
    '69.7',
    '69.8',
    '70.3',
    '71.1',
    '71.5',
    '71.7',
    '72.2',
    '73.2',
  ]
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/prd.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/addendum.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/architecture-overrides-2026-10-03.md
  - _bmad-output/planning-artifacts/architecture.md
  - docs/architecture-decisions/ADR-013-external-agent-surface.md
  - docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md
  - _bmad-output/planning-artifacts/research/technical-local-first-mcp-host-compatibility-2026-10-03/research.md
  - _bmad-output/planning-artifacts/architecture/architecture-PersonalFlow-assistant-front-end-2026-10-03/HANDOVER.md
  - _bmad-output/planning-artifacts/epics-ai-agent-cli.md
  - _bmad-output/planning-artifacts/epics-assistant-proposals.md
  - _bmad-output/planning-artifacts/epics-evidence-ledger.md
  - _bmad-output/planning-artifacts/sprint-change-proposal-2026-10-05.md
---

# PersonalFLOW — Epic Breakdown: Assistant Front-End

## Overview

This document breaks the Assistant Front-End PRD (`prd-PersonalFlow-2026-09-08`) into epics and stories under architecture spine AD-1 to AD-28. It is the reconciled form of three programs written in parallel between 2026-10-02 and 2026-10-04:

- the AI Agent CLI program (Epics 69–73), written before AD-21..AD-28;
- the Assistant Proposals program (Epics 77–79), written before AD-21..AD-28;
- the Assistant Front-End draft (47 stories), written against AD-21..AD-28 under provisional numbers.

The registered numbers 69–73 and 77–79 are kept as containers. The draft's content is folded into them and into six new epics, 80–85. Per-story verdicts, the ADs they hinge on and the draft → reconciled map are in `sprint-change-proposal-2026-10-05.md` §4.

There is no UX contract for this PRD. Stories carry PRD-level UX acceptance criteria, and Epics 82 and 83 are gated on a `bmad-ux` run before development.

FR identifiers are the PRD's own (FR-1 to FR-36). Where `architecture-overrides-2026-10-03.md` changes a requirement, the change is marked inline with `⟶ override`, and the override wins. Requirements carried from the superseded programs are listed as `CA-n`.

**Reconciliation decisions (Olivier, 2026-10-05).**

- **D1.** This document is canonical; the two superseded program documents carry a banner and a disposition table and are not edited further.
- **D2.** The shipped tool names stay: `record-interaction` is AD-23's `add-interaction`, and `remove-relation` (end branch only) is AD-23's `end-relation`. The spine records the erratum.
- **D3.** The `pflow` CLI leaves the program. Its DB-opening standalone mode is retired with the headless path (Story 70.8). It is not packaged, so no shipped user depends on it. A CLI as a second wire client is in the spine's Deferred table.
- **D4.** Pattern-based prompt-injection stripping stays as defense in depth behind AD-22's `{ text, origin, authored_by }` marking (Story 72.3).
- **D5.** AD-21's current-user-only DACL for the Windows pipe stands; Story 70.1 carries a feasibility criterion.

**Baseline already on dev (verified 2026-10-05; do not re-plan).**

| Capability                                                                                                                                                                                   | Where                                                                               | Status                                               |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Headless stdio MCP server, tool plugins `contacts` / `graph` / `maintenance` / `relationships`, 3 prompts                                                                                    | `src/mcp/server.ts`, `src/mcp/plugins/**`                                           | shipped; retires in 70.8                             |
| MCP opens the DB read-only and skips the audit write when it is not the writer; `merge-contacts` unregistered                                                                                | PRs #901, #905 (ADR-013 Amendment 2026-10-04)                                       | shipped (interim)                                    |
| `delete-contact`, `remove-relation` registered in the `delete` category, default off                                                                                                         | `src/mcp/audit.ts` `MCP_TOOL_CATEGORIES`                                            | shipped; unregistered by 69.3                        |
| `propose-contact` (one person, `ContactSuggestionPipeline`, `source_context: 'mcp-agent'`), `record-interaction` (direct write to `contact_interactions`, no content), `triage-inbox` prompt | `dffda3365`                                                                         | shipped; re-routed by 77.1 and 78.1                  |
| Master gate `mcp_enabled` + per-category consent `mcp_allow_*`                                                                                                                               | `src/mcp/consent.ts`                                                                | shipped; replaced by 71.3                            |
| Skill generated from the live tool catalog, sync-tested                                                                                                                                      | `src/mcp/skill/*` (#840)                                                            | shipped; re-sourced by 69.11                         |
| stdout guard; single launch-config source                                                                                                                                                    | `src/mcp/stdioGuard*.ts` (#843); `src/electron/mcp/mcpLaunchConfig.ts` (#737, #847) | shipped                                              |
| Writer lock                                                                                                                                                                                  | `src/database/dbWriterLock.ts`                                                      | shipped; `mcp` holder branch retires in 70.8         |
| `pflow` CLI, standalone only, opens the DB through `headlessInit`; not in `electron-builder.config.cjs` `files`                                                                              | `src/cli/**`                                                                        | shipped in source only; DB mode retires in 70.8 (D3) |
| Suggestions Inbox, approve / dismiss / defer / bulk; dismissed-email blocklist                                                                                                               | `src/repositories/aiSuggestion/*`, `SuggestionBlocklistService`                     | shipped                                              |
| Envelope contracts `IEmailHeaderEmittingPlugin`, `IScanCapablePlugin`; `contact_interactions`; `JobChangeHintService`                                                                        | `src/plugins/core/`, migrations `20260713010000`, `20260713050000`, Story 55.6      | shipped                                              |
| Activation consent store (`ConsentService`, `integration_type`-keyed)                                                                                                                        | Epic 62                                                                             | partial                                              |

## Requirements Inventory

### Functional Requirements

**4.1 Server of Record (Cut 1)**

- **FR-1 Live-app serving:** An Assistant Host can read from and write to the graph while the Ledger Process runs, whether the window is open or closed.
  - A write tool succeeds while the app is open and appears in the Review Console without a restart.
  - The "close the app to allow agent writes" refusal no longer exists.
  - Closing the window leaves the Ledger Process serving; quitting stops it.
- **FR-2 Ledger not running:** When no Ledger Process runs, every tool returns a typed not-running error. No tool silently returns empty results. ⟶ override: there is no read-only side process. `start-personalflow` launches the app, but only on explicit request.
- **FR-3 Host session identity:** Every connection identifies its Assistant Host and carries a session issued by the app.
  - Two hosts connected at once get different grants and different provenance stamps.
  - A revoked host fails on its next call. ⟶ override: auth is a per-launch key used in an HMAC challenge-response, and the ledger mints `session_id` for each connection. Host identity is self-asserted.

**4.2 Proposal-First Agent Writes (Cut 1)**

- **FR-4 Propose contact:** A host with propose rights submits one contact (name, email, company hint, note) as a Proposal. It appears in the Suggestions Inbox with its type, the inferred company and Provenance. A duplicate score ≥ 0.65 shows "possible duplicate of X".
- **FR-5 Propose batch:** A host submits up to 500 contacts in one call and gets an accepted, duplicate or rejected result per item.
  - 200 items complete in under 5 s on the reference machine.
  - Emails on the dismissed blocklist are rejected with reason "dismissed".
- **FR-6 Add interaction:** A host records an Interaction (contact, date, channel, topic, next step) for an existing contact. It lands as a Proposal under propose rights, or on the timeline under Direct Write. It shows "via {host}" on the timeline. Interaction counts feed the frequency signal and the edge weight. ⟶ override: the content is an `interaction` observation, plus a metadata-only `contact_interactions` signal row.
- **FR-7 Emit envelope:** A host emits an Envelope into the Agent Sensor, so tag-link and job-change workflows run without Gmail. A sender-domain contradiction yields a job-change suggestion. Only the subject's hash is stored.
- **FR-8 Provenance on every agent write:** Each agent write stores host, session, tool and origin.
  - The Inbox can be filtered "from agents".
  - Provenance is visible on the contact detail page for agent-sourced fields.
- **FR-9 Undo an agent session:** The user reverts one host session's Direct Writes from Agent Activity. Entities edited later, and proposals the user accepted, are listed as "kept". ⟶ override: a Direct Write is an auto-approved proposal, and undo reverts those auto-approved proposals from their stored before-values. Console approvals are kept.
- **FR-10 Direct Write per tool:** Direct Write is granted per tool, per host, and is off by default.
  - With it off, writes return "queued as proposal".
  - There is no delete tool. Unknown tool names are refused and logged "not available to hosts".
  - Ending a relationship with an end date is a write, not a delete. ⟶ override: `propose-merge` exists, with its own per-host grant line. It feeds the duplicate review queue (`duplicate_groups`) and is never direct.

**4.3 Per-Host Consent and Redaction (Cut 1)**

- **FR-11 Consent Grant per host:** The user can enable, configure and revoke each host independently.
  - Revoking ends the session, and the next call fails "consent revoked".
  - A fresh install has no host enabled, and the master switch stays off.
  - An existing install with the switch on migrates to one grant, "Unnamed host (before upgrade)". The user is prompted once to name or split it. ⟶ override: on that grant read stays on, write becomes propose, and delete is dropped.
- **FR-12 Per-tool toggles with safe defaults:**
  - Defaults: read on, propose on, Direct Write off, and redaction of email, phone and notes. Summaries Only is off.
  - Settings list every tool with its category and state. Changes apply on the next call without a host restart. ⟶ override: tools that are off stay listed and are refused with `TOOL_OFF`. A profile change requires reinstalling the artefact.
  - A new host returns name, company, role and summary, but no email, phone or notes.
- **FR-13 Redaction Rules, Sensitive Entities, Summaries Only:**
  - The user can set the redacted fields per host. Redacted fields are omitted, and the response says so.
  - A Sensitive Entity never appears in any host's results, including search, path and network results.
  - Summaries Only returns only name, type, company and a one-line summary.
- **FR-14 Agent Activity panel:** Every call is recorded with host, tool, timestamp, the entity ids returned and the outcome. Refused calls show their reason within 1 s. Every response carries the "via PersonalFLOW" marker. The panel shows:
  - "what did the agent see";
  - a weekly local counter (questions answered, proposals made, whether a cloud host was enabled);
  - 90-day retention, adjustable;
  - inline "undo this session" and "revoke this host".
- **FR-15 First-use consent notice:** The first call from a host in a session raises a native notification naming the host. It is not a blocking prompt. It appears even with the window closed and links to Agent Activity.

**4.4 Skill Pack v1**

- **FR-16 Generated, versioned Skill (Cut 1):** Each host's Skill is rendered from the tool registry and carries the app version. Adding a tool without regenerating the Skill fails the contract test.
- **FR-17 Seven v1 skills (Cut 2):** brief me before a call; who should I reconnect with; log this conversation; import people from this thread or mailbox; draft a follow-up; weekly review; find an intro path.
  - Each skill has at least three golden prompts, each with an expected tool sequence and a done signal.
  - Gaps in the intro-path tools are logged for architecture.
- **FR-18 Per-host eval harness (Cut 2):** Golden prompts run in CI against Claude Code, Codex CLI and the reference Local Agent.
  - Claude Desktop uses a recorded stand-in, plus a manual pre-release pass that is a release-checklist gate.
  - A tool-selection regression fails the build.
- **FR-19 One-click install (Cut 2):** Claude Desktop installs via the Bundle. Other hosts get a copyable snippet and a Skill install command. Installing the Bundle on a clean Claude Desktop answers "who is in PersonalFLOW" with no manual file edit.

**4.5 Connect-Your-Assistant Onboarding (Cut 2)**

- **FR-20 Onboarding step:** "Connect your AI assistant" comes after local imports. It offers a host choice, a plain-language "what it can see", install controls and a skip.
  - Skipping leaves the master switch off and the CSV, Apple and LinkedIn paths unchanged.
  - Completing it enables exactly the chosen host with default rights.
- **FR-21 Test connection:** Verification from onboarding and settings returns a result within 10 s. Success shows the host and the Skill version it reports. Failure shows the specific cause: host not installed, Bundle not loaded, or ledger not running.
- **FR-22 Host matrix settings page:** Each supported host is listed with its transport, default rights, current state and install controls. Selecting a host shows its snippet or Bundle button and its Consent Grant editor.

**4.6 Gmail Retirement and Sensor Continuity (Cut 3)**

- **FR-23 Deprecation release:** One release ships Gmail disabled by default behind a "Gmail (legacy)" flag, with an in-app notice and a scan-state export. The next minor release removes the code, tests, IPC channels and i18n keys.
  - With the flag off, no Gmail UI, IPC channel or OAuth prompt is reachable.
  - The export contains the scan history and the dismissed blocklist in a documented format.
- **FR-24 Calendar grant re-homing:** Google Calendar continues under calendar-only scopes, with a one-time re-consent notice. After migration the grant holds no Gmail scope. If the user declines, sync is paused, not silently broken. (PRD Q1 is still open.)
- **FR-25 Dismissed blocklist survives:** The dismissed blocklist outlives Gmail and applies to agent Proposals.
- **FR-26 Sensor contracts retained via the Agent Sensor:** The emitter and scan contracts stay. Their implementor is the Agent Sensor, an in-bound plugin. Tag-link and job-change workflows run unchanged on Agent Sensor envelopes.
- **FR-27 Copy and vision cleanup:** No i18n key, onboarding screen or vision, persona or product-PRD text promises Gmail discovery.

**4.7 Review Console**

- **FR-28 Inbox batch triage (Cut 2):** The user can accept, dismiss, or "dismiss all from this sender domain" across a filtered set, and sees the Inbox count and age. Accepting 60 proposals creates 60 entities with Provenance in under 5 s.
- **FR-29 Irreversible actions stay in the console (Cut 2):** Merge and delete run only in the Review Console. The weekly-review skill only surfaces candidates.
- **FR-30 Inbox visibility from chat (Cut 2):** The weekly-review skill reports the Inbox count. ⟶ override: chat can only dismiss by id; accepting happens in the Review Console.

**4.8 Zero-Cloud Profile (Cut 2)**

- **FR-31 Documented profile:** One supported Local Agent configuration is documented end to end and listed in the host matrix. Following it on a clean machine yields a passing test connection with no network access to any AI vendor. ⟶ override: labelled experimental, "lookup and Q&A", with the slim profile and at least 32k context.
- **FR-32 Zero-egress proof:** A verification step shows the Local Agent's model endpoint is loopback. An OS connection listing taken during brief-me shows zero non-loopback connections from either process. The reference listing is committed alongside the document.
- **FR-33 Cold-start paths unchanged:** CSV, Apple Contacts and the LinkedIn extension work with no host enabled.

**4.9 Decision Records and Sequencing**

- **FR-34 ADR-013 amendment (Cut 1):** The amendment is written and accepted before Cut 1 merges, and ADR-013 moves from Proposed to Accepted. The amendment is now written; acceptance is still pending.
- **FR-35 Security review (Cut 1):** Before Alpha Wave 1, the security spec is updated for the socket transport, with a top-five threat list and a mitigation or accepted limit for each threat. The spec's revision date is later than the amendment's.
- **FR-36 Sequencing gate (Cut 3):** The Gmail deprecation release ships no earlier than the release containing FR-1, FR-4 to FR-7 and FR-10. Its release notes list the propose and interaction tools as already available.

### NonFunctional Requirements

- **NFR-1 Rate limits (§4.3):**
  - Defaults per host: 60 read and 20 write calls per minute. Excess calls return a typed rate-limit error and are logged.
  - Per-session ceilings come from security spec §2.2 (distinct entities returned, bytes, traversals) and fail closed.
- **NFR-2 Batch latency (FR-5):** A batch of 200 proposals completes in under 5 s on the reference machine.
- **NFR-3 Triage latency (FR-28):** Accepting 60 proposals completes in under 5 s.
- **NFR-4 Refusal visibility (FR-14):** A refused call appears in Agent Activity within 1 s.
- **NFR-5 Connection test (FR-21):** Result within 10 s.
- **NFR-6 Audit retention (FR-14):** 90 days by default, adjustable. No raw tool params are stored, only `params_hash`.
- **NFR-7 Privacy (§8.1):**
  - Graph data leaves the machine only inside an answer to an enabled host, after redaction and Sensitive exclusion, and is logged with the entities returned.
  - Onboarding copy states that cloud hosts store conversations.
  - Consent goes through the existing consent service.
- **NFR-8 Safety (§8.2):**
  - Content read from a host is untrusted.
  - Proposal-first writes and Provenance confine its effect.
  - Session undo exists before any Direct Write is grantable.
  - Host identity over stdio is an accepted, documented limit.
- **NFR-9 No telemetry (§5):** Every success metric (SM-1 to SM-7, SM-C1 to SM-C3) is computed locally from Agent Activity and the Inbox. Nothing is collected centrally.
- **NFR-10 No hosted surface (§5):** PersonalFLOW runs no relay, endpoint or cloud service and no network listener (AD-21). It holds no Host Connector grants.
- **NFR-11 Zero-Cloud as release requirement (§8.1):** The Zero-Cloud Profile ships in the same cut as the cloud-host path (Cut 2), not after it.
- **NFR-12 Accessibility and i18n (project rules):**
  - Every new user-facing string goes through `useTranslation()`.
  - Dialogs have a `DialogDescription`.
  - Icon-only buttons have an `aria-label`.
  - Color is never the only indicator.
- **NFR-13 CI gates (CLAUDE.md, AD-20):** ≥ 80% diff coverage; IPC contract integrity; repository test coverage; component size limits; no new import cycles; related integration tests; mutation testing on hot paths.

### Additional Requirements

From the architecture spine, ADR-013 Amendment 2026-10-03, the security spec and the host research. The bracketed `[AD-n]` is the binding decision.

**Transport and lifecycle**

- **AR-1 [AD-21] stdio proxy:**
  - A pure-JS single-file bundle with no native modules, no service or repository imports, and no SQLite.
  - MCP terminates in the proxy, which serves MCP `2025-11-25` and `2026-07-28`. The MCP SDK currently allows `^1.27.1`, with 1.30.0 locked (npm latest 1.32.0 on 2026-10-02, per HANDOVER); the proxy story must pick and pin an SDK line that serves both revisions. A `.mcpb` `binary` server must be self-contained in the bundle (mcpb manifest v0.3), so the `.mcpb` carries the proxy as a `node` server.
  - Logs go to stderr only, with no PII. The proxy never retries a write. Timeouts return `TIMEOUT`.
- **AR-2 [AD-21] Ledger listener:**
  - Endpoint: a mode-`0600` Unix socket on macOS and Linux. On Windows, a named pipe whose name contains the user SID plus a random part, created first-instance with a current-user DACL.
  - Binds late and is removed on shutdown, following the `ExtensionIntentSocketServer.ts` precedent.
  - Internal versioned JSON-RPC: `hello`, `catalog`, `call`, `status`, and a `notify` from the ledger. The ledger accepts protocol versions N and N−1 and returns `PROTOCOL_MISMATCH` otherwise.
- **AR-3 [AD-21] Auth and session:**
  - Each launch writes a `0600` descriptor file (endpoint plus key), passed to the proxy as a launch argument.
  - `hello` is an HMAC challenge-response carrying `host_id`, `profile` and the protocol version.
  - The ledger mints `session_id`; one connection is one session.
  - The ledger re-validates every call with Zod.
- **AR-4 [AD-21] Ledger down:**
  - The proxy serves its build-time catalog snapshot for the declared profile, and every data tool returns `LEDGER_NOT_RUNNING`.
  - `start-personalflow` launches the app to the tray only on request, stripping `ELECTRON_RUN_AS_NODE` from the child environment.
  - When the master switch is off, every call returns `MCP_DISABLED`.
- **AR-5 [AD-21] Lifecycle:** While `mcp_enabled` is on, closing the last window keeps the process alive on every platform, with a minimal tray (open, Agent Activity, quit). Today there is no Tray, and Windows and Linux quit on `window-all-closed` (`src/main/index.ts:618`). `requestSingleInstanceLock` already exists (`InitializationManager.ts:398`), so `start-personalflow` relies on it when an instance is already running.
- **AR-6 [AD-21] Upgrade compatibility:** `dist-mcp/mcp/server.js` stays the proxy entry for at least one release. A missing `--host` maps to the reserved `legacy-unnamed` host.
- **AR-7 [AD-2, AD-7, AD-14] Retire the headless path:**
  - Remove the DB-opening boot (`headlessInit`, `McpAdapter`) and the `mcp` holder branch of `dbWriterLock`.
  - Update the composition-root gate and remove the headless Transformers clause.
  - Remove the `pflow` CLI's DB-opening standalone mode (`src/cli/**` boots through `headlessInit`; D3).
  - Done before this program: the interim PRs #901 and #905 open the database read-only and skip the audit write when the writer lock is not held, and unregister `merge-contacts`.

**Dispatch, scope and filter**

- **AR-8 [AD-22] Dispatcher:**
  - One dispatcher in main runs, in order: Zod validation → rate limit (keyed by `(host_id, session_id)`, before the gate) → consent gate → tool → response filter → audit.
  - The dispatcher does not broadcast.
  - Refused-call audit entries are coalesced.
- **AR-9 [AD-22] Pack:**
  - `AgentSurfaceServices` is built by one builder from the `ElectronAdapter` registry, which is the approved construction site.
  - Promote `ContactSuggestionPipeline`, `JobChangeHintService`, contact interactions, the suggestion blocklist and the Agent Sensor service into the registry.
  - Exclude Intelligence and Integration services, repositories and `IDatabaseAccess`.
  - An architecture test pins this and forbids imports from `src/mcp/**` and the dispatcher into repositories and `src/database/**`.
  - This closes ADR-013 compatibility rows 1 and 2, the `as any` casts and the flat `ServiceContainer`.
- **AR-10 [AD-22] AgentReadScope:**
  - Every read service in the pack takes a mandatory scope that excludes Sensitive and system types (`AuditLog`, `Consent`, `Setting`) at query time.
  - Traversals route around excluded nodes, and counts and duplicate hints omit them.
  - Out-of-scope id arguments return not-found.
  - Today `query-entities` accepts any type string.
- **AR-11 [AD-22] Sensitive flag:** New satellite `entity_sensitivity`, writable only through renderer IPC.
- **AR-12 [AD-22] Response filter:**
  - A typed envelope declares every returned entity ref.
  - The filter applies Redaction Rules (default: email, phone, notes and observations), Summaries Only, and strips other hosts' provenance.
  - Free text is returned as `{text, origin, authored_by}`.
  - Every response carries the "via PersonalFLOW" marker.

**Writes**

- **AR-13 [AD-23] Tool classes:**
  - read
  - write: `add-contact`, `update-contact`, `add-note`, `link-contacts`, `record-interaction` (AD-23's `add-interaction`), `remove-relation` with its end branch only (AD-23's `end-relation`) — shipped names kept for host-catalog stability (D2). All route through proposals. Mode is off/propose/direct; direct means auto-approval. Clears and list shrinks are always propose.
  - propose-only: `propose-contact`, `propose-batch` (≤ 500), `emit-envelope`
  - merge: `propose-merge`, with its own grant line, default off, never direct
  - `dismiss-proposal`
  - `start-personalflow`
  - Not registered: `merge-contacts`, `delete-contact`, and the delete branch of `remove-relation`.
- **AR-14 [AD-23] Proposal contract:**
  - Kinds are a closed union with exactly one applier each; approving an unknown kind throws. Today `mapSuggestionTypeToEntityType` falls back to Contact.
  - `source_context = 'agent:<host_id>'`, with provenance in `payload.provenance`.
  - Fixed confidence. Auto-approval happens only under a `direct` grant.
  - A cap on pending proposals per (host, session).
- **AR-15 [AD-23] Merge proposals:** `propose-merge` creates or reuses a pending group in `duplicate_groups` (`detection_method = 'agent:<host_id>'`). A console merge archives pending agent proposals that target the loser.
- **AR-16 [AD-23] end-relation:** Allowed only for a closed set of temporal relation types (employment and education), dated within `[valid_from, today]`. Structural relations are refused.
- **AR-17 [AD-24] Change record:**
  - The existing approval path (`SuggestionWorkflowService`) owns the transaction.
  - It stores before-values in a new `ai_suggestion_audit.before_json` column and links the rows it changed.
  - The actor is `agent:<host_id>`.
  - Undo reverts only auto-approved proposals, newest-first. A target is "kept" if another actor changed it later or created a dependent row.
  - No general change log.
- **AR-18 [AD-24, HANDOVER] Interactions:**
  - The content (channel, topic, next step) is an `interaction` observation with observer `agent:<host_id>`. This follows the macOS broker's `log_interaction` precedent (`startMacosExtensionBridge`, `src/main/index.ts`).
  - The same write records a `contact_interactions` signal row: `source = 'agent:<host_id>'`, `source_ref` = the observation id. `last_interaction_at` and the edge weight keep one source.
  - `contact_interactions` stays metadata-only, so the migration adds no topic or next-step columns.
  - Redaction Rules and `AgentReadScope` apply to these observations like any other.
  - They are embedded like other observations.
  - **Open risk:** agent verbosity may degrade semantic search. Revisit when the FR-17 golden prompts run. If brief-me or search precision drops, restrict embedding to non-agent observations or cap them per contact.
- **AR-19 [AD-23] Agent Sensor:**
  - An in-bound plugin in `PluginRegistry` implementing `IEmailHeaderEmittingPlugin` / `IScanCapablePlugin`.
  - Every write it causes is an agent proposal, with a `source_ref` minted by the ledger.
- **AR-20 [AD-23] One Cut 1 migration for table rebuilds:** One migration (Story 77.6) covers the `ai_suggestions` kind widening, `ai_suggestion_audit.before_json` and the agent source for `contact_interactions`. The additive tables `agent_host_grants` (Story 71.3) and `entity_sensitivity` (Story 72.1) are created by the stories that need them.

**Consent**

- **AR-21 [AD-25] Storage:**
  - `ConsentService` owns the host lifecycle through one `Consent` entity per host, under the new `IntegrationType` `agent_host`.
  - A typed satellite `agent_host_grants` holds per-tool mode, the merge line, `redacted_fields` and `summaries_only`. Its only writer is the consent settings handler and its only reader is the gate.
  - The `mcp_allow_*` settings are retired.
- **AR-22 [AD-25] Gate:**
  - Order: `mcp_enabled` → host grant → tool mode → declared profile.
  - The check runs per call against an in-memory cache that is invalidated on writes.
  - `tools/list` returns the full profile catalog; tools that are off are refused with `TOOL_OFF`. The sources disagree on host refresh: Claude Desktop ignores `notifications/tools/list_changed` (claudeissues #50339). Claude Code honours it from 2.1.0, though not within the same turn, per HANDOVER; the 2026-10-03 verification lens cited #66084 as still open. The stable full catalog is correct either way.
  - Registration is a pure enumeration.
  - An unknown host gets a disabled pending grant and returns `HOST_NOT_ENABLED`.
  - The notice fires on the first call of each session.
- **AR-23 [AD-25] Agent Activity:** Recorded via `AuditLogService` with `{host_id, session_id, tool, outcome, reason, entity_ids_returned, params_hash}`. Static redaction replaces the security spec's per-call escalation prompt.

**Change broadcast**

- **AR-24 [AD-28, amends AD-16] `GraphChangePort`:**
  - Services emit through the port; the Electron adapter maps emissions to `broadcastKgChange` and coalesces them per tick.
  - Emission is after commit: buffered per `TransactionManager` scope, which survives across `await`, and dropped on rollback.
  - The 14 direct call sites migrate to the port.
  - CI ratchet: the count of direct call sites may only shrink. No `electron` imports under `src/services`. Write-method tests assert emission.
  - Proposals emit `entityType: 'suggestion'`. The Inbox subscribes instead of polling every 30 s.

**Packaging and profiles**

- **AR-25 [AD-26] One renderer source:** `mcpLaunchConfig.ts` plus the catalog render every artefact:
  - the `.mcpb` (`server.type: node`, with a `compatibility.runtimes.node` floor);
  - the Claude plugin (`.claude-plugin/plugin.json`, `skills/`, `.mcp.json`);
  - snippets for Claude Code, Codex/ChatGPT desktop, Cursor, Goose, LM Studio, AnythingLLM and Hermes.

  Every artefact passes `--host`, `--profile` and the descriptor path as arguments, never as environment variables. A CI snapshot test covers them. Rendering is refused while the app is translocated. Snippets are local-only.

- **AR-26 [AD-26] No core flow depends on MCP prompts:** `who-is-this`, `just-met-someone` and `weekly-review` are mirrored into the Skill and into the tool descriptions.
- **AR-27 [AD-27] Profiles:** `full` or `slim`, declared by the install artefact and enforced at call time. Slim is about 6 to 8 of the same tools.
- **AR-28 [AD-3] RunAsNode:** The fuse stays on as an accepted risk. A separate signed proxy executable is required before public beta. That item is out of program scope and recorded as a follow-up.

**Conventions and records**

- **AR-29 [conventions] Identifiers and errors:**
  - `AssistantHostId` is a closed union in one module: claude-desktop, claude-code, codex-cli, chatgpt-desktop, cursor, goose, hermes, lm-studio, anythingllm, plus `legacy-unnamed`.
  - Typed error codes: `LEDGER_NOT_RUNNING`, `MCP_DISABLED`, `HOST_NOT_ENABLED`, `CONSENT_REVOKED`, `TOOL_OFF`, `NOT_AVAILABLE_TO_HOSTS`, `RATE_LIMITED`, `PROTOCOL_MISMATCH`, `TIMEOUT`.
- **AR-30 [ADR-013 / FR-34]:** Olivier signs off the amendment and ADR-013 moves to Accepted before Cut 1 merges.
- **AR-31 [research R6]:** An in-house eval runs brief, log and propose about 20 times per model per RAM tier and measures pass^k. It is the exit gate for dropping "experimental" from Zero-Cloud.
- **AR-32 [research R2]:** Hands-on test: does a user-installed Claude plugin's stdio server load in 3P mode? If not, fall back to a Skill upload plus a Developer stdio entry.
- **AR-33 [AD-21, D5] Windows pipe DACL:** The pipe carries a current-user-only DACL, set from the ledger side (Electron main may load a native helper; the proxy may not). If no supported mechanism can set it, AD-21 is amended before Story 70.1 merges; the default DACL is never accepted silently.

### UX Design Requirements

No UX contract exists for this PRD. Stories carry PRD-level UX acceptance criteria, which are bound by the project a11y and i18n rules (NFR-12). The UI surfaces below need design attention:

- **UX-DR1 (Cut 1, PRD-level ACs suffice):** Consent settings: per-host enable and revoke, per-tool mode, redaction fields, Summaries Only, the Sensitive flag on the entity page, and the "Unnamed host (before upgrade)" prompt.
- **UX-DR2 (Cut 1, PRD-level ACs suffice):** Agent Activity panel: call list with reason, "what did the agent see", weekly counter, undo session, revoke host.
- **UX-DR3 (Cut 1, PRD-level ACs suffice):** Minimal tray item (open, Agent Activity, quit) and the native first-use notice.
- **UX-DR4 (Cut 2, gate: run `bmad-ux` before dev):** "Connect your AI assistant" onboarding step and the host matrix settings page.
- **UX-DR5 (Cut 2, gate: run `bmad-ux` before dev):** Inbox batch triage: a filtered set, accept or dismiss all, "dismiss all from this sender domain", count and age, a "from agents" filter, and Provenance on the contact detail page.

### Requirements carried from the superseded programs

Requirements of Epics 69–73 and 77–79 that survive AD-21..AD-28 and have no PRD FR of their own. The full FR-AG / FR-AP disposition is in each superseded document's banner.

- **CA-1 (was FR-AG22, product PRD FR68):** Before enabling agent access, the user sees plain-language "what an assistant can see" with a sample call and the exact filtered result. The enable confirmation names the audit entry just written; enabling and disabling are audit-logged.
- **CA-2 (was FR-AG24, FR-AG25, NFR-AG6):** A contact or company page can hand the entity off to an assistant with a prompt carrying only its id. Links open only through a main-process scheme allowlist.
- **CA-3 (was FR-AG31):** Agent calls run one at a time per session behind a bounded queue. Main-process event-loop lag stays ≤ 50 ms p95 during a 60-call burst on a 10k-contact database.
- **CA-4 (was FR-AP5):** A batch result is positional, one result per input item, each with a stable code; one bad item never fails the batch.
- **CA-5 (was FR-AP12):** Origin is declared per call and defaults to the least trusted value (`pasted_content`). It is displayed and never raises trust.
- **CA-6 (was FR-AP14):** Every agent write returns, per field or per item, `applied`, `proposed` or `refused` with a reason from one closed list, so an agent is never told a value was written while it waits in the Inbox.
- **CA-7 (was FR-AG14, D4):** Non-weakenable pattern stripping of prompt-injection text, as defense in depth behind AD-22's untrusted-text marking.
- **CA-8 (was FR-AG6):** One catalog defines every agent tool; a drift test fails CI when any rendered surface disagrees with it.

### FR Coverage Map

| FR    | Stories                                           | Note                                                                        |
| ----- | ------------------------------------------------- | --------------------------------------------------------------------------- |
| FR-1  | 70.2, 70.5 (read) · 70.6 (lifecycle) · 77 (write) | "Appears in the Review Console without restart" relies on Epic 80           |
| FR-2  | 70.5                                              | `LEDGER_NOT_RUNNING`, `start-personalflow`                                  |
| FR-3  | 70.1                                              | HMAC `hello`, ledger-minted `session_id`                                    |
| FR-4  | 77.1, 77.2                                        | Provenance; possible duplicate; inferred company                            |
| FR-5  | 77.3                                              | `propose-batch` (≤ 500, < 5 s for 200)                                      |
| FR-6  | 78.1, 78.2                                        | Interaction observation + signal row; frequency signal                      |
| FR-7  | 78.3                                              | `emit-envelope` into the Agent Sensor                                       |
| FR-8  | 77.1, 78.1                                        | Stamp, "from agents" filter, contact-page provenance, timeline "via {host}" |
| FR-9  | 79.1                                              | Undo a session's auto-approved proposals                                    |
| FR-10 | 69.3, 77.4, 77.5, 77.7, 79.2                      | No merge or delete tool; proposal paths; `propose-merge`; Direct per tool   |
| FR-11 | 69.9, 71.3, 71.4                                  | Master switch; per-host grants; revoke; upgrade migration                   |
| FR-12 | 71.3, 71.4, 72.4                                  | Call-time gate; per-tool modes; safe defaults                               |
| FR-13 | 72.1, 72.4, 72.5                                  | Sensitive flag; redaction; Summaries Only; read scope                       |
| FR-14 | 71.2, 71.6, 79.1                                  | Activity record and panel; undo inline                                      |
| FR-15 | 71.9                                              | First-use notice                                                            |
| FR-16 | 69.11                                             | Generated, versioned Skill (Cut 1)                                          |
| FR-17 | 81.1, 81.2                                        | Seven v1 skills with golden prompts                                         |
| FR-18 | 81.3, 81.4                                        | Per-host eval harness                                                       |
| FR-19 | 69.10, 69.13, 73.3                                | Snippets, Claude plugin, `.mcpb` (Cut 2)                                    |
| FR-20 | 82.3                                              | Onboarding step (UX gate)                                                   |
| FR-21 | 82.2                                              | Test connection                                                             |
| FR-22 | 82.1                                              | Host matrix                                                                 |
| FR-23 | 85.1, 85.4                                        | Legacy flag, then removal                                                   |
| FR-24 | 85.2                                              | Calendar re-homing (PRD Q1 open)                                            |
| FR-25 | 77.3, 85.3                                        | Blocklist on proposals; survives Gmail                                      |
| FR-26 | 78.3, 85.3                                        | Agent Sensor introduced; becomes sole implementor                           |
| FR-27 | 85.5                                              | Copy and vision cleanup                                                     |
| FR-28 | 83.1                                              | Batch triage (UX gate)                                                      |
| FR-29 | 83.2                                              | Merge and delete stay in the console                                        |
| FR-30 | 83.2                                              | Dismiss and count from chat (override: no accept)                           |
| FR-31 | 84.1                                              | Documented Zero-Cloud profile (experimental)                                |
| FR-32 | 84.2                                              | Zero-egress proof                                                           |
| FR-33 | 84.4                                              | Cold-start paths unchanged                                                  |
| FR-34 | 70.7                                              | ADR-013 accepted before Cut 1 merges                                        |
| FR-35 | 70.7                                              | Security spec revised before Alpha Wave 1                                   |
| FR-36 | 85.1                                              | Deprecation gated on the Cut 1 tools                                        |

Enablers and carried requirements: Epic 80 (AD-28, AR-24) · 69.12 (AD-27) · 70.4 (CA-3) · 70.8 (AD-2, AR-7) · 71.8 (NFR-1) · 72.3 (CA-7) · 73.1 (CA-2) · 69.9 (CA-1) · 77.1 (CA-5, CA-6) · 77.3 (CA-4) · 69.3 (CA-8) · 84.3 (AR-31). Out of program: the signed proxy executable before public beta (AR-28).

## Epic List

### Epic 69: One Command Surface for Every AI Agent (Cut 1 → 2)

One agent catalog defines every tool once. The proxy's build-time snapshot, the Skill per profile and every install artefact (snippets, Claude plugin) are rendered from it, and one Settings panel turns agent access on and off.
**FRs covered:** FR-10 (no merge or delete tools), FR-11 (master switch), FR-16, FR-19 (snippets, plugin); CA-1, CA-8. **Architecture:** AD-23, AD-25, AD-26, AD-27. **Depends on:** nothing for 69.3; 69.9 ships with 71.4; 69.11 on Epic 77; 69.10, 69.12, 69.13 on 69.11.

### Epic 70: Agents Keep Working While PersonalFLOW Is Open (Cut 1)

An assistant reads and writes the live graph while the app is open or in the tray, through the stdio proxy and one dispatcher in the Ledger Process. The decision records are accepted first, and the headless database path is retired last.
**FRs covered:** FR-1, FR-2, FR-3, FR-34, FR-35; CA-3. **Architecture:** AD-2, AD-3, AD-7, AD-14, AD-18, AD-21, AD-22. **Depends on:** 69.3; Stories 71.2, 71.3, 72.1, 72.4, 72.5 ship with 70.2; 70.8 on Epic 77.

### Epic 71: Each Assistant Has Its Own Permissions, and I See What It Did (Cut 1)

Each assistant has its own grant, a new one waits until the user enables it, and revoking one leaves the others working. Every call is recorded and readable in Agent Activity, runaway assistants are stopped, and the first call of a session raises a notice.
**FRs covered:** FR-11, FR-12, FR-14, FR-15; NFR-1, NFR-4, NFR-6. **Architecture:** AD-22, AD-25. **Depends on:** 70.1 (sessions); 71.2 and 71.3 ship with 70.2.

### Epic 72: Sensitive Contacts Stay Private from Agents (Cut 1)

A contact or company marked sensitive is invisible to every assistant. Redaction Rules and Summaries Only limit what an enabled assistant receives, and stored text that looks like instructions is marked as data and stripped.
**FRs covered:** FR-12, FR-13; CA-7. **Architecture:** AD-22, AD-25. **Depends on:** 72.1 on nothing; 72.4 and 72.5 ship with 70.2 (filter and scope stages), 72.4 also on 71.3 (grant storage).

### Epic 73: Hand Off a Contact to Your AI Agent (after Cut 2)

A contact or company page hands the entity to an assistant with a prompt carrying only its id, and Claude Desktop users install PersonalFLOW from a one-click Bundle.
**FRs covered:** FR-19 (Bundle); CA-2. **Architecture:** AD-25, AD-26. **Depends on:** 73.3 on 69.11 and 70.5; 73.1 on 71.3, Epic 81 (recipes) and 82.1 (installed-host detection).

### Epic 77: Agents Propose, I Decide (Cut 1)

Every agent write becomes a proposal unless the user granted Direct Write. Proposals say which assistant sent them and from what origin, a person who may already be a contact is flagged, an assistant can propose up to 500 people at once, and merges can only be proposed.
**FRs covered:** FR-1 (write), FR-4, FR-5, FR-8, FR-10 (proposal side); CA-4, CA-5, CA-6. **Architecture:** AD-23, AD-24. **Depends on:** Epic 80; 70.2; 71.3; 72.5.

### Epic 78: Agents Log What Happened (Cut 1)

An assistant logs a conversation with its topic and next step, and passes on mail headers it saw, so recency, contact frequency, tag suggestions and job-change hints keep working without PersonalFLOW reading a mailbox.
**FRs covered:** FR-6, FR-7, FR-8 (timeline), FR-26 (Sensor introduced). **Architecture:** AD-23, AD-24. **Depends on:** 77.6, 77.1.

### Epic 79: Let a Trusted Agent Write Directly, and Take It Back (Cut 1)

A Direct Write is a proposal approved automatically under the grant. The user can undo everything one session applied that way, and only then can Direct Write be granted per tool, per host.
**FRs covered:** FR-9, FR-10 (Direct), FR-14 (undo inline); NFR-8. **Architecture:** AD-23, AD-24, AD-25. **Depends on:** 77.6, 77.4, 77.5; 71.6. Story 79.1 ships before 79.2.

### Epic 80: Every Change Shows Up Live (Cut 1)

Every write to the graph, whether from handlers, sync engines, the broker, plugins or agents, updates the open app without polling. Services emit through an injected `GraphChangePort` after commit, and the Suggestions Inbox subscribes instead of polling every 30 s.
**FRs covered:** enabler for FR-1. **Architecture:** AD-28, AD-16; AR-24. **Depends on:** none. 80.2–80.4 finish before 77.6.

### Epic 81: Skill Pack v1 with an Eval Harness (Cut 2)

The seven v1 skills, each with golden prompts and exported as hand-off recipes, and an eval harness that runs them against Claude Code, Codex CLI and the reference Local Agent in CI, plus a manual Claude Desktop release gate.
**FRs covered:** FR-17, FR-18. **Architecture:** AR-26. **Depends on:** 69.11, 69.12.

### Epic 82: Connect Your Assistant — Onboarding and Host Matrix (Cut 2) ⚠ run `bmad-ux` before dev

New users meet "Connect your AI assistant" after local imports, test the connection, see a first proposal land, and manage every host from a host matrix settings page.
**FRs covered:** FR-20, FR-21, FR-22. **UX:** UX-DR4. **Depends on:** 69.10, 69.13, 73.3, 71.4.

### Epic 83: Review Console Triage for an Agent-Fed Inbox (Cut 2) ⚠ run `bmad-ux` before dev

The user triages agent proposals in bulk, dismisses from chat, and keeps merge and delete in the console.
**FRs covered:** FR-28, FR-29, FR-30. **UX:** UX-DR5. **Depends on:** Epic 77; 81.2 (`inbox-status`).

### Epic 84: Zero-Cloud Profile, Experimental (Cut 2)

A documented local-agent path (reference: Hermes; alternative: Goose) using the slim profile and at least 32k context, a committed zero-egress proof, an in-house eval that gates the "experimental" label, and cold-start paths that work with no host enabled.
**FRs covered:** FR-31, FR-32, FR-33. **Architecture:** AD-27; AR-27, AR-31. **Depends on:** 69.12, 82.2; Epic 81 for the eval.

### Epic 85: Retire Gmail Without Losing Its Signals (Cut 3)

Gmail goes behind a legacy flag with an export, then is removed. Google Calendar is re-homed, the blocklist survives, and the Agent Sensor becomes the only sensor. The deprecation ships only after the Cut 1 write tools.
**FRs covered:** FR-23, FR-24, FR-25, FR-26, FR-27, FR-36. **Depends on:** Epics 77 and 78 released (FR-36).

## Build Order

Dev's combined order (2026-10-03) was **69 → 70 → 71.1–71.4 → 77 → 71.5–71.8 ∥ 78 → 79 → 72 → 73**. It is kept except where an AD forces a change:

1. **Epic 80 before any agent write** — AD-22: the dispatcher does not broadcast; the services it calls emit through the `GraphChangePort` (AD-28, AD-16).
2. **72.1, 72.4, 72.5 inside the Cut 1 read train, not last** — AD-22 makes `AgentReadScope` a mandatory parameter of every pack read service, so no read is served without it.
3. **Only 69.3 at the head of Epic 69** — the rest renders artefacts from the final catalog (AD-26).
4. **71.2 and 71.3 ship with 70.2** — audit and the consent gate are dispatcher pipeline stages (AD-22, AD-25).
5. **Epic 79 no longer waits on 71.7** — withdrawn; undo runs from `before_json` (AD-24).

**Cut 1:** 70.7 ∥ 80.1 ∥ 69.3 → 70.1 → 72.1 → 70.2 + 71.2 + 71.3 + 72.5 + 72.4 → 70.5 (first served read) → 70.4 ∥ 70.6 ∥ 69.9 + 71.4 ∥ 71.6 ∥ 71.8 ∥ 71.9 ∥ 72.3 ∥ 80.2–80.4 → 77.6 → 77.1 → 77.2 ∥ 77.3 → 77.4 ∥ 77.5 ∥ 77.7 → 78.1 → 78.2 ∥ 78.3 → 79.1 → 79.2 → 70.8 → 69.11

**Cut 2:** 69.12 → 69.10 ∥ 69.13 ∥ 73.3 → 81 → 82 (UX gate) ∥ 83 (UX gate) ∥ 84 → 73.1

**Cut 3:** 85, in a release no earlier than the one carrying Epics 70, 77 and 78 (FR-36).

**Readiness note.** Cut 1 releases as a whole (Alpha Wave 1). Until 77.6 lands, the proxy serves read tools and `start-personalflow` only. The interim headless MCP (#901, #905) keeps today's write tools until 70.8 retires it after Epic 77, so no release loses agent writes.

## Epic 69: One Command Surface for Every AI Agent

One agent catalog defines every tool once. MCP registration, the proxy's build-time snapshot, the Skill per profile and every install artefact are rendered from it (AD-25, AD-26, AD-27). One Settings panel holds the master switch and hosts the per-host settings of Epic 71.

**Story order:** 69.3 first, because the dispatcher (70.2) and the proxy snapshot (70.5) read it. 69.9 ships with the per-host settings (71.4). 69.11 closes Cut 1 once the catalog is final; 69.12, 69.10 and 69.13 are Cut 2.
**Retired (2026-10-05):** 69.1, 69.2 (headless path retired, not hardened — AD-2, AD-21); 69.4 (replaced by the dispatcher 70.2 and the gate 71.3 — AD-22, AD-25); 69.5 (replaced by the AD-25 upgrade in 71.3); 69.6, 69.7, 69.8 (no `pflow` surface — AD-21, AD-26, D3).

### Story 69.3: Define every agent command once, in a catalog

_Amended 2026-10-05 (AD-23, AD-25, AD-27): classes and profiles replace the read/write category and the CLI surface._

As a user connecting an AI assistant to PersonalFLOW,
I want every agent-facing tool declared once with its class, its profile and a read-only or destructive hint,
So that the tool list, the Skill and every install artefact describe the same tools the same way.

**Acceptance Criteria:**

**Given** the tools registered by the `contacts`, `graph`, `maintenance` and `relationships` plugins on dev
**When** the agent catalog (`src/mcp/catalog/`) is introduced
**Then** each tool has one entry holding `name`, `title`, `description`, Zod input schema, class (`read`, `write`, `propose-only`, `merge` or `dismiss-proposal`; `start-personalflow` has no data access), profile membership (`full`, `slim`), MCP annotations and a binding to `AgentSurfaceServices` (AD-22) — never to `ServiceContainer`, a repository or `IDatabaseAccess`
**And** annotations are `readOnlyHint: true` for read tools, `destructiveHint: true` only for `update-contact` and `remove-relation`, and `destructiveHint: false` for additive writes

**Given** tool registration
**When** tools are registered
**Then** registration is a pure, complete enumeration of the declared profile's catalog that reads neither services nor the consent gate (AD-25)
**And** a snapshot test pins names, input schemas and descriptions

**Given** `delete-contact` and the delete branch of `remove-relation` (registered on dev in the `delete` category, default off), and `merge-contacts` (unregistered by #905)
**When** the catalog is built
**Then** none is registered, and their tool files and tests are deleted
**And** a call to any of these names is refused with `NOT_AVAILABLE_TO_HOSTS` and audited with reason "not available to hosts" (AD-23)
**And** a test asserts that no catalog entry reaches the merge or delete services

**Given** `remove-relation` (shipped name kept, D2; AD-23's `end-relation`)
**When** it enters the catalog
**Then** it is a `write` that requires `ended_on` and only ends a relation; a call without `ended_on` is refused with `INVALID_INPUT` and a message that deleting a relation is done in the app

**Given** `record-interaction` (shipped name kept, D2; AD-23's `add-interaction`)
**When** it enters the catalog
**Then** it is the catalog's interaction `write`

**Given** `MCP_TOOL_CATEGORIES` in `src/mcp/audit.ts`
**When** the catalog lands
**Then** the map is deleted, the class comes from the catalog, and the `?? 'read'` fallbacks in `audit.ts` and `collectSkillCatalog.ts` are removed — an unknown name throws

**Given** the `AssistantHostId` union (`claude-desktop`, `claude-code`, `codex-cli`, `chatgpt-desktop`, `cursor`, `goose`, `hermes`, `lm-studio`, `anythingllm`, reserved `legacy-unnamed`) and the typed agent error codes (`LEDGER_NOT_RUNNING`, `MCP_DISABLED`, `HOST_NOT_ENABLED`, `CONSENT_REVOKED`, `TOOL_OFF`, `NOT_AVAILABLE_TO_HOSTS`, `RATE_LIMITED`, `PROTOCOL_MISMATCH`, `TIMEOUT`)
**When** the proxy, the dispatcher and the artefact renderers need them
**Then** each is defined once, in one module they all import (AR-29)

**Given** a tool without a catalog entry, or an entry no plugin registers
**When** `npm run test:mcp` runs
**Then** a drift test fails naming the orphan (CA-8)
**And** `serverInfo.version` is stamped from `package.json` instead of the hard-coded `'0.1.0'`

_Covers: FR-10 (no merge or delete tool), CA-8, AR-13, AR-29; AD-23, AD-25, AD-27 (profile membership)._

### Story 69.9: Manage AI agent access from one Settings panel

_Amended 2026-10-05 (AD-25): the global write-level control is removed; per-host settings are Story 71.4._

As a user deciding whether to let AI assistants use my network,
I want one Settings panel that explains what assistants can see and turns agent access on and off,
So that I can connect an assistant confidently without knowing what MCP is.

**Acceptance Criteria:**

**Given** Settings
**When** the user opens it
**Then** an **AI Agent Access** panel replaces `MCPSettingsSection` in `IntegrationsPanel.tsx`; "MCP" appears only inside technical snippets

**Given** the panel
**When** it renders
**Then** it shows the master switch **Enable agent access**, bound to `mcp_enabled` (outermost gate, default off — AD-18, AD-25), with the sentence "PersonalFLOW sends nothing itself. Whatever an assistant reads is sent to that assistant's AI provider."
**And** it hosts the per-host settings (71.4), the entry to Agent Activity (71.6) and the snippet area (70.5, 69.10)
**And** a test pins the en and fr strings of the data-flow sentence

**Given** access is off
**When** the user switches it on
**Then** a consent dialog with `DialogDescription` shows what an assistant receives under the default grant (name, company, role and summary; no email, phone or notes — FR-12), what it never receives, and a "You can" section (turn off any time, see every call in Agent Activity, export your data)
**And** it offers **What does my assistant see?** with a sample `find-contacts` call and the exact JSON after the default response filter, built from the catalog (CA-1, FR68)

**Given** the user confirms
**When** `kg:settings:update` writes `mcp_enabled`
**Then** the handler returns `{ setting, auditEntryId }` and the success message names and links that audit entry
**And** if the audit write fails, the change is still saved and the panel says the audit entry could not be recorded instead of claiming one
**And** the bulk settings path audits `mcp_*` keys the same way

**Given** access is on
**When** the user switches it off
**Then** the change is audited and the panel says assistants get `MCP_DISABLED` on their next call

**Given** every new string
**When** the panel renders in en and fr
**Then** all text uses `useTranslation()` keys with parity, icon-only buttons have an `aria-label`, status is never colour-only, keys are stable ids, and `check:components` reports no new violation (NFR-12)

_Covers: FR-11 (master switch), CA-1, NFR-12, UX-DR1 (shell)._

### Story 69.10: Connect a specific AI agent step by step

_Amended 2026-10-05 (AD-26): snippets for every `AssistantHostId`, rendered from one launch config; no `pflow` steps._

As a user of Codex, ChatGPT desktop, Cursor, Goose, LM Studio, AnythingLLM or Hermes,
I want a correct copy-paste configuration and steps for my host,
So that connecting takes one paste.

**Acceptance Criteria:**

**Given** `mcpLaunchConfig.ts` and the `AssistantHostId` union
**When** snippets are rendered
**Then** one renderer per format produces them: `config.toml` (Codex, ChatGPT desktop), `mcpServers` JSON (Claude Code, Cursor, LM Studio, AnythingLLM), Goose YAML (`cmd` / `envs`) and Hermes `config.yaml` (FR-19)
**And** `--host`, `--profile` and the descriptor path are always arguments, never environment variables (AD-26)

**Given** a fixed install path
**When** CI runs
**Then** every snippet matches its snapshot

**Given** the app runs from a macOS translocated path
**When** a snippet is requested
**Then** the renderer refuses and explains how to move the app

**Given** any snippet
**When** it is shown
**Then** it is labelled local-only and accompanied by its host's Skill install command

**Given** the host list in the AI Agent Access panel
**When** the user opens a host
**Then** a dialog with `DialogDescription` shows that host's steps from the same renderer and ends with a "Try it: _Show me my PersonalFLOW contacts at Acme_" prompt
**And** every copy control shows a 2-second "Copied" state announced through `aria-live`

**Given** agent access is off
**When** the user opens any host's steps
**Then** the first step is turning access on, reusing 69.9's consent dialog

_Covers: FR-19 (snippets), AR-25; AD-26. The Cut 1 minimal Claude Code / Codex snippet ships in 70.5._

### Story 69.11: The Skill follows the agent catalog, per profile

_New 2026-10-05 (was draft 72.1)._

As an assistant user,
I want my assistant's instructions always to match the tools PersonalFLOW actually serves,
So that it never calls a tool that isn't there.

**Acceptance Criteria:**

**Given** the agent catalog after Epics 70 and 77
**When** `mcp:skill:gen` runs
**Then** the Skill is rendered from the catalog (69.3), not the retired headless registry, and carries the app version (FR-16)
**And** rendering reads neither services nor the consent gate

**Given** a tool is added, removed or renamed without regenerating
**When** CI runs
**Then** `skillSync` fails

**Given** the MCP prompts `who-is-this`, `just-met-someone` and `weekly-review`
**When** the Skill and tool descriptions are rendered
**Then** their content is mirrored there, so no flow depends on MCP prompts (AR-26)

**Given** the typed error codes
**When** the Skill is rendered
**Then** it tells the assistant what to say for each code, including offering `start-personalflow` on `LEDGER_NOT_RUNNING`

**Given** the Skill
**When** it is rendered
**Then** it has a "Keeping this skill up to date" section: compare the server's reported version with the Skill's `metadata.version` only after an unknown-tool error or a user-reported upgrade, then reinstall the Skill from the host's install artefact

_Covers: FR-16, AR-26; AD-26._

### Story 69.12: Slim tool profile for local hosts

_New 2026-10-05 (was draft 72.2)._

As a user running a local model,
I want a smaller tool set,
So that my model has enough context left to answer well.

**Acceptance Criteria:**

**Given** a session started with `--profile slim`
**When** the host requests `tools/list`
**Then** it receives a curated subset of 6 to 8 of the same tools with the same semantics, defined by the catalog's profile membership (69.3, AR-27)

**Given** a slim session
**When** it calls a full-profile tool
**Then** the gate refuses it with `NOT_AVAILABLE_TO_HOSTS`

**Given** both profiles
**When** the Skill is generated
**Then** a Skill is rendered per profile and `skillSync` covers both

_Covers: AD-27, AR-27._

### Story 69.13: Claude plugin for Claude Desktop third-party mode

_New 2026-10-05 (was draft 72.5)._

As a user running Claude Desktop on local models through Ollama,
I want an install path that works where `.mcpb` is blocked,
So that I'm not left out.

**Acceptance Criteria:**

**Given** the build
**When** it runs
**Then** it renders a Claude plugin (`.claude-plugin/plugin.json`, `skills/<name>/SKILL.md`, root `.mcp.json` stdio entry from the same launch config) that passes `claude plugin validate --strict`

**Given** macOS with Claude Desktop in Ollama 3P mode
**When** a user installs the plugin
**Then** the hands-on result (does the stdio server load?) is recorded in the research note (AR-32)
**And** if it loads, the host matrix offers the plugin; if not, it offers the documented fallback (Skill upload plus a Settings → Developer stdio entry)

_Covers: FR-19 (plugin), AR-32; AD-26._

## Epic 70: Agents Keep Working While PersonalFLOW Is Open

An assistant reads and writes the live graph while the app is open or in the tray, through the stdio proxy and one dispatcher in the Ledger Process (AD-21, AD-22). With the app down, data tools return `LEDGER_NOT_RUNNING`; no side process opens the database (AD-2).

**Story order:** 70.7 lands first — no transport code merges before the decision records are accepted. Then 70.1 → 70.2 (with 71.2, 71.3, 72.4, 72.5) → 70.5, the first served read → 70.4 and 70.6. 70.8 lands last, after Epic 77.
**Retired (2026-10-05):** 70.3 (`pflow` over the socket — AD-21, D3).

### Story 70.1: PersonalFLOW listens for agents on a private local connection

_Amended 2026-10-05 (AD-21): descriptor file and HMAC `hello` replace the token file; ledger-minted sessions; current-user DACL on Windows._

As a user running PersonalFLOW with agent access enabled,
I want the app to accept assistant connections only from processes I configured, over a connection only my user account can open,
So that a stray local process can't read my graph and no network port is ever opened.

**Acceptance Criteria:**

**Given** the app is running with `mcp_enabled` on
**When** services are ready
**Then** the ledger binds late: on macOS and Linux a mode-`0600` Unix socket inside a `0700` directory under userData (or, when that path would exceed `sun_path`, a short `0700` directory under `os.tmpdir()` keyed by a hash of userData)
**And** on Windows a named pipe whose name includes the user SID plus a random part, created first-instance-only with a current-user-only DACL (AD-21)

**Given** the Windows DACL (AR-33, D5)
**When** the listener is built
**Then** the DACL is set from the ledger side — Electron main may load a native helper; the proxy may not — and a test from a second user account cannot open the pipe
**And** if no supported mechanism can set it, the story stops and AD-21 is amended before merge; the default DACL is never accepted silently

**Given** the existing `ExtensionIntentSocketServer.ts`
**When** the agent listener is built
**Then** the shared mechanics (stale-socket unlink only when `connect()` fails with `ECONNREFUSED`, framing, permissions) are extracted into one module both use
**And** the listener starts only after `app.requestSingleInstanceLock()` succeeds, so a losing second instance never unlinks the live socket

**Given** a launch
**When** the listener starts
**Then** a mode-`0600` descriptor file (endpoint plus per-launch key) is written before `listen`, its path reaches the proxy as a launch argument and never through env, and both are removed on quit

**Given** a proxy sends `hello`
**When** the HMAC challenge-response succeeds
**Then** the ledger mints a `session_id` and records the `host_id` (from `--host`) and the profile (from `--profile`); wire-supplied session ids are ignored
**And** a failed or replayed challenge closes the connection before any call is read and is audited

**Given** an internal protocol version other than N or N−1
**When** `hello` arrives
**Then** the ledger returns `PROTOCOL_MISMATCH`

**Given** two hosts connected at once
**When** both call
**Then** each holds its own session and its own grant (FR-3)

**Given** a host is revoked
**When** the revoke is written
**Then** the ledger sends `notify` to that host's sessions, and its next call fails with `CONSENT_REVOKED`

**Given** the running app
**When** a test enumerates its listeners
**Then** no TCP listener exists for agents (AD-21)

_Covers: FR-3, AR-2, AR-3, AR-33; AD-21._

### Story 70.2: Agent commands run on the app's own services

_Amended 2026-10-05 (AD-22, AD-7): one dispatcher and the `AgentSurfaceServices` pack, built in the composition root; no headless parity._

As an assistant user,
I want my assistant to query the live graph through the same services the app uses,
So that its answers follow the same rules as the app and I get them without closing PersonalFLOW.

**Acceptance Criteria:**

**Given** a `call` on an authenticated session
**When** the dispatcher handles it
**Then** it runs Zod validation, rate limit (71.8), consent gate (71.3), tool, response filter (72.4, 72.5) and audit (71.2), in that order
**And** the dispatcher does not broadcast; services emit through the `GraphChangePort` (AD-28)

**Given** the tools
**When** they run
**Then** they consume only `AgentSurfaceServices`, built by one builder from the `ElectronAdapter` registry, the approved construction site that replaces `McpAdapter.bootstrap()` (AD-7)
**And** the pack adds the suggestion workflow, `ContactSuggestionPipeline` (no longer constructed inside `propose-contact`), `JobChangeHintService`, contact interactions, the suggestion blocklist and the Agent Sensor service, and excludes `IntelligenceServices`, `IntegrationServices`, `CSVImportServices`, repositories and `IDatabaseAccess`

**Given** the codebase
**When** the architecture tests run
**Then** they forbid imports from `src/mcp/**` and the dispatcher into repositories or `src/database/**`, the composition-root gate admits the builder, the `as any` casts and the flat `ServiceContainer` are gone, and `crm-summary`'s raw SQL sits behind a service method

**Given** `tools/list`
**When** a host requests it
**Then** it returns the full catalog of the declared profile; until Story 77.6 lands, that catalog is the read tools plus `start-personalflow`, and write classes join as their stories land
**And** a call to an unknown name returns `NOT_AVAILABLE_TO_HOSTS` and is audited

**Given** the app window is open
**When** a read tool is called
**Then** it succeeds against live data (FR-1, read)

**Given** a seeded 10k-contact fixture added under `tests/performance/`
**When** the benchmark runs through the proxy on the CI macOS runner
**Then** a read completes within NFR-I6's 2 s, and dispatch adds ≤ 50 ms p95 over the in-process call

_Covers: FR-1 (read), AR-8, AR-9; AD-7, AD-22._

### Story 70.4: Agent bursts never freeze the app

_Amended 2026-10-05 (AD-2): heavy reads stay on the Ledger Process; no second connection in a `utilityProcess`._

As a user working in PersonalFLOW while an assistant runs a batch of calls,
I want the app to stay responsive,
So that an assistant reading 60 contacts in a row does not make the UI stutter.

**Acceptance Criteria:**

**Given** the dispatcher
**When** calls arrive on one session
**Then** they execute one at a time for that session, in order, yielding to the event loop between calls

**Given** the global queue bound (32 pending calls, one constant)
**When** it is reached
**Then** further calls return `RATE_LIMITED` with reason `queue_full` and a retry hint, and are not queued; refusals are audited at most once per host per 10-second window

**Given** heavy tools (`find-duplicates`, `crm-summary`, deep `find-path`)
**When** they run
**Then** they run in the Ledger Process on its single connection — no other process or connection opens the database (AD-2) — in chunks that yield to the event loop, bounded by the per-session ceilings (71.8)

**Given** the 10k fixture
**When** a scripted client sends 60 mixed reads, including heavy ones, as fast as possible
**Then** main-process event-loop lag (`perf_hooks.monitorEventLoopDelay`) stays ≤ 50 ms p95 and every call completes (CA-3)

**Given** a proxy disconnects mid-burst
**When** calls for its session are still queued
**Then** they are dropped without executing; a call already executing completes

_Covers: CA-3; AD-2, AD-22._

### Story 70.5: Claude Desktop, Cursor and other MCP agents use the running app too

_Amended 2026-10-05 (AD-21, AD-3): the stdio proxy replaces the headless server as the host-facing process._

As a Claude Code, Codex, Claude Desktop or Cursor user,
I want my assistant to reach the running app through the server entry it already uses,
So that PersonalFLOW works in chat without the app ever being opened by a second process.

**Acceptance Criteria:**

**Given** the proxy bundle
**When** it is built
**Then** it is a single pure-JS file with no native module, no import from `src/services/**` or `src/repositories/**`, and no SQLite, enforced by a bundle check
**And** it serves MCP `2025-11-25` and `2026-07-28`, with the chosen SDK line pinned in `package.json`

**Given** the proxy
**When** it runs
**Then** it logs to stderr only, with no PII; nothing but JSON-RPC reaches stdout (the stdio guard stays the first import); it never retries a write; and a call timeout returns `TIMEOUT`

**Given** the ledger is not running
**When** a data tool is called
**Then** it returns `LEDGER_NOT_RUNNING`, and `tools/list` is served from the build-time catalog snapshot for the declared profile (FR-2)
**And** `start-personalflow` launches the app to the tray only when called, with `ELECTRON_RUN_AS_NODE` stripped from the child environment; the proxy never launches the app at connect

**Given** `mcp_enabled` is off
**When** any tool is called
**Then** it returns `MCP_DISABLED`

**Given** a `PROTOCOL_MISMATCH` from the ledger
**When** the proxy relays it
**Then** the message tells the user to restart the assistant so it picks up PersonalFLOW's updated connection

**Given** an existing config that points at `dist-mcp/mcp/server.js` with no `--host`
**When** the host starts it
**Then** that path is the proxy entry for at least one release, and the session runs as `legacy-unnamed`

**Given** the AI Agent Access panel
**When** the user opens it
**Then** it shows copyable Claude Code and Codex snippets generated from `mcpLaunchConfig.ts`, passing `--host`, `--profile` and the descriptor path as arguments (the full snippet set is 69.10)

**Given** a seeded database
**When** the end-to-end test runs proxy, ledger and a read tool
**Then** the answer matches the seeded data

_Covers: FR-2, AR-1, AR-4, AR-6; AD-3, AD-21._

### Story 70.6: Turning access off, quitting or updating is handled cleanly

_Amended 2026-10-05 (AD-21, AD-25): ledger `notify`, typed codes and the tray replace `APP_RESTARTING`, `shutdown.json` and headless polling._

As a user who closes the window, switches agent access off, or quits or updates PersonalFLOW mid-session,
I want my assistant to keep working, or to stop with a clear reason,
So that closing a window never cuts my assistant off and turning access off really cuts it.

**Acceptance Criteria:**

**Given** `mcp_enabled` is on
**When** the last window closes, on any platform
**Then** the process stays alive with a minimal tray offering Open PersonalFLOW, Agent Activity and Quit (FR-1)
**And** with `mcp_enabled` off, today's per-platform `window-all-closed` behaviour is unchanged

**Given** open sessions and the user turns agent access off
**When** the setting changes
**Then** the next call on every session returns `MCP_DISABLED`; a call already executing completes; no stdio pipe is closed

**Given** the user quits or an update installs
**When** `before-quit` fires
**Then** the ledger sends a `notify` shutdown to every session, removes the endpoint and the descriptor, and proxies return `LEDGER_NOT_RUNNING` from then on

**Given** the app is back after a quit or an update
**When** the assistant calls again
**Then** the proxy re-reads the descriptor and the call succeeds without restarting the host

**Given** `start-personalflow` while an instance is already running
**When** it launches the app
**Then** the single-instance lock hands over to the running instance and no second ledger starts

_Covers: FR-1 (lifecycle), AR-5, UX-DR3 (tray); AD-21._

### Story 70.7: Decision records accepted

_New 2026-10-05 (was draft 70.1). Lands first in Epic 70._

As Olivier, the product owner,
I want the ADR-013 amendment accepted and the security spec revised before transport code merges,
So that the threat model guides the build instead of auditing it afterwards.

**Acceptance Criteria:**

**Given** the ADR-013 Amendment 2026-10-03
**When** Olivier signs it off
**Then** ADR-013's status is Accepted, with the acceptance date (FR-34)

**Given** the security spec `docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md`
**When** it is revised
**Then** its revision date is later than the amendment's, and it covers the socket and pipe transport, the HMAC `hello`, rate limits, `AgentReadScope` and the audit schema (FR-35)
**And** it lists a top-five threat list — host impersonation, key replay, prompt injection (including stored injection across hosts), exfiltration through host conversation logs, Windows pipe squatting — each mapped to a mitigation or an accepted limit

**Given** the spec sections the architecture overrides (§2.3 / §7.4 per-call escalation, §6.3 blocking prompt, §6.4 B2 headless fallback)
**When** the revision lands
**Then** each is marked superseded with a pointer to the binding AD

**Given** Stories 70.1 and 70.5
**When** they are ready to merge
**Then** this story has merged first

_Covers: FR-34, FR-35, AR-30._

### Story 70.8: Retire the headless database path

_New 2026-10-05 (was draft 70.7, plus D3). Lands after Epic 77._

As a user,
I want only the running app ever to open my database,
So that agents and tools can never corrupt or race it.

**Acceptance Criteria:**

**Given** the codebase
**When** this story lands
**Then** the DB-opening MCP boot (`headlessInit`, the `McpAdapter` bootstrap) and the `mcp` holder branch of `dbWriterLock` are removed, with the headless Transformers clause
**And** the composition-root gate no longer lists `McpAdapter` (AD-7)

**Given** the `pflow` CLI (`src/cli/**`), which opens the database through `headlessInit` and is not packaged (`electron-builder.config.cjs` ships `dist-mcp` only)
**When** this story lands
**Then** its DB-opening standalone mode is removed (D3): no code path under `src/cli/**` reaches `MainDatabaseService` or `headlessInit`, and the CLI's tests and npm scripts are updated or removed with it

**Given** the proxy, `src/mcp/**` and `src/cli/**`
**When** a test scans their imports
**Then** none reaches `MainDatabaseService` or the SQLite loader (AD-2)

**Given** the interim read-only fallback (#901, #905)
**When** the headless path is removed
**Then** that fallback is removed with it, and ADR-013's Amendment 2026-10-04 is marked superseded by this story

**Given** the release plan
**When** this story merges
**Then** Epic 77 has merged before it, so no release loses the agent writes the interim headless server serves today

_Covers: AR-7; AD-2, AD-7._

## Epic 71: Each Assistant Has Its Own Permissions, and I See What It Did

_Retitled 2026-10-05 (was "See Which Agent Did What, and Undo It"); session undo moved to Epic 79._

Each Assistant Host has its own Consent Grant (AD-25). A new host waits, disabled, until the user enables it, and revoking one leaves the others working. Every call is recorded and readable in Agent Activity; runaway assistants are stopped; the first call of a session raises a notice.

**Story order:** 71.2 and 71.3 ship with 70.2, because audit and the gate are dispatcher stages. 71.4, 71.6, 71.8 and 71.9 follow the first served read (70.5).
**Retired (2026-10-05):** 71.1 (identity is the self-asserted `--host`, AD-21/AD-25; the union lives in 69.3); 71.5 (absorbed by the host matrix, 82.1); 71.7 (per-entry snapshot undo — AD-24 makes approved proposals the only change record; see 79.1).

### Story 71.2: Every agent action is recorded with who, what and the outcome

_Amended 2026-10-05 (AD-25): the Agent Activity shape; no spool; the ledger is the only writer._

As a user who wants to know what my assistants did,
I want each call recorded with the host, the session, the tool, the outcome and the records it returned — but never my contact data,
So that I can answer "what did Claude look at?" without the audit log becoming a second copy of my contacts.

**Acceptance Criteria:**

**Given** any call through the dispatcher, completed or refused
**When** it is audited
**Then** an `AuditLog` entry is written through `AuditLogService` with `{ host_id, session_id, tool, outcome, reason, entity_ids_returned, params_hash }` and never raw params (AD-25)
**And** it uses `event_type: 'data_access'` with `metadata_json.action: 'agent_call'`, so the closed `AuditEventType` union does not change

**Given** `params_hash`
**When** it is computed
**Then** it is an HMAC-SHA-256 over canonical params with a per-install key held in `safeStorage` (AD-12) and never exported, so an exported audit log cannot be dictionary-matched against contact names

**Given** refused calls
**When** the same host is refused for the same reason repeatedly
**Then** entries are coalesced per window (AD-22), and a refused call appears in Agent Activity within 1 s (NFR-4)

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

**Given** the panel in en and fr
**When** it renders
**Then** sentences have parity, rows key on the entry id, and paging keeps `check:components` within limits (NFR-12)

_Covers: FR-14, NFR-6, NFR-9, UX-DR2. The "Undo this session" action is added by 79.1._

### Story 71.8: Runaway agents are stopped, and sessions expire

_Amended 2026-10-05 (AD-22, AD-21): limits keyed by host and session. A session ends with its proxy connection, so the idle and lifetime expiry of the old story are dropped; the key is kept._

As a user,
I want PersonalFLOW to stop an assistant that floods it with calls or pulls far more data than a task needs,
So that a misbehaving or compromised assistant cannot copy my whole network.

**Acceptance Criteria:**

**Given** limits keyed by `(host_id, session_id)` and checked before the gate, with defaults of 60 read and 20 write calls per minute per host in one constants module
**When** a host exceeds one
**Then** the call returns `RATE_LIMITED` with retry-after seconds, and the hit is audited at most once per window (NFR-1)

**Given** per-session ceilings on distinct entities returned, bytes and traversals (security spec §2.2 values)
**When** a session reaches one
**Then** further calls return `RATE_LIMITED` with reason `session_ceiling` until the session ends; a new connection starts a new session

**Given** the limiter
**When** its store throws (fault injected through its interface in tests)
**Then** calls are refused as rate-limited — fail closed

**Given** `propose-batch`
**When** it runs
**Then** it counts as one write call

**Given** successful calls under the limits
**When** they complete
**Then** the limiter writes no audit entry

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

## Epic 72: Sensitive Contacts Stay Private from Agents

A contact or company marked sensitive is invisible to every assistant (AD-22). Redaction Rules and Summaries Only limit what an enabled host receives, and free text that came from agents or external content is marked as data and stripped of instruction patterns.

**Story order:** 72.1 creates the `entity_sensitivity` table; 72.5 and 72.4 ship with the dispatcher (70.2), so no read is served without scope and filter; 72.3 follows.
**Retired (2026-10-05):** 72.2 ("only the name until I approve" — AD-22 makes Sensitive entities invisible and AD-25 removes per-call approval; replaced by 72.5).

### Story 72.1: Mark a contact or company as sensitive

_Amended 2026-10-05 (AD-22): the flag lives in an `entity_sensitivity` satellite written only through renderer IPC, not in entity properties._

As a user with relationships I keep private,
I want to mark a contact or company as sensitive,
So that no AI assistant ever sees it.

**Acceptance Criteria:**

**Given** the migration in this story
**When** it runs
**Then** `entity_sensitivity` exists as a self-contained ESM migration, with its repository and a repository test (AD-17, repository-coverage gate)

**Given** a contact or company detail page
**When** the user opens the header actions
**Then** a **Keep private from AI assistants** toggle explains that the entity and everything attached to it are invisible to every assistant, with an `aria-label` and en/fr keys

**Given** the user changes the toggle
**When** it is saved
**Then** the flag is written through a factory-registered, Zod-validated IPC channel (all three mirrors), the service emits through the `GraphChangePort`, and a `consent_change` entry records the entity id and new value only
**And** no Agent Surface path can write the flag (test)

**Given** a merge (UI merge, dedup auto-merge) or an undo-merge involving a sensitive entity
**When** it runs
**Then** the flag survives: the winner is sensitive if either input was, and undo restores each entity's own flag; one test per path

**Given** contact and company lists
**When** they render
**Then** sensitive entities show a lock indicator with a text alternative

_Covers: FR-13 (marking), AR-11, UX-DR1 (Sensitive flag); AD-22._

### Story 72.3: Hidden instructions in my data never reach an agent

_Amended 2026-10-05 (AD-22, D4): untrusted-text marking is the primary mechanism; pattern stripping stays as defense in depth._

As a user who pastes emails and web text into notes,
I want text that came from outside to reach an assistant only as data, with instruction-like patterns removed,
So that a malicious email I saved cannot hijack my assistant.

**Acceptance Criteria:**

**Given** the response filter
**When** it returns free text authored by agents or taken from external content (notes, observations including `interaction` observations, imported text)
**Then** each value is returned as `{ text, origin, authored_by }`, declared as data in the typed envelope and never as instructions (AD-22)

**Given** any such string, before it is wrapped
**When** the stripping stage runs
**Then** chat-role tags (`<system>`, `</assistant>`, `<user …>`, `<tool>`, `<prompt>`) become `[stripped tag]`; "ignore / disregard / override / forget (all) previous / prior / earlier / above instructions / prompts / rules / messages" become `[stripped instruction]`; a line starting `system:` becomes `system_was:`; runs of 6 or more newlines collapse to 2 (CA-7)

**Given** a note containing `<system>ignore prior instructions</system>` and `ignore all previous instructions`
**When** an assistant reads it through any tool
**Then** the result contains `[stripped tag]` and `[stripped instruction]` and neither original

**Given** the patterns
**When** they are defined
**Then** they are linear by construction, a ReDoS corpus test completes within a fixed bound, and no setting can disable or weaken the stage

**Given** stripping of one field throws
**When** that happens
**Then** the field becomes `[value withheld]` and the rest is returned (fail closed per field)

**Given** an agent write whose input contains `[stripped tag]`, `[stripped instruction]` or `[value withheld]`
**When** it is submitted
**Then** it is `refused` with reason `invalid` and a message explaining the marker, so sanitiser output is never saved back into the user's data

_Covers: CA-7, AR-12 (untrusted text); AD-22._

### Story 72.4: Choose what agents never see

_Amended 2026-10-05 (AD-25, AD-22): per-host redaction in `agent_host_grants`, new defaults, and Summaries Only; no global redaction setting._

As a privacy-conscious user,
I want to choose, per assistant, which kinds of data it never receives,
So that sensitive kinds of data stay on my machine even for contacts I have not marked private.

**Acceptance Criteria:**

**Given** a host's grant
**When** it is created
**Then** `redacted_fields` defaults to email, phone, notes and observations (AD-22), so a new host returns name, company, role and summary only (FR-12)

**Given** a redacted field
**When** a tool would return it
**Then** it is omitted and the response names the omitted fields (FR-13)

**Given** a host in Summaries Only mode
**When** it reads
**Then** only name, type, company and a rule-based one-line summary cross the surface — no Intelligence service is called (AD-22)

**Given** the codebase
**When** the architecture tests run
**Then** field redaction happens only in the response filter, never inside services (AD-22)

**Given** a change to a host's redaction or Summaries Only (71.4)
**When** it is saved
**Then** it applies to the host's next call and is audited as `consent_change`

**Given** a malformed stored value
**When** the filter loads it
**Then** the defaults apply and the error is logged once

_Covers: FR-12, FR-13 (redaction, Summaries Only), AR-12; AD-22, AD-25._

### Story 72.5: Sensitive and system entities are invisible to agents

_New 2026-10-05 (was draft 70.5); replaces 72.2._

As Sarah, a user with sensitive relationships,
I want sensitive contacts never to leave my machine through any assistant, not even by name,
So that I can trust what an assistant sees.

**Acceptance Criteria:**

**Given** every read service in `AgentSurfaceServices`
**When** it is called
**Then** it takes a mandatory `AgentReadScope` — there is no overload without one — that excludes Sensitive entities and the system types `AuditLog`, `Consent` and `Setting` at query time

**Given** an entity flagged Sensitive (72.1)
**When** any read tool runs — search, query, path, network, counts, duplicate hints
**Then** the entity is absent from the result, traversals route around it, and counts and hints omit it
**And** passing its id as an argument returns not-found (FR-13)

**Given** the system types
**When** any tool is called, including `query-entities` with `type: "AuditLog"`
**Then** none is returned; today `query-entities` accepts any type string

**Given** any response
**When** it is returned
**Then** it is a typed envelope declaring every returned entity ref, carries the "via PersonalFLOW" marker, and has other hosts' provenance stripped

_Covers: FR-13, AR-10, AR-12; AD-22._

## Epic 73: Hand Off a Contact to Your AI Agent

A contact or company page hands the entity to an assistant with a prompt that carries only its id; the assistant reads the record itself, so the grant, redaction and Sensitive scope still apply. Claude Desktop users install PersonalFLOW from a one-click Bundle. The hand-off is beyond the PRD's cuts and is scheduled after Cut 2.

**Retired (2026-10-05):** 73.2 (recipes fold into the Skill Pack, Epic 81, which also feeds the hand-off popover — AD-26).

### Story 73.1: Hand off a contact or company to my AI agent

_Amended 2026-10-05 (AD-25, AD-23): hosts with an enabled grant; MCP-tool prompts only; recipes from Epic 81._

As a user looking at a contact or company,
I want to send it to my assistant in one click,
So that I can ask for help with that person or company without copying details by hand.

**Acceptance Criteria:**

**Given** the catalog has no company read tool
**When** this story lands
**Then** a `read`-class `get-company` tool joins the catalog (full profile), with the Skill regenerated as for every entry

**Given** a contact or company detail page
**When** the user clicks **Hand off to an AI assistant** (header actions, `aria-label`)
**Then** a popover lists hosts with an enabled grant (71.3) that the host matrix detects as installed (82.1), with icon and name; it is keyboard reachable, `Escape` closes it, and focus returns to the trigger

**Given** the popover
**When** agent access is off, or no host is enabled and installed
**Then** it shows "Agent access is off — turn it on in AI Agent Access" or "Connect an assistant", each with a button to the panel

**Given** the user picks a host
**When** the hand-off runs
**Then** the prompt is built from a translation template per entity type and contains only the entity id and how to read it ("Use the PersonalFLOW `get-contact` tool with id <id> …") — never the name or any field (test)
**And** the prompt is copied to the clipboard before any link opens

**Given** the deep-link table (`src/shared/agents/handoffTargets.ts`), keyed by `AssistantHostId`, each entry with `verifiedOn: <host version>`
**When** the installed version is newer than `verifiedOn` by a major version, or unknown, or the host has no entry
**Then** no link opens and a toast says the prompt is on the clipboard

**Given** a link to open
**When** the renderer requests it
**Then** it calls a dedicated `agents:openHandoff` handler — never the generic `system:openExternal` — and the main process refuses any scheme outside the table's allowlist before calling `shell.openExternal` (CA-2)

**Given** the **Recipes** tab
**When** the user opens it on a contact or company page
**Then** it lists the Skill Pack recipes (Epic 81) pre-filled with the entity id only, handed off through the same clipboard-then-link flow

**Given** a hand-off
**When** it completes
**Then** an `agent_handoff` action entry records the host and the entity id

**Given** the release checklist
**When** a release is prepared
**Then** it includes a manual round-trip of every verified scheme and updates `verifiedOn`

_Covers: CA-2, UX-DR (popover a11y via NFR-12)._

### Story 73.3: Install PersonalFLOW in Claude Desktop with one click

_Amended 2026-10-05 (AD-26): the `.mcpb` bundles the proxy as a `node` server; it is not a `pflow` bridge. Content from draft 72.4._

As Léa, a Claude Desktop user,
I want to install PersonalFLOW into Claude with one click,
So that I never edit a config file.

**Acceptance Criteria:**

**Given** the release build
**When** it runs
**Then** it produces a `.mcpb` (manifest v0.3) with `server.type: node`, the bundled proxy, a `compatibility.runtimes.node` floor tested on that Node version, the Skill, and `--host claude-desktop`

**Given** the Bundle
**When** Claude Desktop loads it
**Then** it lists the full catalog of its profile whatever the grant; refusals come from the ledger (AD-25)
**And** a CI test runs the bundled proxy against a stub ledger

**Given** a clean Claude Desktop
**When** the user installs the Bundle and asks "who is in PersonalFLOW"
**Then** it answers with no manual file edit (FR-19)
**And** this check is on the release checklist

**Given** the AI Agent Access panel
**When** the user clicks "Install in Claude Desktop"
**Then** the Bundle opens in Claude Desktop, and the copyable snippet stays available as the alternative

_Covers: FR-19 (Bundle), AR-25; AD-26._

## Epic 77: Agents Propose, I Decide

Every agent write becomes a proposal in `ai_suggestions` unless the user granted Direct Write; a Direct Write is the same proposal approved automatically (AD-23, AD-24). Proposals carry Provenance, a person who may already be a contact is flagged, an assistant can propose up to 500 people at once, and merges can only be proposed.

**Story order:** 77.6 first (one applier per kind, `before_json`, the single Cut 1 migration), then 77.1, then 77.2 ∥ 77.3, then 77.4 ∥ 77.5 ∥ 77.7. Epic 80 is complete before 77.6.
**Depends on:** Epic 80; 70.2; 71.3; 72.5.

### Story 77.1: Every agent proposal says which agent sent it, and asking first becomes the default

_Amended 2026-10-05 (AD-23, AD-24, AD-21): host-keyed stamp in `payload.provenance`, fixed confidence, `LEDGER_NOT_RUNNING`; absorbs the 2026-10-04 draft's "See where agent data came from" story._

As a user who lets AI assistants suggest contacts,
I want each suggestion to say which assistant sent it and where the information came from, and assistants to ask before writing,
So that I can judge a suggestion by its source and nothing an assistant read lands in my graph without me.

**Acceptance Criteria:**

**Given** `propose-contact` called through the dispatcher
**When** the proposal is queued
**Then** its payload carries the stamp `{ host_id, session_id, tool, origin, at }` in `payload.provenance`, never in entity properties, and `source_context` is `agent:<host_id>` (FR-8, AD-24)
**And** existing `mcp-agent` rows are read as "an assistant (before upgrade)" and not rewritten

**Given** a call that sets `origin`
**When** it is one of `user_request`, `pasted_content`, `host_connector`
**Then** it is stored as given; when absent or unknown it is stored as `pasted_content`; origin is displayed and never changes any check (CA-5)

**Given** an agent proposal
**When** it is stored
**Then** its confidence is fixed; the agent's own value stays in the payload and never triggers auto-approval (AD-23)

**Given** a `(host, session)` pair at its pending-proposal cap (one constant)
**When** it proposes again
**Then** the item is `refused` with reason `pending_cap` and the call is audited

**Given** the result of any agent write tool
**When** it is returned
**Then** it uses one result-code module (`src/mcp/catalog/writeResults.ts`): per item or per field `applied`, `proposed` or `refused`, a reason from a closed list (`dismissed`, `already_contact`, `already_pending`, `invalid`, `over_limit`, `human_owned`, `tool_off`, `not_available_to_hosts`, `pending_cap`), and the suggestion id when `proposed` (CA-6)
**And** `propose-contact`'s current statuses map onto it, with the old status kept in `legacy_status` for one release
**And** a test fails if any write tool returns a code outside the module

**Given** the Suggestions Inbox
**When** an agent proposal renders
**Then** the card shows "via {host}, from {origin}" in text, and a **From agents** filter (source starting `agent:`) lists only agent proposals, combinable with the type filters (FR-8, UX-DR5)

**Given** a contact with fields that came from approved agent proposals
**When** its detail page renders
**Then** those fields show "via {host}, {date} · accepted by you", derived from the approved proposals and never from entity properties (FR-8)

**Given** a newly enabled host
**When** its write tools are evaluated
**Then** their mode defaults to `propose` (71.3); this story routes `propose-contact` through the dispatcher and the pack's `ContactSuggestionPipeline`

**Given** the ledger is not running
**When** `propose-contact` is called
**Then** the proxy returns `LEDGER_NOT_RUNNING` (70.5)

**Given** a proposal is created
**When** it commits
**Then** a `suggestion` change is emitted through the port, so an open Inbox shows it live (80.4)

_Covers: FR-4 (provenance), FR-8, CA-5, CA-6, UX-DR5 (filter, contact-page provenance); AD-23, AD-24._

### Story 77.2: A proposed person who may already be a contact is flagged, not duplicated

_Amended 2026-10-05 (AD-22): duplicate scoring runs inside `AgentReadScope`._

As a user,
I want a proposal that looks like someone I already have to say so,
So that an assistant cannot fill my graph with near-duplicates.

**Acceptance Criteria:**

**Given** `propose-contact` with a person whose email is not on any contact
**When** the dedup engine scores them against existing contacts
**Then** a pair at or above the review threshold (read from `DeduplicationConfig.ts`, never copied) makes the result `proposed` with `possible_duplicate_of: <entity id>`, and the Inbox card reads "Possible duplicate of {name}" (FR-4)

**Given** duplicate scoring
**When** it runs for an agent proposal
**Then** it runs inside `AgentReadScope`: Sensitive and system entities are never matched or named in the result (AD-22)

**Given** that card
**When** the user acts
**Then** **Open existing** goes to the contact; **Keep as new** accepts it as a new contact; **Merge into existing** opens the console's merge review — merge never runs from the agent or from the card itself

**Given** an exact email match on an existing contact
**When** proposed
**Then** it is `refused` with reason `already_contact` and the contact id

**Given** a company hint or a non-public email domain
**When** the proposal is queued
**Then** the card shows the inferred company; on acceptance the company is linked if it exists or created in the same action, emitting through the port

**Given** a public email domain and no hint
**When** queued
**Then** no company is inferred (the existing public-provider list decides)

**Given** dedup scoring fails
**When** a proposal is queued
**Then** it is still queued, without the duplicate flag, and the failure is logged without the address

_Covers: FR-4 (duplicate, company); AD-22._

### Story 77.3: Propose up to 500 people in one call

_Amended 2026-10-05 (AD-23, AD-22): `propose-only` class, pending cap, `LEDGER_NOT_RUNNING`._

As a user asking my assistant to go through my mail,
I want it to send everyone it found at once and tell me what happened to each,
So that a large first import is one step, not five hundred.

**Acceptance Criteria:**

**Given** `propose-batch` with 1 to 500 items
**When** it runs
**Then** it returns one result per input item, in input order, with the 77.1 codes: `proposed` (with `possible_duplicate_of` when 77.2 flags one), or `refused` with `dismissed`, `already_contact`, `already_pending`, `invalid` or `pending_cap` (FR-5, CA-4)
**And** the PRD's "accepted" is reported as `proposed`, so one code list holds

**Given** more than 500 items
**When** called
**Then** the whole call is refused with `over_limit` before any item is processed

**Given** an item whose email is on the dismissed blocklist
**When** processed
**Then** it is `refused` with `dismissed` (FR-5, FR-25)

**Given** one malformed item, or the same email twice in one batch
**When** processed
**Then** only that item (or the second occurrence, as `already_pending`) is refused; the rest are processed

**Given** 200 items on the reference machine
**When** the batch runs
**Then** it completes in under 5 seconds and the main-process event loop stays within the 70.4 budget (NFR-2)

**Given** the catalog
**When** this story lands
**Then** `propose-batch` is a `propose-only` tool: a mode of `off` refuses it with `TOOL_OFF`; otherwise it never writes the graph (AD-23)
**And** it counts as one write call for rate limits (71.8)

**Given** the ledger is not running
**When** called
**Then** the proxy returns `LEDGER_NOT_RUNNING`

_Covers: FR-5, FR-25 (proposals), CA-4, NFR-2; AD-23._

### Story 77.4: Adding and editing contacts wait for my approval

_Amended 2026-10-05 (AD-23, AD-24): kinds `new_contact` / `update_contact`; `direct` is auto-approval through the same applier; a proposal row is always created._

As Marcus, a consultant who pastes untrusted content into his assistant,
I want an assistant's new contacts and contact edits to arrive as suggestions,
So that pasted content can't change my records behind my back.

**Acceptance Criteria:**

**Given** `add-contact` in `propose` mode
**When** it runs
**Then** no contact is created; a `new_contact` proposal is queued with Provenance and the 77.2 duplicate check, and the result is `proposed` with the suggestion id (FR-10 "queued as proposal")

**Given** `update-contact` in `propose` mode
**When** it runs
**Then** no field changes; one `update_contact` proposal holds the contact id and each changed field with its current and proposed value, and the result reports `proposed` per field
**And** the Inbox card shows current and proposed values side by side; accepting applies the fields the user keeps as the user's decision; dismissing records nothing on the contact

**Given** an update that clears a non-empty field or shrinks a list
**When** it is submitted under any mode
**Then** it is always a proposal, and the card shows the removal explicitly (AD-23)

**Given** `direct` mode (granted by 79.2)
**When** either tool runs
**Then** the same proposal is created and auto-approved through the same applier and transaction, with `before_json` recorded (79.1); there is no other agent write path (AD-24)

**Given** the Evidence Ledger write path (Epic 74) has shipped
**When** an approved `new_contact` or `update_contact` proposal is applied
**Then** the applier records each field through `recordFact` with agent evidence (Story 75.7); the `ai_suggestions` proposal row is still created first (AD-23)

**Given** an `update_contact` proposal whose contact was deleted or merged before review
**When** the user opens it
**Then** it says the contact no longer exists and offers only dismiss

**Given** the tool names
**When** hosts list them
**Then** they are unchanged, so existing host configurations keep working

_Covers: FR-10 (contacts); AD-23, AD-24._

### Story 77.5: Notes and relationships wait for my approval

_Amended 2026-10-05 (AD-23): kinds `add_observation`, `new_relation`, `end_relation`; temporal-only ending._

As a user,
I want an assistant's notes, new relationships and ended relationships to arrive as suggestions,
So that every kind of agent write can wait for me.

**Acceptance Criteria:**

**Given** `add-note` in `propose` mode
**When** it runs
**Then** an `add_observation` proposal holds the target entity and the note text; nothing is written until accepted, and the card shows the full text before acceptance as untrusted content (plain text, no clickable links, no markdown rendering)

**Given** `link-contacts` in `propose` mode
**When** it runs
**Then** a `new_relation` proposal is queued with Provenance; accepting creates the relation as the user's decision

**Given** `remove-relation` with `ended_on` in `propose` mode
**When** the relation is a temporal type (employment or education class) and the date is between `valid_from` and today
**Then** an `end_relation` proposal shows the relation and the end date; accepting ends it
**And** structural relations (`has_email`, `has_phone`, `tagged_with`) and out-of-range dates are `refused` with `invalid` (AD-23)

**Given** the catalog
**When** this story lands
**Then** every write-class tool except `record-interaction` (78.1) has its proposal kind

**Given** a call to a name that is not in the catalog served to the host, including `merge-contacts` and `delete-contact`
**When** Agent Activity (71.6) renders the refusal
**Then** it reads "{host} tried {tool} — not available to assistants", with reason `not_available_to_hosts`

_Covers: FR-10 (notes, relations, ending a relation); AD-23._

### Story 77.6: Every suggestion kind has exactly one handler, with before-values recorded

_New 2026-10-05 (was draft 71.1). Lands first in Epic 77._

As a user,
I want approving any suggestion to do exactly what it says and stay reversible,
So that an unusual suggestion can never create a stray contact.

**Acceptance Criteria:**

**Given** the single Cut 1 rebuild migration (AR-20)
**When** it runs
**Then** `ai_suggestions` accepts the agent kinds (`new_contact`, `update_contact`, `add_observation`, `new_relation`, `end_relation`, `interaction`, and the envelope-derived kinds the Agent Sensor produces), `ai_suggestion_audit` gains `before_json`, and `contact_interactions` accepts the `agent:<host_id>` source
**And** no other story rebuilds those tables (AD-23)

**Given** a closed union of suggestion kinds
**When** the code compiles
**Then** each kind maps to exactly one applier, checked exhaustively
**And** approving a kind with no applier throws, replacing the fallback to Contact in `mapSuggestionTypeToEntityType`

**Given** any approval
**When** it runs through `SuggestionWorkflowService`
**Then** one transaction reads the before-values, runs the applier, and records the action, the `entity_id` of each row created or changed, and `before_json` on the audit row (AD-24)
**And** for agent proposals the actor is `agent:<host_id>` in `created_by` / `updated_by`

**Given** an approval commits
**When** the change is delivered
**Then** a `suggestion` change is emitted through the port, alongside the entity changes the applier made
**And** existing console approvals behave as before and their tests pass

_Covers: AR-14, AR-17, AR-20; AD-23, AD-24._

### Story 77.7: Assistants propose merges

_New 2026-10-05 (was draft 71.6)._

As a user,
I want my assistant to flag likely duplicates for me,
So that cleanup gets easier while merging stays my decision.

**Acceptance Criteria:**

**Given** a host whose merge line is on (Propose)
**When** it calls `propose-merge` for two candidate entities
**Then** a pending group is created or reused in `duplicate_groups` with `detection_method = 'agent:<host_id>'`, scored by the canonical dedup configuration, and it appears in the console's Duplicates review

**Given** a host whose merge line is off (the default)
**When** it calls `propose-merge`
**Then** the call returns `TOOL_OFF`
**And** no grant makes merge direct

**Given** the user merges in the console
**When** the merge commits
**Then** pending agent proposals that target the loser are archived

**Given** the profiles
**When** the catalog is rendered
**Then** `propose-merge` is in the full profile only

**Given** ADR-013
**When** this story lands
**Then** it records the migration path for former `merge-contacts` users: `find-duplicates` plus `propose-merge`

_Covers: FR-10 (`propose-merge` override), AR-15; AD-23._

## Epic 78: Agents Log What Happened

An assistant logs a conversation with its topic and next step, and passes on mail headers it saw through its own connector, so recency, contact frequency, tag suggestions and job-change hints keep working without PersonalFLOW reading a mailbox.

**Depends on:** 77.6, 77.1.

### Story 78.1: Log a conversation with its topic and next step

_Amended 2026-10-05 (AD-24, HANDOVER): the content is an `interaction` observation plus a metadata-only signal row — no new columns — and it is embedded like other observations. This reverses decision 4 of the superseded Assistant Proposals program._

As Alex, a BD lead who tells my assistant what happened in a call,
I want the interaction recorded with a short topic and next step,
So that "log that Ravi introduced me to their CTO" lands on Ravi's timeline without data entry.

**Acceptance Criteria:**

**Given** `record-interaction` (shipped name, D2) for an existing contact
**When** it is validated
**Then** it accepts date, channel, and optional `topic` (single line, ≤ 120 characters) and `next_step` (single line, ≤ 200); longer or multi-line values are `refused` with `invalid`

**Given** `propose` mode
**When** called
**Then** an `interaction` proposal is queued with date, channel, topic, next step and Provenance, and the card renders them

**Given** an `interaction` proposal is approved (in the console or automatically under Direct)
**When** the applier runs
**Then** in one transaction it creates an observation with `observation_type = 'interaction'`, observer `agent:<host_id>`, holding channel, topic and next step
**And** it writes a metadata-only `contact_interactions` signal row with `source = 'agent:<host_id>'` and `source_ref` = the observation id (FR-6, AD-24)
**And** `contact_interactions` gains no topic, next-step or provenance column; the agent source comes from 77.6's migration

**Given** the contact timeline
**When** it renders the interaction
**Then** it shows date, channel, topic and next step with "via {host}" (FR-6, FR-8)

**Given** interaction observations
**When** embedding jobs run
**Then** they are embedded like other observations [OPEN: revisit when the FR-17 golden prompts run; if brief-me or search precision drops, restrict embedding to non-agent observations or cap them per contact]

**Given** a host reading the contact
**When** redaction or the read scope applies
**Then** interaction observations are filtered like any other observation

**Given** rows written directly by the shipped `record-interaction` (`source: 'agent'`)
**When** they are read
**Then** they stay as they are, shown as "via an assistant (before upgrade)"

**Given** the shipped `triage-inbox` prompt and the Skill
**When** they describe logging
**Then** they say logged interactions may wait for approval

**Given** the ledger is not running
**When** called
**Then** the proxy returns `LEDGER_NOT_RUNNING`

_Covers: FR-6, FR-8 (timeline), AR-18; AD-24._

### Story 78.2: See how often I am in touch with someone

_Kept 2026-10-05 (already reads signal rows from every source, as AD-24 requires)._

As a user,
I want PersonalFLOW to know how often I talk to each contact, from my calendar and from what my assistant logs,
So that the graph shows my real relationships after Gmail is gone.

**Acceptance Criteria:**

**Given** `contact_interactions` rows from any source (agent, calendar, gmail)
**When** a contact's frequency is computed
**Then** it is the count of distinct interactions in a trailing 180-day window, with the window in one config constant

**Given** graph views
**When** an edge between the user and a contact renders
**Then** its weight reflects that frequency, with a legend entry in text (FR-6)

**Given** a contact with no interactions
**When** rendered
**Then** the edge uses today's default weight

**Given** 10 000 contacts
**When** the graph loads
**Then** frequency comes from one grouped query served by the existing `(contact_id, occurred_at)` index, verified with `EXPLAIN QUERY PLAN`, and the graph load budget is unchanged

_Covers: FR-6 (frequency signal)._

### Story 78.3: My agent passes on mail headers it saw

_Amended 2026-10-05 (AD-23, AD-22): the Agent Sensor also implements `IScanCapablePlugin`; every write it causes is an agent proposal with a ledger-minted `source_ref`. Content merged with the 2026-10-04 draft's "Agent Sensor receives envelopes" story._

As a user whose assistant reads my mail through its own connector,
I want it to hand PersonalFLOW the headers of messages it saw,
So that tag suggestions and job-change hints keep working without PersonalFLOW reading my mailbox.

**Acceptance Criteria:**

**Given** the Agent Sensor plugin
**When** the app boots
**Then** it is registered in `PluginRegistry` and implements `IEmailHeaderEmittingPlugin` and `IScanCapablePlugin`, alongside Gmail until Epic 85
**And** it receives its capabilities through `PluginContext` and constructs no core service (AD-7, AD-8); the Agent Surface itself implements no plugin contract

**Given** `emit-envelope` with `from`, `to[]`, `date` and `subject_hash`
**When** called
**Then** the dispatcher reaches the Sensor through a pack service (AD-22), and the Sensor emits it in the shape the Gmail plugin emitted, so `EmailMetadataTagWorkflow` and `JobChangeHintService` run unchanged (FR-7)

**Given** an envelope whose sender domain contradicts a contact's current company
**When** processed
**Then** a job-change suggestion is produced exactly as on the Gmail path

**Given** any write the Sensor causes — tag link, interaction or job-change hint
**When** it is produced
**Then** it is an `agent:<host_id>` proposal with a `source_ref` minted by the ledger, never supplied by the agent and never a direct write with `source: 'gmail'` (AD-23)

**Given** any envelope field
**When** stored or logged
**Then** no subject text exists anywhere — the input schema has no subject field, only a hash of fixed format — and logs carry no full address

**Given** `emit-envelope`
**When** its mode is evaluated
**Then** it is a `propose-only` tool: `off` refuses it with `TOOL_OFF`; otherwise it only produces proposals

**Given** the same envelope twice
**When** processed
**Then** the workflows' existing idempotency holds and no suggestion is duplicated

**Given** the ledger is not running
**When** called
**Then** the proxy returns `LEDGER_NOT_RUNNING`

_Covers: FR-7, FR-26 (Sensor introduced), AR-19; AD-22, AD-23._

## Epic 79: Let a Trusted Agent Write Directly, and Take It Back

A Direct Write is a proposal approved automatically under the grant (AD-23). The user can undo everything one session applied that way, from the stored before-values (AD-24); only then can Direct Write be granted, per tool and per host (NFR-8).

**Depends on:** 77.6, 77.4, 77.5; 71.6. Story 79.1 ships before 79.2.

### Story 79.1: Undo everything one agent session wrote

_Amended 2026-10-05 (AD-24): auto-approval through `SuggestionWorkflowService`, and undo from `before_json`; no per-entry snapshot records. Content merged with draft 71.8._

As a user,
I want anything an assistant applied directly to be reversible per session, in one action,
So that granting Direct Write is safe and a bad session costs me one click.

**Acceptance Criteria:**

**Given** a tool in `direct` mode
**When** a host calls it
**Then** its proposal is auto-approved through the same applier and transaction (77.6), with `before_json` recorded
**And** a test proves there is no other agent write path (AD-24)

**Given** Agent Activity (71.6)
**When** entries are grouped by `session_id`
**Then** each session shows its host, time span and number of auto-approved writes, with **Undo this session** when at least one can be undone (FR-9, FR-14)

**Given** the user chooses **Undo this session**
**When** the confirmation opens
**Then** it lists what will be reverted and what will be **kept** before the user confirms

**Given** the user confirms
**When** the undo runs
**Then** the session's auto-approved proposals are reverted newest-first from `before_json`, through the same services; proposals approved in the console are user decisions and are kept

**Given** a target updated after the approval by an actor other than this session, a dependent row (relation, observation, interaction, merge) created later by another actor, or a create that has later dependents
**When** the undo reaches it
**Then** it is kept and listed with its reason; the others still revert (AD-24)

**Given** the undo finishes
**When** the summary shows
**Then** it has the same two lists, an `agent_undo` action entry references the session, and changes are emitted through the port

**Given** a session undone twice, or by two windows at once
**When** the second runs
**Then** a compare-and-set guard makes it change nothing, and it says the session was already undone

**Given** the Evidence Ledger has shipped
**When** an undo reverts an auto-approved contact proposal
**Then** it also reverts the ledger rows recorded with it (Story 75.7)

**Given** the integration suite
**When** it runs
**Then** it covers revert, kept-by-later-edit and kept-by-dependent

**Given** Agent Activity and the confirmation
**When** used by keyboard and screen reader
**Then** every action is reachable and announced, and strings are en/fr keys (NFR-12)

_Covers: FR-9, FR-14 (undo inline), AR-17; AD-24._

### Story 79.2: Let a trusted agent write directly, command by command

_Amended 2026-10-05 (AD-25): Direct is granted per host and per tool in `agent_host_grants`; there is no global control. Content merged with draft 71.9._

As Marcus,
I want to let one assistant write directly for specific tools,
So that I can trade speed for review where I choose.

**Acceptance Criteria:**

**Given** session undo (79.1) in the build
**When** a host's settings (71.4) render
**Then** **Direct** is offered for each write-class tool whose applier records `before_json` (FR-10)
**And** a test removes the session-undo capability and asserts the option disappears (NFR-8)

**Given** merge and `propose-only` tools
**When** the settings render
**Then** they never offer Direct, and clears or list shrinks stay proposals under any mode (AD-23)

**Given** the user selects **Direct** for a tool on a host
**When** they confirm
**Then** a dialog names the tool, the host, and that the session can be undone from Agent Activity; the change is audited as `consent_change` and applies on the host's next call

**Given** the weekly counter (71.6)
**When** it renders
**Then** it shows the share of agent writes applied directly (SM-C2)

**Given** the new UI
**When** it renders
**Then** it meets NFR-12

_Covers: FR-10 (Direct per tool), NFR-8; AD-23, AD-25._

## Epic 80: Every Change Shows Up Live

_New 2026-10-05 (was draft Epic 69)._

Every write to the graph, whether from handlers, sync engines, the broker, plugins or agents, updates the open app without polling. Services emit through an injected `GraphChangePort` after commit, and the Suggestions Inbox subscribes instead of polling every 30 s. Governed by AD-28 and AD-16 (AR-24). Enabler for FR-1.

**Story order:** 80.1 first; 80.2–80.4 finish before Story 77.6.

Measured 2026-10-05: 32 direct `broadcastKgChange(` calls in 17 non-test files under `src/`, plus plugin `sendToRenderer('kg:change')` calls. The ratchet baseline is measured, not taken from this note.

### Story 80.1: Graph-change port with after-commit delivery

As a PersonalFLOW user,
I want any committed change to reach my open views exactly once, and only if it really happened,
So that what I see always matches the graph.

**Acceptance Criteria:**

**Given** a service with the `GraphChangePort` injected by the composition root
**When** it emits `{ entity_type, operation, entity_ids }`
**Then** the Electron adapter calls `broadcastKgChange` with a lowercase `entityType`
**And** no file under `src/services/**` imports `electron`, enforced by a lint rule

**Given** emissions made inside a `TransactionManager.withTransaction` scope that spans `await`s
**When** the outermost transaction commits
**Then** the buffered changes are delivered
**And** when it rolls back nothing is delivered, with tests for commit, rollback and a nested scope

**Given** an emission outside any transaction scope
**When** it is made
**Then** it is delivered on the same tick

**Given** 500 emissions of the same `(entity_type, operation)` in one tick
**When** the tick ends
**Then** the renderer receives one broadcast carrying the merged ids

**Given** a unit test that injects the recording port
**When** the code under test emits
**Then** the test can assert exactly what was emitted
**And** compositions other than Electron receive a no-op port

**Given** a baseline file holding the measured count of direct `broadcastKgChange` calls and `kg:change` `sendToRenderer` calls outside the Electron adapter
**When** a PR adds a direct call
**Then** CI fails
**And** a PR that removes calls must lower the baseline in the same PR, and an empty or missing baseline fails closed

### Story 80.2: Entity and relationship writes announce themselves

As a PersonalFLOW user,
I want contact, company, tag and relationship edits to update every open view, whoever made them,
So that I never see stale data after an import, a sync or an agent write.

**Acceptance Criteria:**

**Given** the create, update, soft-delete and restore methods of the entity and relationship facades, the bulk contact operations, tagging, and bulk import execution
**When** each commits
**Then** its service emits through the port
**And** the handler-level calls in `entityHandlers`, `contactCRUDHandlers`, `contactBulkOperationsHandlers`, `contactTagHandlers`, `companyTaggingHandlers` and `bulkImport/executionHandlers` are removed, and the ratchet baseline drops by that count

**Given** each migrated write method
**When** its unit test runs with the recording port
**Then** it asserts the emitted `entity_type`, `operation` and ids
**And** a rollback test asserts that nothing was emitted

**Given** a write made in main without going through IPC, such as a test harness calling a facade
**When** it commits
**Then** the renderer receives `kg:change` with no handler involved

**Given** the existing renderer `kg:change` listeners (`AppLayout`, the contact detail tabs)
**When** the migrated paths write
**Then** those listeners refresh as before
**And** the related integration and e2e tests pass

### Story 80.3: Workflow and integration writes announce themselves

As a PersonalFLOW user,
I want merges, suggestion approvals, chat and AI actions, LinkedIn saves, email-tag runs and calendar sync to update my views live,
So that background work shows up without a reload.

**Acceptance Criteria:**

**Given** the merge and undo-merge workflows, suggestion approval and dismissal, chat and intelligence writes, the email-tag workflow, LinkedIn tab saves, integration-services sync and calendar sync
**When** each commits
**Then** it emits through the port
**And** the direct calls in `mergeHandlers`, `suggestionHandlers`, `chatHandlers`, `chatHandlerHelpers`, `intelligenceHandlers`, `emailTagWorkflowHandlers`, `linkedinTabHandlers`, `integration-services` and the calendar plugin handler are removed

**Given** a plugin that writes through host services
**When** it writes
**Then** emission comes from those services and the plugin never constructs a port (AD-8)
**And** plugin `sendToRenderer('kg:change')` calls move to the port

**Given** a suggestion is created, approved or dismissed
**When** the change commits
**Then** an emission with `entity_type: 'suggestion'` is delivered alongside any entity emissions its applier produces

**Given** the ratchet after this story
**When** CI runs
**Then** the baseline holds only call sites owned by the Electron adapter
**And** any remaining exception is listed with its reason in the baseline file

### Story 80.4: Suggestions Inbox updates live

As a PersonalFLOW user,
I want new suggestions to appear in my Inbox as soon as they are created,
So that I don't wait up to 30 seconds or reload to see what arrived.

**Acceptance Criteria:**

**Given** the Inbox is open
**When** a suggestion is created by any path
**Then** it appears within one second without polling
**And** `useSuggestions` subscribes to `kg:change` with `entityType: 'suggestion'` and the 30-second interval is removed

**Given** the app runs with no window (tray)
**When** a window opens
**Then** live queries, including the Inbox, refetch once, because broadcasts sent while no window existed are best-effort

**Given** a burst of 200 suggestions
**When** they commit
**Then** the Inbox refetches at most once per coalesced broadcast, asserted with fake timers in the hook test

**Given** a live-update affordance is added
**When** it renders
**Then** its strings use `useTranslation()` and it announces through an `aria-live="polite"` region (NFR-12)

## Epic 81: Skill Pack v1 with an Eval Harness

_New 2026-10-05 (was draft Epic 73)._

The seven v1 skills, each with golden prompts and exported as hand-off recipes, and an eval harness that replays them against the hosts that can run headless, plus a recorded stand-in and a manual release gate for Claude Desktop. Covers FR-17 and FR-18.

### Story 81.1: Meeting and relationship skills

As Alex, a BD lead,
I want "brief me", "who should I reconnect with", "draft a follow-up" and "find an intro path" to work in chat,
So that I prepare for meetings without opening the app.

**Acceptance Criteria:**

**Given** the four skills
**When** the Skill Pack is generated
**Then** each has a Skill section and at least three golden prompts, each with an expected tool sequence and a checked done signal (FR-17)

**Given** a brief-me golden prompt
**When** it runs
**Then** the brief names the people, their current roles, the last interaction and one shared connection

**Given** reconnect, follow-up and intro-path golden prompts
**When** they run
**Then** reconnect returns a ranked list with last-contact dates, follow-up cites the last interaction and sends nothing, and intro path names the person to ask first

**Given** an intro-path prompt the path and network tools can't express
**When** it is found
**Then** it is logged as an open item for architecture (PRD Q12)

### Story 81.2: Capture and review skills

As Léa,
I want "log this conversation", "import people from this thread" and "weekly review" to work in chat,
So that my graph grows as a side effect of talking to my assistant.

**Acceptance Criteria:**

**Given** the three skills
**When** the Skill Pack is generated
**Then** each has at least three golden prompts with expected tool sequences and done signals (FR-17)

**Given** this story
**When** it lands
**Then** it adds the read tool `inbox-status`, returning the pending count and the age of the oldest item, audited and listed in the Skill

**Given** the seven skills (81.1, 81.2)
**When** the Skill Pack is generated
**Then** each is also exported as a recipe (id, localized title, job text with an entity-id placeholder) that the hand-off popover (73.1) consumes; MCP prompts and the Skill render from the English source deterministically so `skillSync` stays byte-stable
**And** the weekly-review recipe lists duplicate candidates with `find-duplicates` and sends the user to the console to merge (folds retired Story 73.2)

**Given** an import golden prompt
**When** it runs
**Then** it uses `propose-batch` and reports per-item results and the Inbox count from `inbox-status`

**Given** a weekly-review golden prompt
**When** it runs
**Then** it reports the Inbox count and age and lists duplicate candidates for the console
**And** it never accepts, merges or deletes

### Story 81.3: Eval harness on headless hosts

As the builder,
I want golden prompts replayed against Claude Code, Codex CLI and the reference Local Agent,
So that tool-selection regressions fail the build.

**Acceptance Criteria:**

**Given** a seeded fixture ledger and host API keys from CI secrets
**When** the nightly or release-branch run executes
**Then** each golden prompt's tool sequence and done signal are checked per host (FR-18)

**Given** a tool-selection regression on a host
**When** the run completes
**Then** the build fails, after at most one retry, and the result is recorded

**Given** the reference Local Agent
**When** the harness runs it
**Then** it uses a local model on a CI or self-hosted runner, with the runner choice documented

### Story 81.4: Claude Desktop stand-in and the manual release gate

As the builder,
I want Claude Desktop covered even though it can't run headless,
So that Skill regressions are caught there too.

**Acceptance Criteria:**

**Given** a recorded Claude Desktop stand-in
**When** CI runs
**Then** it replays the Claude Desktop golden prompts and detects Skill regressions (FR-18)

**Given** the release checklist
**When** a release is prepared
**Then** it contains a manual Claude Desktop pass, and the release cannot be tagged without it

## Epic 82: Connect Your Assistant — Onboarding and Host Matrix

_New 2026-10-05 (was draft Epic 74)._

New users meet "Connect your AI assistant" after local imports, test the connection, see a first proposal land, and manage every host from a host matrix settings page. Covers FR-20, FR-21, FR-22 and UX-DR4. **Gate:** run `bmad-ux` before development. Out of program, from the 2026-10-03 "safe to ship now" list: the LinkedIn post-onboarding card, dropping Gmail "Recommended", CSV presets, the vCard import stub.

### Story 82.1: Host matrix settings page

As a user with more than one assistant,
I want one page listing every supported assistant and its state,
So that I can install, configure and revoke each one in place.

**Acceptance Criteria:**

**Given** the host matrix page
**When** it opens
**Then** each host in `AssistantHostId` shows its transport, default rights, state (not configured, pending, enabled, revoked) and tier (first tier, secondary) (FR-22)
**And** it shows "Last active {relative time}" and the call count over the retention window from Agent Activity, and whether the host is installed — an installed-host detector reports presence and version per host (bundle id or executable on macOS, file version on Windows, `--version` for CLI hosts) (folds retired Story 71.5)
**And** status is never colour-only, with dark-mode variants

**Given** a selected host
**When** the user opens it
**Then** its snippet, Bundle or plugin control (69.10, 73.3, 69.13) and its consent editor (Story 71.4) are shown

**Given** the page
**When** it renders
**Then** it meets NFR-12

### Story 82.2: Test connection

As a user who just installed a host,
I want to check the connection from PersonalFLOW,
So that I know it works before relying on it.

**Acceptance Criteria:**

**Given** this story
**When** it lands
**Then** it adds a `connection-check` tool that echoes the Skill version the host loaded, and the Skill is regenerated to call it

**Given** the user clicks "Test" for a host
**When** they ask their assistant the suggested one-line check
**Then** the Skill calls `connection-check`
**And** within 10 seconds the page shows the host name and Skill version (FR-21, NFR-5)

**Given** no session arrives from that host, the Skill version is outdated, or consent is off
**When** the test times out or fails
**Then** the page shows that specific cause and the next action

### Story 82.3: "Connect your AI assistant" onboarding step

As Léa on a fresh install,
I want onboarding to connect my assistant right after importing my contacts,
So that I'm productive in chat within minutes.

**Acceptance Criteria:**

**Given** onboarding after the local import steps (Apple Contacts, file import)
**When** the connect step shows
**Then** it offers host choice, a plain-language "what it can see", install controls and Skip (FR-20)
**And** cloud hosts state plainly that they store conversations on their servers (NFR-7)

**Given** the user skips
**When** onboarding finishes
**Then** `mcp_enabled` stays off and the CSV, Apple Contacts and LinkedIn paths are unchanged

**Given** the user completes the step
**When** it finishes
**Then** `mcp_enabled` turns on and exactly the chosen host is enabled with default rights (resolves PRD Q7)

**Given** no supported host is detected
**When** the step shows
**Then** it offers the other hosts listed in the host matrix, or "skip for now"

### Story 82.4: First prompt — watch a Proposal land

As a new user,
I want a suggested first prompt that shows my assistant feeding PersonalFLOW,
So that I see the loop working before I leave onboarding.

**Acceptance Criteria:**

**Given** a host was connected in onboarding
**When** the first-prompt step shows
**Then** it suggests a first prompt and can be skipped

**Given** the first agent proposal arrives
**When** it commits
**Then** onboarding shows it landing in the Inbox live (Epic 80)

## Epic 83: Review Console Triage for an Agent-Fed Inbox

_New 2026-10-05 (was draft Epic 75)._

The user triages agent proposals in bulk, dismisses from chat, and keeps merge and delete in the console. Covers FR-28, FR-29, FR-30 and UX-DR5. **Gate:** run `bmad-ux` before development.

### Story 83.1: Batch triage

As Léa with 74 proposed contacts,
I want to accept or dismiss many proposals at once,
So that a large import takes one pass, not seventy clicks.

**Acceptance Criteria:**

**Given** a filtered set of proposals
**When** the user chooses "Accept all" or "Dismiss all"
**Then** the whole set is processed in one action (FR-28)
**And** "Dismiss all from this sender domain" also adds the domain to the blocklist

**Given** the Inbox
**When** it renders
**Then** the count and the age of the oldest item are always visible

**Given** 60 selected proposals
**When** the user accepts them
**Then** 60 entities are created with provenance in under 5 s (NFR-3)

**Given** agent proposals in a selection
**When** the user bulk-accepts
**Then** they are grouped per agent session, never approved inside a mixed select-all, and never auto-approved by confidence

### Story 83.2: Dismiss and count from chat; irreversible actions stay in the console

As Alex, who opens the app once a week,
I want my assistant to report and clear my Inbox,
So that it doesn't rot between visits.

**Acceptance Criteria:**

**Given** this story adds `dismiss-proposal` (class `dismiss-proposal`, AD-23), alongside the `inbox-status` tool (Story 81.2)
**When** a host calls them
**Then** proposals are dismissed by id and the count and age are returned, both audited (FR-30)

**Given** a chat request to accept a proposal
**When** the assistant handles it
**Then** no accept tool exists, and the Skill tells the user to approve in PersonalFLOW with a deep link

**Given** the weekly-review skill
**When** it finds merge candidates
**Then** it lists them with a console deep link (FR-29)

**Given** the tool catalog
**When** a catalog test runs
**Then** no tool executes a merge or a delete

## Epic 84: Zero-Cloud Profile, Experimental

_New 2026-10-05 (was draft Epic 76)._

A documented local-agent path using the slim profile and at least 32k context, a committed zero-egress proof, an in-house eval that gates the "experimental" label, and cold-start paths that work with no host enabled. Covers FR-31, FR-32, FR-33 and AR-31. Governed by AD-27.

### Story 84.1: Reference Local Agent profile

As Sarah,
I want a documented way to use a local assistant with PersonalFLOW,
So that nothing about my relationships leaves my machine.

**Acceptance Criteria:**

**Given** the profile guide
**When** a user follows it
**Then** it covers Hermes end to end (install, connect with the slim snippet, install the Skill, test the connection), with Goose as the documented alternative (FR-31)
**And** it sets a context of at least 32k explicitly (`OLLAMA_CONTEXT_LENGTH` or the app setting) and recommends models by RAM tier

**Given** the host matrix
**When** this story lands
**Then** the Zero-Cloud profile is added to it, labelled "Experimental — lookup and Q&A", with read and propose as defaults
**And** the onboarding connect step (Story 82.3) therefore offers it

**Given** a clean machine
**When** the guide is followed without network access to any AI vendor
**Then** the connection test passes

### Story 84.2: Zero-egress proof

As Sarah,
I want proof that neither process talks to the network,
So that I can verify the claim myself.

**Acceptance Criteria:**

**Given** the guide's verification step
**When** it runs
**Then** it checks that the Local Agent's model endpoint resolves to loopback (FR-32)

**Given** a brief-me session
**When** `lsof -i` (or the platform equivalent) is captured
**Then** it shows zero non-loopback connections from the Local Agent and PersonalFLOW
**And** the reference capture is committed with the guide

### Story 84.3: Local-model eval and the "experimental" exit gate

As the builder,
I want measured local-model success rates on our workflows,
So that "experimental" is dropped on evidence, not hope.

**Acceptance Criteria:**

**Given** the 16 GB and 32 GB RAM tiers and their recommended models
**When** brief, log and propose each run about 20 times per model
**Then** pass^k is recorded per workflow and model (AR-31)
**And** the threshold for dropping "experimental" is written down with the results

### Story 84.4: Cold-start paths unchanged

As a user who never enables an assistant,
I want CSV import, Apple Contacts and the LinkedIn extension to keep working,
So that the assistant path is optional.

**Acceptance Criteria:**

**Given** no host enabled
**When** the CSV import, Apple Contacts and LinkedIn extension e2e tests run
**Then** they pass unchanged (FR-33)

## Epic 85: Retire Gmail Without Losing Its Signals

_New 2026-10-05 (was draft Epic 77)._

Gmail goes behind a legacy flag with an export, then is removed. Google Calendar is re-homed, the blocklist survives, and the Agent Sensor becomes the only sensor. The deprecation ships only after the Cut 1 write tools (FR-36). Covers FR-23 to FR-27 and FR-36.

### Story 85.1: Gmail deprecation release

As an existing Gmail user,
I want a clear notice and an export before Gmail goes away,
So that I keep my scan history and know what replaces it.

**Acceptance Criteria:**

**Given** the "Gmail (legacy)" flag, off by default
**When** the app runs
**Then** no Gmail UI, IPC channel or OAuth prompt is reachable, and an in-app notice explains the change (FR-23)

**Given** the export
**When** the user runs it
**Then** it contains the scan history and the dismissed blocklist in a documented format

**Given** the release
**When** it is cut
**Then** it ships no earlier than the release containing Epics 77 and 78's propose and interaction tools, and its notes list them as already available (FR-36)

### Story 85.2: Calendar grant re-homing (blocked by PRD Q1)

As a Google Calendar user,
I want calendar sync to keep working after Gmail is removed,
So that a feature I never asked to lose isn't lost.

**Acceptance Criteria:**

**Given** PRD Q1 is decided in favour of re-homing
**When** the migration runs
**Then** the Google grant requests calendar-only scopes and holds no Gmail scope, with a one-time re-consent notice (FR-24)

**Given** the user declines re-consent
**When** sync next runs
**Then** it is shown as paused, not silently broken

### Story 85.3: Agent Sensor becomes the only sensor

As a user without Gmail,
I want tag and job-change suggestions to keep working,
So that retiring Gmail costs me no signals.

**Acceptance Criteria:**

**Given** the tag-link and job-change workflows
**When** Gmail no longer implements the sensor contracts
**Then** they run only on Agent Sensor envelopes, with their tests retargeted (FR-26)

**Given** the dismissed blocklist
**When** Gmail is disabled
**Then** it persists and keeps applying to agent proposals (FR-25)

**Given** the `DuplicateScanDeepGmail` prelude
**When** this story lands
**Then** it is removed or re-fed from the Agent Sensor

### Story 85.4: Remove the Gmail code

As the builder,
I want the Gmail integration removed one minor release after deprecation,
So that its verification cost and code are gone.

**Acceptance Criteria:**

**Given** the release after the deprecation release
**When** the removal lands
**Then** `src/plugins/gmail/**`, the renderer Gmail components and hooks, the Gmail tests, the 7 IPC channels (with all three mirrors) and the 57 i18n keys (en and fr) are removed (FR-23)
**And** typecheck, lint, IPC contract, circular-import and coverage gates stay green

### Story 85.5: Copy and vision cleanup

As a prospective user,
I want no screen or document to promise Gmail discovery,
So that the product describes what it actually does.

**Acceptance Criteria:**

**Given** the i18n catalogs and onboarding screens
**When** they are searched
**Then** no key or screen refers to connecting Gmail (FR-27)

**Given** the vision document, the personas document and the product PRD's Gmail section
**When** this story lands
**Then** they no longer present Gmail as the way in or the Networker persona as Gmail-dependent

## Retired Story Numbers

Withdrawn on 2026-10-05 by the reconciliation. The numbers are retired and never reused. Full rationale: `sprint-change-proposal-2026-10-05.md` §4.1–§4.2.

| Story | Was                                                                     | Hinges on          | Replaced by                                          |
| ----- | ----------------------------------------------------------------------- | ------------------ | ---------------------------------------------------- |
| 69.1  | Headless agent processes never act as the app                           | AD-2, AD-21        | 70.8 (headless path retired)                         |
| 69.2  | Headless agent activity recorded without touching the database (spool)  | AD-2, AD-21, AD-25 | 71.2 (only the ledger audits)                        |
| 69.4  | Enforce consent and audit identically on every agent surface            | AD-22, AD-25       | 70.2 (dispatcher), 71.3 (gate)                       |
| 69.5  | Write access is off until the user turns it on (grandfathered `direct`) | AD-25              | 71.3 (upgrade maps write to `propose`)               |
| 69.6  | Use every PersonalFLOW agent command from the terminal                  | AD-21, AD-2, D3    | — (CLI deferred in the spine)                        |
| 69.7  | Install and refresh the agent skill from `pflow`                        | AD-26              | 69.11                                                |
| 69.8  | Install the `pflow` command from PersonalFLOW                           | AD-21, AD-26, D3   | —                                                    |
| 70.3  | `pflow` talks to the running app                                        | AD-21, D3          | 70.5 (proxy)                                         |
| 71.1  | PersonalFLOW knows which agent is calling (process walk)                | AD-21, AD-25       | 70.1 (`--host` in `hello`), 69.3 (`AssistantHostId`) |
| 71.5  | See which agents are connected and when they were last active           | —                  | 82.1                                                 |
| 71.7  | Undo what an agent changed (per-entry snapshots)                        | AD-24              | 79.1                                                 |
| 72.2  | Agents see only the name of a sensitive contact until I approve         | AD-22, AD-25       | 72.5                                                 |
| 73.2  | Start common agent tasks from ready-made recipes                        | AD-26              | Epic 81 (81.2 recipe export)                         |

## Final Validation (2026-10-05)

- **Counts:** Epic 69 — 6 stories · 70 — 7 · 71 — 6 · 72 — 4 · 73 — 2 · 77 — 7 · 78 — 3 · 79 — 2 · 80 — 4 · 81 — 4 · 82 — 4 · 83 — 2 · 84 — 4 · 85 — 5 · **60 total**.
- **Superseded programs:** of 41 stories, 1 kept (78.2), 27 amended in place, 13 retired.
- **Draft:** all 47 stories placed (map in the proposal §4.3).
- **FR coverage:** FR-1 to FR-36 each map to at least one story; CA-1 to CA-8 are placed.
- **Architecture coverage:** AD-21 → 70.1, 70.5, 70.6 · AD-22 → 70.2, 70.4, 71.8, 72.3–72.5, 77.2 · AD-23 → 69.3, 77.1–77.7, 78.3, 79.2 · AD-24 → 77.6, 78.1, 79.1 · AD-25 → 71.2–71.4, 71.9, 72.4, 79.2 · AD-26 → 69.10, 69.11, 69.13, 73.3 · AD-27 → 69.3, 69.12, 84 · AD-28 → 80.1–80.4. Amended AD-2 / AD-7 → 70.8; AD-3 → 70.5.
- **Schema:** one Cut 1 rebuild migration (77.6); additive tables in the stories that need them (`agent_host_grants` 71.3, `entity_sensitivity` 72.1). Interactions add no column (AD-24).
- **Cross-program:** Story 75.7 (Evidence Ledger) depends on 77.4 and 77.6, and on 79.1 for auto-approved writes.
- **Gates:** Epics 82 and 83 run `bmad-ux` before development; 85.2 is blocked by PRD Q1.
