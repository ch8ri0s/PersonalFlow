# Contract-check report — Story 80.1 Graph-change port

Framework detected: BMAD v6 planning with PersonalFLOW's numbered docs (`docs/05-implementation/`), following the precedent of `docs/05-implementation/2026-05-29-entity-types-unification/`. Source class: non-confidential. Mode: first audit, non-interactive. Canonical ledger: `facts.yaml`.

| ID     | Statement                                                         | Tag          | Verification method / Note                                             |
| ------ | ----------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------- |
| AC-001 | Electron adapter calls `broadcastKgChange` with lowercase `entityType` | → fact   | unit test                                                              |
| AC-002 | No file under `src/services/**` imports `electron`, lint-enforced | → fact       | ESLint fixture test + `npm run lint`; two listed exceptions (frame G1) |
| AC-003 | In-scope emissions flush after the outermost COMMIT               | → fact       | unit test                                                              |
| AC-004 | Rollback delivers nothing                                         | → fact       | unit test                                                              |
| AC-005 | Nested scope: inner commit joins outer, inner rollback drops inner | → fact      | unit test                                                              |
| AC-006 | Scope survives `await`s                                           | → fact       | unit test                                                              |
| AC-007 | Out-of-scope emission delivered on the same tick                  | → fact       | unit test                                                              |
| AC-008 | 500 same-key emissions in one tick → one broadcast, merged ids    | → fact       | unit test (performance proxy)                                          |
| AC-009 | Recording port for tests                                          | → fact       | unit test                                                              |
| AC-010 | Non-Electron compositions get a no-op port                        | → fact       | unit test                                                              |
| AC-011 | Ratchet fails on an added direct call                             | → fact       | unit test on the script                                                |
| AC-012 | Ratchet fails when removals do not lower the baseline             | → fact       | unit test                                                              |
| AC-013 | Empty, missing or unparsable baseline fails closed                | → fact       | unit test                                                              |
| AC-014 | A retry does not leak emissions of a rolled-back attempt          | → fact       | unit test (derived from AD-28)                                         |
| —      | "So that what I see always matches the graph"                     | → commentary | user value, not checkable                                              |
| —      | "Measured 2026-10-05: 32 calls in 17 files"                       | → commentary | the baseline is measured by the script (frame G3)                      |

## Totals

- 14 facts (13 unit test, 1 lint fixture test + lint run)
- 2 commentary
- 0 deleted

## Red flags

- No audit-trail fact. Justified: the slice adds no state mutation.
- No accessibility fact. No UI in this slice.
- AC-002 carries two named exceptions with an exit condition: move `NetworkStatusService` and `SimpleVersionCheckService` out of `src/services/**`.

> Gap: the HTML companion (`softcom-render`) was not generated in this headless run; the markdown is canonical.
