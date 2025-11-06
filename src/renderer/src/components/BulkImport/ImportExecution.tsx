/**
 * Import Execution Component
 *
 * Handles CSV import execution with real-time progress tracking
 * Displays import statistics and results
 *
 * Feature: 001-csv-bulk-import (T096-T111)
 */

import React, { useState, useEffect } from 'react';
import {
  CheckCircle,
  XCircle,
  AlertCircle,
  Users,
  TrendingUp,
  Clock,
} from 'lucide-react';

interface ImportProgress {
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  total_rows: number;
  processed_rows: number;
  successful_rows: number;
  failed_rows: number;
  current_batch?: number;
  total_batches?: number;
  elapsed_time?: number;
  estimated_remaining?: number;
}

interface ImportResult {
  session_id: string;
  total_processed: number;
  successful: number;
  failed: number;
  skipped: number;
  errors: Array<{
    row_number: number;
    error: string;
  }>;
  completed_at: string;
}

interface ImportExecutionProps {
  sessionId: string;
  mappings: any[];
  importOptions: {
    duplicate_handling: 'skip' | 'update' | 'create_anyway';
    create_companies: boolean;
    user_id?: string;
  };
  onImportComplete: (result: ImportResult) => void;
  onBack: () => void;
}

export const ImportExecution: React.FC<ImportExecutionProps> = ({
  sessionId,
  mappings,
  importOptions,
  onImportComplete,
  onBack,
}) => {
  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [startTime, setStartTime] = useState<number | null>(null);

  const startImport = async () => {
    setIsImporting(true);
    setError(null);
    setStartTime(Date.now());

    try {
      const importResult = await window.kg.invoke('bulk-import:execute', {
        session_id: sessionId,
        mappings: mappings,
        import_options: importOptions,
      });

      if (!importResult.success) {
        throw new Error(importResult.error || 'Import failed');
      }

      setResult(importResult.data);
      onImportComplete(importResult.data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsImporting(false);
    }
  };

  // Start import automatically on mount
  useEffect(() => {
    startImport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll progress while importing
  useEffect(() => {
    if (!isImporting || !sessionId) return;

    const interval = setInterval(async () => {
      try {
        const progressResult = await window.kg.invoke('bulk-import:get-progress', {
          session_id: sessionId,
        });

        if (progressResult.success && progressResult.data) {
          setProgress(progressResult.data);

          // Check if completed
          if (
            progressResult.data.status === 'completed' ||
            progressResult.data.status === 'failed'
          ) {
            setIsImporting(false);
          }
        }
      } catch (err) {
        // Silently handle progress polling errors
        setError((err as Error).message);
      }
    }, 1000); // Poll every second

    return () => clearInterval(interval);
  }, [isImporting, sessionId]);

  const formatElapsedTime = (ms: number): string => {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    if (minutes > 0) {
      return `${minutes}m ${remainingSeconds}s`;
    }
    return `${seconds}s`;
  };

  const getProgressPercentage = (): number => {
    if (!progress || progress.total_rows === 0) return 0;
    return Math.round((progress.processed_rows / progress.total_rows) * 100);
  };

  const getEstimatedTimeRemaining = (): string => {
    if (!progress || !startTime || progress.processed_rows === 0) return 'Calculating...';

    const elapsed = Date.now() - startTime;
    const rowsRemaining = progress.total_rows - progress.processed_rows;
    const avgTimePerRow = elapsed / progress.processed_rows;
    const estimatedMs = rowsRemaining * avgTimePerRow;

    return formatElapsedTime(estimatedMs);
  };

  // Error state
  if (error) {
    return (
      <div className="space-y-6">
        <div className="flex items-start space-x-2 p-4 bg-red-500/10 border border-red-500/30 rounded-lg">
          <XCircle className="w-5 h-5 text-red-600 dark:text-red-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-foreground">
              Import Failed
            </p>
            <p className="text-sm text-muted-foreground mt-1">{error}</p>
          </div>
        </div>

        <div className="flex justify-between pt-4">
          <button
            onClick={onBack}
            className="px-4 py-2 border border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-muted/50"
          >
            Back
          </button>
          <button
            onClick={startImport}
            className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700"
          >
            Retry Import
          </button>
        </div>
      </div>
    );
  }

  // Import in progress
  if (isImporting && !result) {
    const percentage = getProgressPercentage();

    return (
      <div className="space-y-6">
        {/* Progress header */}
        <div className="text-center">
          <div className="relative inline-block">
            <div className="w-24 h-24 mx-auto">
              <svg className="transform -rotate-90 w-24 h-24">
                <circle
                  cx="48"
                  cy="48"
                  r="40"
                  stroke="currentColor"
                  strokeWidth="8"
                  fill="transparent"
                  className="text-muted"
                />
                <circle
                  cx="48"
                  cy="48"
                  r="40"
                  stroke="currentColor"
                  strokeWidth="8"
                  fill="transparent"
                  strokeDasharray={`${2 * Math.PI * 40}`}
                  strokeDashoffset={`${2 * Math.PI * 40 * (1 - percentage / 100)}`}
                  className="text-primary transition-all duration-300"
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-2xl font-bold text-foreground">
                  {percentage}%
                </span>
              </div>
            </div>
          </div>
          <h3 className="text-lg font-semibold text-foreground mt-4">
            Importing Contacts...
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            {progress
              ? `${progress.processed_rows} of ${progress.total_rows} rows processed`
              : 'Starting import...'}
          </p>
        </div>

        {/* Progress stats */}
        {progress && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-card border border rounded-lg p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">Processed</p>
                  <p className="text-xl font-bold text-foreground">
                    {progress.processed_rows}
                  </p>
                </div>
                <TrendingUp className="w-6 h-6 text-primary" />
              </div>
            </div>

            <div className="bg-card border border rounded-lg p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">Successful</p>
                  <p className="text-xl font-bold text-green-600 dark:text-green-400">
                    {progress.successful_rows}
                  </p>
                </div>
                <CheckCircle className="w-6 h-6 text-green-600 dark:text-green-500" />
              </div>
            </div>

            <div className="bg-card border border rounded-lg p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">Failed</p>
                  <p className="text-xl font-bold text-red-600 dark:text-red-400">
                    {progress.failed_rows}
                  </p>
                </div>
                <XCircle className="w-6 h-6 text-red-600 dark:text-red-500" />
              </div>
            </div>

            <div className="bg-card border border rounded-lg p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">Time Left</p>
                  <p className="text-xl font-bold text-foreground">
                    {getEstimatedTimeRemaining()}
                  </p>
                </div>
                <Clock className="w-6 h-6 text-muted-foreground" />
              </div>
            </div>
          </div>
        )}

        {/* Progress bar */}
        <div className="bg-muted rounded-full h-2 overflow-hidden">
          <div
            className="bg-primary h-full transition-all duration-300"
            style={{ width: `${percentage}%` }}
          />
        </div>

        {/* Import options info */}
        <div className="bg-muted/50 border border rounded-lg p-4">
          <h4 className="text-sm font-medium text-foreground mb-2">
            Import Settings
          </h4>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div>
              <span className="text-muted-foreground">Duplicate Handling:</span>
              <span className="ml-2 font-medium text-foreground">
                {importOptions.duplicate_handling === 'skip'
                  ? 'Skip Duplicates'
                  : importOptions.duplicate_handling === 'update'
                    ? 'Update Existing'
                    : 'Create Anyway'}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Create Companies:</span>
              <span className="ml-2 font-medium text-foreground">
                {importOptions.create_companies ? 'Yes' : 'No'}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Import complete
  if (result) {
    const hasErrors = result.failed > 0;
    const successRate = Math.round((result.successful / result.total_processed) * 100);

    return (
      <div className="space-y-6">
        {/* Success header */}
        <div className="text-center">
          <div className="w-16 h-16 bg-green-500/10 border border-green-500/30 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle className="w-10 h-10 text-green-600 dark:text-green-500" />
          </div>
          <h3 className="text-lg font-semibold text-foreground">
            Import Complete!
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            Successfully imported {result.successful} of {result.total_processed} contacts
          </p>
        </div>

        {/* Result summary */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-card border border rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Total</p>
                <p className="text-2xl font-bold text-foreground">
                  {result.total_processed}
                </p>
              </div>
              <Users className="w-8 h-8 text-muted-foreground" />
            </div>
          </div>

          <div className="bg-card border border rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Successful</p>
                <p className="text-2xl font-bold text-green-600 dark:text-green-400">
                  {result.successful}
                </p>
              </div>
              <CheckCircle className="w-8 h-8 text-green-600 dark:text-green-500" />
            </div>
          </div>

          <div className="bg-card border border rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Failed</p>
                <p className="text-2xl font-bold text-red-600 dark:text-red-400">
                  {result.failed}
                </p>
              </div>
              <XCircle className="w-8 h-8 text-red-600 dark:text-red-500" />
            </div>
          </div>

          <div className="bg-card border border rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Success Rate</p>
                <p className="text-2xl font-bold text-primary">
                  {successRate}%
                </p>
              </div>
              <TrendingUp className="w-8 h-8 text-primary" />
            </div>
          </div>
        </div>

        {/* Success message or warnings */}
        {!hasErrors ? (
          <div className="flex items-start space-x-2 p-4 bg-green-500/10 border border-green-500/30 rounded-lg">
            <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-500 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-sm font-medium text-foreground">
                All contacts imported successfully!
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                {result.successful} new contacts have been added to your CRM.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start space-x-2 p-4 bg-yellow-500/10 border border-yellow-500/30 rounded-lg">
            <AlertCircle className="w-5 h-5 text-yellow-600 dark:text-yellow-500 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-sm font-medium text-foreground">
                Import completed with some errors
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                {result.successful} contacts imported, {result.failed} failed. Check the error
                report below for details.
              </p>
            </div>
          </div>
        )}

        {/* Error details */}
        {hasErrors && result.errors.length > 0 && (
          <div className="bg-card border border rounded-lg overflow-hidden">
            <div className="p-4 border-b border">
              <h4 className="text-sm font-medium text-foreground">
                Import Errors ({result.errors.length})
              </h4>
            </div>
            <div className="max-h-64 overflow-y-auto">
              <table className="min-w-full divide-y divide-border">
                <thead className="bg-muted sticky top-0">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Row
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Error
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-background divide-y divide-border">
                  {result.errors.slice(0, 50).map((err, index) => (
                    <tr key={index} className="bg-background hover:bg-muted/50">
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-foreground">
                        #{err.row_number}
                      </td>
                      <td className="px-6 py-4 text-sm text-muted-foreground">
                        {err.error}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.errors.length > 50 && (
                <div className="p-4 text-center text-sm text-muted-foreground bg-background">
                  Showing first 50 of {result.errors.length} errors
                </div>
              )}
            </div>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex justify-between pt-4">
          <button
            onClick={() => window.location.href = '/contacts'}
            className="px-4 py-2 border border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-muted/50"
          >
            View Contacts
          </button>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700"
          >
            Import Another File
          </button>
        </div>
      </div>
    );
  }

  return null;
};
