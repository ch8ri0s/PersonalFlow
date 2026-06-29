// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useEffect } from 'react';
import { logger } from '../../../utils/logger';
import { useToast } from '../../../hooks/app/useToast';
import { companyClient } from '../../../ipc/clients';
import type {
  ExtractedCompany,
  ExtractionSummary,
  ExtractionStepName,
} from './types';

interface UseCompanyExtractionParams {
  isOpen: boolean;
  onExtractionComplete?: () => void;
}

export interface UseCompanyExtractionResult {
  isExtracting: boolean;
  isCreating: boolean;
  extractedCompanies: ExtractedCompany[];
  selectedCompanies: Set<string>;
  extractionSummary: ExtractionSummary | null;
  currentStep: ExtractionStepName;
  handleExtractCompanies: () => Promise<void>;
  handleToggleCompany: (companyId: string) => void;
  handleSelectAll: () => void;
  handleDeselectAll: () => void;
  handleCreateSelected: () => Promise<void>;
}

export const useCompanyExtraction = ({
  isOpen,
  onExtractionComplete,
}: UseCompanyExtractionParams): UseCompanyExtractionResult => {
  const toast = useToast();
  const [isExtracting, setIsExtracting] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [extractedCompanies, setExtractedCompanies] = useState<
    ExtractedCompany[]
  >([]);
  const [selectedCompanies, setSelectedCompanies] = useState<Set<string>>(
    new Set()
  );
  const [extractionSummary, setExtractionSummary] =
    useState<ExtractionSummary | null>(null);
  const [currentStep, setCurrentStep] =
    useState<ExtractionStepName>('extraction');

  // Reset state when dialog opens
  useEffect(() => {
    if (isOpen) {
      setCurrentStep('extraction');
      setExtractedCompanies([]);
      setSelectedCompanies(new Set());
      setExtractionSummary(null);
      setIsExtracting(false);
      setIsCreating(false);
    }
  }, [isOpen]);

  const handleExtractCompanies = useCallback(async () => {
    try {
      setIsExtracting(true);
      logger.info('Starting company extraction for review...');

      const response = (await companyClient.extractCompaniesForReview()) as any;

      if (response.success) {
        const { extractedCompanies: companies, summary } = response.data;

        setExtractedCompanies(companies || []);
        setExtractionSummary(summary);

        // Pre-select all companies
        const allIds = new Set(
          companies?.map((c: ExtractedCompany) => c.id) || []
        ) as Set<string>;
        setSelectedCompanies(allIds);

        setCurrentStep('review');

        logger.info('Company extraction completed', {
          extractedCount: companies?.length || 0,
          summary,
        });

        if (companies?.length === 0) {
          toast.success('No new companies found to extract');
        } else {
          toast.success(
            `Found ${companies.length} new companies ready for review`
          );
        }
      } else {
        throw new Error(response.error || 'Failed to extract companies');
      }
    } catch (error) {
      logger.error('Company extraction failed:', error as any);
      toast.error(
        `Company extraction failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    } finally {
      setIsExtracting(false);
    }
  }, [toast]);

  const handleToggleCompany = useCallback((companyId: string) => {
    setSelectedCompanies((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(companyId)) {
        newSet.delete(companyId);
      } else {
        newSet.add(companyId);
      }
      return newSet;
    });
  }, []);

  const handleSelectAll = useCallback(() => {
    const allIds = new Set(extractedCompanies.map((c) => c.id));
    setSelectedCompanies(allIds);
  }, [extractedCompanies]);

  const handleDeselectAll = useCallback(() => {
    setSelectedCompanies(new Set());
  }, []);

  const handleCreateSelected = useCallback(async () => {
    if (selectedCompanies.size === 0) {
      toast.error('Please select at least one company to create');
      return;
    }

    try {
      setIsCreating(true);

      const companiesToCreate = extractedCompanies.filter((c) =>
        selectedCompanies.has(c.id)
      );

      logger.info('Creating selected companies...', {
        count: companiesToCreate.length,
      });

      const response = (await companyClient.batchCreateCompanies(
        companiesToCreate
      )) as any;

      if (response.success) {
        const { created, errors, createdCompanies } = response.data;

        setCurrentStep('complete');

        logger.info('Batch company creation completed', {
          created,
          errors: errors.length,
          createdCompanies: createdCompanies.length,
        });

        if (created > 0) {
          toast.success(`Successfully created ${created} companies`);
        }

        if (errors.length > 0) {
          toast.error(
            `${errors.length} companies failed to create. Check logs for details.`
          );
          logger.warn('Company creation errors:', errors);
        }

        // Call completion callback
        onExtractionComplete?.();
      } else {
        throw new Error(response.error || 'Failed to create companies');
      }
    } catch (error) {
      logger.error('Batch company creation failed:', error as any);
      toast.error(
        `Failed to create companies: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    } finally {
      setIsCreating(false);
    }
  }, [selectedCompanies, extractedCompanies, onExtractionComplete, toast]);

  return {
    isExtracting,
    isCreating,
    extractedCompanies,
    selectedCompanies,
    extractionSummary,
    currentStep,
    handleExtractCompanies,
    handleToggleCompany,
    handleSelectAll,
    handleDeselectAll,
    handleCreateSelected,
  };
};
