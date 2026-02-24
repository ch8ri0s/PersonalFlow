// SPDX-License-Identifier: EUPL-1.2
import { useState } from 'react';

export interface AppState {
  // Drawer state
  drawerOpen: boolean;
  selectedEntityId: string | null;

  // Sidebar panel states
  detailsSidebarOpen: boolean;
  enhancementSidebarOpen: boolean;
  aiSidebarOpen: boolean;

  // AI Assistant state
  aiAssistantOpen: boolean;
  aiAssistantWidth: number;

  // Modal states
  showGlobalAddModal: boolean;
  submittingContact: boolean;
}

export const useAppState = () => {
  const [appState, setAppState] = useState<AppState>({
    drawerOpen: false,
    selectedEntityId: null,
    detailsSidebarOpen: false,
    enhancementSidebarOpen: false,
    aiSidebarOpen: false,
    aiAssistantOpen: false,
    aiAssistantWidth: 384,
    showGlobalAddModal: false,
    submittingContact: false,
  });

  // Drawer management
  const toggleDrawer = (entityId?: string) => {
    if (entityId) {
      setAppState((prev) => ({
        ...prev,
        selectedEntityId: entityId,
        drawerOpen: true,
      }));
    } else {
      setAppState((prev) => ({
        ...prev,
        drawerOpen: !prev.drawerOpen,
      }));
    }
  };

  const closeDrawer = () => {
    setAppState((prev) => ({
      ...prev,
      drawerOpen: false,
    }));
  };

  // Sidebar panel management
  const setDetailsSidebarOpen = (open: boolean) => {
    setAppState((prev) => ({ ...prev, detailsSidebarOpen: open }));
  };

  const setEnhancementSidebarOpen = (open: boolean) => {
    setAppState((prev) => ({ ...prev, enhancementSidebarOpen: open }));
  };

  const setAiSidebarOpen = (open: boolean) => {
    setAppState((prev) => ({ ...prev, aiSidebarOpen: open }));
  };

  // AI Assistant management
  const toggleAiAssistant = () => {
    setAppState((prev) => ({
      ...prev,
      aiAssistantOpen: !prev.aiAssistantOpen,
    }));
  };

  const setAiAssistantOpen = (open: boolean) => {
    setAppState((prev) => ({ ...prev, aiAssistantOpen: open }));
  };

  const setAiAssistantWidth = (width: number) => {
    setAppState((prev) => ({ ...prev, aiAssistantWidth: width }));
  };

  // Modal management
  const setShowGlobalAddModal = (show: boolean) => {
    setAppState((prev) => ({ ...prev, showGlobalAddModal: show }));
  };

  const setSubmittingContact = (submitting: boolean) => {
    setAppState((prev) => ({ ...prev, submittingContact: submitting }));
  };

  // Generic state updater for other uses
  const updateAppState = (updates: Partial<AppState>) => {
    setAppState((prev) => ({ ...prev, ...updates }));
  };

  return {
    appState,
    // Drawer
    toggleDrawer,
    closeDrawer,
    // Sidebar panels
    setDetailsSidebarOpen,
    setEnhancementSidebarOpen,
    setAiSidebarOpen,
    // AI Assistant
    toggleAiAssistant,
    setAiAssistantOpen,
    setAiAssistantWidth,
    // Modals
    setShowGlobalAddModal,
    setSubmittingContact,
    // Generic updater
    updateAppState,
  };
};
