// SPDX-License-Identifier: EUPL-1.2
/**
 * Drawer slice — the entity detail panel (open state + selected entity).
 */

import type { DrawerSlice, UISliceCreator } from './types';

export const createDrawerSlice: UISliceCreator<DrawerSlice> = (set) => ({
  drawerOpen: false,
  selectedEntityId: null,

  toggleDrawer: (entityId?: string) => {
    if (entityId) {
      set(
        { selectedEntityId: entityId, drawerOpen: true },
        false,
        'toggleDrawer:open'
      );
    } else {
      set(
        (state) => ({ drawerOpen: !state.drawerOpen }),
        false,
        'toggleDrawer:toggle'
      );
    }
  },

  closeDrawer: () => set({ drawerOpen: false }, false, 'closeDrawer'),
});
