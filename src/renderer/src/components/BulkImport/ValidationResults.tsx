/**
 * Validation Results Component
 *
 * Displays validation results with errors, warnings, and statistics
 * Allows downloading error report and proceeding to import
 *
 * Feature: 001-csv-bulk-import (T072-T077)
 */

import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle,
  Download,
  AlertTriangle,
  FileText,
  Users,
  XCircle,
} from 'lucide-react';

interface ValidationError {
  row_number: number;
  field_name: string;
  error_type: string;
  error_message: string;
}

interface ValidationResult {
  session_id: string;
  valid_count: number;
  error_count: number;
  duplicate_count: number;
  errors: ValidationError[];
  validated_at: string;
}

interface ValidationResultsProps {
  sessionId: string;
  validationResult: ValidationResult | null;
  isValidating: boolean;
  onStartValidation: () => void;
  onDownloadErrorReport: () => void;
  onProceedToImport: () => void;
  onBack: () => void;
}

export const ValidationResults: React.FC<ValidationResultsProps> = ({
  sessionId,
  validationResult,
  isValidating,
  onStartValidation,
  onDownloadErrorReport,
  onProceedToImport,
  onBack,
}) => {
  const [selectedErrorType, setSelectedErrorType] = useState<string | null>(null);

  const getErrorTypeLabel = (type: string): string => {
    const labels: Record<string, string> = {
      missing_required: 'Missing Required Field',
      invalid_email: 'Invalid Email',
      invalid_phone: 'Invalid Phone',
      invalid_format: 'Invalid Format',
      duplicate: 'Duplicate Entry',
    };
    return labels[type] || type;
  };

  const getErrorTypeIcon = (type: string) => {
    switch (type) {
      case 'missing_required':
        return <AlertCircle className="w-4 h-4 text-red-500" />;
      case 'invalid_email':
      case 'invalid_phone':
      case 'invalid_format':
        return <XCircle className="w-4 h-4 text-orange-500" />;
      case 'duplicate':
        return <AlertTriangle className="w-4 h-4 text-yellow-500" />;
      default:
        return <AlertCircle className="w-4 h-4 text-gray-500" />;
    }
  };

  const groupErrorsByType = (
    errors: ValidationError[]
  ): Record<string, ValidationError[]> => {
    return errors.reduce(
      (acc, error) => {
        if (!acc[error.error_type]) {
          acc[error.error_type] = [];
        }
        acc[error.error_type].push(error);
        return acc;
      },
      {} as Record<string, ValidationError[]>
    );
  };

  const filteredErrors =
    validationResult?.errors.filter(
      (e) => !selectedErrorType || e.error_type === selectedErrorType
    ) || [];

  const errorGroups = validationResult
    ? groupErrorsByType(validationResult.errors)
    : {};

  if (!validationResult && !isValidating) {
    // Initial state - prompt to start validation
    return (
      <div className="space-y-6">
        <div className="text-center py-12">
          <FileText className="w-16 h-16 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2">
            Ready to Validate Data
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
            Click the button below to validate your CSV data before importing
          </p>
          <button
            onClick={onStartValidation}
            className="px-6 py-3 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700"
          >
            Start Validation
          </button>
        </div>

        <div className="flex justify-between pt-4 border-t border-gray-200 dark:border-gray-700">
          <button
            onClick={onBack}
            className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700"
          >
            Back
          </button>
        </div>
      </div>
    );
  }

  if (isValidating) {
    return (
      <div className="space-y-6">
        <div className="text-center py-12">
          <div className="animate-spin rounded-full h-16 w-16 border-b-4 border-blue-500 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2">
            Validating Data...
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Checking for errors and duplicates
          </p>
        </div>
      </div>
    );
  }

  // Validation complete - show results
  if (!validationResult) return null;

  const totalRows = validationResult.valid_count + validationResult.error_count;
  const hasErrors = validationResult.error_count > 0;
  const canProceed = validationResult.valid_count > 0;

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Total Rows</p>
              <p className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                {totalRows}
              </p>
            </div>
            <Users className="w-8 h-8 text-gray-400" />
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Valid</p>
              <p className="text-2xl font-bold text-green-600 dark:text-green-400">
                {validationResult.valid_count}
              </p>
            </div>
            <CheckCircle className="w-8 h-8 text-green-500" />
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Errors</p>
              <p className="text-2xl font-bold text-red-600 dark:text-red-400">
                {validationResult.error_count}
              </p>
            </div>
            <AlertCircle className="w-8 h-8 text-red-500" />
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Duplicates</p>
              <p className="text-2xl font-bold text-yellow-600 dark:text-yellow-400">
                {validationResult.duplicate_count}
              </p>
            </div>
            <AlertTriangle className="w-8 h-8 text-yellow-500" />
          </div>
        </div>
      </div>

      {/* Success message or error summary */}
      {!hasErrors ? (
        <div className="flex items-start space-x-2 p-4 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg">
          <CheckCircle className="w-5 h-5 text-green-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-green-900 dark:text-green-100">
              Validation Successful
            </p>
            <p className="text-sm text-green-700 dark:text-green-300 mt-1">
              All {validationResult.valid_count} rows passed validation. Ready to import!
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-start space-x-2 p-4 bg-yellow-50 dark:bg-yellow-950 border border-yellow-200 dark:border-yellow-800 rounded-lg">
          <AlertCircle className="w-5 h-5 text-yellow-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-yellow-900 dark:text-yellow-100">
              Validation Issues Found
            </p>
            <p className="text-sm text-yellow-700 dark:text-yellow-300 mt-1">
              {validationResult.error_count} rows have errors. You can proceed with{' '}
              {validationResult.valid_count} valid rows, or fix the errors and re-upload.
            </p>
          </div>
        </div>
      )}

      {/* Error breakdown and details */}
      {hasErrors && (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-gray-200 dark:border-gray-700">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-medium text-gray-900 dark:text-gray-100">
                Error Breakdown
              </h4>
              <button
                onClick={onDownloadErrorReport}
                className="inline-flex items-center px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-xs font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700"
              >
                <Download className="w-4 h-4 mr-1.5" />
                Download Report
              </button>
            </div>

            {/* Error type filters */}
            <div className="flex flex-wrap gap-2 mt-3">
              <button
                onClick={() => setSelectedErrorType(null)}
                className={`inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-medium ${
                  !selectedErrorType
                    ? 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200'
                    : 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'
                }`}
              >
                All Errors ({validationResult.errors.length})
              </button>
              {Object.entries(errorGroups).map(([type, errors]) => (
                <button
                  key={type}
                  onClick={() => setSelectedErrorType(type)}
                  className={`inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-medium ${
                    selectedErrorType === type
                      ? 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200'
                      : 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'
                  }`}
                >
                  {getErrorTypeIcon(type)}
                  <span className="ml-1.5">
                    {getErrorTypeLabel(type)} ({errors.length})
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Error list */}
          <div className="max-h-96 overflow-y-auto">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
              <thead className="bg-gray-50 dark:bg-gray-800 sticky top-0">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    Row
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    Field
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    Error Type
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    Message
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-200 dark:divide-gray-700">
                {filteredErrors.map((error, index) => (
                  <tr key={index} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 dark:text-gray-100">
                      #{error.row_number}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
                      {error.field_name}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm">
                      <span className="inline-flex items-center">
                        {getErrorTypeIcon(error.error_type)}
                        <span className="ml-2 text-gray-700 dark:text-gray-300">
                          {getErrorTypeLabel(error.error_type)}
                        </span>
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">
                      {error.error_message}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Navigation buttons */}
      <div className="flex justify-between pt-4 border-t border-gray-200 dark:border-gray-700">
        <button
          onClick={onBack}
          className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700"
        >
          Back
        </button>
        <button
          onClick={onProceedToImport}
          disabled={!canProceed}
          className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {hasErrors
            ? `Configure Import (${validationResult.valid_count} Valid Rows)`
            : 'Next: Configure Import'}
        </button>
      </div>
    </div>
  );
};
