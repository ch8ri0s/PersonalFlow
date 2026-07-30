---
title: 'Story 61.6a-i — Delete dead layout modules (Group G)'
type: 'refactor'
created: '2026-07-30'
baseline_revision: 'd7a6e9dc3' # micro-split of 61-6a; runs first (a-i → a-ii → a-iii → 6b…)
parent_spec: 'spec-61-6a-retire-expand-on-click.md'
grandparent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6a-retire-expand-on-click'
split_order: 'i of a-i→a-ii→a-iii'
status: 'backlog'
---

<intent-contract>

## Intent

**Problem:** `useTagLayoutResize` and `runLayeredLayout` are dead layout modules kept alive only by the old graph. `useTagLayoutResize` has **zero importers** (not even in `hooks/domain/index.ts`); `runLayeredLayout`'s only importer is `useTagLayoutResize`.

**Approach:** Delete both, plus their tests. This is the fully-independent slice of 61-6a — it touches none of the expand/collapse call graph, so it runs first as a clean, small win.

## Boundaries & Constraints

**Always:**

- Confirm zero importers before deleting (`grep -rn 'useTagLayoutResize\|runLayeredLayout' src/ tests/`). Only the two deletions and their tests should match.
- Every deletion is a deletion. No shims.

**Never:**

- Do not touch `useExpandCollapseGraph.ts`'s expand/collapse/undo machinery — that is 61-6a-ii.
- Do not delete other helpers in `useExpandCollapseGraph.helpers.ts` (e.g. `runHubSpokeLayout`, `runForceLayoutOnVisibleNodes`, `applyDegreeSizing`) — only `runLayeredLayout`.

</intent-contract>

## Code Map

**Group G — dead layout modules**

- `src/renderer/src/hooks/domain/useTagLayoutResize.ts` -- **DELETE** (zero importers).
- `runLayeredLayout` (`src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers.ts:416`) -- **DELETE** (only importer is `useTagLayoutResize`).

**Tests:**

- DELETE `tests/unit/hooks/useTagLayoutResize.test.ts`.
- DELETE the `describe('runLayeredLayout')` block in `tests/unit/hooks/useExpandCollapseGraph.helpers.test.ts` (and its twin in `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.helpers.test.ts` if present).

## Tasks & Acceptance

**Execution:**

- [ ] Delete `useTagLayoutResize.ts` and its test.
- [ ] Delete `runLayeredLayout` from `useExpandCollapseGraph.helpers.ts` and its `describe` block(s).

**Acceptance Criteria:**

- Given `grep` across `src/` and `tests/`, then `useTagLayoutResize` and `runLayeredLayout` have no definitions and no callers.
- Given `npm run typecheck` and `npm run lint`, then both are clean with zero warnings and no new suppression entry.
- Given the graph test suites, then they are green (no orphaned reference to the deleted layout).

## Verification

- `npm run typecheck` / `npm run lint` — clean
- `npx vitest run tests/unit/hooks src/renderer/src/hooks/domain/__tests__` — green
- `grep -rnE 'useTagLayoutResize|runLayeredLayout' src/ tests/` — no matches
