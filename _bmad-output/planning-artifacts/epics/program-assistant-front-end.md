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
  - _bmad-output/planning-artifacts/archive/epics-ai-agent-cli.md
  - _bmad-output/planning-artifacts/archive/epics-assistant-proposals.md
  - _bmad-output/planning-artifacts/epics/program-evidence-ledger.md
  - _bmad-output/planning-artifacts/reviews/sprint-change-proposal-2026-10-05.md
shardedAt: '2026-10-08'
shardedFrom: '_bmad-output/planning-artifacts/epics-assistant-front-end.md@f41f55a07'
epicFiles:
  - ./epic-69-one-command-surface.md
  - ./epic-70-agents-keep-working.md
  - ./epic-71-per-assistant-permissions-activity.md
  - ./epic-72-sensitive-contacts-private.md
  - ./epic-73-hand-off-contact-to-agent.md
  - ./epic-77-agents-propose-i-decide.md
  - ./epic-78-agents-log-what-happened.md
  - ./epic-79-trusted-agent-direct-writes.md
  - ./epic-80-every-change-shows-up-live.md
  - ./epic-81-skill-pack-eval-harness.md
  - ./epic-82-connect-your-assistant-onboarding.md
  - ./epic-83-review-console-triage.md
  - ./epic-84-zero-cloud-profile.md
  - ./epic-85-retire-gmail-keep-signals.md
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
| Headless stdio MCP server, tool plugins `contacts` / `graph` / `maintenance` / `relationships`, 3 prompts                                                                                    | `src/mcp/headlessServer.ts`, `src/mcp/plugins/**`                                   | shipped; retires in 70.8                             |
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
- **FR-10 Direct Write per tool:** Direct Write is granted per tool, per host, and is off by default. Since 2026-10-27 it is offered only for `add-note` and `record-interaction` on an existing contact (sprint change proposal 2026-10-27 D2).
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

**Readiness note.** Cut 1 releases as a whole (Alpha Wave 1). Until 77.6 lands, the proxy serves read tools and `start-personalflow` only. The interim headless MCP (#901, #905) keeps today's write tools until 70.8 retires it after Epic 77, so no release loses agent writes. Amended by user decision 2026-11-23 (Story 70.5, D1): `dist-mcp/mcp/server.js` becomes the stdio proxy and the headless server moves to `dist-mcp/mcp/headlessServer.js`, reached only by `npm run start:mcp` or a config that names it. So on the default config, and on every older config that points at `server.js`, agents are read-only until Epic 77 unless the explicit headless entry is configured; with the app closed they get `LEDGER_NOT_RUNNING`.

## Epic Files

Each epic's full text (goal, stories, acceptance criteria) moved verbatim into its own file on 2026-10-08. This program file keeps what the epics share: overview, requirements inventory, epic list, build order and validation.

- [Epic 69: One Command Surface for Every AI Agent](./epic-69-one-command-surface.md)
- [Epic 70: Agents Keep Working While PersonalFLOW Is Open](./epic-70-agents-keep-working.md)
- [Epic 71: Each Assistant Has Its Own Permissions, and I See What It Did](./epic-71-per-assistant-permissions-activity.md)
- [Epic 72: Sensitive Contacts Stay Private from Agents](./epic-72-sensitive-contacts-private.md)
- [Epic 73: Hand Off a Contact to Your AI Agent](./epic-73-hand-off-contact-to-agent.md)
- [Epic 77: Agents Propose, I Decide](./epic-77-agents-propose-i-decide.md)
- [Epic 78: Agents Log What Happened](./epic-78-agents-log-what-happened.md)
- [Epic 79: Let a Trusted Agent Write Directly, and Take It Back](./epic-79-trusted-agent-direct-writes.md)
- [Epic 80: Every Change Shows Up Live](./epic-80-every-change-shows-up-live.md)
- [Epic 81: Skill Pack v1 with an Eval Harness](./epic-81-skill-pack-eval-harness.md)
- [Epic 82: Connect Your Assistant — Onboarding and Host Matrix](./epic-82-connect-your-assistant-onboarding.md)
- [Epic 83: Review Console Triage for an Agent-Fed Inbox](./epic-83-review-console-triage.md)
- [Epic 84: Zero-Cloud Profile, Experimental](./epic-84-zero-cloud-profile.md)
- [Epic 85: Retire Gmail Without Losing Its Signals](./epic-85-retire-gmail-keep-signals.md)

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
