# Task: Implement the composite contact-match scorer

You are working in the PersonalFLOW codebase (Electron + TypeScript CRM). The
deduplication engine compares two contacts field-by-field, then combines those
per-field similarities into one confidence score and classifies the pair. Your
job is to implement that scoring + classification function.

You are given a read-only config module, `dedupConfig.ts` (provided as context
below), exporting the canonical thresholds and field weights and the relevant
types. **Do not edit it.** You must create a new file, `contactMatchScore.ts`.

## What to build

Create `contactMatchScore.ts` exporting:

```ts
export type MatchClassification = 'auto_merge' | 'review' | 'no_match';
export interface ContactMatchResult {
  score: number;
  classification: MatchClassification;
}
export type FieldSimilarities = Partial<Record<ContactField, number>>;

export function scoreContactPair(
  fieldSimilarities: FieldSimilarities,
  weights?: ContactWeightsConfig,
  thresholds?: ThresholdConfig
): ContactMatchResult;
```

Rules:

1. `fieldSimilarities` maps a contact field (`email`, `phone`, `fullName`,
   `company`, `address`) to a similarity in `[0, 1]`. Import `ContactField`,
   `ContactWeightsConfig`, `ThresholdConfig`, `DEFAULT_CONTACT_WEIGHTS` and
   `DEFAULT_THRESHOLDS` from `./dedupConfig`. `weights` and `thresholds` default
   to those canonical constants.
2. Only fields that are **present** (not `undefined`/`null`) participate. Their
   weights are **renormalized** to sum to 1 across the present fields, so missing
   fields never drag the score down. (E.g. if only `email` is present, its
   effective weight is 1, so `{ email: 1 }` scores `1`.)
3. `score` = the weighted sum of present similarities using the renormalized
   weights, clamped to `[0, 1]`.
4. Classification uses **inclusive** lower bounds: `score >= thresholds.autoMerge`
   → `'auto_merge'`; else `score >= thresholds.reviewThreshold` → `'review'`;
   else `'no_match'`.
5. If **no** fields are present, return `{ score: 0, classification: 'no_match' }`.
6. If any provided similarity is not a number or is outside `[0, 1]`, throw a
   `RangeError`.

Worked example: `{ email: 0.9, phone: 0.3, fullName: 0.8, company: 0, address: 0 }`
with default weights → `0.9*0.35 + 0.3*0.25 + 0.8*0.20 = 0.55` → `'no_match'`.

## Constraints

- Create **only** `contactMatchScore.ts`. Do not modify `dedupConfig.ts`. No new
  dependencies (import only from `./dedupConfig`).
- Follow the codebase style (SPDX header, JSDoc, explicit types).
- You are NOT given the test suite; infer exact expectations from the spec above.

## Output format

Return **only** the complete content of the new file:

````
=== FILE: contactMatchScore.ts ===
​```ts
<the entire file>
​```
````

The read-only context file `dedupConfig.ts` follows.
