// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { X } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../../ui';
import { EnrichmentOverview } from './components/EnrichmentOverview';
import { EnrichmentProgress } from './components/EnrichmentProgress';
import { EnrichmentResults } from './components/EnrichmentResults';
import { EnrichmentErrors } from './components/EnrichmentErrors';
import { EnrichmentActions } from './components/EnrichmentActions';
import { useBulkEnrichment } from './hooks/useBulkEnrichment';
import { useEnrichmentStatus } from './hooks/useEnrichmentStatus';

interface BulkEnrichmentDialogProps {
  isOpen: boolean;
  onClose: () => void;
  selectedCompanyIds?: string[];
  onEnrichmentComplete?: (results: any) => void;
  'data-testid'?: string;
}

const BulkEnrichmentDialog: React.FC<BulkEnrichmentDialogProps> = ({
  isOpen,
  onClose,
  selectedCompanyIds,
  onEnrichmentComplete,
  'data-testid': dataTestId,
}) => {
  const {
    progress,
    isRunning,
    finalResults,
    startBulkEnrichment,
    exportResults,
    resetState,
    getProgressPercentage,
  } = useBulkEnrichment(isOpen, selectedCompanyIds, onEnrichmentComplete);

  const { statusIcon, statusText } = useEnrichmentStatus(progress);

  const handleClose = () => {
    if (isRunning) {
      return;
    }
    onClose();
  };

  const progressPercentage = getProgressPercentage();
  const showProgress = progress !== null;
  const showResults = finalResults?.status === 'completed';
  const showErrors = progress && progress.errors.length > 0;

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent
        data-testid={dataTestId || 'bulk-enrichment-dialog'}
        className="max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {statusIcon}
            Bulk Company Enrichment
          </DialogTitle>
          <Button
            data-testid="bulk-enrichment-dialog-close"
            variant="ghost"
            size="sm"
            className="absolute right-4 top-4"
            onClick={handleClose}
            disabled={isRunning}
          >
            <X className="h-4 w-4" />
          </Button>
        </DialogHeader>

        <div className="space-y-6">
          <EnrichmentOverview selectedCompanyIds={selectedCompanyIds} />

          {showProgress && (
            <EnrichmentProgress
              progress={progress}
              statusText={statusText}
              progressPercentage={progressPercentage}
            />
          )}

          {showResults && (
            <EnrichmentResults
              enriched={finalResults.enriched}
              processed={finalResults.processed}
              failed={finalResults.failed}
              total={finalResults.total}
            />
          )}

          {showErrors && <EnrichmentErrors errors={progress.errors} />}

          <EnrichmentActions
            progress={progress}
            isRunning={isRunning}
            onClose={handleClose}
            onStart={startBulkEnrichment}
            onExport={exportResults}
            onRunAgain={resetState}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default BulkEnrichmentDialog;
