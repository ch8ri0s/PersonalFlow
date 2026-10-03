# Brief — local-first MCP host compatibility

**Decision:** Can PersonalFLOW's "Connect your assistant" onboarding step and Zero-Cloud Profile offer local-first hosts (no cloud model) alongside Claude Desktop — and which transport/packaging choices keep them viable?

**Our surface (question framing only, not evidence):** a local MCP server (~17 tools, 3 MCP prompts) launched over stdio; a SKILL.md skill pack; a planned live-app transport (localhost Streamable HTTP or Unix socket + stdio proxy); a Claude Desktop .mcpb bundle.

**Hosts:** AnythingLLM Desktop, Ollama, LM Studio, Open WebUI, Goose.
**Compatibility dimensions:** stdio launch; localhost HTTP/socket reach; Skills / MCP prompts support; config format & one-click install path; local-model tool-calling reliability with 15-20 tools.

**Plan:** technical / explore / breadth-first. D1 Ollama-stack hosts (AnythingLLM, Ollama, Open WebUI). D2 LM Studio, Goose + cross-host Skills adoption. D3 local-model tool-calling reality. Preset standard (3 subagents, 8 src/round, depth 2), validation normal, red team off.
