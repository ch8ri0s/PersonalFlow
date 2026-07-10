# Task: Add Liechtenstein (+423) support to PhoneNormalizer

You are working in the PersonalFLOW codebase (Electron + TypeScript CRM). The
file `Phone.ts` contains `PhoneNormalizer`, a pure class that normalizes phone
numbers to E.164 format, Swiss-default. Its full current source is provided as
context below.

## Problem

`PhoneNormalizer` does not know about **Liechtenstein**, whose country calling
code is `+423` — one of the few **three-digit** country codes. Because the class
assumes two-digit codes in its fallback path, Liechtenstein numbers are
mis-parsed (the country code comes out as `+42`).

## What to do

Make `PhoneNormalizer` treat `+423` as a first-class known country code, so that:

- `parse(...)` and `extractCountryCode(...)` return `+423` (not `+42`) for
  Liechtenstein numbers, with the remaining digits as the national number.
- The `+423` form and the `00423` international-prefix form normalize to the same
  E.164 string and compare equal via `areEqual`.
- Austria (`+43`) must keep working exactly as before — `+423` must not be
  mistaken for `+43` or vice-versa.
- All existing behaviour (Swiss, German, French, etc.) is unchanged.

A representative Liechtenstein mobile: `+423 660 12 34` → national number
`6601234`.

## Constraints

- Edit **only** `Phone.ts`. Do not add new files or dependencies.
- Keep the class pure (no I/O, no imports).
- Preserve the existing public API and all current behaviour.
- Follow the file's existing style and conventions.
- You are NOT given the test suite; infer the exact expected values from the
  description above.

## Output format

Return **only** the complete, updated content of `Phone.ts`, wrapped exactly like
this (no diff, no commentary outside the block):

````
=== FILE: Phone.ts ===
​```ts
<the entire updated file>
​```
````

The context file `Phone.ts` follows.
