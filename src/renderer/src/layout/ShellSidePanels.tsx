// SPDX-License-Identifier: EUPL-1.2
/**
 * ShellSidePanels — the right-hand panels of the shell's body row
 * (Story 86.3): the contextual drawer and the AI chat panel, flex children of
 * the body row after the content. The chat panel stays mounted across a mode
 * switch (Story 86.7), so its draft survives it; its page context comes from
 * `useShellContext` (Story 86.4). The drawer belongs to the Classic pages
 * (its entity comes from them), so it shows in Classic mode only — Graph mode
 * never had one.
 */
import React, { Suspense, lazy } from 'react';
import { useLocation } from 'react-router-dom';
import { AiChatSidebar } from '../components/AiChatSidebar';
import { useShellContext } from '../hooks/ui/useShellContext';
import { useUIStore } from '../stores/uiStore';
import { isContact } from '../../../services/kg/entityType';

const ContextualDrawer = lazy(() =>
  import('../components/Drawer').then((m) => ({ default: m.ContextualDrawer }))
);

interface ShellSidePanelsProps {
  /** The top-bar AI toggle; the chat panel returns focus here on close. */
  aiChatTriggerRef: React.RefObject<HTMLButtonElement | null>;
}

export const ShellSidePanels: React.FC<ShellSidePanelsProps> = ({
  aiChatTriggerRef,
}) => {
  const { pathname } = useLocation();
  const drawerOpen = useUIStore((state) => state.drawerOpen);
  const drawerEntityId = useUIStore((state) => state.selectedEntityId);
  const closeDrawer = useUIStore((state) => state.closeDrawer);
  const aiAssistantOpen = useUIStore((state) => state.aiAssistantOpen);
  const setAiAssistantOpen = useUIStore((state) => state.setAiAssistantOpen);

  // Story 86.4: the chat panel's page and target entity come from the shell's
  // page context (the contact on a contact-detail route, Story 38.5 AC #3);
  // the drawer keeps its own store-held `selectedEntityId`.
  const { currentPage, selectedEntityId } = useShellContext();
  const isGraph = currentPage === 'graph';
  // In Graph mode the target is the node whose detail is open — and only a
  // contact node: the panel's enrichment handles contacts only.
  const selectedNodeEntityType = useUIStore(
    (state) => state.graphMode.selectedNodeEntityType
  );
  const chatTargetId =
    isGraph && !isContact({ type: selectedNodeEntityType })
      ? null
      : selectedEntityId;

  return (
    <>
      {drawerOpen && !isGraph && (
        <Suspense fallback={<div />}>
          <ContextualDrawer
            entityId={drawerEntityId}
            entityType={
              pathname.includes('/contacts') ? 'contact' : 'organization'
            }
            onClose={closeDrawer}
          />
        </Suspense>
      )}

      {aiAssistantOpen && (
        <AiChatSidebar
          onClose={() => setAiAssistantOpen(false)}
          currentPage={currentPage}
          triggerRef={aiChatTriggerRef}
          selectedData={chatTargetId ? { entity_id: chatTargetId } : undefined}
        />
      )}
    </>
  );
};

export default ShellSidePanels;
