// SPDX-License-Identifier: EUPL-1.2
/**
 * Import Contacts Page
 *
 * One CSV file runs the CSV wizard; vCard files run `VCardImportFlow`.
 * Feature: 001-csv-bulk-import (T033-T036)
 * Story: 10.1 - Import Contacts from CSV; 90.1 - Import vCard files
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../hooks';
import { useToast } from '../hooks/app/useToast';
import {
  ArrowLeft,
  FileText,
  Settings,
  CheckCircle,
  Upload,
  Sliders,
  History,
} from 'lucide-react';
import { PageHeader } from '../components/molecules/PageHeader';
import { Button } from '../ui';
import { logger } from '../utils/logger';
import { ContactFileChooser } from '../components/BulkImport/ContactFileChooser';
import { VCardImportFlow } from '../components/BulkImport/VCardImportFlow';
import { ColumnMappingInterface } from '../components/BulkImport/ColumnMappingInterface';
import { ValidationResults } from '../components/BulkImport/ValidationResults';
import {
  ImportOptionsPanel,
  ImportOptions,
} from '../components/BulkImport/ImportOptionsPanel';
import { ImportExecution } from '../components/BulkImport/ImportExecution';
import { ImportHistory } from '../components/BulkImport/ImportHistory';
import { bulkImportClient } from '../ipc/clients';

type ImportStep =
  'upload' | 'mapping' | 'validation' | 'options' | 'execution' | 'complete';

interface ImportSession {
  sessionId: string;
  filename: string;
  totalRows: number;
  csvColumns: string[];
  previewRows: Array<Record<string, string>>;
  filePath?: string; // Store file path for later use
}

interface ColumnMapping {
  csvColumnName: string;
  mappedToField: string | null;
  confidence: number;
  sampleValues: string[];
}

interface ValidationError {
  rowNumber: number;
  fieldName: string;
  errorType: string;
  errorMessage: string;
}

interface ValidationResult {
  sessionId: string;
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  errors: ValidationError[];
  validatedAt: string;
}

interface ImportResult {
  sessionId: string;
  totalProcessed: number;
  successful: number;
  failed: number;
  skipped: number;
  errors: Array<{
    rowNumber: number;
    error: string;
  }>;
  completedAt: string;
}

const ImportContacts: React.FC = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const { t } = useTranslation();
  const [currentStep, setCurrentStep] = useState<ImportStep>('upload');
  const [session, setSession] = useState<ImportSession | null>(null);
  const [mappings, setMappings] = useState<ColumnMapping[]>([]);
  const [validationResult, setValidationResult] =
    useState<ValidationResult | null>(null);
  const [importOptions, setImportOptions] = useState<ImportOptions | null>(
    null
  );
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [vcardFiles, setVcardFiles] = useState<File[] | null>(null);

  const handleFileSelected = async (file: File) => {
    setIsUploading(true);
    setUploadError(null);

    try {
      // Read file content in renderer process (browser File API doesn't have .path)
      const fileContent = await file.text();

      // Call IPC handler to upload and parse CSV
      const result = await bulkImportClient['upload-csv']({
        fileContent,
        fileName: file.name,
        maxPreviewRows: 5,
      });

      if (!result.success) {
        throw new Error(result.error || 'Failed to upload CSV');
      }

      const data = result.data as any;
      // bulkImportClient transforms response keys to camelCase
      const parseResult = data.parseResult || data.parse_result;
      const previewRows = parseResult.previewRows || parseResult.preview_rows;
      const csvColumns =
        previewRows.length > 0 ? Object.keys(previewRows[0]) : [];

      // Set session data
      setSession({
        sessionId: data.sessionId || data.session_id,
        filename: parseResult.filename,
        totalRows: parseResult.totalRows ?? parseResult.total_rows,
        csvColumns,
        previewRows,
        filePath: file.name, // Store filename for display
      });

      // Move to mapping step
      setCurrentStep('mapping');
    } catch (error) {
      logger.error('CSV upload failed', error as Record<string, any>);
      setUploadError((error as Error).message);
      toast.error(
        t('bulkImport.uploadFailed', { message: (error as Error).message })
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleMappingsConfigured = async (
    configuredMappings: ColumnMapping[]
  ) => {
    // Save mappings to session
    setMappings(configuredMappings);
    clearValidation();

    // Save to backend
    try {
      const result = await bulkImportClient['configure-mapping']({
        sessionId: session?.sessionId ?? '',
        mappings: configuredMappings,
      });

      if (!result.success) {
        throw new Error(result.error || 'Failed to save mappings');
      }

      // Move to validation step
      setCurrentStep('validation');
    } catch (error) {
      logger.error(
        'Mapping configuration failed',
        error as Record<string, any>
      );
      toast.error(
        t('bulkImport.mappingFailed', { message: (error as Error).message })
      );
    }
  };

  // A validation result and import options belong to one file and one
  // mapping: drop them whenever either changes, so the next file is never
  // imported on the previous file's validation.
  const clearValidation = () => {
    setValidationResult(null);
    setImportOptions(null);
  };

  const handleBackToUpload = () => {
    setCurrentStep('upload');
    setSession(null);
    setMappings([]);
    clearValidation();
  };

  const handleBackToMapping = () => {
    setCurrentStep('mapping');
  };

  const handleStartValidation = async () => {
    if (!session) return;

    setIsValidating(true);

    try {
      // Let backend handle full CSV validation with mappings
      const result = await bulkImportClient.validate({
        sessionId: session.sessionId,
        mappings: mappings,
        checkDuplicates: true,
      });

      if (!result.success) {
        throw new Error(result.error || 'Validation failed');
      }

      setValidationResult(result.data as ValidationResult);
    } catch (error) {
      logger.error('Validation failed', error as Record<string, any>);
      toast.error(
        t('bulkImport.validationFailed', { message: (error as Error).message })
      );
    } finally {
      setIsValidating(false);
    }
  };

  const handleDownloadErrorReport = async () => {
    if (!validationResult) return;

    try {
      await bulkImportClient['generate-error-report']({
        validationResult: validationResult,
        outputPath: `validation-errors-${session?.sessionId}.csv`,
      });

      toast.success(t('bulkImport.errorReportDownloaded'));
    } catch (error) {
      logger.error(
        'Error report download failed',
        error as Record<string, any>
      );
      toast.error(
        t('bulkImport.errorReportFailed', {
          message: (error as Error).message,
        })
      );
    }
  };

  const handleProceedToImport = () => {
    setCurrentStep('options');
  };

  const handleOptionsConfigured = (options: ImportOptions) => {
    setImportOptions(options);
    setCurrentStep('execution');
  };

  const handleImportComplete = (_result: ImportResult) => {
    // Stay on the execution step: it shows the import summary, with
    // "View Contacts" and "Import Another File" to leave it.
  };

  const handleBackToValidation = () => {
    setCurrentStep('validation');
  };

  const handleBackToOptions = () => {
    setCurrentStep('options');
  };

  const steps = [
    { key: 'upload', label: t('bulkImport.stepUpload'), icon: Upload },
    { key: 'mapping', label: t('bulkImport.stepMapping'), icon: Settings },
    {
      key: 'validation',
      label: t('bulkImport.stepValidation'),
      icon: CheckCircle,
    },
    { key: 'options', label: t('bulkImport.stepConfigure'), icon: Sliders },
    { key: 'execution', label: t('bulkImport.stepImport'), icon: FileText },
  ];

  const currentStepIndex = steps.findIndex((s) => s.key === currentStep);

  // Show history view
  if (showHistory) {
    return <ImportHistory onClose={() => setShowHistory(false)} />;
  }

  return (
    <div
      className="container mx-auto px-4 pb-8"
      data-testid="page-import-contacts"
    >
      {/* Header */}
      <PageHeader
        title={t('bulkImport.pageTitle')}
        description={t('bulkImport.pageDescription')}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/contacts')}
              data-testid="page-import-contacts-back-button"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              {t('bulkImport.backToContacts')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowHistory(true)}
              data-testid="page-import-contacts-history-button"
            >
              <History className="w-4 h-4 mr-2" />
              {t('bulkImport.viewHistory')}
            </Button>
          </div>
        }
        data-testid="page-import-contacts-header"
      />

      {/* Progress Steps */}
      <div
        className="mt-6 space-y-6"
        data-testid="page-import-contacts-content"
      >
        {vcardFiles && (
          <div className="rounded-lg border bg-card p-8">
            <VCardImportFlow
              files={vcardFiles}
              onFilesChange={setVcardFiles}
              onExit={() => setVcardFiles(null)}
              onViewContacts={() => navigate('/contacts')}
            />
          </div>
        )}
        <div
          hidden={vcardFiles !== null}
          className="rounded-lg border bg-card p-6"
          data-testid="page-import-contacts-steps-container"
        >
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
                            ? 'bg-success-600 text-white'
                            : isActive
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-muted text-muted-foreground'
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
                          isActive ? 'text-foreground' : 'text-muted-foreground'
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
                          ? 'bg-success-600'
                          : 'bg-border'
                      }`}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Step Content */}
        <div
          className="rounded-lg border bg-card p-8"
          hidden={vcardFiles !== null}
        >
          {currentStep === 'upload' && (
            <div>
              <h2 className="text-lg font-semibold text-foreground mb-6">
                {t('bulkImport.chooseFilesTitle')}
              </h2>
              <ContactFileChooser
                onCsvSelected={handleFileSelected}
                onVCardsSelected={(files) => {
                  // A CSV upload error must not resurface after the vCard path.
                  setUploadError(null);
                  setVcardFiles(files);
                }}
                isUploading={isUploading}
                uploadError={uploadError}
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
              validRowCount={validationResult.validCount}
              duplicateCount={validationResult.duplicateCount}
            />
          )}

          {currentStep === 'execution' && session && importOptions && (
            <ImportExecution
              sessionId={session.sessionId}
              mappings={mappings}
              importOptions={importOptions}
              onImportComplete={handleImportComplete}
              onBack={handleBackToOptions}
              onViewContacts={() => navigate('/contacts')}
              onImportAnother={handleBackToUpload}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default ImportContacts;
