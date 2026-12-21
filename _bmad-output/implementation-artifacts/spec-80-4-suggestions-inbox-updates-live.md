---
title: 'Story 80.4 — Suggestions Inbox updates live'
final_revision: da9b5f12c71d7a2b85304a23ad34b6c2860d2791
type: 'feature'
created: '2026-11-16'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-80-every-change-shows-up-live.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-80-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Suggestions Inbox learns about new suggestions only by polling (`useSuggestions` runs a `setInterval`; the Inbox passes 60 s), so a suggestion created by a scan, an agent or a plugin shows up late. Since Story 80.3 every suggestion write already broadcasts `kg:change` with `entityType: 'suggestion'`, but nothing in the renderer listens for it.

**Approach:** `useSuggestions` subscribes to `suggestion` changes through `dataService.subscribe` and refetches the list and counts once per delivered batch; the `autoRefresh` / `refreshIntervalMs` options and the interval are deleted. No live-update affordance is added, so the epic's i18n / `aria-live` criterion does not apply.

</frozen-after-approval>

## Implementation Notes

Planning decisions (investigated 2026-11-16, baseline `origin/dev` 0b9e3ee06):

- Subscription path: `dataService.subscribe(type, cb)` (`src/renderer/src/services/unifiedData/`), the same call `useTasks` uses. `SubscribableEntityType` is `EntityType | 'tag' | 'task'` and gains `'suggestion'`; check that `kgChangeClient.subscribe` and the `kg:subscribe` validation accept it, and that the facade's backend-change handler tolerates a non-`EntityType` value the way it does for `tag` / `task`.
- Burst criterion: the subscription manager already delivers one callback per entity type per 150 ms trailing debounce, on top of the main-process coalescing. The hook adds nothing but must not multiply it: one batch, one list fetch and one counts fetch. Tested with fake timers: 200 `suggestion` changes in one window produce one refetch.
- A live refetch is silent: it must not set `isLoading` (the Inbox would flash its loading state on every background change) and must be latest-wins so a slow older response never overwrites a newer one. A failed live refetch keeps the current list.
- The user's own approve / dismiss / defer also emit `suggestion` changes; the resulting refetch must leave the optimistic removal intact (the server no longer returns those rows under the active filter).
- Window-open criterion: no code. Broadcasts are lost only while no window exists; a new window mounts a fresh renderer whose hooks fetch on mount. A test pins the mount fetch.
- Not touched: the Gmail scan progress poll in `useSuggestionsInbox.ts` (it polls scan status, not suggestions), `useDataSourceSuggestions`, and anything in the main process.
- Tests: `tests/unit/hooks/ai/useSuggestions.test.tsx` (its `dataService` mock needs `subscribe`).

Implementation results (2026-11-16):

- Files changed: `src/renderer/src/hooks/ai/useSuggestions.ts` (subscription, `loadList` with silent / latest-wins, counts guard, interval and its two options removed), `src/renderer/src/components/suggestions/useSuggestionsInbox.ts` (drops the two options), `src/renderer/src/services/unifiedData/UnifiedDataFacade.types.ts` (`'suggestion'` subscribable).
- Tests are in the new `tests/unit/hooks/ai/useSuggestions.liveUpdates.test.tsx` (11 tests, wired to a real `UnifiedDataSubscriptionManager`); `useSuggestions.test.tsx` only gained a `subscribe` stub.
- Checks settled: `kg:subscribe` has no schema and `KgChangeOperations.subscribe` takes `entityType: string`, so `suggestion` passes; the facade's backend-change handler calls `cache.clear('suggestion')`, a prefix scan that matches nothing.
- The epic text says a 30-second interval; the hook's default was 30 s but its only caller, the Inbox, passed 60 s. Both are gone.
- Deferring a suggestion under the `pending` filter now removes the row about 150 ms later, when the write's own change triggers the refetch. Polling did the same within 60 s.
- The list is replaced on each change batch, so rows can move while a scan is producing suggestions. Accepted; no affordance was added.

## Review Triage Log

### 2026-11-16 — Review pass (blind hunter, 13 findings)

- medium, patched — a live refetch overtaking a foreground load and then failing left no error and no list. `foregroundPending` makes the overtaking load report the failure; test added.
- low, patched — counts could be overwritten by an older response (own action plus its echo fetch counts twice). `fetchCounts` is now latest-wins.
- low, patched — a failed live refetch left no trace; it now logs at warn.
- low, patched — the own-action criterion had no test; approve followed by its own change is now covered.
- low, patched — spec notes named the wrong test file and left checks open; results recorded above.
- low, rejected — defer row disappears after the echo: matches server state and what polling already did; recorded above.
- low, rejected — a refetch started before an approve can bring the row back until the echo refetch removes it (under a second, self-healing); a fix needs per-row tombstones.
- low, rejected — Gmail scan completion still does a foreground refresh: unchanged behavior, once per scan.
- low, deferred — selection is not pruned when selected rows disappear in the background (older than this change, now more frequent).
- low, deferred — `suggestions.refreshIntervalMs` in `src/config/ai.config.ts` describes an interval that no longer exists; nothing read it before either.
- false — `kg:change` entry path for `suggestion` untested: `cache.clear` is a key-prefix scan and `tag` / `task` already take the same path through `initializeRealTimeListener`.
- low, rejected — `Change.entityType` stays `EntityType`: same gap `tag` and `task` already have; widening touches the IPC contract type.
- low, rejected — burst spanning two debounce windows: the overtaken-response test covers the guard that matters there.
