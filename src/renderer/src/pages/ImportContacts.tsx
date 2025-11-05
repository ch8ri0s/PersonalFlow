/**
 * Import Contacts Page
 *
 * Main page for CSV bulk import workflow
 * Feature: 001-csv-bulk-import (T033-T036)
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, FileText, Settings, CheckCircle, Upload, Sliders, History } from 'lucide-react';
import { CSVUploadZone } from '../components/BulkImport/CSVUploadZone';
import { ColumnMappingInterface } from '../components/BulkImport/ColumnMappingInterface';
import { ValidationResults } from '../components/BulkImport/ValidationResults';
import { ImportOptionsPanel, ImportOptions } from '../components/BulkImport/ImportOptionsPanel';
import { ImportExecution } from '../components/BulkImport/ImportExecution';
import { ImportHistory } from '../components/BulkImport/ImportHistory';

type ImportStep = 'upload' | 'mapping' | 'validation' | 'options' | 'execution' | 'complete';

interface ImportSession {
  sessionId: string;
  filename: string;
  totalRows: number;
  csvColumns: string[];
  previewRows: Array<Record<string, string>>;
  filePath?: string; // Store file path for later use
}

interface ColumnMapping {
  csv_column_name: string;
  mapped_to_field: string | null;
  confidence: number;
  sample_values: string[];
}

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

const ImportContacts: React.FC = () => {
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState<ImportStep>('upload');
  const [session, setSession] = useState<ImportSession | null>(null);
  const [mappings, setMappings] = useState<ColumnMapping[]>([]);
  const [validationResult, setValidationResult] = useState<ValidationResult | null>(null);
  const [importOptions, setImportOptions] = useState<ImportOptions | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const handleFileSelected = async (file: File) => {
    setIsUploading(true);
    setUploadError(null);

    try {
      // Call IPC handler to upload and parse CSV
      const result = await window.electron.invoke('bulk-import:upload-csv', {
        file_path: file.path,
        max_preview_rows: 5,
      });

      if (!result.success) {
        throw new Error(result.error || 'Failed to upload CSV');
      }

      // Extract CSV columns from preview
      const previewRows = result.data.parse_result.preview_rows;
      const csvColumns = previewRows.length > 0 ? Object.keys(previewRows[0]) : [];

      // Set session data
      setSession({
        sessionId: result.data.session_id,
        filename: result.data.parse_result.filename,
        totalRows: result.data.parse_result.total_rows,
        csvColumns,
        previewRows,
        filePath: file.path, // Store for later use
      });

      // Move to mapping step
      setCurrentStep('mapping');
    } catch (error) {
      console.error('Upload error:', error);
      setUploadError((error as Error).message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleMappingsConfigured = async (configuredMappings: ColumnMapping[]) => {
    // Save mappings to session
    setMappings(configuredMappings);

    // Save to backend
    try {
      const result = await window.electron.invoke('bulk-import:configure-mapping', {
        session_id: session?.sessionId,
        mappings: configuredMappings,
      });

      if (!result.success) {
        throw new Error(result.error || 'Failed to save mappings');
      }

      // Move to validation step
      setCurrentStep('validation');
    } catch (error) {
      console.error('Mapping configuration error:', error);
      alert(`Failed to save mappings: ${(error as Error).message}`);
    }
  };

  const handleBackToUpload = () => {
    setCurrentStep('upload');
    setSession(null);
    setMappings([]);
  };

  const handleBackToMapping = () => {
    setCurrentStep('mapping');
  };

  const handleStartValidation = async () => {
    if (!session) return;

    setIsValidating(true);

    try {
      // Transform mappings to get actual data
      const transformedData: any[] = [];
      for (const row of session.previewRows) {
        const contactData: any = {};
        for (const mapping of mappings) {
          if (mapping.mapped_to_field && row[mapping.csv_column_name]) {
            contactData[mapping.mapped_to_field] = row[mapping.csv_column_name];
          }
        }
        if (Object.keys(contactData).length > 0) {
          transformedData.push(contactData);
        }
      }

      const result = await window.electron.invoke('bulk-import:validate', {
        session_id: session.sessionId,
        rows: transformedData,
        check_duplicates: true,
      });

      if (!result.success) {
        throw new Error(result.error || 'Validation failed');
      }

      setValidationResult(result.data);
    } catch (error) {
      console.error('Validation error:', error);
      alert(`Validation failed: ${(error as Error).message}`);
    } finally {
      setIsValidating(false);
    }
  };

  const handleDownloadErrorReport = async () => {
    if (!validationResult) return;

    try {
      await window.electron.invoke('bulk-import:generate-error-report', {
        validation_result: validationResult,
        output_path: `validation-errors-${session?.sessionId}.csv`,
      });

      alert('Error report downloaded successfully!');
    } catch (error) {
      console.error('Download error:', error);
      alert(`Failed to download error report: ${(error as Error).message}`);
    }
  };

  const handleProceedToImport = () => {
    setCurrentStep('options');
  };

  const handleOptionsConfigured = (options: ImportOptions) => {
    setImportOptions(options);
    setCurrentStep('execution');
  };

  const handleImportComplete = (result: ImportResult) => {
    setImportResult(result);
  };

  const handleBackToValidation = () => {
    setCurrentStep('validation');
  };

  const handleBackToOptions = () => {
    setCurrentStep('options');
  };

  const steps = [
    { key: 'upload', label: 'Upload CSV', icon: Upload },
    { key: 'mapping', label: 'Map Columns', icon: Settings },
    { key: 'validation', label: 'Validate Data', icon: CheckCircle },
    { key: 'options', label: 'Configure', icon: Sliders },
    { key: 'execution', label: 'Import', icon: FileText },
  ];

  const currentStepIndex = steps.findIndex((s) => s.key === currentStep);

  // Show history view
  if (showHistory) {
    return <ImportHistory onClose={() => setShowHistory(false)} />;
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <div className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <button
                onClick={() => navigate('/contacts')}
                className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div>
                <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                  Import Contacts from CSV
                </h1>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                  Upload a CSV file and map columns to import contacts
                </p>
              </div>
            </div>
            <button
              onClick={() => setShowHistory(true)}
              className="inline-flex items-center px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700"
            >
              <History className="w-4 h-4 mr-2" />
              View History
            </button>
          </div>
        </div>
      </div>

      {/* Progress Steps */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 p-6 mb-8">
          <div className="flex items-center justify-between">
            {steps.map((step, index) => {
              const Icon = step.icon;
              const isActive = index === currentStepIndex;
              const isComplete = index < currentStepIndex;

              return (
                <React.Fragment key={step.key}>
                  <div className="flex items-center space-x-3">
                    <div
                      className={`
                        flex items-center justify-center w-10 h-10 rounded-full
                        ${
                          isComplete
                            ? 'bg-green-500 text-white'
                            : isActive
                              ? 'bg-blue-500 text-white'
                              : 'bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400'
                        }
                      `}
                    >
                      {isComplete ? (
                        <CheckCircle className="w-6 h-6" />
                      ) : (
                        <Icon className="w-6 h-6" />
                      )}
                    </div>
                    <div>
                      <p
                        className={`text-sm font-medium ${
                          isActive
                            ? 'text-gray-900 dark:text-gray-100'
                            : 'text-gray-500 dark:text-gray-400'
                        }`}
                      >
                        {step.label}
                      </p>
                    </div>
                  </div>

                  {index < steps.length - 1 && (
                    <div
                      className={`flex-1 h-0.5 mx-4 ${
                        index < currentStepIndex
                          ? 'bg-green-500'
                          : 'bg-gray-200 dark:bg-gray-700'
                      }`}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Step Content */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 p-8">
          {currentStep === 'upload' && (
            <div>
              <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-6">
                Upload CSV File
              </h2>
              <CSVUploadZone
                onFileSelected={handleFileSelected}
                isUploading={isUploading}
                error={uploadError}
              />
            </div>
          )}

          {currentStep === 'mapping' && session && (
            <ColumnMappingInterface
              csvColumns={session.csvColumns}
              previewRows={session.previewRows}
              onMappingsConfigured={handleMappingsConfigured}
              onBack={handleBackToUpload}
            />
          )}

          {currentStep === 'validation' && session && (
            <ValidationResults
              sessionId={session.sessionId}
              validationResult={validationResult}
              isValidating={isValidating}
              onStartValidation={handleStartValidation}
              onDownloadErrorReport={handleDownloadErrorReport}
              onProceedToImport={handleProceedToImport}
              onBack={handleBackToMapping}
            />
          )}

          {currentStep === 'options' && session && validationResult && (
            <ImportOptionsPanel
              onOptionsConfigured={handleOptionsConfigured}
              onBack={handleBackToValidation}
              validRowCount={validationResult.valid_count}
              duplicateCount={validationResult.duplicate_count}
            />
          )}

          {currentStep === 'execution' && session && importOptions && (
            <ImportExecution
              sessionId={session.sessionId}
              filePath={session.filePath || ''}
              mappings={mappings}
              importOptions={importOptions}
              onImportComplete={handleImportComplete}
              onBack={handleBackToOptions}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default ImportContacts;
