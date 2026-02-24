// SPDX-License-Identifier: EUPL-1.2
import { useEffect } from 'react';
import { logger } from '../../../utils/logger';
import type { ProfileCandidate, ScrapingProgress } from './useLinkedInSearch';

interface UseLinkedInEventListenersProps {
  open: boolean;
  enhancementInProgress: boolean;
  onProgress: (progress: ScrapingProgress) => void;
  onDebugInfo: (info: any) => void;
  onProfileCandidates: (candidates: ProfileCandidate[]) => void;
}

export function useLinkedInEventListeners({
  open,
  enhancementInProgress,
  onProgress,
  onDebugInfo,
  onProfileCandidates,
}: UseLinkedInEventListenersProps) {
  useEffect(() => {
    if (!open) return;

    const handleProgress = (progress: any) => {
      logger.info('📈 LinkedIn progress update:', progress);

      if (progress && enhancementInProgress) {
        onProgress({
          step: progress.currentStep || 'unknown',
          message: progress.message || `Processing ${progress.currentStep}...`,
          progress: progress.progress || 0,
          detail: progress.detail,
          timestamp: Date.now(),
        });
      }
    };

    const handleDebugInfo = (info: any) => {
      logger.info('🐛 LinkedIn debug info:', info);
      onDebugInfo(info);
    };

    const handleProfileCandidates = (candidates: ProfileCandidate[]) => {
      logger.info('👥 Profile candidates received:', candidates);
      onProfileCandidates(candidates);
    };

    if (window.kg?.on) {
      window.kg.on('linkedin:progress', handleProgress);
      window.kg.on('linkedin:debug', handleDebugInfo);
      window.kg.on('linkedin:profileCandidates', handleProfileCandidates);
    }

    return () => {
      if (window.kg?.removeAllListeners) {
        window.kg.removeAllListeners('linkedin:progress');
        window.kg.removeAllListeners('linkedin:debug');
        window.kg.removeAllListeners('linkedin:profileCandidates');
      }
    };
  }, [
    open,
    enhancementInProgress,
    onProgress,
    onDebugInfo,
    onProfileCandidates,
  ]);
}
