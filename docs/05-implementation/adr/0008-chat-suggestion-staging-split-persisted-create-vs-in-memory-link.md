# ADR-0008: Chat suggestion staging split — persisted `create` proposals vs in-memory `link` staging

**Status:** Accepted
**Date:** 2026-07-06
**PR:** #587

## Context

The AI-chat extraction flow (Epic 38) is two-phase: the extract handler returns proposal cards to the renderer, and a later `kg:chat:confirm-suggestion` call applies the one the user accepts. As shipped, the extract leg fabricated `randomUUID()` suggestion ids that were never stored anywhere, so every confirm failed at runtime with "Suggestion not found" — the confirm handler had nothing to resolve against.

Fixing this forced a decision about where proposed suggestions live between propose and confirm. A single answer doesn't fit both proposal kinds: the existing persisted pipeline (`AISuggestionRepository` + `SuggestionApprovalService`) is built so that *approving* a suggestion creates a new entity. That is correct for `action: 'create'` proposals but exactly wrong for `action: 'link'` proposals, whose whole point is to attach to an existing entity without any KG write.

## Decision

Chat suggestion staging is split by confirm semantics:

- **`create` proposals persist** at extract time via `SuggestionApprovalService.createSuggestion`, joining the standard AISuggestion approval pipeline. Confirm approves the persisted suggestion, which performs the entity creation.
- **`link` proposals stage in-memory** in `src/services/kg/chat/ChatLinkStaging.ts` — a module-scope Map keyed by suggestion id with a 30-minute TTL and a 1000-entry insertion-order cap. Confirm resolves the staged entry to the existing entity id and performs **no KG mutation**; confirm/dismiss consumes the entry.

`ChatLinkStaging` deliberately mirrors `ChatEnrichmentService`'s staged-enrichment pattern (TTL + LRU-ish cap), making in-memory TTL staging the established convention for chat proposals whose confirmation must not write to the graph.

## Consequences

- Every id the extract handler returns is now resolvable by the confirm handler — the propose→confirm contract is structural, not incidental.
- Link and enrichment confirmations are memory-only: they do not survive an app restart. Restored preview cards can still show live Confirm buttons; confirm after restart fails gracefully (documented follow-up in the story records). Anything that must survive a restart has to go through the persisted pipeline.
- Stale staged links self-expire (TTL) and the store is bounded (cap), so the main process cannot leak unbounded staging state across long sessions.
- Future chat proposal kinds must pick a side explicitly: persist if confirming creates/mutates KG data, stage in-memory if confirming only references existing data.

## Alternatives considered

- **Persist `link` proposals in `AISuggestionRepository` too:** rejected — the approval pipeline creates a new entity on approve, producing a duplicate instead of a link; bending the pipeline with a link-type branch would complicate a well-understood contract for a proposal kind that needs no durability.
- **Keep returning unstaged ids and have confirm re-run extraction/matching:** rejected — re-extraction is nondeterministic (LLM-backed) and could confirm something different from what the user saw.
- **A new persisted table for staged links:** rejected as overweight — links need minutes of lifetime, not durability, and TTL+cap in memory matches the existing enrichment staging convention.
