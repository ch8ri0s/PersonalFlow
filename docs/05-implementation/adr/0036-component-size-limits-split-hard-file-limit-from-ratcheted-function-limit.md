# ADR-0036: Component size limits split into a hard file limit and a ratcheted function limit

**Status:** Accepted
**Date:** 2026-08-28
**PR:** #834

## Context

`scripts/check-component-sizes.cjs` has exited 1 on violation for a long time, and both root `CLAUDE.md` and `src/renderer/CLAUDE.md` listed `check:components` among the gates a PR must clear. It was referenced by **no workflow**. Nothing ran it, so the limits it encoded were prose, not policy, and the renderer drifted freely underneath them: wiring the script into CI unchanged would have failed on **56 violations** on day one.

The 56 split unevenly across the two limits it enforces, and that asymmetry is what forced a decision:

- **500 lines / file** — 6 violations. Bounded, fixable in one change.
- **100 lines / function** — 50 violations, median 180 lines, max 556. Almost all of them hook bodies. Bringing ~40 hooks under 100 lines is a multi-PR program of work.

Enforcing both outright would have red-lined every renderer PR until that program finished — and an unsatisfiable gate gets disabled, which is how the limit came to be unenforced in the first place.

Two defects in the checker also had to be settled before any number it produced could be frozen into a baseline. Function names were read from regex group 1 (`function NAME`), so every `const useX = () => {}` reported as `anonymous` — i.e. nearly every hook in the codebase, giving the baseline unstable keys. And `FILE_SIZE` skipped comment and blank lines while `FUNCTION_SIZE` counted them, so the two limits did not measure the same thing and *documenting* a function could fail the gate.

## Decision

Run `check:components` in the `quality` job of `optimized-unified-ci-cd.yml` (same `should_security_scan` gating as typecheck, lint and `check:repo-coverage`), with the two limits enforced differently:

- **The 500-line file limit is enforced outright.** All 6 violations are cleared in this change, each with headroom — `SigmaGraphCanvas` 699→490, `ContactDetail` 685→432, `useStreamlinedWorkflow` 654→449, `useAppleSync` 595→494, `useContactTableColumns` 545→455, `useDuplicateDetection` 513→443. Every split is behaviour-preserving and re-exports its public surface, so existing importers and the tests covering the extracted pure functions resolve unchanged.
- **The 100-line function limit is ratcheted** against `.component-size-baseline.json` at the repo root, which freezes the pre-existing set. CI fails on a **new** over-limit function, or on a **baselined one growing** — never on the legacy set standing still.

Supporting decisions:

- **Compared per file, position-by-position on descending size lists.** Shrinking one function in a file cannot mask another one growing.
- **Fails closed.** A missing or unparseable baseline is an error, never an implicit pass. Silent degradation to a no-op is the precise failure this gate is recovering from.
- **One `isCodeLine` predicate shared by both counters.** Normalising the function counter to skip comment and blank lines took the baseline from 50 entries to **42** before a single line was refactored — roughly a sixth of the "violations" were documentation.
- **Names resolved from either alternation branch** (`function NAME` or `const NAME =`), so baseline keys are stable identifiers rather than a wall of `anonymous`.
- `npm run check:components -- --update-baseline` regenerates the file, and the check prints which entries are **tightenable** so the baseline can only shrink.

## Consequences

- Renderer size drift is caught at PR time. The file limit is a real ceiling again; the function limit is a debt number that can only go down.
- **New code is held to 100 lines/function immediately.** The ratchet grants no headroom to anything not already in the baseline — a new hook body over the limit fails, even in a file that already has baselined entries.
- Reducing a baselined function requires regenerating the baseline in the same PR, otherwise the entry stays as stale slack.
- `.component-size-baseline.json` is a merge-conflict surface between concurrent renderer PRs, in the same way `.sentrux` ratchets and `ipc-mirror-baseline.json` (ADR-0033) already are.
- Remaining work is burning the 42 entries down; the largest are `useAppleSync` (460), `useDuplicateDetection` (430) and `useStreamlinedWorkflow` (417).

## Alternatives considered

- **Enforce both limits outright.** Rejected: 50 function violations would block unrelated renderer work behind a renderer-wide refactor, and the gate would be turned off rather than satisfied.
- **Raise the function limit to the observed maximum (556).** Rejected: a ceiling above every real function is not a gate, and it licenses new 500-line functions — the failure shape in [[feedback_stale-budget-absorbs-new-violations]].
- **Fail on a stale baseline, as ADR-0033's IPC mirror ratchet does.** Deliberately not adopted here. That gate's baseline entries are each attributed to an owning issue, so a fixed entry left behind is a tracking error worth failing on. This baseline is 42 unattributed legacy hook bodies that will be reduced opportunistically over many PRs; failing a PR because it incidentally shrank a function would penalise the improvement. The staleness is surfaced as a printed **tightenable** list instead, and the "may only shrink" rule is enforced by the regeneration path rather than by the gate.
