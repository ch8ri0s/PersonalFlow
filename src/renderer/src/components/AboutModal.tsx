import React, { useState, useEffect } from 'react';
import { Info, Download, ExternalLink, X, Loader2, CheckCircle, AlertCircle } from 'lucide-react';
import { cn } from "../utils/cn";
import { logger } from '../utils/logger';

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface UpdateInfo {
  hasUpdate: boolean;
  latestVersion?: string;
  currentVersion: string;
  releaseUrl?: string;
  releaseNotes?: string;
  publishedAt?: string;
  isPrerelease?: boolean;
  error?: string;
}

export const AboutModal: React.FC<AboutModalProps> = ({ isOpen, onClose }) => {
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [appVersion, setAppVersion] = useState('');

  // Get app version on mount
  useEffect(() => {
    if (isOpen) {
      getAppVersion();
    }
  }, [isOpen]);

  const getAppVersion = async () => {
    try {
      // Use the invoke method to get git version (which includes git tags)
      const response = await window.api.invoke('get-git-version');
      if (response?.success) {
        setAppVersion(response.data);
      } else {
        // Fallback to regular app version if git version fails
        const fallbackResponse = await window.api.invoke('get-app-version');
        setAppVersion(fallbackResponse?.success ? fallbackResponse.data : '1.0.0');
      }
    } catch (error) {
      logger.error('Error getting app version:', { error });
      setAppVersion('1.0.0'); // Fallback version
    }
  };

  const checkForUpdates = async () => {
    setIsCheckingUpdate(true);
    setUpdateInfo(null);

    try {
      // GitHub API endpoint for releases
      const response = await fetch('https://api.github.com/repos/ch8ri0s/PersonalFlow/releases/latest');
      
      if (response.status === 404) {
        // No releases found - this is normal for new repositories
        setUpdateInfo({
          hasUpdate: false,
          currentVersion: appVersion,
          latestVersion: appVersion,
        });
        return;
      }
      
      if (!response.ok) {
        throw new Error(`GitHub API error: ${response.status} ${response.statusText}`);
      }

      const release = await response.json();
      const latestVersion = release.tag_name?.replace(/^v/, '') || release.name;
      const currentVersion = appVersion.replace(/^v/, '');

      // Compare versions (simple semantic version comparison)
      const hasUpdate = compareVersions(latestVersion, currentVersion) > 0;

      setUpdateInfo({
        hasUpdate,
        latestVersion,
        currentVersion,
        releaseUrl: release.html_url,
        releaseNotes: release.body,
        publishedAt: release.published_at,
        isPrerelease: release.prerelease
      });

    } catch (error) {
      logger.error('Error checking for updates:', { error });
      
      // Provide more specific error messaging
      let errorMessage = 'Unable to check for updates';
      if (error instanceof Error) {
        if (error.message.includes('GitHub API error: 404')) {
          errorMessage = 'No releases available yet';
        } else if (error.message.includes('Failed to fetch')) {
          errorMessage = 'Network error - please check your internet connection';
        } else {
          errorMessage = error.message;
        }
      }
      
      setUpdateInfo({
        hasUpdate: false,
        currentVersion: appVersion,
        error: errorMessage
      });
    } finally {
      setIsCheckingUpdate(false);
    }
  };

  // Simple semantic version comparison
  const compareVersions = (a: string, b: string): number => {
    const aParts = a.split('.').map(Number);
    const bParts = b.split('.').map(Number);
    
    for (let i = 0; i < Math.max(aParts.length, bParts.length); i++) {
      const aPart = aParts[i] || 0;
      const bPart = bParts[i] || 0;
      
      if (aPart > bPart) return 1;
      if (aPart < bPart) return -1;
    }
    
    return 0;
  };

  const openReleaseUrl = (url: string) => {
    // Try to use Electron's shell API via IPC, fallback to window.open
    try {
      window.api.invoke('open-external-url', url);
    } catch (error) {
      logger.warn('Failed to open URL via Electron, using fallback:', { error });
      window.open(url, '_blank');
    }
  };

  const formatDate = (dateString: string) => {
    try {
      return new Date(dateString).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
    } catch {
      return dateString;
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div 
        className="bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-md w-full mx-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-600">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-brand-600 dark:bg-brand-500 rounded-lg flex items-center justify-center">
              <span className="text-white font-bold text-lg">P</span>
            </div>
            <div>
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                About PersonalFlow CRM
              </h2>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Version {appVersion}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          {/* App Description */}
          <div>
            <p className="text-gray-600 dark:text-gray-300 text-sm leading-relaxed">
              A privacy-focused contact management system built for freelancers, consultants, and small teams. 
              Store all your contact data securely with AES-256 encryption and optional cloud sync.
            </p>
          </div>

          {/* Update Check Section */}
          <div className="border-t border-gray-200 dark:border-gray-600 pt-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-medium text-gray-900 dark:text-white">
                Software Updates
              </h3>
              <button
                onClick={checkForUpdates}
                disabled={isCheckingUpdate}
                className={cn(
                  "flex items-center gap-2 px-3 py-1.5 text-sm font-medium rounded-md transition-colors",
                  "border border-gray-300 dark:border-gray-600",
                  "hover:bg-gray-50 dark:hover:bg-gray-700",
                  "disabled:opacity-50 disabled:cursor-not-allowed",
                  "focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2"
                )}
              >
                {isCheckingUpdate ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Checking...
                  </>
                ) : (
                  <>
                    <Download size={14} />
                    Check for Updates
                  </>
                )}
              </button>
            </div>

            {/* Update Results */}
            {updateInfo && (
              <div className="space-y-3">
                {updateInfo.error ? (
                  <div className="p-3 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-md">
                    <div className="flex items-start gap-2">
                      <AlertCircle size={16} className="text-yellow-600 dark:text-yellow-400 mt-0.5 flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-yellow-900 dark:text-yellow-100">
                          Update Check Failed
                        </p>
                        <p className="text-sm text-yellow-700 dark:text-yellow-300 mt-1">
                          {updateInfo.error}
                        </p>
                        {updateInfo.error === 'No releases available yet' && (
                          <p className="text-xs text-yellow-600 dark:text-yellow-400 mt-2">
                            This is normal for new projects. Check back later for updates.
                          </p>
                        )}
                        {updateInfo.error && (
                          <button
                            onClick={() => openReleaseUrl('https://github.com/ch8ri0s/PersonalFlow')}
                            className="inline-flex items-center gap-1 mt-2 text-sm text-yellow-600 dark:text-yellow-400 hover:text-yellow-800 dark:hover:text-yellow-200 transition-colors"
                          >
                            <ExternalLink size={12} />
                            View Project on GitHub
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ) : updateInfo.hasUpdate ? (
                  <div className="p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-md">
                    <div className="flex items-start gap-2">
                      <AlertCircle size={16} className="text-blue-600 dark:text-blue-400 mt-0.5 flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-blue-900 dark:text-blue-100">
                          Update Available
                        </p>
                        <p className="text-sm text-blue-700 dark:text-blue-300 mt-1">
                          Version {updateInfo.latestVersion} is now available
                          {updateInfo.publishedAt && (
                            <span> (released {formatDate(updateInfo.publishedAt)})</span>
                          )}
                        </p>
                        {updateInfo.releaseUrl && (
                          <button
                            onClick={() => openReleaseUrl(updateInfo.releaseUrl!)}
                            className="inline-flex items-center gap-1 mt-2 text-sm text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-200 transition-colors"
                          >
                            <ExternalLink size={12} />
                            View Release Notes
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-md">
                    <div className="flex items-center gap-2">
                      <CheckCircle size={16} className="text-green-600 dark:text-green-400" />
                      <p className="text-sm text-green-900 dark:text-green-100">
                        You&apos;re running the latest version
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Additional Info */}
          <div className="border-t border-gray-200 dark:border-gray-600 pt-4 text-xs text-gray-500 dark:text-gray-400 space-y-1">
            <p>© 2025 PersonalFlow. All rights reserved.</p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 p-6 border-t border-gray-200 dark:border-gray-600">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-md transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}; 