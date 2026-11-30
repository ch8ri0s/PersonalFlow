---
title: 'Lot U: Duplicates badge refreshes after page resolutions; bootstrap backfills pinned (DW-344, 349)'
type: 'bugfix'
created: '2026-11-26'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
baseline_commit: 'afdbcd1cb36c836e4e23772f4654d89bf9cfd92b'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:**

- **DW-344:** the rail Duplicates badge (`useDuplicateCount`, mounted in `RailGroups`) is a separate instance from the Duplicates page. It refetches only on a duplicate-queue announcement (DW-338). Merging, dismissing or keeping groups separate on the page, and the page's historical sweep, refresh only the page list. The badge therefore keeps the old pending count until the next announcement or remount.
- **DW-349:** `registerServiceHandlers` (`src/main/index.ts`) calls `startConsentBackfill(services)` and `startBlockingKeyRekey(services)`. Nothing fails if either call is dropped.

**Approach:**

- **Badge (DW-344):** add a renderer-local signal, `notifyDuplicateQueueChanged()` / `subscribeDuplicateQueueChanged()`.
  - The Duplicates page already funnels every post-resolution refresh through its `refreshKey` bump. It notifies once whenever `refreshKey` changes after mount.
  - `useDuplicateCount` also refetches on that signal, silently as it already does.
  - The page's own list does not subscribe to the signal, so it does not reload twice.
- **Bootstrap (DW-349):**
  - Move the two post-registration backfill starts into one exported `startStartupBackfills(services)` in `src/electron/initialization/`, with a unit test that it starts both.
  - Add a source-level architecture test that `registerServiceHandlers` in `src/main/index.ts` calls `startStartupBackfills(`. Dropping the call, or either backfill inside it, then fails a test.
- **Ledger:** close DW-344 and DW-349. New DW ids are DW-350 or higher.

</frozen-after-approval>

## Implementation Notes

- New `src/renderer/src/hooks/domain/duplicateQueueSignal.ts` (a module-level listener set; a throwing subscriber does not stop the others). `pages/Duplicates.tsx` notifies in an effect on `refreshKey > 0`; `useDuplicateCount` subscribes with `fetchCount` and unsubscribes on unmount.
- New `src/electron/initialization/startup-backfills.ts` (`startStartupBackfills`, typed on the intersection of both services shapes). `src/main/index.ts` imports it in place of the two wiring imports and calls it where the two calls were.
- Tests: the signal (fan-out, unsubscribe, throwing subscriber), the badge refetching on the page signal and ignoring it after unmount, the backfill entry point starting both, and a source-level check that `registerServiceHandlers` calls `startStartupBackfills(services)` after `registerHandlersWithFactory(`.
- Verified: typecheck, lint, `check:components`, `check:circular`; the touched test files and `tests/unit/pages` — all pass.
- After review: Batch Review (`useBatchReviewState`) notifies after each skip, dismiss and merge resolves; the page-side notify moved into `useNotifyDuplicateQueueOnRefresh` (tested: no notify on mount, one per change); `useDuplicateCount` keeps only the latest response; `startStartupBackfills` isolates each start (tested: the re-key still starts when the consent start throws); the signal logs a throwing subscriber; the bootstrap source check strips comments and stops at the next top-level declaration. Re-verified: typecheck, lint, `check:components`, `check:circular`, DuplicateManagement, duplicate hooks, electron init and pages suites — all pass.

## Review Triage Log

| #   | Finding                                                    | Verdict | Evidence                                                                                           | Route                         |
| --- | ---------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------- | ----------------------------- |
| 1   | Batch Review resolutions never notify                      | medium  | `useBatchReviewState` skip/dismiss/merge; completion lands on a fresh page with `refreshKey === 0` | patch                         |
| 2   | Page-side notify untested                                  | medium  | Deleting the effect stayed green                                                                   | patch (extracted hook + test) |
| 3   | Bootstrap source check fooled by comments / wrong body end | low     | Substring match; end search missed `export`/`const`                                                | patch                         |
| 4   | `startStartupBackfills` does not isolate the two starts    | medium  | `startConsentBackfill` is unguarded; a throw would skip the re-key and abort bootstrap             | patch                         |
| 5   | Signal swallows subscriber errors silently                 | low     | Empty `catch`                                                                                      | patch (logger.warn)           |
| 6   | Overlapping badge refetches; older response can win        | low     | No request token in `fetchCount`                                                                   | patch (latest wins)           |
| 7   | Spec status not final                                      | false   | Finalized in this step                                                                             | reject                        |
| 8   | Resolutions outside the renderer stay unannounced          | low     | Renderer-local signal by design                                                                    | defer (DW-354)                |
| 9   | Test hygiene (leaking subscribers, stale comment)          | low     | Module-level set; comment misexplained order                                                       | patch                         |
