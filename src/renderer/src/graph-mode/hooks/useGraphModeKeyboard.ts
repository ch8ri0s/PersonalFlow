// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphModeKeyboard - Keyboard shortcuts for graph mode
 *
 * Registers:
 * - Backspace: clear center entity
 *
 * Escape is not handled here: the graph's one Escape handler
 * (`useGraphEscape`, mounted by `KnowledgeGraphView`) owns it (Story 86.10).
 * `preventDefault()` is called only when a key is consumed.
 */

import { useEffect } from 'react';
import { isTextEntryTarget } from '../../hooks/ui/isTextEntryTarget';
import { useUIStore } from '../../stores/uiStore';

export const useGraphModeKeyboard = () => {
  const setGraphCenterEntity = useUIStore(
    (state) => state.setGraphCenterEntity
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // While typing, keys belong to the text field.
      if (isTextEntryTarget(e.target)) return;

      if (e.key === 'Backspace' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setGraphCenterEntity(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setGraphCenterEntity]);
};
