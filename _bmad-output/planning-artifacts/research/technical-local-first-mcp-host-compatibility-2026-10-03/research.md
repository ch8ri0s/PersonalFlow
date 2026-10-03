---
title: 'Technical research: local-first MCP host compatibility'
type: 'technical'
topic: 'local-first MCP host compatibility'
decision: 'Can the Connect-your-assistant onboarding step and Zero-Cloud Profile offer local-first hosts (AnythingLLM, Ollama, LM Studio, Open WebUI, Goose) alongside Claude Desktop, and which transport/packaging keeps them viable?'
source: 'native run'
status: complete
preset: 'standard'
validation: 'normal'
created: '2026-10-03'
updated: '2026-10-03'
claims_verified: 11
claims_unverified: 13
claims_disputed: 1
claims_overturned: 1
---

# Technical research: local-first MCP host compatibility

**Decision this research serves:** Can the Connect-your-assistant onboarding step and Zero-Cloud Profile offer local-first hosts (AnythingLLM, Ollama, LM Studio, Open WebUI, Goose) alongside Claude Desktop, and which transport/packaging keeps them viable?

_How to read the flags:_ inline flags (verified / unverified / disputed / overturned) grade the claim. Verified means it was re-fetched or independently confirmed this run. The appendix's Confidence column grades the source. An unflagged claim is a single-source statement from official docs. **3P mode** below means Claude Desktop running in Anthropic's third-party gateway mode, which is what the Ollama app sets up so Claude Desktop runs Ollama models.

## Executive summary

**Yes, conditionally. The plumbing is compatible; local models are not yet.**

1. **stdio is the one transport that works everywhere.** AnythingLLM, LM Studio, Goose and Claude Desktop in 3P mode all launch a local stdio MCP server [2][11][14][9]. Open WebUI accepts only Streamable HTTP [3]. No host checked supports Unix sockets. In 3P mode, users cannot add remote (URL) servers at all [9]. That confirms the planned design for the running app: keep a **stdio proxy** in front of the app-served socket or HTTP endpoint, and never ask users to configure a localhost URL.
2. **The `.mcpb` bundle does not cover the local-first path.** In 3P mode, end users cannot install `.mcpb` files themselves; it is a flat rule, not a setting (verified) [9]. They *can* add local stdio servers under Settings → Developer and create or upload Skills [9]. Organization plugins can bundle Skills with a local stdio `.mcp.json`. Whether a *user-installed* plugin's stdio server loads is inferred, not documented [9]. Only Claude Desktop is named as installing `.mcpb` (unverified) [19].
3. **Local models can look things up but can't yet run multi-step workflows.** On BFCL's single-call test, laptop-sized models roughly match frontier models (~88%) [20]. On BFCL's multi-turn test, Qwen3-32B scores 47.9% and Qwen3-8B 41.8%, against 68.4% for Claude Opus 4.5 [20]. On MCPMark, gpt-oss-120b succeeds 0% of the time when all 4 attempts must pass (pass^4) (unverified; board likely stale) [21]. "Brief me", "log this" and "propose from my mail" are multi-step workflows.
4. **Onboarding can offer three tiers of local-first host** (recommendation 4, medium confidence):
   - **Guided:** Goose, and Claude Desktop in 3P mode.
   - **Copy-paste config:** LM Studio and AnythingLLM.
   - **Documentation only:** Open WebUI.

**Biggest caveat:** a zero-cloud setup and "my assistant already reads my mail" are mutually exclusive. Anthropic-hosted connectors are not available in 3P mode, and Google's alternative is a cloud MCP server (verified) [9]. The Zero-Cloud Profile is therefore a *local CRM question-and-answer* product, not the agentic mail-ingestion product.

## 1. AnythingLLM, Open WebUI, and Ollama as a model runtime

**AnythingLLM Desktop** has supported MCP since v1.8.0; v1.17.0 is current [1][2].
- Transports: stdio by default (`command`/`args`/`env`), plus `sse` and `streamable` by URL with optional `headers` (verified) [2]. A bearer token for a localhost server is therefore possible.
- Config is a Claude-style `mcpServers` JSON file at `<storage>/plugins/anythingllm_mcp_servers.json`, with an extra `anythingllm.autoStart` key [2]. There is no one-click install [2].
- **It supports tools only.** The docs say: "We do not support Resources, Prompts, or Sampling" (verified) [1].
- Tools are usable only through `@agent` [2]. Servers start lazily, when the user opens the Agent Skills page or invokes `@agent` [1].
- One September 2026 issue reported `@agent` failing with the local Ollama provider. A maintainer closed it within an hour, which suggests triage rather than a confirmed bug (unverified) [28].

**Open WebUI** has had native MCP since v0.6.31 and is "Streamable HTTP only", because it is "a web-based, multi-tenant environment" [3].
- A stdio server needs the mcpo proxy, which re-exposes it as OpenAPI rather than MCP [3].
- Servers are added by URL in the admin UI, with no JSON import. The docs don't mention prompts or resources [3].
- Issue #30068 reported a 300-second reconnect loop and tools silently disappearing on 0.11.x. It was closed 2026-09-22, but no fix appears in the 0.11.x release notes, so it is possibly unresolved (disputed) [4][5].
- The server backend makes the MCP connection (`host.docker.internal` under Docker) [3]. In our reading, that rules it out as a one-click desktop host for consumers.

**Ollama is not an MCP host.** None of its release notes from v0.33.2 to v0.35.1 mention MCP (unverified) [6]. It does act as a *model runtime under other hosts*:
- The Ollama app switches Claude Desktop into 3P mode, so Claude Desktop runs local or Ollama-cloud models (verified; blog dated 2026-08-25) [7][8]. Ollama's docs say this is macOS only [7].
- Since v0.34.0, Ollama also runs models in ChatGPT Desktop. Whether MCP works there is undocumented (unverified) [6].
- Anthropic documents 3P mode for *Claude* models. Its model discovery hides IDs that don't look like Claude, and MCP tool search is off by default, so every tool schema is sent inline [10].
- One user report describes 49–60 s responses and malformed output through Ollama's 3P setup (unverified; search snippet) [29].

## 2. LM Studio, Goose, and Skills / `.mcpb` adoption

**LM Studio** has been an MCP host since 0.3.17 and supports local and remote servers [11].
- Config is `mcp.json` in Cursor/Claude `mcpServers` notation, with an **"Add to LM Studio" deep link**: `lmstudio.ai/install-mcp?name=…&config=<base64>` [11]. The docs show only a remote-server example, so the stdio field names are unverified [11].
- **MCP prompts are unsupported.** Feature request #1412 is still open (filed 2026-01-26, no maintainer reply) (verified) [12].
- The "Bionic 1.1.x" releases on LM Studio's changelog belong to Bionic, a separate LM Studio agent app launched 2026-07-16, not to LM Studio itself. LM Studio's current version number was not established (overturned) [13].

**Goose** v1.53.0 (2026-10-02) now lives under the AAIF foundation (repo aaif-goose/goose) [16]. It is the closest host to full parity:
- Extensions can be stdio (`cmd`/`args`/`envs`) or `streamable_http`. Config is in Goose's own YAML (`~/.config/goose/config.yaml`), not `mcpServers` [14].
- A `goose://extension?cmd=…&arg=…` deep link gives one-click install [14].
- MCP prompts work in the CLI (`/prompts`, `/prompt`); the desktop app is unverified (unverified; search snippet) [30].
- **Skills are built in and on by default.** Goose also reads `~/.claude/skills` (verified) [15].
- Local models without native tool calling need the experimental **tool shim** (`GOOSE_TOOLSHIM=true` or `1` plus an interpreter model, by default in Ollama) [17].
- Four permission modes, plus per-tool Always Allow / Ask Before / Never Allow (unverified; search snippet) [31].

**Skills (SKILL.md)** are listed on agentskills.io for Goose, Claude, Claude Code, ChatGPT & Codex, Cursor, VS Code, Copilot, Hermes Agent and OpenClaw. LM Studio, AnythingLLM, Open WebUI and Ollama are absent (verified) [18]. Open WebUI has a partial "Skills" feature that imports a markdown file with frontmatter as an instruction set, which is not a folder-based skill runtime (unverified; search snippet) [32]. A skill pack therefore fully reaches Claude, Goose and the coding agents, but not AnythingLLM or LM Studio.

**`.mcpb`**: the spec repo names only "Claude for macOS and Windows" as using its code. That is not evidence that other hosts *don't* install it (unverified) [19].

## 3. Whether local models can drive the tools

- **Single-call tool use is near parity.** BFCL V4 (2026-04-12) non-live AST: Qwen3-8B 87.6%, Qwen3-32B 88.8%, Claude-Opus-4.5 88.6% (verified from the raw CSV) [20].
- **Multi-turn and agentic use are not.**
  - BFCL multi-turn: Opus-4.5 68.4%, Qwen3-32B 47.9%, Qwen3-8B 41.8% (verified) [20].
  - BFCL's agentic columns: Web Search Opus 84.5% / Qwen3-32B 21.5% / Qwen3-8B 12.0%; Memory 73.8% / 26.7% / 14.6% [20].
  - On MCPMark, which uses real MCP servers, gpt-oss-120b scores 4.7% on a single attempt and 0% pass^4. GPT-5.2-high scores 57.5% / 44.9% (unverified; board dated 2025-12, likely stale) [21].
- The newest laptop-class models (gpt-oss-20b, Qwen3.5/3.6, Gemma 4) have **no neutral multi-turn number**; BFCL has no rows for them (verified) [20]. Qwen3.6-35B-A3B's own model card claims MCPMark 37.0 and TAU3 67.2 (unverified; vendor-reported) [22].
- **Runtime traps:**
  - Ollama defaults to a **4k context below 24 GiB of GPU memory**, but recommends at least 64k for agents (verified) [23]. Seventeen tool schemas plus a skill do not fit in 4k. 3P mode also turns tool search off [10].
  - Qwen3.5 tool calling is broken in Ollama because of a renderer/parser mismatch; issue #14493 is still open (unverified) [24].
  - gpt-oss requires its "harmony" message format to call tools correctly [26].
- **Hardware:**
  - 16 GB Mac: gpt-oss-20b (designed for 16 GB) [26], Qwen3-8B, or Qwen3-14B at 4-bit.
  - 32 GB Mac: Qwen3-32B, or Qwen3.6-27B (17 GB at q4). Qwen3.6-35B-A3B at q4 (24 GB) is borderline [25].
- Narrowing the tool list before each call helps: retrieving a tool shortlist (RAG-MCP) raised selection accuracy from 13.6% to 43.1% and halved prompt tokens in a stress test (unverified; 2025) [27].

## Cross-dimension insights

- **Each host checked lacks at least one of our four surfaces** (stdio, Skills, MCP prompts, one-click install):
  - Goose comes closest; its only possible gap is MCP prompts in the desktop app (unverified) [30].
  - 3P mode loses `.mcpb` [9].
  - AnythingLLM and LM Studio lose Skills and prompts [1][12][18].
  - Open WebUI loses stdio, full Skills, and prompts [3][32].

  MCP prompts are the least portable surface.
- **Transport:** every desktop host reaches a server over stdio or a user-configured URL, never a socket, and 3P mode forbids user-added URLs [9]. A socket plus stdio proxy is therefore the only design that reaches all of them (see recommendation 1).
- **"Zero-cloud" changes which product is on offer.** It loses the Anthropic mail and calendar connectors [9]. The multi-step gap ranges from about 30–40% relative on BFCL multi-turn, to 75–85% on BFCL's agentic web-search column, to total failure on MCPMark pass^4 [20][21]. The workflow that survives is single-call lookup ("who is X", "find people at Y"), exactly where local models reach parity [20].
- **Context is the silent failure.** Ollama's 4k default [23], tool search being off in 3P mode [10], and LM Studio's warning about token-heavy servers [11] all point the same way. A local-host profile needs either a larger configured context or a slimmer tool set.

## Recommendations

1. **Keep stdio as the only transport users ever configure; serve the app's live socket or HTTP endpoint behind a stdio proxy.** This feeds an architecture constraint into ADR-013 and resolves PRD open question 9. Confidence: high (verified [9] plus consistent host docs [2][11][14]).
2. **Ship a Claude plugin (`plugin.json` + `skills/` + a stdio `.mcp.json`) alongside the `.mcpb` bundle, and test it before relying on it.**
   - It is the only single-package path that may work in 3P mode.
   - If the hands-on test fails, the fallback is "Skill upload + Settings → Developer stdio entry", which is documented [9].
   - Input to PRD FR-17–FR-19.
   - Confidence: medium. Org plugins with local stdio entries are documented; user-installed plugins carrying stdio servers are inferred [9].
3. **No core flow may depend on MCP prompts.** Mirror who-is-this, just-met-someone and weekly-review into skill sections and tool descriptions. Input to PRD FR-17 (skill content) and the MCP tool-description spec. Confidence: high (verified [1][12]).
4. **Host tiers for the onboarding step:**
   - **Tier 1:** Claude Desktop, standard mode.
   - **Tier 2, guided:** Goose (deep link plus Skills) and Claude Desktop in 3P mode (macOS, via recommendation 2 or its fallback).
   - **Tier 3, copy-paste config:** LM Studio (deep link exists) and AnythingLLM.
   - **Documentation only:** Open WebUI (HTTP-only, server-side, disputed reliability).

   Input to PRD FR-20 and FR-21 (host matrix, install controls). Confidence: medium (several host claims single-source; [7] macOS scope already past its freshness window).
5. **Label the Zero-Cloud Profile "experimental — lookup and Q&A".**
   - Default rights: read plus propose-only.
   - Require at least 32k context, and set it explicitly; don't rely on Ollama's default.
   - Recommend models by RAM tier: 16 GB gpt-oss-20b or Qwen3-8B; 32 GB Qwen3-32B or Qwen3.6-27B.

   Input to the PRD Zero-Cloud Profile FRs and onboarding copy. Confidence: medium (BFCL and the context default verified [20][23]; the newest models lack neutral numbers).
6. **Build an in-house eval before promising more:** run brief, log and propose about 20 times per model per RAM tier, and measure pass^k. Input to the Zero-Cloud Profile story's exit criteria (the gate for dropping "experimental"). Confidence: high that it is needed, because no public benchmark covers our tool shape (verified gap [20]).
7. **Consider a slim tool profile for local hosts** (about 6–8 coarse tools). Input to the tool-surface design under ADR-013. Confidence: low to medium [23][27].

## Open questions

- Does a *user-installed* Claude plugin with a local stdio `.mcp.json` load in 3P mode? Does 3P mode surface MCP prompts? **Answer with:** a hands-on test on macOS with Ollama.
- What is the actual pass^k of local models on our three workflows? **Answer with:** an in-house eval harness (recommendation 6).
- Do ChatGPT Desktop's MCP and connector features work with Ollama models? **Answer with:** Ollama's ChatGPT Desktop integration doc (it returned 404) or a hands-on test.
- Was Open WebUI #30068 fixed, and do Ollama v0.40.0's release notes add host features? **Answer with:** a Refresh in about a month.
- Does AnythingLLM's `@agent` use native or prompt-based tool calling with Ollama? Does Goose desktop surface MCP prompts? **Answer with:** the issue trackers or a hands-on test.
- Is there a newer MCPMark leaderboard, and what are small-model accuracy curves as tool count grows? **Answer with:** a Deepen run.

## Source appendix

| # | Supports | Publisher | Pub date | Accessed | Confidence |
|---|---|---|---|---|---|
| [1] | AnythingLLM: v1.8.0 minimum, tools-only, lazy start | [Mintplex Labs — AnythingLLM docs (desktop)](https://docs.anythingllm.com/mcp-compatibility/desktop) | undated | 2026-10-03 | high |
| [2] | AnythingLLM transports, config path, @agent-only, v1.17.0 | [Mintplex Labs — AnythingLLM docs (overview)](https://docs.anythingllm.com/mcp-compatibility/overview) | undated | 2026-10-03 | high |
| [3] | Open WebUI Streamable-HTTP-only, mcpo, admin UI | [Open WebUI docs — MCP](https://docs.openwebui.com/features/extensibility/mcp/) | undated | 2026-10-03 | high |
| [4] | Open WebUI 300 s reconnect / tool loss; closed 2026-09-22 | [GitHub — open-webui #30068](https://github.com/open-webui/open-webui/issues/30068) | 2026-09-16 | 2026-10-03 | medium |
| [5] | 0.11.x release notes silent on #30068 | [GitHub — open-webui releases](https://github.com/open-webui/open-webui/releases) | 2026-09 | 2026-10-03 | medium |
| [6] | Ollama releases v0.33.2–v0.35.1, no MCP; v0.34.0 ChatGPT Desktop | [GitHub — ollama releases](https://github.com/ollama/ollama/releases) | 2026-09-29 | 2026-10-03 | medium |
| [7] | Claude Desktop on Ollama models, macOS only | [Ollama docs — Claude Desktop integration](https://docs.ollama.com/integrations/claude-desktop) | undated | 2026-10-03 | high |
| [8] | Ollama configures 3P mode; local and cloud models | [Ollama blog — Claude Desktop](https://ollama.com/blog/claude-desktop) | 2026-08-25 | 2026-10-03 | high |
| [9] | 3P user extensions: no user .mcpb or remote servers; stdio, skills, plugins; org-plugin stdio .mcp.json; Made-by-Anthropic connectors excluded | [Anthropic — Claude Desktop on 3P: MCP, plugins, skills](https://claude.com/docs/third-party/claude-desktop/extensions) | undated | 2026-10-03 | high |
| [10] | Gateway contract, Claude-ID discovery, tool search off | [Anthropic — Claude Desktop on 3P: gateway](https://claude.com/docs/third-party/claude-desktop/gateway) | undated | 2026-10-03 | high |
| [11] | LM Studio MCP host, mcp.json, deep link, token warning | [LM Studio docs — MCP](https://lmstudio.ai/docs/app/mcp) | undated | 2026-10-03 | high |
| [12] | LM Studio MCP Prompts request open, no maintainer reply | [GitHub — lmstudio-bug-tracker #1412](https://github.com/lmstudio-ai/lmstudio-bug-tracker/issues/1412) | 2026-01-26 | 2026-10-03 | high |
| [13] | Bionic is a separate LM Studio app | [AlternativeTo — LM Studio Bionic launch](https://alternativeto.net/news/2026/7/lm-studio-bionic-launches-as-new-ai-agent-for-open-models/) | 2026-07-17 | 2026-10-03 | medium |
| [14] | Goose extension types, YAML config, deep link | [Goose docs — using extensions](https://goose-docs.ai/docs/getting-started/using-extensions) | undated | 2026-10-03 | high |
| [15] | Goose built-in Skills, reads ~/.claude/skills | [Goose docs — using skills](https://goose-docs.ai/docs/guides/context-engineering/using-skills) | undated | 2026-10-03 | high |
| [16] | Goose v1.53.0, AAIF repo | [GitHub — goose releases](https://github.com/block/goose/releases) | 2026-10-02 | 2026-10-03 | high |
| [17] | Goose tool shim | [Goose docs — tool shim](https://goose-docs.ai/docs/guides/tool-shim) | undated | 2026-10-03 | high |
| [18] | Agent Skills client list | [Agent Skills project — agentskills.io](https://agentskills.io/) | live | 2026-10-03 | high |
| [19] | .mcpb repo names Claude as user | [MCP project — mcpb repo](https://github.com/modelcontextprotocol/mcpb) | undated | 2026-10-03 | medium |
| [20] | BFCL V4 single-call / multi-turn / web-search / memory scores; missing rows | [UC Berkeley Gorilla — BFCL data_overall.csv](https://gorilla.cs.berkeley.edu/data_overall.csv) | 2026-04-12 | 2026-10-03 | high |
| [21] | MCPMark gpt-oss-120b vs GPT-5.2 | [MCPMark — leaderboard](https://mcpmark.ai/leaderboard) | 2025-12-15 | 2026-10-03 | low |
| [22] | Qwen3.6-35B-A3B vendor MCP benchmarks | [Alibaba Qwen — model card](https://huggingface.co/Qwen/Qwen3.6-35B-A3B) | 2026-04 | 2026-10-03 | medium |
| [23] | Ollama 4k default context below 24 GiB VRAM; ≥64k for agents | [Ollama docs — context length](https://docs.ollama.com/context-length) | undated | 2026-10-03 | high |
| [24] | Qwen3.5 tool calling broken in Ollama | [GitHub — ollama #14493](https://github.com/ollama/ollama/issues/14493) | 2026-02-27 | 2026-10-03 | medium |
| [25] | Qwen3.6 download sizes | [Ollama — qwen3.6 tags](https://ollama.com/library/qwen3.6/tags) | 2026-10-01 | 2026-10-03 | high |
| [26] | gpt-oss-20b fits 16 GB; harmony required | [OpenAI — gpt-oss-20b model card](https://huggingface.co/openai/gpt-oss-20b) | 2025-08 | 2026-10-03 | high |
| [27] | RAG-MCP tool retrieval accuracy gain | [arXiv — RAG-MCP 2505.03275](https://arxiv.org/abs/2505.03275) | 2025-05-06 | 2026-10-03 | low |
| [28] | AnythingLLM @agent / local Ollama issue, closed by maintainer within an hour | [GitHub — anything-llm #6365](https://github.com/Mintplex-Labs/anything-llm/issues/6365) | 2026-09-15 | 2026-10-03 | medium |
| [29] | Claude Desktop via Ollama 3P slow / malformed | [GitHub — ollama #18474](https://github.com/ollama/ollama/issues/18474) | unknown | 2026-10-03 | low |
| [30] | Goose CLI `/prompts`, `/prompt` | [Goose docs — CLI commands](https://goose-docs.ai/docs/guides/goose-cli-commands/) | undated | 2026-10-03 | medium |
| [31] | Goose permission modes and per-tool permissions | [Goose docs — permission modes](https://goose-docs.ai/docs/guides/managing-tools/goose-permissions/) | undated | 2026-10-03 | medium |
| [32] | Open WebUI partial "Skills" (markdown import) | [Open WebUI docs — workspace skills](https://docs.openwebui.com/features/workspace/skills/) | undated | 2026-10-03 | medium |

## Staleness map

Windows (from the technical pack): versions and compatibility 1 month · ecosystem 6 months · AI-adjacent landscape 3 months · patterns 24 months. Undated docs pages use the access date as their publication date. Computed with `recon_kit.py staleness`.

| Claim | Class | Pub date | Re-check by | Already stale? |
|---|---|---|---|---|
| MCPMark gpt-oss-120b 0% pass^4 [21] | landscape-ai | 2025-12-15 | 2026-03-15 | **yes**: superseded board likely |
| ollama #14493 Qwen3.5 tool calling broken [24] | version-compat | 2026-02-27 | 2026-03-27 | **yes**: still open today, but fixes in newer Ollama unverified |
| BFCL V4 multi-turn scores [20] | landscape-ai | 2026-04-12 | 2026-07-12 | **yes**: latest available BFCL release, past the 3-month window |
| Ollama runs Claude Desktop in 3P mode, macOS only [7][8] | version-compat | 2026-08-25 | 2026-09-25 | **yes**: platform scope may have widened |
| Open WebUI Streamable HTTP only; #30068 disputed [3][4] | version-compat | 2026-09-16 | 2026-10-16 | no |
| Ollama is not an MCP host [6] | version-compat | 2026-09-29 | 2026-10-29 | no (v0.40.0 notes unread) |
| Goose v1.53.0 capabilities [14][15] | version-compat | 2026-10-02 | 2026-11-02 | no |
| Claude Desktop 3P extension rules [9] | version-compat | 2026-10-03 | 2026-11-03 | no |
| AnythingLLM tools-only [1] | version-compat | 2026-10-03 | 2026-11-03 | no |
| LM Studio prompts unsupported [12] | version-compat | 2026-10-03 | 2026-11-03 | no |
| Ollama 4k default context [23] | version-compat | 2026-10-03 | 2026-11-03 | no |
| Agent Skills client list [18] | ecosystem | 2026-10-03 | 2027-04-03 | no |
| .mcpb installed only by Claude Desktop [19] | ecosystem | 2026-10-03 | 2027-04-03 | no |
| RAG-MCP tool retrieval gain [27] | pattern | 2025-05-06 | 2027-05-06 | no |

Three stale rows ([21], [24], [20]) feed only the Zero-Cloud model guidance. The fourth ([7][8], the macOS-only scope) affects recommendation 4's Tier 2 placement. None affect the transport or packaging recommendations. The next re-check falls due on **2026-10-16** (Open WebUI #30068); a Refresh around **2026-11-03** re-validates every host claim at once.
