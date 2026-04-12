// SPDX-License-Identifier: EUPL-1.2
import { useEffect } from 'react';
import { logger } from '../../../utils/logger';
import { linkedinEvents } from '../../../ipc/clients';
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

    const cleanups: Array<() => void> = [];

    cleanups.push(
      linkedinEvents.on('progress', (progress) => {
        logger.info('LinkedIn progress update:', progress);

        if (progress && enhancementInProgress) {
          onProgress({
            step: progress.currentStep || 'unknown',
            message:
              progress.message || `Processing ${progress.currentStep}...`,
            progress: progress.progress || 0,
            detail: progress.detail,
            timestamp: Date.now(),
          });
        }
      })
    );

    cleanups.push(
      linkedinEvents.on('debug', (info) => {
        logger.info('LinkedIn debug info:', info);
        onDebugInfo(info);
      })
    );

    cleanups.push(
      linkedinEvents.on('profileCandidates', (candidates) => {
        logger.info('Profile candidates received:', candidates);
        onProfileCandidates(candidates as unknown as ProfileCandidate[]);
      })
    );

    return () => {
      cleanups.forEach((cleanup) => cleanup());
    };
  }, [
    open,
    enhancementInProgress,
    onProgress,
    onDebugInfo,
    onProfileCandidates,
  ]);
}
