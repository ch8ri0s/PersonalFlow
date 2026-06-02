# Story 41.3: Lock Down Strategy Behavior with Golden-Master Tests

Status: ready-for-dev

## Story

As a PersonalFLOW maintainer,
I want a golden-master test suite that captures the current merge behavior as fixtures,
so that future changes to the strategy registry cannot silently alter merge semantics without a failing test.

## Acceptance Criteria

1. **[NFR6]** A new fixture directory `tests/fixtures/merge-golden-master/` contains at least 15 JSON fixture files, each with `{ candidates: FieldCandidate[], fieldName: string, expectedOutcome: MergeOutcome }`.

2. **[NFR6]** Fixtures cover: all three strategies (`single`, `multi`, `manual`), every source-priority pair, recency tiebreakers, completeness (null vs non-null) tiebreakers, single-candidate inputs, empty-array inputs.

3. **[NFR6]** A golden-master test at `tests/unit/services/kg/workflows/deduplication/merge/strategies/golden-master.test.ts` loads each fixture, runs it through `FieldStrategyRegistry.resolve(fieldName).merge(candidates)`, and asserts deep equality with `expectedOutcome`.

4. **[NFR6]** Fixture files are plain JSON — outcomes are NOT dynamically generated at test time. Updates are deliberate git diffs.

5. **[NFR6]** All golden-master tests complete in < 500ms total (pure-function, no I/O during the test run; fixture loading is the only I/O and happens in `beforeAll`).

## Tasks / Subtasks

- [ ] Task 1: Create fixture directory and 15+ JSON fixtures (AC: #1, #2)
  - [ ] `single-source-manual.json` — 1 candidate, manual source
  - [ ] `single-source-import.json` — 1 candidate, import source
  - [ ] `two-sources-agree-manual-wins.json` — manual + import, same value → manual wins
  - [ ] `two-sources-disagree-manual-wins.json` — manual + import, different value → manual wins
  - [ ] `two-sources-disagree-recency-wins.json` — import (newer) + api (older), different value → import wins by recency
  - [ ] `two-sources-completeness-wins.json` — non-null vs null → non-null wins
  - [ ] `multi-strategy-two-sources.json` — emails: two candidates preserved in runners_up
  - [ ] `multi-strategy-dedup.json` — emails: same value from two sources → deduplicated
  - [ ] `manual-strategy-one-source.json` — bio: single candidate → needs_manual: false
  - [ ] `manual-strategy-agreement.json` — bio: two candidates agree → needs_manual: false
  - [ ] `manual-strategy-conflict.json` — bio: two candidates differ → needs_manual: true
  - [ ] `single-empty-array.json` — empty candidates → winner: null
  - [ ] `single-unknown-field.json` — unknown field defaults to single strategy
  - [ ] `three-sources-priority.json` — manual + api + sync, different values → manual wins
  - [ ] `recency-beats-lower-priority.json` — api (5 seconds newer) + manual (old value) — NOTE: source priority beats recency per `DEFAULT_DEDUP_CONFIG.preferRecent` (check config!)

- [ ] Task 2: Write golden-master test runner (AC: #3, #4, #5)
  - [ ] Load all `*.json` from fixture dir in `beforeAll` (synchronous `fs.readdirSync` + `JSON.parse`)
  - [ ] For each fixture: `registry.resolve(fixture.fieldName).merge(fixture.candidates)` → `expect(result).toEqual(fixture.expectedOutcome)`
  - [ ] Verify test count = fixture count (no silent skips)

## Dev Notes

### Architecture Constraints

- **Fixtures are committed as static JSON** — not generated dynamically. The test runner just loads them.
- **`observedAt` in fixtures must be ISO strings** that get parsed to `Date` in the test runner (or stored as timestamps and not compared as object references).
- **Source priority matters**: Verify `DEFAULT_DEDUP_CONFIG.merge.sourcePriority` vs `preferRecent` flag to write correct fixtures for recency-vs-priority edge cases. Check `src/services/kg/workflows/deduplication/config/DeduplicationConfig.ts`.
- **Check `.gitignore`**: `tests/fixtures/` must NOT be excluded.

### Fixture JSON Schema

```json
{
  "description": "two sources disagree — manual wins",
  "fieldName": "first_name",
  "candidates": [
    {
      "value": "Alice",
      "source": "manual",
      "observedAt": "2026-01-01T10:00:00Z",
      "confidence": 1.0
    },
    {
      "value": "Alicia",
      "source": "import",
      "observedAt": "2026-01-02T10:00:00Z",
      "confidence": 0.9
    }
  ],
  "expectedOutcome": {
    "winner": {
      "value": "Alice",
      "source": "manual",
      "observedAt": "2026-01-01T10:00:00Z",
      "confidence": 1.0
    },
    "runners_up": [
      {
        "value": "Alicia",
        "source": "import",
        "observedAt": "2026-01-02T10:00:00Z",
        "confidence": 0.9
      }
    ],
    "needs_manual": false
  }
}
```

### References

- Epic spec: `_bmad-output/planning-artifacts/epics/epic-41-field-strategy-registry.md`
- Strategy registry (from Story 41.1): `src/services/kg/workflows/deduplication/merge/strategies/`
- `DEFAULT_DEDUP_CONFIG`: `src/services/kg/workflows/deduplication/config/DeduplicationConfig.ts`

## Dev Agent Record

### Agent Model Used

claude-opus-4-7

### Debug Log References

### Completion Notes List

### File List
