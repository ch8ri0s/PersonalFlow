import React, { useEffect, Suspense, lazy } from 'react';
import { useLocation } from 'react-router';
import { useTranslation } from '../hooks/useTranslation';
import { Toaster } from 'react-hot-toast';

// Essential components (loaded synchronously)
import Sidebar from '../components/sidebar';
import { Toolbar } from '../components/Toolbar/Toolbar';

// Heavy components (lazy loaded for optimal performance)
const ContextualDrawer = lazy(() => 
  import('../components/Drawer').then(m => ({ default: m.ContextualDrawer }))
);

const FeedbackWidget = lazy(() => 
  import('../components/FeedbackWidget')
);

const StreamlinedContactModal = lazy(() => 
  import('../components/contact/StreamlinedContactModal').then(m => ({ default: m.StreamlinedContactModal }))
);

const AIAssistantPanel = lazy(() => 
  import('../components/AIAssistant').then(m => ({ default: m.AIAssistantPanel }))
);

const CompanyIntelligencePanel = lazy(() => 
  import('../components/AIAssistant').then(m => ({ default: m.CompanyIntelligencePanel }))
);

const UpdateNotification = lazy(() => 
  import('../components/UpdateNotification').then(m => ({ default: m.UpdateNotification }))
);

// Hooks
import { useTheme } from '../hooks/app/useTheme';
import { useSidebar } from '../hooks/app/useSidebar';
import { useAppState } from '../hooks/app/useAppState';

// Context
import { SidebarContext } from '../App';

// Utils
import { logger } from '../utils/logger';

interface AppLayoutProps {
  children: React.ReactNode;
}

// eslint-disable-next-line complexity, max-lines-per-function
export const AppLayout: React.FC<AppLayoutProps> = ({
  children,
}) => {
  const location = useLocation();
  const { tNavigation, tTooltips } = useTranslation();

  // Custom hooks
  const { isDarkMode, themeMode, setThemeMode } = useTheme();
  const { sidebarCollapsed, sidebarDensity, toggleSidebar } = useSidebar();
  const {
    appState,
    closeDrawer,
    setDetailsSidebarOpen,
    setEnhancementSidebarOpen,
    setAiSidebarOpen,
    toggleAiAssistant,
    setAiAssistantOpen,
    setAiAssistantWidth,
    setShowGlobalAddModal,
  } = useAppState();

  // Check if current page is contact details page
  const isContactDetailPage =
    location.pathname.startsWith('/contacts/') &&
    !location.pathname.includes('/edit') &&
    !location.pathname.includes('/new');

  // Check if current page is companies page
  const isCompaniesPage =
    location.pathname.startsWith('/companies') ||
    location.pathname.startsWith('/organizations');

  // Get current page for AI Assistant context
  const getCurrentPage = () => {
    const path = location.pathname;
    if (path === '/') return 'dashboard';
    if (path === '/contacts') return 'contacts';
    if (isContactDetailPage) return 'contact-detail';
    if (path.startsWith('/contacts')) return 'contacts';
    if (isCompaniesPage) return 'companies';
    if (path.startsWith('/network')) return 'network';
    if (path.startsWith('/settings')) return 'settings';
    return 'dashboard';
  };

  // Update CSS variable when AI assistant width changes
  useEffect(() => {
    if (appState.aiAssistantOpen) {
      document.documentElement.style.setProperty(
        '--ai-panel-width',
        `${appState.aiAssistantWidth}px`
      );
    } else {
      document.documentElement.style.removeProperty('--ai-panel-width');
    }
  }, [appState.aiAssistantWidth, appState.aiAssistantOpen]);

  // Update body classes based on sidebar state - only on contact detail page
  useEffect(() => {
    if (isContactDetailPage) {
      document.body.classList.add('contact-details-page');
      document.body.classList.toggle(
        'enhancement-sidebar-open',
        appState.enhancementSidebarOpen
      );
    } else {
      document.body.classList.remove(
        'contact-details-page',
        'enhancement-sidebar-open'
      );
    }

    return () => {
      document.body.classList.remove(
        'contact-details-page',
        'enhancement-sidebar-open'
      );
    };
  }, [isContactDetailPage, appState.enhancementSidebarOpen]);


  // Determine page title and infoTooltip based on route
  let title = '';
  let infoTooltip = '';
  if (location.pathname.startsWith('/dashboard')) {
    title = tNavigation('dashboard');
    infoTooltip = tTooltips('dashboard');
  } else if (location.pathname.startsWith('/contacts')) {
    title = tNavigation('contacts');
    infoTooltip = tTooltips('contacts');
  } else if (location.pathname.startsWith('/organizations')) {
    title = tNavigation('companies');
    infoTooltip = tTooltips('companies');
  } else if (location.pathname.startsWith('/settings')) {
    title = tNavigation('settings');
    infoTooltip = tTooltips('settings');
  }

  // Sidebar context value
  const sidebarContextValue = {
    detailsSidebarOpen: appState.detailsSidebarOpen,
    enhancementSidebarOpen: appState.enhancementSidebarOpen,
    aiSidebarOpen: appState.aiSidebarOpen,
    aiAssistantOpen: appState.aiAssistantOpen,
    setDetailsSidebarOpen,
    setEnhancementSidebarOpen,
    setAiSidebarOpen,
    setAiAssistantOpen,
  };

  return (
    <SidebarContext.Provider value={sidebarContextValue}>
      <div
        className={`flex h-screen w-screen bg-background ${
          isContactDetailPage && appState.enhancementSidebarOpen
            ? 'contact-details-page enhancement-sidebar-open'
            : isContactDetailPage
              ? 'contact-details-page'
              : ''
        } ${appState.aiAssistantOpen ? 'ai-assistant-open' : ''}`}
      >
        <Sidebar
          collapsed={sidebarCollapsed}
          currentPath={location.pathname}
          onCollapse={toggleSidebar}
          contextVariant={
            isCompaniesPage
              ? 'companies'
              : location.pathname.startsWith('/contacts')
                ? 'contacts'
                : location.pathname.startsWith('/network')
                  ? 'network'
                  : location.pathname.startsWith('/settings')
                    ? 'settings'
                    : 'default'
          }
          density={sidebarDensity}
        />

        <div className="flex flex-1 flex-col overflow-hidden bg-background toolbar-container">
          <Toolbar
            darkMode={isDarkMode}
            themeMode={themeMode}
            setThemeMode={setThemeMode}
            onToggleSidebar={toggleSidebar}
            title={title}
            infoTooltip={infoTooltip}
            showSidebarOpenIcon={sidebarCollapsed}
            onSidebarOpen={toggleSidebar}
            onNewContact={() => setShowGlobalAddModal(true)}
            onToggleAiAssistant={toggleAiAssistant}
            aiAssistantOpen={appState.aiAssistantOpen}
          />

          <main className="flex-1 overflow-auto p-4 bg-background text-foreground main-content-wrapper">
            {children}
          </main>
        </div>

        {appState.drawerOpen && (
          <Suspense fallback={<div />}>
            <ContextualDrawer
              entityId={appState.selectedEntityId}
              entityType={
                location.pathname.includes('/contacts')
                  ? 'contact'
                  : 'organization'
              }
              onClose={closeDrawer}
            />
          </Suspense>
        )}

        {/* AI Assistant Panel or Company Intelligence Panel */}
        {isCompaniesPage ? (
          <Suspense fallback={<div />}>
            <CompanyIntelligencePanel
              isOpen={appState.aiAssistantOpen}
              onClose={() => setAiAssistantOpen(false)}
              onWidthChange={setAiAssistantWidth}
            />
          </Suspense>
        ) : (
          <Suspense fallback={<div />}>
            <AIAssistantPanel
              isOpen={appState.aiAssistantOpen}
              onClose={() => setAiAssistantOpen(false)}
              currentPage={getCurrentPage()}
              selectedData={null}
              onWidthChange={setAiAssistantWidth}
            />
          </Suspense>
        )}

        {/* Feedback Widget */}
        <Suspense fallback={<div />}>
          <FeedbackWidget />
        </Suspense>

        {/* Global Add Contact Modal */}
        <Suspense fallback={<div />}>
          <StreamlinedContactModal
            open={appState.showGlobalAddModal}
            onOpenChange={setShowGlobalAddModal}
            onSuccess={(result) => {
              logger.info('Global contact created successfully', { result });
              setShowGlobalAddModal(false);
              // Trigger data refresh for all pages by clearing cache
              import('../services/UnifiedDataService').then(({ dataService }) => {
                dataService.clearCache('contact');
                logger.debug('Cleared contact cache after global contact creation');
              });
            }}
            mode="simple"
          />
        </Suspense>

        {/* Update Notification */}
        <Suspense fallback={<div />}>
          <UpdateNotification />
        </Suspense>

        {/* Toast Notifications */}
        <Toaster
          position="top-right"
          toastOptions={{
            // Base duration for all toasts
            duration: 4000,
            // Custom styles with theme support
            className: '',
            style: {
              marginTop: '80px', // Offset to clear navbar
              borderRadius: '8px',
              background: isDarkMode ? '#1f2937' : '#ffffff',
              color: isDarkMode ? '#f3f4f6' : '#111827',
              border: isDarkMode ? '1px solid #374151' : '1px solid #e5e7eb',
            },
            // Success toast styling
            success: {
              duration: 4000,
              iconTheme: {
                primary: '#10b981',
                secondary: '#ffffff',
              },
            },
            // Error toast styling
            error: {
              duration: 6000, // Longer duration for errors
              iconTheme: {
                primary: '#ef4444',
                secondary: '#ffffff',
              },
            },
            // Loading toast styling
            loading: {
              iconTheme: {
                primary: '#64748b',
                secondary: '#ffffff',
              },
            },
          }}
          // Container configuration
          containerStyle={{
            top: 20,
            right: 20,
          }}
          containerClassName="toast-container"
          reverseOrder={false}
          gutter={8}
        />
      </div>
    </SidebarContext.Provider>
  );
};
