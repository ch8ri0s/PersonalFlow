---
title: 'Story 72.5: Sensitive and system entities are invisible to agents'
final_revision: 100bf87722f04d35d786bed3618a016f26b708d9
type: 'feature'
created: '2026-11-22'
status: 'done'
baseline_commit: '14f548d610fa2f90a8a47750d26bc9cccd5282f7'
route: 'dispatch'
review_loop_iteration: 1
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-72-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-72-1-mark-a-contact-or-company-as-sensitive.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-71-3-approve-each-agent-the-first-time-it-connects.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-71-2-every-agent-action-is-recorded-with-who-what-and-the-outcome.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Both agent paths serve every entity they can reach, and both share the handlers in `src/mcp/plugins/*/tools/`:

- the ledger dispatcher serves 11 read tools;
- the headless MCP server serves all 18 tools.

Those handlers call the app's own read services, and none of them filters for agents. As a result:

- a contact or company marked Sensitive (72.1) still appears in search, paths, networks, counts and duplicate pairs, and its id resolves;
- `query-entities` and `search-graph` return `AuditLog`, `Consent` and `Setting` entities;
- `update-contact` and `add-note` accept any entity id.

The 72.1 toggle already promises that "this record and everything attached to it (notes, interactions, relationships)" is invisible.

**Approach:**

- **One scope.** Add an `AgentReadScope` vocabulary and SQL fragment beside `hiddenKinds.ts`. An entity is out of scope when it is non-current, of a type that is not allowlisted, Sensitive, or attached to a Sensitive entity.
- **Scoped reads only.** Replace the raw read services in `AgentSurfaceServices` with one `AgentReadService`. Every method takes the scope as its first, required argument and pushes it into the SQL.
- **Id check before every tool.** A shared check runs before every tool on both paths. An out-of-scope id gets exactly the not-found answer an unknown id gets.

## Decisions

**User decisions (2026-11-22, "Oui, recommandées"):**

- **D1 Types.** Agents see only an allowlist of types: `Contact`, `Company`, `Tag`, `Note`, `Email`, `Phone`, `SocialProfile`, `Meeting`, `Call`, `Activity`.
  - Every other type is hidden, including the other twelve `EntityType` members and any stored type outside the union.
  - A future `EntityType` member stays hidden until someone decides otherwise. An exhaustive `Record<EntityType, 'visible' | 'hidden'>` makes that decision mandatory at compile time, and a unit test pins the visible set.
- **D2 Hidden employer.** A visible Contact whose current `works_at` target is hidden is returned with `company: null`. `job_title` stays.
  - The contact is never matched on its company text (`properties.company`, `company_name`) by any agent read:
    - `search-graph` FTS and LIKE fallback;
    - `find-contacts` scoring;
    - the `company` filters of `find-contacts` and `query-entities`.
  - `search-graph` drops such contacts from semantic hits. Their stored vector can encode the company: the live writer `EntityEmbeddingService` (registered on entity events in `intelligence-services.ts:232`) embeds `entityToSearchableText`, which includes `company` and `company_name` (`src/utils/entityTextUtils.ts:35`). The batch `EmbeddingService` path (`text-builder.ts:15`) omits it.
  - `find-duplicates` omits a pair from `pairs` and `total_pairs` when either contact's company is hidden (D2/D7) and `company` is among its match reasons. The pair's confidence includes the company weight (0.1), and its very presence may come from that weight, so dropping `company` from the reasons alone would still leak. A pair matched on other fields is kept unchanged.
  - `crm-summary` and `gap-analysis` carry no company text.
- **D3 Write collisions.** An agent write that collides with a private record writes nothing and answers with an existing non-private response:
  - **`add-contact`**, in `check` mode with a hidden duplicate, or with a `company` that resolves to a hidden Company, returns the generic failure text. That text moves from `agentDispatcher.ts` into `src/shared/agentSurface`. The tool's three existing failure paths (duplicate-check failure, create failure, catch) return the same constant, so the collision mirrors a genuine `add-contact` failure.
  - **`update-contact`** with a `company` that resolves to a hidden Company returns the existing text `Error updating company: Failed to find or create company`, checked before any write.
  - **`propose-contact`** whose email belongs to a hidden owner returns exactly the pipeline's dismissed-or-pending shape: `{ status: 'already_pending_or_dismissed', email, message }` with that branch's message and no `suggestion_id` (`proposeContact.ts:191-197`). That is the response for an email the user dismissed before.
  - A `company` "resolves to a hidden Company" when its D7 key equals that Company's key, so D2, D3 and D7 always agree.
- **D4 Epic AC 4 moves to 72.4.** The typed envelope, the "via PersonalFLOW" marker and the stripping of other hosts' provenance leave this story. This deliberately departs from the epic. The epic file is amended in this PR.
- **D5 Scope of the PR.** One spec and one PR cover all 18 tools on both paths.
- **D6 `create_anyway` unchanged.** `add-contact` with `duplicate_handling: "create_anyway"` keeps skipping the duplicate check, so no private record is read. Its response is identical whether or not a private duplicate exists. The `company` collision rule (D3) still applies.
- **D7 Company text with no `works_at` edge.** A contact's `properties.company` or `company_name` is also treated as hidden when its key equals the key of a hidden Company's `name`, even with no relation behind it.
  - **The key** is the app's company-identity normalisation plus accent folding:
    - `CompanyRelationManager.normalizeCompanyName`: trim and collapse whitespace, the rule `findOrCreateCompany` uses with `toLowerCase` to decide that two names are one Company (`CompanyRelationManager.ts:102,148`);
    - then `toLowerCase()`, which is Unicode-aware, unlike SQLite `lower()`;
    - then the accent stripping from `src/shared/matching/normalize/Name.ts:359` (NFD plus œ/æ/ø), extracted to an exported helper with no change to `Name.ts` behaviour.
  - **Not chosen:** `normalizationUtils.normalizeCompanyName`, which strips legal suffixes ("Acme SA" = "Acme AG") and would widen false matches.
  - **Where it runs:** in JS, because SQLite `lower()` is ASCII-only. It runs per call, only when at least one hidden Company exists.
- **D8 More company-bearing keys (user decision 2026-11-22, "Option A", review pass 1 IG-R1).** For a visible contact whose company is hidden (D2 / D7), `headline` and `company_logo_url` are also stripped from output and ignored in search matching, alongside `company`, `company_name` and `company_id`. `job_title` stays (D2). Email domains stay with 72.4.

**Named residuals (accepted):**

- **R1 (D3):** the `add-contact` and `update-contact` collision answers repeat deterministically, while a genuine failure is usually transient. A genuine company failure has already saved the call's other fields; a collision saves none. Exit: 70.8 (headless retired) / 77.6 (agent writes become proposals).
- **R2 (D6):** `create_anyway` can create a visible copy of a private person, from agent-supplied data only. The in-app duplicate review flags it, and a merge keeps the private flag (72.1). Exit: 77.6 / 70.8.
- **R3 (D7):** an unrelated company whose key equals a hidden Company's key is blanked too. Permanent, accepted (never wider).
- **R4:** names of private people inside visible free text (notes, job titles) are not detected. No exit story.
- **R5:** re-checking full-text hits token by token can drop a legitimate multi-token hit. Permanent, accepted (narrower only).
- **R6 (D8):** a private company's name inside `job_title`, or inside any other free-form or spread contact property, still leaks for a visible contact. No exit story; email domains are 72.4's (redaction).

**Builder defaults** (shown to the user on 2026-11-22, not overridden):

- Shared entities (Meeting, Tag, a Company, another Contact) stay visible; only the edges to the hidden entity disappear.
- A Note attached to both a visible and a Sensitive entity is hidden.
- A contact whose only relations touch hidden entities counts as an orphan for agents.
- The not-found answer is untyped; no new error code.
- No migration and no view.

## Boundaries & Constraints

**Always:**

- **Hidden.** An entity is hidden when any of these holds:
  - it is not current (`is_current = 0` or `deleted_at` set);
  - its type is not allowlisted (D1);
  - its id is in `entity_sensitivity`;
  - it is the target of a current `has_email`, `has_phone`, `has_social_profile` or `has_note` relation from a Sensitive entity.
- **Query time.** Hidden entities, and every relation touching one, are excluded in the SQL or traversal step:
  - `find-path` never expands a hidden node;
  - `get-network` never passes through one at depth 2.
- **Counts and pages.** Counts, totals, `top_tags`, `recent_contacts`, orphan and missing-info counts, gap counts and duplicate pairs omit hidden entities. A page is never short because of post-filtering.
- **Pre-tool id check.** Every entity-id argument is checked before the tool, on both paths, by one function. It reads the catalog's new `entity_id_args`, and `relation_id_args` for `remove-relation`, whose relation must be current with both endpoints in scope.
  - Unknown, hidden and non-current ids get one untyped `isError` text: "No PersonalFLOW record with id `<id>` was found."
  - The ledger audits it as `failed` / `tool_error`.
- **Audit.** `entity_ids_returned` (71.2) never holds a hidden id.
- **Freshness.** Sensitivity is read by subquery on every query, so a toggle applies on either path's next call.
- **Headless fail-closed.** The headless server probes `entity_sensitivity` once per call. If the table is missing or unreadable, every tool is refused with "could not confirm privacy settings: open PersonalFLOW once". Reads never fall back to unscoped.
- **Never wider.** Access only narrows. Green field: no upgrade or backfill path.

**Never:**

- No redaction, Summaries Only or general error scrubbing (72.4).
- No typed envelope, marker or provenance stripping (D4 → 72.4).
- No untrusted-text wrapping (72.3).
- No change to UI read paths: the new repository parameters are optional and default to today's SQL.
- No filtering of merge or transfer relation reads, or of the 72.1 carry-over.
- No new `AgentErrorCode`, `AgentCallReason` or `AuditEventType`.
- No change to `hello`, `tools/list` or the 71.3 gates.
- Names of private people inside visible note text are out of scope.

## I/O & Edge-Case Matrix

| Scenario                          | Path     | Input / state                                                                               | Result                                                            |
| --------------------------------- | -------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Search hits a private contact     | both     | `find-contacts` / `search-graph` matching Sensitive C                                       | C absent; totals and page size computed without C                 |
| Private id passed                 | both     | any id argument = C                                                                         | same not-found text as a random uuid; tool not run                |
| Attached note                     | both     | `search-graph` matching C's Note                                                            | Note absent                                                       |
| Path through a private node       | both     | only route A→C→B; or also A→D→B                                                             | `found: false`; or the D route                                    |
| Network through a private node    | both     | `get-network {A, 2}`, A–C–E                                                                 | C and E (reached only via C) absent                               |
| System type                       | both     | `query-entities {type:"AuditLog"}`                                                          | `entities: []`, `total: 0`                                        |
| Private duplicate partner         | both     | visible V ~ C                                                                               | pair absent; `total_pairs` excludes it                            |
| `crm-summary`                     | both     | C tagged `vip`                                                                              | every figure excludes C                                           |
| Hidden employer                   | both     | visible V `works_at` private company "Acme"                                                 | `company: null`; `find-contacts {query:"Acme"}` does not return V |
| Legacy company text (D7)          | both     | visible V, no `works_at`, `company: "societe  generale"`, hidden Company "Société Générale" | `company: null`; not matched on it                                |
| Duplicate pair via hidden company | both     | V1 ~ V2 matched incl. `company`, employer hidden                                            | pair absent                                                       |
| `create_anyway` (D6)              | headless | `add-contact` dup of C, `create_anyway`                                                     | created as today; response identical to the no-C case             |
| Relation to a private endpoint    | headless | `remove-relation` touching C                                                                | not-found; nothing written                                        |
| Write on private or system id     | headless | `update-contact` / `add-note` / `link-contacts` on C or Setting                             | not-found; nothing written                                        |
| Write collision                   | headless | `add-contact` check-mode dup of C; `propose-contact` C's email                              | D3 responses; nothing written                                     |
| Unmark between calls              | both     | user unmarks C                                                                              | next call returns C                                               |
| Table missing                     | headless | DB before the 72.1 migration                                                                | every tool refused "open PersonalFLOW once"                       |
| Audit                             | ledger   | any call above                                                                              | `entity_ids_returned` holds no hidden id                          |

</frozen-after-approval>

## Code Map

- **Paths.** Both paths bind `AGENT_TOOL_HANDLERS` (`src/mcp/catalog/handlers.ts`) to an `AgentHandlerServices` pack.
  - Ledger: `agentDispatcher.ts` `runTool`, pack from `buildAgentSurfaceServices.ts`, served classes `['read']` (`ledgerCatalog.ts:21`).
  - Headless: `registerCatalog.ts` `gated()`, `ServiceContainer` from `headlessInit.ts`, asserted at `src/mcp/types.ts:95`. The DB is read-only, no migrations run, and it is retired by 70.8.
  - Handler: `(args) => Promise<AgentToolResult>` (`handlerTypes.ts:35`).
- **Pack type and gates.** `AgentSurfaceServices` (`src/mcp/catalog/types.ts:65`); `agent-surface-boundary.test.ts`; `catalogBindings.test.ts`.
- **Pattern to mirror.** `src/types/kg/hiddenKinds.ts` (Task only), used by `EntityQueryRepository.ts:262`, `FullTextSearchService.ts:119,177`, `SemanticSearchService.ts:253` and `RelationshipNetworkService.ts:247`.
- **Types.** `EntityType` in `src/types/kg/entity.types.ts:11-42`.
- **Sensitivity.** `entity_sensitivity(entity_id PK)`; `EntitySensitivityRepository.getSensitiveIds` (`:28`); `RepositoryManager.getEntitySensitivityRepository` (`:238`). Writers are pinned by `sensitivity-single-writer.test.ts`: read only.
- **Unsafe as a scope check.** `entityService.getEntity` goes to `EntityReadService.getById` (`:34`), which ignores `is_current` and type and is cached. Use `EntityQueryRepository.getTypesByIds` (`:203`) plus the fragment.
- **Company text.**
  - `properties.company`, `company_name`, `company_id` on contacts.
  - FTS `entities_fts(name, properties)` indexes the whole properties JSON (`FullTextSearchService.ts:231`).
  - LIKE on the whole properties JSON: `searchScored` (`:240`) and `likeFallbackSearch` (`:108`).
  - Client-side company filters: `findContacts.ts:42`, `queryEntities.ts:29`.
  - Output mapping: `mapEntityToContact` (`src/mcp/utils.ts`).
  - Company identity: `CompanyRelationManager.normalizeCompanyName` (private, `:102`), compared case-insensitively at `:148`.
  - Accent folding: `Name.ts` `stripAccents` (private, `:359`).
  - Embedding writers: `EntityEmbeddingService` + `entityTextUtils.ts:35` (includes company); `EmbeddingService` + `text-builder.ts:15` (omits it).
- **Audit ids.** `returnedEntityIds.ts` reads the post-filter result (`agentDispatcher.ts:247,313`). Headless stores no ids.

**Per-tool coverage.** S = scope in the SQL or traversal; I = pre-tool id check; P = post-filter (only where no limit or count depends on it).

| Tool                                              | Reads (file)                                                                                                      | Mechanism                                                                                                                            |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `find-contacts`                                   | `EntityQueryRepository.searchScored`                                                                              | S. D2: for hidden-employer contacts, match on name or on properties with the company keys removed (`json_remove`), every query token |
| `get-contact`                                     | `getEntity`; `RelationQueryRepository.getEntityRelationsByDirection` (`:197`); neighbours; `has_*` targets; notes | I; S on endpoints; `stats` follow                                                                                                    |
| `search-graph`                                    | `HybridSearchService` (`:66`): FTS `:171-180`, LIKE `:108-119`, semantic `:190,:252`                              | S. D2 token re-check on FTS and LIKE; drop hidden-employer contacts from semantic hits; filter before MMR/`top_k`                    |
| `query-entities`                                  | `EntityQueryBuilder` (`:159,:199`)                                                                                | S; D2 on the `company` filter                                                                                                        |
| `get-relations`                                   | `getEntityRelationsByDirection`                                                                                   | I; S other endpoint                                                                                                                  |
| `find-path`                                       | `RelationshipNetworkService.exploreNeighbors` (`:233-252`)                                                        | I; S per expansion                                                                                                                   |
| `common-connections`                              | raw SQL `RelationshipQueryService.findCommonConnections` (`:270-299`)                                             | I; S on `e`                                                                                                                          |
| `find-duplicates`                                 | `DuplicateScanService` candidates (`:303-308`); `findDuplicates.ts:70-90`                                         | I; S; drop company-matched pairs whose company is hidden (D2)                                                                        |
| `crm-summary`                                     | `queryEntities` ×3; `CrmSummaryRepository` `:58,:66,:83,:94`                                                      | S; orphan parity with `GapRollupRepository` (`gapRollupParity.test.ts`)                                                              |
| `gap-analysis`                                    | `GapAnalysisService.analyzeDetailed` (`:384`); `GapRollupRepository` `:80,:87,:140,:170`                          | I; S. Description reads "the figures for records assistants may see" instead of "the same figures as the app's What to Fix list"     |
| `get-network`                                     | `getEntity`; relations at depths 1 and 2; `processRelations` (`:51-57`)                                           | I; S before `seen_ids`                                                                                                               |
| `add-contact`                                     | `ContactCreationWorkflow` duplicate paths; company resolution                                                     | D3                                                                                                                                   |
| `update-contact`                                  | `ContactUpdateWorkflow` (no type guard); `applyCompanyChange` (`:173`)                                            | I; D3 company check before `updateContact`                                                                                           |
| `add-note`, `record-interaction`, `link-contacts` | `getEntity`                                                                                                       | I                                                                                                                                    |
| `propose-contact`                                 | `KgContactEmailResolver.resolveContactIdByEmail` (`KgEmailMetadataAdapters.ts:52`)                                | D3                                                                                                                                   |
| `remove-relation`                                 | `endRelation` → `getRelation`                                                                                     | I on the relation and both endpoints                                                                                                 |

**Side finding, not fixed here:** `find-contacts` passes `tags`, which `searchScored` ignores.

## Tasks & Acceptance

**Execution:**

- [x] **`src/types/kg/agentReadScope.ts` (new, pure)** -- one definition, mirroring `hiddenKinds.ts`. It contains:
  - `AGENT_TYPE_VISIBILITY: Record<EntityType, 'visible' | 'hidden'>` (D1), with `AGENT_VISIBLE_ENTITY_TYPES` derived from it;
  - `ATTACHMENT_RELATION_TYPES`;
  - a branded `AgentReadScope` and its only constructor;
  - `agentScopedEntitySql(alias)`, `agentScopedRelationSql(...)`, and the hidden-employer contact subquery used for D2.
- [x] **`src/shared/matching/normalize/accents.ts` (new)** -- export `stripAccents`, moved verbatim from `Name.ts`, which then imports it; its tests stay green.
- [x] **`CompanyRelationManager.ts`** -- export the trim-and-collapse rule as a pure `normalizeCompanyIdentity`; the class method calls it, behaviour unchanged.
- [x] **`src/services/kg/agentSurface/companyKey.ts` (new)** -- `agentCompanyKey(name) = stripAccents(normalizeCompanyIdentity(name).toLowerCase())`, the only key for D2, D3 and D7.
  - Per call, when a hidden Company exists, it builds the set of hidden-Company keys, then the ids of contacts whose `company` or `company_name` key is in that set.
  - It passes those ids into the SQL through `json_each(?)`, as a union with the `works_at` subquery.
- [x] **Repositories and services in the coverage table** -- add an optional trailing `agent_scope` (an options object where a method already has 4 or more parameters). With no scope the SQL is unchanged, which keeps the UI paths identical.
- [x] **`src/services/kg/agentSurface/AgentReadService.ts` (new)** -- every read the 18 tools need, each taking `(scope, …)`, including `isInScope`, `relationInScope`, `resolveContactIdByEmail` and `findCompanyCollision`. It delegates with the scope and applies the D2 output rule.
- [x] **`src/mcp/catalog/types.ts`, `entries.ts`** -- in the pack:
  - `agentReadService` replaces the raw read members;
  - write members are narrowed to their write methods;
  - entries gain `entity_id_args` / `relation_id_args`;
  - `requires` is updated;
  - the `gap-analysis` description is changed.
- [x] **`handlerTypes.ts` and all 18 handlers** -- the handler takes `(args, { scope })`, every read goes through `agentReadService`, and D2/D3 apply where listed.
  - The shared not-found constant goes in `src/mcp/utils.ts`.
  - The generic failure constant moves to `src/shared/agentSurface/agentSurfaceTypes.ts`; `agentDispatcher.ts` re-imports it.
- [x] **`src/mcp/catalog/scopeCheck.ts` (new)** -- `checkScopedArguments(entry, args, reads, scope)`.
- [x] **`agentDispatcher.ts`** -- after the gate: build the scope, check the arguments, call the handler with `{ scope }`, and audit a refusal as a tool result.
- [x] **`registerCatalog.ts`, `headlessInit.ts`, `src/mcp/types.ts`** -- `gated()` runs the per-call `entity_sensitivity` probe (fail closed), then the argument check, then the handler with `{ scope }`. `headlessInit` builds `AgentReadService`.
- [x] **`buildAgentSurfaceServices.ts`** -- build `AgentReadService`.
- [x] **`SKILL.template.md` + `npm run mcp:skill:gen`** -- some records are private to the user and behave as not found.
- [x] **`_bmad-output/planning-artifacts/epics/epic-72-sensitive-contacts-private.md`** -- remove AC 4 from 72.5 and add it to 72.4 with a note "moved from 72.5 by user decision 2026-11-22 (D4)". Note that `epic-72-context.md` then recompiles on its next use.
- [x] **Tests, red first, one per surface:**
  - **Per-tool unit tests** (`tests/unit/mcp/plugins/**`): a Sensitive id, an attached Note, a system type, a non-current id, a hidden employer, and the D3 collisions. Each D3 test asserts byte-equality with the mirrored existing response.
  - **D6:** the `create_anyway` response is byte-identical, apart from the new contact id, with and without a private duplicate.
  - **D7:** `agentCompanyKey` cases: "Société Générale " = "societe generale", "Œuvre" = "oeuvre", "Acme SA" ≠ "Acme"; a legacy-text contact is blanked and unmatched.
  - **find-duplicates:** a company-matched pair whose company is hidden is dropped; a pair matched on other fields is kept.
  - **`scopeCheck.test.ts`.**
  - **Dispatcher:** order, audit row, no hidden id in `entity_ids_returned`.
  - **Headless:** probe fail-closed.
  - **`agentReadScope.test.ts`:** pins the visible set, so a new `EntityType` fails typecheck until classified.
  - **`tests/integration/mcp/agent-read-scope.integration.test.ts`:** real SQLite, every matrix row on both pack builders.
  - **Architecture test `agent-read-scope.test.ts`:** every `AgentReadService` method takes the scope first; no handler calls a raw read; every id-like argument is declared.
  - **Update deliberately:** `agent-surface-boundary`, `catalogBindings`, `gapRollupParity`.

**Acceptance Criteria:**

- Given `AgentSurfaceServices`, when the architecture test runs, then every read reachable by a tool is an `AgentReadService` method with a required leading `AgentReadScope`, and no raw read member remains.
- Given an entity flagged Sensitive, when any read tool runs on either path (search, query, path, network, counts, duplicate hints), then it, its attachments and its edges are absent, traversals route around it, and counts and hints omit it; and its id returns the same not-found as an unknown id.
- Given a type outside the D1 allowlist, when any tool is called (including `query-entities {type:"AuditLog"}`), then none is returned or accepted as an id; and given a new `EntityType` member, when typecheck runs, then it fails until the member is classified.
- Given a visible contact whose current employer is hidden, or whose company text has the key of a hidden Company (D7), when any tool returns or matches it, then `company` is null, the company text never matches, and duplicate pairs matched on that company are absent.
- Given `add-contact` in `create_anyway` mode, when a private duplicate exists, then the response is identical to the case without one (D6).
- Given a D3 collision, when the write is called, then nothing is written and the response equals the named existing response.
- Given a ledger call, when its audit row is written, then `entity_ids_returned` holds no hidden id.
- Given a headless database without `entity_sensitivity`, when any tool is called, then it is refused and no tool runs.
- Given an unmark, when either path's next call runs, then the contact is returned.
- Given the PR, when the epic file is read, then epic AC 4 sits under 72.4 with the D4 note.

## Verification

**Commands:**

- `SKIP_REBUILD=true npx vitest run tests/unit/mcp tests/unit/electron/main tests/unit/architecture tests/unit/repositories tests/unit/services/kg` -- expected: green
- `npm run test:mcp && npx vitest run tests/integration/mcp` -- expected: green
- `npm run typecheck && npm run lint && npm run check:circular && npm run check:repo-coverage && node scripts/validate-ipc-contracts.cjs` -- expected: clean

**Environment:**

- Work only inside the git worktree `/Users/olivier/Projects/PersonalFlow/.claude/worktrees/agent-ae861fdfc617376cb` (branch `feature/72-5-sensitive-and-system-entities-invisible-to-agents`). Use absolute paths under it; never write under `/Users/olivier/Projects/PersonalFlow/src` or any other path of the main checkout.
- `node_modules` resolves from the main checkout: never run `npm install`. Run tests with `npx vitest run …` (prefix `SKIP_REBUILD=true` for unit runs).
- Write the red test first for each surface, see it fail for the right reason, then implement. Assert on real values, counts and totals included.
- With no scope, every touched SQL stays byte-identical: pin that with a test for at least `searchScored`, `EntityQueryBuilder.buildEntityQuery`/`countEntities`, `getEntityRelationsByDirection` and the `CrmSummaryRepository` / `GapRollupRepository` queries.
- Read the nested `CLAUDE.md` of each layer before editing it (`src/services/`, `src/services/kg/`, `src/repositories/`, `src/electron/`, `tests/`). Files stay under 500 lines (split, never a lint override); options object above 4 parameters; type-only imports of services in production code; `IDatabaseAccess` has no `.get()`.
- Do not commit, push, or edit `sprint-status.yaml` or `deferred-work.md`. Do not edit a shipped migration.
- Known environmental unit failures in this worktree (native SQLite built for another ABI): `dependency-cve-floor`, `sqlite-types-resolution`, `sqlite-prebuild-packaging`, `verify-native-modules`, `ChatMessageRepository`, `OfflineQueueRepository`, `OfflineQueueService`. Leave them; report any other failure. If real-SQLite integration tests cannot load the native module, say so explicitly rather than reporting them as passed.

## Implementation Notes

- 2026-11-22, build (base `14f548d61`):
  - **Scope token split.** The branded `AgentReadScope` and its constructor live in `src/types/kg/agentReadScopeToken.ts` (no imports), re-exported by `agentReadScope.ts`. Service `.types` files name the token from there: importing `agentReadScope.ts` (which imports `EntityType`) closed a madge cycle through `RelationshipService.types`. The brand is a non-enumerable symbol, so a spread or JSON copy is not a scope.
  - **Scope construction.** `AgentReadService.buildScope()` (the only method without a leading scope, exempted by the architecture test) probes `entity_sensitivity`, then computes the D7 inputs in JS. Both paths build it once per call, after the gate: a throw fails closed (ledger: generic failure, audited `failed` / `internal_error`; headless: `PRIVACY_UNCONFIRMED_MESSAGE`, untyped). The pre-tool check (`scopeCheck.ts`) runs right after, on both paths.
  - **"Hidden Company" for D3/D7** is a Company row in `entity_sensitivity` (any currency). Soft-deleted non-sensitive Companies are not used as D7 keys: merge losers keep their name, and treating them as hidden would blank every contact of a merged company. D2's `works_at` subquery uses the full scope predicate on the target, so a current `works_at` to a soft-deleted Company also blanks `company` (narrower only). "Current `works_at`" is the row flag (`is_current = 1`, `deleted_at IS NULL`), not `properties.is_current` (narrower only).
  - **D2 output rule** strips `company`, `company_name` and `company_id` from the returned contact properties inside `AgentReadService`, before any handler-side company filter runs. `update-contact` re-reads the contact through the scope for its response.
  - **Async reads.** `filterInScope`, `isInScope`, `relationInScope`, `getEntities`, `getEntity` and `searchContacts` are async so the tool unit tests can drive the handlers through `tests/unit/mcp/plugins/legacyAgentReads.ts`, a stand-in over their existing per-service mocks.
  - **Line limits.** `entries.ts` crossed 500 lines: the relationship entries moved to `relationshipEntries.ts` (re-exported) and the definer/constants to `defineAgentTool.ts`. `InsightsService` binds the rollup reads through `scopedGapReads` in `gapRollup.ts`. The dispatcher's scope step is the module-level `scopeCall`.
  - **Raw-read helpers removed.** `loadEntitiesById` / `loadOutgoingMethods` (unscoped) left `src/mcp/contactRelations.ts`; `update-contact` reads its methods through the scope. `find-contacts` no longer passes the ignored `tags` (side finding, unchanged behaviour).
  - **`remove-relation`** requires only `relationshipService`: its relation and both endpoints are checked by `relation_id_args` before it runs.
  - **Verification.** typecheck, lint, check:circular, check:repo-coverage and validate-ipc-contracts are clean. Unit (`tests/unit` + `src`): all green except the known environmental files (`dependency-cve-floor`, `sqlite-types-resolution`, `sqlite-prebuild-packaging`, `verify-native-modules`, `ChatMessageRepository`, `OfflineQueueRepository`, `OfflineQueueService`). `npm run test:mcp` 365 passed. `tests/integration` (full): 2225 passed, failures only in `database-encryption-persistence` (sqlcipher native build) and `ensure-vec-entities-table` (no sqlite-vec), both environmental. The real-SQLite matrix test `tests/integration/mcp/agent-read-scope.integration.test.ts` (17 tests, both pack builders) was checked red by removing the sensitivity predicate (14 failures), then restored.

- 2026-11-22, loopback 1 (orchestrator, after D8):
  - **D8.** `AGENT_COMPANY_PROPERTY_KEYS` gains `headline` and `company_logo_url`; the output rule, the company-blind search check and the new gap strip all read it. Red first: the unit fixture and the real-SQLite seed give `vera` a headline and logo URL naming Acme; 4 unit and 2 integration tests failed before the change.
  - **Patches 2–8**, each red first: headless id-check throw caught (`checkIds`, stderr log by error name); hybrid → semantic scope hand-off test; bounded widening of the scoped vector window; gap rules read no hidden company text (rollup SQL strips the keys for hidden-employer contacts, per-contact via `ignore_property_keys`); `update-contact` refuses a non-blank company for a contact whose company is hidden, before any write, with the D3 company-failure text; `add-contact` logs a genuine failure's error name; scoped-null branches answer with `recordNotFoundResponse` (a visible non-Contact keeps "Contact not found"). Four existing tests that pinned "Contact not found" for a missing id were updated deliberately.
  - **Deferred:** DW-315 (visible non-Contact ids on `update-contact` / `add-note`), DW-316 (unmeasured cost of the scoped SQL and the D7 scan), first numbered DW-298/DW-299 from origin/dev's highest (DW-297) at write time, then renumbered when dev minted DW-298..306 (merge of 2026-11-23); then written as DW-307 / DW-308, and renumbered to DW-315 / DW-316 because dev already held DW-307 / DW-308.
  - **Unscoped SQL.** Re-captured after the patches: the 20 captured queries are byte-identical to the baseline extract.

## Spec Change Log

- 2026-11-22, loopback 1 (review pass 1, finding 1: intent gap IG-R1).
  - **User decision D8 ("Option A"):** `headline` and `company_logo_url` join the company-bearing keys stripped and ignored for a contact whose company is hidden; `job_title` stays. New residual R6.
  - **Amended:** the frozen Decisions (D8) and the named residuals (R6), by the user's decision.
  - **Known-bad state avoided:** a search on a private company's name returning a visible contact through its LinkedIn headline, and the headline coming back naming the company.
  - **KEEP:** everything built in pass 1. By orchestrator instruction the code was not reverted; D8 is a one-constant change (`AGENT_COMPANY_PROPERTY_KEYS`), and patches 2–8 were applied on top.

## Review Triage Log

Pass 1 (2026-11-22): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG). One intent gap stops the pass before patches: the patch and defer rows below are recorded, not applied, and the code is NOT reverted (orchestrator instruction: stop and report, do not revert). After the user answered IG-R1 (D8), D8 and patches 2–8 were applied with red-first tests and deferrals 9–10 written as DW-307 / DW-308 (now DW-315 / DW-316).

| #   | Finding                                                                                                                                                                                                                                                                                                                         | Verdict     | Evidence                                                                                                                                                                                                                                                        | Route                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 1   | Hidden-employer contacts still carry the company name in other denormalised keys: `headline` ("Engineer at Acme", written by `ContactCreationWorkflow.ts:572`, LinkedIn parser and extension payloads), `company_logo_url`, and keys spread from `contactData.properties`; search matches them and the output returns them (BH) | high        | `AGENT_COMPANY_PROPERTY_KEYS` is `company`, `company_name`, `company_id` only; `agentCompanyBlindPropertiesSql` and `applyCompanyRule` use that list; D2 lists only `company` / `company_name` and keeps `job_title`, so how wide the strip goes is not settled | intent_gap (IG-R1) → resolved by the user as D8 (2026-11-22, "Option A"); applied                                      |
| 2   | Headless `gated()`: a throw from `checkScopedArguments` (DB error after the probe) reaches the MCP SDK, which returns the raw error text; the ledger catches it (EC, BH, VG other)                                                                                                                                              | medium      | `registerCatalog.ts` `gated()` has no try around the check; `audit.ts:121-140` rethrows; the SDK turns a thrown tool error into its message                                                                                                                     | patch — applied (`registerCatalog.ts` `checkIds` + `logScopeFailure`)                                                  |
| 3   | `search-graph`'s semantic leg receives the scope only through `HybridSearchService`; no test puts a vector hit through the hybrid pipeline (VG)                                                                                                                                                                                 | medium      | Pre-verified by VG: `AgentReadService.test.ts:187-204` has no vector repo; integration has no sqlite-vec; `HybridSearchService.test.ts` has no scope case                                                                                                       | patch — applied (test `agentScopedRetrievers.test.ts` "review #3", red when the scope is dropped from the vector call) |
| 4   | Scoped semantic retriever over-fetches 2x then drops hidden hits, so it can return fewer than `limit` candidates while in-scope vectors remain (VG other)                                                                                                                                                                       | low         | `SemanticSearchService.ts:165` + `batchFetchEntities`; `agentScopedRetrievers.test.ts:84-85` pins a short result; frozen rule "a page is never short because of post-filtering"                                                                                 | patch — applied (`SCOPED_VECTOR_MAX_ROUNDS` = 5 doubling rounds)                                                       |
| 5   | `gap-analysis` tells a hidden employer exists: the rollup and per-contact presence read raw `properties.company` (`gapPresence.ts:104`, `GapAnalysisService.ts:388`), so such a contact gets `missing_company_relation` instead of `incomplete_role` and is listed by the What-to-Fix skip rule (BH, VG other)                  | medium      | Scoped relations drop the `works_at` edge but the company text is still read; D2's intent (no company leak, not even by name) has one reading                                                                                                                   | patch — applied (`GapRollupRepository.getContacts` scoped branch; `GapAnalysisOptions.ignore_property_keys`)           |
| 6   | `update-contact` with a visible `company` on a contact whose current employer is hidden ends the private `works_at` edge (`createWorksAtRelation(..., { isCurrent: true })`) (BH)                                                                                                                                               | medium      | D3 refuses only a hidden target company; the contact's own hidden employer is not checked; D3's wording ("a write that collides with a private record writes nothing") covers it                                                                                | patch — applied (`AgentReadService.hasHiddenCompany`; unit + real-SQLite test)                                         |
| 7   | `add-contact` maps every failure to `HANDLER_FAILED_MESSAGE` and its `catch {}` drops the cause without a log (BH)                                                                                                                                                                                                              | low         | Direct correction: log the error name (no text, no PII)                                                                                                                                                                                                         | patch — applied                                                                                                        |
| 8   | In-handler not-found texts (`Contact not found: <id>`) differ from the pre-check's `recordNotFoundResponse` for the scoped-null race and type mismatches (BH)                                                                                                                                                                   | low         | Not a leak of a hidden record (a visible non-Contact id is visible); fix is a direct text substitution in the scoped-null branches                                                                                                                              | patch — applied                                                                                                        |
| 9   | `update-contact` / `add-note` still accept visible non-Contact ids (Company, Tag, Note, …) (BH)                                                                                                                                                                                                                                 | medium      | Pre-existing (no type guard in `ContactUpdateWorkflow`, `addNote.ts`); hidden ids are now refused; not caused by this story                                                                                                                                     | defer — DW-315                                                                                                         |
| 10  | No benchmark or `EXPLAIN` for the scoped SQL (six correlated subqueries per relation) or the per-call D7 contact scan (BH)                                                                                                                                                                                                      | maybe-false | Would be medium if the scoped rollup or relation reads exceed the read budget at 10k contacts; settle with the 70.2 ledger benchmark run scoped                                                                                                                 | defer (unverified medium) — DW-316                                                                                     |
| 11  | Ended `has_*` relations of a Sensitive contact no longer hide their target (EC)                                                                                                                                                                                                                                                 | low         | Removing a contact method soft-deletes the Email/Phone when orphaned (`ContactUpdateWorkflow.ts:232-248`), so it is out of scope as non-current; a still-linked target belongs to another, visible owner                                                        | reject                                                                                                                 |
| 12  | `update-contact`'s replace sees only in-scope method rows, so an Email shared with a Sensitive contact cannot be removed and may be duplicated (EC, BH)                                                                                                                                                                         | low         | Needs one Email entity owned by both a visible and a Sensitive contact; no leak; the fix needs an unscoped write-side read path                                                                                                                                 | reject                                                                                                                 |
| 13  | `propose-contact` with an email owned by both a hidden and a visible contact may answer dismissed instead of `already_contact` (EC, BH)                                                                                                                                                                                         | low         | Needs a shared address; narrower only; fix changes the resolver contract                                                                                                                                                                                        | reject                                                                                                                 |
| 14  | Meeting / Call / Activity entities linked to a Sensitive contact stay visible and can carry its name or attendee email (EC, BH)                                                                                                                                                                                                 | low         | Builder default shown to the user on 2026-11-22 and not overridden: shared entities stay visible, only edges disappear; R4 covers free text                                                                                                                     | reject (intent: builder default)                                                                                       |
| 15  | Interim `repositoryManager` / `aiSuggestionRepository` reaches are unguarded raw reads (BH)                                                                                                                                                                                                                                     | false       | `tests/unit/mcp/catalog/catalogBindings.test.ts` pins exactly the two (tool, member) pairs (`record-interaction`, `propose-contact`) and may only shrink                                                                                                        | reject                                                                                                                 |
| 16  | Headless out-of-scope refusals are not audited (BH)                                                                                                                                                                                                                                                                             | false       | `installAuditLogging` wraps every registered handler, outside `gated()` (`audit.ts:113-140`), so refusals are recorded                                                                                                                                          | reject                                                                                                                 |
| 17  | `readNoteContent` re-checks scope for notes already filtered (BH)                                                                                                                                                                                                                                                               | low         | Defensive check on a public method; one extra indexed query per note                                                                                                                                                                                            | reject                                                                                                                 |
| 18  | Spec `in-review` while the tracker says `in-progress`; the Environment section forbids editing `sprint-status.yaml` (BH)                                                                                                                                                                                                        | false       | The workflow sets the spec `in-review` in step 04 and the tracker `review` in step 05; the Environment rule binds the implementation subagent, not the orchestrator                                                                                             | reject                                                                                                                 |
| 19  | `SKILL.md` `metadata.version` not bumped (BH)                                                                                                                                                                                                                                                                                   | false       | Rendered from `package.json` by `scripts/generate-mcp-skill.ts:26`                                                                                                                                                                                              | reject                                                                                                                 |
