# ADR-0009: Canonical LinkedIn URL as the profile identity key

**Status:** Accepted
**Date:** 2026-07-06
**PR:** #594

## Context

Epic 50 ("capture that updates, not duplicates") needs one stable identity for a LinkedIn profile so that re-capturing a contact collides with the existing record instead of creating a duplicate (arch-review finding UU-2). LinkedIn URLs arrive in many formatting variants — scheme present/absent, `www.`/country subdomains (`fr.`, `de.`, `m.`), tracking query params, fragments, trailing/duplicate slashes, mixed case — and the codebase had a weak legacy normalizer in `src/utils/contactHelpers.ts` (zero callers) that risked becoming a second divergent source of truth. Story 50.2 will hash the identity string as a dedupe blocking key, 50.3 will route imports to UPDATE on a match, and 50.4 will consume it in the renderer/extension, so the format must be byte-exact, shared across main and renderer, and impossible to confuse with non-profile URLs.

## Decision

A single pure, total, deterministic normalizer, `normalizeLinkedInUrl` in `src/shared/linkedin/normalizeUrl.ts`, is the only source of LinkedIn profile identity. Its output contract:

- **Canonical form:** `linkedin.com/in/<slug>` — no scheme, no subdomain, no query/fragment, no trailing or duplicate slashes; host and slug lowercased.
- **Byte-stable slug:** the slug is extracted from the raw input string, not `URL.pathname`, because the `URL` API percent-encodes non-ASCII path characters. Unicode and percent-encoded slugs round-trip character-for-character (lowercased only, never decoded/re-encoded). The disambiguation hash-suffix (`jane-doe-8a2b1c34`) is part of identity.
- **Typed result:** a discriminated union (`profile | non-profile | invalid`) so company/school/post URLs can never be used as a person's identity key — misuse is a compile error. A `normalizeLinkedInUrlOrNull` wrapper serves string-or-nothing call sites.
- **Host validation via `new URL`:** last-two-labels rule (`*.linkedin.com` accepted, no subdomain allow-list); `url.hostname` also defeats userinfo spoofing (`www.linkedin.com@evil.com` → rejected).
- **Placement:** `src/shared/**` (included in both main and renderer tsconfigs); no I/O, DB, IPC, or npm dependencies.
- The legacy `contactHelpers.normalizeLinkedInUrl` delegates to the shared normalizer, preserving its `string → string` contract.

## Consequences

- The canonical output format is **frozen once 50.2 ships**: stored dedupe hashes are computed from the byte-exact canonical string, so any change to the format invalidates persisted blocking keys and requires a rehash migration.
- All future LinkedIn identity consumers (50.2 hashing, 50.3 import routing, 50.4 extension preview) must go through this normalizer; introducing an ad-hoc normalization anywhere else reintroduces the duplicate-contact bug the epic exists to fix.
- The discriminated union pushes profile/non-profile disambiguation to the type level at every boundary.
- Being pure and dependency-free, the primitive is trivially consumable from the extension bundle after bundling, with no Electron coupling.

## Alternatives considered

- **Reusing/upgrading the legacy `contactHelpers` normalizer in place:** rejected — it lived in a utils file outside the shared main/renderer surface, preserved scheme and case (unsuitable as a hash input), and returned a bare string that couldn't distinguish non-profile URLs from identity keys.
- **Using `URL.pathname` for slug extraction:** rejected — percent-encoding of non-ASCII characters breaks the byte-stable guarantee that 50.2's hashing depends on.
- **Subdomain allow-list:** rejected in favor of the last-two-labels rule, which handles every country/language subdomain uniformly without maintenance.
