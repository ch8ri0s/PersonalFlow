// SPDX-License-Identifier: EUPL-1.2
/**
 * ShellSidePanels — the right-hand panel of the shell's body row
 * (Story 86.3): the AI chat panel, a flex child of the body row after the
 * content. It stays mounted across a mode switch (Story 86.7), so its draft
 * survives it; its page context comes from `useShellContext` (Story 86.4).
 * The panel sits in a `ShellRegionBoundary` (DW-233) that renders only while
 * the panel is open, so closing it also clears a crash fallback. The panel is
 * imported eagerly, so the boundary's remount on Retry is a full retry.
 */
import React from 'react';
import { AiChatSidebar } from '../components/AiChatSidebar';
import { useShellContext } from '../hooks/ui/useShellContext';
import { useUIStore } from '../stores/uiStore';
import { isContact } from '../../../services/kg/entityType';
import { ShellRegionBoundary } from './ShellRegionBoundary';

interface ShellSidePanelsProps {
  /** The top-bar AI toggle; the chat panel returns focus here on close. */
  aiChatTriggerRef: React.RefObject<HTMLButtonElement | null>;
}

export const ShellSidePanels: React.FC<ShellSidePanelsProps> = ({
  aiChatTriggerRef,
}) => {
  const aiAssistantOpen = useUIStore((state) => state.aiAssistantOpen);
  const setAiAssistantOpen = useUIStore((state) => state.setAiAssistantOpen);

  // Story 86.4: the chat panel's page and target entity come from the shell's
  // page context (the contact on a contact-detail route, Story 38.5 AC #3).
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

  if (!aiAssistantOpen) return null;

  return (
    <ShellRegionBoundary
      region="side-panels"
      fallbackClassName="w-80 shrink-0 flex-col"
    >
      <AiChatSidebar
        onClose={() => setAiAssistantOpen(false)}
        currentPage={currentPage}
        triggerRef={aiChatTriggerRef}
        selectedData={chatTargetId ? { entity_id: chatTargetId } : undefined}
      />
    </ShellRegionBoundary>
  );
};

export default ShellSidePanels;
