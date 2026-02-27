# US-114: Privacy-Preserving Update Checks

## User Story
**As a** privacy-conscious PersonalFLOW user
**I want** all update checks to be performed without tracking, telemetry, or unnecessary data transmission
**So that** my privacy is fully respected and I maintain complete control over what information leaves my machine

## Acceptance Criteria
- [ ] Update checks send ONLY the current version number (no user identifiers, machine IDs, or hardware fingerprints)
- [ ] No telemetry, analytics, or usage data is transmitted during update checks
- [ ] HTTP request headers are stripped of unnecessary identifying information (custom User-Agent with only app name + version)
- [ ] GitHub API is used without authentication tokens for public repo access (no GitHub account required)
- [ ] User can completely disable automatic update checks via Settings > General
- [ ] Update check preference is stored locally in the Knowledge Graph as a Setting entity (category: `privacy`)
- [ ] A "Privacy Info" disclosure is accessible from the update settings UI, transparently listing exactly what data is sent
- [ ] All update check activity is logged locally only (never transmitted) via AuditLogService
- [ ] No IP address logging on the application side (GitHub API is public; app does not proxy or relay)
- [ ] Update check requests use HTTPS exclusively (no HTTP fallback)
- [ ] Rate limiting prevents excessive outbound requests (max 1 check per 60 seconds)
- [ ] Offline mode: if network is unavailable, fail silently without queuing or retrying automatically
- [ ] GDPR compliance: no personal data processing; update check is a pure version comparison

## Technical Implementation

### Privacy-Hardened Update Check Flow

```typescript
// src/services/update/PrivacyUpdateCheckService.ts
// Extends or composes SimpleVersionCheckService with privacy guardrails

export interface PrivacyUpdateConfig {
  auto_check_enabled: boolean;     // Default: false (opt-in)
  check_interval_hours: number;    // Default: 24
  last_check_timestamp: string | null;
  consent_given_at: string | null;
}

export interface OutboundRequestAudit {
  timestamp: string;
  endpoint: string;
  data_sent: string[];           // Exhaustive list: ['version_number']
  data_not_sent: string[];       // Transparency: ['machine_id', 'user_id', 'ip', 'hardware_info']
  response_status: number;
}
```

### Request Sanitization (Main Process)

```typescript
// Strip identifying headers before any outbound request
function createPrivacyHeaders(): Record<string, string> {
  return {
    'User-Agent': `PersonalFLOW/${app.getVersion()}`,
    'Accept': 'application/vnd.github.v3+json',
    // Explicitly DO NOT include:
    // - X-Machine-Id
    // - X-Session-Id
    // - X-User-Id
    // - Cookies
    // - Authorization (public repo, no token needed)
  };
}
```

### electron-updater Privacy Configuration

```typescript
// Configure autoUpdater with privacy-first defaults
autoUpdater.autoDownload = false;          // Never download without explicit user action
autoUpdater.autoInstallOnAppQuit = false;  // Never install without explicit user action
autoUpdater.disableWebInstaller = true;    // Prevent web-based installer flows

autoUpdater.setFeedURL({
  provider: 'github',
  owner: 'ch8ri0s',
  repo: 'PersonalFlow',
  private: false,                          // Public repo, no auth token
});

// Override default request headers
autoUpdater.requestHeaders = {
  'User-Agent': `PersonalFLOW/${app.getVersion()}`,
};
```

### Settings Integration (Knowledge Graph)

```typescript
// Store update preferences as Setting entities in the KG
// Follows existing pattern from TelemetryService and ConsentService

const UPDATE_CHECK_SETTING_KEY = 'auto_update_check_enabled';

// Setting entity structure:
// type: 'Setting'
// properties: {
//   key: 'auto_update_check_enabled',
//   value: false,                    // Default: disabled
//   category: 'privacy',
//   description: 'Automatic update check preference',
//   last_modified: ISO timestamp,
// }
```

### Privacy Disclosure Component

```typescript
// src/renderer/src/components/settings/UpdatePrivacyDisclosure.tsx
// Transparent disclosure of exactly what data is sent during update checks

interface PrivacyDisclosureData {
  data_sent: Array<{
    field: string;
    example: string;
    purpose: string;
  }>;
  data_never_sent: string[];
  endpoint: string;
  protocol: string;
}

const PRIVACY_DISCLOSURE: PrivacyDisclosureData = {
  data_sent: [
    {
      field: 'Application version',
      example: '0.2.0',
      purpose: 'Compare against latest release to determine if update is available',
    },
    {
      field: 'Platform identifier',
      example: 'darwin-arm64',
      purpose: 'Determine correct update artifact for your operating system',
    },
  ],
  data_never_sent: [
    'User identity or account information',
    'Machine identifiers or hardware fingerprints',
    'Contact data or any Knowledge Graph content',
    'Usage statistics or telemetry',
    'IP address (not logged by the application; GitHub standard web server logs apply)',
    'Session identifiers or cookies',
  ],
  endpoint: 'https://api.github.com/repos/ch8ri0s/PersonalFlow/releases/latest',
  protocol: 'HTTPS (TLS 1.2+)',
};
```

### Local Audit Logging

```typescript
// All update check activity logged locally via AuditLogService
// Follows existing pattern from ConsentService and TelemetryService

await auditLogService.logEvent(
  'update_check',
  'Privacy-preserving update check performed',
  {
    integration: 'update_system',
    processed_locally: true,
    metadata_json: JSON.stringify({
      version_checked: app.getVersion(),
      update_available: result.updateAvailable,
      latest_version: result.latest || null,
      // No PII, no identifiers
    }),
  }
);
```

## Privacy Requirements

### Data Minimization (GDPR Article 5(1)(c))
- **Principle**: Collect only the minimum data necessary for the purpose
- **Implementation**: Only the app version number and platform are sent; nothing else
- **Validation**: Request payloads must be auditable and logged locally

### Purpose Limitation (GDPR Article 5(1)(b))
- **Principle**: Data collected for update checks is used only for update checks
- **Implementation**: No analytics, no profiling, no cross-referencing with other data
- **Validation**: Code review must confirm no side-channel data collection

### Transparency (GDPR Articles 13-14)
- **Principle**: Users must know exactly what data is being processed
- **Implementation**: Privacy disclosure component visible in Settings; accessible before enabling auto-checks
- **Validation**: Disclosure must enumerate every field sent and every field NOT sent

### User Control (GDPR Article 7)
- **Principle**: Consent must be freely given, specific, informed, and revocable
- **Implementation**: Auto-checks disabled by default; user must opt in; can opt out at any time
- **Validation**: Toggling the setting immediately stops/starts auto-check behavior

### No Profiling
- No behavioral tracking across update checks
- No correlation of update checks with usage patterns
- Check timestamps stored locally only for rate limiting, never transmitted

### Network Security
- HTTPS only, no HTTP fallback
- Certificate validation enforced (electron default)
- No custom proxy configuration that could leak data
- DNS-over-HTTPS where supported by the OS

## GDPR Compliance Summary

| GDPR Requirement | Status | Implementation |
|---|---|---|
| Lawful basis | Legitimate interest (software security) | Update checks serve user security |
| Data minimization | Version number only | No identifiers, no hardware info |
| Purpose limitation | Update discovery only | No analytics or profiling |
| Transparency | Privacy disclosure UI | Exhaustive data sent/not-sent list |
| Right to object | Disable auto-checks | Setting entity in KG, default off |
| Data protection by design | Privacy-first architecture | Headers stripped, no auth tokens |
| No data transfers to third countries | GitHub API (US) | Only version string; no personal data |

## Testing Requirements

1. **Unit Tests**:
   - Privacy header sanitization (verify no identifying headers)
   - Setting entity CRUD for update preferences
   - Rate limiting logic (max 1 check per 60 seconds)
   - Request payload verification (only version + platform sent)
   - Privacy disclosure data completeness

2. **Integration Tests**:
   - Full update check flow with mocked GitHub API
   - Setting toggle enables/disables auto-check behavior
   - AuditLogService receives correct local-only log entries
   - Offline behavior (silent failure, no queued retries)

3. **Privacy-Specific Tests**:
   - Intercept outbound HTTP requests and verify no PII in headers or body
   - Verify no cookies, session tokens, or machine IDs in requests
   - Verify auto-check does not fire when setting is disabled
   - Verify rate limiter prevents excessive checks
   - Verify HTTPS enforcement (reject HTTP URLs)

4. **E2E Tests**:
   - User enables auto-update checks from Settings
   - Privacy disclosure is accessible and displays correct information
   - User disables auto-checks and verifies no outbound requests occur
   - Manual check from About dialog respects privacy constraints

## Definition of Done
- [ ] Implementation complete with privacy-hardened request pipeline
- [ ] All unit, integration, and privacy-specific tests passing
- [ ] Privacy disclosure component implemented and accessible in Settings
- [ ] Auto-check setting stored as KG Setting entity (category: `privacy`)
- [ ] AuditLogService integration for local-only update check logging
- [ ] No PII or identifying information in any outbound request (verified by tests)
- [ ] HTTPS enforcement with no HTTP fallback
- [ ] Rate limiting active (max 1 check per 60 seconds)
- [ ] Default state: auto-checks disabled (opt-in required)
- [ ] Accessibility compliant (privacy disclosure readable by screen readers)
- [ ] Code review confirms no side-channel data leakage
- [ ] Documentation updated

## Priority
**P1** - High priority, core to PersonalFLOW's privacy-first brand identity

## Estimated Effort
**5 Story Points**

## Dependencies
- SimpleVersionCheckService (`src/services/update/SimpleVersionCheckService.ts`) - existing, extends/composes
- electron-updater v6.7.3 - installed, configured for GitHub Releases
- AuditLogService (`src/services/kg/privacy/AuditLogService.ts`) - existing pattern for local logging
- TelemetryService (`src/services/kg/privacy/TelemetryService.ts`) - reference pattern for privacy settings
- ConsentService (`src/services/kg/privacy/ConsentService.ts`) - reference pattern for consent management
- SettingsService (`src/services/kg/SettingsService.ts`) - Setting entity persistence
- IPCHandlerFactory - existing update handlers in `src/electron/handlers/migrated/updateHandlers.ts`

## Related User Stories
- US-101: Manual version check (provides the check mechanism this story privacy-hardens)
- US-102: Automatic version check on launch (depends on US-114 for privacy-safe auto-check)
- US-108: Update reminder system (must respect privacy settings from US-114)
- US-116: Audit logging for updates (uses the local-only audit pattern established here)

## Dev Notes

### Existing Code to Reuse (Do NOT Reinvent)
- `SimpleVersionCheckService` already sets `autoDownload = false` and `autoInstallOnAppQuit = false` -- extend this pattern
- `TelemetryService` pattern for KG Setting entity with `category: 'privacy'` -- follow exactly
- `ConsentService` pattern for audit logging of consent changes -- follow for update check logging
- `IPCHandlerFactory` rate limiting already applied in `updateHandlers.ts` (5 per minute) -- tighten to 1 per minute for auto-checks
- Error sanitization pattern from `utils/modernErrorHandling.ts` -- use `safeExecute` wrapper

### Architecture Compliance
- Backend: `snake_case` (auto_update_check_enabled, last_check_timestamp)
- Frontend: `camelCase` (autoUpdateCheckEnabled, lastCheckTimestamp)
- Transformer layer converts at IPC boundary
- ServiceResult pattern for all service methods
- BaseService inheritance for lifecycle management

### Files to Create/Modify
- `src/services/update/PrivacyUpdateCheckService.ts` -- new, composes SimpleVersionCheckService
- `src/electron/handlers/migrated/updateHandlers.ts` -- modify to add privacy settings handlers
- `src/renderer/src/components/settings/UpdatePrivacyDisclosure.tsx` -- new UI component
- `src/renderer/src/components/settings/panels/GeneralSettingsPanel.tsx` -- add auto-check toggle
- `tests/unit/services/PrivacyUpdateCheckService.test.ts` -- new test suite
- `tests/unit/handlers/updateHandlers.test.ts` -- extend with privacy tests

---

**Status**: Partially Complete (privacy defaults exist in SimpleVersionCheckService; settings UI and disclosure not yet implemented)
**Assignee**: TBD
**Sprint**: Sprint 2
**Last Updated**: 2026-02-26
