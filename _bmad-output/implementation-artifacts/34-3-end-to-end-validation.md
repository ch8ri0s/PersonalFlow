# Story 34.3: End-to-End Validation

Status: ready-for-dev

## Story

As a developer,
I want comprehensive validation that the plugin system and Gmail extraction work correctly,
So that I have confidence before extracting more integrations.

## Acceptance Criteria

1. **Given** the plugin system is implemented and Gmail is extracted **When** validation runs **Then** all 13,400+ tests pass **And** `npm run typecheck` passes with zero errors **And** `npm run lint` passes with zero warnings **And** the app boots successfully and all integration pages load

2. **Given** Gmail plugin is enabled **When** I test the full OAuth flow **Then** Connect Gmail → OAuth consent → token stored → scan emails → discover contacts → review suggestions → disconnect — all work

3. **Given** Gmail plugin is disabled in settings **When** the app boots **Then** Gmail-related UI shows a disabled state **And** no Gmail IPC handlers respond **And** the rest of the app is fully functional

4. **Given** Gmail plugin's `onLoad()` is artificially made to throw **When** the app boots **Then** the error is logged **And** Gmail is marked as `status: 'error'` in PluginRegistry **And** all other services and plugins load normally **And** the app is fully functional minus Gmail

5. **Given** the ESLint boundary is tested **When** I inspect all files in `src/plugins/gmail/` **Then** zero imports from `src/services/**` or `src/repositories/**` **And** `src/plugins/core/types.ts` has zero implementation imports

## Tasks / Subtasks

- [ ] Task 1: Automated test suite verification (AC: #1)
  - [ ] 1.1: Run `npm run typecheck` — must pass with zero errors
  - [ ] 1.2: Run `npm run lint` — must pass with zero warnings
  - [ ] 1.3: Run `npm test` — all existing tests must pass, verify count is >= 13,400
  - [ ] 1.4: Check for any skipped tests related to Gmail — investigate and unskip if possible
  - [ ] 1.5: Verify no test files have broken imports (grep for import errors in test output)

- [ ] Task 2: Gmail OAuth full flow — manual test (AC: #2)
  - [ ] 2.1: Start the app with `npm run dev`
  - [ ] 2.2: Navigate to Settings → Integrations → Gmail
  - [ ] 2.3: Click Connect Gmail → verify OAuth consent screen opens in browser
  - [ ] 2.4: Complete OAuth → verify token is stored (check Settings entity in DB)
  - [ ] 2.5: Trigger Gmail scan → verify progress updates in Activity Center
  - [ ] 2.6: Wait for scan completion → verify discovered contacts appear as suggestions
  - [ ] 2.7: Review a suggestion (accept/reject) → verify entity created/rejected
  - [ ] 2.8: Disconnect Gmail → verify OAuth token is revoked and integration entity updated
  - [ ] 2.9: Verify Gmail section shows disconnected state after revocation

- [ ] Task 3: Gmail plugin disabled — manual test (AC: #3)
  - [ ] 3.1: Set `settings.plugins.gmail.enabled = false` (via SettingsService or direct DB edit)
  - [ ] 3.2: Restart app → verify boot completes successfully
  - [ ] 3.3: Navigate to Settings → Integrations → verify Gmail shows disabled/unavailable state
  - [ ] 3.4: Open DevTools → attempt `window.kg.gmailScan.start()` → verify error response (handler not registered)
  - [ ] 3.5: Verify all non-Gmail features work: contacts, companies, search, command palette, notes
  - [ ] 3.6: Re-enable Gmail → restart → verify Gmail is functional again

- [ ] Task 4: Error isolation — manual test (AC: #4)
  - [ ] 4.1: Temporarily modify Gmail plugin's `onLoad()` to throw: `throw new Error('Test: Gmail plugin crash')`
  - [ ] 4.2: Start app → verify boot completes without crash
  - [ ] 4.3: Check logs → verify error is logged with plugin name and stack trace
  - [ ] 4.4: Verify PluginRegistry reports Gmail as `status: 'error'`
  - [ ] 4.5: Verify all other features work: contacts, companies, search, Apple Contacts (if connected), LinkedIn
  - [ ] 4.6: Revert the temporary modification

- [ ] Task 5: ESLint boundary verification (AC: #5)
  - [ ] 5.1: Run `npx eslint src/plugins/gmail/` — verify zero violations
  - [ ] 5.2: Intentionally add a test import `import { EntityServiceFacade } from '../../services/kg/EntityServiceFacade'` to a Gmail plugin file → verify ESLint catches it
  - [ ] 5.3: Revert the test import
  - [ ] 5.4: Verify `src/plugins/core/types.ts` has zero non-type imports: `grep -E "^import [^t]" src/plugins/core/types.ts` should return nothing (only `import type` allowed)

- [ ] Task 6: License header verification (AC: #1)
  - [ ] 6.1: Verify all files in `src/plugins/gmail/` have commercial license headers: `grep -rL "LicenseRef-PersonalFLOW-Commercial" src/plugins/gmail/` should return nothing
  - [ ] 6.2: Verify all files in `src/plugins/core/` have EUPL headers: `grep -rL "EUPL-1.2" src/plugins/core/` should return nothing
  - [ ] 6.3: Verify core service files still have EUPL headers (spot check 3-5 files)

- [ ] Task 7: Regression smoke test (AC: #1)
  - [ ] 7.1: Create a new contact → verify KG entity created
  - [ ] 7.2: Create a company → link contact to company → verify relation
  - [ ] 7.3: Use Cmd+K search → verify results appear
  - [ ] 7.4: Open graph view → verify nodes render
  - [ ] 7.5: Check Activity Center → verify recent activities display
  - [ ] 7.6: Open Settings → verify all panels load without errors

- [ ] Task 8: Document any issues found (AC: #1-#5)
  - [ ] 8.1: If any issues found, create a list of bugs/fixes needed
  - [ ] 8.2: Fix critical issues that block validation (e.g., broken imports, missing handlers)
  - [ ] 8.3: Update Story 34.3 completion notes with any fixes applied

## Dev Notes

### This is a Validation Story — Not a Feature Story

This story produces no new code (except bug fixes discovered during validation). Its purpose is to build confidence that Stories 34.1 and 34.2 were implemented correctly before proceeding with LinkedIn extraction (Epic 35).

### Prerequisites

Both must be implemented and merged before starting this story:

- **Story 34.1**: Plugin Core Infrastructure (`src/plugins/core/` exists with types, registry, factory, ESLint rules)
- **Story 34.2**: Gmail Plugin Extraction (`src/plugins/gmail/` exists with all Gmail code moved)

### Manual Testing Setup

For OAuth testing (Task 2), you need:

- Google OAuth credentials configured (client_id + client_secret in settings)
- A Gmail account to test with
- Network connectivity for OAuth flow

If OAuth credentials are not available, document which steps were skipped and why.

### DevTools Console Commands for Testing

```javascript
// Check if Gmail plugin is loaded
// (exact API depends on Story 34.1 implementation)

// Test Gmail scan (when connected)
await window.kg.gmailScan.start();
await window.kg.gmailScan.getProgress();
await window.kg.gmailScan.cancel();

// Force welcome screen for fresh testing
await window.kg.user.updateOnboarding(0, false);
location.reload();
```

### What "Disabled State" Looks Like

When Gmail plugin is disabled:

- Preload still exposes `window.kg.gmailScan` (it's hardcoded in preload)
- But IPC handler calls return errors because no handlers are registered
- UI should handle this gracefully — show "integration unavailable" or hide Gmail options
- Other integrations (Apple Contacts, LinkedIn) should be unaffected

### Error Isolation Expected Behavior

When Gmail's `onLoad()` throws:

- `PluginRegistry.loadAll()` catches the error via try/catch
- Logs: `[PluginRegistry] Plugin 'gmail' failed to load: Test: Gmail plugin crash`
- Plugin status set to `'error'`
- All subsequent plugins continue loading
- App boots fully — only Gmail functionality is unavailable

### Shared Type Extraction Verification

Story 34.2 extracted `DiscoveredContact` and `DiscoveredCompany` to shared scanning types. Verify:

- `src/services/kg/integrations/scanning/types.ts` exists with these types
- `DataSourceScanAdapter.ts` imports from `./types` (not from Gmail plugin)
- `CsvScanAdapter.ts` imports from shared types (not from Gmail plugin)
- `DataSourceScanOrchestrator.ts` imports from shared types

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story 34.3] — Story requirements
- [Source: _bmad-output/implementation-artifacts/34-1-plugin-core-infrastructure.md] — Plugin core story (prerequisite)
- [Source: _bmad-output/implementation-artifacts/34-2-gmail-plugin-extraction.md] — Gmail extraction story (prerequisite)
- [Source: src/main/preload.ts] — Preload bindings with gmail:\* channels (lines 27, 629-661)

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
