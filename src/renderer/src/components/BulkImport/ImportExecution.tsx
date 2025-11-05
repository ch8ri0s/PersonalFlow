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
  Download,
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
  filePath: string;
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
  filePath,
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

  // Start import automatically on mount
  useEffect(() => {
    startImport();
  }, []);

  // Poll progress while importing
  useEffect(() => {
    if (!isImporting || !sessionId) return;

    const interval = setInterval(async () => {
      try {
        const progressResult = await window.electron.invoke('bulk-import:get-progress', {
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
        console.error('Progress polling error:', err);
      }
    }, 1000); // Poll every second

    return () => clearInterval(interval);
  }, [isImporting, sessionId]);

  const startImport = async () => {
    setIsImporting(true);
    setError(null);
    setStartTime(Date.now());

    try {
      const importResult = await window.electron.invoke('bulk-import:execute', {
        session_id: sessionId,
        file_path: filePath,
        mappings: mappings,
        import_options: importOptions,
      });

      if (!importResult.success) {
        throw new Error(importResult.error || 'Import failed');
      }

      setResult(importResult.data);
      onImportComplete(importResult.data);
    } catch (err) {
      console.error('Import error:', err);
      setError((err as Error).message);
    } finally {
      setIsImporting(false);
    }
  };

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
        <div className="flex items-start space-x-2 p-4 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg">
          <XCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-red-900 dark:text-red-100">
              Import Failed
            </p>
            <p className="text-sm text-red-700 dark:text-red-300 mt-1">{error}</p>
          </div>
        </div>

        <div className="flex justify-between pt-4 border-t border-gray-200 dark:border-gray-700">
          <button
            onClick={onBack}
            className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700"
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
                  className="text-gray-200 dark:text-gray-700"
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
                  className="text-blue-600 transition-all duration-300"
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                  {percentage}%
                </span>
              </div>
            </div>
          </div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mt-4">
            Importing Contacts...
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {progress
              ? `${progress.processed_rows} of ${progress.total_rows} rows processed`
              : 'Starting import...'}
          </p>
        </div>

        {/* Progress stats */}
        {progress && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Processed</p>
                  <p className="text-xl font-bold text-gray-900 dark:text-gray-100">
                    {progress.processed_rows}
                  </p>
                </div>
                <TrendingUp className="w-6 h-6 text-blue-500" />
              </div>
            </div>

            <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Successful</p>
                  <p className="text-xl font-bold text-green-600 dark:text-green-400">
                    {progress.successful_rows}
                  </p>
                </div>
                <CheckCircle className="w-6 h-6 text-green-500" />
              </div>
            </div>

            <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Failed</p>
                  <p className="text-xl font-bold text-red-600 dark:text-red-400">
                    {progress.failed_rows}
                  </p>
                </div>
                <XCircle className="w-6 h-6 text-red-500" />
              </div>
            </div>

            <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Time Left</p>
                  <p className="text-xl font-bold text-gray-900 dark:text-gray-100">
                    {getEstimatedTimeRemaining()}
                  </p>
                </div>
                <Clock className="w-6 h-6 text-gray-500" />
              </div>
            </div>
          </div>
        )}

        {/* Progress bar */}
        <div className="bg-gray-200 dark:bg-gray-700 rounded-full h-2 overflow-hidden">
          <div
            className="bg-blue-600 h-full transition-all duration-300"
            style={{ width: `${percentage}%` }}
          />
        </div>

        {/* Import options info */}
        <div className="bg-blue-50 dark:bg-blue-950 rounded-lg p-4">
          <h4 className="text-sm font-medium text-blue-900 dark:text-blue-100 mb-2">
            Import Settings
          </h4>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div>
              <span className="text-blue-700 dark:text-blue-300">Duplicate Handling:</span>
              <span className="ml-2 font-medium text-blue-900 dark:text-blue-100">
                {importOptions.duplicate_handling === 'skip'
                  ? 'Skip Duplicates'
                  : importOptions.duplicate_handling === 'update'
                    ? 'Update Existing'
                    : 'Create Anyway'}
              </span>
            </div>
            <div>
              <span className="text-blue-700 dark:text-blue-300">Create Companies:</span>
              <span className="ml-2 font-medium text-blue-900 dark:text-blue-100">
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
          <div className="w-16 h-16 bg-green-100 dark:bg-green-900 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle className="w-10 h-10 text-green-600 dark:text-green-400" />
          </div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            Import Complete!
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Successfully imported {result.successful} of {result.total_processed} contacts
          </p>
        </div>

        {/* Result summary */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Total</p>
                <p className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                  {result.total_processed}
                </p>
              </div>
              <Users className="w-8 h-8 text-gray-400" />
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Successful</p>
                <p className="text-2xl font-bold text-green-600 dark:text-green-400">
                  {result.successful}
                </p>
              </div>
              <CheckCircle className="w-8 h-8 text-green-500" />
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Failed</p>
                <p className="text-2xl font-bold text-red-600 dark:text-red-400">
                  {result.failed}
                </p>
              </div>
              <XCircle className="w-8 h-8 text-red-500" />
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Success Rate</p>
                <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">
                  {successRate}%
                </p>
              </div>
              <TrendingUp className="w-8 h-8 text-blue-500" />
            </div>
          </div>
        </div>

        {/* Success message or warnings */}
        {!hasErrors ? (
          <div className="flex items-start space-x-2 p-4 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg">
            <CheckCircle className="w-5 h-5 text-green-500 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-sm font-medium text-green-900 dark:text-green-100">
                All contacts imported successfully!
              </p>
              <p className="text-sm text-green-700 dark:text-green-300 mt-1">
                {result.successful} new contacts have been added to your CRM.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start space-x-2 p-4 bg-yellow-50 dark:bg-yellow-950 border border-yellow-200 dark:border-yellow-800 rounded-lg">
            <AlertCircle className="w-5 h-5 text-yellow-500 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-sm font-medium text-yellow-900 dark:text-yellow-100">
                Import completed with some errors
              </p>
              <p className="text-sm text-yellow-700 dark:text-yellow-300 mt-1">
                {result.successful} contacts imported, {result.failed} failed. Check the error
                report below for details.
              </p>
            </div>
          </div>
        )}

        {/* Error details */}
        {hasErrors && result.errors.length > 0 && (
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-gray-200 dark:border-gray-700">
              <h4 className="text-sm font-medium text-gray-900 dark:text-gray-100">
                Import Errors ({result.errors.length})
              </h4>
            </div>
            <div className="max-h-64 overflow-y-auto">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <thead className="bg-gray-50 dark:bg-gray-800 sticky top-0">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                      Row
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                      Error
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-200 dark:divide-gray-700">
                  {result.errors.slice(0, 50).map((err, index) => (
                    <tr key={index} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 dark:text-gray-100">
                        #{err.row_number}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">
                        {err.error}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.errors.length > 50 && (
                <div className="p-4 text-center text-sm text-gray-500 dark:text-gray-400">
                  Showing first 50 of {result.errors.length} errors
                </div>
              )}
            </div>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex justify-between pt-4 border-t border-gray-200 dark:border-gray-700">
          <button
            onClick={() => window.location.href = '/contacts'}
            className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700"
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
