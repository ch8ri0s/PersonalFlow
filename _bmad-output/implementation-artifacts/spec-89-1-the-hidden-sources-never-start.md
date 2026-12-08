---
title: 'Story 89.1 — The hidden sources never start'
type: 'feature'
created: '2026-12-08'
status: 'in-review'
baseline_commit: '1ab080610917d0cfc5b14e3e22ccc7369e991858'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-89-only-supported-sources.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-89-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Gmail, the LinkedIn extension, calendar and Outlook still start on every launch: their plugins run `onLoad` (schedulers, OAuth routes, IPC channels), core handler groups for them register, and startup backfills/scans touch them. The Contact-Focused Release hides them for everyone (FR-L7, FR-L8, AD-31), and a stored `plugin.<name>.enabled=true` must not bring one back.

**Approach:** One build-time list `HIDDEN_SOURCES` in `src/shared/hiddenSources.ts`, read by every main-process startup site: `PluginRegistry` (given the list by the composition root, checked before the context factory and the `enabled` setting), the LinkedIn-tab and email-tag handler groups, the external-connector loader, the deep Gmail pre-scan, the consent backfill and the shared OAuth callback server. Code stays in the tree; no data is touched.

## Boundaries & Constraints

**Always:** the list is a constant, not a setting; `PluginRegistry` cannot override it; hidden plugins get no `PluginContext` built; provenance and strength handlers (same function as email-tag) stay registered; Apple Contacts and every non-hidden channel still register; graph data from hidden sources is kept and editable (FR-L10).

**Never:** delete hidden code, migrations or data; revoke credentials or withdraw consent (AD-32 / Epic 94); renderer changes or the renderer IPC channel (89.2); Suggestions scan (89.3); catalog/Skill text (89.4).

## I/O & Edge-Case Matrix

| Scenario             | Input / State                                                    | Expected Output / Behavior                                                                                                         | Error Handling |
| -------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Boot, list active    | default build                                                    | gmail/linkedin/calendar/outlook: no `onLoad`, status `hidden`; apple-contacts loads                                                | N/A            |
| Stored override      | `plugin.gmail.enabled=true`                                      | Gmail still not loaded; settings never read for it                                                                                 | N/A            |
| Handler boot         | list active                                                      | no channel containing `gmail`/`linkedin`/`calendar`/`outlook`, no `kg:workflow:runEmailTagExtraction`; provenance/strength present | N/A            |
| List inactive (test) | list mocked empty                                                | today's behaviour, all families registered                                                                                         | N/A            |
| External connector   | `metadata.name` = `gmail`/`Outlook`, or `sourceType: 'calendar'` | skipped with a log line                                                                                                            | N/A            |
| Deep scan flag       | `gmail_deep_scan_pending=true`                                   | prelude returns; flag left as is                                                                                                   | N/A            |
| Consent backfill     | connected Gmail Integration entity + Mac import                  | no Gmail grant; Mac grandfathered; seal written                                                                                    | N/A            |
| Plugin health        | hidden plugins                                                   | no health row                                                                                                                      | N/A            |

</frozen-after-approval>

## Code Map

- `src/shared/hiddenSources.ts` (new) -- `HIDDEN_SOURCES` (`as const`), `HiddenSource`, `isHiddenSource(name)`; pure (renderer imports it in 89.2).
- `src/plugins/core/PluginRegistry.ts` -- `loadAll` reads `enabled` setting (defaults enabled); add constructor option `hidden`, checked first.
- `src/plugins/core/types.ts:39` -- `PluginStatus` union; add `'hidden'`.
- `src/electron/initialization/integration-services.ts` -- composition root: `new PluginRegistry()` + 5 `register` calls; stale log line names all plugins.
- `src/main/initialization/InitializationManager.ts:120-185` -- `registerPluginHealth` marks non-`loaded` FAILED.
- `src/electron/handlers/registerHandlers.ts:357-380` -- constructs `LinkedInTabBrowserService` and registers LinkedIn tab handlers.
- `src/electron/handlers/registerHandlerGroups.ts` `registerEmailTagAndProvenanceHandlers` -- gate only the email-tag `registerAndLog` (serves gmail + calendar).
- `src/electron/connectorInit.ts` `loadExternalConnectors` -- filter after import on `metadata`.
- `src/services/kg/workflows/DuplicateScanDeepGmail.ts` `maybeRunDeepGmailScan` -- early return; `ElectronAdapter.getGmailScanService` reads `plugin.scanService` regardless of load.
- `src/electron/initialization/consent-backfill.ts` `grandfatherGmail` -- skip when hidden.
- `src/main/index.ts:316` -- `startOAuthCallbackServer` (port 8080); only users: LinkedIn plugin routes, legacy Google `/oauth/callback`. Gate on any of gmail/calendar/linkedin visible (helper in `hiddenSources.ts`, since `main/index.ts` is coverage-excluded).
- Tests: `tests/unit/plugins/core/PluginRegistry.test.ts`, `tests/unit/electron/initialization/integration-services.registration.test.ts`, `tests/unit/handlers/registerHandlers.test.ts` (email-tag wiring tests mock the list empty), `tests/unit/main/initialization/*`, consent-backfill and DuplicateScanDeepGmail tests, `connectorInit` tests.

## Tasks & Acceptance

**Execution:**

- [x] `src/shared/hiddenSources.ts` -- list, predicate, `areAllHidden(sources)`, `shouldStartOAuthCallbackServer()` -- one list (AD-31).
- [x] `src/plugins/core/{types,PluginRegistry}.ts` -- `'hidden'` status; `new PluginRegistry({ hidden })`; skip before `contextFactory`.
- [x] `src/electron/initialization/integration-services.ts` -- pass `HIDDEN_SOURCES`; fix log line.
- [x] `src/main/initialization/InitializationManager.ts` -- skip `hidden` in plugin health.
- [x] `src/electron/handlers/registerHandlers.ts`, `registerHandlerGroups.ts` -- gate LinkedIn tab (incl. browser service construction) and email-tag registration.
- [x] `src/electron/connectorInit.ts`, `DuplicateScanDeepGmail.ts`, `consent-backfill.ts`, `src/main/index.ts` -- skip hidden.
- [x] `tests/unit/architecture/hidden-sources-boot.test.ts` (new) -- AD-20 gate: real handler registration functions + real plugin classes with a recording factory; asserts no hidden family (substring match) and positive control; negative control with the list mocked empty.
- [x] Unit tests for each gate, both branches (Stryker on IPC files).

**Acceptance Criteria:**

- Given the default build, when the app starts, then no hidden plugin `onLoad`, scheduler, OAuth route, LinkedIn tab or email-tag handler, external hidden connector, deep Gmail scan or OAuth callback server runs.
- Given earlier imported hidden-source data, when the user opens and edits it, then it shows and saves normally (no data path changed).
- Given the CI boot test with the list active, when it enumerates channels, then no hidden family is registered and the composition-root gate test passes.

## Implementation Notes

- The OAuth-callback gate lives in `src/electron/oauthCallbackServer.ts` as `startOAuthCallbackServerForVisibleSources()` rather than inline in `src/main/index.ts`: the inline `if` pushed `main/index.ts` over the 500-line `max-lines` limit, and the helper is unit-testable (main is coverage-excluded).
- `tests/helpers/hiddenSourcesMock.ts` switches the list per test (`setHiddenSources` / `resetHiddenSources`). Existing suites that pin today's Gmail/LinkedIn/calendar behaviour (`registerHandlers.test.ts`, consent backfill, deep scan, `consent-audit-atomicity` integration) run with the list inactive, so the hidden code keeps its coverage and still works if un-hidden.
- `LinkedIn tab` registration was extracted into `registerLinkedInTabGroup()` in `registerHandlers.ts` so `registerHandlersWithFactory` stays small.
- Composition-root log line now lists the loaded plugins instead of a hard-coded set that named hidden sources.
- Side effect (not changed here): `pflow` CLI `detectMode()` pings `/api/linkedin/health` on port 8080, so it now always reports `standalone` while the app runs. The CLI opens the DB itself in both modes; only the reported `mode` field changes.
- Interim until 89.2: renderer Settings → Integrations still calls `gmail:*`/`linkedin:*`/`calendar:*`/`outlook:*` status channels when opened; each call is in a try/catch and shows the card as not connected.

## Spec Change Log

## Review Triage Log

## Design Notes

Hidden plugins stay registered (status `hidden`) so `getPlugin('gmail')` consumers keep their `status === 'loaded'` checks and the inventory stays inspectable. The email-tag group is skipped only when both gmail and calendar are hidden, matching what it serves. The deep-scan flag is left untouched so a future un-hide still runs the one-time scan. Calendar is hidden "for every provider", so external connectors with `sourceType: 'calendar'` are skipped too.

## Verification

**Commands:**

- `npm run typecheck` -- no errors
- `npm run lint` -- no errors
- `npx vitest run tests/unit/architecture tests/unit/plugins/core tests/unit/electron tests/unit/handlers tests/unit/main tests/unit/services/kg/workflows` -- pass
- `npm run validate:ipc` -- pass (no channel added)
