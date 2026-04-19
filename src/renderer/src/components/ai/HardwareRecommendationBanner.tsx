// SPDX-License-Identifier: EUPL-1.2
/**
 * HardwareRecommendationBanner Component
 *
 * Non-blocking banner shown when hardware assessment recommends Ollama
 * for better AI performance. Follows LM Studio's proven amber-badge pattern.
 */

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { ExternalLink } from 'lucide-react';
import { useHardwareRecommendation } from '../../hooks/ai/useHardwareRecommendation';
import { cn } from '../../lib/utils';

export interface HardwareRecommendationBannerProps {
  className?: string;
}

// Stable ids for aria-controls wiring (component may mount multiple times).
let bannerInstanceCounter = 0;

export const HardwareRecommendationBanner: React.FC<
  HardwareRecommendationBannerProps
> = ({ className }) => {
  const { t } = useTranslation();
  const { showRecommendation, dismiss } = useHardwareRecommendation();
  const [expanded, setExpanded] = React.useState(false);
  // Gate aria-live so screen readers only announce on the FIRST reveal,
  // not on every remount/navigation.
  const hasAnnouncedRef = React.useRef(false);
  const detailsIdRef = React.useRef<string>(
    `hardware-recommendation-details-${++bannerInstanceCounter}`
  );

  const wasShown = hasAnnouncedRef.current;
  if (showRecommendation && !wasShown) {
    hasAnnouncedRef.current = true;
  }

  if (!showRecommendation) {
    return null;
  }

  const handleDownloadOllama = () => {
    // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
    void window.kg
      .invoke('system:openExternal', {
        url: 'https://ollama.com/download',
      })
      .catch((err: unknown) => {
        // eslint-disable-next-line no-console
        console.warn('[HardwareRecommendationBanner] openExternal failed', err);
      });
  };

  return (
    <div
      className={cn(
        'flex flex-col gap-2 px-4 py-3 rounded-md',
        'bg-warning-100 dark:bg-warning-800/30 text-warning-800 dark:text-warning-400',
        'border border-warning-200 dark:border-warning-800',
        className
      )}
      role="status"
      aria-live={wasShown ? 'off' : 'polite'}
      data-testid="hardware-recommendation-banner"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <svg
            className="h-5 w-5 flex-shrink-0"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
            />
          </svg>
          <span className="text-sm font-medium">
            {t('hardware.ollamaRecommendedTitle')}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
            aria-controls={detailsIdRef.current}
            className="text-xs underline hover:no-underline px-2 py-1 rounded transition-colors"
            data-testid="hardware-recommendation-learn-more"
          >
            {expanded ? t('hardware.showLess') : t('hardware.learnMore')}
          </button>
          <button
            type="button"
            onClick={() => {
              // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
              void window.kg
                .invoke('system:openExternal', {
                  url: 'https://www.canirun.ai/model/gemma3-1b',
                })
                .catch(() => {});
            }}
            className="flex items-center gap-1 text-xs underline hover:no-underline px-2 py-1 rounded transition-colors"
            title={t('hardware.canirunTooltip')}
            aria-label={t('hardware.canirunTooltip') + ' (opens in browser)'}
            data-testid="hardware-recommendation-canirun"
          >
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
            {t('hardware.canirunLink')}
          </button>
          <button
            type="button"
            onClick={handleDownloadOllama}
            className="px-3 py-1 text-xs font-medium rounded-md bg-warning-600 text-white hover:bg-warning-700 transition-colors"
            data-testid="hardware-recommendation-download"
          >
            {t('hardware.downloadOllama')}
          </button>
          <button
            type="button"
            onClick={dismiss}
            className="p-1 rounded-md hover:bg-warning-200 dark:hover:bg-warning-800 transition-colors"
            aria-label={t('hardware.dismissRecommendation')}
            data-testid="hardware-recommendation-dismiss"
          >
            <svg
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>
      </div>

      {expanded && (
        <div
          id={detailsIdRef.current}
          className="text-xs text-warning-600 dark:text-warning-400 pl-8"
          data-testid="hardware-recommendation-details"
        >
          <p>{t('hardware.ollamaExplanation')}</p>
        </div>
      )}
    </div>
  );
};

export default HardwareRecommendationBanner;
