import React, { useEffect, useState } from 'react';
import { Button } from './ui/button';
import { Alert, AlertDescription, AlertTitle } from './ui/alert';
import { Download, AlertCircle, CheckCircle } from 'lucide-react';
import { logger } from '../utils/logger';

interface UpdateInfo {
  version: string;
  releaseDate: string;
  releaseNotes?: string;
}

interface DownloadProgress {
  bytesPerSecond: number;
  percent: number;
  transferred: number;
  total: number;
}

const UpdateNotification: React.FC = () => {
  const [updateAvailable, setUpdateAvailable] = useState<UpdateInfo | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [updateDownloaded, setUpdateDownloaded] = useState<UpdateInfo | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  useEffect(() => {
    // Listen for update events from the main process
    const handleUpdateAvailable = (event: any, info: UpdateInfo) => {
      setUpdateAvailable(info);
    };

    const handleDownloadProgress = (event: any, progress: DownloadProgress) => {
      setDownloadProgress(progress);
    };

    const handleUpdateDownloaded = (event: any, info: UpdateInfo) => {
      setUpdateDownloaded(info);
      setDownloadProgress(null);
    };

    // Set up IPC listeners if window.api exists
    if (window.api) {
      window.api.on('update-available', handleUpdateAvailable);
      window.api.on('download-progress', handleDownloadProgress);
      window.api.on('update-downloaded', handleUpdateDownloaded);
    }

    return () => {
      // Clean up listeners
      if (window.api) {
        window.api.removeListener('update-available', handleUpdateAvailable);
        window.api.removeListener('download-progress', handleDownloadProgress);
        window.api.removeListener('update-downloaded', handleUpdateDownloaded);
      }
    };
  }, []);

  const checkForUpdates = async () => {
    setIsChecking(true);
    try {
      if (window.api) {
        await window.api.invoke('check-for-updates');
      }
    } catch (error) {
      logger.error('Error checking for updates:', { error });
    } finally {
      setIsChecking(false);
    }
  };

  const installUpdate = () => {
    if (window.api) {
      window.api.invoke('install-update');
    }
  };

  const dismissUpdate = () => {
    setUpdateAvailable(null);
    setUpdateDownloaded(null);
  };

  // Show update downloaded notification
  if (updateDownloaded) {
    return (
      <Alert className="mb-4 border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-900/20">
        <CheckCircle className="h-4 w-4 text-green-600 dark:text-green-400" />
        <AlertTitle className="text-green-800 dark:text-green-200">
          Update Ready to Install
        </AlertTitle>
        <AlertDescription className="text-green-700 dark:text-green-300">
          Version {updateDownloaded.version} has been downloaded and is ready to install.
          <div className="mt-3 flex gap-2">
            <Button onClick={installUpdate} size="sm">
              Restart & Install
            </Button>
            <Button onClick={dismissUpdate} variant="outline" size="sm">
              Later
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    );
  }

  // Show download progress
  if (downloadProgress) {
    return (
      <Alert className="mb-4 border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-900/20">
        <Download className="h-4 w-4 text-blue-600 dark:text-blue-400" />
        <AlertTitle className="text-blue-800 dark:text-blue-200">
          Downloading Update
        </AlertTitle>
        <AlertDescription className="text-blue-700 dark:text-blue-300">
          <div className="mb-2">
            Progress: {Math.round(downloadProgress.percent)}%
          </div>
          <div className="w-full bg-blue-200 dark:bg-blue-800 rounded-full h-2">
            <div
              className="bg-blue-600 dark:bg-blue-400 h-2 rounded-full transition-all duration-300"
              style={{ width: `${downloadProgress.percent}%` }}
            />
          </div>
          <div className="text-xs mt-1">
            {(downloadProgress.transferred / 1024 / 1024).toFixed(1)} MB of{' '}
            {(downloadProgress.total / 1024 / 1024).toFixed(1)} MB
          </div>
        </AlertDescription>
      </Alert>
    );
  }

  // Show update available notification
  if (updateAvailable) {
    return (
      <Alert className="mb-4 border-yellow-200 bg-yellow-50 dark:border-yellow-800 dark:bg-yellow-900/20">
        <AlertCircle className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />
        <AlertTitle className="text-yellow-800 dark:text-yellow-200">
          Update Available
        </AlertTitle>
        <AlertDescription className="text-yellow-700 dark:text-yellow-300">
          Version {updateAvailable.version} is available.
          {updateAvailable.releaseNotes && (
            <div className="mt-2 text-sm">
              {updateAvailable.releaseNotes}
            </div>
          )}
          <div className="mt-3 flex gap-2">
            <Button onClick={dismissUpdate} variant="outline" size="sm">
              Download in Background
            </Button>
            <Button onClick={dismissUpdate} variant="ghost" size="sm">
              Dismiss
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    );
  }

  // Manual check button (optional, for settings page)
  return (
    <div className="flex items-center gap-2">
      <Button 
        onClick={checkForUpdates} 
        disabled={isChecking}
        variant="outline"
        size="sm"
      >
        {isChecking ? 'Checking...' : 'Check for Updates'}
      </Button>
    </div>
  );
};

export default UpdateNotification; 