import React, { useState, useEffect, createContext } from 'react';
import { ConfirmationModalProvider } from './contexts/ConfirmationModalContext';

// i18n setup
import './i18n';
import { initializeLanguageFromSettings } from './i18n';

// Styles and utilities
import './styles/tailwind.css';
import './styles/MainContentAdjuster.css';

// Layout
import { AppRoutes } from './layout/AppRoutes';

// Create a sidebar context to manage sidebar state across components
export const SidebarContext = createContext<{
  detailsSidebarOpen: boolean;
  enhancementSidebarOpen: boolean;
  aiSidebarOpen: boolean;
  aiAssistantOpen: boolean;
  setDetailsSidebarOpen: (open: boolean) => void;
  setEnhancementSidebarOpen: (open: boolean) => void;
  setAiSidebarOpen: (open: boolean) => void;
  setAiAssistantOpen: (open: boolean) => void;
}>({
  detailsSidebarOpen: false,
  enhancementSidebarOpen: false,
  aiSidebarOpen: false,
  aiAssistantOpen: false,
  setDetailsSidebarOpen: () => {},
  setEnhancementSidebarOpen: () => {},
  setAiSidebarOpen: () => {},
  setAiAssistantOpen: () => {},
});

/**
 * Main application component
 */
const App: React.FC = () => {
  // Initialize i18n from settings
  useEffect(() => {
    initializeLanguageFromSettings();
  }, []);

  return (
    <ConfirmationModalProvider>
      <div className="App">
        <AppRoutes />
      </div>
    </ConfirmationModalProvider>
  );
};

export default App;
