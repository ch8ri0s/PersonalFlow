---
title: 'Story 77.4 — An assistant adding a contact waits for my approval'
type: 'feature'
created: '2026-11-28'
status: 'in-progress'
baseline_commit: '898e6d1a7a18482239fbbdf447031367963ead1b'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-77-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-77-3-propose-up-to-500-people-in-one-call.md'
  - '{project-root}/src/services/kg/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `add-contact` creates the contact straight away, even in `propose` mode. Pasted or untrusted content can therefore add people to the CRM unseen. On the running app the tool isn't served at all; on the headless server it writes directly.

**Approach:** In `propose` mode, on both paths, `add-contact` queues a contact proposal instead of creating anything. The proposal carries the 77.1 provenance and the 77.2 duplicate flag. It shows on the existing Inbox card, with its merge and keep actions, and approving it creates the contact with every field the assistant sent.

Split decided 2026-11-28: `update-contact` proposals, with the side-by-side field card, go to a follow-up story.

## Boundaries & Constraints

**Always:**
- **Mode reaches the handler.**
  - `AgentToolCallContext` gains `mode`. On the ledger it comes from the grant snapshot the gate admitted the call with. On headless it comes from the admitted grant row.
  - `off` stays refused by the gate (`TOOL_OFF`).
  - `direct` is not grantable until 79.2 and is treated as `propose` here.
- **Serving.** The ledger serves `add-contact` by name. Other write tools stay unserved: `update-contact` and the 77.5 tools.
- **Proposal.**
  - One `ai_suggestions` row of kind `contact`, created through the pending-cap path, so the 77.2 merge and keep actions work unchanged.
  - Source `agent:<host_id>` plus provenance with `tool: 'add-contact'`; headless keeps the legacy `mcp-agent` source.
  - Payload: names, every email, phones, company, job_title, tags, linkedin_url, note and how_we_met.
  - No noise filter: the user asked for this person.
- **Duplicates.**
  - A visible contact owning one of the emails gives `refused` / `already_contact` with its id, whatever `duplicate_handling` says.
  - A near-duplicate is flagged `possible_duplicate_of`, never refused.
  - `create_anyway` only suppresses the flag.
  - A hidden owner reads `dismissed`.
  - An email already pending gives `already_pending`.
  - The duplicate check works without an email, by name and company.
- **Result.** `proposed` with `suggestion_id` (and `possible_duplicate_of`), from `writeResults.ts`. The 72.x D3 company-collision refusal is unchanged.
- **Approval.**
  - Approving creates the contact in one transaction: every email (first one primary), phones, the company link (77.2 lookup before create), job_title, tags normalised, linkedin_url, and the note with how_we_met.
  - Provenance and agent-only keys never reach entity properties.
  - The card shows the extra fields (phones, job title, note excerpt).
- en/fr parity, stable keys, `aria-label`, no new `check:components` violation.

**Never:**
- Creating a contact, company or note before approval.
- Serving or changing `update-contact`, notes or relationship tools.
- Direct-mode auto-approval (79.2) or Evidence Ledger writes (Epic 74).
- Widening the catalog-bindings non-service allowlist.
- Renaming tools.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| New person | names + email + phone + note, mode propose | `proposed` + id; no contact created; card shows phone and note | N/A |
| Approve | that proposal approved | contact with email, phone, tags, company, note created | rollback on failure |
| Exact email | email on a visible contact | `refused/already_contact` + id | N/A |
| Near-duplicate | "Jon Brown" at the same company as John Brown | `proposed` + `possible_duplicate_of`; Merge into existing works | N/A |
| No email | names + company only | `proposed`; duplicate check by name/company | N/A |
| Already pending | email in a pending suggestion | `refused/already_pending` + id | N/A |
| Mode off | add-contact off | `TOOL_OFF` | refused |
| Headless propose | headless server, mode propose | `proposed`, source `mcp-agent`; no contact | N/A |
| Cap | session at the pending cap | `refused/pending_cap` | N/A |

</frozen-after-approval>

## Code Map

- **Handler:** `src/mcp/plugins/contacts/tools/addContact.ts`.
  - Handler l.248–285; D3 check l.256; dry-run duplicate check l.134–156; `persistContact` l.158–199 (to remove from the propose path); `buildContactData` l.44–86.
  - Schema: `ADD_CONTACT` `src/mcp/catalog/entries.ts` l.94–133, with `duplicate_handling` `check | create_anyway`.
- **Reuse from 77.1–77.3** (`proposeContact.ts`):
  - `proposalSource` (provenance);
  - the pending/dismissed/blocklist lookups;
  - `possibleDuplicateOf` / `ProposalDuplicateMatcher`: make `ProposedPerson.email` optional (`ProposalDuplicateMatcher.ts` l.50–57);
  - `AGENT_PENDING_CAP` / `createWithinPendingCap` (`AISuggestionCRUDRepository.ts` l.143–175).
  - `proposeOne` is email-keyed; reuse its pieces, don't force add-contact through the email-only path.
- **Bindings:** `tests/unit/mcp/catalog/catalogBindings.test.ts` l.36–39 allows `aiSuggestionRepository` only for `propose-contact`. Reach it through `DELEGATES_TO` (l.80) or an injected surface service (`src/mcp/catalog/types.ts` l.66–103, `buildAgentSurfaceServices.ts`). `requires` must match what the file reads.
- **Mode plumbing:**
  - `handlerTypes.ts` l.46–54 (context); dispatcher builds the context at `agentDispatcher.ts` l.359–362.
  - Gate at `hostGrantGate.ts` l.116–135 (`snapshots.remember`, `hostGrantSnapshots.forCall` l.27–33).
  - `resolveToolMode` `src/shared/agentSurface/agentHostGrant.ts` l.170.
  - Headless: `registerCatalog.gated` l.164–198 (`admission.grant`); `src/mcp/hostGrantGate.ts` l.23–26, 86–91 (Divergence C: keep for other write tools, end it for add-contact).
- **Serving:** `LEDGER_SERVED_CLASSES` `ledgerCatalog.ts` l.22 (add a by-name allowance); `agentDispatcher.test.ts` l.228–229, 283–300.
- **Approval:** `suggestionAppliers.ts` `createEntityApplier` l.216–251 (`linkEmail`, `linkCompany`). Extend it for multiple emails, phones, tags and the note. Approval transaction: `SuggestionWorkflowService.executeApproval` l.175–224.
- **Card:** `SuggestionCard.tsx` `getSecondaryInfo` l.200–227; locales `suggestions.*`.
- **Audit:** `returnedEntityIds.ts` l.82–83 (add-contact: the `already_contact` id and `possible_duplicate_of`); response projection for add-contact in `toolProjections.ts`.
- **Tests:**
  - `addContact.test.ts`
  - `tests/integration/mcp/mcp-add-contact.test.ts`
  - `agentDispatcherLedger.integration.test.ts`
  - `hostGrantGate.test.ts` (both)
  - `catalogEntries`, `catalogBindings`, `writeResults.guard`, `toolFixtures`, `returnedEntityIds`
  - suggestion approval/applier tests
  - `SuggestionCard.test.tsx`

## Tasks & Acceptance

**Execution:**
- [x] Mode in the call context: ledger and headless; serve add-contact by name.
- [x] `addContact.ts`: propose path with provenance, duplicate checks, cap; no write before approval; skill and catalog text.
- [x] `suggestionAppliers.ts`: the contact applier creates all emails, phones, tags and the note.
- [x] `SuggestionCard.tsx` + locales: show the extra fields.
- [x] Tests: every matrix row; ledger and headless; approval creates every field.

**Acceptance Criteria:**
- Given `add-contact` in propose mode, when it runs on either path, then no contact exists, a contact proposal is queued with provenance, and the result is `proposed` with its id.
- Given that proposal approved, when the user approves it, then the contact exists with every email, phone, tag, company and note the assistant sent.

## Verification

**Commands:**
- `CI=true npx vitest run tests/unit/mcp tests/unit/services tests/unit/repositories tests/unit/electron tests/unit/components/suggestions tests/unit/handlers tests/unit/architecture tests/unit/shared tests/unit/core` -- expected: green
- `CI=true npx vitest run --project node-db tests/integration/mcp tests/integration/kg` -- expected: green
- `npm run typecheck && npm run lint && npm run check:components && npm run check:circular` -- expected: clean

## Implementation Notes

- **Mode plumbing.** `AgentToolCallContext.mode` (`handlerTypes.ts`). Ledger: the gate seam gained `admittedMode(ctx, entry)` (`dispatcherSeams.ts`), which `createHostGrantGate` answers from the snapshot it remembered for that call (`hostGrantSnapshots.forCall`); the dispatcher passes it into the context. Headless: `GateAdmission` gained `mode`, set by the headless gate from the admitted grant row and passed by `registerCatalog.gated`. The handler does not branch on it: every admitted mode proposes (`direct` = `propose` until 79.2); `off` is refused by the gate.
- **Serving.** `LEDGER_SERVED_WRITE_TOOLS = ['add-contact']` plus `isLedgerServed(entry)` in `ledgerCatalog.ts`; `LEDGER_SERVED_CLASSES` is unchanged. Divergence C (DW-293) is ended for `add-contact` only; the writer lock still applies to it on the headless path (the proposal is a database write).
- **Repository reach.** `addContact.ts` never touches the suggestion repository: it calls `findPendingContactProposal`, `findDismissedEmail` and `createContactProposal`, exported from `proposeContact.ts`. `catalogBindings.test.ts` gained `DELEGATES_TO['add-contact'] = ['propose-contact']`, so `add-contact` now `requires` `agentReadService`, `proposalDuplicateMatcher` and `suggestionBlocklist` (it no longer needs `contactWorkflowService`); the non-service allowlist is unchanged. To keep `proposeContact.ts` under `max-lines`, its pure helpers (`normalizeEmail`, `corporateDomainFor`, `toDiscoveredContact`, `proposalSource`, …) moved to `src/mcp/plugins/contacts/contactProposalInput.ts` (no service reach) and are re-exported. `AgentSurfaceServices.contactWorkflowService` lost the now-dead `createContact`.
- **Write path.** `createContactProposal` stores one `contact` row with the fixed agent confidence: through the ledger with `payload.provenance` (`tool: 'add-contact'`, origin `pasted_content` because the tool has no `origin` argument, DW-375) via `createWithinPendingCap`; headless with the legacy `mcp-agent` source via plain `create` (no session, no cap, as `propose-contact`).
- **Payload.** `name`, `first_name`, `last_name`, `email` (first address, so the pending/dismiss/blocklist/merge paths keyed on `payload.email` keep working), `emails`, `phones`, `company` `{ company_name, domain (corporate domain of the first email, '' otherwise), confidence 0.5 }`, `job_title`, `tags` (trimmed, de-duplicated), `linkedin_url`, `note`, `how_we_met`, and `possible_duplicate_of` when flagged. Absent fields are left out.
- **Checks, in order.** D3 company collision (generic failure, unchanged) → email owners (a hidden owner wins and answers `dismissed`; otherwise the first visible owner answers `already_contact` with the mapped contact) → pending or deferred proposal for any address (`already_pending` + id) → dismissed suggestion or blocklist for any address (`dismissed`) → duplicate scoring (skipped under `create_anyway`; a scoring failure queues unflagged) → write (`pending_cap` when capped). The dismissed check is an addition beyond the frozen list: without it a `dismissed` answer could only mean "a private contact owns this email", so the hidden-owner answer is now byte-identical to a genuine dismissed one (D3).
- **Email-less duplicates.** `ProposedPerson.email` is optional. `ProposalDuplicateMatcher.sameCompany` now recalls companies by exact name through the scoped entity query when the proposal has no corporate domain (domain still wins).
- **Approval.** `suggestionAppliers.ts` builds on a new `applierPrimitives.ts` (shared types, `createEntity`, `createdRow`) and `contactProposalFields.ts`: entity properties get `emails[{address,type,is_primary}]`, `phones[{number,type,is_primary}]`, `tags`, `title` mirroring `job_title`, and lose `note` / `how_we_met` (plus the 77.1/77.2 keys already stripped). Then, in the approval transaction: every email (first primary) and phone (E.164 when it parses, original kept) as entity + relation, the company via the existing 77.2 `linkCompany`, tags via `TagNormalizationService.normalizeEntityTags`, and the note last via `addNote` ("## How we met" / "## Notes", title "Initial Notes"). New pieces throw on failure (rollback, stays pending); new deps `tagNormalizer` / `noteWriter` are wired in `suggestionHandlers.ts` (`kgContactWorkflowService` added to the narrow handler services). A mailbox proposal (no `emails`/`phones`/`tags`/note) approves exactly as before. The note file is outside the transaction (DW-377).
- **Card.** `ContactProposalFields.tsx` (phones, job title when the secondary line shows the email, note excerpt ≤ 120 chars, plain text) under `suggestions.proposalFields.*` (en/fr), rendered by `SuggestionCard` for contact suggestions.
- **Result projection / audit.** `toolProjections` `add-contact`: `result`, `reason`, `suggestion_id`, `contact`, `possible_duplicate_of` (ref), `message`; `returnedEntityIds` records the `already_contact` contact id and `possible_duplicate_of`.
- **Text.** Catalog description and field descriptions, SKILL template ("Writing to the graph"), the `just-met-someone` prompt; snapshot and skill regenerated (snapshot prettier-formatted).
- **Deferred.** DW-375 (origin), DW-376 (secondary-address pending match, Email reuse), DW-377 (orphan note file); DW-290 / DW-293 updated.

## Spec Change Log

## Review Triage Log
