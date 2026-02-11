# Story 6.11: No Third-Party Data Transmission

Status: ready-for-dev

## Story

As a user,
I want assurance that my data is never sent to advertisers or data brokers,
So that my professional relationships remain private.

## Acceptance Criteria

1. **Given** I am using any feature of the app **When** data is processed **Then** no data is transmitted to advertising networks **And** no data is transmitted to behavioral profiling systems **And** no data is sold or shared with third parties

2. **Given** I review the privacy policy **When** I look for data sharing terms **Then** explicit commitments are made against third-party data sales

3. **Given** the app makes any network requests **When** those requests are analyzed **Then** they are only to: user-authorized integrations (Gmail, etc.) and update servers **And** no requests go to ad networks, trackers, or data brokers

## Tasks / Subtasks

- [ ] Task 1: Audit all outbound network requests (AC: #1, #3)
  - [ ] 1.1: Catalog every domain the app can contact (Gmail API, update server, etc.)
  - [ ] 1.2: Scan codebase for any `fetch`, `http.request`, `net.request`, `XMLHttpRequest` calls
  - [ ] 1.3: Scan for any third-party SDKs that make network calls (analytics, crash reporting, etc.)
  - [ ] 1.4: Scan `package.json` dependencies for known ad/tracking libraries
  - [ ] 1.5: Document all legitimate network endpoints in an allowlist

- [ ] Task 2: Implement Content Security Policy (CSP) allowlist (AC: #1, #3)
  - [ ] 2.1: Configure Electron CSP in `webPreferences` to restrict outbound connections
  - [ ] 2.2: Allowlist only: Gmail API (`googleapis.com`), update server, and localhost
  - [ ] 2.3: Block all other domains by default via `connect-src` directive
  - [ ] 2.4: Add CSP violation reporting to AuditLogService (from Story 6.6)

- [ ] Task 3: Create NetworkAllowlist verification service (AC: #3)
  - [ ] 3.1: Create `src/services/kg/privacy/NetworkAllowlistService.ts`
  - [ ] 3.2: Implement `getAllowedDomains()` returning the list of permitted outbound domains
  - [ ] 3.3: Implement `verifyRequest(url)` checking if a URL is in the allowlist
  - [ ] 3.4: Add IPC handler `privacy:getNetworkAllowlist` in privacyHandlers.ts

- [ ] Task 4: Create privacy commitment UI (AC: #2)
  - [ ] 4.1: Create `src/renderer/src/components/settings/privacy/PrivacyCommitments.tsx`
  - [ ] 4.2: Display explicit commitments: "Your data is never sold", "No advertising networks", "No behavioral profiling"
  - [ ] 4.3: Show the network allowlist - list of domains the app can contact and why
  - [ ] 4.4: Link to full privacy policy document
  - [ ] 4.5: Add i18n keys for all commitment statements

- [ ] Task 5: Add network request monitoring UI (AC: #3)
  - [ ] 5.1: Add "Network Activity" section in privacy settings showing recent outbound requests
  - [ ] 5.2: Create `src/renderer/src/hooks/privacy/useNetworkAllowlist.ts` hook
  - [ ] 5.3: Show domain, purpose, and timestamp for each request type
  - [ ] 5.4: Allow users to verify no unauthorized domains are contacted

- [ ] Task 6: Test coverage (AC: All)
  - [ ] 6.1: Audit test: scan all dependencies for known ad/tracking libraries
  - [ ] 6.2: Unit tests for NetworkAllowlistService (verify/reject domains)
  - [ ] 6.3: Unit tests for CSP configuration (allowed and blocked domains)
  - [ ] 6.4: Component tests for PrivacyCommitments rendering
  - [ ] 6.5: Integration test: simulate network request to blocked domain and verify it is rejected
  - [ ] 6.6: Snapshot test: network allowlist does not grow unexpectedly (catches accidental additions)

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What | Location | Use Instead Of |
|------|----------|----------------|
| Gmail OAuth integration | `src/services/kg/integrations/GmailService.ts` | Already contacts only googleapis.com |
| OS keychain | `src/utils/keychain.ts` | Token storage already secure |
| Privacy handlers | `src/electron/handlers/migrated/privacyHandlers.ts` | New handler file |
| Settings page tabs | `src/renderer/src/pages/settings/SettingsTabs.tsx` | New settings page |
| Handler factory | `src/electron/handlers/IpcHandlerFactory.ts` | Custom handler registration |
| ConsentService | `src/services/kg/privacy/ConsentService.ts` | Integration consent already tracked |

### Architecture Compliance

- PersonalFlow is local-first - the ONLY legitimate outbound connections are:
  1. `googleapis.com` - Gmail sync (user-authorized)
  2. Update server (app updates)
  3. `localhost` - Local AI models via Transformers.js
- Electron CSP must be configured in the main process `BrowserWindow` webPreferences
- CSP `connect-src` directive is the primary enforcement mechanism
- Network allowlist should be a static, auditable constant (not database-driven)
- Any new integration must add its domain to the allowlist explicitly with justification
- Backend uses `snake_case` (allowed_domains); Frontend uses `camelCase` (allowedDomains)
- This story has significant overlap with security hardening - coordinate with Story 6.3

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Privacy] - No third-party data sharing
- [Source: _bmad-output/planning-artifacts/epics.md#Story-6.11] - Acceptance criteria
- [Electron Security Guide] - Content Security Policy best practices

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
