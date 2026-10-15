---
title: 'Honest consent history — fail on query failure, mark corrupt audit rows (DW-181, DW-183)'
type: 'bugfix'
created: '2026-10-15'
status: 'done'
baseline_revision: 'f042be57213785e706e3305dbb9c7edd67eb48bf'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: ['oversized']
deferred:
  - summary: >-
      PR CI never runs tests/integration/plugins/consent-revoke-gate.test.ts, the real-SQLite consent grant/revoke/history suite.
    evidence: |-
      The `Integration (related)` job runs `vitest related --run --project node-db` (.github/workflows/optimized-unified-ci-cd.yml:402), but vitest.config.ts:227 excludes the file from `node-db` and lists it only under `node-db-isolated` (vitest.config.ts:248). It therefore runs only nightly (`test:ci:full`) or locally, even when a PR touches ConsentService. Pre-existing CI configuration, not caused by this change; verified locally that the file passes 36/36 under `--project node-db-isolated`.
    location: >-
      .github/workflows/optimized-unified-ci-cd.yml:402
    severity: medium
---

<intent-contract>

## Intent

**Problem:** `ConsentService.getConsentHistory` never checks `queryResult.success`, so a failed AuditLog query becomes `{ success: true, data: [] }` — a storage failure reported as "no audit trail" (DW-181). It also reports any row whose `metadata_json` is missing, unparseable or lacks an action as a `grant`, and passes unknown action strings and non-array scopes through unvalidated (DW-183).

**Approach:** Route the history read through the same failure guard `ensureAuditEntry` uses, so a failed query fails the `ServiceResult`. Decode each row's metadata strictly against `ConsentAuditAction`; a row that does not decode is kept, flagged `unreadable: true` with `action: null`, and logged with a greppable marker, never reported as a `grant`.

## Boundaries & Constraints

**Always:** One query+guard helper shared by `ensureAuditEntry` and `getConsentHistory` (same error text: `Consent audit query failed for <type>: <error>`). Readable rows keep today's shape and order (`id`, `integration_type`, `action`, `scopes`, `timestamp` from `properties.timestamp || created_at`). Every corrupt row is logged once with an exported marker constant plus `audit_id` and `integration_type` — never the raw metadata content. The new decoder is a pure module (no I/O, no logging), like `consentInterlock.ts`. `ConsentService.ts` stays under the 500-line ESLint `max-lines` limit (currently 482).

**Never:** Do not edit the deferred-work ledger. Do not change `ensureAuditEntry`'s matching semantics (it stays lenient on scopes) or any write path. Do not reuse the DW-193 compensation logic from `e6017be82`. Do not skip/drop corrupt rows, default their action, or fail the whole history because one row is corrupt. Do not edit `privacyHandlers.ts` (it already throws on `!success`).

## I/O & Edge-Case Matrix

| Scenario           | Input / State                                                           | Expected Output / Behavior                                                            | Error Handling              |
| ------------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------- |
| Valid rows         | metadata `{"action":"grant"                                             | "revoke"                                                                              | "grandfather"               | "decline","scopes":[strings]}` | entry with that action and scopes; no `unreadable` key | none |
| Query failure      | `queryEntities` → `{ success:false, error }` (or non-success/undefined) | `success:false`, error contains `Consent audit query failed for <type>` and the cause | thrown inside `safeExecute` |
| Missing metadata   | `metadata_json` absent / `null` / `''`                                  | entry `{ action:null, scopes:[], unreadable:true }`, id + timestamp kept              | `logger.warn` with marker   |
| Malformed metadata | not JSON; JSON that is not an object (`null`, `"grant"`, `[]`)          | same unreadable entry                                                                 | `logger.warn` with marker   |
| Unknown action     | `{"action":"approve","scopes":[]}` or no `action` key                   | same unreadable entry                                                                 | `logger.warn` with marker   |
| Bad scopes         | valid action, `scopes` missing, not an array, or holding a non-string   | same unreadable entry                                                                 | `logger.warn` with marker   |
| Mixed              | valid + corrupt rows                                                    | `success:true`, every row returned in query order, only corrupt ones flagged          | one warn per corrupt row    |

</intent-contract>

## Code Map

- `src/services/kg/privacy/ConsentService.ts` -- the change. `ConsentAuditAction` type L48 (move to the new module, re-export with `export type { … } from`; no other file imports it); `AUDIT_ACTION_VERB` L54 stays (typed `Record<ConsentAuditAction, string>`, keeps compile-time exhaustiveness); `DUPLICATE_CONSENT_MARKER` L136 (pattern for the new exported marker); `ConsentAuditEntry` L203-209 (make `action: ConsentAuditAction | null`, add `unreadable?: boolean`, doc it like `IntegrationConsent.unreadable` L180-192); `ensureAuditEntry` L416-450 (its query + `success !== true` guard L421-436 becomes the shared private helper); `getConsentHistory` L565-608 (no guard; `'grant'` defaults L582/L587; unvalidated `scopes` L588).
- `src/services/kg/privacy/consentAuditMetadata.ts` (new) -- pure leaf: `CONSENT_AUDIT_ACTIONS` tuple, `ConsentAuditAction` derived from it, `decodeConsentAuditMetadata(raw: unknown): { action; scopes } | null`. Reuse the parse shape of `parseAuditMetadata` from `git show e6017be82:src/services/kg/privacy/consentAuditIntegrity.ts`, but reject non-string scope elements instead of filtering them. Do NOT copy `compensateConsentWrite`/`buildRestorePayload`.
- `src/utils/extractEntities.ts:16` -- returns `[]` for any result without `data`; this is why the guard must run first.
- `src/services/kg/privacy/AuditLogService.ts:88-108` -- `logEvent` stores `metadata_json` as a string or `null`. Other `consent_change` writers (`settingsHandlers.ts:151` integration `mcp`, `TelemetryService.ts:363` integration `telemetry`) can never match: `integrationTypeSchema` (`featureSchemas.ts:80`) only admits real `IntegrationType` values. Every ConsentService writer since `57c857a6f` writes `{action, scopes:string[]}`, so strict decoding flags no legitimate row.
- `src/electron/handlers/migrated/privacyHandlers.ts:204-216` -- read-only: `kg:privacy:getConsentHistory` throws on `!success`. No preload/renderer consumer (`grep -ri consenthistory src/main src/renderer` is empty).
- `tests/unit/services/kg/ConsentService.test.ts` -- `describe('getConsentHistory')` L601-660 (mocked `queryEntities`, `logger` mocked at L15); grandfather history test ~L1250-1272.
- `tests/unit/handlers/privacyHandlers.test.ts` -- real `ConsentService` over mocked `kgEntityService` (L35-77); history handler test L262-271 has no failure case.
- `tests/integration/privacy/audit-log-filter-allowlist.test.ts` -- real SQLite; `insertAudit` helper L37-47 writes raw AuditLog rows.

## Tasks & Acceptance

**Execution:**

- `src/services/kg/privacy/consentAuditMetadata.ts` -- create the pure decoder module -- one strict source for "what a stored audit row says".
- `src/services/kg/privacy/ConsentService.ts` -- import/re-export the action type; add an exported `CORRUPT_CONSENT_AUDIT_MARKER`; widen `ConsentAuditEntry`; extract the private `queryConsentAuditRows(integrationType)` helper (query + guard + `extractEntitiesFromResult`) and use it in `ensureAuditEntry` and `getConsentHistory`; map rows through a module-level `toConsentAuditEntry` that returns the decoded entry or logs the marker and returns the unreadable entry; update the `getConsentHistory` doc comment -- closes DW-181 and DW-183.
- `tests/unit/services/kg/ConsentService.test.ts` -- add tests for every I/O matrix row (use `it.each` for the malformed/unknown/bad-scope variants), asserting the marker warn and that valid rows carry no `unreadable` key -- the unit coverage the intent asks for.
- `tests/unit/handlers/privacyHandlers.test.ts` -- add: query failure makes `kg:privacy:getConsentHistory` reject with the audit-query error; a corrupt row comes back over the channel as `unreadable: true`, `action: null` -- observes the outermost surface.
- `tests/integration/privacy/audit-log-filter-allowlist.test.ts` -- add one `it` that inserts corrupt `gmail` `consent_change` rows into real SQLite and asserts they come back unreadable next to the two valid rows -- proves the decoder against the real stored shape.

**Acceptance Criteria:**

- Given the AuditLog query fails, when `kg:privacy:getConsentHistory` is invoked, then it rejects with an error naming the audit-query failure instead of resolving to an empty history.
- Given a stored `consent_change` row with corrupt metadata, when `kg:privacy:getConsentHistory` is invoked, then the row is returned with `unreadable: true` and `action: null`, never as `grant`, and the healthy rows are unchanged.
- Given the change, when typecheck, lint, `check:circular` and the listed tests run, then all pass.

## Spec Change Log

## Review Triage Log

### 2026-10-15 — Review pass

- verdicts: 24 findings — high 0, medium 1, low 18, false 5, maybe-false 0
- findings:
  - `[low]` `[reject]` (blind) Handler test calls the raw config handler, so the AC "rejects at the channel" is checked one layer in — true: the real `IPCHandlerFactory` catches the throw and resolves `{ success:false, code:'INTERNAL_ERROR' }` with a sanitized message (`ipcHandlerFactory.ts:313-357`). The read still fails instead of returning an empty history, which is what the intent asks ("fail the ServiceResult"; the handler "already throws on !success"). No user harm; the fix is a spec-wording edit or a new factory-level harness.
  - `[low]` `[patch]` (blind) `ensureAuditEntry` keeps a lenient matcher, so the repair and the history disagree on a row like `{"action":"grandfather"}` — patched with a comment at the matcher explaining the deliberate leniency (a strict idempotency match would append a fresh, equally unreadable row on every unsealed retry when scopes come from a corrupt Consent row), and the module header no longer claims to be the only reader. Behaviour unchanged.
  - `[false]` `[reject]` (blind) "In query order" undefined and untested against real SQLite — the diff maps over the query rows, so order is the pre-existing `buildOrderClause` order, unchanged; the doc statement is accurate. The revoke-after-grant rationale is about chronology (timestamps), not list position.
  - `[low]` `[reject]` (blind) `timestamp` is not validated — pre-existing expression `properties.timestamp || created_at`, moved unchanged. Every writer stores an ISO string via `AuditLogService.logEvent` (`AuditLogService.ts:99-107`); the fix adds a guard branch for a state no writer produces.
  - `[low]` `[patch]` (blind) JSDoc "One corrupt row does not fail the list" overclaims — a row whose `properties` column is not JSON fails the query itself. Patched: the keep-and-flag rule is now scoped to corrupt `metadata_json`, and the doc says an unparseable row fails the read like any other query failure.
  - `[low]` `[patch]` (blind) The new pure module has no direct test, and `CONSENT_AUDIT_ACTIONS` is exported with no consumer — patched: `export` dropped. The direct-test claim is refuted: the 4 valid and 13 corrupt table cases reach every decoder branch (100% line and branch coverage on the module).
  - `[low]` `[reject]` (blind) `ConsentAuditEntry` is not a discriminated union, so `{ action:null }` without the flag type-checks — the only producer (`toConsentAuditEntry`) always sets both together and nothing consumes the type. This mirrors the existing `IntegrationConsent.unreadable` idiom; a union adds type ceremony for no observable harm.
  - `[low]` `[patch]` (blind) Marker JSDoc said "logged once per row" but the warning fires on every read — reworded to "logged on every history read, once per … row".
  - `[false]` `[reject]` (blind) `ConsentAuditAction` JSDoc went stale after the move — `ConsentAuditEntry.action` is `ConsentAuditAction | null`, so it still uses the type. The consumer list was never exhaustive, and the sibling pure module `consentInterlock.ts` also names its consumers in prose.
  - `[low]` `[patch]` (blind) Test gaps and redundancy — deleted the redundant `not.toHaveProperty('unreadable')` that the `toStrictEqual` above already enforces. Not changed: the integration warn assertion (pinned in the unit suite), the `created_at` fallback (pre-existing path, unchanged) and logger noise (cosmetic).
  - `[low]` `[patch]` (edge) Grandfather repair counts a known-action row with invalid scopes as recorded, while the history shows it unreadable — same root cause as the lenient-matcher entry; patched there (comment).
  - `[low]` `[reject]` (edge) `writeRevoke` can write stored non-string-array scopes into a revoke row that the strict reader then flags unreadable — this needs an already-corrupt stored Consent row; every writer stores validated string arrays (`featureSchemas.ts:91`, `DEFAULT_SCOPES`). The proposed throw in `createAuditEntry` would block revoke, and normalising a write path is more than a direct correction. Flagging the row unreadable is the honest rendering.
  - `[false]` `[reject]` (edge) `queryEntities` with `success:true` but no `data` still yields an empty history — unreachable: `EntityServiceFacade.queryEntities` delegates to `buildEntityQuery` (`EntityQueryBuilder.ts:155-188`), which is wrapped in `safeExecute` and on success always returns `{ entities: [...] }`.
  - `[low]` `[patch]` (edge) A malformed `properties` column fails the whole history, contradicting the doc — same root cause as the JSDoc-overclaim entry; patched there (doc). Failing the read is the correct DW-181 behaviour (`JSON.parse` at `EntityQueryBuilder.ts:178` throws inside `safeExecute`). Rewriting the shared builder to tolerate bad rows was not adopted.
  - `[low]` `[reject]` (edge) A non-string `timestamp` lands in a `string` field — same as the blind timestamp row: pre-existing, no writer produces it, and the fix is a new guard.
  - `[low]` `[patch]` (edge) The spec's "one strict source" claim conflicts with `ensureAuditEntry`'s own lax parse — same root cause as the lenient-matcher entry; patched there (comment plus module-header rewording).
  - `[low]` `[reject]` (edge) AC1 at the channel: production resolves a generic error instead of rejecting — same as the blind handler-surface row. The read fails rather than going empty, and the message is sanitized by design (`sanitizeErrorForClient`).
  - `[medium]` `[defer]` (verification) PR CI never runs `consent-revoke-gate.test.ts`: the related job uses `--project node-db` (`optimized-unified-ci-cd.yml:402`), which excludes the file (`vitest.config.ts:227`) — pre-existing CI configuration, deferred with evidence.
  - `[low]` `[patch]` (verification) Two readers in `ConsentService.ts` disagree about the same audit rows — same root cause as the lenient-matcher entry; patched there (comment).
  - `[low]` `[reject]` (intent) Strict scope validation throws away a valid action when the scopes are bad — the intent itself lists non-array scopes among the corruption to validate. A row can only reach this state through a corrupt Consent row. Keeping a half-trusted row would need a third entry shape.
  - `[low]` `[patch]` (intent) Repair and history give different verdicts on the same row — same root cause as the lenient-matcher entry; patched there (comment).
  - `[low]` `[reject]` (intent) Handler tests skip the factory wrapper, and DW-181 is not tested on real storage — same root cause as the blind handler-surface row. The guard is storage-agnostic; simulating a real SQLite query failure needs a harness out of proportion to the risk.
  - `[false]` `[reject]` (intent) `ConsentAuditEntry` public type changed — not a defect: marking corrupt rows requires the change, the only consumer passes the result straight through (`privacyHandlers.ts:204-216`), and no renderer or preload code reads it.
  - `[false]` `[reject]` (intent) Artifact-only receipt does not apply — not a defect: the deliverables include tracked source and tests, so the receipt is not asserted.

## Design Notes

**Mark, not skip.** The intent allows either. Marking is chosen because dropping a row lies by omission: a corrupt `revoke` after a `grant` would leave a trail that ends on the grant, reading as "still granted". Dev's Epic 62 retro item 23 settled the same question for `getAllConsents` ("never drops a row", `unreadable: true` placeholder, `ConsentService.ts:524-532`); this mirrors that idiom. `scopes: []` on a marked row only fills the shape, like `granted: false` on `unreadableConsent`.

Decoder sketch:

```ts
if (typeof raw !== 'string') return null;
let parsed: unknown;
try {
  parsed = JSON.parse(raw);
} catch {
  return null;
}
if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
  return null;
const { action, scopes } = parsed as Record<string, unknown>;
if (!isConsentAuditAction(action) || !isStringArray(scopes)) return null;
return { action, scopes };
```

## Verification

**Commands:**

- `npx vitest run tests/unit/services/kg/ConsentService.test.ts tests/unit/handlers/privacyHandlers.test.ts tests/unit/electron/initialization/consent-backfill.test.ts` -- expected: all pass
- `npx vitest run --project node-db tests/integration/privacy/audit-log-filter-allowlist.test.ts` -- expected: all pass
- `npx vitest run --project node-db-isolated tests/integration/plugins/consent-revoke-gate.test.ts` -- expected: all pass (this file is in the `node-db-isolated` project; under `--project node-db` it is silently skipped)
- `npm run typecheck && npm run lint && npm run check:circular` -- expected: exit 0

## Auto Run Result

Status: done

**Summary:** `ConsentService.getConsentHistory` is now honest about the audit trail.

- **DW-181:** a failed AuditLog query now returns `success: false` with `Consent audit query failed for <type>: <cause>`, instead of an empty history. The check lives in a new private `queryConsentAuditRows` helper that `ensureAuditEntry` also uses, so both report the same error text.
- **DW-183:** each row's `metadata_json` goes through a new strict decoder. A row with missing or malformed metadata, an unknown action, or scopes that are not an array of strings is kept, not dropped. It comes back flagged `unreadable: true` with `action: null`, and one warning is logged per corrupt row with `CORRUPT_CONSENT_AUDIT_ROW` (ids only, never the metadata). It is no longer reported as a `grant`.
- Healthy rows keep their shape and order. `privacyHandlers.ts` and all write paths are unchanged.

**Files changed:**

- `src/services/kg/privacy/consentAuditMetadata.ts` (new) — a pure decoder with no imports: the list of valid actions, the `ConsentAuditAction` type built from it, and `decodeConsentAuditMetadata`.
- `src/services/kg/privacy/ConsentService.ts`:
  - re-exports `ConsentAuditAction` and adds the exported `CORRUPT_CONSENT_AUDIT_MARKER`;
  - `ConsentAuditEntry.action` becomes `ConsentAuditAction | null`, with an optional `unreadable` field;
  - adds the shared `queryConsentAuditRows` helper and a module-level `toConsentAuditEntry`.
- `tests/unit/services/kg/ConsentService.test.ts` — one test per edge-case row: 4 valid actions, 3 kinds of query failure, 13 corrupt-metadata variants, a mixed history, and a check that the repair path and the history share one error.
- `tests/unit/handlers/privacyHandlers.test.ts` — the `kg:privacy:getConsentHistory` handler rejects with the query error, and returns a corrupt row as unreadable.
- `tests/integration/privacy/audit-log-filter-allowlist.test.ts` — four corrupt `gmail` rows in real SQLite come back flagged next to the two valid ones.

**Review:** 24 findings: high 0, medium 1, low 18, false 5, maybe-false 0.

- **Patched:** 5 entries, all low.
  - Comments now explain why `ensureAuditEntry` matches loosely on purpose, and the decoder module no longer calls itself the only reader. This covered five findings from all four reviewers.
  - The `getConsentHistory` doc now limits keep-and-flag to rows with corrupt `metadata_json`.
  - The marker comment now says it is logged on every read.
  - `CONSENT_AUDIT_ACTIONS` is no longer exported.
  - A redundant test assertion was deleted.
- **Deferred:** 1 medium, pre-existing. PR CI never runs `consent-revoke-gate.test.ts`: the related-integration job uses `--project node-db`, and that file is only in `node-db-isolated`.
- **Rejected:** 9 low and 5 false.
  - The handler test checks the inner handler, not the wrapper. In production the IPC wrapper turns the error into a generic `{ success: false }`. The read still fails, which is what the intent asks for, and the fix would be a spec edit. Raised three times.
  - `timestamp` is not validated. This is pre-existing, no writer produces a bad one, and the fix would be a new guard. Raised twice.
  - The entry type is not a discriminated union. It has one producer and no consumer, and it matches the existing `IntegrationConsent.unreadable` style.
  - A revoke written with a corrupt Consent row's scopes reads back as unreadable. This needs already-corrupt data, and the suggested guard would block revoke.
  - Strict scope checking throws away a valid action. The intent itself lists non-array scopes as corruption.
  - The 5 false findings are refuted in the Review Triage Log: query order, the stale JSDoc, `success: true` without data (unreachable), the type change (required), and the receipt not applying.

**Follow-up review recommended:** false. Patched entries by verdict: high 0, medium 0, low 5.

**Verification:**

- The three consent unit files pass 185/185.
- `audit-log-filter-allowlist.test.ts` (node-db) passes 2/2, and `consent-revoke-gate.test.ts` (node-db-isolated) passes 36/36.
- `npm run typecheck`, `npm run lint` and `npm run check:circular` all exit 0. Prettier is clean on all five files.
- `ConsentService.ts` is at 497 of the 500 lines ESLint counts.
- `typecheck` skips test files, so `tsc -p tsconfig.test.json` was also run on the changed test files. Its only errors are existing `mockDb` constructor-argument lines, shifted down by the inserted block (for example, the one at line 1592 was baseline line 1353).
- A verbose run confirmed every row of the edge-case table has a test that ran and passed.

**Residual risks:**

- `ConsentService.ts` has 3 lines left under its `max-lines` limit, so the next feature there will need to split the file.
- Future readers of `kg:privacy:getConsentHistory` must handle `action: null` and `unreadable`. None exist today.
- A row whose stored `properties` column is not valid JSON now fails the whole history read instead of returning a silent empty list.
- The real-SQLite grant/revoke/history suite still runs only nightly (deferred above).
