// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect } from 'react';
import { Toaster } from 'react-hot-toast';
import { useStartupOptimization } from './hooks/app/useStartupOptimization';
import { useGmailOAuthCompleted } from './hooks/app/useGmailOAuthCompleted';
import { useOutlookOAuthCompleted } from './hooks/app/useOutlookOAuthCompleted';
import { useOutlookSyncProgress } from './hooks/app/useOutlookSyncProgress';
import { useOpenAgentActivity } from './hooks/app/useOpenAgentActivity';
import { useOpenAgentAccess } from './hooks/app/useOpenAgentAccess';
import { GlobalConfirmationModal } from './components/GlobalConfirmationModal';
import { getToastConfig } from './config/toastConfig';
import { useTheme } from './hooks/app/useTheme';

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
  const { isDarkMode } = useTheme();
  const toastConfig = getToastConfig(isDarkMode);
  useGmailOAuthCompleted();
  useOutlookOAuthCompleted();
  useOutlookSyncProgress();
  useOpenAgentActivity();
  useOpenAgentAccess();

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
      <Toaster {...toastConfig} />
    </>
  );
};

export default App;
