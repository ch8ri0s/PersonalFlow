# ADR-0067: Deterministic contact phone search as a repository + service leg on a dedicated IPC channel

**Status:** Accepted
**Date:** 2026-12-08
**PR:** #1152

## Context

Story 90.4 (Epic 90, "Contacts in and found without any AI") requires that typing a phone number in the contacts search box, command palette or graph overlay finds every contact with that number, whatever the formatting (spaces, dashes, `+`/`00`, with or without country code, partials of 4+ digits, extensions), with no model involved and under 1 s on 10,000 contacts. The existing `findByPhone` / `kg:search:byPhone` is exact-match and is relied on by Apple sync and relationship inference, so it could not be loosened. A B-tree index on digits cannot serve substring matching.

## Decision

- Add a read-only `ContactPhoneRepository` (`src/repositories/`) that lists current phones of current contacts via current `has_phone` relations, with `json_valid` guards and `CAST(... AS TEXT)` on extracted fields, plus a chunked `findContactsByIds`. It is registered in `RepositoryManager`; `agent_scope` is optional so Story 90.6 (assistant access) can plug in.
- Put the pure matching logic in `src/services/kg/contacts/phoneQuery.ts` (`parseContactQuery`, `buildPhoneNeedles`, `splitPhoneExtension`, `phoneMatches`), reusable by 90.5/90.6 and the dedup key (DW-381).
- Add `ContactLookupService.findContactsByPhone` (phone leg) and `searchContacts` (phone leg + full-text leg, ordered: both, text-only, phone-only), exposed through new `SearchServiceFacade` methods.
- Add a new IPC channel `kg:search:contacts` (Zod schema, query max 256 chars), a typed client method and a contract-snapshot update. `useContactTextSearch` switches to it. `kg:search:byPhone` is left unchanged.
- No migration or index: the matcher scans the phone list in memory (about 30-70 ms at 10,000 contacts). Input is capped at 64 characters and regexes use bounded repeats.

## Consequences

- One deterministic, model-free contact search path that later stories (90.3 name/email matcher, 90.5, 90.6) extend rather than re-implement.
- Exact-match `findByPhone` semantics stay stable for sync/inference callers; two phone lookup surfaces now coexist.
- In-memory scanning is bounded by contact count; revisit (e.g. a normalized-digits column plus FTS) if the budget is missed at much larger scales.
- The repository is read-only and throws on BaseRepository CRUD stubs by design.

## Alternatives considered

- Loosen `findByPhone` to substring matching: rejected, it would change behaviour for Apple sync and relationship inference.
- Add a digits column or index via migration: rejected, a B-tree cannot serve substring matching and the in-memory scan meets the 1 s budget.
- Route phone-looking queries through semantic/LLM search: rejected by the epic rule that deterministic lookups make no AI call.
