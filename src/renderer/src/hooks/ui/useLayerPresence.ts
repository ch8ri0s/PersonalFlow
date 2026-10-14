// SPDX-License-Identifier: EUPL-1.2
/**
 * useLayerPresence — counts one open non-modal layer (a popover or a menu) in
 * `modalSlice.layerCount` (Story 86.2, AD-107).
 *
 * While `open` is true the count holds +1; it is released when `open` turns
 * false or the caller unmounts. Re-renders with an unchanged `open` never touch
 * the count. Read the result through `selectLayerOpen`; a layer never makes
 * `selectModalOpen` true.
 *
 * Callers: the `ui/Popover` root and the shadcn `DropdownMenu` root. Tooltips
 * never call it.
 */

import { useEffect } from 'react';

import { useUIStore } from '../../stores/uiStore';

export function useLayerPresence(open: boolean): void {
  useEffect(() => {
    if (!open) return undefined;
    const { incrementLayerCount, decrementLayerCount } = useUIStore.getState();
    incrementLayerCount();
    return decrementLayerCount;
  }, [open]);
}
