---
title: 'Cover historical sweep field preservation'
type: 'bugfix'
created: '2026-09-13'
status: 'done'
route: 'one-shot'
---

# Cover historical sweep field preservation

## Intent

**Problem:** The historical deduplication sweep could silently discard fields present only on the auto-merged loser, while its integration test checked row preservation but not field-value preservation.

**Approach:** Plant a LinkedIn URL only on the deterministic loser in the existing real-SQLite corpus and assert that the surviving contact retains it after the sweep.

## Suggested Review Order

- The corpus puts a unique field exclusively on whichever contact will lose the merge.
  [`corpus-migration-sweep.integration.test.ts:254`](../../tests/integration/deduplication/corpus-migration-sweep.integration.test.ts#L254)

- The end-to-end assertion proves the survivor retains that duplicate-only value.
  [`corpus-migration-sweep.integration.test.ts:366`](../../tests/integration/deduplication/corpus-migration-sweep.integration.test.ts#L366)
