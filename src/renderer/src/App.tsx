import React, { useEffect, createContext } from 'react';
import { ConfirmationModalProvider } from './contexts/ConfirmationModalContext';
import { useStartupOptimization } from './hooks/app/useStartupOptimization';

// i18n setup
import './i18n';
import { initializeLanguageFromSettings } from './i18n';

// Toast styles
import './styles/toast.css';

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
  const { deferredAsyncAction } = useStartupOptimization();
  
  // Defer i18n initialization to prevent blocking startup
  useEffect(() => {
    return deferredAsyncAction(async () => {
      await initializeLanguageFromSettings();
    }, 50);
  }, [deferredAsyncAction]);

  return (
    <ConfirmationModalProvider>
      <div className="App">
        <AppRoutes />
      </div>
    </ConfirmationModalProvider>
  );
};

export default App;
