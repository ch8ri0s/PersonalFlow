---
title: 'DW-2 — Calendar ignores contacts-only Outlook accounts'
type: 'bugfix'
created: '2026-10-06'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Deferred-work DW-2. Once `MICROSOFT_CLIENT_ID` is set, the Calendar plugin registers `MicrosoftCalendarConnector`, and `CalendarAccountResolver` then lists every connected `Integration{provider:'outlook'}` as a calendar account. But Story 54.1's Outlook grant is contacts-only (`Contacts.Read`, tokens under `personalflow-outlook-oauth`), so every calendar sync for that account fails with "No OAuth credentials found".

**Approach:** Calendar account resolution treats a Microsoft (`outlook`) Integration as a calendar account only when the scopes recorded on that entity include `Calendars.Read`. Either form counts: the short `Calendars.Read`, or the full URI `https://graph.microsoft.com/Calendars.Read`. Outlook stays read-only `Contacts.Read` (epic FR-AR47). Google account resolution is unchanged. The fix closes DW-2 in `deferred-work.md` and removes the DW-2 precondition bullet from Story 54.2's "Previous Story Intelligence".

</frozen-after-approval>

## Implementation Notes

- **Choke point.** `CalendarAccountResolver.listAccounts` is the only calendar lookup of `Integration` entities; `findAccount`, `getPrimaryAccount`, the coordinator, the scheduler and the handlers all go through it (grep of `src/plugins/calendar*`). The filter lives there, so every path is covered.
- **Data-driven requirement.** New `CALENDAR_ACCOUNT_REQUIRED_SCOPE` in `src/plugins/calendar-core/providerVocabulary.ts`, next to `CALENDAR_ACCOUNT_ENTITY_PROVIDER`. It is `{ microsoft: 'Calendars.Read' }`. Google has no entry, so its resolution is untouched.
- **Scope matching (`grantsScope`, private to the resolver):**
  - `properties.scopes` may be a string array (how 54.1 writes it) or a space-delimited string. Anything else grants nothing, so it fails closed.
  - A token matches when it equals the required scope, or ends in `/Calendars.Read` (resource-qualified Graph URI, as in `MICROSOFT_OAUTH_PROFILE`). Look-alikes such as `MyCalendars.Read` and `Calendars.ReadWrite.Shared` do not match.
- **Fail-closed is safe:** no code path has ever created a calendar-granted Microsoft Integration (the Microsoft calendar connect flow was never wired), so no existing account is hidden.
- **Files:**
  - `src/plugins/calendar-core/providerVocabulary.ts`, `CalendarAccountResolver.ts`.
  - `tests/unit/plugins/calendar-core/CalendarAccountResolver.test.ts`: new describe block (accept and skip tables, a mixed list, Google unchanged). Two existing Microsoft fixtures now carry a `Calendars.Read` grant, which is what they model.
  - `tests/unit/plugins/calendar-core/CalendarSyncCoordinator.test.ts`: Microsoft fixture given a grant; fixture type widened.
  - `_bmad-output/implementation-artifacts/deferred-work.md`: DW-2 set to `done` with a `resolution:` line.
  - `54-2-per-folder-delta-sync-into-the-engine.md`: precondition bullet removed and replaced by a one-line closure note.
- **Verification:** the new tests failed first (6 red), then all of `tests/unit/plugins/calendar-core` + `tests/unit/plugins/calendar` passed (14 files, 139 tests). Typecheck 0 errors; eslint 0 errors on changed files; prettier applied.
- **Review patches applied:**
  - Documented the token-store invariant in `CALENDAR_ACCOUNT_REQUIRED_SCOPE`.
  - Changed the wording to say "recorded" scopes, not "granted".
  - Exact-match / no-hierarchy wording, plus the test label.
  - Added a coordinator-level DW-2 test.
  - Added a 54.2 pointer about the dormant connector.
- **Mutation check:** disabling the filter turns all 7 new tests red.
- **Final run:** calendar-core + calendar, 14 files, 140 tests; typecheck 0 errors; eslint 0 errors.

## Review Triage Log

Blind Hunter only (one-shot route), 9 findings: medium 2, low 6, false 1.

- `[medium]` `[patch]` The scope check stands in for "the calendar connector can get a token"; if Outlook ever adds `Calendars.Read` without sharing its token store, DW-2 comes back. Patched: an INVARIANT paragraph in the `CALENDAR_ACCOUNT_REQUIRED_SCOPE` doc comment.
- `[low]` `[patch]` The doc called them "granted" scopes, but `markConnected` stores the *requested* `OUTLOOK_OAUTH_SCOPES`. Patched: comments now say "recorded (requested and stored)".
- `[low]` `[patch]` The test called `Calendars.ReadWrite.Shared` a "look-alike", but it does carry calendar read; rejecting it is a deliberate exact-match, fail-closed choice. Patched: relabelled the test case and documented "no scope-hierarchy expansion".
- `[low]` `[reject]` Matching is case-sensitive and accepts any `/Calendars.Read` resource prefix. Every recorded scope is written by our own OAuth code with canonical casing, so users would rarely hit this, and per-provider resource matching adds complexity.
- `[low]` `[reject]` A skipped contacts-only account is not logged. The skip runs on every `listAccounts` call, including each scheduler tick, so a log line would be per-tick noise; the 54.2 note now explains the expected "connector registered, no account" state.
- `[medium]` `[patch]` The DW-2 failure path (coordinator sync against a contacts-only account) was untested. Patched: a `CalendarSyncCoordinator` test asserts the Microsoft connector is never called and errors stay at 0. The mutation check confirms it fails without the filter.
- `[low]` `[defer]` The contacts grant and a future calendar grant share the `Integration{provider:'outlook'}` key. Not reachable until a Microsoft calendar connect flow exists. Logged in `deferred-work.md` (source_spec: this spec).
- `[false]` `[reject]` "Spec says in-progress while DW-2 is marked done." This was a mid-run snapshot: the spec is finalized to `done` in the same commit that closes DW-2.
- `[low]` `[patch]` 54.2 lost its pointer to the dormant connector, which still registers once a client id is set. Patched: the 54.2 closure note explains that seeing "Microsoft connector registered" with no Microsoft account is expected.
