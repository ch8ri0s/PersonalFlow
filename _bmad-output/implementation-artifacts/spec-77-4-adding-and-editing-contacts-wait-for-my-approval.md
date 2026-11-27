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
- [ ] Mode in the call context: ledger and headless; serve add-contact by name.
- [ ] `addContact.ts`: propose path with provenance, duplicate checks, cap; no write before approval; skill and catalog text.
- [ ] `suggestionAppliers.ts`: the contact applier creates all emails, phones, tags and the note.
- [ ] `SuggestionCard.tsx` + locales: show the extra fields.
- [ ] Tests: every matrix row; ledger and headless; approval creates every field.

**Acceptance Criteria:**
- Given `add-contact` in propose mode, when it runs on either path, then no contact exists, a contact proposal is queued with provenance, and the result is `proposed` with its id.
- Given that proposal approved, when the user approves it, then the contact exists with every email, phone, tag, company and note the assistant sent.

## Verification

**Commands:**
- `CI=true npx vitest run tests/unit/mcp tests/unit/services tests/unit/repositories tests/unit/electron tests/unit/components/suggestions tests/unit/handlers tests/unit/architecture tests/unit/shared tests/unit/core` -- expected: green
- `CI=true npx vitest run --project node-db tests/integration/mcp tests/integration/kg` -- expected: green
- `npm run typecheck && npm run lint && npm run check:components && npm run check:circular` -- expected: clean

## Implementation Notes

## Spec Change Log

## Review Triage Log
