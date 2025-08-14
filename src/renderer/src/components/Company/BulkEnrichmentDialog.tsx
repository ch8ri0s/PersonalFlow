import React from 'react';
import {
  X,
  Play,
  CheckCircle,
  AlertCircle,
  RefreshCw,
  Download,
  BarChart3,
} from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Progress,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Badge,
} from '../../ui';
import { logger } from '../../utils/logger';

interface BulkEnrichmentProgress {
  total: number;
  processed: number;
  enriched: number;
  failed: number;
  currentCompany?: string;
  status: 'preparing' | 'processing' | 'completed' | 'failed';
  errors: string[];
}

interface BulkEnrichmentDialogProps {
  isOpen: boolean;
  onClose: () => void;
  selectedCompanyIds?: string[];
  onEnrichmentComplete?: (results: any) => void;
}

const BulkEnrichmentDialog: React.FC<BulkEnrichmentDialogProps> = ({
  isOpen,
  onClose,
  selectedCompanyIds,
  onEnrichmentComplete,
}) => {
  const [progress, setProgress] = React.useState<BulkEnrichmentProgress | null>(
    null
  );
  const [isRunning, setIsRunning] = React.useState(false);
  const [finalResults, setFinalResults] = React.useState<any>(null);

  React.useEffect(() => {
    if (isOpen && !progress && !isRunning) {
      // Reset state when dialog opens
      setProgress(null);
      setFinalResults(null);
    }
  }, [isOpen]);

  React.useEffect(() => {
    if (!isOpen) return;

    // Listen for progress updates from main process
    const handleProgress = (
      event: any,
      progressData: BulkEnrichmentProgress
    ) => {
      setProgress(progressData);

      if (
        progressData.status === 'completed' ||
        progressData.status === 'failed'
      ) {
        setIsRunning(false);
        setFinalResults(progressData);
        if (onEnrichmentComplete) {
          onEnrichmentComplete(progressData);
        }
      }
    };

    window.api.ipcRenderer.on('company:bulkEnrichmentProgress', handleProgress);

    return () => {
      window.api.ipcRenderer.removeListener(
        'company:bulkEnrichmentProgress',
        handleProgress
      );
    };
  }, [isOpen, onEnrichmentComplete]);

  const startBulkEnrichment = async () => {
    try {
      setIsRunning(true);
      setProgress({
        total: 0,
        processed: 0,
        enriched: 0,
        failed: 0,
        status: 'preparing',
        errors: [],
      });

      const result =
        await window.api['company:bulkEnrichment'](selectedCompanyIds);

      if (!result.success) {
        throw new Error(result.error || 'Failed to start bulk enrichment');
      }
    } catch (error) {
      logger.error('Failed to start bulk enrichment:', { error });
      setProgress((prev) =>
        prev
          ? {
              ...prev,
              status: 'failed',
              errors: [
                ...prev.errors,
                error instanceof Error ? error.message : String(error),
              ],
            }
          : null
      );
      setIsRunning(false);
    }
  };

  const getProgressPercentage = () => {
    if (!progress || progress.total === 0) return 0;
    return Math.round((progress.processed / progress.total) * 100);
  };

  const getStatusIcon = () => {
    if (!progress) return <BarChart3 className="h-5 w-5" />;

    switch (progress.status) {
      case 'preparing':
        return <RefreshCw className="h-5 w-5 animate-spin" />;
      case 'processing':
        return <RefreshCw className="h-5 w-5 animate-spin" />;
      case 'completed':
        return (
          <CheckCircle className="h-5 w-5 text-[var(--color-success-600)]" />
        );
      case 'failed':
        return (
          <AlertCircle className="h-5 w-5 text-[var(--color-error-600)]" />
        );
      default:
        return <BarChart3 className="h-5 w-5" />;
    }
  };

  const getStatusText = () => {
    if (!progress) return 'Ready to start';

    switch (progress.status) {
      case 'preparing':
        return 'Preparing enrichment...';
      case 'processing':
        return `Processing ${progress.currentCompany || 'companies'}...`;
      case 'completed':
        return 'Enrichment completed successfully!';
      case 'failed':
        return 'Enrichment failed';
      default:
        return 'Unknown status';
    }
  };

  const handleClose = () => {
    if (isRunning) {
      // Could add confirmation dialog here
      return;
    }
    onClose();
  };

  const exportResults = () => {
    if (!finalResults) return;

    const data = {
      summary: {
        total: finalResults.total,
        processed: finalResults.processed,
        enriched: finalResults.enriched,
        failed: finalResults.failed,
        successRate: `${Math.round((finalResults.enriched / finalResults.total) * 100)}%`,
      },
      errors: finalResults.errors,
      timestamp: new Date().toISOString(),
    };

    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bulk-enrichment-results-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {getStatusIcon()}
            Bulk Company Enrichment
          </DialogTitle>
          <Button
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
          {/* Overview */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Enrichment Overview</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
                    Target:
                  </span>
                  <div className="font-medium">
                    {selectedCompanyIds && selectedCompanyIds.length > 0
                      ? `${selectedCompanyIds.length} selected companies`
                      : 'All companies with incomplete profiles'}
                  </div>
                </div>
                <div>
                  <span className="text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
                    Process:
                  </span>
                  <div className="font-medium">AI-powered data enhancement</div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Progress Section */}
          {progress && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center justify-between">
                  <span>Progress</span>
                  <Badge variant="outline">
                    {progress.processed} of {progress.total}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Progress Bar */}
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span>{getStatusText()}</span>
                    <span>{getProgressPercentage()}%</span>
                  </div>
                  <Progress value={getProgressPercentage()} className="h-2" />
                </div>

                {/* Current Status */}
                {progress.status === 'processing' &&
                  progress.currentCompany && (
                    <div className="text-sm">
                      <span className="text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
                        Currently processing:{' '}
                      </span>
                      <span className="font-medium">
                        {progress.currentCompany}
                      </span>
                    </div>
                  )}

                {/* Statistics */}
                <div className="grid grid-cols-3 gap-4 pt-2">
                  <div className="text-center">
                    <div className="text-2xl font-bold text-[var(--color-success-600)]">
                      {progress.enriched}
                    </div>
                    <div className="text-xs text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
                      Enhanced
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                      {progress.processed}
                    </div>
                    <div className="text-xs text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
                      Processed
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-[var(--color-error-600)]">
                      {progress.failed}
                    </div>
                    <div className="text-xs text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
                      Failed
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Results Summary */}
          {finalResults && finalResults.status === 'completed' && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <CheckCircle className="h-4 w-4 text-[var(--color-success-600)]" />
                  Enrichment Complete
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <span className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
                        ✓ Companies Enhanced:
                      </span>
                      <span className="font-medium">
                        {finalResults.enriched}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
                        ✓ Total Processed:
                      </span>
                      <span className="font-medium">
                        {finalResults.processed}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <span className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
                        ⚠ Failed:
                      </span>
                      <span className="font-medium">{finalResults.failed}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
                        Success Rate:
                      </span>
                      <span className="font-medium text-[var(--color-success-600)]">
                        {Math.round(
                          (finalResults.enriched / finalResults.total) * 100
                        )}
                        %
                      </span>
                    </div>
                  </div>
                </div>

                {finalResults.failed > 0 && (
                  <div className="mt-4 p-3 bg-[var(--color-warning-50)] dark:bg-[var(--color-warning-600)]/20 rounded-lg">
                    <div className="text-sm font-medium text-[var(--color-warning-700)] dark:text-[var(--color-warning-200)] mb-1">
                      {finalResults.failed} companies need manual review
                    </div>
                    <div className="text-xs text-[var(--color-warning-600)] dark:text-[var(--color-warning-400)]">
                      These companies may have incomplete data or require
                      verification
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Errors */}
          {progress && progress.errors.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-[var(--color-error-600)]" />
                  Issues ({progress.errors.length})
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="max-h-32 overflow-y-auto space-y-1">
                  {progress.errors.slice(0, 5).map((error, index) => (
                    <div
                      key={index}
                      className="text-sm text-[var(--color-error-600)] dark:text-[var(--color-error-400)] bg-[var(--color-error-50)] dark:bg-[var(--color-error-600)]/20 p-2 rounded"
                    >
                      {error}
                    </div>
                  ))}
                  {progress.errors.length > 5 && (
                    <div className="text-xs text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)] italic">
                      ... and {progress.errors.length - 5} more issues
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Actions */}
          <div className="flex justify-between">
            <div>
              {finalResults && (
                <Button variant="outline" size="sm" onClick={exportResults}>
                  <Download className="h-4 w-4 mr-2" />
                  Export Results
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={handleClose}
                disabled={isRunning}
              >
                {isRunning ? 'Running...' : 'Close'}
              </Button>
              {!progress && (
                <Button onClick={startBulkEnrichment} disabled={isRunning}>
                  <Play className="h-4 w-4 mr-2" />
                  Start Enrichment
                </Button>
              )}
              {finalResults && finalResults.status === 'completed' && (
                <Button
                  onClick={() => {
                    setProgress(null);
                    setFinalResults(null);
                  }}
                  variant="outline"
                >
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Run Again
                </Button>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default BulkEnrichmentDialog;
