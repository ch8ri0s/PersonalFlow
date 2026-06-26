// SPDX-License-Identifier: EUPL-1.2
/**
 * Sidebar slice — the four right-hand panels (details, enhancement, AI,
 * AI assistant), each with an explicit setter and a toggle.
 */

import type { SidebarSlice, UISliceCreator } from './types';

export const createSidebarSlice: UISliceCreator<SidebarSlice> = (set) => ({
  detailsSidebarOpen: false,
  enhancementSidebarOpen: false,
  aiSidebarOpen: false,
  aiAssistantOpen: false,

  setDetailsSidebarOpen: (open) =>
    set({ detailsSidebarOpen: open }, false, 'setDetailsSidebarOpen'),

  setEnhancementSidebarOpen: (open) =>
    set({ enhancementSidebarOpen: open }, false, 'setEnhancementSidebarOpen'),

  setAiSidebarOpen: (open) =>
    set({ aiSidebarOpen: open }, false, 'setAiSidebarOpen'),

  setAiAssistantOpen: (open) =>
    set({ aiAssistantOpen: open }, false, 'setAiAssistantOpen'),

  toggleDetailsSidebar: () =>
    set(
      (state) => ({ detailsSidebarOpen: !state.detailsSidebarOpen }),
      false,
      'toggleDetailsSidebar'
    ),

  toggleEnhancementSidebar: () =>
    set(
      (state) => ({
        enhancementSidebarOpen: !state.enhancementSidebarOpen,
      }),
      false,
      'toggleEnhancementSidebar'
    ),

  toggleAiSidebar: () =>
    set(
      (state) => ({ aiSidebarOpen: !state.aiSidebarOpen }),
      false,
      'toggleAiSidebar'
    ),

  toggleAiAssistant: () =>
    set(
      (state) => ({ aiAssistantOpen: !state.aiAssistantOpen }),
      false,
      'toggleAiAssistant'
    ),
});
