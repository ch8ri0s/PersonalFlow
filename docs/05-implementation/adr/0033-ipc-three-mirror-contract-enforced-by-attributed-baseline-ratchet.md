# ADR-0033: The IPC three-mirror contract is enforced by an attributed baseline ratchet that fails in both directions

**Status:** Accepted
**Date:** 2026-08-10
**PR:** #755

## Context

PersonalFLOW stores every IPC channel name in three places that must agree: the renderer contract (`src/renderer/src/ipc/operations/`), the main-process handler registry (`factory.register({ channel })`), and the preload allowlist (`channelRegistry.ts`). Nothing in the type system or at runtime couples them.

Drift is therefore **silent by construction**. `createIPCClient` turns a call to an unregistered channel into `{ success: false, code: 'IPC_ERROR' }` rather than throwing, so a renderer feature wired to a channel no handler serves degrades into a button that does nothing — no crash, no console error, no failing test. The 2026-08-09 feature-alignment audit produced five separate findings (#736, #743, #745, #747, and half of #738) that all reduced to this one generator; fixing them individually would have left it intact.

Two constraints shaped the enforcement mechanism:

- **45 pre-existing violations.** A hard-fail gate would red-line every PR from the day it landed. An unsatisfiable gate is not a gate — it gets disabled, and the drift resumes unobserved.
- **The prior validator was already dead.** `scripts/validate-ipc-contracts.cjs` grepped for `ipcMain.handle`, a registration pattern this codebase abandoned when handlers moved to the factory. It found zero handlers and reported total drift on every run, so its output carried no information and was ignored.

## Decision

Enforce the three-mirror contract with a **baseline ratchet**, not a hard-fail gate.

`ipc-mirror-baseline.json` records the known violations, and the gate (`tests/unit/electron/ipc-contract-mirrors.test.ts`, running in the PR unit gate) fails on **both** directions of change:

- A channel declared in the renderer contract with no handler, and not in the baseline → **fail** (new drift).
- A baselined channel that is no longer a violation → **also fail** (stale baseline).

The second rule is the load-bearing one. Without it a baseline silently absorbs new violations as old ones are fixed, and the ratchet stops ratcheting. Every baseline entry names the issue that owns it (#738, #743, #747), which makes the file **an attributed work list, not a suppression list**.

Two supporting decisions:

- **One extraction module.** `scripts/lib/ipc-mirrors.cjs` reads `Channel: x` doc markers from the renderer contract and `factory.register({channel:'x'})` from main, skipping templated markers such as `contact:quick:METHOD` that name no single channel. `scripts/validate-ipc-contracts.cjs` was rewritten to import it, so the validator and the gate cannot disagree about what the codebase contains.
- **Floors on the extractor's own output.** The gate asserts `>50` declared and `>200` registered channels plus a positive control. If the `Channel:` doc convention or the factory shape changes, extraction would otherwise return nothing and every assertion would pass vacuously — the same failure that killed the previous validator, inverted.

The ratchet was exercised in the same change: eight phantom `relationship:*` declarations no handler ever served were deleted (`getNetworkHealth`, `getNetworkTrends`, `getNetworkGraph`, `getInfluenceMetrics`, `getInfluenceBenchmark`, `getConnectionRecommendations`, `updateRecommendationStatus`, `getInteractionTimeline`), along with their orphaned consumers — `hooks/intelligence/useConnectionRecommendations.ts` (zero importers, itself calling two further nonexistent channels) and the whole `components/Interaction/` directory. `relationship:getEngagementSuggestions` is the one channel of that family with a real handler and is kept.

## Consequences

- Renderer-side IPC drift is now caught at PR time instead of surfacing as an inert UI control that no test distinguishes from a working one.
- **PRs that fix baselined channels must shrink `ipc-mirror-baseline.json` in the same change** — the gate will not accept a fixed violation left in the file. The 45 entries are the deletion/wiring work tracked in #738, #743 and #747, and those PRs are now required to reduce it.
- The baseline's size is a public debt number. It can only go down, so it is meaningful as a progress metric in a way a tolerance ceiling would not be.
- The contract is coupled to two source conventions — the `Channel:` doc marker in renderer operations and the `factory.register({ channel })` call shape. Changing either requires updating `scripts/lib/ipc-mirrors.cjs`; the extractor floors make that a loud failure rather than a silent one.
- Both ratchet directions are mutation-tested, so the gate itself is proven to fail when it should.
- This covers the renderer-contract ↔ handler-registry pair. The preload allowlist remains the third mirror, enforced separately (ADR-008 snapshot re-acceptance); unifying all three under one extractor is open follow-up work.

## Alternatives considered

- **Hard-fail gate with no baseline.** Rejected: 45 pre-existing violations would make it unsatisfiable on day one, and an unsatisfiable gate is removed within a week.
- **A numeric tolerance ceiling** (`unserved < 45`). Rejected: it licenses new violations as old ones are fixed and reports nothing when the slack is consumed. Naming each violation and requiring the list to shrink gives both a failure signal and an owner.
- **Fixing the five audit findings individually.** Rejected: it resolves the symptoms and leaves the mechanism that generated them, so the next audit finds a fresh set.
- **Patching the existing `ipcMain.handle` grep in place.** Rejected in favour of rewriting it onto the shared extractor — two independently maintained scanners of the same rule is the drift the gate exists to catch.
