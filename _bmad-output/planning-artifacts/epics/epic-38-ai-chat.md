---
epicNumber: 38
title: 'AI Chat — Conversational Knowledge Graph Assistant'
status: 'draft'
dependencies: []
enhancementDependencies: [23, 29]
sourceFile: 'epics-ai-chat.md (BDD authored 2026-04-26)'
---

## Epic 38: AI Chat — Conversational Knowledge Graph Assistant

Users can rapidly capture contact encounters via natural language in the right sidebar chat — type what happened, review a preview card, confirm — contacts created, notes generated, tags applied. Works immediately with the current AI stack (flan-t5-base / heuristic extraction in always-confirm mode); upgrades to smarter conversational mode when Epics 23 (Gemma 3 1B) and 29 (multi-tier LLM) land.

**FRs covered:** FR-AC1 through FR-AC16
**NFRs:** NFR-AC1 (≤2s preview latency on local stack, ≤3s on cloud), NFR-AC2 (i18n via `useTranslation()`), NFR-AC3 (a11y: keyboard-navigable, aria-live), NFR-AC4 (notes are valid Obsidian-parseable markdown), NFR-AC5 (privacy: no data leaves device unless cloud AI opted in), NFR-AC6 (additive — no modifications to existing 7 services / 3 KG tables / existing IPC handlers), NFR-AC7 (snake_case backend / camelCase frontend), NFR-AC8 (NL query patterns reusable by MCP server)
**Hard dependencies:** None (V1 works with current AI stack)
**Enhancement dependencies:** Epic 23 (local LLM upgrade — Gemma 3 1B IT), Epic 29 (multi-tier LLM + cloud)

### Design Principles

1. **Rapid capture is the core value** — one-shot input, fast confirmation, done. Conversation is the fallback, not the default.
2. **Fast confirmation always** — every extraction shows a structured preview card. Confident = single Enter to confirm. Ambiguous = card with disambiguation options. Never auto-execute silently.
3. **Decoupled from Epics 23/29** — V1 works with current AI stack in always-confirm mode. Epics 23/29 unlock smarter extraction and conversational mode as enhancements.
4. **Write path first** — NL queries (reads) are an optional extension, not core to the initial release.
5. **KG integrity over convenience** — wrong data in the KG is worse than an extra confirmation tap.

---

### Story 38.1: Extraction Engine + Fast Confirmation (vertical slice)

As a PersonalFLOW user,
I want to type a natural-language message describing a contact encounter and confirm a structured preview card with one action,
So that I can capture new contacts into the Knowledge Graph in seconds without filling out forms.

**FRs covered:** FR-AC1, FR-AC3, FR-AC4, FR-AC12, FR-AC14
**Depends on:** None (uses existing right-sidebar chat UI shell + current AI stack)

**Acceptance Criteria:**

**Given** the user has the right-sidebar chat open
**When** they type a message containing one contact (e.g., "just met Olivier Schaer, he's at PersonalFLOW")
**And** they submit it (Enter)
**Then** within 2 seconds (NFR-AC1) a structured preview card renders below their message
**And** the card shows: proposed contact (first/last name, company if mentioned, role if mentioned), an "Existing match?" indicator (none / partial / exact), and a single primary action button labelled per i18n key `chat.preview.confirm`

**Given** an extraction with high confidence and no existing-contact match
**When** the preview card is displayed
**Then** pressing Enter (or clicking the confirm button) creates the contact entity in the KG via the existing `kg:entity:create` IPC channel
**And** an observation is recorded on the entity capturing the original chat message as source provenance
**And** the chat replaces the preview card with a confirmation message linking to the new contact

**Given** an extraction where the proposed name partially matches an existing contact (e.g., same first name, different company)
**When** the preview card is displayed
**Then** the card surfaces the existing candidate(s) with a "Link to existing" vs "Create new" choice (FR-AC3)
**And** confirming "Link to existing" attaches new observations to the matched entity rather than creating a duplicate
**And** confirming "Create new" creates a fresh entity and records that the user explicitly chose to disambiguate (audit observation)

**Given** the user submits a message with insufficient information (e.g., "met someone from Google")
**When** the extraction runs
**Then** the chat responds with a clarifying question (FR-AC14) keyed via i18n (e.g., `chat.clarify.missingName`) rather than refusing or silently dropping the message
**And** the user's next message in the same session is treated as enrichment of the pending extraction, not a new one

**Given** V1 ships before Epic 23 (Gemma upgrade)
**When** the extraction service runs
**Then** it uses the existing AI provider (flan-t5-base via `AIProviderManager`) or heuristic regex extraction as fallback (FR-AC12)
**And** the system never auto-executes silently — every extraction surfaces a preview card requiring user confirmation

**Given** the chat UI on any extraction
**When** rendered
**Then** all user-facing strings use `useTranslation()` (NFR-AC2)
**And** the preview card is keyboard-navigable (Tab order, Enter to confirm, Escape to dismiss) (NFR-AC3)
**And** new chat messages and preview cards announce via `aria-live="polite"` regions for screen readers
**And** color is never the sole signal for confidence/match state — icon + label always accompany color

**Given** the new extraction service
**When** integrated
**Then** it lives in a new service file (e.g. `src/services/kg/chat/ChatExtractionService.ts`) following snake_case backend conventions (NFR-AC7)
**And** it does NOT modify any existing service in `src/services/kg/` or any existing IPC handler (NFR-AC6) — only new IPC channels under `kg:chat:*` are added
**And** the service is privacy-pure: extraction happens on-device unless Epic 29 cloud AI is later opted in (NFR-AC5)

**Given** the tech debt inherited from Epic 23 (TD-38-A through TD-38-E)
**When** Story 38.1 wires `buildExtractionPrompt` into the chat pipeline
**Then** TD-38-A (grapheme-aware truncation), TD-38-B (no literal `...` in JSON-producing prompts), and TD-38-C (Gemma chat-template wrapping verified) are addressed in this story
**And** TD-38-D (rename tautological "Prompt Quality Benchmark" tests to "Prompt Template Contract") is addressed
**And** TD-38-E (revisit 1500→8000 truncation default with on-device latency measurements) is documented as a follow-up but does not block 38.1

---

### Story 38.2: Event Notes + Tags + Batch Extraction

As a PersonalFLOW user,
I want to extract multiple contacts from a single message and have an Obsidian-style event note generated automatically with tags I can review,
So that I can capture a whole meeting or dinner in one chat turn without losing the event context.

**FRs covered:** FR-AC2, FR-AC6, FR-AC7, FR-AC8
**Depends on:** Story 38.1 (extraction engine + preview card)

**Acceptance Criteria:**

**Given** the user submits a message containing two or more contacts (e.g., "Met Sarah Chen from Acme and Tom Liu from Databricks at YC dinner")
**When** the extraction runs
**Then** the preview card lists all detected contacts as separate rows (FR-AC2), each with its own match indicator and create/link choice
**And** within 2 seconds (NFR-AC1) the card is rendered with all contacts and the proposed event metadata (event name, date, location if extractable)
**And** the user can confirm the entire batch with one action, OR uncheck individual contacts to exclude them before confirming

**Given** a confirmed batch extraction with an event context
**When** the user confirms
**Then** a markdown note is generated in the userData `notes/` directory using the format `YYYY-MM-DD-<event-slug>.md` (FR-AC7)
**And** the note contains: a `# YYYY-MM-DD — <Event Name>` heading, an "Attendees" section listing each contact as `[[Contact Name]]` Obsidian wikilinks, and a copy of the original chat message as the source quote
**And** the note is valid markdown parseable by Obsidian (NFR-AC4) — front-matter is YAML, wikilinks use `[[...]]`, no rendering-only HTML

**Given** an event note has been generated
**When** the contacts are persisted in the KG
**Then** each contact entity carries a `note_path` observation referencing the note file path (FR-AC8)
**And** a `mentioned_in` relation is created between each contact and a synthetic Note entity (or an Event entity) — whichever pattern is consistent with the existing observation/relation model
**And** a user can navigate from any contact's profile to the originating note via the relation

**Given** a message implies tags (e.g., "...at YC dinner" → `yc-dinner`, `dinner`, `2026-investor-network`)
**When** the preview card is shown
**Then** for each proposed tag, the card distinguishes "existing tag (will reuse)" vs "new tag (will create on confirm)" (FR-AC6)
**And** the user can deselect any tag before confirming
**And** new tags are only created in the KG after explicit user confirmation — never silently

**Given** any user-facing string in the batch preview, the note generator, or the tag chooser
**When** rendered
**Then** it uses `useTranslation()` (NFR-AC2) — no hardcoded strings
**And** the batch preview is keyboard-navigable (NFR-AC3) — Tab through contact rows, Space to toggle inclusion, Enter to confirm batch

**Given** the note-generation service
**When** implemented
**Then** it lives in a new service file (e.g. `src/services/notes/EventNoteService.ts`) and does NOT modify existing services or IPC handlers (NFR-AC6)
**And** notes are written via the standard userData path (`app.getPath('userData')/notes/`), respecting platform conventions
**And** privacy is preserved (NFR-AC5): notes never leave the device unless the user has separately exported them

---

### Story 38.3: Multi-Turn Conversation + Enrichment

As a PersonalFLOW user,
I want to enrich a contact I just created by adding more details in a follow-up message and append more attendees to the same event,
So that I can build up rich context across a real conversation without re-typing or duplicate-creating.

**FRs covered:** FR-AC5, FR-AC9, FR-AC10, FR-AC11
**Depends on:** Stories 38.1 (single extraction) and 38.2 (event notes)

**Acceptance Criteria:**

**Given** the user has just created a contact in the current chat session (e.g., "just met Olivier Schaer")
**When** they send a follow-up message in the same session referring to the same person (e.g., "He's the CEO of NewCo, add olivier@newco.com")
**Then** the system identifies the referent from session context (pronoun resolution + recency) (FR-AC5, FR-AC10)
**And** the preview card shows an "Enrich existing contact: Olivier Schaer" header rather than proposing a new contact
**And** confirming applies the new fields (role: CEO, company: NewCo, email: olivier@newco.com) as updates/observations on the existing entity

**Given** the user is ambiguous about which existing session contact they mean (multiple candidates)
**When** the follow-up extraction runs
**Then** the preview card asks which contact to enrich, listing the recent session contacts as choices
**And** never silently picks one — user must explicitly select

**Given** an event note was generated earlier in the session (e.g., `2026-04-26-yc-dinner.md`)
**When** the user sends a follow-up adding more people to the same event (e.g., "Forgot to mention, Maya was also there")
**Then** the system appends the new attendee(s) to the existing note's "Attendees" section rather than creating a new note (FR-AC9)
**And** the new contacts get the same `mentioned_in` relation to the existing event/note entity
**And** the original note's last-modified observation is updated to reflect the append

**Given** any chat session
**When** a message is sent or received
**Then** the message and its associated extraction outcome (created entity IDs, note path, tag IDs, or "discarded") are persisted to local storage (FR-AC11)
**And** the user can re-open the chat sidebar and scroll back through past sessions
**And** session history persistence is local-only (NFR-AC5) — no remote sync unless the user opts in to a future feature

**Given** the conversational context window
**When** managed across turns
**Then** the system retains at minimum the last 10 turns OR 4,000 tokens (whichever is smaller) for referent resolution
**And** when context is trimmed, older turns are dropped FIFO; the user is not notified (this is an internal optimization)
**And** referent resolution failures gracefully degrade to a clarifying question (FR-AC14) rather than guessing

**Given** the multi-turn UI
**When** rendered
**Then** all strings use i18n (NFR-AC2)
**And** chat messages use semantic HTML (`<ol>` of `<li role="listitem">`) with proper aria-live regions (NFR-AC3)
**And** the conversation maintains visible session boundaries (e.g., a "New session" divider when the user starts fresh after a break)

---

### Story 38.4: Enhanced LLM Modes + NL Queries (optional)

As a PersonalFLOW user,
I want to query my Knowledge Graph in natural language ("Who did I meet last week?", "Show me contacts at Google") and use a smarter conversational mode when better LLMs are available,
So that I can read from the graph as fluently as I write to it, and get richer extraction quality when my hardware/preferences allow.

**FRs covered:** FR-AC13, FR-AC15, FR-AC16
**Depends on:** Stories 38.1, 38.2, 38.3 + Epic 23 (Gemma 3 1B IT) AND/OR Epic 29 (multi-tier LLM)
**Status:** Optional — ships only when at least one of Epic 23 or Epic 29 is available

**Acceptance Criteria:**

**Given** Epic 23 has shipped (Gemma 3 1B IT available locally)
**When** the chat extraction service initializes
**Then** the active provider switches from flan-t5-base to Gemma 3 1B IT for extraction (FR-AC13)
**And** the preview card includes a confidence score field that reflects Gemma's improved disambiguation quality
**And** preview latency remains within the NFR-AC1 budget (≤2s on local stack)

**Given** Epic 29 has shipped (multi-tier LLM with cloud opt-in)
**And** the user has explicitly opted in to cloud AI in Privacy Settings
**When** the chat is in conversational mode
**Then** the system can use a cloud LLM (Claude / OpenAI via Vercel AI SDK) for richer multi-turn extraction (FR-AC13)
**And** preview latency stays within the NFR-AC1 cloud budget (≤3s, excluding network latency)
**And** Epic 29's privacy middleware is enforced — PII routing rules apply, no contact data leaves the device unless the user explicitly opted in (NFR-AC5)
**And** the UI displays a clear indicator when cloud mode is active (e.g., a cloud icon next to the chat input)

**Given** the user types a natural-language query (read intent) instead of a capture (write intent)
**When** the message is parsed
**Then** the system classifies intent (read vs write) and routes read intents to a query pipeline rather than the extraction pipeline (FR-AC15)
**And** for queries like "Who did I meet last week?" the system returns a list of contacts whose `last_interaction` observation falls in that window
**And** for queries like "Show me contacts at Google" the system returns contacts with a `works_at` relation to a Company entity matching "Google"
**And** results are displayed inline in the chat as a clickable list, each item linking to the contact's profile

**Given** the NL-to-KG query pipeline
**When** implemented
**Then** the query patterns (intent classifier + parameter extractor + KG query template) are encapsulated in a service module reusable by Epic 32's MCP server (FR-AC16, NFR-AC8)
**And** the same service can be invoked from the chat pipeline AND from the MCP server's tool handlers without duplication
**And** unit tests cover the intent classifier independently of the chat UI

**Given** the read pipeline returns no results
**When** displayed
**Then** the chat shows a helpful empty state ("No contacts matched 'Google' — did you mean 'Alphabet'?" or similar) using i18n keys (NFR-AC2)
**And** never falls back to a generic "error" — always actionable

**Given** the user is not on Epic 23 OR Epic 29
**When** Story 38.4 features are accessed
**Then** the smarter modes are gracefully unavailable (the UI either hides the cloud toggle or shows it disabled with an explanatory tooltip)
**And** Stories 38.1, 38.2, 38.3 continue to work fully with the V1 stack

---

### Tech Debt Inherited from Epic 23 (Gemma prompts)

Surfaced during story 23-2 code review (2026-04-09). Story 38.1 addresses **TD-38-A, TD-38-B, TD-38-C, TD-38-D** when wiring `buildExtractionPrompt` into the chat pipeline. **TD-38-E** is a follow-up tracked separately.

- **TD-38-A — `truncateText` is byte-naive.** `src/services/kg/intelligence/extraction/prompts.ts:72` uses `String.prototype.substring(0, 8000)`, which can split UTF-16 surrogate pairs (emoji) and provides no guarantee on Gemma's actual token budget for CJK or code input. Fix: iterate graphemes (`Array.from(text).slice(...)`) and/or use a tokenizer-based bound before falling back to char count.
- **TD-38-B — Truncation appends literal `...` inside a JSON-producing prompt.** `prompts.ts:74` does `text.substring(0, maxLength) + '...'`. The ellipsis leaks into the prompt body and can nudge Gemma to echo `...` into the JSON output. Fix: drop the marker, or move it into a comment/metadata line outside the `{input_text}` slot.
- **TD-38-C — Gemma chat-template formatting not applied at prompt layer.** Gemma-3-1B-IT expects `<start_of_turn>user…<end_of_turn><start_of_turn>model` wrapping. `prompts.ts` emits a plain Flan-T5-style instruction string. Verify whether the downstream model runner applies `apply_chat_template` via the transformers.js pipeline; if not, wrap prompts explicitly before production use. This is the highest-quality-impact item.
- **TD-38-D — "Prompt Quality Benchmark" tests are tautological.** `tests/unit/services/kg/intelligence/extraction/prompts.test.ts` asserts that prompt constants contain substrings of themselves — zero signal about extraction quality. Rename the `describe` block to "Prompt Template Contract" (honest) and, when Epic 38 lands, add real inference-backed benchmarks gated behind an integration test tier.
- **TD-38-E — `buildExtractionPrompt` has no production callers yet.** `grep` confirms it's only exercised by tests. Once Epic 38 wires it into the chat pipeline, revisit the 1500→8000 default bump (Story 23-2) with on-device latency + quality measurements on a 1B model.
