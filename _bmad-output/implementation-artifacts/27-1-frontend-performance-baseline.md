# Story 27.1: Frontend Performance Baseline

Status: ready-for-dev

## Story

As a **developer**,
I want `React.Profiler` and `performance.measure()` instrumentation around the `KnowledgeGraphView` component with three distinct timing phases (IPC fetch, data transformation, React render),
so that I know whether the bottleneck is backend query time, data transformation, or React rendering — and Stories 27.2, 27.3, 27.4 have data-driven evidence of where to focus optimization effort.

**Epic context:** Epic 27 optimizes the knowledge graph view by moving filtering server-side, reducing data transformation on the client, and ultimately reducing `KnowledgeGraphView.fetchGraphData`'s LOC by >50%. Story 27.1 is **measurement only** — no behavior changes, no optimization. It establishes the baseline that Stories 27.2–27.4 will beat. Without this baseline, there's no data to justify the refactor and no way to prove the refactor worked.

**Critical coordination with Epic 30 (Interactive Knowledge Graph — Sigma.js Migration):**
Epic 30 is in flight on branch `feature/epic30-interactive-graph` and replaces `ReactFlowGraph` with `SigmaGraphCanvas` behind the `experimental.sigmaGraph` feature flag (default `false`). Story 30.1 introduces the flag; Stories 30.2–30.5 build out the Sigma.js implementation. **Story 27.1 must work with BOTH renderers**: when the flag is off, profile `ReactFlowGraph`; when on, profile `SigmaGraphCanvas`. Phases 1 and 2 (IPC fetch and data transformation) are renderer-agnostic and unchanged by Epic 30. Phase 3 (React render) needs a small conditional to wrap whichever component is active. See Task 4.6 and the dedicated "Epic 30 coordination" section in Dev Notes.

**Audience:** Developer / maintainer. Not user-visible. Measurements are logged in dev mode only.

## Acceptance Criteria

1. **Three phases instrumented** in `KnowledgeGraphView`:
   - **Phase 1 (IPC fetch):** Total wall-clock time for the 4 parallel IPC calls in `fetchShowAllGraphData` (`kg.entity.getByType` × 3 for Contact/Company/Tag plus `kg:relation:query`). Measured start-to-end of the `Promise.all`
   - **Phase 2 (Data transformation):** Wall-clock time for entity→`GraphNode` and relation→`GraphEdge` mapping, including entity map construction, relation filtering, contact capping, synthetic tag creation, and `removeInsignificantHubs` / `removeOrphanedNodes` if those run client-side
   - **Phase 3 (React render/layout):** Wrap the `ReactFlowGraph` component in `React.Profiler` and capture the `actualDuration` from its `onRender` callback. This is what React itself says rendering took
2. **Phase timings exposed via `performance.measure()`** using distinct marker names: `kg-graph:phase1-ipc-fetch`, `kg-graph:phase2-transform`, `kg-graph:phase3-react-render`. These show up in the Electron DevTools Performance tab for deep inspection.
3. **Console logging in development mode only**: `if (import.meta.env.DEV)` (or the project's equivalent env check — inspect how other files do it) guards a `logger.debug({ op: 'KnowledgeGraphView.phaseTiming', phase, durationMs })` call. Production users see no console output from this instrumentation.
4. **Zero behavior change**: `KnowledgeGraphView` must render identically before and after instrumentation. All existing tests for the component pass unmodified. Instrumentation is additive, non-invasive, and must not alter the render output or the shape of `GraphData`.
5. **Baseline measurements captured** in `.scratch/graph-perf-baseline.md` — a new file (git-ignored per project conventions) with a table of the three phases for each of: small DB (~10 contacts), medium DB (the dev DB with ~16K entities), large DB (the 100K benchmark fixture from Stories 25.1 / 26.1 if feasible, or skip if too slow to run in dev mode).
6. **Dominance analysis**: the baseline doc must name which phase dominates (fetch vs transform vs render) for each DB size, and note any surprises. The purpose of the baseline is not just data — it's a decision input for Story 27.2 (backend endpoint) and Story 27.3 (frontend migration).
7. **No new dependencies**: `performance.mark/measure` is a browser global; `React.Profiler` is in React core. No npm installs.
8. **Unit test**: add one test that renders `KnowledgeGraphView` with mocked IPC and asserts that `performance.measure` was called with each of the three phase names. Spy-based, not timing-assertion based.

## Tasks / Subtasks

- [ ] **Task 1: Inspect the target file** (AC: 1)
  - [ ] 1.1: Read `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` end-to-end (750 lines). The instrumentation touch points are: `fetchShowAllGraphData` (line 40) for Phase 1+2, the `ReactFlowGraph` render for Phase 3
  - [ ] 1.2: Identify the `applyGraphFilters` and any `removeInsignificantHubs` / `removeOrphanedNodes` call sites. These are part of Phase 2 (data transformation) — include them in the Phase 2 timing envelope
  - [ ] 1.3: Identify the `useEffect` or similar hook that calls `fetchShowAllGraphData` and triggers state update. This is the outer wrapper for Phase 1+2 timing
  - [ ] 1.4: Check whether the component already imports `React.Profiler` anywhere. If not, it's a clean addition. If yes (unlikely), nest carefully
- [ ] **Task 2: Phase 1 — IPC fetch instrumentation** (AC: 1, 2)
  - [ ] 2.1: In `fetchShowAllGraphData` (line 40), add `performance.mark('kg-graph:phase1-ipc-fetch:start')` immediately before the `Promise.all([...])`
  - [ ] 2.2: Add `performance.mark('kg-graph:phase1-ipc-fetch:end')` immediately after the `await` resolves (before the data-transformation loop begins on line ~63)
  - [ ] 2.3: Call `performance.measure('kg-graph:phase1-ipc-fetch', 'kg-graph:phase1-ipc-fetch:start', 'kg-graph:phase1-ipc-fetch:end')`
  - [ ] 2.4: Read the measure back: `const entry = performance.getEntriesByName('kg-graph:phase1-ipc-fetch').pop(); const durationMs = entry?.duration ?? 0`
  - [ ] 2.5: Clear the entry to prevent memory buildup: `performance.clearMeasures('kg-graph:phase1-ipc-fetch'); performance.clearMarks('kg-graph:phase1-ipc-fetch:start'); performance.clearMarks('kg-graph:phase1-ipc-fetch:end')`
  - [ ] 2.6: Dev-mode log the duration — see Task 5 for the logger pattern
- [ ] **Task 3: Phase 2 — Data transformation instrumentation** (AC: 1, 2)
  - [ ] 3.1: Immediately after Phase 1's end mark (Task 2.2), add `performance.mark('kg-graph:phase2-transform:start')`
  - [ ] 3.2: Find where `fetchShowAllGraphData` returns its final `{ nodes, edges }` object. Add `performance.mark('kg-graph:phase2-transform:end')` immediately before the `return`
  - [ ] 3.3: Include in Phase 2's envelope: entity annotation (`_graphType`), entity map construction, relation filtering, contact capping, synthetic tag creation, `removeInsignificantHubs`, `removeOrphanedNodes`, any final `nodes.map(...)` and `edges.map(...)` transforms
  - [ ] 3.4: `performance.measure('kg-graph:phase2-transform', 'kg-graph:phase2-transform:start', 'kg-graph:phase2-transform:end')`
  - [ ] 3.5: Read back, log, clear marks (same pattern as Task 2.4–2.5)
  - [ ] 3.6: If `applyGraphFilters` runs OUTSIDE `fetchShowAllGraphData` (e.g., in a separate `useMemo` on filter state change), add a separate sub-phase `kg-graph:phase2-transform:apply-filters` within Phase 2. Document it in the baseline doc
- [ ] **Task 4: Phase 3 — React render instrumentation via `React.Profiler`** (AC: 1, 2)
  - [ ] 4.1: Import `Profiler` from React at the top of `KnowledgeGraphView.tsx`: `import React, { Profiler, useState, useEffect, useRef } from 'react';`
  - [ ] 4.2: Wrap the `<ReactFlowGraph ... />` render with a `<Profiler id="KnowledgeGraphView.ReactFlow" onRender={handleProfilerRender}>...</Profiler>`
  - [ ] 4.3: Define `handleProfilerRender`: `(id, phase, actualDuration, baseDuration, startTime, commitTime) => { performance.measure('kg-graph:phase3-react-render', { start: startTime, duration: actualDuration }); if (import.meta.env.DEV) logger.debug({ op: 'KnowledgeGraphView.phaseTiming', phase: 'phase3-react-render', durationMs: actualDuration, reactPhase: phase }); }`
  - [ ] 4.4: `actualDuration` is React's measurement of the commit time. This is the authoritative number for "how long did React spend rendering this update"
  - [ ] 4.5: `baseDuration` (how long render would take without memoization) is worth capturing in the dev log too — the delta between `actualDuration` and `baseDuration` tells you how effective existing memoization is. Include both in the log entry
  - [ ] 4.6: **Epic 30 coordination**: `KnowledgeGraphView` conditionally renders `ReactFlowGraph` OR `SigmaGraphCanvas` based on `settings.experimental.sigmaGraph` (from Story 30.1). Wrap BOTH branches in the same `<Profiler id="KnowledgeGraphView.GraphCanvas" onRender={handleProfilerRender}>`. The `id` stays stable across renderers so baseline comparisons over time are meaningful. Add a `reactPhase` or `renderer` field to the log entry identifying which component actually rendered (`'react-flow'` vs `'sigma'`)
  - [ ] 4.7: If the Epic 30 branch has NOT merged to `dev` at the time Story 27.1 is implemented, the conditional is a no-op — only `ReactFlowGraph` exists and the Profiler wraps only it. Write the instrumentation in a way that's forward-compatible: `{sigmaEnabled ? <SigmaGraphCanvas ... /> : <ReactFlowGraph ... />}` inside one Profiler. If `SigmaGraphCanvas` doesn't exist yet in your branch, add a TODO comment referencing Story 30.1 and wrap only `ReactFlowGraph` — the follow-up PR that merges Epic 30 will extend the conditional
- [ ] **Task 5: Dev-mode logging pattern** (AC: 3)
  - [ ] 5.1: Check how other renderer files guard dev-only code. Common patterns: `import.meta.env.DEV`, `process.env.NODE_ENV === 'development'`, or a helper like `isDev()`. Match the project's convention
  - [ ] 5.2: Wrap all three logger.debug calls in the same guard so production builds have zero logging from this instrumentation
  - [ ] 5.3: Log format: `logger.debug({ op: 'KnowledgeGraphView.phaseTiming', phase: '<name>', durationMs: <number>, context: { <extra> } })` — structured, searchable. Phase 1 context: number of entities fetched. Phase 2 context: number of nodes/edges after transform. Phase 3 context: `actualDuration` vs `baseDuration` per Task 4.5
  - [ ] 5.4: Do NOT use `console.log` directly. Use the project's `logger` from `src/renderer/src/utils/logger.ts` (or wherever the renderer logger lives — match what other components import). Consistency with the rest of the renderer matters
- [ ] **Task 6: Unit test for instrumentation presence** (AC: 4, 8)
  - [ ] 6.1: Find the existing test file for `KnowledgeGraphView` (probably at `tests/unit/renderer/components/RelationshipGraph/KnowledgeGraphView.test.tsx` or similar — grep for it)
  - [ ] 6.2: Add a new test in that file: `it('emits performance marks for all three phases')`
  - [ ] 6.3: Spy on `performance.mark` and `performance.measure` using `vi.spyOn(performance, 'mark')` / `vi.spyOn(performance, 'measure')`
  - [ ] 6.4: Mock the IPC calls to return deterministic small data
  - [ ] 6.5: Render `<KnowledgeGraphView />` in `showAll` mode
  - [ ] 6.6: Wait for the data fetch to resolve (use `waitFor` from Testing Library)
  - [ ] 6.7: Assert that `performance.measure` was called with each of: `kg-graph:phase1-ipc-fetch`, `kg-graph:phase2-transform`, `kg-graph:phase3-react-render`
  - [ ] 6.8: Do NOT assert on the duration values — those are nondeterministic in tests. Just presence
  - [ ] 6.9: Ensure all existing `KnowledgeGraphView` tests still pass — instrumentation must be behaviorally invisible
- [ ] **Task 7: Capture baseline measurements** (AC: 5, 6)
  - [ ] 7.1: Create `.scratch/graph-perf-baseline.md` (new file). `.scratch/` is git-ignored per `CLAUDE.md` conventions, so this doc is local-only. That's correct for a baseline snapshot
  - [ ] 7.2: Run `npm run dev` against three databases:
    - **Small:** a fresh DB with ~10 contacts (create manually via the app or use a seed fixture)
    - **Medium:** the dev DB — whatever's currently in `~/Library/Application Support/PersonalFlow/database-dev.db` (likely ~16K entities per MEMORY.md). Do NOT delete or modify it
    - **Large:** optional — only if feasible. Seed with the 100K fixture from Stories 25.1 / 26.1 if those stories have shipped; otherwise skip and note in the doc
  - [ ] 7.3: Open the knowledge graph view in `showAll` mode. Wait for it to fully render. Capture the three phase timings from the dev console
  - [ ] 7.4: Record in `.scratch/graph-perf-baseline.md` as a markdown table:
    ```markdown
    | DB size       | Phase 1 (IPC) | Phase 2 (Transform) | Phase 3 (React) | Total | Dominant phase |
    | ------------- | ------------- | ------------------- | --------------- | ----- | -------------- |
    | Small (~10)   | Xms           | Xms                 | Xms             | Xms   | <name>         |
    | Medium (~16K) | Xms           | Xms                 | Xms             | Xms   | <name>         |
    | Large (~100K) | Xms           | Xms                 | Xms             | Xms   | <name>         |
    ```
  - [ ] 7.5: Capture screenshots of the console logs for evidence (save to `.scratch/screenshots/graph-perf-*.png`, also git-ignored)
  - [ ] 7.6: Run the measurement **three times** per DB size and take the median. First-run numbers are noisy due to cold cache, JIT warmup, etc.
  - [ ] 7.7: Write a one-paragraph "Dominance analysis" section in the doc: "For the medium DB, Phase 1 dominates at X% of total time; Phase 2 is Y%; Phase 3 is Z%. This suggests Story 27.2's backend endpoint will save the most time by reducing the 4 parallel IPC calls to 1."
  - [ ] 7.8: Flag any surprises: if Phase 3 dominates on a medium DB, React rendering is the bottleneck and Stories 27.2/27.3 won't help much — the fix would be virtualization or React memoization, which would need a new story
- [ ] **Task 8: Typecheck, lint, tests** (AC: 4, 8)
  - [ ] 8.1: `npm run typecheck` — zero errors
  - [ ] 8.2: `npm run lint -- --max-warnings=0` — zero warnings
  - [ ] 8.3: `npm run test:unit` — all pass, including the new test from Task 6
  - [ ] 8.4: `npm run dev` and manually verify the console logs appear only in dev mode. Build for production (`npm run build`) and verify logs are absent (either build a production bundle and inspect, or trust the `import.meta.env.DEV` guard if the project uses Vite's standard env handling)

## Dev Notes

### Why measurement before optimization

The epic spec assumes the bottleneck is "4 parallel IPC calls + client-side processing" and Story 27.2 proposes moving it server-side. **That assumption may be wrong.** If the bottleneck is actually React rendering with hundreds of nodes (unlikely but possible), then the backend endpoint in 27.2 won't help much. Story 27.1 is the reality check.

Task 7.8 explicitly asks: what if Phase 3 dominates? Answer: Stories 27.2–27.4 are less valuable and a new story for render optimization (virtualization, memoization) might be needed. Surfacing this early prevents wasted effort.

### Epic 30 coordination (important)

Epic 30 (Interactive Knowledge Graph — Sigma.js Migration) is in flight on branch `feature/epic30-interactive-graph` and replaces `ReactFlowGraph` with `SigmaGraphCanvas` behind the `experimental.sigmaGraph` feature flag. Stories 30.1 (feature flag + POC), 30.2 (expand/collapse + stable layout), 30.3 (node UX polish), 30.4 (WebGL canvas), 30.5 (filter as lens + connected seed) have story files in `_bmad-output/implementation-artifacts/30-*.md`.

**How Story 27.1 aligns:**

1. **Phases 1 and 2 are unaffected.** IPC fetch and data transformation happen BEFORE the renderer takes over. Sigma.js and React Flow both consume `{ nodes, edges }` from the same `fetchShowAllGraphData` pipeline. Story 27.1's Phase 1 and Phase 2 instrumentation is renderer-agnostic and will continue to work after Epic 30 merges
2. **Phase 3 needs a conditional wrapper.** Task 4.6 wraps both possible renderers in the same `<Profiler>` with a stable `id="KnowledgeGraphView.GraphCanvas"` so baseline numbers can be compared across the Sigma.js migration. The log entry's `renderer` field distinguishes them
3. **The baseline doc (Task 7) must capture both renderers.** Run the baseline capture twice per DB size — once with `experimental.sigmaGraph: false`, once with `true`. This gives Epic 30 a clean before/after comparison AND Stories 27.2–27.4 a per-renderer baseline
4. **Story 27.3 (KnowledgeGraphView migration to backend query) may collide with Story 30.x work on the same file.** `KnowledgeGraphView.tsx` is touched by multiple in-flight refactors. Coordinate merge order: Epic 30 stories first (they own the renderer swap), then Epic 27 stories (they own the data pipeline). Story 27.1 is safe because it only adds instrumentation, not structural changes — it can merge in either order

**What Story 27.1 should NOT do:**

- Don't block on Epic 30 merging. 27.1 is just instrumentation; it works on either renderer
- Don't touch `SigmaGraphCanvas` or any Epic 30 files. Story 30.x stories own those
- Don't add instrumentation inside `ReactFlowGraph` or `SigmaGraphCanvas`. Profile at the level of `KnowledgeGraphView` wrapping whichever one is active — that's what Task 4.2 and 4.6 require
- Don't move the feature flag check or touch the flag itself — that's Story 30.1's territory

**If the branches diverge:**
If Story 27.1 is implemented on `dev` before Epic 30 merges, Task 4.7 makes the conditional degrade gracefully — wrap only `ReactFlowGraph` with a TODO pointing at Epic 30. When Epic 30 merges, the follow-up diff is a one-line conditional to add `SigmaGraphCanvas` inside the same Profiler. Small, reviewable, non-controversial.

### Three phases, not two

A simpler instrumentation might combine "fetch + transform" into one phase and "render" into another. Don't. Epic 27's whole premise is that the backend can absorb some or all of Phase 2 (synthetic tag creation, hub removal, orphan removal). If Phase 1 and Phase 2 are lumped together, you can't tell how much of the speedup came from reducing IPC calls vs reducing client-side work. Keep them separate.

### `React.Profiler` caveats

- `actualDuration` is the time React spent rendering this commit, including children. It does NOT include time spent in your own JS before `setState` was called
- `baseDuration` is a hypothetical "render without memoization" time — useful for detecting how much existing `useMemo`/`React.memo` is helping
- `onRender` fires on every commit, not just the first. You'll get multiple entries for a single user action. For the baseline doc, focus on the initial-load commit (the one triggered by the `useEffect` that runs `fetchShowAllGraphData`)
- `React.Profiler` adds overhead in production builds unless DCE'd. React's docs say it's optimized out in prod, but verify — if the production bundle still includes Profiler wrappers, they add ~5% render overhead. The `import.meta.env.DEV` guard in Task 5.2 protects only the logging; the Profiler wrapper itself will remain in the JSX tree. If overhead is observed in production after this story merges, either conditionally render the Profiler (`{import.meta.env.DEV ? <Profiler>...</Profiler> : <ReactFlowGraph ... />}`) or accept the marginal cost

### `performance.mark/measure` cleanup

The `performance.getEntries()` buffer can grow unboundedly if you mark without clearing. Task 2.5 clears after each measure. If you skip this, the dev console will eventually be flooded with stale entries and DevTools Performance tab views become unreadable. Non-negotiable.

### Source tree components to touch

**Modify:**

- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` (750 lines) — add instrumentation around `fetchShowAllGraphData` and `<ReactFlowGraph>`

**Create:**

- `.scratch/graph-perf-baseline.md` — baseline measurements doc (git-ignored)
- (Optionally) `.scratch/screenshots/graph-perf-*.png` — evidence screenshots

**Read only:**

- `src/renderer/src/components/RelationshipGraph/ReactFlowGraph.tsx` — understand what `ReactFlowGraph` does, but don't instrument inside it
- `src/renderer/src/components/RelationshipGraph/types.ts` — `GraphNode`, `GraphEdge` types
- The renderer logger (wherever it is — likely `src/renderer/src/utils/logger.ts`) — use its existing API
- `_bmad-output/implementation-artifacts/30-1-sigma-foundation-feature-flag-poc.md` — Epic 30 Story 30.1's spec; defines the `experimental.sigmaGraph` feature flag and `SigmaGraphCanvas` component that Story 27.1 needs to be aware of for Phase 3 instrumentation
- `_bmad-output/implementation-artifacts/30-2-expand-collapse-stable-layout.md`, `30-3-node-ux-polish-integration-audit.md`, `30-5-filter-lens-connected-seed.md` — Epic 30 companion stories; read for context on how the Sigma.js migration evolves, don't touch their target files

**Must NOT touch:**

- Any file under `src/services/kg/` — Story 27.1 is frontend-only. Backend changes are Stories 27.2 / 27.3 / 27.4
- Any existing test file's assertions — only add the new "emits performance marks" test
- The `GraphNode` / `GraphEdge` type definitions — must remain stable for subsequent stories

### Architecture constraints

- **Measurement only, no optimization.** The temptation is to "fix the obvious slow spot while I'm in here." Resist. Story 27.1 delivers a baseline; 27.2–27.4 do the actual optimization. Mixing them means the baseline is contaminated and the before/after comparison is meaningless
- **Dev-mode gate on logging.** Production users should see zero console output. The `import.meta.env.DEV` guard is mandatory
- **Non-invasive instrumentation.** `performance.mark/measure` is a read-side observation API. It does not change behavior, does not allocate significant memory, does not affect the component tree. That's why we use it instead of wrapping every function call in a timing decorator
- **`React.Profiler` goes around `ReactFlowGraph`, not the whole `KnowledgeGraphView`.** Profiling the outer component would include rendering of the control panel, legend, etc. — not useful. The bottleneck is the graph viz itself; profile exactly that subtree

### Previous story intelligence

Epic 27 is the first **frontend-focused** story in this session. Epics 25 and 26 were backend. Different rules apply:

- **No SQLite mock trap** — frontend tests use happy-dom, not real SQLite. The `vi.unmock('better-sqlite3')` rule from Epic 25/26 does NOT apply to renderer tests
- **Different test setup** — renderer tests use Testing Library, not raw Vitest assertions. Look at existing `*.test.tsx` files in `tests/unit/renderer/` for the established pattern
- **i18n discipline** — any user-visible string added to the component must use translation keys via `useTranslation()`. Story 27.1 adds no user-visible strings (logs are dev-only and don't need translation), so this shouldn't bite
- **React keys rule** — from MEMORY.md: "ALWAYS use stable IDs, NEVER array indices" for React keys. Story 27.1 doesn't add any new list rendering, so not relevant here, but worth knowing for 27.3
- **camelCase in renderer, snake_case in backend.** The entity objects returned from IPC use snake_case from the backend. The component's existing code handles the boundary — Story 27.1 doesn't introduce new data shapes, so just match what's already there
- **`bmad` cspell false positive** — still a known issue, ignore

### Testing standards

- **Unit test:** Add to the existing `KnowledgeGraphView.test.tsx` file. Spy-based assertion on `performance.mark` / `performance.measure` — don't assert on durations
- **Manual testing:** Required for the baseline capture in Task 7. Automated benchmark of React rendering is fragile; the manual measurement doc is the acceptance artifact
- **No benchmark test file.** Story 27.1's "benchmark" is a markdown doc, not an automated assertion. Subsequent stories (27.2 has a <200ms target, 27.4 has <100ms) will have automated assertions
- **Do not add new mocks.** The existing IPC mock setup in the renderer test suite is sufficient. If you find yourself needing to mock `React.Profiler`, something's wrong — `Profiler` is a component, not a module to mock

### Dependencies

- **No hard dependencies on other stories.** Story 27.1 is pure instrumentation on existing code. Can ship independently of Epic 25 / 26
- **Stories 27.2, 27.3, 27.4 depend on this:** they need the baseline numbers to validate their optimizations. If 27.1 isn't merged, 27.2's "<200ms" AC has no comparison point
- **Baseline numbers go stale.** The `.scratch/graph-perf-baseline.md` doc is a snapshot. If the dev DB changes significantly (fresh seed, different user data), re-run the baseline capture. The doc should carry a date and DB fingerprint (entity count, relation count) so stale baselines can be detected
- **Epic 30 is a soft parallel dependency.** Story 27.1 works with or without Epic 30 merged. If Epic 30 has merged to `dev` when Story 27.1 is implemented, include `SigmaGraphCanvas` in the Phase 3 Profiler wrapper (Task 4.6). If not, write the instrumentation in a forward-compatible way (Task 4.7) and leave a TODO pointing at Story 30.1. Either order works. Document the merge-order assumption in the PR description

### Risks and gotchas

1. **`import.meta.env.DEV` may not be available** in all renderer test environments. Vite provides it in dev/build; Vitest may or may not depending on configuration. If the guard doesn't work in tests, use `process.env.NODE_ENV !== 'production'` as a fallback
2. **`performance.measure` signature varies.** Modern browsers support `performance.measure(name, { start, duration })`. Older might only support `performance.measure(name, startMark, endMark)`. Electron's Chromium is recent — the object form in Task 4.3 should work. If it doesn't, fall back to the mark-based form and compute duration manually from `performance.now()`
3. **`React.Profiler` in production.** Per the Dev Notes caveat, `Profiler` wrappers may not be fully DCE'd in production bundles. The overhead is small (~5% at worst) but worth knowing. If a reviewer flags it as a production concern, the fix is conditional JSX (`{isDev ? <Profiler>...</Profiler> : <ReactFlowGraph>}`)
4. **Cold-cache first run** — the first time the graph view renders after app start is always slower due to JIT warmup, module loading, etc. Task 7.6 requires running three times and taking the median to mitigate. Without this, the baseline is noisy and later stories can't make reliable improvement claims
5. **The dev DB (`database-dev.db`) contains real user data** per MEMORY.md ("Never delete database-dev.db — contains 16K+ entities"). Do NOT modify it during baseline capture. Read-only. Task 7.2 is explicit
6. **`applyGraphFilters` runs on filter state change**, not just on initial load. If it's called from a `useMemo` or a separate effect, the Phase 2 timing in `fetchShowAllGraphData` won't capture it. Task 3.6 adds a sub-phase for this. Verify by interacting with the filter controls during the baseline capture and checking whether a separate timing log appears
7. **Console log noise.** Three phase timings per fetch + one per React commit means the dev console gets busy. That's intentional (visibility), but if it's too noisy for the dev experience, consider a "quiet mode" via a localStorage flag. Don't do this in Story 27.1 — if it becomes a real problem, add a follow-up story
8. **Baseline doc in `.scratch/` is not committable.** Per `CLAUDE.md`, `.scratch/` is git-ignored and intended for development-time notes that get moved to `/docs/` when finalized. Story 27.1's baseline doc stays in `.scratch/` — it's a development artifact for Stories 27.2–27.4 to reference, not a permanent spec. If the team wants it committed, move it to `_bmad-output/planning-artifacts/graph-perf-baseline.md` instead

### References

- Epic 27 specification: [`_bmad-output/planning-artifacts/epics/epic-27-smart-graph-visualization.md`](../planning-artifacts/epics/epic-27-smart-graph-visualization.md#epic-27-smart-graph-visualization), lines 4218–4241 (Story 27.1 ACs)
- Target component: [`src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx`](../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx) — 750 lines, `fetchShowAllGraphData` at line 40, default export component at line 285
- Sibling component (read-only): [`src/renderer/src/components/RelationshipGraph/ReactFlowGraph.tsx`](../../src/renderer/src/components/RelationshipGraph/ReactFlowGraph.tsx)
- React Profiler API: https://react.dev/reference/react/Profiler (core React, no install)
- Browser performance API: `performance.mark`, `performance.measure`, `performance.getEntriesByName`, `performance.clearMarks`, `performance.clearMeasures` — all standard

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

_(populated by dev agent during implementation)_

### Completion Notes List

_(populated by dev agent during implementation)_

### File List

_(populated by dev agent during implementation)_
