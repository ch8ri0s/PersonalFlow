// SPDX-License-Identifier: EUPL-1.2
/**
 * The assistant guide as an in-shell view of Settings → Integrations (Story
 * 92.4, UX-DR11). The panel stays mounted but hidden while the guide shows,
 * so Back keeps its state and returns focus to the "Pick an assistant"
 * button.
 *
 * Routing a pick (Story 92.5):
 * - `confirm` (Supported or Not verified) → the connect dialog, then one
 *   `kg:settings:connectAssistant` call, progress on the entry, then the
 *   result rows;
 * - `result` (Connected) → `registerAssistant` only, no dialog, same rows,
 *   while agent access is on; with it off, the dialog as for `confirm`;
 * - `copyableSetup` (Manual setup or Other, Story 92.6) → the copyable
 *   setup in place of the picker, with no dialog; it writes nothing and
 *   grants nothing, except a confirmed approval of its waiting host (Story
 *   92.7), which re-reads like a connect. "Back to the list" returns focus
 *   to the entry. Other is named "Other assistant" (`other-assistant`).
 *
 * After a connect or Try again the hidden panel re-reads `mcp_enabled` and
 * the grants (`reloadRequest`), so a stale Off switch cannot later create
 * the `legacy-unnamed` grant.
 *
 * The connect flow itself is `AssistantConnectGuide` (Story 93.7 split it
 * out so the onboarding frame hosts the same flow).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AssistantConnectGuide } from '../../assistant/AssistantConnectGuide';
import { navigateToLocalAIGuide } from '../../../pages/settings/settingsNavigation';
import type { MCPSettingsSectionProps } from './MCPSettingsSection';

export interface AssistantGuideView {
  /** True while the guide replaces the panel. */
  isOpen: boolean;
  /** The guide, or `null` while the panel shows. */
  guide: ReactNode;
  /** Wiring for the AI Agent Access section (opener, pick target, reload). */
  mcpSectionProps: Required<MCPSettingsSectionProps>;
}

export function useAssistantGuideView(): AssistantGuideView {
  const [isOpen, setIsOpen] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const [reloadRequest, setReloadRequest] = useState(0);
  const pickAssistantRef = useRef<HTMLButtonElement>(null);

  const handleBack = useCallback(() => {
    setIsOpen(false);
    setReturnFocus(true);
  }, []);

  const handleSettled = useCallback(
    () => setReloadRequest((count) => count + 1),
    []
  );

  // D5: in Settings, the local-AI path is the AI Providers guide. This panel
  // unmounts with the tab switch; the guide's title then takes focus.
  const handleSetUpLocalAi = useCallback(() => {
    setIsOpen(false);
    navigateToLocalAIGuide();
  }, []);

  const onPickAssistant = useCallback(() => setIsOpen(true), []);

  // Runs once the panel is visible again, so its elements can take focus.
  useEffect(() => {
    if (isOpen || !returnFocus) return;
    pickAssistantRef.current?.focus();
    setReturnFocus(false);
  }, [isOpen, returnFocus]);

  return {
    isOpen,
    guide: isOpen ? (
      <AssistantConnectGuide
        onBack={handleBack}
        onSettled={handleSettled}
        onSetUpLocalAi={handleSetUpLocalAi}
      />
    ) : null,
    mcpSectionProps: {
      onPickAssistant,
      pickAssistantRef,
      reloadRequest,
    },
  };
}
