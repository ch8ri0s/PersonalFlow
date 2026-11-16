// SPDX-License-Identifier: EUPL-1.2
/**
 * Sidebar slice — the four right-hand panels (details, enhancement, AI,
 * AI assistant), each with an explicit setter; all but `enhancement` also
 * have a toggle.
 *
 * `enhancementSidebarOpen` is the contact-detail LinkedIn column's flag
 * (Story 87.5, AD-109): its one writer is the column owner
 * (`useLinkedInColumn`), through `setEnhancementSidebarOpen`, so it has no
 * toggle.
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
