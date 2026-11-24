// SPDX-License-Identifier: EUPL-1.2
/**
 * ShellOverlays — the shell's global overlays (Story 86.3): the feedback
 * widget, the global add-contact and add-company modals, the update
 * notification and the command palette. Each is lazy loaded and mounted once.
 * `AppShell` wraps them in a `ShellRegionBoundary` that renders nothing after
 * a crash and clears on the next navigation (DW-233). The lazies stay at
 * module level: per-mount lazies are lost when the component suspends before
 * its first commit, so they are re-created and suspend again without end.
 * The cost is that a chunk that failed to load stays failed until the app
 * reloads; the crash itself never leaves the region.
 * `Toaster` and `GlobalConfirmationModal` stay in `App.tsx`.
 */
import React, { Suspense, lazy } from 'react';
import { useCommandPalette } from '../hooks/ui/useCommandPalette';
import { useUIStore } from '../stores/uiStore';
import type { ContactSubmissionData } from '../components/ContactModal/types';
import { logger } from '../utils/logger';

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

const TaskComposerDialog = lazy(() =>
  import('../components/tasks/TaskComposerDialog').then((m) => ({
    default: m.TaskComposerDialog,
  }))
);

const UpdateNotification = lazy(() =>
  import('../components/UpdateNotification').then((m) => ({
    default: m.UpdateNotification,
  }))
);

export const ShellOverlays: React.FC = () => {
  // The palette's shared open state; ⌘K is the shell's (`useShellShortcuts`).
  const { isOpen: commandPaletteOpen, setOpen: setCommandPaletteOpen } =
    useCommandPalette();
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

  /**
   * Post-create notification from the global (top bar / palette) modal.
   * FormVariant's submit handler has ALREADY created the contact by the time
   * this fires, and the `kg:change` broadcast refreshes live views — so only
   * close the modal. A create here would double-submit every global create.
   */
  const handleContactCreated = (data: ContactSubmissionData) => {
    logger.info('Contact created from topbar', {
      hasStreamlinedData: !!data?.streamlinedData,
      hasWorkflowOptions: !!data?.workflowOptions,
    });
    setShowGlobalAddModal(false);
  };

  return (
    <>
      <Suspense fallback={<div />}>
        <FeedbackWidget />
      </Suspense>

      <Suspense fallback={<div />}>
        <ContactModal
          mode="create"
          open={showGlobalAddModal}
          onOpenChange={(open) => !open && setShowGlobalAddModal(false)}
          onSubmit={handleContactCreated}
          initialData={globalAddModalInitialData}
        />
      </Suspense>

      <Suspense fallback={<div />}>
        <CompanyModal
          open={showGlobalAddCompanyModal}
          onOpenChange={(open) => !open && setShowGlobalAddCompanyModal(false)}
          initialData={globalAddCompanyModalInitialData}
        />
      </Suspense>

      <Suspense fallback={<div />}>
        <TaskComposerDialog />
      </Suspense>

      <Suspense fallback={<div />}>
        <UpdateNotification />
      </Suspense>

      <Suspense fallback={<div />}>
        <CommandPalette
          open={commandPaletteOpen}
          onOpenChange={setCommandPaletteOpen}
        />
      </Suspense>
    </>
  );
};

export default ShellOverlays;
