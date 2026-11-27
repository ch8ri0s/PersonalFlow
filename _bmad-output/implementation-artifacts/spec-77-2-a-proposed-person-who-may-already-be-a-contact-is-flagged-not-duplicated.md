---
title: 'Story 77.2 — A proposed person who may already be a contact is flagged, not duplicated'
type: 'feature'
created: '2026-11-27'
status: 'draft'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-77-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-77-1-every-agent-proposal-says-which-agent-sent-it-and-asking-first-becomes-the-default.md'
  - '{project-root}/src/services/kg/CLAUDE.md'
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `propose-contact` refuses an exact email match, but a near-duplicate (same person, different address or spelling) goes into the Inbox unmarked. Approving it creates a second contact. Agent proposals also infer no company from the email domain, and on approval an unmatched company is always created anew, even when one with that domain exists.

**Approach:**
- **Scoring:** before queuing, score the proposed person against existing contacts with the dedup engine, inside the agent's read scope.
- **Flag:** a pair at or above the review band marks the proposal `possible_duplicate_of` an existing contact. The Inbox card then offers Open existing, Keep as new, and Merge into existing.
- **Company:** infer it from a hint or a non-public domain. On acceptance, link an existing company or create one.

## Boundaries & Constraints

**Always:**
- **Scoring.**
  - Candidates come from the existing `DuplicateSearchService.findDuplicates` and are filtered through `AgentReadService.filterInScope`. Each one is scored with `scoreBestMatchCandidate` / `UnifiedDedupMatcher.scorePair`.
  - "At or above review" means the matcher's band is not `no_match`. The threshold is read from `DeduplicationConfig.ts`, never copied.
  - Sensitive and system entities are never matched or named.
  - The matcher is wired into `AgentHandlerServices` for both the ledger pack and the headless path.
- **Result.** A flagged proposal returns `proposed` with `possible_duplicate_of: <entity id>`. The payload stores `possible_duplicate_of: <entity id>` only, never the existing contact's name. An exact email match returns `refused` / `already_contact` with the contact id, as 77.1 already does.
- **Failure.** If scoring throws, the proposal is still queued without the flag. The failure is logged without the address: `sanitizeEmail` at most, lazy logger import per the file's constraint.
- **Company.**
  - A `company_name` hint, or a non-public email domain (`CompanyExtractionService.extractCompanyFromEmail`, `isPublicEmailProvider`), fills `payload.company`. A public domain with no hint infers nothing.
  - On approval, `linkCompany` first looks the company up (`matchCompanyInKG`: by domain, then by name). It links a match, otherwise creates one. Both happen in the same approval transaction and emit through the port, via the existing `openGraphChangeScope`.
- **Card.**
  - A flagged card reads "Possible duplicate of {name}". The name is resolved at render time from the entity id; if the entity no longer exists, the card reads "an existing contact".
  - **Open existing** navigates to `/contacts/:id`. **Keep as new** approves the proposal as a new contact, the existing approve path. **Merge into existing** opens the console's merge review (see Open Question).
  - A merge never runs from the agent or from the card itself.
  - The inferred company shows on the card.
  - en/fr parity, `aria-label` on icon buttons, stable keys, no new `check:components` violation.

**Never:**
- An automatic merge, or a merge triggered by an agent.
- Batch proposals (77.3) or write-tool routing (77.4/77.5).
- Changing dedup thresholds or the scoring model.
- Storing the matched contact's name in the payload.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Near-duplicate | "Jon Smith", new email; "John Smith" exists (review band) | `proposed` + `possible_duplicate_of: <id>`; card "Possible duplicate of John Smith" | N/A |
| No match | unrelated person | `proposed`, no flag | N/A |
| Exact email | email on an existing contact | `refused` / `already_contact` + contact id | N/A |
| Hidden match | best match is a Sensitive contact | no flag, and the name is never revealed | N/A |
| Scoring fails | matcher throws | `proposed`, no flag; failure logged without the address | logged |
| Company hint | `company_name: "Acme"` | card shows Acme; on approval links Acme if it exists, else creates it | N/A |
| Corporate domain | `jane@acme.ch`, no hint | company inferred from `acme.ch`; matched by domain on approval | N/A |
| Public domain | `jane@gmail.com`, no hint | no company | N/A |
| Open existing | flagged card | navigates to the existing contact | N/A |
| Keep as new | flagged card | approved as a new contact | N/A |
| Matched contact deleted | flag points to a deleted entity | card reads "an existing contact"; Open existing and Merge disabled | N/A |

</frozen-after-approval>

## Open Questions

1. **What "Merge into existing" does.** The merge review (`ManualMergeDialog`) compares two saved contacts, but a proposal has no contact yet. Options:
   - (a) Approve the proposal as a new contact, then open the merge review for the new and existing contacts. The user confirms or cancels the merge there. Uses the existing console unchanged; if the user cancels, the new contact stays, as with Keep as new.
   - (b) Open a field-by-field review that applies the proposed values onto the existing contact, with no new contact created. Cleanest result, but it is new review UI and adds noticeably to this story.
   - (c) Leave the proposal pending and open the existing contact, showing the proposed values beside it for manual copying. Smallest change, but a manual merge.

## Code Map

- **Scoring:** `src/services/kg/workflows/contactWorkflow/creation/creationTimeDedupRouting.ts` (`contactDataToFsRecord` :33, `scoreBestMatchCandidate` :63). The pattern to follow is `ContactCreationWorkflow.trySimilarityDedup` :430-505. Candidates come from `src/services/kg/search/DuplicateSearchService.ts` `findDuplicates` :75. Matcher: `scoring/UnifiedDedupMatcher.ts` `scorePair` :143; bands at `FellegiSunterMatcher.classify` :369. Threshold: `config/DeduplicationConfig.ts` :29 (values in `config/defaults.ts` :15).
- **Wiring:** `src/mcp/catalog/types.ts` `AgentHandlerServices` :64; `src/core/composition/agentSurface/buildAgentSurfaceServices.ts`; `src/mcp/headlessInit.ts`.
- **Scope:** `src/services/kg/agentSurface/AgentReadService.ts` (`filterInScope` :131, `getEntity` :166). The handler gets it from `context.scope` (`handlerTypes.ts` :46).
- **Tool:** `src/mcp/plugins/contacts/tools/proposeContact.ts`:
  - `already_contact` at :322-331; `proposed(...)` at :366-373.
  - Score before `processDiscoveredContacts` at :349 and pass the flag in through `AgentProposalStamp` or the payload builder (`ContactSuggestionPipeline.ts` :313-336).
  - No eager logger import (:54-61).
- **Company:** `src/config/publicEmailProviders.ts` (`isPublicEmailProvider` :113); `src/services/kg/integrations/CompanyExtractionService.ts` (`extractCompanyFromEmail` :230, `matchCompanyInKG` :282). On approval: `src/services/kg/workflows/suggestionApproval/suggestionAppliers.ts` `linkCompany` :130 (add the lookup), `createEntityApplier` :176.
- **PII:** `src/utils/piiSanitizer.ts` `sanitizeEmail` :162. The pipeline's raw `logger.debug({email})` at `ContactSuggestionPipeline.ts` :375 must be sanitised too (broken window).
- **Card:** `src/renderer/src/components/suggestions/SuggestionCard.tsx` (props :36-45, buttons :349-416). Route `/contacts/:id` (`AppRoutes.tsx` :207). Merge review: `components/DuplicateManagement/ManualMergeDialog.tsx`. Locales under `suggestions.*`.
- **Tests:** `proposeContact.test.ts`, `writeResults.guard.test.ts`, `ContactSuggestionPipeline.test.ts`, `creationTimeDedupRouting.test.ts`, `AgentReadService.test.ts`, `suggestionAppliers` / approval tests, `SuggestionCard.test.tsx`, `SuggestionsInbox.test.tsx`, `tests/integration/mcp/agentDispatcherLedger.integration.test.ts`.

## Tasks & Acceptance

**Execution:**
- [ ] `AgentHandlerServices`, `buildAgentSurfaceServices.ts`, `headlessInit.ts` -- wire the matcher and candidate search.
- [ ] `proposeContact.ts`, `ContactSuggestionPipeline.ts` -- scoped near-duplicate scoring; `possible_duplicate_of` in the result and payload; inferred company; failure falls back; sanitised logs.
- [ ] `suggestionAppliers.ts` -- company lookup before create.
- [ ] `SuggestionCard.tsx` (+ new files as needed), locales -- the flag line, Open existing, Keep as new, Merge into existing, inferred company.
- [ ] Tests -- every I/O matrix row; scope hiding; failure fallback; company link vs create; ledger integration.

**Acceptance Criteria:**
- Given an assistant proposes a near-duplicate of an existing contact, when the card renders, then it reads "Possible duplicate of {name}" and offers the three actions, and no merge happens without the user confirming it in the merge review.
- Given the best match is a Sensitive contact, when an assistant proposes, then the result and card carry no duplicate flag and never name it.

## Verification

**Commands:**
- `CI=true npx vitest run tests/unit/mcp tests/unit/services tests/unit/components/suggestions tests/unit/repositories tests/unit/architecture tests/unit/config` -- expected: green
- `CI=true npx vitest run --project node-db tests/integration/mcp tests/integration/kg` -- expected: green
- `npm run typecheck && npm run lint && npm run check:components && npm run check:circular` -- expected: clean

## Implementation Notes

## Spec Change Log

## Review Triage Log
