---
title: 'DW-164 — grandfather mac_contacts consent from import evidence only'
type: 'bugfix'
created: '2026-10-15'
status: 'done'
baseline_revision: 'fe74aa738882acbbdc5067ffe470c78641ff1a10'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/tests/CLAUDE.md'
warnings: ['oversized']
deferred:
  - summary: >-
      Stores sealed under privacy.consentBackfill.v1 before DW-164 keep any grandfathered mac_contacts record that the write toggle alone minted.
    evidence: |-
      The backfill never re-runs on a sealed store, so the import-only rule reaches only stores that have not sealed yet. An existing record does not say which signal minted it, and revoking it retroactively would be an unrequested consent write. No git tag contains the backfill commit 801de86c9, so this most likely affects only dev/local installs. Recorded in epic FR32b and known-open item 4; the ledger has no entry for it.
    location: >-
      src/electron/initialization/consent-backfill.ts:220
    severity: low
  - summary: >-
      The Mac Contacts write-back toggle still has no disclosure, no audit entry and no Consent entity, so revoking write-back leaves nothing in the audit log while revoking read consent does.
    evidence: |-
      DW-164's reason gave two options: give the toggle an audit trail and disclosure, or stop calling it consent per direction. The 2026-10-06 decision only stopped the backfill from treating the toggle as read evidence. The asymmetry remains (epic FR32b, "What DW-164 does not change") and is visible in 62.6's consent surfaces. Once DW-164 closes, the ledger tracks it nowhere.
    location: >-
      _bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md (FR32b)
    severity: medium
  - summary: >-
      Epic 62 still describes the Apple engine upload path as ungated by writeBackEnabled, although DW-160 added AppleRemoteWriteGate.
    evidence: |-
      FR32's "NOT satisfied" amendment (d), the FR32 coverage line ("Engine upload/deleteRemote still ungated") and known-open item 2 all predate DW-160 (commit fe74aa738, ledger status done), whose spec forbade planning-artifact edits. As a result the epic now shows resolved and stale-open items side by side.
    location: >-
      _bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md (FR32, FR coverage map, known-open item 2)
    severity: low
  - summary: >-
      PR CI never runs node-db-isolated integration files, including the new DW-164 real-SQLite test in consent-revoke-gate.test.ts.
    evidence: |-
      vitest.config.ts excludes tests/integration/plugins/consent-revoke-gate.test.ts from node-db and routes it to node-db-isolated. The blocking "Integration (related)" job runs `vitest related --run --project node-db` only (.github/workflows/optimized-unified-ci-cd.yml:395-403), so the file runs only nightly (test:ci:full) and locally. The routing predates this change and affects all three node-db-isolated files.
    location: >-
      .github/workflows/optimized-unified-ci-cd.yml:395
    severity: medium
---

<intent-contract>

## Intent

**Problem:** The one-shot consent backfill treats the write toggle as evidence of READ consent. `grandfatherMacContacts` mints a full `grandfathered` `mac_contacts` consent when `macContacts.writeBackEnabled === true` even if no import was ever recorded. That toggle has no disclosure, no audit entry and no Consent entity of its own (DW-164, epic FR32b).

**Approach:** Implement the recorded decision (2026-10-06): grandfather `mac_contacts` only from real import evidence, meaning a valid `macContacts.lastImportAt` timestamp. The backfill stops reading `writeBackEnabled`. A user who only has the toggle set gets no record, so the sealed gate refuses their next use with `CONSENT_REQUIRED` and the activation disclosure follows. Re-pin the backfill tests to this rule and update the epic-62 wording (FR14, FR32b and their satellites) to match.

## Boundaries & Constraints

**Always:**

- `lastImportAt` validity rules stay exactly as they are (`isImportTimestamp`: ISO-UTC shape plus `Date.parse`; junk counts as "no evidence" and is warned about, not treated as a failure).
- A failed or thrown `lastImportAt` read still fails the run: no seal, counter +1, and no `mac_contacts` grant. The write toggle no longer rescues a failed read.
- Gmail backfill, seal/counter semantics and the `grantConsent` call shape (`'mac_contacts', undefined, 'grandfathered'`) are unchanged.
- Epic edits are additive amendments in the file's existing style (dated `_Amended …_` notes plus a `revisions:` frontmatter entry). Superseded rule text is replaced only where it states the old rule as current.

**Never:**

- Do not read `macContacts.writeBackEnabled` anywhere in `consent-backfill.ts`, not even for logging.
- No retroactive revocation or migration for stores already sealed under `privacy.consentBackfill.v1`. Their existing grandfathered records stay; document this, do not fix it.
- No changes to the Apple gates, `consentInterlock.ts`, `ConsentService`, renderer, write-back toggle audit/disclosure, or the deferred-work ledger. Do not edit historical story files (`62-1-*.md`, `62-4-*.md`) or the derived `epic-62-context.md` cache (editing the epic invalidates it on purpose).

## I/O & Edge-Case Matrix

| Scenario                  | Input / State (unsealed store)                            | Expected Output / Behavior                                                | Error Handling                  |
| ------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------- |
| Import evidence           | `lastImportAt` valid ISO, any toggle value                | `grantConsent('mac_contacts', undefined, 'grandfathered')`; sealed        | None                            |
| Toggle only               | `writeBackEnabled: true`, `lastImportAt` absent/null/`''` | No `mac_contacts` grant; sealed; counter 0; `writeBackEnabled` never read | None                            |
| Toggle + junk timestamp   | `writeBackEnabled: true`, `lastImportAt: 'yesterday'`     | No grant; sealed; warn names the key, never the value                     | Junk = no evidence              |
| `lastImportAt` read fails | read `success: false`, `writeBackEnabled: true`           | No grant; not sealed; counter 1                                           | Run fails, retries next startup |
| Toggle read would fail    | valid `lastImportAt`, toggle read rigged to fail          | Grants; seals (the toggle is never consulted)                             | None                            |

</intent-contract>

## Code Map

- `src/electron/initialization/consent-backfill.ts:217-241` -- `grandfatherMacContacts`: reads both settings and grants on `imported || writesBack`. The change lands here: read only `lastImportAt`, grant on `imported`, throw on a failed read.
- `src/electron/initialization/consent-backfill.ts:66` -- `MAC_WRITE_BACK_SETTING`, which becomes unused. Delete it (lint fails on unused consts).
- `src/electron/initialization/consent-backfill.ts:19-22` -- module doc "A user with neither signal…" plus the comment at 220-221 "EITHER signal counts". Reword both to the import-only rule and cite DW-164 / FR32b.
- `tests/unit/electron/initialization/consent-backfill.test.ts` -- tests that pin the old rule:
  - :174-194 `it.each` "grandfathers mac_contacts on the %s signal" (its writeBackEnabled row)
  - :196-211 "ignores a non-string lastImportAt and a non-true writeBackEnabled"
  - :216-229 `runWithLastImport` seeds `writeBackEnabled: false`
  - :299-310 "still grandfathers on write-back when lastImportAt is malformed"
  - :313-333 failed-read test, which seeds no toggle
  - :335-362 "uses one positive Mac Contacts signal even if the other read fails"
  - :383 AC10 seeds `writeBackEnabled: true` to trigger the mac grant, so it would seal under the new rule and fail.

  Helpers to use: `createFakeSettings` (:44), `createConsentSpy` (:83), `createFakeIntegrations` (:73).

- `tests/integration/plugins/consent-revoke-gate.test.ts:593` -- "grandfathers both integrations…" calls `setWriteBackEnabled(true)` (:248) as the mac signal. It must seed `macContacts.lastImportAt` through `settingsService.setSetting` instead. Reuse `backfillDeps()` (:579), `makeConsentService()` (:226) and the raw `Consent`/`AuditLog` row queries (:620-635, :649-654). The read-gate refusal shape is `{ success: false, error: REQUIRED_ERROR, code: 'CONSENT_REQUIRED' }`; `REQUIRED_ERROR` is declared at :757 inside the 62.4 describe, so either hoist it or inline the literal.
- `_bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md` -- passages that state the old rule:
  - :18-22 `revisions:` list
  - :79 FR14 and its 2026-08-25 "evidence of prior read use" clarification
  - :113 FR32b
  - :237 FR14 coverage line
  - :393 Story 62.1 Mac Contacts AC
  - :802-804 known-open item 4
- Read-only evidence: `src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx:56-59` (`useConsentGatedConnect`). Grant Access already opens the disclosure when consent is absent, and FR34 maps `CONSENT_REQUIRED` to a consent affordance, so "activation disclosure on next use" needs no new UI.

## Tasks & Acceptance

**Execution:**

- `src/electron/initialization/consent-backfill.ts` -- in `grandfatherMacContacts`, drop the toggle read and the `MAC_WRITE_BACK_SETTING` const. Grant iff `isImportTimestamp`. Throw `'Failed to read Mac Contacts activation state'` when the `lastImportAt` read is not `success === true`. Reword the doc and comments. Rationale: DW-164 decision.
- `tests/unit/electron/initialization/consent-backfill.test.ts` -- re-pin to the import-only rule:
  - AC6 becomes "grandfathered only on import evidence", with an explicit toggle-only case that asserts no grant, sealed, counter 0, and `getSetting` never called with the toggle key.
  - `runWithLastImport` seeds `writeBackEnabled: true`, so every no-evidence row also proves the toggle cannot rescue it. Fix test titles that say "write-back off".
  - Invert :299 and :335 per the matrix.
  - Strengthen :313 with the toggle on and assert no grant.
  - Switch AC10 to a `lastImportAt` seed.
  - Delete the :196 test, which is redundant once the toggle is irrelevant (`'a number'` at :286 covers non-string values).
- `tests/integration/plugins/consent-revoke-gate.test.ts` -- seed `lastImportAt` in the "grandfathers both" test. Add a real-SQLite test: with the toggle only (`setWriteBackEnabled(true)`), the backfill writes zero Consent and zero AuditLog rows and seals, and `syncService.syncFromApple({})` then returns the `CONSENT_REQUIRED` refusal without touching `bridgeMocks.list`.
- `_bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md`:
  - Rewrite FR14 to the import-only rule, keeping a dated note that withdraws the 2026-08-25 clarification.
  - Amend FR32b as resolved by DW-164. State that the toggle itself still has no disclosure, audit entry or Consent entity, and that stores sealed before the change keep any toggle-minted record.
  - Update the FR14 coverage line, the Story 62.1 AC (plus a toggle-only AC), and known-open item 4 (resolved).
  - Append a `revisions:` entry.

**Acceptance Criteria:**

- Given an unsealed store with `macContacts.writeBackEnabled: true` and no `lastImportAt`, when the backfill runs over real SQLite, then no `Consent` or `AuditLog` row exists for `mac_contacts`, the seal is `true`, and the next `syncFromApple` is refused with `CONSENT_REQUIRED` and no Apple read.
- Given the backfill source, when grepped, then `consent-backfill.ts` contains no `writeBackEnabled` reference.
- Given the epic file, when FR14, FR32b, the FR14 coverage line, the Story 62.1 AC and known-open item 4 are read, then none of them states that `writeBackEnabled` grandfathers or evidences read consent as current behaviour, and each cites DW-164.

## Spec Change Log

## Review Triage Log

### 2026-10-15 — Review pass

- verdicts: 18 findings — high 0, medium 2, low 10, false 6, maybe-false 0
- findings:
  - `[false]` `[reject]` Blind: engine-synced users (auto-sync, change-watch, `macContacts.connected`) with no `lastImportAt` lose grandfathering. Refuted: the intent and decision pin the evidence as `lastImportAt` and decide that toggle-only users get the disclosure. Engine-only users with the toggle off were already excluded before this change (62.1 / retro 22).
  - `[low]` `[reject]` Blind: toggle-only users see "consent was withdrawn" copy and the `mac_contacts` id in toasts. The defect is pre-existing and already tracked as open ledger entries DW-258 and DW-259. It affects only pre-epic toggle-only installs (no tagged release contains the backfill), and fixing it needs a new card branch plus copy, not a direct correction.
  - `[low]` `[patch]` Blind: composition-root sweep (b) matches only the literal key, so importing `APPLE_WRITE_BACK_ENABLED_SETTING_KEY` would pass. Fixed: (b) now flags `/writeBackEnabled|WRITE_BACK_ENABLED|WRITE_BACK_SETTING|AppleRemoteWriteGate/`; sweep (a) is untouched.
  - `[low]` `[patch]` Blind: the `lastImportAt` read-failure error drops its cause, unlike the Gmail branch. Fixed: the throw now appends `: ${lastImport?.error ?? 'unknown error'}` and keeps the existing prefix.
  - `[low]` `[patch]` Blind: FR14 says every malformed value is logged, but null, `''` and non-strings are silent. Fixed: the FR14 clause now separates a logged malformed non-empty string from a silent empty, null or non-string value.
  - `[low]` `[reject]` Blind: a thrown `lastImportAt` read is untested. Propagation is unchanged by this diff: `grandfatherMacContacts` has no try/catch, and the rejection lands in `runConsentBackfill`'s catch → `handleFailure`. Developers are unlikely to meet this in everyday use, and the fix adds a new test, not a direct correction.
  - `[low]` `[reject]` Blind: the AC6 toggle-only rows overlap the retro-22 null/absent/empty rows now that `runWithLastImport` seeds the toggle on. The explicit toggle-only block is the case the intent requires and adds the never-read and counter-0 assertions. The overlap is harmless, and consolidating would mean restructuring the tests.
  - `[low]` `[reject]` Blind: `REQUIRED_ERROR` duplicates the production `PRIVACY_CONSENT_REQUIRED_ERROR`, and `countRows` is not reused by the neighbouring test. The literal pre-existed (this diff only hoisted it), and the reuse point is cosmetic.
  - `[medium]` `[defer]` Blind: two leftover gaps are recorded only in epic prose, with no follow-up item: sealed-store residue and the toggle's missing audit/disclosure. Grouped with the intent-alignment row on sealed stores. Both are pre-existing; deferred as two frontmatter items (sealed-store residue, low; toggle audit asymmetry, medium).
  - `[low]` `[defer]` Blind: the epic still lists the engine-upload gap (FR32 amendment (d), the coverage line, known-open item 2) as open after DW-160. This is pre-existing staleness, since DW-160's spec forbade planning edits. Deferred.
  - `[false]` `[reject]` Edge: engine-synced users with active reads and a null `lastImportAt` get no record. Same refutation as the first row: the intent pins `lastImportAt` as the only evidence, and the outcome is the decided behaviour.
  - `[low]` `[patch]` Edge: the full-containment sweep (b) passes vacuously on an imported constant. Same root cause as the Blind sweep row; fixed by the same regex.
  - `[medium]` `[defer]` Verification-gap (other): PR CI's "Integration (related)" job runs only `--project node-db`, so `consent-revoke-gate.test.ts` (routed to `node-db-isolated`) and its new DW-164 test run only nightly. Confirmed at `optimized-unified-ci-cd.yml:395-403`. The routing is pre-existing; deferred.
  - `[false]` `[reject]` Intent: the "activation disclosure on next use" lives in the renderer and is untested by this diff. Refuted as a defect: the diff changes no renderer code. Its job is to produce the sealed + absent state, which is proven over real SQLite at the gate (`CONSENT_REQUIRED`, no Apple read). The pre-existing 62.2/62.6 path then routes that state to the consent row's Review-and-allow disclosure (IntegrationCard consent-blocked badge/message → detail → `IntegrationConsentRow`). The existing write-back row 3 covers the toggle-only write-back refusal. The copy defect is DW-258.
  - `[low]` `[defer]` Intent: stores already sealed before this change are excluded. Grouped with the Blind leftover-gaps row (same root cause: a sealed store is never re-evaluated); deferred as the sealed-store residue item.
  - `[false]` `[reject]` Intent: the evidence definition is narrower than "real import evidence" read broadly. The intent's parenthesis names `lastImportAt` as the evidence, which leaves one reading, and the diff implements it.
  - `[false]` `[reject]` Intent: the diff touches more surfaces (integration test, architecture gate, five more epic passages) than the literal AC6 line and FR32b line. No bad outcome: the intent says "to match", and leaving those passages would leave red tests and a self-contradicting epic.
  - `[false]` `[reject]` Intent: a failed `lastImportAt` read now fails the run even with the toggle on, which the intent did not request. This follows necessarily from "the toggle is not evidence". Keeping the short-circuit would re-admit the toggle on failed reads, and sealing past an unreadable value would permanently skip real importers (Design Notes).

## Design Notes

Why a failed `lastImportAt` read must now fail the run, even with the toggle on: previously `writesBack` short-circuited before the failure check. Keeping that short-circuit would quietly re-admit the toggle as evidence. Sealing past an unreadable `lastImportAt` is also wrong, because it would permanently skip a user who really did import. The failure path, counter and retry already exist.

Already-sealed stores are deliberately out of scope. Retroactively revoking a grandfathered record would itself be an unrequested consent write, and we cannot tell which signal minted an existing record. The epic records the residue instead of fixing it.

## Verification

**Commands:**

- `npx vitest run tests/unit/electron/initialization/consent-backfill.test.ts tests/unit/architecture/composition-root-gate.test.ts` -- expected: all pass
- `npx vitest run --project node-db-isolated tests/integration/plugins/consent-revoke-gate.test.ts` -- expected: all pass (`vitest.config.ts` routes this file to `node-db-isolated`)
- `grep -n writeBackEnabled src/electron/initialization/consent-backfill.ts` -- expected: no output
- `npm run typecheck && npx eslint src/electron/initialization/consent-backfill.ts tests/unit/electron/initialization/consent-backfill.test.ts tests/integration/plugins/consent-revoke-gate.test.ts` -- expected: clean

## Auto Run Result

Status: done

**Summary.** DW-164 is implemented: the consent backfill grandfathers `mac_contacts` only from import evidence, meaning a valid `macContacts.lastImportAt`. It no longer reads `macContacts.writeBackEnabled`. A user with only the toggle set gets no Consent or AuditLog record. The store still seals, so their next Mac Contacts read is refused with `CONSENT_REQUIRED` and they are routed to the activation disclosure. A failed `lastImportAt` read now fails the run whatever the toggle says (no seal, counter +1, cause included in the error). The epic-62 wording now matches this rule.

**Files changed**

- `src/electron/initialization/consent-backfill.ts` -- `grandfatherMacContacts` reads only `lastImportAt`, grants on `isImportTimestamp`, and throws with the read error as the cause. `MAC_WRITE_BACK_SETTING` is removed and the doc and comments are reworded (DW-164 / FR32b).
- `tests/unit/electron/initialization/consent-backfill.test.ts` -- AC6 now pins import-only grandfathering. Import evidence grants with the toggle on, off or absent. Toggle-only runs (absent/null/`''`) grant nothing, seal, and never read the toggle. The retro-22 rows run with the toggle on, the old toggle-rescue tests are inverted, the failed-read test is strengthened, and AC10 is re-seeded with `lastImportAt`.
- `tests/integration/plugins/consent-revoke-gate.test.ts` -- the "grandfathers both" test seeds `lastImportAt`. A new real-SQLite toggle-only test checks zero Consent/AuditLog rows, the store sealed, the toggle untouched, and `syncFromApple` refused with `CONSENT_REQUIRED` and no Apple read. `REQUIRED_ERROR` is hoisted to module scope.
- `tests/unit/architecture/composition-root-gate.test.ts` -- sweep (b) is now full containment: no `consent-backfill*.ts` may name the toggle key, its constants, or `AppleRemoteWriteGate`. The old (b) asserted that the backfill reads the key.
- `_bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md` -- updated passages:
  - FR14 rewritten, with the 2026-08-25 clarification withdrawn
  - FR32b marked resolved, with the residue recorded
  - FR14 coverage line
  - Story 62.1 Mac Contacts AC, plus a new toggle-only AC
  - Story 62.4 amendment (c)
  - known-open item 4
  - `revisions:` entry
- `_bmad-output/implementation-artifacts/spec-dw-164-mac-contacts-grandfather-import-only.md` -- this spec.

**Review findings breakdown (18 findings: 0 high, 2 medium, 10 low, 6 false)**

- Patches applied (all low, in 3 entries):
  - sweep (b) regex now also catches the exported constant;
  - the read-failure error carries its cause;
  - FR14's malformed-value wording is made precise.
- Deferred (4 frontmatter items):
  - sealed-store residue (low);
  - toggle has no audit, disclosure or Consent entity (medium);
  - stale engine-upload gap in the epic after DW-160 (low);
  - PR CI never runs `node-db-isolated` integration files (medium).
- Rejected:
  - six `false` findings: evidence breadth ×3, renderer disclosure untested, scope wider than the literal lines, failure-semantics change;
  - four low findings, rejected for these reasons:
    - "withdrawn" copy and the `mac_contacts` id are already tracked as DW-258/DW-259;
    - thrown-read propagation is unchanged and fixing it needs a new test;
    - test overlap is harmless and is the intent-mandated pin;
    - the `REQUIRED_ERROR` literal pre-existed, and `countRows` reuse is cosmetic.
  - Full reasons are in the Review Triage Log.

**Follow-up review recommendation:** `false`. This first pass patched only low-verdict entries (patched counts: high 0, medium 0, low 3).

**Verification performed**

- `npx vitest run tests/unit/electron/initialization/consent-backfill.test.ts tests/unit/architecture/composition-root-gate.test.ts`: 75 passed.
- `npx vitest run --project node-db-isolated tests/integration/plugins/consent-revoke-gate.test.ts`: 36 passed.
- Related suites `consent-audit-atomicity`, `consent-single-writer` and `extensionCaptureConsent`: 49 passed (checked before the review patches, which did not touch them).
- `grep -n writeBackEnabled src/electron/initialization/consent-backfill.ts`: no output.
- `npm run typecheck`: exit 0.
- `npx eslint src/electron/initialization/consent-backfill.ts`: clean. ESLint ignores test files, so `tsc -p tsconfig.test.json` was used for them: no errors in the changed tests.
- `npx prettier --check` on all changed files: clean.
- Matrix audit: all five I/O rows are covered by unit tests that ran and passed.
- The implementer ran the new tests against the old backfill code: 18 unit tests failed, the new integration test failed (it created one Consent row), and the rewritten sweep (b) failed.

**Residual risks**

- Stores sealed before this change keep any toggle-minted grandfathered record (deferred, documented in the epic).
- A toggle-only user who already has OS permission reaches the disclosure through the consent-blocked card and the consent row's Review-and-allow, not through Grant Access. The card copy says "withdrawn" (DW-258).
- The DW-164 real-SQLite test runs only nightly and locally, not on PR CI (deferred).
- `epic-62-context.md` is now stale on purpose. Its validity check will force a recompile because the epic is newer.
