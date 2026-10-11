# ADR-014: Coverage-on-new-code gate in CI; SonarCloud stays on Automatic Analysis

**Status:** Accepted
**Date:** 2026-06-01
**Decision Makers:** Project owner (Olivier), AI pipeline assistant
**Context:** Automating the spec→PR pipeline with minimal human review — closing the coverage gap in the automated PR gate.

---

## Context

PersonalFLOW's automated PR gate runs ESLint (incl. `eslint-plugin-sonarjs`,
`-security`, `-no-secrets`), `tsc`, a structural repository-test invariant
(`check:repo-coverage`), `npm audit`, unit + Playwright e2e, **plus SonarCloud
Automatic Analysis** (server-side GitHub App) and an automated Claude review.

Two facts created a gap for autonomous, low-review PRs:

1. **SonarCloud Automatic Analysis cannot ingest coverage.** It reports bugs,
   smells, duplication, and security hotspots on new code, but coverage shows
   as blank. (`.husky/pre-push` documents that a local `sonar-scanner` run
   conflicts with Automatic Analysis.)
2. **No CI path enforces line/branch coverage on PRs.** The `tests` job runs
   `test:ci:unit` *without* `--coverage`; nightly's `test:ci:full` likewise.
   The per-glob thresholds in `vitest.config.ts` are gated on `process.env.CI`
   but are never reached because no CI run enables coverage — i.e. **dormant**.

Net: an autonomous agent could ship under-tested new code and nothing in the
gate would flag it. The weakest point for "minimal human review."

## Options considered

- **A — Keep Automatic Analysis as-is (no coverage gate).** Zero maintenance;
  keeps Sonar's smell/duplication/security signal. But coverage-on-new-code
  stays ungated → weakest guard for autonomy.
- **B — Switch Sonar to CI-based analysis (scanner + lcov upload).** Sonar
  enforces coverage-on-new-code in one unified quality gate. But it **disables
  Automatic Analysis**, adds a maintained `SONAR_TOKEN`, and slows CI — more
  moving parts than a solo / local-first project warrants.
- **C — Enforce coverage in CI (vitest), keep Sonar on Automatic Analysis.**
  Closes the gap with machinery already present (lcov + thresholds), no token,
  no Sonar mode switch; decoupled from Sonar uptime.

## Decision

**Option C.** Add a **new-code (patch) coverage gate** to CI using the lcov
report vitest already emits. SonarCloud stays on Automatic Analysis for
bugs/smells/duplication/security. Coverage-on-new-code lives in CI.

## Implementation

- `scripts/diff-coverage.cjs` (+ `npm run coverage:diff`): intersects
  `coverage/lcov.info` with `git diff --diff-filter=ACM --unified=0 <base>...HEAD`
  over in-scope `src/**` files, and computes the % of **changed executable
  lines** that are covered.
  - Scope mirrors `vitest.config.ts` `coverage.include`/`exclude`, plus the
    preload bridge (`src/main/preload/**`) which is e2e-covered, not unit.
  - Threshold: **80%** of changed lines (`DIFF_COVERAGE_MIN`, default 80).
- CI (`optimized-unified-ci-cd.yml`): the gate runs in a **dedicated,
  non-blocking `coverage-gate` job** (`continue-on-error`, `fetch-depth: 0`),
  **separate from the blocking `tests` job**. The coverage run uses
  `--coverage --retry=1 || true` + `SKIP_VITEST_THRESHOLDS=1` (emit lcov without
  enforcing the dormant legacy thresholds, tolerating flaky failures), then
  `coverage:diff` runs against `github.event.pull_request.base.sha`. The blocking
  `tests` job is **never** instrumented — v8 coverage slows the full renderer
  suite enough to flake timing-sensitive `userEvent` tests (see PR #493).
- `vitest.config.ts`: additive `SKIP_VITEST_THRESHOLDS` guard — no behavior
  change when the var is absent.

## Rollout — ratchet

- **Phase 1 (now): observe.** The gate prints a per-file report but does **not**
  block (`DIFF_COVERAGE_ENFORCE` unset). This avoids retroactively failing
  in-flight PRs that bundle pre-existing under-covered code.
- **Phase 2: enforce.** Set `DIFF_COVERAGE_ENFORCE: '1'` in the workflow (a
  one-line change) once the new-code baseline across open PRs is green. For a
  normal one-slice-from-`dev` PR, patch coverage grades only that slice, so
  enforcement is safe and recommended.

> **Update (2026-06-10): Phase 2 activated.** The `coverage-gate` job now sets
> `DIFF_COVERAGE_ENFORCE: '1'`, its `continue-on-error` escape hatch is
> removed, and the coverage run retries flaky tests twice (`--retry=2`).
> Test failures remain the responsibility of the uninstrumented `tests` job
> (`|| true` stays); this job blocks only on patch coverage < 80%.

## Consequences

- **+** Coverage-on-new-code is measured on every PR at near-zero cost; no
  token, no Sonar mode switch; Sonar keeps its zero-maintenance signal.
- **+** Reuses existing lcov + thresholds machinery.
- **−** Coverage lives in the CI check/log, not a Sonar dashboard (no Sonar
  coverage trend graph). Two surfaces: Sonar = smells, CI = coverage.
- **−/known limitation:** the gate consumes the **unit-suite** lcov. A file
  covered only by integration/e2e tests appears as a non-blocking ⚠️ warning
  locally, and **fails in CI** under `DIFF_COVERAGE_STRICT=1` (Phase 3,
  2026-09-07). An empty measurement set (all changed files absent from lcov)
  is never reported as 100%. Tightening further = combined-suite coverage.

> **Update (2026-09-07): Phase 3 — STRICT in CI.** Both coverage-gate steps set
> `DIFF_COVERAGE_STRICT: '1'`. `evaluatePatchCoverage` refuses the
> `totalExec === 0 → 100%` false green when unmeasured files exist.

## Validation

`scripts/diff-coverage.cjs` validated locally against Story 40.4: storageStats
100% (16/16), systemHandlers 100% (8/8) after the gate surfaced — and a test
covered — 2 uncovered error-path lines. Overall 100% of 24 changed lines; passes
the 80% gate in enforce mode.
