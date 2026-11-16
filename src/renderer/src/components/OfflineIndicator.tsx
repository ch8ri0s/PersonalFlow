// SPDX-License-Identifier: EUPL-1.2
/**
 * OfflineIndicator
 * Subtle badge shown in the sidebar footer when the app is offline.
 *
 * Story 6-8: Offline Operation
 */

import React from 'react';
import { WifiOff } from 'lucide-react';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { useTranslation } from '../hooks/app/useTranslation';

interface OfflineIndicatorProps {
  /** Icon only (the sidebar rail); the text stays for assistive tech. */
  compact?: boolean;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  compact = false,
}) => {
  const { isOnline, isLoading } = useNetworkStatus();
  const { tOffline } = useTranslation();

  if (isLoading || isOnline) {
    return null;
  }

  return (
    <div
      data-testid="offline-indicator"
      data-compact={compact ? 'true' : undefined}
      className={`flex items-center gap-1.5 ${compact ? 'justify-center' : ''} px-2 py-1 text-xs text-warning-600 dark:text-warning-400 bg-warning-50 dark:bg-warning-800/30 rounded-md`}
      role="status"
      aria-live="polite"
    >
      <WifiOff size={14} aria-hidden="true" />
      <span className={compact ? 'sr-only' : undefined}>
        {tOffline('indicator')}
      </span>
    </div>
  );
};
