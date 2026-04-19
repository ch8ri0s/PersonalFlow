// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { logger } from '../../../utils/logger';
import { linkedinClient } from '../../../ipc/clients';

export interface ProfileCandidate {
  name: string;
  profileUrl: string;
  headline?: string;
  company?: string;
  location?: string;
  profileImageUrl?: string;
  confidenceScore: number;
  matchReason: string;
}

export interface ScrapingProgress {
  step: string;
  message: string;
  progress: number;
  detail?: string;
  timestamp: number;
}

export interface ScrapingDebugInfo {
  url?: string;
  screenshot?: string;
  html?: string;
  cookies?: any[];
  networkRequests?: string[];
  errors?: string[];
}

export function useLinkedInSearch() {
  const [searchQuery, setSearchQuery] = useState('');
  const [profileCandidates, setProfileCandidates] = useState<
    ProfileCandidate[]
  >([]);
  const [selectedProfile, setSelectedProfile] =
    useState<ProfileCandidate | null>(null);
  const [searchInProgress, setSearchInProgress] = useState(false);
  const [scrapingProgress, setScrapingProgress] = useState<ScrapingProgress[]>(
    []
  );
  const [debugInfo, setDebugInfo] = useState<ScrapingDebugInfo>({});
  const [enhancementInProgress, setEnhancementInProgress] = useState(false);

  const performLinkedInSearch = useCallback(async () => {
    if (!searchQuery.trim()) return;

    setSearchInProgress(true);
    setScrapingProgress([]);
    setDebugInfo({});

    try {
      logger.info('🔍 Starting LinkedIn People Search with:', { searchQuery });

      setScrapingProgress([
        {
          step: 'search',
          message: 'Starting LinkedIn People Search with visible browser...',
          progress: 10,
          timestamp: Date.now(),
        },
      ]);

      const result = (await linkedinClient.searchWithManualSelection({
        query: searchQuery,
        options: {
          debug: true,
          visible: true,
          autoSelectProfile: false,
          confidenceThreshold: 0.9,
        },
      })) as unknown as {
        success: boolean;
        candidates?: ProfileCandidate[];
        error?: string;
        debugInfo?: ScrapingDebugInfo;
      };

      logger.info('📊 LinkedIn search result:', result);

      const candidates = result?.candidates ?? [];
      if (result?.success && candidates.length > 0) {
        setProfileCandidates(candidates);
        setScrapingProgress((prev) => [
          ...prev,
          {
            step: 'search_complete',
            message: `Found ${candidates.length} profile candidates`,
            progress: 50,
            timestamp: Date.now(),
          },
        ]);
      } else {
        throw new Error(
          (result as { message?: string } | undefined)?.message ||
            result?.error ||
            'No LinkedIn profiles found'
        );
      }
    } catch (error) {
      logger.error('❌ LinkedIn search error:', { error });
      setScrapingProgress((prev) => [
        ...prev,
        {
          step: 'error',
          message: `Search error: ${error instanceof Error ? error.message : String(error)}`,
          progress: 0,
          timestamp: Date.now(),
        },
      ]);

      setDebugInfo((prev) => ({
        ...prev,
        errors: [
          ...(prev.errors || []),
          error instanceof Error ? error.message : String(error),
        ],
      }));
    } finally {
      setSearchInProgress(false);
    }
  }, [searchQuery]);

  const confirmProfileSelection = useCallback(
    async (profile: ProfileCandidate) => {
      setSelectedProfile(profile);
      setEnhancementInProgress(true);

      try {
        logger.info('✅ Profile confirmed, starting scraping:', profile);

        setScrapingProgress((prev) => [
          ...prev,
          {
            step: 'scraping',
            message: `Scraping profile: ${profile.name}`,
            progress: 60,
            timestamp: Date.now(),
          },
        ]);

        await linkedinClient.profileSelected(
          profile as unknown as Record<string, unknown>
        );
      } catch (error) {
        logger.error('❌ Profile confirmation error:', { error });
        setScrapingProgress((prev) => [
          ...prev,
          {
            step: 'error',
            message: `Confirmation error: ${error instanceof Error ? error.message : String(error)}`,
            progress: 0,
            timestamp: Date.now(),
          },
        ]);
        setEnhancementInProgress(false);
      }
    },
    []
  );

  const handleManualReset = useCallback(() => {
    setEnhancementInProgress(false);
    setSearchInProgress(false);
    setProfileCandidates([]);
    setSelectedProfile(null);
    setScrapingProgress([]);
    setDebugInfo({});

    setScrapingProgress([
      {
        step: 'reset',
        message: 'Enhancement process manually reset by user',
        progress: 0,
        timestamp: Date.now(),
      },
    ]);
  }, []);

  const addProgress = useCallback((progress: ScrapingProgress) => {
    setScrapingProgress((prev) => [...prev, progress]);
  }, []);

  const updateDebugInfo = useCallback((info: Partial<ScrapingDebugInfo>) => {
    setDebugInfo((prev) => ({ ...prev, ...info }));
  }, []);

  return {
    searchQuery,
    setSearchQuery,
    profileCandidates,
    setProfileCandidates,
    selectedProfile,
    searchInProgress,
    scrapingProgress,
    debugInfo,
    enhancementInProgress,
    setEnhancementInProgress,
    performLinkedInSearch,
    confirmProfileSelection,
    handleManualReset,
    addProgress,
    updateDebugInfo,
  };
}
