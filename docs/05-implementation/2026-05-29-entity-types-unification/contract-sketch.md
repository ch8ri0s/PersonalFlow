# Contract sketch — Two Entity Types Unification

> Lightweight contract draft for beat 2 — the "contract" here is a
> **TypeScript type contract** between producer modules (repositories)
> and consumer modules (services, handlers, helpers). No HTTP / RPC
> involved. The IPC byte-shape across the Electron preload IS the
> downstream backward-compat invariant (see §8).
>
> Tribe: PersonalFlow · Slice: 2026-05-29 · Owner: Olivier ·
> Pair: `personalflow-backend` + `architect-review`

---

## 1. Boundary

The contract lives between:

- **Producers** — `EntityRepositoryFacade` and its 5 sub-repositories
  (`EntityCRUD`, `EntityQuery`, `EntityLifecycle`, `EntityEmbedding`,
  `EntityTag`) plus mapper helpers (`EntityMapperHelper`,
  `EntityValidationHelper`, `EntitySearchHelper`, `EntityEmbeddingHelper`).
- **Consumers** — every service that reads an `Entity` value:
  `EntityServiceFacade`, `SearchServiceFacade` and its 6 search
  sub-services, `EmbeddingBackfillService`, `EmbeddingMetrics`,
  `EmbeddingHealthCheck`, `EmbeddingQueueHelpers`,
  `EntityEmbeddingService`, `IntelligenceServiceFacade`,
  `AuditLogService`, `ContactCreationWorkflow`, `DeduplicationService`,
  `BulkImportDuplication`, and their tests.

The contract is the **TypeScript type symbol named `Entity`**. Today
the codebase has two symbols sharing the name and producers/consumers
silently disagree about which one is canonical. After this slice,
exactly one definition exists at `src/types/kg/entity.types.ts:41`.

## 2. Direction

**Compile-time / build-time only.** No runtime contract change. The
TypeScript compiler is the enforcement mechanism; ESLint
`no-restricted-imports` is the secondary gate (added in beat 4 to
prevent re-introduction).

## 3. The shape

### Canonical Entity — keep (verbatim from `src/types/kg/entity.types.ts:41-72`)

```ts
export interface Entity {
  id: string;
  type: EntityType;                     // string union, 22 variants
  name: string | null;
  properties: Record<string, any> | null;
  embedding?: Buffer;

  confidence: number;
  source?: string;

  is_encrypted?: number;
  encryption_key_id?: string;

  valid_from?: string;                  // ISO 8601
  valid_to?: string;                    // ISO 8601
  is_current: number;                   // 0 | 1 (SQLite encoding)

  created_at?: string;                  // ISO 8601
  updated_at?: string;                  // ISO 8601
  deleted_at: string | null;            // ISO 8601 or NULL
  created_by?: string;
  updated_by?: string;
}
```

### Deleted Entity — remove (verbatim from `src/repositories/interfaces/IEntityRepository.ts:21-27`)

```ts
export interface Entity extends Required<Omit<EntityData, 'id' | 'embedding'>> {
  id: string;
  embedding?: Buffer;
  is_current: boolean;                  // ← diverges (canonical: number)
  created_at: Date;                     // ← diverges (canonical: string?)
  updated_at: Date;                     // ← diverges (canonical: string?)
}
```

### Field divergence table — drives §4 typecheck-error map

| Field            | Deleted shape        | Canonical shape        | Migration risk                                    |
| ---------------- | -------------------- | ---------------------- | ------------------------------------------------- |
| `type`           | `string`             | `EntityType` union     | Low — narrowing only; no runtime impact            |
| `name`           | `string`             | `string \| null`       | **Med** — readers crash on `.toLowerCase()` etc.   |
| `properties`     | `Record<string,any>` | `Record \| null`       | **Med** — readers crash on dotted access           |
| `source`         | required `string`    | optional `string?`     | Low — `string \| undefined` accepts existing reads |
| `created_by`     | required `string`    | optional `string?`     | Low                                                |
| `updated_by`     | required `string`    | optional `string?`     | Low                                                |
| `is_current`     | `boolean`            | `number` (0/1)         | **High** — `if (e.is_current)` truthy works for 1 but readers using `=== true` break |
| `created_at`     | required `Date`      | optional `string?`     | **High** — `.getTime()`, `.toISOString()` die      |
| `updated_at`     | required `Date`      | optional `string?`     | **High** — same                                    |
| `valid_from`     | absent               | optional `string?`     | None — gained                                      |
| `valid_to`       | absent               | optional `string?`     | None — gained                                      |
| `is_encrypted`   | absent               | optional `number?`     | None — gained                                      |
| `encryption_key_id` | absent            | optional `string?`     | None — gained                                      |
| `deleted_at`     | absent               | required `string\|null`| **Med** — every object-literal constructor must add it |

## 4. Expected typecheck errors per cast site

The 12 cast sites are not equivalent. Beat 3 scenarios assert each
disposition; beat 4 code applies it.

| # | File:line                                                | Cast form                            | Disposition          | Reason                                                                           |
| - | -------------------------------------------------------- | ------------------------------------ | -------------------- | -------------------------------------------------------------------------------- |
| 1 | `EntityServiceFacade.ts:453`                             | `... as unknown as Entity[]`         | **Remove**           | Repository now returns canonical `Entity[]` directly                              |
| 2 | `EmbeddingMetrics.ts:40`                                 | `... as unknown as Entity[]`         | **Remove**           | Same as #1                                                                        |
| 3 | `EmbeddingBackfillService.ts:117`                        | `entity as unknown as Entity`        | **Remove**           | Producer is `entityRepository`; types now align                                   |
| 4 | `BulkImportDuplication.ts:65`                            | `... as unknown as Entity`           | **Remove**           | Synthesized object now matches; verify `deleted_at` is populated                  |
| 5 | `SemanticSearchService.ts:229`                           | `entity as unknown as Entity`        | **Remove**           | `entityRepository.batchGetByIds` returns canonical                                |
| 6 | `SemanticSearchService.ts:362`                           | `... as unknown as Entity \| null`   | **Remove**           | `entityRepository.findById` returns canonical                                     |
| 7 | `NetworkSearchService.ts:255`                            | `centralEntity as unknown as Entity` | **Remove**           | Same source as #5                                                                 |
| 8 | `NetworkSearchService.ts:362`                            | `... as unknown as Entity[]`         | **Remove**           | Same                                                                              |
| 9 | `HybridSearchService.ts:128`                             | `e as unknown as Entity`             | **Remove**           | Same — the cast that motivated this slice                                         |
| 10| `AuditLogService.ts:117`                                 | `createResult.data as Entity`        | **Keep + inline justification** | `ServiceResult<T>.data` typed `T \| undefined`; cast is a narrow, not a divergence — add `// non-null asserted after !success guard` |
| 11| `ContactCreationWorkflow.ts:282`                         | `{} as Entity`                       | **Replace**          | Sentinel for "result not yet built". Replace with `contact: null as Entity \| null` and widen consumer type, OR with a factory `emptyEntityPlaceholder()` returning a well-typed default |
| 12| `DeduplicationService.ts:401`                            | `{id, type, name, properties} as Entity` | **Replace**      | Synthesizes Entity from `NormalizedEntity` projection — missing `confidence`, `is_current`, `deleted_at`. Either widen function return type to `Partial<Entity>` or populate all required fields |

**Net cast count after beat 4:** 1 (site #10, with inline justification),
0 unjustified. Meets Frame no-go #8 (`grep | wc -l` ≤ 1).

## 5. Idempotency — N/A (replaced with: **shape lock**)

This slice is purely additive at the boundary. After PR-merge, the
canonical `Entity` shape is **frozen for the lifetime of this slice**.
Specifically:

- No fields added, removed, or retyped during the slice.
- No `EntityType` union variants added during the slice.
- If shape evolution is needed, it is its own slice with its own Frame.

The shape lock is enforced by Frame no-go #2 (privacy / data
protection) — the diff guard asserting the field list is byte-identical
pre- and post-slice. The lock applies to the **canonical type**; the
**deleted type** is removed (the slice's whole point).

## 6. Audit — N/A this slice

Pure type-shape change; no state mutation, no `observations` row, no
log payload changes. Frame no-go #3 (audit trail) is marked deferred.

The placeholder remains here per the contract-sketch template's
"replace placeholders, do not delete them" rule — its presence is a
signal that audit is consciously out of scope, not forgotten.

**Manual review gate**: before merge, reviewer (`personalflow-backend`
pair) confirms the slice diff touches no `observations` writers and
no log payload shapes. Captured as fact #25 in
`contract-check-report.md`.

## 7. Performance budget

This slice is a pure type-system change with no runtime overhead.
Budgets are compile-time / test-suite:

- **`npx tsc --noEmit` total duration**: post-slice ≤ pre-slice + 5%.
  Measured on `tsconfig.json` (main) and `tsconfig.renderer.json` (firebreak).
- **`npx vitest run` total duration**: post-slice ≤ pre-slice + 5%.
  Measured on the full suite.

The 5% tolerance absorbs noise from `*.tsbuildinfo` cache misses (see
memory: tsc incremental cache hides errors after type narrowing — we
delete `*.tsbuildinfo` before measuring).

## 8. Backward compatibility

The slice **must not** change observable runtime behaviour at any
boundary. Enforcement:

- **IPC byte-equality** — Snapshot one response per affected channel
  (`kg:entity:get`, `kg:entity:getByType`, `kg:entity:getBatch`,
  `kg:search:hybrid`, `kg:search:semantic`,
  `kg:search:findPath`, `kg:search:getConnectionDegrees`) before and after the slice.
  Byte-identical or the slice is reverted. (Frame no-go #6.)
- **Repository runtime objects** — `EntityRepositoryFacade.findById` /
  `findByType` / `batchGetByIds` return the same `Object.keys()` set
  and the same per-key types pre- and post-slice. Asserted by
  reflection-style tests added in beat 4.
- **Renderer typecheck firebreak** — `npx tsc --noEmit -p tsconfig.renderer.json`
  passes unchanged. This is the firebreak no-go (#9): if it fails,
  the slice scope expands (renderer narrowing fixes) or splits
  (Phase A retargets imports without retiring casts; Phase B handles
  the renderer narrowing in its own slice). (Frame no-go #9.)
- **Type-only file** — `IEntityRepository.ts` still exports
  `EntityData`, `EntitySearchOptions`, `EntityCreateData`,
  `EntityUpdateData`, and the `IEntityRepository` interface itself.
  Only the `Entity` symbol is deleted.

## 9. Open questions for beat 2

Discovered during contract-check / cast-disposition enumeration —
to resolve before beat 3 scenarios:

- **OQ-A (cast-count drift) — CLOSED 2026-05-29 by contract-check
  audit**: Frame estimated 9 casts; reality is 12. Combined with
  ~32 Entity-touching import sites = ~44 sites, ~10% over the 30-site
  day-1 re-Frame trigger. **Decision: proceed without splitting.**
  Rationale: the 3 newly-discovered casts (#10, #11, #12) are isolated
  and have well-defined dispositions in §4; Phase A/B's value
  materialises only when typecheck regressions cascade, which the
  field-divergence table (§3) does not predict.

- **OQ-B (cast site #11 — `{} as Entity`)**: `ContactCreationWorkflow`
  builds a result object with a placeholder `contact: {} as Entity`
  that gets overwritten later in the flow. Choose:
  - **(b1)** Widen the result type to `contact: Entity | null` and
    initialise as `null`. Strictest typing but ripples to consumers.
  - **(b2)** Introduce `emptyEntityPlaceholder()` returning a
    well-typed default with all required fields populated. Most
    localised but defers the "null vs default" question.
  - **(b3)** Refactor the initialise-then-mutate pattern into a
    builder that defers the result object until the entity exists.
    Out of scope for this slice's appetite. **Recommendation**: (b1) —
    forces consumers to handle the placeholder window correctly.

  **Locked 2026-05-29: (b1)** — widen `WorkflowResult.contact` to
  `Entity | null`, initialise as `null`, and update the 2 readers
  (`getResult()`, success-path assignment) to handle the placeholder
  window. Beat 3 scenario asserts the diff matches this disposition.

- **OQ-C (cast site #12 — synthesized partial Entity)**: `DeduplicationService.ts:401`
  builds `{id, type, name, properties} as Entity` from a `NormalizedEntity`
  projection. The synthesized object is missing `confidence`,
  `is_current`, `deleted_at`. Choose:
  - **(c1)** Populate the missing fields with safe defaults
    (`confidence: 1.0`, `is_current: 1`, `deleted_at: null`).
  - **(c2)** Widen the function return type to `Partial<Entity>`
    and have consumers handle absence.
  - **(c3)** Hydrate the full entity from the repository before
    returning.
  - **Recommendation**: (c1) — defaults are well-defined here
    (deduplication runs on `is_current=1` rows only; confidence
    defaults match the rest of the codebase).

  **Locked 2026-05-29: (c1)** — populate `confidence: 1.0`,
  `is_current: 1`, `deleted_at: null`, plus the optional
  metadata fields with `undefined`. Beat 3 scenario asserts the
  synthesized object passes `tsc --noEmit` against the canonical
  Entity interface without any cast.

- **OQ-D (test fixtures)**: `tests/helpers/entity-factory.ts` and
  related fixture factories likely produce entity objects matching
  one of the two types. Confirm in beat 3: factory output already
  matches canonical (no changes needed) OR factory updates are part
  of the main work.

- **OQ-E (PR #484 ripple — flagged by contract-check audit
  2026-05-29)**: PR #484 (sqlite-vec native KNN) landed during this
  slice's planning window and touches `VectorRepository` /
  `EmbeddingService`, which is the same module surface as cast
  sites #2 (`EmbeddingMetrics.ts`) and #3 (`EmbeddingBackfillService.ts`).
  Cast lines were verified at commit `7733ed92`. **Action**: beat 3
  must re-grep the cast count immediately before tagging the impl
  branch, in case PR #484 added/moved Entity references on the
  embedding path. **Recommendation**: include a beat-3 readiness
  check that re-runs `grep -rn "as unknown as Entity\b\|as Entity\b"
  src/` and confirms the 12 sites are unchanged before any code
  changes.

The fifth Frame OQ — OQ-2 about `EntityData` (write-side) — is
already resolved: leave as-is per Frame out-of-scope #4.

---

> _Next: `/softcom-check docs/05-implementation/2026-05-29-entity-types-unification/contract-sketch.md` to audit this sketch for verifiable facts and drift, then `/softcom-templates gherkin` for the scenarios._
