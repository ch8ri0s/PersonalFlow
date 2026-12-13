// SPDX-License-Identifier: EUPL-1.2
/**
 * The CSV wizard's validation step: `bulk-import:validate` and, side by
 * side, the check against existing contacts (`bulk-import:detect-duplicates`,
 * DW-1132) that feeds the options step's row preview. Both read the
 * session's rows in main; nothing is written to contacts.
 */
import { useRef, useState } from 'react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { useToast } from '../../../hooks/app/useToast';
import { logger } from '../../../utils/logger';
import { bulkImportClient } from '../../../ipc/clients';
import type { CsvDuplicatePreview } from '../../../ipc/operations/miscOperations';
import type { CsvColumnMapping, CsvValidationResult } from './csvImportTypes';

const messageOf = (error: unknown): string => (error as Error).message;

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

/**
 * DW-1132: which mapped rows match existing contacts, found by the matcher
 * the import itself runs. Read-only; throws on failure or on an answer
 * without rows.
 */
async function detectDuplicates(
  sessionId: string,
  mappings: CsvColumnMapping[]
): Promise<CsvDuplicatePreview> {
  const result = await bulkImportClient['detect-duplicates']({
    sessionId,
    mappings,
  });
  if (!result.success || !Array.isArray(result.data?.rows)) {
    throw new Error(result.error || 'Duplicate check failed');
  }
  return result.data;
}

export function useCsvValidationStep() {
  const toast = useToast();
  const { t } = useTranslation();
  const [validationResult, setValidationResult] =
    useState<CsvValidationResult | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [duplicatePreview, setDuplicatePreview] =
    useState<CsvDuplicatePreview | null>(null);
  const [duplicateCheckFailed, setDuplicateCheckFailed] = useState(false);
  // DW-1132 review: each run (and each clear) takes a new number; an answer
  // whose run is no longer the latest is dropped, so a late answer for a
  // cancelled file or an earlier run never lands on the current step.
  const latestRun = useRef(0);

  const run = async (sessionId: string, mappings: CsvColumnMapping[]) => {
    const thisRun = ++latestRun.current;
    setValidationResult(null);
    setDuplicatePreview(null);
    setDuplicateCheckFailed(false);
    setIsValidating(true);
    // A failed duplicate check does not block the import (execute still
    // runs its own duplicate check before each create); the preview says it
    // could not check.
    const [validation, duplicates] = await Promise.allSettled([
      validateCsv(sessionId, mappings),
      detectDuplicates(sessionId, mappings),
    ]);
    if (thisRun !== latestRun.current) return;
    if (duplicates.status === 'fulfilled') {
      setDuplicatePreview(duplicates.value);
      setDuplicateCheckFailed(false);
    } else {
      logger.error('Duplicate check failed', {
        error: messageOf(duplicates.reason),
      });
      setDuplicatePreview(null);
      setDuplicateCheckFailed(true);
    }
    if (validation.status === 'fulfilled') {
      setValidationResult(validation.value);
    } else {
      logger.error('Validation failed', {
        error: messageOf(validation.reason),
      });
      toast.error(
        t('bulkImport.validationFailed', {
          message: messageOf(validation.reason),
        })
      );
    }
    setIsValidating(false);
  };

  /** Drop the results: they belong to one file and one mapping. */
  const clear = () => {
    latestRun.current += 1;
    setIsValidating(false);
    setValidationResult(null);
    setDuplicatePreview(null);
    setDuplicateCheckFailed(false);
  };

  return {
    validationResult,
    duplicatePreview,
    duplicateCheckFailed,
    isValidating,
    run,
    clear,
  };
}
