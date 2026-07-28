---
title: 'Story 61.2 — Tag mode, mode toggle, and persistence'
type: 'feature'
created: '2026-07-28'
baseline_revision: '90fbaa4b7920cde1b9d2d5042ff22806854b39d6'
final_revision: '4672270b99e2c3e780b6390a0b612348eac9d58f'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: true # 11 patches including a HIGH: the focused-entity graph ran under the wrong mode's allowlists by default, stripping works_at and Companies. That fix threads a new prop through SigmaGraphCanvas and changes behaviour on the app's commonest interaction, with no e2e run available to confirm it.
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-61-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/61-1-company-graph-fully-loaded-and-frozen.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-61-3-focus-driven-camera.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/tests/CLAUDE.md'
warnings:
  - 'out-of-epic-order' # 61.3 (focus camera) is already implemented on this branch; 61.2 must land under it, not before it.
  - 'oversized' # ~3.6k tokens vs the 1600 target — deliberate: three 700-line-capped files and a live focus-camera layer to not regress.
---

<intent-contract>

## Intent

**Problem:** The graph has only one working mode. "Tag mode" today seeds Contacts **+ Tags + Companies** into three stacked Y-bands with `['tagged_with','works_at']` edges (`useGraphSeed.ts:175-220`, `GraphModeCanvas.tsx:20-24`) — not the contact↔tag-hub graph the epic specifies. There is no two-mode toggle (only a 3-way sidebar card list in graph mode, `GraphSidebar.tsx:74-146`, absent from the Network page), the mode is re-derived backwards from the relation-type filter array (`KnowledgeGraphView.tsx:87-93`), it is not persisted (`stores/ui/graphSlice.ts:25` — no `persist`), and every mode switch destroys node positions and re-runs layout **twice** (`useExpandCollapseGraph.ts:309-348` circle overwrite, then `:459-501` re-layout).

**Approach:** Make `uiStore.graphViewMode` the single mode source, hydrated from and written back to the settings service; add a two-option segmented toggle inside `GraphControls` (mounted by `KnowledgeGraphView`, so it appears in both shells at once); reshape Tag mode into Contacts + Tag hubs with `tagged_with` edges only, hubs sized by √(contact count), laid out and frozen by the same chunked ForceAtlas2 pipeline Company mode uses; and add a per-mode position cache so returning to a visited mode restores frozen positions instead of re-laying out.

## Boundaries & Constraints

**Always:**

- **A cache-restored mode must still reach `layoutSettled: true`.** `finishSeedPopulation` (`useExpandCollapseGraph.ts:412-429`) is the only writer of that flag, and Story 61.3's focus queue drains on it (`useFocusCamera.ts:97-104`); skipping layout must not skip the settle. A restored mode that never settles hangs a queued focus forever.
- All new logic that can be a pure function **must** be — position cache, seed signature, mode normalisation, hub sizing. `SigmaGraphCanvas.tsx` is coverage-excluded (`vitest.config.ts:75`); `useExpandCollapseGraph*.ts`, `KnowledgeGraphView.tsx` and new modules are **not**, and ADR-014 gates diff coverage ≥80%.
- New code lands in **new sibling modules**, not in `useExpandCollapseGraph.ts`: its effective size is ~669 of the 700-line ESLint cap (`eslint.config.js:476-495`) — ~31 lines of headroom. Follow the established `.seedEdges.ts` / `.helpers.ts` extraction pattern.
- Settings reads use the dual-shape defensive read (`result.data === true || result.data?.value === true` shape) per `SigmaGraphCanvas.tsx:284-312` and `tests/integration/settings-get-value-shape.test.ts`; an unset key returns `data: null` (`AppSettingsService.ts:89`). A failed or slow read must never leave the graph unrendered.
- New strings use `graphMode.controls.*` keys and land in `en.json`, `fr.json` **and** `tests/setup/i18n-setup.ts:973+` — parity is enforced by `tests/unit/architecture/locale-parity.test.ts`.
- SonarCloud rules that already bit this branch in `5fc1d10b4`: explicit comparators on `.sort()` (S2871), no nested ternaries (S3358), cognitive complexity <15 (S3776).

**Block If:**

- The mode-switch layout effect (`useExpandCollapseGraph.ts:309-348`) and the min-connections re-apply effect (`:459-501`, deps include `isTagsMode`) cannot be gated to respect a restored layout without restructuring code this story does not own (61.5 owns min-connections semantics; 61.6 owns control removal).
- Making `uiStore.graphViewMode` authoritative regresses the `centerEntityId` focused-graph path (`KnowledgeGraphView.tsx:149`, `useGraphSeed` `enabled: !centerEntityId`).

**Never:**

- No removal of `'allRelationships'`, the sidebar `ViewModeSelector`, the degrees selector, or the relation-type checkboxes — Story 61.6. The new toggle **coexists** with them and writes the same store field, so they cannot disagree.
- No focus-camera changes, no search/member-list focus, no mode-switch re-focus — 61.3 (shipped) / 61.4.
- No count chip, no empty-state CTA, no change to min-connections pruning defaults — 61.5.
- No new IPC handler and no `relation_types` parameter on `getGraphEdges` (`graphOperations.ts:146-149` has none; adding one touches four backend layers) — filter edges client-side.
- Do not persist the mode through `localStorage` like `stores/ui/viewModeSlice.ts:15-23`; the epic mandates the settings service.

## I/O & Edge-Case Matrix

Covers the four new pure units. `Mode = 'workRelationships' | 'tagLinked'`.

| Scenario                 | Input / State                                                          | Expected Output / Behavior                                                | Error Handling                              |
| ------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------- |
| Normalise stored mode    | `'tagLinked'` / `'workRelationships'`                                  | returned unchanged                                                        | none                                        |
| Normalise legacy/unknown | `'allRelationships'`, `null`, `undefined`, `42`, `{value:'tagLinked'}` | `'workRelationships'` — except the `{value}` wrapper, which unwraps       | never throws on a non-string                |
| Seed signature stability | same node ids in a different order, same merged edge count             | identical signature (order-independent; id-set + node count + edge count) | empty seed list → stable sentinel, no throw |
| Seed signature change    | one node added or removed, **or** the merged edge count changes        | different signature → cache miss → full layout                            | none                                        |
| Position cache hit       | `get(mode, signature)` after a `put` with the same pair                | `Record<nodeId, {x,y}>` for the nodes present at `put` time               | nodes absent from the graph are skipped     |
| Position cache miss      | unvisited mode, or signature changed                                   | `null` — caller runs the normal layout path                               | none                                        |
| Tag hub sizing           | contact counts `0`, `1`, `4`, `10_000`                                 | monotonic √ growth from `TAG_HUB_MIN`, clamped at `TAG_HUB_MAX`           | negative/NaN count → `TAG_HUB_MIN`          |

</intent-contract>

## Code Map

- `src/renderer/src/hooks/domain/useExpandCollapseGraph.positionCache.ts` -- **NEW.** Pure: `computeSeedSignature(seedNodes, edgeCount)`, `readCachedPositions(cache, mode, signature)`, `writeCachedPositions(cache, mode, signature, graph)`, `applyCachedPositions(graph, positions)`. No React import. The cache object itself is a `useRef` in `useExpandCollapseGraph` — it must live **outside** the `graph` `useMemo` (`useExpandCollapseGraph.ts:170`), which builds a brand-new `MultiGraph` on every mode switch.
- `src/renderer/src/components/RelationshipGraph/GraphModeToggle.tsx` -- **NEW.** Two-option segmented control (Companies | Tags), `aria-pressed` per button, Tab-reachable, Enter/Space activate, Left/Right arrows move between options. Model it on `components/Toolbar/ViewModeToggle.tsx:26-79` (pill segmented control) but with `aria-pressed`, as the AC requires, not `role="radio"`.
- `src/renderer/src/hooks/domain/useGraphNodeModePersistence.ts` -- **NEW.** Reads `app.networkGraphMode` once on mount (ref-guarded), normalises it into `setGraphViewMode`, exposes `hydrated` (true on success **and** on failure), and returns a setter that writes the store then fires `settingsClient.update(...).catch(() => {})`.
- `src/renderer/src/hooks/domain/useGraphSeed.ts` -- `:175-220` tag branch drops the Company fetch (Contacts + Tags only) and the 3-band pre-positioning (`TAG_MODE_Y_BANDS`, `:109-113`) becomes a 2-band seed; `:262-267` already refetches on `viewMode` change.
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` -- replace the backwards derivation at `:87-93` with the store mode; mount `useGraphNodeModePersistence` and gate `useGraphSeed({ enabled: hydrated && !centerEntityId })` (`:97-100`) so a 5k-node graph is not seeded twice; pass mode + setter into `GraphControls` (`:301-313`). `graphKey` at `:102`/`:214` still feeds `useFocusCamera`.
- `src/renderer/src/components/RelationshipGraph/GraphControls.tsx` -- render `GraphModeToggle` in the existing toolbar row (`:40-41`); `aria-pressed` precedent is the 61.1 past-employment toggle at `:116-125`.
- `src/renderer/src/graph-mode/GraphModeCanvas.tsx` -- `VIEW_MODE_RELATIONS` (`:20-24`): `tagLinked` becomes `['tagged_with']`. It already reads `graphMode.graphViewMode` (`:27`).
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.seedEdges.ts` -- add a per-mode relation-type allowlist before `mergeSeedEdges`. `getGraphEdges` returns every edge incident to a seed id with no type filter (`:73-110`); `mergeSeedEdges` already drops edges whose other endpoint is not a seed, so removing Companies kills `works_at` for free — but contact↔contact types (`knows`, `colleagues`, `reports_to`) are seed-to-seed and **must** be filtered out in Tag mode.
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers.ts` -- `applyDegreeSizing` (`:834-856`) explicitly skips Tag at `:843`; add `computeTagHubSize` + a Tag branch counting only `tagged_with` edges to visible contacts. `buildForceAtlas2Settings`/`computeForceAtlas2IterationBudget` (`:585-607`) gain a `mode` argument for per-mode gravity/scaling.
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` -- `runSeedLayoutForMode` (`:61-111`) routes Tag mode to the chunked FA2 runner (`:98`) instead of the synchronous `runLayeredLayout` (`:75`); the seed effect (`:357-451`) consults the cache before layout and writes it on settle; the circle-overwrite mode-switch effect (`:309-348`) and the min-connections re-layout (`:459-501`) must not clobber restored positions; unregister `useTagLayoutResize` (`:352`).
- `src/renderer/src/hooks/domain/useTagLayoutResize.ts` -- becomes unreferenced (a debounced full re-layout on window resize is incompatible with frozen + cached positions). Leave the file and its test for 61.6 to delete, as 61.1 did with `removeInsignificantHubs`.
- `src/renderer/src/i18n/locales/en.json` -- `graphMode.controls` block at `:3172-3178`; `fr.json` parity; `tests/setup/i18n-setup.ts:973+` (its `graphMode` bundle is a subset and does **not** declare `controls.*` yet).
- `tests/e2e/graph-interactions.spec.ts:193-224` -- asserts the old 3-band tag layout (tag band above contacts, companies hidden); `:225-247` asserts the tag detail card and must keep passing.

## Tasks & Acceptance

**Execution:**

- [x] `src/renderer/src/hooks/domain/useExpandCollapseGraph.positionCache.ts` -- **NEW.** Create the four pure functions per the I/O matrix, with the cache typed as `Map<GraphViewMode, {signature: string; positions: Record<string, {x:number;y:number}>}>` -- keeps the only new stateful concept testable outside React.
- [x] `src/renderer/src/hooks/domain/useGraphNodeModePersistence.ts` -- **NEW.** Hydrate from `app.networkGraphMode` (free-form key, no registry — `settingsSchemas.ts:8-31` validates shape only), expose `hydrated`, write on change; export `normalizeGraphNodeMode` as a pure named export -- one place owns the async race and the legacy-`allRelationships` mapping.
- [x] `src/renderer/src/components/RelationshipGraph/GraphModeToggle.tsx` -- **NEW.** Two buttons in a labelled group, `aria-pressed` reflecting the active mode, arrow-key roving focus, `data-testid`s per option -- the AC names keyboard operation and `aria-pressed` explicitly.
- [x] `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` -- take the mode from `uiStore.graphViewMode` instead of `filterByRelationType` (`:87-93`), mount the persistence hook, gate seeding on `hydrated`, pass mode + setter to `GraphControls` -- one authoritative mode for both shells; the classic page's relation checkboxes stay a render-layer filter only.
- [x] `src/renderer/src/components/RelationshipGraph/GraphControls.tsx` + `src/renderer/src/graph-mode/GraphModeCanvas.tsx` -- render the toggle in the shared toolbar; narrow `tagLinked` to `['tagged_with']` -- Tag mode stops carrying `works_at`.
- [x] `src/renderer/src/hooks/domain/useGraphSeed.ts` -- Tag branch fetches Contact + Tag only, two-band seed positions -- Companies are not part of the tag topology.
- [x] `src/renderer/src/hooks/domain/useExpandCollapseGraph.seedEdges.ts` -- add the per-mode relation-type allowlist (`tagLinked → ['tagged_with']`) applied before `mergeSeedEdges` -- contact↔contact relations are seed-to-seed and would otherwise survive into Tag mode.
- [x] `src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers.ts` -- add `computeTagHubSize` (√ scaling, named `TAG_HUB_*` constants) and apply it to Tag nodes in `applyDegreeSizing` (`:843`); add the `mode` parameter to the FA2 settings/budget builders -- hub sizing is the AC's only visual requirement for tag nodes.
- [x] `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` -- route Tag mode through the chunked FA2 runner; in the seed effect, `readCachedPositions` → on hit `applyCachedPositions` + go straight to `finishSeedPopulation`, on miss run layout and `writeCachedPositions` in `onSettled`; gate the circle-overwrite (`:309-348`) and min-connections re-layout (`:459-501`) off when positions were restored; unregister `useTagLayoutResize` (`:352`) -- this is the AC3 core; keep the diff small enough to stay under the 700-line cap.
- [x] `src/renderer/src/i18n/locales/en.json`, `.../fr.json`, `tests/setup/i18n-setup.ts` -- add `graphMode.controls.mode.{label,companies,tags}` to all three -- omitting the test bundle renders raw keys under happy-dom; omitting `fr.json` fails locale parity.
- [x] `tests/unit/hooks/useExpandCollapseGraph.positionCache.test.ts` -- **NEW.** Cover every cache/signature row of the I/O matrix, including order-independence and the nodes-missing-from-graph case.
- [x] `tests/unit/hooks/useGraphNodeModePersistence.test.ts` -- **NEW.** Cover: unset key → default mode + `hydrated`; `{value:'tagLinked'}` wrapper unwrapped; rejected promise → `hydrated` still true; toggling writes the setting once.
- [x] `tests/unit/components/RelationshipGraph/GraphModeToggle.test.tsx` -- **NEW.** Cover `aria-pressed` on both options, Tab reachability, Enter/Space activation, arrow-key movement, and that clicking calls the setter.
- [x] `src/renderer/src/hooks/domain/__tests__/useGraphSeed.test.ts`, `.../useExpandCollapseGraph.test.ts`, `.../useExpandCollapseGraph.helpers.test.ts` -- update the tag-mode expectations that assert Company fetching, 3-band positions, `Tag` size left untouched (`helpers.test.ts:1015-1055`), and the mode-switch `layoutVersion` bumps (`useExpandCollapseGraph.test.ts:1122`, `:1160-1183`); add a cache-hit test asserting **no** layout call but `layoutSettled === true`.
- [x] `tests/e2e/graph-interactions.spec.ts` -- retarget `:193-224` from the 3-band assertion to: toggle to Tags → tag hubs + contacts only, no company nodes, `tagged_with` edges only; toggle back → positions unchanged (sample two node positions before/after). Keep the `:225-247` tag detail card assertions green.

**Acceptance Criteria:**

- Given contacts with `tagged_with` relations, when Tag mode is active, then only Contact and Tag nodes render, every rendered edge is `tagged_with`, and tag hubs are sized by √(contact count) — in both the Network page and the graph-mode shell.
- Given the segmented [Companies | Tags] toggle, when it is operated by keyboard, then it is reachable by Tab, activated by Enter/Space, moved between options by Left/Right, and `aria-pressed` reflects the active mode on both options.
- Given a visit to Companies → Tags → Companies with no intervening data change, when the earlier mode is re-entered, then the cached node positions are restored, no ForceAtlas2 layout runs, and `layoutSettled` still becomes true.
- Given the underlying data changed while a mode was cached (a node added or removed, or the merged edge count changed), when that mode is entered, then the cache is bypassed and a full layout runs.
- Given Tag mode was active when the app closed, when the app is reopened and the Network page is visited, then Tag mode is active without the graph having first rendered in Company mode.
- Given the settings read fails or is slow, when the Network page mounts, then the graph still renders in the default Company mode and the failure is not surfaced as an error state.
- Given a focus is active or queued (Story 61.3), when the mode is switched, then focus clears with the graph identity change and no queued focus is left pending.
- Given the graph-mode sidebar's legacy 3-way `ViewModeSelector`, when either it or the new toggle changes the mode, then both reflect the same value (one store field, no second source of truth).

## Spec Change Log

## Review Triage Log

### 2026-07-28 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 10: (high 3, medium 6, low 1)
- defer: 3: (high 0, medium 1, low 2)
- reject: 3: (high 0, medium 0, low 3)
- addressed_findings:
  - `[high]` `[patch]` Hydration overwrote `graphViewMode` unconditionally on every mount, discarding a mode another surface had just chosen (the contact-table tag chip sets `tagLinked` then navigates into graph mode) and undoing a toggle made while the read was in flight — hydration now skips entirely when the store already holds a non-default mode, and a `userChangedRef` blocks a late resolve.
  - `[high]` `[patch]` The min-connections effect re-fired on mode change while `graph` was still the OUTGOING mode's graph (the re-seed is async), filtering a tag graph under Company rules — which can hide every node — and burning a synchronous ForceAtlas2 pass on a graph about to be discarded. Added a `seededModeRef` guard so the effect waits for the re-seed.
  - `[high]` `[patch]` Expanding a node in Tag mode injected the contact's employer as a Company node with a `works_at` edge, breaking AC1's contacts+tag-hubs invariant. Added `makeModeNeighborFilter` (pure, in `seedEdges.ts`) applied to both neighbour nodes and their edges, with a new regression test.
  - `[medium]` `[patch]` A settings read that never settled left `hydrated` false forever, so the seed fetch never ran and the canvas stayed empty — the exact state the spec's "Always" forbids. Added `GRAPH_NODE_MODE_HYDRATION_TIMEOUT_MS` (1500 ms) unblocking the fetch, with a fake-timer test.
  - `[medium]` `[patch]` The cache was written only at seed-settle, so a later re-layout (min-connections change, reset-to-seed) left an entry whose signature still matched but whose positions the user had not seen since — a mode round-trip teleported nodes to a stale layout. Added `refreshCachedPositions` at both re-layout sites.
  - `[medium]` `[patch]` `tests/e2e/graph-mode-aware-layout.spec.ts` still asserted the retired layered Y-band tag layout (`avgTagY > avgContactY`), an invariant ForceAtlas2 does not provide — now a coin flip. Retargeted to assert the real new invariant (only Contact + Tag entity types present) and corrected the file header.
  - `[medium]` `[patch]` `runPartialLayout` was the one ForceAtlas2 call site left without the `mode` argument, so expanding in Tag mode relaxed the tag tuning back to Company physics. Threaded `graphNodeModeRef.current`.
  - `[medium]` `[patch]` The toggle used `role="group"` with a roving tabindex; WAI-ARIA defines roving tabindex for composite widgets only, so assistive tech had no signal that arrows navigate and the inactive option was undiscoverable. Changed to `role="toolbar"` + `aria-orientation`.
  - `[medium]` `[patch]` The "activates on Enter and Space" test fired `keyDown` **and** `click`, so the two clicks alone satisfied its `toHaveBeenCalledTimes(2)` assertion — it would survive a handler that swallowed the keys. Rewritten with `userEvent.keyboard`, which implements real activation behaviour (verified: still passes, so the AC is now genuinely covered).
  - `[low]` `[patch]` `resolveGraphNodeMode`'s comment claimed a relation-type fallback for the focused-entity path that can never fire there (that path passes no filter either). Corrected the comment rather than deleting the defensive branch.
  - `[patch]` (consequential) The above pushed `useExpandCollapseGraph.ts` to 703 effective lines, breaching the 700 ESLint cap the spec flagged as the binding constraint. Extracted `refreshCachedPositions` into `positionCache.ts` and `makeModeNeighborFilter` into `seedEdges.ts` — both pure and unit-testable — rather than trimming comments.

### 2026-07-28 — Review pass (follow-up)

- intent_gap: 0
- bad_spec: 0
- patch: 9: (high 0, medium 4, low 5)
- defer: 4: (high 0, medium 1, low 3)
- reject: 9: (high 0, medium 0, low 9)
- addressed_findings:
  - `[medium]` `[patch]` The focused-entity graph (`centerEntityId`) shared the Company-mode cache slot. `KnowledgeGraphView` passes `viewMode={undefined}` when focused, `resolveGraphNodeMode(undefined, undefined)` returns `'workRelationships'`, and the cache holds exactly one entry per mode — so focusing a contact overwrote the full 5k-node entry with a 12-node one, and exiting focus re-ran the whole layout. AC3 was defeated by the most common interaction in the app. Added a `cacheable` flag (false whenever no `viewMode` is supplied) gating the read, the write and both `refreshCachedPositions` sites.
  - `[medium]` `[patch]` `makeModeNeighborFilter` gated expansion on relation type only, so a Company carrying a genuine `tagged_with` edge entered the tag graph when a tag hub was expanded — `TagNormalizationService.normalizeEntityTags` reads `properties.tags` off ANY entity, and `applyMinConnectionsFilter`'s Company-hiding step only touches `isSeed` nodes, so nothing downstream would hide it. Added `MODE_ENTITY_ALLOWLIST` (`tagLinked → ['Contact','Tag']`) checked alongside the relation allowlist, with six new unit tests. The same rewrite replaced the per-candidate `edges.some(...)` scan (O(nodes × edges) on the main thread per click) with a single pre-pass building the allowed-neighbour set.
  - `[medium]` `[patch]` Only the new toggle persisted the mode. `setGraphViewMode` has three callers — this hook's `setMode`, the legacy sidebar `ViewModeSelector`, and the contact-table tag chip — so a user who only ever used the sidebar got no persistence at all, and AC5 held for one entry point of three. Persistence moved to an effect keyed on the normalized mode, guarded by a `canPersistRef` so a failed or timed-out hydration read never writes an unconfirmed default over a stored value.
  - `[medium]` `[patch]` Toggling A→B→A before the re-seed landed passed the `seededModeRef` guard (the on-screen graph _is_ mode A again) and ran a synchronous full ForceAtlas2 pass, then wrote its result into the cache — burning the main thread and replacing mode A's frozen positions with a layout the user never asked for. The re-apply effect now re-lays out only when `minSeedConnections` genuinely changed, which is the effect's stated purpose; it also fires on mode and graph changes.
  - `[low]` `[patch]` The seed signature covered the node id-set and edge count but not `minSeedConnections`, even though the cached layout is computed over the _visible_ subgraph and the threshold is what decides which nodes those are. Changing the threshold while another mode was on screen left the signature identical, so returning restored a layout computed for a different visible set and skipped the refresh. Added the threshold to the key (defaulted, non-finite-safe) with three tests.
  - `[low]` `[patch]` The mode-switch cleanup effect un-hid every seed node on the outgoing graph, but the fix from the previous pass (`seededModeRef`) left nobody to re-hide them — so every previously hidden node flashed visible for the whole duration of the re-seed fetch. Removed the un-hide: the incoming graph is a fresh `MultiGraph` filtered from scratch, and if the re-seed never lands the outgoing graph's own hidden state is the one that matches its own data.
  - `[low]` `[patch]` Both settings calls swallowed failures with a bare `.catch(() => {})`, in a file whose sibling hooks all log. "The app keeps forgetting my mode" had no other symptom. Added `logger.warn` on both the read and the write.
  - `[low]` `[patch]` `refreshCachedPositions` — added in the previous pass specifically to close the stale-cache finding — had no unit test at all, including its `if (!signature) return;` early exit. Added three tests covering overwrite, the null-signature no-op, and first-write-for-a-mode.
  - `[low]` `[patch]` The toggle's Tab-reachability test asserted `tabindex` attribute values rather than performing a tab, so it would have passed with the roving index on the wrong element. Rewritten with `userEvent.tab()`, plus a second test asserting the tab stop follows the active mode.
  - `[patch]` (consequential) The above pushed `useExpandCollapseGraph.ts` to 710 lines, breaching the 700 ESLint cap again. Extracted `runSeedLayoutForMode` + `layoutOrRestoreSeedPositions` into a new `useExpandCollapseGraph.seedLayout.ts` (neither touches React) rather than trimming comments — same precedent as the previous pass. File now 645 counted lines.

### 2026-07-28 — Review pass (second follow-up)

- intent_gap: 0
- bad_spec: 0
- patch: 11: (high 1, medium 4, low 6)
- defer: 2: (high 0, medium 1, low 1)
- reject: 13: (high 0, medium 0, low 13)
- addressed_findings:
  - `[high]` `[patch]` The focused-entity graph derived its mode from the relation-type checkboxes, and the classic Network page ships `['works_at','tagged_with']` as their DEFAULT (`useNetworkState.ts:6-9`) — so `resolveGraphNodeMode(undefined, …)` resolved **every** focused ego-network to `tagLinked`. Harmless before this story; since 61.2 added `MODE_RELATION_ALLOWLIST`/`MODE_ENTITY_ALLOWLIST`, `mergeSeedEdges` now filtered that graph to `tagged_with` only — silently deleting every `works_at` edge and every Company from a graph the toggle labelled "Companies". This is the `centerEntityId` regression the spec's Block-If names, reached by the default configuration rather than an edge case. `viewMode` is now passed unconditionally and the cache gate moved to its own `layoutCacheEnabled` prop (threaded through `SigmaGraphCanvas`), so the mode stays authoritative while the focused 2-hop network still cannot evict the full graph's cache entry.
  - `[medium]` `[patch]` A failed or timed-out settings read left the store on the legacy `'allRelationships'` while the hook reported `'workRelationships'`. `GraphModeCanvas` maps `'allRelationships'` to **no relation filter at all**, so the shell rendered `knows`/`colleagues`/`tagged_with` in a graph labelled "Companies" — violating the AC that the failure path renders in the default Company mode. The read now collapses the store onto the default on both the reject and timeout paths, without setting `canPersistRef` (an unconfirmed default must never be written back).
  - `[medium]` `[patch]` `useGraphSeed` had no request-sequence guard. Both branches issue two full-table `getByType` calls, so toggling Companies↔Tags twice quickly could land the first mode's nodes after the second's — leaving the graph holding one mode's nodes while the edge allowlist, layout tuning and cache key all used the other's. Added a `requestSeqRef` stale check on every state write.
  - `[medium]` `[patch]` `LEGACY_DEFAULT_GRAPH_VIEW_MODE` was a hand-copied `'allRelationships'` literal with no test binding it to the store. The guard reads "store value ≠ this ⇒ another surface chose deliberately"; the moment Story 61.6 retires that value from `graphSlice`, every mount would read "already chosen", hydration would stop running and AC5 would die with the suite green (the tests force `'allRelationships'` in `beforeEach`). Now derived from `initialGraphMode.graphViewMode`, with the test seeding from the same source.
  - `[medium]` `[patch]` The min-connections re-apply effect changes node visibility but never re-ran `applyDegreeSizing`, and `tallyTaggedContact` counts only **visible** contacts — so after any threshold change tag hubs kept the previous threshold's radii, contradicting AC1's √(contact count) rule until a re-seed.
  - `[low]` `[patch]` `refreshCachedPositions` reused the seed-time signature string, which encodes the seed-time threshold. A re-layout after a threshold change therefore filed positions laid out for threshold B under the key for threshold A; returning to A later read as a hit and restored a layout for a different visible set. The signature INPUTS are now kept instead of the finished string, and both refresh sites re-key on the live threshold.
  - `[low]` `[patch]` `makeModeNeighborFilter` failed **open** on an absent `entityType` — and a test asserted that a Company with no type was admitted into Tag mode. An allowlist that admits what it cannot identify is not an allowlist; now fails closed, with the test retargeted to the correct contract.
  - `[low]` `[patch]` After a failed hydration read the store already holds the default, so clicking the already-active option changed nothing the persist effect could observe (its deps never fire) and the explicit choice went unsaved. `setMode` now persists directly when the mode differs from the last known persisted value, deduped against the effect.
  - `[low]` `[patch]` `GraphModeToggle`'s roving tabindex was pinned to the active mode rather than following focus, so a user who arrowed to the other option and tabbed away could not Shift+Tab back to it — a deviation from the WAI-ARIA toolbar pattern the component's own comment cites. The tab stop now follows arrow focus and re-anchors on any mode change.
  - `[low]` `[patch]` The e2e cache round-trip sampled `{x: vip?.x}` and compared with `toEqual`, so two failed lookups would both yield `{x: undefined}` and pass tautologically; and `selectGraphNodeMode` clicked with no wait and no confirmation, surfacing a missed click as an unrelated timeout. Both hardened.
  - `[low]` `[patch]` `GraphModeToggle`'s header comment claimed it is "mounted by `GraphControls`, which both shells render" — `GraphControls` has one importer; it is `KnowledgeGraphView` that both shells render. Corrected, since that claim is the load-bearing reason one component satisfies the AC in two places.
  - `[patch]` (consequential) The above pushed `useGraphNodeModePersistence` to 130/100 and `useGraphSeed` to 112/100 effective function lines, adding two NEW entries to the `check:components` violation set (69 → 71). Extracted `startModeHydration` and the two seed-fetch branches (`fetchTagSeedNodes` / `fetchWorkSeedNodes` + `sortByUpdatedAtDesc`) to module scope. Verified back to the baseline 69 entries / 57 unique files, with none of this story's files in the set.

## Design Notes

**Why Tag mode leaves the layered-band layout.** `runLayeredLayout` exists to stack three entity types (Tags 15000 / Contacts 0 / Companies -15000, `useGraphSeed.ts:109-113`). Removing Companies removes its premise, and `useTagLayoutResize.ts:19-56` re-runs it on every window resize — a re-layout that contradicts both AC3's cached positions and Story 61.3's frozen-position camera. The epic's Additional Requirements already call for "per-mode ForceAtlas2 tuning: LinLog + adjusted gravity for bipartite hub topologies (**both** modes are contact↔hub graphs)". So this is the epic's stated design, not scope creep — but it is the change most likely to be misread as such, hence this note.

**Cache lifetime is the hook instance.** The `MultiGraph` is `useMemo(..., [seedNodes])` (`useExpandCollapseGraph.ts:170`) and `seedNodes` is a fresh array on every mode switch (`useGraphSeed.ts:262-267`) — so the graph object cannot hold the cache. The `useRef` on the hook survives, and the signature is what makes a stale entry detectable. Do **not** key the cache on array identity. The signature must include the **merged edge count**, not just the node id-set: the seed effect merges edges before it lays out (`:432`), tag-hub and company sizing are both edge-count-derived, and a relation added between two already-seeded contacts would otherwise restore stale positions and stale sizes without ever invalidating.

**Settle-without-layout is the whole risk.** The natural implementation of "skip layout" is an early `return` in the seed effect, which also skips `finishSeedPopulation` (`:412-429`) — and with it `detectCommunities`, `markBridges`, sizing, hidden-neighbour counts, and `syncMirror(..., bumpLayout=true)` at `:428`, the sole writer of `layoutSettled`. A queued focus click would then never drain (`useFocusCamera.ts:97-104`). Restore-then-finish, never restore-then-return:

```ts
const cached = readCachedPositions(cacheRef.current, mode, signature);
if (cached) {
  applyCachedPositions(graph, cached);
  finishSeedPopulation(); // settles + bumps layoutVersion, exactly as the layout path does
} else {
  runSeedLayoutForMode(graph, mode, {
    onSettled: () => {
      writeCachedPositions(cacheRef.current, mode, signature, graph);
      finishSeedPopulation();
    },
  });
}
```

**Persistence key.** `app.networkGraphMode`, matching the `app.theme` / `app.autoUpdate` UI-preference namespace (`AppSettingsService.ts` `defaultUiSettings`). Keys are free-form — `settingsSchemas.ts:8-31` validates `{key: string, value: any}` only — so no registry entry or migration is needed. Seeding it into `defaultUiSettings` is optional and not required by any AC.

## Verification

**Commands:**

- `npm run typecheck` -- expected: clean on both main and renderer projects
- `npm run lint` -- expected: 0 errors/warnings; no new suppression in `useExpandCollapseGraph.ts` and no `max-lines` violation (it starts ~31 effective lines under the 700 cap)
- `npx vitest run tests/unit/hooks/useExpandCollapseGraph.positionCache.test.ts tests/unit/hooks/useGraphNodeModePersistence.test.ts tests/unit/components/RelationshipGraph/GraphModeToggle.test.tsx` -- expected: all green
- `npx vitest run src/renderer/src/hooks/domain/__tests__ tests/unit/hooks tests/unit/components/RelationshipGraph tests/unit/renderer tests/unit/stores` -- expected: green, including the updated tag-mode and mode-switch assertions
- `npx vitest run tests/unit/architecture/locale-parity.test.ts` -- expected: green (en/fr parity)
- `npm run check:circular` -- expected: no new cycle (baseline 5; `.sentrux` cap 21) — the new hooks must not import `SigmaGraphCanvas`/`KnowledgeGraphView`
- `npm run check:components` -- expected: no new violation from `GraphModeToggle.tsx`
- `node scripts/diff-coverage.cjs --base origin/dev --min 80` -- expected: ≥80% on changed lines (run after committing; it compares committed history, not the working tree)

**Manual checks (if no CLI):**

- e2e needs `npm run build:electron` + an Electron launch and is not runnable unattended — record which specs were updated and flag them for a local `npm run test:e2e` before merge, per the 61.1/61.3 precedent.

## Auto Run Result

Status: done

### Summary

Second follow-up review over the full Story 61.2 diff (baseline `90fbaa4b7` →
working tree, 3,358 diff lines across 26 files). Two independent reviewers ran
without prior context; one died mid-response on an API error and was resumed
from its transcript. Their 36 raw findings were deduplicated to 26, each
verified against the real source before triage. No intent gaps and no spec
defects — the implementation still matches the contract. Eleven findings were
patched, two deferred, thirteen rejected.

One finding is materially more serious than anything the previous two passes
surfaced, and it was reachable by the **default** configuration rather than by
an edge case: the focused-entity graph took its mode from the classic Network
page's relation-type checkboxes, which ship pre-ticked with `tagged_with`. That
resolved every focused ego-network to Tag mode, and because this story added
per-mode relation and entity allowlists, `mergeSeedEdges` then stripped every
`works_at` edge and every Company out of it — while the toggle read "Companies".
Before Story 61.2 the same misresolution existed but only affected physics and
sizing, so it is a regression this story introduced. It is exactly the
`centerEntityId` regression the spec lists under **Block If**.

The remaining patches concern the failure and race paths: the settings-read
failure path left the store on a legacy value that the graph-mode shell maps to
"no relation filter at all"; the seed fetch had no request-sequence guard; a
hand-copied store-default sentinel would have silently disabled persistence when
Story 61.6 lands; and tag hub radii went stale after a min-connections change.
Tag mode's rendered output, the toggle's keyboard contract, and the cache's AC3
behaviour are otherwise unchanged.

### Files changed in this pass

**Modified (source)**

- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` — new `layoutCacheEnabled` option decoupling the cache gate from `viewMode`; seed-signature inputs kept instead of the finished string so re-layouts re-key on the live threshold; `applyDegreeSizing` re-run after a min-connections change.
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` — threads `layoutCacheEnabled`.
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` — passes `viewMode` unconditionally (including while focused) and gates the cache separately.
- `src/renderer/src/hooks/domain/useGraphNodeModePersistence.ts` — store collapsed onto the default on read failure/timeout; sentinel derived from `initialGraphMode`; explicit choices persist even when the mode value does not change; hydration extracted to `startModeHydration`.
- `src/renderer/src/hooks/domain/useGraphSeed.ts` — request-sequence guard; fetch branches extracted to `fetchTagSeedNodes` / `fetchWorkSeedNodes`.
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.seedEdges.ts` — entity allowlist now fails closed on a missing type.
- `src/renderer/src/components/RelationshipGraph/GraphModeToggle.tsx` — tab stop follows arrow focus; header comment corrected.

**Modified (tests)**

- `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` (+2) — `works_at` survives in Company mode with `tagged_with` in the filter; a `layoutCacheEnabled:false` graph cannot evict the mode's cache entry.
- `tests/unit/hooks/useGraphNodeModePersistence.test.ts` (+5) — store-level assertions on the reject and timeout paths, the derived-sentinel guard, explicit-choice persistence, and no double-write.
- `tests/unit/components/RelationshipGraph/GraphModeToggle.test.tsx` (+2), `tests/unit/hooks/useExpandCollapseGraph.seedEdges.test.ts` (retargeted 1).
- `tests/e2e/graph-interactions.spec.ts`, `tests/e2e/pages/GraphModePage.ts` — tautology closed, click confirmed.

### Review findings

- **Patched: 11** (1 high, 4 medium, 6 low) plus one consequential extraction — see the Review Triage Log.
- **Deferred: 2** — recorded as NEW entries in `deferred-work.md`: the unread `useGraphSeed` error (pre-existing, more reachable now), and `applyMinConnectionsFilter`'s now-unreachable tag-mode Company step whose comment describes the retired layout.
- **Rejected: 13** — all low. Notably: parallel `tagged_with` rows cannot inflate hub size (graphology's `mergeEdge` merges into the existing edge between a pair); the `skipReapplyLayoutRef` "leak" across a mode switch was traced and is benign (the flag is re-set by the incoming mode's `finishSeedPopulation`); `applyDegreeSizing` now sizing Tags on the focused path is not a regression (`TAG_HUB_MIN_SIZE` equals the old seed size); `computeTagHubSize` saturating at 36 contacts is the spec'd clamp, not a defect; the dead `useTagLayoutResize` / `runLayeredLayout` pair is explicitly Story 61.6's to delete and is already in the ledger; and the mode toggle appearing inert while a node is focused was left alone because the chosen mode does apply on exiting focus.

### Verification

- `npm run typecheck` — clean (main + renderer).
- `npm run lint` — 0 errors, 0 warnings, no new suppression; `useExpandCollapseGraph.ts` stays under its 700-line `max-lines` cap.
- `npx vitest run src/renderer/src/hooks/domain/__tests__ tests/unit/hooks tests/unit/components tests/unit/renderer tests/unit/stores tests/unit/architecture/locale-parity.test.ts` — **233 files, 4111 tests, 0 failures** (5 todo), up from 4102 last pass.
- `npm run check:circular` — the same 5 pre-existing cycles; the new `useGraphNodeModePersistence → stores/ui/graphSlice` import (a leaf, not the barrel) adds none.
- `npm run check:components` — still fails on pre-existing violations, measured before **and** after: **69 entries / 57 unique files** both times, with none of this story's files in the set. Mid-pass the patches pushed two of them in (71 entries); the extractions brought it back to the exact baseline. The 57-unique-file figure matches the previous pass's report; the 69 is the entry count (a file can contribute several).
- e2e **not executed** — Playwright needs `npm run build:electron` and an Electron launch, unavailable here. Two e2e files changed in this pass (a tautological assertion and a page-object click), on top of the three changed by earlier passes; all still need a local `npm run test:e2e` before merge.
- `node scripts/diff-coverage.cjs --base origin/dev --min 80` — **not run as a gate.** It only reads `coverage/lcov.info`; with no such file it prints OBSERVE MODE and exits 0, so running it here would produce a pass that means nothing. Generating real coverage would require `--coverage` over the blocking renderer suite, which this project forbids (v8 instrumentation flakes `userEvent`/`waitFor`, `tests/CLAUDE.md`). It must run in CI's separate coverage job. Every unit of new logic in this pass is directly unit-tested, so the changed-line ratio is expected to clear 80% — a projection, not a measurement.

### Residual risks

- **The focused-path fix is not covered end to end.** The unit test proves `viewMode` beats the relation-type filter and that an uncacheable graph cannot evict the cache, but the real interaction (focus a contact on the Network page, confirm their company and `works_at` edge render) is only reachable through e2e, which cannot run here.
- **Tag-mode ForceAtlas2 remains unmeasured at 1k–5k nodes**, and the hub mass model is still Company-only (already in the ledger). The extra `applyDegreeSizing` call added this pass runs on every min-connections change; it is O(E+N) and shares the pass the effect already performs, but it has not been profiled at scale.
- **`check:components` is red on 57 pre-existing files**, so that CI gate cannot distinguish "no regression" from "already failing" without the before/after measurement recorded above.
- **The `useGraphSeed` request-sequence guard drops stale results but does not cancel the in-flight IPC.** A rapid toggle still pays for both full-table fetches; only the state write is suppressed.
