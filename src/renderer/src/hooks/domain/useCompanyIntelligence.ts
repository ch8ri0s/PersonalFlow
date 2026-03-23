// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback } from 'react';
import { logger } from '../../utils/logger';
import type { DuplicateGroup } from '../../../../contracts/dedup/duplicate-detection.contract';

interface Company {
  id: string;
  name: string;
  domain?: string;
  ceo?: string;
  revenue?: string;
  country?: string;
  stockSymbol?: string;
  industry?: string;
  sector?: string;
  employees?: number;
  founded?: number;
  description?: string;
  lastUpdated?: string;
  confidence?: number;
  sources?: string[];
}

interface CompanyAnalysis {
  company: Company;
  category: string;
  description?: string;
  marketCap?: string;
  competitors?: string[];
  recentNews?: string[];
  financialHealth?: 'strong' | 'moderate' | 'weak';
  growthTrend?: 'growing' | 'stable' | 'declining';
}

export const useCompanyIntelligence = () => {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [analyses] = useState<CompanyAnalysis[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateGroup[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);

  // Helper to extract companies from response
  const extractCompaniesData = (response: any): any[] => {
    if (!response?.data) return [];

    if (Array.isArray(response.data)) {
      return response.data;
    }
    if (Array.isArray(response.data.entities)) {
      return response.data.entities;
    }
    if (Array.isArray(response.data.data)) {
      return response.data.data;
    }

    logger.info('Unexpected data structure:', response.data);
    return [];
  };

  const loadCompanies = useCallback(async () => {
    try {
      setIsLoading(true);

      if (!window.kg) {
        throw new Error(
          'Window API not available - app may not be running in Electron context'
        );
      }

      const response = await window.kg.entity.getByType({
        type: 'Company',
      });

      logger.info('Companies response:', response);

      if (response?.success) {
        const companiesData = extractCompaniesData(response);
        logger.info('Setting companies data:', companiesData);
        setCompanies(companiesData);
      } else {
        logger.error('Failed to load companies:', { response });
        setCompanies([]);
      }
    } catch (error) {
      logger.error('Error loading companies:', { error });
      setCompanies([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const [isDuplicateLoading, setIsDuplicateLoading] = useState(false);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);

  const loadDuplicates = useCallback(async () => {
    try {
      if (!window.kg) {
        throw new Error(
          'Window API not available - app may not be running in Electron context'
        );
      }

      setIsDuplicateLoading(true);
      setDuplicateError(null);

      // Fetch existing company duplicate groups from the database
      const response = await window.kg.duplicate.getGroups({
        filters: {
          entity_type: 'Company',
          status: 'pending',
        },
        pagination: { limit: 50, offset: 0 },
        include_members: true,
      });

      if (response.success && response.data) {
        setDuplicates(response.data.groups || []);
      } else {
        setDuplicates([]);
      }
    } catch (error) {
      logger.error('Error loading company duplicates:', { error });
      setDuplicateError(
        error instanceof Error ? error.message : 'Failed to load duplicates'
      );
      setDuplicates([]);
    } finally {
      setIsDuplicateLoading(false);
    }
  }, []);

  const monitorJobProgress = useCallback(
    async (jobId: string): Promise<void> => {
      return new Promise((resolve, reject) => {
        const progressHandler = async (progress: any) => {
          logger.info('Job progress update:', progress);

          if (progress.jobId === jobId) {
            setAnalysisProgress(Math.min(95, progress.percentage || 0));

            if (progress.status === 'completed') {
              setAnalysisProgress(95);
              // Reload data to show results
              await loadCompanies();
              await loadDuplicates();
              setAnalysisProgress(100);
              cleanup();
              resolve();
            } else if (progress.status === 'failed') {
              logger.error('Enrichment job failed:', progress.errors);
              cleanup();
              reject(
                new Error(
                  `Job failed: ${progress.errors?.join(', ') || 'Unknown error'}`
                )
              );
            }
          }
        };

        // Listen for progress updates
        const progressCleanup = window.kg?.on?.(
          'company-intelligence-progress',
          progressHandler
        );

        // Clean up listener when monitoring completes
        const cleanup = () => {
          if (progressCleanup && typeof progressCleanup === 'function') {
            progressCleanup();
          }
        };

        // Poll for status updates as backup
        const pollInterval = setInterval(async () => {
          try {
            const statusResponse = await window.kg.invoke(
              'company:getJobProgress',
              { jobId }
            );
            if (statusResponse.success) {
              await progressHandler(statusResponse.data);

              if (
                statusResponse.data.status === 'completed' ||
                statusResponse.data.status === 'failed'
              ) {
                clearInterval(pollInterval);
                cleanup();
              }
            }
          } catch (error) {
            logger.warn('Failed to poll job status:', { error: String(error) });
          }
        }, 2000);

        // Timeout after 5 minutes
        setTimeout(() => {
          clearInterval(pollInterval);
          cleanup();
          reject(new Error('Job monitoring timeout'));
        }, 300000);
      });
    },
    [loadCompanies, loadDuplicates]
  );

  const updateCompanies = useCallback(async () => {
    try {
      setIsAnalyzing(true);
      setAnalysisProgress(10);

      // Step 1: Get all companies for bulk processing
      logger.info('🏢 Starting comprehensive company intelligence refresh...');
      const companiesResponse = await window.kg.entity.getByType({
        type: 'Company',
      });

      if (!companiesResponse.success || !companiesResponse.data) {
        throw new Error('Failed to load companies for processing');
      }

      const companyIds = Array.isArray(companiesResponse.data)
        ? companiesResponse.data.map((c: any) => c.id).filter(Boolean)
        : [];

      if (companyIds.length === 0) {
        logger.info('No companies found for enrichment');
        setAnalysisProgress(100);
        return;
      }

      // Step 2: Enqueue bulk enrichment job
      logger.info('🚀 Enqueuing bulk enrichment job...', {
        companyCount: companyIds.length,
      });
      const jobResponse = await window.kg.invoke(
        'company:enqueueBulkEnrichment',
        {
          companyIds,
          options: {
            priority: 3,
            batchSize: 5,
            includeDeduplication: true,
            callbackChannel: 'company-intelligence-progress',
          },
        }
      );

      if (!jobResponse.success) {
        throw new Error(
          jobResponse.error || 'Failed to enqueue enrichment job'
        );
      }

      const jobId = jobResponse.data;
      logger.info('✅ Enrichment job enqueued:', { jobId });

      // Step 3: Monitor job progress
      await monitorJobProgress(jobId);

      logger.info('🎉 Company intelligence refresh completed successfully');
    } catch (error) {
      logger.error('💥 Error refreshing company intelligence:', { error });
      // Try to reload data anyway
      try {
        await loadCompanies();
        await loadDuplicates();
      } catch (reloadError) {
        logger.error('Failed to reload data after error:', {
          error: reloadError,
        });
      }
    } finally {
      setIsAnalyzing(false);
      setAnalysisProgress(0);
    }
  }, [loadCompanies, loadDuplicates, monitorJobProgress]);

  const analyzeSpecificCompany = useCallback(
    async (company: Company) => {
      try {
        // Use new enhancement service
        const response = await window.kg.invoke(
          'company:enhanceWithAI',
          company.id
        );

        if (response.success) {
          logger.info('Company enhanced:', response.data);
          // Reload companies to get updated data
          await loadCompanies();
        }
      } catch (error) {
        logger.error('Error analyzing specific company:', { error });
      }
    },
    [loadCompanies]
  );

  const triggerDeduplicationScan = useCallback(async () => {
    try {
      setIsAnalyzing(true);
      setAnalysisProgress(5);

      logger.info('🔍 Starting deduplication scan...');
      const jobResponse = await window.kg.invoke(
        'company:enqueueDeduplicationScan',
        {
          options: {
            priority: 4,
            confidenceThreshold: 0.8,
            callbackChannel: 'company-intelligence-progress',
          },
        }
      );

      if (!jobResponse.success) {
        throw new Error(
          jobResponse.error || 'Failed to enqueue deduplication scan'
        );
      }

      const jobId = jobResponse.data;
      logger.info('✅ Deduplication scan enqueued:', { jobId });

      await monitorJobProgress(jobId);
      logger.info('🎉 Deduplication scan completed');
    } catch (error) {
      logger.error('💥 Error running deduplication scan:', { error });
    } finally {
      setIsAnalyzing(false);
      setAnalysisProgress(0);
    }
  }, [monitorJobProgress]);

  const extractCompaniesFromContacts = useCallback(async () => {
    try {
      setIsAnalyzing(true);
      setAnalysisProgress(5);

      // Get all contact IDs
      logger.info('📧 Starting company extraction from contacts...');
      const contactsResponse = await window.kg.entity.getByType({
        type: 'Contact',
      });

      if (!contactsResponse.success || !contactsResponse.data) {
        throw new Error('Failed to load contacts for extraction');
      }

      const contactIds = Array.isArray(contactsResponse.data)
        ? contactsResponse.data.map((c: any) => c.id).filter(Boolean)
        : [];

      if (contactIds.length === 0) {
        logger.info('No contacts found for company extraction');
        setAnalysisProgress(100);
        return;
      }

      const jobResponse = await window.kg.invoke(
        'company:enqueueCompanyExtraction',
        {
          contactIds,
          options: {
            priority: 2,
            batchSize: 10,
            callbackChannel: 'company-intelligence-progress',
          },
        }
      );

      if (!jobResponse.success) {
        throw new Error(
          jobResponse.error || 'Failed to enqueue company extraction'
        );
      }

      const jobId = jobResponse.data;
      logger.info('✅ Company extraction enqueued:', { jobId });

      await monitorJobProgress(jobId);
      logger.info('🎉 Company extraction completed');
    } catch (error) {
      logger.error('💥 Error running company extraction:', { error });
    } finally {
      setIsAnalyzing(false);
      setAnalysisProgress(0);
    }
  }, [monitorJobProgress]);

  const scanForCompanyDuplicates = useCallback(async () => {
    try {
      if (!window.kg) {
        throw new Error('Window API not available');
      }

      setIsDuplicateLoading(true);
      setDuplicateError(null);

      const response = await window.kg.duplicate.findAll({
        entityType: 'Company',
      });

      if (response.success && response.data) {
        // After detection, refresh groups from DB to show all persisted groups
        const groupsResponse = await window.kg.duplicate.getGroups({
          filters: {
            entity_type: 'Company',
            status: 'pending',
          },
          pagination: { limit: 50, offset: 0 },
          include_members: true,
        });

        if (groupsResponse.success && groupsResponse.data) {
          setDuplicates(groupsResponse.data.groups || []);
        } else {
          setDuplicates(response.data.duplicate_groups || []);
        }
      } else {
        setDuplicateError(response.error || 'Failed to scan for duplicates');
      }
    } catch (error) {
      logger.error('Error scanning for company duplicates:', { error });
      setDuplicateError(
        error instanceof Error ? error.message : 'Failed to scan for duplicates'
      );
    } finally {
      setIsDuplicateLoading(false);
    }
  }, []);

  const markDuplicateReviewed = useCallback(
    async (groupId: string, decision: 'merge' | 'skip' | 'not_duplicate') => {
      try {
        if (!window.kg) {
          throw new Error('Window API not available');
        }

        const action = decision === 'merge' ? 'merge' : 'keep-separate';
        const response = await window.kg.duplicate.markReviewed(
          groupId,
          action
        );

        if (response.success) {
          setDuplicates((prev) => prev.filter((g) => g.id !== groupId));
        } else {
          setDuplicateError(
            response.error || 'Failed to mark group as reviewed'
          );
        }
      } catch (error) {
        logger.error('Error marking duplicate as reviewed:', { error });
        setDuplicateError(
          error instanceof Error ? error.message : 'Failed to update group'
        );
      }
    },
    []
  );

  const dismissDuplicate = useCallback(async (groupId: string) => {
    try {
      if (!window.kg) {
        throw new Error('Window API not available');
      }

      const response = await window.kg.duplicate.dismiss(groupId);

      if (response.success) {
        setDuplicates((prev) => prev.filter((g) => g.id !== groupId));
      } else {
        setDuplicateError(response.error || 'Failed to dismiss group');
      }
    } catch (error) {
      logger.error('Error dismissing duplicate group:', { error });
      setDuplicateError(
        error instanceof Error ? error.message : 'Failed to dismiss group'
      );
    }
  }, []);

  // Initialize data on mount
  useEffect(() => {
    // Debug: log available API methods
    if (window.kg) {
      logger.info('Knowledge Graph API available');
    } else {
      logger.warn(
        'Knowledge Graph API not available - may not be running in Electron context'
      );
    }

    loadCompanies();
    loadDuplicates().catch(() => {
      // Silently fail - duplicates feature may not be available
      logger.info('Duplicates feature not available');
    });
  }, [loadCompanies, loadDuplicates]);

  return {
    // State
    companies,
    analyses,
    duplicates,
    isLoading,
    isAnalyzing,
    analysisProgress,
    isDuplicateLoading,
    duplicateError,

    // Actions
    loadCompanies,
    loadDuplicates,
    updateCompanies,
    analyzeSpecificCompany,
    triggerDeduplicationScan,
    extractCompaniesFromContacts,
    scanForCompanyDuplicates,
    markDuplicateReviewed,
    dismissDuplicate,
  };
};
