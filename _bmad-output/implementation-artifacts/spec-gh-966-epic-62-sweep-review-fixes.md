---
title: 'PR #966 — fix review findings (Epic 62 deferred-work sweep, round 2)'
type: 'bugfix'
created: '2026-10-16'
status: 'done'
baseline_commit: 'b875fa699c608351e1c67c4bed70a300d7375351'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** PR #966 (branch `fix/epic-62-deferred-work-sweep-2`, head `b875fa699c608351e1c67c4bed70a300d7375351`) closes Epic 62 deferred work but introduces defects: a failed Gmail attempt stops another flow's loopback server; abandoned Gmail sign-ins stay `pending` forever; refusal copy tells never-granted users they "withdrew" consent; Apple write-back consent halts burn retries and a gate flip mid-write quarantines contacts; the change watch can outlive unload; erasure ignores failed deletes; `check-epic-close` has parsing/setup holes; and the real-DB consent proofs never run on PRs. 36 findings: `scratchpad/pr966-review-findings.json` (session scratchpad).

**Approach:** Fix in priority order — (1) erasure result handling, (2) Gmail OAuth failure signalling, (3) refusal copy, (4) Apple write-back/sync, (5) `check-epic-close`, (6) CI coverage — on top of the PR branch in worktree `/Users/olivier/Projects/PersonalFlow_worktrees/pr966-fixes`. Scope decision (Olivier, 2026-10-16): keep all six areas in this pass.

**Decisions (2026-10-16, Olivier):**

- **D1 Scope — keep all goals**, fixed in the priority order above.
- **D2 Write-back replay — replay, made visible.** Deferred deletes/uploads keep replaying in the next run once writes are allowed again (deferral = "queued until allowed"). When write-back is on but `mac_contacts` consent refuses, the Apple Contacts panel shows a consent banner with the pending count and the consent action; nothing about deferral is silent.

## Boundaries & Constraints

**Always:** consent gates fail closed (absent/unreadable ≠ granted); a refusal never quarantines or burns a retry; plugin boundary via `PluginContext`; ServiceResult at boundaries; en/fr parity; ledger paths in backticks (Prettier mangles bare `__tests__`).

**Never:** change DW-180's decision that integration `Consent` rows without `user_id` survive `deleteUserData` (spec-dw-180 :70/:101); fix DW-268/271 (other destructive callers — separate scoped work); stop the change watch on withdrawal (DW-260, deferred by the PR); make `resolveGitBinary` search `PATH` (fixed dirs are deliberate).

## I/O & Edge-Case Matrix

| Scenario                           | Input / State                                                                 | Expected                                                                                                     | Error Handling |
| ---------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------- |
| Erasure row fails                  | one `deleteEntity` → `{success:false}`                                        | `deleteUserData` fails naming the count; other rows still attempted                                          | —              |
| Stale Gmail failure                | attempt no longer live, newer flow owns the server                            | newer server keeps running; no renderer toast                                                                | —              |
| Gmail abandoned                    | no callback within the loopback TTL                                           | status settles (`connected` if previously connected, else `error`), `gmail:oauth:failed` with code `TIMEOUT` | —              |
| Consent gate throws in callback    | `consentGate()` rejects                                                       | attempt rejected through the normal failure path                                                             | —              |
| Retried reconnect                  | entity `pending` from an earlier attempt, stored token exists, callback fails | status back to `connected`, not `error`                                                                      | —              |
| Disconnect mid-exchange            | attempt cancelled                                                             | no "failed to connect" toast                                                                                 | —              |
| Early failure event                | failure arrives before `markPendingConsentGrant` / `activeOAuthAttemptRef`    | marker never created/leaked; onboarding shows the error                                                      | —              |
| Mid-drain refusal                  | consent or write-back toggle flips during a drain                             | remaining entries back to `pending`, retry count unchanged                                                   | —              |
| Gate flips between check and write | port throws `AppleRemoteWriteRefusedError`                                    | counted as deferred, no failure streak, no quarantine                                                        | —              |
| Unload during watch start          | plugin unloads while awaiting consent/permission                              | `bridge.enable()` not called                                                                                 | —              |
| `final_revision` edge              | CRLF file; `HEAD`/`dev`; `null`/`~`                                           | read correctly; ref name → `unknown-revision`; null → `missing-final-revision`                               | —              |

</frozen-after-approval>

## Code Map

- **Erasure:** `src/services/kg/settings/SettingsServiceFacade.ts:321-342` `deleteUserEntitiesOfType` — `Promise.all` ignores `ServiceResult`. Ledger DW-270 (`deferred-work.md:2352`) records exactly this; close it.
- **Gmail OAuth:** `src/plugins/gmail/services/oauth/GmailOAuthService.ts` — `startOAuthFlow` :161-295 (catch leaves `pending`), `handleCallback` :305 with `consentGate()` :314 outside the try :322, `onLoopbackCallback` :663-692, `rejectAttempt` :695-709 (unconditional `stopLoopbackServer`). `gmailOAuthGrantSafety.ts:68-98` `releaseFailedAttempt` returns void (computes `stillLive` :74-76). `gmailOAuthEntities.ts:77` `wasConnected` from status only; durable evidence: keychain `tokenStore.get(id)` (`hasStoredCredentials` :553-561), `authorized_at`/`user_email`. Mirror `src/plugins/outlook/services/oauth/OutlookLoopbackSlot.ts` (`acquire`/`holds`/`stop`, monotonic `startedAt`) and Outlook's abandon timer (`OutlookOAuthService.ts:591-599`). `OAuthRedirectHandler` (`src/electron/oauth/OAuthRedirectHandler.ts`) is a singleton with no ownership token or timeout hook — do not change its contract beyond what Outlook already uses.
- **Renderer Gmail:** `useGmailOAuthCompleted.ts:81-106` (always toasts), `gmailOAuthCompletionStore.ts:36-47` (no replay), `pendingConsentGrant.ts:31,49-78,111-118` (completions buffered, failures not), `GmailOnboarding.tsx:101-119,147`. Payload `{integration_id, oauth_state, error, code?}` (`gmailOAuthEvents.ts:22-28`).
- **Copy:** `src/renderer/src/utils/consentRefusalMessage.ts:16-27`; en.json:1293 / fr.json:986 `settings.integrations.consentRequiredMessage`; `IntegrationCard.tsx:167-171` can tell revoked from absent via `isExplicitConsentRevocation` (`utils/consentBlocked.ts:64`). Tests pinning the literal: `AppleContactsSyncPanel.test.tsx:181`, `GmailOnboarding.test.tsx:659,974`.
- **Apple write-back:** `AppleContactsWriteBack.ts` `processQueueEntries` :653 (consent-only re-check :673), `failRemainingEntries` :624 (`Promise.all` + `markFailed`), connector-null fallback :483. `WriteBackQueueRepository.ts` `dequeue` :123, `markFailed` :191, `retryFailed` :252 — no requeue (add one; repo-coverage gate needs its test). `isWriteBackEnabled` via `AppleContactsSyncService.ts:585,602`.
- **Engine:** `SyncEngine.ts` `deferRemoteWrite` :457-470, `reconcileOne` catch :489-520 → failure/quarantine :540-552; `AppleRemoteWriteGate.ts:109-133`; full local scan in `run()` :117-147.
- **Plugin:** `src/plugins/apple-contacts/index.ts` `startChangeWatch` :533-564 (captured bridge, no liveness check), `onUnload` :318-378.
- **Panel:** `AppleContactsSyncPanel.tsx:364-372`, `WriteBackSettings.tsx:114-146`; `useAppleSync.ts` `retryFailed` :459-473 ignores the ServiceResult (always success toast).
- **Handler:** `macContactHandlers.ts:126-127` needless `as any` (`getMacContactsBridge` is public, `AppleContactsSyncService.ts:274`).
- **Scripts:** `scripts/check-epic-close.cjs` `createGit` default param, `yamlScalar` :182-188, `verifyRevisions` :365-385, `epicFileProblem` :228-246; `scripts/check-sprint-status.cjs` `frontmatterRange` :97-104 (CRLF). Tests: `tests/unit/config/epic-close-check.test.ts` (helpers `fakeGit` :56, `setup` :96).
- **CI:** `.github/workflows/optimized-unified-ci-cd.yml:402` related job runs `--project node-db` only; `vitest.config.ts:236-251` `node-db-isolated` holds `consent-revoke-gate.test.ts` (DW-266/267).

## Tasks & Acceptance

**Execution:**

- [x] `SettingsServiceFacade.ts` -- collect per-row results; throw naming the failed count after attempting all; close DW-270 in the ledger
- [x] Gmail main -- loopback ownership slot (stop only a server this attempt started and still holds); `releaseFailedAttempt` reports liveness; stale/cancelled failures emit with a flag the renderer uses to skip the toast; per-attempt abandon timer at the loopback TTL settles status and emits `TIMEOUT`; whole `onLoopbackCallback` body inside the failure path; `startOAuthFlow` catch settles status; `wasConnected` also true when `pending` with stored credentials
- [x] Gmail renderer -- buffer failed attempt ids like completions so `markPendingConsentGrant` and onboarding see an early failure; no toast for stale/cancelled; `TIMEOUT` copy (en/fr)
- [x] Copy -- neutral `consentRequiredMessage` ("missing or withdrawn", en/fr); keep a withdrawn-specific line only where `isExplicitConsentRevocation` proves it (IntegrationCard)
- [x] Apple write-back -- repo `requeue(ids)` (processing→pending, no retry); consent **or** toggle refusal mid-drain re-pends the rest; `Promise.allSettled` for marks; `retryFailed` hook honours the ServiceResult
- [x] Engine -- `AppleRemoteWriteRefusedError` from the port in `copyLocalToRemote`/`deleteFromRemote` → deferral, never failure/quarantine
- [x] Plugin -- liveness check after each await in `startChangeWatch`; drop the `as any` in `viewContacts`
- [x] Panel -- D2: banner (pending count + consent action, en/fr, `role="status"`) when write-back is on and consent refuses; test it
- [x] `check-epic-close.cjs` / `check-sprint-status.cjs` -- lazy git (only when revisions to verify); CRLF-tolerant frontmatter; `final_revision` must be a hex SHA (else `unknown-revision`); YAML null → missing; no duplicate file report when every row is done and the file says done
- [x] CI -- related job also runs `--project node-db-isolated`; rename the step
- [x] Tests -- every matrix row; a real `OAuthRedirectHandler` test that a stale attempt's failure leaves the newer server answering

**Acceptance Criteria:**

- Given write-back on and consent refused, when the Apple panel renders, then a consent banner shows the pending count and the consent action (D2).
- Given a never-granted refusal on any IPC surface, then the copy never says "withdrawn".
- Given a PR touching Apple consent sources, when `Integration (related)` runs, then `consent-revoke-gate.test.ts` runs.

## Implementation Notes

- **Working tree:** all edits, commands and tests run in `/Users/olivier/Projects/PersonalFlow_worktrees/pr966-fixes` (branch `fix/epic-62-deferred-work-sweep-2`). Another session committed to this branch at 13:24; do not commit or push — the orchestrator commits and re-checks the remote head first.
- **Ledger/markdown:** the commit hook runs Prettier on `*.md`; backtick every path and every identifier containing `_` or `*` (e.g. `CONSENT_REQUIRED`, `source_spec` values) in new ledger/spec text, or Prettier rewrites them into emphasis.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-10-16) — layers: blind-hunter (BH), edge-case-hunter (ECH), verification-gap (VG).

| #                | Finding                                                           | Verdict             | Evidence                                                                                                                                                                          | Route  |
| ---------------- | ----------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| BH1/ECH2         | Failed `requeue` strands rows in `processing`                     | medium              | `requeueRemainingEntries` logs and returns 0; `dequeue` reads `pending` only; no stale-`processing` recovery exists                                                               | patch  |
| BH7              | Disconnect keeps the Gmail loopback slot                          | medium              | `GmailLoopbackAttempts.cancelFor` clears timers only; slot held until the host's 5-min auto-stop, Outlook gets busy                                                               | patch  |
| BH8/ECH4         | Abandon timers outlive plugin unload                              | medium              | no dispose; `unref()` does not cancel the callback                                                                                                                                | patch  |
| BH9/ECH3         | `settleFailedStart` overwrites a live attempt's `pending`         | low                 | `cleanUpFailedStart` settles on `started.flipped` without checking `liveStateByIntegration`                                                                                       | patch  |
| BH10/ECH5/ECH-c2 | Onboarding shows stale failures                                   | low                 | only `useGmailOAuthCompleted` checks `stale`                                                                                                                                      | patch  |
| BH12/ECH1/ECH-c1 | No liveness check after `await bridge.enable()`                   | low                 | checks follow the consent and permission awaits only                                                                                                                              | patch  |
| BH2/BH3/VG-o     | Deferred count discarded; queue toast reads non-existent fields   | medium              | `processWriteBackQueue` returns `{processed,succeeded,failed}`; `useAppleSync.processQueue` reads `completed ?? total_processed` → "0 synced" after the banner's grant            | patch  |
| BH5              | Banner says "0 changes are waiting" on an empty queue             | low                 | renders on refusal regardless of `pendingCount`; i18next uses `_other` for 0                                                                                                      | patch  |
| ECH7             | `retryFailed` with an undefined result throws in the error mapper | low                 | `result?.success` lets undefined reach `appleSyncErrorMessage`                                                                                                                    | patch  |
| BH13             | DW-169 ledger entry describes the old fail-on-halt behaviour      | low                 | only DW-270 is resolved in the ledger                                                                                                                                             | patch  |
| BH15             | `GmailLoopbackAttempts.cancelFor` untested                        | low                 | no direct or service test covers it                                                                                                                                               | patch  |
| VG1              | CRLF title-line frontmatter branch untested                       | low                 | pre-verified: only the line-1 fence branch is exercised                                                                                                                           | patch  |
| BH11             | Early-failure replay only in onboarding                           | medium (unverified) | needs a check whether the Integrations-card connect (`useConsentGatedConnect`/`useGmailStatus`) can hang on a failure that beat `startOAuth`; settle by tracing its loading state | defer  |
| BH14             | Ledger cites a spec missing from the diff                         | false               | the spec is committed with this change                                                                                                                                            | reject |
| BH15 (half)      | `isRemoteWriteRefusedError` duck path untested                    | false               | covered: "an error carrying only the refusal marker is recognised too"                                                                                                            | reject |
| BH16             | `COMMIT_SHA` accepts 7-char / hex-named refs                      | low                 | `rev-parse --verify` still resolves a commit; hex branch names are rare; existing entries may use short SHAs                                                                      | reject |
| BH4              | Banner copy wrong for an unreadable consent store                 | low                 | store-unreadable is rare; fix adds a copy variant                                                                                                                                 | reject |
| BH6/ECH6         | Banner consent snapshot goes stale                                | low                 | panel remounts on tab change; fix needs consent-change plumbing                                                                                                                   | reject |

## Verification

**Commands:**

- `npm run typecheck && npm run lint` -- expected: clean
- `SKIP_REBUILD=true npx vitest run tests/unit/plugins/gmail tests/unit/hooks/useGmailOAuthCompleted.test.ts tests/unit/hooks/privacy tests/unit/pages/GmailOnboarding.test.tsx tests/unit/renderer/pages/onboarding tests/unit/plugins/apple-contacts tests/unit/services/kg/sync tests/unit/repositories/WriteBackQueueRepository.test.ts tests/unit/components/settings tests/unit/handlers/macContactHandlers.test.ts tests/unit/config/epic-close-check.test.ts tests/unit/utils/consentRefusalMessage.test.ts tests/unit/oauth tests/unit/plugins/outlook` -- expected: pass
- `SKIP_REBUILD=true npx vitest run --project node-db-isolated` and `--project node-db tests/integration/settings-delete-user-data-scope.test.ts` -- expected: pass
- `npm run check:components && npm run check:circular && npm run check:repo-coverage` -- expected: no new violation
