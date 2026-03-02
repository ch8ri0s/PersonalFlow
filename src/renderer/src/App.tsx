// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect } from 'react';
import { useStartupOptimization } from './hooks/app/useStartupOptimization';
import { GlobalConfirmationModal } from './components/GlobalConfirmationModal';

// i18n setup
import './i18n';
import { initializeLanguageFromSettings } from './i18n';

// Toast styles
import './styles/toast.css';

// Layout
import { AppRoutes } from './layout/AppRoutes';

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
    <>
      <div className="App">
        <AppRoutes />
      </div>
      <GlobalConfirmationModal />
    </>
  );
};

export default App;
