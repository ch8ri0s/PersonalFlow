// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { ExternalLink, Copy, Download, Monitor, XCircle } from 'lucide-react';
import { Button } from '../../../ui';

interface BrowserControlsPanelProps {
  hasProgress: boolean;
  isInProgress: boolean;
  onManualLogin: () => void;
  onCopyDebug: () => void;
  onExportDebug: () => void;
  onTestVisibility: () => void;
  onForceReset: () => void;
  'data-testid'?: string;
}

export const BrowserControlsPanel: React.FC<BrowserControlsPanelProps> = ({
  hasProgress,
  isInProgress,
  onManualLogin,
  onCopyDebug,
  onExportDebug,
  onTestVisibility,
  onForceReset,
  'data-testid': dataTestId,
}) => {
  return (
    <div
      data-testid={dataTestId}
      className="browser-controls mb-4 p-3 bg-muted rounded"
    >
      <div className="flex items-center justify-between mb-2">
        <h4 className="font-medium">Browser Controls</h4>
        <span className="text-sm bg-success-100 text-success-700 px-2 py-1 rounded">
          Browser Always Visible
        </span>
      </div>

      <div className="space-y-3">
        <Button
          data-testid={dataTestId ? `${dataTestId}-manual-login` : undefined}
          onClick={onManualLogin}
          disabled={isInProgress}
          size="sm"
          className="w-full"
        >
          <ExternalLink className="mr-2 h-4 w-4" />
          Manual Login to LinkedIn
        </Button>

        <Button
          data-testid={dataTestId ? `${dataTestId}-copy-debug` : undefined}
          onClick={onCopyDebug}
          disabled={!hasProgress}
          size="sm"
          className="w-full"
        >
          <Copy className="mr-2 h-4 w-4" />
          Copy Debug Logs
        </Button>

        <Button
          data-testid={dataTestId ? `${dataTestId}-export-debug` : undefined}
          onClick={onExportDebug}
          disabled={!hasProgress}
          size="sm"
          className="w-full"
        >
          <Download className="mr-2 h-4 w-4" />
          Export Debug Data
        </Button>

        <Button
          data-testid={dataTestId ? `${dataTestId}-test-visibility` : undefined}
          onClick={onTestVisibility}
          size="sm"
          className="w-full"
        >
          <Monitor className="mr-2 h-4 w-4" />
          Test Browser Visibility
        </Button>

        {isInProgress && (
          <Button
            data-testid={dataTestId ? `${dataTestId}-force-reset` : undefined}
            onClick={onForceReset}
            variant="outline"
            size="sm"
            className="w-full text-error-600 border-error-300 hover:bg-error-50"
          >
            <XCircle className="mr-2 h-4 w-4" />
            Force Reset (If Stuck)
          </Button>
        )}
      </div>
    </div>
  );
};
