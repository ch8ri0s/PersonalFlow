---
title: 'Close the remaining consent read races (Epic 62 retro item 24)'
type: 'bugfix'
created: '2026-10-14'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '2f7b92e22fbb6918ee3f121a2df918601daa318b'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Epic 62 retro finding 7 / item 24 has three gaps that `spec-62-retro-19-24-consent-disclosure-lifecycle.md` left open:

- 7a: `useConsent.fetchConsents` has no request id, so a stale response, failure, or `isLoading=false` can overwrite a newer request.
- 7b: `useIntegrationStatus` commits consent and seal at different times. A card can render a mixed-time pair, and a failed seal read keeps the old `sealPresent`.
- The Apple gate reads the seal, then consent, with no seal re-check. Gmail's gate has one, so a backfill that seals in between still gets "allow" from an unsealed absence.

**Approach:**

- Add latest-request sequencing to `useConsent`.
- Add one sequenced consent+seal snapshot hook that `useIntegrationStatus` uses instead of `useConsent` plus its own seal state.
- Port Gmail's re-check-before-unsealed-allow to `evaluateMacContactsConsent`.
- Also fold in deferred item D2: read `t` through a ref in `loadGmailStatus`, so a language change no longer re-runs every status load.

## Boundaries & Constraints

**Always:**

- A failed or malformed read of either store means `readFailed`. A snapshot never keeps a value from an older request.
- Consent policy stays in `classifyConsentAccess`, and both reads go through the strict decoders.
- `useIntegrationStatus` must not grow past its 320-line baseline. Tighten the baseline if it shrinks.

**Never:**

- No IPC contract, migration, or consent-policy changes.
- No polling or timers.
- Do not change `hasConsent` behaviour. An unreadable row reads as not granted, which fails closed into the disclosure. Only drop its "item 24 scope" doc pointers.
- No Gmail gate changes.
- Do not mock `privacyClient` in `useConsent.test.tsx`.

## I/O & Edge-Case Matrix

| Scenario                            | Input / State                                    | Expected Output / Behavior                                     | Error Handling                          |
| ----------------------------------- | ------------------------------------------------ | -------------------------------------------------------------- | --------------------------------------- |
| Stale consent response              | `fetchConsents` A then B; B resolves, A resolves | Rows stay B's                                                  | A's failure leaves `error` null         |
| Overlapping loading                 | A resolves while B is pending                    | `isLoading` stays true until B settles                         | N/A                                     |
| Half-loaded snapshot                | Second refresh: seal resolved, consent pending   | Card shows the first refresh's pair, never new seal + old rows | N/A                                     |
| Seal read fails after a sealed read | Seal rejects or decodes to `unavailable`         | `readFailed` true and `sealPresent` false                      | Card shows `CONSENT_UNAVAILABLE`        |
| Unmount mid-refresh                 | Response lands after unmount                     | Nothing committed                                              | N/A                                     |
| Language change                     | `t` changes identity                             | `loadAllStatuses` identity unchanged, so no reload             | N/A                                     |
| Apple seal lands between reads      | Seal unsealed, record absent, re-check sealed    | `CONSENT_REQUIRED`                                             | Re-check throws → `CONSENT_UNAVAILABLE` |
| Apple granted on unsealed           | Seal unsealed, record granted                    | `allow` with no re-check (one seal read)                       | N/A                                     |

</frozen-after-approval>

## Code Map

- `src/renderer/src/hooks/useConsent.ts:59-89`: `fetchConsents` has no request id. The mount effect and `loadAllStatuses` overlap on mount. Extract the read+normalize step (`source ?? 'user_granted'`, `[]`+error on failure, never throws) into an exported `readConsentRows()` so the snapshot hook reuses it. Lines 29-37 hold the "item 24 scope" pointer.
- `src/renderer/src/hooks/app/useIntegrationStatus.ts:122-148`: the `useConsent()` call plus `consentSealPresent` / `consentSealReadFailed` / `loadConsentSeal` all move into a new `useConsentStatusSnapshot.ts` next to it. `:202-220` `loadAllStatuses` calls `snapshot.refresh`. `:405-409` `consentInputs` becomes the snapshot object, and `useConsentBlockedStatus` memoises on it. `:150-185` `loadGmailStatus` has deps `[toast, t]`; D2 changes it to `tRef` (pattern: `useSettings.ts:103-109`). `gmailLoadIdRef` (`:131,151,166`) is the in-file sequencing idiom to mirror.
- `src/plugins/apple-contacts/services/appleConsentGate.ts:131-151`: `evaluateMacContactsConsent`. The re-check rule to port is `gmailConsentGate.ts:96-117`: re-read only when `decision === 'allow'`, the seal was unsealed, and `record.granted !== true`. The injected `isSealed` throws when unreadable, and the existing catch maps that to `CONSENT_UNAVAILABLE`.
- `src/services/kg/privacy/ConsentService.ts:~189`: doc comment only, to drop the "item 24 scope" pointer.
- Tests:
  - `tests/unit/hooks/useConsent.test.tsx`: real `privacyClient` over a mocked `kg.invoke`.
  - `tests/unit/hooks/useIntegrationStatus.test.ts`: mocks `privacyClient.getConsents` and `settingsClient.get` via `vi.hoisted`; the "persisted consent block reason" suite.
  - `tests/unit/plugins/apple-contacts/services/appleConsentGate.test.ts:284-302`: "re-reads the SEAL on every call" expects `isSealed` ×2 and must become ×3 with the re-check.
  - Re-check test pattern: `tests/unit/plugins/gmail/services/gmailConsentGate.test.ts:230-268`.
- Consumers of `useIntegrationStatus`: only `useSettingsLogic.ts`, which calls `loadAllStatuses` on mount. Other `useConsent` users (`IntegrationConsentRow`, `useConsentGatedConnect`) keep it unchanged.

## Tasks & Acceptance

**Execution:**

- [x] `src/renderer/src/hooks/useConsent.ts`: `readConsentRows()`, request-id guard on the commit and on `isLoading`, and an unmount bump. Edit the doc pointer.
- [x] `src/renderer/src/hooks/app/useConsentStatusSnapshot.ts` (new): one `{consents, sealPresent, readFailed}` state; `refresh` reads both stores in parallel and commits once if it is still the latest request; unmount bump.
- [x] `src/renderer/src/hooks/app/useIntegrationStatus.ts`: use the snapshot, `tRef` in `loadGmailStatus`, and drop the now-unused code.
- [x] `src/plugins/apple-contacts/services/appleConsentGate.ts`: re-check the seal before an unsealed non-granted allow. Update the doc comment.
- [x] `src/services/kg/privacy/ConsentService.ts`: doc pointer only.
- [x] Tests: at least one deferred-promise test per I/O Matrix row, in the test files from the Code Map plus a new `tests/unit/hooks/useConsentStatusSnapshot.test.tsx`. Update the Apple ×2 → ×3 case.
- [x] `sprint-status.yaml` item 24 → `done`. Mark the two `deferred-work.md` entries (sequencing, and the D2 language reload) resolved by this spec.

**Acceptance Criteria:**

- Given each I/O Matrix row's test, when its fix line is reverted, then that test fails.
- Given the change, when `npm run check:components` runs, then there are no new violations and the `useIntegrationStatus` baseline does not grow.

## Implementation Notes

- **`readConsentRows()` now requires an array.** A `success: true` read whose `data` is not a list resolves `[]` plus an error. Before, the same input failed by throwing inside `.map`, so the outcome is unchanged.
- **The snapshot hook has no mount read.** `useIntegrationStatus`'s only consumer (`useSettingsLogic`) already calls `loadAllStatuses` on mount. The statuses themselves load only through that call, so `useIntegrationStatus` already depended on the caller invoking it. Until the first refresh commits, cards see `{[], unsealed, readable}`, as they did before.
- **Unmount tests use React 19's `<Activity>`.** A hidden boundary runs every effect cleanup but keeps state, so a commit after cleanup becomes visible. After a real unmount the state is gone, so such a commit can't be observed.
- **Size baseline.** `useIntegrationStatus` went from 320 to 266 lines, and the baseline was tightened.
- **Revert checks.** 14 single-line reverts across the four source files each failed the matrix test that covers them. A shared `tests/helpers/deferred.ts` provides `deferred()` and `flushAsync()`.
- **Verification.** `consent-revoke-gate.test.ts` runs under `node-db-isolated`, not `node-db`, so the Verification command was corrected.
- **bmad-review follow-up (2026-10-15)**, after commits `cc8ebe3ec` / `52b17ad00`. The adversarial and edge-case lenses both found that the snapshot's parallel `Promise.all` could straddle the startup backfill. The backfill writes grants, then two settings writes, then the seal.
  - `refresh` now reads seal-first, then consent. A new test, "reads the seal before the consent rows", fails against the parallel version.
  - The card-level snapshot suite now resets its mocks to rejecting defaults, so it no longer inherits another suite's implementations.
  - The `tRef` comment now says the layout-effect timing is not pinned by a test.
  - Five findings went to `deferred-work.md`: the shared re-check helper, a snapshot `loaded` flag, refreshing on Refresh/`kg:change`, translated load errors, and the unused `getConsents` read in the gated connect.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-10-14): blind-hunter (B), edge-case-hunter (E), verification-gap (VG).

| #   | Finding                                                                                                                                                               | Verdict | Evidence                                                                                                                                                                                                                                                                                                                                                                                                              | Route      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| VG1 | No `useConsent` test commits the _latest_ read's failure (`error`, `[]`, `isLoading=false`); mutating `setError(read.error)` → `setError(null)` keeps the suite green | medium  | Pre-verified. Every sequencing case ends on a successful latest read, and every other importer mocks the hook.                                                                                                                                                                                                                                                                                                        | patch (G1) |
| B1  | The resolving spec is absent from the review diff                                                                                                                     | false   | It was left out on purpose: the claims file goes only to the edge-case layer. The spec is a new file and ships in the same commit.                                                                                                                                                                                                                                                                                    | reject     |
| B2  | The card-level "seal read fails after a sealed read" test passes on the pre-change code                                                                               | low     | Verified. `deriveConsentBlockReason` returns `CONSENT_UNAVAILABLE` on `readFailed` before it reads `sealPresent`, and the old code set `consentSealReadFailed`. The test still guards the snapshot's `readFailed` wiring. Only `useConsentStatusSnapshot.test.tsx` pins `sealPresent: false`, but the `deferred-work.md` resolution claims all three files pin the interleavings.                                     | patch (G2) |
| E5  | Same as B2                                                                                                                                                            | low     | Same root cause.                                                                                                                                                                                                                                                                                                                                                                                                      | patch (G2) |
| B3  | The `useConsent` overlap rationale names `useSettingsLogic`/`loadAllStatuses`, which no longer reach `useConsent`                                                     | low     | Verified. `useIntegrationStatus` dropped `useConsent`. The remaining overlap is the mount read against the fetch that `grantConsent`/`revokeConsent` run after a write. That goes through the same `fetchConsents` the `refresh` tests drive, so only the comments are stale.                                                                                                                                         | patch (G3) |
| B4  | The header says only the latest `fetchConsents` commits `error` and nothing commits after unmount, but `grantConsent`/`revokeConsent` call `setError` unguarded       | low     | Verified for the doc. Behaviour: a late mount read now commits `setError(null)` over a grant error. No consumer renders that error, because the row shows its own local error first and the gate keeps `grantError`. The fix is to narrow the doc.                                                                                                                                                                    | patch (G3) |
| B6  | Test label `'granted rows of its own'` feeds `REVOKED_GMAIL`                                                                                                          | low     | Verified at `useConsent.test.tsx:106`.                                                                                                                                                                                                                                                                                                                                                                                | patch (G4) |
| B7  | `Activity` needs React ≥19.2, but `package.json` declares `^19.1.0`                                                                                                   | false   | The lockfile and `node_modules` are on 19.3.0, CI uses `npm ci`, and any fresh resolution of `^19.1.0` picks the newest 19.x. No reachable install gives 19.1.                                                                                                                                                                                                                                                        | reject     |
| B8  | The latest-request + unmount-bump idiom is hand-written in several hooks; suggests `useLatestRequest`/`useLatestRef`                                                  | low     | Real duplication, but the fix is a cross-hook refactor, not a direct correction, and no drift has happened yet. `gmailLoadIdRef`'s missing unmount guard predates this change.                                                                                                                                                                                                                                        | reject     |
| B9  | `flushAsync` hangs under `vi.useFakeTimers()`, and its doc doesn't say so                                                                                             | low     | Verified: it awaits a real `setTimeout(0)`. Adding a doc note is a direct correction. Migrating the other local helpers is a refactor (rejected).                                                                                                                                                                                                                                                                     | patch (G5) |
| B10 | The test comment cites "Deferred item D2", an ID that exists only in the 19-24 spec's review table                                                                    | low     | Verified: `deferred-work.md` gives the entry no ID.                                                                                                                                                                                                                                                                                                                                                                   | patch (G6) |
| B11 | `readConsentRows` is a non-hook helper exported from a hook module                                                                                                    | false   | No defect follows from this. The only importer is the sibling snapshot hook, and the placement keeps the read next to the `IntegrationConsent` type it normalises.                                                                                                                                                                                                                                                    | reject     |
| B5  | The snapshot can't tell "never read" from "read and clean", so cards stamp unblocked until the first refresh                                                          | low     | Predates this change. The old initial `useConsent` state was the same `{[], no error}` + unsealed. Statuses and consent loaded from the same mount effect then too, so a status could already commit first. Fixing it needs a new `loaded` state and an extra branch in `applyConsentBlocked`. The flash shows only for a revoked integration and lasts one IPC round-trip, and the main process enforces either way. | reject     |
| E2  | Same as B5                                                                                                                                                            | low     | Same.                                                                                                                                                                                                                                                                                                                                                                                                                 | reject     |
| E1  | Apple: the backfill grandfathers `mac_contacts` and seals between the consent read and the re-check, so a just-grandfathered install is refused                       | low     | Verified. That call returns `writeBack.consentRefusal(CONSENT_REQUIRED)` once, and the next call re-reads consent and allows. The window needs a sync call concurrent with the first-ever backfill. Gmail's gate makes the same accepted trade-off: it refuses rather than allowing a genuinely missing record in that window. Fixing it adds a third read and a branch.                                              | reject     |
| E3  | `tRef` syncs in a passive `useEffect`, so a `gmail:getStatus` response landing between the language-change commit and the effect flush toasts in the old language     | low     | Verified as possible. The window is one scheduler task, and the cost is one toast in the previous language. The fix is a direct swap to `useLayoutEffect`.                                                                                                                                                                                                                                                            | patch (G7) |
| E4  | "Fails closed into the disclosure" implies `useConsent().hasConsent` drives the disclosure, but it has no production caller                                           | low     | Verified. No renderer code calls the hook's `hasConsent`, and the disclosure gate reads `privacyClient.hasConsent` fresh (`useConsentGatedConnect.ts:61`). The fix is a direct doc correction in two places.                                                                                                                                                                                                          | patch (G8) |

## Design Notes

**Why one snapshot rather than sequencing each field:** even with every field sequenced, the seal would commit before the consent rows, so a card would render (old rows, new seal). The mixed `(absent, sealed)` pair reads `CONSENT_REQUIRED` when both real endpoints allow. A single commit removes the pair across requests. Inside one request, the reads must also run seal-first, then consent, the order the gates use. The backfill writes its grants first and the seal last, so parallel reads could still pair a pre-grant row with the post-seal seal (bmad-review follow-up, below). That pair is the discriminating fixture:

```ts
// load 1: rows [], seal null → not blocked; load 2: seal true resolves, rows held
// → still not blocked; release rows [granted gmail] → not blocked
```

**Item 24's "pin the real callback hierarchy":** already covered by item 19's fresh-DB e2e (`settings-integrations-panel.spec.ts`), which drives the panel → gate → dialog path.

## Verification

**Commands:**

- `npx vitest run tests/unit/hooks tests/unit/plugins/apple-contacts tests/unit/plugins/gmail`: all pass.
- `npx vitest run --project node-db-isolated tests/integration/plugins/consent-revoke-gate.test.ts`: passes (real-service Apple gate; the file is excluded from `node-db`).
- `npm run typecheck && npm run lint && npm run check:components`: clean, no new size violations.
