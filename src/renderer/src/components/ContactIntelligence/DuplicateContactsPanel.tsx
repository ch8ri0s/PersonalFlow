// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  Merge,
  Search,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Loader2,
  Eye,
  RefreshCw,
} from 'lucide-react';
import { LoadingSpinner } from '../LoadingSpinner';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
  Avatar,
  AvatarImage,
  AvatarFallback,
  Alert,
  AlertDescription,
  Progress,
} from '../../ui';
import type { DuplicateContact } from './types';
import type { DuplicateScanProgress } from '../../hooks/domain/useDuplicateScanProgress';
import { useTranslation } from '../../hooks';

interface DuplicateContactsPanelProps {
  duplicates: DuplicateContact[];
  isLoading: boolean;
  isScanning: boolean;
  mergeInProgress: string | null;
  scannedContactsCount: number | null;
  /** PERF-02: determinate progress for an in-flight scan; null until the first tick. */
  scanProgress?: DuplicateScanProgress | null;
  /** PERF-02: the last scan was stopped by the user, so an empty list is not "none found". */
  isCancelled?: boolean;
  error: string | null;
  onLoadDuplicates: () => Promise<void>;
  onCancelScan?: () => Promise<void>;
  onPreviewMerge: (duplicate: DuplicateContact) => void;
  onStartMerge: (duplicate: DuplicateContact) => void;
}

const DuplicateContactsPanel: React.FC<DuplicateContactsPanelProps> = ({
  duplicates,
  isLoading,
  isScanning,
  mergeInProgress,
  scannedContactsCount,
  scanProgress = null,
  isCancelled = false,
  error,
  onLoadDuplicates,
  onCancelScan,
  onPreviewMerge,
  onStartMerge,
}) => {
  const { tIntelligence, tCommon } = useTranslation();

  const getConfidenceColor = (confidence: number) => {
    if (confidence >= 90) return 'bg-error-100 text-error-700';
    if (confidence >= 75)
      return 'bg-[var(--color-warning-100)] text-[var(--color-warning-600)]';
    if (confidence >= 60)
      return 'bg-[var(--color-warning-50)] text-[var(--color-warning-600)]';
    return 'bg-[var(--color-gray-100)] text-[var(--color-gray-800)]';
  };

  const getConfidenceIcon = (confidence: number) => {
    if (confidence >= 90)
      return <AlertTriangle className="h-4 w-4 text-error-600" />;
    if (confidence >= 75)
      return (
        <AlertTriangle className="h-4 w-4 text-[var(--color-warning-600)]" />
      );
    if (confidence >= 60)
      return (
        <AlertTriangle className="h-4 w-4 text-[var(--color-warning-600)]" />
      );
    return <CheckCircle className="h-4 w-4 text-[var(--color-success-600)]" />;
  };

  return (
    <Card data-testid="intelligence-duplicates-panel-container">
      <CardHeader
        className="flex flex-row items-center justify-between space-y-0 pb-2"
        data-testid="intelligence-duplicates-panel-header"
      >
        <CardTitle className="text-sm font-medium flex items-center">
          <Merge className="h-4 w-4 mr-2" />
          {tIntelligence('contactEnhancement')}
          {scannedContactsCount !== null && (
            <Badge
              variant="outline"
              className="ml-2"
              data-testid="intelligence-duplicates-panel-scanned-count-badge"
            >
              {tIntelligence('contactsScannedCount', {
                count: scannedContactsCount,
              })}
            </Badge>
          )}
        </CardTitle>
        <div className="flex items-center gap-2">
          {(isLoading || isScanning) && onCancelScan ? (
            <Button
              onClick={() => {
                void onCancelScan();
              }}
              size="sm"
              variant="ghost"
              data-testid="intelligence-duplicates-panel-cancel-button"
              aria-label={tCommon('cancelScan')}
            >
              {tCommon('cancelScan')}
            </Button>
          ) : null}
          <Button
            onClick={onLoadDuplicates}
            disabled={isLoading || isScanning}
            size="sm"
            variant="outline"
            data-testid="intelligence-duplicates-panel-scan-button"
          >
            {isLoading || isScanning ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            {isScanning
              ? tIntelligence('scanningDuplicates')
              : tIntelligence('scanForDuplicates')}
          </Button>
        </div>
      </CardHeader>

      <CardContent data-testid="intelligence-duplicates-panel-content">
        {error && (
          <Alert
            className="mb-4"
            data-testid="intelligence-duplicates-panel-error-alert"
          >
            <XCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {isLoading && !isScanning && (
          <div
            className="flex items-center justify-center py-8"
            data-testid="intelligence-duplicates-panel-loading"
          >
            <LoadingSpinner size="sm" centered={false} />
            <span className="text-muted-foreground ml-2">
              {tIntelligence('loadingDuplicates')}
            </span>
          </div>
        )}

        {isScanning && (
          <div
            className="flex items-center justify-center py-8"
            data-testid="intelligence-duplicates-panel-scanning"
          >
            <div className="text-center w-full max-w-sm">
              <Search className="h-8 w-8 animate-pulse mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">
                {tIntelligence('scanningForDuplicates')}
                {scannedContactsCount !== null && (
                  <span
                    className="block mt-1"
                    data-testid="intelligence-duplicates-panel-scanning-count"
                  >
                    {tIntelligence('contactsAnalyzedCount', {
                      count: scannedContactsCount,
                    })}
                  </span>
                )}
              </p>
              {scanProgress && (
                <div
                  className="mt-3"
                  data-testid="intelligence-duplicates-panel-scan-progress"
                >
                  <Progress
                    value={scanProgress.percent}
                    aria-label={tIntelligence('scanProgressLabel')}
                  />
                  <p
                    className="mt-1 text-xs text-muted-foreground"
                    data-testid="intelligence-duplicates-panel-scan-progress-status"
                  >
                    {scanProgress.stage
                      ? tIntelligence('scanProgressStatusWithStage', {
                          percent: scanProgress.percent,
                          stage: scanProgress.stage,
                        })
                      : tIntelligence('scanProgressStatus', {
                          percent: scanProgress.percent,
                        })}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {!isLoading &&
          !isScanning &&
          isCancelled &&
          duplicates.length === 0 && (
            <div
              className="text-center py-8"
              data-testid="intelligence-duplicates-panel-cancelled"
            >
              <XCircle className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">
                {tIntelligence('scanCancelled')}
              </p>
            </div>
          )}

        {!isLoading &&
          !isScanning &&
          !isCancelled &&
          duplicates.length === 0 && (
            <div
              className="text-center py-8"
              data-testid="intelligence-duplicates-panel-empty"
            >
              <CheckCircle className="h-8 w-8 text-success-600 mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">
                {tIntelligence('noDuplicateContactsFound')}
              </p>
            </div>
          )}

        {!isLoading && !isScanning && duplicates.length > 0 && (
          <div
            className="space-y-4"
            data-testid="intelligence-duplicates-panel-list"
          >
            <div
              className="text-sm text-muted-foreground mb-3"
              data-testid="intelligence-duplicates-panel-summary"
            >
              {tIntelligence('foundDuplicates', {
                count: duplicates.length,
                s: duplicates.length !== 1 ? 's' : '',
              })}
            </div>

            {duplicates.map((duplicate) => (
              <div
                key={duplicate.id}
                className="border border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] rounded-[var(--radius-lg)] p-4 hover:bg-[var(--color-brand-50)] dark:hover:bg-[var(--color-brand-900)]/20 transition-colors"
                data-testid={`intelligence-duplicates-panel-item-${duplicate.id}`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start space-x-3 flex-1">
                    <Avatar
                      className="h-10 w-10"
                      data-testid={`intelligence-duplicates-panel-item-${duplicate.id}-avatar`}
                    >
                      <AvatarImage src="" />
                      <AvatarFallback>
                        {duplicate.name
                          .split(' ')
                          .map((n) => n[0])
                          .join('')
                          .toUpperCase()}
                      </AvatarFallback>
                    </Avatar>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center space-x-2 mb-1">
                        <h4
                          className="text-sm font-medium truncate"
                          data-testid={`intelligence-duplicates-panel-item-${duplicate.id}-name`}
                        >
                          {duplicate.name}
                        </h4>
                        <Badge
                          className={`text-xs ${getConfidenceColor(duplicate.confidence)}`}
                          data-testid={`intelligence-duplicates-panel-item-${duplicate.id}-confidence-badge`}
                        >
                          {tIntelligence('matchPercentage', {
                            confidence: duplicate.confidence,
                          })}
                        </Badge>
                        {getConfidenceIcon(duplicate.confidence)}
                      </div>

                      <div className="text-xs text-muted-foreground space-y-1">
                        <p
                          className="truncate"
                          data-testid={`intelligence-duplicates-panel-item-${duplicate.id}-email`}
                        >
                          {duplicate.email}
                        </p>
                        {duplicate.company && (
                          <p
                            className="truncate"
                            data-testid={`intelligence-duplicates-panel-item-${duplicate.id}-company`}
                          >
                            {duplicate.company}
                          </p>
                        )}
                        {duplicate.conflictFields.length > 0 && (
                          <div
                            className="flex flex-wrap gap-1 mt-2"
                            data-testid={`intelligence-duplicates-panel-item-${duplicate.id}-conflicts`}
                          >
                            <span className="text-xs text-orange-600">
                              {tIntelligence('conflictsLabel')}
                            </span>
                            {duplicate.conflictFields.map((field) => (
                              <Badge
                                key={field}
                                variant="outline"
                                className="text-xs"
                                data-testid={`intelligence-duplicates-panel-item-${duplicate.id}-conflict-${field}`}
                              >
                                {field}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 ml-4">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onPreviewMerge(duplicate)}
                      disabled={mergeInProgress === duplicate.id}
                      data-testid={`intelligence-duplicates-panel-item-${duplicate.id}-preview-button`}
                    >
                      <Eye className="h-3 w-3 mr-1" />
                      {tIntelligence('previewMerge')}
                    </Button>

                    <Button
                      size="sm"
                      onClick={() => onStartMerge(duplicate)}
                      disabled={mergeInProgress === duplicate.id}
                      data-testid={`intelligence-duplicates-panel-item-${duplicate.id}-merge-button`}
                    >
                      {mergeInProgress === duplicate.id ? (
                        <Loader2 className="h-3 w-3 animate-spin mr-1" />
                      ) : (
                        <Merge className="h-3 w-3 mr-1" />
                      )}
                      {tIntelligence('mergeButton')}
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default DuplicateContactsPanel;
