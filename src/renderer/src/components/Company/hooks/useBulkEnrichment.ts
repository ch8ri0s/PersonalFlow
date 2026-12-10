// SPDX-License-Identifier: EUPL-1.2

import React, { useState, useEffect, useCallback } from 'react';
import { logger } from '../../../utils/logger';
import { companyClient, companyEvents } from '../../../ipc/clients';

interface BulkEnrichmentProgress {
  total: number;
  processed: number;
  enriched: number;
  failed: number;
  currentCompany?: string;
  status: 'preparing' | 'processing' | 'completed' | 'failed';
  errors: string[];
}

const useProgressListener = (
  isOpen: boolean,
  onEnrichmentComplete: ((results: any) => void) | undefined,
  setProgress: React.Dispatch<
    React.SetStateAction<BulkEnrichmentProgress | null>
  >,
  setIsRunning: React.Dispatch<React.SetStateAction<boolean>>,
  setFinalResults: React.Dispatch<React.SetStateAction<any>>
) => {
  useEffect(() => {
    if (!isOpen) return;

    const handleProgress = (progressData: BulkEnrichmentProgress) => {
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

    const unsubscribe = companyEvents.on(
      'bulkEnrichmentProgress',
      handleProgress
    );
    return () => {
      unsubscribe();
    };
  }, [
    isOpen,
    onEnrichmentComplete,
    setProgress,
    setIsRunning,
    setFinalResults,
  ]);
};

export const useBulkEnrichment = (
  isOpen: boolean,
  selectedCompanyIds?: string[],
  onEnrichmentComplete?: (results: any) => void
) => {
  const [progress, setProgress] = useState<BulkEnrichmentProgress | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [finalResults, setFinalResults] = useState<any>(null);

  // Reset state when dialog opens
  useEffect(() => {
    if (isOpen && !progress && !isRunning) {
      setProgress(null);
      setFinalResults(null);
    }
  }, [isOpen, progress, isRunning]);

  useProgressListener(
    isOpen,
    onEnrichmentComplete,
    setProgress,
    setIsRunning,
    setFinalResults
  );

  const handleEnrichmentError = useCallback((error: unknown) => {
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
  }, []);

  const startBulkEnrichment = useCallback(async () => {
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

      // An object, not a bare array: companyBulkEnrichmentSchema validates
      // `selected_company_ids` (the client snake-cases the key).
      const result = await companyClient.bulkEnrichment({
        selectedCompanyIds: selectedCompanyIds || [],
      });

      if (!result.success) {
        throw new Error(result.error || 'Failed to start bulk enrichment');
      }
    } catch (error) {
      handleEnrichmentError(error);
    }
  }, [selectedCompanyIds, handleEnrichmentError]);

  const createExportData = useCallback(() => {
    if (!finalResults) return null;
    return {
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
  }, [finalResults]);

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const exportResults = useCallback(() => {
    const data = createExportData();
    if (!data) return;

    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const filename = `bulk-enrichment-results-${new Date().toISOString().split('T')[0]}.json`;
    downloadBlob(blob, filename);
  }, [createExportData]);

  const resetState = useCallback(() => {
    setProgress(null);
    setFinalResults(null);
  }, []);

  const getProgressPercentage = useCallback(() => {
    if (!progress || progress.total === 0) return 0;
    return Math.round((progress.processed / progress.total) * 100);
  }, [progress]);

  return {
    progress,
    isRunning,
    finalResults,
    startBulkEnrichment,
    exportResults,
    resetState,
    getProgressPercentage,
  };
};
