# US-101: Manual Version Check with Verification

## User Story
**As a** PersonalFlow user
**I want to** manually check for new versions from the About dialog
**So that** I can discover updates when convenient and verify their authenticity

## Acceptance Criteria
- [ ] "Check for Updates" button in About dialog triggers version check
- [ ] Current version from package.json is displayed clearly
- [ ] Check queries GitHub releases API endpoint
- [ ] Loading state shown during check with spinner
- [ ] Verification status displayed (checksums, signatures)
- [ ] Rate limiting prevents excessive API calls (max 1/minute)
- [ ] Works offline with appropriate error message
- [ ] Shows SHA512 hash verification status
- [ ] Displays code signing verification result

## Technical Implementation

### Frontend (AboutModal.tsx)
```typescript
interface VersionCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  verificationStatus: {
    sha512Valid: boolean;
    signatureValid: boolean;
    checksumFile?: string;
  };
  releaseInfo: {
    url: string;
    releaseNotes: string;
    publishedAt: string;
    assets: ReleaseAsset[];
  };
}
```

### Backend (IPC Handler)
```typescript
// src/main/handlers/updateHandlers.ts
ipcMain.handle('check-for-updates', async () => {
  try {
    // Check via electron-updater first
    const updateCheckResult = await autoUpdater.checkForUpdates();

    // Verify SHA512 from latest.yml
    const latestYml = await fetchLatestYml();
    const isHashValid = await verifysha512(latestYml);

    // Check code signature
    const isSignatureValid = await verifyCodeSignature();

    return {
      updateInfo: updateCheckResult.updateInfo,
      verificationStatus: {
        sha512Valid: isHashValid,
        signatureValid: isSignatureValid
      }
    };
  } catch (error) {
    // Fallback to GitHub API
    return checkViaGitHubAPI();
  }
});
```

### Verification Display
```typescript
// Show verification badges in UI
<div className="verification-status">
  {verificationStatus.sha512Valid ? (
    <Badge variant="success">
      <Shield className="w-3 h-3" />
      SHA512 Verified
    </Badge>
  ) : (
    <Badge variant="warning">
      <AlertTriangle className="w-3 h-3" />
      Unverified
    </Badge>
  )}

  {verificationStatus.signatureValid && (
    <Badge variant="success">
      <Check className="w-3 h-3" />
      Signed by PersonalFlow
    </Badge>
  )}
</div>
```

## Security Requirements
- HTTPS only for all API calls
- Validate SSL certificates
- No user data sent in requests
- Cache verification results for 1 hour
- Log all verification failures

## Privacy Considerations
- No automatic checks without consent
- No telemetry or usage data sent
- Only send current version number
- Use minimal API permissions

## Testing Requirements
1. **Unit Tests**:
   - Version comparison logic
   - SHA512 verification
   - Rate limiting logic

2. **Integration Tests**:
   - GitHub API integration
   - electron-updater integration
   - Verification flow

3. **E2E Tests**:
   - User clicks check button
   - Verification status displays
   - Error handling for failures

## Definition of Done
- [ ] Implementation complete
- [ ] All tests passing
- [ ] Security review completed
- [ ] Documentation updated
- [ ] Accessibility compliant
- [ ] Performance < 2s for check

## Priority
**P0** - Critical foundation feature

## Estimated Effort
**3 Story Points**

## Dependencies
- electron-updater configuration
- GitHub releases API access
- latest.yml generation in CI/CD

## Related User Stories
- US-104: SHA512 verification implementation
- US-105: Code signature verification
- US-106: Update available modal

---

**Status**: In Progress (35% Complete)
**Assignee**: TBD
**Sprint**: Sprint 1
**Last Updated**: 2025-01-23