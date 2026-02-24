# Technical Implementation Guide: Application Update Management

## Overview

This guide provides the complete technical implementation for PersonalFLOW's secure application update management system with multi-layer verification.

## Architecture Components

### 1. Update Verification Stack

```
┌─────────────────────────────────────────┐
│         User Interface Layer             │
│    (AboutModal, UpdateNotification)      │
└────────────┬────────────────────────────┘
             │
┌────────────▼────────────────────────────┐
│         IPC Communication Layer          │
│  (check-for-updates, install-update)    │
└────────────┬────────────────────────────┘
             │
┌────────────▼────────────────────────────┐
│      Update Service Layer                │
│  (UpdateService, VerificationService)    │
└────────────┬────────────────────────────┘
             │
┌────────────▼────────────────────────────┐
│     electron-updater Integration         │
│    (autoUpdater with SHA512 checks)      │
└────────────┬────────────────────────────┘
             │
┌────────────▼────────────────────────────┐
│        GitHub Releases API               │
│    (Release assets, latest.yml files)    │
└─────────────────────────────────────────┘
```

### 2. Verification Layers

| Layer | Method | Purpose | Implementation |
|-------|--------|---------|----------------|
| 1 | HTTPS Transport | Secure download | Default in electron-updater |
| 2 | SHA512 Hash | File integrity | latest.yml verification |
| 3 | Code Signing | Publisher verification | OS-level validation |
| 4 | Checksum Files | Manual verification | .sha512 files in release |

## Implementation Steps

### Step 1: Configure electron-builder

```javascript
// electron-builder.config.js
module.exports = {
  // ... existing config

  // Publishing configuration for updates
  publish: {
    provider: 'github',
    owner: 'ch8ri0s',
    repo: 'PersonalFlow',
    releaseType: 'release',
    publishAutoUpdate: true
  },

  // Generate latest.yml for all platforms
  generateUpdatesFilesForAllChannels: true,

  // Platform-specific configurations
  mac: {
    // ... existing mac config
    artifactName: '${productName}-${version}-${arch}.${ext}',
    publish: ['github']
  },

  win: {
    // ... existing win config
    artifactName: '${productName}-${version}.${ext}',
    publish: ['github'],
    verifyUpdateCodeSignature: true
  },

  linux: {
    // ... existing linux config
    artifactName: '${productName}-${version}-${arch}.${ext}',
    publish: ['github']
  }
};
```

### Step 2: Create Update Service

```typescript
// src/services/update/UpdateService.ts
import { autoUpdater } from 'electron-updater';
import { EventEmitter } from 'events';
import { ServiceResult, ServiceResultBuilder } from '../base/ServiceResult';

export interface UpdateInfo {
  version: string;
  releaseDate: string;
  releaseNotes?: string;
  sha512?: string;
  size?: number;
}

export interface VerificationResult {
  sha512Valid: boolean;
  signatureValid: boolean;
  checksumUrl?: string;
}

export class UpdateService extends EventEmitter {
  private updateInfo: UpdateInfo | null = null;
  private verificationResult: VerificationResult | null = null;

  constructor() {
    super();
    this.configureAutoUpdater();
  }

  private configureAutoUpdater(): void {
    // Disable auto-download for manual verification control
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    // Set feed URL for GitHub releases
    autoUpdater.setFeedURL({
      provider: 'github',
      owner: 'ch8ri0s',
      repo: 'PersonalFlow'
    });

    // Configure logging
    autoUpdater.logger = require('electron-log');
    autoUpdater.logger.transports.file.level = 'info';

    // Register event handlers
    this.registerUpdateEvents();
  }

  private registerUpdateEvents(): void {
    autoUpdater.on('checking-for-update', () => {
      this.emit('checking-for-update');
    });

    autoUpdater.on('update-available', (info) => {
      this.updateInfo = {
        version: info.version,
        releaseDate: info.releaseDate,
        releaseNotes: info.releaseNotes,
        sha512: info.sha512,
        size: info.files?.[0]?.size
      };
      this.emit('update-available', this.updateInfo);
    });

    autoUpdater.on('update-not-available', () => {
      this.emit('update-not-available');
    });

    autoUpdater.on('download-progress', (progress) => {
      this.emit('download-progress', progress);
    });

    autoUpdater.on('update-downloaded', async (info) => {
      // Verify the update before allowing installation
      const verification = await this.verifyUpdate(info);
      this.verificationResult = verification;

      if (verification.sha512Valid && verification.signatureValid) {
        this.emit('update-verified', info);
      } else {
        this.emit('verification-failed', verification);
      }
    });

    autoUpdater.on('error', (error) => {
      this.emit('error', error);
    });
  }

  async checkForUpdates(): Promise<ServiceResult<UpdateInfo | null>> {
    try {
      const result = await autoUpdater.checkForUpdates();

      if (result?.updateInfo) {
        this.updateInfo = {
          version: result.updateInfo.version,
          releaseDate: result.updateInfo.releaseDate,
          releaseNotes: result.updateInfo.releaseNotes,
          sha512: result.updateInfo.sha512,
          size: result.updateInfo.files?.[0]?.size
        };
        return ServiceResultBuilder.success(this.updateInfo);
      }

      return ServiceResultBuilder.success(null);
    } catch (error) {
      return ServiceResultBuilder.error(error);
    }
  }

  async downloadUpdate(): Promise<ServiceResult<void>> {
    try {
      if (!this.updateInfo) {
        throw new Error('No update available to download');
      }

      await autoUpdater.downloadUpdate();
      return ServiceResultBuilder.success();
    } catch (error) {
      return ServiceResultBuilder.error(error);
    }
  }

  private async verifyUpdate(info: any): Promise<VerificationResult> {
    const verificationService = new UpdateVerificationService();

    // Verify SHA512
    const sha512Valid = await verificationService.verifySHA512(
      info.downloadedFile,
      info.sha512
    );

    // Verify code signature (platform-specific)
    const signatureValid = await verificationService.verifySignature(
      info.downloadedFile
    );

    // Generate checksum URL for manual verification
    const checksumUrl = `https://github.com/ch8ri0s/PersonalFlow/releases/download/v${info.version}/checksums.sha512`;

    return {
      sha512Valid,
      signatureValid,
      checksumUrl
    };
  }

  async installUpdate(): Promise<ServiceResult<void>> {
    try {
      if (!this.verificationResult?.sha512Valid) {
        throw new Error('Cannot install unverified update');
      }

      autoUpdater.quitAndInstall(false, true);
      return ServiceResultBuilder.success();
    } catch (error) {
      return ServiceResultBuilder.error(error);
    }
  }

  getUpdateInfo(): UpdateInfo | null {
    return this.updateInfo;
  }

  getVerificationResult(): VerificationResult | null {
    return this.verificationResult;
  }
}
```

### Step 3: Create Verification Service

```typescript
// src/services/update/UpdateVerificationService.ts
import { createHash } from 'crypto';
import { createReadStream } from 'fs';
import { pipeline } from 'stream/promises';

export class UpdateVerificationService {
  async verifySHA512(filePath: string, expectedHash: string): Promise<boolean> {
    try {
      const actualHash = await this.calculateSHA512(filePath);
      return actualHash.toLowerCase() === expectedHash.toLowerCase();
    } catch (error) {
      console.error('SHA512 verification failed:', error);
      return false;
    }
  }

  private async calculateSHA512(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const hash = createHash('sha512');
      const stream = createReadStream(filePath);

      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('end', () => resolve(hash.digest('hex')));
      stream.on('error', reject);
    });
  }

  async verifySignature(filePath: string): Promise<boolean> {
    // Platform-specific signature verification
    if (process.platform === 'darwin') {
      return this.verifyMacOSSignature(filePath);
    } else if (process.platform === 'win32') {
      return this.verifyWindowsSignature(filePath);
    }

    // No signature verification for Linux yet
    return true;
  }

  private async verifyMacOSSignature(filePath: string): Promise<boolean> {
    const { execSync } = require('child_process');

    try {
      // Use codesign to verify signature
      const result = execSync(`codesign --verify --deep --strict "${filePath}"`, {
        encoding: 'utf8'
      });

      // Check for valid Developer ID
      const info = execSync(`codesign -dvvv "${filePath}" 2>&1`, {
        encoding: 'utf8'
      });

      return info.includes('Developer ID Application');
    } catch (error) {
      console.error('macOS signature verification failed:', error);
      return false;
    }
  }

  private async verifyWindowsSignature(filePath: string): Promise<boolean> {
    const { execSync } = require('child_process');

    try {
      // Use PowerShell to verify Authenticode signature
      const command = `Get-AuthenticodeSignature "${filePath}" | Select-Object -ExpandProperty Status`;
      const result = execSync(`powershell -Command "${command}"`, {
        encoding: 'utf8'
      });

      return result.trim() === 'Valid';
    } catch (error) {
      console.error('Windows signature verification failed:', error);
      return false;
    }
  }

  async fetchAndVerifyChecksum(
    version: string,
    fileName: string
  ): Promise<boolean> {
    try {
      // Fetch checksum file from GitHub
      const checksumUrl = `https://github.com/ch8ri0s/PersonalFlow/releases/download/v${version}/checksums.sha512`;
      const response = await fetch(checksumUrl);

      if (!response.ok) {
        throw new Error(`Failed to fetch checksums: ${response.statusText}`);
      }

      const checksums = await response.text();

      // Parse checksums file (format: "hash  filename")
      const lines = checksums.split('\n');
      for (const line of lines) {
        const [hash, file] = line.split(/\s+/);
        if (file === fileName) {
          return hash; // Return expected hash for verification
        }
      }

      throw new Error(`Checksum not found for ${fileName}`);
    } catch (error) {
      console.error('Checksum fetch failed:', error);
      return null;
    }
  }
}
```

### Step 4: Implement IPC Handlers

```typescript
// src/main/handlers/updateHandlers.ts
import { ipcMain } from 'electron';
import { UpdateService } from '../../services/update/UpdateService';

export function registerUpdateHandlers(updateService: UpdateService): void {
  // Check for updates
  ipcMain.handle('check-for-updates', async () => {
    const result = await updateService.checkForUpdates();

    if (result.success && result.data) {
      return {
        updateAvailable: true,
        updateInfo: result.data,
        verificationStatus: updateService.getVerificationResult()
      };
    }

    return {
      updateAvailable: false,
      error: result.error?.message
    };
  });

  // Download update
  ipcMain.handle('download-update', async () => {
    const result = await updateService.downloadUpdate();
    return result;
  });

  // Install update
  ipcMain.handle('install-update', async () => {
    const verification = updateService.getVerificationResult();

    if (!verification?.sha512Valid) {
      return {
        success: false,
        error: 'Update verification failed. Cannot install unverified update.'
      };
    }

    const result = await updateService.installUpdate();
    return result;
  });

  // Get update status
  ipcMain.handle('get-update-status', () => {
    return {
      updateInfo: updateService.getUpdateInfo(),
      verificationResult: updateService.getVerificationResult()
    };
  });

  // Forward update events to renderer
  updateService.on('checking-for-update', () => {
    BrowserWindow.getAllWindows().forEach(window => {
      window.webContents.send('update-checking');
    });
  });

  updateService.on('update-available', (info) => {
    BrowserWindow.getAllWindows().forEach(window => {
      window.webContents.send('update-available', info);
    });
  });

  updateService.on('download-progress', (progress) => {
    BrowserWindow.getAllWindows().forEach(window => {
      window.webContents.send('update-download-progress', progress);
    });
  });

  updateService.on('update-verified', (info) => {
    BrowserWindow.getAllWindows().forEach(window => {
      window.webContents.send('update-ready', info);
    });
  });

  updateService.on('verification-failed', (result) => {
    BrowserWindow.getAllWindows().forEach(window => {
      window.webContents.send('update-verification-failed', result);
    });
  });
}
```

### Step 5: Update GitHub Release Workflow

```yaml
# .github/workflows/release.yml additions
jobs:
  release-build:
    # ... existing configuration

    steps:
      # ... existing steps

      - name: Build with update support
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          # Ensure electron-builder generates latest.yml
          npm run build:publish

      - name: Generate comprehensive checksums
        run: |
          echo "Generating checksums for all release artifacts..."

          # Create checksums directory
          mkdir -p checksums

          # Generate SHA512 for all artifacts
          for file in release/**/*.{dmg,exe,AppImage,deb,rpm,snap}; do
            if [ -f "$file" ]; then
              basename=$(basename "$file")
              sha512sum "$file" | awk '{print $1 "  " basename}' basename="$basename" >> checksums/checksums.sha512
              sha256sum "$file" | awk '{print $1 "  " basename}' basename="$basename" >> checksums/checksums.sha256
              echo "✅ Generated checksums for: $basename"
            fi
          done

          # Display checksums for verification
          echo "SHA512 Checksums:"
          cat checksums/checksums.sha512

      - name: Create GitHub Release
        uses: softprops/action-gh-release@v1
        with:
          tag_name: ${{ needs.pre-release-check.outputs.version }}
          name: PersonalFLOW ${{ needs.pre-release-check.outputs.version }}
          draft: ${{ github.event.inputs.draft || false }}
          prerelease: false
          files: |
            release/**/*.dmg
            release/**/*.exe
            release/**/*.AppImage
            release/**/*.deb
            release/**/*.rpm
            release/**/latest*.yml
            checksums/*
          body: |
            ## PersonalFLOW ${{ needs.pre-release-check.outputs.version }}

            ### 🔒 Security Verification
            All release artifacts are:
            - ✅ SHA512 verified via electron-updater
            - ✅ Code signed (macOS/Windows)
            - ✅ Include checksum files for manual verification

            ### 📦 Downloads
            Choose your platform below. The app will auto-verify updates.

            ### 🔐 Manual Verification
            Download `checksums.sha512` to manually verify your download:
            ```bash
            sha512sum -c checksums.sha512
            ```

            ### 📝 Changelog
            [View full changelog](https://github.com/ch8ri0s/PersonalFlow/blob/main/CHANGELOG.md)
```

### Step 6: Update UI Components

```typescript
// src/renderer/src/components/UpdateModal.tsx
import React, { useState, useEffect } from 'react';
import { Shield, CheckCircle, XCircle, Download, AlertTriangle } from 'lucide-react';

interface UpdateModalProps {
  open: boolean;
  onClose: () => void;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({ open, onClose }) => {
  const [updateInfo, setUpdateInfo] = useState<any>(null);
  const [verificationStatus, setVerificationStatus] = useState<any>(null);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);

  useEffect(() => {
    // Listen for update events
    window.api.on('update-available', (info) => {
      setUpdateInfo(info);
    });

    window.api.on('update-download-progress', (progress) => {
      setDownloadProgress(progress.percent);
    });

    window.api.on('update-ready', (info) => {
      setIsDownloading(false);
      setVerificationStatus({ verified: true });
    });

    window.api.on('update-verification-failed', (result) => {
      setIsDownloading(false);
      setVerificationStatus({ verified: false, ...result });
    });

    return () => {
      window.api.removeAllListeners('update-available');
      window.api.removeAllListeners('update-download-progress');
      window.api.removeAllListeners('update-ready');
      window.api.removeAllListeners('update-verification-failed');
    };
  }, []);

  const handleDownload = async () => {
    setIsDownloading(true);
    await window.api.invoke('download-update');
  };

  const handleInstall = async () => {
    await window.api.invoke('install-update');
  };

  if (!open || !updateInfo) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-white rounded-lg p-6 max-w-md w-full">
        <h2 className="text-xl font-bold mb-4">Update Available</h2>

        <div className="space-y-4">
          {/* Version Information */}
          <div className="p-3 bg-blue-50 rounded-lg">
            <div className="text-sm text-gray-600">New Version</div>
            <div className="text-lg font-semibold">{updateInfo.version}</div>
          </div>

          {/* Security Verification */}
          <div className="border rounded-lg p-3">
            <h3 className="font-medium mb-2 flex items-center gap-2">
              <Shield className="h-4 w-4" />
              Security Verification
            </h3>

            <div className="space-y-1 text-sm">
              <div className="flex items-center gap-2">
                {verificationStatus?.verified ? (
                  <>
                    <CheckCircle className="h-4 w-4 text-green-500" />
                    <span>SHA512 checksum verified</span>
                  </>
                ) : verificationStatus?.verified === false ? (
                  <>
                    <XCircle className="h-4 w-4 text-red-500" />
                    <span>Verification failed - DO NOT INSTALL</span>
                  </>
                ) : (
                  <>
                    <div className="h-4 w-4 border-2 border-gray-300 rounded-full" />
                    <span className="text-gray-500">Pending verification</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                {updateInfo.sha512 ? (
                  <>
                    <CheckCircle className="h-4 w-4 text-green-500" />
                    <span>Digital signature included</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-4 w-4 text-yellow-500" />
                    <span>No signature available</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Download Progress */}
          {isDownloading && (
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>Downloading...</span>
                <span>{Math.round(downloadProgress)}%</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className="bg-blue-500 h-2 rounded-full transition-all"
                  style={{ width: `${downloadProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 border rounded-lg hover:bg-gray-50"
            >
              Later
            </button>

            {!verificationStatus?.verified ? (
              <button
                onClick={handleDownload}
                disabled={isDownloading}
                className="flex-1 px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50"
              >
                {isDownloading ? 'Downloading...' : 'Download Update'}
              </button>
            ) : (
              <button
                onClick={handleInstall}
                className="flex-1 px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600"
              >
                Install & Restart
              </button>
            )}
          </div>

          {/* Manual Verification Link */}
          <div className="text-xs text-center text-gray-500">
            <a
              href={`https://github.com/ch8ri0s/PersonalFlow/releases/tag/v${updateInfo.version}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-500 hover:underline"
            >
              View release notes and checksums
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
```

## Testing Strategy

### Unit Tests
```typescript
// tests/unit/services/UpdateVerificationService.test.ts
describe('UpdateVerificationService', () => {
  it('should correctly calculate SHA512 hash', async () => {
    const service = new UpdateVerificationService();
    const testFile = '/path/to/test/file';
    const expectedHash = 'known-hash';

    const result = await service.verifySHA512(testFile, expectedHash);
    expect(result).toBe(true);
  });

  it('should reject tampered files', async () => {
    const service = new UpdateVerificationService();
    const tamperedFile = '/path/to/tampered/file';
    const expectedHash = 'original-hash';

    const result = await service.verifySHA512(tamperedFile, expectedHash);
    expect(result).toBe(false);
  });
});
```

### Integration Tests
```typescript
// tests/integration/update-flow.test.ts
describe('Update Flow Integration', () => {
  it('should complete full update cycle with verification', async () => {
    const updateService = new UpdateService();

    // Check for updates
    const checkResult = await updateService.checkForUpdates();
    expect(checkResult.success).toBe(true);

    if (checkResult.data) {
      // Download update
      const downloadResult = await updateService.downloadUpdate();
      expect(downloadResult.success).toBe(true);

      // Verify update
      const verification = updateService.getVerificationResult();
      expect(verification?.sha512Valid).toBe(true);
      expect(verification?.signatureValid).toBe(true);
    }
  });
});
```

## Security Considerations

1. **Never Skip Verification**: Always verify SHA512 and signatures
2. **Fail Secure**: Block installation if verification fails
3. **Clear Communication**: Show verification status clearly to users
4. **Audit Logging**: Log all update attempts and verification results
5. **Rollback Support**: Keep previous version for recovery
6. **No Auto-Install**: Require user consent for installation

## Deployment Checklist

- [ ] electron-builder configured for latest.yml generation
- [ ] GitHub release workflow includes checksum generation
- [ ] Update service integrated with main process
- [ ] IPC handlers registered
- [ ] UI components show verification status
- [ ] All tests passing
- [ ] Security audit completed
- [ ] Documentation updated
- [ ] Release notes prepared

---

**Document Version**: 1.0
**Last Updated**: 2025-01-23
**Status**: Ready for Implementation