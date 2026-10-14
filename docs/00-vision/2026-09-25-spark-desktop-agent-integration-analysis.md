# Spark Desktop AI-Agent Integration — Reverse-Engineering Notes

> Reference analysis of how Spark Desktop (Readdle, v3.31.2 / CLI 1.3.1) exposes a
> desktop app to AI agents. Written 2026-09-25 from the installed app bundle, the
> `SparklyRemote` CLI binary, the `Spark.mcpb` extension installed in Claude
> Desktop, and the `use-spark` skill installed in `~/.claude/skills`. Serves as
> the design reference for the PersonalFLOW *AI Agent CLI* program
> (`_bmad-output/planning-artifacts/archive/epics-ai-agent-cli.md`).

| Field | Value |
|---|---|
| **Date** | 2026-09-25 |
| **Status** | Reference (external product analysis) |
| **Type** | Competitive / design reference |
| **Audience** | product-manager, software-architect, personalflow-security-auditor |
| **Related** | ADR-013 External Agent Surface, Epic 32, `docs/00-vision/2026-05-19-mcp-exposed-kg-discovery.md` |

---

## 1. Architecture in three layers

### 1.1 One access point: the `spark` CLI

- `/usr/local/bin/spark` is a symlink to `Spark Desktop.app/Contents/MacOS/SparklyRemote`, a
  Swift (SwiftNIO) binary shipped inside the app bundle. Setup installs the symlink; the
  Mac App Store build cannot, and prints the skill instead.
- The CLI is a thin RPC client. It holds no data, no credentials, no network stack. It
  connects to a Unix domain socket the running app creates at
  `~/Library/Application Support/Spark Desktop/cli` (MAS build: group container).
- If the app is not running the CLI fails with "Socket not found"; the skill instructs the
  agent to ask the user to launch the app rather than retry.
- All business logic, access levels and the audit log live in the app core
  (`SparkCoreAddon.node`). The CLI cannot bypass them.

### 1.2 Two agent surfaces generated from one catalog

| Surface | Command | Consumer |
|---|---|---|
| Skill document | `spark skill` (stdout) / `spark skill --install <dir>` → `<dir>/use-spark/SKILL.md` | Claude Code, Cursor, Codex, OpenClaw, Hermes — any CLI-capable agent |
| MCP tool catalog | `spark tools` → JSON `{ instructions, tools[] }` | `Spark.mcpb` server for Claude Desktop / Cowork |

- The `.mcpb` server (`readdle/spark-claude-extension`, ~740 lines of Node) calls
  `spark tools` once at boot, registers each entry as an MCP tool, then translates every
  `tools/call` into `execFile("/usr/local/bin/spark", args)`. Tools are therefore discovered
  dynamically and there is one source of truth for the tool surface.
- Every tool carries `readOnlyHint` or `destructiveHint` (Claude Connectors Directory
  requirement); the server keeps a static fallback map for tools the catalog does not
  annotate.
- The skill and the CLI share one version (`metadata.version` in the frontmatter). The
  skill contains a self-update protocol: only when a command fails with "unknown
  command/option" or the user mentions an upgrade does the agent run `spark --version`,
  compare, and rewrite the file from `spark skill`.
- Attachment bytes stream through stdout (`attachment --stream`) so sandboxed MCP clients
  (Claude Cowork) receive file content as MCP `image/audio/text/resource` blocks and never
  need local file access.

### 1.3 Access control and audit live in the app

- Per account **and** per shared inbox, four levels: `off`, `read-only`, `triage`
  (drafts, labels, archive, assign, contact actions), `send` (send mail, calendar
  invites + iTIP mail). Configured in Settings → AI Agents. A command above the account's
  level returns an error that tells the agent how the user can raise it.
- A master toggle **Enable agent access** sits above everything; a **Disconnect** button
  removes the CLI symlink.
- **Caller detection** (`CallerDetection`, `CLIAgentCaller`, `CLIAgentId`): the CLI
  identifies the calling agent from environment variables (`CLAUDECODE` / `CLAUDE_CODE`,
  `CURSOR_AGENT` / `CURSOR_TRACE_ID`, `CODEX_SANDBOX` / `CODEX_THREAD_ID`, `OPENCLAW_*`,
  `ANTIGRAVITY_AGENT`, `AI_AGENT`) and by walking the parent-process chain to a known
  bundle identifier (`com.anthropic.claude-code`, `com.anthropic.claudefordesktop`,
  `com.todesktop.230313mzl4w4u92` = Cursor, `com.openai.codex`,
  `com.nousresearch.hermes`). Under the MAS sandbox it skips the process walk and uses env
  only. Unknown callers are logged as `unknown` / `terminal`.
- **Agent audit log** (`AgentAuditLogEntry`): `pk, timestamp, command, verb, args[],
  agentId, agentDisplayName, isAgentInitiated, status, detail, durationMs, accessLevel,
  targets[] {type,id,subject,from,account,team,accessLevel,openTarget}, canUndo, undone`.
  Metadata carries `availableAgents[] {id, displayName}` and `retentionDays`. The UI
  renders a filterable activity feed (filter by access level: read / triage / send) with
  humanised sentences ("archived *subject*", "assigned *subject* to {{assignee}}") and an
  **undo** action per entry.
- The **Active** badge next to each agent in Settings is derived from two signals:
  `InstalledAIAgentDetector` (native detection of the agent app by bundle ID) and the
  `availableAgents` list from the audit log, i.e. agents that have actually called the CLI.

## 2. The "Hand off to an AI agent" button

No API, no data transfer. The thread popover builds a localized prompt from a template:

```
Please help me with this Spark email thread. Run 'spark thread <messageId>' to read
the full conversation, then tell me what it needs and suggest a reply.
```

The `AgentHandoff` module copies the prompt to the clipboard, then opens a per-agent
deep link through `shell.openExternal`, guarded by an allowlist of exactly seven schemes:

| Agent | Deep link | Delivery |
|---|---|---|
| Claude Cowork | `claude://cowork/new?q=<prompt>` | prefilled |
| Claude Code | `claude://code/new?q=` when Claude Desktop is installed, else `claude-cli://open?q=` | prefilled |
| Codex | `codex://new?prompt=<prompt>&path=<cwd>` | prefilled |
| Cursor | `cursor://anysphere.cursor-deeplink/prompt?text=<prompt>` | prefilled |
| OpenClaw | `openclaw://agent?message=` (≤ 240 chars) else `openclaw://` | prefilled / clipboard |
| Antigravity, Hermes | `antigravity://`, `hermes://` | clipboard only |

Key properties:

- The prompt carries only an **identifier**. The agent fetches content itself through the
  CLI, so access levels and audit still apply to the hand-off.
- The popover is gated: it renders a "Spark CLI is switched off for this account" empty
  state when the thread's account is `off`, a "Set up" panel when the CLI is not
  installed, and a "Connect" list when no agent is active yet.
- The same popover carries **recipes** (Morning brief, End-of-day wrap, Waiting on me,
  Follow-ups I owe, Promises I made, Meeting prep, Inbox zero plan, Draft my replies,
  Dates and deadlines, Newsletter audit). Each is a natural-language job + the sentence
  "Use Spark to read my mail, calendar, meeting notes, and contacts." + an optional
  scheduling hint, sent through the same deep link.

## 3. Per-agent onboarding (Settings → AI Agents → Connect)

| Agent | Steps shown |
|---|---|
| Claude Code | install CLI symlink; `spark skill --install ~/.claude/skills`; "try it" prompt |
| Claude Cowork / Desktop | download `Spark.mcpb` from GitHub releases → opened in Claude Desktop (macOS: `openFileInApp(..., "com.anthropic.claudefordesktop")`); optional `Spark.skill` upload; optional personas + recipes as further `.skill` files |
| Cursor | copy a plugin marketplace link (`readdle/spark-cli-skills`, `.cursor-plugin`) |
| Codex | add the Spark marketplace, install the plugin (`.codex-plugin`) |
| OpenClaw / Hermes / Antigravity | skill install via their own directories |

`readdle/spark-cli-skills` holds the base `use-spark` skill, 26 recipes and 8 personas,
each declaring the access level it needs. Installable with `npx skills add <repo>`.

## 4. What transfers to PersonalFLOW

| Spark mechanism | PersonalFLOW today | Gap |
|---|---|---|
| Thin CLI over Unix socket to running app | `pflow` opens SQLite directly (standalone); "connected" mode is a stub | Socket transport; app as single writer (AD-2) |
| `spark tools` catalog → skill + MCP | `collectSkillCatalog` → SKILL.md; MCP server registers tools itself | Same catalog, but MCP server is a second process opening the DB, not a client of the app |
| Caller detection + agent identity in audit | Audit logs scope only; no agent identity | Env + process-chain detection; `agent_id` in audit entries |
| Per-scope access levels off/read/triage/send | Per-category read/write/delete, global | Per-agent and per-data-domain levels |
| Audit feed with undo | `AuditLogView` exists (privacy panel); no agent filter, no undo | Agent activity feed |
| Active badge per agent | None | Installed-agent detection + last-seen from audit |
| Hand-off deep links + recipes | None | Contact-page hand-off; recipe catalog |
| Self-updating skill | Version stamped, no update protocol in text | Add protocol section |

Full extraction and decomposition: `_bmad-output/planning-artifacts/archive/epics-ai-agent-cli.md`.
