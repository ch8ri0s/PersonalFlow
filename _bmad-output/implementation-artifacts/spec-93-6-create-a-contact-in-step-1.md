---
title: 'Story 93.6: Create a contact in step 1'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: '85ddb1a987c4648013348e93d26b16876368b056'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-93-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-93-5-import-a-file-from-step-1.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: 'd1a68aceed1a109c187b91bed89623acb6ff4d4e'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Step 1's "Create a contact" row still navigates to `/onboarding/manual` (93.3 interim, DW-760): a separate screen whose Skip completes onboarding and skips steps 2–3, whose row never shows a state, and whose form lets a blank last name through to a backend that rejects it.

**Approach:** Move the manual form into step 1 as `contact-form` (FR-L4, UX-DR32, UX-DR36, EXPERIENCE › Create a contact): picking the row swaps the choice list for the form in the same column, saving goes through the existing `workflowContactClient.createContact` (no new writer), and the row writes its session state like the import row (93.5). `/onboarding/manual` redirects to step 1 and the legacy page is removed.

## Boundaries & Constraints

**Always:**

- The form replaces the `ChoiceList` inside `WaysInList`, so the Apple and import row hooks stay mounted (an Apple sync running in the background still announces). Focus on open goes to First name.
- Fields = the existing form: First name, Last name, Email, Company, Job title. Visible label above each, the word "required" beside required labels (no asterisk). Required: first and last name (the backend's default rule, as the main-app form); email checked with the shared `isValidEmail` when filled.
- Invalid save: each invalid field gets `aria-invalid`, a 2px `setup-failed-fg` border, and one error line under it (alert icon + text) tied by `aria-describedby`; focus moves to the first invalid field. Typing in a field clears its error.
- Save failure (`success:false` or a throw): a `role="alert"` message (icon + plain words) above Save; every typed value kept; Save again works. The raw reason is logged, never shown.
- Saving: Save shows "Saving…" and refuses a second press (`aria-disabled`, not `disabled`, so focus stays).
- Saved: the fields give way to a focused line (`tabIndex=-1`) naming the contact ("Ada Lovelace was added." / merged: "Ada Lovelace was already in your contacts. The details were added to it."), with an sr-only "Continue is available.", then "Add another" (outline) and "Back to choices". No live-region announcement (focus speaks it; one message per outcome). The footer's Continue with the stored count follows from `kg:change` as for every way in; the form never repeats Continue.
- Form state has the ghost "Back to choices" (chevron) at the top; the saved state has only its own "Back to choices" (no duplicate labels). Back to choices → the list, focus on the "Create a contact" row's primary control.
- Row (session store, never persisted): after ≥1 save in this session → Done "n contacts added" (merges not counted; only merges → "no new contacts"). Re-activating opens an empty form. A failed save leaves the row as it was.
- `setup-*` tokens: labels `row-detail` 500 in `setup-nav-fg`; field border 1px `setup-nav-fg-muted`. en + fr for every string, `_one`/`_other` for counts.

**Never:** no new IPC channel or backend change (organisation + `works_at` come from `createContactRelations`; the pane refetches on `kg:change`); no edit to `OnboardingFrame.tsx`, the graph pane (93.8), step 2/3 (`OnboardingComplete.tsx`, 93.9); no change to `GmailOnboarding.tsx` (its "Try manual" now lands on step 1 through the redirect).

## I/O & Edge-Case Matrix

| Scenario             | Input / State                            | Expected                                                                         |
| -------------------- | ---------------------------------------- | -------------------------------------------------------------------------------- |
| Open                 | row activated                            | list replaced by form; focus First name                                          |
| All blank, Save      | —                                        | First and Last name errors; focus First name; no IPC call                        |
| Bad email only       | names ok, `ada@`                         | email error; focus Email                                                         |
| Save fails           | `{success:false}` or reject              | alert above Save; values kept; row unchanged                                     |
| Saved                | `{success:true, data:{wasMerged:false}}` | focused "added" line + Add another + Back to choices; row Done "1 contact added" |
| Merged               | `wasMerged:true`                         | focused "already in your contacts" line; row count unchanged                     |
| Add another          | saved                                    | empty form, focus First name                                                     |
| Back to choices      | form or saved                            | list; focus on the Create a contact row                                          |
| `/onboarding/manual` | any                                      | redirect to step 1 (closed onboarding → dashboard, as the frame)                 |

</frozen-after-approval>

## Code Map

- `src/renderer/src/pages/onboarding/ManualOnboarding.tsx` -- the existing form (fields, `isValidEmail`, `workflowContactClient.createContact({contact_data})` with camelCase keys; the client snake-cases them). Its fields and writer move into the step-1 form; the file, its story and `tests/unit/pages/ManualOnboarding.test.tsx` go.
- `src/renderer/src/layout/onboardingRoutes.tsx` -- `LEGACY_PAGES` manual entry → a `Navigate` to `ONBOARDING_STEP_ROUTES[1]` (keep the path registered so it never falls into the shell `*`).
- `src/renderer/src/pages/onboarding/step1/WaysInList.tsx` -- owns `view: 'choices' | 'form'`; renders the form in place of `ChoiceList`; create row props from a new `useCreateContactRow`.
- `src/renderer/src/pages/onboarding/step1/useWayInActions.ts` -- the activation map empties: delete the file and the `states[id]` / `actions[id]` branch.
- `src/renderer/src/pages/onboarding/step1/waysInSession.ts` -- `setWayInState('createContact', {state:'done', count})`.
- `src/renderer/src/pages/onboarding/step1/useImportFileRow.tsx` -- pattern (row words at render from `count`, `primaryRef`).
- `src/renderer/src/pages/onboarding/frame/OnboardingFooter.tsx` -- `buttonVariants`, `ONBOARDING_PRIMARY_BUTTON`, `setupCn`, `setupFocusRing` for the form's buttons.
- `src/services/kg/workflows/contactWorkflow/ContactWorkflowFacade.types.ts:171` -- `was_merged` on the result (camelCased to `wasMerged`).
- `tests/unit/pages/Welcome.test.tsx`, `tests/unit/pages/OnboardingRouting.test.tsx`, `tests/e2e/workflows/onboarding-manual-{path,create-contact}.spec.ts` -- update to the in-step form.

## Tasks & Acceptance

**Execution:**

- [x] `step1/contactFormModel.ts` -- pure `validateContactForm`, `toContactData`, `savedOutcome(result)`.
- [x] `step1/ContactForm.tsx` (+ `ContactForm.parts.tsx` for field/alert) -- form, saved state, focus rules.
- [x] `step1/useCreateContactRow.ts` -- row props, open/close, primaryRef, session writes.
- [x] `WaysInList.tsx` -- swap list/form; drop the activation map (`useWayInActions.ts` deleted).
- [x] `onboardingRoutes.tsx` -- redirect; delete `ManualOnboarding.tsx`, its story and test; drop unused `onboarding.manual.*` keys.
- [x] en/fr locales under `onboarding.contacts.createContact.*`.
- [x] Tests: matrix rows (form + row hook), model, Welcome + routing updates; rewrite the two e2e specs (form in step 1, graph legend shows the organisation).
- [x] `deferred-work.md` -- close DW-760; DW-1240+ for decisions.

**Acceptance Criteria:**

- Given a saved contact with a company, when it lands, then the footer reads "Continue with 1 contact" and the graph pane legend counts 1 contact and 1 organisation.
- Given Back to choices after a save, then the Create a contact row reads "Done: 1 contact added" and has focus.

## Implementation Notes

- Non-interactive run (as 93.5): decisions taken without the owner are logged as DW-1240..1243 (last name required; generic save-failure sentence; focused saved line instead of a frame announcement and Save's weight following the count; the dead Gmail page's link to the removed page). DW-1244 (review) tracks planning artifacts that still name the deleted page.
- Implemented directly in the build session (no implementation subagent): the spec, investigation and tests were already in context.
- Verified the premises the graph AC rests on: a bare `company` string goes through `CompanyRelationManager.findOrCreateCompany` + `createWorksAtRelation` (the bulk-import path), and the onboarding pane refetches on `contact`/`company`/`entity` `kg:change`. The create workflow returns only `was_merged: false` (stored; a review-band duplicate is queued after commit) or `true` (merged).
- The old page sent a first-name-only contact the workflow rejects (`createContactFormSchema` requires both names; the handler schema strips `allow_partial_name`): fixed by requiring both (DW-1240).
- Removed: `ManualOnboarding.tsx` (+ story, unit test, `onboarding.manual.*` keys in en/fr and the i18n test mock, its eslint suppression), `useWayInActions.ts`, and the Skip-path e2e `onboarding-manual-path.spec.ts` (its journey now points at the rewritten create-contact spec). `/onboarding/manual` redirects to step 1. This is what keeps one form and one writer.
- Copy: the saved lines follow the frozen wording; French is gender-neutral ("Contact ajouté : {{name}}.").

## Spec Change Log

- 2026-12-11, PR #1213 security review (sensitive data to logs, medium): the frozen "The raw reason is logged, never shown" no longer holds. `result.error` is free text that can echo the typed name, email or company, so a failed save logs only `result.code` (`'none'` when absent) and a throw only the error's class name. Amended: Implementation Notes and DW-1241; the frozen block is left for the owner. Known-bad state avoided: contact field values in renderer logs. KEEP: the plain, generic alert above Save with the values kept, and the `useCreateContactRow.test.tsx` case asserting the logged payload carries no typed value.

## Review Triage Log

| #   | Finding                                                                                                                 | Layer            | Verdict | Action                                                                                                                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------- | ---------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Back to choices during a save unmounts the form: the outcome is lost and a reopened form can save the same person twice | blind, edge-case | medium  | patch: Back is `aria-disabled` and refused while saving; test                                                                                                                       |
| 2   | Spec says the reason is logged; only `result.code` (unset for these failures) was                                       | blind, edge-case | low     | patched (log `code` + `reason`), then reverted by the PR #1213 security review: `result.error` is free text that can echo typed values; only `code` is logged (see Spec Change Log) |
| 3   | The deleted page's test proved the payload passes the handler schema; nothing replaces it                               | blind            | medium  | patch: `onboardingContactFormContract.test.ts` (client snake-casing → handler schema → workflow form schema)                                                                        |
| 4   | Nothing pins that the Apple/import hooks stay mounted while the form is open                                            | blind            | low     | patch: Welcome test, Apple sync finishing with the form open still announces and lands Done                                                                                         |
| 5   | Merged line names the typed person, not the stored contact                                                              | blind            | low     | reject: from the user's side the person they typed is the one already there; reading the merged entity's name adds a branch for a rare case                                         |
| 6   | Row words stored in the session store as well as derived, stale after a language change                                 | blind            | low     | patch: store `{state, count}` only                                                                                                                                                  |
| 7   | French saved line assumes a masculine name; "réessayez Enregistrer" unidiomatic                                         | blind            | low     | patch: neutral and idiomatic copy                                                                                                                                                   |
| 8   | Spec/code drift (names, saved-line copy)                                                                                | blind            | low     | patch for the copy (shipped strings now match the frozen wording); the rest would edit this spec: reject                                                                            |
| 9   | Sprint-status row in-progress without a note while the spec is in review                                                | blind            | false   | the row is set to done with its note when the spec closes (step 5), in the same PR                                                                                                  |
| 10  | Planning artifacts still name the deleted page                                                                          | blind            | low     | defer: DW-1244 (owner-held planning docs)                                                                                                                                           |
| 11  | Inline ref callbacks churn per keystroke                                                                                | blind            | low     | reject: harmless (delete then set the same element); no user effect                                                                                                                 |
| 12  | "manual" naming survives in the e2e file, journey id and tag; `afterContactSave` tested beside the model                | blind            | low     | reject: renaming moves CI shard/journey ids for no user gain; the journey title and spec header say what it covers                                                                  |
| 13  | Company / job title over 200 characters fail the save with only the generic alert                                       | edge-case        | low     | patch: inputs stop at the workflow caps (`CONTACT_FIELD_MAX_LENGTH`); contract test proves the cap                                                                                  |
| 14  | A name made only of HTML tags is emptied by `sanitizeStrings` and fails generically                                     | edge-case        | low     | reject: unlikely input; the alert still says it was not saved and keeps the values                                                                                                  |
| 15  | `/onboarding/manual?dev-welcome` redirect drops the query                                                               | edge-case        | low     | reject: DEV-only bypass on a path nothing in the app links to                                                                                                                       |
| 16  | Merges-only row wording ("Done: no new contacts") never asserted                                                        | verification-gap | medium  | patch: merged test returns to the choices and asserts it                                                                                                                            |
| 17  | Merged branch only tested with an already camel-cased fixture                                                           | verification-gap | medium  | patch: contract test feeds `was_merged` through `deepTransformKeysToCamel`                                                                                                          |
| 18  | Gmail page still links to `/onboarding/manual`                                                                          | verification-gap | low     | already DW-1243                                                                                                                                                                     |

## Verification

**Commands:**

- `npm run typecheck`; `npm run lint`; `npm run check:components` -- no new violations
- `npx vitest run src/renderer/src/pages/onboarding tests/unit/pages` -- pass
- `npx playwright test tests/e2e/workflows/onboarding-manual-create-contact.spec.ts` -- pass (if an e2e build runs locally)
