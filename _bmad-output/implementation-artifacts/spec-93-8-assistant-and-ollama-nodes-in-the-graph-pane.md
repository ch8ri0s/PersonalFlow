---
title: 'Story 93.8: Assistant and Ollama nodes in the graph pane'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: 'ca143eb6e9395e7d931235dcc31b157f58c5a395'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-93-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-93-7-step-2-ask-your-contacts.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: 'eeeac56d424057b9e2ca36c49059b0ff85abea79'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Once step 2 sets up an assistant or local AI, the onboarding graph pane (93.2) still shows only "You", contacts and organisations, so the user does not see the helper joined to their graph (FR-L32, UX-DR19), and the pane's text never says what is being set up.

**Approach:** A pure derivation in the onboarding pages layer turns 93.7's step-2 session (`aiChoiceSession`), the one AD-29 status and the watched assistant grant into helper nodes plus caption sentences. The frame reads it once and passes it to the pane, which draws each helper as a pill joined to "You" (placeholder SVG and sigma canvas) and adds the sentences to the caption.

## Boundaries & Constraints

**Always:**

- Node triggers (from the outcome, not the row state): assistant `connected` (skills failed included) unless its grant reads `revoked`/`none`; hand setup with grant `enabled`; Ollama when the local AI guide was visited this session and the status is `ready`. Both can show at once, keyed by helper id (`assistant`, `localAi`).
- No node while setting up; the caption says what is being set up: hand setup `pending` → "{name} needs your approval.", hand setup not yet enabled → "{name} is not connected yet.", Ollama visited and not `ready` (and not unavailable) → the shared AD-29 sentence. A drawn helper also gets one caption sentence (the pill is `aria-hidden`): "{name} is connected." / the shared `localAiStatus.modelInUse` sentence. Same sentences in the inline (<800px) text. Each sentence is one complete i18n key (en + fr); the caption is not a live region and nothing is announced.
- Pill: the full name inside (assistant name; "Ollama" through an i18n key), never truncated, `card` fill, 2px `accent-orange` stroke, 600 label in `nav-fg`, a 2px navy ring outside the stroke in light only. Joined to "You" by an edge drawn like every other edge (never orange). Placed by the layout in graph coordinates, not pinned to a pane corner; appears without transition. Not focusable, `aria-hidden`.
- Sigma: helper anchors carry `kind: 'helper'` (never `type`), no sigma label, never hidden; the HTML pill is positioned from `graphToViewport` inside `afterRender`.

**Never:**

- No KG writes, new IPC channel, polling or new store: read `aiChoiceSession` (93.7). No change to `/network`, `RelationshipGraph`, step 1, step 3 (`OnboardingComplete.tsx`), or 93.7's row behaviour.
- The helper derivation and the session are not imported outside `pages/onboarding/` and `components/onboarding/` (AC3, UX OQ6 stays open).
- Do not decide DW-721 / DW-582 / DW-825 / DW-760.

## I/O & Edge-Case Matrix

| Scenario            | Input / State                      | Expected Output / Behavior                                                  | Error Handling |
| ------------------- | ---------------------------------- | --------------------------------------------------------------------------- | -------------- |
| Nothing chosen      | fresh session                      | no pill, caption unchanged                                                  | —              |
| Assistant worked    | outcome connected "Claude Desktop" | pill "Claude Desktop" joined to You; caption "Claude Desktop is connected." | —              |
| Skills failed       | connected, skillsFailed            | pill still shown                                                            | —              |
| Revoked later       | connected, grant `revoked`         | no pill, no sentence                                                        | —              |
| Hand setup waiting  | handSetup, grant `pending`         | no pill; "… needs your approval."                                           | —              |
| Hand setup approved | handSetup, grant `enabled`         | pill                                                                        | —              |
| Ollama in progress  | visited, `not_running`             | no pill; shared not_running sentence                                        | —              |
| Ollama ready        | visited, `ready`                   | pill "Ollama"; modelInUse sentence                                          | —              |
| Ready, not visited  | not visited, `ready`               | nothing                                                                     | —              |
| Unavailable         | `os_unsupported`                   | nothing                                                                     | —              |
| Both, no contacts   | both set up, 0 contacts            | placeholder with two pills, each joined to You                              | —              |
| Status read fails   | status `null`                      | Ollama contributes nothing                                                  | logged in hook |

</frozen-after-approval>

## Code Map

- `src/renderer/src/pages/onboarding/step2/aiChoiceSession.ts`, `aiRowStates.ts` (`DeriveAiRowsInput`, `RowText`), `useAiChoices.ts` -- inputs and the precedent for the derivation; reuse, don't change behaviour.
- `src/renderer/src/components/ai/LocalAIStatusNotice.tsx` `localAIStatusSentence` -- shared AD-29 sentence (ready → `localAiStatus.modelInUse`).
- `src/renderer/src/hooks/ai/useLocalAIStatus.ts` (one cached read on mount, events after; main serves the cache unless `recheck`), `components/assistant/useHostGrantState.ts`.
- `src/renderer/src/pages/onboarding/frame/OnboardingFrame.tsx` -- calls `useOnboardingGraph` once; add the helpers read, pass to `OnboardingGraphPane` and inline `OnboardingGraphText`.
- `src/renderer/src/components/onboarding/graph/` -- `onboardingGraphModel.ts` (`layout`, `YOU_NODE_ID`, `LAYOUT_EXTENT`, organisation band 30–82), `onboardingGraphSigma.ts` (`syncGraph`, `nodeSpecs`, `edgeKeys`, `readPalette`), `OnboardingGraphCanvas.tsx`, `OnboardingGraphPlaceholder.tsx` (600×620 viewBox, You at centre, hubs at r=170), `OnboardingGraphText.tsx` (caption), `OnboardingGraphPane.tsx`.
- Tokens: `--setup-accent-orange`, `--setup-graph-ring`, `--setup-graph-edge*`, `--setup-nav-fg`, card fill (`globals.css`).
- Tests stubbing the frame: `src/renderer/src/pages/onboarding/frame/__tests__/OnboardingFrame.test.tsx` (mocks `useOnboardingGraph`), `tests/unit/pages/OnboardingRouting.test.tsx`, `tests/unit/security/story-6-9-no-account-required.test.ts`.

## Tasks & Acceptance

**Execution:**

- [x] `src/renderer/src/pages/onboarding/step2/graphHelpers.ts` -- pure `deriveGraphHelpers(DeriveAiRowsInput) → { nodes: {id, name: RowText}[], sentences: RowText[] }` per the matrix.
- [x] `src/renderer/src/pages/onboarding/step2/useOnboardingGraphHelpers.ts` -- session + status + watched grant → translated `GraphHelpers` (`nodes: {id,name}[]`, `sentences: string[]`), memoised by content.
- [x] `components/onboarding/graph/onboardingGraphModel.ts` -- `GraphHelper` type; `helperPoint(id)` deterministic slots outside the organisation band (two distinct slots).
- [x] `onboardingGraphSigma.ts` + `OnboardingGraphCanvas.tsx` + `OnboardingHelperPills.tsx` -- anchors and You edges in `syncGraph`; HTML pill overlay repositioned on `afterRender`.
- [x] `OnboardingGraphPlaceholder.tsx` -- SVG pills + edge to You.
- [x] `OnboardingGraphText.tsx`, `OnboardingGraphPane.tsx`, `OnboardingFrame.tsx` -- `helpers` prop; caption sentences.
- [x] locales en/fr `onboarding.graph.helper*`.
- [x] tests: derivation per matrix row; model slots; `syncGraph` on a real graphology `Graph`; placeholder and text render; frame passes helpers; AC3 import sweep (resolves relative specifiers, fails closed) + frame renders with helpers and calls no KG write; update frame-rendering test stubs.

**Acceptance Criteria:**

- Given a connected assistant or Ollama ready after a visit, when the pane renders, then a pill with the full name is joined to "You" and holds no focusable element.
- Given any module under `src/` outside `pages/onboarding/` and `components/onboarding/`, when imports are resolved, then none reaches `graphHelpers`, `useOnboardingGraphHelpers` or `aiChoiceSession`.

## Implementation Notes

Background run: intent gaps decided without the owner, recorded as DW-1270..: (1) node triggers from the outcome (skills-failed connect counts; Ollama needs the guide visited, like the row); (2) a drawn helper also gets a caption sentence (text equivalent); (3) the placeholder's helper edge is solid like the real graph's edges, while the placeholder's own edges stay dashed (OQ6 open); (4) helper slots are fixed layout points in graph coordinates outside the organisation band (top right, like the mock), not pane pixels; (5) the frame's second `useLocalAIStatus`/`useHostGrantState` instance costs one cached read on mount.

## Spec Change Log

## Review Triage Log

| #   | Finding                                                                                                            | Layer                   | Verdict | Action                                                                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------ | ----------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Pills centred on slots near the right edge are clipped by the pane's `overflow-hidden` for long names              | blind, edge-case        | medium  | patch: clamp each pill inside its overlay                                                                                                            |
| 2   | Pills can cover contacts clustered around outer organisations; slot comment claims "never sits on an organisation" | blind, edge-case        | low     | patch the comment only; overlap needs ~200+ organisations (org ring radius grows with slot count; 38 orgs stay under r≈45), reject the layout change |
| 3   | DW-1270.. decisions not written to `deferred-work.md`                                                              | blind                   | low     | patch: DW-1270..1275 written                                                                                                                         |
| 4   | Spec `in-review` vs tracker `in-progress`                                                                          | blind                   | false   | transient workflow state; both set to done before the PR                                                                                             |
| 5   | "Update frame-rendering test stubs" ticked but routing / story-6-9 tests unchanged                                 | blind                   | false   | both pass unchanged: the happy-dom setup mocks `window.kg` for the new reads                                                                         |
| 6   | `UNAVAILABLE_STATES` copied a third time                                                                           | blind                   | low     | patch: export once from `aiRowStates.ts` and reuse                                                                                                   |
| 7   | `GraphHelper.id` is a plain string; unknown id falls back to the local AI slot                                     | blind                   | low     | reject: two ids, both constants; a union adds surface for no reachable case                                                                          |
| 8   | `helperAssistantName: "{{name}}"` is a no-op key                                                                   | blind                   | low     | reject: harmless; removing it adds a string-or-key branch                                                                                            |
| 9   | Caption sentences keyed by their text                                                                              | blind, edge-case        | low     | patch: sentences carry the helper id as key (stable-ID rule)                                                                                         |
| 10  | Boundary test lets `components/onboarding` import the pages-layer helpers/session                                  | blind                   | low     | patch: those three modules reachable only from `pages/onboarding/`                                                                                   |
| 11  | Connected + grant `pending` / not-read-yet draws the pill                                                          | blind                   | false   | same rule as 93.7's row (Connected unless `revoked`/`none`), decided there (DW-1260)                                                                 |
| 12  | Placeholder pill position never checked against its edge end                                                       | blind, verification-gap | medium  | patch: test with a stubbed wrapper size                                                                                                              |
| 13  | Fallback (no WebGL / canvas boundary) never tested with helpers                                                    | verification-gap        | medium  | patch: test                                                                                                                                          |
| 14  | A helper change mid-grow snaps the running grow                                                                    | edge-case               | low     | reject: at most 300ms of animation lost, fix splits the sync effect                                                                                  |
| 15  | `off('afterRender')` never asserted                                                                                | verification-gap        | low     | reject: code correct; the mock cannot tell listeners apart                                                                                           |
| 16  | `validate:i18n` "(if present)" hedge in Verification                                                               | blind                   | low     | reject: fix edits this build's spec                                                                                                                  |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run src/renderer/src/components/onboarding src/renderer/src/pages/onboarding tests/unit/pages tests/unit/architecture` -- expected: pass
- `npm run validate:i18n` (if present) -- expected: pass
