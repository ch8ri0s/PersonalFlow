# Epic 61 Post-Merge Review — Two-Mode Network Graph

Reviewed at `dev` @ `48304ffe0` (final merge, PR #720; first wave PR #699). Four parallel
review passes (graph core / hooks & stores / pages & retirement sweep / tests & spec
conformance) against REVIEW.md, the 15 epic-61 spec documents, and the project's graph
trap memories. ~106 changed non-doc files, all renderer-side. E2E root-cause section at
the end covers the 7 tests that were red when PR #720 merged; fixes ship in the
`fix/epic-61-e2e-failures` branch carrying this document.

## Verdict

The epic's hook/policy/pure-function layers are among the strongest-tested code in the
repo (no mock-echo tests found; all ten graph memory-traps verified not reintroduced;
the retirement sweep was unusually disciplined). The defects cluster in three places:
**interacting client state** (isolate × reset × Escape × popover), **the presentation
layer of Story 61.5** (spec-mandated tests never written), and **mode-switch timing**
(the race that blanked classic tag view). PR #720 merged with its own e2e suite red
because E2E never runs on epic-branch PRs — the final merge was these tests' first CI
execution ever.

## CRITICAL / HIGH

### H1 — "Reset view" does not clear click-to-isolate (graph stays hidden)

`KnowledgeGraphView.tsx:294-301` + `SigmaGraphCanvas.tsx:404-424`. Escape and pane-click
clear isolation before reframing; `handleReset` never touches it. After any node click
(which now isolates), Reset animates the camera while the rest of the graph stays hidden
and the isolate hint stays up. The reset-to-seed fallback compounds it (`resetToSeedView`
re-lays-out and re-caches under the still-active overlay; `visibleNodeCount` under
isolation usually keeps the fallback hidden). **Fix**: clear isolation (graph attrs +
`isolateActiveRef`/`setIsolateActive`) at the top of both reset paths.

### H2 — Empty-KG "generic" empty state is unreachable (blank pane for new users)

`useGraphDeclutterDisclosure.ts:180-183` + `useExpandCollapseGraph.ts:416`. The seed
effect early-returns on zero seeds, so no declutter summary ever exists; the decision
logic requires a summary before returning `'generic'`. A brand-new user gets a blank
canvas with controls over nothing. The branch is built, i18n'd, and unit-tested with
synthetic summaries — tests green, feature dead. **Fix**: when seeds are the current
mode's, error-free, non-focused and empty, decide `'generic'` without requiring a
summary; add a wiring-level test with empty `getByType` results.

### H3 — Story 61.5 presentation layer has zero tests (six ACs uncovered)

Spec-mandated `GraphHiddenCountChip.test.tsx` and `GraphModeEmptyState.test.tsx` were
never created in any commit (verified via `git log --all`; no test references their
testids). Untested ACs: zero-render, `aria-expanded` toggle, per-mode CTA copy and the
hub-only wording gate, popover-scoped Escape, the dual `switchToClassic`+`navigate` CTA
(the spec itself calls the failure mode a silent dead click), singular `_one` grammar.
`useGraphShellNavigation` is also untested. The spec's own review pass had named this
exact blind-spot pattern one layer down.

## MEDIUM

- **Escape with the hidden-count popover open also tears down isolation** —
  `SigmaGraphCanvas.tsx:506-517` registers its isolate-Escape on `window` in capture
  phase, which runs before the chip's bubble-phase `stopPropagation`
  (`GraphHiddenCountChip.tsx:69-91`). Violates the 61.5 popover-scoping AC and leaves
  chip/isolation state inconsistent. Fix: skip Escapes originating inside a
  self-handling disclosure (`closest('[data-testid="graph-hidden-count-chip"]')`).
- **Focus chip and isolate hint collide at top-center** (`GraphFocusChip.tsx:26` vs
  `SigmaGraphCanvas.tsx:899-908`) — both render on every node click at the same slot,
  same z-index.
- **Stale declutter copy after the 2→1 threshold relax** — `graphMode.declutter.
tagsPruned_*` still says pruned tags have "only one contact"; under the shipped policy
  pruned tags have zero tagged contacts (en + fr, plus `reason`/`cta` wording).
- **`KnowledgeGraphView` root is not `position: relative`** while the epic hung four
  absolute overlays off it — masked in graph mode, exposed on the classic `/network`
  route (no positioned ancestor). One-word fix.
- **`useModeFocusHandoff` can fire on the outgoing graph's settle**
  (`useModeFocusHandoff.ts:93,104-125`) — no graph-identity input, so a mode switch
  before settle consumes the refocus intent against the old graph and the handoff is
  lost. Fix: capture the graph key at arm time; require a new key before firing.
- **`countVisibleEdges` not swept for the isolate overlay**
  (`useExpandCollapseGraph.helpers.ts:289-320`) — sidebar shows an isolate-aware node
  count beside a non-isolate-aware edge count during isolation.
- **Unmounted-canvas focus seam untested** (`KnowledgeGraphView.tsx:216-218`) —
  deleting the `canvasMountedRef` term reverts a dead-click bug with a green suite.
- **61.1 AC5 secondary-edge rendering (`reports_to`/`manages`/`colleagues`) untested at
  any level**; its six locale keys were orphaned at birth (never referenced by
  `GraphLegend` in any commit).
- **Phantom filter-panel store machinery** — `filterPanelOpen`/`toggleGraphFilter`
  (`graphSlice.ts:74`, `types.ts:35`) have zero production readers/writers; ~20 test
  assertions prove a feature that never existed. Delete with the orphan
  `graphMode.keyboard.filter` key.
- **Stale ESLint suppression** for deleted `NodeDetailsPanel.tsx`
  (`eslint-suppressions.json:357`) — run `npm run lint:prune`.
- **Graph-mode search overlay still has no entry trigger** (`openGraphSearch` has zero
  production callers) — known/deferred (`deferred-work.md:244,431`), but the 61.4 badge
  work is unreachable in graph mode until the ⌘K-coexistence decision lands.

## LOW (selected)

Isolate-Escape listener re-registers every render (`[expandCollapse]` dep on a fresh
object literal); canvas-side focus framing bypasses the settle queue; divergent
`GraphFilterOptions` shapes with dead phantom fields; focus chip can render a raw UUID;
`aria-label` on non-interactive badges is inert for most AT; duplicate hook test suites
across colocated/central copies; stale coverage exclusions for `drawDashedEdges`/
`drawCommunityHalos` (both gained real unit suites); mid-fetch mode-toggle cache-slot
poisoning (fixed by this branch — see E2E §4); stale-focus phantom refocus after
`centerEntityId` transitions; ~11 dead helper exports from the retirement; fr
vocabulary split ("Étiquettes" vs "Lié par tag" on the same screen); ADR-0002 cites
deleted `SigmaEventHandlers` without a forward pointer; Tag-mode leg of the 61.6
per-mode e2e loop missing; `_one` singular grammar unresolved by any test.

## Spec-conformance summary (tests agent)

61.1 ✅ except AC5 (secondary edges, untested) and the toggle-UI half of AC6. 61.2 ✅
except the "no first render in Company mode" hydration gate (untested seam). 61.3 fully
✅ (every I/O-matrix row pinned). 61.4 ✅ at unit level — but see E2E section: two of its
ACs were broken or untestable end-to-end at merge. 61.5 logic ✅ / presentation ❌ (H3).
61.6 ✅ with minor process-AC gaps. Click-to-isolate and Escape-ordering (PRs #716-718)
thoroughly pinned.

---

## E2E failures at merge — root causes and fixes

PR #720 merged with 7 e2e tests failing through all retries (E2E is not a required
check, and epic-branch PRs never run E2E — this was the suite's first CI execution).
Four distinct root causes; all fixed on this branch:

### 1. Graph shell bypasses the router — test helper assumed hash navigation works

`AppRoutes.tsx:124` renders `GraphLayout` INSTEAD of `<Routes>` while
`viewMode === 'graph'`. The suite's `beforeEach` enters graph mode;
`openClassicNetwork` then set `location.hash = '#/network'` and waited 15s for a page
that can never render. Broke 3 of the 5 Story-61.4 tests (and left the shared
worker-scoped app wedged for later assertions). **Fix (test)**: `openClassicNetwork`
clicks the TopBar `view-mode-classic` toggle (rendered in both shells) before
navigating. `tests/e2e/graph-interactions.spec.ts`.

### 2. Company detail card misresolves to Contact — member list never renders (61.4 AC3, product bug)

The hydrated Company response from `kg:entity:get` carries **no `entityType` key**, and
its `type` field is a _business_ field (company category — null for most companies).
`NodeDetailOverlay`'s `data.entityType ?? data.type ?? 'Contact'` therefore resolved
every Company to `'Contact'`: no member list, no company info rows, "Entity not found"
body, wrong badge. The unit suite stayed green because its mocks supplied `entityType:
'Company'` — a response contract production violates. **Fix (product)**: the store
already knows the clicked node's type (`openNodeDetail(nodeId, label, entityType)`);
thread `knownEntityType` from `GraphModeCanvas` into `NodeDetailOverlay` and prefer it
over response shape-sniffing. Regression unit test added with the production-shaped
response (`type: null`, no `entityType`).

### 3. Dead CDN font loads trip the console gates (axe + semantic-search)

`src/renderer/public/theme-init.js` injected Google Fonts + Font Awesome CDN
stylesheets on every boot. The CSP is deliberately local-first (`style-src 'self'
'unsafe-inline'`; `csp-config.test.ts` asserts those CDN hosts must never appear), so
the links could never load — they only produced CSP-violation console errors, which the
axe and semantic-search specs' `consoleMonitor.assertNoErrors` gates caught (the a11y
audit itself passed). Pre-existing dead code, exposed when the epic's new tests
reshuffled shard composition. Font Awesome has zero usages in the renderer; the bundled
font stacks are unaffected. **Fix (product)**: remove the `loadFonts()` block.

### 4. Mode toggle mid-layout poisons the declutter summary — classic tag view blanks permanently

`useExpandCollapseGraph.ts`: `seededModeRef` was stamped only at layout-settle, while
`declutterRanRef` was set when the policy ran — so during ForceAtlas2 convergence,
every per-frame `syncMirror` fell back to the LIVE mode ref. Toggling to Tags
mid-convergence stamped a measurement of the still-mounted Company graph as
`tagLinked` → `{hubSurvivorCount: 0, edgesComplete: true}` → the disclosure hook
accepted the poisoned summary, decided the `'mode'` empty state, unmounted
`SigmaGraphCanvas`, cancelled the incoming tag layout — and no corrective summary could
ever be produced. (Same hole as the review's mid-fetch race one step later: the
post-await live-mode reads also mis-key the edge allowlist and position-cache slot.)
**Fix (product)**: capture the mode once, synchronously, at seed-effect start and use
it for `mergeSeedEdges`, `runDeclutterPolicy`, the cache write, and the `seededModeRef`
stamp; stamp `seededModeRef` in the same breath as `declutterRanRef`;
`resetToSeedView` uses the seeded mode. Two red/green-verified unit tests added
(toggle mid-layout, toggle mid-edge-fetch).

### Verification

All 7 originally-failing tests pass locally; full `graph-interactions.spec.ts` 14/14;
unit suites for touched files green; typecheck + ESLint clean. Full CI-equivalent e2e
suite run recorded on the PR.

### Review findings that predicted these failures

The hooks review flagged the mode-timing race (§MEDIUM `useModeFocusHandoff` +
mid-fetch LOW) before the trace confirmed root cause 4; the tests review flagged the
overlay unit mocks as a contract production could violate (root cause 2's blind spot);
the pages review's M4 (unreachable overlay) explains why 61.4's graph-mode search
surface couldn't be e2e-tested at all.
