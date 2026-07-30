---
title: 'Story 61.6b — Retire the min-connections selector'
type: 'refactor'
created: '2026-07-30'
baseline_revision: '3aeb8e112' # sequential split of 61.6 — runs AFTER 61-6a; actual baseline is 61-6a's commit
parent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6-retire-the-old-graph'
split_order: 'b of a→b→c→d→e'
status: 'backlog'
warnings: ['split-from-oversized-parent', 'depends-on-61-6a']
---

<intent-contract>

## Intent

**Problem:** The min-connections selector is inert (Story 61.5 replaced the one-threshold gate with a per-mode declutter policy) yet still forces a full ForceAtlas2 relayout and camera reset when changed, and still encodes a value into the position-cache key. It also carries a dead `<50 seeds → 0` bypass in `SigmaGraphCanvas`.

**Approach:** Delete the selector, the store field, the relayout side effect, and the cache-key parameter outright. Runs **after 61.6a** because both touch `useExpandCollapseGraph.ts`; sequencing them avoids gutting the same file twice in parallel.

## Boundaries & Constraints

**Always:**

- Dropping `computeSeedSignature`'s third parameter **changes the cache-key format** — assert an old-format key is treated as a **miss**, not a parse error.
- The store field `minSeedConnections` has no other reader — confirmed. `graphFilters.ts` uses a _local parameter_ named `minConnections` belonging to `removeInsignificantHubs` (deleted in 61.6d), not the store. The only remaining mentions after this story are two doc comments (`graphDeclutterPolicy.ts:6`, `useExpandCollapseGraph.helpers.ts:284`) describing the superseded scalar — update their wording; they are not code paths.
- Every deletion is a deletion. No shims.

**Never:**

- Do not touch the expand/collapse machinery (done in 61.6a) or the `allRelationships` view-mode card (that is 61.6e).
- Do not change layout tuning beyond removing the relayout the selector triggered.

## I/O & Edge-Case Matrix

| Scenario                          | Input / State                                                 | Expected Output / Behavior                  | Error Handling                           |
| --------------------------------- | ------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------- |
| First load after signature change | Position cache keyed on the old `computeSeedSignature` format | One cache miss, then a normal layout+freeze | Must not throw on an unparseable old key |
| Sidebar after this story          | User inspects sidebar controls                                | No min-connections selector present         | —                                        |

</intent-contract>

## Code Map

**Group A — min-connections selector (dead control, full-relayout side effect)**

- `src/renderer/src/components/sidebar/GraphSidebar.tsx` -- delete `MIN_CONNECTION_OPTIONS` (`:18`), `MinConnectionsSelector` (`:147-188`), its mount (`:283-287`), and store reads (`:243-245`, `:248`).
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` -- delete the store read and the dead `<50 seeds → 0` bypass (`:236-242`) and the `minSeedConnections` prop passed at `:248`.
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` -- drop the `minSeedConnections` prop (`:150`, `:188`, `DEFAULT_MIN_SEED_CONNECTIONS` `:57`), `prevMinSeedConnectionsRef` (`:415`), the change-detect branch (`:597-599`) and the relayout+cache-refresh it triggers (`:613-628`), plus deps at `:642`, `:1069`, `:1053`. **(Line numbers are pre-61.6a; re-locate against the current file.)**
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.positionCache.ts` -- drop the third `minConnections` parameter from `computeSeedSignature` (`:76-97`).
- `src/renderer/src/stores/ui/types.ts` (`:42`, action `:102`), `stores/ui/graphSlice.ts` (`:26`, `:40-47`, `:146`) -- remove `minSeedConnections` / `setMinSeedConnections`.
- Update the two doc comments (`graphDeclutterPolicy.ts:6`, `useExpandCollapseGraph.helpers.ts:284`) that describe the superseded scalar.

**Tests (slice of Groups J/K):**

- UPDATE `tests/unit/hooks/useExpandCollapseGraph.positionCache.test.ts` `describe('computeSeedSignature — min-connections threshold')` (`:243+`) — assert old-format key = miss.
- DELETE `GraphSidebar.test.tsx` min-connections assertions (`:299-320`, `:353-357`, `:454-480`).
- e2e: `graph-mode-aware-layout.spec.ts` `navigateToGraphMode()` clicks `graph-sidebar-minconn-0` at `:105` — **every test in the file depends on it**; drop the click, keep `waitForSeedNodes` + `waitForStableLayout`. `graph-visual-e2e.electron.spec.ts` — drop the minconn click at `:533`.

## Tasks & Acceptance

**Execution:**

- [ ] `GraphSidebar.tsx` -- delete `MinConnectionsSelector` + `MIN_CONNECTION_OPTIONS` + store reads.
- [ ] `useExpandCollapseGraph.ts` -- drop the `minSeedConnections` prop and its relayout branch.
- [ ] `useExpandCollapseGraph.positionCache.ts` -- drop the third `computeSeedSignature` parameter.
- [ ] `SigmaGraphCanvas.tsx` -- delete the minconn bypass + prop.
- [ ] `stores/ui/types.ts`, `graphSlice.ts` -- remove `minSeedConnections` / `setMinSeedConnections`.
- [ ] Tests + e2e per the slice above.

**Acceptance Criteria:**

- Given the sidebar, then no min-connections selector exists; zoom in/out/reset still work.
- Given `grep` across `src/`, then `minSeedConnections`, `setMinSeedConnections`, and `MinConnectionsSelector` have no definitions and no callers.
- Given a position cache keyed on the old signature, then it is a cache miss (not a throw), then a normal layout+freeze.
- Given `npm run check:components`, then `useExpandCollapseGraph.ts` is off the `FILE_SIZE` list (in combination with 61.6a).
- Given `npm run typecheck` and `npm run lint`, then both are clean.

## Verification

- `npm run typecheck` / `npm run lint` — clean
- `npx vitest run tests/unit/hooks tests/unit/stores tests/unit/components/sidebar` — green
- `npm run check:components` — `useExpandCollapseGraph.ts` absent from `FILE_SIZE`
- `grep -rn 'minSeedConnections' src/` — no code paths (only, at most, updated doc comments removed)
