// SPDX-License-Identifier: EUPL-1.2
/**
 * useModalPresence — counts one open modal in `modalSlice.modalCount`
 * (Story 86.2, AD-107).
 *
 * While `open` is true the count holds +1; it is released when `open` turns
 * false or the caller unmounts. Re-renders with an unchanged `open` never touch
 * the count. Read the result through `selectModalOpen` — never by inspecting
 * dialog attributes in the DOM.
 *
 * Callers: the shadcn `Dialog` and `AlertDialog` roots, `ConfirmationModal`,
 * `UndoConfirmationDialog` and `ConflictResolutionDialog`. Popovers and menus
 * use `useLayerPresence`; tooltips and graph overlays call neither.
 */

import { useEffect } from 'react';

import { useUIStore } from '../../stores/uiStore';

export function useModalPresence(open: boolean): void {
  useEffect(() => {
    if (!open) return undefined;
    const { incrementModalCount, decrementModalCount } = useUIStore.getState();
    incrementModalCount();
    return decrementModalCount;
  }, [open]);
}
