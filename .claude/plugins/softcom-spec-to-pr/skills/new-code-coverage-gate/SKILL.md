---
name: new-code-coverage-gate
description: >
  Use when wiring or running a "coverage on new code" (patch coverage) gate in
  CI — measuring the % of CHANGED executable lines covered, independent of
  whole-repo coverage, and complementing SonarCloud Automatic Analysis (which
  cannot ingest coverage). Ships a stack-light Node script (diff-coverage.cjs)
  and an observe -> enforce rollout. Trigger phrases: "new-code coverage",
  "patch coverage", "diff coverage", "coverage on new code", "coverage gate",
  "ADR-014", "sonar coverage gate", "coverage:diff".
---

# New-code (patch) coverage gate

Measures the percentage of **changed executable lines** covered by tests, using
the `lcov` report your test runner already emits. It supplies the
coverage-on-new-code signal that **SonarCloud Automatic Analysis cannot**
(Automatic Analysis does not ingest coverage). Sonar stays on Automatic Analysis
for bugs / smells / duplication / security; coverage-on-new-code lives here.

## What's bundled

- `scripts/diff-coverage.cjs` — a dependency-free Node CLI. It resolves the merge
  base, parses `git diff --unified=0 <base> HEAD` for changed lines, reads
  `coverage/lcov.info`, and reports per-file + overall patch coverage with
  uncovered-line samples.

Copy it to your repo's `scripts/` and add: `"coverage:diff": "node scripts/diff-coverage.cjs"`.

## Knobs (env or flags)

| Var / flag                      | Default      | Meaning                                                          |
| ------------------------------- | ------------ | ---------------------------------------------------------------- |
| `--base` / `DIFF_COVERAGE_BASE` | `origin/dev` | diff base (use the PR base SHA in CI)                            |
| `--min` / `DIFF_COVERAGE_MIN`   | `80`         | minimum % of changed lines covered                               |
| `DIFF_COVERAGE_ENFORCE`         | unset        | `1` = exit 1 below threshold (block); otherwise observe (exit 0) |
| `DIFF_COVERAGE_STRICT`          | unset        | `1` = fail when an in-scope changed file is absent from lcov     |

Scope mirrors typical `coverage.include`/`exclude`; adjust the `INCLUDE_RE` /
`EXCLUDE_RE` constants at the top of the script for your repo (e.g. exclude thin
IPC/preload bridges that are e2e-covered, not unit).

## Rollout — ratchet

1. **Observe (now):** report only, never block. Avoids retroactively failing
   in-flight PRs that bundle pre-existing under-covered code.
2. **Enforce:** set `DIFF_COVERAGE_ENFORCE=1`. For a normal one-slice-from-`dev`
   PR, patch coverage grades only that slice — safe to enforce.

## CI wiring — the hard-won lesson

**Run coverage in a SEPARATE, non-blocking job — never instrument the blocking
test suite.** v8 coverage instrumentation slows a full renderer (happy-dom +
`userEvent`) suite enough to flake timing-sensitive tests (scrambled input,
`waitFor` timeouts). Pattern:

```yaml
coverage-gate:
  needs: [quality]
  if: github.event_name == 'pull_request'
  continue-on-error: true # observe — never blocks
  steps:
    - uses: actions/checkout@v5
      with: { fetch-depth: 0 } # full history for the diff
    - run: npm ci && npm run rebuild:node
    - run: npm run test:ci -- --coverage --retry=1 || true # lcov even if tests flake
    - run: npm run coverage:diff
      env:
        DIFF_COVERAGE_BASE: ${{ github.event.pull_request.base.sha }}
        DIFF_COVERAGE_MIN: '80'
```

The blocking `tests` job stays uninstrumented. `lcov` is emitted regardless of
test pass/fail, so the gate always has data to report.
