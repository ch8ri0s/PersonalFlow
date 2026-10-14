---
epicNumber: 73
title: 'Hand Off a Contact to Your AI Agent'
status: 'draft'
program: 'assistant-front-end'
programFile: './program-assistant-front-end.md'
sourceFile: '_bmad-output/planning-artifacts/epics-assistant-front-end.md@f41f55a07'
shardedAt: '2026-10-08'
---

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
