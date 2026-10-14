// SPDX-License-Identifier: EUPL-1.2
/**
 * ShellSidePanels — the right-hand panels of the shell's body row
 * (Story 86.3): the contextual drawer and the AI chat panel. Both are flex
 * children of the body row, after the content.
 */
import React, { Suspense, lazy } from 'react';
import { useLocation } from 'react-router-dom';
import { AiChatSidebar } from '../components/AiChatSidebar';
import { useUIStore } from '../stores/uiStore';
import {
  getContactDetailId,
  isCompaniesPage,
  isContactDetailPage,
} from '../utils/routeMetadata';

const ContextualDrawer = lazy(() =>
  import('../components/Drawer').then((m) => ({ default: m.ContextualDrawer }))
);

type AiChatPage = 'contact-detail' | 'companies' | 'dashboard';

/** The AI chat panel's page context for a pathname. */
function getAiChatPage(pathname: string): AiChatPage {
  if (isContactDetailPage(pathname)) return 'contact-detail';
  if (isCompaniesPage(pathname)) return 'companies';
  return 'dashboard';
}

interface ShellSidePanelsProps {
  /** The top-bar AI toggle; the chat panel returns focus here on close. */
  aiChatTriggerRef: React.RefObject<HTMLButtonElement | null>;
}

export const ShellSidePanels: React.FC<ShellSidePanelsProps> = ({
  aiChatTriggerRef,
}) => {
  const { pathname } = useLocation();
  const drawerOpen = useUIStore((state) => state.drawerOpen);
  const selectedEntityId = useUIStore((state) => state.selectedEntityId);
  const closeDrawer = useUIStore((state) => state.closeDrawer);
  const aiAssistantOpen = useUIStore((state) => state.aiAssistantOpen);
  const setAiAssistantOpen = useUIStore((state) => state.setAiAssistantOpen);

  // Story 38.5 AC #3: the chat panel targets the contact from the route —
  // `selectedEntityId` is only set by the drawer flow.
  const contactDetailId = getContactDetailId(pathname);

  return (
    <>
      {drawerOpen && (
        <Suspense fallback={<div />}>
          <ContextualDrawer
            entityId={selectedEntityId}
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
          currentPage={getAiChatPage(pathname)}
          triggerRef={aiChatTriggerRef}
          selectedData={
            contactDetailId ? { entity_id: contactDetailId } : undefined
          }
        />
      )}
    </>
  );
};

export default ShellSidePanels;
