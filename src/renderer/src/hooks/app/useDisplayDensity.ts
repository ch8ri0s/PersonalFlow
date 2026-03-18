// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect } from 'react';

export type DisplayDensity = 'comfortable' | 'compact';

/**
 * Returns the current display density by observing the data-density DOM attribute.
 * Reacts to changes without requiring a full settings reload.
 */
export const useDisplayDensity = (): DisplayDensity => {
  const getDensity = (): DisplayDensity =>
    document.documentElement.getAttribute('data-density') === 'compact'
      ? 'compact'
      : 'comfortable';

  const [density, setDensity] = useState<DisplayDensity>(getDensity);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setDensity(getDensity());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-density'],
    });
    return () => observer.disconnect();
  }, []);

  return density;
};
