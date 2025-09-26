import React, { useState, useEffect, useCallback } from 'react';
import {
  ExternalLink,
  Download,
  RefreshCw,
  CheckCircle,
  AlertCircle,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from './ui';
import { Button } from './ui';
import { logger } from '../utils/logger';

// Declare fetch for TypeScript
declare const fetch: typeof globalThis.fetch;

interface ReleaseInfo {
  tag_name: string;
  name: string;
  body: string;
  published_at: string;
  html_url: string;
  assets: Array<{
    name: string;
    browser_download_url: string;
    size: number;
  }>;
}

interface AboutModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface SystemInfo {
  version: string;
  isDev: boolean;
  platform: string;
  electronVersion: string;
  nodeVersion: string;
}

export const AboutModal: React.FC<AboutModalProps> = ({
  open,
  onOpenChange,
}) => {
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [latestRelease, setLatestRelease] = useState<ReleaseInfo | null>(null);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<
    'checking' | 'available' | 'latest' | 'error' | null
  >(null);
  const [lastUpdateCheck, setLastUpdateCheck] = useState<number>(0);

  const loadAppInfo = async () => {
    try {
      // Use new simplified version API
      const result = await window.api.invoke('version:getInfo');
      if (result.success && result.data) {
        const info = result.data;
        const systemInfo: SystemInfo = {
          version: info.version || info.current || 'Unknown',
          isDev: info.isDev || false,
          platform: info.platform || 'Unknown',
          electronVersion: info.electronVersion || 'Unknown',
          nodeVersion: info.nodeVersion || 'Unknown',
        };
        setSystemInfo(systemInfo);
      } else {
        throw new Error(result.error || 'Failed to get version info');
      }
    } catch (error) {
      logger.error('Failed to load app info:', {
        error: error instanceof Error ? error.message : String(error),
      });
      // Fallback system info
      setSystemInfo({
        version: 'Unknown',
        isDev: true,
        platform: 'Unknown',
        electronVersion: 'Unknown',
        nodeVersion: 'Unknown',
      });
    }
  };

  const checkGitHubReleases = useCallback(async () => {
    try {
      const response = await fetch(
        'https://api.github.com/repos/ch8ri0s/PersonalFlow/releases/latest'
      );
      if (response.ok) {
        const release: ReleaseInfo = await response.json();
        setLatestRelease(release);

        // Compare versions
        if (
          systemInfo &&
          isNewerVersion(release.tag_name, systemInfo.version)
        ) {
          setUpdateStatus('available');
        } else {
          setUpdateStatus('latest');
        }
      } else if (response.status === 404) {
        // Repository not found or private - this is expected for development
        logger.info(
          'GitHub repository not found or private - skipping release check'
        );
        setUpdateStatus('latest');
      } else if (response.status === 429) {
        // Rate limit exceeded - common during development
        logger.warn('GitHub API rate limit exceeded - skipping release check');
        setUpdateStatus('latest'); // Assume up-to-date when rate limited
      } else {
        logger.warn('GitHub API returned error:', {
          status: response.status,
          statusText: response.statusText,
        });
        setUpdateStatus('error');
      }
    } catch (error) {
      logger.error('Failed to check GitHub releases:', {
        error: error instanceof Error ? error.message : String(error),
      });
      // Don't show error for network issues in development
      if (systemInfo?.isDev) {
        setUpdateStatus('latest');
      } else {
        setUpdateStatus('error');
      }
    }
  }, [systemInfo]);

  const checkForUpdates = useCallback(async () => {
    // Rate limiting: Don't check more than once per minute
    const now = Date.now();
    const RATE_LIMIT_MS = 60 * 1000; // 1 minute

    if (now - lastUpdateCheck < RATE_LIMIT_MS) {
      logger.debug('Skipping update check due to rate limiting');
      return;
    }

    setIsCheckingUpdate(true);
    setUpdateStatus('checking');
    setLastUpdateCheck(now);

    try {
      // Use new simplified version check API
      const result = await window.api.invoke('version:check');

      if (result.success && result.data) {
        const versionInfo = result.data;

        if (versionInfo.updateAvailable && versionInfo.latest) {
          setLatestRelease({
            tag_name: versionInfo.latest,
            name: `Version ${versionInfo.latest}`,
            body: versionInfo.releaseNotes || 'No release notes available',
            published_at: versionInfo.releaseDate || new Date().toISOString(),
            html_url:
              versionInfo.downloadUrl ||
              `https://github.com/ch8ri0s/PersonalFlow/releases`,
            assets: [],
          });
          setUpdateStatus('available');
        } else {
          setUpdateStatus('latest');
        }

        // Update system info with current version
        if (systemInfo && versionInfo.current) {
          setSystemInfo({ ...systemInfo, version: versionInfo.current });
        }
      } else {
        // Fallback: check GitHub API directly
        await checkGitHubReleases();
      }
    } catch (error) {
      logger.error('Failed to check for updates:', {
        error: error instanceof Error ? error.message : String(error),
      });
      // Fallback to GitHub API check
      await checkGitHubReleases();
    } finally {
      setIsCheckingUpdate(false);
    }
  }, [checkGitHubReleases, lastUpdateCheck, systemInfo]);

  useEffect(() => {
    if (open) {
      loadAppInfo();
      checkForUpdates();
    }
  }, [open, checkForUpdates]);

  const isNewerVersion = (latest: string, current: string): boolean => {
    // Remove 'v' prefix if present
    const latestVersion = latest.replace(/^v/, '');
    const currentVersion = current.replace(/^v/, '');

    // Simple version comparison (assumes semantic versioning)
    const latestParts = latestVersion.split('.').map(Number);
    const currentParts = currentVersion.split('.').map(Number);

    for (
      let i = 0;
      i < Math.max(latestParts.length, currentParts.length);
      i++
    ) {
      const latestPart = latestParts[i] || 0;
      const currentPart = currentParts[i] || 0;

      if (latestPart > currentPart) return true;
      if (latestPart < currentPart) return false;
    }

    return false;
  };

  const handleDownloadUpdate = async () => {
    try {
      // Use new simplified API to open releases page
      await window.api.invoke('version:openReleases');
    } catch (error) {
      logger.error('Failed to open releases page:', {
        error: error instanceof Error ? error.message : String(error),
      });
      // Fallback to direct system open
      if (latestRelease?.html_url) {
        window.api.invoke('system:openExternal', latestRelease.html_url);
      }
    }
  };

  const handleInstallUpdate = async () => {
    try {
      // Use new simplified API for install
      const result = await window.api.invoke('version:install');
      if (!result.success) {
        throw new Error(result.error || 'Installation failed');
      }
    } catch (error) {
      logger.error('Failed to install update:', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const getUpdateStatusIcon = () => {
    switch (updateStatus) {
      case 'checking':
        return <RefreshCw className="h-4 w-4 animate-spin" />;
      case 'available':
        return <Download className="h-4 w-4 text-blue-500" />;
      case 'latest':
        return <CheckCircle className="h-4 w-4 text-green-500" />;
      case 'error':
        return <AlertCircle className="h-4 w-4 text-red-500" />;
      default:
        return null;
    }
  };

  const getUpdateStatusText = () => {
    switch (updateStatus) {
      case 'checking':
        return 'Checking for updates...';
      case 'available':
        return `Update available: ${latestRelease?.tag_name}`;
      case 'latest':
        return systemInfo?.isDev
          ? 'Development build - updates checked via GitHub'
          : 'You have the latest version';
      case 'error':
        return 'Failed to check for updates';
      default:
        return 'Check for updates';
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-md bg-blue-primary text-white flex items-center justify-center">
              <span className="font-bold text-sm">P</span>
            </div>
            About PersonalFlow CRM
          </DialogTitle>
          <DialogDescription>
            A secure, privacy-focused contact management system
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* App Information */}
          <div className="space-y-3">
            <h3 className="text-lg font-semibold">Application Information</h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="font-medium text-muted-foreground">
                  Version:
                </span>
                <span className="ml-2">
                  {systemInfo?.version || 'Loading...'}
                </span>
                {systemInfo?.isDev && (
                  <span className="ml-2 px-2 py-1 bg-orange-100 text-orange-800 text-xs rounded">
                    Development
                  </span>
                )}
              </div>
              <div>
                <span className="font-medium text-muted-foreground">
                  Platform:
                </span>
                <span className="ml-2">
                  {systemInfo?.platform || 'Loading...'}
                </span>
              </div>
              <div>
                <span className="font-medium text-muted-foreground">
                  Electron:
                </span>
                <span className="ml-2">
                  {systemInfo?.electronVersion || 'Loading...'}
                </span>
              </div>
              <div>
                <span className="font-medium text-muted-foreground">
                  Node.js:
                </span>
                <span className="ml-2">
                  {systemInfo?.nodeVersion || 'Loading...'}
                </span>
              </div>
            </div>
          </div>

          {/* Update Status */}
          <div className="space-y-3">
            <h3 className="text-lg font-semibold">Updates</h3>
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div className="flex items-center gap-3">
                {getUpdateStatusIcon()}
                <span className="text-sm">{getUpdateStatusText()}</span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={checkForUpdates}
                disabled={isCheckingUpdate}
              >
                <RefreshCw
                  className={`h-4 w-4 mr-2 ${isCheckingUpdate ? 'animate-spin' : ''}`}
                />
                Check Again
              </Button>
            </div>

            {/* Latest Release Info */}
            {latestRelease && updateStatus === 'available' && (
              <div className="p-4 border border-blue-200 bg-blue-50 rounded-lg">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="font-semibold text-blue-900">
                    {latestRelease.name}
                  </h4>
                  <span className="text-sm text-blue-700">
                    {new Date(latestRelease.published_at).toLocaleDateString()}
                  </span>
                </div>

                {latestRelease.body && (
                  <p className="text-sm text-blue-800 mb-3 line-clamp-3">
                    {latestRelease.body}
                  </p>
                )}

                <div className="flex gap-2">
                  <Button
                    onClick={handleDownloadUpdate}
                    className="flex items-center gap-2"
                  >
                    <Download className="h-4 w-4" />
                    Download Update
                    <ExternalLink className="h-3 w-3" />
                  </Button>

                  {/* Show install button if update is downloaded via electron-updater */}
                  <Button
                    variant="outline"
                    onClick={handleInstallUpdate}
                    className="flex items-center gap-2"
                  >
                    Install Now
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Links */}
          <div className="space-y-3">
            <h3 className="text-lg font-semibold">Resources</h3>
            <div className="grid grid-cols-1 gap-2">
              {!systemInfo?.isDev && (
                <>
                  <Button
                    variant="ghost"
                    className="justify-start"
                    onClick={() =>
                      window.api.invoke(
                        'system:openExternal',
                        'https://github.com/ch8ri0s/PersonalFlow'
                      )
                    }
                  >
                    <ExternalLink className="h-4 w-4 mr-2" />
                    GitHub Repository
                  </Button>
                  <Button
                    variant="ghost"
                    className="justify-start"
                    onClick={() =>
                      window.api.invoke(
                        'system:openExternal',
                        'https://github.com/ch8ri0s/PersonalFlow/releases'
                      )
                    }
                  >
                    <ExternalLink className="h-4 w-4 mr-2" />
                    Release Notes
                  </Button>
                  <Button
                    variant="ghost"
                    className="justify-start"
                    onClick={() =>
                      window.api.invoke(
                        'system:openExternal',
                        'https://github.com/ch8ri0s/PersonalFlow/issues'
                      )
                    }
                  >
                    <ExternalLink className="h-4 w-4 mr-2" />
                    Report Issues
                  </Button>
                </>
              )}
              {systemInfo?.isDev && (
                <div className="text-sm text-muted-foreground p-3 bg-muted rounded-lg">
                  <p className="font-medium mb-1">Development Build</p>
                  <p>
                    GitHub links are available in production builds. For
                    development, check the local repository.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="pt-4 border-t">
            <p className="text-sm text-muted-foreground text-center">
              © 2024 PersonalFlow CRM. Built with privacy and security in mind.
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
