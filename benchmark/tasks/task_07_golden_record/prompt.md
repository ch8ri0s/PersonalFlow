# Task: Implement the golden-record builder

You are working in the PersonalFLOW codebase (Electron + TypeScript CRM). When
duplicate contacts are merged, a **golden record** is assembled by picking the
best value for each field across the cluster and tracking where each value came
from. Implement that builder.

You are given a read-only types module, `mergeTypes.ts` (context below), with
`MergeCandidate`, `MergeResult`, `MergeConfig`, `RecordSource` and
`DEFAULT_MERGE_CONFIG`. **Do not edit it.** Create a new file `goldenRecord.ts`.

## What to build

Export a class `GoldenRecordBuilder` with:

```ts
constructor(config?: MergeConfig)          // defaults to DEFAULT_MERGE_CONFIG
build(candidates: MergeCandidate[]): MergeResult
```

`build` rules:

1. **Ordering.** Sort candidates by priority:
   - If `config.preferRecent`, more recent `updatedAt` comes first.
   - Ties (and when `preferRecent` is false) are broken by `config.sourcePriority`
     (earlier in the array = higher priority; unknown sources sort last).
2. **Per-field value.** For every field that appears in any candidate's
   `properties`: if `config.preferComplete`, pick the **first non-empty** value in
   sorted order; otherwise pick the first value in sorted order. A value is
   "empty" if it is `null`/`undefined`, an empty/whitespace string, or an empty
   array.
3. **Provenance.** `fieldSources[field]` = the id of the candidate whose value was
   chosen.
4. **Confidence.** `fieldConfidence[field]` = (count of non-empty values equal to
   the first non-empty value) / (count of non-empty values). If every value is
   empty, confidence is `1`.
5. `goldenRecord.id` = the id of the top-priority (first, after sorting)
   candidate. `goldenRecord.properties` = the chosen value per field.
6. `mergedIds` = every candidate id, in the **original input order**.
7. Throw an `Error` if `candidates` is empty.

## Constraints

- Create **only** `goldenRecord.ts`. Do not modify `mergeTypes.ts`. Import types
  and `DEFAULT_MERGE_CONFIG` from `./mergeTypes`. No other dependencies.
- Follow the codebase style (SPDX header, JSDoc, explicit types).
- You are NOT given the test suite; infer exact expectations from the spec above.

## Output format

Return **only** the complete content of the new file:

````
=== FILE: goldenRecord.ts ===
​```ts
<the entire file>
​```
````

The read-only context file `mergeTypes.ts` follows.
