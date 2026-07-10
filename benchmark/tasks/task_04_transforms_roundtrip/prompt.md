# Task: Fix the camelCase ↔ snake_case round-trip bug

You are working in the PersonalFLOW codebase (Electron + TypeScript CRM). The
file `transforms.ts` holds the shared deep key-transform functions that every
IPC payload crosses on its way between the backend (snake_case) and the frontend
(camelCase). Its full current source is provided as context below.

## Problem

There is a bug: transforming a payload to snake_case and back to camelCase (or
vice-versa) is **not lossless** when the payload contains **arrays of objects**.
Nested object keys inside arrays are not being transformed on one of the two
directions, so a round trip corrupts the data.

Example of the expected (correct) behaviour:

```ts
deepTransformKeysToCamel(
  deepTransformKeysToSnake({
    firstName: 'Ada',
    contactMethods: [{ isPrimary: true, phoneNumber: '079' }],
  })
);
// must deep-equal the original object
```

## What to do

Fix `transforms.ts` so that **both** deep transforms recurse through arrays,
objects, and nested arrays-of-objects, making the round trip lossless. Primitive
values (including primitive array elements like strings) must pass through
unchanged.

## Constraints

- Edit **only** `transforms.ts`. No new files or dependencies.
- Keep all four exports and their signatures (`camelToSnake`, `snakeToCamel`,
  `deepTransformKeysToSnake`, `deepTransformKeysToCamel`).
- Do not change single-string key transformation behaviour.
- Follow the file's existing style.
- You are NOT given the test suite; infer exact expectations from the spec above.

## Output format

Return **only** the complete, updated content of `transforms.ts`:

````
=== FILE: transforms.ts ===
​```ts
<the entire updated file>
​```
````

The context file `transforms.ts` follows.
