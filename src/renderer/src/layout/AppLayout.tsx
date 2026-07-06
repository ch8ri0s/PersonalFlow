// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback, useEffect, Suspense, lazy } from 'react';
import { useLocation } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useTranslation } from '../hooks';

// Essential components (loaded synchronously)
import Sidebar from '../components/sidebar';
import { TopBar } from '../components/TopBar';
import { AiChatSidebar } from '../components/AiChatSidebar';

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

const UpdateNotification = lazy(() =>
  import('../components/UpdateNotification').then((m) => ({
    default: m.UpdateNotification,
  }))
);

// Hooks
import { useTheme } from '../hooks/app/useTheme';
import { useSidebar } from '../hooks/app/useSidebar';
import { useCommandPalette } from '../hooks/ui/useCommandPalette';
import { useAiChatShortcut } from '../hooks/ui/useAiChatShortcut';

// Stores
import { useUIStore, selectViewMode } from '../stores/uiStore';
import type { ViewMode } from '../stores/uiStore';

// Utils
import type { ContactSubmissionData } from '../components/ContactModal/types';
import { logger } from '../utils/logger';
import {
  isContactDetailPage,
  isCompaniesPage,
  getContactDetailId,
  getSidebarVariant,
} from '../utils/routeMetadata';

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
  const { tAccessibility } = useTranslation();
  // Story 38.5 AC #6: chat panel returns focus to its TopBar trigger
  // on close.
  const aiChatTriggerRef = React.useRef<HTMLButtonElement>(null);

  // Custom hooks — all hooks must be called unconditionally (Rules of Hooks)
  const { themeMode, setThemeMode } = useTheme();
  const { sidebarCollapsed, sidebarDensity, toggleSidebar } = useSidebar();
  const { isOpen: commandPaletteOpen, setOpen: setCommandPaletteOpen } =
    useCommandPalette();
  // Story 38.5 AC #4: ⌘⇧A toggles the AI chat panel from anywhere.
  useAiChatShortcut();
  // View mode
  const viewMode = useUIStore(selectViewMode);
  const switchToGraph = useUIStore((state) => state.switchToGraph);

  // Memoised view-mode handler so TopBar doesn't re-render on every parent render
  const handleViewModeChange = useCallback(
    (mode: ViewMode) => {
      if (mode === 'graph') {
        switchToGraph(location.pathname);
      }
      // switchToClassic is handled by AppRoutes re-rendering
    },
    [switchToGraph, location.pathname]
  );

  // UI Store state and actions
  const drawerOpen = useUIStore((state) => state.drawerOpen);
  const selectedEntityId = useUIStore((state) => state.selectedEntityId);
  const enhancementSidebarOpen = useUIStore(
    (state) => state.enhancementSidebarOpen
  );
  const aiAssistantOpen = useUIStore((state) => state.aiAssistantOpen);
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
  const setShowGlobalAddModal = useUIStore(
    (state) => state.setShowGlobalAddModal
  );
  const setShowGlobalAddCompanyModal = useUIStore(
    (state) => state.setShowGlobalAddCompanyModal
  );

  // Route-based flags (needed before useEffect)
  const isContactDetail = isContactDetailPage(location.pathname);
  const isCompanies = isCompaniesPage(location.pathname);
  // Story 38.5 AC #3 (Epic 38 close-out): derive the contact id from
  // the route. `uiStore.selectedEntityId` is only set by the drawer
  // flow and stays null on /contacts/:id, which left the chat panel's
  // enrichment targeting permanently inert.
  const contactDetailId = getContactDetailId(location.pathname);

  // Sonar: extract nested ternary into a single readable expression
  // for the AI chat panel's currentPage prop.
  let aiChatCurrentPage: 'contact-detail' | 'companies' | 'dashboard';
  if (isContactDetail) {
    aiChatCurrentPage = 'contact-detail';
  } else if (isCompanies) {
    aiChatCurrentPage = 'companies';
  } else {
    aiChatCurrentPage = 'dashboard';
  }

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

  const handleContactCreated = async (data: ContactSubmissionData) => {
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
      className={`flex flex-col h-screen w-screen bg-sidebar ${
        isContactDetail && enhancementSidebarOpen
          ? 'contact-details-page enhancement-sidebar-open'
          : isContactDetail
            ? 'contact-details-page'
            : ''
      }`}
    >
      {/* Inner container — inset with padding on all sides, rounded on all 4 corners */}
      <div
        className="flex flex-col flex-1 min-h-0 m-1.5 rounded-2xl overflow-hidden"
        style={{
          background: 'var(--gradient-background)',
          transform: 'translateZ(0)',
        }}
      >
        {/* TopBar — full width, always above sidebar + content + AI chat */}
        <TopBar
          themeMode={themeMode}
          setThemeMode={setThemeMode}
          onToggleSidebar={toggleSidebar}
          onToggleAiAssistant={toggleAiAssistant}
          aiAssistantOpen={aiAssistantOpen}
          aiToggleRef={aiChatTriggerRef}
          viewMode={viewMode}
          onViewModeChange={handleViewModeChange}
        />

        {/* Body row — Sidebar | Main Content | AI Chat */}
        <div className="flex flex-1 overflow-hidden min-h-0 gap-1.5">
          <Sidebar
            collapsed={sidebarCollapsed}
            currentPath={location.pathname}
            onCollapse={toggleSidebar}
            contextVariant={getSidebarVariant(location.pathname, isCompanies)}
            density={sidebarDensity}
          />

          <div className="flex flex-1 flex-col min-w-0">
            <main className="flex-1 overflow-auto p-4 text-foreground main-content-wrapper bg-background rounded-b-2xl">
              {/* Command palette trigger — in content area, not TopBar */}
              <div className="flex items-center justify-center mb-4">
                <button
                  onClick={() => setCommandPaletteOpen(true)}
                  className="flex items-center gap-2 h-[36px] w-full max-w-md px-4 rounded-lg border border-border bg-muted/50 text-muted-foreground text-sm hover:text-foreground hover:bg-muted hover:border-border/80 transition-colors"
                  data-testid="content-command-palette-trigger"
                  aria-label={tAccessibility('openCommandPalette')}
                >
                  <Search size={14} aria-hidden="true" />
                  <span className="flex-1 text-left">
                    {tAccessibility('searchOrCreate')}
                  </span>
                  <kbd className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-background text-[10px] font-medium text-muted-foreground border border-border">
                    {navigator.platform?.startsWith('Mac') ? (
                      <>
                        <span className="text-[11px]">&#8984;</span>K
                      </>
                    ) : (
                      'Ctrl+K'
                    )}
                  </kbd>
                </button>
              </div>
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

          {/* AI Chat Sidebar — flex child, collapsible */}
          {aiAssistantOpen && (
            <AiChatSidebar
              onClose={() => setAiAssistantOpen(false)}
              currentPage={aiChatCurrentPage}
              triggerRef={aiChatTriggerRef}
              selectedData={
                contactDetailId ? { entity_id: contactDetailId } : undefined
              }
            />
          )}
        </div>
      </div>
      {/* end inner rounded container */}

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

      {/* Toast Notifications rendered in App.tsx */}
    </div>
  );
};
