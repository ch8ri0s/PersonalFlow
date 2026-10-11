---
topic: Drop the Gmail integration and make an AI assistant skill (Claude / OpenAI) the PersonalFLOW front-end
date: 2026-09-08
source: _bmad-output/brainstorming/brainstorm-drop-gmail-for-ai-skill-frontend-2026-09-08/.memlog.md
status: intent
mode: autonomous run; coach INSIGHT and DIRECTION entries adopted as the chosen stance
---

# Intent: PersonalFLOW as server of record behind an assistant front-end

## 1. Decision framing

"Drop Gmail, push a skill" is two decisions in one:

- **(a) Stop holding third-party OAuth grants.** The assistant host holds Gmail and Calendar grants; PersonalFLOW only receives derived facts. A cost decision that wins in every future examined.
- **(b) Make the assistant a first-class front-end.** A positioning decision, safe only if the local app becomes the server of record with a proposal-first write path and the desktop UI keeps the irreversible decisions.

Sequence matters more than the decision: Gmail is not removed before the write blocker is dissolved and proposal tools exist.

## 2. Grounding facts that constrain the work

- The MCP server (`src/mcp`, 17 tools + 3 prompts, stdio side process via `ELECTRON_RUN_AS_NODE`) **refuses write and delete tools while the desktop app is open** (single-writer lock). This is the prerequisite blocker.
- ADR-013 (Proposed) wants per-tool consent default-off and excludes IntegrationServices from MCP. Today: per-category gates, write default ON, master `mcp_enabled` default OFF.
- Skill `use-personalflow` v2.0.4 generates its tool table from plugin registration; no ChatGPT or OpenAI path exists.
- Gmail is header-only (`gmail.metadata`), never writes KG entities: it emits `ai_suggestions` into the suggestions inbox plus `contact_interactions` rows.
- Gmail is the sole implementor of `IEmailHeaderEmittingPlugin` and `IScanCapablePlugin`; removal orphans `JobChangeHintService`, the email path of `EmailMetadataTagWorkflow`, and the email half of `contact_interactions`.
- **Google Calendar reuses the Gmail OAuth grant.** Dropping it silently breaks calendar sync.
- Footprint: ~24 src files (5.9k lines), 21 renderer files (3.1k lines), 49 test files (22k lines), 57 i18n keys, 7 IPC channels.
- `product-vision.md` names Gmail discovery as a goal and a core principle; the Networker persona is a heavy Gmail user. Both need rewording.
- Claude Desktop, Claude Code, Codex CLI, Cursor and self-hosted agents run local stdio MCP; ChatGPT web accepts remote HTTPS only.
- No beads issue, ADR or gbrain decision covers this change.

## 3. Chosen direction (sequenced)

1. **ADR**: PersonalFLOW = server of record + review console; Gmail deprecated; everything below gated on the transport change.
2. **Transport**: stdio shim proxying to the running app over a Unix socket / named pipe with a session token (`linkedinApiServer` precedent). Removes the writer lock.
3. **Proposal-first tools + consent**: `propose-contact`, `propose-batch`, `add-interaction`; finish ADR-013 per-tool consent; `source='agent:<host>'` provenance on every write.
4. **Gmail removal** behind a one-release flag; Google grant re-homed to calendar-core (calendar.\* + userinfo.email) or calendar routed via host connector; `AgentEnvelopeEmitter` re-feeds JobChangeHint and tag workflows.
5. **Surface**: onboarding rewrite (CSV / Apple Contacts / LinkedIn, then "connect your AI assistant" with test-connection), `.mcpb` "Add to Claude" bundle, skill pack v1 (7 skills), per-host eval harness.
6. **Zero-cloud profile** (local agent + CSV/Apple/LinkedIn ingest) validated on the user's own Hermes stack before public messaging changes.

North-star proxy from day one: audit-log counts of briefs served and proposals accepted.

## 4. Product principles that must survive

- **Proposal-first writes.** The suggestions inbox is the default agent write path; direct write is a per-tool consent the user flips. Merge and delete stay in the desktop UI (`merge-contacts` requires a duplicate-group id from `find-duplicates`; delete keeps `confirm:true`).
- **Per-host consent.** "Admin" is the user; consent is per host and per tool, never global; field-level redaction and a "summaries only" default mode.
- **Zero-cloud profile** ships in the same release, as a documented profile, not a separate product.
- **Human decides.** Provenance on every write, an undo window / "undo agent session", retention and embedding policy per observation kind.
- **Sensor contracts stay alive** (`IScanCapablePlugin`, `IEmailHeaderEmittingPlugin`) as a hedge for a closed-hosts future.

## 5. What is lost and how it is replaced

| Lost                                                                        | Replacement                                                                                                                                              |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Passive header sensor (frequency ranking, job-change hints, no user effort) | Host's Gmail/Calendar connector driven by the skill, plus agent-logged interactions: richer per record, zero without user intent                         |
| `IEmailHeaderEmittingPlugin` implementor                                    | `AgentEnvelopeEmitter` posts header-like envelopes (from, to, date, subject hash) so `EmailMetadataTagWorkflow` and `JobChangeHintService` run unchanged |
| Google grant and its Calendar coupling                                      | Grant re-homed with calendar-only scopes, or calendar via host connector into `add-interaction`; explicit migration notice                               |
| Cold-start bulk import                                                      | Takeout / Google Contacts CSV, Apple Contacts, LinkedIn extension, or an assistant loop into `propose-batch`                                             |
| Contact frequency statistic                                                 | Interaction count from agent-logged interactions plus calendar attendance, exposed as a graph edge weight                                                |
| Gmail sub-panel, 22k lines of tests                                         | "Agent activity" panel over the audit log; MCP contract suite (catalog snapshot, consent matrix, writer-lock, golden prompts)                            |

Cost removed: Google OAuth brand verification, the 100-test-user cap, annual restricted-scope assessment.

## 6. Host matrix

| Host                             | Transport                                          | Write path default                         | Notes                                                                     |
| -------------------------------- | -------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------- |
| Claude Desktop                   | stdio proxy to live app; `.mcpb`                   | Proposal inbox; hybrid per tool by consent | Recommended v1; MCP Apps widgets (contact card, merge review) Claude-only |
| Claude Code / Codex CLI / Cursor | stdio proxy (side process kept as fallback)        | Direct writes by explicit consent          | Today's developer-native profile                                          |
| ChatGPT web                      | User-run tunnel to loopback HTTP with bearer token | Proposal inbox only                        | Advanced, never default, never PersonalFLOW-hosted                        |
| Local agent (Ollama / Hermes)    | stdio proxy                                        | Proposal inbox                             | Zero-cloud profile, validated first                                       |

Do not build: ChatGPT without relay; local agent + MCP Apps widgets.

## 7. Risks and leading indicators

- **Dormant graph** without a passive sensor: weekly-review skill surfaces inbox count and triages in chat.
- **Privacy paradox** for persona 2: zero-cloud profile, per-host consent, redaction, summaries-only.
- **Paid prerequisite**: user base narrows unless the local-agent path ships.
- **Prompt injection** via host-read content: proposal-first plus provenance confines it to the inbox.
- **Inbox rot / address floods**: batch-dismiss; keep the dismissed-email blocklist after Gmail deletion.
- **Headless daemon hides consent prompts**: tray icon plus native notification.
- **Hosts parse SKILL.md differently**: per-host eval harness.
- **Watch quarterly**: a first-party "people you know" memory flips the skill to sync-out; ChatGPT accepting local MCP servers kills the relay.

## 8. Open questions for the PRD

- Re-home the Google grant (keep calendar-core and its Microsoft/CalDAV registry) or move calendar fully to host-connector ingest?
- Which skills form v1 (brief-me-before-call, who-should-I-reconnect-with, log-this-conversation, import-people-from-this-thread, draft-follow-up-with-context, weekly-review, intro-path-to-X)?
- Observation kinds, retention and embedding policy for agent-sourced records.
- Deprecation length for "Gmail (legacy)" and the scan-state export format.
- Does the Electron window become tray + on-demand review console in this release?
- Directory listings (Claude / OpenAI plugin directories) in v1 or later?
- How does `mcp_enabled` default-off reconcile with an onboarding step that connects an assistant?

## 9. Candidate epic / story seeds

- ADR: server of record + review console; Gmail deprecated; transport gate.
- Socket proxy transport with session token; writer lock removed; contract tests.
- `propose-contact`, `propose-batch`, `add-interaction`; per-tool consent UI; provenance; undo agent session.
- `AgentEnvelopeEmitter` plus JobChangeHint and tag workflow regression tests.
- Google grant re-homing migration with calendar re-consent notice.
- Gmail removal behind one-release flag; i18n prune; `product-vision.md` reword.
- Onboarding rewrite; settings page presenting the host matrix with install snippet.
- `.mcpb` bundle; skill pack v1; golden-prompt eval harness gated in CI.
- "Agent activity" panel and audit-log metrics.
- Zero-cloud profile validated on Hermes; redaction rules and summaries-only mode.
