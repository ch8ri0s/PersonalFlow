// SPDX-License-Identifier: EUPL-1.2
/**
 * Simplified Version Check Service
 * Maintains architectural consistency while reducing complexity
 */

import { BaseService } from '../BaseService';
import { ServiceResult, ServiceResultBuilder } from '../../types/services';
import { logger } from '../../utils/logger';
import { app } from 'electron';
import electronUpdater from 'electron-updater';
const { autoUpdater } = electronUpdater;
import * as crypto from 'node:crypto';
import * as fs from 'node:fs/promises';

export interface VersionInfo {
  current: string;
  latest?: string;
  updateAvailable: boolean;
  releaseDate?: string;
  releaseNotes?: string;
  downloadUrl?: string;
  sha512?: string;
  verified?: boolean;
}

export interface UpdateInfo {
  version: string;
  releaseDate?: string;
  releaseNotes?: string | null;
  sha512?: string;
  files?: Array<{
    url: string;
    sha512?: string;
    size?: number;
  }>;
}

/**
 * Lightweight version checking service
 * Focused on simplicity while maintaining PersonalFlow patterns
 */
export class SimpleVersionCheckService extends BaseService {
  constructor() {
    super('SimpleVersionCheckService');
  }

  /**
   * Service-specific initialization
   */
  protected async initializeService(): Promise<void> {
    // Configure autoUpdater for generic update server
    autoUpdater.setFeedURL({
      provider: 'generic',
      url: 'https://www.personalflow.ai/update',
    });

    // Disable auto-download for privacy-first approach
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;

    logger.info('SimpleVersionCheckService initialized');
  }

  /**
   * Check for latest version
   */
  async checkForUpdates(): Promise<ServiceResult<VersionInfo>> {
    try {
      const currentVersion = app.getVersion();

      // Use electron-updater to check GitHub releases
      const updateCheckResult = await autoUpdater.checkForUpdates();

      if (!updateCheckResult || !updateCheckResult.updateInfo) {
        return ServiceResultBuilder.success({
          current: currentVersion,
          updateAvailable: false,
        });
      }

      const info = updateCheckResult.updateInfo;
      const updateAvailable = this.isNewerVersion(currentVersion, info.version);

      return ServiceResultBuilder.success({
        current: currentVersion,
        latest: info.version,
        updateAvailable,
        releaseDate: info.releaseDate,
        releaseNotes: this.formatReleaseNotes(info.releaseNotes),
        downloadUrl: this.getDownloadUrl(info),
        sha512: info.sha512 || info.files?.[0]?.sha512,
        verified: false, // Will be set if user downloads
      });
    } catch (error) {
      logger.error('Failed to check for updates', {
        error: error instanceof Error ? error.message : String(error),
      });
      return ServiceResultBuilder.error(
        error instanceof Error ? error.message : 'Failed to check for updates'
      );
    }
  }

  /**
   * Get current app information
   */
  async getAppInfo(): Promise<ServiceResult<VersionInfo>> {
    try {
      return ServiceResultBuilder.success({
        current: app.getVersion(),
        updateAvailable: false,
      });
    } catch (error) {
      return ServiceResultBuilder.error(
        error instanceof Error ? error.message : 'Failed to get app info'
      );
    }
  }

  /**
   * Verify SHA512 hash of a file (simplified inline verification)
   */
  async verifyFileHash(
    filePath: string,
    expectedHash: string
  ): Promise<ServiceResult<boolean>> {
    try {
      if (!expectedHash) {
        return ServiceResultBuilder.success(false);
      }

      const fileBuffer = await fs.readFile(filePath);
      const hash = crypto.createHash('sha512').update(fileBuffer).digest('hex');
      const isValid = hash.toLowerCase() === expectedHash.toLowerCase();

      logger.info('File hash verification', { isValid, filePath });
      return ServiceResultBuilder.success(isValid);
    } catch (error) {
      logger.error('Hash verification failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return ServiceResultBuilder.error(
        error instanceof Error ? error.message : 'Hash verification failed'
      );
    }
  }

  /**
   * Helper: Check if latest version is newer
   */
  private isNewerVersion(current: string, latest: string): boolean {
    try {
      // Simple version comparison (could use semver for more robust comparison)
      const currentParts = current.split('.').map(Number);
      const latestParts = latest.split('.').map(Number);

      for (
        let i = 0;
        i < Math.max(currentParts.length, latestParts.length);
        i++
      ) {
        const currentPart = currentParts[i] || 0;
        const latestPart = latestParts[i] || 0;

        if (latestPart > currentPart) return true;
        if (latestPart < currentPart) return false;
      }

      return false;
    } catch {
      return false;
    }
  }

  /**
   * Helper: Format release notes for display
   */
  private formatReleaseNotes(notes: any): string {
    if (!notes) return '';
    let text = '';
    if (typeof notes === 'string') text = notes;
    else if (Array.isArray(notes)) text = notes[0]?.note || '';
    // Strip HTML tags to prevent XSS and limit length
    return text.replace(/<[^>]*>/g, '').substring(0, 2000);
  }

  /**
   * Helper: Get download URL from update info
   */
  private getDownloadUrl(_info: any): string {
    // Link to the human-readable download page (platform-aware)
    const platform = process.platform === 'win32' ? 'windows' : 'mac';
    return `https://www.personalflow.ai/download/${platform}`;
  }

  /**
   * Cleanup
   */
  async shutdown(): Promise<void> {
    logger.info('SimpleVersionCheckService shutting down');
  }
}
