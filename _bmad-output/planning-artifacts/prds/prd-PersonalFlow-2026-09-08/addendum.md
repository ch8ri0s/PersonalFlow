---
title: Addendum to PRD: PersonalFLOW Assistant Front-End
created: 2026-09-08
updated: 2026-09-08
---

# Addendum: PersonalFLOW Assistant Front-End

Material that belongs downstream (architecture, solution design, UX) or earned a place but does not fit the PRD's narrative. Nothing here is a requirement; the PRD is.

Sections A, G and I are addressed to bmad-architecture. B to F are reference material (host matrix, rejected alternatives, sizing, code touchpoints, research). H is a note on personas.

## A. Transport decision (for bmad-architecture)

**Chosen:** the running app is the server. The client-launched stdio shim (today `src/mcp/server.ts`, packaged with `ELECTRON_RUN_AS_NODE`) becomes a thin proxy that connects to the live Electron main process over a Unix domain socket (macOS, Linux) or named pipe (Windows) and forwards JSON-RPC. The app issues a per-host session token at connect time; the LinkedIn capture server (`linkedinApiServer.ts`) is the precedent for a local port with session-token auth.

**Why:** the single-writer SQLite constraint means a second process cannot write while the app is open. Today `src/mcp/consent.ts` returns `WRITER_LOCK_DENIED_MESSAGE` for every write while the app runs. The 2026-05-19 discovery doc already recommended "bus into the running app, fall back to a side process".

**Build on the existing security spec.** `docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md` already specifies the socket token, session id, first-connection consent, read-only fallback, redaction key, rate limits and audit schema. FR-35 updates that document for the socket transport rather than replacing it; where this addendum and the spec differ, the spec is revised, not ignored.

**Superseded stance.** The discovery doc said "not even a localhost HTTP API". Two narrow exceptions are taken here with reasons: a loopback TCP fallback with the same session token, only where a sandboxed host (Claude Cowork's VM bridge) cannot reach the socket; and a user-run tunnel for ChatGPT web, which PersonalFLOW documents but never hosts and which is a future port, not v1. No webhook or unauthenticated HTTP surface is introduced.

**Consequences to design:**

- The Agent Surface stays out-of-process from the host's point of view (ADR-013 boundary property), but its data path is now in-process with the app.
- Host identity is asserted by the shim from its launch configuration (Bundle manifest, Codex config entry, Claude Code `.mcp.json`) and confirmed by the app on first call with a native notification (FR-15). stdio has no cryptographic agent identity; this is best-effort labelling, documented as such.
- Claude Cowork runs servers in a sandboxed VM and auto-bridges stdio entries from `claude_desktop_config.json`; the socket path must be resolvable from that bridge, otherwise the loopback TCP fallback above applies. Verify during architecture.
- Open question Q9: whether the side-process path survives. If kept, it is read-only and labelled.

## B. Host matrix

| Host                                              | Transport                                                                                                                  | Skill install                      | Default rights                                      | Tested in eval harness (v1) |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------- | --------------------------- |
| Claude Desktop                                    | `.mcpb` Bundle → stdio proxy → socket                                                                                      | inside the Bundle                  | read + propose                                      | yes                         |
| Claude Code                                       | `.mcp.json` snippet → stdio proxy                                                                                          | `--install-skill ~/.claude/skills` | read + propose; Direct Write grantable              | yes                         |
| Codex CLI                                         | `codex mcp add` snippet → stdio proxy                                                                                      | skill file in Codex skills dir     | read + propose; Direct Write grantable              | yes                         |
| ChatGPT desktop                                   | shares `~/.codex/config.toml`; same stdio proxy                                                                            | same as Codex                      | read + propose                                      | no (same path as Codex)     |
| Cursor                                            | snippet → stdio proxy                                                                                                      | skill file                         | read + propose                                      | no                          |
| Local Agent (Hermes reference; Goose alternative) | `config.yaml` stdio entry → proxy                                                                                          | `SKILL.md` per agentskills.io      | read + propose; Direct Write grantable              | yes (Hermes)                |
| ChatGPT web                                       | user-run tunnel (cloudflared / Tailscale Funnel) to a loopback Streamable HTTP port with bearer token; future port, not v1 | n/a                                | read + propose (Proposals only, never Direct Write) | documented only             |

Gaps in the matrix to note, not build: ChatGPT web without a relay; directory listings (Claude Connectors directory and OpenAI plugin directory both require a public server).

## C. Rejected alternatives

- **Keep Gmail with a narrower scope.** Already done once (`gmail.readonly` → `gmail.metadata`). `gmail.metadata` is still a restricted scope with annual verification and forbids `q=` search, which is why incremental scans page client-side. The tax does not shrink further.
- **Remove all MCP write tools (pure read surface).** Loses the front-end goal; UJ-2 and UJ-4 depend on writes. Proposal-first writes achieve the safety of read-only with the value of write.
- **PersonalFLOW-hosted relay for ChatGPT web.** Violates the local-first promise and creates a cloud endpoint holding user data. Rejected outright; user-run tunnel documented instead.
- **Side process as the only transport, app must be closed for writes.** Today's state. Inverse of the goal.
- **Direct writes by default, with undo.** Salesforce's CRMArena-Pro reports roughly 58 percent single-turn and 35 percent multi-turn success for agents on CRM tasks; a queue is the right default at that accuracy.
- **Drop calendar along with the Gmail grant.** Breaks a working feature for users who never asked; re-homing the grant is cheaper than the support cost.
- **Separate zero-cloud product.** A profile inside the same product keeps one codebase and one consent model.

## D. Sizing data (Gmail footprint, measured 2026-09-08)

| Area                                              | Files | Lines                                       |
| ------------------------------------------------- | ----- | ------------------------------------------- |
| `src/plugins/gmail/**`                            | 24    | 5,861                                       |
| Renderer Gmail components, hooks, stories         | 21    | 3,136                                       |
| Tests referencing Gmail                           | 49    | 22,284 (incl. a 1,792-line senders fixture) |
| i18n keys containing "gmail" (en, mirrored in fr) | 57    |                                             |
| IPC channels                                      | 7     |                                             |

Orphaned on removal unless re-fed: `JobChangeHintService`, the email path of `EmailMetadataTagWorkflow`, the email half of `contact_interactions`, and the optional `DuplicateScanDeepGmail` prelude. Gmail is the sole implementor of `IEmailHeaderEmittingPlugin` and `IScanCapablePlugin`. Google Calendar reuses the Gmail OAuth grant (`src/plugins/calendar/index.ts`).

## E. Existing code touchpoints

- Consent defaults: `src/services/kg/settings/appSettings/mcpConsentDefaults.ts` and `src/mcp/consent.ts` (kept in sync by convention; per-category today: `mcp_allow_read` true, `mcp_allow_write` true, `mcp_allow_delete` false; master `mcp_enabled` false). FR-11 to FR-13 replace this with per-host, per-tool grants.
- Audit: `src/mcp/audit.ts` logs scope-only today; FR-14 needs host, session, tool, outcome and reason.
- Skill generation: `src/mcp/skill/collectSkillCatalog.ts`, `renderSkill.ts`, `installSkill.ts`, `skillCli.ts` (`--install-skill`, `--print-skill`). FR-16 builds on this; FR-19 adds the Bundle build.
- Settings UI: `src/renderer/src/components/settings/panels/MCPSettingsSection.tsx` and `MCPPermissionToggles.tsx` become the host matrix page (FR-22).
- Suggestions pipeline: `src/services/kg/integrations/ContactSuggestionPipeline.ts` is the write target for FR-4 and FR-5; `source_context` gains `agent:<host>`.
- Envelope contract: `src/plugins/core/emailHeaderEmitter.ts` and `src/plugins/core/types.ts` for FR-7 and FR-26.
- ADR-013 gaps listed in-repo: `(services.X as any)` casts in every tool file; flat `ServiceContainer`; `kg:search` depends on hybrid-search and `vec0` work (PRs #466, #467); stdio has no agent authentication.

## F. Research digest (2026-09-08)

- **Claudeforce:** announced 2026-08-26; "Salesforce in Claude" plugin with 37 sales skills; pilot now, open beta expected September 2026. Plumbing is a hosted four-tool MCP (discover, describe, dispatch, dispatch_readonly) with permissions inherited from the user's org. Criticism: no published pricing or pilot criteria, prompt-driven skills only, over-provisioned permissions behind an agent, plugins are vendor-specific. Sources: Salesforce press release 2026-08-26; VentureBeat; Apex Hours; usecarly.
- **Claude distribution:** `.mcpb` (renamed from `.dxt` on 2025-09-11) bundles a server plus `manifest.json`; Claude Desktop has a built-in Node runtime, an in-app reviewed Extensions directory, drag-drop install for unlisted bundles, keychain secrets, and auto-update for listed bundles. Plugin directory (Cowork and Claude Code) accepts skills and MCP config after an automated security scan. Connectors directory listing requires a public Streamable HTTP server with OAuth. MCP Apps launched 2026-01-26; UI renders on paid plans. Sources: Anthropic engineering blog on desktop extensions; support.claude.com; claude.com connector submission docs; The Register.
- **OpenAI:** ChatGPT web accepts remote MCP only. ChatGPT desktop shares `~/.codex/config.toml` and runs local stdio servers. Codex CLI supports stdio and Streamable HTTP via `codex mcp add`. The plugin directory (migrated from the App directory on 2026-07-09) requires a public production MCP URL and identity verification. Sources: learn.chatgpt.com MCP docs; developers.openai.com plugin submission.
- **First-party memory:** Claude memory is free on all plans, unified across chat and Cowork on 2026-08-25, stored as editable topic files, one-shot import from other assistants, no contacts schema, no third-party write path. ChatGPT has saved memories, "Dreaming" consolidation (2026-06-04) and Memory Sources; no structured contacts store or sync API.
- **Comparable CRM agent surfaces:** Attio (`mcp.attio.com`), folk (2026-07-09), Clay, HubSpot (two servers), Notion, Dex (12 tools including merge and delete), Monica (community server). All hosted, remote, OAuth, read and write. None positions local-only or privacy.
- **Google OAuth:** `gmail.metadata` is a restricted scope. Restricted scopes require verification with annual re-verification; a CASA security assessment applies where the app accesses data through a third-party server, revalidated yearly, with lab quotes from roughly 540 to 5,000-plus dollars; unverified apps show a warning and cap at 100 new users. Sources: Google Workspace Gmail scopes; restricted-scope verification guide; unverified apps help; App Defense Alliance CASA tiering.
- **Local-model hosts with MCP and skills:** Hermes Agent (stdio and HTTP MCP, agentskills.io `SKILL.md`), Goose (MCP extensions, skills, MCP Apps, Ollama), OpenClaw, Jan. LM Studio has MCP but no skills format; Ollama alone is not an MCP client.

## G. Provenance and consent data notes (for bmad-architecture)

- Provenance stamp: `{ host, session_id, tool, origin: 'user_request' | 'pasted_content' | 'host_connector', at }` stored with the proposal payload and, on acceptance, carried to the entity's source record.
- Consent Grant per host: `{ host_id, enabled, tools: { [tool]: 'off' | 'propose' | 'direct' }, redacted_fields: string[], summaries_only: boolean, session_token, revoked_at }`. Merge and delete are not registered on the Agent Surface at all; the proxy logs any call to an unregistered tool name as refused with reason "not available to hosts" (FR-10, FR-14). Existing installs with the master switch on migrate to one grant named "Unnamed host (before upgrade)" (FR-11).
- Sensitive Entity flag: a boolean on the entity, checked in every Agent Surface read path including search, path and network results (FR-13).
- Audit row (FR-14): `{ host_id, session_id, tool, at, scope, entity_ids_returned: string[], outcome: 'ok' | 'refused' | 'rate_limited' | 'error', reason?, marker: 'via PersonalFLOW' }`, retained 90 days by default.
- Capability pack extension (FR-34): the new tools need `ContactSuggestionPipeline` (today constructed inside Electron handlers), `JobChangeHintService` (built in `registerHandlerGroups.ts`), the interactions service, suggestion review and change history, all promoted into the composition registry that `McpServices` projects from. `IntegrationServices` stay excluded.
- Undo per session (FR-9): requires the existing change-history mechanism to key on `session_id`; entities edited later by the user are flagged, not reverted.
- Envelope from agents (FR-7): same shape the Gmail plugin emitted (`from`, `to[]`, `date`, `subject_hash`), so `EmailMetadataTagWorkflow` and `JobChangeHintService` need no change beyond the emitter.

## H. Personas depth

Personas are the product PRD's (Léa, Alex, Sarah, Marcus); no new persona was introduced. The privacy persona (Sarah) is the one this initiative can lose; UJ-3 and FR-31 to FR-33 exist for her.

## I. ADR-013 amendment checklist (FR-34)

Items the amendment must state, each traced to the ADR section it changes. The reconciliation that produced this list is `reconcile-adr-013.md` in this folder.

1. **Transport and boundary (ADR §2, §3, §6).** The Agent Surface is served by the running app over a Unix socket / named pipe behind a stdio proxy, with an optional loopback TCP fallback. "Out-of-process; Electron main not assumed running" is replaced by "out-of-process from the host; served by the Ledger Process, which is assumed running (FR-2 defines the not-running behaviour)". The port inventory becomes: stdio proxy, local socket, optional loopback TCP; Streamable HTTP is a declared future port.
2. **Capability pack (ADR §2 "consumes the ServiceContainer projection").** Extend `McpServices` with the suggestion pipeline, interactions, job-change hints, suggestion review and change history. Keep the exclusion of `IntegrationServices`, repositories, FTS and vector index. Add the repository-import architecture test the ADR implies but the repo lacks.
3. **Write surface (ADR §4, frozen).** Register five tools: propose-contact, propose-batch, add-interaction, emit-envelope, accept-or-dismiss-proposal (for FR-30). Remove merge-contacts and delete-contact from the Agent Surface with a migration note for existing configurations. Ending a relation with an end date stays a write.
4. **Consent model (2026-07-17 amendment, reversed).** Per-host, per-tool grants replace per-category flags; changes apply on the next call without host restart; a "propose" level sits between read and direct write; delete has no host surface. State each reversed point explicitly (section 11 Q11 of the PRD must be answered first).
5. **Layer separation (ADR §6, alternatives).** The Agent Sensor is an in-bound plugin implementing `IEmailHeaderEmittingPlugin` and `IScanCapablePlugin`; the emit-envelope and add-interaction tools call into it. The Agent Surface implements no plugin contract.
6. **Security (companion spec).** Reference the updated security spec (FR-35) for token, session, rate limits, redaction, Sensitive Entity and audit schema; record host identity over stdio as an accepted limit.
7. **Status.** Move ADR-013 from Proposed to Accepted with the amendment date.
