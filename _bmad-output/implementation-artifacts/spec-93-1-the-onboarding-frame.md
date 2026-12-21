---
title: 'Story 93.1: The onboarding frame'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: 'fe4148a49b657602187fc3513a826dfc2fb86dc9'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-93-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: '23af66f296ca4ec884a5bc7c1eee432d2a85c2de'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** First run is a set of unrelated full-screen pages (`/welcome`, `/onboarding/{gmail,linkedin,manual,complete}`) with no step structure, no resume point, and onboarding state read two ways (raw SQL in `earlyHandlers.ts` and `UserService.getOnboardingStatus`).

**Approach:** One onboarding frame outside the shell: a layout route holding a 480px `onboarding-pane` (brand mark, step indicator, `h1`, lede, content, privacy line, divider, footer) beside a graph-pane slot, plus one always-mounted live region. Steps 1–3 (`/welcome`, `/onboarding/ai`, `/onboarding/complete`) and the two guide mount points (`/onboarding/local-ai`, `/onboarding/assistant`) render inside it. `UserService.getOnboardingStatus` becomes the single reader (not started / in progress / completed + resume step); the SQL moves out of `earlyHandlers.ts` into one leaf reader function that `UserService.getOnboardingStatus` and the pre-init early handler both call.

## Boundaries & Constraints

**Always:**

- Reuse Story 90.7 `--setup-*` tokens and `components/setup/*` (`SetupTextLink`, `RowActionButton`, `setupCn`, `setupFocusRing`, `setupText`); px for DESIGN dimensions, `text-setup-*` roles for type (14px root). Dark mode comes from the tokens' `.dark` twins.
- Footer matrix (UX-DR58): step 1 no Back, Skip until a contact count > 0 then primary "Continue with {count} contacts"; step 2 Back + Skip, then Continue once a row has a status; guide Back to opener, no Skip, Continue to step 3 always enabled — outline until a result, primary after, outline "Continue without AI" after a failure; step 3 Back only. Back never undoes work. Skip on step 1 → step 2, on step 2 → step 3.
- On every step/guide change focus moves to the `h1` (`tabindex="-1"`), whose text starts with `sr-only` "Step n of 3:"; `document.title` = "Step n of 3: {title} — PersonalFLOW"; no transition. A guide shows the step it returns to (opener step, from router state, default 2).
- Exactly one polite live region, mounted by the frame for its whole life; steps announce through a frame context (one message per outcome).
- `<html lang>` follows i18n language app-wide, live. Step 1 has a labelled language control at the top right of the pane; options written in their own language with `lang`.
- Entering a step records it (`updateOnboarding(step,false)`); a guide records nothing, so a relaunch resumes at the opener step. While not completed, `/` and `/dashboard` redirect to the resume step's route. Step 3 "Open the graph" (primary, → `/network`) and "Open contacts" (outline, → `/contacts`) set `onboarding_completed`.
- Reader semantics: `onboarding_completed` truthy → `completed` (step 3); otherwise stored `onboarding_step` 1–3 → `in_progress` at that step; anything else → `not_started` (step 1). No new persisted field (old writers only ever stored step 1 uncompleted, so legacy values map as-is). Payload is additive: `{ state, step, completed }`. `kg:user:updateOnboarding(step, completed)` unchanged (e2e bypass `(2,true)`, reset `(0,false)`).
- i18n keys in en and fr (French nbsp before `:`), stable React keys, two-pane layout never stacks; at 200% zoom the left pane is `min(480px,100vw)` and the graph slot is not drawn under 320px.

**Never:**

- No guide content (91.9/92.4), no graph pane drawing (93.2), no step-1 choice rows/import/form (93.3–93.6), no step-2 rows (93.7), no summary tiles (93.9): those slots get minimal placeholders marked with their story. Step 1 keeps today's three path buttons (same `data-testid`s) as interim content until 93.3/89.2.
- No forked tokens or setup components; no second onboarding-state reader; no new dependency; no change to `/onboarding/{gmail,linkedin,manual}` pages beyond what compiles.

## I/O & Edge-Case Matrix

| Scenario                             | Input / State            | Expected Output / Behavior                            | Error Handling             |
| ------------------------------------ | ------------------------ | ----------------------------------------------------- | -------------------------- |
| Fresh install                        | no props                 | `{state:'not_started', step:1}`; app opens `/welcome` | —                          |
| Relaunch on step 2                   | stored step 2            | `in_progress` step 2; `/` → `/onboarding/ai`          | —                          |
| Relaunch with guide open from step 3 | stored step 3            | resumes `/onboarding/complete`, not the guide         | —                          |
| Legacy install mid-onboarding        | step 1, not completed    | `in_progress` step 1                                  | —                          |
| Completed                            | `onboarding_completed=1` | `completed`; onboarding routes → dashboard            | —                          |
| Early IPC before services            | early DB                 | same reader output                                    | read error → `not_started` |

</frozen-after-approval>

## Code Map

- `src/services/kg/UserService.ts:440-517` -- `getOnboardingStatus`/`updateOnboardingStatus`/`completeOnboarding`, `ONBOARDING_FINAL_STEP=2`; becomes the single reader; SQL + derivation go to a leaf `src/services/kg/helpers/onboardingStatus.ts` (`readOnboardingStatus(db: IDatabaseAccess)`, use `all` not `get`) so the early handler does not import the UserService graph.
- `src/electron/handlers/earlyHandlers.ts:27-59` -- raw SQL early `kg:user:getOnboarding`; must call the UserService reader.
- `src/types/services/user.types.ts`, `src/renderer/src/types/kg-api-domains.d.ts:177`, `src/renderer/src/ipc/operations/miscOperations.ts:70` -- onboarding result types.
- `src/renderer/src/hooks/app/useOnboarding.ts` -- cached status hook; add `status`, final step 3, fix stale `isCompleted` closure in `updateStep`.
- `src/renderer/src/layout/AppRoutes.tsx` -- onboarding gate + routes; wrap onboarding routes in a frame layout route.
- `src/renderer/src/pages/Welcome.tsx` -- current step 1 (language dropdown, Gmail/LinkedIn/Manual buttons, Skip completes); rewrite inside frame.
- `src/renderer/src/pages/onboarding/OnboardingComplete.tsx` -- LinkedIn-era completion; rewrite as minimal step 3.
- `src/renderer/src/components/setup/*` -- 90.7 building blocks; `components/sidebar/Brand.tsx` + `assets/symbol.svg` -- brand glyph.
- `src/renderer/src/i18n/index.ts` -- language change; add `<html lang>` sync. Locales `i18n/locales/{en,fr}.json`; test i18n mock `tests/setup/vitest.setup.ts`.
- `src/renderer/src/utils/platform.ts` -- `isMac()` for traffic-light clearance.
- Tests to update: `tests/unit/pages/{Welcome,OnboardingComplete,OnboardingRouting}.test.tsx`, `tests/unit/hooks/useOnboarding.test.ts`, `tests/unit/handlers/userHandlers.test.ts`, `tests/integration/onboarding-{service,ipc}-wiring.test.ts`, e2e `tests/e2e/workflows/onboarding-{welcome-screen,manual-path,manual-create-contact}.spec.ts`, stories `pages/onboarding/__stories__/{Welcome,OnboardingComplete}.stories.tsx`.

## Tasks & Acceptance

**Execution:**

- [x] `src/services/kg/helpers/onboardingStatus.ts` + `src/services/kg/UserService.ts` -- `OnboardingStatus` type, `deriveOnboardingStatus` + `readOnboardingStatus(db)`; `getOnboardingStatus` delegates; `updateOnboardingStatus` returns the derived status; final step 3 -- AD-32 single reader.
- [x] `src/electron/handlers/earlyHandlers.ts` -- call `readOnboardingStatus` -- removes the second reader.
- [x] types files above -- additive `{ state, step, completed }` -- consistent bridge.
- [x] `src/renderer/src/hooks/app/useOnboarding.ts` -- expose `status`; map step; record-step helper -- resume.
- [x] `src/renderer/src/pages/onboarding/frame/` -- `onboardingSteps.ts` (routes/step config), `OnboardingFrame.tsx` (layout route, live region, context), `OnboardingPane.tsx`, `StepIndicator.tsx`, `OnboardingFooter.tsx`, `PrivacyLine.tsx`, `LanguageControl.tsx`, `BrandMark.tsx` -- the frame.
- [x] `src/renderer/src/pages/Welcome.tsx`, new `pages/onboarding/AskYourContacts.tsx`, new `pages/onboarding/OnboardingGuidePlaceholder.tsx`, rewritten `pages/onboarding/OnboardingComplete.tsx` -- steps and guide mounts.
- [x] `src/renderer/src/layout/AppRoutes.tsx` + new `layout/onboardingRoutes.tsx` -- frame layout route and resume redirect in a helper so baselined/oversized `AppRoutes` does not grow (`check:components`).
- [x] `src/renderer/src/i18n/index.ts` -- `<html lang>` sync.
- [x] locales + test i18n mock -- `onboarding.steps.*`, `onboarding.ai.*`, `onboarding.summary.*`, `onboarding.localAi.*`, `onboarding.assistant.*` placeholder keys.
- [x] tests -- unit (node/happy-dom, counts for diff coverage): reader derivation + SQL with mocked `all` incl. throw, early handler, footer matrix, focus to `h1`, sr-only prefix, document title, single polite region, `<html lang>` (init + change), resume redirect incl. guide-open relaunch; node-db integration for the real SQL; update listed existing unit/integration/e2e tests and stories.

**Acceptance Criteria:**

- Given any onboarding route, when it renders, then no rail/top bar/palette mounts, exactly one `onboarding-pane` shows its parts in the UX-DR13 order, and the privacy line appears only on steps 1 and 3.
- Given a step change, when the new step mounts, then the `h1` has focus, starts with "Step n of 3:", and `document.title` matches.
- Given the guides, when opened from step 2 or 3, then they render in the frame showing the opener's step, Back returns to the opener, Continue goes to step 3.
- Given step 3, when "Open the graph" or "Open contacts" is pressed, then `onboarding_completed` is set and the shell route opens.
- Given the language control on step 1, when French is chosen, then `<html lang="fr">` immediately.

## Spec Change Log

## Review Triage Log

| #   | Finding                                                                                             | Layer            | Verdict      | Action                                                                            |
| --- | --------------------------------------------------------------------------------------------------- | ---------------- | ------------ | --------------------------------------------------------------------------------- |
| 1   | A failed status read cached NOT_STARTED, so `recordStep(1)` could un-complete a finished onboarding | edge-case        | patch (high) | `latestRead` guard: step records wait for the read and are skipped when it failed |
| 2   | A stale localStorage cache could record a step before the fresh read returned                       | edge-case        | patch        | covered by the same `latestRead` await                                            |
| 3   | A step-3 `(3,false)` record could land after `(3,true)`                                             | edge-case        | patch        | serialized write queue; a step record never un-completes                          |
| 4   | `document.title` not restored when leaving onboarding                                               | blind            | patch        | unmount cleanup in `OnboardingPane`                                               |
| 5   | `recordingStep` cleared in `finally` even when another step took over                               | blind            | patch        | clear only when it still matches                                                  |
| 6   | Exit order on step 3 untested                                                                       | verification-gap | patch        | deferred-promise test in OnboardingComplete.test                                  |
| 7   | `status` object unstable across renders                                                             | blind            | patch        | `useMemo`                                                                         |
| 8   | `<html lang>` named the raw unsupported locale                                                      | edge-case        | patch        | prefer `resolvedLanguage`; test for `de` → `en`                                   |
| 9   | Dead i18n keys (`gmailPath.recommended`, `linkedinPath.compatibility`)                              | blind            | patch        | removed in en and fr                                                              |
| 10  | Failed completion write leaves onboarding open behind the shell                                     | edge-case        | defer        | DW-582                                                                            |
| 11  | Focus drops when Skip swaps to Continue                                                             | edge-case        | defer        | DW-583 (reachable only after 93.3/93.7)                                           |
| 12  | Legacy `public/index.html` + `renderer.js` call a missing `getOnboardingStatus`                     | blind            | defer        | DW-584                                                                            |
| 13  | Clamp step to max 3 in zod                                                                          | blind            | reject       | the graph-visual e2e writes `(5,true)`; the reader clamps instead                 |
| 14  | Add a "system" language option                                                                      | edge-case        | reject       | UX-DR71 lists only languages                                                      |
| 15  | Legacy gmail/linkedin/manual paths skip step 2; two meanings of Skip                                | blind            | reject       | frozen intent excludes the legacy paths                                           |
| 16  | Early handler logs no error                                                                         | blind            | reject       | low value; the fallback is the safe not-started state                             |
| 17  | Graph-visual "Skip for now" fallthrough                                                             | edge-case        | reject       | out of scope, unchanged behaviour                                                 |
| 18  | Dynamic i18n keys in the guide placeholder                                                          | blind            | reject       | keys are a closed set validated by validate:i18n                                  |
| 19  | Rate-limited stale resume                                                                           | edge-case        | reject       | the read is one row at launch                                                     |
| 20  | Step constants duplicated main/renderer                                                             | blind            | reject       | cross-process; both pinned by tests                                               |

## Design Notes

The frame is a pathless layout route around the five onboarding routes so the live region and frame context survive step changes; each step page renders `OnboardingPane` with its config and footer props. `OnboardingFooter` is a pure component driven by `kind` + state props so the matrix is unit-testable and later stories only feed state (contact count in 93.3, row status in 93.7, guide result in 91.9/92.4). Contact count wiring for step 1 is 93.3's; step 1 here passes 0.

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/pages tests/unit/hooks/useOnboarding.test.ts tests/unit/handlers/userHandlers.test.ts src/renderer/src/pages/onboarding` -- expected: pass
- `npx vitest run --project node-db tests/integration/onboarding-service-wiring.test.ts tests/integration/onboarding-ipc-wiring.test.ts` -- expected: pass

## Implementation Notes

- Scope gate: spec ~2,300 tokens, above the 1,600 guide; kept whole (one cohesive frame across layers; the user pre-approved the build).
- Record a step only when it differs from the stored one (rate limit 20/min, StrictMode double effects). Old localStorage cache entries without `state` stay valid.
