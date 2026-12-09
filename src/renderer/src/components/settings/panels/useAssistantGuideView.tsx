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
 * - `copyableSetup` (Manual setup or Other) keeps 92.4's D1 until 92.6:
 *   back to the AI Agent Access snippet area, expanded, scrolled to and
 *   focused.
 *
 * After a connect or Try again the hidden panel re-reads `mcp_enabled` and
 * the grants (`reloadRequest`), so a stale Off switch cannot later create
 * the `legacy-unnamed` grant.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from '../../../hooks';
import { AssistantGuide } from '../../assistant/AssistantGuide';
import type { AssistantPickerHandle } from '../../assistant/AssistantPicker';
import { AssistantConnectDialog } from '../../assistant/AssistantConnectDialog';
import { AssistantConnectResults } from '../../assistant/AssistantConnectResults';
import { useAssistantConnect } from '../../assistant/useAssistantConnect';
import type { AssistantEntry } from '../../assistant/assistantEntries';
import type { ConnectResultView } from '../../assistant/assistantConnectResult';
import { agentHostLabel } from './agentHostMatrixLabels';
import {
  AI_PROVIDERS_TAB,
  focusSettingsTab,
  navigateToAiProviders,
} from '../../../pages/settings/settingsNavigation';
import type { MCPSettingsSectionProps } from './MCPSettingsSection';

/** Where focus lands when the guide closes. */
type GuideReturnFocus = 'opener' | 'snippets';

export interface AssistantGuideView {
  /** True while the guide replaces the panel. */
  isOpen: boolean;
  /** The guide, or `null` while the panel shows. */
  guide: ReactNode;
  /** Wiring for the AI Agent Access section (opener, pick target, reload). */
  mcpSectionProps: Required<MCPSettingsSectionProps>;
}

interface ConnectGuideProps {
  onBack: () => void;
  onCopyableSetup: () => void;
  onSettled: () => void;
  onSetUpLocalAi: () => void;
}

/** The ChatGPT desktop app shares its configuration (and grant) with Codex. */
const sharesWithCodex = (entry: AssistantEntry): boolean =>
  entry.labelHostId === 'chatgpt-desktop';

/** The guide with the connect flow: dialog, progress, results, announcements. */
const ConnectGuide = ({
  onBack,
  onCopyableSetup,
  onSettled,
  onSetUpLocalAi,
}: ConnectGuideProps) => {
  const { t, tSettings } = useTranslation();
  const titleId = useId();
  const pickerRef = useRef<AssistantPickerHandle>(null);
  // The last picked entry: names the dialog while it closes, and gets focus.
  const lastEntryRef = useRef<AssistantEntry | null>(null);
  // Each settle re-reads the picker's grants too (a new Connected entry).
  const [grantsReloadKey, setGrantsReloadKey] = useState(0);
  const handleSettled = useCallback(() => {
    setGrantsReloadKey((count) => count + 1);
    onSettled();
  }, [onSettled]);
  const { phase, pick, confirm, cancel, retry, reset, isBusy } =
    useAssistantConnect({ onSettled: handleSettled });
  const entry = phase.kind === 'idle' ? lastEntryRef.current : phase.entry;
  const name = entry?.labelHostId
    ? agentHostLabel(entry.labelHostId, tSettings)
    : '';

  // A pick while another one reads the switch or connects is ignored, the
  // Other / Manual setup picks (which close the guide) included.
  const handlePick = useCallback(
    (picked: AssistantEntry) => {
      if (isBusy()) return;
      lastEntryRef.current = picked;
      if (picked.route === 'copyableSetup') onCopyableSetup();
      else pick(picked);
    },
    [isBusy, onCopyableSetup, pick]
  );

  // Back to the list: the picker returns and its entry takes focus.
  const focusEntryOnListRef = useRef(false);
  const handleBackToList = useCallback(() => {
    focusEntryOnListRef.current = true;
    reset();
  }, [reset]);
  useEffect(() => {
    if (phase.kind !== 'idle' || !focusEntryOnListRef.current) return;
    focusEntryOnListRef.current = false;
    const id = lastEntryRef.current?.id;
    if (id) pickerRef.current?.focusEntry(id);
  }, [phase.kind]);

  // Cancel, `Esc` and Connect all return focus to the entry (it shows the
  // progress); the results then take focus themselves.
  const handleCloseAutoFocus = useCallback((event: Event) => {
    event.preventDefault();
    const id = lastEntryRef.current?.id;
    if (id) pickerRef.current?.focusEntry(id);
  }, []);

  // Try again unmounts the results (and its focused button): the entry,
  // which shows the progress, takes focus instead of the page body.
  const connectingId = phase.kind === 'connecting' ? phase.entry.id : null;
  useEffect(() => {
    if (connectingId) pickerRef.current?.focusEntry(connectingId);
  }, [connectingId]);

  const view = phase.kind === 'result' ? phase.view : null;

  return (
    <>
      <AssistantGuide
        onBack={onBack}
        onPick={handlePick}
        pickerRef={pickerRef}
        titleId={titleId}
        backDisabled={connectingId !== null}
        grantsReloadKey={grantsReloadKey}
        entryStates={
          connectingId ? { [connectingId]: 'inProgress' } : undefined
        }
        entryStatusWords={
          connectingId
            ? { [connectingId]: t('onboarding.assistant.result.connecting') }
            : undefined
        }
      >
        {view && (
          <AssistantConnectResults
            view={view}
            name={name}
            labelledBy={titleId}
            onRetry={retry}
            onSetUpLocalAi={onSetUpLocalAi}
            onBackToList={handleBackToList}
          />
        )}
      </AssistantGuide>
      <AssistantConnectDialog
        open={phase.kind === 'confirming'}
        name={name}
        switchOff={phase.kind === 'confirming' && phase.switchOff}
        sharesWithCodex={entry ? sharesWithCodex(entry) : false}
        untested={entry?.untested === true}
        onConfirm={confirm}
        onCancel={cancel}
        onCloseAutoFocus={handleCloseAutoFocus}
      />
      <ConnectAnnouncer view={view} name={name} />
    </>
  );
};

/** The outcome, announced politely, or assertively for a failure. */
const ConnectAnnouncer = ({
  view,
  name,
}: {
  view: ConnectResultView | null;
  name: string;
}) => {
  const { t } = useTranslation();
  const announcement = view ? t(view.announcement.key, { name }) : '';
  const assertive = view?.announcement.assertive === true;
  return (
    <>
      <p
        className="sr-only"
        aria-live="polite"
        data-testid="assistant-announce-polite"
      >
        {assertive ? '' : announcement}
      </p>
      <p
        className="sr-only"
        aria-live="assertive"
        data-testid="assistant-announce-assertive"
      >
        {assertive ? announcement : ''}
      </p>
    </>
  );
};

export function useAssistantGuideView(): AssistantGuideView {
  const [isOpen, setIsOpen] = useState(false);
  const [returnFocus, setReturnFocus] = useState<GuideReturnFocus | null>(null);
  const [snippetsExpandRequest, setSnippetsExpandRequest] = useState(0);
  const [reloadRequest, setReloadRequest] = useState(0);
  const pickAssistantRef = useRef<HTMLButtonElement>(null);
  const snippetAreaRef = useRef<HTMLDivElement>(null);

  const close = useCallback((focus: GuideReturnFocus) => {
    setIsOpen(false);
    setReturnFocus(focus);
  }, []);

  const handleBack = useCallback(() => close('opener'), [close]);

  const handleCopyableSetup = useCallback(() => {
    setSnippetsExpandRequest((count) => count + 1);
    close('snippets');
  }, [close]);

  const handleSettled = useCallback(
    () => setReloadRequest((count) => count + 1),
    []
  );

  // D5: in Settings, the local-AI path is the AI Providers tab. This panel
  // unmounts with the tab switch, so focus goes to that tab's trigger, not
  // to the hidden "Pick an assistant" button.
  const handleSetUpLocalAi = useCallback(() => {
    setIsOpen(false);
    navigateToAiProviders();
    focusSettingsTab(AI_PROVIDERS_TAB);
  }, []);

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
      <ConnectGuide
        onBack={handleBack}
        onCopyableSetup={handleCopyableSetup}
        onSettled={handleSettled}
        onSetUpLocalAi={handleSetUpLocalAi}
      />
    ) : null,
    mcpSectionProps: {
      onPickAssistant,
      pickAssistantRef,
      snippetAreaRef,
      snippetsExpandRequest,
      reloadRequest,
    },
  };
}
