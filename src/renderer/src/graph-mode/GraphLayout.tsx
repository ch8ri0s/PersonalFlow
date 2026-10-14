// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphLayout - Full-screen graph mode shell
 *
 * Renders the shared TopBar (with viewMode="graph") and GraphModeCanvas.
 * Layout mirrors the AppShell: TopBar full-width on top, sidebar + canvas in body row.
 */

import React, { Suspense, lazy } from 'react';
import { useLocation } from 'react-router-dom';
import { TopBar } from '../components/TopBar';
import { GraphModeCanvas } from './GraphModeCanvas';
import { GraphSidebar } from '../components/sidebar/GraphSidebar';
import { AiChatSidebar } from '../components/AiChatSidebar';
import { useTheme } from '../hooks/app/useTheme';
import { useCommandPalette } from '../hooks/ui/useCommandPalette';
import { useShellShortcuts } from '../hooks/ui/useShellShortcuts';
import { useShellContext } from '../hooks/ui/useShellContext';
import {
  useUIStore,
  selectNavRailState,
  selectViewMode,
} from '../stores/uiStore';
import type { ContactSubmissionData } from '../components/ContactModal/types';
import { logger } from '../utils/logger';
import { isContact } from '../../../services/kg/entityType';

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

const CommandPalette = lazy(() =>
  import('../components/CommandPalette').then((m) => ({
    default: m.CommandPalette,
  }))
);

export const GraphLayout: React.FC = () => {
  const location = useLocation();
  // Story 38.5 AC #6: chat panel returns focus to its TopBar trigger
  // on close.
  const aiChatTriggerRef = React.useRef<HTMLButtonElement>(null);
  const { themeMode, setThemeMode } = useTheme();
  // Sidebar state is shared with Classic mode through navRailSlice (Story 86.1)
  const navRailState = useUIStore(selectNavRailState);
  const togglePinned = useUIStore((state) => state.togglePinned);
  const { isOpen: commandPaletteOpen, setOpen: setCommandPaletteOpen } =
    useCommandPalette();
  // Story 86.4: the shell's one shortcut listener (⌘K, ⌘⇧A). AppRoutes
  // renders this layout or AppShell, never both, until Story 86.7.
  useShellShortcuts();
  // Graph-mode page context: `graph`, and the node whose detail is open. The
  // panel's enrichment handles contacts only, so only a contact node is its
  // target (Story 86.4, amended).
  const { currentPage, selectedEntityId } = useShellContext();
  const selectedNodeEntityType = useUIStore(
    (state) => state.graphMode.selectedNodeEntityType
  );
  const chatTargetId =
    selectedEntityId && isContact({ type: selectedNodeEntityType })
      ? selectedEntityId
      : null;
  const viewMode = useUIStore(selectViewMode);
  const switchToGraph = useUIStore((state) => state.switchToGraph);
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const showGlobalAddModal = useUIStore((state) => state.showGlobalAddModal);
  const globalAddModalInitialData = useUIStore(
    (state) => state.globalAddModalInitialData
  );
  const setShowGlobalAddModal = useUIStore(
    (state) => state.setShowGlobalAddModal
  );
  const showGlobalAddCompanyModal = useUIStore(
    (state) => state.showGlobalAddCompanyModal
  );
  const globalAddCompanyModalInitialData = useUIStore(
    (state) => state.globalAddCompanyModalInitialData
  );
  const setShowGlobalAddCompanyModal = useUIStore(
    (state) => state.setShowGlobalAddCompanyModal
  );
  const aiAssistantOpen = useUIStore((state) => state.aiAssistantOpen);
  const toggleAiAssistant = useUIStore((state) => state.toggleAiAssistant);
  const setAiAssistantOpen = useUIStore((state) => state.setAiAssistantOpen);

  const handleViewModeChange = (mode: 'classic' | 'graph') => {
    if (mode === 'graph') {
      switchToGraph(location.pathname);
    } else {
      // Story 86.6: one action leaves Graph mode. The URL still holds the
      // Classic location, so no path: it lands on the same route, with that
      // table's page index reset.
      navigateClassic();
    }
  };

  /**
   * Post-create notification from the global (top bar / palette) modal —
   * close-only, like the Classic shell's (Story 86.5). FormVariant's submit
   * handler has ALREADY created the contact by the time this fires, and the
   * graph canvas refreshes itself from the `kg:change` broadcast, so a create
   * here would double-submit every Graph-mode create.
   */
  const handleContactCreated = (data: ContactSubmissionData) => {
    logger.info('Contact created from graph mode toolbar', {
      hasStreamlinedData: !!data?.streamlinedData,
      hasWorkflowOptions: !!data?.workflowOptions,
    });
    setShowGlobalAddModal(false);
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-sidebar">
      {/* Inner container — inset with padding on all sides, rounded on all 4 corners */}
      <div
        className="flex flex-col flex-1 min-h-0 m-1.5 rounded-2xl overflow-hidden"
        style={{
          background: 'var(--gradient-background)',
          transform: 'translateZ(0)',
        }}
      >
        {/* TopBar — full width, always above sidebar + content */}
        <TopBar
          themeMode={themeMode}
          setThemeMode={setThemeMode}
          onToggleSidebar={togglePinned}
          onToggleAiAssistant={toggleAiAssistant}
          aiAssistantOpen={aiAssistantOpen}
          aiToggleRef={aiChatTriggerRef}
          viewMode={viewMode}
          onViewModeChange={handleViewModeChange}
        />

        {/* Body row — Sidebar | Graph Canvas */}
        <div className="flex flex-1 overflow-hidden min-h-0 gap-1.5">
          <GraphSidebar
            collapsed={navRailState === 'rail'}
            onCollapse={togglePinned}
          />

          <div className="flex flex-1 flex-col min-w-0 rounded-2xl overflow-hidden">
            <GraphModeCanvas />
          </div>

          {/* AI Chat Sidebar — flex child, collapsible */}
          {aiAssistantOpen && (
            <AiChatSidebar
              onClose={() => setAiAssistantOpen(false)}
              currentPage={currentPage}
              triggerRef={aiChatTriggerRef}
              selectedData={
                chatTargetId ? { entity_id: chatTargetId } : undefined
              }
            />
          )}
        </div>
      </div>
      {/* end inner rounded container */}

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

      {/* Command Palette */}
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

export default GraphLayout;
