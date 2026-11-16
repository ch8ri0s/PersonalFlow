# ADR-0060: Header-only email envelope as an optional plugin capability, with tag-link suggestions modeled as relationship suggestions

**Status:** Accepted
**Date:** 2026-06-10
**PR:** #518
**Renumbered:** committed as ADR-0001 alongside 0001-ephemeral-inferred-connections (older, PR #494, keeps 0001); given this number on 2026-11-13. Nothing cited it as ADR-0001.

## Context

Epic 46 needs to infer contact↔contact links from the tags that appear in email subjects and calendar event titles, while honoring two hard constraints:

1. **Privacy (NFR-EM1): header-only.** The feature must never read message bodies, snippets, attachments, or BCC. This boundary has to survive future edits by people who don't know the constraint exists — a comment is not enough.
2. **No schema churn.** The output is an AI suggestion the user explicitly approves before anything touches the Knowledge Graph (FR34, confirmation-always). The `ai_suggestions` table and its `suggestion_type` CHECK constraint already exist; adding a migration for a new suggestion kind would be avoidable risk.

A third pressure: the same matching pipeline must serve two sources (Gmail email headers today, calendar events now, Outlook later) without forking the workflow per source. Plugins access core services only through `IPluginContext`, and `src/plugins/core/types.ts` is enforced as a pure-type module by a purity test.

## Decision

- **Introduce a header-only `EmailHeaderEnvelope` contract and an optional `IEmailHeaderEmittingPlugin` capability** in `src/plugins/core/`. A connector plugin (Gmail today, Outlook later) emits one normalized envelope per message; non-mail plugins simply don't implement the capability. The envelope carries only `messageId`, `internalDate`, `subject`, `fromEmail`, `toEmails`, `ccEmails`, `sourcePlugin` — body/snippet/attachment/BCC fields are deliberately absent, making the privacy boundary a **type-level invariant**: any attempt to read body data becomes a visible, review-failing diff everywhere downstream.
- **Adapt calendar events into the same envelope** via `calendarEventToEnvelope` (title→subject, organizer+attendees→from+to), so a single `EmailMetadataTagWorkflow` serves both sources through one matcher/suggestion pipeline.
- **Keep the runtime `isEmailHeaderEmitter` type guard out of `types.ts`** (it lives in a sibling `emailHeaderEmitter.ts`, re-exported from `index.ts`) to satisfy the pure-types purity test.
- **Model the output as `suggestion_type='relationship'` + `payload.kind='tag_link'` + `source_context='email_metadata_v1'`** — reusing the existing CHECK-allowed `relationship` type, so **no DB migration is required**. On approval, `SuggestionWorkflowService` intercepts `tag_link` suggestions and creates a `tagged_with` relation between the (already-existing) contact and tag, stamped with provenance, instead of routing through the generic create-entity path.

## Consequences

- The privacy guarantee is now enforced by the compiler and code review rather than by discipline; widening the envelope is a high-visibility change.
- One workflow + one matcher covers email and calendar, and Outlook can be added by emitting envelopes — no pipeline fork.
- Zero migration cost for the new suggestion kind, at the price of a slightly overloaded `relationship` suggestion type that now branches on `payload.kind` in the approval path. Future relationship-suggestion kinds must follow the same `payload.kind` discriminator convention.
- Because `AISuggestionRepository.update()` only persists status fields, the workflow can't rewrite an existing pending suggestion's payload/confidence; cross-batch evidence is merged in-memory and an already-pending (contact, tag) pair is a dedup-skip. Live IPC triggering, OAuth-backed envelope sources, and the inbox UX (Stories 46.4–46.8) remain follow-up work.

## Alternatives considered

- **A new dedicated `suggestion_type` (e.g. `tag_link`)** — rejected: requires a migration to widen the CHECK constraint for no behavioral gain, since the approval handler already branches on payload shape.
- **A bespoke calendar tag pipeline separate from email** — rejected: duplicates the matcher, denylist, confidence, and dedup logic; the envelope adapter collapses both to one tested path.
- **Putting the `isEmailHeaderEmitter` guard directly in `types.ts`** — rejected: the purity test text-scans that file for runtime declarations and would fail.
