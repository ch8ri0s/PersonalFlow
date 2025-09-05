import React, { useState, useEffect } from 'react';
import { ExternalLink, Download, RefreshCw, CheckCircle, AlertCircle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from './ui';
import { Button } from './ui';
import { logger } from '../utils/logger';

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

export const AboutModal: React.FC<AboutModalProps> = ({ open, onOpenChange }) => {
  const [appInfo, setAppInfo] = useState<{ version: string; isDev: boolean } | null>(null);
  const [latestRelease, setLatestRelease] = useState<ReleaseInfo | null>(null);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<'checking' | 'available' | 'latest' | 'error' | null>(null);

  useEffect(() => {
    if (open) {
      loadAppInfo();
      checkForUpdates();
    }
  }, [open]);

  const loadAppInfo = async () => {
    try {
      const info = await window.api.invoke('system:getAppInfo');
      setAppInfo(info);
    } catch (error) {
      logger.error('Failed to load app info:', error);
    }
  };

  const checkForUpdates = async () => {
    setIsCheckingUpdate(true);
    setUpdateStatus('checking');
    
    try {
      // Check for updates via electron-updater
      const updateResult = await window.api.invoke('check-for-updates');
      
      if (updateResult && updateResult.updateInfo) {
        setLatestRelease({
          tag_name: updateResult.updateInfo.version,
          name: `Version ${updateResult.updateInfo.version}`,
          body: updateResult.updateInfo.releaseNotes || 'No release notes available',
          published_at: updateResult.updateInfo.releaseDate || new Date().toISOString(),
          html_url: `https://github.com/ch8ri0s/PersonalFlow/releases/tag/v${updateResult.updateInfo.version}`,
          assets: []
        });
        setUpdateStatus('available');
      } else {
        // Fallback: check GitHub API directly
        await checkGitHubReleases();
      }
    } catch (error) {
      logger.error('Failed to check for updates:', error);
      setUpdateStatus('error');
    } finally {
      setIsCheckingUpdate(false);
    }
  };

  const checkGitHubReleases = async () => {
    try {
      const response = await fetch('https://api.github.com/repos/ch8ri0s/PersonalFlow/releases/latest');
      if (response.ok) {
        const release: ReleaseInfo = await response.json();
        setLatestRelease(release);
        
        // Compare versions
        if (appInfo && isNewerVersion(release.tag_name, appInfo.version)) {
          setUpdateStatus('available');
        } else {
          setUpdateStatus('latest');
        }
      } else {
        setUpdateStatus('error');
      }
    } catch (error) {
      logger.error('Failed to check GitHub releases:', error);
      setUpdateStatus('error');
    }
  };

  const isNewerVersion = (latest: string, current: string): boolean => {
    // Remove 'v' prefix if present
    const latestVersion = latest.replace(/^v/, '');
    const currentVersion = current.replace(/^v/, '');
    
    // Simple version comparison (assumes semantic versioning)
    const latestParts = latestVersion.split('.').map(Number);
    const currentParts = currentVersion.split('.').map(Number);
    
    for (let i = 0; i < Math.max(latestParts.length, currentParts.length); i++) {
      const latestPart = latestParts[i] || 0;
      const currentPart = currentParts[i] || 0;
      
      if (latestPart > currentPart) return true;
      if (latestPart < currentPart) return false;
    }
    
    return false;
  };

  const handleDownloadUpdate = () => {
    if (latestRelease?.html_url) {
      window.api.invoke('system:openExternal', latestRelease.html_url);
    }
  };

  const handleInstallUpdate = async () => {
    try {
      await window.api.invoke('install-update');
    } catch (error) {
      logger.error('Failed to install update:', error);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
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
        return 'You have the latest version';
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
                <span className="font-medium text-muted-foreground">Version:</span>
                <span className="ml-2">{appInfo?.version || 'Loading...'}</span>
                {appInfo?.isDev && (
                  <span className="ml-2 px-2 py-1 bg-orange-100 text-orange-800 text-xs rounded">
                    Development
                  </span>
                )}
              </div>
              <div>
                <span className="font-medium text-muted-foreground">Platform:</span>
                <span className="ml-2">{process.platform}</span>
              </div>
              <div>
                <span className="font-medium text-muted-foreground">Electron:</span>
                <span className="ml-2">{process.versions.electron}</span>
              </div>
              <div>
                <span className="font-medium text-muted-foreground">Node.js:</span>
                <span className="ml-2">{process.versions.node}</span>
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
                <RefreshCw className={`h-4 w-4 mr-2 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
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
              <Button
                variant="ghost"
                className="justify-start"
                onClick={() => window.api.invoke('system:openExternal', 'https://github.com/ch8ri0s/PersonalFlow')}
              >
                <ExternalLink className="h-4 w-4 mr-2" />
                GitHub Repository
              </Button>
              <Button
                variant="ghost"
                className="justify-start"
                onClick={() => window.api.invoke('system:openExternal', 'https://github.com/ch8ri0s/PersonalFlow/releases')}
              >
                <ExternalLink className="h-4 w-4 mr-2" />
                Release Notes
              </Button>
              <Button
                variant="ghost"
                className="justify-start"
                onClick={() => window.api.invoke('system:openExternal', 'https://github.com/ch8ri0s/PersonalFlow/issues')}
              >
                <ExternalLink className="h-4 w-4 mr-2" />
                Report Issues
              </Button>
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
