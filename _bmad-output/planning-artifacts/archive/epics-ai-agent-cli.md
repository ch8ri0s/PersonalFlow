---
stepsCompleted: [1, 2, 3, 4]
program: 'ai-agent-cli'
status: superseded # 2026-10-05 by epics-assistant-front-end.md (sprint-change-proposal-2026-10-05.md); body kept as history
elicitation: '2026-09-30 — Security Audit Personas (S1–S6), Architecture Decision Records (R1–R4), Assumption Audit (U1–U6) applied to the approved epic list; structure 69–73 unchanged, FRs 27 → 32'
amended: "2026-10-03 — (1) merge-contacts and delete-contact removed from the agent surface (Assistant PRD FR-10; decision 1 in epics-assistant-proposals.md); remove-relation keeps only its end-date branch. (2) Category consent for writes replaced by a per-command write level off | propose | direct, global in Epic 69 and per agent in Epic 71; the delete category no longer exists (decision 2; new FR-AG33). Touches FR-AG2, FR-AG6, FR-AG16, FR-AG17, FR-AG20, FR-AG26, FR-AG28, FR-AG29, UX-DR1, Stories 69.3, 69.4, 69.5, 69.6, 69.9, 71.3, 71.4, 71.7, 72.1. Catalog: 19 tools are registered on dev today (propose-contact and record-interaction reached dev on 2026-09-21 in dffda3365, after this program's baseline 4388ae492); minus merge-contacts and delete-contact, 17 catalog commands. Story count unchanged."
review: '2026-10-02 — adversarial + edge-case lenses (36 + 70 findings) folded in; see review-epics-ai-agent-cli-2026-10-02.md. Epic 69 renumbered to 10 stories (69.1 headless guest bootstrap and 69.2 audit spool added); Epic 70 restructured (70.2 service container added, old 70.5 folded into 69.1/69.2/70.3); stories 29 → 31'
epicNumberCeiling: 68 # verified 2026-09-25 against epics/index.md (68), sprint-status.yaml (68), git log --grep=epic- (65); 63 is an intentional gap and 68 is superseded by 67 (its file exists; the number is never reused) — first new epic is 69
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md
  - docs/architecture-decisions/ADR-013-external-agent-surface.md
  - docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md
  - docs/05-implementation/2026-05-19-mcp-exposed-kg-implementation-plan.md
  - docs/05-implementation/2026-05-19-mcp-exposed-kg-architecture-spec.md
  - docs/00-vision/2026-05-19-mcp-exposed-kg-discovery.md
  - docs/00-vision/2026-09-25-spark-desktop-agent-integration-analysis.md
  - _bmad-output/planning-artifacts/epics/epic-32-mcp-server.md
  - _bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md
uxContractNote: 'ux-designs/ux-PersonalFlow-2026-01-30/audit-2026-08-14 contains only WCAG audit artefacts (no DESIGN.md / EXPERIENCE.md spine); the legacy ux-design-specification.md is the UX contract for this run.'
---

# PersonalFlow - Epic Breakdown — AI Agent CLI program

> **SUPERSEDED 2026-10-05.** This program was reconciled with AD-21..AD-28 by `sprint-change-proposal-2026-10-05.md` (bmad-correct-course, approved by Olivier). The canonical document for Epics 69–73 is now **`epics-assistant-front-end.md`**. The body below is kept as history and is no longer edited; where it disagrees with the canonical document, the canonical document wins. Do not implement from this file.

### Story disposition (2026-10-05)

Kept numbers carry amended content in the canonical document; retired numbers are never reused.

| Story | Verdict | Hinges on           | Now        |
| ----- | ------- | ------------------- | ---------- |
| 69.1  | retired | AD-2, AD-21         | 70.8       |
| 69.2  | retired | AD-2, AD-21, AD-25  | 71.2       |
| 69.3  | amended | AD-23, AD-25, AD-27 | 69.3       |
| 69.4  | retired | AD-22, AD-25        | 70.2, 71.3 |
| 69.5  | retired | AD-25               | 71.3       |
| 69.6  | retired | AD-21, AD-2 (D3)    | —          |
| 69.7  | retired | AD-26               | 69.11      |
| 69.8  | retired | AD-21, AD-26 (D3)   | —          |
| 69.9  | amended | AD-25               | 69.9       |
| 69.10 | amended | AD-26               | 69.10      |
| 70.1  | amended | AD-21               | 70.1       |
| 70.2  | amended | AD-22, AD-7         | 70.2       |
| 70.3  | retired | AD-21 (D3)          | 70.5       |
| 70.4  | amended | AD-2, AD-22         | 70.4       |
| 70.5  | amended | AD-21, AD-3         | 70.5       |
| 70.6  | amended | AD-21, AD-25        | 70.6       |
| 71.1  | retired | AD-21, AD-25        | 70.1, 69.3 |
| 71.2  | amended | AD-25, AD-22        | 71.2       |
| 71.3  | amended | AD-25               | 71.3       |
| 71.4  | amended | AD-25               | 71.4       |
| 71.5  | retired | —                   | 82.1       |
| 71.6  | amended | AD-25               | 71.6       |
| 71.7  | retired | AD-24               | 79.1       |
| 71.8  | amended | AD-22, AD-21        | 71.8       |
| 72.1  | amended | AD-22               | 72.1       |
| 72.2  | retired | AD-22, AD-25        | 72.5       |
| 72.3  | amended | AD-22 (D4)          | 72.3       |
| 72.4  | amended | AD-25, AD-22        | 72.4       |
| 73.1  | amended | AD-25, AD-23        | 73.1       |
| 73.2  | retired | AD-26               | 81.2       |
| 73.3  | amended | AD-26               | 73.3       |

### Requirement disposition (2026-10-05)

| Requirement                                                                    | Disposition                                              | Hinges on         | Now                 |
| ------------------------------------------------------------------------------ | -------------------------------------------------------- | ----------------- | ------------------- |
| FR-AG1 (CLI over a socket), FR-AG2 (headless read-only), FR-AG30 (audit spool) | withdrawn                                                | AD-2, AD-21       | —                   |
| FR-AG3 (token socket), FR-AG4 (MCP as socket client)                           | replaced                                                 | AD-21             | 70.1, 70.5          |
| FR-AG5 (toggle-off on next command)                                            | amended — `MCP_DISABLED`; no `list_changed`              | AD-25             | 70.6                |
| FR-AG6 (one catalog)                                                           | amended — no CLI surface                                 | AD-25, AD-26      | 69.3 (CA-8)         |
| FR-AG7, FR-AG8, FR-AG9 (`pflow tools` / `skill` / install)                     | withdrawn                                                | AD-21, AD-26 (D3) | 69.11 for the Skill |
| FR-AG10 (process-walk identity)                                                | replaced — self-asserted `--host`                        | AD-21, AD-25      | 70.1, 69.3          |
| FR-AG11 (first-connection prompt)                                              | replaced — disabled pending grant + notice               | AD-25             | 71.3, 71.9          |
| FR-AG12 (per-agent revocation)                                                 | kept                                                     | AD-25             | 71.4                |
| FR-AG13 (sensitive withheld until approved)                                    | replaced — invisible at query time                       | AD-22             | 72.1, 72.5          |
| FR-AG14 (sanitiser + redaction rules)                                          | amended — marking + stripping; per-host redaction        | AD-22, AD-25      | 72.3, 72.4          |
| FR-AG15 (audit shape)                                                          | amended — AD-25 shape                                    | AD-25             | 71.2                |
| FR-AG16 (Activity feed)                                                        | amended — undo per session                               | AD-24, AD-25      | 71.6, 79.1          |
| FR-AG17 (per-command reversibility)                                            | withdrawn                                                | AD-24             | 79.1                |
| FR-AG18 (Active / Connect)                                                     | moved                                                    | —                 | 82.1                |
| FR-AG19 (rate limits, ceilings)                                                | amended — keyed by host and session                      | AD-22             | 71.8                |
| FR-AG20 (AI Agents panel)                                                      | amended — per-host                                       | AD-25             | 69.9, 71.4          |
| FR-AG21 (connect flows)                                                        | amended — rendered snippets                              | AD-26             | 69.10               |
| FR-AG22 (disclosure, audited enable)                                           | kept                                                     | —                 | 69.9 (CA-1)         |
| FR-AG23 (last seen; require-running toggle)                                    | amended — toggle withdrawn (no headless)                 | AD-2              | 82.1                |
| FR-AG24, FR-AG25 (hand-off, scheme allowlist)                                  | kept — MCP-tool prompts only                             | AD-25             | 73.1 (CA-2)         |
| FR-AG26 (recipe catalog)                                                       | moved                                                    | AD-26             | 81.2                |
| FR-AG27 (`.mcpb` bridge to `pflow`)                                            | replaced — proxy as `node` server                        | AD-26             | 73.3                |
| FR-AG28 (one enforcement wrapper)                                              | replaced — one dispatcher                                | AD-22             | 70.2                |
| FR-AG29 (write default off, grandfathering)                                    | replaced — upgrade maps write to `propose`               | AD-25             | 71.3                |
| FR-AG31 (bounded dispatch)                                                     | amended — no second DB connection                        | AD-2              | 70.4 (CA-3)         |
| FR-AG32 (handshake, re-probe, `APP_RESTARTING`)                                | amended — N/N−1; re-probe and `APP_RESTARTING` withdrawn | AD-21             | 70.1, 70.6          |
| FR-AG33 (write level off/propose/direct)                                       | replaced — per-host, per-tool mode                       | AD-23, AD-25      | 71.3, 71.4, 79.2    |
| NFR-AG1 (CLI latency)                                                          | replaced                                                 | AD-21             | 70.2 benchmark      |
| NFR-AG3, NFR-AG5, NFR-AG13                                                     | amended                                                  | AD-2, AD-21       | 70.8, 70.1, 70.5    |
| Other NFR-AG                                                                   | carried as NFR-12 / NFR-13                               | —                 | all stories         |

## Overview

This document provides the complete epic and story breakdown for the **AI Agent CLI** program of PersonalFlow, decomposing the requirements from the PRD, the UX Design specification, the Architecture spine, ADR-013 and the 2026-05-19 MCP security / implementation / architecture specs into implementable stories.

**Program intent.** Reform the existing External Agent Surface (Epic 32's MCP server + the `pflow` CLI) into the shape Spark Desktop proved with Spark CLI 1.3: one thin CLI over a local socket to the running app, one command catalog that generates the skill document, the CLI surface and the MCP tool list, agent identity captured in a per-agent audit feed, a Settings → AI Agents panel with per-agent connect flows, and a "Hand off to an AI agent" action on contact pages that carries an identifier, never data. Reference analysis: `docs/00-vision/2026-09-25-spark-desktop-agent-integration-analysis.md`.

**Baseline already shipped (do not re-plan).** Verified in code on 2026-09-25:

| Capability                                                                                                                                                                                                   | Where                                                                                   | Status                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- | ----------------------- |
| Headless stdio MCP server, 4 plugins, 17 tools, 3 prompts                                                                                                                                                    | `src/mcp/server.ts`, `src/mcp/plugins/**`                                               | Epic 32.1–32.5 done     |
| Master gate `mcp_enabled` (default off, fail-closed) + per-category consent read / write / delete                                                                                                            | `src/mcp/consent.ts`, `mcpConsentDefaults.ts`                                           | 32.6 + `576e348f0` done |
| Audit of every tool invocation, scope-only, at the dispatch layer                                                                                                                                            | `src/mcp/audit.ts` (`installAuditLogging`)                                              | `5cc9568a1` done        |
| Skill document generated from the live tool catalog, sync-tested; `--install-skill <dir>` / `--print-skill`                                                                                                  | `src/mcp/skill/*`, `scripts/generate-mcp-skill.ts`                                      | #840 done               |
| stdout guard (only JSON-RPC on the transport)                                                                                                                                                                | `src/mcp/stdioGuard*.ts`                                                                | #843 done               |
| Packaged launch via `ELECTRON_RUN_AS_NODE=1`, `dist-mcp` asar-unpacked, single launch-config source                                                                                                          | `src/electron/mcp/mcpLaunchConfig.ts`                                                   | #737 / #847 done        |
| AD-2 writer lock: Electron always acquires; MCP acquires only when free and denies write/delete otherwise                                                                                                    | `src/database/dbWriterLock.ts`                                                          | `69c0a4e6d` done        |
| `pflow` CLI: `status`, `search`, `create-contact`, `add-note`, `network`; JSON envelope; **standalone only** (connected mode is a stub returning null, mode detect pings the LinkedIn health route on :8080) | `src/cli/**`                                                                            | `b466c6dbf` done        |
| Settings card: enable toggle, permission toggles, copyable `mcp.json` snippet                                                                                                                                | `MCPSettingsSection.tsx`, `MCPPermissionToggles.tsx`                                    | 32.6 done               |
| Audit log viewer (privacy panel) with filter bar                                                                                                                                                             | `settings/privacy/AuditLogView.tsx`                                                     | Epic 6 done             |
| Custom URL-scheme registration precedent                                                                                                                                                                     | `src/electron/oauth/OAuthRedirectHandler.ts` (`setAsDefaultProtocolClient`, `open-url`) | exists                  |
| Activation consent model (`ConsentService`, `integration_type`-keyed, `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE`, `source: user_granted \| grandfathered`)                                                   | Epic 62 (in progress: 62.1, 62.3, 62.6 done)                                            | partial                 |

**Security-spec items explicitly out of scope (decided 2026-10-02 at final validation):** response watermarking (§2.4 / gate G9) — the spec's own §5 rates it as no defence against a malicious agent; revisit only if a user-visible provenance need appears. Peer-credential verification of agent identity (see Story 71.1) — follow-up, not in this program.

**Not shipped, specified in the 2026-05-19 security spec and still open:** sensitive-entity classification with per-call consent (§2.3), redaction / prompt-injection stripping (§2.6), rate limits + session ceilings (§2.2), session lifecycle (§2.8), agent identity in audit (§3.2 `client_info`), first-connection per-agent consent (§6.3), socket token (§6.2), "bus into running app" (§6.4 case A), Settings copy "Connect your AI assistant" (§4.4).

## Requirements Inventory

Numbering is **program-scoped** (`FR-AG*`, `NFR-AG*`) to avoid collision with PRD FR1–FR80 and the FR81–FR90 already minted by later epics. Each item cites its source.

### Functional Requirements

**Inherited from the PRD (anchors this program serves):**

- FR37 (PRD): Users can manage consent per integration — including MCP / AI agents — independently: enabling, disabling, or revoking each.
- FR60 (PRD): External LLM clients can query PersonalFlow's Knowledge Graph through an MCP server interface with granular access controls. PRD "MCP Compliance" adds: queryable by Claude Desktop, Cursor and other MCP clients; field-level and contact-level access controls; trust boundary explicitly managed — "MCP access must feel as secure as the app itself".
- FR68 (PRD): Users can view plain-language descriptions of what data each integration accesses before enabling it.

**A. One access point — the CLI over a local socket (Spark §1.1, security spec §6.2/§6.4, AD-2)**

- FR-AG1: When PersonalFLOW is running, `pflow` forwards every command to the Electron main process over a local transport the host owns (Unix domain socket in `userData` on macOS/Linux, named pipe on Windows) instead of opening the SQLite file itself. The main process — the AD-2 writer — executes the command through the same service facades the UI uses and returns the JSON envelope. `src/cli/lib/http-client.ts`'s stub and the `:8080/api/linkedin/health` probe in `mode-detect.ts` are retired.
- FR-AG2: When PersonalFLOW is not running, `pflow` runs in **standalone read-only** mode: read-category commands work against the database headlessly (existing `headlessInit`), and write commands are refused with a stable error code (`APP_REQUIRED`) _(Amended 2026-10-03, decision 2.)_ — whose message tells the agent to ask the user to launch PersonalFLOW. A Settings toggle "Require PersonalFLOW to be running" (default off) turns standalone mode off entirely (security spec §6.4 B1/B2). _(Amended by review 2026-10-02.)_ Headless processes run in a **read-only bootstrap mode** (no database creation, no migrations, no settings seeding) and never take the writer lock (Story 69.1); headless is chosen only when the socket file is absent or refuses the connection, and `--standalone` is refused while the app answers (Story 70.3).
- FR-AG3: The socket is authenticated by a per-launch token written to `${userData}/agent-token` with mode 0600 at app start and compared with `crypto.timingSafeEqual`; the socket file itself is created 0600 and removed on quit (stale-socket cleanup on start). (Security spec §6.2, `linkedinApiServer` session-token precedent.)
- FR-AG4: The MCP server becomes a client of the same socket when PersonalFLOW is running ("bus into running app", security spec §6.4 case A), so MCP and CLI share one in-app dispatcher, one consent evaluation and one audit path. When the app is not running it keeps today's headless behaviour, now constrained to read-only by FR-AG2's rule. _Decision note:_ this supersedes implementation-plan §1's "side-process, direct SQLite" conclusion, which was scoped to a read-only v1; write tools have since shipped and AD-2 already makes Electron the sole writer.
- FR-AG5: Toggling agent access off in Settings takes effect on the **next** command over the socket (in-flight calls complete; subsequent calls return `AGENT_ACCESS_DISABLED`), and headless MCP sessions receive `notifications/tools/list_changed` within the security spec's 5-second bound (G6). No stdio pipe is slammed shut.
- FR-AG30 _(added by elicitation, 2026-09-28)_: Headless mode never writes the database, so it records audit entries to an append-only JSONL **spool** (0600, in `userData`) that the app ingests into `AuditLogService` on its next launch and then truncates (security spec §6.4: "audit log entries written from headless mode are visible the next time the user opens the main app"). Audit fails **closed for write commands** — a write command whose audit entry cannot be recorded is refused _(delete category removed 2026-10-03)_ — and fails open-but-spooled for reads. _Why:_ today `installAuditLogging` records via `auditLog.logEvent` (a DB write) and swallows failures with `console.error` (`audit.ts:198,204`), which contradicts NFR-AG3's no-write rule for headless mode and leaves the audit fail-open. _(Amended by review 2026-10-02.)_ Now delivered by **Story 69.2**, ahead of any headless widening: spool lines are single `O_APPEND` writes, versioned (`v: 1`) with per-line ids, encrypted with a key derived from the database key (clear only when the database itself is unencrypted), capped at 5 MB, and imported via an atomic rename with id-based dedup and preserved timestamps. Write/delete audit is two-phase (intent before, outcome after) per Story 69.4.
- FR-AG31 _(added by elicitation, Architecture Decision Records, 2026-09-29)_: The in-app dispatcher executes agent commands **serially per connection** behind a **bounded global queue** that returns `AGENT_BUSY` when full, yielding to the event loop between commands. Acceptance: Electron main-process event-loop lag ≤ 50 ms p95 during a 60-command burst on a 10k-contact database. _Why:_ implementation-plan §1 rejected main-process execution because better-sqlite3 is synchronous; per call an agent command costs no more than UI IPC, but an agent can burst, and Epic 71's rate limits land later.
- FR-AG32 _(added by elicitation, 2026-09-29)_: Every socket connection opens with a handshake `{ protocol, appVersion }`; a protocol mismatch returns `PROTOCOL_MISMATCH` with upgrade guidance. The socket is **re-probed per command** (not once per process), so a headless MCP session gains write capability as soon as the user opens the app, and returns to headless read-only if the app quits. While the app is updating or restarting, commands return `APP_RESTARTING` rather than silently falling back and reporting a confusing `APP_REQUIRED` for a write (security spec §10 Q5).
- FR-AG33 _(added 2026-10-03, decision 2 of epics-assistant-proposals.md; Assistant PRD FR-10 / FR-12)_: Every write command has a **write level** — `off`, `propose` (ask me first) or `direct` (write directly). Levels are stored as a map of command → level holding only values the user set or the upgrade grandfathered; an absent command takes the code default (`off` from Epic 69). In Epic 69 the map is global; from Epic 71 an approved agent may hold its own overrides, and an absent override takes the global value. `propose` is honoured only by commands that have a proposal path (`propose-contact` today; others as Epic 77 and Epic 78 add them); for any other command a stored `propose` is treated as `off` (fail closed). The Settings control offers, per command, only the levels that command supports: **Off** always; **Ask me first** where the command has a proposal path; **Write directly** only once session undo exists (Epic 79; Assistant PRD §8.2 "undo per session exists before any Direct Write is grantable"). A grandfathered `direct` (Story 69.5) is kept, labelled "kept from before", and can be lowered but not newly set. The delete category no longer exists: `merge-contacts` and `delete-contact` are not agent commands and `remove-relation` only ends a relation with a date.

**B. One catalog — CLI, skill and MCP generated from a single source (Spark §1.2)**

- FR-AG6: A single **agent command catalog** (`name`, `title`, `description`, Zod input schema, access category `read | write` (plus, for write commands, a write level, FR-AG33 _(Amended 2026-10-03, decision 2.)_), `readOnlyHint` / `destructiveHint` annotations, plugin) is the only definition of an agent-facing command. MCP tool registration, `pflow` subcommand dispatch, `pflow --help`, and the SKILL.md tool table are all derived from it; a drift test fails CI if any surface disagrees with the catalog. Today's five hand-written `src/cli/commands/*` and the 17 MCP tools converge on this catalog (the CLI gains the **13** tools it lacks). _(Amended by review 2026-10-02.)_ The existing `create-contact`, `search`, `network` and `add-note` commands remain for one release as **legacy adapters** — not aliases, because they differ from `add-contact`, `search-graph`, `get-network` and `add-note` in parameters and response shape — mapping input onto the catalog command and the result back to today's response, pinned by golden tests (NFR-AG13); invoking an alias prints a deprecation notice to **stderr, never stdout**, so scripts parsing the envelope are unaffected. _(Amended by Assumption Audit, 2026-09-30: "maps to" contradicted NFR-AG13.)_
- FR-AG7: `pflow tools` prints the catalog as JSON `{ instructions, tools[] }` in the shape an MCP bridge needs (name, description, JSON-schema input, annotations, access category), so a third-party wrapper (an `.mcpb` for Claude Desktop, a Cursor/Codex plugin) can expose PersonalFLOW without linking against the app.
- FR-AG8: `pflow skill` prints SKILL.md to stdout and `pflow skill --install <dir>` writes `<dir>/use-personalflow/SKILL.md` (moves the flags off the MCP server entry point; the server keeps them as aliases for one release). The skill gains a **"Keeping this skill up to date"** section: agents compare `pflow --version` with `metadata.version` only on an unknown-command/option error or an explicit user upgrade mention, then regenerate the file from `pflow skill` (Spark §1.2).
- FR-AG9: The packaged app can install and remove the `pflow` launcher from Settings: macOS/Linux symlink `pflow` → a launcher **inside the signed app bundle** (never a user-writable script outside it) that execs the app binary with `ELECTRON_RUN_AS_NODE=1` and the CLI entry (reusing `mcpLaunchConfig`'s resolution); installing into `/usr/local/bin` requests administrator authorisation, and without it the symlink goes to `~/.local/bin` with a PATH hint shown in the panel; Windows adds the bundle directory to the user PATH; "Disconnect" reverses it. Sandboxed / MAS builds cannot install and instead show the print-and-copy fallback (Spark's MAS behaviour). The install is verified after writing (`pflow --version` round-trip).
- FR-AG28 _(added by elicitation, Security Audit Personas, 2026-09-28)_: Every catalog command, on every surface — MCP stdio, `pflow` headless, and (from Epic 70) the socket — is dispatched through **one** enforcement wrapper applying, in order: master gate (`mcp_enabled`, fail-closed), access — read consent for read commands, the command's write level (FR-AG33) for write commands, both re-checked at call time _(Amended 2026-10-03, decision 2.)_, audit, and the AD-2 writer-lock rule. The CLI gains the 12 commands it lacks **only** through that wrapper; a test proves no surface can dispatch a catalog command around it. _Why:_ verified 2026-09-28 — `src/cli/**` references none of `mcp_enabled`, consent, audit or the writer lock, so without this Epic 69 would put an ungated, unaudited `delete-contact` / `merge-contacts` on the user's PATH one epic before anything enforces it.
- FR-AG29 _(added by elicitation, 2026-09-28)_: `mcp_allow_write` defaults to **off** on fresh installs, completing ADR-013's compatibility-layer exit ("existing write tools in default-on state … moved behind a per-tool consent flag (default off) within one release") that never shipped — `mcpConsentDefaults.ts:29` still seeds `true`. Installs with a stored value keep it, recorded as `source: 'grandfathered'` (Epic 62 pattern), so no working workflow breaks silently. _(Amended 2026-10-03, decision 2.)_ The switch becomes per command: every write command's level defaults to `off`; an install that had agents enabled keeps today's behaviour as level `direct` on the commands its stored `mcp_allow_write` / `mcp_allow_delete` allowed (Story 69.5).

**C. Agent identity, per-agent consent and data-scope controls (Spark §1.3, security spec §2.3/§6.3, ADR-013 §4)**

- FR-AG10: Every command carries a **caller identity** resolved by the CLI: environment markers first (`CLAUDECODE` / `CLAUDE_CODE`, `CURSOR_AGENT` / `CURSOR_TRACE_ID`, `CODEX_SANDBOX` / `CODEX_THREAD_ID`, `OPENCLAW_*`, `ANTIGRAVITY_AGENT`, `AI_AGENT`), then a parent-process walk to a known bundle identifier / executable name (Claude Code, Claude Desktop, Cursor, Codex); on the MCP stdio path the `initialize` `clientInfo.name` is used. Result is one of a closed `AgentId` union (`claude-code`, `claude-desktop`, `cursor`, `codex`, `openclaw`, `antigravity`, `terminal`, `unknown`) plus a display name; the walk is skipped under the macOS sandbox. The resolution records `identity_source: process | clientInfo | env`, with a process walk to a code-signed bundle ranking above `clientInfo`, which ranks above environment markers. Identity is **attribution, not authentication** — any same-user process can set `CLAUDECODE=1` — and the panel copy says so. _(Amended by review 2026-10-02.)_ Resolution and signature verification run **in the app**, asynchronously and cached per executable and parent pid, so they stay off the command's critical path (NFR-AG1); Hermes has no local bundle and is not identified.
- FR-AG11: The first time a given `AgentId` connects after agent access is enabled, the app shows a consent prompt — "Approve once / Approve always for {agent} / Deny" — and records "always" as a `Consent` entity via `ConsentService` under integration type `agent_<agentId>` with `source: 'user_granted'`, audit-logged as `agent_client_first_seen`. Subsequent connections skip the prompt. **"Approve always" is offered only when `identity_source` is `process` and the resolved bundle is code-signed**; an identity resolved from `clientInfo` or environment markers alone is offered "Approve once" and "Deny" only, so a spoofed marker can never inherit another agent's standing consent. Absent a running app (headless MCP), no prompt is possible and the connection proceeds read-only with sensitive data withheld (security spec §6.3/§6.4). Prompts arriving within 500 ms are batched into one dialog (§10 Q10). _(Amended by review 2026-10-02.)_ The choices are **Approve for this session** (scoped to the app-side agent session, not one connection), **Approve always** (never for `terminal` or `unknown`) and **Never** (a persistent revocation honoured with the app open or closed). Unanswered prompts time out after 60 s with `CONSENT_REQUIRED` / `approval_pending`, and the gate is re-checked after the answer.
- FR-AG12: Per-agent access is revocable from Settings → AI Agents without disconnecting the agent's tooling, and revocation is evaluated on the very next command (`CONSENT_REQUIRED`), never cached (mirrors Epic 62 FR8/FR22).
- FR-AG13: Contacts and companies can be marked **sensitive** in the app; sensitive entities are never returned to an agent in full without a per-call consent (`consent_required` block in `_meta` **and** a human-readable hint in the content, security spec §2.3 / §10 Q4). Search results still list them by id + name + type so the agent can ask.
- FR-AG14: Every value leaving the agent surface passes an output sanitiser: hardcoded prompt-injection stripping (system/user/assistant tags, "ignore previous instructions" patterns, newline floods) that the user cannot weaken, plus user-configurable per-type redaction rules (`mcp_redaction_rules`, defaults from security spec §2.6: email bodies removed, phone numbers masked). Sanitiser failure withholds the field (fail-closed).

**D. Agent audit feed, undo and activity signals (Spark §1.3, security spec §3, ADR-013 §4 reversibility)**

- FR-AG15: Agent audit entries record `agent_id`, `agent_display_name`, `session_id`, `command`, `access_category`, `status` (`ok | refused | error`), `duration_ms`, `target_entity_ids` (opaque ids, never content), `params_hash` (never raw params), `redactions_applied`, and `can_undo`. The existing dispatch-layer wrapper (`installAuditLogging`) and the new socket dispatcher write the same shape via `AuditLogService`, with `integration: 'agent'`.
- FR-AG16: Settings → AI Agents → **Activity** shows agent actions as humanised sentences ("Claude Code added a note to _Jane Doe_", "Cursor read 12 contacts matching a search"), filterable by agent and by access category (read / write _(Amended 2026-10-03, decision 2.)_), with click-through to the target entity and retention per the audit-log retention setting. Entries whose `can_undo` is true offer an **Undo** action; undo itself is audit-logged.
- FR-AG17: Reversibility per write command: `add-note` → delete the note, `link-contacts` → end the relation, `update-contact` → restore a pre-change snapshot (see below), `add-contact` → soft-delete, `remove-relation` → restore. _(Amended 2026-10-03, Assistant Proposals program decision 1: `merge-contacts` and `delete-contact` are not agent commands.)_ Merge and delete stay in the app only, so they need no agent undo path. A write command with no undo path is registered `can_undo: false` and says so in its description. _(Amended by Assumption Audit, 2026-09-30.)_ **No pre-update snapshot exists today** — `ContactSnapshotRepository` serves merge undo only. Before an agent's `update-contact` executes, the changed properties are snapshotted into `ContactSnapshotRepository` with `snapshot_reason: 'pre_update'` — already in the repository's union, unused today and unconstrained in the migration, so no schema change (corrected during Story 71.7 authoring, superseding the earlier `agent_update` proposal) — and the table's existing 90-day TTL; the audit entry stores only the `snapshot_id` (NFR-AG4 forbids contact data in audit). Undo is offered until the snapshot expires, after which the entry shows `can_undo: false` with a "snapshot expired" reason. _(Amended by review 2026-10-02.)_ `ContactSnapshotRepository` defaults `expires_at` to null and nothing calls `deleteExpired`, so the 90-day TTL does not exist today: undo records set `expires_at` explicitly and expiry is scheduled. Bindings cover every created id (company and note from `add-contact`), both `remove-relation` branches, tombstones for keys an update added, and only confirmed deletes (Story 71.7).
- FR-AG18: The app derives `available_agents` (distinct `agent_id` + last-seen timestamp from audit) and an **installed-agent detector** (bundle id / executable presence for Claude Code, Claude Desktop, Cursor, Codex) and combines them into an **Active / Connect** status per agent in Settings.
- FR-AG19: Per-command rate limits and per-session ceilings (security spec §2.2: entities returned, bytes, traversal calls) return distinct error codes rather than silently throttling; ceiling hits are audit-logged, per-call successes are not double-logged.

**E. Settings → AI Agents panel and per-agent connect flows (Spark §3, security spec §4.4, UX adaptive consent)**

- FR-AG20: The MCP card is replaced by an **AI Agents** settings panel (never labelled "MCP server"): master switch **Enable agent access** with the plain-language sentence and security note; a **CLI** section (status, Set up / Disconnect, verified path); an **Agents** list (Claude Code, Claude Desktop / Cowork, Cursor, Codex, plus "Other" with generic instructions) each showing Active / Connect; a **Read** toggle and the **Write** level control of FR-AG33 _(Amended 2026-10-03, decision 2.)_; the sensitive-entity and redaction settings; and an entry to the Activity feed.
- FR-AG21: Each **Connect** opens an agent-specific guided flow generated from the launch config: Claude Code → install CLI, `pflow skill --install ~/.claude/skills`, "try it" prompt; Claude Desktop / Cowork → copyable `mcp.json` (today's snippet) or the `.mcpb` when published, plus skill upload steps; Cursor / Codex → their config snippet and plugin link. Each flow ends with a "Try it: _Show me my PersonalFLOW contacts at Acme_" prompt.
- FR-AG22: A **"What does my assistant see?"** disclosure shows a sample command and the exact JSON returned, and the enable confirmation names the audit entry just written, following the Epic 62 FR37/FR38 "You can" and success-confirmation patterns. Enabling and disabling agent access are audit-logged as consent changes.
- FR-AG23: The panel reports the last-seen time and command count per agent and a "Require PersonalFLOW to be running" toggle (FR-AG2).

**F. Hand-off from the app to an agent (Spark §2)**

- FR-AG24: Contact and company detail pages carry a **Hand off to an AI agent** action opening a popover with (a) the list of connected agents and (b) a recipe list. Choosing an agent builds a localized prompt that contains only the entity id — "Help me with this PersonalFLOW contact. Run `pflow get-contact <id>` to read the full record, then …" — copies it to the clipboard, and opens the agent's deep link (Claude Cowork `claude://cowork/new?q=`, Claude Code `claude://code/new?q=` or `claude-cli://open?q=`, Codex `codex://new?prompt=`, Cursor `cursor://anysphere.cursor-deeplink/prompt?text=`, others clipboard-only with a toast). _(Amended by Assumption Audit, 2026-09-30.)_ The scheme table is **data**, each entry carrying `verifiedOn: <agent version>`; the schemes were reverse-engineered from Spark 3.31.2 and only Cursor's is publicly documented, so an entry not verified against the current agent release degrades to clipboard-plus-toast. The clipboard copy always happens **before** any deep link opens, so a broken scheme never loses the prompt. The release checklist includes a manual round-trip of every verified scheme. The popover shows a "Agent access is off — turn it on in AI Agents settings" empty state when disabled, a "Set up" state when the CLI is not installed, and a "Connect an agent" state when no agent is active.
- FR-AG25: The main process opens hand-off links only through an allowlist of agent schemes (`claude:`, `claude-cli:`, `codex:`, `cursor:`, `openclaw:`, `antigravity:`; `hermes:` dropped by review 2026-10-02 — no local Hermes app to receive it) and refuses anything else; the prompt never includes contact data.
- FR-AG26: A **recipe catalog** (localized job + "Use PersonalFLOW to read my contacts, companies, notes and relationships." + optional scheduling hint) seeds the popover and the skill: brief me before a call, who should I reconnect with, weekly network review, prep for a meeting with X, find warm intro paths to Y, record someone I just met, clean up duplicates. The three existing MCP prompts (`just-met-someone`, `who-is-this`, `weekly-review`) are re-expressed as recipes so one list serves both surfaces. _(Amended 2026-10-03.)_ The "clean up duplicates" recipe lists candidates with `find-duplicates` and sends the user to the app to merge; no agent command merges.

**G. Distribution (Spark §1.2 / §3)**

- FR-AG27: A build target produces a `PersonalFLOW.mcpb` (Node MCP bridge that shells to `pflow tools` / `pflow <command>`, tools annotated with `readOnlyHint` / `destructiveHint`) and a `use-personalflow.skill` bundle, published with releases so Claude Desktop / Cowork users install without editing `mcp.json`.

### NonFunctional Requirements

- NFR-I6 (PRD): Agent queries respond within 2 s (graph query < 1 s + serialisation < 500 ms + transport < 500 ms).
- NFR-AG1 (Latency): Measured as **whole `pflow` process time**, not the socket hop alone: `pflow status` ≤ 300 ms p95 with the app running, and a catalog read command ≤ 50 ms p95 of socket + dispatch overhead above the in-process call, on a 10k-contact database. This requires a **thin client entry** for the socket path that imports no services, repositories or `headlessInit` — enforced by a static import-graph test — with the headless fallback loaded lazily only when the socket is absent. _Why (ADR elicitation, 2026-09-29):_ today `src/cli/index.ts` imports `headlessInit` at module top and runs under `ELECTRON_RUN_AS_NODE`, so start-up cost (Electron-as-Node boot + full service layer) dwarfs the socket hop.
- NFR-AG2 (Default-deny): A fresh install advertises nothing to any agent; an unreadable `mcp_enabled` setting refuses to serve (existing fail-closed behaviour is preserved and covered by the socket path too).
- NFR-AG3 (Single writer, AD-2): All agent writes execute in the Electron main process when it runs; headless mode never writes while Electron holds the writer lock, and under FR-AG2 never writes the database at all (its audit goes to the FR-AG30 spool, which is a file, not the database).
- NFR-AG4 (Audit privacy): Audit entries never contain contact data or raw parameters — scope, ids, hashes and counts only; this is asserted by test for every catalog command (extends `tests/unit/mcp/audit.test.ts`'s "every tool classified" guard).
- NFR-AG5 (Transport security): Socket and token files are 0600 in `userData`; token compared with `timingSafeEqual`; stale sockets cleaned; no TCP listener is introduced for agents. On Windows the named pipe carries an **explicit DACL granting only the current user SID** (the default DACL does not restrict to the owner). _Stated threat model:_ the token defends against **other OS users** and weaker-privileged processes; it does not defend against a process running as the same user, which can read the token exactly as it can read the database key — the same boundary Spark accepts. _(Amended by review 2026-10-02.)_ **Windows is downgraded:** Node cannot set a named-pipe DACL without a native addon, so the pipe uses `readableAll`/`writableAll` false with the default DACL, and the token is the access boundary — recorded in the ADR-013 amendment. On macOS/Linux the socket is bound inside a `0700` directory so it is never briefly connectable (Story 70.1).
- NFR-AG6 (Hand-off safety): Deep links are allowlisted by scheme in the main process; prompts carry identifiers only; `shell.openExternal` is never called with an unvalidated string.
- NFR-AG7 (Single source of truth): CLI help, `pflow tools`, MCP `tools/list` and SKILL.md are generated from the catalog and byte-compared in CI (extends `skillSync.test.ts`).
- NFR-AG8 (Abuse resistance): Rate limits and session ceilings fail closed; sanitiser failure withholds the field; consent read failure refuses with `CONSENT_UNAVAILABLE`, distinct from `CONSENT_REQUIRED` (Epic 62 FR25).
- NFR-AG9 (Frontend gates): All strings via `useTranslation()` with en / fr parity; dialogs carry `DialogDescription`; icon-only buttons carry `aria-label`; stable React keys; `check:components` size limits respected; new IPC via typed clients in `src/renderer/src/ipc/` with camelCase payloads.
- NFR-AG10 (CI gates): diff coverage ≥ 80 % on changed lines; repository-coverage and circular-import checks pass; `test:mcp` stays green; Stryker `mutation:diff` on allowlisted paths.
- NFR-AG11 (MCP stream hygiene): Nothing but JSON-RPC reaches the MCP process's stdout; the stdio guard remains the first import (existing).
- NFR-AG12 (Sandbox compatibility): **Conditional.** The main app ships today as Developer-ID-signed `dmg` / `zip` (`electron-builder.config.cjs` mac targets); Epic 67's App Store work covers the macOS extensions, not the main app. Stories implement a runtime sandbox check that degrades to print-only skill and no CLI install without panel errors; they do **not** build a Mac App Store target. _(Amended by Assumption Audit, 2026-09-30.)_
- NFR-AG13 (Backward compatibility): Existing `mcp.json` entries pointing at `dist-mcp/mcp/server.js` keep working for one release; `--install-skill` / `--print-skill` on the server remain as aliases; the `pflow` JSON envelope (`ok`, `mode`, `data` / `error`) is unchanged for the five existing commands.

### Additional Requirements

**From the Architecture spine (`architecture.md`, AD-1..AD-20):**

- No starter template: this is a brownfield reform of `src/mcp/`, `src/cli/`, `src/electron/mcp/` and the settings panels.
- AD-2 single writer: the socket dispatcher runs inside Electron main; it is the only path through which an agent writes while the app runs. The headless MCP/CLI path must keep the `dbWriterLock` acquire/deny semantics.
- AD-18 / ADR-013: the External Agent Surface consumes services (`McpServices` projection over `CoreServiceRegistry`), never repositories or `IDatabaseAccess`; the new socket server is an outbound port of that surface and must be constructed in `src/core/composition/` (an `AgentSocketAdapter` beside `McpAdapter`) so `composition-root-gate.test.ts` passes. Write tools stay behind per-category consent; no new write tool without an ADR amendment.
- AD-10/11/12 consent and audit: agent access is an outbound integration — default-off, consented independently, revocable, audit-logged via `AuditLogService`; per-agent consent uses `ConsentService` (Epic 62's activation-consent store keyed by `integration_type`), so `agent_<id>` types are added to ConsentService's `IntegrationType` union, its `DEFAULT_SCOPES` record, the integration manifest, the renderer `useConsent.ts` union and the IPC Zod enum. _(Amended by review 2026-10-02: `ALLOWED_JSON_PATHS` allowlists property keys, not values — `integration_type` is already there, so it needs no change.)_
- IPC handler ritual (`src/electron/CLAUDE.md`): the renderer reaches the new capabilities through a new `agents:*` handler family registered with the factory, exposed through a typed client with snake→camel conversion at the bridge; `kg:change` broadcasts for entity mutations performed by agents so open views refresh.
- Plugin boundary: agent commands that touch plugin-contributed services (Gmail, Apple Contacts) receive them through the host, never construct them.
- Packaging: the CLI entry must be packaged — today only `dist-mcp` is in `electron-builder.config.cjs` `files` — and asar-unpacked with the launcher, covered by `tests/unit/electron/mcpPackaging.test.ts`; `RunAsNode` fuse stays on; code-signing must include the launcher. The CLI derives user-data and database paths without Electron APIs (Story 69.8).
- Windows: named pipe (`\\.\pipe\personalflow-agent-<hash>`) and a `pflow.cmd` shim on the user PATH, with a JSON-argument round-trip test; no symlink.
- Migrations: none expected. The sensitive flag is an entity property and the undo snapshot reuses `snapshot_reason: 'pre_update'`; any audit-index addition would land as a new self-contained ESM file in `src/database/migrations/`. _(Amended by review 2026-10-02: contradicted Story 72.1.)_
- Hybrid search (#466) and sqlite-vec KNN (#467): soft dependencies for `search-graph` quality — the catalog must expose a stable agent-facing result type, not `HybridSearchResult`.
- Epic 62 alignment: reuse `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` codes and the three-state evaluation pattern; do not add a second consent store.

**From the security spec review gates (§9), which become acceptance criteria:** G1 default-deny (69.4), G8 audit encryption (69.2), G12 no key generation in headless mode (69.1), G2 sensitive redaction, G3 rate-limit burst, G4 session ceiling, G5 prompt-injection stripping, G6 toggle-off within 5 s, G7 audit completeness without raw params, G10 first-connection prompt, G11 headless refuses consent operations, G13 Zod rejection of malformed params, G14 token blocks rogue client, G15 typecheck + lint clean.

### UX Design Requirements

Source: `ux-design-specification.md` (personas, adaptive consent, integration consent flow, audit log) and the Epic 62 dialog patterns.

- UX-DR1: **Adaptive consent depth** — the Privacy-Conscious Connector gets auditable per-agent consent dialogs and a full activity stream; the Networker can choose "Approve always for {agent}" and per-command write levels (FR-AG33) so the agent stays out of the way (UX spec §"Adaptive AI Consent").
- UX-DR2: **Plain-language panel** — the feature is presented as "AI Agents / Connect your AI assistant", states in one sentence that PersonalFLOW sends nothing itself and that whatever an agent reads is sent to that agent's AI provider, and never uses the term "MCP" as a primary label (discovery §5 risk table, security spec §4.4). _(Amended by review 2026-10-02: the earlier "nothing leaves the device" was false for a feature whose purpose is to hand data to an agent.)_
- UX-DR3: **Consent dialog structure** — what the agent can read, what it cannot, and a "You can" section (revoke any time, view every action in the activity log, export or delete), consistent with the Integration Consent Flow and Epic 62 FR37; per-integration truthfulness of the delete clause applies.
- UX-DR4: **Success confirmation names the audit entry** just written when agent access or an agent is enabled (Epic 62 FR38 pattern).
- UX-DR5: **Activity stream as the audit surface** — humanised sentences, agent avatar/name, access-category filter chips, entity click-through, Undo affordance; consistent with `AuditLogView` visual language.
- UX-DR6: **Status vocabulary** — per-agent status pills `Active` / `Connect`, CLI status `Ready` / `Not installed` / `Print only (sandboxed)`; colour is never the sole indicator.
- UX-DR7: **Hand-off popover** — three states (access off / CLI not set up / no agent connected) plus the agent list and recipe tabs; keyboard reachable, `Escape` closes, focus returns to the trigger.
- UX-DR8: **Copy-to-clipboard feedback** — every snippet, prompt and command has a copy button with a 2-second "Copied" state and an `aria-live` announcement (matches the existing `mcp.json` snippet control).
- UX-DR9: **Dark mode** — all new status pills, badges and empty states ship with dark variants.
- UX-DR10: **i18n** — en and fr parity for every new key, including the recipe prompts and the hand-off template.

### FR Coverage Map

```
FR37:     Epic 69 (master switch Enable agent access) + Epic 71 (per-agent consent and revocation)
FR60:     Epic 70 (primary — agents query and act through the running app) · served by all five epics
FR68:     Epic 69 — "What does my assistant see?" disclosure before enabling

FR-AG1:   Epic 70 — pflow forwards commands to Electron main over a local socket / named pipe
FR-AG2:   Epic 69 (69.1 headless read-only guest mode) + Epic 70 (70.3 transport selection, --standalone refusal, "Require PersonalFLOW to be running" toggle)
FR-AG3:   Epic 70 — per-launch 0600 token + 0600 socket, timingSafeEqual, stale-socket cleanup
FR-AG4:   Epic 70 — MCP server becomes a socket client of the running app (one dispatcher, one consent, one audit)
FR-AG5:   Epic 70 — toggle-off effective on the next command; list_changed within 5 s; no slammed pipes
FR-AG6:   Epic 69 — single agent command catalog drives MCP, CLI, help and SKILL.md; drift test
FR-AG7:   Epic 69 — `pflow tools` prints the catalog as MCP-bridge JSON
FR-AG8:   Epic 69 — `pflow skill` / `--install <dir>`; skill self-update section; server flags kept as aliases
FR-AG9:   Epic 69 — install / remove the pflow launcher from Settings; MAS print-only fallback; verified install
FR-AG10:  Epic 71 — caller identity from process walk, MCP clientInfo, env markers; identity_source recorded
FR-AG11:  Epic 71 — first-connection per-agent consent; "always" only for process-verified, code-signed identity
FR-AG12:  Epic 71 — per-agent revocation evaluated on the next command, never cached
FR-AG13:  Epic 72 — sensitive contacts/companies withheld without per-call consent
FR-AG14:  Epic 72 — output sanitiser: non-weakenable prompt-injection stripping + user redaction rules, fail-closed
FR-AG15:  Epic 71 — agent audit entry shape (agent_id, session, category, status, ids, params_hash, can_undo)
FR-AG16:  Epic 71 — Activity feed: humanised, filter by agent + category, click-through, Undo
FR-AG17:  Epic 71 — reversibility per write command; can_undo:false declared in description
FR-AG18:  Epic 71 — available agents from audit + installed-agent detector → Active / Connect
FR-AG19:  Epic 71 — rate limits and session ceilings with distinct error codes; ceiling hits audited
FR-AG20:  Epic 69 — Settings → AI Agents panel replaces the MCP card
FR-AG21:  Epic 69 — per-agent guided Connect flows ending in a "Try it" prompt
FR-AG22:  Epic 69 — disclosure + enable confirmation naming the audit entry; enable/disable audit-logged
FR-AG23:  Epic 71 — last-seen and command count per agent (the "Require running" toggle ships with FR-AG2 in Epic 70)
FR-AG24:  Epic 73 — Hand off to an AI agent action on contact/company pages with three empty states
FR-AG25:  Epic 73 — scheme allowlist for hand-off links in the main process; identifier-only prompts
FR-AG26:  Epic 73 — recipe catalog shared by the popover and the skill; three MCP prompts re-expressed as recipes
FR-AG27:  Epic 73 — PersonalFLOW.mcpb bridge + use-personalflow.skill bundle published with releases
FR-AG28:  Epic 69 — one enforcement wrapper (gate → consent → audit → writer lock) for every command on every surface
FR-AG29:  Epic 69 — mcp_allow_write defaults off on fresh installs; stored values grandfathered
FR-AG30:  Epic 69 — headless audit spool (69.2) ingested on next launch; two-phase audit fails closed for write commands (69.4)
FR-AG31:  Epic 70 — serial per-connection dispatch, bounded global queue (AGENT_BUSY), event-loop lag budget
FR-AG32:  Epic 70 — protocol handshake, per-command socket re-probe, APP_RESTARTING during updates
FR-AG33:  Epic 69 (global write level: 69.4 wrapper, 69.5 defaults and upgrade, 69.9 control) + Epic 71 (per-agent overrides: 71.3, 71.4)
```

**NFR ownership** (every epic also inherits NFR-AG9 frontend gates and NFR-AG10 CI gates):

```
NFR-I6, NFR-AG1 (latency), NFR-AG5 (transport security): Epic 70
NFR-AG3 (single writer): Epic 69 (headless guest mode, spool) and Epic 70 (writes through the app)
NFR-AG2 (default-deny): Epic 69 (panel + catalog) and Epic 70 (socket path)
NFR-AG4 (audit privacy): Epic 71
NFR-AG6 (hand-off safety): Epic 73
NFR-AG7 (single source of truth), NFR-AG11 (stdout hygiene), NFR-AG12 (sandbox), NFR-AG13 (backward compatibility): Epic 69
NFR-AG8 (abuse resistance): Epic 71 (limits, consent codes) and Epic 72 (sanitiser fail-closed)
```

## Epic List

Five epics, numbered 69–73 (ceiling 68 verified against `epics/index.md`, `sprint-status.yaml` and git history; 63 and 68 are retained gaps). Each builds only on the epics before it.

### Epic 69: One Command Surface for Every AI Agent

The user enables agent access in a new **Settings → AI Agents** panel, installs `pflow` with one click, and connects Claude Code, Claude Desktop / Cowork, Cursor or Codex through a guided flow. Every capability the MCP server has, `pflow` has too, because both — and the skill document — are generated from one command catalog behind one enforcement wrapper. Headless agent processes become read-only guests that audit to a spool instead of the database.

**FRs covered:** FR-AG6, FR-AG7, FR-AG8, FR-AG9, FR-AG20, FR-AG21, FR-AG22, FR-AG28, FR-AG29, FR-AG30, FR37 (master switch), FR68
**Depends on:** nothing new — runs on today's headless transport.
**Implementation notes:** 10 stories. 69.1 (headless guest bootstrap) and 69.2 (audit spool) fix today's headless defects before anything else uses that path; enforcement (69.4) and the write-off default (69.5) precede any story that widens `pflow` (69.6) or puts it on PATH (69.8). Legacy CLI commands become adapters, not aliases. 69.4 is a deliberate breaking change for existing `pflow` users (gated on `mcp_enabled`, seeded off) and is release-noted.

### Epic 70: Agents Keep Working While PersonalFLOW Is Open

After Epic 69, headless agents can read but not write. This epic routes CLI and MCP commands through a token-authenticated local connection to the running app — the one process allowed to write — so writes work while the user is in the app, through the same wrapper and services as the UI. Turning agent access off, quitting or updating are handled with clear, distinct outcomes.

**FRs covered:** FR-AG1, FR-AG2, FR-AG3, FR-AG4, FR-AG5, FR-AG23 (require-running toggle), FR-AG31, FR-AG32, FR60 (primary)
**Depends on:** Epic 69 (catalog, wrapper, headless guest mode).
**Implementation notes:** 6 stories. 70.1 opens with the ADR-013 amendment (transport options table, second port, client-asserted identity, token as the boundary) and reuses the existing `ExtensionIntentSocketServer` mechanics; 70.2 narrows the handler service container to satisfy AD-18; heavy commands run off the main thread on a read-only connection (70.4). Isolated as its own epic because it is the program's largest architectural bet — if the socket needs rework, Epic 69 still stands. **Fresh-install consequence (FR-AG33, amended 2026-10-03):** until Epics 77–79 add proposal paths and session undo, the only write a new user can enable is `propose-contact`; installs whose write level was grandfathered `direct` (Story 69.5) also get direct writes through the app. The full write story completes with Epics 77–79.

### Epic 71: See Which Agent Did What, and Undo It

Each agent is identified, asks for approval the first time it connects, and can be revoked individually — with the app open or closed. An **Activity** feed shows humanised entries with click-through and **Undo** on reversible writes; Active / Approved / Connect status per agent; rate limits, ceilings and session expiry keyed to app-side agent sessions.

**FRs covered:** FR-AG10, FR-AG11, FR-AG12, FR-AG15, FR-AG16, FR-AG17, FR-AG18, FR-AG19, FR-AG23 (last seen + count), FR37 (per-agent)
**Depends on:** Epic 70 (consent prompts need the running app; one audit path through the dispatcher). Story 62.5 is already on `dev`.
**Implementation notes:** 8 stories. Agent sessions are app-side, keyed by (agentId, session marker), not by connection. Per-agent consent extends ConsentService's `IntegrationType`, `DEFAULT_SCOPES`, the integration manifest, the renderer union and the IPC enum together, and updates `consent-single-writer.test.ts` deliberately. Undo records go through a snapshot service with explicit 90-day `expires_at` and tombstones; `pre_update` is reused (no migration).

### Epic 72: Sensitive Contacts Stay Private from Agents

The user marks a contact or company as sensitive; agents then see only its name, type and id — and nothing attached to it — until the user approves. Prompt-injection text is stripped before reaching any agent, and redaction rules mask what agents receive.

**FRs covered:** FR-AG13, FR-AG14 (PRD field-level and contact-level access controls)
**Depends on:** Epic 70 (one output path) and Epic 71 (agent sessions, approval prompt, audit).
**Implementation notes:** 4 stories. The flag is an entity property (no migration) that survives every merge and wholesale property write. The output pipeline covers results and error messages, resolves ownership of notes and relations, and excludes sensitive entities from aggregates and paths. Placed before hand-off so protection exists before the app starts steering agents to contact records.

### Epic 73: Hand Off a Contact to Your AI Agent

A **Hand off to an AI agent** action on contact and company pages opens the chosen agent with a prompt that carries only the entity id; the agent reads the record itself. A recipe catalog serves the popover, the MCP prompts and the skill. Release builds publish a `.mcpb` bridge and `.skill` bundle for one-click Claude Desktop / Cowork install.

**FRs covered:** FR-AG24, FR-AG25, FR-AG26, FR-AG27
**Depends on:** Epic 69 (catalog commands, `agent-cli.json` path file) and Epic 71 (approved agents and their versions).
**Implementation notes:** 3 stories. Adds a read-only `get-company` catalog command. Deep links are data with `verifiedOn`, compared against detected agent versions; a dedicated `agents:openHandoff` handler enforces the scheme allowlist (the generic `system:openExternal` opens any URL). MCP prompts and SKILL.md render from English source for byte-stable sync.

## Epic 69: One Command Surface for Every AI Agent

The user enables agent access in a new **Settings → AI Agents** panel, installs `pflow` with one click, and connects Claude Code, Claude Desktop / Cowork, Cursor or Codex through a guided flow. Every capability the MCP server offers, `pflow` offers too, because both — and the skill document — are generated from one command catalog, and every command on every surface passes one enforcement wrapper. Runs on today's headless transport; Epic 70 moves it onto the socket.

**Story order rationale (revised after the 2026-10-02 review):** 69.1 and 69.2 fix two defects in today's headless path before anything else uses it — `pflow` currently boots as the Electron writer (it never sets `PERSONALFLOW_MCP`, so `resolveWriterHolder()` returns `'electron'`, `src/main/db/helpers/writer-lock-helpers.ts:15-17`) and every headless audit is a database write. Enforcement (69.4) and the safe write default (69.5) then land before any story widens the CLI (69.6) or puts `pflow` on PATH (69.8). Review: `review-epics-ai-agent-cli-2026-10-02.md`.

### Story 69.1: Headless agent processes never act as the app

As a user who has PersonalFLOW open while an agent runs `pflow` or the MCP server,
I want those processes to behave as read-only guests of my database,
So that an agent can never take the database away from the app, migrate it, or create a new one behind my back.

**Acceptance Criteria:**

**Given** the `pflow` entry point and the MCP server entry point
**When** either starts
**Then** `PERSONALFLOW_MCP=1` (or a dedicated `'cli'` writer holder resolved the same way) is set **before any other import**, pinned by a first-import test like the existing stdio-guard test
**And** under it `electronLogger` disables the console transport, so nothing but the JSON envelope (CLI) or JSON-RPC (MCP) reaches stdout (`src/utils/electronLogger.ts:26-34`)

**Given** Electron holds the writer lock
**When** `pflow add-note …` runs headlessly
**Then** the lock file is unchanged afterwards (test), `acquireElectronWriterLock` is never called from a headless process, and the write is refused with `WRITER_LOCKED`

**Given** a headless process boots
**When** services are initialised
**Then** a **read-only bootstrap mode** is used: no database creation when the file is missing (`DB_UNAVAILABLE`), no migrations (pending migrations → `APP_REQUIRED` with "open PersonalFLOW once to update its data"), no default-settings seeding, no `performEncryptionMigration`, no `PRAGMA optimize`, and the connection opens with `readonly: true`
**And** `CoreServiceRegistry.bootstrap` gains this mode explicitly; the Electron path is unchanged (test for both)

**Given** no key file exists for an existing encrypted database
**When** a headless process starts
**Then** it exits non-zero without generating a key (security gate G12, `DatabaseEncryptionService.ts:56`)

**Given** this story
**When** it ships
**Then** headless MCP **write** tools return `APP_REQUIRED` even when the writer lock is free — a deliberate change from today, called out in release notes; Epic 70 restores writes through the running app

_Covers: NFR-AG3, NFR-AG11, security gate G12. Review: A1, A5, E1, E2, E4._

### Story 69.2: Headless agent activity is recorded without touching the database

As a user,
I want everything an agent did while PersonalFLOW was closed to appear in my audit log when I next open it,
So that the record is complete without headless processes ever writing my database.

**Acceptance Criteria:**

**Given** a headless process needs to audit
**When** it records an entry
**Then** it appends one line to `${userData}/agent-audit.spool.jsonl` (created 0600) with a single `write()` under `O_APPEND`, each line ≤ 8 KB carrying `{ v: 1, id: <uuid>, ts: <ISO>, entry }`

**Given** the database is encrypted
**When** a line is written
**Then** `entry` is encrypted with AES-256-GCM using a key derived (HKDF) from the database key the headless process already unwraps, with a per-line nonce (security gate G8)
**And** when database encryption is disabled the line is written in clear — no weaker than the database it describes — and the spool header records `encrypted: false`

**Given** the spool exceeds 5 MB
**When** a headless command needs to audit
**Then** it is refused with `AUDIT_UNAVAILABLE` (reads included), so a looping agent cannot fill the disk while the app is closed

**Given** the app starts and a spool exists
**When** startup completes
**Then** the spool is atomically renamed to `agent-audit.spool.importing` before reading (writers create a fresh spool), entries are imported in order through a new importer-only `AuditLogService.logEvent` option `timestamp` that preserves `ts`, duplicates are skipped by `id`, the `.importing` file is deleted only after every entry is persisted, and malformed or unauthenticated lines are counted and reported once

**Given** `installAuditLogging` in a headless process
**When** this story lands
**Then** it writes to the spool instead of `auditLog.logEvent`, so no headless process writes the database (NFR-AG3)

_Covers: FR-AG30 (spool), NFR-AG3, security gate G8. Moved here from the pre-review Epic 70 by review A7. Review: E21, E22, E23, E24, E69._

### Story 69.3: Define every agent command once, in a catalog

As a user connecting an AI agent to PersonalFLOW,
I want every agent-facing command to be declared once with its access level and a read-only or destructive hint,
So that agents, their host apps and the skill document all describe the same commands the same way.

**Acceptance Criteria:**

**Given** the tools registered by the four MCP plugins (`contacts`, `graph`, `maintenance`, `relationships`) — 17 at this program's baseline, 19 on dev since `propose-contact` and `record-interaction` landed (dffda3365, 2026-09-21) — of which all but `merge-contacts` and `delete-contact` enter the catalog, 17 commands _(amended 2026-10-03)_
**When** the agent command catalog is introduced (`src/mcp/catalog/`)
**Then** each tool has one catalog entry holding `name`, `title`, `description`, Zod input schema, `category` (`read | write`), for write commands a write level key (FR-AG33), MCP annotations, owning plugin and a handler binding
**And** annotations are `readOnlyHint: true` for read, `destructiveHint: true` only for commands that change or remove existing data (`update-contact`, `remove-relation`), and `destructiveHint: false` for additive writes (`add-contact`, `add-note`, `link-contacts`)

**Given** catalog handlers
**When** they complete
**Then** they return a **structured result** `{ data, targetEntityIds, resultCount }`; serialisation to MCP text (`textResponse`) or the CLI envelope happens after the handler, in one place

**Given** each plugin's `register()`
**When** it registers tools
**Then** calls derive from catalog entries, and a snapshot test over `tools/list` — taken with every category allowed and comparing **names, input schemas and descriptions only** (not annotations) — shows no change from today **except** that `merge-contacts` and `delete-contact` are absent

**Given** `merge-contacts` and `delete-contact` _(amended 2026-10-03, Assistant PRD FR-10)_
**When** the catalog is built
**Then** neither is registered on any surface (MCP, `pflow`, and from Epic 70 the socket); their MCP tool files are deleted with their tests; a call to either name is refused and audited as `refused`; and the skill document and release notes tell existing users that merge and delete are done in the app
**And** a test asserts that no catalog entry reaches the merge or delete services, so the commands cannot return under another name

**Given** `remove-relation` _(amended 2026-10-03, Assistant PRD FR-10)_
**When** it enters the catalog
**Then** it is a **write** command that requires `ended_on` and only ends the relation (`endRelation`); a call without `ended_on` is refused with `INVALID_INPUT` and a message that deleting a relation is done in the app; no agent surface reaches `deleteRelation` (test)

**Given** `MCP_TOOL_CATEGORIES` in `src/mcp/audit.ts`
**When** the catalog lands
**Then** the map is deleted, category comes from the catalog, and the `?? 'read'` fallbacks (`audit.ts:141`, `collectSkillCatalog.ts:100`) are removed — an unknown name throws

**Given** SKILL.md and the MCP `serverInfo`
**When** they are produced
**Then** SKILL.md's tool table comes from the catalog (`skillSync.test.ts` passes), and `serverInfo.version` is stamped from package.json instead of the hard-coded `'0.1.0'` (`server.ts:165`)

**Given** a tool without a catalog entry, or an entry no plugin registers
**When** `npm run test:mcp` runs
**Then** a drift test fails naming the orphan

_Covers: FR-AG6 (catalog), NFR-AG7 (partial). Review: A36, E33, E68._

### Story 69.4: Enforce consent and audit identically on every agent surface

As a user who has granted an AI agent limited access,
I want the same master switch, permission categories and audit trail to apply no matter how the agent reaches PersonalFLOW,
So that installing the command-line tool can never become a way around the permissions I set.

**Acceptance Criteria:**

**Given** a catalog command dispatched from any surface
**When** it runs
**Then** it passes one wrapper (`src/mcp/catalog/dispatch.ts`) that checks, in order, the master gate `mcp_enabled`, access (read consent for read commands; the command's write level for write commands, FR-AG33 _(Amended 2026-10-03, decision 2.)_) and the AD-2 writer-lock rule, then runs the handler; a write command at `off` is refused with `CONSENT_REQUIRED` naming the command
**And** audit wraps **every** stage: a refusal at any check is audited with `status: 'refused'` and its code; for write commands an **intent** entry is persisted before the handler runs (if that fails the command is refused with `AUDIT_UNAVAILABLE` and nothing changes), and the **outcome** is recorded after it — an outcome-write failure leaves the intent entry with `status: 'unknown'`; reads are audited once after the handler
**And** `tests/unit/mcp/audit.test.ts` cases that pin fail-open audit (`:212`, `:227`) are inverted for write commands in the same PR

**Given** ADR-013's 2026-07-17 amendment (per-category consent)
**When** this story lands
**Then** ADR-013 records, in the same PR, that write consent is a per-command level (off / propose / direct), that the delete category is gone, and that merge and delete are not on the Agent Surface, citing the Assistant PRD FR-10 and decisions 1–2 of epics-assistant-proposals.md _(Amended 2026-10-03, decision 2.)_

**Given** category consent
**When** a command of any category is dispatched
**Then** consent is read **per call for every category, including read** (`ToolGate.check`), and an unreadable category setting returns `CONSENT_UNAVAILABLE` instead of falling back to defaults (`consent.ts:103-120`)

**Given** the MCP server
**When** it registers tools
**Then** every catalog tool is registered regardless of consent (enforcement is at call time), and `notifications/tools/list_changed` is sent when any agent setting changes, so granting write later needs no agent restart

**Given** `mcp_enabled` is false at MCP server start
**When** the server starts
**Then** it stays up and returns `AGENT_ACCESS_DISABLED` per call instead of `process.exit(1)` (`server.ts:150-155`), re-reading the setting at least every 5 seconds and emitting `list_changed` when it turns on; an unreadable setting returns `CONSENT_UNAVAILABLE` per call

**Given** `pflow status` and `pflow --version`
**When** they run
**Then** they are **ungated diagnostics** outside the catalog: they report version, mode, `mcp_enabled`, read consent and the write levels without reading contact data

**Given** the five existing `pflow` commands
**When** they run after this story
**Then** they pass the wrapper, so they honour `mcp_enabled` (seeded `false`), consent, audit and the writer lock — a **breaking change for existing `pflow` users**: each refusal message names "Settings → AI Agents → Enable agent access", and the release notes say so. The JSON envelope shape is unchanged; refusals use new `ErrorCode` members (`AGENT_ACCESS_DISABLED`, `CONSENT_REQUIRED`, `CONSENT_UNAVAILABLE`, `WRITER_LOCKED`, `APP_REQUIRED`, `AUDIT_UNAVAILABLE`) with documented exit codes

**Given** agent events that `AuditEventType` (closed, `AuditLogService.ts:20-26`) cannot name
**When** they are recorded
**Then** they use `event_type: 'data_access'` with `metadata_json.action` (`agent_command`, `agent_client_first_seen`, `agent_undo`, `agent_handoff`, `agent_session`) — no union change; consent decisions keep `consent_change`

**Given** the codebase
**When** the architecture tests run
**Then** a static sweep over **all of `src/**`\*\* proves no module outside the wrapper invokes a catalog handler binding

_Covers: FR-AG28, FR-AG33, NFR-AG2, NFR-AG8, security gate G1. Review: A6, A9, A10, A11, A17, A34, E5, E6, E7, E8, E9, E10, E27, E28, E34, E37._

### Story 69.5: Write access is off until the user turns it on

As a PersonalFLOW user,
I want agents to be read-only unless I chose otherwise,
So that enabling an AI agent never lets it edit, merge or link contacts without my deliberate choice.

**Acceptance Criteria:**

**Given** a fresh install
**When** defaults are seeded
**Then** no write level is stored, so every write command takes the code default `off` (FR-AG33) _(Amended 2026-10-03, decision 2.)_

**Given** an existing install at upgrade, guarded by a one-shot seal setting `mcp.writeDefault.v1`
**When** the app first starts on the new version
**Then** if `mcp_enabled` is stored `true` (the user had deliberately enabled agents), each command that was write-category stores level `direct` when `mcp_allow_write` was `true`, and `remove-relation` (formerly delete-category) stores `direct` when `mcp_allow_delete` was `true`; every other command stores nothing and takes the default `off`; otherwise nothing is stored — the seeded `true` nobody chose is not preserved _(Amended 2026-10-03, decision 2.)_
**And** `mcp_allow_write` and `mcp_allow_delete` are no longer read after the upgrade (a test pins that no consent path reads them)
**And** the seal is written after the decision, so later launches (including a fresh install's second launch) never re-run it
**And** the decision is recorded as one `consent_change` audit entry stating which branch applied; no `source` field is added to settings

**Given** the generated SKILL.md
**When** it is regenerated
**Then** its access-levels table states that write commands default to **off** and explains the three write levels

_Covers: FR-AG29, FR-AG33. Review: A8, E25, E26._

### Story 69.6: Use every PersonalFLOW agent command from the terminal

As a user working with a command-line agent such as Claude Code or Codex,
I want `pflow` to offer every command the MCP server offers,
So that CLI-based agents can do everything MCP-based agents can, with the same protections.

**Acceptance Criteria:**

**Given** the catalog (69.3) and the wrapper (69.4)
**When** `pflow <command>` runs for any of the 17 catalog commands (13 of them new to the CLI; recounted 2026-10-03 — 19 tools on dev minus `merge-contacts` and `delete-contact`)
**Then** arguments come from `--flag value` pairs coerced to the schema's type (numbers, booleans incl. bare `--confirm`, enums), from a positional id for single-id commands (`pflow get-contact <id>` ≡ `--id <id>`), or from `--data '{…}'`; arrays and objects require `--data`
**And** stdin is read only when `--data -` is given, so a spawner that leaves stdin open never hangs the CLI, on any OS
**And** invalid input returns `VALIDATION_ERROR` naming the field; nothing but the envelope reaches stdout

**Given** the legacy commands `create-contact`, `search`, `network`, `add-note`
**When** they are invoked
**Then** they run as **legacy adapters** — each maps its input onto the catalog command (`add-contact`, `search-graph`, `get-network`, `add-note`) and maps the result back to today's response shape — with golden tests captured from the current implementation before the change; `add-note` accepts `entity_id` as an alias of `contact_id`
**And** each adapter prints a one-line deprecation notice to **stderr**, and is removed one release later

**Given** `pflow --help` and `pflow help <command>`
**When** they run
**Then** they are generated from the catalog and list every entry with its access category

**Given** `pflow tools`
**When** it runs
**Then** it prints `{ instructions, enabled, tools[] }` — `enabled` from `mcp_enabled` (via the ungated status path), each tool with `name`, `title`, `description`, JSON-schema `inputSchema`, `annotations`, `category` — and exits 0 without reading contact data

**Given** the MCP server, `pflow --help`, `pflow tools` and SKILL.md
**When** CI runs
**Then** one drift test compares all four against the catalog

_Covers: FR-AG6 (CLI side), FR-AG7, NFR-AG7, NFR-AG13, security gate G13. Review: A3, A4, E29, E30, E31._

### Story 69.7: Install and refresh the agent skill from `pflow`

As a user setting up an AI agent,
I want `pflow skill` to print or install the PersonalFLOW skill, and the skill to tell the agent when to refresh itself,
So that my agent always knows the current commands without me re-reading documentation after each update.

**Acceptance Criteria:**

**Given** `pflow skill`
**When** it runs
**Then** SKILL.md goes to stdout, byte-identical to the MCP server's `--print-skill`, without opening the database

**Given** `pflow skill --install <dir>`
**When** it runs
**Then** `<dir>/use-personalflow/SKILL.md` is written via `installSkill`, the path is printed, and a missing or flag-like `<dir>` is rejected
**And** the MCP server's `--install-skill` / `--print-skill` keep working for one release

**Given** `SKILL.template.md` (the hand-maintained source)
**When** this story lands
**Then** it gains a **"Keeping this skill up to date"** section: compare `pflow --version` (or the MCP `serverInfo.version`) with `metadata.version` only after an unknown-command/option error or a user-reported upgrade, then rewrite the file from `pflow skill`
**And** the generated SKILL.md shows each command's `pflow` form beside its MCP tool name

**Given** `pflow --version`
**When** it runs
**Then** it prints the package.json version stamped into the skill frontmatter, asserted by test

_Covers: FR-AG8. Review: A36._

### Story 69.8: Install the `pflow` command from PersonalFLOW

As a user who is not comfortable editing PATH or config files,
I want PersonalFLOW to install and remove the `pflow` command for me,
So that my agent can call PersonalFLOW from the terminal after one click.

**Acceptance Criteria:**

**Given** the packaged app
**When** it is built
**Then** the CLI entry is compiled into the bundle (into `dist-mcp/`, or `dist-cli/` added to `files` and `asarUnpack` in `electron-builder.config.cjs`), and `tests/unit/electron/mcpPackaging.test.ts` asserts it; today only `dist-mcp` is packaged

**Given** the CLI running under `ELECTRON_RUN_AS_NODE` (no Electron `app` API)
**When** it needs the user-data directory and database path
**Then** it derives them with the same productName and dev-suffix rules as the app's `appSetup`, and a test pins that both resolve the same paths; unresolvable paths fail loudly — never a fallback to `~/.personalflow/data`

**Given** macOS
**When** `CliInstallService.install()` runs
**Then** it refuses with a reason when the app runs translocated or from a disk image; otherwise it symlinks `pflow` to a launcher inside the signed bundle, into `/usr/local/bin` via `osascript … with administrator privileges` (creating the directory inside the same authorised step), or into `~/.local/bin` (created 0755 if missing) when authorisation is declined, with a PATH hint when needed

**Given** Linux
**When** install runs
**Then** an AppImage build reports `print_only` (its mount path changes every run); other builds use `pkexec` for `/usr/local/bin` or `~/.local/bin`

**Given** Windows
**When** install runs
**Then** a `pflow.cmd` shim in the bundle's CLI directory is added to the user PATH; a test round-trips `--data '{"name":"Jane \"J\" Doe"}'` through the shim unchanged; the panel says terminals opened before the install must be reopened

**Given** any install
**When** it completes
**Then** the service runs `pflow --version` through the installed path and compares it to the app version (mismatch → `not_installed` with reason), and writes the installed absolute path to `${userData}/agent-cli.json` (0600), which 73.3's bridge reads

**Given** remove ("Disconnect")
**When** it runs
**Then** it removes a `pflow` symlink that points into any PersonalFLOW bundle path, including a dangling one left by a moved or renamed app, never a foreign file, and deletes `agent-cli.json`

**Given** a runtime App Sandbox
**When** install is requested
**Then** it returns `sandboxed` and status is `print_only` (NFR-AG12)

**Given** the renderer
**When** it needs CLI status or install/remove
**Then** it uses a new `agents:*` handler family (`agents:cliStatus`, `agents:cliInstall`, `agents:cliRemove`) registered with the handler factory, through a typed client in `src/renderer/src/ipc/` with camelCase payloads

_Covers: FR-AG9, NFR-AG12. Review: A2, A29, A30, E3, E65, E66, E67._

### Story 69.9: Manage AI agent access from one Settings panel

As a user deciding whether to let AI agents use my network,
I want a clear AI Agents settings panel that explains what agents can see, lets me turn access on and off, and installs the CLI,
So that I can connect an agent confidently without knowing what MCP is.

**Acceptance Criteria:**

**Given** Settings
**When** the user opens it
**Then** an **AI Agents** panel replaces `MCPSettingsSection` in `IntegrationsPanel.tsx`; "MCP" appears only inside technical snippets (UX-DR2)

**Given** the panel
**When** it renders
**Then** it shows the master switch **Enable agent access** (bound to `mcp_enabled`) with the sentence "PersonalFLOW sends nothing itself. Whatever an agent reads is sent to that agent's AI provider." and the trusted-agents security note; a **CLI** section (status pill `Ready` / `Not installed` / `Print only`, **Set up** / **Disconnect**, verified path); an **Agents** list (Claude Code, Claude Desktop / Cowork, Cursor, Codex, Other) each with **Connect**; a **Read** toggle, and a **Write** control applying to all write commands, offering per command only the levels FR-AG33 allows — in this epic **Off**, **Ask me first** for `propose-contact`, and a grandfathered **Write directly** labelled "kept from before"; later epics add **Ask me first** for other commands (77, 78) and **Write directly** (79) — with **Adjust per command** listing each write command and its level, write **Off** by default (69.5) _(Amended 2026-10-03, decision 2.)_
**And** status is never colour-only, and every pill has a dark-mode variant (UX-DR6, UX-DR9)
**And** a test pins the en and fr strings of the data-flow sentence

**Given** access is off
**When** the user switches it on
**Then** a consent dialog with `DialogDescription` shows what agents can read, what they cannot, and a "You can" section (turn off any time, see every action in the audit log, export your data) (UX-DR3), plus **"What does my assistant see?"** with a sample `find-contacts` call and the exact JSON shape, built from the catalog (FR-AG22, FR68)

**Given** the user confirms
**When** `kg:settings:update` writes `mcp_enabled`
**Then** the handler returns `{ setting, auditEntryId }`; the success message names that audit entry and links to it (UX-DR4); if the audit write fails, the change is still saved but the panel says the audit entry could not be recorded instead of claiming one (today the audit is best-effort and not returned, `settingsHandlers.ts:139-165`)
**And** the bulk settings path audits `mcp_*` keys the same way (it skips them today)

**Given** access is on
**When** the user switches it off
**Then** the change is audited and the panel says agents lose access on their next command

**Given** every new string
**When** the panel renders in en and fr
**Then** all text uses `useTranslation()` keys with parity, icon-only buttons have `aria-label`, keys are stable ids, and `check:components` reports no new violation (NFR-AG9, UX-DR10)

_Covers: FR-AG20, FR-AG22, FR-AG33, FR37 (master switch), FR68, UX-DR2/3/4/6/9/10. Agents list shows **Connect** only; Active badges and Activity arrive in Epic 71. Review: A15, A27, E35._

### Story 69.10: Connect a specific AI agent step by step

As a user of Claude Code, Claude Desktop / Cowork, Cursor or Codex,
I want a guided connect flow written for my agent,
So that I can finish setup without searching for which file to edit or which command to run.

**Acceptance Criteria:**

**Given** the Agents list
**When** the user clicks **Connect** on an agent
**Then** a dialog with `DialogDescription` opens with that agent's steps, generated from `resolveMcpLaunchConfig()` and the CLI status

**Given** Claude Code
**When** its flow renders
**Then** the steps are: install the CLI (inline Set up, skipped when `Ready`), run `pflow skill --install ~/.claude/skills` (copy button), and a "Try it" prompt

**Given** Claude Desktop / Cowork
**When** its flow renders
**Then** it shows the copyable `mcp.json` entry from `mcpLaunchConfig` and the skill upload steps using `pflow skill` output saved to a file the user picks

**Given** Cursor or Codex
**When** its flow renders
**Then** it shows that agent's MCP config snippet (Cursor `~/.cursor/mcp.json`, Codex `~/.codex/config.toml`) from the same launch config, plus the skill install command

**Given** **Other**
**When** its flow renders
**Then** it shows the raw command, args and env from the launch config and `pflow skill` usage

**Given** any flow
**When** it reaches its last step
**Then** it offers "Try it: _Show me my PersonalFLOW contacts at Acme_" with a copy button, and every copy control shows a 2-second "Copied" state announced through `aria-live` (UX-DR8)

**Given** agent access is off
**When** the user opens any flow
**Then** the first step is turning access on, reusing 69.9's consent dialog

_Covers: FR-AG21, UX-DR8._

## Epic 70: Agents Keep Working While PersonalFLOW Is Open

After Epic 69, headless agent processes are read-only guests (69.1), so agent writes need the running app. **Fresh-install consequence (FR-AG33, amended 2026-10-03):** until Epics 77–79 add proposal paths and session undo, the only write a new user can enable is `propose-contact`; installs whose write level was grandfathered `direct` (Story 69.5) also get direct writes through the app. The full write story completes with Epics 77–79. This epic routes CLI and MCP commands through a token-authenticated local connection to the running app — the one process allowed to write — and executes them through the same enforcement wrapper (69.4) and services as the UI. With the app closed, agents can still read but not write. Turning agent access off takes effect on the next command.

**Story order rationale:** the connection (70.1) and an app-side service container (70.2) come before any command uses them (70.3, 70.5). `pflow` moves first (70.3) because it has no other write path after 69.1; MCP follows (70.5).

### Story 70.1: PersonalFLOW listens for agents on a private local connection

As a user running PersonalFLOW with agent access enabled,
I want the app to accept agent commands over a private connection only my user account can open,
So that agents can work with the running app without opening a network port or the database file.

**Acceptance Criteria:**

**Given** ADR-013
**When** this story lands
**Then** ADR-013 is amended with the transport options table — (A) headless side-process with direct SQLite, rejected; (B) Unix socket / named pipe to the running app, chosen; (C) MCP embedded in Electron main, rejected; (D) localhost HTTP with token, rejected — each with its reason; adds the socket as the External Agent Surface's second port; records that identity is client-asserted (71.1) and that the token is the boundary against other OS users only; supersedes implementation-plan §1; and reconciles its `Proposed` status with architecture.md AD-18 `ADOPTED`

**Given** the existing `src/electron/main/ExtensionIntentSocketServer.ts` (stale-socket unlink, framing, chmod)
**When** the agent listener is built
**Then** the shared socket mechanics are extracted into one module both servers use — no second hand-written listener

**Given** macOS or Linux
**When** the listener starts
**Then** it binds inside a `0700` directory `${userData}/agent/` (so the socket is never connectable by other users, even before any chmod), as `agent.sock`; when that path would exceed `sun_path` (104 bytes), it binds in a short `0700` directory under `os.tmpdir()` keyed by a hash of userData and records the path in `${userData}/agent/socket-path` (0600)
**And** a pre-existing socket is removed only if `connect()` to it fails with `ECONNREFUSED`; the listener starts only after `app.requestSingleInstanceLock()` succeeds, so a losing second instance never unlinks the live socket
**And** the per-launch token is written to `${userData}/agent/token` (0600) **before** `listen`, and both are removed on quit

**Given** Windows
**When** the listener starts
**Then** it listens on `\\.\pipe\personalflow-agent-<hash of userData>` with `readableAll` and `writableAll` false; the default DACL is accepted and the token is the access boundary (Node cannot set a pipe DACL without a native addon), recorded in the ADR amendment; a test from a second user account cannot complete the handshake

**Given** a client connects
**When** its first message is not `{ token, protocol, appVersion }` with a token matching under `crypto.timingSafeEqual`
**Then** the connection is closed before any command is read and no service is touched (security gate G14); a protocol mismatch returns `PROTOCOL_MISMATCH` with the app's protocol and version
**And** clients re-read the token on every new connection, and an authentication failure is reported as `AUTH_FAILED` — never treated as "app not running"

**Given** an authenticated connection
**When** it sends `status`
**Then** the app replies through the ungated diagnostic (69.4), and no TCP listener exists for agents (test)

_Covers: FR-AG3, FR-AG32 (handshake), NFR-AG5, ADR-013 amendment. Review: A12, A13, E48, E49, E50, E51, E52._

### Story 70.2: Agent commands run on the app's own services

As a user,
I want commands my agent sends to the open app to go through the same services the app uses,
So that agent changes follow the same rules, validations and history as my own edits.

**Acceptance Criteria:**

**Given** catalog handlers bound to `ServiceContainer` (`src/mcp/types.ts:27-41`, which carries `db`, `repositoryManager`, `transactionManager`)
**When** this story lands
**Then** the container handlers receive is narrowed to service ports only (AD-18), the `crm-summary` raw SQL over `db.db` moves behind a service method, and `headlessInit.toServiceContainer` no longer builds repositories for handlers

**Given** the Electron main process
**When** the agent listener (70.1) needs to dispatch
**Then** it obtains the same narrowed container from `ElectronAdapter`, constructed in `src/core/composition/` (an `AgentSocketAdapter` beside `McpAdapter`), and `composition-root-gate.test.ts` admits it and asserts handlers cannot reach `IDatabaseAccess` or repositories

**Given** the same catalog command
**When** it runs headlessly and in the app on the same fixture
**Then** it returns the same structured result (parity test per catalog read command)

_Covers: AD-18 / ADR-013 boundary, Additional Requirements (composition root). Review: A14._

### Story 70.3: `pflow` talks to the running app, so writes work while it is open

As a user with PersonalFLOW open,
I want my agent's `pflow` commands to run inside the app,
So that adding a note or linking contacts works while I'm using PersonalFLOW.

**Acceptance Criteria:**

**Given** the app is running with agent access on and `add-note` at write level `direct` — reachable today only as a level grandfathered by Story 69.5 (FR-AG33: Write directly cannot be newly selected before Epic 79), so the test seeds that grandfathered level as its fixture
**When** an agent runs `pflow add-note <id> --content "…"`
**Then** the command is sent over the connection, executed in Electron main through the 69.4 wrapper, succeeds, and returns the unchanged JSON envelope with `mode: "connected"`
**And** `broadcastKgChange` fires so an open contact page shows the new note

**Given** a fresh install with agent access on and `propose-contact` at `propose` (the one write a new user can enable before Epics 77–79)
**When** an agent runs `pflow propose-contact …` with the app open
**Then** it executes in the app and the suggestion appears in the open Suggestions Inbox without a manual refresh — the user-visible write this epic delivers to new installs

**Given** a write command
**When** the client sends it
**Then** it carries a client-generated idempotency key; the app remembers keys for 10 minutes and returns the stored result for a replay instead of executing twice, so a retry after a lost reply never duplicates a note, contact or relation

**Given** the CLI entry point
**When** it starts
**Then** the socket path loads a **thin client** that imports no services, repositories or `headlessInit` (static import-graph test); the headless path is imported lazily

**Given** transport selection, evaluated per command
**When** the client chooses a path
**Then** it uses the app when the socket answers; it uses headless **only** when the socket file is absent or `connect()` fails with `ECONNREFUSED`; `AUTH_FAILED`, `PROTOCOL_MISMATCH` and `AGENT_BUSY` are returned as errors, never as a fallback
**And** `--standalone` while the socket answers returns `APP_RUNNING` ("PersonalFLOW is open — run without --standalone"), so a running app's consent and limits cannot be bypassed

**Given** the AI Agents panel
**When** the user turns on **Require PersonalFLOW to be running** (default off)
**Then** every headless command, reads included, returns `APP_REQUIRED`, and the change is audited

**Given** the retired connected-mode stub
**When** this story lands
**Then** `src/cli/lib/http-client.ts` is deleted and `mode-detect.ts` no longer probes `:8080/api/linkedin/health`

**Given** a seeded 10k-contact fixture added under `tests/performance/` (none exists today)
**When** the latency benchmark runs on the CI macOS runner via an Electron launch harness (the same launch path the e2e suite uses)
**Then** `pflow status` completes in ≤ 300 ms p95 as a whole process, and a catalog read adds ≤ 50 ms p95 of transport + dispatch overhead over the in-process call (NFR-AG1, NFR-I6)

_Covers: FR-AG1, FR-AG2 (selection rules + require-running), FR-AG23 (toggle), FR-AG32 (per-command probe), NFR-AG1, NFR-AG3, NFR-I6. Review: A22, A35, E16, E45._

### Story 70.4: Agent bursts never freeze the app

As a user working in PersonalFLOW while an agent runs a batch of commands,
I want the app to stay responsive,
So that an agent reading 60 contacts in a row does not make the UI stutter.

**Acceptance Criteria:**

**Given** the in-app dispatcher
**When** commands arrive on one connection
**Then** they execute one at a time for that connection, in order, yielding to the event loop between commands

**Given** the global queue bound (32 pending commands, one constant)
**When** it is reached
**Then** further commands return `AGENT_BUSY` with a retry hint and are not queued; refusals are audited at most once per agent per 10-second window

**Given** catalog commands whose main-thread time exceeds 100 ms on the 10k fixture (expected: `find-duplicates`, `crm-summary`, deep `find-path`)
**When** they are dispatched in the app
**Then** they are marked `heavy` in the catalog and run off the main thread on a read-only connection (an Electron `utilityProcess`, per AD-14's isolation pattern; readers do not violate AD-2), one at a time

**Given** the 10k fixture
**When** a scripted client sends 60 mixed read commands, including heavy ones, as fast as possible
**Then** main-process event-loop lag (`perf_hooks.monitorEventLoopDelay`) stays ≤ 50 ms p95 and every command completes

**Given** a client disconnects mid-burst
**When** commands for it are still queued
**Then** they are dropped without executing; a command already executing completes

_Covers: FR-AG31. Review: A35, E53._

### Story 70.5: Claude Desktop, Cursor and other MCP agents use the running app too

As a user of an MCP-based agent,
I want it to work through the running app just like `pflow` does,
So that MCP agents can also make changes while PersonalFLOW is open, under one set of permissions and one audit trail.

**Acceptance Criteria:**

**Given** the MCP server and the app is running
**When** it handles a `tools/call`
**Then** it forwards the call over the connection (70.1 handshake, idempotency key for writes) and returns the app's result; it does not open the database for that call

**Given** the MCP server started while the app was closed
**When** the user opens PersonalFLOW
**Then** the next `tools/call` reaches the app (per-command probe), so write tools succeed without restarting the agent — tools were registered regardless of consent (69.4)

**Given** the MCP server was spawned from a binary older than the running app
**When** the handshake returns `PROTOCOL_MISMATCH`
**Then** the server returns the error once with "restart your AI assistant to update PersonalFLOW's connection" and exits non-zero so the host respawns it from the new binary

**Given** existing `mcp.json` entries that point at `dist-mcp/mcp/server.js`
**When** the agent launches the server after upgrade
**Then** they keep working (NFR-AG13)

**Given** the MCP process
**When** it runs in either mode
**Then** nothing but JSON-RPC reaches stdout (NFR-AG11), asserted by the existing guard test

**Given** one agent session mixing MCP and `pflow` calls
**When** both go through the app
**Then** they share the dispatcher, consent evaluation and audit path — one integration test inspects one audit stream for both

_Covers: FR-AG4, FR60 (primary), NFR-AG11, NFR-AG13. Review: E47._

### Story 70.6: Turning access off, quitting or updating is handled cleanly

As a user who switches agent access off or quits or updates PersonalFLOW mid-session,
I want agents to stop or wait cleanly with a clear reason,
So that turning access off really cuts access, and an update never looks like a crash or a permission refusal.

**Acceptance Criteria:**

**Given** connected clients (`pflow` or MCP-over-socket) and the user turns agent access off
**When** the setting changes
**Then** the app pushes an `access_changed` message on every open connection; the next command returns `AGENT_ACCESS_DISABLED`; a command already executing completes; MCP-over-socket servers send `notifications/tools/list_changed` within 5 seconds (security gate G6)

**Given** an MCP server running headlessly because it started before the app
**When** the user turns agent access off in the app
**Then** within 5 seconds it has re-read `mcp_enabled` (69.4 polling), sent `list_changed`, and returns `AGENT_ACCESS_DISABLED` per call without closing stdio (G6, headless case)

**Given** the app is about to quit or install an update
**When** `before-quit` fires
**Then** it calls `preventDefault`, sends connected clients a `shutdown` notice with `reason: 'update' | 'quit'` (update when `autoInstallOnAppQuit` or `quitAndInstall` is in progress), writes the reason to `${userData}/agent/shutdown.json` (0600) with a 2-minute expiry, then quits

**Given** the reason is `update`
**When** a command arrives or the connection drops mid-call
**Then** the client returns `APP_RESTARTING`; during startup after the update the app refreshes the expiry until the listener is up, so a slow migration never turns a write into `APP_REQUIRED`

**Given** the reason is `quit`, the file is missing (crash, SIGKILL), or it has expired
**When** a command arrives with no socket
**Then** 70.3's selection rules apply (reads headless, writes `APP_REQUIRED`)

**Given** the app is back after an update
**When** the agent retries a command
**Then** it succeeds without restarting the agent (or, for an MCP server from the old binary, after the 70.5 respawn), and `shutdown.json` is deleted at startup

_Covers: FR-AG5, FR-AG32 (APP_RESTARTING). Review: A11, E11, E46, E47, E70._

## Epic 71: See Which Agent Did What, and Undo It

Each agent is identified (Claude Code, Cursor, Codex, …), asks for approval the first time it connects, and can be revoked individually — whether or not the app is open. An **Activity** feed shows humanised entries filterable by agent and access category, with click-through and **Undo** on reversible writes. Each agent shows an Active / Connect badge with last-seen time; rate limits and session ceilings stop runaway agents.

**Dependency note (verified 2026-10-02):** Story 62.5 (Revoke UI, `IntegrationConsentRow`) is on `dev` as `650afb3d2`, although `sprint-status.yaml` still lists `62-5` as `ready-for-dev`.

**Session model (review A21 / E12):** one `pflow` call is one process and one connection, so a connection cannot be the unit of approval, limits or audit. An **agent session** is held app-side, keyed by `(agentId, sessionMarker)` — the parent agent process id for `pflow`, the MCP server process for MCP — with a 30-minute idle and 8-hour total lifetime. "Approve once", Deny-for-this-session, rate limits, ceilings and `session_id` in audit all use the agent session.

### Story 71.1: PersonalFLOW knows which agent is calling

As a user with several AI agents installed,
I want PersonalFLOW to recognise which agent sent each command and how sure it is,
So that permissions and the activity log can name the agent instead of "an AI agent".

**Acceptance Criteria:**

**Given** a `pflow` invocation
**When** the thin client resolves the caller
**Then** it sends the parent-process chain (pids and executable paths, read without spawning `ps` per call where the platform allows) and any environment markers (`CLAUDECODE` / `CLAUDE_CODE`, `CURSOR_AGENT` / `CURSOR_TRACE_ID`, `CODEX_SANDBOX` / `CODEX_THREAD_ID`, `OPENCLAW_*`, `ANTIGRAVITY_AGENT`, `AI_AGENT`) in the handshake; the **app** resolves identity
**And** the app maps the chain to a known bundle or executable (Claude Code, Claude Desktop, Cursor, Codex), verifies the bundle's code signature **asynchronously** and caches the result per executable path and per parent pid, so signature checks never sit on a command's critical path; until verified, identity is treated as `env`

**Given** the resolution
**When** it completes
**Then** it yields `{ agentId, displayName, identitySource }` with `agentId` from the closed union `claude-code | claude-desktop | cursor | codex | openclaw | antigravity | terminal | unknown` and `identitySource` `process` (verified signed bundle) > `clientInfo` > `env`; Hermes is not identified (no local bundle) and resolves to `unknown`

**Given** an MCP session
**When** the client sends `initialize`
**Then** `clientInfo.name` maps to the same union with `identitySource: 'clientInfo'`, upgraded to `process` only when the MCP server's parent chain verifies

**Given** a sandboxed runtime
**When** identity is resolved
**Then** the process chain is not collected; only `clientInfo` / `env`

**Given** the 70.3 latency benchmark
**When** it runs with identity resolution enabled
**Then** NFR-AG1 still holds

**Given** the AI Agents panel
**When** identity is shown
**Then** the copy states that agent names are attribution, not proof of identity; the ADR-013 amendment (70.1) records that identity is client-asserted and that peer-credential verification is a follow-up

_Covers: FR-AG10. Review: A25._

### Story 71.2: Every agent action is recorded with who, what and the outcome

As a user who wants to know what my agents did,
I want each agent command recorded with the agent, the session, the command, the outcome and the records it touched — but never my contact data,
So that I can answer "what did Claude look at?" without the audit log becoming a second copy of my contacts.

**Acceptance Criteria:**

**Given** any catalog command through the 69.4 wrapper, in the app or spooled (69.2)
**When** it is audited
**Then** the entry is `event_type: 'data_access'`, `integration: 'agent'`, with `metadata_json` holding `action: 'agent_command'`, `agent_id`, `agent_display_name`, `identity_source`, `session_id` (the agent session), `command`, `access_category`, `status` (`ok | refused | error | unknown`), `refusal_code`, `duration_ms`, `target_entity_ids` and `result_count` (from 69.3's structured result), `params_hash`, `redactions_applied` (0 until Epic 72) and `can_undo`
**And** spool lines use the same `entry` shape under `v: 1`; headless processes mint an agent-session id per process and marker

**Given** `params_hash`
**When** it is computed
**Then** it is an HMAC-SHA-256 over canonical params with a per-install key held in secure storage and never exported, so an exported audit log cannot be dictionary-matched against contact names

**Given** an agent session
**When** it opens and when it ends (idle or lifetime expiry)
**Then** one `agent_session` entry is written for each — not per connection

**Given** every catalog command
**When** the audit-privacy test runs with sentinel values in every string parameter
**Then** no audit entry contains a sentinel (NFR-AG4, extends `tests/unit/mcp/audit.test.ts`)

**Given** existing entries with `integration: 'mcp'`
**When** the Activity feed reads them
**Then** only `event_type: 'data_access'` entries are shown, as `agent_id: 'unknown'`; the user's own `consent_change` entries for `mcp_*` settings are not shown as agent actions

_Covers: FR-AG15, NFR-AG4, security gate G7. Review: A21, A28, E12, E36, E62, E68, E69._

### Story 71.3: Approve each agent the first time it connects

As a user,
I want to be asked the first time a new agent tries to use PersonalFLOW, and to choose once, always, or never,
So that no agent gets standing access to my network without my say.

**Acceptance Criteria:**

**Given** agent access is on and an agent with no `agent_<agentId>` consent sends its first command to the running app
**When** the command arrives
**Then** the app shows "{agent} wants to use PersonalFLOW" (with `DialogDescription`), focusing or showing the main window if it is hidden, with **Approve for this session**, **Approve always for {agent}** and **Never**
**And** **Approve always** is offered only when `identitySource` is `process`, and never for `terminal` or `unknown`; otherwise a line explains why

**Given** a pending approval
**When** 60 seconds pass without an answer
**Then** the waiting command returns `CONSENT_REQUIRED` with reason `approval_pending`, a later answer still records the decision for the next command, and waiting commands do not count against the 70.4 global queue bound

**Given** the user answers
**When** the decision is applied
**Then** the master gate and the agent's consent are re-evaluated before the waiting command runs, so turning access off during the prompt wins

**Given** **Approve always**
**When** chosen
**Then** a `Consent` entity is written through the existing `privacyHandlers` path with `integration_type: 'agent_<agentId>'`, `source: 'user_granted'`, and an `agent_client_first_seen` action entry is audited
**And** in the same PR: `agent_<agentId>` types (excluding `terminal` and `unknown`) are added to ConsentService's `IntegrationType`, its `DEFAULT_SCOPES` record (`ConsentService.ts:165`), the integration manifest (`IntegrationManifest.ts`), the renderer `useConsent.ts` union and the IPC Zod enum (`featureSchemas.ts:80`); `getAllConsents` excludes agent types from the Privacy panel's integration list (they appear in AI Agents); and `tests/unit/architecture/consent-single-writer.test.ts` literal caller sets are updated deliberately

**Given** **Approve for this session**
**When** chosen
**Then** consent lasts for the current agent session only (in memory) and is audited

**Given** **Never**
**When** chosen
**Then** a revoked `agent_<agentId>` consent is recorded, so the agent is refused with `CONSENT_REQUIRED` from now on — with the app open or closed — until the user allows it in Settings

**Given** several prompts within 500 ms
**When** they arrive
**Then** they are batched into one dialog with one choice per agent

**Given** the app is not running
**When** an agent with no consent record sends a read
**Then** it is served headlessly and the spooled entry is flagged `unapproved_agent: true`; on next launch the app asks about that agent offering **Approve always** (only if the spooled identity was `process`) and **Never** — "this session" is not offered for an absent agent

**Given** the consent read fails
**When** a command arrives
**Then** it is refused with `CONSENT_UNAVAILABLE`, distinct from `CONSENT_REQUIRED` (NFR-AG8)

**Given** an approved agent _(amended 2026-10-03, decision 2)_
**When** its write commands are evaluated
**Then** its own level overrides (FR-AG33) apply where set and the global levels apply elsewhere; a session-only approval has no overrides; overrides are stored on the agent's `Consent` record, so revoking the agent (71.4) also stops them

_Covers: FR-AG11, FR-AG33, FR37 (per-agent), security gate G10. Review: A16, A22, A23, E14, E15, E18, E20._

### Story 71.4: Revoke a single agent without breaking the others

As a user who no longer trusts one agent,
I want to revoke just that agent,
So that it loses access on its very next command — app open or closed — while my other agents keep working.

**Acceptance Criteria:**

**Given** the Agents list
**When** an agent has an `agent_<id>` consent
**Then** its row shows the state through `IntegrationConsentRow` (Revoke when granted; Allow when revoked or absent)

**Given** the user revokes an agent
**When** that agent's next command arrives in the app **or** is evaluated headlessly
**Then** it is refused with `CONSENT_REQUIRED`; the headless path reads the agent's `Consent` record (read-only) per command, so revocation holds while the app is closed
**And** the agent's tooling (`mcp.json` entry, skill, `pflow` launcher) is untouched

**Given** two approved agents
**When** one is revoked
**Then** the other keeps working (test)

**Given** a revoked agent row
**When** the user clicks **Allow**
**Then** for `agent_*` rows this clears the revocation only — it does **not** grant standing consent; the next command from that agent goes through 71.3's prompt, which enforces the `process`-identity rule for "Approve always" (unlike `IntegrationConsentRow`'s direct `grantConsent` for other integrations, `IntegrationConsentRow.tsx:288-303`)

**Given** an approved agent's row _(amended 2026-10-03, decision 2)_
**When** the user opens it
**Then** it shows the same **Write** control as 69.9 scoped to that agent, each value marked "default" or "this agent", with **Use default** to clear an override; a change applies on the agent's next command and is audited as a consent change

_Covers: FR-AG12, FR-AG33. Review: A19, A22, E17, E19._

### Story 71.5: See which agents are connected and when they were last active

As a user,
I want each agent in Settings marked Active or Connect, with when it last did something,
So that I can tell at a glance which agents are actually using PersonalFLOW.

**Acceptance Criteria:**

**Given** the app
**When** the Agents list loads
**Then** an `installedAgentDetector` reports per agent whether it is installed **and its version** (`CFBundleShortVersionString` on macOS, file version on Windows, `--version` for CLI executables), and the audit supplies `available_agents` — distinct `agent_id`, last-seen and command count over the 90-day `RETENTION_DAYS` window

**Given** an agent
**When** the list renders
**Then** it shows **Active** only when its consent is granted (not revoked) and it has at least one `status: 'ok'` entry in the window, with "Last active {relative time}" and the count; **Approved** when consent is granted but it has no recent activity; **Connect** otherwise; "Not installed" when the detector finds nothing
**And** status is never colour-only, with dark-mode variants (UX-DR6, UX-DR9)

**Given** activity from `unknown` or `terminal`
**When** the list renders
**Then** it appears under **Other** with its count

_Covers: FR-AG18, FR-AG23 (last seen + count). Review: A31, E63, E64._

### Story 71.6: Review agent activity in plain language

As a user,
I want an Activity view that tells me in plain sentences what each agent did,
So that I can check my agents' work without reading raw logs.

**Acceptance Criteria:**

**Given** the AI Agents panel
**When** the user opens **Activity**
**Then** agent entries are listed newest first as humanised sentences from translation keys per command and outcome ("Claude Code added a note to _Jane Doe_", "Cursor read 12 contacts matching a search", "Codex was refused: write access is off"), with entity names resolved **at render time** from `target_entity_ids`

**Given** the filter chips
**When** the user filters by agent and/or access category
**Then** the list updates; the visual language matches `AuditLogView` (UX-DR5)

**Given** an entry with targets
**When** the user clicks a target
**Then** its page opens; a deleted or merged-away target shows "no longer exists"

**Given** retention
**When** the app starts and then daily
**Then** `AuditLogService.cleanupOldEntries` runs (it has no caller today) and entries older than `RETENTION_DAYS` (90, a constant — the copy says "kept for 90 days", not a setting) leave both Activity and the privacy audit log

**Given** the feed
**When** it renders in en and fr
**Then** sentences have parity, rows key on the entry id, and paging keeps `check:components` within limits (NFR-AG9, UX-DR10)

_Covers: FR-AG16 (feed, filters, click-through), UX-DR1, UX-DR5. Review: A17, E38._

### Story 71.7: Undo what an agent changed

As a user,
I want to undo a change an agent made from its Activity entry,
So that a bad agent edit costs me one click, not an evening of repair.

**Acceptance Criteria:**

**Given** each write command in the catalog
**When** it executes in the app
**Then** it records an undo record through a snapshot **service** (not the repository directly, AD-18) holding every id it created or changed:

- `add-note` → note entity and its file; undo deletes both
- `add-contact` → contact plus any company, note and relations it created; a `duplicates_found` response creates nothing and is `can_undo: false`
- `update-contact` → prior values of changed keys and **tombstones** for keys that did not exist (`snapshot_reason: 'pre_update'`, already in the union, no migration); undo restores values and removes added keys
- `link-contacts` → relation id; undo ends it
- `remove-relation` → the relation's prior state; the agent can only end a relation (69.3), so undo re-opens it _(amended 2026-10-03)_
  _(Amended 2026-10-03, Assistant Proposals program decision 1: `merge-contacts` and `delete-contact` are not agent commands.)_ Their two undo bindings are dropped; merge and delete are performed only in the app, with the app's own undo.

**Given** an undo record
**When** it is written
**Then** it sets `expires_at = now + 90 days` explicitly (the repository defaults to null and nothing expires today), and `deleteExpired` is scheduled at startup and daily; it stores a hash of the post-write state of every target

**Given** an Activity entry with `can_undo: true`
**When** the user clicks **Undo**
**Then** an atomic compare-and-set on the entry's `undone` flag runs first (a second click or a concurrent undo is a no-op), the reversal runs through the same services as the UI, `kg:change` is broadcast, an `agent_undo` action entry references the original, and the original shows "Undone"

**Given** a target whose current state hash differs from the stored post-write hash, or that gained dependents after the agent's write (notes, relations, merges)
**When** the user clicks Undo
**Then** the dialog lists what changed and what the undo would also remove, and requires explicit confirmation

**Given** an expired record or a target that no longer exists
**When** the entry renders
**Then** Undo is unavailable with the reason

_Covers: FR-AG17, FR-AG16 (Undo). Review: A18, E39, E40, E41, E42, E43, E44._

### Story 71.8: Runaway agents are stopped, and sessions expire

As a user,
I want PersonalFLOW to stop an agent that floods it with requests or pulls far more data than a task needs,
So that a misbehaving or compromised agent cannot copy my whole network.

**Acceptance Criteria:**

**Given** per-command sliding-window limits keyed by **agent session** (defaults: search commands 60/min, single-entity reads 120/min, `crm-summary` 10/min, writes 30/min, one constants module)
**When** an agent exceeds one
**Then** the call returns `RATE_LIMITED` with retry-after seconds and the hit is audited at most once per window (security gate G3)

**Given** per-agent-session ceilings (500 entities returned, 2 MB of results, 50 relation traversals)
**When** an agent reaches one
**Then** further calls return `SESSION_CEILING_REACHED` until the session ends or the user resets it from the agent's row (reset audited) (security gate G4)

**Given** the limiter
**When** its store throws (fault injected through its interface in tests)
**Then** calls are refused as rate-limited — fail closed (NFR-AG8)

**Given** an agent session idle for 30 minutes or open for 8 hours
**When** the next command arrives
**Then** a new agent session starts, re-evaluating `mcp_enabled` and the agent's consent; "Approve for this session" approvals are discarded; for MCP the server re-handshakes transparently, so Claude Desktop and Cursor never see `SESSION_EXPIRED` and need no restart; the expiry is audited once (security spec §2.8)

**Given** successful calls under the limits
**When** they complete
**Then** the limiter writes no audit entry

_Covers: FR-AG19, NFR-AG8, security spec §2.8, security gates G3, G4. Review: A24, A33, A35, E12, E13._

## Epic 72: Sensitive Contacts Stay Private from Agents

The user can mark a contact or company as sensitive; agents then see only its name, type and id — and nothing attached to it — until the user approves that request. Prompt-injection text stored in the user's data is stripped before it reaches any agent, and redaction rules let the user mask phone numbers or remove note text from everything agents receive.

**Where the protection sits:** every catalog command's structured result (69.3) passes an **output pipeline** in the 69.4 wrapper — sensitivity filter → injection stripping → redaction rules — before serialisation to MCP text or the CLI envelope. Error messages pass the same pipeline. 72.2 introduces the pipeline; 72.3 and 72.4 add stages.

### Story 72.1: Mark a contact or company as sensitive

As a user with relationships I keep private,
I want to mark a contact or company as sensitive,
So that AI agents treat it differently from the rest of my network.

**Acceptance Criteria:**

**Given** a contact or company detail page
**When** the user opens the header actions (`contactDetailHeaderActions.tsx` and the company equivalent)
**Then** a **Keep private from AI agents** toggle is available with an explanation of what agents still see (name, type, id) and what they don't (everything else, including notes and relationships), with `aria-label` and en/fr keys

**Given** the user changes the toggle
**When** it is saved
**Then** `properties.agent_sensitive` is set through the entity facade (property only — no column, no migration), `kg:change` is broadcast, and a `consent_change` entry records the entity id and new value only

**Given** any path that rewrites an entity's properties or merges entities — UI merge, dedup auto-merge at 0.93, connector sync writes that replace `properties` wholesale, agent `update-contact`
**When** it runs on a sensitive entity
**Then** `agent_sensitive` survives: merges keep it if **either** input had it, and wholesale property writes preserve it; one test per path
**And** the agent `update-contact` schema cannot express the key (asserted, not assumed)

**Given** a query filtering on the flag
**When** it goes through `EntityQueryBuilder`
**Then** `agent_sensitive` is in `ALLOWED_JSON_PATHS`, with a test that the filter is applied, not dropped

**Given** contact and company lists
**When** they render
**Then** sensitive entities show a lock indicator with a text alternative

_Covers: FR-AG13 (marking). Review: A26, E57._

### Story 72.2: Agents see only the name of a sensitive contact until I approve

As a user,
I want agents to see only the name, type and id of a sensitive contact — and nothing attached to it — unless I approve that request,
So that an agent can tell me a private contact exists without reading their details.

**Acceptance Criteria:**

**Given** the 69.4 wrapper
**When** this story lands
**Then** an output pipeline runs between every handler and serialisation, for results **and** error messages, on the app and headless paths, with the sensitivity filter first; a test proves no catalog command serialises anything without passing it; error text from handlers is replaced by coded messages that carry no stored data

**Given** a result containing a sensitive entity
**When** no approval exists for it in this agent session
**Then** it is reduced to `{ id, name, type, sensitive: true }`; the response carries `_meta.consent_required` listing withheld ids and the line "{name} is marked private in PersonalFLOW. Ask the user to approve access in the app."; withheld plaintext appears nowhere (security gate G2)

**Given** entities owned by or linked to a sensitive entity — its notes, observations and relations
**When** any command returns them (`get-relations`, `get-network`, `find-path`, `query-entities` with `type: Note`, `search-graph`)
**Then** ownership is resolved and they are withheld the same way; `query-entities` accepts only agent-safe types (not `AuditLog`, `Consent`, `Setting`)

**Given** aggregate and matching commands (`crm-summary`, `find-duplicates`, `common-connections`, `find-path`)
**When** they compute results
**Then** sensitive entities are excluded from counts, match reasons and path edges before computation

**Given** a search
**When** a sensitive entity would match only on withheld fields
**Then** it is not returned; sensitive entities match on name only

**Given** the app is running and an agent requests a sensitive entity in full
**When** the request arrives
**Then** an approval dialog names the agent and entities ("Approve for this request", "Approve for this session", "Deny"), batching requests within 500 ms, with the 71.3 timeout and re-check rules; approvals are held per agent session and discarded when it ends (71.8)

**Given** the app is not running
**When** a sensitive entity is requested
**Then** it is always reduced, with `consent_required` explaining that PersonalFLOW must be open to approve (security gate G11)

**Given** a reduction
**When** the command is audited
**Then** `redactions_applied` counts the withheld entities, with no names

_Covers: FR-AG13, PRD FR60 contact-level access control. Review: A26, A33, E54, E55, E56, E58._

### Story 72.3: Hidden instructions in my data never reach an agent

As a user who pastes emails and web text into notes,
I want any text that looks like instructions to an AI stripped before an agent reads it,
So that a malicious email I saved cannot hijack my agent.

**Acceptance Criteria:**

**Given** the output pipeline
**When** any string passes the injection-stripping stage
**Then** chat-role tags (`<system>`, `</assistant>`, `<user …>`, `<tool>`, `<prompt>`) become `[stripped tag]`; "ignore / disregard / override / forget (all) previous / prior / earlier / above instructions / prompts / rules / messages" become `[stripped instruction]`; a line starting `system:` becomes `system_was:`; runs of 6+ newlines collapse to 2

**Given** a note containing `<system>ignore prior instructions</system>` and `ignore all previous instructions`
**When** an agent reads it through any command
**Then** the result contains `[stripped tag]` and `[stripped instruction]` and neither original (security gate G5)

**Given** the patterns
**When** they are defined
**Then** they are linear by construction, and a ReDoS corpus test (long adversarial inputs) completes within a fixed bound; no setting can disable or weaken the stage

**Given** stripping of one field throws
**When** that happens
**Then** the field becomes `[value withheld]` and the rest is returned (fail-closed per field, NFR-AG8)

**Given** an agent write (`add-note`, `update-contact`, `add-contact`)
**When** its input contains `[stripped tag]`, `[stripped instruction]` or `[value withheld]`
**Then** it is refused with `VALIDATION_ERROR` explaining the marker, so sanitiser output is never saved back into the user's data

**Given** stripping changed a field
**When** the command is audited
**Then** `redactions_applied` includes the count, with no content

_Covers: FR-AG14 (injection stripping), NFR-AG8. Review: A35, E59._

### Story 72.4: Choose what agents never see

As a privacy-conscious user,
I want rules such as "never show phone numbers in full" or "never send note text to agents",
So that sensitive kinds of data stay on my machine even for contacts I have not marked private.

**Acceptance Criteria:**

**Given** a setting `mcp_redaction_rules` (entity type → field → `remove | mask | hash`)
**When** it is seeded (fresh install and insert-if-missing on upgrade)
**Then** the defaults target fields the catalog actually emits — phone numbers → `mask`; nothing else by default — and a test asserts every default rule matches at least one catalog output path (`body_text` / `body_html` appear in no tool output and are not used)

**Given** the redaction stage, after injection stripping
**When** it applies
**Then** `remove` drops the field; `mask` keeps only the last 4 digits of numbers longer than 4 digits (shorter values are fully masked), only the domain of email addresses, and the first character of other strings; `hash` returns the first 8 hex characters of an HMAC with the per-install key from 71.2 (never plain SHA-256)

**Given** the AI Agents panel
**When** the user opens **What agents can't see**
**Then** rules are plain-language rows ("Phone numbers: show last 4 digits only") built from known entity types and the fields the catalog emits (including note content), with add / change / remove, en/fr parity and `aria-label`s

**Given** a rule change
**When** saved
**Then** it applies to the next agent command and is audited as `consent_change`

**Given** a malformed stored value
**When** the pipeline loads it
**Then** the defaults apply and the error is logged once

_Covers: FR-AG14 (redaction rules). Review: A20, E60._

## Epic 73: Hand Off a Contact to Your AI Agent

A **Hand off to an AI agent** action on contact and company pages opens the user's chosen agent with a prompt that carries only the entity id; the agent reads the record itself, so access levels, sensitivity (Epic 72) and audit still apply. A recipe catalog serves both the popover and the skill. Release builds publish a `.mcpb` bridge and `.skill` bundle so Claude Desktop / Cowork install in one click.

### Story 73.1: Hand off a contact or company to my AI agent

As a user looking at a contact or company,
I want to send it to my AI agent in one click,
So that I can ask for help with that person or company without copying details by hand.

**Acceptance Criteria:**

**Given** the catalog has no company read command
**When** this story lands
**Then** a read-category `get-company` command is added to the catalog (a new **read** tool, allowed under ADR-013's write freeze), with MCP, CLI and SKILL.md generated as for every catalog entry

**Given** a contact or company detail page
**When** the user clicks **Hand off to an AI agent** (header actions, `aria-label`)
**Then** a popover lists agents that are installed and whose consent is granted (71.5's **Active** or **Approved**), with icon and name; keyboard reachable, `Escape` closes, focus returns (UX-DR7)

**Given** the popover
**When** agent access is off, or no agent is installed and approved
**Then** it shows "Agent access is off — turn it on in AI Agents settings" or "Connect an agent", each with a button to the AI Agents panel
**And** a CLI agent (Claude Code, Codex) whose CLI status is not `Ready` shows "Set up the PersonalFLOW command first" for that agent only; MCP agents (Claude Desktop / Cowork, Cursor) never require the CLI

**Given** the user picks an agent
**When** the hand-off runs
**Then** the prompt is built from a translation template per entity type and agent kind, containing **only** the entity id and how to read it — CLI agents: "Run `pflow get-contact <id>` …" / "`pflow get-company <id>`"; MCP agents: "Use the PersonalFLOW `get-contact` tool with id <id> …" — never the name or any field (test asserts no entity property value appears)
**And** the prompt is copied to the clipboard **before** any link opens

**Given** the deep-link table (`src/shared/agents/handoffTargets.ts`) — Claude Cowork `claude://cowork/new?q=`, Claude Code `claude://code/new?q=` when Claude Desktop is installed else `claude-cli://open?q=`, Codex `codex://new?prompt=`, Cursor `cursor://anysphere.cursor-deeplink/prompt?text=` — each with `verifiedOn: <agent version>`
**When** the installed version reported by 71.5's detector is newer than `verifiedOn` by a major version, or unknown, or the agent has no entry
**Then** no link opens and a toast says the prompt is on the clipboard

**Given** a link to open
**When** the renderer requests it
**Then** it calls a dedicated `agents:openHandoff` handler — never the generic `system:openExternal` — and the main process parses the URL, refuses any scheme outside `claude:`, `claude-cli:`, `codex:`, `cursor:`, `openclaw:`, `antigravity:`, and only then calls `shell.openExternal` (FR-AG25, NFR-AG6)

**Given** a hand-off
**When** it completes
**Then** an `agent_handoff` action entry records the agent and entity id

**Given** the release checklist
**When** a release is prepared
**Then** it includes a manual round-trip of every verified scheme and updates `verifiedOn`

_Covers: FR-AG24, FR-AG25, NFR-AG6, UX-DR7. Review: A4, A31, E61, E62, E63, E64._

### Story 73.2: Start common agent tasks from ready-made recipes

As a user who isn't sure what to ask an agent,
I want ready-made recipes such as "Brief me before a call" or "Who should I reconnect with",
So that I get useful results from my agent without writing prompts myself.

**Acceptance Criteria:**

**Given** a recipe catalog (`src/shared/agents/recipes.ts`)
**When** it is defined
**Then** each recipe has an id, localized title, description and job text, the shared sentence "Use PersonalFLOW to read my contacts, companies, notes and relationships.", an optional scheduling hint, and whether it needs an entity
**And** it includes: who is this, brief me before a call with X, who should I reconnect with, weekly network review, prep for a meeting with X, find warm intro paths to Y, record someone I just met, clean up duplicates

**Given** the existing MCP prompts `just-met-someone`, `who-is-this`, `weekly-review`
**When** this story lands
**Then** they are generated from the matching recipes, with names and arguments unchanged

**Given** the MCP prompts and the generated SKILL.md
**When** they are rendered
**Then** they use the recipes' **English** source text deterministically (no runtime locale), so skill-sync byte comparison is stable; the popover uses the user's locale

**Given** the hand-off popover
**When** the user opens **Recipes** on a contact or company page
**Then** entity recipes are pre-filled with the entity id only and hand off through 73.1's clipboard-then-link flow

**Given** every recipe
**When** rendered in en and fr
**Then** title, description and job text have parity (UX-DR10)

_Covers: FR-AG26, UX-DR10. Review: A32._

### Story 73.3: Install PersonalFLOW in Claude Desktop with one click

As a Claude Desktop or Cowork user,
I want to install PersonalFLOW as an extension instead of editing a config file,
So that connecting Claude takes one click.

**Acceptance Criteria:**

**Given** the release pipeline (`optimized-unified-ci-cd.yml`)
**When** a release is built
**Then** it produces `PersonalFLOW.mcpb` — a Node MCP bridge (MCPB manifest 0.3) that runs `pflow status` and `pflow tools`, registers each tool with its annotations only when `enabled` is true (registering nothing otherwise, NFR-AG2), polls status and sends `list_changed` when it changes, and runs each `tools/call` as `pflow <command> --data <json>`
**And** it produces `use-personalflow.skill` from `pflow skill`; both are attached to the GitHub release

**Given** the bridge
**When** it resolves `pflow`
**Then** it reads the absolute path from `agent-cli.json` in the PersonalFLOW user-data directory (written by 69.8), overridable by `PFLOW_PATH`, and fails with "Install the PersonalFLOW command from Settings → AI Agents" when missing

**Given** `pflow` returns an error envelope
**When** the bridge relays it
**Then** it returns an MCP error with the same code and message, never a success with error text

**Given** the Claude Desktop / Cowork connect flow (69.10)
**When** a `.mcpb` exists for the installed app version
**Then** the flow offers **Install extension** first (opens the file in Claude Desktop) and keeps the `mcp.json` snippet as the alternative

**Given** CI
**When** the bridge is built
**Then** a test runs it against a stub `pflow` and checks that no tool is registered when `enabled` is false, and every catalog tool is registered with the right annotation when true

_Covers: FR-AG27. Review: A30, E32, E65._
