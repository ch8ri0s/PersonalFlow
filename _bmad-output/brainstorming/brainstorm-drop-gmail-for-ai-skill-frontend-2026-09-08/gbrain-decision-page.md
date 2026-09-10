---
type: concept
title: Decision Drop Gmail Skill As Frontend 2026 09 08
ingested_via: 'mcp:put_page'
ingested_at: '2026-09-08T08:41:41.122Z'
source_kind: 'mcp:put_page'
---

---

title: Brainstorm outcome: dropping Gmail integration, assistant skill as front-end (Claudeforce analogy)
type: decision-candidate
date: 2026-09-08
project: PersonalFLOW
status: brainstormed, not decided
source: \_bmad-output/brainstorming/brainstorm-drop-gmail-for-ai-skill-frontend-2026-09-08/.memlog.md
tags: [personalflow, gmail, mcp, skill, claudeforce, product-strategy]

---

# Drop Gmail, push a Claude / OpenAI skill: product implications

Autonomous BMad brainstorm, 108 ideas across 10 techniques. Recorded here so it survives context resets.

## Reframe

"Drop Gmail, push a skill" is two decisions in one:

1. Stop holding third-party OAuth grants; let the assistant (Claude / Codex / local agent) hold its own verified Gmail and Calendar grants. This wins in every future scenario (removes Google verification, restricted-scope burden, ~30k lines incl. tests, 57 i18n keys).
2. Make the assistant a first-class front-end. Only safe if the local app becomes the server of record with a proposal-first write path.

## Grounding facts (verified in repo 2026-09-08)

- Gmail plugin is header-only (gmail.metadata) and never writes entities; it emits ai_suggestions (contact, tag_link, job_change) and contact_interactions rows.
- Google Calendar connector reuses the Gmail OAuth grant. Dropping Gmail without re-homing the grant breaks calendar sync.
- Gmail is the sole implementor of IEmailHeaderEmittingPlugin / IScanCapablePlugin; removal orphans JobChangeHintService, the email path of EmailMetadataTagWorkflow, and half of contact_interactions.
- MCP server exists (src/mcp): 17 tools + 3 prompts, stdio, separate process, but write/delete tools are refused while the desktop app is open (single-writer lock). A front-end that only works when the app is closed is the inverse of Claudeforce.
- Skill use-personalflow v2.0.4 targets ~/.claude/skills; no OpenAI path. ChatGPT web only accepts remote HTTPS MCP; Codex CLI, Claude Desktop/Code, Cursor run local servers.
- ADR-013 (Proposed) wants per-tool consent default-off; today gating is per-category with write default ON, master mcp_enabled default OFF.

## Recommended sequence

1. ADR reframing PersonalFLOW as server-of-record + review console; Gmail deprecated.
2. Transport: stdio shim proxies to the running app over a Unix socket / named pipe (linkedinApiServer precedent) to dissolve the writer lock.
3. Proposal-first tools (propose-contact, propose-batch, add-interaction) writing into the suggestions inbox with source='agent:<host>' provenance; finish ADR-013 per-tool consent.
4. Remove Gmail; re-home the Google grant to calendar-core or route calendar via host connector; add an AgentEnvelopeEmitter so JobChangeHint and tag workflows survive.
5. Onboarding rewrite (CSV / Apple Contacts / LinkedIn, then "connect your AI assistant"), .mcpb "Add to Claude" bundle, skill pack v1 (brief-me, reconnect, log-conversation, import-from-thread, draft-follow-up, weekly-review, intro-path) with a per-host eval harness.
6. Zero-cloud profile (local agent, e.g. Hermes + Ollama) shipped in the same release so the privacy persona keeps a front-end that never leaves the machine.
   Measure via audit-log counts: briefs served, proposals accepted.

## Principles that must survive

Proposal-first writes (human decides); per-host, per-tool consent with redaction defaults and a summaries-only mode; irreversible actions (merge, delete) stay in the desktop review UI; keep sensor plugin contracts alive even after Gmail is gone.

## Leading indicators

- Anthropic / OpenAI ship first-party "people you know" memory: pivot skill from serve-in to sync-out.
- ChatGPT accepts local MCP servers: the user-run relay idea dies; OpenAI path becomes symmetric with Claude.
