---
title: 'Story 95.7: Assistants propose relations'
type: 'feature'
created: '2026-12-30'
status: 'done'
baseline_commit: '1f11aa010f7fbad4f277220e0f3cde86b028a584'
route: 'dispatch'
review_loop_iteration: 0
story_key: '95-7-assistants-propose-relations'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-95-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: '46e8030aab8d5393ec2e96a53cc3ee4e25da06ec'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Assistants cannot suggest who knows whom. `link-contacts` would write a relation directly, so it is not served, and nothing in Suggestions can show or accept a relation proposal.

**Approach:**

- `link-contacts` becomes a served proposal tool. It writes a `new_relation` suggestion, never a relation.
- Suggestions shows "{A} {type wording} {B}" with the assistant's context.
- Accept creates the relation under the 95.1 rules. Dismiss uses the existing dismiss.

## Boundaries & Constraints

**Always:**

- **Proposal only:** `link-contacts` writes one `ai_suggestions` row and no relation, under any grant (AD-23; `direct` counts as propose, `off` stays `TOOL_OFF`). It follows the `add-contact` pattern:
  - `source_context = 'agent:<host_id>'`;
  - `payload.provenance` (host, session, tool, origin, at);
  - confidence `AGENT_PROPOSAL_CONFIDENCE`;
  - the pending cap;
  - the `'suggestion'` announce.
- **Payload:** `{from_id, to_id, relation_type, context?, provenance}`.
- **Refused before any write:**
  - a type outside `PERSON_RELATION_TYPES`, by the schema; the old `met_at`/`works_at`/`formerly_at` are dropped from the tool;
  - an endpoint that is not a live, in-scope Contact;
  - `from_id === to_id`;
  - a pair whose fact is already recorded under the 95.1 duplicate rule (same, reverse or inverse, current or ended). This one answers "already recorded" and writes nothing.
- **One applier:** `new_relation` gets its own kind and is the only applier for it.
  - Accept calls `createRelation` with `properties.context` and `ctx.actor` as actor (`agent:<host_id>` for an assistant proposal, as every other applier stamps since 77.6), under every 95.1 rule.
  - A duplicate at accept time marks the suggestion approved with no relation written and reports `duplicate` (the existing relation, worded like the 95.2 notice).
  - Any other refusal leaves it pending and shows the error. Unknown kinds still throw `UnknownSuggestionKindError`.
- **Dismiss:** the existing `suggestion:dismiss` (status `dismissed`). No relation is written. The email blocklist side effect does not apply, since the payload has no emails.
- **Card:** the row reads "{A} {type wording from A's side} {B}", both names linked, with the existing `SuggestionSourceLine` and the context text. States: pending, accepted, dismissed, and a duplicate accepted as a no-op. Strings are in en and fr.
- **Assistant docs:** they say an assistant can propose a link that the user accepts in Suggestions. Regenerate the skill and the snapshot, and the parity and sync tests pass.

**Never:**

- New migrations: `new_relation` already exists in the DB CHECK and in `SuggestionType`.
- Serving `remove-relation`.
- Proposals for ending or deleting relations.

## I/O & Edge-Case Matrix

| Scenario         | Input / State                                         | Expected Output / Behavior                                   | Error Handling      |
| ---------------- | ----------------------------------------------------- | ------------------------------------------------------------ | ------------------- |
| Propose          | granted host; Ana, Ben; `colleague_of`                | one pending `new_relation` row, no relation, `proposed(id)`  | N/A                 |
| Direct grant     | grant `direct`                                        | still a proposal                                             | N/A                 |
| Bad type         | `works_at`                                            | schema refusal, no row                                       | validation error    |
| Non-person       | `to_id` a Company                                     | refused, no row                                              | "Contact not found" |
| Self             | `from_id === to_id`                                   | refused, no row                                              | refusal             |
| Already recorded | Ana `colleague_of` Ben exists (or ended, or reversed) | no row; answer "already recorded"                            | refusal             |
| Pending cap      | cap reached                                           | no row                                                       | `pending_cap`       |
| Accept           | pending proposal                                      | relation created; suggestion approved; both profiles update  | N/A                 |
| Accept duplicate | relation added meanwhile                              | approved, no new relation, the user told "Already recorded…" | N/A                 |
| Dismiss          | pending                                               | `dismissed`, no relation                                     | N/A                 |
| Unknown kind     | approve a row of an unregistered kind                 | throws `UnknownSuggestionKindError`                          | as today            |
| remove-relation  | `tools/list` / call                                   | absent / `NOT_AVAILABLE_TO_HOSTS`                            | as today            |

</frozen-after-approval>

## Code Map

- `src/mcp/catalog/served.ts` (:30) -- add `'link-contacts'` to `LEDGER_SERVED_WRITE_TOOLS`. Update the pins: `agentDispatcher.test.ts:233-235`, `ledgerCatalog.test.ts:35-49,84-85` and `collectSkillCatalog.test.ts:25-36` (`remove-relation` stays in the unserved list).
- `src/mcp/catalog/relationshipEntries.ts` (:43-64) -- the propose description. `type: z.enum(PERSON_RELATION_TYPES)`; leave `LINK_RELATION_TYPES` in `vocabularies.ts:52` only if something else uses it, otherwise remove it.
- `src/mcp/plugins/relationships/tools/linkContacts.ts` -- `(args, {scope, caller})`. Keep `loadContact` (:18-35). Add the self and duplicate checks, the latter through the 95.1 rule (`personRelationRules.ts`, read-only), then a new `relationships/relationProposal.ts` that writes through `aiSuggestionRepository.createWithinPendingCap` like `createContactProposal` (`proposeContact.ts:406-436`). Reuse `proposalSource` (`contactProposalInput.ts:145-163`) or extract its agent part to `agentProposal.ts`. `requires` drops `relationshipService` if it is no longer needed for writes.
- `src/services/kg/workflows/suggestionApproval/suggestionKinds.ts` -- `new_relation` in `SUGGESTION_KINDS`, `AGENT_MAY_PROPOSE: true`, and its own case in `resolveByShape` (:113-143).
- NEW `src/services/kg/workflows/suggestionApproval/relationProposalApproval.ts` -- the applier (shaped like `jobChangeHintApproval.ts`), registered in `SUGGESTION_APPLIERS` (`suggestionAppliers.ts:349-375`). Use `deps.relationshipService.createRelation` and `applierPrimitives.ts` (:20-46). The duplicate branch reads the refusal `code === DUPLICATE_RELATION_CODE` and its `details`.
- `src/services/kg/workflows/suggestionApproval/SuggestionApproval.types.ts` (:20-27) -- `ApprovalResult.duplicate?`. Check `SuggestionWorkflowService.executeApproval` (:175) passes it through.
- Renderer:
  - `hooks/ai/useSuggestions.ts` -- `SuggestionType` gets `new_relation` (:26-33). The approve toast (:244-291) branches on `duplicate`. Keep the file within the lint limit.
  - `electron/validation/suggestionSchemas.ts` (:9-15) -- the filter enum.
  - `SuggestionCard.tsx` (487 lines) -- `typeLabelKeys` and the display maps; the body is a NEW `RelationProposalLine.tsx`.
  - `SuggestionTypeIcons.tsx` -- an icon.
  - Wording: reuse `relationTypes.<type>.from` and `contacts.relationships.duplicate`; new `suggestions.relation.*` en/fr.
- `src/mcp/skill/SKILL.template.md` (:76-81, :190-196) and `src/mcp/catalog/serverInstructions.ts` (:56, :68) -- the proposing group covers both tools. Then run `npm run mcp:skill:gen` and `npm run mcp:snapshot:gen`.
- Tests: `linkContacts.test.ts` (rewrite), the applier unit test, `suggestionKinds` tests, `SuggestionCard` tests, `serverInstructions.test.ts`, the catalog snapshot, and a NEW `tests/integration/relation-proposals.integration.test.ts` (migrated DB: every matrix row through the tool handler and `SuggestionWorkflowService`).

## Tasks & Acceptance

**Execution:**

- [x] `served.ts`, `relationshipEntries.ts`, `linkContacts.ts`, `relationProposal.ts` + tests -- the served proposal tool.
- [x] `suggestionKinds.ts`, `relationProposalApproval.ts`, `suggestionAppliers.ts`, types + tests -- the applier.
- [x] Renderer files + en/fr + tests -- the card row, the duplicate toast.
- [x] Skill template, server instructions; regenerate the skill and the snapshot.
- [x] `tests/integration/relation-proposals.integration.test.ts` -- the matrix on a migrated DB.

**Acceptance Criteria:**

- Given a granted assistant, when it calls `link-contacts`, then the inbox shows "{A} {type} {B}" with its context, Accept puts the relation on both profiles, and no relation existed before Accept.
- Given the served catalog, then `link-contacts` is listed as a proposal tool and `remove-relation` is absent.

## Implementation Notes

- Dismiss maps "archives" onto the existing `dismissed` status (the Dismissed filter), not a new path.

## Spec Change Log

- 2026-12-30 (review): the applier stamps `ctx.actor`, not the user, so an accepted assistant relation keeps its `agent:<host_id>` attribution like every other applier (bad_spec, Blind Hunter #2). `link-contacts` also refuses `already_pending` and `dismissed` like `add-contact`, under "follows the `add-contact` pattern".

## Review Triage Log

Reviewers: Blind Hunter (12), Edge Case Hunter (9), Verification Gap (4 + 1). Merged duplicates are listed once.

| #   | Finding                                                                                                                                                    | Verdict | Route                                                                                                                                                      |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `relationProposal.ts` reaches `aiSuggestionRepository` outside `tools/`, so the "may only shrink" guard in `catalogBindings.test.ts` misses it (all three) | high    | patch: scan every plugin file, map helpers to their tool, add the `link-contacts` pair explicitly, fix the two-reach prose in `handlerTypes.ts`/`types.ts` |
| 2   | Repeat and dismissed proposals are queued again; `add-contact` refuses `already_pending`/`dismissed` (BH1, ECH1-2)                                         | high    | patch                                                                                                                                                      |
| 3   | Applier stamps `ctx.user_id`; every other applier stamps `ctx.actor` (BH2)                                                                                 | high    | patch + bad_spec                                                                                                                                           |
| 4   | `origin` hard-coded, so every proposal says "from pasted content" (BH5)                                                                                    | medium  | patch: optional `origin` like `add-contact`                                                                                                                |
| 5   | `context` has no length cap and later reaches other assistants (BH7)                                                                                       | medium  | patch: `.max()` matching the existing free-text limits                                                                                                     |
| 6   | `findRecordedPersonFact` fails open when an endpoint re-read is empty (BH6)                                                                                | medium  | patch: refuse instead of "nothing recorded"                                                                                                                |
| 7   | Description says "in either direction" for directed types without an inverse (BH8)                                                                         | medium  | patch + regenerate skill/snapshot                                                                                                                          |
| 8   | `new_relation` and `relationship` share the "Relationship" label (BH9)                                                                                     | low     | patch: "Proposed link" / "Lien proposé"                                                                                                                    |
| 9   | Empty-state copy still says contacts only (BH11)                                                                                                           | low     | patch (broken window)                                                                                                                                      |
| 10  | Card links "Unnamed" to a missing contact (BH12, ECH6)                                                                                                     | low     | patch: plain text when the label is missing                                                                                                                |
| 11  | No test for `new_relation` through the `suggestion:list` schema (VG)                                                                                       | medium  | patch                                                                                                                                                      |
| 12  | `existing` never runs through the response filter in tests (VG)                                                                                            | medium  | patch                                                                                                                                                      |
| 13  | Duplicate toast not tested through `useSuggestions.approveSuggestion` (VG)                                                                                 | medium  | patch                                                                                                                                                      |
| 14  | Stale endpoint at accept shows raw English validator text and never clears (BH4, ECH3-4)                                                                   | medium  | defer DW-1334 (every kind surfaces `result.error` raw today)                                                                                               |
| 15  | Bulk approve says nothing about duplicates accepted as no-ops (BH10)                                                                                       | low     | defer DW-1335                                                                                                                                              |
| 16  | Malformed payload card still offers Approve (ECH5)                                                                                                         | low     | reject: approve throws and shows the error, same as other kinds                                                                                            |
| 17  | Archived/deferred card loses its outcome (ECH7)                                                                                                            | low     | reject: shared with every kind                                                                                                                             |
| 18  | Profiles announced before a rollback (ECH9)                                                                                                                | false   | reject: `GraphChangePort` drops emissions on ROLLBACK inside a `TransactionManager` scope (AD-28)                                                          |

Patch notes: `add-contact` takes no `origin`, so #4 reuses `propose-contact`'s optional `origin` (its helper moved to `defineAgentTool.ts` to avoid an import cycle). No existing free-text cap applied, so #5 adds `LINK_CONTEXT_MAX_CHARS = 2000` in `vocabularies.ts`. The #2 reads first imported `SuggestionStatus` from `repositories/`, which `agent-surface-boundary.test.ts` refused; it is now a local literal union. After patches: typecheck, lint, components, repo coverage, i18n and the graph-change ratchet pass; full vitest 1840 files, 29428 tests passed.

## Verification

**Commands:**

- `npm run typecheck && npm run lint && npm run check:components && npm run validate:i18n && npm run check:graph-change-ratchet` -- expected: all pass
- `npx vitest run tests/unit/mcp tests/unit/electron/main/agentDispatcher tests/integration/relation-proposals.integration.test.ts tests/unit/components/suggestions` -- expected: pass
