---
stepsCompleted:
  - step-01-validate-prerequisites
  - step-02-design-epics
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md
  - _bmad-output/planning-artifacts/archive/epics-monolith-backup-2026-04-26.md
workflowType: 'epics'
elicitation: 'first-principles-applied'
---

# PersonalFlow AI Chat — Epic Breakdown

## Overview

This document provides the epic and story breakdown for the **AI Chat — Conversational Knowledge Graph Assistant** feature, enabling users to rapidly capture contact encounters via natural language in the existing right sidebar chat. The primary flow is one-shot capture with fast confirmation — type a message, review a structured preview card, confirm with a single action. Multi-turn conversation and NL queries are enhancement layers.

## Design Principles (from First Principles Analysis)

1. **Rapid capture is the core value** — one-shot input, fast confirmation, done. Conversation is the fallback, not the default.
2. **Fast confirmation always** — every extraction shows a structured preview card. Confident = single Enter to confirm. Ambiguous = card with disambiguation options. Never auto-execute silently.
3. **Decoupled from Epics 23/29** — V1 works with current AI stack (flan-t5-base or heuristic extraction + always-confirm). Epics 23/29 unlock smarter extraction and conversational mode as enhancements.
4. **Write path first** — NL queries (reads) are an optional extension, not core to the initial release.
5. **KG integrity over convenience** — wrong data in the KG is worse than an extra confirmation tap.

## Requirements Inventory

### Functional Requirements

FR-AC1: Users can type natural language messages in the existing right sidebar chat to create new contacts in the Knowledge Graph (e.g., "just met Olivier Schaer")
FR-AC2: Users can extract multiple contacts from a single message (e.g., "Met Sarah Chen from Acme and Tom Liu from Databricks at YC dinner")
FR-AC3: The system identifies whether a mentioned contact already exists in the KG and links to the existing entity rather than creating a duplicate
FR-AC4: Every extraction displays a structured preview card showing proposed actions (contacts to create/link, tags, notes). Confident extractions require a single confirm action; ambiguous cases show disambiguation options.
FR-AC5: Users can enrich existing contacts through follow-up messages (e.g., "He's the CEO of NewCo, add his email olivier@newco.com") and the system updates the same contact from the ongoing session
FR-AC6: Users can suggest new tags via chat; the system presents existing tags as options and proposes creating new ones on user approval
FR-AC7: The system generates event-centric standalone markdown notes in the userData `notes/` directory (one note per event, Obsidian-style with linked people)
FR-AC8: The KG stores a file path reference to each generated note, linked via relation to all mentioned contacts
FR-AC9: If a user adds more people to the same event in a follow-up message, the system appends to the existing event note rather than creating a new one
FR-AC10: The chat supports multi-turn conversations — users can chain actions (create, then enrich) and the system maintains conversational context within the session
FR-AC11: Chat session history is persisted so users can review past interactions
FR-AC12: V1 works with the current AI stack (flan-t5-base / heuristic extraction) in always-confirm mode. No dependency on Epics 23/29.
FR-AC13: When Epics 23/29 are available, the system upgrades to smarter extraction (Gemma 3 1B IT) and full conversational mode (cloud LLMs) with richer disambiguation
FR-AC14: When the user provides insufficient information to create a contact (e.g., "met someone from Google"), the system asks for more details rather than refusing
FR-AC15: Users can query their Knowledge Graph using natural language (e.g., "Who did I meet last week?", "Show me contacts at Google") — optional extension, not required for V1
FR-AC16: Query patterns are designed to be reusable by the MCP server (Epic 32) for identical KG queries from external AI agents

### NonFunctional Requirements

NFR-AC1: Preview card must appear within 2s of message submission (current AI stack) or 3s (cloud LLM, excluding network latency)
NFR-AC2: All user-facing text in chat UI must use i18n translation keys via useTranslation()
NFR-AC3: Chat sidebar must be fully accessible — keyboard navigable, aria-live regions for new messages, screen reader compatible
NFR-AC4: Notes generated in the notes/ directory must be valid markdown, parseable by Obsidian and other markdown editors
NFR-AC5: Privacy-first: no contact data leaves the device unless the user has opted in to cloud AI (Epic 29 privacy middleware applies)
NFR-AC6: Chat feature must be additive — no modifications to existing 7 services, 3 KG tables, or existing IPC handlers. New services and handlers only.
NFR-AC7: Follows existing naming conventions — snake_case in backend, camelCase in frontend
NFR-AC8: Query patterns reusable by MCP server for identical KG queries (when FR-AC15 is implemented)

### Additional Requirements

- **V1 has no hard dependencies** — works with current AI stack. Epics 23/29 are enhancements that unlock smarter extraction and conversational mode.
- **Existing sidebar**: The right sidebar chat UI already exists in the app — this epic adds the AI backend and KG integration, not the UI shell.
- **Note format**: Event-centric markdown with date, event name, linked contacts. Stored in userData `notes/` directory. KG stores file path reference as relation to contact entities.
- **Tag workflow**: System checks existing tags first, suggests matches, proposes creating new tags only with user approval.
- **Confirmation flow**: Always-preview. Confident = single-action confirm (Enter/click). Ambiguous = disambiguation card. Never silent auto-execute.
- **LLM upgrade path**: Current stack (V1) → Gemma 3 local (Epic 23) → cloud LLMs (Epic 29). Each tier unlocks richer interaction but V1 is fully functional without them.
- **Not in scope**: Voice input, calendar auto-detection (future agentic agents), direct MCP server changes.

### FR Coverage Map

| FR      | Story Group | Description                                         |
| ------- | ----------- | --------------------------------------------------- |
| FR-AC1  | 38.1        | Single contact extraction from NL                   |
| FR-AC2  | 38.2        | Batch extraction from single message                |
| FR-AC3  | 38.1        | Dedup — match to existing contacts                  |
| FR-AC4  | 38.1        | Fast confirmation card (confirm/disambiguate)       |
| FR-AC5  | 38.3        | Enrich existing contacts via follow-up              |
| FR-AC6  | 38.2        | Tag suggestion and creation                         |
| FR-AC7  | 38.2        | Event-centric markdown note generation              |
| FR-AC8  | 38.2        | KG note reference linked to contacts                |
| FR-AC9  | 38.3        | Append to existing event note                       |
| FR-AC10 | 38.3        | Multi-turn conversation context                     |
| FR-AC11 | 38.3        | Chat session history persistence                    |
| FR-AC12 | 38.1        | V1 works with current AI stack (always-confirm)     |
| FR-AC13 | 38.4        | Enhanced mode with Epics 23/29 (smarter extraction) |
| FR-AC14 | 38.1        | Insufficient info — ask for more details            |
| FR-AC15 | 38.4        | NL KG queries (optional extension)                  |
| FR-AC16 | 38.4        | MCP-reusable query patterns                         |

## Epic List

### Epic 38: AI Chat — Conversational Knowledge Graph Assistant

**User Outcome:** Users can rapidly capture contact encounters via natural language in the right sidebar chat — type what happened, review a preview card, confirm — contacts created, notes generated, tags applied. Works immediately with the current AI stack; upgrades to smarter conversational mode when Epics 23/29 land.

**FRs covered:** FR-AC1 through FR-AC16
**Hard dependencies:** None (V1 works with current stack)
**Enhancement dependencies:** Epic 23 (local LLM upgrade), Epic 29 (multi-tier LLM + cloud)

- **Story 38.1**: Extraction Engine + Fast Confirmation (vertical slice)
- **Story 38.2**: Event Notes + Tags + Batch Extraction
- **Story 38.3**: Multi-Turn Conversation + Enrichment
- **Story 38.4**: Enhanced LLM Modes + NL Queries (optional, depends on Epics 23/29)
- **Story 38.5**: Mount AI Chat Panel in Right Sidebar (last-mile UI wiring — replaces `AiChatSidebar` placeholder with `AIContextualChat`; adds global + contact-detail entry points)

#### Tech Debt Inherited from Epic 23 (Gemma prompts)

Surfaced during story 23-2 code review (2026-04-09). These are not blockers for Epic 38, but the first story that actually wires `buildExtractionPrompt` / the Gemma extraction pipeline into the chat flow should address them:

- **TD-38-A — `truncateText` is byte-naive.** `src/services/kg/intelligence/extraction/prompts.ts:72` uses `String.prototype.substring(0, 8000)`, which can split UTF-16 surrogate pairs (emoji) and provides no guarantee on Gemma's actual token budget for CJK or code input. Fix: iterate graphemes (`Array.from(text).slice(...)`) and/or use a tokenizer-based bound before falling back to char count.
- **TD-38-B — Truncation appends literal `...` inside a JSON-producing prompt.** `prompts.ts:74` does `text.substring(0, maxLength) + '...'`. The ellipsis leaks into the prompt body and can nudge Gemma to echo `...` into the JSON output. Fix: drop the marker, or move it into a comment/metadata line outside the `{input_text}` slot.
- **TD-38-C — Gemma chat-template formatting not applied at prompt layer.** Gemma-3-1B-IT expects `<start_of_turn>user…<end_of_turn><start_of_turn>model` wrapping. `prompts.ts` emits a plain Flan-T5-style instruction string. Verify whether the downstream model runner applies `apply_chat_template` via the transformers.js pipeline; if not, wrap prompts explicitly before production use. This is the highest-quality-impact item.
- **TD-38-D — "Prompt Quality Benchmark" tests are tautological.** `tests/unit/services/kg/intelligence/extraction/prompts.test.ts` asserts that prompt constants contain substrings of themselves — zero signal about extraction quality. Rename the `describe` block to "Prompt Template Contract" (honest) and, when Epic 38 lands, add real inference-backed benchmarks gated behind an integration test tier.
- **TD-38-E — `buildExtractionPrompt` has no production callers yet.** `grep` confirms it's only exercised by tests. Once Epic 38 wires it into the chat pipeline, revisit the 1500→8000 default bump (Story 23-2) with on-device latency + quality measurements on a 1B model.
