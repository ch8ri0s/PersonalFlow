// SPDX-License-Identifier: EUPL-1.2
/**
 * useCompaniesLogic - Business logic hook for Companies page
 * Manages company state, AI processing, and data operations
 *
 * Aligned with useContactsLogic pattern for consistency
 */

import { useState, useCallback } from 'react';
import { Company } from '../../types';
import { useCompanies, useAnalytics } from '../../hooks';
import { logger } from '../../utils/logger';

export interface UseCompaniesLogicReturn {
  // Data
  companies: Company[];
  loading: boolean;
  error: string | null;
  isProcessingAI: boolean;

  // Server-side pagination
  totalCompanies: number;
  pagination: { pageIndex: number; pageSize: number };
  setPagination: (pagination: { pageIndex: number; pageSize: number }) => void;

  // Handlers
  handleAIRefresh: () => Promise<void>;
  refetch: () => void;
}

export function useCompaniesLogic(): UseCompaniesLogicReturn {
  // Server-side pagination state
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 20 });

  const {
    data: rawCompanies,
    loading,
    error,
    refetch,
    meta,
  } = useCompanies(undefined, undefined, {
    limit: pagination.pageSize,
    offset: pagination.pageIndex * pagination.pageSize,
  });
  const companies = rawCompanies ?? [];
  const totalCompanies = meta?.total ?? companies.length;
  const { trackFeatureUsage } = useAnalytics();

  // AI processing state
  const [isProcessingAI, setIsProcessingAI] = useState(false);

  const handleAIRefresh = useCallback(async () => {
    try {
      setIsProcessingAI(true);

      // Track analytics for AI processing
      trackFeatureUsage('ai_company_processing');
      window.kg?.invoke('analytics:track', {
        event: 'company_ai_processing_started',
        properties: {
          source: 'companies_overview',
          processingType: 'extract_from_contacts',
        },
      });

      logger.debug('Starting AI company processing from contacts');

      // Use unified data service for company processing
      const result = await window.kg.invoke('company:processAllContacts');

      if (result.success) {
        logger.debug('AI Processing completed', {
          processed: result.data.processed,
          companiesCreated: result.data.companiesCreated,
          employmentsCreated: result.data.employmentsCreated,
        });

        // Track completion analytics
        window.kg?.invoke('analytics:track', {
          event: 'company_ai_processing_completed',
          properties: {
            source: 'companies_overview',
            processed: result.data.processed,
            companiesCreated: result.data.companiesCreated,
            employmentsCreated: result.data.employmentsCreated,
            success: true,
          },
        });

        // Refresh data using unified hook
        await refetch();

        // Log success message
        if (
          result.data.companiesCreated > 0 ||
          result.data.employmentsCreated > 0
        ) {
          logger.debug('AI processing results', {
            message: `AI processed ${result.data.processed} contacts, created ${result.data.companiesCreated} companies and ${result.data.employmentsCreated} employment records`,
          });
        }
      } else {
        throw new Error(result.error || 'AI processing failed');
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      logger.error('AI company processing error:', err as Error);

      // Track error analytics
      window.kg?.invoke('analytics:track', {
        event: 'company_ai_processing_failed',
        properties: {
          source: 'companies_overview',
          error: errorMessage,
          success: false,
        },
      });
    } finally {
      setIsProcessingAI(false);
    }
  }, [trackFeatureUsage, refetch]);

  return {
    companies,
    loading,
    error,
    isProcessingAI,
    totalCompanies,
    pagination,
    setPagination,
    handleAIRefresh,
    refetch,
  };
}
