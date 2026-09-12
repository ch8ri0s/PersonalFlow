---
title: 'Cover recent deduplication extraction regressions'
type: 'chore'
created: '2026-09-10'
status: 'done'
route: 'one-shot'
---

# Cover recent deduplication extraction regressions

## Intent

**Problem:** The recent deduplication strategy split changed phonetic encoding and extracted multi-value contact-method handling without explicit regression tests for those behaviors.

**Approach:** Add deterministic unit coverage for secondary dedupe keys, aligned Double Metaphone matches, and reversed source-name order without changing production code.

## Suggested Review Order

- Verify the extracted paths preserve secondary identifiers and cross-source name matching.
  [`ContactDeduplicationStrategy.regression.test.ts:9`](../../tests/unit/services/kg/workflows/deduplication/ContactDeduplicationStrategy.regression.test.ts#L9)

- Confirm the new phonetic implementation keeps primary and alternate-code matches symmetric.
  [`ContactDeduplicationStrategy.regression.test.ts:40`](../../tests/unit/services/kg/workflows/deduplication/ContactDeduplicationStrategy.regression.test.ts#L40)
