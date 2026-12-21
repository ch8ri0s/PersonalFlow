---
title: 'Story 77.2 — A proposed person who may already be a contact is flagged, not duplicated'
type: 'feature'
created: '2026-11-27'
status: 'done'
baseline_commit: '21589a1436995a10becdc6c46d9150b7e5a80d41'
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
  - Candidates come from the existing `DuplicateSearchService.findDuplicates`, widened (decided 2026-11-27) with contacts sharing the proposed last name and contacts working at the company inferred for the proposal (matched by domain), capped and de-duplicated. All candidates are filtered through `AgentReadService.filterInScope`. Each one is scored with `scoreBestMatchCandidate` / `UnifiedDedupMatcher.scorePair`.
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
  - **Open existing** navigates to `/contacts/:id`. **Keep as new** approves the proposal as a new contact, the existing approve path. **Merge into existing** opens the field-by-field review below.
  - The inferred company shows on the card.
  - en/fr parity, `aria-label` on icon buttons, stable keys, `DialogDescription`, no new `check:components` violation.
- **Merge into existing (field-by-field, decided 2026-11-27).**
  - A dialog shows the proposal beside the existing contact, one row per proposed field: name, email, company. Each row has a checkbox to apply the proposed value. Defaults: name off; email on (added as an extra email, never replacing one); company on only when the existing contact has no current company.
  - Confirm applies the chosen fields onto the existing contact and marks the suggestion `approved`. No new contact is created. Cancel changes nothing and the proposal stays pending.
  - Backend: a new `kg:suggestions:mergeIntoExisting(suggestion_id, target_entity_id, fields)` channel (handler ritual + typed client). The workflow runs it in one approval transaction, through an injected applier backed by the shared `applyProfileDiff` engine (name/company, provenance stamped) and the existing email-ownership path (email), the same way `fieldConflictApplier` is injected. Before/after neighbourhood snapshots go to the audit (AD-24); the contact is announced through the port (AD-28).
  - Refused, with nothing changed, when: the suggestion is not a pending `contact` suggestion; `target_entity_id` is not its `possible_duplicate_of`; the target no longer exists; no field is chosen; or the email already belongs to another contact.
  - A merge never runs from the agent, and never without this confirmation.

**Never:**

- An automatic merge, or a merge triggered by an agent.
- Deleting or merging two saved contacts from this dialog (that stays `ManualMergeDialog`).
- Batch proposals (77.3) or write-tool routing (77.4/77.5).
- Changing dedup thresholds or the scoring model.
- Storing the matched contact's name in the payload.

## I/O & Edge-Case Matrix

| Scenario                     | Input / State                                                         | Expected Output / Behavior                                                          | Error Handling    |
| ---------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------- |
| Near-duplicate, same company | "Jon Smith" `jon@acme.ch`; "John Smith" works at Acme (acme.ch)       | `proposed` + `possible_duplicate_of: <id>`; card "Possible duplicate of John Smith" | N/A               |
| Same name, new address       | "John Smith" `john@new.ch`; "John Smith" exists                       | `proposed` + `possible_duplicate_of: <id>`                                          | N/A               |
| Variant, no shared company   | "Jon Smith" `jon@gmail.com`; "John Smith" exists, no shared company   | `proposed`, no flag (scorer says `no_match`; scorer unchanged — follow-up DW)       | N/A               |
| No match                     | unrelated person                                                      | `proposed`, no flag                                                                 | N/A               |
| Exact email                  | email on an existing contact                                          | `refused` / `already_contact` + contact id                                          | N/A               |
| Hidden match                 | best match is a Sensitive contact                                     | no flag, and the name is never revealed                                             | N/A               |
| Scoring fails                | matcher throws                                                        | `proposed`, no flag; failure logged without the address                             | logged            |
| Company hint                 | `company_name: "Acme"`                                                | card shows Acme; on approval links Acme if it exists, else creates it               | N/A               |
| Corporate domain             | `jane@acme.ch`, no hint                                               | company inferred from `acme.ch`; matched by domain on approval                      | N/A               |
| Public domain                | `jane@gmail.com`, no hint                                             | no company                                                                          | N/A               |
| Open existing                | flagged card                                                          | navigates to the existing contact                                                   | N/A               |
| Keep as new                  | flagged card                                                          | approved as a new contact                                                           | N/A               |
| Matched contact deleted      | flag points to a deleted entity                                       | card reads "an existing contact"; Open existing and Merge disabled                  | N/A               |
| Merge, email only            | defaults kept on a contact with a company                             | email added to the existing contact; suggestion `approved`; no new contact          | N/A               |
| Merge, name + company        | both ticked                                                           | existing name and current company updated via the diff engine, provenance stamped   | N/A               |
| Merge cancelled              | dialog closed                                                         | nothing changes; proposal stays pending                                             | N/A               |
| Merge refused                | email now owned by another contact, or target gone, or nothing ticked | error shown; nothing changes                                                        | refused, no write |

</frozen-after-approval>

## Open Questions

None. Q1 (Merge into existing) resolved 2026-11-27: field-by-field apply onto the existing contact. Spec size accepted whole.

## Code Map

- **Scoring:** `src/services/kg/workflows/contactWorkflow/creation/creationTimeDedupRouting.ts` (`contactDataToFsRecord` :33, `scoreBestMatchCandidate` :63). The pattern to follow is `ContactCreationWorkflow.trySimilarityDedup` :430-505. Candidates come from `src/services/kg/search/DuplicateSearchService.ts` `findDuplicates` :75. Matcher: `scoring/UnifiedDedupMatcher.ts` `scorePair` :143; bands at `FellegiSunterMatcher.classify` :369. Threshold: `config/DeduplicationConfig.ts` :29 (values in `config/defaults.ts` :15).
- **Wiring:** `src/mcp/catalog/types.ts` `AgentHandlerServices` :64; `src/core/composition/agentSurface/buildAgentSurfaceServices.ts`; `src/mcp/headlessInit.ts`.
- **Scope:** `src/services/kg/agentSurface/AgentReadService.ts` (`filterInScope` :131, `getEntity` :166). The handler gets it from `context.scope` (`handlerTypes.ts` :46).
- **Tool:** `src/mcp/plugins/contacts/tools/proposeContact.ts`:
  - `already_contact` at :322-331; `proposed(...)` at :366-373.
  - Score before `processDiscoveredContacts` at :349 and pass the flag in through `AgentProposalStamp` or the payload builder (`ContactSuggestionPipeline.ts` :313-336).
  - No eager logger import (:54-61).
- **Company:** `src/config/publicEmailProviders.ts` (`isPublicEmailProvider` :113); `src/services/kg/integrations/CompanyExtractionService.ts` (`extractCompanyFromEmail` :230, `matchCompanyInKG` :282). On approval: `src/services/kg/workflows/suggestionApproval/suggestionAppliers.ts` `linkCompany` :130 (add the lookup), `createEntityApplier` :176.
- **Merge into existing:** `src/electron/services/linkedinTabDiff.ts` `applyProfileDiff` (used by `applyConfirmedConflict`, `linkedinCaptureReconcileConflicts.ts` :166); injection precedent `fieldConflictApplier` (`SuggestionApproval.types.ts` :125, wired `suggestionHandlers.ts` :255); audit precedent `opaqueApplier` (`suggestionAppliers.ts` :268); workflow `SuggestionWorkflowService.ts` / facade `approveSuggestion` :100; IPC ritual `src/electron/CLAUDE.md`; client `src/renderer/src/ipc/`.
- **PII:** `src/utils/piiSanitizer.ts` `sanitizeEmail` :162. The pipeline's raw `logger.debug({email})` at `ContactSuggestionPipeline.ts` :375 must be sanitised too (broken window).
- **Card:** `src/renderer/src/components/suggestions/SuggestionCard.tsx` (props :36-45, buttons :349-416). Route `/contacts/:id` (`AppRoutes.tsx` :207). Field-row UI precedent: `components/settings/panels/ConflictResolutionDialog.tsx`. Locales under `suggestions.*`.
- **Tests:** `proposeContact.test.ts`, `writeResults.guard.test.ts`, `ContactSuggestionPipeline.test.ts`, `creationTimeDedupRouting.test.ts`, `AgentReadService.test.ts`, `suggestionAppliers` / approval tests, `SuggestionCard.test.tsx`, `SuggestionsInbox.test.tsx`, `tests/integration/mcp/agentDispatcherLedger.integration.test.ts`.

## Tasks & Acceptance

**Execution:**

- [x] `AgentHandlerServices`, `buildAgentSurfaceServices.ts`, `headlessInit.ts` -- wire the matcher and candidate search.
- [x] `proposeContact.ts`, `ContactSuggestionPipeline.ts` -- scoped near-duplicate scoring; `possible_duplicate_of` in the result and payload; inferred company; failure falls back; sanitised logs.
- [x] `suggestionAppliers.ts` -- company lookup before create.
- [x] Workflow + facade + `suggestionHandlers.ts` + typed client -- `mergeIntoExisting` with its refusals, one transaction, audit, port.
- [x] `SuggestionCard.tsx` + a new merge dialog, locales -- the flag line, Open existing, Keep as new, Merge into existing (field rows, defaults), inferred company.
- [x] Tests -- every I/O matrix row; scope hiding; failure fallback; company link vs create; ledger integration.

**Acceptance Criteria:**

- Given an assistant proposes a near-duplicate of an existing contact, when the card renders, then it reads "Possible duplicate of {name}" and offers the three actions, and no merge happens without the user confirming it in the merge review.
- Given a flagged card, when the user picks Merge into existing, ticks email and confirms, then the email is added to the existing contact, the suggestion is approved, and no new contact exists.
- Given the best match is a Sensitive contact, when an assistant proposes, then the result and card carry no duplicate flag and never name it.

## Verification

**Commands:**

- `CI=true npx vitest run tests/unit/mcp tests/unit/services tests/unit/components/suggestions tests/unit/repositories tests/unit/architecture tests/unit/config tests/unit/electron tests/unit/ipc` -- expected: green
- `CI=true npx vitest run --project node-db tests/integration/mcp tests/integration/kg` -- expected: green
- `npm run typecheck && npm run lint && npm run check:components && npm run check:circular` -- expected: clean

## Implementation Notes

- **Scorer:** `src/services/kg/agentSurface/ProposalDuplicateMatcher.ts`, an `AgentSurfaceServices` member (`proposalDuplicateMatcher`, in `PROPOSE_CONTACT.requires`). Recall is `SearchService.findDuplicates` at `DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold`; candidates go through `AgentReadService.filterInScope`; each survivor is scored with `contactDataToFsRecord` + `UnifiedDedupMatcher.scorePair`; the best non-`no_match` pair wins. The Electron pack uses a bare `UnifiedDedupMatcher()` (its same-source / keep-separate inputs need two entity ids, and a proposal has none); headless reuses its wired matcher.
- **Widened recall (2026-11-27):** besides `findDuplicates`, the scorer recalls contacts with the same `last_name` (`AgentReadService.queryEntities`, exact, `strict_properties`) and contacts with a current `works_at` (relation `properties.is_current` not false) to the companies `findCompanyByDomain` returns for the proposal's inferred domain (`AgentReadService.getEntityRelations` incoming + `getEntities`, so a hidden company or contact adds nothing). A company-recalled candidate is scored with that company's name as its `company`. Caps: 10 per recall, 3 companies, 25 candidates after de-duplication. The tool passes `company_domain` (none for a hint on a public domain).
- **Scorer nuance:** the matcher reads a candidate's `properties.email` only. A variant name ("Jon"/"John") with no shared company scores `no_match` when the existing contact stores `properties.email` (suggestion-born contacts do), but `review` when it has no stored `email` property (emails only on `Email` entities / `emails[]`), so such a contact can still be flagged. That errs toward flagging; the user decides. The variant-no-company matrix row is tested with a stored email.
- **Flag plumbing:** `DiscoveredContact.possible_duplicate_of` → payload (id only); `createEntityApplier` strips it. The result carries `possible_duplicate_of`; the response projection declares it as a `Contact` ref and `returnedEntityIds` audits it.
- **Company:** no hint → `CompanyExtractionService.extractCompanyFromEmail` (lazy import, the tool must not reach the logger eagerly). Approval: `linkCompany` → `matchCompanyInKG` through an injected `companySearch` (search facade; empty domain skips the domain lookup).
- **Channel name:** `suggestion:mergeIntoExisting`, not `kg:suggestions:…`: the suggestion family is `suggestion:` (typed client `suggestion:${method}`), and `src/electron/CLAUDE.md` forbids a second prefix for one family.
- **Merge engine:** `proposalMerge.ts` (workflow-side transaction, refusals, snapshots → audit, port) + `src/electron/services/proposalMergeApply.ts` (injected applier). `applyProfileDiff` gained opt-in `applyFirstName` / `applyLastName`, `createEmploymentIfMissing` (first `works_at` when none is current) and `markVerified: false`; LinkedIn callers are unchanged. Provenance: observations with source `agent_proposal_merge_<iso>`.
- **Card:** `components/suggestions/duplicate/` (`DuplicateFlag`, `ProposalMergeDialog`, `useDuplicateTarget` via `contact:getDetail`). On a pending flagged card the flag's Keep as new replaces Approve.

## Spec Change Log

- 2026-11-27 (Olivier, after build): the scorer rates "Jon Smith"/"John Smith" with different emails `no_match` unless the company matches, and `findDuplicates` (name `LIKE`) never returns John for Jon. Decision: widen the candidate search by last name and by inferred-company domain; scorer and thresholds unchanged. The near-duplicate matrix row is split into the cases that now flag and the one that does not (recorded as a DW follow-up).

## Review Triage Log

Pass 1 (2026-11-27; blind hunter = BH, edge-case hunter = EC, verification gap = VG):

| #   | Source     | Finding                                                                                                                                                                                          | Verdict                    | Route / evidence                                                                                                                                                 |
| --- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | BH, EC, VG | Company extractor load / `extractCompanyFromEmail` ran outside the fallback, so a failure aborted the proposal                                                                                   | medium                     | patch — `inferCompanySafely` queues with no company; test with a rejecting loader (edb7d3551)                                                                    |
| 2   | BH, EC, VG | Merge linked the company by exact name (`findOrCreateCompany`), ignoring domain / matched id, so it could create a duplicate company approval would not; created company stamped `linkedin_diff` | medium                     | patch — merge resolves matched id → `findExistingCompany` (domain, name) → create with `suggestion_approval` source; seeded-company integration test (0b7df6837) |
| 3   | BH         | Ticking Company on a contact with a current employer rotates it, but the dialog said "Nothing else changes" with no warning                                                                      | medium                     | patch — "Replaces current employer {name}" hint, accurate copy, rotation integration test (2beff26ef)                                                            |
| 4   | BH, EC     | 25-candidate cap applied before the scope filter; hidden `findDuplicates` hits could crowd out in-scope company candidates                                                                       | medium                     | patch — scope-filter each recall before pooling; crowding test (02dd8b8e7)                                                                                       |
| 5   | BH, EC     | A last name containing `%` turns the strict property filter into `LIKE` (EntityQueryBuilder :339)                                                                                                | low                        | patch — skip the last-name recall on `%` (02dd8b8e7)                                                                                                             |
| 6   | BH, EC     | Last-name recall is case-sensitive                                                                                                                                                               | low                        | rejected — `NameParser` title-cases proposed names; case-insensitive equality needs a query-builder change (new complexity) for a rare case                      |
| 7   | BH         | Merged email always stored as `work`                                                                                                                                                             | low                        | patch — `emailTypeFor` via `isPublicEmailProvider`                                                                                                               |
| 8   | EC         | A deferred flagged proposal showed no flag and only Approve (approve accepts deferred), silently creating the duplicate                                                                          | medium                     | patch — flag + three actions for pending and deferred; merge accepts both                                                                                        |
| 9   | VG         | Production wiring of `companySearch` / `proposalMergeApplier` unobserved by tests                                                                                                                | medium                     | patch — mocked constructor records deps (ac8be8858)                                                                                                              |
| 10  | BH         | No rollback test for a merge failing after the email is linked                                                                                                                                   | medium                     | patch — forced `updateEntity` failure: suggestion pending, no Email added                                                                                        |
| 11  | BH         | Keep as new records no keep-separate pair, so later dedup scans re-offer the pair                                                                                                                | medium                     | defer — DW-378; the frozen rule maps Keep as new to the existing approve path                                                                                    |
| 12  | BH         | Scorer reads only `properties.email`; contacts whose email lives on `Email` entities / `emails[]` compare as missing and can be flagged                                                          | medium                     | defer — DW-379 (also noted in Implementation Notes); errs toward flagging, user decides on the card                                                              |
| 13  | BH         | Merge provenance label omits the agent host; `has_email` stamped `suggestion_approval`; timestamp per-applier                                                                                    | low                        | rejected — the suggestion row keeps `payload.provenance` (host, session) and the audit records the actor; cosmetic                                               |
| 14  | BH         | Tracker (in-progress) disagrees with spec (in-review); DW follow-up referenced but absent                                                                                                        | low                        | rejected — tracker and spec flip together at step 5 (repo convention); DW-378, DW-379, DW-369 added in this pass                                                 |
| 15  | BH         | No agent-actor merge test; `sameCompany` swallows relation errors while other recalls throw                                                                                                      | low                        | rejected — merge is UI-only today; any recall failure still falls back to an unflagged proposal                                                                  |
| 16  | BH         | `useDuplicateTarget` treats a transient IPC error as "missing"; null id stays loading                                                                                                            | low                        | rejected — the hook is only mounted with a flag id; a transient error only disables Merge until the next render, no data harm                                    |
| 17  | EC         | Email ownership lookup is case-sensitive against a mixed-case stored Email                                                                                                                       | maybe-false (would be low) | rejected — Email addresses are normalised to lower case on write paths; would only matter for legacy rows                                                        |
| 18  | EC         | Several `has_email` owners, or a soft-deleted owner, can produce a spurious `EMAIL_OWNED_BY_OTHER`                                                                                               | low                        | rejected — refusal is the safe outcome and writes nothing                                                                                                        |
| 19  | EC         | Unwired `proposalMergeApplier` gives a generic error instead of a refusal code                                                                                                                   | low                        | rejected — always wired in production (asserted by #9)                                                                                                           |
| 20  | —          | "Jon Smith" with no shared company is not flagged (renegotiated scope)                                                                                                                           | n/a                        | defer — DW-369, per the Spec Change Log                                                                                                                          |
