---
title: '69.3 — Define every agent command once, in a catalog'
type: 'refactor'
created: '2026-10-18'
status: 'in-review'
baseline_commit: 'da8234e5fa277f1fda8fd480d86f5199abb84f03'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-69-context.md'
  - '{project-root}/src/services/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Tool facts live in three places that drift: each `register*` call (name, schema, description), `MCP_TOOL_CATEGORIES` in `audit.ts` (class), and plugin `register()` bodies (consent gating at registration). Hosts get no `readOnlyHint`/`destructiveHint`, and delete tools are still on the surface, against AD-23. This is the Spark Desktop "one `spark tools` catalog → skill + MCP" pattern, which PersonalFLOW lacks.

**Approach:** Add `src/mcp/catalog/`, where each tool is one service-free descriptor (name, title, description, Zod input, class, profiles, annotations). A separate handler binding maps each catalog name to a handler of `(AgentSurfaceServices, args)`. Server registration, the audit wrapper and the SKILL.md collector all read this catalog. Remove the delete surface, and define host ids and agent error codes once.

## Boundaries & Constraints

**Always:**
- Class union: `read | write | propose-only | merge | dismiss-proposal`. Mapping to today's gate (until 71.3): read→`read`, everything else→`write`.
- Annotations: read ⇒ `readOnlyHint: true`. `update-contact`, `remove-relation` ⇒ `destructiveHint: true`. Other writes ⇒ `destructiveHint: false`.
- Registration enumerates the profile's catalog without reading services or the gate. Consent and the writer lock are checked at call time, in one wrapper, not per tool.
- An unknown tool name throws, in both the audit path and the skill path. Never fall back to `'read'`.
- `serverInfo.version` comes from `package.json`.
- `src/mcp/catalog/**` imports only `zod` and `src/shared/agentSurface.ts`, never services, repositories or tool files. The 70.5 proxy bundles it. An architecture test pins this.

**Never:**
- Construct the dispatcher, proxy, ledger socket or `AgentSurfaceServices` builder (70.x).
- Add per-host consent (71.3) or route writes through proposals (77.x).
- Change prompts. They stay plugin-registered and ungated.
- Change any tool's output shape, except removing the delete branch.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Read call | `get-contact {id}` | same result as today; audited with class `read` | — |
| Write with consent revoked | `mcp_allow_write=false`, `add-note` | tool is listed; the call is refused | existing "disabled in Settings" error, audited |
| Retired name | `delete-contact`, `merge-contacts`, any unregistered name | not in `tools/list`; the call is refused | `NOT_AVAILABLE_TO_HOSTS`, audited with reason "not available to hosts" |
| End relation | `remove-relation {relation_id, ended_on}` | relation ended | — |
| Delete via remove-relation | `remove-relation {relation_id}` | no deletion | `INVALID_INPUT`: "deleting a relation is done in the app" |

## Decisions (Olivier, 2026-10-18)

- **D1 — Transitional service field.** `AgentSurfaceServices` has no `db`, repositories or `transactionManager`, plus one transitional `legacyDataAccess` field (`db`, contact-interaction repository, `aiSuggestionRepository`). An architecture test limits its consumers to `crmSummary.ts`, `updateContact.ts`, `recordInteraction.ts` and `proposeContact.ts`. Removal is ledgered for 70.2.
- **D2 — Slim set.** `find-contacts`, `get-contact`, `get-network`, `search-graph`, `crm-summary`, `add-note`, `propose-contact`. All entries are in `full`.
- **D3 — Scope.** The full spec is kept (about 2,000 tokens), including the gap-analysis doc refresh.

</frozen-after-approval>

## Code Map

- `src/mcp/server.ts` -- boot, `loadPlugins`, hard-coded `version: '0.1.0'`; becomes catalog registration + version from `package.json`.
- `src/mcp/types.ts` -- `ServiceContainer`, `MCPPlugin`; add `AgentSurfaceServices` (narrowed). Keep `ServiceContainer` for `headlessInit`.
- `src/mcp/plugins/*/tools/*.ts` (19 files) -- each `registerX(server, services, gate)` becomes an exported handler `(services: AgentSurfaceServices, args) => Promise<CallToolResult>`. The descriptor (name/title/description/schema) moves to the catalog, and bodies move unchanged.
- `src/mcp/plugins/*/*.plugin.ts` -- tool registration and `gate.allows` branches removed. Plugins keep prompts only.
- `src/mcp/audit.ts` -- delete `MCP_TOOL_CATEGORIES` and the `?? 'read'` fallback. Class comes from the catalog. Add a refusal path that records the reason.
- `src/mcp/consent.ts` -- `checkGate` reused by the single call-time wrapper. `ToolCategory`/`mcp_allow_delete` stay until 71.3 (ledgered).
- `src/mcp/skill/collectSkillCatalog.ts` -- read the catalog directly. The recorder replay stays only for prompts. Column becomes class. Regenerate `SKILL.md`.
- `src/mcp/plugins/contacts/tools/deleteContact.ts`, its test -- delete.
- `src/mcp/plugins/relationships/tools/removeRelation.ts` -- end-only; `ended_on` required at the handler level with a typed `INVALID_INPUT`.
- `tests/unit/mcp/audit.test.ts`, `tests/unit/mcp/skill/*.test.ts`, plugin tests -- rewritten against the catalog.
- Do not touch: `headlessInit.ts`, `stdioGuard*`, `utils.ts` response helpers, renderer.

## Tasks & Acceptance

**Execution:**
- [x] `src/shared/agentSurface.ts` -- `AssistantHostId` union (incl. reserved `legacy-unnamed`), `AgentErrorCode` union + `agentError(code, message)` helper -- AR-29: single module for proxy, dispatcher and renderers.
- [x] `src/mcp/catalog/types.ts` -- `ToolClass`, `ToolProfile`, `CatalogEntry` (descriptor only), `toolCategoryForClass`.
- [x] `src/mcp/catalog/index.ts` -- `AGENT_CATALOG` (ordered descriptors), `catalogEntry(name)` (throws on unknown), `catalogForProfile(profile)`.
- [x] `src/mcp/types.ts` -- `AgentSurfaceServices` (narrowed, D1).
- [x] `src/mcp/toolHandlers.ts` -- `TOOL_HANDLERS: Record<CatalogName, ToolHandler>` built from the tool files.
- [x] `src/mcp/registerCatalog.ts` -- registers each profile entry with annotations and its bound handler. Wraps the call: Zod-validated by the SDK, then gate/writer-lock (for non-read), then handler. Installs the unknown-tool refusal.
- [x] tool files -- convert to entries; delete `deleteContact.ts`; `removeRelation.ts` end-only.
- [x] plugins, `server.ts`, `audit.ts`, `collectSkillCatalog.ts`, `renderSkill.ts`, `SKILL.md` -- rewire as in Code Map.
- [x] `tests/unit/mcp/catalog/*.test.ts` -- snapshot (names, JSON input schemas, descriptions); annotations rule; class rule; drift test both ways (catalog name without a handler / handler without a catalog name); catalog import-boundary test; no entry reaches merge or delete services (`deleteEntity`, `deleteRelation`, `EntityMergeService`); retired names refused with `NOT_AVAILABLE_TO_HOSTS` and audited; `remove-relation` without `ended_on` → `INVALID_INPUT`; version equals `package.json`.
- [x] `docs/00-vision/2026-09-25-spark-desktop-agent-integration-analysis.md` §4 -- refresh the gap table against `program-assistant-front-end.md` story numbers and statuses, and the code after this story.
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- ledger: retire `mcp_allow_delete` + `ToolCategory` (71.3); remove `legacyDataAccess` (70.2).

**Acceptance Criteria:**
- Given `npm run test:mcp`, when a tool exists without a catalog entry or an entry without a registered tool, then a drift test fails naming the orphan.
- Given the regenerated `SKILL.md`, when `skillSync.test.ts` runs, then it matches the catalog byte-for-byte and lists no delete tool.

## Implementation Notes

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter, edge-case-hunter, verification-gap):

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | `appVersion()` requires `../../package.json`; the packaged server runs from `app.asar.unpacked/dist-mcp/mcp/`, where it resolves to an un-unpacked file (edge, verif-gap, blind) | high | `mcpLaunchConfig.ts:60-71` + `electron-builder.config.cjs:116-124`: `package.json` is not in `asarUnpack`, so startup throws | patch |
| 2 | `RegisterCatalogOptions.auditLog` optional; dropping it from `server.ts` silently stops refusal audit (verif-gap) | medium | `registerCatalog.ts` `if (auditLog)`; no test drives `server.ts` wiring | patch |
| 3 | Refusal audit writes the agent-chosen tool name (≤100 chars) and raw arg key names verbatim (edge, blind) | medium | `recordRefusal` → `description` + `metadata.tool`, `summarizeArgs(raw)` unbounded; breaks "scope only, never content" | patch |
| 4 | `remove-relation` checks `ended_on.trim()` but passes the untrimmed value, with no date-format check (edge, blind) | medium | handler passes `ended_on`, not trimmed; description promises YYYY-MM-DD | patch |
| 5 | No `openWorldHint`; MCP default `true` labels local CRM tools as open-world (blind) | low | entries set only read/destructive hints | patch |
| 6 | SKILL.md says "Nothing on this connection deletes" while `update-contact` can remove emails, phones and tags (blind) | low | `updateContact.ts` remove ops | patch |
| 7 | ADR-013 still describes `mcp_allow_delete` → `delete-contact`/`remove-relation`, and restart-to-grant (blind) | low | ADR-013 §~139-162 | patch |
| 8 | `consent.ts` docs still describe registration-time gating and write/delete (blind) | low | `allows()` now only feeds a log line | patch |
| 9 | Story status disagrees across spec, sprint-status and the vision doc (blind) | low | handled when step-05 syncs to `review` | patch (step-05) |
| 10 | Consent/writer-lock refusals don't carry typed codes (blind) | medium | `checkGate` returns untyped text; typed refusal path belongs to the 70.2 dispatcher / 71.3 gate | defer |
| 11 | Numeric inputs (`limit`, `max_depth`) have no schema bounds (blind) | low | pre-existing schemas moved verbatim; handlers clamp | defer |
| 12 | Refusals of made-up names have no rate limit (blind) | medium | AD-22 rate limits are the 70.2 dispatcher's | defer |
| 13 | `ended_on` not range-checked against `[valid_from, today]` (AD-23) | medium | pre-existing; `RelationshipCRUDService.endRelation` does no range check | defer |
| 14 | `remove-relation` moved from default-off `delete` to default-on `write` consent (blind) | false | intended: frozen class rule (AD-23 write); only the end branch remains | reject |
| 15 | `merge` / `dismiss-proposal` map to `write` (blind) | false | the frozen mapping says so; no entry carries those classes; their grant lines are 71.3 | reject |
| 16 | No-delete guard is a name grep (blind) | low | real but the stronger guard is the 70.2 service pack; fix is more than a direct correction | reject |
| 17 | `interceptCallTool` leaves the patch installed with an empty catalog (edge) | false | `AGENT_CATALOG` is a non-empty constant and both profiles are non-empty (pinned by catalog.test) | reject |
| 18 | Removing `hasRequiredServices` turns missing services into per-call TypeErrors (edge) | false | `headlessInit.ts:85-131` always constructs every service the tools use | reject |
| 19 | Unknown-name guard breaks silently on an SDK upgrade (blind) | false | `registerCatalog.test.ts` drives the real `McpServer` over `InMemoryTransport` | reject |
| 20 | `require` in `appVersion` breaks under tsx/ESM `mcp:skill:gen` (blind) | false | ran `npm run mcp:skill:gen`: succeeds, output byte-identical | reject |
| 21 | Redundant `catalogEntry` lookup; plugins keep `version = '0.1.0'` (blind) | low | cosmetic | reject |

## Design Notes

Descriptor and handler are split so the catalog stays bundleable in the proxy (no service imports). Handlers stay plain functions of `(services, args)`, so they unit-test without an `McpServer`:

```ts
// src/mcp/catalog/entries/contacts.ts
export const getContact = defineEntry({
  name: 'get-contact', title: 'Get Contact', description: '…',
  inputSchema: { id: z.string().describe('Contact entity ID') },
  class: 'read', profiles: ['full', 'slim'], annotations: { readOnlyHint: true },
});
// src/mcp/toolHandlers.ts
export const TOOL_HANDLERS = { 'get-contact': getContactHandler, … } satisfies Record<CatalogName, ToolHandler>;
```

Registration of every profile entry, regardless of consent, is deliberate (AD-25: consent is evaluated per call). A granted category no longer needs a host restart.

## Verification

**Commands:**
- `npm run test:mcp` -- expected: all pass, including the new catalog tests.
- `npm run typecheck && npm run lint` -- expected: clean.
- `npm run build:mcp` -- expected: builds; `dist-mcp` resolves `package.json` for the version.
- `npx vitest run tests/integration/mcp` -- expected: pass.
