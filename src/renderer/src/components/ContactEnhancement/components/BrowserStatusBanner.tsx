// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Globe, Monitor } from 'lucide-react';

interface BrowserStatusBannerProps {
  'data-testid'?: string;
}

export const BrowserStatusBanner: React.FC<BrowserStatusBannerProps> = ({
  'data-testid': dataTestId,
}) => {
  return (
    <div
      data-testid={dataTestId}
      className="browser-status-banner mb-4 p-3 bg-info-50 dark:bg-info-700/20 border border-info-200 dark:border-info-700 rounded-lg"
    >
      <div className="flex items-center gap-3">
        <Globe className="w-5 h-5 text-info-600" />
        <div className="flex-1">
          <h4 className="font-medium text-info-700 dark:text-info-100">
            Browser Always Visible
          </h4>
          <p className="text-sm text-info-700 dark:text-info-400">
            The scraping browser will open visibly so you can see the LinkedIn
            search process in real-time.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs bg-success-100 text-success-700 px-2 py-1 rounded font-medium">
            VISIBLE
          </span>
          <Monitor className="w-4 h-4 text-info-600" />
        </div>
      </div>
    </div>
  );
};
