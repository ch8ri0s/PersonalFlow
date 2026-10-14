---
title: 'Preserve Apple consent refusal codes through AppleContactsConnector.fetchData'
type: 'bugfix'
created: '2026-10-09'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
baseline_commit: '99c315455a5ef1909637e963bbbca6ff196f9f17'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `AppleContactsSyncService.syncFromApple` returns its consent refusal with a `code` (`CONSENT_REQUIRED` or `CONSENT_UNAVAILABLE`, via `consentRefusal`). `AppleContactsConnector.fetchData` rebuilds every failure from `syncResult.error` alone, so a generic connector caller cannot tell "consent missing or withdrawn" from "consent store unreadable" (Epic 62 retro finding 9, action item 25).

**Approach:** On a failed `syncFromApple`, carry the result's `code` onto the connector's failure `ServiceResult` when present, the same shape `GmailConnector` already uses (`...(result.code ? { code: result.code } : {})`). Add adoption tests for both consent codes and for a code-less failure, which must stay code-less.

</frozen-after-approval>

## Implementation Notes

- `src/plugins/apple-contacts/connector/AppleContactsConnector.ts`:
  - `fetchData` passes `syncResult.code` to `createSyncFailure`, which now takes an optional `code` (typed `ServiceResult<SyncResult>['code']`) and spreads it only when present, the same shape as `GmailConnector.ts:75`.
  - The `catch` path still builds a code-less failure: `syncFromApple` returns its refusals and does not throw them.
- `tests/unit/connectors/AppleContactsConnector.test.ts`: `it.each` over `CONSENT_REQUIRED_CODE` / `CONSENT_UNAVAILABLE_CODE` asserts the exact failure result, including `code`. The existing generic-failure test now asserts there is no `code` key.
  - The mocked results use literals, not `consentRefusal()`: `AppleContactsWriteBack` imports the native `MacContactsBridge` at runtime.
- Verification: the connector test file passes 35/35. Reverting the pass-through fails exactly the 2 new tests. `npm run typecheck` is clean; ESLint and Prettier are clean on the source (ESLint ignores this test path).
- Review patches:
  - New cross-boundary pins in `AppleContactsSyncService.consentGate.test.ts`. The REAL service refuses (revoked / unreadable store), and the REAL `AppleContactsConnector.fetchData` carries `{error, code}`, which matches the retro's verification-gap list.
  - The connector unit test now uses the real `consentRefusal()` fixtures. This corrects the bullet above: importing `AppleContactsWriteBack` in a unit test is fine, as the consentGate suite already does.
  - Added a code-without-error case and a throwing-`syncFromApple` (code-less) case.
  - The JSDoc now cites `GmailConnector.authenticate`, which is where the pass-through comes from.
- Final verification: both test files pass 62/62. Reverting the pass-through fails 5 tests, including both cross-boundary pins. `typecheck`, `lint` and Prettier are clean.

## Review Triage Log

Blind hunter, 2026-10-09:

- **No cross-boundary test (real service → connector).** Medium. The retro's verification-gap section names it, and Gmail has the matching pin. → patch.
- **Literal fixtures, with a wrong reason in the notes.** Low. `consentGate.test.ts` already imports `AppleContactsWriteBack`; the invented message matched neither real refusal. → patch.
- **"Same shape as GmailConnector" is misleading.** Low. `:75` is `authenticate`, not `fetchData`. → patch (JSDoc).
- **`GmailConnector.fetchData` drops the same codes.** Low. Real (`GmailConnector.ts:132-137`), but it predates this change and the intent is Apple-only. → defer.
- **`testConnection` reports healthy while consent is withdrawn; `authenticate` / `testConnection` drop codes.** Low. Real (`:150-167` never consults consent), but it predates this change. → defer.
- **The catch path and code-without-error are untested.** Low. The fix is a direct test addition. → patch.
- **No consumer reads `code` today.** Low. True (`connector:sync` has no caller), but informational; the fix would be a spec edit. → reject.
- **"Item 25" vs "action 7" numbering.** Low. "Item 25" is the canonical sprint key, used the same way by items 20, 22 and 23. → reject.
- **The truthiness guard drops a `0` or `''` code.** Low. Neither is producible: codes are `CONSENT_*` strings. It matches Gmail's idiom. → reject.

