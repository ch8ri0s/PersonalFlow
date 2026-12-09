---
title: 'Story 90.3: Find a contact by name or email with no model'
type: 'feature'
created: '2026-12-09'
status: 'in-review'
baseline_commit: 'ca865d3997be41f1f358219ad5425c263cd260e2'
route: 'dispatch'
review_loop_iteration: 0
story_key: '90-3-find-a-contact-by-name-or-email-with-no-model'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-90-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-90-4-find-a-contact-by-phone-whatever-the-formatting.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `kg:search:contacts` (Story 90.4) has a text leg (FTS over Contact/Company `name`/`properties`) and a phone leg. Emails mostly live on separate `Email` entities (`has_email`, `properties.address`), which the `['Contact','Company']` type filter drops, so a full or partial address finds nobody. A broad query is silently cut at the cap with no "more results" hint, and nothing reruns the no-model lookups as a release gate (NFR-CF3).

A probe on real SQLite (10,000 contacts) showed that names already work: FTS5 `unicode61` folds accents and case (`zoe`/`ZOE` → `Zoé`, `bjorn angstrom` → `Björn Ångström`), and an empty or blank query returns `[]`. Name matching therefore stays on FTS.

**Approach:** Add a deterministic **email leg** to `ContactLookupService.searchContacts`, built like the phone leg: a pure fold/match module, a read-only repository listing current contact addresses, and an in-memory substring match. The renderer hook asks for `limit + 1` rows, shows `limit` of them and exposes `hasMore`. The contacts page and the palette show a translated "more results" hint. One node-db file holds the SM-L3 gate (name, email, phone, 10,000 contacts, each lookup < 1 s, no model).

## Boundaries & Constraints

**Always:**

- Fold = Unicode NFD, strip `\p{M}`, lowercase. An address matches when its fold contains the folded query token. The fold module is pure and exported, so Story 90.6 can reuse it.
- The email leg runs only when the text query (after the phone run is removed, as in 90.4) is a single whitespace-free token that either contains `@` or is at least 3 characters long. The token is capped at 254 characters (RFC 5321).
- Addresses come from current, non-deleted Email entities linked by current `has_email` relations from current, non-deleted Contacts (`address`, falling back to `Email.name`), plus the contact's own `properties.email`. Every JSON read is guarded with `json_valid`. With an `agent_scope`, both the contact and the Email entity must be in scope.
- The email leg extends the text leg: text = FTS hits (in rank order), then contacts matched only by email (by name, then id). The 90.4 phone union rule then applies unchanged (both first, then text, then phone-only), capped at `limit`. The email leg only runs when `entity_types` is empty or includes `Contact`.
- Starting cap: 50 in the box and 10 in the palette (the existing hook limits). `hasMore` = the backend returned more than `limit` rows. Hint strings go in `en` and `fr` through `useTranslation()`.

**Never:**

- Change the `kg:search:contacts` schema or its response shape, or `NLQueryExecutor` (Story 91.5 consumes it).
- Add a migration or index.
- Reorder or remove the palette's groups or its zero-hit semantic fallback (Story 90.5 owns them).
- Touch `normalizationUtils.ts` or `ipc/transforms.ts`, or the MCP `find-contacts` tool (Story 90.6).
- Make an AI call.

## I/O & Edge-Case Matrix

| Scenario                        | Input / State                                                     | Expected                                      |
| ------------------------------- | ----------------------------------------------------------------- | --------------------------------------------- |
| Full address                    | `zoe.lefevre@example.org` on an Email entity                      | that contact                                  |
| Partial address                 | `lefevre@exa`                                                     | that contact                                  |
| Property-only address, any case | `prop.only@legacy-mail.com` vs stored `Prop.Only@Legacy-Mail.com` | match                                         |
| Broad                           | `@gmail.com` on 10,000 contacts                                   | capped at `limit`, < 1 s, `hasMore` in the UI |
| Accent/case name                | `zoe`                                                             | `Zoé …` (via FTS)                             |
| Short token                     | `al`                                                              | FTS only, no email leg                        |
| Multi-token                     | `zoe lef`                                                         | FTS only                                      |
| Soft-deleted                    | contact `is_current=0`, or Email/relation not current             | excluded                                      |
| Empty / blank                   | `''`, `'   '`                                                     | `[]`                                          |

</frozen-after-approval>

## Code Map

The 90.4 spec's Code Map still holds. Additions:

- `src/services/kg/contacts/emailQuery.ts` (new): `foldSearchText`, `emailQueryToken(text)`, `emailMatches(token, address)`. Pure.
- `src/repositories/ContactEmailRepository.ts` (new): `listContactEmails(agent_scope?)` → `{contact_id, contact_name, address}[]`. Pattern: `ContactPhoneRepository`. Register it in `RepositoryManager.ts` and `index.ts`.
- `src/services/kg/search/ContactLookupService.ts`: an `emails` dep, the email leg folded into the text leg.
- `src/services/kg/SearchServiceFacade.ts:141`: wire the `emails` dep.
- `src/renderer/src/hooks/domain/useContactTextSearch.ts`: `limit + 1`, `hasMore`. Accent-folded highlight (index-preserving, char-wise fold).
- `src/renderer/src/pages/contacts/index.tsx` + `useContactsLogic.ts`: the hint above the table while a search is active.
- `src/renderer/src/components/CommandPalette/{useCommandPaletteLogic.ts,CommandPalette.tsx}`: the hint after the contacts group.
- `src/renderer/src/i18n/locales/{en,fr}/*.json`, `tests/setup/vitest.setup.ts` mock.

## Tasks & Acceptance

**Execution:**

- [x] `emailQuery.ts` + unit tests -- the pure matcher.
- [x] `ContactEmailRepository.ts` + unit test on `:memory:` SQLite + RepositoryManager registration -- the DB read path.
- [x] `ContactLookupService.ts` + facade wiring + unit tests -- the email leg in the union.
- [x] Hook `hasMore` + highlight fold + hook tests -- the cap signal.
- [x] Contacts page and palette hint + i18n (en/fr, plural) + component tests, including a test that a query with deterministic hits never calls `semantic` or `nlQuery`.
- [x] `tests/integration/kg/ContactLookupService.release-gate.test.ts` + `test:release-gate` script -- SM-L3 / NFR-CF1.

**Acceptance Criteria:**

- Given no model, when a name, a full address or part of one is typed in the box or the palette, then the matching contacts are listed with no AI call.
- Given 10,000 contacts, when the gate runs, then every name, email and phone lookup returns in < 1 s and passes.
- Given a query that matches more contacts than the cap, then the cap applies and a "more results" hint is shown.

## Implementation Notes

- Implemented directly from the spec (no separate implementation subagent).
- `ContactLookupService.searchContacts` now orders by id first, then materialises: FTS hit objects are kept as they are, and only the email-only and phone-only ids shown are loaded (one `findContactsByIds` call). Email matches never load more than `limit` rows, even for `@gmail.com` on 10,000 contacts.
- `ContactEmailRepository.listContactEmails` is a `UNION ALL` of linked Email entities and the contact's `properties.email`. The matcher keeps the first address per contact.
- The hook asks for `min(limit + 1, 100)` rows (the channel's Zod max is 100), so the channel schema, the IPC snapshot and `NLQueryExecutor` are unchanged.
- Highlighting uses an index-preserving per-character fold (`foldForHighlight`), so `zoe` marks `Zoé`. Email-entity hits are not highlighted: the row has no address field to mark.
- `SearchMoreResultsHint` (`components/shared/`) is a `role="status"` paragraph, used under the contacts toolbar and after the palette's exact groups. The palette's group order is unchanged.
- `npm run test:release-gate` runs the SM-L3 file plus the 90.4 phone file. Measured on the node-db project: the whole 15-case gate takes about 0.5 s; each lookup takes tens of ms.
- Probe finding: FTS5 `unicode61` already folds accents and case. A row with `deleted_at` set and `is_current = 1` still reaches FTS, but every delete writer sets both (`EntityLifecycleService`), so the gate fixture uses realistic deletes.

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**

- `npm run typecheck && npm run lint` -- clean
- `npx vitest run tests/unit/services/kg/contacts tests/unit/repositories/ContactEmailRepository.test.ts tests/unit/services/kg/search/ContactLookupService.test.ts tests/unit/hooks/useContactTextSearch.test.ts` -- pass
- `npm run test:release-gate` -- pass, every lookup < 1 s
