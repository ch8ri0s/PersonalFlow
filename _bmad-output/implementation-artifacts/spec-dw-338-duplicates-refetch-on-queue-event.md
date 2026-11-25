---
title: 'Lot R: the Duplicates badge and queue refetch when a review group is queued (DW-338)'
type: 'bugfix'
created: '2026-11-25'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
baseline_commit: '1c3e7aefa63abc21e63aca16b8dc83afc73b4759'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** When a duplicate review group is queued in the background, main emits a `Contact` / `updated` graph change whose only entity id is synthetic. Two paths emit it:

- the Apple port, after an engine run, with `` `${pluginName}-dedup-check` `` (`contactDedupWiring.ts:95`);
- since DW-303, the facade's background check, with `contact-create-dedup-check`.

The rail badge (`useDuplicateCount`, fetched once on mount) and an open Duplicates queue (`useDuplicateListState`) never listen for it. A new group therefore appears only on the next mount or filter change.

**Approach:**

- **Shared contract:** add a small module, `src/shared/duplicateQueueChange.ts`. It holds the `-dedup-check` id convention: a builder `dedupCheckChangeId(source)` and a predicate `isDuplicateQueueChangeId(id)`. The Apple port builds its id through it. After #1100 merges, the facade's `CONTACT_CREATE_DEDUP_CHECK_ID` is defined from it too.
- **Renderer hook:** add one hook, `useDuplicateQueueChangeRefresh(refresh)`. It subscribes through `dataService.subscribe('contact', …)`, reacts only to changes with a duplicate-queue id (using `changedIds` for coalesced broadcasts), and calls `refresh` once per burst after a short debounce. Unmounting clears the subscription and any pending timer.
- **Wiring:** `useDuplicateCount` refetches the badge through the hook. `useDuplicateListState` reloads the current page and filters through it.
- **What does not trigger a refetch:** ordinary contact edits refetch neither the badge nor the list, so a queue being reviewed does not reshuffle under the user.
- **Tests:** cover the hook (matching, ignoring, debounce, cleanup) and both consumers.
- **Ledger:** close DW-338 once #1100 has brought it onto dev.

</frozen-after-approval>

## Implementation Notes

- New `src/shared/duplicateQueueChange.ts` (`DEDUP_CHECK_ID_SUFFIX`, `dedupCheckChangeId`, `isDuplicateQueueChangeId`); `contactDedupWiring.ts` builds the Apple id with it. The facade id (`CONTACT_CREATE_DEDUP_CHECK_ID`, from #1100) switches to it after #1100 merges.
- New `hooks/domain/useDuplicateQueueChangeRefresh.ts`: `dataService.subscribe('contact')`, matches announcement ids via `changedIds` (coalesced broadcasts too), 300 ms trailing debounce, latest `refresh` via a ref (no resubscribe), cleanup on unmount.
- `useDuplicateCount` and `useDuplicateListState` call it with their existing fetch (`fetchCount`, `loadGroups` with the current page and filters).
- Tests: the hook (match, coalesced match, ignore ordinary edits, burst → one refresh, latest refresh without resubscribe, unmount cleanup), the shared ids, the badge refetching on an announcement but not on an edit, the queue reloading with unchanged params.
- Verified: `npm run typecheck`, `npm run lint`, `check:circular`, `check:components`; vitest on DuplicateManagement, duplicate hooks, shared, contactDedupWiring — all pass.
- After review: the first-sync sweep's id (`<connector>-sync-dedup`, a third path the intent missed) now goes through `dedupCheckChangeId(`${connector}-sync`)`, so Google/Outlook first-sync groups also reach the badge and queue; the badge refetches silently after its first load (no blink); `isDuplicateQueueChangeId` needs a non-empty prefix and `dedupCheckChangeId` refuses an empty source; the wiring tests assert ids through the helper; the badge test uses fake timers.

## Review Triage Log

| #   | Finding                                                                       | Verdict | Evidence                                                                                | Route                                     |
| --- | ----------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------- | ----------------------------------------- |
| 1   | First-sync sweep queues groups with `-sync-dedup`, not matched                | medium  | `contactSyncWiring.ts:117`                                                              | patch (id through the contract)           |
| 2   | Comment "same shape as the first-sync sweep" false                            | low     | It was a different shape                                                                | patch (shapes now match; comment updated) |
| 3   | Badge blinks on every refetch                                                 | medium  | `fetchCount` set `isLoading`, `RailGroups` hides the badge while loading                | patch (loading state only on first load)  |
| 4   | Badge stays stale after the user resolves groups on the page                  | low     | Separate hook instance; merges emit real ids the hook ignores; pre-existing             | defer (new DW)                            |
| 5   | An announcement reloads the page, so a higher-confidence group can shift rows | low     | Accepted: the intent is to show new groups; only ordinary edits must not reshuffle      | reject                                    |
| 6   | Company groups not covered                                                    | false   | No background path queues Company groups or announces them                              | reject                                    |
| 7   | List-state test mocks the hook                                                | low     | The hook's bus behaviour is tested on its own; the list test pins the wiring and params | reject                                    |
| 8   | Badge test sleeps on real timers                                              | low     | Direct swap to fake timers                                                              | patch                                     |
| 9   | Hook debounce stacks on the manager's 150 ms                                  | low     | ~450 ms latency, harmless; keeps one refetch per burst across batches                   | reject                                    |
| 10  | Wiring tests hardcode the literal id                                          | low     | Assert through `dedupCheckChangeId`                                                     | patch                                     |
| 11  | DW-338 closure and the facade switch not durable                              | false   | Both land in this PR after #1100 merges, before it opens                                | reject                                    |
| 12  | Predicate accepts `-dedup-check` / empty source                               | low     | Direct guard                                                                            | patch                                     |
- After merging #1100: the facade's `CONTACT_CREATE_DEDUP_CHECK_ID` is now `dedupCheckChangeId('contact-create')` and the Apple announcer (moved by #1100) builds its id through the contract; DW-338 closed, DW-344 opened (badge stale after page resolutions). Re-verified: typecheck, lint, the unit suites for electron init, contact workflow, duplicate hooks, shared, DuplicateManagement and sidebar, and the dedup integration suite — all pass.
