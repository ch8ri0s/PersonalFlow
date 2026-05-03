# Story 5.14: Auto-Trigger Full-Mailbox Gmail Scan on First AI Dedup

Status: backlog

## Story

As a PersonalFLOW user who completed onboarding with the lite scan,
I want the first time I run AI deduplication to automatically refresh my full Gmail mailbox first,
so that the dedup pass works against my complete contact graph instead of the truncated 100-sender / 6-month sample from onboarding.

**Epic context:** Epic 5, third and final follow-up story. Story 5.12 capped the onboarding scan at 100 unique senders / 6 months for fast first-value. Story 5.13 made the classifier filter automated senders well enough to keep a deep scan useful. Story 5.14 closes the loop: when the user runs `duplicate:run-scan` for the first time after completing onboarding, kick off a full-mailbox Gmail re-scan first, wait for it to complete, then run dedup against the now-complete contact set.

The deep scan runs ONCE per Gmail integration. After that, the flag clears and dedup behaves as it does today.

**Audience:** End user — they just see "Refreshing your full inbox before dedup" on the first dedup run, slightly longer wait, much richer dedup result.

## Acceptance Criteria

1. **AC1 — Onboarding sets the flag**: When the Gmail onboarding wizard completes (user reaches the summary step on `GmailOnboarding.tsx`), the `gmail_deep_scan_pending` Setting entity is created/updated to `'true'` via the existing `SettingsService.setSetting`. Failures are logged but non-fatal.

2. **AC2 — Dedup reads the flag**: At the top of `kgDuplicateDetectionService.runFullScan()`, read the `gmail_deep_scan_pending` setting. When `true` AND a Gmail Integration with `status === 'connected'` exists, trigger the deep scan.

3. **AC3 — Deep scan params**: The triggered scan calls `gmailScanService.startScan({ incremental: false })` — no `since`, no `max_unique_senders`. This is the unbounded full-mailbox scan.

4. **AC4 — Block dedup until scan completes**: Dedup awaits the Gmail scan's `'completed'` or `'error'` event before proceeding. Subscribe via `gmailScanService.onProgress(...)`. Resolve a promise on terminal status; reject is NOT used (errors fall through to "continue with current contacts").

5. **AC5 — Error fallback**: If the deep scan fails (`status === 'error'`), log the error, clear the flag (so we don't retry forever), and proceed with dedup against current contacts.

6. **AC6 — Flag cleared on completion**: Whether scan succeeded, errored, or was cancelled, the flag is cleared via `SettingsService.deleteSetting('gmail_deep_scan_pending')` so this only ever runs ONCE per integration.

7. **AC7 — Flag absent → no behaviour change**: When the flag is absent (existing users, or the second/third/Nth dedup run), `runFullScan` proceeds straight to dedup with no Gmail scan. Regression must be tested explicitly.

8. **AC8 — Gmail integration disconnected → flag cleared, dedup proceeds**: If the flag is `true` but no connected Gmail Integration exists, clear the flag and run dedup against current contacts. Don't block on a Gmail scan we can't perform.

9. **AC9 — Re-running onboarding doesn't re-set the flag**: Re-running Gmail onboarding (e.g., after disconnect + reconnect) does NOT re-set the flag if the user has already had one deep scan. Use a different Setting like `gmail_deep_scan_completed_at: <ISO>` as a "has run before" marker. Only set `gmail_deep_scan_pending` if `gmail_deep_scan_completed_at` is unset.

10. **AC10 — Renderer feedback**: Whatever component invokes `duplicate:run-scan` (likely the duplicate-management page or activity center — confirm during implementation) shows a clear "Refreshing your full inbox before dedup..." status while the deep scan runs. Reuses existing `gmail:scan:progress` event subscription pattern.

11. **AC11 — Activity registry integration**: The Gmail scan part registers as its own activity in `ActivityRegistryService` with `workflow_type: 'gmail_deep_scan'` so the activity center shows it (already wired for normal scans via `GmailScanService`). The dedup part is its own existing activity. Two consecutive activities on the timeline.

## Tasks / Subtasks

- [ ] **Task 1 — Set flag on onboarding completion** (AC: 1, 9)
  - [ ] 1.1 In `GmailOnboarding.tsx`, when user reaches the summary step (after `fetchFinalResults`), read `gmail_deep_scan_completed_at`. If unset, call `kg:settings:update` to set `gmail_deep_scan_pending = 'true'`.
  - [ ] 1.2 Errors logged via console.warn but onboarding continues — flag setting is best-effort.
  - [ ] 1.3 Look for the existing `completeOnboarding` hook to see if there's a cleaner main-process hook (`onComplete` event) — if yes, set the flag from main side instead.

- [ ] **Task 2 — Read flag in dedup service** (AC: 2, 3, 4, 5, 6, 7, 8)
  - [ ] 2.1 Locate `kgDuplicateDetectionService.runFullScan()` (start at `src/electron/handlers/migrated/duplicateHandlers.ts:558` → trace to the service file).
  - [ ] 2.2 At the top of `runFullScan`, read `gmail_deep_scan_pending`.
  - [ ] 2.3 If `true`, query for a Gmail Integration with `status === 'connected'`. If absent, clear the flag and continue to existing dedup.
  - [ ] 2.4 If present, await `gmailScanService.startScan({ incremental: false })` then resolve on `progress.status === 'completed' | 'error' | 'cancelled'`.
  - [ ] 2.5 Clear `gmail_deep_scan_pending`. Set `gmail_deep_scan_completed_at = <ISO now>`.
  - [ ] 2.6 Continue to existing dedup pipeline.

- [ ] **Task 3 — Renderer feedback** (AC: 10)
  - [ ] 3.1 Find the dedup invocation site (probably `src/renderer/src/pages/Duplicates.tsx` or similar).
  - [ ] 3.2 Subscribe to `gmail:scan:progress` while dedup runs. Show "Refreshing your full inbox before dedup" with the live counter from the scan progress.
  - [ ] 3.3 Once Gmail scan completes, switch to the existing dedup progress UI.
  - [ ] 3.4 i18n keys: `duplicates.deepScan.title`, `duplicates.deepScan.subtitle` in en + fr + i18n test setup.

- [ ] **Task 4 — Tests** (AC: all)
  - [ ] 4.1 Unit (`tests/unit/services/kg/duplication/runFullScan.deepScan.test.ts`): flag set + integration connected → triggers scan, awaits completion, runs dedup. Flag set + no integration → clears flag, runs dedup directly. Flag absent → skips scan path entirely.
  - [ ] 4.2 Unit (`GmailOnboarding` test from 5.12 — extend): on summary step entry, sets `gmail_deep_scan_pending` if `gmail_deep_scan_completed_at` is unset. Does NOT re-set on re-onboarding.
  - [ ] 4.3 Integration (`tests/integration/duplication/onboarding-to-deep-dedup.test.ts`): full flow — complete onboarding → run dedup → assert deep scan ran → assert dedup ran against the larger contact set → assert flag cleared and `completed_at` written.

## Dev Notes

### Why "first dedup" not "auto on onboarding complete"

Per the user's design call: deep scan blocks dedup, but dedup is the trigger. Reasons:

1. Onboarding-complete is a happy moment the user spent time on; making them wait another 10 minutes for a deep scan would tank the experience.
2. A user may never run dedup; doing the deep scan eagerly wastes API quota.
3. Dedup is the natural moment where "completeness of the dataset" actually matters.

### Why a Setting flag, not a queue

Settings are simpler and idempotent. Reading at the top of `runFullScan` is one DB query. The flag pattern matches existing precedents (`gmail_last_scan_at`, etc.).

### Performance expectations

A full mailbox scan can take 5–15 minutes for a typical Gmail account (10–50k messages). With story 5.13's classifier in place, ~70% of senders should be filtered, so the discovered-contacts Map stays manageable (~500-2000 distinct people). The dedup pass over 2000 contacts should still complete in seconds.

### Files NOT to touch

- `gmailScanService` itself — already supports `incremental: false` for full scan.
- Integration with non-Gmail sources — only Gmail has this auto-trigger.

### References

- Plan: `/Users/olivier/.claude/plans/b-5-two-stage-6-pure-lake.md`
- Stories 5.12 + 5.13 (prerequisites).
- Existing dedup: `duplicate:run-scan` IPC at `src/electron/handlers/migrated/duplicateHandlers.ts:558`.
- Settings precedent: `gmail_last_scan_at` Setting in `getLastScanTimestamp` (`GmailScanService.ts`).

## Dev Agent Record

### Agent Model Used

(to be filled by dev agent)

### Debug Log References

(to be filled by dev agent)

### Completion Notes List

(to be filled by dev agent)

### File List

(to be filled by dev agent)

### Change Log

(to be filled by dev agent)
