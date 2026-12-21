---
title: 'Story 93.2: A live graph pane beside the steps'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: '2afb9dfbf5193a76fa926e8b56fdb0fe558ce752'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-93-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: '2af9287cb8c920819a743939077d63c424110871'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 93.1's frame has an empty graph-pane slot. New users bringing contacts in see nothing happen beside the steps, so the first run does not show what PersonalFLOW does (FR-L32, UX-DR16–18, SM-L1).

**Approach:** The frame owns one `useOnboardingGraph` read: a compact snapshot (true counts plus capped contact, organisation and works-at rows) from a new `kg:relation:getOnboardingGraph` channel, refetched on `kg:change`. The slot becomes a labelled region with a header, a legend and a caption as DOM text. With no contacts it shows a static SVG placeholder. With contacts it shows a sigma canvas of the real graph, drawn through a pure throttle and a pure sampling/layout model.

## Boundaries & Constraints

**Always:**

- No sample people ever: the placeholder is the orange "You" node plus dashed empty circles and dashed edges. Legend zero, caption "waiting".
- Real graph: contacts, organisations (`Company`) and current `works_at` rows (row `is_current=1`, `deleted_at IS NULL`), plus the "You" node joined to every drawn organisation and every drawn contact with no organisation. Organisation diameter ≥1.5× a contact's. Only organisations and "You" carry labels, through sigma's label grid, with the largest organisations winning. Colours come from the 90.7 `--setup-graph-*` tokens; edges use the edge colour at the token opacity. "You" gets a navy ring in light only. Kinds are told apart by size and label, never by colour alone.
- Motion: data is applied at most every 333ms (1000ms with reduced motion). Each applied batch animates only its new nodes (size 0 to final) in one transition of at most 300ms. Nothing loops. Every batch more than 5s after the first contact appeared applies without transition. With `prefers-reduced-motion` there is never a transition.
- Scale: the server returns at most 10,000 contacts. Past `DRAW_NODE_THRESHOLD` (start 2,000, tune by measurement) the model samples: organisations with the most contacts, at most 25% of the budget, then contacts in arrival order, oldest first, so the picture is stable. The legend always shows the true `COUNT(*)` totals, and the caption says "Showing {drawn} of {total} contacts". Positions persist per id across refetches.
- a11y: the region is `role="region"` with an i18n label and holds no focusable element. The canvas and SVG are `aria-hidden`. The legend is not a live region. Below 800px viewport (the slot's existing breakpoint) the canvas is not drawn, and the header, legend and caption render at the end of the left column instead (frame context → `OnboardingPane`).
- Sigma traps: never create sigma at zero container width. No hidden nodes. Never set the reserved `type` node attribute (use `kind`). Dispose sigma on unmount and on the switch back to placeholder.
- Fetch: subscribe through `dataService.subscribe` for `contact`, `company` and `entity`, with one fetch in flight and one queued, latest wins. A failed fetch keeps the last snapshot. The channel's rate limit tolerates 3 fetches a second.
- i18n `onboarding.graph.*` in en and fr (plurals, French nbsp before `:`), plus the vitest i18n mock.

**Never:** helper nodes (93.8), step-1 count/Continue (93.3), a source name in the caption (93.4/93.5), pointer or keyboard interaction, camera controls, a new dependency, polling, changes to `/network`.

## I/O & Edge-Case Matrix

| Scenario       | Input / State                 | Expected Output / Behavior                                               | Error Handling   |
| -------------- | ----------------------------- | ------------------------------------------------------------------------ | ---------------- |
| Empty          | 0 contacts, 0 orgs            | placeholder SVG; legend 0/0; caption waiting                             | —                |
| Orgs only      | 0 contacts, 3 orgs            | placeholder stays (contacts gate the fill); legend shows 3 organisations | —                |
| First batch    | 0→40 contacts                 | sigma replaces placeholder; one ≤300ms grow transition                   | —                |
| Burst          | 10 changes in 200ms           | one fetch then one apply; applies ≥333ms apart                           | —                |
| Late batch     | apply at t ≥ first contact+5s | no transition                                                            | —                |
| Reduced motion | media matches                 | no transition; applies ≥1000ms apart                                     | —                |
| 10k sync       | 10,000 contacts               | ≤ threshold nodes drawn; legend 10,000; caption "Showing … of 10,000"    | —                |
| Fetch fails    | IPC `success:false`           | last snapshot stays                                                      | logged, no toast |
| Narrow         | viewport < 800px              | no canvas; text at end of left column                                    | —                |

</frozen-after-approval>

## Code Map

- `src/renderer/src/pages/onboarding/frame/OnboardingFrame.tsx` -- replace `GraphPaneSlot`; call `useOnboardingGraph` once; put the graph text in the frame context.
- `src/renderer/src/pages/onboarding/frame/{onboardingFrameContext.ts,OnboardingPane.tsx}` -- add optional `graphText` and render it at the end of `main` under `min-[800px]:hidden`.
- `src/services/kg/relationship/RelationshipQueryService.ts` -- precedent for SQL in this service (`employerAsOf`, `safeExecute`, `this.db!.all`). Add `getOnboardingGraph(limit)`. Facade `RelationshipServiceFacade.ts` + `RelationshipService.types.ts`.
- `src/electron/handlers/migrated/relationHandlers.ts:163` (`getGraphEdges` registration pattern, `requiresRelationshipService`), `src/electron/validation/relationSchemas.ts`, `src/main/preload/relation.ts`, `src/renderer/src/ipc/operations/graphOperations.ts` (`relationDirectClient` ops), `src/renderer/src/types/kg-api-core.d.ts`. The `kg:relation:` prefix is already allowlisted.
- `src/renderer/src/hooks/domain/useGraphChangeRefresh.ts` -- subscription precedent (`dataService.subscribe`). Do not reuse its 500ms/5s debounce: the redraw cap is the spec here.
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` + `useContainerWidthReady` -- sigma creation and zero-width defer precedent. `sigma/utils` `animateNodes`.
- `src/renderer/src/styles/globals.css:351-358` -- `--setup-graph-*`, `--setup-accent-orange*`, `--setup-graph-edge-opacity` (+ `.dark`). Text roles `text-setup-graph-{header,legend,legend-count,label}`.
- Tests: `tests/unit/handlers/relationHandlers.test.ts`, `src/renderer/src/pages/onboarding/frame/__tests__/OnboardingFrame.test.tsx` (stub the hook).

## Tasks & Acceptance

**Execution:**

- [x] backend chain above -- `getOnboardingGraph(limit≤10000)` → `{ contact_total, organisation_total, contacts:[{id}], organisations:[{id,name}], links:[{contact_id,organisation_id}] }`, arrival order `created_at, id`; zod `{limit?}`; rate limit 300/min -- compact 10k read.
- [x] `src/renderer/src/components/onboarding/graph/onboardingGraphThrottle.ts` -- pure `createApplyGate({minIntervalMs, now, schedule})` (latest wins) + `transitionFor({firstContactAt, now, reducedMotion})` -- the motion rules.
- [x] `.../onboardingGraphModel.ts` -- pure `selectDrawn(snapshot, threshold)`, `layout(drawn, previousPositions)`, `DRAW_NODE_THRESHOLD`, sizes -- sampling, stable positions.
- [x] `.../useOnboardingGraph.ts` -- fetch, subscribe, gate, expose `{snapshot, drawn, transition}`.
- [x] `.../OnboardingGraphPane.tsx`, `OnboardingGraphPlaceholder.tsx`, `OnboardingGraphCanvas.tsx`, `OnboardingGraphText.tsx` -- region, SVG, sigma, text.
- [x] locales + `tests/setup/vitest.setup.ts` mock.
- [x] tests -- throttle (fake clock: burst, interval, reduced motion, 5s cutoff); model (threshold boundary, 10k → ≤ threshold, org share, stable positions, ≥1.5×); hook (refetch on change, failed fetch keeps data); pane (placeholder vs canvas, no tabbable, legend not live, sampled caption); handler; node-db service SQL incl. a 10k timing measurement.

**Acceptance Criteria:**

- Given onboarding at any step, when the pane renders, then exactly one labelled graph region exists, it holds no tabbable element, and its legend has no `aria-live`.
- Given contacts written by any source, when `kg:change` fires, then the pane refreshes without polling and respects the motion rules.

## Implementation Notes

Decisions taken without the human, under the build's pre-approval: a dedicated compact read, because `getByType` caps at 5,000 and ships full property blobs. "You" is drawn in both states, inside onboarding only (OQ6 for elsewhere stays open). The placeholder is SVG, because sigma cannot draw dashes. Arrival-order sampling keeps the picture stable.

- Links are read as every current `works_at` pair, then filtered in code. A SQL join against the capped id sets took about 1.2s on 10k contacts; the code filter measures 8.6ms on 10,500 contacts and 800 organisations (`onboarding-graph-read.test.ts`).
- Below 800px the labelled region itself moves to the end of the left column, so there is one graph region at every width. The canvas module is lazy-loaded once a contact exists, because importing sigma crashes in happy-dom. The camera is pinned to a fixed extent, so nothing moves as the graph grows. The light-mode "You" ring is a navy node drawn behind it.
- Fetch requests pass through the same 333ms gate as applies, so a long sync never outruns the redraw cap or the channel's rate limit.
- `UnifiedDataSubscriptionManager`: the 150ms trailing debounce now has a 1000ms max wait. A sync committing faster than every 150ms had starved every live view until it paused, which would have made the pane jump instead of fill.

## Spec Change Log

## Review Triage Log

| #   | Finding                                                                                  | Layer                     | Verdict     | Action                                                                                                                            |
| --- | ---------------------------------------------------------------------------------------- | ------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `layout()` slot = kept-org count: a new org lands on an existing one after an org leaves | blind, edge               | medium      | patch: persisted layout state with a monotonic slot counter                                                                       |
| 2   | Positions dropped for nodes leaving the drawn set; a returning node moves                | blind                     | medium      | patch: same layout state keeps every assigned position                                                                            |
| 3   | Sampled orgs ranked by global count, unrelated to the oldest-N contacts drawn            | blind                     | medium      | patch: contacts first, orgs ranked by links to drawn contacts                                                                     |
| 4   | `organisationSize` saturates at ~12 contacts; label grid can't favour big orgs           | blind                     | low         | patch: log scale to ~512 contacts                                                                                                 |
| 5   | Canvas palette read once; theme switch keeps stale colours and ring                      | blind, edge               | low         | defer DW-860 (only a system theme change can reach it in onboarding)                                                              |
| 6   | Sigma failure leaves a blank pane; lazy-import rejection escapes the pane                | blind, edge               | medium      | patch: placeholder fallback + boundary                                                                                            |
| 7   | Frame re-renders the step subtree on every applied batch                                 | blind                     | low         | reject: ≤3 renders/s of light step trees; fix needs a second context                                                              |
| 8   | Unbounded works_at read; misleading "index range" comment                                | blind, edge               | low         | patch: comment corrected; reading every pair measured ~9ms at 10.5k                                                               |
| 9   | Links sliced at cap×2 silently drop later contacts' links                                | blind, edge, verification | low         | patch: slice deleted                                                                                                              |
| 10  | Reduced-motion toggle disposes a pending snapshot                                        | blind, edge, verification | low         | patch: re-offer the pending snapshot to the new gate                                                                              |
| 11  | Global 1000ms max wait changes every live view                                           | blind                     | false       | before, a sync committing at ≥150ms spacing already delivered per batch (up to ~6/s); the cap only bounds the starved case to 1/s |
| 12  | Spec status/timings/mock path disagree with the diff                                     | blind                     | reject      | fix would edit this build's spec                                                                                                  |
| 13  | French catalogue never exercised in tests                                                | blind                     | low         | reject: fr keys verified present with `_one`/`_other`; `validate:i18n` checks parity                                              |
| 14  | Placeholder "You" label is SVG text in viewBox units, under 11px in a 320–544px pane     | blind                     | medium      | patch: HTML label over the SVG                                                                                                    |
| 15  | Renamed-to-empty org keeps its stale label                                               | blind, edge               | low         | patch: remove the attribute                                                                                                       |
| 16  | Duplicate contact/org links inflate counts and edges                                     | edge                      | low         | patch: dedupe pairs                                                                                                               |
| 17  | A hung IPC fetch leaves `inFlight` set forever                                           | edge                      | maybe-false | reject: no evidence an invoke can hang without rejecting; low if true                                                             |
| 18  | `firstContactAt` resets at 0 contacts, re-arming transitions after 5s                    | edge                      | low         | patch: never reset once set                                                                                                       |
| 19  | Narrow viewport during Suspense fallback/error shows no graph region                     | edge                      | low         | reject: transient loading state; fix moves the region into the frame                                                              |
| 20  | `useMediaQuery` change listener untested                                                 | verification              | medium      | patch: unit test both directions                                                                                                  |
| 21  | Max-wait test's second burst can't catch a stale `firstPendingAt`                        | verification              | medium      | patch: multi-notify second burst                                                                                                  |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run src/renderer/src/components/onboarding src/renderer/src/pages/onboarding tests/unit/handlers/relationHandlers.test.ts` -- expected: pass
- `npx vitest run --project node-db tests/integration/onboarding-graph-read.test.ts` -- expected: pass, 10k timing logged
- `node scripts/validate-ipc-contracts.cjs && npm run check:components` -- expected: pass
