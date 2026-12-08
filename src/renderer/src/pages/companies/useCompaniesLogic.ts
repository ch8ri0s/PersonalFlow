// SPDX-License-Identifier: EUPL-1.2
/**
 * useCompaniesLogic - Business logic hook for Companies page
 * Manages company state, AI processing, and data operations
 *
 * Aligned with useContactsLogic pattern for consistency
 */

import { useState, useCallback } from 'react';
import { Company } from '../../types';
import { useCompanies } from '../../hooks';
import { analyticsService } from '../../services/AnalyticsService';
import { logger } from '../../utils/logger';
import { companyClient, entityDirectClient } from '../../ipc/clients';
import { useUIStore } from '../../stores/uiStore';
import { RateLimitedError } from '../../components/CompaniesTable/hooks/useCompaniesTableActions';

export interface OrphanScanResult {
  count: number;
  companies?: Array<{ id: string; name: string }>;
}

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

  // Orphan deletion
  orphanScan: OrphanScanResult | null;
  isScanning: boolean;
  isDeletingOrphans: boolean;
  scanForOrphans: () => Promise<void>;
  deleteOrphans: () => Promise<number>;
  clearOrphanScan: () => void;

  // Row / bulk delete
  /** Deletes one company; throws when the backend reports failure. */
  deleteCompany: (companyId: string) => Promise<void>;
  /** Drops cached pages; call before `refetch` after a delete run. */
  clearCache: () => void;

  // Handlers
  handleAIRefresh: () => Promise<void>;
  refetch: () => void;
}

/** Deletes one company; throws when the backend reports failure. */
async function deleteCompany(companyId: string): Promise<void> {
  const result = await entityDirectClient.delete({ id: companyId });
  if (!result.success) {
    const message = result.error || 'Failed to delete company';
    if (result.code === 'RATE_LIMITED') {
      const { retryAfter } = result as { retryAfter?: number };
      throw new RateLimitedError(message, retryAfter ?? 60);
    }
    throw new Error(message);
  }
}

export function useCompaniesLogic(): UseCompaniesLogicReturn {
  // Server-side pagination state from Zustand store (persists across route changes)
  const pagination = useUIStore((state) => state.paginationState.companies);
  const setPaginationFor = useUIStore((state) => state.setPaginationFor);
  const setPagination = useCallback(
    (newState: { pageIndex: number; pageSize: number }) => {
      setPaginationFor('companies', {
        ...newState,
        sort: pagination.sort,
      });
    },
    [setPaginationFor, pagination.sort]
  );

  const {
    data: rawCompanies,
    loading,
    error,
    refetch,
    clearCache,
    meta,
  } = useCompanies(undefined, undefined, {
    limit: pagination.pageSize,
    offset: pagination.pageIndex * pagination.pageSize,
    sort: pagination.sort ? [pagination.sort] : undefined,
  });
  const companies = rawCompanies ?? [];
  const totalCompanies = meta?.total ?? companies.length;

  // AI processing state
  const [isProcessingAI, setIsProcessingAI] = useState(false);

  // Orphan deletion state
  const [orphanScan, setOrphanScan] = useState<OrphanScanResult | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isDeletingOrphans, setIsDeletingOrphans] = useState(false);

  const scanForOrphans = useCallback(async () => {
    try {
      setIsScanning(true);
      const result = await companyClient.deleteOrphans({
        dryRun: true,
      });
      if (result.success) {
        const data = result.data as any;
        setOrphanScan({
          count: data.count,
          companies: data.companies,
        });
      } else {
        logger.error('Failed to scan for orphans', { error: result.error });
        setOrphanScan({ count: 0 });
      }
    } catch (err) {
      logger.error('Error scanning for orphans', { error: err });
      setOrphanScan({ count: 0 });
    } finally {
      setIsScanning(false);
    }
  }, []);

  const deleteOrphans = useCallback(async (): Promise<number> => {
    try {
      setIsDeletingOrphans(true);
      const result = await companyClient.deleteOrphans({
        dryRun: false,
      });
      if (result.success) {
        const data = result.data as any;
        const deleted = data?.deleted ?? 0;
        setOrphanScan(null);
        clearCache();
        await refetch();
        return deleted;
      }
      return 0;
    } catch (err) {
      logger.error('Error deleting orphans', { error: err });
      return 0;
    } finally {
      setIsDeletingOrphans(false);
    }
  }, [clearCache, refetch]);

  const clearOrphanScan = useCallback(() => {
    setOrphanScan(null);
  }, []);

  const handleAIRefresh = useCallback(async () => {
    try {
      setIsProcessingAI(true);

      // Track analytics for AI processing
      analyticsService.trackEvent('feature_used', {
        feature: 'ai_company_processing',
      });
      analyticsService.trackEvent('company_ai_processing_started', {
        source: 'companies_overview',
        processingType: 'extract_from_contacts',
      });

      logger.debug('Starting AI company processing from contacts');

      // Use unified data service for company processing
      const result = await companyClient.processAllContacts();

      if (result.success) {
        const data = result.data as any;
        logger.debug('AI Processing completed', {
          processed: data.processed,
          companiesCreated: data.companiesCreated,
          employmentsCreated: data.employmentsCreated,
        });

        // Track completion analytics
        analyticsService.trackEvent('company_ai_processing_completed', {
          source: 'companies_overview',
          processed: data.processed,
          companiesCreated: data.companiesCreated,
          employmentsCreated: data.employmentsCreated,
          success: true,
        });

        // Refresh data using unified hook
        await refetch();

        // Log success message
        if (data.companiesCreated > 0 || data.employmentsCreated > 0) {
          logger.debug('AI processing results', {
            message: `AI processed ${data.processed} contacts, created ${data.companiesCreated} companies and ${data.employmentsCreated} employment records`,
          });
        }
      } else {
        throw new Error(result.error || 'AI processing failed');
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      logger.error('AI company processing error:', err as Error);

      // Track error analytics
      analyticsService.trackEvent('company_ai_processing_failed', {
        source: 'companies_overview',
        error: errorMessage,
        success: false,
      });
    } finally {
      setIsProcessingAI(false);
    }
  }, [refetch]);

  return {
    companies,
    loading,
    error,
    isProcessingAI,
    totalCompanies,
    pagination,
    setPagination,
    orphanScan,
    isScanning,
    isDeletingOrphans,
    scanForOrphans,
    deleteOrphans,
    clearOrphanScan,
    deleteCompany,
    clearCache,
    handleAIRefresh,
    refetch,
  };
}
