// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphModeKeyboard - Keyboard shortcuts for graph mode
 *
 * Registers:
 * - Escape: close all graph overlays (in priority order)
 * - Backspace: clear center entity
 */

import { useEffect, useCallback } from 'react';
import { useUIStore, selectGraphMode } from '../../stores/uiStore';

/** Check if the keyboard event target is an editable element */
const isEditableTarget = (e: KeyboardEvent): boolean => {
  const target = e.target as HTMLElement;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.isContentEditable
  );
};

export const useGraphModeKeyboard = () => {
  const graphMode = useUIStore(selectGraphMode);
  const closeGraphSearch = useUIStore((state) => state.closeGraphSearch);
  const closeNodeDetail = useUIStore((state) => state.closeNodeDetail);
  const closeAllGraphOverlays = useUIStore(
    (state) => state.closeAllGraphOverlays
  );
  const setGraphCenterEntity = useUIStore(
    (state) => state.setGraphCenterEntity
  );

  const handleEscape = useCallback(() => {
    if (graphMode.searchOverlayOpen) {
      closeGraphSearch();
    } else if (graphMode.nodeDetailOpen) {
      closeNodeDetail();
    } else {
      closeAllGraphOverlays();
    }
  }, [
    graphMode.searchOverlayOpen,
    graphMode.nodeDetailOpen,
    closeAllGraphOverlays,
    closeGraphSearch,
    closeNodeDetail,
  ]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // In editable elements, only handle Escape
      if (isEditableTarget(e) && e.key !== 'Escape') return;

      switch (e.key) {
        case 'Escape':
          e.preventDefault();
          handleEscape();
          break;
        case 'Backspace':
          if (!e.metaKey && !e.ctrlKey) {
            e.preventDefault();
            setGraphCenterEntity(null);
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleEscape, setGraphCenterEntity]);
};
