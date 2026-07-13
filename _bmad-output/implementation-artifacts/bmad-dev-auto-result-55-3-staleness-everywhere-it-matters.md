---
status: blocked
---

# BMad Dev Auto Result — Story 55.3 (Staleness Everywhere It Matters)

Status: blocked
Blocking condition: intent gaps — story mechanism assumes a dead code path

## The contradiction

Story 55.3's load-bearing constraint states the contact-list sort/filter/stat must run over
`contact_list_cache` (denormalize `last_verified_at` into the cache, index it, avoid joining
`entities` at query time). Codebase investigation (on branch `feature/epic-55-freshness-cockpit`,
which already contains 55.1 + 55.2) shows this premise is false in the current code:

- `ContactListService.getContactList` / `getContactListStats` (on `EntityServiceFacade`) are wired
  to **no IPC channel** — grep across `src/electron/handlers` and `src/renderer/src/ipc` returns
  zero references. `ContactListService` / `contact_list_cache` is exercised **only by tests**
  (`EntityServiceFacade.test.ts`, `ContactListCache.test.ts`).
- The **live** contact list renders via `useContactsLogic.ts` → `useContacts` → `useUnifiedData.ts`
  → `kg:entity:query` → `EntityServiceFacade.queryEntities` → `EntityQueryRepository` /
  `EntityQueryBuilder`, querying the raw **`entities`** table.
- Sort on the live path is gated by a hardcoded whitelist:
  `EntityQueryRepository.ts:381 ALLOWED_ORDER_COLUMNS = {name,type,created_at,updated_at,confidence}`
  (and a parallel `EntityQueryBuilder.ts:57-65` set + `SORT_FIELD_MAP`). `last_verified_at` is in
  neither — so a staleness sort requires editing the live builder, not `ContactListService.buildOrderClause`.
- The story's Task 2.3 ("wire through existing plumbing → backend order_by") describes plumbing that
  actually terminates at `EntityQueryBuilder`, not `ContactListService` — confirming the author
  conflated the cache path with the live path.

Building 55.3 on `contact_list_cache` as written would produce a fully dead feature (UI never reads
the cache). This is the same "dead backend / dead UI" class the epic exists to eliminate.

Same premise underlies **Story 55.5** ("`contact_list_cache`'s hardcoded `last_interaction_date`
becomes real, sortable data"), so this decision is epic-wide, not local to 55.3.

## Resolution options (needs a human architectural decision)

**Option A (recommended): implement on the live `queryEntities` / `entities` path.**

- `last_verified_at` already exists on `entities` (55.1, migration `20260712000000`).
- Add `last_verified_at` to the live sort whitelist(s) + `SORT_FIELD_MAP`; add an "unverified ≥6mo"
  filter predicate on the query path; dashboard tile fed by a live count query; add
  `idx_entities_last_verified` to meet NFR-AR5 (<200ms @ 5k). Insight repoint (AC5) and re-check
  queue (AC4) are unaffected by this choice.
- Consistent with the project principle "renderer caches are fast-path, not fetch gates" (cited in
  the story's own References). Implies 55.5 also re-targets to the live path.

**Option B: honor the story literally.** Denormalize into `contact_list_cache` AND additionally wire
`ContactListService` to a new IPC channel and switch the renderer contact list to read from it.
Larger, riskier re-plumbing beyond 55.3's stated scope; only worth it if the intended future
architecture is "cache backs the list."

## Recommendation

Proceed with **Option A**. It preserves the story's intent (surface verification staleness in the
list sort/filter, dashboard tile, insight, and re-check queue), matches verified code reality, is
strictly less work, and avoids shipping a dead feature. If accepted, 55.5 should likewise re-target
to the live path (its cache-population premise is the same).

## Evidence references

- `src/services/kg/contacts/ContactListService.ts` (unwired; test-only)
- `src/renderer/src/pages/contacts/useContactsLogic.ts`, `src/renderer/src/hooks/domain/useUnifiedData.ts`
- `src/services/kg/query/EntityQueryBuilder.ts:57-65`, `src/repositories/.../EntityQueryRepository.ts:381`
- `src/database/migrations/20260712000000-add-entity-last-verified-at.ts` (55.1 column; no entities index)
- `src/services/transformers/entityToContact.ts:78,168` (`lastVerifiedAt` projection exists)
- `src/services/kg/intelligence/InsightsService.ts:378-404` (insight still keys off `updated_at`)
