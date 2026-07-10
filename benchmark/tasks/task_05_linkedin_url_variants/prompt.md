# Task: Accept LinkedIn country subdomains and query strings

You are working in the PersonalFLOW codebase (Electron + TypeScript CRM). The
file `linkedinUrl.ts` was extracted from the contact validation schemas. It
exports `validateLinkedInUrl` and a Zod field `LinkedInUrlSchema`. Its full
current source is provided as context below.

## Problem

`validateLinkedInUrl` currently only accepts `www.linkedin.com` (or bare) URLs
with no query string. Real LinkedIn URLs frequently arrive as:

- **Country / language subdomains**: `https://ch.linkedin.com/in/john-doe`,
  `https://de.linkedin.com/in/max-muster`
- **With tracking query strings or hash fragments**:
  `https://www.linkedin.com/in/johndoe?originalSubdomain=ch`,
  `https://de.linkedin.com/in/max-muster/?trk=abc`

Today these are rejected as invalid.

## What to do

Extend `validateLinkedInUrl` so that these forms are **valid** and all normalize
to the canonical `https://www.linkedin.com/in/<profileId>` (dropping any
subdomain, query string, hash, and trailing slash). Specifically:

- A single subdomain label before `linkedin.com` (e.g. `ch.`, `de.`, `www.`) is
  accepted.
- A trailing `?...` query string or `#...` fragment is ignored.
- `LinkedInUrlSchema` must transform these inputs to the same canonical value.

Everything that worked before must keep working:

- bare profile IDs (`johndoe`) → `isProfileId: true`, normalized to the `/in/`
  URL;
- plain `https://www.linkedin.com/in/john-doe/` (trailing slash) → normalized
  without the slash;
- non-LinkedIn URLs (e.g. `https://twitter.com/john`) and empty strings →
  `{ isValid: false }`;
- URL matches keep `isProfileId: false`.

## Constraints

- Edit **only** `linkedinUrl.ts`. The only allowed dependency is the already-
  imported `zod`.
- Preserve both exports and their shapes.
- Follow the file's existing style.
- You are NOT given the test suite; infer exact expectations from the spec above.

## Output format

Return **only** the complete, updated content of `linkedinUrl.ts`:

````
=== FILE: linkedinUrl.ts ===
​```ts
<the entire updated file>
​```
````

The context file `linkedinUrl.ts` follows.
