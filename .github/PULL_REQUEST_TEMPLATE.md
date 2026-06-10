# Summary

<!-- 2-3 sentences: what this PR does and why. Link the driving issue. -->

Closes #

# Acceptance criteria → test mapping

<!--
One row per EARS criterion from the issue. Every criterion needs at least
one concrete test (file + test name) that proves it. If a criterion has no
test, the PR is not done — this table is the traceability record the
automated review verifies.
-->

| #   | Acceptance criterion (EARS) | Test(s) proving it |
| --- | --------------------------- | ------------------ |
| 1   |                             |                    |

# Scope check

- [ ] No changes beyond what the issue requests (no drive-by refactors, no unrequested features)
- [ ] Out-of-scope items from the issue were respected

# Quality gates

- [ ] `npm run typecheck` passes
- [ ] `npm run lint` passes
- [ ] `npm run test:affected` passes
- [ ] New/changed pure logic has property-based tests (fast-check)
- [ ] Patch coverage ≥ 80% on changed lines (ADR-014 gate)
- [ ] No hardcoded user-facing strings (i18n keys only)
