// SPDX-License-Identifier: EUPL-1.2
/**
 * The CSV import wizard's state machine (upload → mapping → validation →
 * options → execution), lifted out of `/import-contacts` (Story 93.5) so the
 * page and the onboarding import dialog share it through `ContactImportFlow`.
 * Feature: 001-csv-bulk-import (T033-T036); Story 10.1.
 */
import { useState } from 'react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { useToast } from '../../../hooks/app/useToast';
import { logger } from '../../../utils/logger';
import { bulkImportClient } from '../../../ipc/clients';
import { requestErrorReport } from './requestErrorReport';
import type { ImportStep } from '../components/ImportStepsProgress';
import type { ImportOptions } from '../ImportOptionsPanel';

export interface CsvImportSession {
  sessionId: string;
  filename: string;
  /** Data rows in the uploaded file (the CSV progress denominator). */
  totalRows: number;
  csvColumns: string[];
  previewRows: Array<Record<string, string>>;
  filePath?: string;
}

export interface CsvColumnMapping {
  csvColumnName: string;
  mappedToField: string | null;
  confidence: number;
  sampleValues: string[];
}

interface CsvValidationError {
  rowNumber: number;
  fieldName: string;
  errorType: string;
  errorMessage: string;
}

export interface CsvValidationResult {
  sessionId: string;
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  errors: CsvValidationError[];
  validatedAt: string;
}

const messageOf = (error: unknown): string => (error as Error).message;

interface ParseResult {
  filename: string;
  totalRows?: number;
  total_rows?: number;
  previewRows?: Array<Record<string, string>>;
  preview_rows?: Array<Record<string, string>>;
}

interface UploadResponse {
  sessionId?: string;
  session_id?: string;
  parseResult?: ParseResult;
  parse_result?: ParseResult;
}

/** Uploads and parses one CSV file; throws on failure. */
async function uploadCsv(file: File): Promise<CsvImportSession> {
  // Read file content in renderer process (browser File API doesn't have .path)
  const fileContent = await file.text();
  const result = await bulkImportClient['upload-csv']({
    fileContent,
    fileName: file.name,
    maxPreviewRows: 5,
  });
  if (!result.success) {
    throw new Error(result.error || 'Failed to upload CSV');
  }
  // bulkImportClient transforms response keys to camelCase; the snake_case
  // fallbacks keep older test fixtures working.
  const data = result.data as UploadResponse;
  const parseResult = (data.parseResult || data.parse_result) as ParseResult;
  const previewRows = (parseResult.previewRows ||
    parseResult.preview_rows) as Array<Record<string, string>>;
  return {
    sessionId: (data.sessionId || data.session_id) as string,
    filename: parseResult.filename,
    totalRows: (parseResult.totalRows ?? parseResult.total_rows) as number,
    csvColumns: previewRows.length > 0 ? Object.keys(previewRows[0]) : [],
    previewRows,
    filePath: file.name, // Store filename for display
  };
}

/** Saves the column mappings on the session; throws on failure. */
async function saveMappings(
  sessionId: string,
  mappings: CsvColumnMapping[]
): Promise<void> {
  const result = await bulkImportClient['configure-mapping']({
    sessionId,
    mappings,
  });
  if (!result.success) {
    throw new Error(result.error || 'Failed to save mappings');
  }
}

/** Validates the whole file against the mappings; throws on failure. */
async function validateCsv(
  sessionId: string,
  mappings: CsvColumnMapping[]
): Promise<CsvValidationResult> {
  // Let backend handle full CSV validation with mappings
  const result = await bulkImportClient.validate({
    sessionId,
    mappings,
    checkDuplicates: true,
  });
  if (!result.success) {
    throw new Error(result.error || 'Validation failed');
  }
  return result.data as CsvValidationResult;
}

export function useCsvImportWizard() {
  const toast = useToast();
  const { t } = useTranslation();
  const [currentStep, setCurrentStep] = useState<ImportStep>('upload');
  const [session, setSession] = useState<CsvImportSession | null>(null);
  const [mappings, setMappings] = useState<CsvColumnMapping[]>([]);
  const [validationResult, setValidationResult] =
    useState<CsvValidationResult | null>(null);
  const [importOptions, setImportOptions] = useState<ImportOptions | null>(
    null
  );
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState(false);

  // A validation result and import options belong to one file and one
  // mapping: drop them whenever either changes, so the next file is never
  // imported on the previous file's validation.
  const clearValidation = () => {
    setValidationResult(null);
    setImportOptions(null);
  };

  const handleFileSelected = async (file: File) => {
    setIsUploading(true);
    setUploadError(null);
    try {
      setSession(await uploadCsv(file));
      setCurrentStep('mapping');
    } catch (error) {
      logger.error('CSV upload failed', { error: messageOf(error) });
      setUploadError(messageOf(error));
      toast.error(t('bulkImport.uploadFailed', { message: messageOf(error) }));
    } finally {
      setIsUploading(false);
    }
  };

  const handleMappingsConfigured = async (configured: CsvColumnMapping[]) => {
    setMappings(configured);
    clearValidation();
    try {
      await saveMappings(session?.sessionId ?? '', configured);
      setCurrentStep('validation');
    } catch (error) {
      logger.error('Mapping configuration failed', { error: messageOf(error) });
      toast.error(t('bulkImport.mappingFailed', { message: messageOf(error) }));
    }
  };

  const handleStartValidation = async () => {
    if (!session) return;
    setIsValidating(true);
    try {
      setValidationResult(await validateCsv(session.sessionId, mappings));
    } catch (error) {
      logger.error('Validation failed', { error: messageOf(error) });
      toast.error(
        t('bulkImport.validationFailed', { message: messageOf(error) })
      );
    } finally {
      setIsValidating(false);
    }
  };

  const handleDownloadErrorReport = async () => {
    if (!validationResult) return;
    try {
      if ((await requestErrorReport(validationResult)) === 'saved') {
        toast.success(t('bulkImport.errorReportDownloaded'));
      }
    } catch (error) {
      logger.error('Error report download failed', { error: messageOf(error) });
      toast.error(
        t('bulkImport.errorReportFailed', { message: messageOf(error) })
      );
    }
  };

  const handleBackToUpload = () => {
    setCurrentStep('upload');
    setSession(null);
    setMappings([]);
    clearValidation();
  };

  const handleOptionsConfigured = (options: ImportOptions) => {
    setImportOptions(options);
    setCurrentStep('execution');
  };

  return {
    currentStep,
    session,
    mappings,
    validationResult,
    importOptions,
    isUploading,
    uploadError,
    isValidating,
    /** A CSV upload error must not resurface after the vCard path. */
    clearUploadError: () => setUploadError(null),
    handleFileSelected,
    handleMappingsConfigured,
    handleStartValidation,
    handleDownloadErrorReport,
    handleBackToUpload,
    handleOptionsConfigured,
    goTo: setCurrentStep,
  };
}

export type CsvImportWizard = ReturnType<typeof useCsvImportWizard>;
