# ADR-0075: CSV and vCard import decide duplicates with the app's matcher (auto band), one matcher per run

**Status:** Accepted
**Date:** 2026-12-13
**PR:** #1242

## Context

Import had its own duplicate rule, separate from the rest of the app. CSV used the legacy `SearchService` search with a 0.7 cut-off, and vCard used its own per-run 0.93. A "canonical" `DeduplicationService` branch in `BulkImportDuplication` existed but was never wired. It also could not have worked: `findDuplicates` compares only the candidate list it is given, and import passed none, so it matched nothing. As a result, import, the creation-time check, the sweep and the scan could disagree about the same contact. The CSV preview also guessed in-file repeats with an email-only heuristic, so it could say something different from what the commit then did (DW-1297).

## Decision

1. **Same decision as creation time.** A row counts as an existing contact only when `scoreBestMatchCandidate` (`UnifiedDedupMatcher`, `DEFAULT_DEDUP_CONFIG` thresholds) returns the `auto` band. The band applies the identity-key evidence gate and the same-source and keep-separate downgrades, which a bare score does not. A `review`-band row is created as a new contact and left to the review queue, the sweep or the scan.
2. **One `ImportContactMatcher` per run** (`src/services/kg/workflows/helpers/ImportContactMatcher.ts`). The CSV preview, the CSV commit and the vCard import all share it. It reads the Contact pool once and indexes it in memory with the sweep's `BlockingKeyService.computeKeys`, applied to contact properties only. Each row is scored against at most `MAX_CANDIDATES_PER_ROW` contacts that share a key with it.
3. **Preview and commit see the same index.** The index holds the existing contacts as they were before the run, plus the contacts the run creates (indexed from their import row, and taken out again when a batch rolls back). A contact the run updates is not re-indexed. In-file repeats are reported from this matcher (`same_as_index`).
4. **Fail loud on an unreadable pool.** If the pool cannot be read, every lookup throws `ImportContactPoolError`. The commit then fails and creates nothing, even with `fail_on_error: false`, and the preview returns `success: false`. A failed lookup for a single row stays a per-row error.

## Consequences

- When a dedup signal or threshold changes, import follows automatically. Parity is pinned by `import-dedup-parity.integration.test.ts`: it checks against `scoreBestMatchCandidate`, checks preview == execute (update mode included), and runs CSV and vCard re-import with the production keep-separate wiring.
- Recall depends on the blocking keys. Stored Email/Phone entities and source records are not consulted (DW-1299). Bulk-imported contacts get no stored blocking keys, so review-band pairs wait for the next sweep or scan (DW-1301).
- Known gaps: preview and commit can still drift when a create fails at commit time (DW-1302). The order of capped candidates is a heuristic (DW-1303). Update mode does not re-index, pending a decision (DW-1304).
- Any new import entry point must get its duplicate decision from this matcher. It must not search on its own.

## Alternatives considered

- **`DeduplicationService.findDuplicates`**: rejected. It is a batch clustering pipeline: it blocks on coarse keys (email domain, phone area, last-name initial), so one row against the whole pool is quadratic and gets cut off at `maxCandidates`. It also decides on `score >= threshold`, which skips the band rules.
- **Keep `SearchService` at 0.7 / a per-run 0.93**: rejected. That rule is what made import disagree with every other path.
- **Create every row unchecked when the pool read fails**: rejected. It quietly creates duplicates, and the preview would show every row as new.
