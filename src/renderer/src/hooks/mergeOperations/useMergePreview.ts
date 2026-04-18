// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { logger } from '../../utils/logger';
import { mergeDirectClient } from '../../ipc/clients';
import { extractErrorMessage, handleApiResponse } from './utils';
import type {
  MergePreview,
  ValidationResult,
  PreviewMergeParams,
  ValidateMergeParams,
} from './types';

export interface UseMergePreviewReturn {
  mergePreview: MergePreview | null;
  validationResult: ValidationResult | null;
  isLoading: boolean;
  error: string | null;
  previewMerge: (params: PreviewMergeParams) => Promise<MergePreview | null>;
  validateMerge: (
    params: ValidateMergeParams
  ) => Promise<ValidationResult | null>;
  clearPreview: () => void;
  clearError: () => void;
}

export const useMergePreview = (): UseMergePreviewReturn => {
  const [mergePreview, setMergePreview] = useState<MergePreview | null>(null);
  const [validationResult, setValidationResult] =
    useState<ValidationResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewMerge = useCallback(
    async (params: PreviewMergeParams): Promise<MergePreview | null> => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await mergeDirectClient.preview({
          primaryEntityId: params.primaryEntityId,
          duplicateEntityIds: params.duplicateEntityIds,
          fieldSelections: params.fieldSelections,
        });

        const { data, error: responseError } = handleApiResponse<MergePreview>(
          response as any,
          'Failed to generate merge preview'
        );

        if (data) {
          setMergePreview(data);
          logger.info('Merge preview generated:', {
            primaryEntityId: params.primaryEntityId,
            duplicateCount: params.duplicateEntityIds.length,
            fieldComparisons: data.field_comparisons?.length || 0,
          });
          return data;
        }

        setError(responseError);
        logger.error('Failed to generate merge preview:', {
          error: responseError,
        });
        return null;
      } catch (err) {
        const errorMsg = extractErrorMessage(err);
        setError(errorMsg);
        logger.error('Error generating merge preview:', { error: err });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const validateMerge = useCallback(
    async (params: ValidateMergeParams): Promise<ValidationResult | null> => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await mergeDirectClient.validate({
          primaryEntityId: params.primaryEntityId,
          duplicateEntityIds: params.duplicateEntityIds,
          fieldSelections: params.fieldSelections,
        });

        const { data, error: responseError } =
          handleApiResponse<ValidationResult>(
            response as any,
            'Failed to validate merge'
          );

        if (data) {
          setValidationResult(data);
          logger.info('Merge validation complete:', {
            isValid: data.is_valid,
            errors: data.errors?.length || 0,
            warnings: data.warnings?.length || 0,
          });
          return data;
        }

        setError(responseError);
        logger.error('Failed to validate merge:', { error: responseError });
        return null;
      } catch (err) {
        const errorMsg = extractErrorMessage(err);
        setError(errorMsg);
        logger.error('Error validating merge:', { error: err });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const clearPreview = useCallback(() => {
    setMergePreview(null);
    setValidationResult(null);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    mergePreview,
    validationResult,
    isLoading,
    error,
    previewMerge,
    validateMerge,
    clearPreview,
    clearError,
  };
};
