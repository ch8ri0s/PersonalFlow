// SPDX-License-Identifier: EUPL-1.2
/**
 * The assistant guide as an in-shell view of Settings → Integrations (Story
 * 92.4, UX-DR11). The panel stays mounted but hidden while the guide shows,
 * so Back keeps its state and returns focus to the "Pick an assistant"
 * button. A pick (D1) returns to the AI Agent Access snippet area, today's
 * real connect path (it writes nothing): expanded, scrolled to and focused.
 * The entry's route is kept for 92.5/92.6; nothing here writes.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AssistantGuide } from '../../assistant/AssistantGuide';
import type { MCPSettingsSectionProps } from './MCPSettingsSection';

/** Where focus lands when the guide closes. */
type GuideReturnFocus = 'opener' | 'snippets';

export interface AssistantGuideView {
  /** True while the guide replaces the panel. */
  isOpen: boolean;
  /** The guide, or `null` while the panel shows. */
  guide: ReactNode;
  /** Wiring for the AI Agent Access section (opener and pick target). */
  mcpSectionProps: Required<MCPSettingsSectionProps>;
}

export function useAssistantGuideView(): AssistantGuideView {
  const [isOpen, setIsOpen] = useState(false);
  const [returnFocus, setReturnFocus] = useState<GuideReturnFocus | null>(null);
  const [snippetsExpandRequest, setSnippetsExpandRequest] = useState(0);
  const pickAssistantRef = useRef<HTMLButtonElement>(null);
  const snippetAreaRef = useRef<HTMLDivElement>(null);

  const close = useCallback((focus: GuideReturnFocus) => {
    setIsOpen(false);
    setReturnFocus(focus);
  }, []);

  const handleBack = useCallback(() => close('opener'), [close]);

  const handlePick = useCallback(() => {
    setSnippetsExpandRequest((count) => count + 1);
    close('snippets');
  }, [close]);

  const onPickAssistant = useCallback(() => setIsOpen(true), []);

  // Runs once the panel is visible again, so its elements can take focus.
  useEffect(() => {
    if (isOpen || returnFocus === null) return;
    if (returnFocus === 'snippets') {
      const area = snippetAreaRef.current;
      area?.scrollIntoView?.({ block: 'start' });
      area?.focus();
    } else {
      pickAssistantRef.current?.focus();
    }
    setReturnFocus(null);
  }, [isOpen, returnFocus]);

  return {
    isOpen,
    guide: isOpen ? (
      <AssistantGuide onBack={handleBack} onPick={handlePick} />
    ) : null,
    mcpSectionProps: {
      onPickAssistant,
      pickAssistantRef,
      snippetAreaRef,
      snippetsExpandRequest,
    },
  };
}
