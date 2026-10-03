# Digest D1 r2 — Claude/ChatGPT Desktop on local Ollama models

## Claims

C1 | Ollama's Claude Desktop integration works by putting Claude Desktop into its **third-party (3P) gateway provider** mode: "open Ollama and select Claude, turn Claude on and Ollama will configure the third-party gateway for you"; any Ollama model (local or Ollama cloud) can then be chosen. | https://ollama.com/blog/claude-desktop | Ollama | 2026-08-25 | accessed: 2026-10-03 | high | class: capability
C2 | Ollama blog FAQ: prompts/data are not sent to Anthropic or Ollama; "Telemetry is disabled by default"; Ollama claims Zero Data Retention. Toggle in Ollama switches back to Anthropic models. | https://ollama.com/blog/claude-desktop | Ollama | 2026-08-25 | accessed: 2026-10-03 | medium (vendor claim; "telemetry disabled" presumably means Ollama sets Claude Desktop's disable* keys — not verified) | class: capability
C3 | Ollama docs page lists Subagents, Web search (via Ollama's web search), Cowork, Auto mode as supported; macOS only ("Windows support coming soon"); cloud models need Ollama sign-in, some need paid plan. Page is silent on MCP servers, .mcpb, connectors, Skills, and recommended local models. | https://docs.ollama.com/integrations/claude-desktop | Ollama | undated (live) | accessed: 2026-10-03 | high | class: limitation
C4 | Anthropic's 3P gateway mode: set `inferenceProvider: gateway` + `inferenceGatewayBaseUrl`; gateway must implement Anthropic Messages API `POST /v1/messages` **with streaming and tool use**; `GET /v1/models` optional. Configured in-app via Developer → Configure Third-Party Inference (Developer Mode). | https://claude.com/docs/third-party/claude-desktop/gateway | Anthropic | undated (live; mentions keys deprecated 2026-10-07) | accessed: 2026-10-03 | high | class: capability
C5 | Anthropic frames gateway mode as "use **Claude models** on a self-hosted gateway"; model auto-discovery "shows only models whose IDs are recognizably Claude"; `inferenceModels` replaces discovery with an explicit list. Non-Claude models are therefore not an Anthropic-documented/supported configuration — Ollama works by writing an explicit model list/aliases (inference, not verified). | https://claude.com/docs/third-party/claude-desktop/gateway | Anthropic | undated (live) | accessed: 2026-10-03 | high (doc text) / medium (implication) | class: limitation
C6 | On gateway deployments, MCP tool search (deferred tool loading) is **off by default**; `toolSearchEnabled` turns it on but sends experimental `anthropic-beta` headers/`tool_reference` blocks — gateway must accept them or requests 400. With ~17 tools, all schemas are inlined into context of the local model. | https://claude.com/docs/third-party/claude-desktop/gateway | Anthropic | undated (live) | accessed: 2026-10-03 | high | class: limitation
C7 | Claude Desktop on 3P "supports the same extensibility model as standard Claude Desktop (MCP connectors, skills, and plugins)"; three layers: admin `managedMcpServers` (remote HTTP/SSE **or local stdio**), org plugins, user extensions. | https://claude.com/docs/third-party/claude-desktop/extensions | Anthropic | undated (live) | accessed: 2026-10-03 | high | class: capability
C8 | User extensions on 3P: users can add **local MCP servers from Settings → Developer** (`isLocalDevMcpEnabled`, default `true`), install plugins, and **create/upload Skills** (`skillCreationEnabled`, default `true`). | https://claude.com/docs/third-party/claude-desktop/extensions | Anthropic | undated (live) | accessed: 2026-10-03 | high | class: capability
C9 | "End users cannot add remote MCP servers or install desktop extension files (`.mcpb`) themselves" on 3P. `isDesktopExtensionEnabled` defaults to **`false`**; when `true`, only `.mcpb` bundled inside plugins load. Python-based desktop extensions need github.com/pypi egress. | https://claude.com/docs/third-party/claude-desktop/extensions | Anthropic | undated (live) | accessed: 2026-10-03 | high | class: limitation
C10 | Connectors labeled "Made by Anthropic" (hosted on Anthropic infra) "are available only in standard Claude Desktop" — not on 3P. Directory connectors not made by Anthropic are reachable. For Gmail/Calendar/Drive, Anthropic points 3P users to **Google's own Workspace MCP servers**. | https://claude.com/docs/third-party/claude-desktop/extensions | Anthropic | undated (live) | accessed: 2026-10-03 | high (rule) / medium (that claude.ai's Gmail/GCal connectors are "Made by Anthropic" — not checked against directory) | class: limitation
C11 | Org plugins (`org-plugins/` dir or marketplace) can bundle local stdio MCP servers via `.mcp.json` (Claude Desktop ≥1.49585.0), skills, commands, hooks; a single skill must ship inside a plugin with `plugin.json`. | https://claude.com/docs/third-party/claude-desktop/extensions | Anthropic | undated (live) | accessed: 2026-10-03 | high | class: capability
C12 | 3P sends conversation content only to the configured inference endpoint. Default Anthropic-bound egress: crash/perf telemetry, product analytics, update checks, model catalog, artifact/MCP-App iframes — each disable-able by key. With all off, only `downloads.claude.ai` (VM bundle + CLI at session start) remains; with the offline installer, the inference endpoint is the only required egress. | https://claude.com/docs/third-party/claude-desktop/telemetry | Anthropic | undated (live) | accessed: 2026-10-03 | high | class: capability
C13 | No claude.ai sign-in is described for gateway mode: auth is gateway API key / OIDC / credential helper; `claude.ai` is contacted on sign-in only for Enterprise Admin Console-configured apps and for optional "Import from claude.ai". | https://claude.com/docs/third-party/claude-desktop/telemetry ; https://claude.com/docs/third-party/claude-desktop/gateway | Anthropic | undated (live) | accessed: 2026-10-03 | medium (absence-based, no explicit "no account needed" sentence found) | class: capability
C14 | MCP Apps widgets render via `*.claudemcpcontent.com`; `disableNonessentialServices: true` falls back to text tool results. | https://claude.com/docs/third-party/claude-desktop/telemetry | Anthropic | undated (live) | accessed: 2026-10-03 | high | class: limitation
C15 | Ollama v0.34.0 (2026-09-05): "Ollama models can now be used directly in ChatGPT Desktop"; setup via Ollama app on macOS; also "OpenAI-compatible client tool search" support and response compaction. Notes say nothing about ChatGPT Desktop MCP/connectors/apps. | https://github.com/ollama/ollama/releases/tag/v0.34.0 | Ollama (GitHub) | 2026-09-05 | accessed: 2026-10-03 | high | class: version-compat
C16 | User report (issue #18474, from search snippet only): Claude Desktop via Ollama's native 3P gateway gives ~49–60 s responses regardless of model while direct curl is ~1 s; responses sometimes malformed ("responding with a JSON object" commentary, unprompted actions). | https://github.com/ollama/ollama/issues/18474 | GitHub user | unknown | accessed: 2026-10-03 | low (snippet, not read) | class: user-report
C17 | User report (issue #16025, snippet only): `ollama launch claude-desktop` writes a valid 3P gateway config, but Claude Desktop filtered all 39 Ollama Cloud models as "not usable" during discovery — consistent with C5's Claude-ID filter. | https://github.com/ollama/ollama/issues/16025 | GitHub user | unknown (likely pre-v0.33.2) | accessed: 2026-10-03 | low (snippet, not read) | class: user-report
C18 | Open issues show Windows toggle missing (#18035, #18164: "Anthropic endpoint already works, only the Apps toggle is missing"). | https://github.com/ollama/ollama/issues/18035 | GitHub user | unknown | accessed: 2026-10-03 | low (titles only) | class: limitation
C19 | Related Claude Code + local Ollama reports: invalid tool parameters loops (#15390), raw tool JSON printed instead of executed with local models e.g. qwen2.5-coder (#15529) — evidence that small local models are fragile on Anthropic-style agent tool loops. | https://github.com/ollama/ollama/issues/15529 | GitHub user | unknown (likely >1 month old — flag) | accessed: 2026-10-03 | low (snippet) | class: user-report

## Capability table

| feature | works on local model? | evidence id |
| - | - | - |
| Claude Desktop chat on local Ollama model (macOS) | Yes — via 3P gateway mode configured by Ollama | C1, C3, C4 |
| Claude Desktop on Windows via Ollama toggle | Not yet (manual gateway config reportedly possible) | C3, C18 |
| Local stdio MCP server, user-added (Settings → Developer / claude_desktop_config-style) | Yes per Anthropic 3P docs (default on); tool-call quality depends on local model | C8, C6, C16, C19 |
| Local stdio MCP via admin `managedMcpServers` or org plugin `.mcp.json` | Yes | C7, C11 |
| `.mcpb` Desktop Extension, user-installed | **No** — users cannot install .mcpb on 3P; `isDesktopExtensionEnabled` default false, and even when true only plugin-bundled .mcpb load | C9 |
| MCP prompts (3 prompts) | Unknown — not mentioned in 3P docs | — |
| Skills (SKILL.md), user-uploaded | Yes (skillCreationEnabled default true) | C8 |
| Skills shipped via plugin | Yes (must be inside plugin with plugin.json) | C11 |
| claude.ai "Made by Anthropic" connectors (Gmail, GCal) | **No** — standard Claude Desktop only; use Google Workspace MCP servers instead (cloud) | C10 |
| MCP tool search / deferred tool loading | Off by default on gateway; opt-in needs gateway to accept beta headers | C6 |
| MCP Apps widgets | Yes unless nonessential services disabled (needs Anthropic-hosted iframe origin) | C14 |
| claude.ai account required | Apparently no (gateway credential only) | C13 |
| Zero Anthropic egress | Achievable only with all disable* keys + offline installer (enterprise config); Ollama's toggle defaults not verified | C2, C12 |
| ChatGPT Desktop on Ollama models — chat | Yes (v0.34.0, macOS) | C15 |
| ChatGPT Desktop on Ollama — MCP / connectors / apps | Unknown — no evidence found | C15 |

## Leads

- Read issues #18474 and #16025 in full (only snippets seen) for model names and whether MCP tools were exercised.
- Find the Ollama ChatGPT Desktop integration doc (docs.ollama.com/integrations/chatgpt-desktop 404'd; try docs.ollama.com/integrations index or ollama.com/blog search "chatgpt").
- Check what config Ollama writes (keys: `inferenceModels`, `disable*Telemetry`, `isDesktopExtensionEnabled`) — e.g. `ollama launch claude-desktop` source in ollama/ollama repo (`cmd/` or `app/`).
- Confirm in claude.com/connectors whether Gmail / Google Calendar are labeled "Made by Anthropic".
- Check claude.com/docs/third-party/claude-desktop/configuration for MCP prompts support and `isDesktopExtensionEnabled` semantics for a user-installed .mcpb wrapped in a user-uploaded plugin (would be the workaround path for our .mcpb).
- Ollama v0.40.0: try tag `v0.40.0-rc0` / releases list page.

## Looked for, not found

- Explicit Anthropic sentence that 3P mode needs no claude.ai account (only absence-of-requirement evidence).
- Any Anthropic statement on non-Claude models via gateway (docs only discuss Claude models; discovery filters to Claude IDs).
- Ollama docs/blog statement on MCP, .mcpb, connectors, Skills in Claude Desktop mode.
- docs.ollama.com/integrations/chatgpt-desktop (HTTP 404); any statement on ChatGPT Desktop MCP/connectors with Ollama models.
- Ollama v0.40.0 release notes (github.com/ollama/ollama/releases/tag/v0.40.0 → HTTP 404; tag name may differ for pre-release).
- Reddit r/LocalLLaMA reports (domain inaccessible to fetcher); no HN thread surfaced.
