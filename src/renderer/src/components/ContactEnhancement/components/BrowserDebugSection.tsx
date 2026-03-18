// SPDX-License-Identifier: EUPL-1.2

import React from 'react';
import { ExternalLink, Monitor, Globe, AlertCircle } from 'lucide-react';
import type { ScrapingDebugInfo } from '../hooks/useLinkedInSearch';

interface BrowserDebugSectionProps {
  debugInfo: ScrapingDebugInfo;
  'data-testid'?: string;
}

export const BrowserDebugSection: React.FC<BrowserDebugSectionProps> = ({
  debugInfo,
  'data-testid': dataTestId,
}) => {
  return (
    <>
      {debugInfo.url && (
        <div
          data-testid={dataTestId ? `${dataTestId}-url` : undefined}
          className="browser-section mb-4"
        >
          <h4 className="font-medium mb-2 flex items-center gap-2">
            <ExternalLink className="w-4 h-4" />
            Current URL
          </h4>
          <div className="p-2 bg-muted rounded text-sm font-mono break-all">
            {debugInfo.url}
          </div>
        </div>
      )}

      {debugInfo.screenshot && (
        <div
          data-testid={dataTestId ? `${dataTestId}-screenshot` : undefined}
          className="browser-section mb-4"
        >
          <h4 className="font-medium mb-2 flex items-center gap-2">
            <Monitor className="w-4 h-4" />
            Current Screenshot
          </h4>
          <div className="border rounded overflow-hidden">
            <img
              src={debugInfo.screenshot}
              alt="Browser screenshot"
              className="w-full h-auto max-h-64 object-contain bg-muted"
            />
          </div>
        </div>
      )}

      {debugInfo.networkRequests && debugInfo.networkRequests.length > 0 && (
        <div
          data-testid={dataTestId ? `${dataTestId}-network` : undefined}
          className="browser-section mb-4"
        >
          <h4 className="font-medium mb-2 flex items-center gap-2">
            <Globe className="w-4 h-4" />
            Recent Network Requests
          </h4>
          <div className="max-h-32 overflow-y-auto">
            {debugInfo.networkRequests.slice(-10).map((request, index) => (
              <div
                key={index}
                className="text-xs p-1 border-b border-border font-mono break-all"
              >
                {request}
              </div>
            ))}
          </div>
        </div>
      )}

      {debugInfo.errors && debugInfo.errors.length > 0 && (
        <div
          data-testid={dataTestId ? `${dataTestId}-errors` : undefined}
          className="browser-section mb-4"
        >
          <h4 className="font-medium mb-2 text-error-600 flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            Errors
          </h4>
          <div className="max-h-32 overflow-y-auto">
            {debugInfo.errors.map((error, index) => (
              <div
                key={index}
                className="text-xs p-2 bg-error-50 dark:bg-error-950 text-error-700 dark:text-error-300 rounded mb-1"
              >
                {error}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
};
