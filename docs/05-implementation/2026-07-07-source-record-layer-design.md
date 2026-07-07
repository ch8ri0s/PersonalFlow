# Source-Record Layer — Solution Design (Story 52.1)

**Status:** Proposed (AC1 gate — pending human review)
**Date:** 2026-07-07
**Story:** 52.1 — Raw Source-Record Layer (foundation), Epic 52 "One Person, Many Sources — Non-Destructive Identity"
**Author:** Dev agent (autonomous loop). This doc is the AC1 gate; it is written *before* implementation and flags the decisions a reviewer should confirm.

---

## 1. Problem

Today every connector (LinkedIn extension, Gmail discovery, Apple, manual edit) writes straight onto the single `entities` Contact row. The auto-merge path spread-merges **stale-wins**:

```ts
// src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow.ts:469 (applyAutoMerge)
data: { ...ctx.contactData, ...bestMatchProperties }, // existing props spread LAST → override fresh import
```

So a write from one source silently overwrites what another source knew (Architecture Review UU-2 / UU-3). Epic 52 rebuilds identity/dedup/merge as **non-destructive**: each source keeps its own record; the `entities` row becomes an *aggregate view*; displayed values are decided by per-field survivorship at read (52.5).

**Story 52.1 is the foundation:** introduce the raw per-source lane and route live writes into it — **additively**, breaking no existing read. It does **not** fix the stale-wins bug (that is 52.5's survivorship-at-read) and does **not** touch merge/undo (52.2/52.5).

## 2. Decision A — Representation: dedicated `contact_source_records` table

**Chosen.** A dedicated table keyed by `(connector, remote_id)` with a UNIQUE constraint, FK to `entities.id`, and indexes on `entity_id` and `(connector, remote_id)`.

### Rejected alternatives

| Alternative | Why rejected |
|---|---|
| **Observations as source records** | Observations are immutable + CASCADE-delete (soft-delete model). Re-observing a person appends endlessly; there is no upsert-by-`(connector, remote_id)` semantics and "latest LinkedIn version" becomes a scan. |
| **`properties.source_records[]` JSON on the entity** | Reintroduces the single-row contention this epic exists to kill: concurrent connector writes race on one JSON blob; no UNIQUE constraint, no index. This is exactly the UU-2/UU-3 shape. |
| **Dedicated `contact_source_records` table** ✅ | Per-`(connector, remote_id)` upsert; UNIQUE constraint backs safe `ON CONFLICT`; indexes for read-path aggregation; clean FK to the aggregate `entities` row. |

### Schema (migration `20260707000000-add-contact-source-records.ts`)

```sql
CREATE TABLE IF NOT EXISTS contact_source_records (
  id           TEXT PRIMARY KEY,
  entity_id    TEXT NOT NULL,                       -- aggregate person (FK → entities.id)
  connector    TEXT NOT NULL,                       -- 'linkedin'|'gmail'|'apple'|'manual' (extensible; validated in code)
  remote_id    TEXT,                                -- connector's own stable id; NULL permitted only for manual (see Decision C)
  payload      TEXT NOT NULL,                       -- JSON: the connector's own version of the person
  provenance   TEXT NOT NULL,                       -- JSON: how this landed (source, method, observed_at, ...)
  observed_at  INTEGER NOT NULL,                    -- epoch ms — when the source last saw this
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,
  UNIQUE (connector, remote_id)
);
CREATE INDEX IF NOT EXISTS idx_contact_source_records_entity ON contact_source_records(entity_id);
CREATE INDEX IF NOT EXISTS idx_contact_source_records_conn_remote ON contact_source_records(connector, remote_id);
```

- `payload`/`provenance` stored as JSON **TEXT** (repo `JSON.stringify`/`parse`) — consistent with `field_selections JSON` / `snapshot_data JSON` in `20251117000000-add-dedup-merge-tables.ts`.
- Timestamps are `INTEGER` epoch ms (matches `observed_at` requirement + `entity_field_provenance.set_at`), not `DATETIME` — the raw layer is machine time, not display time.
- `ON DELETE CASCADE` on `entity_id`: when a person is hard-deleted their source records go too. Soft-delete (`is_current=0`) leaves them — correct, the aggregate is still derivable.
- The migration receives the **raw `Database.Database`** and must **not** open its own transaction (Umzug wraps BEGIN/COMMIT). `down()` drops the table.

## 3. Decision B — Read path / aggregate strategy (do not break reads)

**The `entities` Contact row stays the canonical aggregate and the read target. 52.1 changes nothing about how values are chosen.**

- Source-record writes are **additive**: each live write path continues to write the aggregate `entities` row exactly as today, and **also** upserts a `contact_source_records` row. The new table is a parallel source-of-truth log, not a new read target.
- Every existing consumer — `kg.entity.get` (flat camelCase Contact), contact-list cache, graph, search — is untouched and returns the same shape. Pinned by an integration regression test (AC6).
- **52.5 hook:** survivorship-at-read will later derive the aggregate row's field values from `contact_source_records` (manual > connectors). That is a *read-time value-selection* change; it needs **no schema change** to the aggregate `entities` row — so 52.1 does not paint 52.5 into a corner (resolves Open Question 2).

## 4. Decision C — `manual` source record shape (resolves Open Question 1)

A manual field edit writes a `connector='manual'` source record for the person, with **`remote_id = entity_id`** (not NULL).

- **Rationale:** keeping `remote_id` non-null for manual preserves a clean `UNIQUE(connector, remote_id)` and makes the upsert `ON CONFLICT(connector, remote_id)` trivially idempotent — one manual record per person, updated in place. NULL `remote_id` would make SQLite treat every manual write as distinct (NULLs are not equal), defeating upsert safety and requiring a partial unique index. The column stays nullable (per AC2's "NULL allowed only for manual") but the manual writer always sets `entity_id`.
- Manual edits **never** overwrite a connector's raw record — they land only on the `manual` row.
- 52.5 will rank `manual` above connectors in survivorship; the `manual` payload holds the user's chosen field values.

## 5. Decision D — Cross-connector write guard (AC5)

`ContactSourceRecordRepository.upsert(record, expectedConnector)` throws a `CrossConnectorWriteError` when `record.connector !== expectedConnector`, and throws on an unknown connector value (not in the allowed set). Each write site passes its own identity as `expectedConnector`:

- LinkedIn import → `upsert({ connector: 'linkedin', ... }, 'linkedin')`
- Manual edit → `upsert({ connector: 'manual', ... }, 'manual')`

The redundant double-declaration *is* the guard: a payload carrying the wrong connector (bug, or a Gmail path passing `connector: 'linkedin'`) fails loudly instead of silently coercing. Repo participates in the caller's transaction and omits its own try/catch — the guard error surfaces to the caller (MEMORY: transaction-participating repos omit try/catch). Unit-tested red (mismatch → throws) + green (match → writes).

## 6. Decision E — Live write sites in scope now vs deferred (resolves Open Question 3)

| Connector | 52.1 live tap? | Where |
|---|---|---|
| **LinkedIn** (extension capture) | ✅ yes | `src/plugins/linkedin/handlers/linkedinApiHandlers.ts` — single import (~:114) + batch (~:217); the route knows it is LinkedIn so `'linkedin'` is asserted even if the payload omits `source`. |
| **manual** (inline field edit) | ✅ yes | `kg:entity:update` handler (`src/electron/handlers/migrated/entityHandlers.ts`) — after a successful Contact update, upsert a `manual` record (`remote_id = entity_id`). |
| **Gmail** (contact discovery) | ⏸ deferred → Epic 53 | `GmailScanAdapter` builds in-memory `DiscoveredContact` only; KG persistence funnels through suggestion-approval. Tap lands with the Gmail sync story. |
| **Apple** (contacts sync) | ⏸ deferred → Epic 53 | KG-side persistence funnels through `ContactWorkflowFacade.createContact`; native bridge writes macOS only. Tap lands with the Apple sync story. |

The raw layer + repository are ready for all four; Gmail/Apple simply have no live tap wired in 52.1. **Backfill hook for 52.7:** historical `entities` rows have no source records yet — 52.7's migration backfills a synthetic source record per existing contact from its current `properties` + `source`. 52.1 writes provenance on every *live* write from day one so 52.7 only has to reconstruct history, not live data.

## 7. Repository wiring (grounded — differs from the story's "register in RepositoryManager")

`RepositoryManager` holds only entity/relation/vector repos. Satellite repos are constructed inline in the workflow-init functions. `ContactSourceRecordRepository(db: IDatabaseAccess)` will be constructed in **both** parity paths and injected where consumed:

- `src/services/kg/CoreServiceRegistry.ts` (`initSharedWorkflows`, ~:306) — MCP/headless path.
- `src/electron/.../workflow-services.ts` (`initializeWorkflowServices`, ~:74) — Electron production path.
- Handler-local construction in the write-site handlers (LinkedIn, entity) guarded by `if (services.db)`, mirroring `FieldProvenanceRepository` at `registerHandlers.ts:296`.

## 8. Types

Reuse the existing connector union rather than inventing a parallel one. `src/types/merge-source.ts` `MergeSource` includes `linkedin | gmail | apple_contacts | manual | ...`. The source-record `Connector` is the subset `'linkedin' | 'gmail' | 'apple' | 'manual'` (AC2's extensible set); the row type mirrors SQL in snake_case (like `FieldProvenanceRow`). Note `apple_contacts` (MergeSource) vs `apple` (connector) — the source-record layer uses the shorter `apple`; a small mapping keeps them aligned.

## 9. What this story explicitly does NOT do

- ❌ No per-field survivorship / value re-decision (52.5) — the stale-wins spread at `:469` is left as-is.
- ❌ No reversible merge rules / aggregation-exceptions store (52.2).
- ❌ No matcher / blocking-key changes (52.3).
- ❌ No historical backfill (52.7) — live writes only.
- ❌ No renderer / IPC-shape changes — source records are backend-only. (`kg:entity:update`'s response shape is unchanged; the manual tap is a side-effect after the existing update.)

## 10. Test plan (AC2–AC8)

1. **Repo unit tests** (in-memory sqlite + hand-rolled `IDatabaseAccess`, mirroring `FieldProvenanceRepository.test.ts`): upsert insert-then-update idempotency; `getByEntity` / `getByConnectorRemoteId`; `deleteByEntity`.
2. **Guard tests** (AC5): wrong-connector → throws (red); matching → writes (green); unknown connector → throws.
3. **Non-mutation test** (AC3/FR-AR15): writing connector A's record leaves connector B's row byte-identical.
4. **Regression test** (AC6): an existing read path returns the same shape before/after a source-record write.
5. **Migration up/down test** (AC2): table + UNIQUE + indexes exist after `up`, gone after `down`.

## Open items for the reviewer to confirm

- Decision C: `manual.remote_id = entity_id` (vs NULL). Recommended for upsert-safety.
- Decision E: Gmail/Apple deferred to Epic 53 — confirm no connector needs a live tap sooner.
- `apple_contacts` → `apple` connector shortening (Decision 8) — confirm acceptable naming.
