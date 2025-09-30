# US-104: SHA512 Verification Implementation

## User Story
**As a** security-conscious PersonalFlow user
**I want** all updates to be verified using SHA512 checksums
**So that** I can be confident the update files haven't been tampered with

## Acceptance Criteria
- [ ] electron-updater generates latest.yml with SHA512 hashes
- [ ] SHA512 verification happens automatically before installation
- [ ] Failed verification blocks update installation
- [ ] Verification status shown in UI with clear indicators
- [ ] Manual verification option for technical users
- [ ] Checksum mismatch shows detailed error message
- [ ] Verification progress displayed during download
- [ ] Ability to view expected vs actual hashes

## Technical Implementation

### Configuration (electron-builder.config.js)
```javascript
module.exports = {
  // ... existing config
  publish: {
    provider: 'github',
    owner: 'ch8ri0s',
    repo: 'PersonalFlow',
    releaseType: 'release'
  },
  // Ensure latest.yml generation
  generateUpdatesFilesForAllChannels: true,
  // Include SHA512 checksums
  detectUpdateChannel: true
};
```

### Verification Service
```typescript
// src/services/update/UpdateVerificationService.ts
export class UpdateVerificationService {
  private readonly HASH_ALGORITHM = 'sha512';

  async verifyUpdateFile(
    filePath: string,
    expectedHash: string
  ): Promise<VerificationResult> {
    try {
      // Calculate actual hash
      const actualHash = await this.calculateSHA512(filePath);

      // Compare hashes
      const isValid = actualHash === expectedHash.toLowerCase();

      return {
        valid: isValid,
        algorithm: this.HASH_ALGORITHM,
        expectedHash,
        actualHash,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      return {
        valid: false,
        error: error.message,
        algorithm: this.HASH_ALGORITHM
      };
    }
  }

  private async calculateSHA512(filePath: string): Promise<string> {
    const crypto = require('crypto');
    const fs = require('fs');

    return new Promise((resolve, reject) => {
      const hash = crypto.createHash('sha512');
      const stream = fs.createReadStream(filePath);

      stream.on('data', (data) => hash.update(data));
      stream.on('end', () => resolve(hash.digest('hex')));
      stream.on('error', reject);
    });
  }

  async fetchLatestYml(): Promise<LatestYmlContent> {
    const platform = process.platform === 'darwin' ? 'mac' :
                     process.platform === 'win32' ? 'win' : 'linux';

    const url = `https://github.com/ch8ri0s/PersonalFlow/releases/latest/download/latest-${platform}.yml`;

    const response = await fetch(url);
    const content = await response.text();

    return this.parseLatestYml(content);
  }

  private parseLatestYml(content: string): LatestYmlContent {
    const yaml = require('yaml');
    return yaml.parse(content);
  }
}
```

### Integration with electron-updater
```typescript
// src/main/index.ts
import { autoUpdater } from 'electron-updater';
import { UpdateVerificationService } from '../services/update/UpdateVerificationService';

const verificationService = new UpdateVerificationService();

// Configure autoUpdater for verification
autoUpdater.logger = logger;
autoUpdater.autoDownload = false; // Manual control for verification

autoUpdater.on('update-downloaded', async (info) => {
  // Verify the downloaded file
  const downloadPath = info.downloadedFile;
  const expectedHash = info.sha512;

  const verification = await verificationService.verifyUpdateFile(
    downloadPath,
    expectedHash
  );

  if (!verification.valid) {
    logger.error('Update verification failed:', verification);
    // Notify user and abort
    dialog.showErrorBox(
      'Update Verification Failed',
      'The update file could not be verified. Please try again or download manually from GitHub.'
    );
    return;
  }

  // Verification passed, proceed with installation
  logger.info('Update verified successfully');

  // Show success notification
  dialog.showMessageBox({
    type: 'info',
    title: 'Update Ready',
    message: 'Update has been verified and is ready to install.',
    buttons: ['Install Now', 'Install on Restart']
  });
});
```

### UI Verification Display
```typescript
// src/renderer/src/components/UpdateVerificationStatus.tsx
interface VerificationStatusProps {
  status: 'pending' | 'verifying' | 'verified' | 'failed';
  details?: {
    algorithm: string;
    expectedHash: string;
    actualHash?: string;
  };
}

export const UpdateVerificationStatus: React.FC<VerificationStatusProps> = ({
  status,
  details
}) => {
  return (
    <div className="verification-container p-4 rounded-lg border">
      <h4 className="font-medium mb-2">Verification Status</h4>

      {status === 'verifying' && (
        <div className="flex items-center gap-2">
          <Loader className="animate-spin h-4 w-4" />
          <span>Verifying SHA512 checksum...</span>
        </div>
      )}

      {status === 'verified' && (
        <div className="flex items-center gap-2 text-green-600">
          <CheckCircle className="h-4 w-4" />
          <span>Checksum verified successfully</span>
        </div>
      )}

      {status === 'failed' && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-red-600">
            <XCircle className="h-4 w-4" />
            <span>Verification failed</span>
          </div>
          {details && (
            <details className="text-xs">
              <summary className="cursor-pointer">Technical Details</summary>
              <div className="mt-2 p-2 bg-gray-50 rounded font-mono">
                <div>Algorithm: {details.algorithm}</div>
                <div className="break-all">Expected: {details.expectedHash}</div>
                {details.actualHash && (
                  <div className="break-all">Actual: {details.actualHash}</div>
                )}
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
};
```

### GitHub Release Workflow Addition
```yaml
# .github/workflows/release.yml addition
- name: Generate checksums
  run: |
    echo "Generating SHA512 checksums for release artifacts..."

    # Generate SHA512 for each artifact
    for file in release/**/*.{dmg,exe,AppImage}; do
      if [ -f "$file" ]; then
        sha512sum "$file" > "$file.sha512"
        echo "Generated checksum for: $file"
      fi
    done

    # Verify latest.yml files were created
    for yml in release/**/latest*.yml; do
      if [ -f "$yml" ]; then
        echo "Found latest.yml: $yml"
        cat "$yml"
      fi
    done

- name: Upload checksums as release assets
  uses: actions/upload-artifact@v4
  with:
    name: checksums-${{ needs.pre-release-check.outputs.version }}
    path: |
      release/**/*.sha512
      release/**/latest*.yml
```

## Security Requirements
- Use cryptographically secure SHA512 algorithm
- Perform verification in isolated process
- Never skip verification even if user requests
- Log all verification attempts and results
- Implement timing attack protection
- Clear memory after hash calculation

## Testing Requirements
1. **Unit Tests**:
   - SHA512 calculation accuracy
   - Hash comparison logic
   - YAML parsing

2. **Integration Tests**:
   - latest.yml fetching
   - Full verification flow
   - Error handling

3. **Security Tests**:
   - Corrupted file detection
   - Modified hash detection
   - Man-in-the-middle simulation

## Definition of Done
- [ ] SHA512 generation in build process
- [ ] Verification service implemented
- [ ] UI shows verification status
- [ ] All tests passing
- [ ] Security audit completed
- [ ] Documentation updated

## Priority
**P0** - Critical security feature

## Estimated Effort
**5 Story Points**

## Dependencies
- electron-updater v6.6.2
- electron-builder configuration
- GitHub releases workflow

## Related User Stories
- US-101: Manual version check
- US-105: Code signature verification
- US-110: Secure download process

---

**Status**: Not Started
**Assignee**: TBD
**Sprint**: Sprint 1
**Last Updated**: 2025-01-23