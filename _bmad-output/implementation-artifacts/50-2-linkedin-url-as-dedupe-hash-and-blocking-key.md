# Story 50.2: linkedin_url as Dedupe Hash + Blocking Key

Status: done

## Story

As a networker,
I want the LinkedIn URL to act as a primary identity signal in duplicate detection,
so that re-captured profiles match their existing contact deterministically.

**Epic context:** Second link in the Epic 50 chain. Story 50.1 delivered the canonical URL primitive (`normalizeLinkedInUrl` in `src/shared/linkedin/normalizeUrl.ts`). Story 50.2 promotes that canonical string into the deduplication substrate: a SHA-256 dedupe **hash key** stored alongside the existing email/phone keys, plus a `linkedin_url_norm` **blocking key** so the URL partitions candidates. This is the arch-review's O-1 ("make `linkedin_url` the primary identity key") realized in the dedupe layer. Story 50.3 then consumes this hash for lookup-first import.

**Audience:** Backend only. Touches `DedupeKeyService`, the dedupe key interfaces/schemas, the blocking-key helper, and adds ONE backfill migration. No renderer, no extension, no IPC channel changes.

**The single most important property of this story:** the URL hash is computed from the **50.1 canonical form**, never the raw URL — so `.../in/Jane-Doe/?utm=x` and `linkedin.com/in/jane-doe` produce the _same_ key. If you hash the raw URL, dedupe still fails and the whole epic is defeated.

## Acceptance Criteria

1. **AC1 — URL hash key stored alongside email/phone keys.** When `DedupeKeyService` generates keys for a contact that has a `linkedin_url`, a hash key over the **normalized** URL (via `normalizeLinkedInUrlOrNull` from Story 50.1, then `generateDedupeKey`) is stored in `entity.properties.dedupe_keys` as a new field `linkedin_url_key: string` (empty string when the contact has no valid profile URL). It sits next to `primary_key`, `email_keys`, `phone_keys`, `generated_at`. (FR-AR2)

2. **AC2 — Hash uses the canonical form, not the raw URL.** The value hashed is exactly `normalizeLinkedInUrlOrNull(contact.linkedin_url)`. When that returns `null` (non-profile / invalid URL, or no URL), `linkedin_url_key` is `''` and no false key is produced. Two contacts whose raw URLs differ only by scheme/`www`/query/case produce the identical `linkedin_url_key`.

3. **AC3 — `linkedin_url_norm` available as a blocking key.** `generateBlockingKeys(entity, 'Contact')` in `src/utils/helpers/blockingKeys.ts` emits a `linkedin_url_norm:<canonical>` blocking key when the contact has a valid profile URL. This lets the blocking stage in `ContactDeduplicationStrategy` partition candidates by URL. (FR-AR2)

4. **AC4 — URL key checked in match lookup.** `DedupeKeyService.findMatches` / `performMatchLookup` checks the `linkedin_url_key` as an **exact, high-confidence identity match** — at least as strong as `primary_key` (email+phone composite), and BEFORE the partial email/phone key checks. A new `findMatchesByLinkedinUrlKey(key, excludeEntityId?, limit?)` mirrors `findMatchesByPrimaryKey`, querying `json_extract(properties, '$.dedupe_keys.linkedin_url_key')`.

5. **AC5 — Index for O(1) URL-key lookup.** A migration adds a partial index on `json_extract(properties, '$.dedupe_keys.linkedin_url_key')` for `type='Contact'` (mirroring `idx_entities_dedupe_primary_key` from `20251219000000-add-dedupe-key-index.ts`), so URL-match lookup is O(1).

6. **AC6 — Backfill migration populates existing contacts.** A new timestamped migration backfills the URL dedupe key for every existing `is_current=1` Contact that has a `linkedin_url` but no `dedupe_keys.linkedin_url_key`. It computes the key the same way `DedupeKeyService` does (normalize → hash) and merges it into `properties.dedupe_keys` without clobbering existing `email_keys`/`phone_keys`/`primary_key`/`generated_at`. Contacts without a `linkedin_url` are skipped. This is **key backfill only** — the full historical dedup _sweep_ (re-running matching to merge existing dupes) is explicitly Epic 52 / FR-AR46 and NOT in scope here.

7. **AC7 — Backfill is idempotent + batched.** Running the migration twice produces no change on the second run (already-populated contacts are skipped or overwritten with the identical value). It processes in batches (reuse the `DEFAULT_MIGRATION_BATCH_SIZE = 100` pattern) so a large DB doesn't load every row at once.

8. **AC8 — Schema + type surfaces updated.** `DedupeKeySet` (`src/services/kg/workflows/deduplication/interfaces.ts`), `ContactDedupePropertiesSchema` (`src/services/kg/schemas/DedupeKeySchemas.ts`), and `GenerateKeysInput` gain the `linkedin_url` input / `linkedin_url_key` output field. The Zod schema validates `linkedin_url_key` as an optional dedupe-key string (16-hex, same shape as `primary_key`).

9. **AC9 — `generateKeysFromEntity` reads the URL.** `DedupeKeyService.generateKeysFromEntity` extracts `props.linkedin_url` and passes it into `generateKeys`, which computes `linkedin_url_key`. Existing email/phone key generation is unchanged.

10. **AC10 — No behavior regression for URL-less contacts.** A contact with no `linkedin_url` (or a company/invalid URL) still gets a valid `DedupeKeySet` with `linkedin_url_key: ''`, and `findMatches` behaves exactly as before for it (email/phone keys only). No new false matches on empty-string keys — `findMatchesByLinkedinUrlKey('')` returns `[]` immediately, matching the existing `if (!primaryKey) return []` guard.

## Tasks / Subtasks

- [x] **Task 1 — Extend the dedupe key type/schema surface** (AC: 8)
  - [x] 1.1 `interfaces.ts`: added `linkedin_url_key: string;` to `DedupeKeySet` and `linkedinUrl?: string;` to `GenerateKeysInput`.
  - [x] 1.2 `DedupeKeySchemas.ts`: added `linkedin_url_key: OptionalDedupeKeySchema` to `ContactDedupePropertiesSchema`. `DedupeKeyTypeSchema` array enum left untouched. **Also (not in the spec but required):** the URL key surface has TWO more Zod mirrors in `deduplication/schemas.ts` — `DedupeKeySetSchema` (strict) and `GenerateKeysInputSchema` (strict) — both updated, plus `matchedKeyType` there.

- [x] **Task 2 — Compute the URL key in `DedupeKeyService`** (AC: 1, 2, 9, 10)
  - [x] 2.1 Imported `normalizeLinkedInUrlOrNull` + `generateDedupeKey`.
  - [x] 2.2 `generateKeys` sets `linkedin_url_key` via a small `generateLinkedinUrlKey(input.linkedinUrl)` helper (`null`/non-profile → `''`).
  - [x] 2.3 `generateKeysFromEntity` reads `props.linkedin_url` and passes it as `linkedinUrl`.
  - [x] 2.4 `''` URL key never matches — guarded in `findMatchesByLinkedinUrlKey` (Task 3).

- [x] **Task 3 — URL-key match lookup** (AC: 4, 10)
  - [x] 3.1 Added `findMatchesByLinkedinUrlKey(key, …)` with `if (!key) return []`. **Refactor:** consolidated it and `findMatchesByPrimaryKey` onto one `queryByScalarKey(jsonPath, key, …)` helper (removes the near-duplicate SQL; `jsonPath` is always a hardcoded constant, never user input).
  - [x] 3.2 `performMatchLookup` checks the URL key FIRST (before primary), `exact` / confidence 1.0 / `matchedKeyType: 'linkedin_url'`; primary→email→phone order preserved after. `matchedKeyType` union extended to `'linkedin_url'` in interfaces.ts, schemas.ts, and `buildMatchResult`.
  - [x] 3.3 `findMatchesByLinkedinUrlKey('')` → `[]` — unit-tested.

- [x] **Task 4 — Blocking key** (AC: 3)
  - [x] 4.1 Added `generateLinkedInUrlBlockingKeys(properties)` → `['linkedin_url_norm:<canonical>']` (or `[]`), wired first into the Contact branch of `generateBlockingKeys`.
  - [x] 4.2 Forwarded `linkedin_url` in `ContactDeduplicationStrategy`'s synthetic object at BOTH `generateBlockingKeys` call sites (the `buildNormalizedEntity` path AND the public `getBlockingKeys` — the spec named only one). Also added `linkedin_url_key` to the strategy's OWN inline `generateDedupeKeys` (required once the field became mandatory on `DedupeKeySet`; keeps both key-gen paths in agreement).

- [x] **Task 5 — Index migration** (AC: 5)
  - [x] 5.1 `20260709000000-add-linkedin-url-dedupe-key-index.ts` — partial index mirroring `idx_entities_dedupe_primary_key`. Round-trip (up creates / down drops / up idempotent) covered by an integration test.

- [x] **Task 6 — Backfill migration** (AC: 6, 7)
  - [x] 6.1 `20260709000100-backfill-linkedin-url-dedupe-keys.ts` (later timestamp). Self-contained (migrations can't import project modules — dev loader has no bundler), so normalize + hash are inlined; a migration test cross-checks the output against the SHARED functions to guard drift. Merges `linkedin_url_key` into `properties.dedupe_keys`, preserving all existing keys.
  - [x] 6.2 **Open Question 2 resolved:** skip contacts whose canonical key is empty (no/non-profile URL) — no empty key written (cheaper, cleanly idempotent). email/phone/primary/generated_at preserved exactly.
  - [x] 6.3 Idempotent (writes only when the value changes), batch of 100 via stable LIMIT/OFFSET, logs processed/updated/skipped.
  - [x] 6.4 No matching sweep, no merges — key population only.

- [x] **Task 7 — Tests** (AC: 1–10)
  - [x] 7.1 DedupeKeyService: URL key from canonical (raw variants collide), `''` for no/non-profile URL, `findMatchesByLinkedinUrlKey` matches + `[]` for `''`, `performMatchLookup` → `linkedin_url`/exact and falls through to primary when empty.
  - [x] 7.2 `blockingKeys.linkedin.test.ts`: profile URL emits one `linkedin_url_norm:…`; company/none emit nothing; integrated with email keys.
  - [x] 7.3 `backfill-linkedin-url-dedupe-keys.test.ts`: canonical backfill preserves other keys, raw variants collide, non-profile/no-URL skipped, idempotent (second run no-op, `updated_at` unchanged).
  - [x] 7.4 `DedupeKeySchemas.linkedin.test.ts`: accepts valid 16-hex / empty / omitted; rejects non-hex + wrong-length.

- [x] **Task 8 — Verify gate** (AC: all)
  - [x] 8.1 `npm run typecheck` (main + renderer) green; `npm run lint` green. `DedupeKeyService.ts` crossed the 500-line cap after the additions — resolved by consolidating the duplicate query AND adding the file to the config's existing elevated-`max-lines` override list (alongside sibling `ContactWorkflowService.ts` / dedup orchestration), not a new inline suppression.
  - [x] 8.2 Both migrations round-trip cleanly (index up/down + idempotency, backfill up + idempotency) via integration tests, in lieu of the live `migration:up` (which needs the encrypted app DB + keytar).
  - [x] 8.3 Dedupe unit + integration + migration suites green (DedupeKeyService 44, blocking 5, schema 5, migrations 7, dedup integration incl. lookup 16 — full sweep 500+ green).

## Dev Notes

### Hash length: reuse `generateDedupeKey` (16-hex), do NOT invent a full-length SHA-256

The epic AC says "a SHA-256 key". The existing dedupe substrate stores **SHA-256 truncated to 16 hex chars** for `primary_key`, `email_keys`, `phone_keys` (see `hashUtils.generateDedupeKey` and the `DedupeKeySet` doc: "Format: SHA-256 truncated to 16 hex characters"). Reuse `generateDedupeKey(canonical)` so the URL key is homogeneous with the others — same length, same validation (`ContactDedupePropertiesSchema` reuses `OptionalDedupeKeySchema`). A full 64-char hash would break `isValidDedupeKey`/`areValidDedupeKeys` and the schema. This is the intended reading of "SHA-256 key" in-context; note it in the PR so a reviewer expecting 64 chars isn't surprised.

### Match precedence: URL is the _strongest_ identity key

Per O-1, `linkedin_url` is "the strongest identity key you have." In `performMatchLookup`, check it first. Two people almost never share a LinkedIn profile URL, whereas email+phone composite (`primary_key`) requires BOTH to be present. Ordering URL before primary means a re-capture with the same URL matches even when the stored contact has no phone. Keep confidence `EXACT` (1.0).

### Current dedupe key flow (what you're extending — read before editing)

- `DedupeKeyService.generateKeys(input: GenerateKeysInput)` → builds `DedupeKeySet` via `hashUtils`. You add one field.
- `generateKeysFromEntity(entity)` → pulls `props.email`/`props.phone`/`props.emails`/`props.phones`. Add `props.linkedin_url`.
- `performMatchLookup` → primary → email → phone → none. Insert URL at the front.
- `generateAndSaveKeys` / `saveKeysToEntity` → merges `dedupe_keys` into `properties`. No change needed (it writes whatever `DedupeKeySet` contains) — but verify the merged object carries `linkedin_url_key`.
- `migrateExistingContacts` (in the SERVICE) already backfills email/phone keys for contacts missing `dedupe_keys.generated_at`. That path will now ALSO compute the URL key for any contact it processes going forward. The Task 6 **migration** is for contacts that ALREADY have `dedupe_keys` (so the service backfill skips them) but predate the URL key. Both paths must agree on the computation. Consider having the migration call the same normalize+hash to avoid drift.
- Blocking: `ContactDeduplicationStrategy.buildNormalizedEntity` (~line 385–420) calls `generateBlockingKeys({ properties: { email, phone, last_name } }, 'Contact')`. It only forwards three fields — you must add `linkedin_url` there or the new blocking generator never sees it.

### Migration discipline (MEMORY-sourced landmines)

- **Self-contained migrations.** Do NOT import `DedupeKeyService` or `normalizeUrl` into the migration file if that risks pulling service/runtime code into the migration runner — inline the normalize+hash logic, OR import only the pure `src/shared/linkedin/normalizeUrl` + `src/utils/hashUtils` functions (both are dependency-free). Prefer importing the two pure functions to avoid drift; confirm the migration runner can resolve them.
- **`ON CONFLICT`/UNIQUE:** not relevant here (JSON property update, not an upsert), but the index is a plain partial index — no UNIQUE constraint.
- **Fix-forward:** these are NEW migrations; never edit a shipped one (MEMORY: "Fix shipped migrations forward, not in place").
- **Backfill idempotency seal** (MEMORY: "Paginated backfill flips status BEFORE enqueue" / "backfill-idempotency-seal"): guard each row so a re-run is a no-op; don't reprocess rows already carrying the current key value.
- **Test-setup CREATE TABLE masks missing prod migrations** (MEMORY): ensure the migration test runs the actual migration, not a hand-built table.

### Naming conventions

- DB/JSON field is snake_case: `linkedin_url_key`, `linkedin_url_norm:` blocking-key prefix, `dedupe_keys.linkedin_url_key`.
- TS input field on `GenerateKeysInput` is camelCase: `linkedinUrl` (consistent with `primaryEmail`, `allPhones`).
- Match-key-type literal: `'linkedin_url'` (snake, matching `'email'`/`'phone'`/`'primary'` style already in the union).

### What this story does NOT do

- ❌ No import-path routing — 50.3 wires the URL match into `handleContactImport`.
- ❌ No historical dedup sweep / auto-merge of existing duplicates — Epic 52 / FR-AR46.
- ❌ No extension or UI change.
- ❌ No change to the email/phone key computation or thresholds.

### Project Structure Notes

Files to CREATE:

- `src/database/migrations/<ts>-add-linkedin-url-dedupe-key-index.ts`
- `src/database/migrations/<ts+>-backfill-linkedin-url-dedupe-keys.ts`
- Migration tests + dedupe/blocking unit tests under `tests/`.

Files to UPDATE:

- `src/services/kg/workflows/deduplication/DedupeKeyService.ts` — compute + match on `linkedin_url_key`.
- `src/services/kg/workflows/deduplication/interfaces.ts` — `DedupeKeySet.linkedin_url_key`, `GenerateKeysInput.linkedinUrl`, `matchedKeyType` union `'linkedin_url'`.
- `src/services/kg/schemas/DedupeKeySchemas.ts` — `ContactDedupePropertiesSchema.linkedin_url_key`.
- `src/utils/helpers/blockingKeys.ts` — `generateLinkedInUrlBlockingKeys` + wire into Contact branch.
- `src/services/kg/workflows/deduplication/ContactDeduplicationStrategy.ts` — forward `linkedin_url` to `generateBlockingKeys`.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-50-linkedin-capture-updates-not-duplicates.md` § "Story 50.2" (line ~304).
- Arch review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` § O-1 (line 81), § UU-10 (line 59) — "the strongest identity key you have — the LinkedIn profile URL — participates in none of it."
- Previous story artifact (consumed here): `_bmad-output/implementation-artifacts/50-1-canonical-linkedin-url-normalization.md` — provides `normalizeLinkedInUrl` / `normalizeLinkedInUrlOrNull` in `src/shared/linkedin/normalizeUrl.ts`.
- Index migration to mirror: `src/database/migrations/20251219000000-add-dedupe-key-index.ts`.
- Hash helper: `src/utils/hashUtils.ts` (`generateDedupeKey`, `generatePrimaryDedupeKey`, `isValidDedupeKey`).
- Dedupe key types: `src/services/kg/workflows/deduplication/interfaces.ts` (`DedupeKeySet` line 352, `GenerateKeysInput` line 412, `DedupeMatchResult`).
- Blocking helper: `src/utils/helpers/blockingKeys.ts` (`generateBlockingKeys` line 202).
- MEMORY.md → "Fix shipped migrations forward, not in place", "Paginated backfill flips status BEFORE enqueue", "Test-setup CREATE TABLE masks missing prod migrations", "ON CONFLICT(col) needs a UNIQUE constraint".

## Previous Story Intelligence (from Story 50.1)

- **The canonical primitive to call:** `normalizeLinkedInUrlOrNull(input: string): string | null` returns the canonical string (`linkedin.com/in/<slug>`) for profile URLs, `null` for company/school/post/invalid/empty. This is the _only_ function 50.2 should call for URL→key — do NOT re-implement normalization or fall back to the old `contactHelpers.normalizeLinkedInUrl` (that one returns the raw string for non-profiles, which would poison the hash).
- **The full discriminated union** `normalizeLinkedInUrl(input)` (`{ kind: 'profile' | 'non-profile' | 'invalid'; … }`) exists if you ever need the reason, but for key generation the `OrNull` wrapper is exactly right: `null` ⇒ `linkedin_url_key = ''`.
- **Canonical form is byte-stable and scheme-less** (`linkedin.com/in/jane-doe`) — hashing it directly is safe; do not add/strip anything before `generateDedupeKey`.
- **Legacy `contactHelpers.normalizeLinkedInUrl` was reconciled** to delegate to the shared function but keeps a `string`→`string` signature (returns raw for non-profiles). It is NOT interchangeable with `normalizeLinkedInUrlOrNull` for dedupe — always use the `OrNull` shared function here.
- **Location:** `src/shared/linkedin/normalizeUrl.ts` (EUPL-1.2, pure, no deps) — safe to import from both the service and a self-contained migration.

## Open Questions for Architect (resolve before merging the story PR)

1. **URL key vs. `primary_key` precedence.** Story assumes URL is checked BEFORE `primary_key` in `performMatchLookup`. Confirm — the alternative (primary first) means a re-capture without a stored phone might not match. Recommendation: URL first.
2. **Backfill of `''` keys.** For contacts with no/invalid URL, should the migration write `linkedin_url_key: ''` (uniform shape) or leave the field absent? Absent is cheaper; `''` is more uniform for the index predicate. Pick one; the index `WHERE … IS NOT NULL` predicate works either way.
3. **Service backfill vs. migration overlap.** `DedupeKeyService.migrateExistingContacts` skips contacts that already have `dedupe_keys.generated_at`. Those need the Task 6 migration to get a URL key. Confirm the two backfill paths compute identically (both call the shared normalize + `generateDedupeKey`).

## Dev Agent Record

### Agent Model Used

claude-opus-4-8 (1M context) — BMAD dev-story workflow

### Debug Log References

- Full sweep green: typecheck (main + renderer) exit 0; lint exit 0; dedup unit + integration + migration suites all pass (DedupeKeyService 44, blocking 5, schema 5, backfill migration 5, index migration 2, dedup integration incl. lookup 16).
- The URL-key type surface had FIVE mirrors, not the two the spec named: `DedupeKeySet` (interface) + `ContactDedupePropertiesSchema` + `DedupeKeySetSchema` (strict) + `GenerateKeysInputSchema` (strict) + `matchedKeyType` (interface AND `schemas.ts` Zod enum). A `.strict()` Zod object silently rejects the new field until updated, so all five were required for the field to round-trip.
- Making `linkedin_url_key` a **required** field on `DedupeKeySet` forced the strategy's own inline `generateDedupeKeys` to set it too (typecheck caught it) — which is the correct outcome (both key-gen paths now agree). Test fixtures that construct `DedupeKeySet` literals also needed `linkedin_url_key: ''` (tests aren't in the tsconfig include so the CLI typecheck ignored them, but they're fixed for IDE/`vitest --typecheck` correctness).

### Completion Notes List

**Match precedence (Open Question 1):** URL key is checked FIRST in `performMatchLookup` — it's the strongest single identity signal (two people almost never share a profile URL), so a re-capture matches even when the stored contact lacks a phone. Confidence stays `EXACT` (1.0). Primary→email→phone order preserved after it.

**Hash length:** reused `generateDedupeKey` → SHA-256 **truncated to 16 hex**, homogeneous with `primary_key`/`email_keys` (a full 64-char hash would fail `DedupeKeySchema`/`isValidDedupeKey`). "SHA-256 key" in the epic AC means the existing 16-hex substrate.

**Canonical, never raw (the load-bearing property):** every hash is over `normalizeLinkedInUrlOrNull(url)` (Story 50.1), so `.../in/Jane-Doe/?utm=x` and `linkedin.com/in/jane-doe` produce the identical key. `null` (non-profile/invalid) → `linkedin_url_key = ''`, never a false key.

**Migration self-containment:** the dev migration loader uses bundler-less dynamic `import(file://)`, so migrations cannot import project modules (confirmed: no existing migration does). The normalize + hash logic is inlined in the backfill; the migration test cross-checks its output against the SHARED `normalizeLinkedInUrlOrNull` + `generateDedupeKey` to catch drift.

**Backfill scope (Open Question 2):** skip contacts whose canonical key is empty (no URL / company / school / post) — no empty key written; only valid profile URLs get `linkedin_url_key`. Idempotent (writes only on value change), batch of 100. This is key population ONLY — the historical dedup _sweep_ is Epic 52 / FR-AR46.

**Two backfill paths agree (Open Question 3):** `DedupeKeyService.migrateExistingContacts` (service) skips contacts that already have `generated_at`; the Task 6 migration handles exactly those pre-50.2 contacts. Both compute the key via canonical-normalize + `generateDedupeKey` — the service through the shared functions, the migration through the inlined mirror (test-guarded).

**max-lines:** `DedupeKeyService.ts` exceeded the 500-line cap after the additions. Consolidated the duplicate scalar-key query (`queryByScalarKey`), then added the file to the config's existing elevated-`max-lines` override list beside its sibling `ContactWorkflowService.ts` and the dedup orchestration dir — the codebase's established mechanism for large workflow services (not a new inline `eslint-disable`). A future refactor could extract the migration subsystem to shrink it further.

**Scope honored:** no import-path routing (50.3), no historical sweep/auto-merge (Epic 52), no extension/UI change, no change to email/phone key computation or thresholds.

### File List

Created:

- `src/database/migrations/20260709000000-add-linkedin-url-dedupe-key-index.ts` — partial index on `linkedin_url_key`.
- `src/database/migrations/20260709000100-backfill-linkedin-url-dedupe-keys.ts` — idempotent, batched, self-contained backfill.
- `tests/unit/utils/helpers/blockingKeys.linkedin.test.ts`
- `tests/unit/services/kg/schemas/DedupeKeySchemas.linkedin.test.ts`
- `tests/integration/migrations/backfill-linkedin-url-dedupe-keys.test.ts`
- `tests/integration/migrations/add-linkedin-url-dedupe-key-index.test.ts`

Modified:

- `src/services/kg/workflows/deduplication/DedupeKeyService.ts` — URL-key generation, `findMatchesByLinkedinUrlKey`, `queryByScalarKey` consolidation, URL-first match precedence.
- `src/services/kg/workflows/deduplication/interfaces.ts` — `DedupeKeySet.linkedin_url_key`, `GenerateKeysInput.linkedinUrl`, `matchedKeyType` `'linkedin_url'`.
- `src/services/kg/workflows/deduplication/schemas.ts` — `DedupeKeySetSchema`, `GenerateKeysInputSchema`, `DedupeMatchResultSchema.matchedKeyType`.
- `src/services/kg/schemas/DedupeKeySchemas.ts` — `ContactDedupePropertiesSchema.linkedin_url_key`.
- `src/services/kg/workflows/deduplication/ContactDeduplicationStrategy.ts` — URL key in inline `generateDedupeKeys`; `linkedin_url` forwarded to both blocking-key call sites.
- `src/utils/helpers/blockingKeys.ts` — `generateLinkedInUrlBlockingKeys` + Contact-branch wiring.
- `eslint.config.js` — added `DedupeKeyService.ts` to the existing elevated-`max-lines` override list.
- `tests/unit/services/kg/workflows/deduplication/DedupeKeyService.test.ts` — URL-key tests + fixture `linkedin_url_key` fields.

### Change Log

| Date       | Change                                                                                                                                                                                                                                              |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-07-06 | Story 50.2 implemented: `linkedin_url_key` dedupe hash (canonical-URL SHA-256, URL-first match precedence) + `linkedin_url_norm` blocking key + index & idempotent backfill migrations. typecheck + lint green; dedup/migration suites green.       |
| 2026-07-11 | Rescue run (bmad-dev-auto): PR #595 had phantom-merged into already-merged base — content never reached dev. Merged origin/dev (fd7228be), migrations re-timestamped 20260709\*, all 10 ACs re-verified, adversarial review → 5 patches (a79d3429). |

## Review Triage Log

### 2026-07-11 — Review pass (bmad-dev-auto rescue run)

- intent_gap: 0
- bad_spec: 0
- patch: 5: (high 0, medium 1, low 4)
- defer: 2: (high 0, medium 0, low 2)
- reject: 9
- addressed_findings:
  - `[medium]` `[patch]` ContactUpdateWorkflow never regenerated dedupe keys on linkedin_url edit — trigger extended (emails/phones/linkedin_url), unit test added
  - `[low]` `[patch]` queryByScalarKey jsonPath narrowed to literal-union type (SQL-fragility removed by construction)
  - `[low]` `[patch]` partial index WHERE now includes is_current = 1 (query has the literal predicate; index stays usable)
  - `[low]` `[patch]` backfill guards array-typed dedupe_keys before spread (+ test)
  - `[low]` `[patch]` tautological updated_at idempotency assertion replaced with UPDATE-execution count

## Auto Run Result

Status: done (implemented + reviewed; awaiting human PR review)

- **Summary:** Rescued the stranded 50.2 implementation. Merged origin/dev in (one date-line conflict), verified all ACs post-merge, applied 5 review patches.
- **Verification:** npm run typecheck PASS; npm run lint PASS (--max-warnings=0); 585/585 dedup-domain tests post-merge; 12/12 affected tests post-patch.
- **Residual risks:** pre-existing dev-side lint-staged --fix crash (custom rule, ipcHandlerFactory.ts) — unrelated; IDE-only BetterSqlite3-vs-MultipleCiphers type reports not reproduced by npm run typecheck.
- **Follow-up review recommended:** false (patches localized and individually tested; PR review is the next gate)
