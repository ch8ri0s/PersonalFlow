---
title: 'Story 69.3 — Define every agent command once, in a catalog'
type: 'feature'
created: '2026-10-27'
status: 'done'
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
- [x] `src/shared/agentSurface/agentSurfaceTypes.ts` -- add the `AssistantHostId` union (with reserved `legacy-unnamed`), `AgentErrorCode` (the nine codes plus `INVALID_INPUT`), and a typed error-result helper. Pure TS with no imports from services, so the proxy can import it later.
- [x] `src/mcp/catalog/{types,entries,index}.ts` -- `AgentToolClass`, `AgentProfile`, `AgentToolEntry`, the `AGENT_CATALOG` readonly array of 18 entries, and `getCatalogEntry(name)`, which throws on an unknown name.
- [x] `src/mcp/catalog/registerCatalog.ts` -- `registerCatalog(server, services, gate, profile)`: a pure enumeration that wraps each handler with the call-time class gate. Install an unknown-name refusal on the SDK's `tools/call` path.
- [ ] Plugins, tools, `server.ts`, `audit.ts`, `consent.ts`, `collectSkillCatalog.ts` -- rewire as described in the Code Map. Delete `deleteContact.ts` and the delete branch.
- [x] `tests/unit/mcp/catalog/*.test.ts` -- snapshot of names, input JSON schemas and descriptions; class, annotation and `directEligible` table; a test that no entry reaches `entityMergeService` or `deleteEntity`/`deleteRelation`; a drift test in both directions (catalog vs. what is registered); refusal and audit for retired and unknown names; the `remove-relation` `INVALID_INPUT` case; `serverInfo.version === package.json` version; a test that the non-service reaches equal exactly the four allowlisted pairs (`grep` of `services.(db|repositoryManager|aiSuggestionRepository)` under `src/mcp/plugins/**/tools`).

**Acceptance Criteria:**
- Given `npm run test:mcp`, when a catalog entry has no registration or a registration has no entry, then a drift test fails naming the orphan.
- Given a host calls `delete-contact` or `merge-contacts`, then the result is `NOT_AVAILABLE_TO_HOSTS` and one audit entry records reason "not available to hosts".
- Given read consent is off, when `tools/list` runs, then the full profile is listed, and a read call returns `TOOL_OFF`.

## Implementation Notes

- 2026-10-27, build agent: catalog in `src/mcp/catalog/` (`types`, `vocabularies`, `entries`, `handlers`, `handlerTypes`, `registerCatalog`, `index`). Shared `src/shared/agentSurface/agentSurfaceTypes.ts`. Each `register*` became a handler factory beside its tool; plugins register prompts only and declare no `requiredServices`. Audit metadata key `category` became `class`; a typed refusal is recorded as `error_code`. `SKILL.template.md` access and delete wording rewritten; SKILL regenerated (`npm run mcp:skill:gen` works again).
- The unknown-name refusal replaces the SDK `tools/call` handler through the private `_requestHandlers` map and delegates to it for registered names. An SDK upgrade could break this; the refusal tests pin it.
- Writer-lock refusals now surface as `TOOL_OFF` with the existing writer-lock message, since none of the ten codes fits better.
- `ended_on` stays optional in the Zod schema. If it were required, the SDK would reject the call before the handler and the spec's `INVALID_INPUT` message could never be sent. Its description says it is required.
- Compiled entry point is `dist-mcp/mcp/server.js`, not `dist-mcp/server.js` as the Verification section says.
- 2026-10-27, orchestrator fix after the build: `serverInfo` first imported `../../package.json`. In a packaged app that resolves to `app.asar.unpacked/package.json`, which does not exist, so the server would have failed to start for external clients. `build:mcp` now stamps the version into `dist-mcp/package.json`. `resolveServerVersion` reads that file first, then the repo root, and falls back to `0.0.0-unknown` instead of throwing. Verified on an isolated `app.asar.unpacked/dist-mcp` copy (reports `2.0.4`). The test unmocks `fs`.

## Review Triage Log

Pass 1 (2026-10-27): Blind Hunter, Edge Case Hunter, Verification Gap.

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | `catalogEntries` snapshot is git-ignored (`.gitignore:49` `*.snap`) | high | `git check-ignore` confirms. CI uses `updateSnapshot: none`, so the test fails on every PR | patch |
| 2 | Nothing checks that `build:mcp` stamps `version` into `dist-mcp/package.json` | medium | Reverting the script leaves every test green; packaged hosts would see `0.0.0-unknown` | patch |
| 3 | `handlers.ts:8` cites a nonexistent `catalogDrift.test.ts` | low | The file is absent; the drift test lives in `registerCatalog.test.ts` | patch |
| 4 | Skill tells agents to offer turning a class on in Settings | low | `grep mcp_allow src/renderer` finds nothing; only the master switch exists. The wording predates this change but was rewritten here | patch |
| 5 | `mcpConsentDefaults.ts` descriptions mention merges and delete tools | low | Lines 33 and 41. Merge was removed in #905 and delete in this change | patch |
| 6 | `remove-relation` title still says "Remove" | low | The tool only ends relations now. Title is display text, the name stays stable | patch |
| 7 | `endRelation` accepts any relation type and any date string | medium | `RelationshipCRUDService.endRelation:375` validates neither. Same before this change, but it is now write-gated (default on) instead of delete-gated (default off). Owned by Epic 77 (`epic-77…md:217`, AD-23) | defer |
| 8 | Handler `isError` results are audited as `succeeded` | medium | `recordInvocation` checks only thrown errors; handlers return `errorResponse` objects. Predates this change | defer |
| 9 | `server.ts` `main()` ordering (audit wrap before catalog) is untested | low | No test imports `main()`. Predates this change | defer |
| 10 | `remove-relation` default moved from delete-off to write-on without consent | false | Accepted in the frozen intent ("`remove-relation` is now write-gated") | reject |
| 11 | `slim` profile crashes boot (empty catalog throws) | false | No caller passes `slim` (`server.ts` registers `full`). An empty profile failing loudly is correct until 69.12 adds slim entries | reject |
| 12 | `TOOL_OFF` conflates the writer lock with consent | false | The Skill already says "the fix is closing the app, not changing Settings", and the message text differs per cause | reject |
| 13 | SDK private `_requestHandlers` could silently break | false | It fails loudly at boot (throws if the handler is missing), and the refusal tests pin it | reject |
| 14 | Registered-name set is frozen, so tools registered later are refused | false | Plugins register prompts only, and no tool is registered after `registerCatalog` | reject |
| 15 | `checkGate` can throw untyped | false | `readConsent` catches every settings error (`consent.ts:123-131`) | reject |
| 16 | Unknown-name audit stores the name's shape only | false | The frozen intent requires shape only | reject |
| 17 | `requires` is not checked at startup | low | `headlessInit` builds every required service. A guard adds branches for a state not shown reachable | reject |
| 18 | Missing `idempotentHint` / `openWorldHint` annotations | low | An enhancement, not a defect; the story fixes the annotation set | reject |
| 19 | Gate-vs-validation order and `CLASS_TO_GATE_CATEGORY` exhaustiveness untested | low | `Record<AgentToolClass, …>` makes the map exhaustive at compile time, and the order has no user-visible harm | reject |

## Verification

**Commands:**
- `npm run test:mcp && npx vitest run tests/integration/mcp` -- expected: all green
- `npm run typecheck && npm run lint` -- expected: clean
- `npm run build:mcp` -- expected: builds, and `dist-mcp/server.js` reports the `package.json` version
