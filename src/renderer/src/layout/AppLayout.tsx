// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect, Suspense, lazy } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from '../hooks';
import { Toaster } from 'react-hot-toast';

// Essential components (loaded synchronously)
import Sidebar from '../components/sidebar';
import { Toolbar } from '../components/Toolbar/Toolbar';

// Heavy components (lazy loaded for optimal performance)
const ContextualDrawer = lazy(() =>
  import('../components/Drawer').then((m) => ({ default: m.ContextualDrawer }))
);

const CommandPalette = lazy(() =>
  import('../components/CommandPalette').then((m) => ({
    default: m.CommandPalette,
  }))
);

const FeedbackWidget = lazy(() => import('../components/FeedbackWidget'));

const ContactModal = lazy(() =>
  import('../components/ContactModal').then((m) => ({
    default: m.ContactModal,
  }))
);

const CompanyModal = lazy(() =>
  import('../components/CompanyModal').then((m) => ({
    default: m.CompanyModal,
  }))
);

const AIAssistantPanel = lazy(() =>
  import('../components/AIAssistant').then((m) => ({
    default: m.AIAssistantPanel,
  }))
);

const CompanyIntelligencePanel = lazy(() =>
  import('../components/AIAssistant').then((m) => ({
    default: m.CompanyIntelligencePanel,
  }))
);

const UpdateNotification = lazy(() =>
  import('../components/UpdateNotification').then((m) => ({
    default: m.UpdateNotification,
  }))
);

// Hooks
import { useTheme } from '../hooks/app/useTheme';
import { useSidebar } from '../hooks/app/useSidebar';
import { useCommandPalette } from '../hooks/ui/useCommandPalette';

// Stores
import { useUIStore, selectViewMode } from '../stores/uiStore';

// Utils
import { logger } from '../utils/logger';
import {
  isContactDetailPage,
  isCompaniesPage,
  getSidebarVariant,
  getCurrentPage,
  getPageMetadata,
} from '../utils/routeMetadata';
import { getToastConfig } from '../config/toastConfig';

interface AppLayoutProps {
  children: React.ReactNode;
}

/**
 * AppLayout Component
 * Main application layout with sidebar, toolbar, and content area
 */
// eslint-disable-next-line max-lines-per-function -- Layout orchestrator requires coordination of multiple components
export const AppLayout: React.FC<AppLayoutProps> = ({ children }) => {
  const location = useLocation();
  const { tNavigation, tTooltips } = useTranslation();

  // Custom hooks
  const { isDarkMode, themeMode, setThemeMode } = useTheme();
  const { sidebarCollapsed, sidebarDensity, toggleSidebar } = useSidebar();
  const { isOpen: commandPaletteOpen, setOpen: setCommandPaletteOpen } =
    useCommandPalette();
  // View mode
  const viewMode = useUIStore(selectViewMode);
  const switchToGraph = useUIStore((state) => state.switchToGraph);

  // UI Store state and actions
  const drawerOpen = useUIStore((state) => state.drawerOpen);
  const selectedEntityId = useUIStore((state) => state.selectedEntityId);
  const enhancementSidebarOpen = useUIStore(
    (state) => state.enhancementSidebarOpen
  );
  const aiAssistantOpen = useUIStore((state) => state.aiAssistantOpen);
  const aiAssistantWidth = useUIStore((state) => state.aiAssistantWidth);
  const showGlobalAddModal = useUIStore((state) => state.showGlobalAddModal);
  const globalAddModalInitialData = useUIStore(
    (state) => state.globalAddModalInitialData
  );
  const showGlobalAddCompanyModal = useUIStore(
    (state) => state.showGlobalAddCompanyModal
  );
  const globalAddCompanyModalInitialData = useUIStore(
    (state) => state.globalAddCompanyModalInitialData
  );

  const closeDrawer = useUIStore((state) => state.closeDrawer);
  const toggleAiAssistant = useUIStore((state) => state.toggleAiAssistant);
  const setAiAssistantOpen = useUIStore((state) => state.setAiAssistantOpen);
  const setAiAssistantWidth = useUIStore((state) => state.setAiAssistantWidth);
  const setShowGlobalAddModal = useUIStore(
    (state) => state.setShowGlobalAddModal
  );
  const setShowGlobalAddCompanyModal = useUIStore(
    (state) => state.setShowGlobalAddCompanyModal
  );

  // Route-based flags
  const isContactDetail = isContactDetailPage(location.pathname);
  const isCompanies = isCompaniesPage(location.pathname);

  // Page metadata
  const { title, tooltip: infoTooltip } = getPageMetadata(
    location.pathname,
    tNavigation,
    tTooltips
  );

  // Toast configuration
  const toastConfig = getToastConfig(isDarkMode);

  // Update CSS variable when AI assistant width changes
  useEffect(() => {
    if (aiAssistantOpen) {
      document.documentElement.style.setProperty(
        '--ai-panel-width',
        `${aiAssistantWidth}px`
      );
    } else {
      document.documentElement.style.removeProperty('--ai-panel-width');
    }
  }, [aiAssistantWidth, aiAssistantOpen]);

  // Update body classes based on sidebar state - only on contact detail page
  useEffect(() => {
    if (isContactDetail) {
      document.body.classList.add('contact-details-page');
      document.body.classList.toggle(
        'enhancement-sidebar-open',
        enhancementSidebarOpen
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
  }, [isContactDetail, enhancementSidebarOpen]);

  /**
   * Handle global contact creation
   * Uses UnifiedDataService for consistency with Contacts page workflow
   */

  const handleContactCreated = async (data: any) => {
    logger.info('Creating contact from topbar', {
      data,
      hasStreamlinedData: !!data?.streamlinedData,
      hasWorkflowOptions: !!data?.workflowOptions,
    });

    try {
      // Use UnifiedDataService for consistency (same as Contacts page)
      const { dataService } = await import('../services/UnifiedDataService');

      logger.debug('Routing through UnifiedDataService', {
        streamlinedData: data.streamlinedData,
        workflowOptions: data.workflowOptions,
        phones: data.streamlinedData?.phones,
        company: data.streamlinedData?.company,
        emails: data.streamlinedData?.emails,
      });

      const result = await dataService.query({
        entityType: 'contact',
        operation: 'create',
        data: data, // Already in streamlinedData format from ContactModal
      });

      logger.info('Contact creation result', {
        success: result.success,
        contactId: result.data?.contactId,
        error: result.error,
      });

      if (!result.success) {
        logger.error('Failed to create contact', { error: result.error });
        throw new Error(result.error || 'Failed to create contact');
      }

      // Success - close modal (cache already cleared by UnifiedDataService)
      setShowGlobalAddModal(false);

      logger.info('Contact created successfully from topbar', {
        contactId: result.data?.contactId,
      });
    } catch (error) {
      logger.error('Error creating contact from topbar', {
        error,
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
        data,
      });
      // Re-throw to let ContactModal handle the error display
      throw error;
    }
  };

  return (
    <div
      className={`flex h-screen w-screen ${
        isContactDetail && enhancementSidebarOpen
          ? 'contact-details-page enhancement-sidebar-open'
          : isContactDetail
            ? 'contact-details-page'
            : ''
      } ${aiAssistantOpen ? 'ai-assistant-open' : ''}`}
      style={{ background: 'var(--gradient-background)' }}
    >
      <Sidebar
        collapsed={sidebarCollapsed}
        currentPath={location.pathname}
        onCollapse={toggleSidebar}
        contextVariant={getSidebarVariant(location.pathname, isCompanies)}
        density={sidebarDensity}
      />

      <div className="flex flex-1 flex-col overflow-hidden toolbar-container">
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
          aiAssistantOpen={aiAssistantOpen}
          viewMode={viewMode}
          onViewModeChange={(mode) => {
            if (mode === 'graph') {
              switchToGraph(location.pathname);
            }
            // switchToClassic is handled by AppRoutes re-rendering
          }}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        />

        <main className="flex-1 overflow-auto p-4 text-foreground main-content-wrapper">
          {children}
        </main>
      </div>

      {drawerOpen && (
        <Suspense fallback={<div />}>
          <ContextualDrawer
            entityId={selectedEntityId}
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
      {isCompanies ? (
        <Suspense fallback={<div />}>
          <CompanyIntelligencePanel
            isOpen={aiAssistantOpen}
            onClose={() => setAiAssistantOpen(false)}
            onWidthChange={setAiAssistantWidth}
          />
        </Suspense>
      ) : (
        <Suspense fallback={<div />}>
          <AIAssistantPanel
            isOpen={aiAssistantOpen}
            onClose={() => setAiAssistantOpen(false)}
            currentPage={getCurrentPage(
              location.pathname,
              isContactDetail,
              isCompanies
            )}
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
        <ContactModal
          mode="create"
          open={showGlobalAddModal}
          onOpenChange={(open) => !open && setShowGlobalAddModal(false)}
          onSubmit={handleContactCreated}
          initialData={globalAddModalInitialData}
        />
      </Suspense>

      {/* Global Add Company Modal */}
      <Suspense fallback={<div />}>
        <CompanyModal
          open={showGlobalAddCompanyModal}
          onOpenChange={(open) => !open && setShowGlobalAddCompanyModal(false)}
          initialData={globalAddCompanyModalInitialData}
        />
      </Suspense>

      {/* Update Notification */}
      <Suspense fallback={<div />}>
        <UpdateNotification />
      </Suspense>

      {/* Command Palette (Cmd+K) */}
      <Suspense fallback={<div />}>
        <CommandPalette
          open={commandPaletteOpen}
          onOpenChange={setCommandPaletteOpen}
        />
      </Suspense>

      {/* Toast Notifications */}
      <Toaster {...toastConfig} />
    </div>
  );
};
