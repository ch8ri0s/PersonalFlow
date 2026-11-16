# ADR-0057: Record filters are a typed AST compiled fail-closed to parameterised SQL

**Status:** Accepted
**Date:** 2026-10-18
**PR:** #982
**Renumbered:** drafted as ADR-0050; given this number when committed, because three drafts shared 0050.

## Context

Typed records (ADR-0047, ADR-0048) let the user define custom fields on Contacts and
filter on them, and saved views persist those filters across restarts. The filter is
now user-authored data that arrives over IPC (`kg:records:query`, `kg:view:create`,
`kg:view:update`). It is later re-run against a schema that keeps changing: attributes
get archived, option sets change, and new entity types will get attributes.

The repo has already been hurt by query builders that silently drop a clause they don't
recognise (memory `query-builder-drops-unallowlisted-filters`). For a CRM filter, a
dropped clause widens the result set without any error. "Tier = A" quietly turns into
"everyone".

## Decision

- A filter is a Zod-validated **`FilterAst`** (`src/services/kg/records/filterAst.ts`).
  It is a tree of `and`/`or` groups over leaves `{field, operator, value}`, where a
  field is either `{kind:'builtin', name}` or `{kind:'attr', attribute_id}`. The same
  schema guards the IPC boundary, the compiler and the `saved_views.config` column
  (`ViewConfigSchema`).
- `FilterCompiler` (`src/services/kg/records/FilterCompiler.ts`) is the **only** path
  from an AST to SQL, and it **fails closed**. It throws `ValidationError` for any of
  these: a builtin not in the allowlist (`BUILTIN_COLUMNS`, real `entities` columns
  only, no `json_extract`), an attribute that is unknown, archived or belongs to another
  entity type, an operator the field type does not support, a value the attribute codec
  rejects, nesting deeper than 3, or more than 30 leaves. It never drops a clause.
- Every value is bound as a parameter. Only allowlisted column names and fixed SQL
  fragments reach the SQL text.
- Each attribute clause compiles to one `EXISTS`/`NOT EXISTS` over the
  `entity_attribute_values` satellite. `neq` and `is_empty` use `NOT EXISTS`, so a
  record with no value matches them.
- Saved views store the AST, not compiled SQL. The filter is compiled before every
  save **and** on every query, against the current attribute set.

## Consequences

- A saved view that points at an attribute archived since it was saved now returns
  an error instead of a silently broader result. The UI (slice 1b and later) has to
  show that error as a broken view to repair. It must not hide it.
- New operators, field kinds (list-scoped attributes, relationship fields) and
  builtins are added in one place: the allowlist and operator/type matrix in
  `FilterCompiler`. They are not added in callers.
- The depth and leaf caps bound query cost. They do not replace the 10k-contact
  p95 ≤ 150 ms budget test, which is still open.
- Any future consumer of user-authored filters, such as Agent Surface read tools,
  must go through `FilterCompiler` and must not build SQL itself.

## Alternatives considered

- **Compile once and persist SQL in `saved_views`.** Rejected. The stored SQL would
  go stale when attributes are archived or retyped, and would skip validation on
  later runs.
- **Lenient compiler that skips unknown clauses.** Rejected. That is exactly the
  silent-widening trap the repo has hit before.
- **`json_extract` over `entities.properties` for custom fields.** Ruled out by
  ADR-0047: values live in the typed satellite, so they can be indexed
  (`idx_eav_attr_text`, `idx_eav_attr_number`).
