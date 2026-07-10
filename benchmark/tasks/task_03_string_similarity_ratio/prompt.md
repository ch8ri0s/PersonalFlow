# Task: Add case-insensitive similarity helpers

You are working in the PersonalFLOW codebase (Electron + TypeScript CRM). The
file `StringSimilarityHelper.ts` contains `StringSimilarityHelper`, a pure class
providing Levenshtein-based string similarity. Its full current source is
provided as context below.

## What to do

Add two new public methods to the class:

```ts
similarityRatio(str1: string, str2: string): number
isMatch(str1: string, str2: string, threshold?: number): boolean
```

- `similarityRatio` returns a value in the `0..1` range, but unlike the existing
  `stringSimilarity` it first **canonicalizes** each input: lowercase, trim, and
  collapse any run of internal whitespace to a single space. So
  `similarityRatio('  John   Smith ', 'john smith')` is `1`, and
  `similarityRatio('Hello', 'hello')` is `1`. Two empty strings score `1`.
  Reuse the existing Levenshtein logic for the actual scoring.
- `isMatch` returns `true` when `similarityRatio(str1, str2) >= threshold`. The
  `threshold` parameter defaults to `0.8`.

## Constraints

- Edit **only** `StringSimilarityHelper.ts`. No new files or dependencies.
- Keep the class pure and preserve the existing `stringSimilarity` and
  `levenshteinDistance` methods and their behaviour.
- Follow the file's existing style.
- You are NOT given the test suite; infer exact expectations from the spec above.

## Output format

Return **only** the complete, updated content of `StringSimilarityHelper.ts`:

````
=== FILE: StringSimilarityHelper.ts ===
​```ts
<the entire updated file>
​```
````

The context file `StringSimilarityHelper.ts` follows.
