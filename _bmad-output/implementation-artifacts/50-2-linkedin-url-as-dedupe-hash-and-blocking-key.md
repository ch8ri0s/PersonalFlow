# Story 50.2: linkedin_url as Dedupe Hash + Blocking Key

Status: ready-for-dev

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

- [ ] **Task 1 — Extend the dedupe key type/schema surface** (AC: 8)
  - [ ] 1.1 `src/services/kg/workflows/deduplication/interfaces.ts`: add `linkedin_url_key: string;` to `DedupeKeySet` (doc: "SHA-256 (16 hex) of the Story 50.1 canonical LinkedIn URL; '' when no profile URL") and `linkedinUrl?: string;` to `GenerateKeysInput`.
  - [ ] 1.2 `src/services/kg/schemas/DedupeKeySchemas.ts`: add `linkedin_url_key: OptionalDedupeKeySchema` to `ContactDedupePropertiesSchema`. Leave `DedupeKeyTypeSchema` (`['email_keys','phone_keys']`) alone — the URL key is a scalar like `primary_key`, not an array-type, so it must NOT be added to the array-key enum.

- [ ] **Task 2 — Compute the URL key in `DedupeKeyService`** (AC: 1, 2, 9, 10)
  - [ ] 2.1 `src/services/kg/workflows/deduplication/DedupeKeyService.ts`: import `normalizeLinkedInUrlOrNull` from `../../../../shared/linkedin/normalizeUrl` and `generateDedupeKey` from `hashUtils` (already imported: `generatePrimaryDedupeKey`, `generateDedupeKeys` — add `generateDedupeKey`).
  - [ ] 2.2 In `generateKeys`, after building `email_keys`/`phone_keys`, compute `const canonical = input.linkedinUrl ? normalizeLinkedInUrlOrNull(input.linkedinUrl) : null; const linkedin_url_key = canonical ? generateDedupeKey(canonical) : '';` and add it to the returned `DedupeKeySet`.
  - [ ] 2.3 In `generateKeysFromEntity`, read `const linkedinUrl = props.linkedin_url ?? '';` and pass `linkedinUrl` into the `generateKeys({...})` call.
  - [ ] 2.4 Confirm `''` URL key never becomes a match target (AC10) — see Task 3 guard.

- [ ] **Task 3 — URL-key match lookup** (AC: 4, 10)
  - [ ] 3.1 Add `findMatchesByLinkedinUrlKey(key: string, excludeEntityId?, limit = DEFAULT_MATCH_LIMIT): string[]` mirroring `findMatchesByPrimaryKey` — `if (!key) return [];` then a `queryByLinkedinUrlKey` that selects `json_extract(properties, '$.dedupe_keys.linkedin_url_key') = ?`. (Reuse the exact SQL shape of `queryByPrimaryKey`.)
  - [ ] 3.2 In `performMatchLookup`, check the URL key FIRST (before `primary_key`): if `keys.linkedin_url_key` and `findMatchesByLinkedinUrlKey(...)` returns matches, `buildMatchResult('exact', matches, <matchedKeyType>, MATCH_CONFIDENCE.EXACT)`. Extend the `matchedKeyType` union in `DedupeMatchResult`/`buildMatchResult` to include `'linkedin_url'` (interfaces.ts). Keep primary/email/phone fallback order intact after it.
  - [ ] 3.3 `findMatchesByLinkedinUrlKey('')` returns `[]` (empty guard) — add a unit test.

- [ ] **Task 4 — Blocking key** (AC: 3)
  - [ ] 4.1 `src/utils/helpers/blockingKeys.ts`: add `generateLinkedInUrlBlockingKeys(properties): string[]` that reads `properties.linkedin_url`, runs `normalizeLinkedInUrlOrNull`, and returns `[`linkedin_url_norm:${canonical}`]` when non-null, else `[]`. Wire it into the `type === 'Contact'` branch of `generateBlockingKeys` alongside the email/phone/last-name generators.
  - [ ] 4.2 `ContactDeduplicationStrategy.ts` calls `generateBlockingKeys` with a synthetic `{ properties: { email, phone, last_name } }` object at line ~394 — add `linkedin_url: properties.linkedin_url` to that synthetic object so the strategy actually emits the URL blocking key (otherwise the new key is generated in the helper but never fed by the strategy). Verify against the real call site before editing.

- [ ] **Task 5 — Index migration** (AC: 5)
  - [ ] 5.1 `npm run migration:create add-linkedin-url-dedupe-key-index` (or hand-author a timestamped file after the latest `20260609…`). Mirror `20251219000000-add-dedupe-key-index.ts`: `CREATE INDEX IF NOT EXISTS idx_entities_dedupe_linkedin_url_key ON entities((json_extract(properties, '$.dedupe_keys.linkedin_url_key'))) WHERE type = 'Contact' AND json_extract(properties, '$.dedupe_keys.linkedin_url_key') IS NOT NULL;` with a `down` that drops it. Uses `better-sqlite3-multiple-ciphers` `db.exec` (see the reference migration's `Database.Database` param type).

- [ ] **Task 6 — Backfill migration** (AC: 6, 7)
  - [ ] 6.1 A SEPARATE timestamped migration (later timestamp than the index migration so the index exists first). It selects `id, properties` for `type='Contact' AND is_current=1` in batches, and for each row: parse `properties`, read `linkedin_url`, compute the key (normalize → `generateDedupeKey`; inline the same hashing so the migration has no service dependency — migrations must be self-contained), and if `properties.dedupe_keys.linkedin_url_key` is absent/stale, write `properties.dedupe_keys = { ...existing, linkedin_url_key }` via `UPDATE entities SET properties = ? WHERE id = ?`.
  - [ ] 6.2 Skip contacts with no `linkedin_url` or a non-profile URL (key would be `''` — do not overwrite existing dedupe_keys with an empty scalar unless the field is simply missing; write `''` only to fill the field for consistency, or skip — pick one and note it). Preserve `email_keys`, `phone_keys`, `primary_key`, `generated_at` exactly.
  - [ ] 6.3 Idempotent: a second run finds `linkedin_url_key` already present and recomputes to the identical value (or skips). Batch of 100. Log processed/skipped counts.
  - [ ] 6.4 Do NOT trigger a matching sweep, do NOT merge any contacts — key population only (Epic 52 owns the sweep).

- [ ] **Task 7 — Tests** (AC: 1–10)
  - [ ] 7.1 `DedupeKeyService` unit tests: URL key computed from canonical form (raw variants collide); `''` when no/invalid URL; `findMatchesByLinkedinUrlKey` returns matches for a stored key, `[]` for `''`; `performMatchLookup` returns `matchedKeyType: 'linkedin_url'` + `exact` when a URL key matches, and still falls through to email/phone when no URL key.
  - [ ] 7.2 `blockingKeys` unit test: Contact with a raw URL emits exactly one `linkedin_url_norm:linkedin.com/in/<slug>`; Contact with a company URL or no URL emits none.
  - [ ] 7.3 Migration test: seed contacts with raw URLs + existing email/phone dedupe_keys, run backfill, assert `linkedin_url_key` populated from canonical form and other keys untouched; run twice, assert idempotent. Follow the repo's migration-test harness pattern.
  - [ ] 7.4 `DedupeKeySchemas` test: `ContactDedupePropertiesSchema` accepts a set with `linkedin_url_key`, rejects a non-hex value the same way `primary_key` is validated.

- [ ] **Task 8 — Verify gate** (AC: all)
  - [ ] 8.1 `npm run typecheck && npm run lint`.
  - [ ] 8.2 `npm run migration:up` then `npm run migration:down` round-trips cleanly for both new migrations.
  - [ ] 8.3 Dedupe unit + migration tests green.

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

- Epic: `_bmad-output/planning-artifacts/epics.md` § "Story 50.2" (line ~304).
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

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
