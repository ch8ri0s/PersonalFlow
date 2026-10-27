---
title: 'Story 69.3 — Define every agent command once, in a catalog'
type: 'feature'
created: '2026-10-27'
status: 'in-progress'
baseline_commit: 'af7bf08a42b053c1e40bcca894db6e14eda99948'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-69-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Each agent tool is described in three places that drift: its plugin's `registerTool` call, `MCP_TOOL_CATEGORIES` in `audit.ts`, and the Skill, which replays registration through `collectSkillCatalog`. Registration also reads the consent gate, and `delete-contact` plus the delete branch of `remove-relation` are still reachable. The dispatcher (70.2) and proxy snapshot (70.5) need one static source.

**Approach:** Add `src/mcp/catalog/`, with one entry per tool: name, title, description, Zod input, class, profiles, MCP annotations, `directEligible`, and the services it needs. Registration enumerates the catalog. Audit and Skill read class from it, and consent moves to call time. Retire the delete surface. Add one shared module for `AssistantHostId` and the typed agent error codes.

## Boundaries & Constraints

**Always:**
- Classes follow AD-23: reads → `read`; `add-contact`, `update-contact`, `add-note`, `link-contacts`, `record-interaction` and `remove-relation` (end only) → `write`; `propose-contact` → `propose-only`.
- `directEligible: true` only for `add-note` and `record-interaction` (D2, 2026-10-27). The gate that enforces it is not built here.
- Annotations: `readOnlyHint: true` on reads; `destructiveHint: true` only on `update-contact` and `remove-relation`; `destructiveHint: false` on additive writes.
- Every entry is in profile `full`. Slim membership waits for 69.12.
- Registration must not read services or the gate. The interim gate maps class to the old category (`read`→read, `write`/`propose-only`→write) and runs at call time in one wrapper. A refused call returns a typed `TOOL_OFF` error.
- An unknown or retired name (`delete-contact`, `merge-contacts`, anything else) is refused with `NOT_AVAILABLE_TO_HOSTS` and audited with reason "not available to hosts". The audit stores the name's shape only, never its value.
- Behaviour changes are accepted:
  - with read consent off, read tools are still listed and are refused when called;
  - `remove-relation` is now write-gated and requires `ended_on`.

**Never:**
- No proxy, dispatcher, per-host grants, `AgentReadScope`, response filter or Skill-per-profile work. Those belong to 70.x, 71.x, 72.x and 69.11.
- No migration and no deletion of settings rows. `mcp_allow_delete` stays seeded but unused.
- Prompts stay out of the catalog.

**Decisions (Olivier, 2026-10-27):**
- **Service binding.** Define the `AgentSurfaceServices` interface now, with service members only: no `db`, no repositories, no `IDatabaseAccess`. Each entry declares `requires: readonly (keyof AgentSurfaceServices)[]`. Four interim tools reach past services, and a test allowlists exactly these, each with its exit story:
  - `record-interaction` → `repositoryManager` (exit: 78.1);
  - `update-contact` → `db` (exit: 70.2);
  - `crm-summary` → `db` (exit: 70.2);
  - `propose-contact` → `aiSuggestionRepository` (exit: 77.6).

  The allowlist may only shrink. A new non-service reach fails the test.
- **Spec size.** Keep the full spec (about 2,000 tokens; single goal).

</frozen-after-approval>

## Code Map

- `src/mcp/server.ts:84-118,164-167`: plugin loading, category gating, and the hard-coded `version: '0.1.0'`. Read the version from `package.json` (`resolveJsonModule` is on in `tsconfig.mcp.json`).
- `src/mcp/plugins/*/*.plugin.ts`: per-plugin `register(server, gate)` with `gate.allows(...)` branches. Replace these with catalog-driven registration.
- `src/mcp/plugins/*/tools/*.ts`: 19 `register*` functions. Each holds its schema, description and handler. Move the static parts into catalog entries and keep each handler beside its tool. Remove `checkGate` calls from the handlers.
- `src/mcp/plugins/contacts/tools/deleteContact.ts` and its tests: delete.
- `src/mcp/plugins/relationships/tools/removeRelation.ts`: drop the `deleteRelation` branch. A missing `ended_on` returns `INVALID_INPUT` ("Deleting a relation is done in the PersonalFLOW app").
- `src/mcp/audit.ts:73-104,165`: delete `MCP_TOOL_CATEGORIES` and the `?? 'read'` fallback, take class from the catalog, and throw on an unknown name. Keep `summarizeArgs` and the read-only sink unchanged.
- `src/mcp/consent.ts`: keep `loadToolGate`/`checkGate` for the interim call-time wrapper and drop `delete` from the category-to-gate path. Do not touch `CONSENT_DEFAULTS` (AD-25 replaces it in 77.6).
- `src/mcp/skill/collectSkillCatalog.ts`: read the catalog instead of replaying plugins and remove `?? 'read'`. Regenerate `src/mcp/skill/SKILL.md` and `skillContent.ts` through `renderSkill`/`renderContentModule` from a test runner, because `mcp:skill:gen` is broken (deferred-work 32.8 note).
- `src/mcp/types.ts`: `ServiceContainer` (headless) must structurally satisfy `AgentSurfaceServices`.
- Tests:
  - `tests/unit/mcp/audit.test.ts` (both-direction drift guard against the old map): rewrite against the catalog;
  - `tests/unit/mcp/plugins/**`: update registration expectations;
  - `tests/unit/mcp/skill/skillSync.test.ts`: guards regenerated content;
  - `tests/integration/mcp/*`: keep green.

## Tasks & Acceptance

**Execution:**
- [ ] `src/shared/agentSurface/agentSurfaceTypes.ts` -- add the `AssistantHostId` union (with reserved `legacy-unnamed`), `AgentErrorCode` (the nine codes plus `INVALID_INPUT`), and a typed error-result helper. Pure TS with no imports from services, so the proxy can import it later.
- [ ] `src/mcp/catalog/{types,entries,index}.ts` -- `AgentToolClass`, `AgentProfile`, `AgentToolEntry`, the `AGENT_CATALOG` readonly array of 18 entries, and `getCatalogEntry(name)`, which throws on an unknown name.
- [ ] `src/mcp/catalog/registerCatalog.ts` -- `registerCatalog(server, services, gate, profile)`: a pure enumeration that wraps each handler with the call-time class gate. Install an unknown-name refusal on the SDK's `tools/call` path.
- [ ] Plugins, tools, `server.ts`, `audit.ts`, `consent.ts`, `collectSkillCatalog.ts` -- rewire as described in the Code Map. Delete `deleteContact.ts` and the delete branch.
- [ ] `tests/unit/mcp/catalog/*.test.ts` -- snapshot of names, input JSON schemas and descriptions; class, annotation and `directEligible` table; a test that no entry reaches `entityMergeService` or `deleteEntity`/`deleteRelation`; a drift test in both directions (catalog vs. what is registered); refusal and audit for retired and unknown names; the `remove-relation` `INVALID_INPUT` case; `serverInfo.version === package.json` version; a test that the non-service reaches equal exactly the four allowlisted pairs (`grep` of `services.(db|repositoryManager|aiSuggestionRepository)` under `src/mcp/plugins/**/tools`).

**Acceptance Criteria:**
- Given `npm run test:mcp`, when a catalog entry has no registration or a registration has no entry, then a drift test fails naming the orphan.
- Given a host calls `delete-contact` or `merge-contacts`, then the result is `NOT_AVAILABLE_TO_HOSTS` and one audit entry records reason "not available to hosts".
- Given read consent is off, when `tools/list` runs, then the full profile is listed, and a read call returns `TOOL_OFF`.

## Verification

**Commands:**
- `npm run test:mcp && npx vitest run tests/integration/mcp` -- expected: all green
- `npm run typecheck && npm run lint` -- expected: clean
- `npm run build:mcp` -- expected: builds, and `dist-mcp/server.js` reports the `package.json` version
