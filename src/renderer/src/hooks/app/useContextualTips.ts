// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback, useMemo } from 'react';

/**
 * Definition for a contextual tip shown after onboarding completion.
 */
export interface TipDefinition {
  id: string;
  messageKey: string;
  targetSelector: string;
  position: 'top' | 'bottom' | 'left' | 'right';
}

/**
 * All available contextual tips.
 */
export const CONTEXTUAL_TIPS: TipDefinition[] = [
  {
    id: 'cmdK',
    messageKey: 'onboarding.tips.cmdK',
    targetSelector: '[data-tip-target="cmdK"]',
    position: 'bottom',
  },
  {
    id: 'sidebar',
    messageKey: 'onboarding.tips.sidebar',
    targetSelector: '[data-tip-target="sidebar"]',
    position: 'right',
  },
  {
    id: 'createContact',
    messageKey: 'onboarding.tips.createContact',
    targetSelector: '[data-tip-target="createContact"]',
    position: 'bottom',
  },
  {
    id: 'networkGraph',
    messageKey: 'onboarding.tips.networkGraph',
    targetSelector: '[data-tip-target="networkGraph"]',
    position: 'right',
  },
];

const SETTINGS_KEY = 'app.dismissedTips';

/**
 * Hook for managing contextual tips after onboarding.
 *
 * Tips are stored as dismissed IDs in settings via window.kg.settings.
 * Active tips are those not yet dismissed.
 */
export function useContextualTips() {
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  // Load dismissed tips from settings on mount
  useEffect(() => {
    const loadDismissed = async () => {
      try {
        const result = await window.kg.settings.get(SETTINGS_KEY);
        if (result.success && result.data) {
          const parsed =
            typeof result.data === 'string'
              ? JSON.parse(result.data)
              : result.data;
          if (Array.isArray(parsed)) {
            setDismissedIds([...new Set(parsed)]);
          }
        }
      } catch {
        // If settings load fails, treat as no tips dismissed
      } finally {
        setLoading(false);
      }
    };

    loadDismissed();
  }, []);

  // Active tips — not yet dismissed
  const activeTips = useMemo(
    () => CONTEXTUAL_TIPS.filter((tip) => !dismissedIds.includes(tip.id)),
    [dismissedIds]
  );

  // Whether all tips have been dismissed
  const hasDismissedAll = useMemo(
    () => CONTEXTUAL_TIPS.every((tip) => dismissedIds.includes(tip.id)),
    [dismissedIds]
  );

  // Whether tips should be shown
  const shouldShowTips = !loading && !hasDismissedAll;

  // Dismiss a single tip (functional update to avoid race conditions)
  const dismissTip = useCallback(async (tipId: string) => {
    setDismissedIds((prev) => {
      if (prev.includes(tipId)) return prev;
      const updated = [...prev, tipId];
      // Persist asynchronously — fire-and-forget
      window.kg.settings
        .set(SETTINGS_KEY, JSON.stringify(updated))
        .catch(() => {
          // Silently fail — tip remains dismissed in memory
        });
      return updated;
    });
  }, []);

  return {
    activeTips,
    dismissTip,
    shouldShowTips,
    loading,
    hasDismissedAll,
  };
}
