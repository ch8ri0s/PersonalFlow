---
title: 'Story 90.4: Find a contact by phone, whatever the formatting'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: '6f70305577050b3247081dfa564fe4b7df45be6e'
route: 'dispatch'
review_loop_iteration: 0
story_key: '90-4-find-a-contact-by-phone-whatever-the-formatting'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-90-context.md'
final_revision: 'b5ac9e2cfcf3832141df6c6c54293722814bbae6'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The contacts search box and the command palette run FTS over entity `name`/`properties`. Phones live on separate `Phone` entities (`has_phone`, E.164 in `properties.number`), so typing a number, in any format, finds nobody (FR-L13, A-12).

**Approach:** A deterministic phone matcher in the main process: a pure query parser builds digit needles, a repository scans current contact phones, and a `ContactLookupService` puts that phone leg together with the existing text leg behind one `kg:search:contacts` channel. `useContactTextSearch` switches to that channel, which covers the table, the palette and the graph overlay. No model is involved.

## Boundaries & Constraints

**Always:**

- The input is capped (Zod `max(256)`; the parser looks at the first 64 chars) before any regex runs. Every regex is linear: no nested quantifiers, bounded repeats.
- Phone matching runs only when the query has ≥4 digits. A match means a needle (≥4 digits) is a substring of the stored digits, so a partial or full number in any format matches.
- Needles are the union of: raw digits with a leading `+`/`00` stripped; raw digits with one trunk `0` stripped; and the E.164 digits plus `nationalNumber` from parsing the query with each distinct stored country and the system country. Never trust only the parsed form.
- Extensions (`x123`, `ext. 4`, `#12`, `;ext=5`) are stripped from the query and from stored numbers. Stored digits are the `number` with the extension stripped. Unparsed rows match on their raw digits.
- Only current, non-deleted Contacts and current Phones through current `has_phone` relations are read. JSON reads are guarded with `json_valid`.
- Mixed query (`Al 1234`): the text leg gets the non-phone tokens and the phone leg gets the phone run. The results are the union: contacts matched by both first, then text results in FTS order, then phone-only matches. Capped at `limit`.
- The text leg is today's `fullTextSearch`. It is the slot Story 90.3's deterministic name/email matcher replaces.

**Never:**

- Change `findByPhone` / `kg:search:byPhone`. Apple sync, `RelationshipInferenceService` and `contactQueryHandlers` use it as an identity match, and containment matching there would cause false merges.
- Add a migration. A B-tree digits index cannot serve substring matching, so AD-17's "if needed" does not apply. The perf test proves the scan is fast enough.
- Touch `src/utils/normalizationUtils.ts` or `src/renderer/src/ipc/transforms.ts` (Stryker allowlist), or `VCardImportService` (PR #1146 is still open).
- Make an AI call, or build Story 90.3's name/email matching or Story 90.6's tool parity.

## I/O & Edge-Case Matrix

| Scenario                      | Input / State                                                             | Expected                                                       |
| ----------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------- |
| CH national vs E.164          | stored `+41791234567`; query `079 123 45 67`, system country FR           | match (trunk-stripped needle)                                  |
| E.164 query, any punctuation  | `+41 (79) 123-45-67`, `0041791234567`                                     | match                                                          |
| National form, stored country | stored `+41791234567` (country CH); query `0791234567`, system country US | match                                                          |
| US                            | stored `+15551234567`; query `(555) 123-4567`                             | match                                                          |
| Partial                       | `4567` / `123 45`                                                         | every contact whose number contains it                         |
| Too short                     | `123`                                                                     | no phone leg; text leg only                                    |
| Extension                     | `079 123 45 67 x123`, `ext. 4`                                            | extension ignored                                              |
| Unparsed stored               | stored raw `12-34-5678`                                                   | `345678` matches                                               |
| Mixed                         | `Al 1234`                                                                 | name hits on `Al` ∪ phone hits on `1234`                       |
| Soft-deleted                  | contact `is_current=0` or `deleted_at` set                                | excluded                                                       |
| Over-length                   | 257-char query                                                            | rejected at the Zod boundary; the parser alone truncates to 64 |

</frozen-after-approval>

## Code Map

- `src/services/kg/contacts/phoneNumberUtils.ts` -- reuse `normalizePhoneToE164`, `getSystemDefaultCountry`. The parser lives next to it as `phoneQuery.ts`.
- `src/services/kg/search/FullTextSearchService.ts` -- text leg (`fullTextSearch(query, types, limit, agent_scope)`). Not modified.
- `src/services/kg/search/helpers/RowTransformers.ts` -- `rowToEntity` for result rows.
- `src/repositories/CrmSummaryRepository.ts` (+ its unit test) -- pattern for a read-only `BaseRepository` with throwing CRUD stubs, `json_valid` guards and `agent_scope`. Register in `RepositoryManager.ts` and `index.ts`.
- `src/types/kg/agentReadScope.ts` -- `agentScopedEntitySql`. `src/types/kg/hiddenKinds.ts` -- `visibleEntityTypeSql`.
- `src/services/kg/SearchServiceFacade.ts`, `SearchService.types.ts` -- where the new methods are exposed.
- `src/electron/handlers/migrated/searchHandlers.ts`, `src/electron/validation/searchSchemas.ts` -- register `kg:search:contacts` (the `kg:search:` prefix is already allowlisted).
- `src/renderer/src/ipc/operations/contactOperations.ts` (`SearchOperations`) -- the proxy client derives the channel from the method name.
- `src/renderer/src/hooks/domain/useContactTextSearch.ts` -- swap `fullText` for `contacts`, keeping the stale-response guard.
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` -- add the channel.

## Tasks & Acceptance

**Execution:**

- [x] `src/services/kg/contacts/phoneQuery.ts` -- `splitPhoneExtension`, `parseContactQuery(text) → { phone: PhoneQuery|null, text }`, `buildPhoneNeedles(phone, countries)`, `storedPhoneDigits(number)`, `phoneMatches(needles, digits)` -- a pure, reusable matcher (91.5 extracts "who has 079…" with it).
- [x] `src/repositories/ContactPhoneRepository.ts` -- `listContactPhones(agent_scope?)` → `{contact_id, number, country}[]` from `has_phone` Phones; `findContactsByIds(ids)` → current Contact rows -- the DB read path.
- [x] `src/services/kg/search/ContactLookupService.ts` -- `findContactsByPhone(query, {limit, default_country?, agent_scope?})` and `searchContacts(query, {entity_types, limit, agent_scope?})` (union rule) -- reusable service API.
- [x] Facade + types, schema, handler, typed client, snapshot, hook -- the tracer bullet from UI to SQLite.
- [x] Unit tests: parser/needles (the whole matrix, country pinned), repository on `:memory:` SQLite, service, handler, hook. Integration test in `tests/integration/kg/` (node-db): 10,000 contacts including unparsed and extension numbers, each phone lookup <1 s through the service.

**Acceptance Criteria:**

- Given no model, when a phone is typed in the contacts box or the palette, then the matching contacts are listed with no AI call.
- Given 10,000 contacts, when the phone lookups run, then each returns in under 1 s.

## Design Notes

PR #1146 (90.1) is not merged yet. Its private `phoneKey` dedup key uses the same shared `normalizePhoneToE164`. This story exports `splitPhoneExtension` so `phoneKey` can adopt it later (a DW entry), so there is no second normaliser.

## Verification

**Commands:**

- `npm run typecheck && npm run lint` -- clean
- `npx vitest run tests/unit/services/kg/contacts tests/unit/repositories/ContactPhoneRepository.test.ts tests/unit/hooks/useContactTextSearch.test.ts tests/unit/handlers/searchHandlers.test.ts` -- pass
- `npx vitest run --project node-db tests/integration/kg/ContactLookupService.phone.test.ts` -- pass, perf under 1 s
- `npm run validate:ipc` -- pass

## Implementation Notes

- `nationalNumber` is not on `NormalizedPhone`; `buildPhoneNeedles` derives it from the `normalizePhoneToE164` result (E.164 digits minus `getCountryCallingCode(country)`), so there is still one parser. Stored countries are checked with `isSupportedCountry` before use.
- The phone run is the run of phone characters with the most digits in the first 64 chars; an extension directly after it is dropped from both legs.
- `ContactPhoneRepository.listContactPhones` falls back to `Phone.name` for the number and to `country_code` for the country (legacy rows), and scopes only the contact (never the Phone) under `agent_scope`.
- `ContactLookupService` calls `FullTextSearchService` directly (the facade's `fullTextSearch` drops `limit`/`agent_scope`). The "both legs" set uses the uncapped phone matches; only phone-only fill is capped.
- Facade methods `findContactsByPhone` / `searchContacts` wrap the service in `safeExecute`; option types live in `SearchService.types` (`ContactPhoneSearchOptions`, `ContactSearchOptions`).
- DW-390 logged for `phoneKey` to adopt `splitPhoneExtension` after PR #1146.
- Perf (node-db, 10,000 contacts): each lookup ~30–70 ms.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-12-08): blind-hunter, edge-case-hunter, verification-gap.

| #   | Finding                                                                                                                | Verdict               | Evidence / route                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Digits-only query skips the text leg (postcodes, years, company numbers lost vs the old `fullText`) — all three layers | medium                | `parsed.text` was `''`, so FTS never ran. Patched: the text leg gets the whole query unless a phone leg runs and text remains.      |
| 2   | `entity_types` without Contact plus a phone run drops the digits from both legs                                        | medium                | Same root cause as #1, fixed by the same patch. The unit test now expects `'Acme 1234'`.                                            |
| 3   | A number stored as a JSON number makes `.slice` throw and kills the search                                             | low                   | `json_extract` returns an integer. Patched with `CAST(... AS TEXT)` plus a repository test.                                         |
| 4   | Stale "Backend returns Entity[]" comment in the hook                                                                   | low                   | Patched with a comment fix.                                                                                                         |
| 5   | The palette's 0-result semantic fallback calls a model for an unmatched number                                         | medium (pre-existing) | `useCommandPaletteLogic` was not changed by this diff, and the behaviour belongs to Story 90.5. Deferred.                           |
| 6   | Dates and years read as phone runs                                                                                     | false                 | Spec AC: 4+ digits run a phone match, and mixed queries run both legs. After #1 the text leg still sees the full digits-only query. |
| 7   | Phone-only hits have no highlight or match reason                                                                      | low                   | Rejected: not required by the ACs, and the fix adds new fields.                                                                     |
| 8   | No "more results" hint                                                                                                 | false                 | That requirement belongs to Story 90.3's AC, not 90.4's.                                                                            |
| 9   | Perf with many countries or with `agent_scope`                                                                         | false                 | At most about 245 regions, and a parse takes microseconds. The in-app path passes no scope.                                         |
| 10  | `getContactPhoneRepository` has no caller                                                                              | false                 | `src/repositories/CLAUDE.md` requires registering new repositories in RepositoryManager. Same as `CrmSummaryRepository`.            |
| 11  | `default_country` not exposed on `searchContacts`; query parsed twice                                                  | low                   | Rejected: `default_country` serves service callers such as 91.5, and the second parse costs microseconds.                           |
| 12  | `ContactSearchHit.entity.name` typed non-null                                                                          | low                   | Rejected: contact rows carry names, and widening the type ripples into the hook types.                                              |
| 13  | Tracker `in-progress` vs spec `in-review`                                                                              | false                 | The workflow syncs the tracker at step 5.                                                                                           |
| 14  | No palette or overlay test proving phone queries reach `kg:search:contacts`                                            | low                   | Rejected: the hook test covers the channel switch, and the palette and overlay consume the hook unchanged.                          |
| 15  | `rowToEntity` throws on malformed contact JSON                                                                         | low                   | Rejected: this `RowTransformers` path is shared with FTS and predates this change. Writers always `JSON.stringify`.                 |
| 16  | `tel:+41…` glued token gives no phone leg                                                                              | low                   | Rejected: rare input, and the fix adds parser branches.                                                                             |
| 17  | Phone run cut at the 64-char window                                                                                    | low                   | Rejected: needs a query over 64 chars with the number at the end.                                                                   |
| 18  | Both-leg match ranked beyond `limit` in FTS is dropped                                                                 | low                   | Rejected: only happens when the text part has more than `limit` hits, and the user refines. The frozen order rule stands.           |
