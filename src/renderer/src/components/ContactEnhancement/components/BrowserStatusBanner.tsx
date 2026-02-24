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
      className="browser-status-banner mb-4 p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg"
    >
      <div className="flex items-center gap-3">
        <Globe className="w-5 h-5 text-blue-600" />
        <div className="flex-1">
          <h4 className="font-medium text-blue-900 dark:text-blue-100">
            Browser Always Visible
          </h4>
          <p className="text-sm text-blue-700 dark:text-blue-300">
            The scraping browser will open visibly so you can see the LinkedIn
            search process in real-time.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded font-medium">
            VISIBLE
          </span>
          <Monitor className="w-4 h-4 text-blue-600" />
        </div>
      </div>
    </div>
  );
};
