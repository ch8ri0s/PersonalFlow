# Task: Implement the weighted contact similarity scorer

You are working in the PersonalFLOW codebase (Electron + TypeScript CRM). The
deduplication matcher scores how similar two normalized contacts are, combining
per-field similarities into one confidence value with a name blend and a couple
of corroboration "floors". Implement it.

You are given a read-only `helpers.ts` (context below) exporting two primitives —
`fuzzyRatio(a, b)` and `phoneticSimilarity(a, b)`, both returning `[0,1]`. **Use
these; do not reimplement them.** Do not edit `helpers.ts`. Create a new file
`contactSimilarity.ts`.

## What to build

```ts
export interface NormalizedContact {
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  company: string;
}
export interface SimilarityResult {
  overall: number;
  fieldScores: Record<string, number>;
}

export function calculateNameSimilarity(name1: string, name2: string): number;
export function calculateContactSimilarity(
  c1: NormalizedContact,
  c2: NormalizedContact
): SimilarityResult;
```

### `calculateNameSimilarity(name1, name2)`

- Both blank → `1`. Exactly one blank → `0`.
- Otherwise compute `fuzzy = fuzzyRatio`, `phon = phoneticSimilarity`, and a
  `token` score = (count of shared whitespace-separated tokens) / (max token
  count of the two names).
- Blend: `min(1, max(fuzzy, phon) * 0.7 + fuzzy * 0.1 + token * 0.2)`.

### `calculateContactSimilarity(c1, c2)`

- Field scores: `email` and `phone` are **exact** (1 if the trimmed values are
  equal, else 0); `firstName` and `lastName` use `calculateNameSimilarity`;
  `company` uses `fuzzyRatio`.
- A field is **present** only if BOTH contacts have a non-empty value for it.
  The `overall` base score is the weighted average over present fields using
  weights `email 0.35, phone 0.15, firstName 0.20, lastName 0.20, company 0.10`
  (i.e. `sum(weightᵢ·scoreᵢ) / sum(weightᵢ)` over present fields; `0` if none).
- Also compute `fullName = calculateNameSimilarity("first last", "first last")`
  for each contact and store it as `fieldScores.fullName`.
- Then apply, in this order:
  1. If `fullName > 0.85`: `overall = min(1, overall + (fullName - 0.85))`.
  2. If `email score === 1` AND (`lastName score >= 0.6` OR `fullName >= 0.5`):
     `overall = max(overall, 0.95)`.
  3. If `fullName === 1` AND `email score === 0`: `overall = max(overall, 0.87)`.
- Return `{ overall, fieldScores }` where `fieldScores` holds each field's score
  plus `fullName`.

## Constraints

- Create **only** `contactSimilarity.ts`. Import `fuzzyRatio`, `phoneticSimilarity`
  from `./helpers`. No other dependencies. Do not edit `helpers.ts`.
- Follow the codebase style (SPDX header, JSDoc, explicit types).
- You are NOT given the test suite; infer exact expectations from the spec above.

## Output format

Return **only** the complete content of the new file:

````
=== FILE: contactSimilarity.ts ===
​```ts
<the entire file>
​```
````

The read-only context file `helpers.ts` follows.
