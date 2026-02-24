// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Download, Play, RefreshCw } from 'lucide-react';
import { Button } from '../../../ui';

interface BulkEnrichmentProgress {
  total: number;
  processed: number;
  enriched: number;
  failed: number;
  currentCompany?: string;
  status: 'preparing' | 'processing' | 'completed' | 'failed';
  errors: string[];
}

interface EnrichmentActionsProps {
  progress: BulkEnrichmentProgress | null;
  isRunning: boolean;
  onClose: () => void;
  onStart: () => void;
  onExport: () => void;
  onRunAgain: () => void;
}

export const EnrichmentActions: React.FC<EnrichmentActionsProps> = ({
  progress,
  isRunning,
  onClose,
  onStart,
  onExport,
  onRunAgain,
}) => {
  const showExport = progress?.status === 'completed';
  const showStart = !progress;
  const showRunAgain = progress?.status === 'completed';

  return (
    <div className="flex justify-between">
      <div>
        {showExport && (
          <Button
            data-testid="bulk-enrichment-dialog-export"
            variant="outline"
            size="sm"
            onClick={onExport}
          >
            <Download className="h-4 w-4 mr-2" />
            Export Results
          </Button>
        )}
      </div>
      <div className="flex gap-2">
        <Button
          data-testid="bulk-enrichment-dialog-cancel"
          variant="outline"
          onClick={onClose}
          disabled={isRunning}
        >
          {isRunning ? 'Running...' : 'Close'}
        </Button>
        {showStart && (
          <Button
            data-testid="bulk-enrichment-dialog-start"
            onClick={onStart}
            disabled={isRunning}
          >
            <Play className="h-4 w-4 mr-2" />
            Start Enrichment
          </Button>
        )}
        {showRunAgain && (
          <Button
            data-testid="bulk-enrichment-dialog-run-again"
            onClick={onRunAgain}
            variant="outline"
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Run Again
          </Button>
        )}
      </div>
    </div>
  );
};
