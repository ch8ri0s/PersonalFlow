// SPDX-License-Identifier: EUPL-1.2

import React from 'react';
import { Globe, XCircle, AlertCircle } from 'lucide-react';
import { Button } from '../../../ui';
import { BrowserControlsPanel } from './BrowserControlsPanel';
import { BrowserDebugSection } from './BrowserDebugSection';
import { ProgressLog } from './ProgressLog';
import {
  clearLinkedInCredentials,
  handleManualLogin,
  testBrowserVisibility,
  exportDebugInfo,
  copyDebugInfo,
} from '../utils/linkedInUtils';

interface BrowserTabProps {
  scrapingProgress: any[];
  debugInfo: any;
  enhancementInProgress: boolean;
  contactId: string;
  onManualReset: () => void;
  dataTestId?: string;
}

export const BrowserTab: React.FC<BrowserTabProps> = ({
  scrapingProgress,
  debugInfo,
  enhancementInProgress,
  contactId,
  onManualReset,
  dataTestId,
}) => (
  <div
    data-testid={
      dataTestId
        ? `${dataTestId}-browser-panel`
        : 'enhanced-enhancement-sidebar-browser-panel'
    }
    className="browser-panel"
  >
    <div
      data-testid={
        dataTestId
          ? `${dataTestId}-browser-status`
          : 'enhanced-enhancement-sidebar-browser-status'
      }
      className="browser-status mb-4 p-3 bg-success-50 dark:bg-success-950/30 border border-success-200 dark:border-success-300 rounded-lg"
    >
      <div className="flex items-center gap-3">
        <Globe className="w-5 h-5 text-success-600" />
        <div className="flex-1">
          <h4 className="font-medium text-success-800 dark:text-success-300">
            Browser Always Visible
          </h4>
          <p className="text-sm text-success-700 dark:text-success-300">
            The LinkedIn scraping browser is configured to always be visible
            during operations.
          </p>
        </div>
        <span className="text-xs bg-success-100 text-success-700 px-2 py-1 rounded font-medium">
          ACTIVE
        </span>
      </div>
    </div>

    <BrowserControlsPanel
      hasProgress={scrapingProgress.length > 0}
      isInProgress={enhancementInProgress}
      onManualLogin={handleManualLogin}
      onCopyDebug={() => copyDebugInfo(scrapingProgress, debugInfo)}
      onExportDebug={() =>
        exportDebugInfo(scrapingProgress, debugInfo, contactId)
      }
      onTestVisibility={() =>
        testBrowserVisibility(
          () => {
            /* Progress callback - handled by parent */
          },
          () => {
            /* Debug info callback - handled by parent */
          }
        )
      }
      onForceReset={onManualReset}
      data-testid={
        dataTestId
          ? `${dataTestId}-browser-controls`
          : 'enhanced-enhancement-sidebar-browser-controls'
      }
    />

    <BrowserDebugSection
      debugInfo={debugInfo}
      data-testid={
        dataTestId
          ? `${dataTestId}-browser-debug`
          : 'enhanced-enhancement-sidebar-browser-debug'
      }
    />

    <ProgressLog
      scrapingProgress={scrapingProgress}
      data-testid={
        dataTestId
          ? `${dataTestId}-browser-progress-section`
          : 'enhanced-enhancement-sidebar-browser-progress-section'
      }
    />

    <div
      data-testid={
        dataTestId
          ? `${dataTestId}-browser-credentials-section`
          : 'enhanced-enhancement-sidebar-browser-credentials-section'
      }
      className="credentials-section p-3 bg-warning-50 dark:bg-warning-800/30 border border-warning-200 dark:border-warning-800 rounded-lg"
    >
      <h4 className="font-medium mb-2 text-warning-800 dark:text-warning-400 flex items-center gap-2">
        <AlertCircle className="w-4 h-4" />
        Credentials Management
      </h4>
      <p className="text-sm text-warning-600 dark:text-warning-400 mb-3">
        If you&apos;re getting credential errors, you may need to reset your
        LinkedIn credentials.
      </p>
      <Button
        onClick={clearLinkedInCredentials}
        variant="outline"
        size="sm"
        className="w-full text-error-600 border-error-300 hover:bg-error-50"
      >
        <XCircle className="mr-2 h-4 w-4" />
        Clear LinkedIn Credentials
      </Button>
    </div>
  </div>
);
